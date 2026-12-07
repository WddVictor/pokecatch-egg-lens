const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const undergroundModule = require("../underground.js");
// The pool depends on chapters, so build the module the same way the panel does.
const underground = undergroundModule.create({ data, battle, engine, chapters: require("../dex-source-data.js").chapters });

const fixture = path.join(__dirname, "..", "dev", "local", "under-save.json");
const save = fs.existsSync(fixture) ? JSON.parse(fs.readFileSync(fixture, "utf8")) : null;

test("underground：guard 池必须是最终进化", () => {
  const theme = data.underground.THEMES.find((row) => row.key === "ancient");
  assert.deepEqual(underground.poolFor(theme, save).guard, [445, 392, 448, 475, 454]);
});

test("underground：道具进化线（多边兽）仍留在野生池", () => {
  const theme = data.underground.THEMES.find((row) => row.key === "galleries");
  const pool = underground.poolFor(theme, save).wild;
  // Item evolution lines never gate the wild pool: the live bundle rebuilds
  // EVOLUTIONS and still draws Porygon (Up-Grade -> Porygon2) as a wild foe.
  // Porygon2 itself is capped out: galleries draws 137 but never 233.
  assert.ok(pool.includes(137), "多边兽应留在 galleries 野生池");
  assert.ok(!pool.includes(1), "等级进化线（妙蛙种子）不应出现");
});

test("underground：守护者与营地计划逐项一致", { skip: !save }, () => {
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
  assert.equal(underground.casinoUnlocked(save), true);
});

test("underground：图鉴上限按已完成地区（regionDone）而不是裸章节号", () => {
  // `regionDone` advances with `adv.unlocked`, not with the region the save
  // happens to be parked in: the live save sits at unlocked=83 yet still draws
  // exactly Kanto..Unova opponents (the pool keeps growing with each cleared
  // region instead of flipping on one hard-coded chapter).
  const theme = data.underground.THEMES.find((row) => row.key === "galleries");
  // Force the "no league badge yet" state so the unlocked threshold is what
  // widens the pool; the live save also carries every `Maître` badge.
  const size = (unlocked) => underground.poolFor(theme, {
    ...save, adv: { ...save.adv, unlocked, badges: [] },
  }).wild.length;
  assert.ok(size(47) > size(10), "clearing more regions widens the pool");
  assert.ok(size(66) > size(47), "Sinnoh cleared widens the pool to Unova");
  assert.ok(size(66) === size(83), "unova keeps the same national dex");
});

test("underground：地区联盟冠军徽章也算 regionDone", () => {
  // Bundle `Nt()`: `unlocked > last || badges.includes(region league badge)`.
  // The 06:02 CST live save cleared Unova (unlocked=84, `Maître Unys`) and its
  // volcanic foe list only replays with the full 1..649 pool.
  const theme = data.underground.THEMES.find((row) => row.key === "galleries");
  const withBadge = underground.poolFor(theme, {
    ...save, adv: { ...save.adv, unlocked: 83, badges: ["Maître Unys"] },
  }).wild.length;
  const noBadge = underground.poolFor(theme, {
    ...save, adv: { ...save.adv, unlocked: 83, badges: [] },
  }).wild.length;
  assert.ok(withBadge > noBadge, "Unova badge widens the wild pool to 649");
});
