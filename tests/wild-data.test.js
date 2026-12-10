const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../dex-wild-data.js");
const habitat = require("../dex-habitat-data.js");

test("wild data：天气、条件规则、形态与章节数据", () => {
  assert.equal(data.weather.SLOT_MS, 3600000);
  assert.equal(data.weather.TYPES.rain.encounters.water, 1.6);
  assert.equal(data.weather.TYPES.storm.encounters.electric, 1.8);
  assert.equal(data.conditionalWild.RULES.length, 15);
  assert.ok(data.forms.some((form) => form.id === 35101));
  assert.ok(data.forms.some((form) => form.id === 58502 && form.season === "autumn"));
  assert.ok(data.types[590].length > 0);
  assert.ok(data.chapters[76]);
  assert.ok(data.chapters[76].steps.some((step) => step.name === "Route 10"));
});

test("wild data：形态基础映射与进化", () => {
  const data = require("../dex-wild-data.js");
  assert.equal(data.formBase[58502], 585);
  assert.deepEqual(data.formEvolutions[58502], [{ to: 58602, level: 34 }]);
  assert.equal(data.formNames[58502].season, "autumn");
});

test("v0.6.22 data includes Kalos chapters, forms and habitat weights", () => {
  assert.deepEqual(data.regions.find((region) => region.key === "kalos").dex, [650, 721]);
  assert.equal(data.chapters.filter((chapter) => chapter.reg === "kalos").length, 18);
  assert.deepEqual(data.formEvolutions[66901], [{ to: 67001, level: 19 }]);
  assert.equal(data.unown.ids[0], 201);
  assert.equal(data.unown.ids.at(-1), 20127);
  assert.equal(habitat.habitatsByKey["Route 4|xy:kalos-route-4-area"].base[66901], 11.1);
  assert.equal(habitat.habitatsByKey["Route 1|bw:unova-route-1-area"].day[550], 0);
  assert.equal(habitat.habitatsByKey["Route 2|xy:kalos-route-2-area"].day[650], 2.4);
  assert.equal(habitat.habitatsByKey["Forêt de Neuvartault|xy:santalune-forest-area"].sun[653], 1.8);
  assert.equal(habitat.habitatsByKey["Route 3|xy:kalos-route-3-area"].rain[656], 3.2);
  assert.equal(data.tierIndex[125], 2);
  assert.equal(data.tierIndex[226], 2);
});

test("v0.6.22 data exposes separate item weights and berry effects", () => {
  assert.deepEqual(data.horde, { REGION: "kalos", CHANCE: 0.025, SIZE: 5, LEVELS: [2, 4], HP: 0.8, RIPOSTE: 0.5, ONLY: [703] });
  assert.equal(data.buffBerries["pomeg-berry"].mult, 2);
  assert.equal(data.buffBerries["enigma-berry"].mult, 3);
  assert.equal(data.buffBerries["cheri-berry"].only, "common");
  assert.equal(data.buffBerries["bluk-berry"].tier, "uncommon");
  assert.equal(data.berryBadges["bluk-berry"], 3);
  assert.equal(new Map(data.itemTable).get("money"), 25.75);
  assert.equal(new Map(data.itemTable).has("razz-berry"), false);
});
