const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../legend-controller.js");

function legendTeam(seeds, uid = "recommended") {
  const runs = Array.from({ length: seeds }, (_, index) => ({ win: index % 2 === 0, hp: 0.5 }));
  return { order: [uid], seeds, runs, wins: Math.ceil(seeds / 2), worstHp: 0.5, avgHp: 0.5 };
}

function leagueTeam(seeds) {
  const leagueRuns = Array.from({ length: seeds }, (_, index) => ({
    cleared: index % 2 === 0, furthest: index < 5 ? 2 : 3, worstHp: 0.25, avgHp: 0.5, turns: 12,
  }));
  return { order: ["recommended"], seeds, leagueRuns, clears: Math.ceil(seeds / 2),
    worstHp: 0.25, avgHp: 0.5, mostCommonFurthest: seeds <= 5 ? 2 : 3 };
}

function controllerOf(options) {
  return create({
    signature: save => save.box,
    targets: save => save.rows,
    now: () => 1,
    ...options,
  });
}

const legendTarget = { zone: 250, boss: 250, region: "johto", nextTier: 1 };
const legendSave = { box: "box", rows: [legendTarget] };

for (const [zone, makeTeam, metric, complete] of [
  [250, legendTeam, "wins", "scan"],
  ["kanto", leagueTeam, "clears", "force"],
  [71501, legendTeam, "wins", "recommend"],
]) {
  test("five-run preview can be completed with " + complete, async () => {
    const row = { ...legendTarget, zone, region: typeof zone === "string" ? zone : zone === 71501 ? "mega" : "johto" };
    const settings = { seeds: 16, candidates: 2, region: row.region };
    const requested = [];
    const writes = [];
    const controller = controllerOf({
      storage: {
        get: async () => ({ legendSettings: settings }),
        set: async value => writes.push(value),
      },
      computeScan: async (_save, { seeds, candidates }, publish, { cached, force }) => {
        requested.push({ seeds, candidates, force });
        const result = cached[zone]?.teams ? cached[zone] : { tier: 1, teams: [makeTeam(seeds)] };
        publish({ done: 1 }, { [zone]: result });
        assert.equal(controller.snapshot().resultsByTier[zone][1].teams[0].seeds, seeds);
        assert.equal(controller.snapshot().results[zone].preview, seeds === 5 ? true : undefined);
        return { [zone]: result };
      },
      computeZone: async (_save, _zone, _tier, { seeds, candidates }) => {
        requested.push({ seeds, candidates, force: undefined });
        return { teams: [makeTeam(seeds)] };
      },
    });
    controller.updateSave({ ...legendSave, rows: [row] });
    const preview = await controller.scan({ preview: true });
    assert.deepEqual(preview.settings, { ...settings, sort: "region" });
    assert.equal(preview.status, "ready", preview.error);
    assert.equal(preview.stale, false);
    assert.equal(preview.staleTeamsByTier[zone]?.[1], undefined);
    assert.equal(preview.results[zone].preview, true);
    assert.equal(preview.resultsByTier[zone][1].teams[0].seeds, 5);
    assert.equal(preview.results[zone].teams[0][metric], 3);
    assert.deepEqual(writes, []);

    const final = complete === "recommend" ? await controller.recommend(zone, 1)
      : await (complete === "force" ? controller.scan({ force: true }) : controller.scan());
    assert.equal(final.status, "ready", final.error);
    assert.equal(final.results[zone].preview, undefined);
    assert.equal(final.resultsByTier[zone][1].teams[0].seeds, 16);
    assert.equal(final.results[zone].teams[0][metric], 8);
    assert.deepEqual(requested, [{ seeds: 5, candidates: 2, force: undefined },
      { seeds: 16, candidates: 2, force: complete === "force" ? true : undefined }]);
  });
}

test("short preview recommendations retain full current-team metrics and their actual sample count", async () => {
  const current = legendTeam(20, "current");
  const controller = controllerOf({
    computeZone: async () => ({ current, warnings: ["synthetic warning"] }),
    computeScan: async (_save, _settings, _publish, { cached }) => ({
      250: { ...cached[250], teams: [{ ...legendTeam(3), seeds: 5 }] },
    }),
  });
  controller.updateSave(legendSave);
  controller.setSeeds(20);
  await controller.evaluate(250, 1);
  const preview = await controller.scan({ preview: true });
  assert.equal(preview.resultsByTier[250][1].preview, true);
  assert.equal(preview.results[250].teams[0].seeds, 3);
  assert.equal(preview.results[250].teams[0].wins, 2);
  assert.deepEqual(preview.results[250].current, current);
  assert.deepEqual(preview.results[250].warnings, ["synthetic warning"]);
  assert.equal((await controller.evaluate(250, 1)).results[250].preview, true);
});

test("a preview keeps the current-team evaluation if the cache loads during simulation", async () => {
  const load = Promise.withResolvers();
  const simulation = Promise.withResolvers();
  const current = legendTeam(20, "current");
  const controller = controllerOf({
    cache: { load: () => load.promise },
    evaluationSignature: save => save.box,
    computeScan: () => simulation.promise,
  });
  controller.setSeeds(20);
  controller.updateSave(legendSave);
  const pending = controller.scan({ preview: true });
  load.resolve({ version: 1, entries: [{ zone: 250, tier: 1, key: "1:box", evaluationKey: "box",
    result: { tier: 1, current, warnings: ["synthetic warning"] } }] });
  await new Promise(setImmediate);
  simulation.resolve({ 250: { tier: 1, teams: [legendTeam(5)] } });
  const preview = await pending;
  assert.equal(preview.results[250].preview, true);
  assert.deepEqual(preview.results[250].current, current);
  assert.deepEqual(preview.results[250].warnings, ["synthetic warning"]);
});

test("a cancelled preview keeps completed targets and preserves longer cached results on reload", async () => {
  const save = { ...legendSave, rows: [legendTarget, { ...legendTarget, zone: 249 }] };
  const full = { tier: 1, teams: [legendTeam(20)] };
  let stored = { version: 1, entries: [{ zone: 250, tier: 1, key: "1:box", result: full }] };
  const cache = { load: async () => stored, save: async value => { stored = structuredClone(value); } };
  let tick;
  const controller = controllerOf({ cache, computeScan: (_save, { seeds }, publish, { signal }) => new Promise((resolve, reject) => {
    tick = () => {
      publish({ zone: 250, teamCompleted: 1, teamTotal: 1 }, { 250: { tier: 1, teams: [legendTeam(seeds)] } });
      publish({ zone: 249, teamCompleted: 1, teamTotal: 1 }, { 249: { tier: 1, teams: [legendTeam(seeds)] } });
    };
    signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  }) });
  controller.updateSave(save);
  await new Promise(setImmediate);
  const pending = controller.scan({ preview: true });
  tick();
  assert.equal(controller.snapshot().resultsByTier[250][1].teams[0].seeds, 10);
  assert.equal(controller.snapshot().resultsByTier[249][1].preview, true);
  controller.setSeeds(20);
  await pending;
  tick();
  assert.equal(controller.snapshot().results[250].teams[0].seeds, 20);
  assert.equal(controller.snapshot().results[249].preview, true);
  assert.equal(controller.snapshot().stale, false);
  const restored = controllerOf({ cache });
  restored.setSeeds(20);
  restored.updateSave(save);
  await new Promise(setImmediate);
  assert.deepEqual(restored.snapshot().results[250], full);
  assert.equal(restored.snapshot().results[249].teams[0].seeds, 5);
  assert.equal(restored.snapshot().results[249].preview, true);
  assert.equal(restored.snapshot().stale, false);
});

test("preview availability stays scoped to its candidate settings and tier", async () => {
  const save = { ...legendSave, rows: [{ ...legendTarget }] };
  const controller = controllerOf({ retainHistory: true, computeScan: async (next, { seeds, candidates }) => ({
    250: { tier: next.rows[0].nextTier, teams: [legendTeam(seeds, "team-" + candidates)] },
  }) });
  controller.updateSave(save);
  assert.equal((await controller.scan({ preview: true })).stale, false);
  assert.equal(controller.setCandidates(2).staleTeamsByTier[250][1], true);
  assert.equal(controller.setRegion("kanto").stale, true);
  assert.equal(controller.setRegion("johto").stale, true);
  controller.updateSave({ ...save, rows: [{ ...legendTarget, nextTier: 2 }] });
  const advanced = await controller.scan({ preview: true });
  assert.equal(advanced.stale, false);
  assert.equal(advanced.resultsByTier[250][1].preview, true);
  assert.equal(advanced.resultsByTier[250][2].preview, true);
  assert.deepEqual(advanced.resultsByTier[250][2].teams[0].order, ["team-2"]);
});

test("a preview that finishes before cache load preserves the stored full sample", async () => {
  const load = Promise.withResolvers();
  const writes = [];
  const full = { tier: 1, teams: [leagueTeam(20)] };
  const save = { box: "box", rows: [{ ...legendTarget, zone: "kanto", region: "kanto" }] };
  const controller = controllerOf({
    cache: { load: () => load.promise, save: async value => writes.push(value) },
    computeScan: async (_save, { seeds }) => ({ kanto: { tier: 1, teams: [leagueTeam(seeds)] } }),
  });
  controller.setSeeds(20);
  controller.updateSave(save);
  await controller.scan({ preview: true });
  assert.equal(writes.length, 0);
  load.resolve({ version: 1, entries: [{ zone: "kanto", tier: 1, key: "1:box", result: full }] });
  await new Promise(setImmediate);
  assert.deepEqual(controller.snapshot().results.kanto, full);
  assert.deepEqual(writes.at(-1).entries[0].result, full);
});

test("reusing a copied league result preserves its full status and untrimmed runs", async () => {
  const full = { tier: 1, teams: [leagueTeam(20)] };
  const save = { box: "box", rows: [{ ...legendTarget, zone: "kanto", region: "kanto" }] };
  let stored = { version: 1, entries: [{ zone: "kanto", tier: 1, key: "1:box", result: full }] };
  const cache = { load: async () => stored, save: async data => { stored = structuredClone(data); } };
  const controller = controllerOf({ cache, computeScan: async (_save, { seeds }, _publish, { cached }) => ({
    kanto: structuredClone(cached.kanto ?? { tier: 1, teams: [leagueTeam(seeds)] }),
  }) });
  controller.updateSave(save);
  await new Promise(setImmediate);
  const preview = await controller.scan({ preview: true });
  assert.equal(preview.results.kanto.preview, undefined);
  assert.equal(preview.results.kanto.teams[0].seeds, 10);
  await controller.scan();
  await new Promise(setImmediate);
  assert.deepEqual(stored.entries[0].result, full);
  assert.deepEqual(controller.setSeeds(20).results.kanto, full);
});

test("a new league tier makes the previous preview coverage stale even with the same roster", async () => {
  const target = { zone: "kanto", region: "kanto", nextTier: 1, members: [{ leader: "synthetic" }] };
  const controller = controllerOf({ retainHistory: true, computeScan: async (_save, { seeds }) => ({
    kanto: { tier: 1, teams: [leagueTeam(seeds)] },
  }) });
  controller.updateSave({ box: "box", rows: [target] });
  assert.equal((await controller.scan({ preview: true })).stale, false);
  const advanced = controller.updateSave({ box: "box", rows: [{ ...target, nextTier: 2 }] });
  assert.equal(advanced.stale, true);
  assert.equal(advanced.resultsByTier.kanto[1].preview, true);
  assert.equal(advanced.resultsByTier.kanto[2], undefined);
});

test("previewing a different region leaves stale full results outside that region untouched", async () => {
  const kanto = { ...legendTarget, zone: 144, region: "kanto" };
  const controller = controllerOf({ computeScan: async (_save, { seeds, region }) => {
    const target = region === "johto" ? legendTarget : kanto;
    return { [target.zone]: { tier: 1, teams: [legendTeam(seeds)] } };
  } });
  controller.updateSave({ ...legendSave, rows: [legendTarget, kanto] });
  controller.setRegion("kanto");
  await controller.scan();
  controller.setSeeds(20);
  controller.setRegion("johto");
  const preview = await controller.scan({ preview: true });
  assert.equal(preview.stale, false);
  assert.equal(preview.resultsByTier[144][1].preview, undefined);
  assert.equal(preview.staleTeamsByTier[144][1], true);
  assert.equal(controller.setRegion("kanto").stale, true);
});
