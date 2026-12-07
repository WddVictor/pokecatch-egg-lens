const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const undergroundModule = require("../underground.js");
const underground = undergroundModule.create({ data, battle, engine });
const chapters = require("../dex-source-data.js").chapters;

const fixture = path.join(__dirname, "..", "dev", "local", "under-save.json");
const save = fs.existsSync(fixture) ? JSON.parse(fs.readFileSync(fixture, "utf8")) : null;

test("underground：guard 池必须是最终进化", () => {
  const theme = data.underground.THEMES.find((row) => row.key === "ancient");
  assert.deepEqual(underground.poolFor(theme, save).guard, [445, 392, 448, 475, 454]);
});

test("underground：当前三个槽位的计划逐项一致", { skip: !save }, () => {
  const runs = [41, 42, 43];
  save.under.slots.forEach((slot, index) => {
    const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
    const plan = underground.planFor(theme, runs[index], slot.from, save);
    assert.deepEqual(plan.foes.slice(0, slot.res.foes.length), slot.res.foes, `slot ${index} foes`);
    assert.deepEqual(
      Object.fromEntries(Object.entries(plan.gfoes).filter(([floor]) => +floor <= slot.res.floors + 1)),
      slot.res.gfoes,
      `slot ${index} gfoes`,
    );
    assert.deepEqual(
      plan.camps.filter((floor) => floor <= slot.res.floors + 1),
      slot.res.camps,
      `slot ${index} camps`,
    );
  });
});

test("underground：start 以下不消耗计划随机数", { skip: !save }, () => {
  const theme = data.underground.THEMES.find((row) => row.key === "volcanic");
  const plan = underground.planFor(theme, 0, 50, save);
  assert.ok(plan.foes.slice(0, 49).every((id) => id === null));
  const pool = underground.poolFor(theme, save);
  const rng = engine.awayDice(save, "under|0|plan");
  assert.equal(plan.foes[49], pool.wild[Math.floor(rng() * pool.wild.length)]);
  assert.equal(plan.nodes[0].floor, 50);
});

test("underground：夜间", () => {
  assert.equal(underground.nightAt(Date.parse("2026-12-07T13:00:00Z")), true);
  assert.equal(underground.nightAt(Date.parse("2026-12-07T04:00:00Z")), false);
});

test("underground：赌场解锁", { skip: !save }, () => {
  const ug = undergroundModule.create({ data, battle, engine, chapters });
  assert.equal(ug.casinoUnlocked(save), true);
});
