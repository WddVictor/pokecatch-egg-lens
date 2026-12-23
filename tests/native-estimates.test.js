const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { qs } = require("../engine.js");
const { forecast, match, monForCard } = require("../taste-forecast.js");
const { createEstimator, metrics, expeditionMetrics, spots } = require("../native-team-estimates.js");

test("原生队伍旁显示样本胜率和联盟全通率", () => {
  assert.deepEqual(metrics("zone:250", { wins: 7, seeds: 10 }), ["助手模拟", "胜率 70%", "7/10 局"]);
  assert.deepEqual(metrics("zone:71501", { wins: 0, seeds: 10 }), ["助手模拟", "胜率 0%", "0/10 局"]);
  assert.deepEqual(metrics("league:kanto", { clears: 3, seeds: 10 }), ["助手模拟", "全通率 30%", "3/10 局"]);
});

test("出发后的地下槽位在卡片底部显示本趟记录，召回时按实际到达层", () => {
  const card = { dataset: { bay: "0" } };
  const anchor = { closest: selector => selector === ".ug-bay" ? card : null, matches: selector => selector === ".ug-sac" };
  const document = { querySelectorAll: selector => selector.includes(".ug-bay:not(.idle) .ug-sac") ? [anchor] : [] };
  assert.equal(spots(document)[0]?.expedition, true);
  const slot = { start: 10000, end: 30000, res: { floors: 6, at: [0, 1, 2, 3, 4, 5] } };
  const { read } = require("../underground-progress.js");
  const recordAt = (slot, now) => read({ under: { slots: [slot] } }, now)[0];
  assert.deepEqual(expeditionMetrics(recordAt(slot, 15000)), ["本趟结果", "最终到达 6 层"]);
  assert.deepEqual(expeditionMetrics(recordAt({ ...slot, recalled: 15000 }, 30000)), ["已召回", "到达 2 层"]);
});

test("方块预测按个体续算，排除上一次讨厌项并标出两级匹配", () => {
  const trainer = { since: 1795000000000, id: "12345" };
  const mon = { uid: "migg0000synthetic" };
  const first = forecast(trainer, mon, 4, qs);
  assert.deepEqual(first, [
    { draw: 1, hate: "def", like: "atk" },
    { draw: 2, hate: "atk", like: "spa" },
    { draw: 3, hate: "def", like: "spa" },
    { draw: 4, hate: "spd", like: "def" },
  ]);
  assert.deepEqual(forecast(trainer, { ...mon, td: 1, taste: { h: first[0].hate } }, 3, qs), first.slice(1));
  assert.deepEqual(first.map(row => match(row, ["spa", "def"])), ["hate", "", "perfect", ""]);
});

test("同种同级闪光个体使用打开详情的 UID，缺少 UID 时避免串用", () => {
  const card = { querySelector: selector => selector.endsWith("img.art")
    ? { getAttribute: () => "assets/pokemon/art/shiny/130.gif?r=2" }
    : { textContent: "Lv. 100" } };
  const first = { uid: "one", id: 130, shiny: true, level: 100 };
  const second = { ...first, uid: "two" };
  assert.equal(monForCard(card, [first, second], "two"), second);
  assert.equal(monForCard(card, [first, second]), null);
  assert.equal(monForCard(card, [first, { ...second, shiny: false }]), first);
});

test("地下模拟只匹配原槽位主题、起始层及队员状态", () => {
  const contents = fs.readFileSync(require.resolve("../content.js"), "utf8");
  const mons = [6, 9, 25].map(id => ({ uid: `test-${id}`, id, level: 100 }));
  const order = mons.map(mon => mon.uid);
  const save = { mons, under: { next: ["dark"] } };
  const slot = { bay: 0, team: mons, theme: "dark", start: 25, median: 42, p10: 38, p90: 45 };
  const context = vm.createContext({
    undergroundReports: new Map(),
    undergroundPlans: { plan: { slots: [slot] }, samples: 5, source: { save, build: "fixture" } },
    undergroundSlotStart: () => 25,
    gameBuild: () => "fixture",
    saveSignatureOf: () => require("../save-signature.js").create(),
    self: { PokecatchUndergroundRequest: require("../underground-request.js") },
  });
  vm.runInContext(contents.slice(contents.indexOf("  function sameTeamOrder"), contents.indexOf("  async function findZonePickerCell"))
    + contents.slice(contents.indexOf("  function undergroundEstimateKey"), contents.indexOf("  const nativeDailyEstimates")), context);
  const find = (current = save, arranged = order) => context.nativeUndergroundEstimate(current, 0, arranged);
  assert.deepEqual(metrics("under:0", find().entry, find().samples), ["助手模拟", "中位 42 层", "P10–P90 38–45 层 · 5 局"]);
  assert.equal(find(save, [...order].reverse()), undefined);
  assert.equal(find({ ...save, under: { next: ["crystal"] } }), undefined);
  assert.equal(find({ ...save, mons: [{ ...mons[0], rank: 1 }, ...mons.slice(1)] }), undefined);
  context.undergroundSlotStart = () => 1;
  assert.equal(find(), undefined);

  const uid = "f:friend:borrowed";
  const lent = { ...mons[2], uid, lent: { name: "friend" } };
  const borrowedOrder = [...order.slice(0, 2), uid];
  const withBorrowed = {
    ...save, mons: mons.slice(0, 2), eventTeams: { "under:0": borrowedOrder },
    fl: { copies: { [uid]: lent } },
  };
  context.undergroundSlotStart = () => 25;
  context.undergroundReports.set(0, {
    source: { save: withBorrowed, build: "fixture", selection: { bay: 0, theme: "dark", start: 25 } },
    result: { current: { ...slot, team: [...mons.slice(0, 2), lent] }, seeds: [1, 2, 3, 4, 5] },
  });
  assert.equal(find(withBorrowed, borrowedOrder)?.entry.median, 42);
  assert.equal(find({ ...withBorrowed, fl: { copies: {} } }, borrowedOrder), null);
  const changed = { ...withBorrowed, fl: { copies: { [uid]: { ...lent, rank: 1 } } } };
  assert.equal(find(changed, borrowedOrder), undefined);
});

test("多个地下完整槽位依次自动模拟，同一阵容只发一次请求", async () => {
  const calls = [];
  const pending = [];
  const estimator = createEstimator({ request: (slot, signal) => {
    calls.push({ slot, signal });
    return new Promise(resolve => pending.push(resolve));
  }, refresh() {} });
  const first = { id: "under:0", key: "first" };
  const second = { id: "under:1", key: "second" };
  estimator.sync([first, second], true);
  assert.equal(calls.length, 0);
  estimator.sync([first, second]);
  estimator.sync([first, second]);
  assert.deepEqual(calls.map(call => call.slot), [first]);
  pending.shift()({ entry: { median: 80 }, samples: 5 });
  await new Promise(setImmediate);
  estimator.sync([first, second]);
  assert.deepEqual(calls.map(call => call.slot), [first, second]);
  assert.equal(estimator.result(first).entry.median, 80);

  const edited = { id: "under:1", key: "changed-start" };
  estimator.sync([first, edited]);
  assert.ok(calls[1].signal.aborted);
  pending.shift()({ entry: { median: 60 }, samples: 5 });
  await new Promise(setImmediate);
  assert.equal(estimator.result(second), undefined);
  estimator.sync([first, edited]);
  assert.deepEqual(calls.map(call => call.slot), [first, second, edited]);
  pending.shift()({ entry: { median: 100 }, samples: 5 });
  await new Promise(setImmediate);
  estimator.sync([first, edited]);
  assert.equal(calls.length, 3);
  assert.equal(estimator.result(edited).entry.median, 100);
});
