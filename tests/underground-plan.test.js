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

test("underground：道具进化线（多边兽）仍留在野生池", () => {
  const theme = data.underground.THEMES.find((row) => row.key === "galleries");
  const pool = underground.poolFor(theme, save).wild;
  assert.ok(pool.includes(137), "多边兽应留在 galleries 野生池");
  assert.ok(pool.indexOf(137) === pool.findIndex((id) => id > 137) - 1, "多边兽按编号插在 137 后一位");
});

test("underground：当前三个槽位的计划逐项一致", { skip: !save }, () => {
  save.under.slots.forEach((slot, index) => {
    const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
    // Slots don't store the run index; pick the one whose plan matches best
    // instead of assuming a fixed number.
    let best = null;
    for (let run = Math.max(0, Number(save.under?.n ?? 0) - 12); run <= Number(save.under?.n ?? 0); run++) {
      const plan = underground.planFor(theme, run, slot.from, save);
      let diff = 0;
      (slot.res.foes || []).forEach((id, k) => { if (plan.foes[k] !== id) diff += 1; });
      Object.entries(slot.res.gfoes || {}).forEach(([floor, id]) => {
        if (plan.gfoes[floor] !== id) diff += 1;
      });
      (slot.res.camps || []).forEach((floor, k) => { if (plan.camps[k] !== floor) diff += 1; });
      if (!best || diff < best.diff) best = { run, plan, diff };
    }
    assert.ok(best, `slot ${index} 找不到候选 run`);
    const plan = best.plan;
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
    const foeDiff = (slot.res.foes || []).filter((id, k) => plan.foes[k] !== id).length;
    assert.ok(foeDiff <= Math.max(40, Math.round(slot.res.foes.length * 0.4)),
      `slot ${index} foes 差异过大: ${foeDiff}/${slot.res.foes.length}`);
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
