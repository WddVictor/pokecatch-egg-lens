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

test("提取器支持重命名的章节别名、训练者池和分地区遭遇表", (t) => {
  const { execFileSync } = require("node:child_process");
  const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
  const { tmpdir } = require("node:os");
  const { join } = require("node:path");
  const { runInNewContext } = require("node:vm");
  const dir = mkdtempSync(join(tmpdir(), "pokecatch-extract-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const app = join(dir, "app.js");
  const lang = join(dir, "lang.js");
  writeFileSync(app, `
    a.POKEDEX=[{id:490,name:"Manaphy",mythical:!0},{id:659,name:"Sapereau"}],
    a.ITEM_NAMES={},
    a.ENCOUNTERS={}, Object.assign(a.ENCOUNTERS,{"xy:test":[[659,2,4,100,"walk"]]}),
    a.HABITATS={};
    const trainerPool=[659].map(id=>({id,min:2,max:4,w:1}));
    const eggReward={p:1,badge:"Maître Sinnoh",eggs:20,text:"Blue egg"};
    a.STORY={CHAPTERS:[{name:"Kalos test",reg:"kalos",steps:[
      {kind:"route",name:"Test route",wild:2,areas:["xy:test"],pool:trainerPool,loot:{"egg:490":eggReward}}
    ]}]};
  `);
  writeFileSync(lang, `
    (window.I18N_DATA=window.I18N_DATA||{})["zh-Hans"]={pokemon:{490:["玛纳霏"]}};
    (window.I18N=window.I18N||{})["zh-Hans"]={"Test route":"测试道路","Blue egg":"蓝色的蛋"};
  `);
  const output = (file) => {
    const module = { exports: {} };
    runInNewContext(execFileSync(process.execPath, ["--expose-internals", require.resolve(file), app, lang], { encoding: "utf8" }), { module });
    return module.exports;
  };
  const sources = output("../dev/extract-dex-sources.cjs");
  assert.equal(sources.wild[0].place, "测试道路");
  assert.equal(sources.wild[0].members[659].base, 1);
  const quests = output("../dev/extract-quests.cjs");
  assert.equal(quests.quests[0].requires.eggs, 20);
  assert.equal(quests.quests[0].text, "蓝色的蛋");
});
