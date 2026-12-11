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

test("battle-data: the pinned v0.6.221 inputs provide Kalos forms and Mega learnsets", () => {
  assert.equal(data.generated.sha256.client, "457e979a36158231b11a44e5928d0ef8dce6d11eba7be6ec9b23ba75c7d8d3d4");
  assert.equal(data.generated.sha256.language, "cf9571d9763c118d1c068223b6352d6a3e8828a854cacf433881bc3e2bbcabfd");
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

test("battle-data：区域传说与精英阶常量完整", () => {
  const zones = data.legendZones?.ZONES || [];
  const hooh = zones.find((zone) => zone.id === 250);
  assert.ok(hooh, "应包含凤王区域");
  assert.equal(hooh.region, "johto");
  assert.equal(data.legendZones.ELITE.LEGENDS, 1);
  assert.deepEqual(data.legendZones.ELITE.TIERS, [1, 2, 3, 4, 5]);
  assert.deepEqual(data.legendZones.ELITE.HURT, { 1: 44, 2: 48, 3: 52, 4: 56, 5: 60 });
  assert.deepEqual(data.legendZones.ELITE.ADJ[250], [
    [1.02, 1.43],
    [1.02, 1.43],
    [1.02, 1.43],
    [1.02, 1.43],
    [1.02, 1.43],
  ]);
  assert.equal(data.legendZone.RAGE, 8);
  assert.ok(zones.some((zone) => zone.id === 382 && zone.region === "hoenn"));
});

test("battle-data：保留客户端的精英专属道具映射和游走区域", () => {
  assert.deepEqual(data.legendZones.ELITE.ITEMS, {
    "griseous-orb": [487, 1],
    "prison-bottle": [720, 1],
    "burn-drive": [649, 1],
    "douse-drive": [649, 2],
    "shock-drive": [649, 3],
    "chill-drive": [649, 4],
  });
  assert.deepEqual(data.legendZones.ROAM_ZONES.map((zone) => zone.id), [243, 244, 245, 380, 381, 481, 641, 642]);
  assert.ok(data.legendZones.ROAM_ZONES.every((zone) => zone.roam === true));
});
