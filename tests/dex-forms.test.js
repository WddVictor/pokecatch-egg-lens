const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const scope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
const data = scope.self.PokecatchEggData;
const wildData = require("../dex-wild-data.js");
const questData = require("../quest-data.js");
const { create } = require("../dex-forms.js");

const forms = create({ data, wildData, questData });

test("形态注册表：51 个形态 + 28 个未知图腾字母", () => {
  assert.equal(wildData.forms.length, 51);
  assert.equal(forms.list.filter((form) => !form.unown).length, 51);
  assert.equal(forms.list.filter((form) => form.unown).length, 28);
});

test("可收集标记：洛托姆/结草儿/海兔东计入，飘浮泡泡不计入", () => {
  assert.equal(forms.list.find((form) => form.id === 47901).collectible, true);
  assert.equal(forms.list.find((form) => form.id === 41201).collectible, true);
  assert.equal(forms.list.find((form) => form.id === 42201).collectible, true);
  assert.equal(forms.list.find((form) => form.id === 35101).collectible, false);
  assert.equal(forms.list.find((form) => form.id === 58501).candidate, true);
  assert.equal(forms.list.find((form) => form.id === 20101).candidate, true);
});

test("中文优先：洛托姆家电用任务名，其他回退基础名 + 形态名", () => {
  assert.equal(forms.label(47904), "旋转洛托姆");
  assert.match(forms.label(58501), /四季鹿/);
  assert.equal(forms.label(20101), "未知图腾 A");
});

test("归属：礼物/存档/个体，未知时返回 unknown", () => {
  assert.equal(forms.owned(47901, { adv: { gifts: { "rotom-heat": true } } }), true);
  assert.equal(forms.owned(47901, {}), false);
  assert.equal(forms.owned(58501, {}), "unknown");
  assert.equal(forms.owned(20101, { dex: { 201: true } }), "unknown");
  assert.equal(forms.owned(20101, { dex: { 20101: true } }), true);
});
