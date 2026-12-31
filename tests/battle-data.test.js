const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const data = require("../battle-data.js");

test("battle extractor applies runtime learnset rules to a synthetic client", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pokecatch-battle-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const client = join(dir, "app.js");
  const language = join(dir, "lang.js");
  writeFileSync(client, `
    out.POKEDEX=[{id:901,name:"Fixture",types:["normal"],stats:{atk:10,spa:10},
      learn:[[1,"tap"],[2,"display-only"],[2,"guard"],[3,"retime"],[20,"skip"],[25,"locked"]]}];
    out.FORMS=function(){const mega={}, own={}, forms=[{id:90101,base:901,mega:true}];return forms;}();
    out.KALOS={forms:[],megas:[]};
    out.EVOLUTIONS={};
    out.SPECIALS=function(){const list=[];return list;}();
    out.HABITATS={};
    out.MOVES={tap:{type:"normal",power:30,cat:"phys"},retime:{type:"ice",power:90,cat:"phys"},
      coverage:{type:"fighting",power:90,cat:"phys"},locked:{type:"ghost",power:90,cat:"phys"},
      "display-only":{power:0},guard:{power:0},skip:{power:0}};
    out.TYPE_CHART={};
    out.STATUS=function(){const effects={guard:["guard",100],skip:["sleep",100]};return {MOVES:effects};}();
    out.STORY={REGIONS:[],CHAPTERS:[]};
    out.CONFIG={SPIKY_PICHU:0,FLIP_EVOLUTIONS:{},SHINY_DEX:{},ONLINE_TRADE:{QUEST:[]},CANDY_RUN:{},BLOC_BOSS:{},
      CELLS:{},MEGA_RAID:{},ELITE:{TIERS:[],REWARDS:{},HURT:{},RESIST:{},OVER:{},BASE:{},HP:{},POWER:{},
      LEGENDS:[],ITEMS:{},LEAGUE:{},CHROMA:{}},LEGEND_ZONE:{RAGE:1,BURST:1,COUNTER:1,HP:1,POWER:1},
      TASTES:{MAX:1},TEAM_APART:[],ACC_CURVE:[0,100,100],MULTI_HIT:{},MULTI_HIT_ODDS:[],MOVE_BLACKLIST:["locked"],
      MOVE_POWER_OVERRIDES:{},SIGNATURE_POWER:{},MOVE_LEVELS:[[1000,1]],MOVE_STEP:[4,4],MOVE_RECHARGE:[],
      RANK_STAT:1,RANK_MAX:5,MAX_LEVEL:100,ENEMY_HP_PER_ALLY:1,SHINY_STAT_BONUS:1,HP_LEVEL_SCALE:1,
      HP_LEVEL_MAX:1,HP_BOOST:1,MOVE_FLOOR_FROM:1000,MOVE_GAP_MAX:99};
    (function(){const engine=registry.CONFIG, dex={};for(const mon of registry.POKEDEX)dex[mon.id]=mon;
      const additions={};for(const [id,extra] of Object.entries(additions))dex[id]&&(dex[id].learn=[...dex[id].learn,...extra]);
      const protectedMoves={}, previous=new Set([]), omitted={901:["skip"]},
        levels={901:{retime:22,coverage:12}};
      const learn=mon=>{
        const rows=mon.learn.filter(row=>!omitted[mon.id]?.includes(row[1]));
        for(const row of rows) if(users[row[1]].size>1&&!protectedMoves[mon.id]?.includes(row[1])) rows.pop();
        const from=previous.has(mon.id)&&parents[mon.id]&&dex[parents[mon.id].from]?.learnAll;
        for(const [key,level] of Object.entries(levels[mon.id]||levels[mon.mega?registry.FORMS?.baseOf?.(mon.id):0]||{})) {}
        return rows;
      };
      for(const mon of registry.POKEDEX) Object.defineProperty(mon,"learnAll",{get:()=>learn(mon)});
      out.Game={DEX:dex};
    })();
    (function(){const game=()=>out.Game,door=key=>({cond:{kind:"door",key:key}}),zones=[{id:1}],roam=[{roam:!0}],mega=[{mega:!0}],adjust={1:[[1]]},chroma={1:[1]};
      out.LegendZones={ZONES:zones,ROAM_ZONES:roam,MEGA_ZONES:mega,ELITE_ADJ:adjust,ELITE_CHROMA:chroma};})();
    out.MegaRaid=function(){const first=1,bosses=[1],weekday=2,format=new Intl.DateTimeFormat("en-CA",{timeZone:"UTC"}),
      start=Date.parse("2026-01-01");return {BOSSES:bosses};}();
    out.Noel=function(){};
  `);
  writeFileSync(language, '(window.I18N_DATA=window.I18N_DATA||{})["zh-Hans"]={};(window.I18N=window.I18N||{})["zh-Hans"]={};');
  const script = execFileSync(process.execPath, ["--expose-internals", require.resolve("../dev/extract-battle-data.cjs"),
    client, language], { encoding: "utf8" });
  const module = { exports: {} };
  runInNewContext(script, { module });
  const { pokemon } = JSON.parse(JSON.stringify(module.exports));
  assert.equal(module.exports.config.arceus, undefined);
  assert.deepEqual(pokemon[901].learnAll, [
    [1, "tap", 901], [2, "display-only", 901], [5, "guard", 901], [12, "coverage", 901],
    [22, "retime", 901], [25, "locked", 901],
  ]);
  assert.ok(pokemon[901].learn.some(([, key]) => key === "skip"));
  assert.deepEqual(pokemon[90101].learnAll.filter(([, key]) => ["coverage", "retime"].includes(key)),
    [[9, "retime", 90101], [12, "coverage", 90101]]);

  const oldClient = readFileSync(client, "utf8");
  writeFileSync(client, oldClient.replace(
    'CELLS:{},MEGA_RAID:',
    'BASE_STATS:{901:{atk:80},90101:{spa:70},999:{atk:500}},' +
      'MOVE_DATA:{tap:{power:90,cat:"spec"},missing:{power:200}},' +
      'ARCEUS_FORM_STAT:.01,ARCEUS_ALL_STAT:.2,CELLS:{},MEGA_RAID:',
  ));
  const updated = execFileSync(process.execPath, ["--expose-internals",
    require.resolve("../dev/extract-battle-data.cjs"), client, language], { encoding: "utf8" });
  const updatedModule = { exports: {} };
  runInNewContext(updated, { module: updatedModule });
  const result = JSON.parse(JSON.stringify(updatedModule.exports));
  assert.deepEqual(result.pokemon[901].stats, { atk: 80, spa: 10 });
  assert.deepEqual(result.pokemon[90101].stats, { atk: 10, spa: 70 });
  assert.equal(result.moves.tap.power, 90);
  assert.equal(result.moves.tap.cat, "spec");
  assert.equal(result.moves.missing, undefined);
  assert.deepEqual(result.config.arceus, { formStat: 0.01, allStat: 0.2 });
});

test("battle-data matches runtime stat and move overrides", { skip: !existsSync("dev/local/pokecatch-app.js") }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync("dev/local/pokecatch-app.js", "utf8");
  const save = { v: 2, trainer: { id: "battle-fixture", tag: "1234", since: 1700000000000 }, mons: [] };
  const client = loadEngine(source, { mode: "legend", save, asOf: Date.parse("2026-12-16T12:00:00+08:00") },
    { accelerate: false }).game;
  for (const id of [184, 289, 308, 660]) {
    assert.deepEqual(data.pokemon[id].stats, JSON.parse(JSON.stringify(client.Game.DEX[id].stats)), `stats for ${id}`);
    assert.deepEqual(data.pokemon[id].learnAll, JSON.parse(JSON.stringify(client.Game.DEX[id].learnAll)), `learnset for ${id}`);
  }
  assert.deepEqual(data.moves.geomancy, JSON.parse(JSON.stringify(client.MOVES.geomancy)));
  assert.equal(require("../battle-model.js").create(data).movePower("geomancy"), client.Game.movePower("geomancy"));
  assert.deepEqual(data.config.arceus, { formStat: client.CONFIG.ARCEUS_FORM_STAT, allStat: client.CONFIG.ARCEUS_ALL_STAT });
});

test("battle-data uses the pinned client's learnset exceptions and levels", () => {
  const expected = {
    99: { "hammer-arm": 52, crabhammer: 62 },
    110: { "heat-wave": 55 },
    389: { "leaf-storm": 70, "wood-hammer": 75 },
    468: { "aura-sphere": 40, "air-slash": 50 },
    475: { "psycho-cut": 42, "brick-break": 46, "leaf-blade": 50, "zen-headbutt": 54, "future-sight": 58 },
    491: { "dark-void": 28, hypnosis: undefined },
    503: { megahorn: 75 },
    579: { "future-sight": 60, "hammer-arm": 68 },
    74751: { "leaf-blade": 50, "brick-break": 70, "zen-headbutt": 74 },
  };
  for (const [id, moves] of Object.entries(expected)) {
    const levels = new Map(data.pokemon[id].learnAll.map(([level, key]) => [key, level]));
    for (const [move, level] of Object.entries(moves)) {
      assert.equal(levels.get(move), level, `species ${id} learns ${move}`);
    }
  }
  assert.deepEqual(data.pokemon[475].learnAll.find(([, key]) => key === "future-sight"), [58, "future-sight", 281]);
});

test("activity move selection uses Togekiss's Aura Sphere starting at level 40", () => {
  const battle = require("../battle-model.js").create(data);
  const targetTypes = ["rock", "steel"];
  assert.notEqual(battle.bestMoveAgainst({ id: 468, level: 39 }, targetTypes).key, "aura-sphere");
  assert.equal(battle.bestMoveAgainst({ id: 468, level: 40 }, targetTypes).key, "aura-sphere");
});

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

test("battle-data: the pinned v0.6.401 inputs provide Kalos forms and Mega learnsets", () => {
  assert.equal(data.generated.sha256.client, "95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336");
  assert.equal(data.generated.sha256.language, "53326db6c1c8692ebfd75052842c6582ad740bf907d260881d916790d0dc24bb");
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

test("battle-data：形态招式继承与客户端一致", () => {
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
  assert.deepEqual(data.legendZones.ELITE.CHROMA_CONFIG, { ON: true, CATCH: 0.01, STAT: 0.15 });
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
    [3.004, 0.898],
    [2.481, 1.205],
    [2.269, 1.536],
    [2.03, 1.742],
    [1.804, 2.035],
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
