const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const underground = require("../underground.js").create({ data, battle, engine });

const theme = data.underground.THEMES.find((row) => row.key === "volcanic");
const mon = (uid, id) => ({ uid, id, level: 100, shiny: false });
const save = {
  mons: [
    mon("a", 9), mon("b", 62), mon("c", 73), mon("d", 130), mon("e", 134),
    mon("f", 230), mon("g", 350), mon("h", 395), mon("i", 260), mon("j", 6),
  ],
  adv: { unlocked: 83, badges: Array(8).fill(true) },
  under: { day: "2026-12-07", used: {}, slots: [] },
  candy: { run: null },
};
const context = { bay: 0, theme, themeKey: theme.key, start: 1, day: "2026-12-07" };

test("underground：推荐 3 只并给出楼层预测", () => {
  const result = underground.recommend(save, context);
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 3);
  assert.equal(new Set(result.order).size, 3);
  assert.equal(typeof result.prediction.floor, "number");
  assert.equal(result.prediction.theme, "volcanic");
});

test("underground：当前队伍可模拟，空栏位返回 empty", () => {
  assert.equal(underground.current(save, context).ok, false);
  assert.equal(underground.current(save, context).reason, "empty");
  const active = {
    ...save,
    under: { ...save.under, slots: [{ bay: 0, mons: ["a", "b", "c"] }] },
  };
  const current = underground.current(active, context);
  assert.equal(current.ok, true);
  assert.equal(current.team.length, 3);
  assert.equal(typeof current.prediction.floor, "number");
});

test("underground：今天已出征的个体不进入推荐", () => {
  const used = { ...save, under: { ...save.under, used: { a: 1, b: 1, c: 1 } } };
  const result = underground.recommend(used, context);
  assert.equal(result.ok, true);
  assert.ok(result.order.every((uid) => !["a", "b", "c"].includes(uid)));
});

test("underground：egg 标记的成品可以进入候选", () => {
  const hatched = {
    ...save,
    mons: [...save.mons, { uid: "hatched", id: 289, level: 100, egg: true }],
  };
  assert.ok(underground.eligible(hatched).some((mon) => mon.uid === "hatched"));
});
