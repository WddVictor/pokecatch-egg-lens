const { test } = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../engine.js");
const { chapters } = require("../dex-source-data.js");
const huntModule = require("../hunt.js");
const wildData = require("../dex-wild-data.js");
const wildModel = require("../wild-model.js");
const habitatData = require("../dex-habitat-data.js");
globalThis.self = globalThis;
require("../data.js");
const dexData = globalThis.PokecatchEggData;

const NOW = Date.UTC(2026, 11, 2, 12, 0);
const NOON = Date.UTC(2026, 11, 2, 4, 0); // 上海 12:00
const SEED = { since: "2026-12-02", id: "00001" }; // qs("2026-12-02:00001|wild|36|0") < 1/2048

function makeHunt(overrides = {}) {
  return huntModule.create({
    qs: overrides.qs || engine.qs,
    regions: engine.REGIONS,
    chapters: overrides.chapters || chapters,
    habitats: overrides.habitats,
    pokemon: overrides.pokemon,
    evolutions: overrides.evolutions,
    ...overrides,
  });
}

const NODES = [
  { type: "wild", name: "Route 42" },
  { type: "trainer" },
  { type: "wild", name: "Lake of Rage", roamer: 243 },
  { type: "item" },
  { type: "wild", name: "Route 43" },
  { type: "wild", name: "Route 44" },
];

function baseSave(overrides = {}) {
  const base = {
    trainer: { ...SEED },
    stats: { battles: 0 },
    dex: {},
    buffs: {},
    roam: { at: {} },
    wildN: 35,
    adv: {
      chapter: 15,
      node: 0,
      nodes: NODES.map((node) => ({ ...node })),
      battle: null,
    },
  };
  return {
    ...base,
    ...overrides,
    adv: { ...base.adv, ...(overrides.adv || {}) },
    roam: { ...base.roam, ...(overrides.roam || {}) },
  };
}

function freeRoamer() {
  return { at: { 243: { ch: 15, until: NOW + 1000 } }, caught: [] };
}

function rollOf(n) {
  return engine.qs(`${SEED.since}:${SEED.id}|wild|${n}|0`);
}

test("readWildN：有 wildN 用 wildN，缺失回退 stats.battles，0 有效", () => {
  const hunt = makeHunt();
  assert.deepEqual(hunt.readWildN({ wildN: 42 }), { value: 42, source: "wildN" });
  assert.deepEqual(hunt.readWildN({ stats: { battles: 17 } }), { value: 17, source: "battles" });
  assert.deepEqual(hunt.readWildN({ wildN: 0 }), { value: 0, source: "wildN" });
});

test("rateFor：基础率、地区图鉴 ×2、星桃果 ×2 与到期", () => {
  const hunt = makeHunt();
  const base = hunt.rateFor(baseSave(), "johto", NOW);
  assert.equal(base.base, 1 / 2048);
  assert.equal(base.regionBonus, 1);
  assert.equal(base.buffMult, 1);
  assert.equal(base.rate, 1 / 2048);

  const dex = {};
  for (let id = 1; id <= 151; id++) dex[id] = 1;
  const complete = hunt.rateFor(baseSave({ dex }), "kanto", NOW);
  assert.equal(complete.regionBonus, 2);
  assert.equal(complete.rate, 2 / 2048);

  const active = hunt.rateFor(baseSave({
    buffs: { shiny: { key: "starf-berry", until: NOW + 1000 } },
  }), "johto", NOW);
  assert.equal(active.buffMult, 2);
  assert.equal(active.buffKey, "starf-berry");
  assert.equal(active.rate, 2 / 2048);

  const expired = hunt.rateFor(baseSave({
    buffs: { shiny: { key: "starf-berry", until: NOW - 1 } },
  }), "johto", NOW);
  assert.equal(expired.buffMult, 1);
  assert.equal(expired.buffKey, null);

  const both = hunt.rateFor(baseSave({
    dex,
    buffs: { shiny: { key: "starf-berry", until: NOW + 1000 } },
  }), "kanto", NOW);
  assert.equal(both.rate, 4 / 2048);

  const unknown = hunt.rateFor(baseSave({
    buffs: { shiny: { key: "mystery-berry", until: NOW + 1000 } },
  }), "johto", NOW);
  assert.equal(unknown.buffMult, 1);

  const proto = hunt.rateFor(baseSave({
    buffs: { shiny: { key: "toString", until: NOW + 1000 } },
  }), "johto", NOW);
  assert.equal(proto.buffMult, 1);

  const boundary = hunt.rateFor(baseSave({
    buffs: { shiny: { key: "starf-berry", until: NOW } },
  }), "johto", NOW);
  assert.equal(boundary.buffMult, 1);

  const almost = {};
  for (let id = 1; id <= 151; id++) almost[id] = 1;
  delete almost[25];
  const incomplete = hunt.rateFor(baseSave({ dex: almost }), "kanto", NOW);
  assert.equal(incomplete.regionBonus, 1);
});

test("nextShiny：从 wildN 扫描到第 36 只，距离为 6", () => {
  const hunt = makeHunt();
  const result = hunt.nextShiny(baseSave({ wildN: 30 }), NOW);
  assert.equal(result.start, 30);
  assert.equal(result.source, "wildN");
  assert.equal(result.n, 36);
  assert.equal(result.distance, 6);
  assert.equal(result.capped, false);
  assert.ok(rollOf(35) >= result.rate.rate);
  assert.ok(rollOf(36) < result.rate.rate);
  assert.equal(hunt.nextShiny(baseSave({ wildN: 36 }), NOW).distance, 0);
});

test("nextShiny：扫描上限返回 capped", () => {
  const hunt = makeHunt({ qs: () => 0.5 });
  const result = hunt.nextShiny(baseSave({ wildN: 0 }), NOW);
  assert.equal(result.capped, true);
  assert.equal(result.n, null);
  assert.equal(result.distance, null);
});

test("nextShiny：可传入固定概率扫描（喂果/不喂果）", () => {
  const hunt = makeHunt();
  const plain = hunt.nextShiny(baseSave({ wildN: 0 }), NOW, { rate: 1 / 2048 });
  const berry = hunt.nextShiny(baseSave({ wildN: 0 }), NOW, { rate: 1 / 1024 });
  assert.ok(plain.n != null && berry.n != null);
  assert.ok(berry.n <= plain.n);

  const buffed = baseSave({
    wildN: 0,
    buffs: { shiny: { key: "starf-berry", until: NOW + 1000 } },
  });
  assert.equal(hunt.nextShiny(buffed, NOW).n, berry.n);
  assert.equal(hunt.nextShiny(buffed, NOW, { rate: 1 / 2048 }).n, plain.n);
});

test("nextShinyWithin：只扫描指定的 N 窗口", () => {
  const hunt = makeHunt();
  const save = baseSave({ wildN: 30 });
  assert.equal(hunt.nextShinyWithin(save, { rate: 1 / 2048 }, 6), null);
  const hit = hunt.nextShinyWithin(save, { rate: 1 / 2048 }, 7);
  assert.equal(hit.n, 36);
  assert.equal(hit.distance, 6);
});

test("mapNode：本章游走神兽节点不计入普通野外", () => {
  const hunt = makeHunt();
  const save = baseSave({ roam: freeRoamer() });

  const first = hunt.mapNode(save, 0, NOW);
  assert.equal(first.available, true);
  assert.equal(first.inChapter, true);
  assert.equal(first.nodeIndex, 0);
  assert.equal(first.ordinal, 1);
  assert.equal(first.name, "Route 42");
  assert.equal(first.remaining, 3);

  const second = hunt.mapNode(save, 1, NOW);
  assert.equal(second.nodeIndex, 4);
  assert.equal(second.ordinal, 2);
  assert.equal(second.name, "Route 43");

  const third = hunt.mapNode(save, 2, NOW);
  assert.equal(third.nodeIndex, 5);
  assert.equal(third.ordinal, 3);
  assert.equal(third.name, "Route 44");

  const beyond = hunt.mapNode(save, 3, NOW);
  assert.equal(beyond.inChapter, false);
  assert.equal(beyond.nodeIndex, null);
  assert.equal(beyond.remaining, 3);
});

test("mapNode：游走神兽到期不影响已生成节点", () => {
  const hunt = makeHunt();
  const save = baseSave({ roam: { at: { 243: { ch: 15, until: NOW - 1 } }, caught: [] } });
  const second = hunt.mapNode(save, 1, NOW);
  assert.equal(second.nodeIndex, 4);
  assert.equal(second.name, "Route 43");
});

test("mapNode：游走神兽捕获后按普通野外计数", () => {
  const hunt = makeHunt();
  const save = baseSave({ roam: { at: { 243: { ch: 15, until: NOW + 1000 } }, caught: [243] } });
  const second = hunt.mapNode(save, 1, NOW);
  assert.equal(second.nodeIndex, 2);
  assert.equal(second.name, "Lake of Rage");
  assert.equal(second.remaining, 4);
});

test("mapNode：战斗中从下一个节点开始", () => {
  const hunt = makeHunt();
  const save = baseSave({
    roam: freeRoamer(),
    adv: { node: 0, battle: { kind: "wild" } },
  });
  const node = hunt.mapNode(save, 0, NOW);
  assert.equal(node.nodeIndex, 4);
  assert.equal(node.name, "Route 43");
  assert.equal(node.remaining, 2);
});

test("mapNode：特殊模式与无节点状态", () => {
  const hunt = makeHunt();
  assert.equal(hunt.mapNode(baseSave({ adv: { event: {} } }), 0, NOW).reason, "special");
  assert.equal(hunt.mapNode({}, 0, NOW).reason, "no-adventure");
  assert.equal(hunt.mapNode(baseSave({ adv: { nodes: [] } }), 0, NOW).reason, "no-nodes");
});

test("analyze：组合章节、闪光编号与节点位置", () => {
  const hunt = makeHunt();
  const result = hunt.analyze(baseSave({ wildN: 35, roam: freeRoamer() }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.chapterIndex, 15);
  assert.equal(result.chapterName, "昆虫徽章");
  assert.equal(result.regionKey, "johto");
  assert.equal(result.start, 35);
  assert.equal(result.source, "wildN");
  assert.equal(result.nextN, 36);
  assert.equal(result.distance, 1);
  assert.equal(result.node.name, "Route 43");
  assert.equal(result.node.ordinal, 2);
  assert.equal(result.battleShiny, false);
});

test("analyze：关都章节解析为 kanto，并在图鉴集齐时应用 ×2", () => {
  const hunt = makeHunt({
    wildModel,
    wildData,
    habitats: habitatData,
    pokemon: dexData.pokemon,
    evolutions: dexData.evolutions,
  });
  const dex = {};
  for (let id = 1; id <= 151; id++) dex[id] = 1;
  const save = baseSave({
    dex,
    wildN: 0,
    adv: {
      chapter: 0,
      nodes: [{ type: "wild", name: "1号道路", pool: [{ id: 1, min: 2, max: 5, w: 1 }] }],
    },
  });
  const result = hunt.analyze(save, NOW);
  assert.equal(result.ok, true);
  assert.equal(result.regionKey, "kanto");
  assert.equal(result.chapterName, chapters[0].name);
  assert.equal(result.rate.regionBonus, 2);
  assert.equal(result.rate.rate, 2 / 2048);
});

test("analyze：当前闪光率与下一只闪的未来投影分开", () => {
  const hunt = makeHunt();
  const save = baseSave({
    wildN: 35,
    buffs: { shiny: { key: "starf-berry", until: NOW + 1 } },
  });
  const paceSamples = [
    { at: NOW - 60000, wildN: 15, node: 0, nodeCount: 20 },
    { at: NOW, wildN: 35, node: 6, nodeCount: 20 },
  ];
  const info = hunt.analyze(save, NOW, { paceSamples });
  assert.equal(info.rate.buffMult, 2);
  assert.equal(info.nextRate.buffMult, 1);
});

test("analyze：无存档、无冒险进度、特殊模式与扫描上限", () => {
  const hunt = makeHunt();
  assert.equal(hunt.analyze(null, NOW).reason, "no-save");
  assert.equal(hunt.analyze({}, NOW).reason, "no-adventure");
  assert.equal(hunt.analyze(baseSave({ adv: { event: {} } }), NOW).reason, "special");
  assert.equal(makeHunt({ qs: () => 0.5 }).analyze(baseSave({ wildN: 0 }), NOW).reason, "scan-limit");
});

test("analyze：wildN 缺失时用 stats.battles 起算", () => {
  const hunt = makeHunt();
  const result = hunt.analyze(baseSave({
    wildN: undefined,
    stats: { battles: 35 },
    roam: freeRoamer(),
  }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.start, 35);
  assert.equal(result.source, "battles");
  assert.equal(result.nextN, 36);
  assert.equal(result.distance, 1);
});

test("analyze：战斗中的节点偏移与 wildN 一致", () => {
  const hunt = makeHunt();
  const result = hunt.analyze(baseSave({
    wildN: 35,
    roam: freeRoamer(),
    adv: { node: 0, battle: { kind: "wild", enemies: [{ id: 25 }] } },
  }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.distance, 1);
  assert.equal(result.node.nodeIndex, 5);
  assert.equal(result.node.name, "Route 44");
  assert.equal(result.node.ordinal, 2);
  assert.equal(result.node.remaining, 2);
});

test("analyze：当前战斗本身是闪", () => {
  const hunt = makeHunt();
  const result = hunt.analyze(baseSave({
    wildN: 100,
    adv: { battle: { kind: "wild", enemies: [{ id: 25, shiny: true }] } },
  }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.battleShiny, true);
  assert.equal(result.nextN, null);
});

test("analyze：当前闪优先于扫描上限", () => {
  const hunt = makeHunt({ qs: () => 0.5 });
  const result = hunt.analyze(baseSave({
    wildN: 0,
    adv: { battle: { kind: "wild", enemies: [{ id: 25, shiny: true }] } },
  }), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.battleShiny, true);
});

test("activePool：节点 pool 按 when 过滤，morning 同时算 day", () => {
  const hunt = makeHunt();
  const node = { type: "wild", pool: [
    { id: 1, min: 2, max: 5, w: 70 },
    { id: 4, min: 2, max: 5, w: 30, when: ["night"] },
    { id: 7, min: 2, max: 5, w: 20, when: ["day"] },
  ] };
  assert.deepEqual(hunt.activePool(node, 0, NOON).pool.map((p) => p.id), [1, 7]);
  const morning = Date.UTC(2026, 11, 2, 1, 0); // 上海 09:00
  assert.deepEqual(hunt.activePool(node, 0, morning).pool.map((p) => p.id), [1, 7]);
  const night = Date.UTC(2026, 11, 2, 13, 0); // 上海 21:00
  assert.deepEqual(hunt.activePool(node, 0, night).pool.map((p) => p.id), [1, 4]);
});

test("activePool：habitat 的 night 覆盖、0 权重移除与天气追加", () => {
  const habitats = {
    habitats: {
      "test-area": {
        base: { 1: 70, 4: 30 },
        night: { 1: 0, 4: 80, 7: 20 },
        rain: { 7: 50 },
      },
    },
    encounters: {},
  };
  const chapters = [{ name: "测试", region: "kanto", weather: "rain" }];
  const hunt = makeHunt({ habitats, chapters });
  const node = { type: "wild", areas: ["test-area"], lv: [2, 5] };

  const day = hunt.activePool(node, 0, NOON);
  assert.equal(day.source, "habitat");
  assert.deepEqual(day.pool, [
    { id: 1, w: 70, min: 2, max: 5 },
    { id: 4, w: 30, min: 2, max: 5 },
    { id: 7, w: 50, min: 2, max: 5 },
  ]);

  const night = hunt.activePool(node, 0, Date.UTC(2026, 11, 2, 13, 0));
  assert.deepEqual(night.pool.map((p) => [p.id, p.w]), [[4, 80], [7, 50]]);
});

test("activePool：冲突键按全键/名字消歧，node.species 优先于 habitat", () => {
  const habitats = {
    habitats: { "test-area": { base: { 1: 70 } } },
    habitatVariants: { "test-area": [
      { name: "Land", key: "Land|test-area", value: { base: { 1: 70 } } },
      { name: "Sea", key: "Sea|test-area", value: { base: { 4: 80 } } },
    ] },
    habitatsByKey: { "Sea|test-area": { base: { 4: 80 } } },
    encounters: {},
  };
  const hunt = makeHunt({ habitats });
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Sea", areas: ["test-area"], lv: [2, 5] }, 0, NOON).pool,
    [{ id: 4, w: 80, min: 2, max: 5 }],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Other", areas: ["test-area"], lv: [2, 5] }, 0, NOON).pool,
    [{ id: 1, w: 70, min: 2, max: 5 }],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", species: [7], lv: [2, 5] }, 0, NOON).pool,
    [{ id: 7, w: 1, min: 2, max: 5 }],
  );
});

test("pickBase：已知 seed/N 的加权抽取与等级", () => {
  const hunt = makeHunt();
  const pool = [
    { id: 1, w: 50, min: 2, max: 5 },
    { id: 4, w: 50, min: 2, max: 5 },
  ];
  assert.deepEqual(hunt.pickBase(pool, "test-seed", 100), { id: 1, level: 5, min: 2, max: 5 });
  // 普通野外先消耗一个 wildsp 随机数（幻兽判定），物种/等级用 salt 1/2。
  assert.deepEqual(
    hunt.pickBase(pool, "test-seed", 100, 1),
    { id: 4, level: 4, min: 2, max: 5 },
  );

  const route101 = [
    { id: 252, w: 5, min: 2, max: 3 },
    { id: 261, w: 25, min: 2, max: 3 },
    { id: 263, w: 35, min: 2, max: 3 },
    { id: 265, w: 30, min: 2, max: 3 },
  ];
  assert.deepEqual(hunt.pickBase(route101, "test-seed", 73376), { id: 263, level: 3, min: 2, max: 3 });
});

test("pickBase：兜底与 He 一致，选中原池首项", () => {
  const hunt = makeHunt({ qs: (key) => (key.endsWith("|0") ? 1.0000001 : 0) });
  const pool = [
    { id: 1, w: 50, min: 2, max: 5 },
    { id: 4, w: 50, min: 2, max: 5 },
  ];
  assert.deepEqual(hunt.pickBase(pool, "test-seed", 0), { id: 1, level: 2, min: 2, max: 5 });
});

test("pickBase：空池、零权重与单个候选", () => {
  const hunt = makeHunt();
  assert.equal(hunt.pickBase([], "test-seed", 0), null);
  assert.deepEqual(
    hunt.pickBase([{ id: 9, w: 0, min: 2, max: 2 }, { id: 10, w: 1, min: 2, max: 2 }], "test-seed", 0),
    { id: 10, level: 2, min: 2, max: 2 },
  );
});

test("upcomingWild：wild 计数，trainer/static 跳过，自由游走不计数，已捕获游走计数", () => {
  const nodes = [
    { type: "wild", name: "W0", pool: [{ id: 1, min: 2, max: 2, w: 1 }] },
    { type: "trainer" },
    { type: "wild", name: "W2", roamer: 243 },
    { type: "wild", name: "W3", roamer: 244, pool: [{ id: 4, min: 2, max: 2, w: 1 }] },
    { type: "wild", name: "W4", phenom: "grass" },
    { type: "wild", name: "W5", way: true, pool: [{ id: 7, min: 2, max: 2, w: 1 }] },
    { type: "static" },
  ];
  const save = baseSave({
    wildN: 100,
    adv: { chapter: 15, node: 0, nodes, battle: null },
    roam: { at: {}, caught: [244] },
  });
  const result = makeHunt().upcomingWild(save, NOW);
  assert.equal(result.start, 100);
  assert.deepEqual(result.nodes.map((r) => [r.nodeIndex, r.n]), [[0, 100], [3, 101], [4, 102], [5, 103]]);
});

test("upcomingWild：当前 wild 战斗从下一个节点开始，phenom 计入但基础形态待确认", () => {
  const nodes = [
    { type: "wild", name: "current" },
    { type: "wild", name: "next", phenom: "grass" },
    { type: "wild", name: "after", pool: [{ id: 1, min: 2, max: 2, w: 1 }] },
  ];
  const save = baseSave({
    wildN: 200,
    adv: { chapter: 15, node: 0, battle: { kind: "wild" }, nodes },
  });
  const result = makeHunt().upcomingWild(save, NOW);
  assert.deepEqual(result.nodes.map((r) => [r.nodeIndex, r.n, r.poolSource]), [[1, 200, "phenomenon"], [2, 201, "node"]]);
  assert.equal(result.nodes[0].base, null);
});

test("upcomingWild：普通野外用 salt+1，way 节点用 salt 0", () => {
  const pool = [
    { id: 1, min: 2, max: 5, w: 50 },
    { id: 4, min: 2, max: 5, w: 50 },
  ];
  const nodes = [
    { type: "wild", name: "normal", pool },
    { type: "wild", name: "way", way: true, pool },
  ];
  const hunt = makeHunt({ wildData });
  const save = baseSave({ wildN: 100, adv: { chapter: 15, node: 0, nodes, battle: null } });
  const result = hunt.upcomingWild(save, NOW);
  const seed = `${SEED.since}:${SEED.id}`;
  assert.deepEqual(result.nodes[0].base, hunt.pickBase(pool, seed, 100, 1));
  const wayResult = makeHunt().upcomingWild(save, NOW);
  assert.deepEqual(wayResult.nodes[1].base, hunt.pickBase(pool, seed, 101, 0));
});

test("upcomingWild：卡洛斯没有地区幻兽检查，群聚估算用 salt 0", () => {
  const pool = [
    { id: 1, min: 2, max: 5, w: 50 },
    { id: 4, min: 2, max: 5, w: 50 },
  ];
  const nodes = [{ type: "wild", name: "Route 2", pool }];
  const hunt = makeHunt({ wildData });
  const save = baseSave({ wildN: 100, adv: { chapter: 84, node: 0, nodes, battle: null } });
  const result = hunt.upcomingWild(save, NOW);
  const seed = `${SEED.since}:${SEED.id}`;
  assert.deepEqual(result.nodes[0].estimateBase, hunt.pickBase(pool, seed, 100, 0));
  assert.notDeepEqual(result.nodes[0].estimateBase, hunt.pickBase(pool, seed, 100, 1));
});

const POKEMON = { 1: { name: "种子" }, 2: { name: "草" }, 3: { name: "花" }, 25: { name: "皮卡丘" }, 26: { name: "雷丘" } };
const EVOLUTIONS = {
  1: [{ to: 2, level: 16 }],
  2: [{ to: 3, level: 32 }],
  25: [{ to: 26, item: "thunder-stone" }],
};

test("stageOdds：只算等级进化，2/3 阶段概率归一化", () => {
  const hunt = makeHunt({ pokemon: POKEMON, evolutions: EVOLUTIONS });
  const two = hunt.stageOdds(1, 20, 0);
  assert.deepEqual(two.map((s) => s.id), [1, 2]);
  assert.ok(Math.abs(two[0].p - 70 / 95) < 1e-9);
  assert.ok(Math.abs(two[1].p - 25 / 95) < 1e-9);

  const three = hunt.stageOdds(1, 40, 0);
  assert.deepEqual(three.map((s) => s.id), [1, 2, 3]);
  assert.deepEqual(three.map((s) => s.p), [0.7, 0.25, 0.05]);
});

test("stageOdds：石头进化不算，缺口目标概率为 0", () => {
  const hunt = makeHunt({ pokemon: POKEMON, evolutions: EVOLUTIONS });
  assert.deepEqual(hunt.stageOdds(25, 40, 0), [{ id: 25, p: 1 }]);
  assert.equal(hunt.stageOdds(1, 40, 0).some((s) => s.id === 26), false);
});

test("stageOdds：跨世代目标只看区域上限，不因低于下界被丢掉", () => {
  const pokemon = { 16: { name: "波波" }, 17: { name: "比比鸟" }, 18: { name: "大比鸟" } };
  const evolutions = {
    16: [{ to: 17, level: 18 }],
    17: [{ to: 18, level: 36 }],
  };
  const hunt = makeHunt({ pokemon, evolutions });
  // 城都图鉴是 [152, 251]；16/17 在城都仍是真实野外物种。
  assert.deepEqual(hunt.stageOdds(16, 30, 15).map((s) => s.id), [16, 17]);
});

test("activePool：habitat 优先、跨世代上限、species 无 lv 回退与 lv 偏移", () => {
  const habitats = {
    habitats: {},
    habitatVariants: {},
    habitatsByKey: {
      "Both|test-area": { base: { 25: 100 } },
      "Special|species": { base: { 7: 60, 9: 40 } },
      "Cross|test-area": { base: { 16: 70, 152: 30, 252: 10 } },
      "Level|test-area": { base: { 1: 100 }, lv: { 1: 3 } },
    },
    encounters: {},
  };
  const hunt = makeHunt({ habitats });
  const johto = 15; // dex-source-data[15].region === "johto"

  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Both", areas: ["test-area"], lv: [2, 5], pool: [{ id: 1, min: 2, max: 5, w: 1 }] }, johto, NOON).pool.map((p) => p.id),
    [25],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Special", species: [7], lv: [2, 5] }, johto, NOON).pool.map((p) => p.id),
    [7, 9],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Cross", areas: ["test-area"], lv: [2, 5] }, johto, NOON).pool.map((p) => p.id),
    [16, 152],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Level", areas: ["test-area"], lv: [2, 5] }, johto, NOON).pool,
    [{ id: 1, w: 100, min: 5, max: 8 }],
  );

  const noLevel = hunt.activePool({ type: "wild", name: "Special", species: [7] }, johto, NOON);
  assert.equal(noLevel.source, "habitat");
  assert.equal(noLevel.levelUnknown, true);
  assert.deepEqual(noLevel.pool, [
    { id: 7, w: 60, min: null, max: null },
    { id: 9, w: 40, min: null, max: null },
  ]);
});

test("paceOf：最近 10 分钟、间隔断开与样本不足", () => {
  const hunt = makeHunt();
  const samples = Array.from({ length: 11 }, (_, i) => ({ at: NOW + i * 10000, wildN: 100 + i * 10 }));
  const pace = hunt.paceOf(samples, NOW + 100000);
  assert.equal(Math.round(pace.perMinute), 60);
  assert.equal(pace.count, 11);

  const gapped = [...samples.slice(0, 2), { at: NOW + 200000, wildN: 200 }];
  assert.equal(hunt.paceOf(gapped, NOW + 200000), null);
  assert.equal(hunt.paceOf([{ at: NOW, wildN: 100 }], NOW), null);
});

test("paceOf：忽略未来样本，wildN 回退时丢弃尾段", () => {
  const hunt = makeHunt();
  const samples = Array.from({ length: 11 }, (_, i) => ({ at: NOW + i * 10000, wildN: 100 + i * 10 }));
  const withFuture = [...samples, { at: NOW + 200000, wildN: 500 }];
  const pace = hunt.paceOf(withFuture, NOW + 100000);
  assert.ok(pace);
  assert.equal(Math.round(pace.perMinute), 60);
  assert.equal(pace.count, 11);

  const rolledBack = samples.map((sample, index) => (
    index === 4 ? { ...sample, wildN: 20 } : sample
  ));
  assert.equal(hunt.paceOf(rolledBack, NOW + 100000), null);
});

test("nodePaceOf：本章节点速度与剩余时间", () => {
  const hunt = makeHunt();
  const samples = Array.from({ length: 6 }, (_, i) => ({
    at: NOW + i * 60000,
    node: 10 + i * 2,
    chapter: 50,
    nodeCount: 34,
  }));
  const pace = hunt.nodePaceOf(samples, NOW + 300000);
  assert.equal(Math.round(pace.perMinute), 2);
  assert.equal(pace.node, 20);
  assert.equal(pace.nodeCount, 34);
  assert.equal(pace.remaining, 14);
  assert.equal(pace.etaMs, 7 * 60000);
  assert.equal(pace.count, 6);
});

test("itemOdds：按徽章解锁树果，概率总和为 1", () => {
  const hunt = makeHunt({ wildData });
  const early = hunt.itemOdds(50); // 神奥第 3 章：2 枚徽章
  const keys = early.map((entry) => entry.key);
  assert.ok(keys.includes("berry-oran"));
  assert.equal(keys.includes("berry-pecha"), false);
  assert.equal(keys.includes("golden-razz-berry"), false);
  const money = early.find((entry) => entry.key === "money");
  assert.ok(Math.abs(money.p - 25.75 / 67.75) < 1e-9);
  assert.ok(Math.abs(early.reduce((sum, entry) => sum + entry.p, 0) - 1) < 1e-9);

  const later = hunt.itemOdds(51); // 3 枚徽章后解锁桃桃果与金色蔓莓果
  assert.ok(later.some((entry) => entry.key === "berry-pecha"));
  assert.ok(later.some((entry) => entry.key === "golden-razz-berry"));
});

test("nodePaceOf：节点回退/换章断开，间隔过长或样本不足为空", () => {
  const hunt = makeHunt();
  const rebuilt = [
    { at: NOW, node: 5, chapter: 50, nodeCount: 34 },
    { at: NOW + 60000, node: 7, chapter: 50, nodeCount: 34 },
    { at: NOW + 120000, node: 9, chapter: 50, nodeCount: 34 },
    { at: NOW + 180000, node: 2, chapter: 50, nodeCount: 34 },
    { at: NOW + 240000, node: 4, chapter: 50, nodeCount: 34 },
    { at: NOW + 300000, node: 6, chapter: 50, nodeCount: 34 },
  ];
  const pace = hunt.nodePaceOf(rebuilt, NOW + 300000);
  assert.equal(Math.round(pace.perMinute), 2);
  assert.equal(pace.node, 6);
  assert.equal(pace.count, 3);

  const switched = [...rebuilt, { at: NOW + 360000, node: 1, chapter: 51, nodeCount: 30 }];
  assert.equal(hunt.nodePaceOf(switched, NOW + 360000), null);

  const idle = [{ at: NOW, node: 5, chapter: 50, nodeCount: 34 }, { at: NOW + 60000, node: 5, chapter: 50, nodeCount: 34 }];
  assert.equal(hunt.nodePaceOf(idle, NOW + 60000), null);

  const gapped = [{ at: NOW, node: 5, chapter: 50, nodeCount: 34 }, { at: NOW + 200000, node: 9, chapter: 50, nodeCount: 34 }];
  assert.equal(hunt.nodePaceOf(gapped, NOW + 200000), null);
});

test("nextShinyTimed：buff 到期后使用较低率，N 晚于当前率", () => {
  const hunt = makeHunt();
  const save = baseSave({
    wildN: 0,
    buffs: { shiny: { key: "starf-berry", until: NOW + 1000 } },
    adv: { chapter: 15, node: 0, nodes: [], battle: null },
  });
  const fast = hunt.nextShinyTimed(save, NOW, null);
  const timed = hunt.nextShinyTimed(save, NOW, { perMinute: 60, spanMs: 60000, count: 60 });
  assert.ok(timed.n >= fast.n);
});

test("analyze：目标闪概率与 certainty", () => {
  const hunt = makeHunt({
    qs: (value) => (value.includes("|wild|") ? 0 : 0.5),
    pokemon: POKEMON,
    evolutions: EVOLUTIONS,
  });
  const save = baseSave({
    wildN: 100,
    adv: {
      chapter: 0,
      node: 0,
      battle: null,
      nodes: [{ type: "wild", name: "x", pool: [{ id: 1, min: 20, max: 20, w: 1 }] }],
    },
  });
  const result = hunt.analyze(save, NOW, { targetId: 2 });
  assert.equal(result.run.nodes[0].shiny, true);
  assert.equal(result.run.nodes[0].base.id, 1);
  assert.equal(result.targetShiny.id, 1);
  assert.ok(Math.abs(result.targetShiny.probability - 25 / 95) < 1e-9);
  assert.equal(result.targetShiny.certainty, false);
});

test("analyze：基础形态等级未知时不给确定结论", () => {
  const habitats = {
    habitats: {},
    habitatVariants: {},
    habitatsByKey: { "NoLv|species": { base: { 7: 100 } } },
    encounters: {},
  };
  const hunt = makeHunt({
    habitats,
    qs: (value) => (value.includes("|wild|") ? 0 : 0.3),
  });
  const save = baseSave({
    wildN: 100,
    adv: {
      chapter: 15,
      node: 0,
      battle: null,
      nodes: [{ type: "wild", name: "NoLv", species: [7] }],
    },
  });
  const result = hunt.analyze(save, NOW, { targetId: 7 });
  assert.equal(result.run.nodes[0].base.id, 7);
  assert.equal(result.run.nodes[0].base.level, null);
  assert.equal(result.targetShiny.probability, 1);
  assert.equal(result.targetShiny.certainty, false);
});

test("activePool：wild-model 使用天气/条件池", () => {
  let chapter = -1;
  let step = null;
  wildData.chapters.forEach((entry, index) => {
    if (chapter >= 0) return;
    const found = (entry.steps || []).find((candidate) => candidate
      && candidate.kind === "route"
      && !candidate.indoor
      && Array.isArray(candidate.areas)
      && candidate.areas.length);
    if (found) {
      chapter = index;
      step = found;
    }
  });
  assert.ok(chapter >= 0 && step, "wild data should contain a route step");

  const node = {
    type: "wild",
    name: step.name,
    areas: step.areas,
    lv: step.lv || [2, 5],
    ch: chapter,
  };
  const save = baseSave({ adv: { chapter, node: 0, nodes: [node], battle: null } });
  const hunt = makeHunt({
    wildModel,
    wildData,
    habitats: habitatData,
    pokemon: dexData.pokemon,
    evolutions: dexData.evolutions,
  });

  const rain = hunt.activePool(node, chapter, NOW, { phase: "night", weather: "rain", season: "autumn" }, save);
  assert.ok(rain.pool.length > 0);
  assert.ok(rain.pool.every((entry) => entry.id > 0 && entry.w > 0));
  assert.ok(["habitat", "encounters", "node"].includes(rain.source));
  assert.equal(rain.conditions.weather, "rain");

  const dry = hunt.activePool(node, chapter, NOW, { phase: "night", season: "autumn" }, save);
  assert.ok(dry.pool.length > 0);
});

test("Horde-ready runs keep ordinary wild slots and expose an estimate", () => {
  const hunt = makeHunt({ wildData, qs: () => 0 });
  const node = { type: "wild", name: "Route 43", pool: [{ id: 161, min: 20, max: 25, w: 1 }] };
  const save = baseSave({
    travel: { to: ["kalos"] },
    adv: { unlocked: 84, nodes: [node, node] },
  });
  const result = hunt.upcomingWild(save, NOW);
  assert.deepEqual(result.nodes.map(({ n, base, stages }) => [n, base, stages]), [[35, null, []], [36, null, []]]);
  assert.deepEqual(
    result.nodes.map(({ estimateBase, estimateStages }) => [estimateBase, estimateStages]),
    [
      [{ id: 161, level: 20, min: 20, max: 25 }, [{ id: 161, p: 1 }]],
      [{ id: 161, level: 20, min: 20, max: 25 }, [{ id: 161, p: 1 }]],
    ],
  );
  assert.equal(hunt.mapNode(save, 1, NOW).nodeIndex, 1);
  assert.equal(hunt.analyze(save, NOW, { targetId: 161 }).targetShiny, null);
});

test("Horde-ready town special encounters stay single and keep a base prediction", () => {
  const hunt = makeHunt({ wildData, qs: () => 0 });
  const node = { type: "wild", name: "Town", town: true, special: true, pool: [{ id: 161, min: 20, max: 25, w: 1 }] };
  const save = baseSave({
    travel: { to: ["kalos"] },
    adv: { unlocked: 84, nodes: [node] },
  });
  const [entry] = hunt.upcomingWild(save, NOW).nodes;
  assert.equal(entry.predictionUnavailable, undefined);
  assert.deepEqual(entry.base, { id: 161, level: 20, min: 20, max: 25 });
  assert.equal(entry.estimateBase, undefined);
});

test("a shiny member other than the lead is detected in an active Horde", () => {
  const hunt = makeHunt({ wildData, qs: () => 0.5 });
  const save = baseSave({ adv: { battle: {
    kind: "wild",
    horde: true,
    enemies: [{ id: 703, level: 24 }, { id: 703, level: 24, shiny: true }],
  } } });
  const result = hunt.analyze(save, NOW);
  assert.deepEqual(result.battleHorde, { size: 2, shinyCount: 1, displayEnemy: { id: 703, level: 24, shiny: true } });
  assert.equal(result.battleShiny, true);
  assert.equal(result.nextN, null);
});

test("item odds use Cheri at the first badge and unlock Bluk after three badges", () => {
  const hunt = makeHunt({ wildData });
  const first = new Map(hunt.itemOdds(0).map(({ key, p }) => [key, p]));
  const later = new Map(hunt.itemOdds(3).map(({ key, p }) => [key, p]));
  assert.ok(first.get("cheri-berry") > 0);
  assert.equal(first.has("bluk-berry"), false);
  assert.equal(first.has("razz-berry"), false);
  assert.ok(later.get("bluk-berry") > 0);
});
