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

test("actionState：七种状态", () => {
  assert.equal(view.actionState(null, 0).kind, "no-save");
  assert.equal(view.actionState({ parents: [] }, 0).kind, "no-parents");
  assert.equal(view.actionState({ ditto: false, parents: [1] }, 0).kind, "no-parents");

  const paused = view.actionState({ parents: [1], paused: true, currentEggs: [{ hatchAt: 5 }, { hatchAt: 3 }] }, 0);
  assert.equal(paused.kind, "paused");
  assert.equal(paused.firstHatchAt, 3);
  assert.equal(view.actionState({ parents: [1], paused: true }, 0).firstHatchAt, null);

  assert.equal(view.actionState({ parents: [1], berryPlan: [{ k: 36, layAt: 9, windowStart: 5, windowEnd: 9 }], berryCount: 2 }, 0).kind, "feed");

  assert.equal(view.actionState({ parents: [1], berryPlan: [], pendingBx: 1, timeline: [{ effective: sim(true, true), layAt: 9 }] }, 0).kind, "pending");

  assert.equal(view.actionState({ parents: [1], berryPlan: [{ k: 9, layAt: 9 }], berryCount: 0 }, 0).kind, "no-berries");
  assert.equal(view.actionState({ parents: [1], berryPlan: [], pendingBx: 0, timeline: [{ k: 1 }, { k: 2 }], berryCount: 0 }, 0).kind, "no-opportunity");
});

test("actionState：各状态携带字段", () => {
  assert.deepEqual(view.actionState({ error: "存档损坏" }, 0), { kind: "no-save" });
  assert.deepEqual(view.actionState({ parents: [] }, 0), { kind: "no-parents" });

  const feed = view.actionState({
    parents: [1],
    berryPlan: [{ k: 36, layAt: 9, windowStart: 5, windowEnd: 9 }],
    berryCount: 2,
  }, 0);
  assert.deepEqual(feed, { kind: "feed", k: 36, at: 9, windowStart: 5, windowEnd: 9, stock: 2 });

  const pending = view.actionState({
    parents: [1],
    berryPlan: [],
    pendingBx: 2,
    timeline: [{ effective: sim(true, false), layAt: 9 }],
  }, 0);
  assert.deepEqual(pending, { kind: "pending", n: 2, max: 4, at: 9, shiny: true });

  assert.deepEqual(
    view.actionState({ parents: [1], berryPlan: [{ k: 9, windowEnd: 9 }], berryCount: 0 }, 0),
    { kind: "no-berries", at: 9 },
  );

  assert.deepEqual(
    view.actionState({ parents: [1], berryPlan: [], pendingBx: 0, timeline: [{ k: 1 }, { k: 2 }], berryCount: 3 }, 0),
    { kind: "no-opportunity", scanCount: 2, stock: 3 },
  );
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

test("searchSpecies：名字、图鉴号、英文 key", () => {
  const { DATA } = require("./fixtures.js");
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "伊布").map((x) => x.id), [133]);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "133").map((x) => x.id), [133]);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "eevee").map((x) => x.id), [133]);
});

test("searchSpecies：空查询、去空格、升序与 limit", () => {
  const { DATA } = require("./fixtures.js");
  assert.deepEqual(view.searchSpecies(DATA.pokemon, ""), []);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "   "), []);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, " EEVEE ").map((x) => x.id), [133]);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "i").map((x) => x.id), [25, 132, 172, 489]);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "i", 2).map((x) => x.id), [25, 132]);
  assert.deepEqual(
    view.searchSpecies(DATA.pokemon, "伊布"),
    [{ id: 133, name: "伊布", key: "eevee" }],
  );
});
