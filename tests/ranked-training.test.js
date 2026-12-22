const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");

function requestFor(tab, target, mons) {
  return {
    mode: "training", tab, ...target, tier: 1, tiers: ["common"], seeds: 10,
    asOf: Date.parse("2026-12-12T12:00:00Z"), timeZone: "Asia/Shanghai",
    save: { v: 2, mons, team: [], eventTeams: {} },
  };
}

function syntheticLegend(mons) {
  const request = requestFor("legend", { zone: 250 }, mons);
  const zone = { id: 250 };
  const trials = [];
  let activeSeed;
  let inSandbox = false;
  const Game = {
    S: { ...structuredClone(request.save), adv: { badges: [] }, dex: {} },
    DEX: Object.fromEntries(mons.map(mon => [mon.id, {}])),
    can: mon => mon.uid === "locked" ? "region locked" : null,
    eliteTeam: order => order,
    getMon: uid => Game.S.mons.find(mon => mon.uid === uid),
    maxHp: () => 1,
    curHp: () => 1,
    owns: () => true,
    teamMons: () => Game.S.team.map(Game.getMon),
    tierOf: id => ({ key: id === 1 || id === 5 ? "rare" : "common" }),
    sandbox(save, callback) {
      assert.equal(inSandbox, false, "the client rejects nested sandboxes");
      const original = Game.S;
      Game.S = save;
      inSandbox = true;
      try {
        return callback();
      } finally {
        Game.S = original;
        inSandbox = false;
      }
    },
  };
  const engine = {
    game: {
      Game,
      CONFIG: { UNDERGROUND: { OPEN_BADGE: "Maître" }, ELITE: {} },
      LegendZones: { get: id => id === zone.id ? zone : undefined, eliteFoe: () => zone.id },
      Adventure: {
        ensure: () => Game.S.adv,
        counterParts(mon) {
          const value = { bench: 1, starter: 2, attack: 3, locked: 4, rare: 5 }[mon.uid];
          return { value, dot: 0, para: 0 };
        },
        counterTeam: pool => pool.sort((left, right) => right.value - left.value).slice(0, 1).map(mon => mon.uid),
        startZone() {
          Game.S.adv.battle = { turn: 0 };
          return true;
        },
        step() {
          const [{ uid, level, rank }] = Game.teamMons();
          trials.push({ uid, level, rank, seed: activeSeed });
          const wins = uid === "starter" ? 2 : rank === 1 ? 7 : 9;
          const won = Number(activeSeed.split("|").at(-1)) < wins;
          return [won ? { type: "victory" } : { type: "defeat", before: { [uid]: 0 } }];
        },
      },
    },
    assertSnapshot(input) { assert.equal(input.save, request.save); },
    runLegendTrial(seed, callback) {
      activeSeed = seed;
      return Game.sandbox(structuredClone(Game.S), callback);
    },
    teamCache: {
      select: () => assert.fail("training must not use the official candidate cache"),
      run: () => assert.fail("training must not use the official battle cache"),
    },
    hash: "a".repeat(64),
  };
  return { engine, request, trials };
}

test("ranked training compares actual replacements on paired seeds and reuses an unchanged team", async () => {
  const { simulateRankedTraining } = await import("../underground-predictor/ranked-training.mjs");
  const { engine, request, trials } = syntheticLegend([
    { uid: "starter", id: 1, level: 100, rank: 5 },
    { uid: "attack", id: 2, level: 40, rank: 1, shiny: true },
    { uid: "bench", id: 3, level: 30, rank: 5 },
    { uid: "locked", id: 4, level: 10, rank: 1 },
    { uid: "rare", id: 5, level: 10, rank: 1 },
  ]);
  const savedState = engine.game.Game.S;
  const snapshot = structuredClone(savedState);
  const events = [];
  const result = await simulateRankedTraining(engine, request, event => events.push(event));
  assert.equal(result.base, 2);
  assert.equal(result.n, 10);
  assert.deepEqual(result.counts, { level: 2, rank: 1 });
  const comparisons = rows => rows.map(({ uid, before, after, delta }) => [uid, before, after, delta]);
  assert.deepEqual(comparisons(result.level), [["attack", 2, 7, 50], ["bench", 2, 2, 0]]);
  assert.deepEqual(comparisons(result.rank), [["attack", 7, 9, 20]]);
  assert.equal(trials.length, 30);
  assert.deepEqual(trials.map(({ uid, level, rank }) => [uid, level, rank]), [
    ...Array.from({ length: 10 }, () => ["starter", 100, 5]),
    ...Array.from({ length: 10 }, () => ["attack", 100, 1]),
    ...Array.from({ length: 10 }, () => ["attack", 100, 2]),
  ]);
  const seeds = rows => rows.map(row => row.seed);
  assert.equal(new Set(seeds(trials.slice(0, 10))).size, 10);
  assert.deepEqual(seeds(trials.slice(10, 20)), seeds(trials.slice(0, 10)));
  assert.deepEqual(seeds(trials.slice(20)), seeds(trials.slice(0, 10)));
  assert.strictEqual(engine.game.Game.S, savedState);
  assert.deepEqual(savedState, snapshot);
  assert.equal(request.save.mons[1].level, 40);
  assert.equal(events.at(-1).stage, "training");
  assert.equal(events.at(-1).completed, events.at(-1).total);
});

test("ranked training describes absence of a legal baseline without inventing a win rate", async () => {
  const { simulateRankedTraining } = await import("../underground-predictor/ranked-training.mjs");
  const { engine, request } = syntheticLegend([{ uid: "attack", id: 2, level: 40, rank: 1 }]);
  const result = await simulateRankedTraining(engine, request);
  assert.equal(result.base, null);
  assert.deepEqual(result.level, []);
  assert.equal(result.counts.level, 1);
});

test("ranked training rejects out-of-contract requests before simulating", async () => {
  const { simulateRankedTraining } = await import("../underground-predictor/ranked-training.mjs");
  const { engine, request, trials } = syntheticLegend([]);
  for (const invalid of [
    { tab: "tower" }, { seeds: 1 }, { zone: "250" }, { tier: 99 },
    { tab: "league", region: "toString" }, { tiers: "common" }, { tiers: ["missing"] },
    { save: [] }, { asOf: NaN }, { build: "f".repeat(64) }, { build: [engine.hash] }, { timeZone: "missing" },
  ]) {
    await assert.rejects(simulateRankedTraining(engine, { ...request, ...invalid }));
  }
  assert.deepEqual(trials, []);
});

test("local client runs legend, Mega and league training with a synthetic Box", {
  skip: !fs.existsSync(bundle),
}, async () => {
  const { simulateRankedTraining } = await import("../underground-predictor/ranked-training.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  for (const [tab, target] of [["legend", { zone: 250 }], ["legend", { zone: 71501 }], ["league", { region: "kanto" }]]) {
    const mons = [464, 369, 526, 248, 409, 377].map(id => ({ uid: "m" + id, id, level: 100, rank: 5 }));
    const request = { ...requestFor(tab, target, [...mons, { uid: "m445", id: 445, level: 85, rank: 3 }]), tiers: [] };
    const engine = loadEngine(source, { ...request, mode: tab });
    const savedState = engine.game.Game.S;
    const snapshot = JSON.stringify(savedState);
    const result = await simulateRankedTraining(engine, request);
    assert.equal(result.n, 10);
    assert.ok(Number.isInteger(result.base) && result.base >= 0 && result.base <= 10);
    assert.deepEqual(result.level.map(row => row.uid), ["m445"]);
    assert.deepEqual(result.rank.map(row => row.uid), ["m445"]);
    assert.equal(result.rank[0].before, result.level[0].after);
    assert.strictEqual(engine.game.Game.S, savedState);
    assert.equal(JSON.stringify(savedState), snapshot);
  }
});
