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

test("battle-data: the pinned v0.6.292 inputs provide Kalos forms and Mega learnsets", () => {
  assert.equal(data.generated.sha256.client, "34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919");
  assert.equal(data.generated.sha256.language, "d66374e36884fcbddfdf866ff2110e40456690c71da853dd9e24d7723142594e");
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

test("battle-data：v0.6.292 形态招式继承与客户端一致", () => {
  const family = (baseId) => Object.values(data.pokemon).filter((mon) => mon.base === baseId && !mon.mega);
  const moves = (entry) => entry.learn.map(([, key]) => key);
  const learnAllMoves = (entry) => entry.learnAll.map(([, key]) => key);

  for (const baseId of [669, 670, 671]) {
    const entries = family(baseId);
    assert.ok(entries.length > 1, `应包含 ${baseId} 的形态`);
    for (const entry of entries) {
      assert.deepEqual(moves(entry), moves(entries[0]), `${entry.id} 的学会招式应与基础形态一致`);
      assert.deepEqual(
        [...new Set(learnAllMoves(entry))].sort(),
        [...new Set(learnAllMoves(entries[0]))].sort(),
        `${entry.id} 的 learnAll 招式集合应与基础形态一致`,
      );
    }
  }

  for (const entry of family(669)) {
    assert.ok(moves(entry).includes("giga-drain"), `${entry.id} 应学习 giga-drain`);
    assert.ok(moves(entry).includes("energy-ball"), `${entry.id} 应学习 energy-ball`);
  }
  for (const entry of family(671)) {
    assert.ok(!moves(entry).includes("moonblast"), `${entry.id} 的直接招式不应包含 moonblast`);
    assert.ok(learnAllMoves(entry).includes("moonblast"), `${entry.id} 应从花叶蒂继承 moonblast`);
  }

  const vivillon = family(666);
  assert.ok(vivillon.length > 1);
  for (const entry of vivillon) {
    for (const key of ["tackle", "string-shot", "stun-spore", "protect", "bug-bite", "struggle-bug"]) {
      assert.ok(learnAllMoves(entry).includes(key), `${entry.id} 应继承 ${key}`);
    }
  }
  for (const key of ["growl", "leer", "quick-attack", "aerial-ace"]) {
    assert.ok(learnAllMoves(data.pokemon[52101]).includes(key), `52101 应继承 ${key}`);
  }
  for (const key of ["tackle", "leer", "ember", "work-up"]) {
    assert.ok(learnAllMoves(data.pokemon[66801]).includes(key), `66801 应继承 ${key}`);
  }
});

test("battle-data：Mega 周本、轮换与异色配置完整", () => {
  const mega = data.legendZones.MEGA_ZONES || [];
  assert.deepEqual(
    mega.map(({ id }) => id).sort((left, right) => left - right),
    [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191],
  );
  const mewtwo = mega.find((zone) => zone.id === 71501);
  assert.equal(mewtwo.mega, true);
  assert.equal(mewtwo.base, 150);
  assert.equal(mewtwo.zone, "Caverne Azurée");
  assert.equal(mewtwo.region, "kalos");
  assert.equal(mewtwo.level, 100);
  assert.equal(mewtwo.burst, "psystrike");
  assert.deepEqual(data.legendZones.MEGA_RAID.BOSSES, [71501, 73801, 73821, 77191, 71502, 73841, 73811, 73831]);
  assert.deepEqual(data.legendZones.MEGA_RAID.REWARDS, { 1: "gem", 2: "gem", 3: "frame", 4: "gem", 5: "gem" });
  assert.equal(data.legendZones.MEGA_RAID.ON, true);
  assert.equal(data.legendZones.MEGA_RAID.WEEKDAY, 2);
  assert.equal(data.legendZones.MEGA_RAID.TIME_ZONE, "Europe/Paris");
  assert.equal(data.legendZones.MEGA_RAID.ANCHOR, "2026-12-01");
  assert.deepEqual(data.legendZones.ELITE.CHROMA_CONFIG, { ON: true, CATCH: 0.01 });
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
