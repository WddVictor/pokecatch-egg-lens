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

test("parentsOf：玛纳霏与百变怪可配对，产物为霏欧纳", () => {
  const a = eng.analyze(makeSave({ mons: [{ mon: { id: 490 } }, { mon: { id: 132 } }] }), NOW);
  assert.equal(a.parents.length, 1);
  assert.equal(a.parents[0].mon.id, 490);
  assert.equal(a.parents[0].eggId, 489);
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

test("planFor：沿用当前进度，给出首颗自然闪与喂果闪", () => {
  const p = eng.planFor(makeSave({ laid: 36 }), 133, NOW, { scan: 3000 });
  assert.equal(p.ok, true);
  assert.equal(p.eggId, 133);
  assert.equal(p.nextK, 36);
  assert.equal(p.firstBerry.k, 36);
  assert.equal(p.firstBerry.at, NOW + EGG_GOAL); // 进度不重置
  assert.equal(p.firstBerry.windowStart, NOW);
  assert.equal(p.firstNatural.k, 2040);
});

test("planFor：闪光亲本变体的首闪更早", () => {
  const p = eng.planFor(makeSave({ laid: 36 }), 133, NOW, { scan: 3000 });
  assert.equal(p.shinyVariant.firstNatural.k, 36);
});

test("planFor：不可产目标返回错误", () => {
  const p = eng.planFor(makeSave({}), 132, NOW);
  assert.equal(p.ok, false);
});

test("planFor：假设已有百变怪，存档里没有也能预测", () => {
  const p = eng.planFor(makeSave({ mons: [{ mon: { id: 133 } }] }), 133, NOW, { scan: 3000 });
  assert.equal(p.ok, true);
  assert.equal(p.firstBerry.k, 36);
  assert.equal(p.firstBerry.at, NOW + EGG_GOAL);
});

test("planFor：蛋槽满时暂停，不预测首闪", () => {
  const eggs = [1, 2, 3, 4].map((n) => ({ id: 133, k: n, hatchAt: NOW + 1000 * n }));
  const p = eng.planFor(makeSave({ eggs }), 133, NOW, { scan: 3000 });
  assert.equal(p.ok, true);
  assert.equal(p.paused, true);
  assert.equal(p.nextLayAt, null);
  assert.equal(p.firstNatural, null);
  assert.equal(p.firstBerry, null);
});

test("planFor：未暂停时返回 paused=false 与下一颗产出时间", () => {
  const p = eng.planFor(makeSave({ laid: 36 }), 133, NOW, { scan: 3000 });
  assert.equal(p.paused, false);
  assert.equal(p.nextLayAt, NOW + EGG_GOAL);
});

test("planFor：待用果覆盖的蛋按喂果结果算首闪", () => {
  const p = eng.planFor(makeSave({ laid: 36, bx: 2 }), 133, NOW, { scan: 3000 });
  assert.equal(p.firstNatural.k, 36);
  assert.equal(p.firstBerry.k >= 38, true); // 不把已覆盖的蛋当作喂果机会
  const q = eng.planFor(makeSave({ laid: 36, bx: 0 }), 133, NOW, { scan: 3000 });
  assert.equal(q.firstNatural.k, 2040);
});

test("planFor：地区未开放时按 eggSpecies 返回实际产物", () => {
  const p = eng.planFor(makeSave({ travel: { to: [] } }), 25, NOW, { scan: 3000 });
  assert.equal(p.ok, true);
  assert.equal(p.eggId, 25);
  assert.equal(p.eggName, "皮卡丘");
});

test("planFor：沿用存档里的产蛋进度", () => {
  const save = makeSave({ laid: 36 });
  save.pension.egg = EGG_GOAL / 2;
  save.pension.tick = NOW;
  const p = eng.planFor(save, 133, NOW, { scan: 3000 });
  assert.equal(p.firstBerry.at, NOW + EGG_GOAL / 2);
  assert.equal(p.firstBerry.windowStart, NOW);
});

test("planFor：返回字段与概率契约", () => {
  const p = eng.planFor(makeSave({}), 133, NOW, { scan: 3000 });
  assert.equal(p.targetName, "伊布");
  assert.equal(p.eggName, "伊布");
  assert.equal(p.parentName, "伊布");
  assert.equal(p.naturalRate, 1 / 512);
  assert.equal(p.berryRate, 1 / 256);
  assert.equal(p.shinyVariant.naturalRate, 1 / 16);
  assert.equal(p.shinyVariant.berryRate, 1 / 8);
  assert.equal(p.firstBerry.windowEnd, p.firstBerry.at);
  assert.equal(eng.planFor(makeSave({}), 132, NOW).error, "这只宝可梦不能产蛋");
});
