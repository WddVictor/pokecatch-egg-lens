const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const underground = require("../underground.js").create({ data, battle, engine });

const theme = data.underground.THEMES.find((row) => row.key === "volcanic");
const mon = (uid, id) => ({ uid, id, level: 100, shiny: false });
// `usedToday` compares against the local date, so the fixture must follow the
// clock instead of a hardcoded day.
const today = (() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
})();
const save = {
  mons: [
    mon("a", 9), mon("b", 62), mon("c", 73), mon("d", 130), mon("e", 134),
    mon("f", 230), mon("g", 350), mon("h", 395), mon("i", 260), mon("j", 6),
  ],
  adv: { unlocked: 83, badges: Array(8).fill(true) },
  under: { day: today, used: {}, slots: [] },
  candy: { run: null },
};
const context = { bay: 0, theme, themeKey: theme.key, start: 1, day: today };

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
  assert.equal(current.prediction.actual, undefined, "仅存档队伍未出发时按模拟展示");
});

test("underground：已出发时同时给出实际层数和模拟层数", () => {
  const started = {
    ...save,
    under: {
      ...save.under,
      slots: [{
        bay: 0,
        theme: theme.key,
        from: 1,
        start: Date.parse("2026-12-07T09:40:00Z"),
        team: ["a", "b", "c"],
        mons: [save.mons[0], save.mons[1], save.mons[2]],
        res: { floors: 132, guards: 13, camps: [4, 10], lost: "wild", foes: [], gfoes: {} },
      }],
    },
  };
  const current = underground.current(started, context);
  assert.equal(current.ok, true);
  assert.equal(current.prediction.actual, true);
  assert.equal(current.prediction.floor, 132);
  assert.equal(typeof current.prediction.simulated.floor, "number");
});

test("underground：已出发的模拟值使用该栏位的真实 run", () => {
  const base = { ...save.under, used: {}, day: today };
  const slots = [0, 1, 2].map((bay) => ({
    bay,
    theme: theme.key,
    from: 1,
    start: Date.parse(`2026-12-07T0${bay}:00:00Z`),
    team: ["a", "b", "c"],
    mons: [save.mons[0], save.mons[1], save.mons[2]],
    res: { floors: 100 + bay, guards: 0, camps: [], lost: "wild", foes: [], gfoes: {} },
  }));
  const started = { ...save, under: { ...base, n: 44, slots } };
  const current = underground.current(started, context);
  const expected = underground.simulate([save.mons[0], save.mons[1], save.mons[2]], {
    theme,
    themeKey: theme.key,
    start: 1,
    run: 41,
    sentAt: slots[0].start,
  }, started);
  assert.equal(current.prediction.simulated.floor, expected.floor);
});

test("underground：存档没有 PC 时用栏位自带的个体快照", () => {
  const slim = {
    adv: save.adv,
    under: {
      ...save.under,
      slots: [{
        bay: 0,
        theme: theme.key,
        from: 1,
        team: ["a", "b", "c"],
        mons: [save.mons[0], save.mons[1], save.mons[2]],
        res: { floors: 120, guards: 12, camps: [], lost: "wild", foes: [], gfoes: {} },
      }],
    },
  };
  const current = underground.current(slim, context);
  assert.equal(current.ok, true);
  assert.equal(current.team.length, 3);
  assert.equal(current.prediction.floor, 120);
});

test("underground：已出发槽位以 slot.from 为准，忽略 UI 传的上下文起点", () => {
  // The panel passes the current <select> value as `context.start`. For an
  // exited bay the select shows the next start floor, not the recorded one;
  // the prediction must still reflect the actual run (`slot.from`).
  const started = {
    ...save,
    under: {
      ...save.under,
      slots: [{
        bay: 0,
        theme: theme.key,
        from: 1,
        start: Date.parse("2026-12-07T09:40:00Z"),
        team: ["a", "b", "c"],
        mons: [save.mons[0], save.mons[1], save.mons[2]],
        res: { floors: 99, guards: 9, camps: [], lost: "guard", foes: [], gfoes: {} },
      }],
    },
  };
  const current = underground.current(started, { ...context, start: 25 });
  assert.equal(current.ok, true);
  assert.equal(current.prediction.start, 1);
  assert.equal(current.prediction.simulated.start, 1);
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

test("underground：推荐只包含 100 级个体", () => {
  const rows = underground.eligible({
    mons: [
      { uid: "max", id: 9, level: 100 },
      { uid: "low", id: 9, level: 99 },
    ],
  });
  assert.deepEqual(rows.map((mon) => mon.uid), ["max"]);
});

test("underground：simulate 输出 UI 需要的字段", () => {
  const result = underground.simulate([{ uid: "a", id: 6, level: 100 }], {
    ...context,
    run: 0,
    sentAt: Date.parse("2026-12-07T04:00:00Z"),
  }, save);
  assert.equal(typeof result.floor, "number");
  assert.equal(typeof result.guards, "number");
  assert.equal(typeof result.camps, "number");
  assert.equal(typeof result.allKo, "boolean");
});

test("underground：推荐搜索有固定上限，不再全量穷举", () => {
  const stats = underground.recommendStats(save, context);
  assert.equal(stats.ok, true);
  assert.equal(stats.candidates, 8);
  assert.ok(stats.simulations <= 120, `应少于 120 次模拟，实际 ${stats.simulations}`);
});

test("underground：进度总数与实际模拟次数一致", () => {
  const stats = underground.recommendStats(save, context);
  assert.ok(stats.total > 0);
  assert.equal(stats.done, stats.simulations);
  assert.ok(Math.abs(stats.total - stats.simulations) <= 6, `total ${stats.total} 应接近实际 ${stats.simulations}`);
});

test("underground：recover 进度在中途可见", () => {
  const seen = [];
  underground.recommendAllWithStats(save, [context], (row) => seen.push(row));
  assert.ok(seen.some((row) => row.done > 0 && row.done < row.total), "应出现 0<done<total 的中途进度");
});

test("underground：分层搜索能找到一眼更强的队伍", () => {
  const roster = [
    { uid: "ice", id: 131, level: 100 },
    { uid: "weak1", id: 10, level: 100 },
    { uid: "weak2", id: 13, level: 100 },
    { uid: "weak3", id: 16, level: 100 },
    { uid: "weak4", id: 19, level: 100 },
  ];
  const result = underground.recommend({ ...save, mons: roster }, context);
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 3);
  assert.ok(result.order.includes("ice"));
});
