const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeSave, makeEngine, NOW, EGG_GOAL } = require("./fixtures.js");
const eng = makeEngine();

test("canBreed：玛纳霏按 LAYS 放行，百变怪与 NO_EGG 不可产", () => {
  assert.equal(eng.canBreed(490), true);
  assert.equal(eng.canBreed(133), true);
  assert.equal(eng.canBreed(132), false);
  assert.equal(eng.canBreed(137), false);
});

test("待用果覆盖的蛋用喂果结果，且不再进入喂果方案", () => {
  const a = eng.analyze(makeSave({ laid: 36, bx: 1 }), NOW, { lookahead: 5, scan: 300 });
  assert.equal(a.timeline[0].k, 36);
  assert.equal(a.timeline[0].appliedByPending, true);
  assert.equal(a.timeline[0].natural.shiny, false);
  assert.equal(a.timeline[0].effective.shiny, true);
  assert.equal(a.berryPlan.some((r) => r.k === 36), false);
});

test("首颗的喂果窗口从 now 开始，到产出时间结束", () => {
  const a = eng.analyze(makeSave({ laid: 36, items: { "belue-berry": 3 } }), NOW, { lookahead: 5, scan: 300 });
  const row = a.berryPlan.find((r) => r.k === 36);
  assert.equal(row.windowStart, NOW);
  assert.equal(row.windowEnd, NOW + EGG_GOAL);
});

test("蛋槽满时暂停且 nextLayAt 为 null，不抛错", () => {
  const eggs = [1, 2, 3, 4].map((n) => ({ id: 133, k: n, hatchAt: NOW + 1000 * n }));
  const a = eng.analyze(makeSave({ eggs }), NOW);
  assert.equal(a.paused, true);
  assert.equal(a.nextLayAt, null);
});

test("暂停时不产生时间线与喂果方案", () => {
  const eggs = [1, 2, 3, 4].map((n) => ({ id: 133, k: n, hatchAt: NOW + 1000 * n }));
  const a = eng.analyze(makeSave({ eggs, items: { "belue-berry": 3 } }), NOW, { lookahead: 5, scan: 300 });
  assert.deepEqual(a.timeline, []);
  assert.deepEqual(a.berryPlan, []);
});

test("没有百变怪时不产蛋：nextLayAt 为 null，时间线为空", () => {
  const a = eng.analyze(makeSave({ mons: [{ mon: { id: 133 } }] }), NOW);
  assert.equal(a.ditto, false);
  assert.equal(a.nextLayAt, null);
  assert.deepEqual(a.timeline, []);
});

test("存档字段缺失时不抛错", () => {
  const bare = { trainer: { since: "s", id: "1" }, pension: { mons: [{ mon: { id: 133 } }, { mon: { id: 132 } }] } };
  const a = eng.analyze(bare, NOW);
  assert.equal(a.timeline[0].k >= 0, true);
  assert.equal(a.berryCount, 0);
});
