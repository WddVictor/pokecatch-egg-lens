const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../legend-controller.js");

const firstSave = { adv: { chapter: 1 }, elite: { 250: { t: 1 } } };
const laterSave = { ...firstSave, adv: { chapter: 2 } };
const targetRows = [{ zone: 250, nextTier: 2 }, { zone: 249, nextTier: 1 }];
const initialResults = { 250: { tier: 2, current: null, teams: [] }, 249: { tier: 1, current: null, teams: [] } };

test("legend controller：字符串目标键可扫描和单区计算", async () => {
  const calls = [];
  const controller = create({
    signature: () => "league-save",
    now: () => 1,
    targets: () => [{ zone: "kanto", nextTier: 1 }],
    computeScan: async () => ({ kanto: { tier: 1, teams: [{ order: ["a"], wins: 10 }] } }),
    computeZone: async (_save, region, tier, _settings, _publish, { action }) => {
      calls.push([region, tier, action]);
      return { current: { order: ["a"], wins: 8 } };
    },
  });
  controller.updateSave({});
  const scanned = await controller.scan();
  assert.equal(scanned.results.kanto.teams[0].wins, 10);
  const evaluated = await controller.evaluate("kanto", 1);
  assert.deepEqual(calls, [["kanto", 1, "evaluate"]]);
  assert.equal(evaluated.resultsByTier.kanto[1].current.wins, 8);
});

test("legend controller：字符串目标键支持无阶扫描结果和推荐", async () => {
  const calls = [];
  const controller = create({
    signature: () => "league-save",
    targets: () => [{ zone: "kanto", nextTier: 1 }],
    computeScan: async (_save, _settings, publish) => {
      publish({}, { kanto: { current: { wins: 8 } } });
      assert.equal(controller.snapshot().resultsByTier.kanto[1].current.wins, 8);
      return { kanto: { current: { wins: 8 } } };
    },
    computeZone: async (_save, zone, tier, _settings, _publish, { action }) => {
      calls.push([zone, tier, action]);
      return { teams: [{ wins: 10 }] };
    },
  });
  controller.updateSave({});
  const scanned = await controller.scan();
  assert.equal(scanned.resultsByTier.kanto[1].current.wins, 8);
  const recommended = await controller.recommend("kanto", 1);
  assert.deepEqual(calls, [["kanto", 1, "recommend"]]);
  assert.equal(recommended.resultsByTier.kanto[1].current.wins, 8);
  assert.equal(recommended.resultsByTier.kanto[1].teams[0].wins, 10);
});

test("排序偏好可恢复，切换时继续当前扫描并保留结果", async () => {
  const { promise, resolve } = Promise.withResolvers();
  let stored = { legendSettings: { sort: "win-desc" } };
  let signal;
  const controller = makeController({
    storage: { get: async () => stored, set: async value => { stored = value; } },
    computeScan: async (_save, _settings, _publish, options) => {
      signal = options.signal;
      return promise;
    },
  });
  controller.updateSave(firstSave);
  await new Promise(setImmediate);
  assert.equal(controller.snapshot().settings.sort, "win-desc");
  const pending = controller.scan();
  const sorting = controller.setSort("win-asc");
  assert.equal(sorting.settings.sort, "win-asc");
  assert.equal(sorting.status, "computing");
  assert.equal(signal.aborted, false);
  assert.equal(controller.setSort("bad").settings.sort, "win-asc");
  resolve(initialResults);
  const finished = await pending;
  assert.deepEqual(finished.results, initialResults);
  assert.equal(finished.stale, false);
  await new Promise(setImmediate);
  assert.equal(stored.legendSettings.sort, "win-asc");
});

function makeController(options = {}) {
  return create({
    signature: (save) => `${save.adv.chapter}:${save.elite?.[250]?.t}`,
    targets: () => targetRows,
    computeScan: async () => initialResults,
    computeZone: async () => ({}),
    now: () => 1,
    ...options,
  });
}

test("legend-controller：扫描合并结果、缓存失效、刷新隔离", async () => {
  const calls = [];
  const controller = makeController({
    computeScan: async (save, settings, onProgress) => {
      calls.push(["scan", save, settings]);
      onProgress({ done: 0, total: 2 });
      onProgress({ done: 1 }, { 250: { current: null, teams: [] } });
      assert.deepEqual(controller.snapshot().progress, { done: 1, total: 2 });
      assert.deepEqual(controller.snapshot().results[250], { current: null, teams: [] });
      assert.deepEqual(controller.snapshot().resultsByTier[250][2], { current: null, teams: [] });
      return initialResults;
    },
    computeZone: async () => { assert.fail("scan called computeZone"); },
  });
  const initial = controller.updateSave(firstSave);
  assert.deepEqual(initial.targets, targetRows);
  assert.deepEqual(initial.results, {});
  assert.equal(initial.stale, false);
  assert.deepEqual(calls, []);

  const finished = await controller.scan();
  assert.deepEqual(calls, [["scan", firstSave, { seeds: 10, candidates: 1, region: "all", sort: "region" }]]);
  assert.equal(finished.status, "ready");
  assert.equal(finished.at, 1);
  assert.equal(finished.stale, false);
  assert.deepEqual(finished.results, initialResults);
  assert.equal(controller.updateSave(structuredClone(firstSave)).stale, false);
  assert.equal(controller.updateSave(laterSave).stale, true);
  assert.deepEqual(controller.snapshot().results, initialResults);
  assert.equal(calls.length, 1);
});

test("adv progress during a multi-zone scan preserves the starting snapshot and marks results stale", async () => {
  const save = structuredClone(firstSave);
  let resume;
  const pause = new Promise(resolve => { resume = resolve; });
  const controller = makeController({ computeScan: async (snapshot, settings, publish, { signal }) => {
    publish({ done: 1 }, { 250: initialResults[250] });
    await pause;
    signal.throwIfAborted();
    assert.equal(snapshot.adv.chapter, 1);
    publish({ done: 2 }, { 249: initialResults[249] });
    return initialResults;
  } });
  controller.updateSave(save);
  const pending = controller.scan();
  save.adv.chapter++;
  const during = controller.updateSave(save);
  resume();
  const finished = await pending;
  assert.equal(during.status, "computing");
  assert.equal(finished.status, "ready", finished.error);
  assert.deepEqual(finished.results, initialResults);
  assert.equal(finished.stale, true);
});

test("legend-controller：空扫描成功后新增目标会标旧，直到手动刷新", async () => {
  let calls = 0;
  const controller = makeController({
    targets: save => save.adv.chapter > 1 ? targetRows.slice(0, 1) : [],
    computeScan: async save => {
      calls++;
      return save.adv.chapter > 1 ? { 250: initialResults[250] } : {};
    },
  });
  controller.updateSave(firstSave);
  assert.equal((await controller.scan()).stale, false);
  const updated = controller.updateSave(laterSave);
  assert.deepEqual(updated.targets, targetRows.slice(0, 1));
  assert.deepEqual(updated.results, {});
  assert.equal(updated.stale, true);
  assert.equal(calls, 1);
  const refreshed = await controller.scan();
  assert.equal(refreshed.stale, false);
  assert.deepEqual(refreshed.results, { 250: initialResults[250] });
});

test("legend-controller：保留的联盟一阶过期推荐不会让新鲜二阶扫描标旧", async () => {
  const save = { eliteLeague: { unova: { t: 0 } } };
  const controller = create({
    retainHistory: true,
    signature: next => ({ key: String(next.eliteLeague.unova.t), parts: { "进度": String(next.eliteLeague.unova.t) } }),
    targets: next => [{ zone: "unova", region: "unova", nextTier: next.eliteLeague.unova.t + 1 }],
    computeScan: async next => ({ unova: { tier: next.eliteLeague.unova.t + 1, teams: [{ order: ["league"], seeds: 10 }] } }),
    now: () => 1,
  });
  controller.updateSave(save);
  controller.setRegion("unova");
  assert.equal((await controller.scan()).stale, false);
  assert.equal(controller.updateSave({ eliteLeague: { unova: { t: 1 } } }).stale, true);
  for (let scan = 0; scan < 2; scan++) {
    const refreshed = await controller.scan();
    assert.equal(refreshed.resultsByTier.unova[1].tier, 1);
    assert.equal(refreshed.staleTeamsByTier.unova[1], true);
    assert.equal(refreshed.resultsByTier.unova[2].tier, 2);
    assert.equal(refreshed.staleTeamsByTier.unova[2], undefined);
    assert.equal(refreshed.stale, false);
    assert.deepEqual(refreshed.staleParts, []);
  }
});

test("legend-controller：空扫描覆盖和过期原因按地区保留", async () => {
  const controller = makeController({
    signature: save => ({ key: String(save.adv.chapter), parts: { "进度": String(save.adv.chapter) } }),
    targets: save => save.adv.chapter > 1 ? [{ zone: 250, region: "johto", nextTier: 2 }] : [],
    computeScan: async () => ({}),
  });
  controller.updateSave(firstSave);
  controller.setRegion("johto");
  await controller.scan();
  controller.setRegion("mega");
  controller.updateSave(laterSave);
  await controller.scan();
  const unscanned = controller.setRegion("all");
  assert.equal(unscanned.stale, false);
  assert.deepEqual(unscanned.staleParts, []);
  const covered = controller.setRegion("johto");
  assert.equal(covered.stale, true);
  assert.deepEqual(covered.staleParts, ["进度"]);
  assert.equal(covered.at, 1);
  assert.deepEqual(covered.results, {});
  assert.equal((await controller.scan()).stale, false);
  assert.deepEqual(controller.snapshot().staleParts, []);
});

test("legend-controller：全部地区扫描刷新已有城都扫描覆盖和推荐", async () => {
  const scans = [];
  const controller = makeController({
    signature: () => ({ key: "sig", parts: { "盒子": "box" } }),
    targets: () => [
      { zone: 250, region: "johto", nextTier: 2 },
      { zone: 144, region: "kanto", nextTier: 1 },
    ],
    computeScan: async (_save, { region, candidates }) => {
      scans.push([region, candidates]);
      const result = { 250: { tier: 2, teams: [{ order: [`johto-${candidates}`], seeds: 10 }] } };
      return region === "all" ? { ...result, 144: { tier: 1, teams: [{ order: ["kanto"], seeds: 10 }] } } : result;
    },
  });
  controller.updateSave(firstSave);
  controller.setRegion("johto");
  await controller.scan();
  assert.deepEqual(controller.snapshot().resultsByTier[250][2].teams[0].order, ["johto-1"]);
  assert.equal(controller.setCandidates(2).stale, true);
  controller.setRegion("all");
  assert.equal((await controller.scan()).stale, false);
  const refreshed = controller.setRegion("johto");
  assert.equal(refreshed.stale, false);
  assert.deepEqual(refreshed.staleParts, []);
  assert.deepEqual(refreshed.resultsByTier[250][2].teams[0].order, ["johto-2"]);
  assert.deepEqual(refreshed.results[250].teams[0].order, ["johto-2"]);
  assert.equal(refreshed.staleTeamsByTier[250], undefined);
  assert.deepEqual(refreshed.targets.map(target => target.zone), [250]);
  assert.deepEqual(scans, [["johto", 1], ["all", 2]]);
});

test("legend-controller：全部地区空扫描覆盖六个普通地区且不刷新 Mega 覆盖", async () => {
  const controller = makeController({
    signature: save => ({ key: String(save.adv.chapter), parts: { "进度": String(save.adv.chapter) } }),
    targets: save => save.adv.chapter > 1 ? [{ zone: 250, region: "johto", nextTier: 2 }] : [],
    computeScan: async () => ({}),
  });
  controller.updateSave(firstSave);
  controller.setRegion("mega");
  await controller.scan();
  controller.setCandidates(2);
  controller.setRegion("all");
  await controller.scan();
  for (const region of ["all", "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"]) {
    const refreshed = controller.setRegion(region);
    assert.equal(refreshed.stale, false, region);
    assert.deepEqual(refreshed.staleParts, [], region);
  }
  const mega = controller.setRegion("mega");
  assert.equal(mega.stale, true);
  assert.deepEqual(mega.staleParts, ["推荐队数（1→2）"]);
  controller.updateSave(laterSave);
  for (const region of ["all", "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"]) {
    const changed = controller.setRegion(region);
    assert.equal(changed.stale, true, region);
    assert.deepEqual(changed.staleParts, ["进度"], region);
  }
});

test("legend-controller：单区命中缓存，同阶合并字段并隔离其他区", async () => {
  const calls = [];
  const current = { wins: 8 };
  const teams = [{ wins: 10 }];
  const controller = makeController({
    computeZone: async (_save, zone, tier, _settings, _onProgress, { action }) => {
      calls.push([zone, tier, action]);
      return action === "evaluate" ? { current } : { teams };
    },
  });
  controller.updateSave(firstSave);
  await controller.scan();
  await controller.evaluate(250, 2);
  await controller.recommend(250, 2);
  assert.deepEqual(calls, []);

  await controller.evaluate(250, 3);
  assert.deepEqual(controller.snapshot().results[250], { tier: 3, current });
  const recommended = await controller.recommend(250, 3);
  assert.deepEqual(recommended.results, { 250: { tier: 3, current, teams }, 249: initialResults[249] });
  assert.deepEqual(recommended.resultsByTier[250], { 2: initialResults[250], 3: { tier: 3, current, teams } });
  assert.deepEqual(calls, [[250, 3, "evaluate"], [250, 3, "recommend"]]);
  assert.deepEqual((await controller.evaluate(250, 2)).results[250], initialResults[250]);
  assert.deepEqual((await controller.recommend(250, 3)).results[250], recommended.results[250]);
  assert.equal(calls.length, 2);

  controller.updateSave(laterSave);
  const updated = await controller.evaluate(250, 3);
  assert.deepEqual(updated.results[250], { tier: 3, current });
  assert.equal(updated.stale, true);
  assert.deepEqual(updated.resultsByTier[250][2], initialResults[250]);
  const rescanned = await controller.scan();
  assert.equal(rescanned.stale, false);
  assert.deepEqual(rescanned.resultsByTier[250], { 2: initialResults[250], 3: { tier: 3, current } });
});

test("legend-controller：显式取消或新扫描取代旧扫描后忽略晚到的进度和结果", async () => {
  const runs = [];
  const controller = makeController({
    computeScan: (_save, _settings, publish, { signal }) => new Promise((resolve) => {
      runs.push({ publish, signal, resolve });
    }),
  });
  controller.updateSave(firstSave);
  const cancelled = controller.scan();
  assert.equal(controller.snapshot().status, "computing");
  controller.cancel();
  assert.equal(runs[0].signal.aborted, true);
  runs[0].publish({ done: 1 }, initialResults);
  runs[0].resolve(initialResults);
  assert.equal((await cancelled).status, "idle");
  assert.deepEqual(controller.snapshot().results, {});

  const superseded = controller.scan();
  controller.updateSave(laterSave);
  const current = controller.scan();
  runs[1].publish({ done: 1 }, initialResults);
  runs[1].resolve(initialResults);
  assert.equal((await superseded).status, "computing");
  assert.equal(controller.snapshot().progress, null);
  runs[2].resolve(initialResults);
  assert.equal((await current).status, "ready");
});

test("legend-controller：切换标签取消扫描时保留已完成的区域结果并写入缓存", async () => {
  const writes = [];
  let publish;
  const controller = makeController({
    signature: () => "sig",
    computeScan: (_save, _settings, onProgress, { signal }) => new Promise((resolve, reject) => {
      publish = onProgress;
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    }),
    cache: { load: async () => null, save: async data => writes.push(data) },
  });
  controller.updateSave(firstSave);
  const pending = controller.scan();
  const runs = Array.from({ length: 10 }, (_, index) => ({ win: index < 9, hp: 0.5 }));
  const finished = { tier: 2, current: null, teams: [{ order: ["a"], wins: 9, seeds: 10, runs }] };
  const partial = { tier: 1, current: null, teams: [{ order: ["b"], wins: 4, seeds: 10, runs: [] }] };
  publish({ stage: "legend", zone: 250, tier: 2, teamCompleted: 1, teamTotal: 1 }, { 250: finished });
  publish({ stage: "legend", zone: 249, tier: 1, teamCompleted: 1, teamTotal: 2 }, { 249: partial });
  controller.cancel();

  const snapshot = controller.snapshot();
  assert.equal(snapshot.status, "ready");
  assert.equal(snapshot.at, 1);
  assert.equal(snapshot.results[250].teams[0].wins, 9);
  assert.equal(snapshot.results[250].teams[0].runs.length, 10);
  assert.equal(snapshot.results[249], undefined);
  await new Promise(setImmediate);
  assert.deepEqual(writes.at(-1).entries.map(entry => entry.zone), ["250"]);
  await pending.catch(() => {});

  const restored = makeController({
    signature: () => "sig",
    cache: { load: async () => writes.at(-1), save: async () => {} },
  });
  restored.updateSave(firstSave);
  await new Promise(setImmediate);
  assert.equal(restored.snapshot().results[250].teams[0].wins, 9);
  assert.equal(restored.snapshot().results[250].teams[0].runs.length, 10);
});

test("legend-controller：修改推荐队数后批量和单区推荐都保留当前队评估", async () => {
  for (const action of ["scan", "recommend"]) {
    const evaluated = { order: ["current"], wins: 7, seeds: 10 };
    const recommended = { order: ["recommendation"], wins: 10, seeds: 10 };
    const controller = makeController({
      computeZone: async (_save, _zone, _tier, _settings, _publish, { action }) =>
        action === "evaluate" ? { current: evaluated } : { teams: [recommended] },
      computeScan: async (_save, _settings, _publish, { cached }) => ({
        250: { ...cached[250], teams: [recommended] },
      }),
    });
    controller.updateSave(firstSave);
    await controller.evaluate(250, 2);
    controller.setCandidates(2);
    const result = await (action === "scan" ? controller.scan() : controller.recommend(250, 2));
    assert.equal(result.resultsByTier[250][2].current.wins, 7);
    assert.equal(result.resultsByTier[250][2].teams[0].wins, 10);
  }
});

test("legend-controller：地区键取消扫描时也保留已完成结果", async () => {
  const writes = [];
  let publish;
  const controller = makeController({
    signature: () => "sig",
    targets: () => [{ zone: "kanto", nextTier: 1 }],
    computeScan: (_save, _settings, onProgress, { signal }) => new Promise((resolve, reject) => {
      publish = onProgress;
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    }),
    cache: { load: async () => null, save: async data => writes.push(data) },
  });
  controller.updateSave({});
  const pending = controller.scan();
  const finished = { tier: 1, current: null, teams: [{ order: ["a"], wins: 9, seeds: 10, runs: [] }] };
  publish({ stage: "league", region: "kanto", tier: 1, teamCompleted: 1, teamTotal: 1 }, { kanto: finished });
  controller.cancel();

  assert.deepEqual(controller.snapshot().results.kanto, finished);
  await new Promise(setImmediate);
  assert.deepEqual(writes.at(-1).entries.map(entry => entry.zone), ["kanto"]);
  await pending.catch(() => {});
});

test("legend-controller：读取并限制设置，保留载入期间用户修改的字段", async () => {
  const writes = [];
  let load;
  const controller = makeController({
    storage: {
      get: (key) => {
        assert.equal(key, "legendSettings");
        if (load) return Promise.resolve(writes.at(-1) || { legendSettings: { seeds: 20, candidates: 8 } });
        return new Promise((resolve) => { load = resolve; });
      },
      set: async (value) => { writes.push(value); },
    },
    computeScan: async (_save, settings) => {
      assert.deepEqual(settings, { seeds: 60, candidates: 6, region: "all", sort: "region" });
      return initialResults;
    },
  });
  assert.deepEqual(controller.snapshot().settings, { seeds: 10, candidates: 1, region: "all", sort: "region" });
  controller.setSeeds(60.9);
  controller.updateSave(firstSave);
  const pending = controller.scan();
  load({ legendSettings: { seeds: 20, candidates: 8 } });
  const finished = await pending;
  await new Promise(setImmediate);
  assert.equal(finished.status, "ready");
  const stored = writes.at(-1);
  assert.deepEqual(stored, { legendSettings: { seeds: 60, candidates: 8 } });
  assert.equal(controller.setCandidates(-1).stale, true);
  assert.deepEqual(controller.setSeeds("bad").settings, { seeds: 60, candidates: 1, region: "all", sort: "region" });
  const fresh = makeController({ storage: { get: async () => stored } });
  fresh.updateSave(firstSave);
  await fresh.scan();
  assert.deepEqual(fresh.snapshot().settings, { seeds: 60, candidates: 6, region: "all", sort: "region" });
});

test("legend-controller：另一个已载入的标签页仅覆盖编辑过的设置字段", async () => {
  let persisted = { legendSettings: { seeds: 10, candidates: 3 } };
  const storage = {
    get: async () => structuredClone(persisted),
    set: async (value) => { persisted = structuredClone(value); },
  };
  const first = makeController({ storage });
  const second = makeController({ storage });
  await new Promise(setImmediate);
  first.setSeeds(60);
  await new Promise(setImmediate);
  second.setSeeds("bad");
  second.setCandidates(5);
  await new Promise(setImmediate);
  assert.deepEqual(persisted, { legendSettings: { seeds: 60, candidates: 5 } });
});

test("legend-controller：计算失败保留已有结果并允许重试", async () => {
  let fail = false;
  const controller = makeController({ computeScan: async () => {
    if (fail) throw new Error("模拟失败");
    return initialResults;
  } });
  controller.updateSave(firstSave);
  await controller.scan();
  fail = true;
  const failed = await controller.scan();
  assert.equal(failed.status, "error");
  assert.equal(failed.error, "模拟失败");
  assert.deepEqual(failed.results, initialResults);
  fail = false;
  assert.equal((await controller.scan()).error, null);
});

test("legend-controller：地区设置参与扫描上下文并拒绝未知地区", async () => {
  const scans = [];
  const controller = makeController({
    computeScan: async (_save, settings) => {
      scans.push(settings);
      return {};
    },
  });
  controller.updateSave(firstSave);
  controller.setRegion("johto");
  await controller.scan();
  assert.deepEqual(scans[0], { seeds: 10, candidates: 1, region: "johto", sort: "region" });
  assert.equal(controller.setRegion("bad").settings.region, "johto");
  assert.equal(controller.setRegion("all").settings.region, "all");
});

test("legend-controller：Mega 周本地区与全部地区互斥", async () => {
  const controller = makeController({
    targets: () => [
      { zone: 250, name: "凤王", region: "johto", nextTier: 2 },
      { zone: 71501, name: "超级超梦X", region: "mega", nextTier: 1 },
    ],
  });
  controller.updateSave(firstSave);
  assert.deepEqual(controller.snapshot().targets.map((row) => row.zone), [250]);
  controller.setRegion("mega");
  assert.equal(controller.snapshot().settings.region, "mega");
  assert.deepEqual(controller.snapshot().targets.map((row) => row.zone), [71501]);
  assert.equal(controller.setRegion("bad").settings.region, "mega");
  controller.setRegion("all");
  assert.deepEqual(controller.snapshot().targets.map((row) => row.zone), [250]);
});

test("legend-controller：切换到 Mega 周本后扫描使用 mega 设置并保留结果", async () => {
  const seen = [];
  const controller = makeController({
    targets: () => [{ zone: 71501, region: "mega", nextTier: 1 }],
    computeScan: async (_save, settings) => {
      seen.push(settings.region);
      return { 71501: { tier: 1, teams: [] } };
    },
  });
  controller.updateSave(firstSave);
  controller.setRegion("mega");
  const result = await controller.scan();
  assert.deepEqual(seen, ["mega"]);
  assert.equal(result.results[71501].tier, 1);
});

test("legend-controller：Mega 下一阶从 V 推进到 ✦ 后同一时段的扫描标旧", async () => {
  const data = require("../battle-data.js");
  const { targets, simulationSignature, rotationKey } = require("../legend-model.js").create({ data });
  const tierFive = { tier: 5, teams: [{ order: ["mega-v"], seeds: 10 }] };
  const tierSix = { tier: 6, teams: [{ order: ["mega-chroma"], seeds: 10 }] };
  const before = { adv: { badges: ["Maître Kalos"] }, elite: { 71501: { mc: { caught: 1 }, r: { t: 4 } } } };
  const after = { ...before, elite: { 71501: { mc: { caught: 1 }, r: { t: 5 } } } };
  const asOf = Date.parse("2026-12-01T10:00:00+08:00");
  const signature = (save, time, rows) => simulationSignature(save, time) + rotationKey(rows);
  assert.equal(signature(before, asOf, targets(before, asOf)), signature(after, asOf, targets(after, asOf)));
  const controller = makeController({
    targets, signature, now: () => asOf,
    computeScan: async save => ({ 71501: save.elite[71501].r.t === 4 ? tierFive : tierSix }),
  });
  controller.updateSave(before);
  controller.setRegion("mega");
  const scanned = await controller.scan();
  assert.equal(scanned.stale, false);
  assert.deepEqual(scanned.resultsByTier[71501], { 5: tierFive });

  const advanced = controller.updateSave(after);
  assert.equal(advanced.targets.find(row => row.zone === 71501).nextTier, 6);
  assert.equal(advanced.stale, true);
  assert.deepEqual(advanced.resultsByTier[71501], { 5: tierFive });

  const rescanned = await controller.scan();
  assert.equal(rescanned.stale, false);
  assert.deepEqual(rescanned.resultsByTier[71501], { 5: tierFive, 6: tierSix });
});

test("legend-controller：全部地区扫描按地区记录可扫描目标和阶数", async () => {
  const hooh = { zone: 250, boss: 250, region: "johto", nextTier: 5 };
  const lugia = { zone: 249, boss: 249, region: "johto", nextTier: 2 };
  const articuno = { zone: 144, boss: 144, region: "kanto", nextTier: 1 };
  const pending = { zone: 386, boss: null, region: "hoenn", nextTier: 5 };
  const controller = makeController({
    signature: () => "same-context",
    targets: save => save.rows,
    computeScan: async () => ({}),
  });
  controller.updateSave({ rows: [hooh, lugia, articuno, pending] });
  assert.equal((await controller.scan()).stale, false);
  assert.equal(controller.updateSave({ rows: [{ ...pending, nextTier: 6 }, articuno, lugia, hooh] }).stale, false);
  assert.equal(controller.setRegion("johto").stale, false);

  const advanced = controller.updateSave({ rows: [{ ...hooh, nextTier: 6 }, lugia, articuno, pending] });
  assert.equal(advanced.stale, true);
  assert.equal(controller.setRegion("kanto").stale, false);
  assert.equal(controller.setRegion("hoenn").stale, false);
  assert.equal(controller.setRegion("all").stale, true);
});

for (const [setting, value, staleParts] of [
  ["setCandidates", 2, ["推荐队数（1→2）"]],
  ["setSeeds", 20, []],
]) {
  test(`legend-controller：仅扫描 Mega 后切换全部地区并 ${setting} 不显示隐藏推荐的过期提示`, async () => {
    const controller = makeController({
      signature: () => ({ key: "sig", parts: { "盒子": "box" } }),
      targets: () => [
        { zone: 250, region: "johto", nextTier: 2 },
        { zone: 71501, region: "mega", nextTier: 1 },
      ],
      computeScan: async () => ({ 71501: { tier: 1, teams: [{ order: ["mega"], seeds: 10 }] } }),
    });
    controller.updateSave(firstSave);
    controller.setRegion("mega");
    await controller.scan();
    controller.setRegion("all");
    const changed = controller[setting](value);
    assert.equal(changed.staleTeamsByTier[71501][1], true);
    assert.equal(changed.stale, false);
    assert.deepEqual(changed.staleParts, []);
    const visible = controller.setRegion("mega");
    assert.equal(visible.stale, true);
    assert.deepEqual(visible.staleParts, staleParts);
    const hidden = controller.setRegion("all");
    assert.equal(hidden.stale, false);
    assert.deepEqual(hidden.staleParts, []);
  });
}

test("legend-controller：目标过滤使用传入的 matchesRegion", () => {
  const seen = [];
  const controller = makeController({
    targets: () => [{ zone: 250, region: "johto" }, { zone: 71501, region: "mega" }],
    matchesRegion: (target, region) => {
      seen.push([target.zone, region]);
      return target.zone === 71501;
    },
  });
  assert.deepEqual(controller.updateSave(firstSave).targets.map(row => row.zone), [71501]);
  assert.deepEqual(seen, [[250, "all"], [71501, "all"]]);
});

test("legend-controller：Mega 推荐过期只影响 Mega 地区扫描", async () => {
  const controller = makeController({
    targets: () => [
      { zone: 250, region: "johto", nextTier: 2 },
      { zone: 71501, region: "mega", nextTier: 1 },
    ],
    computeZone: async () => ({ teams: [{ seeds: 10 }] }),
    computeScan: async () => ({ 250: { tier: 2, teams: [{ seeds: 20 }] } }),
  });
  controller.updateSave(firstSave);
  await controller.recommend(71501, 1);
  controller.setSeeds(20);
  const result = await controller.scan();
  assert.equal(result.staleTeamsByTier[71501][1], true);
  assert.equal(result.stale, false);
  assert.equal(controller.setRegion("mega").stale, true);
  assert.equal(controller.setRegion("all").stale, false);
});

test("legend-controller：加载持久化缓存并恢复结果", async () => {
  const result = {
    tier: 2,
    current: null,
    teams: [{
      team: [{ uid: "a", id: 25, level: 100 }],
      order: ["a"],
      wins: 10,
      seeds: 10,
      worstHp: 0.4,
      runs: Array.from({ length: 10 }, () => ({ win: true, hp: 0.4 })),
    }],
  };
  const controller = makeController({
    signature: () => "sig",
    cache: {
      load: async () => ({ version: 1, at: 5, entries: [{ key: "1:sig", zone: 250, tier: 2, result }] }),
      save: async () => {},
    },
  });
  controller.updateSave(firstSave);
  await new Promise(setImmediate);
  const snapshot = controller.snapshot();
  assert.equal(snapshot.status, "ready");
  assert.equal(snapshot.at, 5);
  assert.equal(snapshot.results[250].teams[0].wins, 10);
  assert.equal(snapshot.resultsByTier[250][2].teams[0].seeds, 10);
});

test("legend-controller：seeds 不参与缓存 key，按逐局结果聚合", async () => {
  const runs = Array.from({ length: 20 }, (_, index) => ({ win: index < 12, hp: 0.4 }));
  const result = {
    tier: 2,
    current: null,
    teams: [{ team: [{ uid: "a", id: 25, level: 100 }], order: ["a"], wins: 12, seeds: 20, worstHp: 0.4, runs }],
  };
  const controller = makeController({
    signature: () => "sig",
    cache: {
      load: async () => ({ version: 1, at: 5, entries: [{ key: "1:sig", zone: 250, tier: 2, result }] }),
      save: async () => {},
    },
  });
  controller.updateSave(firstSave);
  await new Promise(setImmediate);
  controller.setSeeds(20);
  assert.equal(controller.snapshot().results[250].teams[0].seeds, 20);
  assert.equal(controller.snapshot().results[250].teams[0].wins, 12);
  controller.setSeeds(10);
  assert.equal(controller.snapshot().results[250].teams[0].seeds, 10);
  assert.equal(controller.snapshot().results[250].teams[0].wins, 10);
  assert.equal(controller.snapshot().stale, false);
  controller.setSeeds(20);
  assert.equal(controller.snapshot().results[250].teams[0].wins, 12);
});

test("legend-controller：扫描完成后写入持久化缓存", async () => {
  const writes = [];
  const result = {
    tier: 2,
    current: null,
    teams: [{ team: [{ uid: "a", id: 25, level: 100 }], order: ["a"], wins: 1, seeds: 1, worstHp: 0.5,
      runs: [{ win: true, hp: 0.5 }] }],
  };
  const controller = makeController({
    signature: () => ({ key: "sig", parts: { "盒子": "box" } }),
    computeScan: async () => ({ 250: result }),
    cache: { load: async () => null, save: async data => writes.push(data) },
  });
  controller.updateSave(firstSave);
  await controller.scan();
  await new Promise(setImmediate);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].entries[0].key, "1:sig");
  assert.equal(writes[0].entries[0].result.teams[0].runs[0].win, true);
  assert.deepEqual(writes[0].parts, { "盒子": "box", "推荐队数": "1" });
});

test("legend-controller：缓存恢复后仍能说明过期项", async () => {
  let key = "sig";
  let box = "box-1";
  const controller = makeController({
    signature: () => ({ key, parts: { "盒子": box } }),
    cache: {
      load: async () => ({
        version: 1,
        at: 5,
        parts: { "盒子": "box-1", "推荐队数": "1" },
        entries: [{ key: "1:sig", zone: 250, tier: 2, result: { tier: 2, current: null, teams: [] } }],
      }),
      save: async () => {},
    },
  });
  controller.updateSave(firstSave);
  await new Promise(setImmediate);
  assert.equal(controller.snapshot().stale, false);
  key = "sig2";
  box = "box-2";
  const changed = controller.updateSave(firstSave);
  assert.equal(changed.stale, true);
  assert.deepEqual(changed.staleParts, ["盒子"]);
});

test("legend-controller：扫描把有效单区缓存交给 computeScan 复用", async () => {
  const cachedResult = {
    tier: 2,
    current: null,
    teams: [{
      team: [{ uid: "a", id: 25, level: 100 }],
      order: ["a"], wins: 1, seeds: 10, worstHp: 0.5,
      runs: Array.from({ length: 10 }, () => ({ win: true, hp: 0.5 })),
    }],
  };
  let seen;
  const controller = makeController({
    signature: () => "sig",
    targets: () => [{ zone: 250, nextTier: 2 }, { zone: 249, nextTier: 1 }],
    cache: {
      load: async () => ({ version: 1, at: 5, entries: [{ key: "1:sig", zone: 250, tier: 2, result: cachedResult }] }),
      save: async () => {},
    },
    computeScan: async (_save, _settings, _publish, options) => {
      seen = options.cached;
      return { 249: { tier: 1, current: null, teams: [] } };
    },
  });
  controller.updateSave(firstSave);
  await new Promise(setImmediate);
  const result = await controller.scan();
  assert.equal(seen[250].teams[0].wins, 10);
  assert.equal(result.results[250].teams[0].wins, 10);
  assert.deepEqual(result.results[249].teams, []);
});

for (const zone of [250, "kanto"]) {
  test(`legend-controller：${zone} 扫描三阶后评估一阶不遮挡下一阶缓存`, async () => {
    const scanned = { tier: 3, teams: [{ order: ["recommended"], seeds: 10 }] };
    const evaluated = { current: { order: ["current"], seeds: 10 } };
    const seen = [];
    let computations = 0;
    const controller = makeController({
      signature: () => "same-save",
      targets: () => [{ zone, nextTier: 3 }],
      computeScan: async (_save, _settings, _publish, { cached }) => {
        seen.push(cached[zone]?.tier);
        if (cached[zone]?.tier === 3) return {};
        computations++;
        return { [zone]: scanned };
      },
      computeZone: async (_save, requestedZone, tier, _settings, _publish, { action }) => {
        assert.equal(requestedZone, zone);
        assert.equal(tier, 1);
        assert.equal(action, "evaluate");
        return evaluated;
      },
    });
    controller.updateSave(firstSave);
    await controller.scan();
    await controller.evaluate(zone, 1);
    const result = await controller.scan();
    assert.deepEqual(seen, [undefined, 3]);
    assert.equal(computations, 1);
    assert.deepEqual(result.results[zone], scanned);
    assert.deepEqual(result.resultsByTier[zone][1], { ...evaluated, tier: 1 });
    assert.deepEqual(result.resultsByTier[zone][3], scanned);
  });
}

test("legend-controller：扫描期间 hp/xp/adv/stats 变化不会立刻标记过期", async () => {
  const model = require("../legend-model.js").create({ data: require("../battle-data.js") });
  const save = {
    mons: [{ id: 6, uid: "a", level: 99, hp: 100, xp: 1, wins: 1 }],
    team: [], eventTeams: {}, dex: { 6: {} },
    adv: { node: 1, battle: null }, stats: { ko: 0 },
  };
  let controller;
  controller = makeController({
    signature: (next) => model.signature(next),
    targets: () => [],
    computeScan: async (snapshot) => {
      const changed = structuredClone(snapshot);
      changed.mons[0].hp = 0;
      changed.mons[0].xp += 100;
      changed.mons[0].wins += 1;
      changed.adv.node = 9;
      changed.adv.battle = { turn: 9 };
      changed.stats.ko += 5;
      controller.updateSave(changed);
      return { 250: { tier: 1, current: null, teams: [] } };
    },
  });
  controller.updateSave(save);
  const result = await controller.scan();
  assert.equal(result.stale, false);
  assert.deepEqual(result.results[250], { tier: 1, current: null, teams: [] });
});

test("legend-controller：扫描期间重复捕获计数或其他玩法队伍改变不使结果过期", async () => {
  const model = require("../legend-model.js").create({ data: require("../battle-data.js") });
  const save = {
    mons: [{ id: 250, uid: "legend", level: 100 }], team: ["legend"],
    dex: { 250: { caught: 1 } }, eventTeams: {},
  };
  const controller = makeController({
    signature: (next) => model.signature(next),
    targets: model.targets,
    computeScan: async (snapshot) => {
      const changed = structuredClone(snapshot);
      changed.dex[250].caught++;
      changed.eventTeams["under:0"] = ["legend"];
      changed.eventTeams["zone:250"] = [];
      controller.updateSave(changed);
      return { 250: { tier: 1, teams: [{ order: ["legend"], seeds: 10 }] } };
    },
  });
  controller.updateSave(save);
  const finished = await controller.scan();
  assert.equal(finished.stale, false);
  assert.equal(finished.staleTeamsByTier[250], undefined);
  assert.equal(controller.updateSave({
    ...save, dex: { 250: { caught: 2, shiny: 1 } },
  }).stale, true);
});

test("legend-controller：单地区扫描的过期提示只看该地区的推荐", async () => {
  const controller = makeController({
    targets: () => [
      { zone: 250, nextTier: 2, region: "johto" },
      { zone: 249, nextTier: 1, region: "johto" },
      { zone: 144, nextTier: 1, region: "kanto" },
    ],
    computeZone: async (_save, _zone, _tier, { seeds }, _publish, { action }) =>
      action === "evaluate" ? { current: { order: ["current"], seeds } } : { teams: [{ order: ["old"], seeds }] },
    computeScan: async (_save, { seeds }) => ({ 250: { tier: 2, teams: [{ order: ["fresh"], seeds }] } }),
  });
  controller.updateSave(firstSave);
  await controller.recommend(144, 1);
  await controller.evaluate(249, 1);
  controller.setRegion("johto");
  controller.setSeeds(20);
  const finished = await controller.scan();
  assert.equal(finished.stale, false);
  assert.equal(finished.staleTeamsByTier[144][1], true);
  assert.equal(controller.setRegion("all").stale, true);
});

test("legend-controller：条件变化时列出具体过期项", async () => {
  let box = "box-1";
  const controller = create({
    signature: () => {
      const parts = { "盒子": box, "推荐队数": "1" };
      return { key: box, parts };
    },
    targets: () => [{ zone: 250, nextTier: 1 }],
    computeScan: async () => ({ 250: { tier: 1, teams: [] } }),
    now: () => 1,
  });
  controller.updateSave({});
  await controller.scan();
  assert.deepEqual(controller.snapshot().staleParts, []);
  box = "box-2";
  const changed = controller.updateSave({});
  assert.equal(changed.stale, true);
  assert.deepEqual(changed.staleParts, ["盒子"]);
  const settings = controller.setCandidates(2);
  assert.deepEqual(settings.staleParts, ["盒子", "推荐队数（1→2）"]);
});

for (const [name, target, registration, otherRegistration] of [
  ["league", "kanto", "league:kanto", "league:johto"],
  ["legend", 250, "zone:250", "zone:249"],
]) {
  test(`${name}：填入推荐后只更新该目标的当前队评估，推荐仍可跨刷新复用`, async () => {
    const data = require("../battle-data.js");
    const model = require(`../${name}-model.js`).create({ data });
    const save = {
      mons: [{ id: 445, uid: "old", level: 99 }, { id: 6, uid: "recommended", level: 100 }],
      team: ["old"], eventTeams: { [registration]: ["old"] },
    };
    const rows = [{ zone: target, nextTier: 1 }];
    const recommendation = { order: ["recommended"] };
    let stored;
    const evaluated = [];
    const setup = () => create({
      signature: (next, at) => ({ key: model.simulationSignature(next, at), parts: model.simulationParts(next, at) }),
      evaluationSignature: model.evaluationSignature,
      targets: () => rows,
      computeScan: async (_save, _settings, _publish, { cached }) => ({
        [target]: { tier: 1, teams: [recommendation], ...cached[target] },
      }),
      computeZone: async (next, zone) => {
        const order = model.currentTeam(next, zone).team.map(mon => mon.uid);
        evaluated.push(order);
        return { current: { order } };
      },
      cache: { load: async () => stored, save: async value => { stored = value; } },
      now: () => 10000,
    });
    const controller = setup();
    controller.updateSave(save);
    await controller.scan();
    await controller.evaluate(target, 1);
    const unrelated = { ...save, eventTeams: { ...save.eventTeams, [otherRegistration]: ["recommended"] } };
    assert.deepEqual(controller.updateSave(unrelated).results[target].current.order, ["old"]);
    const changedTrainer = { ...unrelated, trainer: { id: "another-trainer" } };
    assert.equal(controller.updateSave(changedTrainer).staleCurrentByTier[target][1], true);
    assert.equal(controller.updateSave(unrelated).staleCurrentByTier[target], undefined);
    const filled = { ...save, eventTeams: { [registration]: ["recommended"] } };
    const updated = controller.updateSave(filled);
    assert.equal(updated.stale, false);
    assert.deepEqual(updated.staleParts, []);
    assert.deepEqual(updated.resultsByTier[target][1].teams, [recommendation]);
    assert.equal(updated.results[target].current, undefined);

    const restored = setup();
    restored.updateSave(filled);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(restored.snapshot().results[target].teams, [recommendation]);
    assert.equal(restored.snapshot().results[target].current, undefined);
    const refreshed = await restored.evaluate(target, 1);
    assert.deepEqual(refreshed.results[target].current.order, ["recommended"]);
    assert.deepEqual(refreshed.results[target].teams, [recommendation]);
    assert.deepEqual(evaluated, [["old"], ["recommended"]]);
  });
}

for (const mode of ["legend", "league"]) {
  test(`${mode}：天气、普通图鉴与冒险资料变化后继续复用推荐缓存`, async () => {
    const data = require("../battle-data.js");
    const model = require(`../${mode}-model.js`).create({ data });
    const zone = mode === "legend" ? 250 : "kanto";
    const at = Date.parse("2026-12-22T10:59:00+08:00");
    let time = at;
    let calls = 0;
    let stored;
    const setup = () => create({
      now: () => time,
      targets: () => [{ zone, nextTier: 1 }],
      signature: (save, asOf) => ({ key: model.simulationSignature(save, asOf), parts: model.simulationParts(save, asOf) }),
      computeZone: async () => { calls++; return { teams: [{ order: ["starter"], seeds: 10 }] }; },
      cache: { load: async () => stored, save: async entry => { stored = entry; } },
    });
    const save = {
      mons: [{ id: 6, uid: "starter", level: 100, shiny: true }],
      dex: { 6: { caught: 1, shiny: true } },
      trainer: { id: "test", since: 123, name: "旧名字", frames: [] },
      adv: { chapter: 21, unlocked: 29, badges: ["Forêt"] },
      roam: { caught: [], at: { 243: { ch: 21, until: at + 30_000 } } },
    };
    const controller = setup();
    controller.updateSave(save);
    await controller.recommend(zone, 1);
    await new Promise(resolve => setImmediate(resolve));
    time += 60_000;
    const later = {
      ...save,
      mons: [...save.mons, { id: 19, uid: "caught", level: 5 }],
      dex: { ...save.dex, 19: { caught: 1 } },
      trainer: { ...save.trainer, name: "新名字", frames: ["new"] },
      adv: { ...save.adv, chapter: 22, paidLeaders: { "22:trainer": 1 } },
      roam: { caught: [], at: { 243: { ch: 22, until: time + 900_000 } } },
    };
    assert.equal(controller.updateSave(later).staleTeamsByTier[zone]?.[1], undefined);
    assert.equal((await controller.recommend(zone, 1)).cached, true);
    const restored = setup();
    restored.updateSave(later);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal((await restored.recommend(zone, 1)).cached, true);
    assert.equal(calls, 1);

    time = Date.parse("2026-12-22T20:00:00+08:00");
    assert.equal(restored.updateSave(later).staleTeamsByTier[zone][1], true);
    time = at;
    const withShiny = { ...later, dex: { ...later.dex, 19: { caught: 1, shiny: true } } };
    assert.equal(restored.updateSave(withShiny).staleTeamsByTier[zone][1], true);
  });
}

test("legend-controller：非满级盒子变化不会让缓存过期", async () => {
  const data = require("../battle-data.js");
  const legendModel = require("../legend-model.js").create({ data });
  const rows = [{ zone: 250 }];
  const save = {
    mons: [{ id: 250, uid: "a", level: 100 }, { id: 6, uid: "b", level: 90 }],
    team: [],
    eventTeams: {},
    dex: { 250: { caught: true } },
  };
  const controller = create({
    signature: (next, _asOf, targetRows) => ({
      key: legendModel.signature(next, undefined, undefined, undefined, undefined, targetRows),
      parts: legendModel.signatureParts(next, targetRows),
    }),
    targets: () => rows,
    computeScan: async () => ({ 250: { tier: 1, teams: [] } }),
    now: () => 1,
  });
  controller.updateSave(save);
  await controller.scan();
  const leveled = { ...save, mons: [save.mons[0], { ...save.mons[1], level: 95 }] };
  assert.equal(controller.updateSave(leveled).stale, false);
  const maxed = { ...save, mons: [save.mons[0], { ...save.mons[1], level: 100 }] };
  const changed = controller.updateSave(maxed);
  assert.equal(changed.stale, true);
  assert.deepEqual(changed.staleParts, ["盒子"]);
});

for (const zone of [250, "kanto"]) {
  test(`客户端更新后 ${zone} 可沿用同条件的推荐顺序，但不能沿用评分或当前队结果`, async () => {
    const team = [{ uid: "one", id: 6, level: 100 }, { uid: "two", id: 9, level: 100 }];
    const order = ["two", "one"];
    const save = { mons: team, trainer: { id: "tester", since: 1 } };
    const rows = [{ zone, region: "kanto", boss: 250, nextTier: 2 }];
    let stored;
    const calls = [];
    const load = async (build, input = save) => {
      const data = { generated: { sha256: { client: build.repeat(64) } } };
      const signature = require("../save-signature.js").create({ data });
      const controller = create({
        signature: value => ({ key: build.repeat(10) + ":" + signature.rankedSignature(value, [], 1000),
          parts: { 游戏版本: build.repeat(10), ...signature.rankedParts(value, 1000) } }),
        targets: () => rows,
        cache: { load: async () => structuredClone(stored), save: async data => { stored = structuredClone(data); } },
        computeZone: async (_save, _zone, _tier, _settings, _publish, { action }) => {
          calls.push(action);
          const entry = { order, team, seeds: 10, wins: 7, clears: 7 };
          return action === "evaluate" ? { current: entry } : { teams: [entry] };
        },
        computeScan: async (_save, _settings, _publish, { cached }) => {
          assert.equal(cached[zone]?.teams, undefined);
          return { [zone]: { tier: 2, teams: [{ order, team, seeds: 10, wins: 9, clears: 9 }] } };
        },
      });
      controller.updateSave(input);
      await new Promise(setImmediate);
      return controller;
    };
    const old = await load("a");
    await old.recommend(zone, 2);
    await old.evaluate(zone, 2);
    const restored = await load("b");
    const result = restored.snapshot().resultsByTier[zone]?.[2];
    assert.deepEqual(result?.previousTeams, [{ team, order }]);
    assert.equal(result.teams, undefined);
    assert.equal(result.current, undefined);
    for (const input of [{ ...save, mons: team.slice(1) }, { ...save, trainer: { id: "other" } },
      { ...save, adv: { unlocked: 3 } }]) {
      assert.equal((await load("b", input)).snapshot().resultsByTier[zone], undefined);
      const changed = restored.updateSave(input);
      assert.equal(changed.resultsByTier[zone]?.[2]?.previousTeams, undefined);
      assert.equal(changed.results[zone]?.previousTeams, undefined);
    }
    restored.updateSave(save);
    const evaluated = await restored.evaluate(zone, 2);
    assert.equal(evaluated.resultsByTier[zone][2].current.wins, 7);
    assert.deepEqual(evaluated.resultsByTier[zone][2].previousTeams, [{ team, order }]);
    const next = await load("b");
    assert.deepEqual(next.snapshot().resultsByTier[zone][2].previousTeams, [{ team, order }]);
    const refreshed = zone === 250 ? await next.recommend(zone, 2) : await next.scan();
    assert.equal(refreshed.resultsByTier[zone][2].previousTeams, undefined);
    assert.equal(refreshed.resultsByTier[zone][2].teams[0].wins, zone === 250 ? 7 : 9);
    assert.deepEqual(calls, ["recommend", "evaluate", "evaluate", ...(zone === 250 ? ["recommend"] : [])]);
  });
}

test("游戏启动时暂未识别版本，稍后恢复旧名单仍需匹配轮换和推荐队数", async () => {
  const team = [{ uid: "one", id: 6, level: 100 }];
  const save = { trainer: { id: "tester", since: 1 }, mons: team };
  const data = { generated: { sha256: { client: "a".repeat(64) } } };
  const signature = require("../save-signature.js").create({ data }).rankedSignature(save, [], 1000);
  const old = { tier: 2, zone: 250, key: `1:aaaaaaaaaa:${signature}:[[250,250]]`,
    result: { teams: [{ team, order: ["one"], runs: [{ win: true }], wins: 1, seeds: 1 }] } };
  async function restore(entry) {
    let build = null;
    const controller = create({
      signature: () => ({ key: `${build}:${signature}:[[250,250]]`, parts: { 游戏版本: build } }),
      cache: { load: async () => ({ entries: [entry] }) },
    });
    controller.updateSave(save);
    await new Promise(setImmediate);
    assert.equal(controller.snapshot().resultsByTier[250], undefined);
    build = "bbbbbbbbbb";
    return controller.updateSave(save).resultsByTier[250]?.[2];
  }
  assert.deepEqual((await restore(old))?.previousTeams, [{ team, order: ["one"] }]);
  assert.equal(await restore({ ...old, key: old.key.replace("250,250", "250,251") }), undefined);
  assert.equal(await restore({ ...old, key: "2" + old.key.slice(1) }), undefined);
  assert.equal(await restore({ ...old, key: old.key.replace("aaaaaaaaaa", "unknown") }), undefined);
  assert.equal(await restore({ ...old, result: { teams: [{ team, order: ["missing"] }] } }), undefined);
});
