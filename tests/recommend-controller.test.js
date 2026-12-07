const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../recommend-controller.js");

test("控制器：更新上下文和渲染不计算，刷新才计算", async () => {
  let calls = 0;
  const controller = create({
    compute: async () => { calls++; return { team: ["a"] }; },
    signature: (ctx) => `${ctx.tab}|${ctx.type}`,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  assert.equal(calls, 0);
  await controller.refresh();
  assert.equal(calls, 1);
  assert.equal(controller.snapshot().status, "ready");
});

test("控制器：上下文变化只标记过期，不自动重算", async () => {
  let calls = 0;
  const controller = create({
    compute: async () => { calls++; return { team: ["a"] }; },
    signature: (ctx) => `${ctx.tab}|${ctx.type}`,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  await controller.refresh();
  controller.updateContext({ tab: "candy", type: "water" });
  assert.equal(calls, 1);
  assert.equal(controller.snapshot().stale, true);
});

test("控制器：刷新总是重新计算，取消会丢弃旧结果", async () => {
  let calls = 0;
  let resolve;
  const controller = create({
    compute: () => { calls++; return new Promise((done) => { resolve = done; }); },
    signature: () => "same",
    now: () => 1000,
  });
  controller.refresh();
  controller.refresh();
  assert.equal(calls, 2);
  controller.cancel();
  resolve({ team: ["late"] });
  await new Promise((done) => setTimeout(done, 0));
  assert.notEqual(controller.snapshot().result?.team?.[0], "late");
});

test("控制器：计算期间上下文变化会结束 computing", async () => {
  let resolve;
  const controller = create({
    compute: () => new Promise((done) => { resolve = done; }),
    signature: (ctx) => ctx.type,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  const pending = controller.refresh();
  controller.updateContext({ tab: "candy", type: "water" });
  assert.notEqual(controller.snapshot().status, "computing");
  resolve({ team: ["fire"] });
  await pending;
  assert.notEqual(controller.snapshot().status, "computing");
});

test("控制器：计算期间上下文变化，旧结果不写入", async () => {
  let resolve;
  const controller = create({
    compute: () => new Promise((done) => { resolve = done; }),
    signature: (ctx) => ctx.type,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  const pending = controller.refresh();
  controller.updateContext({ tab: "candy", type: "water" });
  resolve({ team: ["fire"] });
  await pending;
  assert.equal(controller.snapshot().result, null);
  assert.equal(controller.snapshot().stale, true);
});
