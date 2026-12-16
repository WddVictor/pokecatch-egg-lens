const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");

const sim = (shiny, parentShiny) => ({ shiny, parent: { mon: { shiny: parentShiny } } });

const NOW = Date.UTC(2026, 11, 1, 13, 14); // Asia/Shanghai 2026-12-01 21:14（周二）

test("classify：自然闪按亲本颜色，无果标", () => {
  const r = view.classify({
    natural: sim(true, false), berry: sim(true, false), effective: sim(true, false), appliedByPending: false,
  });
  assert.deepEqual(r, { color: "red", needsFeed: false, appliedByPending: false });
});

test("classify：喂果才闪（普通亲本）= 红 + 果标", () => {
  const r = view.classify({
    natural: sim(false, false), berry: sim(true, false), effective: sim(false, false), appliedByPending: false,
  });
  assert.deepEqual(r, { color: "red", needsFeed: true, appliedByPending: false });
});

test("classify：待用果覆盖 = 金色 + 已生效，不提示喂", () => {
  const r = view.classify({
    natural: sim(false, true), berry: sim(true, true), effective: sim(true, true), appliedByPending: true,
  });
  assert.deepEqual(r, { color: "gold", needsFeed: false, appliedByPending: true });
});

test("classify：普通蛋无颜色", () => {
  const r = view.classify({
    natural: sim(false, false), berry: sim(false, false), effective: sim(false, false), appliedByPending: false,
  });
  assert.deepEqual(r, { color: null, needsFeed: false, appliedByPending: false });
});

test("formatWeekdayTime / formatClock（Asia/Shanghai）", () => {
  assert.equal(view.formatClock(NOW), "21:14");
  assert.equal(view.formatWeekdayTime(NOW), "周二 21:14");
});

test("formatRemain", () => {
  assert.equal(view.formatRemain(3 * 3600e3 + 44 * 60e3), "3小时44分");
  assert.equal(view.formatRemain(0), "可孵化");
  assert.equal(view.formatRemain(null), "—");
});

test("formatRemain：非有限值、负数与不足一小时", () => {
  assert.equal(view.formatRemain(undefined), "—");
  assert.equal(view.formatRemain(NaN), "—");
  assert.equal(view.formatRemain(Infinity), "—");
  assert.equal(view.formatRemain(-5), "可孵化");
  assert.equal(view.formatRemain(5 * 60e3), "5分");
  assert.equal(view.formatRemain(59e3), "0分");
});
