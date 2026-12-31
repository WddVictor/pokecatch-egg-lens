const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const model = require("../legend-model.js").create({ data, battle });

const day = new Date(2026, 11, 10, 12);
const night = new Date(2026, 11, 10, 22);

test("legend targets：已完成区域保留下一阶和最高可模拟阶、时间关闭仍显示", () => {
  const save = {
    mons: [
      { uid: "a", id: 250, level: 100 },
      { uid: "b", id: 6, level: 100 },
      { uid: "palkia", id: 484, level: 100 },
      { uid: "raikou", id: 243, level: 100 },
      { uid: "genesect", id: 64901, level: 100 },
    ],
    team: ["a", "b"],
    eventTeams: {},
    dex: { 250: {}, 484: {}, 243: {}, 64901: {}, 249: {} },
    elite: { 250: { t: 1 } },
    adv: { badges: ["Maître Johto", "Forêt"], chapter: 29, unlocked: 29 },
    under: { best: 100 },
  };
  const rows = model.targets(save, day);
  const hooh = rows.find((row) => row.zone === 250);
  assert.deepEqual(hooh, {
    zone: 250, boss: 250, name: "凤王", region: "johto", maxCleared: 1,
    reward: "gem", chromaStage: 0, maxTier: 6,
    nextTier: 2, complete: false, gem: { type: "fire", rarity: 3 }, open: true, reason: null,
  });
  assert.equal(rows.some((row) => row.zone === 250 && row.nextTier > 2), false);
  assert.ok(rows.every((row) => row.zone !== 243), "游走神兽不应出现");
  assert.deepEqual(rows.map((row) => row.zone), [250, 484]);
  assert.equal(rows.find((row) => row.zone === 484).open, false);
  assert.equal(rows.find((row) => row.zone === 484).reason, "time-window");
  assert.equal(model.targets(save, night).find((row) => row.zone === 484).open, true);
});

test("legend currentTeam：登记为空回退冒险，登记存在则归一化并报告变化", () => {
  const save = {
    mons: [
      { uid: "a", id: 250, level: 100 },
      { uid: "b", id: 6, level: 100 },
      { uid: "c", id: 6, level: 100, shiny: true },
      { uid: "d", id: 150, level: 100 },
      { uid: "e", id: 3, level: 100 },
    ],
    team: ["a", "b"],
    eventTeams: { "zone:250": ["a", "b", "c", "d", "e"] },
  };
  const snapshot = structuredClone(save);
  const current = model.currentTeam(save, 250);
  assert.equal(current.source, "zone");
  assert.equal(current.team.length, 3);
  assert.deepEqual(current.team.map((mon) => mon.uid), ["a", "b", "e"]);
  assert.ok(current.warnings.some((text) => /重复|传说/.test(text)));
  assert.ok(current.warnings.some((text) => /重复/.test(text)));
  assert.ok(current.warnings.some((text) => /传说/.test(text)));
  assert.deepEqual(save, snapshot);

  const empty = model.currentTeam({ ...save, eventTeams: { "zone:250": [] } }, 250);
  assert.equal(empty.source, "adventure");
  assert.deepEqual(empty.team.map((mon) => mon.uid), ["a", "b"]);
});

test("legend targets：第 V 阶通关后开放 ✦，捕获后全通", () => {
  const save = {
    mons: [{ uid: "a", id: 250, level: 100 }],
    team: ["a"], eventTeams: {}, dex: { 250: {} },
    elite: { 250: { t: 6 } }, adv: {}, under: { best: 100 },
  };
  const hooh = model.targets({ ...save, elite: { 250: { t: 6 } } }, day).find((row) => row.zone === 250);
  assert.equal(hooh.maxCleared, 5);
  assert.equal(hooh.nextTier, 6);
  assert.equal(hooh.complete, false);
  assert.equal(hooh.reward, "shiny");
  const caught = model.targets({ ...save, elite: { 250: { t: 6, cx: { caught: 1 } } } }, day).find((row) => row.zone === 250);
  assert.equal(caught.complete, true);
  assert.equal(caught.nextTier, 6);

  const reset = { ...save, elite: { 250: { t: 6, r: { t: 2 } } } };
  const next = model.targets(reset, day).find((row) => row.zone === 250);
  assert.equal(next.nextTier, 3);
  assert.deepEqual(next.gem, { type: "flying", rarity: 3 });
  assert.deepEqual(model.gemOf(250), { type: "fire", rarity: 3 });
  assert.equal(model.gemOf(0), null);
  assert.equal(model.gemOf(25), null);
});

test("传说登记保留暂离队员的位置，归队后按当前登记出战", () => {
  const active = { uid: "active", id: 6, level: 100 };
  const pension = { uid: "pension", id: 25, level: 100 };
  const under = { uid: "under", id: 3, level: 100 };
  const trade = { uid: "trade", id: 9, level: 100 };
  const save = {
    mons: [active],
    eventTeams: { "zone:250": [active.uid] },
    teamAway: { "zone:250": [[trade.uid, 3], [pension.uid, 0], [under.uid, 2]] },
    pension: { mons: [{ mon: pension }] },
    under: { slots: [{ mons: [under] }] },
    mktOut: [{ mon: trade }],
  };
  const before = structuredClone(save);
  const current = model.currentTeam(save, 250, 1);
  assert.deepEqual(current.team, [active]);
  assert.deepEqual(current.away, [
    { mon: pension, position: 0, reason: "培育屋" },
    { mon: under, position: 2, reason: "地下通道" },
    { mon: trade, position: 3, reason: "交换中" },
  ]);
  assert.deepEqual(save, before);
  const beforeRegistrationSync = { ...save, mons: [pension, active], pension: { mons: [] } };
  assert.deepEqual(model.currentTeam(beforeRegistrationSync, 250, 1).team, [pension, active]);
  const returned = { ...save, mons: [pension, active], eventTeams: { "zone:250": [pension.uid, active.uid] }, pension: { mons: [] } };
  assert.deepEqual(model.currentTeam(returned, 250, 1).team, [pension, active]);
  assert.deepEqual(model.currentTeam(returned, 250, 1).away.map(row => row.mon.uid), ["under", "trade"]);
  assert.notEqual(model.evaluationSignature(returned, 250), model.evaluationSignature(save, 250));
});

test("legend targets：Chroma 捕获后即使阶数重置仍全通，仅获胜则继续下一阶", () => {
  const save = { mons: [{ uid: "a", id: 250, level: 100 }], dex: { 250: {} } };
  const caught = model.targets({ ...save, elite: { 250: { t: 5, r: { t: 2 }, cx: { caught: 1 } } } }, day).find((row) => row.zone === 250);
  assert.equal(caught.complete, true);
  assert.equal(caught.nextTier, 6);
  const won = model.targets({ ...save, elite: { 250: { t: 5, r: { t: 2 }, cx: { won: 1 } } } }, day).find((row) => row.zone === 250);
  assert.equal(won.complete, false);
  assert.equal(won.nextTier, 3);
});

test("legend targets：显示下一阶实际奖励，专属道具和边框阶没有宝石", () => {
  const save = {
    mons: [{ id: 487 }, { id: 720 }, { id: 649 }],
    dex: { 487: {}, 720: {}, 649: {} },
    elite: { 720: { t: 4 }, 649: { t: 1 } },
  };
  const rewards = Object.fromEntries(model.targets(save, day).map((row) => [row.zone, row.gem]));
  assert.deepEqual(rewards, { 487: null, 720: null, 649: null });
});

test("legend targets：专属道具阶跟随生成数据", () => {
  const generated = {
    ...data,
    legendZones: {
      ...data.legendZones,
      ELITE: { ...data.legendZones.ELITE, ITEMS: { "test-item": [250, 1] } },
    },
  };
  const custom = require("../legend-model.js").create({ data: generated, battle });
  const save = { mons: [{ id: 250 }], dex: { 250: {} } };
  assert.equal(custom.targets(save, day).find((row) => row.zone === 250).gem, null);
});

test("legend stateOf：图鉴记录须与持有一致，未捕获时遵循区域条件", () => {
  const save = { dex: { 250: {} }, mons: [243, 244, 245].map((id) => ({ id })) };
  assert.equal(model.stateOf(save, 250), "open");
  assert.equal(model.stateOf({ ...save, mons: [] }, 250), "locked");
  assert.equal(model.stateOf({ ...save, pension: { mons: [{ mon: { id: 250 } }] } }, 250), "done");
  const sealed = { adv: { badges: ["Balance"] } };
  assert.equal(model.stateOf(sealed, 377), "sealed");
  assert.equal(model.stateOf({ ...sealed, zoneDoors: { regirock: true } }, 377), "open");
});

test("legend stateOf：已捕获且持有的游走雷公完成，精英目标仍排除雷公", () => {
  const save = {
    mons: [{ uid: "raikou", id: 243, level: 100 }],
    dex: { 243: {} },
    adv: { badges: ["Forêt"] },
  };
  assert.equal(model.stateOf(save, 243), "done");
  assert.equal(model.targets(save, day).some((row) => row.zone === 243), false);
  assert.equal(model.stateOf({ ...save, mons: [] }, 243), "locked");
});

test("legend targets：精英周形态独立于普通登记，缺少可解析形态时保留行", () => {
  const save = {
    dex: { 386: {}, 38601: {}, 38602: {}, 38603: {} },
    items: { auroraticket: 1 },
    adv: { badges: ["Forêt"] },
  };
  function aurora(input) {
    return model.targets(input, day).find((row) => row.zone === 386);
  }
  assert.equal(aurora(save).boss, 38602);
  assert.equal(aurora({ ...save, aurora: { week: "2026-12-07", id: 38601 } }).boss, 38602);
  assert.equal(aurora({ ...save, aurora: { week: "2026-11-30", id: 38601 } }).boss, 38602);
  assert.equal(model.stateOf({ ...save, items: {} }, 386), "locked");
  assert.notEqual(model.rotationKey(model.targets(save, day)), model.rotationKey(model.targets(save, day.getTime() + 7 * 86_400_000)));
  assert.equal(model.rotationKey(model.targets(save, day)), model.rotationKey(model.targets(save, day.getTime() + 3600_000)));
  assert.equal(model.rotationKey([{ zone: 250, boss: 250 }]), "");

  const pokemon = { ...data.pokemon };
  delete pokemon[38602];
  const incomplete = require("../legend-model.js").create({ data: { ...data, pokemon }, battle });
  const pending = incomplete.targets(save, day).find((row) => row.zone === 386);
  assert.equal(pending.boss, null);
  assert.equal(pending.reason, "form-pending");
  assert.equal(pending.open, false);
});

for (const { name, progress, mons = [], stage } of [
  { name: "当前形态 cxf 已捕获", progress: { cxf: { 38602: { caught: 1 } } }, stage: 3 },
  { name: "其他形态 cxf 已捕获时忽略旧 cx", progress: {
    cxf: { 38603: { caught: 1 } }, cx: { caught: 1, won: Date.parse("2026-12-10T12:00:00Z") },
  }, stage: 1 },
  { name: "当前形态 cxf 仅击败", progress: { cxf: { 38602: { won: 1 } } }, stage: 2 },
  { name: "旧 cx 击败日期属于当前周形态", progress: {
    cx: { caught: 1, won: Date.parse("2026-12-10T12:00:00Z") },
  }, stage: 3 },
  { name: "旧 cx 击败日期属于其他周形态", progress: {
    cx: { caught: 1, won: Date.parse("2026-12-17T12:00:00Z") },
  }, stage: 1 },
  { name: "旧 cx 优先采用 UID 对应的当前形态", progress: {
    cx: { caught: 1, uid: "caught-form", won: Date.parse("2026-12-17T12:00:00Z") },
  }, mons: [{ uid: "caught-form", id: 38602, level: 100 }], stage: 3 },
  { name: "旧 cx 优先采用 UID 对应的其他形态", progress: {
    cx: { caught: 1, uid: "caught-form", won: Date.parse("2026-12-10T12:00:00Z") },
  }, mons: [{ uid: "caught-form", id: 38603, level: 100 }], stage: 1 },
]) {
  test(`legend targets：代欧奇希斯${name}`, () => {
    const save = {
      dex: { 386: {}, 38601: {}, 38602: {}, 38603: {} },
      items: { auroraticket: 1 },
      adv: { badges: ["Forêt"] },
      elite: { 386: { r: { t: 5 }, ...progress } },
      mons: [{ uid: "team", id: 6, level: 100 }, ...mons],
    };
    const [target] = model.targets(save, day).filter(row => row.zone === 386);
    assert.equal(target.boss, 38602);
    assert.equal(target.chromaStage, stage);
    assert.equal(target.complete, stage === 3);
    assert.equal(target.nextTier, 6);
    assert.equal(model.legendFillBlock(save, 386, 6, ["team"], target), null);
  });
}

test("legend eligible：保留单体合法选项，团队按地区和形态归一化", () => {
  const save = {
    link: { to: "johto", side: "from", stash: { team: ["form"] } },
    mons: [
      { uid: "base", id: 479, level: 40, reg: "johto" },
      { uid: "form", id: 47901, level: 42, reg: "kanto2" },
      { uid: "other-side", id: 6, level: 100, reg: "kanto" },
      { uid: "zero", id: 25, level: 0, reg: "johto" },
      { uid: "unknown", id: 99999, level: 50, reg: "johto" },
    ],
    team: ["other-side"],
    eventTeams: { "zone:250": ["missing", "other-side", "base", "form", "zero"] },
  };
  assert.deepEqual(model.eligible(save, 250).map((mon) => mon.uid), ["base", "form"]);
  const current = model.currentTeam(save, 250);
  assert.deepEqual(current.team.map((mon) => mon.uid), ["base"]);
  assert.ok(current.warnings.some((text) => /不可用/.test(text)));
  assert.ok(current.warnings.some((text) => /重复/.test(text)));
  const rejected = { ...save, eventTeams: { "zone:250": ["missing"] } };
  assert.deepEqual(model.currentTeam(rejected, 250).team.map((mon) => mon.uid), ["form"]);
  assert.equal(model.currentTeam(rejected, 250).source, "adventure");
  assert.equal(model.currentTeam({ ...rejected, link: { to: "johto", side: "from" } }, 250).source, "none");
  assert.equal(model.currentTeam({}, 250).source, "none");
});

test("legend eligible：蛋孵化来源的个体仍是可用成员", () => {
  const save = {
    mons: [
      { uid: "zone-boss", id: 250, level: 100, reg: "johto" },
      { uid: "hatched", id: 25, level: 100, reg: "johto", egg: true },
    ],
    team: [], eventTeams: {}, dex: { 250: {}, 25: {} },
    elite: { 250: { t: 1 } }, adv: { badges: ["Forêt"] },
  };
  assert.deepEqual(model.eligible(save, 250).map((mon) => mon.uid), ["zone-boss", "hatched"]);
  assert.equal(model.legendFillBlock(save, 250, 2, ["hatched"]), null);
});

test("legend signature：存档和模拟输入变化使缓存失效", () => {
  const save = {
    mons: [{ id: 6, uid: "a", level: 99, taste: { up: { atk: 2, spa: 3 } } }],
    elite: { 250: { t: 5, r: { t: 1, ats: { 1: 100 } } } },
  };
  const reordered = {
    elite: { 250: { r: { ats: { 1: 100 }, t: 1 }, t: 5 } },
    mons: [{ taste: { up: { spa: 3, atk: 2 } }, level: 99, uid: "a", id: 6 }],
  };
  const base = model.signature(save, 250, 2, ["a", "b"], [100, 101]);
  assert.equal(typeof base, "string");
  assert.equal(base, model.signature(reordered, 250, 2, ["a", "b"], [100, 101]));
  assert.notEqual(base, model.signature(save, 250, 2, ["b", "a"], [100, 101]));
  assert.notEqual(base, model.signature(save, 250, 2, ["a", "b"], [101, 100]));
  assert.notEqual(base, model.signature(save, 250, 1, ["a", "b"], [100, 101]));
  assert.notEqual(base, model.signature(save, 249, 2, ["a", "b"], [100, 101]));
  assert.notEqual(base, model.signature({
    ...save, mons: [{ ...save.mons[0], level: 100 }],
  }, 250, 2, ["a", "b"], [100, 101]));
});

test("legend signature：战斗中的易变状态不会让缓存立刻过期", () => {
  const save = {
    mons: [{
      id: 6, uid: "a", level: 99, hp: 100, xp: 1000, wins: 3,
      status: "poison", sleep: 1, taste: { up: { atk: 2 } },
    }],
    team: ["a"],
    eventTeams: { "zone:250": ["a"] },
    dex: { 6: { caught: 1, shiny: true, n: 1, firstAt: 1 } },
    adv: { unlocked: 10, badges: ["Forêt"], node: 2, battle: { turn: 1 }, chTime: 100 },
    stats: { ko: 5, hatched: 2, byReg: { kanto: { caught: 1 } } },
    items: { "rare-candy": 2 },
    zoneDoors: { a: 1 },
    elite: { 250: { t: 1, at: 100 } },
    pension: { mons: [{ mon: { id: 7, uid: "b", level: 50, hp: 0, xp: 3, status: "burn" }, candy: 1 }] },
    under: { slots: [{ mons: [{ id: 8, uid: "c", level: 40, hp: 0, xp: 5 }] }] },
    link: { to: "kanto", side: "from", stash: { team: ["a"], items: {} } },
  };
  const base = model.signature(save, 250, 2, ["a"], [1]);
  const volatile = structuredClone(save);
  Object.assign(volatile.mons[0], { hp: 0, status: "burn", sleep: 0, tries: 9 });
  volatile.mons[0].xp += 500;
  volatile.mons[0].wins += 1;
  Object.assign(volatile.adv, { node: 9, battle: { turn: 9 }, chTime: 900 });
  volatile.stats.ko += 10;
  volatile.stats.hatched += 1;
  volatile.stats.byReg.kanto.caught += 5;
  volatile.items["rare-candy"] = 9;
  volatile.zoneDoors.a = 9;
  volatile.elite[250].at = 999;
  volatile.pension.mons[0].mon.hp = 50;
  volatile.pension.mons[0].mon.xp += 10;
  volatile.pension.mons[0].candy = 999;
  volatile.link.stash.money = 5000;
  volatile.link.stash.items = { "rare-candy": 9 };
  volatile.under.slots[0].mons[0].hp = 40;
  volatile.under.slots[0].mons[0].xp += 10;
  assert.equal(model.signature(volatile, 250, 2, ["a"], [1]), base);

  const levelChanged = structuredClone(save);
  levelChanged.mons[0].level = 100;
  assert.notEqual(model.signature(levelChanged, 250, 2, ["a"], [1]), base);
  const teamChanged = structuredClone(save);
  teamChanged.eventTeams["zone:250"] = [];
  assert.equal(model.signature(teamChanged, 250, 2, ["a"], [1]), base);
  const dexChanged = structuredClone(save);
  dexChanged.dex[6].shiny = false;
  assert.notEqual(model.signature(dexChanged, 250, 2, ["a"], [1]), base);
  const linkChanged = structuredClone(save);
  linkChanged.link.to = "johto";
  assert.notEqual(model.signature(linkChanged, 250, 2, ["a"], [1]), base);
});

test("legend signature：只有当前队评估跟踪本区域登记和冒险队伍", () => {
  const save = {
    mons: [{ id: 250, uid: "a", level: 100 }],
    team: ["a"],
    eventTeams: {
      "zone:250": ["a"],
      "zone:249": ["a"],
      bloc: ["a"],
      "league:kanto": ["a"],
    },
    dex: { 250: { caught: true } },
    elite: { 250: { t: 1 } },
  };
  const base = model.signature(save, 250, 2, ["a"], [1]);
  assert.equal(model.signature({
    ...save, eventTeams: { ...save.eventTeams, "zone:249": [] },
  }, 250, 2, ["a"], [1]), base);
  assert.equal(model.signature({
    ...save, eventTeams: { ...save.eventTeams, bloc: [] },
  }, 250, 2, ["a"], [1]), base);
  const fallback = { ...save, eventTeams: { ...save.eventTeams, "zone:250": [] } };
  assert.equal(model.signature(fallback, 250, 2, ["a"], [1]), base);
  assert.equal(model.signature({ ...fallback, team: [] }, 250, 2, ["a"], [1]), base);
  assert.notEqual(model.evaluationSignature(fallback, 250), model.evaluationSignature(save, 250));
});

test("legend signatureParts labels scan inputs that can invalidate a cache", () => {
  const save = {
    mons: [{ id: 250, uid: "a", level: 100 }],
    team: ["a"],
    eventTeams: { "zone:250": ["a"], "zone:249": ["a"] },
    dex: { 250: { caught: true } },
  };
  const parts = model.signatureParts(save);
  assert.equal(typeof parts["盒子"], "string");
  assert.equal(parts["区域登记"], undefined);
  const changed = model.signatureParts({
    ...save, mons: [{ id: 250, uid: "a", level: 99 }],
  });
  assert.notEqual(changed["盒子"], parts["盒子"]);
});

test("legend signature：培育屋与地下通道里的个体更新不改变战斗缓存", () => {
  const save = {
    mons: [{ id: 250, uid: "a", level: 100 }],
    team: [],
    eventTeams: {},
    dex: {},
    pension: { mons: [{ mon: { id: 151, uid: "pension", level: 10, hp: 1 } }] },
    under: { slots: [{ mons: [{ id: 150, uid: "under", level: 10, hp: 1 }] }] },
  };
  const leveled = {
    ...save,
    pension: { mons: [{ mon: { id: 151, uid: "pension", level: 99, hp: 0 } }] },
    under: { slots: [{ mons: [{ id: 150, uid: "under", level: 99, hp: 0 }] }] },
  };
  assert.equal(model.signature(leveled, 250, 2, ["a"], [1]), model.signature(save, 250, 2, ["a"], [1]));
  const species = {
    ...save,
    pension: { mons: [{ mon: { id: 152, uid: "pension", level: 10, hp: 1 } }] },
  };
  assert.equal(model.signature(species, 250, 2, ["a"], [1]), model.signature(save, 250, 2, ["a"], [1]));
});

test("legend signature：只跟踪满级盒子", () => {
  const save = {
    mons: [{ id: 250, uid: "a", level: 100 }, { id: 6, uid: "b", level: 90 }],
    team: [],
    eventTeams: {},
    dex: {},
  };
  const low = { ...save, mons: [save.mons[0], { ...save.mons[1], level: 95 }] };
  assert.equal(model.signature(low, 250, 2, ["a"], [1]), model.signature(save, 250, 2, ["a"], [1]));
  const maxed = { ...save, mons: [save.mons[0], { ...save.mons[1], level: 100 }] };
  assert.notEqual(model.signature(maxed, 250, 2, ["a"], [1]), model.signature(save, 250, 2, ["a"], [1]));
  const changed = { ...save, mons: [{ ...save.mons[0], rank: 4 }, save.mons[1]] };
  assert.notEqual(model.signature(changed, 250, 2, ["a"], [1]), model.signature(save, 250, 2, ["a"], [1]));
  const lowOnly = { ...save, mons: [{ id: 6, uid: "b", level: 90 }] };
  const lowChanged = { ...save, mons: [{ id: 6, uid: "b", level: 95 }] };
  assert.equal(model.signature(lowOnly, 250, 2, ["a"], [1]), model.signature(lowChanged, 250, 2, ["a"], [1]));
});

const candidateSave = {
  mons: [
    { uid: "water", id: 382, level: 100, rank: 5 },
    { uid: "grass", id: 3, level: 100, rank: 5 },
    { uid: "fire", id: 6, level: 100, rank: 5 },
    { uid: "electric", id: 135, level: 100, rank: 5 },
    { uid: "rock", id: 377, level: 100, rank: 5 },
    { uid: "ice", id: 144, level: 100, rank: 5 },
    { uid: "dragon", id: 149, level: 100, rank: 5 },
    { uid: "ground", id: 76, level: 100, rank: 5 },
    { uid: "mythical", id: 649, level: 100, rank: 5 },
  ],
  team: [], eventTeams: {}, dex: { 250: {} }, elite: { 250: { t: 1 } },
  adv: {}, under: { best: 100 },
};

test("legend candidates：返回指定数量的不同队伍，每队至多一只传说或幻之", () => {
  const snapshot = structuredClone(candidateSave);
  const teams = model.candidates(candidateSave, 250, 2, 3);
  assert.equal(teams.length, 3);
  assert.equal(new Set(teams.map(({ order }) => JSON.stringify([...order].sort()))).size, 3);
  for (const { team, order } of teams) {
    assert.equal(team.length, 6);
    assert.deepEqual(order, team.map(({ uid }) => uid));
    assert.equal(new Set(order).size, 6);
    assert.ok(order.filter((uid) => ["water", "rock", "ice", "mythical"].includes(uid)).length <= 1);
  }
  assert.deepEqual(model.candidates(candidateSave, 250, 2, 3), teams);
  assert.deepEqual(candidateSave, snapshot);
});

test("legend candidates：非 100 级个体不进入候选", () => {
  const mons = [
    { uid: "maxed", id: 6, level: 100, rank: 5 },
    { uid: "low", id: 149, level: 99, rank: 5 },
  ];
  const teams = model.candidates({ mons }, 250, 2, 1);
  assert.ok(teams.length > 0);
  assert.ok(teams.every(({ team }) => team.every(mon => mon.uid === "maxed")));
  assert.deepEqual(model.candidates({ mons: [{ uid: "low", id: 149, level: 99, rank: 5 }] }, 250, 2, 1), []);
});

test("legend candidates：合法成员不足 6 只时保留实际可组成的队伍", () => {
  const thin = { ...candidateSave, mons: candidateSave.mons.slice(0, 4) };
  const teams = model.candidates(thin, 250, 2, 3);
  assert.equal(teams.length, 1);
  assert.deepEqual([...teams[0].order].sort(), ["electric", "fire", "grass", "water"]);
  assert.deepEqual(model.candidates({}, 250, 2, 3), []);
  assert.deepEqual(model.candidates(thin, 250, 2, 0), []);
  assert.deepEqual(model.candidates(thin, 0, 2, 3), []);
});

test("legend candidates：形态和 UID 冲突保留为不同队伍的替换选项", () => {
  const save = {
    link: { to: "johto" },
    mons: [
      { uid: "base", id: 479, level: 100, reg: "johto" },
      { uid: "form", id: 47901, level: 100, reg: "kanto2" },
      { uid: "base", id: 76, level: 100, reg: "johto" },
      { uid: "off-region", id: 6, level: 100, reg: "kanto" },
      { uid: "zero", id: 25, level: 0, reg: "johto" },
    ],
  };
  const teams = model.candidates(save, 250, 2, 3);
  assert.equal(teams[0].team.length, 2);
  assert.deepEqual(teams[0].team.map(({ id }) => id).sort((left, right) => left - right), [76, 47901]);
  for (const { team, order } of teams) {
    assert.equal(new Set(order).size, order.length);
    assert.ok(order.every((uid) => uid === "base" || uid === "form"));
    assert.ok(team.filter(({ id }) => id === 479 || id === 47901).length <= 1);
  }
});

test("legend candidates：岩石打手优先于同等级的草系打手迎战凤王", () => {
  const mons = candidateSave.mons.filter(({ uid }) => uid === "ground" || uid === "grass");
  assert.deepEqual(model.candidates({ mons }, 250, 2, 1)[0].order, ["ground", "grass"]);
});

test("legend candidates：替换产生短队时继续尝试同一位置的后续成员", () => {
  const mons = [70031, 71501, 70061, 382, 3, 6, 76, 135].map((id) => ({
    uid: String(id), id, level: 100, statMult: [71501, 70061].includes(id) ? 1.5 : 1,
  }));
  const lineups = model.candidates({ mons }, 250, 2, 3)
    .map(({ team }) => team.map(({ id }) => id).sort((left, right) => left - right).join(","))
    .sort();
  assert.deepEqual(lineups, ["3,6,76,135,382,70031", "3,6,76,135,382,70061"]);
});

test("legend candidates：显式评估时间在系统时间跨周后仍使用同一 Boss 形态", (context) => {
  const asOf = new Date("2026-12-07T12:00:00Z");
  let now = asOf.getTime();
  context.mock.method(Date, "now", () => now);
  const save = { mons: [
    { uid: "blastoise", id: 9, level: 100, rank: 5 },
    { uid: "aggron", id: 306, level: 100, rank: 5 },
  ] };
  const first = model.candidates(save, 386, 2, 1, asOf);
  assert.deepEqual(first[0].order, ["blastoise", "aggron"]);

  now = Date.parse("2026-12-14T12:00:00Z");
  assert.deepEqual(model.candidates(save, 386, 2, 1, asOf), first);
  assert.deepEqual(model.candidates(save, 386, 2, 1)[0].order, ["aggron", "blastoise"]);
});

test("mixed ranks at elite II favor Dragonite over over-ranked Espeon", () => {
  const mons = [{ uid: "espeon", id: 196, level: 100, rank: 5 }, { uid: "dragonite", id: 149, level: 100, rank: 1 }];
  assert.deepEqual(model.candidates({ mons }, 250, 2, 1)[0].order, ["dragonite", "espeon"]);
});

test("legend candidates：圣火的实际威力和命中率共同影响承伤排序", () => {
  const ranked = (ids) => {
    const mons = ids.map((id) => ({ uid: String(id), id, level: 100, rank: 5 }));
    return model.candidates({ mons }, 250, 2, 1)[0].order;
  };
  assert.deepEqual(ranked([3, 65]), ["65", "3"]);
  assert.deepEqual(ranked([142, 464]), ["142", "464"]);
});

function megaSave(extra = {}) {
  return {
    mons: [{ uid: "team", id: 250, level: 100 }, { uid: "kyogre", id: 382, level: 100 }],
    dex: { 250: {}, 382: {} }, elite: {}, eventTeams: {},
    adv: { badges: ["Forêt", "Maître Kalos"] },
    ...extra,
  };
}

test("legend targets：Mega 周本 8 只全列、本体与 ✦ 进度", () => {
  const tuesday = Date.parse("2026-12-15T10:00:00+08:00");
  const rows = model.targets(megaSave({
    elite: {
      71501: { r: { t: 5 }, mc: { caught: 1 } },
      71502: { r: { t: 5 }, mc: { caught: 1 }, cx: { caught: 1 } },
    },
  }), tuesday);
  const mega = rows.filter((row) => row.region === "mega");
  assert.deepEqual(mega.map((row) => row.zone), [71501, 73801, 73821, 77191, 71502, 73841, 73811, 73831]);
  const kyogre = mega.find((row) => row.zone === 73821);
  assert.equal(kyogre.region, "mega");
  assert.equal(kyogre.zoneName, "Grotte Origine");
  assert.equal(kyogre.base, 382);
  assert.equal(kyogre.ownsBase, true);
  assert.equal(kyogre.capDone, false);
  assert.equal(kyogre.maxCleared, 0);
  assert.equal(kyogre.nextTier, 7);
  assert.equal(kyogre.chromaStage, 0);
  assert.equal(kyogre.reward, "capture");
  assert.equal(kyogre.complete, false);
  assert.equal(kyogre.maxTier, 7);
  const mewtwo = mega.find((row) => row.zone === 71501);
  assert.equal(mewtwo.ownsBase, false);
  assert.equal(mewtwo.maxTier, 7);
  assert.equal(mewtwo.capDone, true);
  assert.equal(mewtwo.maxCleared, 5);
  assert.equal(mewtwo.nextTier, 6);
  assert.equal(mewtwo.chromaStage, 2);
  assert.equal(mewtwo.complete, false);
  assert.equal(mewtwo.reward, "shiny");
  const caught = mega.find((row) => row.zone === 71502);
  assert.equal(caught.capDone, true);
  assert.equal(caught.complete, true);
  assert.equal(caught.nextTier, 6);
  const awaitingElite = model.targets(megaSave({
    elite: { 73821: { r: { t: 0 }, mc: { caught: 1 } } },
  }), tuesday).find((row) => row.zone === 73821);
  assert.equal(awaitingElite.nextTier, 1);
  assert.equal(awaitingElite.reward, "gem");
  assert.deepEqual(awaitingElite.gem, { type: "water", rarity: 4 });
  assert.equal(rows.some((row) => row.region === "kalos" && row.zone === 71501), false);
  assert.deepEqual(model.targets(megaSave({ adv: { badges: ["Forêt"] } }), tuesday).filter((row) => row.region === "mega"), []);
});

test("legend targets：Mega 轮换由游戏活动页提供，日期不改变离线目标", () => {
  const save = megaSave();
  const targetsAt = (date) => model.targets(save, Date.parse(date)).filter(row => row.region === "mega");
  const tuesday = targetsAt("2026-12-22T10:00:00+08:00");
  assert.equal(tuesday.length, 8);
  assert.ok(tuesday.every(row => row.rotation == null && row.open == null));
  assert.deepEqual(tuesday, targetsAt("2026-12-23T10:00:00+08:00"));
});

test("legend targets：同组 Mega 的捕获、阶数和登记队伍按 Boss 分开", () => {
  const save = megaSave({
    mons: [{ uid: "first", id: 6, level: 100 }, { uid: "second", id: 9, level: 100 }],
    elite: {
      71501: { r: { t: 0 }, mc: { tries: 249 } },
      71502: { r: { t: 2 }, mc: { caught: 1, tries: 250 } },
    },
    eventTeams: { "zone:71501": ["first"], "zone:71502": ["second"] },
  });
  const targets = model.targets(save).filter(row => [71501, 71502].includes(row.zone));
  assert.equal(targets.find(row => row.zone === 71501).nextTier, 7);
  assert.equal(targets.find(row => row.zone === 71502).nextTier, 3);
  assert.deepEqual(model.currentTeam(save, 71501, 7).team.map(mon => mon.uid), ["first"]);
  assert.deepEqual(model.currentTeam(save, 71502, 3).team.map(mon => mon.uid), ["second"]);
});

test("legend targets：Mega 宝石奖励与普通区 ✦ 奖励", () => {
  const tuesday = Date.parse("2026-12-15T10:00:00+08:00");
  const rows = model.targets(megaSave({
    elite: {
      71501: { r: { t: 4 }, mc: { caught: 1 } },
      73801: { r: { t: 2 }, got: { 1: "capture" } },
      250: { r: { t: 5 } },
    },
  }), tuesday);
  const mewtwo = rows.find((row) => row.zone === 71501);
  assert.deepEqual(mewtwo.gem, { type: "fighting", rarity: 4 });
  assert.equal(mewtwo.reward, "gem");
  const latias = rows.find((row) => row.zone === 73801);
  assert.equal(latias.capDone, true);
  assert.equal(latias.nextTier, 3);
  assert.equal(latias.reward, "frame");
  assert.equal(latias.gem, null);
  const hooh = rows.find((row) => row.zone === 250);
  assert.equal(hooh.nextTier, 6);
  assert.equal(hooh.gem, null);
  assert.equal(hooh.reward, "shiny");
});

test("legend matchesRegion：all 与 mega 互斥", () => {
  assert.equal(model.matchesRegion({ region: "johto" }, "all"), true);
  assert.equal(model.matchesRegion({ region: "mega" }, "all"), false);
  assert.equal(model.matchesRegion({ region: "mega" }, "mega"), true);
  assert.equal(model.matchesRegion({ region: "johto" }, "mega"), false);
  assert.equal(model.matchesRegion({ region: "johto" }, "johto"), true);
});

test("legend candidates：Mega 目标和第 6/7 档使用有效战斗阶与队伍限制", () => {
  const mons = [
    { uid: "a", id: 71501, level: 100, rank: 5 },
    { uid: "b", id: 70061, level: 100, rank: 5 },
    { uid: "c", id: 382, level: 100, rank: 5 },
    { uid: "d", id: 6, level: 100, rank: 5 },
  ];
  const megaTeams = model.candidates({ mons }, 71501, 1, 1);
  assert.ok(megaTeams.length > 0);
  assert.ok(megaTeams[0].team.filter((mon) => [71501, 70061].includes(mon.id)).length <= 1);
  const captureTeams = model.candidates({ mons }, 71501, 7, 1);
  assert.ok(captureTeams.length > 0);
  assert.ok(captureTeams[0].team.filter((mon) => [71501, 70061].includes(mon.id)).length <= 1);
  assert.deepEqual(captureTeams, megaTeams);
  const chromaTeams = model.candidates({ mons }, 250, 6, 1);
  assert.ok(chromaTeams.length > 0);
  assert.ok(chromaTeams[0].team.filter((mon) => [71501, 70061].includes(mon.id)).length <= 1);
});
