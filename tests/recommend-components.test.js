const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("recommendPanel：两个标签、单个刷新图标和转圈状态", () => {
  const idle = components.recommendPanel({
    tab: "candy", status: "idle", context: null, result: null, at: null,
  });
  assert.match(idle, /data-rec-tab="candy"/);
  assert.match(idle, /data-rec-tab="bloc"/);
  assert.match(idle, /data-rec-refresh/);
  assert.doesNotMatch(idle, />生成推荐</);
  const computing = components.recommendPanel({
    tab: "candy", status: "computing", context: null, result: null, at: null,
  });
  assert.match(computing, /data-rec-spinner/);
  const failed = components.recommendPanel({
    tab: "candy", status: "error", context: null, result: null, at: null, error: "计算失败",
  });
  assert.match(failed, /计算失败/);
  const unavailable = components.recommendPanel({
    tab: "candy", status: "idle", context: null, result: null, at: null, actionable: false,
  });
  assert.doesNotMatch(unavailable, /data-rec-refresh[^>]*disabled/);
});
