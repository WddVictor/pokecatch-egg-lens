const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../quest-data.js");

const IDS = [
  "rotom-tv", "rotom-fan", "rotom-wash", "rotom-mow", "rotom-frost", "rotom-heat",
  "spiritomb", "axew-nest", "red-gyarados", "marowak-ghost", "egg:636", "egg:490",
];

test("quest-data：12 个白名单条目，普通 static 不出现", () => {
  assert.equal(data.version, 1);
  assert.equal(data.quests.length, 12);
  assert.deepEqual(new Set(data.quests.map((q) => q.id)), new Set(IDS));
  for (const quest of data.quests) {
    assert.ok(quest.card, quest.id);
    assert.ok(quest.species.length, quest.id);
    assert.ok(quest.gift, quest.id);
  }
  for (const id of [143, 185, 101]) {
    assert.ok(!data.quests.some((q) => q.species.includes(id)));
  }
});

test("quest-data：形态、嘎啦嘎啦、红暴、任务蛋字段", () => {
  const byId = new Map(data.quests.map((q) => [q.id, q]));
  const forms = data.quests.filter((q) => q.card === "rotom-forms");
  assert.equal(forms.length, 5);
  for (const form of forms) {
    assert.equal(form.chance, 0.25);
    assert.deepEqual(form.requires.dex, [479]);
  }
  const marowak = byId.get("marowak-ghost");
  assert.equal(marowak.spirit, true);
  assert.equal(marowak.requires.gift, "silph-scope");
  assert.equal(marowak.reward.key, "cubone-fuji");
  assert.deepEqual(marowak.reward.choices, [104]);
  assert.equal(byId.get("red-gyarados").weather, "storm");
  const manaphy = byId.get("egg:490");
  assert.equal(manaphy.requires.eggs, 20);
  assert.deepEqual(manaphy.locations.map((l) => l.chapter), [58, 59, 65]);
  const larvesta = byId.get("egg:636");
  assert.deepEqual(larvesta.skies, ["sun"]);
  assert.equal(larvesta.requires.eggs, undefined);
});
