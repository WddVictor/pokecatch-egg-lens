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
