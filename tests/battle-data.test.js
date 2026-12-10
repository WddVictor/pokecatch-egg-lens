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
  assert.deepEqual(data.config.teamApart, [[643, [64602]], [644, [64601]]]);
  assert.equal(data.config.tastes.CAP, 0.2);
  assert.equal(data.candyRun.TEAM, 6);
  assert.ok(Array.isArray(data.blocBoss.BOSSES));
  assert.ok(data.blocBoss.STEPS.length >= 5);
});

test("battle-data: the pinned v0.6.22 inputs provide Kalos forms and Mega learnsets", () => {
  assert.equal(data.generated.sha256.client, "4a1547283bb3a58ef66b3deec431658b12ce1e7b1dd2898da535ad437b848f29");
  assert.equal(data.generated.sha256.language, "7e87a6c308df1009d7fb4cd13e0515f14571d7c76e80cc37958a653472811d98");
  assert.equal(data.pokemon[658].name, "甲贺忍蛙");
  assert.equal(data.pokemon[721].id, 721);
  assert.deepEqual(data.pokemon[68101].types, ["steel", "ghost"]);
  assert.ok(data.evolutions[680].some(({ to }) => to === 68101));
  assert.equal(Object.values(data.forms).filter(({ mega }) => mega).length, 50);
  assert.equal(data.forms[70061].base, 6);
  assert.equal(data.forms[70061].region, "kalos");
  assert.equal(data.pokemon[70061].name, "超级喷火龙X");
  assert.equal(data.pokemon[70061].stats.atk, 130);
  assert.ok(data.pokemon[70061].learnAll.some(([, move]) => move === "dragon-rush"));
  assert.ok(data.pokemon[70061].learnAll.some(([, , source]) => source === 4 || source === 5));
  assert.deepEqual(
    data.pokemon[55501].learn.map(([, move]) => move),
    ["confusion", "incinerate", "work-up", "flame-burst", "psybeam", "extrasensory",
      "uproar", "flamethrower", "psychic", "fire-blast", "focus-blast"],
  );
});
