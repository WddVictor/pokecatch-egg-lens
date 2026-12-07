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

test("battle-data：战斗引擎常量、状态与夜间/赌场数据", () => {
  assert.equal(data.config.critChance, 1 / 24);
  assert.equal(data.config.critMult, 1.5);
  assert.equal(data.config.levelGap, 1.06);
  assert.equal(data.config.enemyDamage.trainer, 0.9);
  assert.equal(data.config.fullParaChance, 0.25);
  assert.equal(data.config.thawChance, 0.2);
  assert.equal(data.config.confusionSelfHit, 0.33);
  assert.equal(data.config.statusMoveChance, 0.3);
  assert.equal(data.config.maxRounds, 200);
  assert.equal(data.config.stallRounds, 8);
  assert.deepEqual(data.config.statusResist.ON, ["sleep", "freeze", "paralysis"]);
  assert.equal(data.config.statusFx.DOT_TURNS, 5);
  assert.deepEqual(data.statusMeta.caps, { status: 75, damaging: 30, signature: 75 });
  assert.ok(data.statusMeta.signature.includes("inferno"));
  assert.deepEqual(data.statusMeta.immunities.burn, ["fire"]);
  assert.deepEqual(data.nightDamage, { ghost: 1.1, dark: 1.1 });
  assert.equal(data.config.coinsTrainerChance, 0);
  assert.ok(data.casinos.some((row) => row.regions.includes("unova") && row.after === "Volt"));
});
