const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../dex-habitat-data.js");

test("habitat data：按 areas 键控并保留真实权重", () => {
  const route101 = data.habitats["rse:hoenn-route-101-area"];
  assert.deepEqual(route101.base, { 252: 5, 261: 25, 263: 35, 265: 30 });
  assert.equal(route101.night[261], 45);
  assert.ok(data.habitats["rse:hoenn-route-102-area+rse:hoenn-route-103-area"]);
  assert.ok(Array.isArray(data.encounters["kanto-route-1-area"]));
});
