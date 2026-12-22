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

test("saveSignature：时间戳与统计推进不触发重绘", () => {
  const a = makeSave({ laid: 36 });
  const b = {
    ...a,
    stats: { playedMs: 123456, hatched: 99 },
    pension: {
      ...a.pension,
      tick: a.pension.tick + 5000,
      egg: (a.pension.egg || 0) + 5000,
    },
  };
  assert.equal(eng.saveSignature(a), eng.saveSignature(b));
  // 只推进 tick、没有同步推进 egg 时，下一颗产出时间真的会变，不能忽略。
  const tickOnly = { ...a, pension: { ...a.pension, tick: a.pension.tick + 5000 } };
  assert.notEqual(eng.saveSignature(a), eng.saveSignature(tickOnly));
});

test("saveSignature：影响预测的字段变化会产生新签名", () => {
  const base = makeSave({ laid: 36, items: { "belue-berry": 3 } });
  const variants = [
    makeSave({ laid: 37, items: { "belue-berry": 3 } }),
    makeSave({ laid: 36, bx: 1, items: { "belue-berry": 3 } }),
    makeSave({ laid: 36, items: { "belue-berry": 2 } }),
    makeSave({ laid: 36, items: { "belue-berry": 3 }, mons: [{ mon: { id: 25 } }, { mon: { id: 132 } }] }),
    { ...base, travel: { to: ["johto"] } },
    { ...base, pension: { ...base.pension, open: { eggs: 3 } } },
    { ...base, pension: { ...base.pension, eggs: [{ id: 133, k: 36 }] } },
  ];
  for (const variant of variants) {
    assert.notEqual(eng.saveSignature(base), eng.saveSignature(variant));
  }
});

test("saveSignature：缺少 laid 时统计孵化数参与签名", () => {
  const base = makeSave({ laid: undefined, items: { "belue-berry": 3 } });
  delete base.pension.laid;
  const changed = { ...base, stats: { hatched: 100 } };
  assert.notEqual(eng.saveSignature(base), eng.saveSignature(changed));
});

test("parentsOf：玛纳霏与百变怪可配对，产物为霏欧纳", () => {
  const a = eng.analyze(makeSave({ mons: [{ mon: { id: 490 } }, { mon: { id: 132 } }] }), NOW);
  assert.equal(a.parents.length, 1);
  assert.equal(a.parents[0].mon.id, 490);
  assert.equal(a.parents[0].eggId, 489);
});

test("第二只百变怪可以产蛋，保留寄养顺序和实际槽位", () => {
  const ordinary = { id: 133 };
  const firstDitto = { id: 132 };
  const secondDitto = { id: 132, shiny: true };
  const save = makeSave({ mons: [ordinary, firstDitto, secondDitto].map((mon) => ({ mon })) });
  const result = eng.analyze(save, NOW, { lookahead: 1 });
  assert.deepEqual(result.parents.map(({ slot, eggId }) => [slot, eggId]), [[0, 133], [2, 132]]);
  const dittoOnly = makeSave({ mons: [firstDitto, secondDitto].map((mon) => ({ mon })) });
  assert.equal(eng.analyze(dittoOnly, NOW, { lookahead: 1 }).timeline[0]?.natural.speciesId, 132);
});

test("卡洛斯亲本按本地区进化链或形态产蛋", () => {
  require("../data.js");
  const { create } = require("../engine.js");
  const engine = create(self.PokecatchEggData);
  const save = makeSave({
    mons: [{ mon: { id: 132 } }, { mon: { id: 652 } }, { mon: { id: 67104 } }, { mon: { id: 707 } }],
  });
  save.travel.to = ["kalos"];
  const result = engine.analyze(save, NOW, { lookahead: 1 });
  assert.deepEqual(result.openRegions, ["kanto", "kalos"]);
  assert.deepEqual(result.parents.map(({ eggId }) => eggId), [650, 66904]);
  assert.equal(engine.nameOf(650), "哈力栗");
});

test("已领取任务的洛托姆形态可产同形态的蛋", () => {
  require("../data.js");
  const { create } = require("../engine.js");
  const engine = create(self.PokecatchEggData);
  const save = makeSave({ mons: [{ mon: { id: 132 } }, { mon: { id: 47901 } }] });
  save.travel.to = ["sinnoh"];
  save.adv = { gifts: { "rotom-tv": true } };
  assert.equal(engine.analyze(save, NOW, { lookahead: 1 }).timeline.length, 0);
  save.adv.gifts["rotom-heat"] = true;
  assert.equal(engine.analyze(save, NOW, { lookahead: 1 }).timeline[0]?.natural.speciesId, 47901);
});

test("Mega 亲本按基础进化链产蛋，传说的 Mega 仍不可育", () => {
  require("../data.js");
  const { create } = require("../engine.js");
  const engine = create(self.PokecatchEggData);
  const save = makeSave({ mons: [{ mon: { id: 132 } }, { mon: { id: 70061 } }] });
  save.travel.to = ["kalos"];
  const result = engine.analyze(save, NOW, { lookahead: 1 });
  assert.equal(engine.canBreed(70061), true);
  assert.equal(result.slots[0].parentName, "超级喷火龙X");
  assert.equal(result.slots[0].speciesId, 4);
  assert.equal(result.slots[0].speciesName, "小火龙");
  assert.equal(result.parents[0].eggId, 4);
  assert.equal(result.timeline[0]?.natural.speciesId, 4);
  assert.equal(engine.canBreed(71501), false);
});

test("展开生成的季节形态按自身形态产蛋", () => {
  require("../data.js");
  const { create } = require("../engine.js");
  const engine = create(self.PokecatchEggData);
  const save = makeSave({ mons: [{ mon: { id: 132 } }, { mon: { id: 58602 } }] });
  assert.equal(engine.canBreed(58502), true);
  assert.equal(engine.canBreed(58602), true);
  assert.equal(engine.eggSpecies(58502, ["kanto"]), 58502);
  assert.equal(engine.analyze(save, NOW, { lookahead: 1 }).timeline[0]?.natural.speciesId, 58502);
});

test("刺刺耳皮丘是独立蛋形态，沿用原有闪光判定", () => {
  require("../data.js");
  const { create } = require("../engine.js");
  const engine = create(self.PokecatchEggData);
  const save = makeSave({ laid: 75, mons: [{ mon: { id: 132 } }, { mon: { id: 25 } }] });
  save.travel.to = ["johto"];
  const open = engine.analyze(save, NOW, { lookahead: 1 }).timeline[0].natural;
  save.travel.to = [];
  const closed = engine.analyze(save, NOW, { lookahead: 1 }).timeline[0].natural;
  assert.equal(open.speciesId, 17201);
  assert.equal(closed.speciesId, 25);
  assert.equal(open.shiny, closed.shiny);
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

test("当前亲本的后续蛋只向已开放地区回溯", () => {
  const save = makeSave({ mons: [{ mon: { id: 25 } }, { mon: { id: 132 } }] });
  const closed = eng.analyze(save, NOW, { lookahead: 1 });
  assert.equal(closed.timeline[0].natural.speciesName, "皮卡丘");

  const opened = eng.analyze({ ...save, travel: { to: ["johto"] } }, NOW, { lookahead: 1 });
  assert.equal(opened.timeline[0].natural.speciesName, "皮丘");
});

test("readSave：压缩存档完整解包 PC 个体", () => {
  const packed = {
    ...makeSave(),
    fmt: 2,
    mz: {
      m: [["00000001", 25, 20, 1234, 0, 0, 500, { rank: 1, tries: 4 }]],
      r: ["kanto"],
      w: ["常青森林"],
    },
  };
  const save = eng.readSave(JSON.stringify(packed));
  assert.equal(save.fmt, undefined);
  assert.equal(save.mz, undefined);
  assert.deepEqual(save.mons[0], {
    uid: "00000001", id: 25, level: 20, xp: 1234, reg: "kanto", where: "常青森林",
    caughtAt: 501, shiny: false, rank: 1, tries: 4,
  });
});
