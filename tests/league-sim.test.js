const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const data = require("../battle-data.js");

const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");
const options = { skip: !fs.existsSync(bundle) };

function makeLeagueRequest(region, tier, ids) {
  const team = ids.map((id, index) => ({ id, uid: `u${index}`, level: 100, rank: 5 }));
  const order = team.map(mon => mon.uid);
  return {
    mode: "league", save: {
      v: 2,
      trainer: { id: "league-test", since: 1700000000000 },
      mons: team,
      team: order,
      eventTeams: { [`league:${region}`]: order },
      eliteLeague: {},
      items: {},
      dex: {},
      stats: {},
      under: { best: 200, slots: [] },
      roam: { at: {}, caught: [] },
      travel: { to: [] },
      adv: {
        layout: 6, chapter: 13, unlocked: 14, badges: ["Maître", "Forêt"],
        gifts: {}, kept: {}, paidLeaders: {}, deaths: {}, nodes: [], node: 0,
        battle: null, pending: null, loops: [],
      },
    },
    asOf: Date.parse("2026-12-12T12:00:00Z"),
    seeds: 1,
    regions: [{ region, tier, teams: [{ team, order }] }],
  };
}

test("本地模拟器隔离进程接收 league 请求", { skip: options.skip || process.platform !== "darwin" }, () => {
  const { spawnSync } = require("node:child_process");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const body = Buffer.from(JSON.stringify(request));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, child.stderr.toString());
  const response = JSON.parse(child.stdout.subarray(4));
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.results.kanto.length, 1);
});

test("本地模拟器并行处理联盟地区并报告进度", { skip: options.skip || process.platform !== "darwin" }, () => {
  const { spawnSync } = require("node:child_process");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  request.regions.push({ ...request.regions[0], region: "unova" });
  request.progress = true;
  const body = Buffer.from(JSON.stringify(request));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  const child = spawnSync(process.execPath, [path.join(__dirname, "..", "underground-predictor", "predict.mjs"),
    "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, child.stderr.toString());
  const messages = [];
  for (let offset = 0; offset < child.stdout.length;) {
    const length = child.stdout.readUInt32LE(offset);
    offset += 4;
    messages.push(JSON.parse(child.stdout.subarray(offset, offset + length)));
    offset += length;
  }
  const response = messages.at(-1);
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.results.kanto.length, 1);
  assert.equal(response.result.results.unova.length, 1);
  const progress = messages.filter(message => message.progress?.stage === "league").map(message => message.progress);
  assert.deepEqual(new Set(progress.map(event => event.region)), new Set(["kanto", "unova"]));
  assert.equal(progress.length, 2);
  assert.ok(progress.every(event => event.teamIndex === 0 && event.teamTotal === 1 && event.total === 2));
  assert.deepEqual(progress.map(event => event.done).sort((left, right) => left - right), [1, 2]);
});

test("本地模拟器并行地区使用请求级候选生成选项并报告进度", { skip: options.skip || process.platform !== "darwin" }, () => {
  const { spawnSync } = require("node:child_process");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94, 9, 6, 3]);
  request.regions = ["kanto", "unova"].map(region => ({ region, tier: 1, teams: [] }));
  request.generate = "client";
  request.candidates = 2;
  request.progress = true;
  const body = Buffer.from(JSON.stringify(request));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  const child = spawnSync(process.execPath, [path.join(__dirname, "..", "underground-predictor", "predict.mjs"),
    "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, child.stderr.toString());
  const messages = [];
  for (let offset = 0; offset < child.stdout.length;) {
    const length = child.stdout.readUInt32LE(offset);
    offset += 4;
    messages.push(JSON.parse(child.stdout.subarray(offset, offset + length)));
    offset += length;
  }
  const response = messages.at(-1);
  assert.equal(response.ok, true, response.error);
  const progress = messages.filter(message => message.progress?.stage === "league").map(message => message.progress);
  assert.equal(progress.length, 4);
  assert.ok(progress.every(event => event.total === 4 && event.teamTotal === 2 && event.result?.source === "client"));
  assert.deepEqual(progress.map(event => event.done).sort((left, right) => left - right), [1, 2, 3, 4]);
  for (const region of ["kanto", "unova"]) {
    const results = response.result.results[region];
    assert.equal(results.length, 2);
    assert.ok(results.every(result => result.source === "client" && result.team.length > 0));
    const events = progress.filter(event => event.region === region);
    assert.deepEqual(events.map(event => event.teamIndex).sort((left, right) => left - right), [0, 1]);
    assert.ok(events.every(event => event.teamTotal === 2 && event.total === 4 && event.result?.source === "client"));
  }
});

test("本地联盟并行模拟跨进程复用候选与逐局结果", { skip: options.skip || process.platform !== "darwin" }, (t) => {
  const { createHash } = require("node:crypto");
  const { tmpdir } = require("node:os");
  const { spawnSync } = require("node:child_process");
  const source = fs.readFileSync(bundle);
  const build = createHash("sha256").update(source).digest("hex").slice(0, 10);
  const directory = fs.mkdtempSync(path.join(tmpdir(), "egg-lens-ranked-cache-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, `app.${build}.js`), source);
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  request.regions = ["kanto", "unova"].map(region => ({ region, tier: 1, teams: [], generate: "client" }));
  request.build = build;
  function run(seeds) {
    const body = Buffer.from(JSON.stringify({ ...request, seeds }));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    const child = spawnSync(process.execPath, [host, "--native", "--cache", directory], {
      input: Buffer.concat([header, body]), timeout: 15000,
    });
    assert.equal(child.status, 0, child.stderr.toString());
    const response = JSON.parse(child.stdout.subarray(4));
    assert.equal(response.ok, true, response.error);
    return response;
  }
  const cold = run(1);
  assert.deepEqual(cold.cache, { candidatesReused: 0, candidatesComputed: 2, battlesReused: 0, battlesSimulated: 2 });
  const warm = run(2);
  assert.deepEqual(warm.cache, { candidatesReused: 2, candidatesComputed: 0, battlesReused: 2, battlesSimulated: 2 });
  assert.deepEqual(warm.result.results.kanto[0].runs[0], cold.result.results.kanto[0].runs[0]);
});

test("engine：league 模式加载 startLeague 并隔离存档", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  assert.equal(typeof engine.game.Adventure.startLeague, "function");
  assert.equal(engine.game.Game.S.adv.chapter, 13);
  assert.equal(typeof engine.runLegendTrial, "function");
  engine.assertSnapshot(request);
  const before = JSON.stringify([request.save, engine.game.Game.S]);
  engine.runLegendTrial("seed", () => { engine.game.Game.S.adv.chapter = 99; });
  assert.equal(JSON.stringify([request.save, engine.game.Game.S]), before);
  assert.throws(() => engine.assertSnapshot({ ...request, asOf: request.asOf + 1 }), /asOf/);
  assert.throws(() => engine.assertSnapshot({ ...request, save: {} }), /save/);
});

test("league sim：失败停在首次 defeat，记录倒在第几位", options, async () => {
  const { simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 248]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results: [row] } = await simulateLeague(engine, request);
  assert.equal(row.clears, 0);
  assert.equal(row.runs[0].cleared, false);
  assert.equal(row.runs[0].battlesWon, 4);
  assert.equal(row.runs[0].furthest, 5);
  assert.equal(row.mostCommonFurthest, 5);
});

test("league sim：leagueEliteDone 才算全通，不把第一次 victory 当结束", options, async () => {
  const { simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  for (const mon of request.save.mons) {
    mon.statMult = 100;
    mon.hpMult = 100;
  }
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, Game } = engine.game;
  const step = Adventure.step;
  let terminal = false;
  let turns = 0;
  Adventure.step = () => {
    assert.equal(terminal, false, "must stop before normal league chapters");
    const battle = Game.S.adv.battle;
    const events = step();
    if (events.some(event => event.type === "victory")) turns += battle.turn;
    terminal = events.some(event => event.type === "leagueEliteDone");
    return events;
  };
  const { results: [row] } = await simulateLeague(engine, request);
  assert.equal(terminal, true);
  assert.equal(row.clears, 1);
  assert.equal(row.runs[0].cleared, true);
  assert.equal(row.runs[0].battlesWon, 5);
  assert.equal(row.runs[0].furthest, 5);
  assert.equal(row.runs[0].turns, turns);
});

test("league sim：客户端候选不超过 6 只且传说不超过 1 只", options, async () => {
  const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94, 150, 151, 9]);
  request.regions = [{ region: "kanto", tier: 1, teams: [], generate: "client", candidates: 2 }];
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results: rows } = await simulateLeagueBatch(engine, request);
  assert.ok(rows.kanto.length >= 1 && rows.kanto.length <= 2);
  assert.equal(new Set(rows.kanto.map(row => row.order.join())).size, rows.kanto.length);
  for (const row of rows.kanto) {
    assert.equal(row.source, "client");
    assert.equal(row.order.length, row.team.length);
    assert.ok(row.order.length <= 6);
    assert.ok(row.team.filter(mon => data.pokemon[mon.id]?.legendary || data.pokemon[mon.id]?.mythical).length <= 1);
    assert.equal(new Set(row.order).size, row.order.length);
  }
});

test("league sim：合众全通六名成员，重复种子复现且沙箱不修改存档", options, async () => {
  const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("unova", 3, [445, 448, 373, 376, 149, 94]);
  request.seeds = 2;
  for (const mon of request.save.mons) {
    mon.statMult = 100;
    mon.hpMult = 100;
  }
  request.save.adv.badges = [];
  request.save.adv.unlocked = 1;
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const snapshot = JSON.stringify([request, engine.game.Game.S]);
  const { Adventure, Game } = engine.game;
  const step = Adventure.step;
  const turnsByRun = [];
  let turns = 0;
  Adventure.step = () => {
    const battle = Game.S.adv.battle;
    const events = step();
    if (events.some(event => event.type === "victory")) turns += battle.turn;
    if (events.some(event => event.type === "leagueEliteDone")) {
      turnsByRun.push(turns);
      turns = 0;
    }
    return events;
  };
  const result = await simulateLeagueBatch(engine, request);
  const [row] = result.results.unova;
  assert.equal(row.clears, 2);
  assert.equal(row.mostCommonFurthest, 6);
  assert.deepEqual(row.runs.map(run => run.turns), turnsByRun);
  for (const run of row.runs) {
    assert.equal(run.cleared, true);
    assert.equal(run.battlesWon, 6);
    assert.equal(run.furthest, 6);
    assert.ok(run.worstHp > 0 && run.worstHp <= run.avgHp && run.avgHp <= 1);
    assert.ok(Number.isInteger(run.turns) && run.turns > 0);
  }
  assert.deepEqual(await simulateLeagueBatch(engine, request), result);
  assert.equal(JSON.stringify([request, engine.game.Game.S]), snapshot);
});

test("精英联盟按阿尔宙斯的实战形态计算终局血量", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const ally = id => ({ id, uid: "arc-test-" + id, level: 100, rank: 5 });
  const team = [493, 445, 376].map(ally);
  const order = team.map(mon => mon.uid);
  const request = { mode: "league", asOf: Date.parse("2026-12-31T14:00:00+08:00"), seeds: 2,
    regions: [{ region: "kanto", tier: 1, teams: [{ team, order }] }],
    save: { v: 2, trainer: { id: "test", since: 1700000000000 }, team: order,
      mons: [...team, ...Array.from({ length: 17 }, (_, i) => ally(49301 + i))],
      adv: { chapter: 13, unlocked: 20, badges: ["Maître", "Forêt"], layout: 6, nodes: [], node: 0 } } };
  const engine = loadEngine(source, request);
  const { Game, Adventure } = engine.game;
  const step = Adventure.step;
  let switchedDefeats = 0;
  Adventure.step = () => {
    const active = Game.S.adv.face?.uid;
    const events = step();
    if (active && events.some(event => event.type === "defeat" && Object.hasOwn(event.before, active))) switchedDefeats++;
    return events;
  };
  const { results: { kanto: [row] } } = await simulateLeagueBatch(engine, request);
  assert.ok(switchedDefeats > 0);
  assert.ok(row.runs.every(run => run.worstHp === 0 && run.avgHp >= 0 && run.avgHp <= 1));
});

test("league sim：合众第六位僵局使用 defeat.before，汇总每场血量和回合", options, async () => {
  const { simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("unova", 1, [445, 448, 373, 376, 149, 94]);
  const memberCount = data.league.regions.unova.members.length;
  for (const mon of request.save.mons) {
    mon.statMult = 100;
    mon.hpMult = 100;
  }
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, Game, CONFIG } = engine.game;
  const step = Adventure.step;
  const hp = [];
  let turns = 0;
  let terminal = false;
  Adventure.step = () => {
    assert.equal(terminal, false, "must stop before the client retries the league");
    const battle = Game.S.adv.battle;
    const events = step();
    if (hp.length === memberCount - 1 && events.some(event => event.type === "battleStart")) {
      Game.S.adv.battle.turn = CONFIG.MAX_ROUNDS;
      for (const mon of Game.teamMons()) mon.hp = Math.floor(Game.maxHp(mon) / 2);
    }
    const outcome = events.find(event => event.type === "victory" || event.type === "defeat");
    if (outcome) {
      const party = Game.teamMons();
      const maxHp = party.reduce((sum, mon) => sum + Game.maxHp(mon), 0);
      hp.push(party.reduce((sum, mon) => sum
        + (outcome.type === "defeat" ? outcome.before[mon.uid] : Game.curHp(mon)), 0) / maxHp);
      turns += battle.turn;
      terminal = outcome.type === "defeat";
      if (terminal) {
        assert.equal(outcome.reason, "stall");
        assert.ok(party.every(mon => Game.curHp(mon) === Game.maxHp(mon)));
      }
    }
    return events;
  };
  const { results: [row] } = await simulateLeague(engine, request);
  assert.equal(terminal, true);
  assert.equal(hp.length, 6);
  assert.ok(hp.at(-1) > 0 && hp.at(-1) < 1);
  assert.deepEqual(row.runs[0], {
    cleared: false, battlesWon: memberCount - 1, furthest: 6,
    worstHp: Math.min(...hp), avgHp: hp.reduce((sum, value) => sum + value, 0) / 6, turns,
  });
});

test("league sim：候选评分覆盖成员完整队伍，冠军权重为二并保留最佳物种个体", options, async () => {
  const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("unova", 1, [445, 448, 373, 376, 149, 94, 445]);
  request.save.mons[0].rank = 0;
  request.save.mons.at(-1).shiny = true;
  request.save.mons.push({ id: 248, uid: "u7", level: 99, rank: 5 });
  request.regions = [{ region: "unova", tier: 1, teams: [], generate: "client", candidates: 1 }];
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, Game } = engine.game;
  const counterParts = Adventure.counterParts;
  const counterTeam = Adventure.counterTeam;
  const eliteTeam = Game.eliteTeam;
  const calls = [];
  const expectedFoes = data.league.regions.unova.members.flatMap(member =>
    member.team.map(id => ({ id, level: 100, boss: false })));
  const best = Game.getMon("u6");
  const expectedValue = data.league.regions.unova.members.reduce((sum, member) => sum
    + member.team.reduce((total, id) => total + counterParts(best, { id, level: 100, boss: false }).value, 0)
      / member.team.length * (member.champion ? 2 : 1), 0) / 7;
  let normalized = false;
  Adventure.counterParts = (mon, foe) => {
    if (mon.uid === "u6") calls.push({ ...foe });
    return counterParts(mon, foe);
  };
  Adventure.counterTeam = (pool, size, legends) => {
    assert.equal(size, 6);
    assert.equal(legends, 1);
    assert.equal(pool.some(mon => mon.uid === "u0"), false);
    assert.equal(pool.some(mon => mon.uid === "u7"), false);
    assert.ok(pool.every(mon => Number(mon.level) >= 100));
    assert.ok(Math.abs(pool.find(mon => mon.uid === "u6").value - expectedValue) < 1e-10);
    return counterTeam(pool, size, legends);
  };
  Game.eliteTeam = order => {
    normalized = true;
    return eliteTeam(order);
  };
  const { results } = await simulateLeagueBatch(engine, request);
  assert.deepEqual(calls, expectedFoes);
  assert.equal(normalized, true);
  assert.equal(results.unova.length, 1);
  assert.ok(results.unova[0].order.includes("u6"));
});

test("league sim：批量汇总失败众数、排序及逐队进度，单区支持扁平请求", async () => {
  const { simulateLeagueBatch, simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const run = (cleared, furthest, worstHp, avgHp, turns) => ({
    cleared, battlesWon: cleared ? 6 : furthest - 1, furthest, worstHp, avgHp, turns,
  });
  const runs = [
    run(true, 6, 0.2, 0.6, 10), run(false, 4, 0.1, 0.4, 15), run(true, 6, 0.3, 0.7, 20),
    run(false, 2, 0.05, 0.2, 5), run(false, 4, 0.15, 0.5, 10), run(true, 6, 0.4, 0.6, 12),
  ];
  const request = makeLeagueRequest("unova", 1, [445]);
  request.seeds = 6;
  const engine = {
    game: { Game: { stopSaving() {} }, CONFIG: { ELITE: { TIERS: [1, 2, 3, 4, 5] } },
      LegendZones: { leagueMembers: () => data.league.regions.unova.members } },
    assertSnapshot(input) { assert.equal(input.save, request.save); },
    runLegendTrial: () => runs.shift(),
  };
  const { results: [row] } = await simulateLeagueBatch(engine, request).then(batch => ({ results: batch.results.unova }));
  assert.equal(row.clears, 3);
  assert.equal(row.worstHp, 0.05);
  assert.equal(row.avgHp, 0.5);
  assert.equal(row.mostCommonFurthest, 4);

  request.seeds = 1;
  const teams = ["slow", "fast", "average", "healthy", "failed"].map(uid => ({
    team: [{ id: 445, uid, level: 100 }], order: [uid], source: "client",
  }));
  const sortedRuns = [run(true, 6, 0.3, 0.5, 30), run(true, 6, 0.3, 0.5, 10),
    run(true, 6, 0.3, 0.7, 40), run(true, 6, 0.4, 0.4, 50), run(false, 6, 0.9, 0.9, 1)];
  engine.runLegendTrial = () => sortedRuns.shift();
  request.regions[0].teams = teams;
  const progress = [];
  const batch = await simulateLeagueBatch({ load: async () => engine }, request, event => progress.push(event));
  assert.deepEqual(batch.results.unova.map(result => result.order[0]), ["healthy", "average", "fast", "slow", "failed"]);
  assert.deepEqual(progress.map(({ stage, region, tier, teamIndex, teamTotal, done, total }) =>
    [stage, region, tier, teamIndex, teamTotal, done, total]), teams.map((_, index) => ["league", "unova", 1, index, 5, index + 1, 5]));
  assert.deepEqual(progress.map(event => event.result.order[0]), teams.map(team => team.order[0]));
  engine.runLegendTrial = () => run(true, 6, 0.8, 0.9, 10);
  const singleProgress = [];
  const single = await simulateLeague(engine, { ...request, regions: undefined, region: "unova", tier: 1, teams: [teams[0]] }, event => singleProgress.push(event));
  assert.equal(single.results.length, 1);
  assert.equal(singleProgress[0].completed, 1);
  assert.equal(singleProgress[0].total, 1);
});

test("league sim：拒绝无效请求及快照不匹配", async () => {
  const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
  const request = makeLeagueRequest("kanto", 1, [445]);
  const engine = { game: { CONFIG: { ELITE: { TIERS: [1, 2, 3, 4, 5] } } }, assertSnapshot() {} };
  for (const [patch, message] of [[{ save: null }, /save/], [{ asOf: NaN }, /asOf/],
    [{ seeds: 0 }, /seeds/], [{ seeds: 1.5 }, /seeds/], [{ regions: null }, /regions/],
    [{ regions: [{ region: "missing", tier: 1, teams: [] }] }, /region/],
    [{ regions: [{ region: "kanto", tier: 6, teams: [] }] }, /tier/],
    [{ regions: [{ region: "kanto", tier: 1, teams: null }] }, /teams/]]) {
    await assert.rejects(simulateLeagueBatch(engine, { ...request, ...patch }), message);
  }
  engine.assertSnapshot = () => { throw new Error("save snapshot mismatch"); };
  await assert.rejects(simulateLeagueBatch(engine, request), /save snapshot/);
});

test("league sim：入口拒绝、队伍替换与无法结束均报告 BLOCKED", options, async () => {
  const { simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448]);
  const source = fs.readFileSync(bundle, "utf8");
  const denied = loadEngine(source, request);
  denied.game.Adventure.startLeague = () => false;
  await assert.rejects(simulateLeague(denied, request), /BLOCKED.*startLeague/);
  const replaced = loadEngine(source, request);
  const startLeague = replaced.game.Adventure.startLeague;
  replaced.game.Adventure.startLeague = (region, tier) => {
    const entered = startLeague(region, tier);
    replaced.game.Game.S.road = ["u1"];
    return entered;
  };
  await assert.rejects(simulateLeague(replaced, request), /BLOCKED.*requested.*active/);
  const stuck = loadEngine(source, request);
  stuck.game.Adventure.step = () => [];
  await assert.rejects(simulateLeague(stuck, request), /BLOCKED.*exceeded.*Adventure.step/);
});

test("league seed helpers：全通关回退成员数并保持排序", async () => {
  const { leagueTeamResult, sortLeagueResults } = await import("../underground-predictor/league-sim.mjs");
  const run = (cleared, furthest, worstHp, avgHp, turns) => ({
    cleared, battlesWon: cleared ? 6 : furthest - 1, furthest, worstHp, avgHp, turns,
  });
  const entry = { memberCount: 5 };
  const runs = [run(true, 6, 0.8, 0.9, 10), run(true, 6, 0.7, 0.8, 12)];
  const row = leagueTeamResult(entry, { team: [], order: ["a"], source: "client" }, runs, 2);
  assert.equal(row.mostCommonFurthest, 5);
  assert.equal(row.source, "client");
  assert.equal(row.clears, 2);
  assert.equal(row.worstHp, 0.7);
  assert.equal(row.avgHp, (0.9 + 0.8) / 2);
  assert.deepEqual(row.runs, runs);
  assert.equal(leagueTeamResult(entry, { team: [], order: ["b"] }, runs, 2).source, "league");
  const slow = { order: ["slow"], clears: 2, worstHp: 0.5, avgHp: 0.7, runs: [run(true, 6, 0.5, 0.7, 30)] };
  const fast = { order: ["fast"], clears: 2, worstHp: 0.5, avgHp: 0.7, runs: [run(true, 6, 0.5, 0.7, 20)] };
  const best = { order: ["best"], clears: 3, worstHp: 0.2, avgHp: 0.4, runs: [run(true, 6, 0.2, 0.4, 40)] };
  assert.deepEqual(sortLeagueResults([slow, fast, best]).map(result => result.order[0]), ["best", "fast", "slow"]);
});

test("league seed helpers：准备、单种子模拟与单区结果一致", options, async () => {
  const {
    prepareLeagueEntry, simulateLeagueRuns, leagueTeamResult, validateLeagueRequest, simulateLeague,
  } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  request.seeds = 2;
  const source = fs.readFileSync(bundle, "utf8");
  const loaded = loadEngine(source, request);
  loaded.assertSnapshot(request);
  const entry = prepareLeagueEntry(loaded, request, request.regions[0]);
  assert.equal(entry.memberCount, data.league.regions.kanto.members.length);
  const runs = simulateLeagueRuns(loaded, entry, entry.teams[0].order, [0, 1], null);
  const expected = (await simulateLeague(loaded, request)).results[0];
  assert.deepEqual(leagueTeamResult(entry, entry.teams[0], runs, 2), expected);
  assert.doesNotThrow(() => validateLeagueRequest(request));
  assert.throws(() => validateLeagueRequest({ ...request, seeds: 0 }), /seeds/);
});
