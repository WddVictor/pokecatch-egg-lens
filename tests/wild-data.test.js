const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../dex-wild-data.js");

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
