const { test } = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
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

test("Candy fairy pool uses the exact base-species list at the Kalos cap", () => {
  assert.deepEqual(battle.candyPool("fairy", 649), [36, 40, 122, 184, 210, 282, 303, 468, 547]);
  assert.deepEqual(battle.candyPool("fairy", 721), [
    36, 40, 122, 184, 210, 282, 303, 468, 547, 671, 683, 685, 700, 702, 703, 707,
  ]);
});

test("owned shiny bonus counts regional dex steps, matching forms and excluding quest species", () => {
  const partialKalos = Object.fromEntries([650, 651, 652, 653, 654, 655, 66601, 716].map((id) => [id, { shiny: 1 }]));
  const regionalBonus = battle.ownedShinyBonus(partialKalos);
  assert.equal(regionalBonus({ id: 70061 }), 0.02);
  assert.equal(regionalBonus({ id: 658 }), 0.02);
  assert.equal(regionalBonus({ id: 6 }), 0);
  assert.equal(battle.ownedShinyBonus({ ...partialKalos, 666: { shiny: 1 } })({ id: 658 }), 0.02);

  const partialUnova = Object.fromEntries([495, 496, 497, 498, 499, 500, 501, 502, 503, 504, 610, 611, 612, 636, 637].map((id) => [id, { shiny: 1 }]));
  assert.equal(battle.ownedShinyBonus(partialUnova)({ id: 495 }), 0);
});

test("daily stats can use zero or a regional shiny bonus while run copies retain the flat bonus", () => {
  const mon = { id: 70061, level: 100, shiny: true };
  const base = battle.statsOf({ ...mon, shiny: false });
  assert.deepEqual(battle.statsOf(mon, 0), base);
  assert.equal(battle.statsOf(mon, 0.02).atk, Math.floor(base.atk * 1.02));
  assert.equal(battle.statsOf(mon).atk, Math.floor(base.atk * 1.1));
  assert.equal(battle.maxHp(mon, 0), battle.maxHp({ ...mon, shiny: false }));
});

test("bestMoveAgainst：ban 掉最强招式后选择下一招", () => {
  const normal = battle.bestMoveAgainst({ id: 25, level: 50 }, ["water"]);
  const banned = battle.bestMoveAgainst({ id: 25, level: 50, ban: [normal.key] }, ["water"]);
  assert.notEqual(banned.key, normal.key);
});

test("Candy full-health move estimates use the client HP power table while Bloc keeps base power", () => {
  const data = require("../battle-data.js");
  const entry = { id: 1, types: ["normal"], stats: { atk: 100, spa: 100 },
    learnAll: [[1, "flail"], [1, "tackle"]] };
  const fixture = { ...data, pokemon: { 1: entry },
    config: { ...data.config, powerHp: { flail: { low: [[1, 200], [48, 20]] } } },
    moves: { ...data.moves, tackle: { type: "normal", cat: "phys", power: 30 } } };
  const model = require("../battle-model.js").create(fixture);
  const mon = { id: 1, level: 100 };
  const stats = { atk: 100, spa: 100, def: 100, spd: 100 };
  assert.equal(model.bestMoveAgainst(mon, ["normal"]).key, "flail");
  assert.equal(model.bestMoveAgainst(mon, ["normal"], { candy: true, stats, targetStats: stats }).key, "tackle");
  const old = require("../battle-model.js").create({ ...fixture, config: { ...fixture.config, powerHp: undefined } });
  assert.equal(old.bestMoveAgainst(mon, ["normal"], { candy: true, stats, targetStats: stats }).key, "flail");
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

test("Bloc plans reuse stage stats and preserve damage, loot, and KO timing", () => {
  const data = require("../battle-data.js");
  let stageReads = 0;
  const blocBoss = { ...data.blocBoss, get BST() { stageReads++; return data.blocBoss.BST; } };
  const model = require("../battle-model.js").create({ ...data, blocBoss });
  const team = [25, 6, 9, 65, 68, 94, 143, 149, 3, 12].map((id, index) => ({
    id, uid: "pick-" + index, level: 100, rank: index % 3, shiny: index % 2 === 0,
  }));
  const first = model.blocBossPlan(team, 143, "all", "2026-12-07", () => 0.02);
  const second = model.blocBossPlan(team, 143, "all", "2026-12-08", () => 0.02);
  assert.deepEqual(first, {
    step: 7, pct: 0.6805709023941068, dmg: 427987, got: 12, rb: 3, allKo: false, dur: 150,
    items: { "taste-bitter": 3, "taste-sweet": 3, "mystery-candy": 3, "taste-spicy": 2, "taste-sour": 2, "taste-dry": 2 },
  });
  assert.deepEqual(second, { ...first, pct: 0.9273480662983425, dmg: 419947 });
  assert.equal(stageReads, 8);
  assert.deepEqual(model.blocBossPlan([{ uid: "weak", id: 10, level: 5 }], 143, "all", "2026-12-07"), {
    step: 0, pct: 0.9996888888888888, dmg: 14, got: 0, rb: 0, allKo: true, dur: 5, items: {},
  });
});

test("Bloc preserves the timing and seed of a lineup with an empty slot", () => {
  const team = new Array(2);
  team[1] = { uid: "weak", id: 10, level: 5 };
  assert.deepEqual(battle.blocBossPlan(team, 143, "all", "2026-12-07"), {
    step: 0, pct: 0.9998222222222222, dmg: 8, got: 0, rb: 0, allKo: true, dur: 5, items: {},
  });
});

test("Arceus stat bonuses apply to owned candy copies and Bloc plans",
  { skip: !existsSync("dev/local/pokecatch-app.js") }, async () => {
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const team = [
      { uid: "fixture-a", id: 493, level: 100, rank: 5, shiny: true },
      { uid: "fixture-b", id: 49301, level: 100, rank: 5 },
      { uid: "fixture-c", id: 49302, level: 100, rank: 4 },
    ];
    const save = { v: 2, trainer: { id: "battle-fixture", tag: "1234", since: 1700000000000 }, mons: team };
    const client = loadEngine(readFileSync("dev/local/pokecatch-app.js", "utf8"),
      { mode: "legend", save, asOf: Date.parse("2026-12-16T12:00:00+08:00") },
      { accelerate: false }).game;
    const bonusOf = mon => client.Game.godStat(mon);
    const copy = { ...team[0], uid: "c:fixture-a", src: "fixture-a" };
    for (const mon of [team[0], copy, { ...team[0], foe: true }]) {
      const stats = battle.statsOf(mon, 0, { arceusBonus: bonusOf(mon) });
      const native = client.Game.statsOf(mon, true);
      assert.deepEqual(stats, JSON.parse(JSON.stringify(native)));
      assert.equal(battle.maxHp(mon, 0, { arceusBonus: bonusOf(mon) }), client.Game.cardStats(mon).hp);
    }
    const seed = "arceus-test";
    let nativeSeed = 2166136261;
    for (const char of seed) nativeSeed = Math.imul(nativeSeed ^ char.charCodeAt(0), 16777619);
    const native = client.BlocBoss.plan(team, { day: "2026-12-07", boss: 143, taste: "all" }, nativeSeed >>> 0);
    const result = battle.blocBossPlan(team, 143, "all", "2026-12-07", () => 0, seed, bonusOf);
    const { step, pct, dmg, got, rb, allKo, dur, items } = native;
    assert.deepEqual(result, JSON.parse(JSON.stringify({ step, pct, dmg, got, rb, allKo, dur, items })));
  });

test("owned Arceus bonus counts distinct rank-five forms across the full roster",
  { skip: !existsSync("dev/local/pokecatch-app.js") }, async () => {
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const mons = [
      { uid: "base", id: 493, level: 100, rank: 5 },
      { uid: "duplicate", id: 493, level: 100, rank: 5 },
      { uid: "fire", id: 49301, level: 100, rank: 4 },
    ];
    const save = { v: 2, trainer: { id: "battle-fixture", tag: "1234", since: 1700000000000 },
      mons, pension: { mons: [{ mon: { uid: "water", id: 49302, level: 100, rank: 5 } }], eggs: [] },
      under: { slots: [{ mons: [{ uid: "grass", id: 49303, level: 100, rank: 5 },
        { uid: "lent", id: 49304, level: 100, rank: 5, lent: true }] }] } };
    const client = loadEngine(readFileSync("dev/local/pokecatch-app.js", "utf8"),
      { mode: "legend", save, asOf: Date.parse("2026-12-16T12:00:00+08:00") },
      { accelerate: false }).game;
    const bonusOf = battle.ownedArceusBonus(save);
    for (const member of [mons[0], { ...mons[0], uid: "c:base", src: "base" },
      { ...mons[0], uid: undefined, src: "base" },
      { ...mons[0], uid: "foreign" }, { ...mons[0], foe: true }, mons[2]]) {
      assert.equal(bonusOf(member), client.Game.godStat(member));
    }
    assert.equal(bonusOf(mons[0]), 0.03);
    assert.equal(battle.ownedArceusBonus(save, [{ ...mons[2], rank: 5 }])(mons[0]), 0.04);
    const allForms = [493, ...Array.from({ length: 17 }, (_, index) => 49301 + index)].map((id, index) =>
      ({ uid: `form-${index}`, id, level: 100, rank: 5 }));
    assert.equal(battle.ownedArceusBonus({ mons: allForms })(allForms[0]), 0.2);
    const oldData = require("../battle-data.js");
    const old = require("../battle-model.js").create({ ...oldData, config: { ...oldData.config, arceus: undefined } });
    assert.equal(old.ownedArceusBonus({ mons: allForms })(allForms[0]), 0);
  });
