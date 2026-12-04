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

const timeData = {
  pokemon: { 133: { name: "伊布" }, 196: { name: "太阳伊布" } },
  evolutions: { 133: [{ to: 196, item: "soothe-bell" }] },
};
const timePaths = create({
  data: timeData,
  acquisition: {
    sourcesFor: (id) => id === 133 ? [{
      kind: "wild", type: "野外捕捉", status: "ready", place: "1号道路",
      region: "关都", regionKey: "kanto", chapter: "灰色徽章", index: 0,
      chips: [], detail: "", regionOpen: true, resource: null,
    }] : [],
  },
  regions, wildData: { timeEvolutions: { 196: "day" } }, forms: null, noEgg: [], lays: {},
});

test("时间进化：未拥有前形态时，未来步骤标出白天", () => {
  const action = timePaths.finalize(timePaths.prepare(196, ctx()));
  const step = action.paths[0].steps[1];
  assert.match(step.label, /白天/);
  assert.ok(step.chips.some((chip) => chip.label === "白天"));
});

test("时间进化：只有时段阻挡时，下一步写等白天而不是已满足的道具", () => {
  const prepared = timePaths.prepare(196, ctx({
    ownedIds: new Set([133]),
    planRows: new Map([[196, {
      targetId: 196, source: 0, detail: "需要白天",
      chips: [{ kind: "phase", label: "需要白天", state: "waiting" }],
    }]]),
  }));
  const action = timePaths.finalize(prepared);
  assert.match(action.next.label, /白天/);
  assert.doesNotMatch(action.next.label, /安抚之铃/);
  assert.equal(action.next.detail, "需要白天");
});

test("资源分配：同一只个体只能服务一个 ready 目标", () => {
  const prepared = [
    { id: 2, claims: [{ token: "2:0", resources: ["mon:kanto:0"], priority: 1 }] },
    { id: 3, claims: [{ token: "3:0", resources: ["mon:kanto:0"], priority: 2 }] },
  ];
  const blocked = paths.allocate(prepared);
  assert.ok(blocked.has("3:0"));
  assert.ok(!blocked.has("2:0"));
});

test("资源分配：被抢占的路径标备选，入口不能显示 ready", () => {
  const noSourcePaths = create({
    data, regions, wildData: {},
    acquisition: { sourcesFor: () => [] },
    noEgg: [], lays: {},
  });
  const prepared = noSourcePaths.prepare(3, ctx({
    ownedIds: new Set([1]),
    planRows: new Map([[2, { targetId: 2, source: 0, detail: "已达到 Lv.16", chips: [] }]]),
    readyTargets: new Set([2]),
  }));
  const blocked = new Set([prepared.paths[0].claim]);
  const action = noSourcePaths.finalize(prepared, blocked);
  assert.equal(action.status, "blocked");
  assert.ok(action.paths[0].alternative);
  assert.match(`${action.next.label} ${action.next.detail}`, /备选|共用|只能/);
});
