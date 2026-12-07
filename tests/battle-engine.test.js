const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });

const save = { trainer: { since: 1234, id: 5678 } };

test("battle-engine：awayDice 与 fixedRoll 和客户端一致", () => {
  const rng = engine.awayDice(save, "under|0|plan");
  assert.deepEqual(
    Array.from({ length: 4 }, () => Number(rng().toFixed(12))),
    [0.325987056829, 0.822535808664, 0.609807419358, 0.231161731761],
  );
  assert.equal(Number(engine.fixedRoll(save, "away", "under|0|plan", 0).toFixed(12)), 0.837318876325);
});

test("battle-engine：伤害公式、最低 1、连击段数与最低威力", () => {
  const raw = ((2 * 100 / 5 + 2) * 80 * 300 / 200 / 50 + 2);
  assert.equal(
    engine.damage({ level: 100, power: 80, attack: 300, defense: 200, stab: 1.5, effectiveness: 2 }),
    Math.floor(raw * 1.5 * 2),
  );
  assert.equal(engine.damage({ level: 1, power: 1, attack: 1, defense: 9999, variation: 0 }), 1);
  assert.deepEqual(engine.hitPowers("double-kick", () => 0), [30, 30]);
  assert.deepEqual(engine.hitPowers("fury-attack", () => 0), [15, 15]);
  assert.equal(engine.hitPowers("tackle", () => 0), null);
  assert.equal(engine.minPower("fury-attack"), 30);
});

const team = [{ uid: "a", id: 6, level: 100 }, { uid: "b", id: 9, level: 100 }, { uid: "c", id: 65, level: 100 }];
const wild = { type: "wild", id: 1, level: 1, statMult: 1, floor: 1 };
const heal = { type: "heal", floor: 1 };
const wildStrong = { type: "wild", id: 445, level: 100, statMult: 50, floor: 1 };
const guard = { type: "guard", id: 445, level: 100, statMult: 50, floor: 1 };

test("battle-engine：野生胜利后推进到第 1 层", () => {
  const result = engine.simulateAdventure({
    save, team: [team[0]], nodes: [wild], floorAt: [1], camps: [], run: 0,
    rng: () => 0.5,
  });
  assert.equal(result.floors, 1);
  assert.equal(result.guards, 0);
  assert.equal(result.lost, null);
  assert.deepEqual(result.camps, []);
});

test("battle-engine：输给守卫时停在前一层，lost 为 guard", () => {
  const result = engine.simulateAdventure({
    save, team: [team[0]], nodes: [wild, heal, guard], floorAt: [1, 1, 1], camps: [], run: 0,
    rng: () => 0.5,
  });
  assert.equal(result.floors, 0);
  assert.equal(result.guards, 0);
  assert.equal(result.lost, "guard");
});

test("battle-engine：输给野怪时 lost 为 wild", () => {
  const result = engine.simulateAdventure({
    save, team: [{ uid: "weak", id: 129, level: 100 }], nodes: [wildStrong], floorAt: [1], camps: [], run: 0,
    rng: () => 0.5,
  });
  assert.equal(result.floors, 0);
  assert.equal(result.lost, "wild");
});

test("battle-engine：连击逐段暴击浮动与敌方倍率逐段应用", () => {
  const rng = () => 0.5;
  const result = engine.attack({
    attacker: { uid: "a", id: 106, level: 100 },
    defender: { uid: "b", id: 25, level: 100 },
    moveKey: "double-kick",
    rng,
    enemyMultiplier: 0.9,
  });
  assert.equal(result.hits.length, 2);
  const base = engine.damage({ level: 100, power: 30, attack: battle.statsOf({ id: 106, level: 100 }).atk, defense: battle.statsOf({ id: 25, level: 100 }).def, stab: 1.5, effectiveness: 1, levelGap: 1, critical: 1, variation: 0.925 });
  assert.equal(result.hits[0].d, Math.max(1, Math.round(base * 0.9)));
  assert.equal(result.damage, result.hits[0].d + result.hits[1].d);
});

test("battle-engine：夜间 Ghost/Dark 伤害 ×1.1", () => {
  const attacker = { uid: "a", id: 94, level: 100 };
  const defender = { uid: "b", id: 1, level: 100 };
  const day = engine.attack({ attacker, defender, moveKey: "shadow-ball", rng: () => 0.5 });
  const night = engine.attack({ attacker, defender, moveKey: "shadow-ball", rng: () => 0.5, night: true });
  assert.ok(night.damage > day.damage);
});

test("battle-engine：Ditto 用目标种族选招", () => {
  const move = engine.chooseMove(
    { uid: "d", id: 132, level: 100 },
    { uid: "p", id: 25, level: 100 },
    { side: "player", rng: () => 0.5 },
  );
  assert.ok(data.pokemon[25].learnAll.some(([, key]) => key === move.moveKey));
  assert.notEqual(move.moveKey, "transform");
});

test("battle-engine：状态招 30% 概率", () => {
  const statusMove = engine.chooseMove(
    { uid: "v", id: 3, level: 100 },
    { uid: "p", id: 25, level: 100 },
    { side: "player", rng: () => 0.29 },
  );
  assert.equal(statusMove.kind, "status");
});

test("battle-engine：按对局选上场，不按队伍顺序", () => {
  const active = engine.chooseActive(
    [{ uid: "fire", id: 4, level: 100 }, { uid: "grass", id: 1, level: 100 }, { uid: "water", id: 7, level: 100 }],
    { uid: "e", id: 6, level: 100 },
  );
  assert.equal(active.uid, "water");
});
