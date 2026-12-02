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
