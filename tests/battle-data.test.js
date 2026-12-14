const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");

test("battle-data：精英联盟成员、完成判定与阶级常量完整", () => {
  const regions = data.league?.regions || {};
  assert.deepEqual(Object.keys(regions).sort(), ["hoenn", "johto", "kalos", "kanto", "sinnoh", "unova"]);
  assert.equal(regions.unova.members.length, 6);
  const kanto = regions.kanto;
  assert.equal(kanto.lastChapter, 13);
  assert.equal(kanto.championBadge, "Maître");
  assert.equal(kanto.championLeader, "Blue");
  assert.deepEqual(kanto.members.map(({ leader }) => leader), ["Olga", "Aldo", "Agatha", "Peter", "Blue"]);
  assert.deepEqual(kanto.members.map(({ champion }) => champion), [false, false, false, false, true]);
  assert.deepEqual(kanto.members[0].team, [87, 91, 73, 80, 124, 131]);
  assert.deepEqual(data.legendZones.ELITE.LEAGUE.POWER, { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 });
  assert.deepEqual(data.legendZones.ELITE.LEAGUE.FRAMES, [5]);
});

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

test("battle-data: the pinned v0.6.233 inputs provide Kalos forms and Mega learnsets", () => {
  assert.equal(data.generated.sha256.client, "b2c3cb2405f4a3fe460ae417908061c1e770ca2077fdbe1ad1e17d421d6a4356");
  assert.equal(data.generated.sha256.language, "595c3dbd0263abf64a445d130742919fdab97253da83e6cfee84240d04ec4c53");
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
