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
