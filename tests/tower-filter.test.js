const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../tower-controller.js");
const at = Date.UTC(2026, 11, 18);
const floors = Array.from({ length: 100 }, (_, i) => i % 7);

test("区分完整耗时、复用基准的耗时与直接读取结果", async () => {
  let time = at;
  const controller = create({
    now: () => time,
    run: (_options, work) => work(),
    request: async () => {
      time += 4230;
      return { ok: true, result: { n: 100, baseFloors: floors } };
    },
  });
  const save = { mons: [] };
  await controller.ensure(save, "v1", true);
  assert.equal(controller.snapshot().elapsedMs, 4230);
  assert.equal(controller.snapshot().reusedBase, false);
  await controller.ensure(save, "v1", false, ["rare"]);
  assert.equal(controller.snapshot().reusedBase, true);
  await controller.ensure(save, "v1", false, []);
  assert.equal(controller.snapshot().cached, true);
  assert.equal(controller.snapshot().elapsedMs, undefined);
});

test("取消未清理完时禁止重复提交", async () => {
  const pending = Promise.withResolvers();
  const ready = Promise.withResolvers();
  const controller = create({
    now: () => at,
    run: (options, work) => { ready.resolve(options.cancel); return work(); },
    request: () => pending.promise,
  });
  const assessment = controller.ensure({ mons: [] }, "v1", true);
  (await ready.promise)();
  assert.equal(controller.snapshot().busy, true);
  pending.resolve({ ok: false });
  await assessment;
  assert.equal(controller.snapshot().busy, false);
});

test("旧异色个体的进化前图鉴可能在读取时补记异色", () => {
  const { signature } = require("../tower-controller.js");
  const save = { mons: [{ uid: "old", id: 6, shiny: true, caughtAt: 10 }], dex: { 6: { shiny: 1 } } };
  const key = signature(save, "v1", at);
  save.dex[4] = { caught: 1 };
  assert.notEqual(signature(save, "v1", at), key);
});

test("对战塔同周跨昼夜复用整盒结果，筛选用原基准时间，强制重算按当前时间", async () => {
  const { signature } = require("../tower-controller.js");
  const save = { mons: [] };
  const day = new Date(2026, 11, 18, 15).getTime();
  const night = new Date(2026, 11, 18, 21).getTime();
  assert.equal(signature(save, "v1", day), signature(save, "v1", night));
  let time = day, stored;
  const calls = [];
  const options = {
    now: () => time,
    storage: { get: async () => stored, set: async data => { stored = data; } },
    run: (_options, work) => work(),
    request: async ({ request }) => {
      calls.push(request);
      return { ok: true, result: { n: 100, baseFloors: floors } };
    },
  };
  await create(options).ensure(save, "v1", true);
  time = night;
  const controller = create(options);
  await controller.ensure(save, "v1");
  assert.equal(controller.snapshot().cached, true);
  await controller.ensure(save, "v1", false, ["rare"]);
  await controller.ensure(save, "v1", false, ["common"]);
  await controller.ensure(save, "v1", true);
  assert.deepEqual(calls.map(request => request.asOf), [day, day, day, night]);
  assert.deepEqual(calls[1].baseFloors, floors);
  assert.equal(calls[3].baseFloors, undefined);
});

test("对战塔筛选复用同 Box 基准，重新评估和战斗设置变化时重跑", async () => {
  const calls = [];
  const save = { mons: [{ id: 6, uid: "a", level: 75 }] };
  let stored = {};
  const options = {
    now: () => at,
    storage: { get: async () => stored, set: async data => { stored = data; } },
    run: (_options, work) => work(),
    request: async ({ request }) => {
      calls.push(request);
      return { ok: true, result: { n: 100, baseFloors: floors, counts: { level: calls.length } } };
    },
  };
  const c = create(options);
  await c.ensure(save, "v1", true);
  assert.deepEqual(c.snapshot().tiers, []);
  await c.ensure(save, "v1", false, ["rare", "legendary", "rare"]);
  assert.deepEqual(calls[1].tiers, ["rare", "legendary"]);
  assert.deepEqual(calls[1].baseFloors, floors);
  await c.ensure(save, "v1", false, ["legendary", "rare"]);
  await c.ensure(save, "v1");
  assert.equal(calls.length, 2);
  const second = create(options);
  await second.ensure(save, "v1");
  assert.equal(second.snapshot().result.counts.level, 1);
  await second.ensure(save, "v1", false, ["rare", "legendary"]);
  assert.equal(second.snapshot().result.counts.level, 2);
  assert.equal(calls.length, 2);
  await c.ensure(save, "v1", true);
  assert.deepEqual(calls[2].tiers, ["rare", "legendary"]);
  assert.equal(calls[2].baseFloors, undefined);
  save.autoSwitch = false;
  await c.ensure(save, "v1", false, []);
  assert.equal(calls[3].baseFloors, undefined);
  assert.deepEqual(c.snapshot().tiers, []);
});

test("筛选无匹配时仍展示完整基准，按种子复用而非按层数排序", {
  skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js"),
}, async () => {
  const { simulateTowerPool } = await import("../underground-predictor/tower-pool.mjs");
  const progress = [];
  const result = await simulateTowerPool({
    bundle: require("node:path").resolve("dev/local/pokecatch-app.js"),
    request: { mode: "tower", asOf: at, save: { mons: [{ uid: "c", id: 10, level: 50 }] },
      tiers: ["legendary"], baseFloors: floors },
    size: 1,
    onProgress: p => progress.push(p),
  });
  assert.equal(result.n, 100);
  assert.equal(result.max, 6);
  assert.deepEqual(result.baseFloors, floors);
  assert.deepEqual(result.level, []);
  assert.deepEqual(result.rank, []);
  assert.equal(progress.length, 1);
});
