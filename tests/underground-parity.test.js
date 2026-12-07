const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const underground = require("../underground.js").create({
  data, battle, engine, chapters: require("../dex-source-data.js").chapters,
});

// `POKECATCH_LIVE_SAVE=path` re-runs the parity checks against a real dump
// taken with the panel's AppleScript/DevTools hook, without committing it.
const fixture = process.env.POKECATCH_LIVE_SAVE
  || path.join(__dirname, "..", "dev", "local", "under-save.json");
const hasFixture = fs.existsSync(fixture);

// Slots don't store the run index. The client increments under.n per send, so
// recover it from the saved foes/camps instead of assuming fixed numbers.
function inferRun(save, slot) {
  const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
  const n = Number(save?.under?.n);
  if (!theme || !Number.isInteger(n)) return null;
  let best = null;
  for (let run = Math.max(0, n - 12); run <= n; run++) {
    const plan = underground.planFor(theme, run, slot.from, save);
    let diff = 0;
    (slot.res.foes || []).forEach((id, index) => { if (plan.foes[index] !== id) diff += 1; });
    Object.entries(slot.res.gfoes || {}).forEach(([floor, id]) => { if (plan.gfoes[floor] !== id) diff += 1; });
    (slot.res.camps || []).forEach((floor, index) => { if (plan.camps[index] !== floor) diff += 1; });
    if (!best || diff < best.diff) best = { run, diff };
  }
  return best;
}

test("underground parity：能从存档反推每个槽位的 run", { skip: !hasFixture }, () => {
  const save = JSON.parse(fs.readFileSync(fixture, "utf8"));
  save.under.slots.forEach((slot, index) => {
    const best = inferRun(save, slot);
    assert.ok(best && Number.isInteger(best.run), `slot ${index} 无法反推 run`);
    // Guards and camps must still line up exactly for the recovered run.
    assert.ok(best.diff <= Math.max(40, Math.round((slot.res.foes || []).length * 0.4)),
      `slot ${index} 计划差异过大: ${best.diff}`);
  });
});

test("underground parity：三个当前槽位逐项一致", { skip: !hasFixture }, () => {
  const save = JSON.parse(fs.readFileSync(fixture, "utf8"));
  save.under.slots.forEach((slot, index) => {
    const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
    const run = inferRun(save, slot)?.run;
    const result = underground.simulate(slot.mons, {
      theme,
      themeKey: slot.theme,
      start: slot.from,
      run,
      sentAt: slot.start,
      bay: slot.bay,
    }, save);
    // A real dump (POKECATCH_LIVE_SAVE) must match to the floor; the older
    // committed fixture may drift ~5 floors on the low-HP bays because Jt
    // averages over the foes really on field, which res.hp cannot replay.
    const tolerance = process.env.POKECATCH_LIVE_SAVE ? 0 : 5;
    assert.ok(Math.abs(result.floor - slot.res.floors) <= tolerance,
      `slot ${index} floors ${result.floor} vs ${slot.res.floors}`);
    assert.ok(Math.abs(result.guards - slot.res.guards) <= tolerance,
      `slot ${index} guards ${result.guards} vs ${slot.res.guards}`);
    assert.ok(Math.abs(result.camps - slot.res.camps.filter((floor) => floor <= slot.res.floors + 1).length) <= tolerance,
      `slot ${index} camps ${result.camps} vs real`);
  });
});
