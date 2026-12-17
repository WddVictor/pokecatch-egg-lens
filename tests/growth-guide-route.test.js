const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  GUIDE_PAGE,
  buildRouteFromGuide,
  sameRouteContent,
  inheritLabels,
  ensureLatestRoute,
} = require("../.agents/skills/pokecatch-growth-plan/scripts/guide-route.cjs");
const {
  writeRoute,
  resetCache,
} = require("../.agents/skills/pokecatch-growth-plan/scripts/route-source.cjs");
const { makeGuide, makeScoresScript } = require("./helpers/growth-guide.js");

const SCORER_PAGE = "https://wddvictor.github.io/pokecatch-scorer";

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "growth-guide-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function mockFetch(payload, { scorer = {}, failScorer = false, badScorer = false } = {}) {
  return async (url) => {
    if (String(url).endsWith("/scores.js")) {
      if (failScorer) throw new Error("scorer down");
      return {
        ok: true,
        status: 200,
        text: async () => badScorer ? 'window.SCORES = {"pokemon":[]};' : makeScoresScript(scorer),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload),
    };
  };
}

test("buildRouteFromGuide rebuilds chapters, upgrades, cartridges and block gate", () => {
  const route = buildRouteFromGuide(makeGuide(), {
    source: SCORER_PAGE,
    tastePairs: { 382: ["spa", "atk"] },
  });

  assert.equal(route.source, GUIDE_PAGE);
  assert.equal(route.tasteSource, SCORER_PAGE);
  assert.equal(route.chapters.length, 7);
  assert.deepEqual(route.chapters[0], {
    n: 1,
    title: "第 1 章",
    firstClears: 31,
    gems: 31,
  });
  assert.equal(route.ch1Upgrades.length, 11);
  assert.deepEqual(route.ch1Upgrades[0], {
    id: 382,
    kind: "taste-open",
    target: 0,
    liked: "spa",
    disliked: "atk",
    label: "盖欧卡 开口味（+特攻）",
  });
  assert.deepEqual(route.ch1Upgrades[1], {
    id: 382,
    kind: "taste",
    target: 20,
    flavor: "dry",
    label: "盖欧卡 涩味 +20.0%",
  });
  assert.deepEqual(route.tastePairs, { 382: ["spa", "atk"] });
  assert.deepEqual(route.cartridges, {
    fire: { id: 649, tier: 1 },
    water: { id: 649, tier: 2 },
    lightning: { id: 649, tier: 3 },
  });
  assert.deepEqual(route.keyCarries, [
    { id: 64602, targetRank: 5, chapter: 4 },
    { id: 484, targetRank: 5, chapter: 6 },
    { id: 589, targetRank: 5, chapter: 7 },
  ]);
  assert.deepEqual(route.bloc, { stage: 5, count: 12, total: 16 });
});

test("buildRouteFromGuide prefers PokeCatch Scorer taste pairs", () => {
  const route = buildRouteFromGuide(makeGuide(), {
    source: SCORER_PAGE,
    tastePairs: { 382: ["spa", "spe"] },
  });

  assert.deepEqual(route.tastePairs, { 382: ["spa", "spe"] });
  assert.equal(route.ch1Upgrades[0].liked, "spa");
  assert.equal(route.ch1Upgrades[0].disliked, "spe");
});

test("route comparison ignores checked and labels but catches chapter changes", () => {
  const base = buildRouteFromGuide(makeGuide());
  const relabeled = inheritLabels(
    { ...base, checked: "2026-01-01" },
    { ch1Upgrades: [{ id: 382, kind: "taste-open", target: 0, label: "旧标签" }] },
  );
  assert.equal(sameRouteContent(base, relabeled), true);
  assert.equal(relabeled.ch1Upgrades[0].label, "旧标签");

  const changed = buildRouteFromGuide(makeGuide({ firstClears: 99 }));
  assert.equal(sameRouteContent(base, changed), false);
  assert.equal(changed.chapters[0].firstClears, 99);
});

test("route comparison catches PokeCatch Scorer taste changes", () => {
  const base = buildRouteFromGuide(makeGuide(), {
    source: SCORER_PAGE,
    tastePairs: { 382: ["spa", "atk"] },
  });
  const changed = buildRouteFromGuide(makeGuide(), {
    source: SCORER_PAGE,
    tastePairs: { 382: ["spa", "spe"] },
  });
  assert.equal(sameRouteContent(base, changed), false);
});

test("ensureLatestRoute compiles the guide into tmp", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  resetCache();

  const result = await ensureLatestRoute({
    tmpPath,
    guideUrl: "https://example.test/growth-route.json",
    fetchImpl: mockFetch(makeGuide(), { scorer: { 382: ["spa", "spe"] } }),
  });

  assert.equal(result.latest, true);
  assert.equal(result.regenerated, true);
  assert.equal(result.origin, "artifact");
  assert.equal(result.path, tmpPath);
  assert.equal(result.route.tasteSource, SCORER_PAGE);
  assert.deepEqual(result.route.tastePairs, { 382: ["spa", "spe"] });
  assert.equal(fs.existsSync(tmpPath), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(tmpPath, "utf8")), result.route);
});

test("ensureLatestRoute reuses the existing artifact when the guide is unchanged", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  writeRoute(tmpPath, buildRouteFromGuide(makeGuide(), {
    source: SCORER_PAGE,
    tastePairs: { 382: ["spa", "atk"] },
  }));
  resetCache();

  const result = await ensureLatestRoute({
    tmpPath,
    guideUrl: "https://example.test/growth-route.json",
    fetchImpl: mockFetch(makeGuide()),
  });

  assert.equal(result.latest, true);
  assert.equal(result.regenerated, false);
  assert.equal(result.path, tmpPath);
});

test("ensureLatestRoute rebuilds tmp when the guide changed", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  writeRoute(tmpPath, buildRouteFromGuide(makeGuide(), {
    source: SCORER_PAGE,
    tastePairs: { 382: ["spa", "atk"] },
  }));
  resetCache();

  const result = await ensureLatestRoute({
    tmpPath,
    guideUrl: "https://example.test/growth-route.json",
    fetchImpl: mockFetch(makeGuide({ firstClears: 99 })),
  });

  assert.equal(result.regenerated, true);
  assert.equal(result.route.chapters[0].firstClears, 99);
  assert.equal(JSON.parse(fs.readFileSync(tmpPath, "utf8")).chapters[0].firstClears, 99);
});

test("ensureLatestRoute fails instead of falling back when the guide is unreachable", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  resetCache();

  await assert.rejects(
    ensureLatestRoute({
      tmpPath,
      guideUrl: "https://example.test/growth-route.json",
      fetchImpl: async () => {
        throw new Error("network down");
      },
    }),
    /无法获取最新养成路线：network down/,
  );
  assert.equal(fs.existsSync(tmpPath), false);
});

test("ensureLatestRoute fails instead of falling back when PokeCatch Scorer is unreachable", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  resetCache();

  await assert.rejects(
    ensureLatestRoute({
      tmpPath,
      guideUrl: "https://example.test/growth-route.json",
      fetchImpl: mockFetch(makeGuide(), { failScorer: true }),
    }),
    /无法获取最新糖果口味推荐：scorer down/,
  );
  assert.equal(fs.existsSync(tmpPath), false);
});

test("ensureLatestRoute rejects a PokeCatch Scorer payload without taste pairs", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  resetCache();

  await assert.rejects(
    ensureLatestRoute({
      tmpPath,
      guideUrl: "https://example.test/growth-route.json",
      fetchImpl: mockFetch(makeGuide(), { badScorer: true }),
    }),
    /最新糖果口味推荐不可用/,
  );
  assert.equal(fs.existsSync(tmpPath), false);
});

test("ensureLatestRoute fails instead of falling back on an unsupported schema", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  resetCache();

  await assert.rejects(
    ensureLatestRoute({
      tmpPath,
      guideUrl: "https://example.test/growth-route.json",
      fetchImpl: mockFetch({ stages: [] }),
    }),
    /最新养成路线不可用/,
  );
  assert.equal(fs.existsSync(tmpPath), false);
});
