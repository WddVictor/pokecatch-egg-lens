const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");

test("battle-data：基础、形态、招式与配置完整", () => {
  assert.deepEqual(data.pokemon[3].types, ["grass", "poison"]);
  assert.ok(data.pokemon[3].learnAll.length > 10);
  assert.ok(data.pokemon[25].learnAll.some(([, move]) => move));
  assert.equal(data.pokemon[38601].base, 386);
  assert.equal(data.pokemon[38601].stats.atk, 180);
  assert.equal(data.pokemon[38601].single, true);
  assert.ok(data.moves.judgment);
  assert.ok(data.moves["judgment-fire"]);
  assert.equal(data.typeChart.fire.grass, 2);
  assert.equal(data.config.rankStat, 1.15);
  assert.deepEqual(data.config.teamApart[0], [643, [646, 64602]]);
  assert.equal(data.config.tastes.CAP, 0.2);
  assert.equal(data.candyRun.TEAM, 6);
  assert.ok(Array.isArray(data.blocBoss.BOSSES));
  assert.ok(data.blocBoss.STEPS.length >= 5);
});
