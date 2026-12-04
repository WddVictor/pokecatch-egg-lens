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

test("habitat data：冲突键保留全部变体", () => {
  const route6 = data.habitatVariants["kanto-route-6-area"];
  assert.ok(Array.isArray(route6));
  assert.ok(route6.length >= 2);
  assert.ok(route6.some(({ name }) => name === "Route 6"));
  assert.ok(route6.some(({ name }) => name === "Océane"));
  assert.ok(data.habitats["kanto-route-6-area"]);

  assert.deepEqual(data.habitatsByKey["Route 6|kanto-route-6-area"],
    route6.find(({ name }) => name === "Route 6").value);
  assert.deepEqual(data.habitatsByKey["Océane|kanto-route-6-area"],
    route6.find(({ name }) => name === "Océane").value);

  const species = data.habitatVariants["species"];
  assert.ok(species.length >= 6);
  for (const name of ["Ruines d'Alpha", "Phare d'Oliville", "Doublonville", "Sous-sol", "Tour Radio", "Square Paisible"]) {
    assert.ok(species.some((variant) => variant.name === name), `${name} 变体缺失`);
  }

  assert.ok(data.habitatsByKey["k2:Route 22"]);
});
