const { test } = require("node:test");
const assert = require("node:assert/strict");
const battle = require("../battle-model.js").create(require("../battle-data.js"));

test("statsOf：等级、闪光、等阶和口味参与属性", () => {
  const base = battle.statsOf({ id: 25, level: 50 });
  const shiny = battle.statsOf({ id: 25, level: 50, shiny: true });
  const rank = battle.statsOf({ id: 25, level: 50, rank: 1 });
  assert.ok(shiny.atk > base.atk);
  assert.ok(rank.atk > base.atk);
  assert.ok(battle.maxHp({ id: 25, level: 50 }) > 0);
});

test("bestMoveAgainst：优先选择克制目标的招式", () => {
  const move = battle.bestMoveAgainst({ id: 25, level: 50 }, ["water"]);
  assert.equal(move.type, "electric");
  assert.ok(battle.typeMultiplier("electric", ["water"]) > 1);
});

test("candyFloor：同一天同层稳定生成，训练家随机消耗不偏移后续", () => {
  const a = battle.candyFloor("2026-12-07", "fire", 1, 649);
  const b = battle.candyFloor("2026-12-07", "fire", 1, 649);
  assert.deepEqual(a, b);
  assert.equal(a.team.length, 6);
  const later = battle.candyFloor("2026-12-07", "fire", 6, 649);
  assert.equal(later.team.length, 6);
});

test("Candy fairy pool uses the exact base-species list at the Kalos cap", () => {
  assert.deepEqual(battle.candyPool("fairy", 649), [36, 40, 122, 184, 210, 282, 303, 468, 547]);
  assert.deepEqual(battle.candyPool("fairy", 721), [
    36, 40, 122, 184, 210, 282, 303, 468, 547, 671, 683, 685, 700, 702, 703, 707,
  ]);
});

test("owned shiny bonus counts regional dex steps, matching forms and excluding quest species", () => {
  const partialKalos = Object.fromEntries([650, 651, 652, 653, 654, 655, 66601, 716].map((id) => [id, { shiny: 1 }]));
  const regionalBonus = battle.ownedShinyBonus(partialKalos);
  assert.equal(regionalBonus({ id: 70061 }), 0.02);
  assert.equal(regionalBonus({ id: 658 }), 0.02);
  assert.equal(regionalBonus({ id: 6 }), 0);
  assert.equal(battle.ownedShinyBonus({ ...partialKalos, 666: { shiny: 1 } })({ id: 658 }), 0.02);

  const partialUnova = Object.fromEntries([495, 496, 497, 498, 499, 500, 501, 502, 503, 504, 610, 611, 612, 636, 637].map((id) => [id, { shiny: 1 }]));
  assert.equal(battle.ownedShinyBonus(partialUnova)({ id: 495 }), 0);
});

test("daily stats can use zero or a regional shiny bonus while run copies retain the flat bonus", () => {
  const mon = { id: 70061, level: 100, shiny: true };
  const base = battle.statsOf({ ...mon, shiny: false });
  assert.deepEqual(battle.statsOf(mon, 0), base);
  assert.equal(battle.statsOf(mon, 0.02).atk, Math.floor(base.atk * 1.02));
  assert.equal(battle.statsOf(mon).atk, Math.floor(base.atk * 1.1));
  assert.equal(battle.maxHp(mon, 0), battle.maxHp({ ...mon, shiny: false }));
});

test("bestMoveAgainst：ban 掉最强招式后选择下一招", () => {
  const normal = battle.bestMoveAgainst({ id: 25, level: 50 }, ["water"]);
  const banned = battle.bestMoveAgainst({ id: 25, level: 50, ban: [normal.key] }, ["water"]);
  assert.notEqual(banned.key, normal.key);
});

test("blocBossPlan：结果确定且顺序会影响得分", () => {
  const team = [
    { uid: "a", id: 25, level: 100 },
    { uid: "b", id: 6, level: 100 },
  ];
  const boss = battle.blocBossPlan(team, 143, "spicy");
  assert.deepEqual(boss, battle.blocBossPlan(team, 143, "spicy"));
  const reversed = battle.blocBossPlan([...team].reverse(), 143, "spicy");
  assert.notDeepEqual(
    [boss.step, boss.pct, boss.dmg],
    [reversed.step, reversed.pct, reversed.dmg],
  );
});

test("Bloc plans reuse stage stats and preserve damage, loot, and KO timing", () => {
  const data = require("../battle-data.js");
  let stageReads = 0;
  const blocBoss = { ...data.blocBoss, get BST() { stageReads++; return data.blocBoss.BST; } };
  const model = require("../battle-model.js").create({ ...data, blocBoss });
  const team = [25, 6, 9, 65, 68, 94, 143, 149, 3, 12].map((id, index) => ({
    id, uid: "pick-" + index, level: 100, rank: index % 3, shiny: index % 2 === 0,
  }));
  const first = model.blocBossPlan(team, 143, "all", "2026-12-07", () => 0.02);
  const second = model.blocBossPlan(team, 143, "all", "2026-12-08", () => 0.02);
  assert.deepEqual(first, {
    step: 7, pct: 0.6805709023941068, dmg: 427987, got: 12, rb: 3, allKo: false, dur: 150,
    items: { "taste-bitter": 3, "taste-sweet": 3, "mystery-candy": 3, "taste-spicy": 2, "taste-sour": 2, "taste-dry": 2 },
  });
  assert.deepEqual(second, { ...first, pct: 0.9273480662983425, dmg: 419947 });
  assert.equal(stageReads, 8);
  assert.deepEqual(model.blocBossPlan([{ uid: "weak", id: 10, level: 5 }], 143, "all", "2026-12-07"), {
    step: 0, pct: 0.9996888888888888, dmg: 14, got: 0, rb: 0, allKo: true, dur: 5, items: {},
  });
});

test("Bloc preserves the timing and seed of a lineup with an empty slot", () => {
  const team = new Array(2);
  team[1] = { uid: "weak", id: 10, level: 5 };
  assert.deepEqual(battle.blocBossPlan(team, 143, "all", "2026-12-07"), {
    step: 0, pct: 0.9998222222222222, dmg: 8, got: 0, rb: 0, allKo: true, dur: 5, items: {},
  });
});
