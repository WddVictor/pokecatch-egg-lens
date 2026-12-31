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

test("新版寄养支持槽、孵化时间与闪光百变怪倍率", () => {
  const save = makeSave({ mons: [
    { mon: { id: 133 } },
    { mon: { id: 132, shiny: true, rank: 5 }, sup: 1 },
    { mon: { id: 113, rank: 5 }, sup: 1 },
  ] });
  save.pension.supIn = 1;
  const result = eng.analyze(save, NOW, { lookahead: 3 });
  assert.deepEqual(result.parents.map(parent => parent.mon.id), [133]);
  assert.equal(result.timeline[0].layAt, NOW + EGG_GOAL);
  assert.equal(result.timeline[0].hatchAt, NOW + EGG_GOAL + 210 * 60000);
  assert.equal(result.timeline[0].natural.rate, 1.25 / 512);
  assert.equal(result.timeline[0].berry.rate, 2.5 / 512);
  assert.equal(eng.rateFor({ sp: 2, bx: 1, sd: 1.25 }), 2.5 / 16);
  assert.equal(eng.isShiny({ id: 133, k: 342 }, "s:1"), false);
  assert.equal(eng.isShiny({ id: 133, k: 342, sd: 1.25 }, "s:1"), true);
});

test("新版默认孵化 270 分钟，旧版保持 240 分钟", () => {
  const legacy = makeSave();
  const modern = makeSave({ mons: [
    { mon: { id: 133 } }, { mon: { id: 132 }, sup: 1 },
  ] });
  assert.equal(eng.analyze(legacy, NOW, { lookahead: 1 }).timeline[0].hatchAt, NOW + 2 * EGG_GOAL);
  assert.equal(eng.analyze(modern, NOW, { modernPension: true, lookahead: 1 }).timeline[0].hatchAt, NOW + EGG_GOAL + 270 * 60000);
});

test("旧存档由新版客户端迁移闪光百变怪并根据积分开放蛋槽", () => {
  const save = makeSave({ openEggs: 1, mons: [
    { mon: { id: 132 } }, { mon: { id: 133 } }, { mon: { id: 132, shiny: true, rank: 5 } },
  ] });
  save.stats = { hatched: 26 };
  const result = eng.analyze(save, NOW, { modernPension: true, lookahead: 1 });
  assert.deepEqual(result.parents.map(parent => parent.mon.id), [132, 133]);
  assert.equal(result.capacity, 3);
  assert.equal(result.timeline[0].natural.rate, (result.timeline[0].natural.sp ? 1 / 16 : 1 / 512) * 1.25);
});

test("双蛋共用亲本和时间，第二颗独立消耗计数与待用果", () => {
  const save = makeSave({ laid: 4, bx: 2, mons: [
    { mon: { id: 133 } }, { mon: { id: 132, rank: 5 }, sup: 1 },
    { mon: { id: 113, rank: 5 }, sup: 1 },
  ] });
  save.pension.supIn = 1;
  const result = eng.analyze(save, NOW, { lookahead: 100, scan: 100 });
  const firstTwin = result.timeline.findIndex(row => row.twin);
  assert.equal(firstTwin, 1);
  const a = result.timeline[firstTwin - 1];
  const b = result.timeline[firstTwin];
  assert.equal(b.k, a.k + 1);
  assert.equal(b.layAt, a.layAt);
  assert.equal(b.natural.speciesId, a.natural.speciesId);
  assert.equal(b.natural.parentIndex, a.natural.parentIndex);
  assert.equal(a.appliedByPending, true);
  assert.equal(b.appliedByPending, true);
  assert.equal(result.timeline[firstTwin + 1].appliedByPending, false);
  assert.equal(result.timeline[firstTwin + 1].layAt, a.layAt + EGG_GOAL);
});

test("新版迁移后，普通槽的百变怪不能代替支持百变怪", () => {
  const save = makeSave();
  save.pension.supIn = 1;
  const result = eng.analyze(save, NOW, { lookahead: 1 });
  assert.equal(result.ditto, false);
  assert.equal(result.nextLayAt, null);
});

test("新版按旧目标比例迁移产蛋进度，保留已有蛋的倍率", () => {
  const save = makeSave({ mons: [{ mon: { id: 133 } }, { mon: { id: 132 }, sup: 1 }] });
  Object.assign(save.pension, { supIn: 1, eggGoal: 480 * 60000, egg: 120 * 60000, eggs: [{ id: 133, k: 36, sd: 1.25, bx: 1 }] });
  const result = eng.analyze(save, NOW, { lookahead: 1 });
  assert.equal(result.nextLayAt, NOW + 180 * 60000);
  assert.equal(result.currentEggs[0].rate, 2.5 / 512);
});

test("离线经验积分在本次寄养 tick 开放蛋槽", () => {
  const save = makeSave({ openEggs: 1, eggs: [{ id: 133, k: 1 }], mons: [
    { mon: { id: 133 }, candy: 4 * 60000 }, { mon: { id: 132 }, sup: 1 },
  ] });
  Object.assign(save.pension, { supIn: 1, pts: 799, tick: NOW - 2 * 60000 });
  const result = eng.analyze(save, NOW, { lookahead: 1 });
  assert.equal(result.capacity, 2);
  assert.equal(result.paused, false);
  assert.equal(eng.eggCapacity(save, { modernPension: true, now: NOW }), result.capacity);
});

test("保存签名包含新版积分、版本和产蛋进度迁移", () => {
  const save = makeSave({ openEggs: 1 });
  const changed = { ...save, pension: { ...save.pension, pts: 800 } };
  assert.notEqual(eng.saveSignature(save, { modernPension: true }), eng.saveSignature(changed, { modernPension: true }));
  assert.notEqual(eng.saveSignature(save), eng.saveSignature(save, { modernPension: true }));
});

test("谢米自动喂果加速产蛋并为未来蛋排入闪光果", () => {
  const save = makeSave({ laid: 0, items: { "belue-berry": 2, "berry-oran": 8 }, mons: [
    { mon: { id: 133 } }, { mon: { id: 132 }, sup: 1 }, { mon: { id: 492, rank: 5 }, sup: 1 },
  ] });
  save.pension.supIn = 1;
  const result = eng.analyze(save, NOW, { lookahead: 2 });
  assert.equal(result.timeline[0].layAt, NOW + 200 * 60000);
  assert.equal(result.timeline[1].layAt, NOW + 440 * 60000);
  assert.equal(result.timeline[0].appliedByPending, true);
  assert.equal(result.timeline[1].appliedByPending, true);
  assert.equal(result.timeline[0].appliedByAuto, true);
  const changed = { ...save, items: { ...save.items, "berry-oran": 7 } };
  assert.notEqual(eng.saveSignature(save), eng.saveSignature(changed));
});

test("卡洛斯通关后，未取得对应 Audinite 的差不多娃娃暂时退出亲本池", () => {
  require("../data.js");
  const engine = require("../engine.js").create(self.PokecatchEggData);
  const save = makeSave({ mons: [
    { mon: { id: 531 } }, { mon: { id: 133 } }, { mon: { id: 132 }, sup: 1 },
  ] });
  save.pension.supIn = 1;
  save.adv = { unlocked: 100, badges: ["Maître Kalos"] };
  assert.deepEqual(engine.analyze(save, NOW, { lookahead: 1 }).parents.map(parent => parent.mon.id), [133]);
  save.mega = { g: { audinite: [0, 1] } };
  assert.deepEqual(engine.analyze(save, NOW, { lookahead: 1 }).parents.map(parent => parent.mon.id), [531, 133]);
  save.pension.mons[0].mon.shiny = true;
  assert.deepEqual(engine.analyze(save, NOW, { lookahead: 1 }).parents.map(parent => parent.mon.id), [133]);
  save.mega.s = { audinite: [1, 0] };
  assert.deepEqual(engine.analyze(save, NOW, { lookahead: 1 }).parents.map(parent => parent.mon.id), [531, 133]);
  delete save.mega;
  save.pension.mons.splice(1, 1);
  assert.deepEqual(engine.analyze(save, NOW, { lookahead: 1 }).parents.map(parent => parent.mon.id), [531]);
});
