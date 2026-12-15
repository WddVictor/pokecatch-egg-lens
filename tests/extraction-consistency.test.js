const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const scope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
const data = scope.self.PokecatchEggData;
const battle = require("../battle-data.js");

test("battle-data 覆盖 data.js 的全部基础种且名称一致", () => {
  for (const [id, mon] of Object.entries(data.pokemon)) {
    const other = battle.pokemon[id];
    assert.ok(other, `battle-data 缺少基础种 ${id}`);
    for (const field of ["name", "key", "legendary", "mythical", "captureRate"]) {
      assert.deepEqual(other[field], mon[field], `${id} 的 ${field} 不一致`);
    }
  }
  assert.equal(Object.keys(battle.pokemon).length, 882);
});

test("battle-data 覆盖 data.js 的全部形态且名称一致", () => {
  for (const [id, form] of Object.entries(data.forms)) {
    assert.equal(battle.pokemon[id]?.name, form.name, `形态 ${id} 名称不一致`);
  }
  for (const mon of Object.values(battle.pokemon)) {
    assert.equal(typeof mon.name, "string");
    assert.ok(mon.name.length > 0);
    assert.doesNotMatch(mon.name, /undefined/);
  }
  assert.equal(Object.keys(battle.forms).length, 159);
});

test("共享命名保留洛托姆、Mega 和战斗专属个体", () => {
  assert.equal(battle.pokemon[47904].name, "旋转洛托姆");
  assert.equal(battle.pokemon[70061].name, "超级喷火龙X");
  assert.equal(battle.pokemon[71301].name, "超级暴鲤龙");
  assert.equal(battle.pokemon[90025].name, "Pika'Squette");
  assert.equal(battle.pokemon[90225].name, "插画家皮卡丘");
});
