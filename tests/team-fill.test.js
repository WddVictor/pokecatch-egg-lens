const { test } = require("node:test");
const assert = require("node:assert/strict");
const { plan } = require("../team-fill.js");

test("team-fill：满队推荐生成清空和按顺序填入", () => {
  const result = plan({ target: ["a", "b", "c"], current: ["x", "y", "c"], capacity: 3 });
  assert.deepEqual(result, { ok: true, unchanged: false, clear: ["x", "y", "c"], add: ["a", "b", "c"] });
});

test("team-fill：队伍已一致时不动", () => {
  const result = plan({ target: ["a", "b"], current: ["a", "b"], capacity: 2 });
  assert.deepEqual(result, { ok: true, unchanged: true, clear: [], add: [] });
});

test("team-fill：数量不足、重复、缺失和互斥都拒绝", () => {
  assert.equal(plan({ target: ["a"], current: [], capacity: 2 }).reason, "count");
  assert.equal(plan({ target: ["a", "a"], current: [], capacity: 2 }).reason, "duplicate");
  assert.equal(plan({
    target: ["a", "b"], current: [], capacity: 2, available: new Set(["a"]),
  }).reason, "missing");
  assert.equal(plan({
    target: ["a", "b"], current: [], capacity: 2,
    keyOf: () => "same",
  }).reason, "duplicate-key");
  assert.equal(plan({
    target: ["a", "b"], current: [], capacity: 2,
    conflicts: (left, right) => left === "a" && right === "b",
  }).reason, "conflict");
});

test("team-fill：回滚允许不足容量", () => {
  const result = plan({
    target: ["a"], current: ["x", "y"], capacity: 2, allowPartial: true,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.add, ["a"]);
});
