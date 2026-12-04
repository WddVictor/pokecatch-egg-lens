const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../dex-paths.js");

const data = {
  pokemon: { 1: { name: "妙蛙种子" }, 2: { name: "妙蛙草" }, 3: { name: "妙蛙花" } },
  evolutions: { 1: [{ to: 2, level: 16 }], 2: [{ to: 3, level: 32 }] },
};
const regions = { kanto: [1, 151] };
const acquisition = {
  sourcesFor: (id) => id === 1 ? [{
    kind: "wild", type: "野外捕捉", status: "ready", place: "1号道路",
    region: "关都", regionKey: "kanto", chapter: "灰色徽章", index: 0,
    chips: [], detail: "", regionOpen: true, resource: null,
  }] : [],
};
const ctx = (over = {}) => ({
  save: { dex: {}, adv: { chapter: 0, unlocked: 0 } },
  now: Date.now(), region: "kanto",
  planRows: new Map(), readyTargets: new Set(), ownedIds: new Set(),
  roamById: new Map(), questByForm: new Map(),
  ...over,
});
const paths = create({ data, acquisition, regions, wildData: {}, forms: null, noEgg: [], lays: {} });

test("直接来源：一步可做，状态 direct-ready", () => {
  const action = paths.finalize(paths.prepare(1, ctx()));
  assert.equal(action.status, "direct-ready");
  assert.equal(action.group, "direct");
  assert.equal(action.next.label, "1号道路 抓妙蛙种子");
});

test("两段进化：下一步是抓基础形态，状态 chain-ready，后续步骤带等级", () => {
  const action = paths.finalize(paths.prepare(3, ctx()));
  assert.equal(action.status, "chain-ready");
  assert.equal(action.group, "chain");
  assert.match(action.next.label, /1号道路.*妙蛙种子/);
  assert.equal(action.paths[0].steps.length, 3);
  assert.match(action.paths[0].steps[1].label, /Lv\.16/);
  assert.match(action.paths[0].steps[2].label, /Lv\.32/);
});

test("拥有基础形态且等级不足：下一步是进化，状态 blocked", () => {
  const prepared = paths.prepare(3, ctx({
    ownedIds: new Set([1]),
    planRows: new Map([[2, { targetId: 2, detail: "还差 11 级（需 Lv.16）", chips: [] }]]),
  }));
  const action = paths.finalize(prepared);
  assert.equal(action.status, "blocked");
  assert.match(action.next.label, /练到 Lv\.16/);
});
