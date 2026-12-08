const { test } = require("node:test");
const assert = require("node:assert/strict");
const wild = require("../dex-wild-data.js");
const habitat = require("../dex-habitat-data.js");
const engine = require("../engine.js");
const wildModel = require("../wild-model.js");

globalThis.self = globalThis;
require("../data.js");
const dex = globalThis.PokecatchEggData;

const NOW = Date.UTC(2026, 11, 3, 20, 0);

function makeModel(save, conditions) {
  return wildModel.create({
    wild,
    habitat,
    pokemon: dex.pokemon,
    evolutions: dex.evolutions,
    regions: engine.REGIONS,
    save,
    now: NOW,
    conditions,
  });
}

function saveFor(chapter = 15) {
  return {
    trainer: { since: "test-seed", id: "1" },
    wildN: 100,
    adv: { chapter, nodes: [], battle: null, unlocked: chapter + 2 },
    roam: { caught: [] },
  };
}

test("wild model：夜间/雨天的 habitat 池与形态基础", () => {
  const model = makeModel(saveFor(15), { phase: "night", weather: "rain", season: "autumn" });
  const info = model.poolFor({ name: "Route 43", bg: "forest", type: "wild", areas: ["gsc:johto-route-43-area"], lv: [20, 25] }, 15);
  assert.equal(info.source, "habitat");
  assert.ok(info.pool.length > 0);
  assert.equal(info.conditions.phase, "night");
  assert.equal(info.conditions.weather, "rain");
  assert.equal(info.conditions.season, "autumn");
  assert.ok(info.pool.every((entry) => entry.w > 0 && Number.isFinite(entry.min) && Number.isFinite(entry.max)));
});

test("wild model：室内节点忽略天气", () => {
  const model = makeModel(saveFor(76), { phase: "night", weather: "storm", season: "autumn" });
  const info = model.poolFor({
    name: "Tour Dragospire",
    bg: "cave",
    type: "wild",
    areas: [
      "bw:dragonspiral-tower-outside",
      "bw:dragonspiral-tower-entrance",
      "bw:dragonspiral-tower-1f",
      "bw:dragonspiral-tower-2f",
    ],
    lv: [55, 56],
  }, 76);
  assert.equal(info.conditions.weather, null);
  assert.ok(info.pool.length > 0);
});

test("wild model：等级进化链与阶段概率", () => {
  const model = makeModel(saveFor(76), { phase: "night", weather: null, season: "autumn" });
  const stages = model.stageOdds(616, 54, 76);
  assert.deepEqual(stages.map((stage) => stage.id), [616, 617]);
  assert.ok(Math.abs(stages[0].p - 0.7368421052631579) < 1e-9);
  assert.ok(Math.abs(stages[1].p - 0.2631578947368421) < 1e-9);
});

test("wild model：季节形态与基础映射", () => {
  const model = makeModel(saveFor(76), { phase: "night", weather: null, season: "autumn" });
  assert.equal(model.baseOf(58502), 585);
  assert.equal(model.seasonOf(58502), "autumn");
  assert.equal(model.isForm(58502), true);
});

test("wild model：Ra 保留 habitat 池顺序，不按比例排序", () => {
  const model = makeModel(saveFor(15), { phase: "day", weather: null, season: "autumn" });
  const node = { name: "Route 43", bg: "forest", type: "wild", areas: ["gsc:johto-route-43-area"], lv: [20, 25] };
  const habitatEntry = habitat.habitatsByKey["Route 43|gsc:johto-route-43-area"];
  const firstBase = Object.keys((habitatEntry && habitatEntry.base) || {})[0];
  const info = model.poolFor(node, 15);
  assert.equal(info.source, "habitat");
  assert.equal(info.pool[0].id, +firstBase);
});

test("wild model：G 条件规则只按 phase/weather，不按 season", () => {
  const customHabitat = {
    habitats: {}, habitatVariants: {}, habitatsByKey: {},
    encounters: { "test-area": [[25, 2, 5, 1, "walk"]] },
  };
  const customWild = {
    ...wild,
    conditionalWild: { OFF: 0, DROP: 0.2, RULES: [{ bg: "forest", when: ["autumn"], only: true, add: [[133, 0.5]] }] },
  };
  const model = wildModel.create({
    wild: customWild, habitat: customHabitat, pokemon: dex.pokemon, evolutions: dex.evolutions,
    save: saveFor(0), now: NOW, conditions: { phase: "day", weather: null, season: "autumn" },
  });
  const info = model.poolFor({ type: "wild", name: "Test", bg: "forest", areas: ["test-area"], lv: [2, 5] }, 0);
  assert.equal(info.source, "encounters");
  assert.equal(info.pool.some((entry) => entry.id === 133 && entry.w > 0), false);
});

test("wild model：node.dex 上限过滤 G 新增物种", () => {
  const customHabitat = {
    habitats: {}, habitatVariants: {}, habitatsByKey: {},
    encounters: { "test-area": [[25, 2, 5, 1, "walk"]] },
  };
  const customWild = {
    ...wild,
    conditionalWild: { OFF: 0, DROP: 0.2, RULES: [{ bg: "forest", when: ["day"], only: true, add: [[133, 0.5]] }] },
  };
  const model = wildModel.create({
    wild: customWild, habitat: customHabitat, pokemon: dex.pokemon, evolutions: dex.evolutions,
    save: saveFor(0), now: NOW, conditions: { phase: "day", weather: null, season: "autumn" },
  });
  const info = model.poolFor({
    type: "wild", name: "Test", bg: "forest", areas: ["test-area"], lv: [2, 5], dex: [1, 20],
  }, 0);
  assert.equal(info.pool.some((entry) => entry.id === 133), false);
  assert.equal(info.pool.some((entry) => entry.id === 25), false);
});

test("wild model：baby 物种默认不进池", () => {
  const model = makeModel(saveFor(0), { phase: "day", weather: null, season: "autumn" });
  const info = model.poolFor({ type: "wild", name: "Nowhere", lv: [2, 5] }, 0);
  assert.equal(info.pool.some((entry) => entry.id === 172), false);
});

test("wild model：条件覆盖缺少 weather 时按无天气，不回退模型预报", () => {
  const model = makeModel(saveFor(0), { phase: "day", season: "autumn" });
  const info = model.poolFor({
    type: "wild", name: "Route 1", bg: "grass", areas: ["kanto-route-1-area"], lv: [2, 5],
  }, 0);
  assert.equal(info.conditions.weather, null);
  // 7 杰尼龟 只来自 Route 1 的雨天池；天气未知时不应进入。
  assert.equal(info.pool.some((entry) => entry.id === 7 && entry.w > 0), false);
});

test("wild model：夜间时间权重在 Route 101 覆盖基础池", () => {
  const model = makeModel(saveFor(31), { phase: "night", season: "autumn" });
  const info = model.poolFor({ name: "Route 101", bg: "prairie", type: "wild", areas: ["rse:hoenn-route-101-area"], lv: [2, 3] }, 31);
  assert.deepEqual(info.pool.map((entry) => [entry.id, entry.w]), [[261, 45], [263, 35]]);
});

test("wild model：rare/dex buff 按进化线期望倍率缩放池权重", () => {
  const save = saveFor(31);
  save.buffs = {
    rare: { key: "nanab-berry", until: NOW + 1000 },
    dex: { key: "enigma-berry", until: NOW + 1000 },
  };
  const regs = { hoenn: 1 };
  save.dex = Object.fromEntries([261, 263, 265, 266, 267].map((id) => [id, { regs }]));
  const model = makeModel(save, { phase: "day", season: "autumn" });
  const info = model.poolFor({ name: "Bois Clémenti", bg: "forest", type: "wild", areas: ["rse:petalburg-woods-area"], lv: [12, 15] }, 31);
  const weights = Object.fromEntries(info.pool.map((entry) => [entry.id, +entry.w.toFixed(4)]));
  assert.equal(weights[261], 20);
  assert.equal(weights[263], 20);
  // v0.6.01 classifies 267 as uncommon, so Nanab leaves its line unchanged.
  assert.equal(weights[265], 25);
});

test("wild model：按章节和时间取任意天气", () => {
  const model = makeModel(saveFor(0), null);
  const fixedSlot = Math.floor(NOW / 3600000) % 2;
  assert.equal(model.weather.chapterAt(40, NOW), ["storm", "sun"][fixedSlot]);
  assert.equal(model.weather.chapterAt(0, NOW), model.weather.current({ ch: 0, bg: "forest" }));
  assert.equal(model.weather.chapterAt(999, NOW), undefined);
});

test("habitat merges an underleveled evolution into its available predecessor", () => {
  const model = makeModel(saveFor(84), { phase: "day" });
  const node = { name: "Forêt de Neuvartault", areas: ["xy:santalune-forest-area"], lv: [3, 4] };
  const { pool } = model.poolFor(node, 84);
  assert.equal(pool.some(({ id }) => id === 11), false);
  assert.deepEqual(pool.find(({ id }) => id === 10), { id: 10, min: 3, max: 4, w: 16.8, when: ["day"], on: true });
  assert.ok(pool.some(({ id }) => id === 664));
  assert.deepEqual(model.stageOdds(66901, 20, 84).map(({ id }) => id), [66901, 67001]);
});

test("habitat pool distinguishes new berry tiers and retains the pool if Cheri zeros every weight", () => {
  const node = { name: "Test", habitat: "test", lv: [5, 5] };
  const customHabitat = { habitatsByKey: { test: { base: { 16: 10, 25: 10, 133: 10 } }, rareOnly: { base: { 133: 5 } } } };
  const customWild = { ...wild, tierIndex: { 16: 0, 25: 1, 133: 2 } };
  const pool = (key, habitat = "test", caught = {}) => wildModel.create({
    wild: customWild, habitat: customHabitat, pokemon: dex.pokemon, evolutions: dex.evolutions,
    save: { ...saveFor(0), dex: caught, buffs: { [key === "enigma-berry" ? "dex" : "rare"]: { key, until: NOW + 1 } } },
    now: NOW, conditions: { phase: "day" },
  }).poolFor({ ...node, habitat }, 0).pool.map(({ id, w }) => [id, Math.round(w)]);
  assert.deepEqual(pool("cheri-berry"), [[16, 10]]);
  assert.deepEqual(pool("bluk-berry"), [[16, 10], [25, 20], [133, 10]]);
  assert.deepEqual(pool("enigma-berry", "test", { 16: { regs: { kanto: 1 } } }), [[16, 10], [25, 30], [133, 30]]);
  assert.deepEqual(pool("cheri-berry", "rareOnly"), [[133, 5]]);
});
