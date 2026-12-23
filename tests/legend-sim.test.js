const assert = require("node:assert/strict");
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");

const options = { skip: !fs.existsSync(bundle) };

function makeRequest(zone, ids, rank = 5) {
  const team = ids.map(id => ({ id, uid: `mon-${id}`, level: 100, rank }));
  const order = team.map(mon => mon.uid);
  const save = { v: 2, mons: team, team: [], eventTeams: { [`zone:${zone}`]: [order[1]] } };
  return { mode: "legend", save, zone, tier: 1, seeds: 2,
    asOf: Date.parse("2026-12-10T23:00:00+08:00"), teams: [{ team, order }] };
}

test("区域精英 6v1 按种子复现，并隔离每次战斗", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const [{ team, order }] = request.teams;
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const snapshot = JSON.stringify([request, engine.game.Game.S]);
  const result = await simulateLegend(engine, request);
  assert.equal(result.results.length, 1);
  const [row] = result.results;
  assert.deepEqual(row.order, order);
  assert.deepEqual(row.team, team);
  assert.equal(row.seeds, 2);
  assert.equal(row.runs.length, 2);
  for (const run of row.runs) {
    assert.equal(typeof run.win, "boolean");
    assert.ok(Number.isInteger(run.turns) && run.turns > 0);
    assert.ok(run.hp >= 0 && run.hp <= 1);
    if (run.win) assert.ok(run.hp > 0);
  }
  assert.equal(row.wins, row.runs.filter(run => run.win).length);
  assert.equal(row.worstHp, Math.min(...row.runs.map(run => run.hp)));
  assert.equal(row.avgHp, (row.runs[0].hp + row.runs[1].hp) / 2);
  assert.deepEqual(await simulateLegend(engine, request), result);
  assert.equal(JSON.stringify([request, engine.game.Game.S]), snapshot);
});

test("普通传说捕获阶段按原始区域等级模拟首领战", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(150, [248, 212, 94]);
  request.tier = 0;
  request.save.adv = { chapter: 13, unlocked: 22, badges: ["Cascade", "Maître"], layout: 6, nodes: [], node: 0 };
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const original = engine.game.Adventure.startZone;
  let entries = 0;
  engine.game.Adventure.startZone = (zone, tier) => {
    assert.equal(tier, 0);
    const ok = original(zone, tier);
    assert.ok(ok);
    assert.equal(engine.game.Game.S.adv.zone.elite, undefined);
    entries++;
    return ok;
  };
  const { results: [row] } = await simulateLegend(engine, request);
  assert.equal(entries, 2);
  assert.equal(row.seeds, 2);
  assert.deepEqual(row.order, request.teams[0].order);
  assert.equal(engine.game.Game.S.dex[150], undefined);
});

test("传说满级候选变化后重新选队，只补跑缺失的种子", options, async () => {
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { createTeamCache } = await import("../underground-predictor/team-cache.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  request.zones = [{ zone: 250, tier: 1, teams: [], generate: "client" }];
  request.save.mons.push({ id: 19, uid: "rat", rank: 0, level: 98 });
  const cache = createTeamCache();
  const compute = async (save, seeds, asOf = request.asOf, script = source, zones = request.zones) => {
    const input = { ...request, save, seeds, asOf, zones };
    const engine = loadEngine(script, input);
    const row = (await simulateLegendBatch({ ...engine, teamCache: cache }, input)).results[250][0];
    return JSON.parse(JSON.stringify(row));
  };
  const first = await compute(request.save, 2);
  const changed = structuredClone(request.save);
  changed.mons.at(-1).level = 99;
  assert.deepEqual(await compute(changed, 2), first);
  assert.deepEqual(cache.stats, { candidatesReused: 1, candidatesComputed: 1, battlesReused: 2, battlesSimulated: 2 });
  changed.mons.at(-1).level = 100;
  const more = await compute(changed, 3);
  assert.deepEqual(more.order, first.order);
  assert.deepEqual(more.runs.slice(0, 2), first.runs);
  assert.equal(cache.stats.candidatesComputed, 2);
  assert.equal(cache.stats.battlesSimulated, 3);

  await compute(changed, 3, request.asOf, `${source}\n`);
  assert.equal(cache.stats.candidatesComputed, 3);
  assert.equal(cache.stats.battlesSimulated, 6);

  const order = [...first.order].reverse();
  const team = order.map(uid => changed.mons.find(mon => mon.uid === uid));
  await compute(changed, 2, request.asOf, source, [{ ...request.zones[0], teams: [{ team, order }] }]);
  assert.equal(cache.stats.battlesSimulated, 8);

  changed.mons.find(mon => mon.uid === first.order[0]).rank -= 1;
  const trained = first.order.map(uid => changed.mons.find(mon => mon.uid === uid));
  await compute(changed, 2, request.asOf, source, [{ ...request.zones[0], teams: [{ team: trained, order: first.order }] }]);
  assert.equal(cache.stats.battlesSimulated, 10);
});

test("linked region fallback enters Ho-Oh with the destination adventure team", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [76, 248]);
  const [home, away] = request.save.mons;
  home.reg = "kanto";
  away.reg = "johto";
  request.save.team = [home.uid];
  request.save.link = { from: "kanto", to: "johto", side: "from", stash: { team: [away.uid], money: 0, items: {} } };
  request.save.eventTeams = { "zone:250": [] };
  const model = require("../legend-model.js").create({ data: require("../battle-data.js") });
  const { team, source } = model.currentTeam(request.save, 250);
  request.teams = [{ team, order: team.map(mon => mon.uid) }];
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results } = await simulateLegend(engine, request);
  assert.equal(source, "adventure");
  assert.deepEqual(results[0].order, [away.uid]);
});

test("区域 250 团灭计为失败，两局终局队伍 HP 均为零", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [9, 76, 130, 135, 142, 248], 0);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results: [row] } = await simulateLegend(engine, request);
  assert.equal(row.wins, 0);
  assert.equal(row.runs.length, 2);
  assert.equal(row.runs[0].win, false);
  assert.equal(row.runs[0].turns, 7);
  assert.deepEqual(row.runs.map(run => run.hp), [0, 0]);
});

test("区域 250 在第 21 章读取存档雷公的暴风雨并应用天气伤害", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  for (const active of [false, true]) {
    const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
    request.seeds = 1;
    request.save.travel = { to: ["johto"] };
    request.save.adv = { layout: 6, chapter: 21, unlocked: 26, badges: ["Maître Johto"],
      gifts: {}, kept: {}, nodes: [{ type: "wild", ch: 21 }], node: 0 };
    request.save.roam = active
      ? { at: { 243: { ch: 21, until: request.asOf + 900_000 } }, caught: [] }
      : { at: {}, caught: [243, 244, 245] };
    const engine = loadEngine(source, request);
    const { Adventure, Game, WEATHER } = engine.game;
    const step = Adventure.step;
    const weather = [];
    const positions = [];
    Adventure.step = () => {
      const events = step();
      if (events.some(event => event.type === "battleStart")) {
        const { nodes, node } = Game.S.adv;
        weather.push(WEATHER.current(nodes[node]));
        positions.push(structuredClone(Game.S.roam.at));
      }
      return events;
    };
    const { results: [row] } = await simulateLegend(engine, request);
    assert.deepEqual(weather, [active ? "storm" : null]);
    assert.equal(row.runs[0].hp, (active ? 1573 : 1393) / 5504);
    if (active) {
      await simulateLegend(engine, request);
      assert.deepEqual(positions[1], positions[0]);
    }
  }
});

test("区域 250 复用游走到期前的结果，生效树果到期后重新模拟", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { createTeamCache } = await import("../underground-predictor/team-cache.mjs");
  const { create } = require("../legend-controller.js");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  request.seeds = 10;
  request.save.travel = { to: ["johto"] };
  request.save.adv = { layout: 6, chapter: 21, unlocked: 26, badges: ["Maître Johto"],
    gifts: {}, kept: {}, nodes: [{ type: "wild", ch: 21 }], node: 0 };
  const time = clock => Date.parse(`2026-12-10T${clock}:00+08:00`);
  request.save.roam = { at: { 243: { ch: 21, until: time("23:15") } }, caught: [] };
  request.save.buffs = { xp: { key: "pinap-berry", until: time("23:55") } };
  const source = fs.readFileSync(bundle, "utf8");
  let asOf = time("23:00");
  const calls = [];
  const cache = createTeamCache();
  const computeAt = async (save, seeds, at) => {
    const input = { ...request, save, seeds, asOf: at };
    const { results: [current] } = await simulateLegend({ ...loadEngine(source, input), teamCache: cache }, input);
    return current;
  };
  const before = await computeAt(request.save, 10, asOf);
  assert.equal((await computeAt(request.save, 10, time("23:04"))).avgHp, before.avgHp);
  const after = await computeAt(request.save, 10, time("23:16"));
  assert.deepEqual(after, before);

  const battleData = require("../battle-data.js");
  const content = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");
  const start = content.indexOf("const legendModel = ");
  const end = content.indexOf("const EGG_ART", start);
  const controller = runInNewContext(`${content.slice(start, end)}\nlegendController`, {
    self: {
      PokecatchLegendModel: require("../legend-model.js"),
      PokecatchBattleData: battleData,
      PokecatchWildData: require("../dex-wild-data.js"),
      PokecatchLegendController: { create: deps => create({ ...deps, now: () => asOf }) },
    },
    battleModel: require("../battle-model.js").create(battleData),
    gameBuild: () => "test-build",
    renderLegendIfOpen() {},
    computeLegendScan: () => assert.fail("clock changes must not start a scan"),
    computeLegendZone: async (save, _zone, _tier, { seeds }, _publish, options) => {
      calls.push(options.asOf);
      return { current: await computeAt(save, seeds, options.asOf) };
    },
  });
  controller.updateSave(request.save);
  assert.equal((await controller.evaluate(250, 1)).results[250].current.avgHp, before.avgHp);
  asOf = time("22:59");
  assert.equal(controller.updateSave(request.save).stale, false);
  asOf = time("23:05");
  assert.equal(controller.updateSave(request.save).stale, false);
  assert.equal((await controller.evaluate(250, 1)).results[250].current.avgHp, before.avgHp);
  assert.equal(calls.length, 1);
  asOf = time("23:16");
  controller.updateSave(request.save);
  assert.equal((await controller.evaluate(250, 1)).results[250].current.avgHp, before.avgHp);
  assert.equal(calls.length, 1);
  asOf = time("23:56");
  const refreshed = await controller.evaluate(250, 1);
  assert.equal(refreshed.stale, false);
  assert.equal(refreshed.results[250].current.runs.length, 10);
  assert.deepEqual(calls, [time("23:00"), time("23:56")]);
  assert.equal(cache.stats.battlesSimulated, 20);
  assert.equal(cache.stats.battlesReused, 30);
});

for (const placement of ["missing", "expired"]) {
  test(`same hour gives the same ${placement} roaming placement and battle`, options, async () => {
    const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
    request.save.travel = { to: ["johto"] };
    request.save.adv = { layout: 6, chapter: 21, unlocked: 26, badges: ["Maître Johto"],
      gifts: {}, kept: {}, nodes: [{ type: "wild", ch: 21 }], node: 0 };
    request.save.roam = { caught: [], at: placement === "missing" ? {} : { 243: { ch: 20, until: request.asOf - 1 } } };
    const model = require("../legend-model.js").create({ data: require("../battle-data.js") });
    const source = fs.readFileSync(bundle, "utf8");
    async function sample(asOf) {
      const input = { ...request, asOf, seeds: 1 };
      const engine = loadEngine(source, input);
      const { Adventure, Game, Roaming } = engine.game;
      const step = Adventure.step;
      let chapters;
      Adventure.step = () => {
        const events = step();
        if (events.some(event => event.type === "battleStart")) {
          Roaming.weatherAt(21);
          chapters = Object.fromEntries(Object.entries(Game.S.roam.at).map(([id, entry]) => [id, entry.ch]));
        }
        return events;
      };
      const { results } = await simulateLegend(engine, input);
      assert.ok(chapters[243] != null);
      return { chapters, results };
    }
    const later = request.asOf + 600_000;
    assert.equal(model.simulationSignature(request.save, request.asOf), model.simulationSignature(request.save, later));
    assert.deepEqual(await sample(later), await sample(request.asOf));
  });
}

test("精英僵局读取 defeat.before，保留客户端回满队伍前的血量", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  request.seeds = 1;
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, CONFIG, Game } = engine.game;
  const step = Adventure.step;
  let hpBeforeHeal;
  Adventure.step = () => {
    const events = step();
    if (events.some(event => event.type === "battleStart")) Game.S.adv.battle.turn = CONFIG.MAX_ROUNDS;
    const defeat = events.find(event => event.type === "defeat");
    if (defeat) {
      assert.equal(defeat.reason, "stall");
      const party = Game.teamMons();
      assert.ok(party.every(mon => Game.curHp(mon) === Game.maxHp(mon)));
      hpBeforeHeal = party.reduce((sum, mon) => sum + defeat.before[mon.uid], 0)
        / party.reduce((sum, mon) => sum + Game.maxHp(mon), 0);
    }
    return events;
  };
  const { results: [row] } = await simulateLegend(engine, request);
  assert.equal(row.runs[0].win, false);
  assert.ok(hpBeforeHeal > 0 && hpBeforeHeal < 1);
  assert.equal(row.runs[0].hp, hpBeforeHeal);
});

test("关闭的时间窗口内打完同一场 6v1，随后恢复入口", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(484, [483, 282, 289, 547, 407, 89]);
  request.asOf = Date.parse("2026-12-10T12:00:00+08:00");
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Game, LegendZones } = engine.game;
  assert.equal(LegendZones.shut(484), true);
  const { results } = await simulateLegend(engine, request);
  assert.equal(results[0].runs.length, 2);
  assert.equal(LegendZones.shut(484), true);
  assert.equal(Game.time(), request.asOf);
});

test("client Optimiser generation returns distinct normalized teams", options, async () => {
  const data = require("../battle-data.js");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const base = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  base.teams = [];
  base.generate = "client";
  base.candidates = 3;
  base.seeds = 1;
  const request = { ...base, zones: [{ zone: 250, tier: 1, teams: [] }] };
  const { results } = await simulateLegendBatch(loadEngine(fs.readFileSync(bundle, "utf8"), request), request);
  const teams = results[250];
  assert.ok(teams.length >= 1 && teams.length <= 3);
  for (const row of teams) {
    assert.equal(row.source, "client");
    assert.equal(row.team.length, row.order.length);
    assert.equal(new Set(row.order).size, row.order.length);
    assert.ok(row.team.filter(mon => data.pokemon[mon.id]?.legendary || data.pokemon[mon.id]?.mythical).length <= 1);
    assert.ok(row.team.length <= 6);
  }
  assert.equal(new Set(teams.map(row => row.order.join())).size, teams.length);
});

test("client Optimiser generation reads zone-level generate and candidates", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const base = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  base.seeds = 1;
  const request = { ...base, zones: [{ zone: 250, tier: 1, teams: [], generate: "client", candidates: 2 }] };
  const { results } = await simulateLegendBatch(loadEngine(fs.readFileSync(bundle, "utf8"), request), request);
  assert.ok(results[250].length >= 1 && results[250].length <= 2);
});

test("client Optimiser keeps the higher-scoring shiny variant of one species", async () => {
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const mons = [
    { id: 76, uid: "normal", level: 100, shiny: false },
    { id: 76, uid: "shiny", level: 100, shiny: true },
    { id: 94, uid: "low", level: 99 },
    ...[248, 409, 526, 369, 377].map(id => ({ id, uid: `mon-${id}`, level: 100 })),
  ];
  const game = {
    CONFIG: { ELITE: { TIERS: [1, 2, 3, 4, 5] } },
    LegendZones: { get: () => ({ id: 250 }), eliteFoe: () => 76 },
    Game: {
      S: { mons },
      DEX: Object.fromEntries(mons.map(mon => [mon.id, {}])),
      speciesOf: mon => `sp:${mon.id}`,
      can: () => null,
      eliteTeam: order => order,
      getMon: uid => mons.find(mon => mon.uid === uid),
      stopSaving() {},
    },
    Adventure: {
      counterParts: mon => ({
        value: mon.uid === "shiny" ? 10 : mon.uid === "normal" ? 1 : mon.uid === "low" ? 100 : 5,
        dot: 0, para: 0,
      }),
      counterTeam: pool => {
        assert.equal(pool.some(mon => mon.uid === "low"), false);
        assert.ok(pool.every(mon => Number(mon.level) >= 100));
        return pool.slice(0, 6).map(mon => mon.uid);
      },
    },
  };
  const engine = {
    game,
    assertSnapshot() {},
    runLegendTrial: () => ({ win: true, hp: 1, turns: 1 }),
  };
  const request = {
    save: {}, asOf: 1, seeds: 1,
    zones: [{ zone: 250, tier: 1, teams: [], generate: "client", candidates: 1 }],
  };
  const { results } = await simulateLegendBatch(engine, request);
  assert.ok(results[250][0].order.includes("shiny"));
  assert.ok(!results[250][0].order.includes("normal"));
});

for (const [tier, effectiveTier] of [[7, 1], [6, 5]]) {
  test(`client Optimiser scores Mega tier ${tier} bosses at their native battle ranks`, options, async () => {
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
    const request = { ...makeRequest(71501, [464, 369, 526, 248, 409, 377]), tier, seeds: 1, teams: [], generate: "client" };
    const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
    const { Adventure } = engine.game;
    const counterParts = Adventure.counterParts;
    const seen = [];
    Adventure.counterParts = (mon, boss) => {
      seen.push([boss.id, boss.rank, boss.elite]);
      return counterParts(mon, boss);
    };
    const { results } = await simulateLegend(engine, request);
    assert.equal(results[0].source, "client");
    assert.deepEqual(seen, request.save.mons.map(() => [71501, effectiveTier, effectiveTier]));
  });
}

test("client Optimiser keeps ordinary tier V without rank and scores ordinary ✦ at rank 5", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  for (const [tier, expectedRank, expectedOrder] of [
    [5, undefined, ["mon-369", "mon-464", "mon-248", "mon-526", "mon-377", "mon-409"]],
    [6, 5, null],
  ]) {
    const request = {
      ...makeRequest(250, [464, 369, 526, 248, 409, 377]),
      tier, seeds: 1, teams: [], generate: "client",
    };
    const engine = loadEngine(source, request);
    const { Adventure } = engine.game;
    const counterParts = Adventure.counterParts;
    const seen = [];
    Adventure.counterParts = (mon, boss) => {
      seen.push({ rank: boss.rank, elite: boss.elite });
      return counterParts(mon, boss);
    };
    const { results: [row] } = await simulateLegend(engine, request);
    assert.equal(row.source, "client");
    assert.deepEqual(seen[0], { rank: expectedRank, elite: 5 });
    if (expectedOrder) assert.deepEqual([...row.order], expectedOrder);
  }
});

test("Mega Optimiser ignores pre-fix candidate cache while preserving battle reuse", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { createTeamCache, candidateRosterKey } = await import("../underground-predictor/team-cache.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const request = {
    ...makeRequest(71501, [464, 369, 526, 248, 409, 377]),
    tier: 6, seeds: 1, teams: [], generate: "client",
  };
  const engine = loadEngine(source, request);
  const { Game } = engine.game;
  const eligible = Game.S.mons.filter(mon => typeof mon?.uid === "string" && mon.uid
    && Number(mon.level) === 100 && !Game.can?.(mon, "zone", 71501))
    .sort((left, right) => left.uid.localeCompare(right.uid));
  const cache = createTeamCache();
  cache.select([engine.hash, ["legend", 71501, 6, 71501], 1, candidateRosterKey(engine.game, eligible)],
    () => [["pre-fix"]]);
  const first = await simulateLegend({ ...engine, teamCache: cache }, request);
  assert.equal(first.results[0].source, "client");
  assert.equal([...first.results[0].order].includes("pre-fix"), false);
  const second = await simulateLegend({ ...loadEngine(source, request), teamCache: cache }, request);
  assert.deepEqual(JSON.parse(JSON.stringify(second)), JSON.parse(JSON.stringify(first)));
  assert.equal(cache.stats.candidatesReused, 1);
  assert.equal(cache.stats.battlesReused, 1);
});

test("本地模拟器隔离进程接收 legend 请求", { skip: options.skip || process.platform !== "darwin" }, () => {
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const body = Buffer.from(JSON.stringify(request));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, child.stderr.toString());
  const response = JSON.parse(child.stdout.subarray(4));
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.results[0].runs.length, 2);
});

test("本地模拟器隔离进程逐队报告 legend 进度", { skip: options.skip || process.platform !== "darwin" }, () => {
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const [{ team, order }] = request.teams;
  request.teams.push({ team: [...team].reverse(), order: [...order].reverse() });
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const body = Buffer.from(JSON.stringify({ ...request, progress: true }));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, child.stderr.toString());
  const messages = [];
  for (let offset = 0; offset < child.stdout.length;) {
    const start = offset + 4;
    offset = start + child.stdout.readUInt32LE(offset);
    messages.push(JSON.parse(child.stdout.subarray(start, offset)));
  }
  const response = messages.at(-1);
  assert.equal(response.ok, true, response.error);
  const progress = messages.filter(message => message.progress?.stage === "legend").map(message => message.progress);
  assert.deepEqual(progress.map(({ completed, total, zone, tier }) => [completed, total, zone, tier]), [
    [1, 2, 250, 1], [2, 2, 250, 1],
  ]);
  assert.deepEqual(progress.map(event => event.result), response.result.results);
});

test("跨周按 asOf 选择客户端精英形态，六名成员对战同一只 Boss", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  for (const [day, boss] of [["2026-12-10", 38602], ["2026-12-17", 38603]]) {
    const request = makeRequest(386, [248, 625, 491, 635, 589, 461]);
    request.asOf = Date.parse(`${day}T12:00:00Z`);
    request.seeds = 1;
    request.save.aurora = { id: 38601, week: day === "2026-12-10" ? "2026-12-07" : "2026-12-14" };
    request.save.items = { auroraticket: 1 };
    request.save.dex = { 386: {}, 38601: {}, 38602: {}, 38603: {} };
    const model = require("../legend-model.js").create({ data: require("../battle-data.js") });
    const displayed = model.targets(request.save, request.asOf).find(target => target.zone === 386);
    const engine = loadEngine(source, request);
    const { Adventure, Game } = engine.game;
    const step = Adventure.step;
    let starts = 0;
    Adventure.step = () => {
      const events = step();
      if (events.some(event => event.type === "battleStart")) {
        starts++;
        const { battle } = Game.S.adv;
        assert.equal(Game.time(), request.asOf);
        assert.equal(battle.elite, 1);
        assert.deepEqual([...battle.allies].sort(), [...request.teams[0].order].sort());
        assert.deepEqual(Array.from(battle.enemies, mon => mon.id), [boss]);
        assert.equal(displayed.boss, battle.enemies[0].id);
      }
      return events;
    };
    await simulateLegend(engine, request);
    assert.equal(starts, 1);
  }
});

test("拒绝入场时返回客户端门槛状态", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(64901, [464, 369, 526, 248, 409, 377]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  await assert.rejects(simulateLegend(engine, request), /BLOCKED: Adventure\.startZone\(64901, 1\): returned false, .*eliteShown=false/);
});

test("同一引擎拒绝另一周或原地修改后的请求存档", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(386, [248, 625, 491, 635, 589, 461]);
  request.seeds = 1;
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  await simulateLegend(engine, structuredClone(request));
  await assert.rejects(simulateLegend(engine, { ...request, asOf: Date.parse("2026-12-17T12:00:00Z") }), /asOf/);
  request.save.mons[0].rank = 0;
  await assert.rejects(simulateLegend(engine, request), /save/);
});

test("精英模拟保留参与 awayDice 派生的训练师数据", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  request.save.trainer = { id: "31415", since: 1701000000000 };
  const { game } = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const roll = () => game.Game.awayDice("legend|250|1|sample|0")();
  const expected = game.Game.sandbox(structuredClone(request.save), roll);
  assert.equal(roll(), expected);
});

test("第 6 档进入客户端异色战并对普通区域应用 ELITE_CHROMA", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const capture = async (tier) => {
    const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
    request.tier = tier;
    request.seeds = 1;
    request.save.elite = { 250: { r: { t: 5 } } };
    const engine = loadEngine(source, request);
    const { Adventure, Game, LegendZones } = engine.game;
    const snapshot = JSON.stringify([request.save, Game.S]);
    const step = Adventure.step;
    const eliteKnobs = LegendZones.eliteKnobs;
    const knobCalls = [];
    LegendZones.eliteKnobs = (...args) => {
      knobCalls.push(args);
      return eliteKnobs(...args);
    };
    let observed = null;
    Adventure.step = () => {
      const events = step();
      if (events.some((event) => event.type === "battleStart")) {
        const enemy = Game.S.adv.battle.enemies[0];
        observed = {
          zone: structuredClone(Game.S.adv.zone),
          enemyHp: enemy.hp,
          enemyShiny: enemy.shiny,
        };
      }
      return events;
    };
    const { results: [row] } = await simulateLegend(engine, request);
    assert.equal(row.runs.length, 1);
    assert.deepEqual(knobCalls, [[250, 250, 5, tier === 6]]);
    assert.equal(JSON.stringify([request.save, Game.S]), snapshot);
    return observed;
  };
  const five = await capture(5);
  const six = await capture(6);
  assert.equal(five.zone.elite, 5);
  assert.equal(five.zone.chroma, undefined);
  assert.equal(five.enemyShiny, false);
  assert.equal(six.zone.elite, 5);
  assert.equal(six.zone.chroma, 2);
  assert.equal(six.enemyShiny, true);
  assert.notEqual(six.enemyHp, five.enemyHp);
});

for (const progress of ["caught", "won"]) {
  test(`Deoxys tier 6 rewinds active form ${progress} progress in the sandbox`, options, async () => {
    const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const request = makeRequest(386, [248, 625, 491, 635, 589, 461]);
    request.asOf = Date.parse("2026-12-17T12:00:00Z");
    request.tier = 6;
    request.seeds = 1;
    request.save.aurora = { id: 38601, week: "2026-12-14" };
    request.save.items = { auroraticket: 1 };
    request.save.dex = { 386: {}, 38601: {}, 38602: {}, 38603: {} };
    request.save.elite = { 386: { r: { t: 5 }, cxf: { 38602: { caught: 1 }, 38603: { [progress]: 1 } } } };
    const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
    const { Adventure, Game, LegendZones } = engine.game;
    assert.equal(LegendZones.chromaStage(386), progress === "caught" ? 3 : 2);
    const snapshot = JSON.stringify([request.save, Game.S]);
    const step = Adventure.step;
    const starts = [];
    Adventure.step = () => {
      const events = step();
      if (events.some(event => event.type === "battleStart")) {
        const { zone, battle } = Game.S.adv;
        const [enemy] = battle.enemies;
        assert.deepEqual(structuredClone(Game.S.elite[386].cxf), { 38602: { caught: 1 } });
        starts.push([zone.elite, zone.chroma, enemy.id, enemy.shiny, LegendZones.chromaStage(386, 38602)]);
      }
      return events;
    };
    await simulateLegend(engine, request);
    assert.deepEqual(starts, [[5, 2, 38603, true, 3]]);
    assert.equal(JSON.stringify([request.save, Game.S]), snapshot);
  });
}

test("Mega 周本非周二/非当前 Boss/未拥有本体仍进入真实战斗并恢复门槛", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(71501, [464, 369, 526, 248, 409, 377]);
  request.asOf = Date.parse("2026-12-16T12:00:00+08:00");
  request.seeds = 1;
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, Game, MegaRaid } = engine.game;
  const originalOpen = MegaRaid.open;
  const originalIsBoss = MegaRaid.isBoss;
  const originalGone = MegaRaid.gone;
  const snapshot = JSON.stringify([request, Game.S]);
  const step = Adventure.step;
  const seen = [];
  Adventure.step = () => {
    const events = step();
    if (events.some((event) => event.type === "battleStart")) {
      seen.push({
        zone: structuredClone(Game.S.adv.zone),
        enemy: {
          id: Game.S.adv.battle.enemies[0].id,
          level: Game.S.adv.battle.enemies[0].level,
          shiny: Game.S.adv.battle.enemies[0].shiny,
        },
      });
    }
    return events;
  };
  const capture = await simulateLegend(engine, { ...request, tier: 7 });
  const chroma = await simulateLegend(engine, { ...request, tier: 6 });
  assert.equal(seen.length, 2);
  assert.equal(seen[0].zone.id, 71501);
  assert.equal(seen[0].zone.mcap, true);
  assert.equal(seen[0].zone.elite, 1);
  assert.equal(seen[0].enemy.id, 71501);
  assert.equal(seen[0].enemy.level, 100);
  assert.equal(seen[0].enemy.shiny, false);
  assert.equal(seen[1].zone.chroma, 2);
  assert.equal(seen[1].zone.elite, 5);
  assert.equal(seen[1].enemy.shiny, true);
  assert.equal(MegaRaid.open, originalOpen);
  assert.equal(MegaRaid.isBoss, originalIsBoss);
  assert.equal(MegaRaid.gone, originalGone);
  assert.equal(JSON.stringify([request, Game.S]), snapshot);
  assert.equal(capture.results[0].runs.length, 1);
  assert.equal(chroma.results[0].runs.length, 1);
});

test("非法阶数与关闭异色配置时拒绝第 6/7 档", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  engine.game.Game.sandbox = () => assert.fail("invalid tier reached the sandbox");
  await assert.rejects(simulateLegend(engine, { ...request, tier: 8 }), /tier/);
  await assert.rejects(simulateLegend(engine, { ...request, tier: 7 }), /tier/);
  engine.game.CONFIG.ELITE.CHROMA.ON = false;
  await assert.rejects(simulateLegend(engine, { ...request, tier: 6 }), /tier/);
});

test("Mega 沙箱回退旧版进度，战斗抛错后仍恢复存档与门槛", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const zone = 73801;
  const request = makeRequest(zone, [464, 369, 526, 248, 409, 377]);
  request.asOf = Date.parse("2026-12-16T12:00:00+08:00");
  request.seeds = 1;
  request.save.elite = { [zone]: { t: 5, r: { t: 5 }, got: { 1: "capture" }, cx: { caught: 1 } } };
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, Game, LegendZones, MegaRaid } = engine.game;
  const { open, isBoss, gone } = MegaRaid;
  const step = Adventure.step;
  const snapshot = JSON.stringify(Game.S);
  const chroma = JSON.stringify(LegendZones.ELITE_CHROMA);
  const stop = new Error("stop after battleStart");
  let seen;
  Adventure.step = () => {
    const events = step();
    if (events.some(event => event.type === "battleStart")) {
      const record = Game.S.elite[zone];
      seen = { elite: Game.S.adv.zone.elite, t: record.t, nestedTier: record.r.t,
        capDone: MegaRaid.capDone(zone), cx: structuredClone(record.cx), time: Game.time() };
      throw stop;
    }
    return events;
  };
  for (const [tier, elite, t, capDone, cx] of [
    [7, 1, 0, false, undefined],
    [3, 3, 2, true, { caught: 1 }],
    [6, 5, 5, true, undefined],
  ]) {
    await assert.rejects(simulateLegend(engine, { ...request, tier }), error => error === stop);
    assert.deepEqual(seen, {
      elite, t, nestedTier: t, capDone, cx, time: request.asOf,
    });
    assert.equal(MegaRaid.open, open);
    assert.equal(MegaRaid.isBoss, isBoss);
    assert.equal(MegaRaid.gone, gone);
    assert.equal(JSON.stringify(Game.S), snapshot);
    assert.equal(JSON.stringify(LegendZones.ELITE_CHROMA), chroma);
  }
});

test("legend seed helpers：汇总结果保持 runs 顺序并计算胜负与血量", async () => {
  const { legendTeamResult } = await import("../underground-predictor/legend-sim.mjs");
  const runs = [
    { win: true, hp: 0.75, turns: 5 },
    { win: false, hp: 0.1, turns: 3 },
    { win: false, hp: 0.25, turns: 4 },
  ];
  const teamSpec = { team: [{ id: 1, uid: "a" }], order: ["a"], source: "client" };
  const row = legendTeamResult(teamSpec, runs, 3);
  assert.deepEqual(row, {
    team: teamSpec.team,
    order: ["a"],
    source: "client",
    seeds: 3,
    wins: 1,
    worstHp: 0.1,
    avgHp: (runs[0].hp + runs[1].hp + runs[2].hp) / 3,
    runs,
  });
  const noSource = legendTeamResult({ team: [], order: [] }, [{ win: true, hp: 1, turns: 1 }], 1);
  assert.equal(Object.hasOwn(noSource, "source"), false);
});

test("legend seed helpers：准备、单种子模拟与 batch 单区结果一致", options, async () => {
  const {
    prepareLegendEntry, simulateLegendRuns, legendTeamResult, validateLegendRequest, legendBattleEntry, simulateLegend,
  } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const zoneSpec = { zone: 250, tier: 1, teams: request.teams };
  const source = fs.readFileSync(bundle, "utf8");
  const loaded = loadEngine(source, request);
  loaded.assertSnapshot(request);
  const battle = legendBattleEntry(loaded, { zone: 250, tier: 1 });
  assert.equal(battle.zone, 250);
  assert.equal(battle.tier, 1);
  const entry = prepareLegendEntry(loaded, request, zoneSpec);
  assert.equal(entry.teams.length, 1);
  const runs = simulateLegendRuns(loaded, entry, entry.teams[0].order, [0, 1], null);
  const expected = (await simulateLegend(loaded, request)).results[0];
  assert.deepEqual(legendTeamResult(entry.teams[0], runs, 2), expected);
  assert.doesNotThrow(() => validateLegendRequest({ ...request, zones: [zoneSpec] }));
  assert.throws(() => validateLegendRequest({ ...request, zones: [zoneSpec], seeds: 0 }), /seeds/);
});
