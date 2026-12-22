const test = require("node:test");
const assert = require("node:assert/strict");

const {
  nameOf,
  buildPlan,
  renderBrief,
} = require("../.agents/skills/pokecatch-growth-plan/scripts/plan.cjs");
const { growthRouteFingerprint } = require("../.agents/skills/pokecatch-growth-plan/scripts/check-sources.cjs");
const { buildRouteFromGuide } = require("../.agents/skills/pokecatch-growth-plan/scripts/guide-route.cjs");
const { makeGuide } = require("./helpers/growth-guide.js");

const ROUTE = buildRouteFromGuide(makeGuide());

function mon(id, uid, level, rank = 0, extra = {}) {
  return { id, uid, level, rank, ...extra };
}

function syntheticSave() {
  return {
    trainer: { name: "tester", id: "1", tag: "0001" },
    updatedAt: 1796972088772,
    mons: [
      mon(462, "u462", 48, 5, { shiny: true }),
      mon(286, "u286", 100, 1),
      mon(464, "u464", 86, 4, { taste: { up: { atk: 25 } } }),
      mon(64602, "u64602", 58, 1, { taste: { h: "spd", up: { spa: 9.0377 } } }),
      mon(484, "u484", 100, 0),
      mon(589, "u589", 100, 0),
      mon(248, "u248", 100, 0),
      mon(625, "u625", 100, 0),
      mon(526, "u526", 100, 0),
      mon(567, "u567", 100, 0),
      mon(250, "u250", 100, 1),
      mon(382, "u382", 100, 1),
      mon(643, "u643", 100, 1),
      mon(644, "u644", 100, 1),
    ],
    under: {
      best: 159,
      slots: [
        { mons: [mon(130, "u130", 100, 5, { shiny: true }), mon(289, "u289", 100, 3), mon(376, "u376", 100, 5, { shiny: true })] },
        { mons: [mon(464, "u464b", 86, 4, { taste: { up: { atk: 25 } } })] },
        { mons: [] },
        { mons: [] },
      ],
    },
    tower: { top: 101, bp: 1125 },
    candy: { best: 77 },
    bloc: { best: 10, last: { step: 7 } },
    items: {
      "griseous-orb": 1,
      "event-shard": 201,
      "rare-candy": 127,
      "exp-candy-xl": 672,
      "exp-candy-big": 216,
      "dna-splicers": 1,
    },
    elite: {
      483: { t: 1 },
      486: { t: 1 },
      487: { t: 1 },
      643: { t: 1 },
      644: { t: 1 },
    },
    eliteLeague: {},
    dex: {
      286: { caught: 1 },
      248: { caught: 1 },
      464: { caught: 1 },
    },
    seen: { 649: true },
  };
}

test("growth plan resolves every reported name through nameOf", () => {
  const plan = buildPlan(syntheticSave(), ROUTE);
  const entries = [
    ...plan.ranks.r5,
    ...plan.ranks.r4,
    ...plan.ranks.r3,
    ...plan.ranks.r2,
    ...plan.ranks.r1,
    ...plan.core.present,
    ...plan.core.missing,
  ];
  for (const entry of entries) {
    assert.equal(entry.name, nameOf(entry.id));
  }
});

test("growth plan resolves Mega individuals through battle-data fallback", () => {
  assert.equal(nameOf(71301), "超级暴鲤龙");
});

test("growth plan counts R5 per individual, not per species", () => {
  const plan = buildPlan(syntheticSave(), ROUTE);
  const r5 = plan.ranks.r5.map((entry) => entry.id).sort((a, b) => a - b);
  assert.deepEqual(r5, [130, 376, 462]);
  assert.equal(new Set(plan.ranks.r5.map((entry) => entry.uid)).size, plan.ranks.r5.length);
});

test("growth plan reports chapter 1 upgrades and chapter 3 Genesect blocker", () => {
  const plan = buildPlan(syntheticSave(), ROUTE);
  assert.equal(plan.chapters[0].upgrades.filter((upgrade) => upgrade.done).length, 3);
  assert.equal(plan.chapters[0].status, "partial");
  assert.equal(plan.chapters[1].status, "partial");
  assert.equal(plan.chapters[2].blocker, "盖诺赛克特");
  assert.equal(plan.chapters[2].status, "blocked");
  assert.equal(plan.core.missing.some((entry) => entry.id === 649), true);
});

test("taste-open checks the liked stat and taste feed blocks the disliked flavor", () => {
  const save = syntheticSave();
  const kyogre = save.mons.find((entry) => entry.id === 382);

  kyogre.taste = { h: "spa", up: { atk: 9.0377 } };
  let plan = buildPlan(save, ROUTE);
  assert.equal(plan.chapters[0].upgrades[0].done, false);
  assert.equal(plan.chapters[0].upgrades[1].done, false);

  kyogre.taste = { h: "atk", up: { spa: 9.0377 } };
  plan = buildPlan(save, ROUTE);
  assert.equal(plan.chapters[0].upgrades[0].done, true);
  assert.equal(plan.chapters[0].upgrades[1].done, false);

  kyogre.taste = { h: "spe", up: { spa: 9.0377 } };
  plan = buildPlan(save, ROUTE);
  assert.equal(plan.chapters[0].upgrades[0].done, false);

  kyogre.taste = { h: "atk", up: { spa: 20 } };
  plan = buildPlan(save, ROUTE);
  assert.equal(plan.chapters[0].upgrades[1].done, true);
});

test("growth plan recommends hard gates and renders a brief report", () => {
  const plan = buildPlan(syntheticSave(), ROUTE);
  const titles = plan.nextSteps.map((step) => step.title);
  assert.equal(titles.some((title) => title.includes(nameOf(649))), true);
  assert.equal(titles.some((title) => title.includes("精英联盟")), true);
  assert.equal(titles.some((title) => title.includes(nameOf(462))), true);

  const markdown = renderBrief(plan);
  assert.match(markdown, /^# PokeCatch 养成报告/);
  assert.match(markdown, /阶段/);
  assert.match(markdown, /数据/);
  assert.match(markdown, /攻略/);
});

test("elite league progress counts guide regions and skips tier I advice when cleared", () => {
  const save = syntheticSave();
  save.eliteLeague = {
    kanto: { t: 1 },
    johto: { t: 5 },
    hoenn: { t: 2 },
    sinnoh: { t: 1 },
    unova: { t: 2 },
    kalos: { t: 1 },
  };
  const plan = buildPlan(save, ROUTE);
  assert.equal(plan.milestones.leagueTiers, 11);
  const step = plan.nextSteps.find((entry) => entry.title.includes("精英联盟"));
  assert.ok(step);
  assert.equal(step.title.includes("I 阶"), false);
  assert.match(step.detail, /I 阶已全通/);
  assert.match(step.detail, /关都 II/);
  assert.match(step.detail, /神奥 II/);
});

test("guide fingerprint ignores minified names but catches data changes", () => {
  const original = '__name:"GrowthRouteView" var A="章节"; let n=31; "__name:"Next"';
  const renamed = '__name:"GrowthRouteView" var B="章节"; let q=31; "__name:"Next"';
  const changed = '__name:"GrowthRouteView" var A="章节"; let n=32; "__name:"Next"';
  assert.equal(growthRouteFingerprint(original), growthRouteFingerprint(renamed));
  assert.notEqual(growthRouteFingerprint(original), growthRouteFingerprint(changed));
});
