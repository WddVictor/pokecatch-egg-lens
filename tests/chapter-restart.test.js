const { test } = require("node:test");
const assert = require("node:assert/strict");
const { refusal } = require("../chapter-restart.js");

test("chapter-restart：正常章节允许重开", () => {
  assert.equal(refusal({ adv: { chapter: 12 } }), null);
});

test("chapter-restart：没有存档或章节", () => {
  assert.match(refusal(null), /存档/);
  assert.match(refusal({ adv: {} }), /章节/);
});

test("chapter-restart：挂机中优先提示停止挂机", () => {
  assert.match(refusal({ adv: { chapter: 1 } }, { roamRunning: true }), /停止游走挂机/);
  assert.match(refusal({ adv: { chapter: 1 } }, { roamRestarting: true }), /停止游走挂机/);
});

test("chapter-restart：活动、区域、联盟、战斗塔分别给出原因", () => {
  assert.match(refusal({ adv: { chapter: 1, event: {} } }), /活动/);
  assert.match(refusal({ adv: { chapter: 1, zone: {} } }), /区域/);
  assert.match(refusal({ adv: { chapter: 1, league: {} } }), /联盟/);
  assert.match(refusal({ adv: { chapter: 1, tower: {} } }), /战斗塔/);
});
