const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");

const sim = () => import("../underground-predictor/tower-sim.mjs");
const client = join(__dirname, "../dev/local/pokecatch-app.js");
const clientOptions = { skip: !existsSync(client) };
const candidateIds = rows => rows.map(mon => mon.id);

test("Tower applies eligibility before picking the top three for training and rank", async () => {
  const { candidates } = await sim();
  const mons = [
    { id: 1, level: 80, rank: 3, tier: "rare" },
    { id: 2, level: 80, rank: 3, tier: "rare" },
    { id: 3, level: 80, rank: 3, tier: "rare" },
    { id: 4, level: 80, rank: 2, tier: "common" },
    { id: 5, level: 80, rank: 1, tier: "uncommon" },
    { id: 6, level: 70, rank: 1, tier: "common" },
    { id: 7, level: 80, rank: 0, tier: "uncommon" },
  ];
  const plan = candidates(mons, {
    cap: 100,
    min: 90,
    maxRank: 5,
    score: mon => mon.level * (1 + mon.rank),
    eligible: mon => mon.tier === "common" || mon.tier === "uncommon",
  });

  assert.deepEqual(candidateIds(plan.level).sort(), [4, 5, 6]);
  assert.deepEqual(candidateIds(plan.rank).sort(), [4, 5, 6]);
  assert.deepEqual(plan.counts, { level: 4, rank: 4 });
});

test("Tower keeps the highest rank across grouped forms of different tiers", async () => {
  const { candidates } = await sim();
  const mons = [
    { id: 1, level: 5, rank: 2, tier: "rare" },
    { id: 2, level: 80, rank: 1, tier: "common" },
  ];
  const plan = candidates(mons, {
    cap: 100,
    min: 90,
    maxRank: 5,
    score: mon => mon.level * (1 + mon.rank),
    group: () => "same-species",
    eligible: mon => mon.tier === "common",
  });

  assert.deepEqual(plan, { level: [], rank: [], counts: { level: 0, rank: 0 } });
});

test("Tower measures displacement against the current leader even when its tier is excluded", async () => {
  const { candidates } = await sim();
  const mons = [
    { id: 1, level: 100, rank: 1, modifier: 1.5, tier: "rare" },
    { id: 2, level: 80, rank: 1, modifier: 1.1, tier: "common" },
  ];
  const plan = candidates(mons, {
    cap: 100,
    min: 90,
    maxRank: 5,
    score: mon => Math.round(mon.level * (1 + mon.rank) * mon.modifier),
    group: () => "same-species",
    eligible: mon => mon.tier === "common",
  });

  assert.deepEqual(plan.level, []);
  assert.deepEqual(plan.rank.map(({ id, gain }) => [id, gain]), [[2, 30]]);
  assert.deepEqual(plan.counts, { level: 0, rank: 1 });
});

async function loadTower() {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  return loadEngine(readFileSync(client, "utf8"), {
    mode: "tower",
    asOf: Date.UTC(2026, 11, 18),
    save: {
      mons: [
        { uid: "baseline", id: 6, level: 100, rank: 1 },
        { uid: "rare1", id: 9, level: 79, rank: 1 },
        { uid: "rare2", id: 130, level: 79, rank: 1 },
        { uid: "rare3", id: 149, level: 79, rank: 1 },
        { uid: "common", id: 16, level: 79 },
        { uid: "uncommon", id: 68, level: 79 },
        { uid: "legendary", id: 144, level: 79 },
      ],
    },
  });
}

test("Tower uses native client tiers for both candidate lists", clientOptions, async () => {
  const { prepareTower } = await sim();
  const engine = await loadTower();
  const plan = prepareTower(engine, ["common", "legendary"]);

  assert.deepEqual(candidateIds(plan.level).sort((left, right) => left - right), [16, 144]);
  assert.deepEqual(candidateIds(plan.rank).sort((left, right) => left - right), [16, 144]);
  assert.deepEqual(plan.counts, { level: 2, rank: 2 });
});

test("Tower ignores unknown and duplicate tier keys", clientOptions, async () => {
  const { prepareTower } = await sim();
  const engine = await loadTower();
  const unrestricted = prepareTower(engine);
  const uncommon = prepareTower(engine, ["uncommon", "uncommon", "constructor", "invalid"]);

  assert.deepEqual(candidateIds(uncommon.level), [68]);
  assert.deepEqual(candidateIds(uncommon.rank), [68]);
  assert.deepEqual(prepareTower(engine, []), unrestricted);
  assert.deepEqual(prepareTower(engine, ["constructor", "invalid"]), unrestricted);
});

test("Tower still schedules the full Box baseline when a valid tier has no match", clientOptions, async () => {
  const { prepareTower, runTower, schedule } = await sim();
  const engine = await loadTower();
  const snapshot = JSON.stringify(engine.game.Game.S);
  const unrestricted = schedule(prepareTower(engine, [])).filter(task => task.key === "base");
  const baseline = runTower(engine, unrestricted[0]);
  const plan = prepareTower(engine, ["mega", "unique"]);
  const tasks = schedule(plan);

  assert.deepEqual(plan.level, []);
  assert.deepEqual(plan.rank, []);
  assert.deepEqual(plan.counts, { level: 0, rank: 0 });
  assert.equal(tasks.length, 100);
  assert.deepEqual(tasks, unrestricted);
  assert.ok(baseline.floor > 0);
  assert.deepEqual(runTower(engine, tasks[0]), baseline);
  assert.equal(JSON.stringify(engine.game.Game.S), snapshot);
});
