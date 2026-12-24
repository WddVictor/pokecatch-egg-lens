const { test } = require("node:test");
const assert = require("node:assert/strict");
const wire = require("../save-wire.js");
const requestShape = require("../underground-request.js");

const asOf = Date.parse("2026-12-19T12:00:00Z");
const baseRequest = { theme: "crystal", start: 25, asOf, seeds: 16 };
const box = size => Array.from({ length: size }, (_, index) =>
  ({ id: index + 1, uid: `mon-${index + 1}`, level: 100, rank: 0 }));

function syntheticGame(mons, under) {
  return {
    Game: {
      S: { mons, under },
      DEX: Object.fromEntries(mons.map(mon => [mon.id, { types: ["rock"] }])),
      statsOf: mon => ({ hp: 100, atk: mon.id * mon.level, spa: 1, def: 100, spd: 100 }),
      bestMoveAgainst: () => ({ power: 50, type: "rock", cat: "phys" }),
      holdsOne: (uids, mon) => uids.includes(mon.uid),
    },
    Underground: {
      themeOf: key => ({ key, types: ["rock"] }), starts: () => [1, 25],
      why: () => null, unlocked: () => true, slotsMax: () => 2, left: () => 2,
      canSend: () => null,
    },
    CONFIG: { UNDERGROUND: { FLOORS: 500 } },
  };
}

test("single-slot preview uses five real trials and shares their seed prefix and native cache with the full scan", async () => {
  const { solve, normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const { createTrialSimulation } = await import("../underground-predictor/trial-cache.mjs");
  const { createTeamCache } = await import("../underground-predictor/team-cache.mjs");
  const save = { mons: box(24), under: {} };
  const request = options => normalizeRequest({ ...baseRequest, save, ...options }, wire, requestShape);
  const runs = createTrialSimulation("fixture", [], async (_team, _theme, start, seeds, tick) =>
    seeds.map(seed => {
      tick();
      return start + Number(seed.split("-").at(-1));
    }), () => {});
  const engine = { game: syntheticGame(save.mons, save.under), hash: "fixture", teamCache: createTeamCache(),
    simulateBatch: runs.simulateBatch };

  const previewRequest = request({ preview: true });
  assert.equal(previewRequest.seeds, 5);
  assert.equal(request().seeds, 16);
  assert.throws(() => request({ seeds: 5 }), /10–60/);
  const preview = await solve(previewRequest, engine);
  assert.equal(preview.preview, true);
  assert.deepEqual(preview.recommended.floors, [26, 27, 28, 29, 30]);
  const full = await solve(request(), engine);
  assert.deepEqual(preview.seeds, full.seeds.slice(0, 5));
  assert.equal(full.recommended.floors.length, 16);
  assert.equal(full.teamsScreened, 48);
  assert.ok(preview.teamsScreened < full.teamsScreened);
  assert.ok(runs.stats.reused >= 5);
  const coldFull = await solve(request(), { ...engine, teamCache: createTeamCache() });
  assert.deepEqual(full, coldFull);
});

test("remaining-slot preview returns five named trials per assigned slot and keeps teams disjoint", async () => {
  const { solve, normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const save = { mons: box(15), under: { next: ["crystal", "flooded"] } };
  const input = { mode: "remaining", save, asOf, seeds: 16, starts: { 1: 25 } };
  const game = syntheticGame(save.mons, save.under);
  const trialKeys = new Set();
  const simulate = async (_team, theme, start, seed) => {
    trialKeys.add(seed);
    return start + Number(seed.split("-").at(-1));
  };
  const stages = [];
  const engine = { game, simulate };
  const preview = await solve(normalizeRequest({ ...input, preview: true }, wire, requestShape), engine,
    progress => stages.push(progress.stage));
  assert.equal(preview.preview, true);
  assert.equal(preview.samples, 5);
  assert.equal(preview.plan.slots.length, 2);
  assert.equal(new Set(preview.plan.slots.flatMap(slot => slot.team.map(mon => mon.uid))).size, 6);
  assert.ok(!stages.includes("refine"));
  for (const slot of preview.plan.slots) {
    assert.equal(slot.seeds.length, 5);
    assert.ok(slot.seeds.every(seed => trialKeys.has(seed)));
    assert.deepEqual(slot.floors, [1, 2, 3, 4, 5].map(offset => slot.start + offset));
  }
  const previewKeys = [...trialKeys];
  trialKeys.clear();
  const full = await solve(normalizeRequest(input, wire, requestShape), engine);
  assert.equal(full.samples, 16);
  assert.ok(full.plan.slots.every(slot => slot.floors.length === 16));
  assert.ok(previewKeys.every(seed => trialKeys.has(seed)));
});

test("training compares legal teams on the same five seeds and ranks against the same trained member", async () => {
  const { simulateUnderTraining } = await import("../underground-predictor/under-training.mjs");
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const mons = box(11);
  for (const mon of mons.slice(0, 4)) mon.rank = 5;
  for (const mon of mons.slice(4)) mon.level = 20;
  const under = {
    day: "2026-12-19", next: ["crystal", "flooded"], used: { "mon-9": 1 },
    slots: [{ bay: 1, theme: "dark", from: 1, start: asOf, team: ["mon-8"], mons: [mons[7]] }],
  };
  const save = { mons, under, candy: { run: { mons: [{ src: "mon-10" }] } }, eventTeams: { "under:1": ["mon-11"] } };
  const request = { ...normalizeRequest({ save, bay: 0, start: 25, asOf }, wire, requestShape), tiers: ["rare"] };
  const game = syntheticGame(mons, under);
  game.Underground.left = () => 0;
  game.Underground.canSend = () => "daily limit";
  game.Game.tierOf = id => ({ key: id >= 5 && id !== 7 ? "rare" : "common" });
  game.Game.holdsOne = (uids, mon) => uids.includes(mon.uid) ||
    (mon.id === 4 && uids.includes("mon-5")) || (mon.id === 5 && uids.includes("mon-4"));
  game.Underground.why = mon => mon.id === 6 ? "unavailable" : null;
  const seedGroups = new Map();
  const progress = [];
  const original = structuredClone(save);
  const result = await simulateUnderTraining({ game,
    simulateBatch: assert.fail,
    async simulate(team, theme, start, seed) {
      assert.equal(theme.key, "crystal");
      assert.equal(start, 25);
      assert.equal(team.length, 3);
      assert.ok(team.every(mon => mon.level === 100 && mon.id <= 5));
      assert.ok(!team.some(mon => mon.id === 4) || !team.some(mon => mon.id === 5));
      const key = team.map(mon => [mon.uid, mon.rank]).join();
      if (!seedGroups.has(key)) seedGroups.set(key, new Set());
      seedGroups.get(key).add(seed);
      return start + Number(seed.split("-").at(-1)) + team.reduce((total, mon) =>
        total + mon.id * 10 + (mon.id === 5 ? 30 : 0) + mon.rank * 2, 0);
    },
  }, request, step => progress.push(step));

  assert.equal(result.base, 148);
  assert.equal(result.n, 5);
  assert.deepEqual(result.level.map(({ uid, before, after, delta, n }) => ({ uid, before, after, delta, n })),
    [{ uid: "mon-5", before: 148, after: 178, delta: 30, n: 5 }]);
  assert.deepEqual(result.rank.map(({ uid, before, after, delta, n }) => ({ uid, before, after, delta, n })),
    [{ uid: "mon-5", before: 178, after: 180, delta: 2, n: 5 }]);
  const [firstSeeds, ...otherSeeds] = seedGroups.values();
  assert.equal(firstSeeds.size, 5);
  assert.ok(otherSeeds.every(seeds => [...seeds].every(seed => firstSeeds.has(seed)) && seeds.size === 5));
  assert.ok(progress.every(step => step.stage === "training"));
  assert.equal(progress[0].completed, 0);
  assert.equal(progress.at(-1).completed, progress.at(-1).total);
  assert.deepEqual(save, original);
});

test("training on an occupied slot evaluates a new deployment using the next theme", async () => {
  const { simulateUnderTraining } = await import("../underground-predictor/under-training.mjs");
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const mons = box(6);
  const expedition = { bay: 0, theme: "dark", from: 1, start: asOf, team: mons.slice(0, 3).map(mon => mon.uid),
    mons: mons.slice(0, 3), res: { floors: 40 } };
  const under = { next: ["crystal"], slots: [expedition] };
  const save = { mons, under };
  const request = { ...normalizeRequest({ save, bay: 0, asOf }, wire, requestShape), start: 25 };
  const game = syntheticGame(mons, under);
  game.Underground.canSend = () => "all occupied";
  const original = structuredClone(expedition);
  const result = await simulateUnderTraining({ game, async simulate(team, theme, start) {
    assert.equal(theme.key, "crystal");
    assert.equal(start, 25);
    assert.deepEqual(team.map(mon => mon.id), [4, 5, 6]);
    return 30;
  } }, request);
  assert.equal(result.base, 30);
  assert.deepEqual(expedition, original);
});

test("training leaves the comparison empty when the box cannot deploy a legal baseline team", async () => {
  const { simulateUnderTraining } = await import("../underground-predictor/under-training.mjs");
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const save = { mons: box(3), under: { next: ["crystal"] } };
  save.mons[2].level = 20;
  const request = normalizeRequest({ save, bay: 0, asOf }, wire, requestShape);
  const game = syntheticGame(save.mons, save.under);
  const result = await simulateUnderTraining({ game, simulate: assert.fail }, request);
  assert.equal(result.base, null);
  assert.deepEqual(result.level, []);
  assert.deepEqual(result.rank, []);
});

test("未入队的新候选不挤掉基准最佳队，同一批未变化的队伍只模拟一次", async () => {
  const { simulateUnderTraining } = await import("../underground-predictor/under-training.mjs");
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const mons = box(6);
  for (const mon of mons) mon.rank = 5;
  mons[0].level = 20;
  const under = { next:["crystal"] };
  const game = syntheticGame(mons, under);
  const request = normalizeRequest({ save:{ mons, under }, bay:0, asOf },wire,requestShape);
  const seen = new Map();
  const result = await simulateUnderTraining({ game, async simulate(team, theme, start, seed) {
    const key = team.map(mon=>mon.id).join();
    if (!seen.has(key)) seen.set(key,seen.size);
    const index = seen.get(key);
    return index === 2 ? 150 : 100;
  } },request);
  assert.equal(result.base,150);
  assert.equal(result.level[0].after,150);
  const calls = [];
  await simulateUnderTraining({ game, async simulate(team, theme, start, seed) {
    const key = JSON.stringify([team.map(mon=>[mon.uid,mon.rank]),seed]);
    calls.push(key);
    return 120;
  } },request);
  assert.equal(calls.length,new Set(calls).size);
});
