const test = require("node:test");
const assert = require("node:assert/strict");

const taste = require("../.agents/skills/pokecatch-growth-plan/scripts/taste-model.cjs");
const tasteCli = require("../.agents/skills/pokecatch-growth-plan/scripts/taste.cjs");

const TRAINER = { since: 1794823959514, id: "52236" };
const UID = "mx8uh158unto2l";

test("taste draw sequence is stable and matches the saved Kyogre", () => {
  const rows = taste.drawSequence({
    trainer: TRAINER,
    uid: UID,
    td: 0,
    previous: null,
    count: 7,
  });
  assert.deepEqual(
    rows.map(({ td, liked, disliked }) => [td, liked, disliked]),
    [
      [0, "spe", "def"],
      [1, "spe", "spa"],
      [2, "spa", "spd"],
      [3, "atk", "spa"],
      [4, "atk", "spd"],
      [5, "spa", "spe"],
      [6, "spe", "atk"],
    ],
  );
  assert.ok(Math.abs(rows[0].taste.up.spe - taste.BASE_LIKE) < 1e-9);
});

test("taste plan separates perfect draw from only-disliked draw", () => {
  const plan = taste.planTaste({
    trainer: TRAINER,
    mon: {
      uid: UID,
      td: 4,
      taste: { h: "spa", up: { atk: 9.0377 } },
    },
    target: { liked: "spa", disliked: "atk" },
  });
  assert.equal(plan.firstPerfect.td, 66);
  assert.equal(plan.firstPerfect.ordinal, 63);
  assert.equal(plan.firstOnlyDisliked.td, 6);
  assert.equal(plan.firstOnlyDisliked.ordinal, 3);
  assert.equal(plan.firstOnlyDisliked.liked, "spe");
  assert.equal(plan.firstOnlyLiked.td, 5);
  assert.equal(plan.practical.reached, true);
  assert.equal(plan.practical.feedCount, 20);
  assert.equal(plan.practical.finalTaste.h, "atk");
  assert.equal(plan.practical.finalTaste.up.spa, 20);
});

test("taste pair parser accepts Chinese, English and signed forms", () => {
  assert.deepEqual(taste.parsePair("特攻,物攻"), { liked: "spa", disliked: "atk" });
  assert.deepEqual(taste.parsePair("+spa,-atk"), { liked: "spa", disliked: "atk" });
  assert.deepEqual(taste.parsePair("速度，物防"), { liked: "spe", disliked: "def" });
  assert.throws(() => taste.parsePair("特攻,特攻"), /不能是同一个属性/);
});

test("feeding a desired flavor shifts the liked stat and keeps the disliked stat", () => {
  const result = taste.feedToStat(
    { h: "atk", up: { spe: 9.03770043814459 }, sw: {}, n: 0 },
    "spa",
    20,
  );
  assert.equal(result.reached, true);
  assert.equal(result.count, 20);
  assert.equal(result.taste.h, "atk");
  assert.equal(result.taste.up.spa, 20);
  assert.equal(taste.tasteLabel(result.taste), "喜欢特攻 +20.0% / 讨厌物攻");
});

test("taste reports carry Chinese labels instead of raw stat keys", () => {
  assert.equal(taste.STAT_NAMES.spd, "特防");
  assert.equal(taste.STAT_NAMES.spe, "速度");
  assert.equal(taste.FLAVOR_NAMES.dry, "涩味");
  assert.equal(taste.FLAVORS.spa, "dry");

  const mon = {
    id: 382,
    uid: UID,
    level: 100,
    rank: 1,
    source: "PC",
    td: 4,
    taste: { h: "spa", up: { atk: 9.0377 } },
  };
  const { result } = tasteCli.renderMon(
    { trainer: TRAINER },
    {
      tasteSource: "https://wddvictor.github.io/pokecatch-scorer",
      tastePairs: { "382": ["spa", "atk"] },
    },
    mon,
    {},
  );
  assert.equal(result.currentLabel, "喜欢物攻 +9.0% / 讨厌特攻");

  const target = result.targets[0];
  assert.equal(result.tasteSource, "https://wddvictor.github.io/pokecatch-scorer");
  assert.equal(target.label, "评分站推荐");
  assert.equal(target.targetLabel, "+特攻 / −物攻");
  assert.equal(target.nextDraws[0].likedLabel, "物攻");
  assert.equal(target.nextDraws[0].dislikedLabel, "特防");
  assert.equal(target.practical.feedFlavorLabel, "涩味");
  assert.equal(target.practical.final, "喜欢特攻 +20.0% / 讨厌物攻");
});
