const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const recommend = require("../recommend.js").create({ data, battle, regions: { kanto: [1, 151] } });

const save = {
  mons: [
    { uid: "water", id: 7, level: 100, rank: 0 },
    { uid: "fire", id: 4, level: 100, rank: 0 },
    { uid: "grass", id: 1, level: 100, rank: 0 },
    { uid: "mouse", id: 25, level: 100, rank: 0 },
    { uid: "bird", id: 16, level: 100, rank: 0 },
    { uid: "rat", id: 19, level: 100, rank: 0 },
    { uid: "cat", id: 52, level: 100, rank: 0 },
  ],
  dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {},
};

test("candy：返回 6 只合法且不重复的推荐", async () => {
  const result = await recommend.candy(save, { day: "2026-12-07", type: "fire", floor: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 6);
  assert.equal(new Set(result.team.map((mon) => mon.uid)).size, 6);
  assert.equal(result.order.length, 6);
  for (const mon of result.team) assert.ok(save.mons.some((row) => row.uid === mon.uid));
});

test("candy：候选不足时返回部分队伍并警告", async () => {
  const thin = { ...save, mons: save.mons.slice(0, 3) };
  const result = await recommend.candy(thin, { day: "2026-12-07", type: "fire", floor: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 3);
  assert.ok(result.warnings.some((text) => /3/.test(text)));
});

test("candy：缺少当天状态时不推荐", async () => {
  const result = await recommend.candy(save, null);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no-day");
});

test("活动重新选队时复用未变个体的评分和原队的模拟，客户端变更则重算", async () => {
  const calls = { candy: 0, bloc: 0 };
  let build = "build-one";
  const model = require("../recommend.js").create({ data, gameBuild: () => build, battle: {
    ...battle,
    candyFloor(...args) { calls.candy++; return battle.candyFloor(...args); },
    blocBossPlan(...args) { calls.bloc++; return battle.blocBossPlan(...args); },
  } });
  const day = "2026-12-07";
  const context = { candy: { day, type: "fire", floor: 1 }, bloc: { day, boss: 143, taste: "spicy" } };
  const roster = { ...structuredClone(save), mons: [{ uid: "maxed", id: 25, level: 100 }],
    eventTeams: { candy: ["maxed"], bloc: ["maxed"] } };
  const first = await model.candy(roster, context.candy);
  const floorCalls = calls.candy;
  assert.deepEqual(await model.candy(roster, context.candy), first);
  assert.equal(calls.candy, floorCalls);
  const bloc = await model.bloc(roster, context.bloc);
  assert.equal(calls.bloc, 1);
  roster.mons.push({ uid: "new", id: 6, level: 100 });
  assert.equal((await model.candy(roster, context.candy)).team.length, 2);
  const second = await model.bloc(roster, context.bloc);
  assert.equal(second.team.length, 2);
  const newCalls = calls.bloc;
  assert.deepEqual(model.current(roster, context).bloc.prediction, bloc.prediction);
  assert.equal(calls.bloc, newCalls);
  build = "build-two";
  model.current(roster, context);
  assert.equal(calls.bloc, newCalls + 1);
  assert.ok(calls.candy > floorCalls);
});

test("candy/bloc：候选池只使用 100 级个体", async () => {
  const roster = {
    mons: [
      { uid: "maxed", id: 25, level: 100, rank: 0 },
      { uid: "low", id: 6, level: 99, rank: 0 },
    ],
    dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {}, eventTeams: { bloc: ["maxed", "low"] },
  };
  const day = "2026-12-07";
  const candy = { day, type: "fire", floor: 1 };
  const bloc = { day, boss: 143, taste: "spicy" };
  assert.deepEqual((await recommend.candy(roster, candy)).order, ["maxed"]);
  assert.deepEqual((await recommend.bloc(roster, bloc)).order, ["maxed"]);
  assert.deepEqual(recommend.current(roster, { bloc }).bloc.order, ["maxed", "low"]);

  const noMaxed = { ...roster, mons: [roster.mons[1]] };
  assert.equal((await recommend.candy(noMaxed, candy)).reason, "no-team");
  assert.equal((await recommend.bloc(noMaxed, bloc)).reason, "no-team");
});

test("candy：挑战进行中仍能计算下一次出场阵容", async () => {
  const running = await recommend.candy(
    { ...save, candy: { run: { day: "2026-12-07", type: "fire", floor: 3 } } },
    { day: "2026-12-07", type: "fire", floor: 3 },
  );
  assert.equal(running.ok, true);
  assert.equal(running.team.length, 6);
});

test("candy：当天完成后仍可推荐并评分当前队伍", async () => {
  const day = "2026-12-07";
  const played = { ...save, candy: { played: day }, eventTeams: { candy: ["water", "fire"] } };
  const context = { day, type: "fire", floor: 1 };
  const result = await recommend.candy(played, context);
  const current = recommend.current(played, { candy: context }).candy;
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 6);
  assert.ok(Number.isFinite(result.score));
  assert.notEqual(result.score, 0);
  assert.equal(current.ok, true);
  assert.deepEqual(current.order, ["water", "fire"]);
  assert.ok(Number.isFinite(current.score));
  assert.notEqual(current.score, 0);
});

test("eligible：地区连接会排除不能参赛的一侧", () => {
  const linked = recommend.eligible({
    mons: [
      { uid: "away", id: 25, level: 50, reg: "johto" },
      { uid: "here", id: 6, level: 50, reg: "kanto" },
    ],
    link: { to: "johto" },
  });
  assert.deepEqual(linked.map((mon) => mon.uid), ["here"]);
});

test("eligible：已孵化的 egg 来源个体仍可参赛", () => {
  const rows = recommend.eligible({
    mons: [{ uid: "hatched", id: 289, level: 100, egg: true }],
  });
  assert.deepEqual(rows.map((mon) => mon.uid), ["hatched"]);
});

test("candy：评分传入候选与敌人的属性", async () => {
  const calls = [];
  const fakeBattle = {
    candyFloor: (day, type, floor) => ({ floor, type, level: 50, rank: 0, statMult: 1, team: [2] }),
    statsOf: () => ({ hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 }),
    maxHp: () => 100,
    bestMoveAgainst: (mon, types) => {
      calls.push({ id: mon.id, types });
      return { type: mon.id === 1 ? "water" : "normal", power: 50, acc: 100, cat: "phys" };
    },
    typeMultiplier: (type, types) => type === "water" && Array.isArray(types) && types.includes("fire") ? 2 : 1,
  };
  const fakeData = {
    config: { teamApart: [] },
    pokemon: {
      1: { id: 1, name: "Water", types: ["water"], stats: {} },
      2: { id: 2, name: "Fire", types: ["fire"], stats: {} },
    },
    forms: {},
    candyRun: { TEAM: 2, STEP: 5 },
  };
  const fake = require("../recommend.js").create({ data: fakeData, battle: fakeBattle });
  const result = await fake.candy(
    { mons: [{ uid: "w", id: 1, level: 100 }, { uid: "n", id: 2, level: 100 }], adv: {} },
    { day: "2026-12-07", type: "fire", floor: 1 },
  );
  assert.equal(result.ok, true);
  assert.ok(calls.some((call) => call.id === 1 && call.types.includes("fire")));
  assert.ok(calls.some((call) => call.id === 2 && call.types.includes("water")));
});

test("Candy reuses matchup setup and scores across unchanged roster members", async () => {
  const calls = { stats: 0, moves: 0, floors: 0 };
  const fakeBattle = {
    candyFloor() {
      calls.floors++;
      return { level: 50, rank: 0, statMult: 1, team: [2, 2] };
    },
    statsOf() {
      calls.stats++;
      return { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 };
    },
    maxHp: () => 100,
    bestMoveAgainst(mon) {
      calls.moves++;
      return { type: mon.id === 1 ? "water" : "normal", power: 50, acc: 100, cat: "phys" };
    },
    typeMultiplier: (type, types) => type === "water" && types.includes("fire") ? 2 : 1,
  };
  const fakeData = {
    config: {},
    pokemon: { 1: { types: ["water"] }, 2: { types: ["fire"] }, 3: { types: ["normal"] } },
    candyRun: { TEAM: 2, STEP: 5 },
  };
  const model = require("../recommend.js").create({ data: fakeData, battle: fakeBattle, gameBuild: () => "build" });
  const mons = Array.from({ length: 160 }, (_, index) => ({
    uid: "pick-" + String(index).padStart(3, "0"), id: index % 2 ? 3 : 1, level: 100,
  }));
  const roster = { mons, eventTeams: { candy: ["pick-001", "pick-000"] } };
  const candy = { day: "2026-12-07", type: "fire", floor: 1 };
  const result = await model.candy(roster, candy);
  assert.equal(result.candidates, 160);
  assert.deepEqual(result.order, ["pick-000", "pick-001"]);
  assert.deepEqual(result.team.map(row => row.score), [19.637104945032164, 8.521762523315843]);
  const current = model.current(structuredClone(roster), { candy }).candy;
  assert.deepEqual(current.order, ["pick-001", "pick-000"]);
  assert.deepEqual(current.team.map(row => row.score), result.team.map(row => row.score).reverse());
  assert.equal(current.score, result.score);
  assert.equal(calls.floors, 16);
  assert.equal(calls.stats, 161);
  assert.ok(calls.moves <= 164);

  mons.push({ uid: "new", id: 3, level: 100 });
  const expanded = await model.candy(roster, candy);
  assert.deepEqual(expanded, { ...result, candidates: 161, order: ["pick-000", "new"],
    team: [result.team[0], { ...result.team[1], uid: "new" }] });
  assert.equal(calls.floors, 16);
  assert.equal(calls.stats, 162);
});

test("maxDex：按已通关地区取上限", () => {
  assert.equal(recommend.maxDex({ adv: { unlocked: 14 } }), 151);
  assert.equal(recommend.maxDex({ adv: { unlocked: 31 } }), 251);
  assert.equal(recommend.maxDex({ adv: { unlocked: 48 } }), 386);
  assert.equal(recommend.maxDex({ adv: { unlocked: 66 } }), 493);
  assert.equal(recommend.maxDex({ adv: { unlocked: 83 } }), 649);
  assert.equal(recommend.maxDex({ adv: { unlocked: 100 } }), 649);
  assert.equal(recommend.maxDex({ adv: { unlocked: 101 } }), 721);
  assert.equal(recommend.maxDex({ adv: { unlocked: 100, badges: ["Maître Kalos"] } }), 721);
  assert.equal(recommend.maxDex({ adv: { badges: ["Maître Hoenn"] } }), 386);
});

test("both native event pickers allow one Mega or Primal, alongside its regular form", async () => {
  const roster = {
    adv: { unlocked: 101 },
    mons: [
      { uid: "mega-x", id: 70061, level: 100 },
      { uid: "mega-y", id: 70062, level: 100, shiny: true },
      { uid: "primal", id: 73831, level: 100 },
      { uid: "regular", id: 6, level: 100 },
      { uid: "kalos", id: 658, level: 100 },
    ],
    eventTeams: { bloc: ["mega-x", "mega-y", "primal", "regular", "kalos"] },
  };
  const before = structuredClone(roster);
  const day = "2026-12-08";
  const candy = await recommend.candy(roster, { day, type: "fairy", floor: 1 });
  const bloc = await recommend.bloc(roster, { day, boss: 143, taste: "atk" });
  for (const result of [candy, bloc]) {
    assert.equal(result.ok, true);
    assert.equal(result.candidates, 5);
    assert.equal(result.team.filter((mon) => data.forms[mon.id]?.mega).length, 1);
    assert.ok(result.order.includes("regular"));
    assert.ok(result.order.includes("kalos"));
  }
  assert.deepEqual(roster, before);
});

test("Candy copies and Pokéblock Boss use the owned regional shiny bonus", async () => {
  const mon = { uid: "shiny", id: 70061, level: 100, shiny: true };
  const roster = { mons: [mon], dex: {}, eventTeams: { candy: [mon.uid], bloc: [mon.uid] } };
  const context = {
    candy: { day: "2026-12-08", type: "fairy" },
    bloc: { day: "2026-12-08", boss: 143, taste: "atk" },
  };
  const levels = [650, 651, 652, 653, 654, 655, 656, 657, 658, 659, 660, 661, 662, 663];
  const withKalosProgress = {
    ...roster,
    dex: Object.fromEntries(levels.map((id) => [id, { shiny: 1 }])),
  };
  const dry = await recommend.bloc(roster, context.bloc);
  const progressed = await recommend.bloc(withKalosProgress, context.bloc);
  assert.ok(progressed.team[0].score > dry.team[0].score);
  const preRun = recommend.current(withKalosProgress, context).candy;
  const run = { mons: [{ ...mon, uid: "c:shiny", src: mon.uid }] };
  const inRun = recommend.current({ ...withKalosProgress, candy: { run } }, context).candy;
  assert.equal(preRun.score, inRun.score);
  assert.notEqual(preRun.score, recommend.current(roster, context).candy.score);
  const foreignCopy = recommend.current({ ...withKalosProgress, mons: [], candy: { run } }, context).candy;
  assert.notEqual(foreignCopy.score, inRun.score);
});

test("Candy and Bloc rankings refresh when owned Arceus forms change", async () => {
  const model = require("../recommend.js").create({ data, battle, gameBuild: () => "build" });
  const member = { uid: "arceus", id: 493, level: 100, rank: 5 };
  const roster = { mons: [member], eventTeams: { candy: [member.uid], bloc: [member.uid] }, dex: {} };
  const context = { candy: { day: "2026-12-08", type: "fire", floor: 1 },
    bloc: { day: "2026-12-08", boss: 143, taste: "atk" } };
  const beforeCandy = await model.candy(roster, context.candy);
  const beforeBloc = await model.bloc(roster, context.bloc);
  const beforeCurrent = model.current(roster, context);
  roster.pension = { mons: [{ mon: { uid: "stored", id: 49301, level: 100, rank: 5 } }] };
  const afterCandy = await model.candy(roster, context.candy);
  const afterBloc = await model.bloc(roster, context.bloc);
  const afterCurrent = model.current(roster, context);
  assert.notEqual(afterCandy.score, beforeCandy.score);
  assert.ok(afterBloc.team[0].score > beforeBloc.team[0].score);
  assert.notEqual(afterCurrent.candy.score, beforeCurrent.candy.score);
  assert.notDeepEqual(afterCurrent.bloc.prediction, beforeCurrent.bloc.prediction);
  roster.candy = { run: { mons: [{ ...member, uid: "c:arceus", src: member.uid }] } };
  assert.equal(model.current(roster, context).candy.score, afterCurrent.candy.score);
});

test("keyOf：基础形态与单形态按同一基础去重", () => {
  assert.equal(recommend.keyOf({ id: 386 }), recommend.keyOf({ id: 38601 }));
  assert.notEqual(recommend.keyOf({ id: 25 }), recommend.keyOf({ id: 25, shiny: true }));
});

test("current：读取当前页面队伍并分别给出糖果与首领结果", () => {
  const mons = Array.from({ length: 12 }, (_, index) => ({
    uid: `m${index}`,
    id: [25, 6, 9, 65, 68, 94, 143, 149, 3, 12, 18, 59][index],
    level: 100,
    rank: 0,
  }));
  const save = {
    mons,
    eventTeams: { candy: mons.slice(0, 6).map((mon) => mon.uid), bloc: mons.slice(0, 10).map((mon) => mon.uid) },
    dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {},
  };
  const result = recommend.current(save, {
    candy: { day: "2026-12-07", type: "fire", floor: 1 },
    bloc: { day: "2026-12-07", boss: 143, taste: "spicy" },
  });
  assert.equal(result.candy.ok, true);
  assert.equal(result.candy.team.length, 6);
  assert.ok(Number.isFinite(result.candy.score));
  assert.equal(result.bloc.ok, true);
  assert.equal(result.bloc.team.length, 10);
  assert.equal(typeof result.bloc.prediction.step, "number");
});

test("bloc：返回 10 只并给出顺序，同一输入结果一致", async () => {
  const mons = Array.from({ length: 12 }, (_, index) => ({
    uid: `m${index}`,
    id: [25, 6, 9, 65, 68, 94, 143, 149, 3, 12, 18, 59][index],
    level: 100,
    rank: 0,
  }));
  const save = {
    mons,
    eventTeams: { bloc: mons.slice(0, 10).map((mon) => mon.uid) },
    dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {},
  };
  const context = { day: "2026-12-07", boss: 143, taste: "spicy" };
  const current = recommend.current(save, { candy: null, bloc: context }).bloc;
  const a = await recommend.bloc(save, context);
  const b = await recommend.bloc(save, context);
  assert.equal(a.ok, true);
  assert.equal(a.team.length, 10);
  assert.deepEqual(a.order, b.order);
  assert.equal(new Set(a.order).size, 10);
  assert.equal(typeof a.prediction.step, "number");
  assert.match(a.prediction.label, /^(Lv\.|阶)/);
  if (a.prediction.step > 0) assert.ok(Object.keys(a.prediction.items).length > 0);
  assert.ok(a.prediction.step >= current.prediction.step);
  if (a.prediction.step === current.prediction.step) {
    assert.ok(a.prediction.pct <= current.prediction.pct);
  }
});

test("bloc：候选不足时返回部分队伍并警告", async () => {
  const save = { mons: [{ uid: "a", id: 25, level: 100 }], dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {} };
  const result = await recommend.bloc(save, { day: "2026-12-07", boss: 143, taste: "spicy" });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 1);
  assert.ok(result.warnings.some((text) => /10/.test(text)));
});

test("Bloc evaluates each ordered team once per search and still yields on a large roster", async () => {
  const visits = [];
  const mons = Array.from({ length: 100 }, (_, index) => ({
    uid: "pick-" + String(index + 1).padStart(3, "0"), id: index + 1, level: 100,
  }));
  const fakeData = {
    config: {},
    pokemon: Object.fromEntries(mons.map(member => [member.id, { types: ["normal"] }])),
    blocBoss: { TEAM: 2, STEPS: [{ lv: 50 }] },
  };
  const fakeBattle = {
    bossAt() {},
    bestMoveAgainst: () => ({ type: "normal", power: 50, acc: 100, cat: "phys" }),
    statsOf: () => ({ atk: 100 }),
    typeMultiplier: () => 1,
    blocBossPlan(team) {
      visits.push(team.map(member => member.id).join(","));
      return { step: 0, pct: 0.5, dmg: team.reduce((total, member) => total * 101 + member.id, 0), allKo: false, items: {} };
    },
  };
  const model = require("../recommend.js").create({ data: fakeData, battle: fakeBattle });
  const context = { day: "2026-12-07", taste: "spicy", boss: 1 };
  let settled = false;
  const pending = model.bloc({ mons, eventTeams: { bloc: ["pick-099", "pick-100"] } }, context)
    .then(result => { settled = true; return result; });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(settled, false);

  const result = await pending;
  assert.equal(result.candidates, 100);
  assert.deepEqual(result.order, ["pick-100", "pick-099"]);
  assert.deepEqual(result.prediction, { step: 0, pct: 50, allKo: false, label: "Lv.50", items: {} });
  assert.deepEqual(visits.filter(key => !key.includes(",")), mons.slice(0, 80).map(member => String(member.id)));
  assert.ok(visits.includes("99,100") && visits.includes("100,99"));
  assert.equal(visits.length, new Set(visits).size);
});

test("bloc：缺少当天首领时不推荐", async () => {
  const save = { mons: [{ uid: "a", id: 25, level: 100 }], dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {} };
  const result = await recommend.bloc(save, null);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no-day");
});

test("bloc：当天攻击后仍可推荐并模拟当前队伍", async () => {
  const save = {
    mons: [{ uid: "a", id: 25, level: 100 }],
    dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {},
    bloc: { played: "2026-12-07" },
    eventTeams: { bloc: ["a"] },
  };
  const context = { day: "2026-12-07", boss: 143, taste: "spicy" };
  const result = await recommend.bloc(save, context);
  const current = recommend.current(save, { bloc: context }).bloc;
  assert.equal(result.ok, true);
  assert.deepEqual(result.order, ["a"]);
  assert.equal(current.ok, true);
  assert.deepEqual(current.order, ["a"]);
  assert.equal(typeof result.prediction.step, "number");
  assert.equal(typeof current.prediction.step, "number");
});
