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

test("区域 250 复用同一战斗环境，游走到期后重新模拟", options, async () => {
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
  assert.notEqual(before.avgHp, after.avgHp);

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
  assert.equal(calls.length, 1);
  const refreshed = await controller.evaluate(250, 1);
  assert.equal(refreshed.stale, false);
  assert.equal(refreshed.results[250].current.avgHp, after.avgHp);
  assert.deepEqual(calls, [time("23:00"), time("23:16")]);
  assert.equal(cache.stats.battlesSimulated, 20);
  assert.equal(cache.stats.battlesReused, 30);
});

for (const placement of ["missing", "expired"]) {
  test(`same weather cache key gives the same ${placement} roaming placement and battle`, options, async () => {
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

test("第 VI 阶异色战及更高阶数在修改沙箱进度前被拒绝", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  engine.game.Game.sandbox = () => assert.fail("invalid tier reached the sandbox");
  for (const tier of [6, 7]) {
    await assert.rejects(simulateLegend(engine, { ...request, tier }), /tier.*1.*5/);
  }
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
