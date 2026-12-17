const test = require("node:test");
const assert = require("node:assert/strict");

const {
  parseScoresSource,
  tastePairsFromScores,
  tastePairsFingerprint,
  fetchTasteSource,
} = require("../.agents/skills/pokecatch-growth-plan/scripts/taste-source.cjs");
const {
  checkScorer,
  summary,
} = require("../.agents/skills/pokecatch-growth-plan/scripts/check-sources.cjs");
const { makeScoresScript } = require("./helpers/growth-guide.js");

test("taste source maps species and form IDs to liked/disliked pairs", () => {
  const scores = parseScoresSource(makeScoresScript({
    382: ["spa", "spe"],
    71301: ["atk", "spa"],
  }));
  assert.deepEqual(tastePairsFromScores(scores), {
    382: ["spa", "spe"],
    71301: ["atk", "spa"],
  });
});

test("parseScoresSource rejects pages without a SCORES payload", () => {
  assert.throws(() => parseScoresSource("window.OTHER = {};"), /window\.SCORES/);
  assert.throws(() => parseScoresSource("window.SCORES = {broken};"), /有效 JSON/);
});

test("tastePairsFromScores ignores entries without usable taste pairs", () => {
  const pairs = tastePairsFromScores({
    pokemon: [
      { id: 382, taste: { up: "spa", down: "atk" } },
      { id: 20101, taste: null },
      { id: 999, taste: { up: "spa", down: "spa" } },
      { id: null, taste: { up: "atk", down: "spa" } },
      { id: "", taste: { up: "atk", down: "spa" } },
    ],
  });
  assert.deepEqual(pairs, { 382: ["spa", "atk"] });
  assert.throws(
    () => tastePairsFromScores({ pokemon: [] }),
    /没有可用的糖果口味推荐/,
  );
});

test("tastePairsFingerprint ignores entry order but catches taste changes", () => {
  const first = tastePairsFingerprint({
    382: ["spa", "spe"],
    71301: ["atk", "spa"],
  });
  const reordered = tastePairsFingerprint({
    71301: ["atk", "spa"],
    382: ["spa", "spe"],
  });
  const changed = tastePairsFingerprint({
    382: ["spa", "atk"],
    71301: ["atk", "spa"],
  });
  assert.equal(first, reordered);
  assert.notEqual(first, changed);
});

test("fetchTasteSource downloads the published scorer scores", async () => {
  let requested;
  const source = await fetchTasteSource({
    fetchImpl: async (url, init) => {
      requested = url;
      assert.equal(init.headers["user-agent"], "pokecatch-growth-plan/1.0");
      return {
        ok: true,
        status: 200,
        text: async () => makeScoresScript({ 382: ["spa", "spe"] }),
      };
    },
  });

  assert.equal(requested, "https://wddvictor.github.io/pokecatch-scorer/scores.js");
  assert.equal(source.source, "https://wddvictor.github.io/pokecatch-scorer");
  assert.deepEqual(source.meta, {
    built: "2026-12-17",
    version: "test-1",
    clientVersion: "0.6.252",
    clientSha: "test-client-sha",
  });
  assert.deepEqual(source.tastePairs, { 382: ["spa", "spe"] });
  assert.match(source.scoresSha256, /^[0-9a-f]{64}$/);
  assert.match(source.tastePairsSha256, /^[0-9a-f]{64}$/);
});

test("fetchTasteSource marks unsupported scorer data as invalid", async () => {
  await assert.rejects(
    fetchTasteSource({
      url: "https://wddvictor.github.io/pokecatch-scorer/scores.js",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => 'window.SCORES = {"pokemon":[]};',
      }),
    }),
    (error) => error.code === "INVALID_SCORER_DATA"
      && /没有可用的糖果口味推荐/.test(error.message),
  );
});

test("checkScorer reports the scorer fingerprint and metadata", async () => {
  assert.equal(typeof checkScorer, "function");
  const first = await checkScorer({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => makeScoresScript({ 382: ["spa", "spe"] }),
    }),
  });
  const second = await checkScorer({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => makeScoresScript({ 382: ["spa", "atk"] }),
    }),
  });
  assert.equal(first.sourceUrl, "https://wddvictor.github.io/pokecatch-scorer/scores.js");
  assert.equal(first.meta.version, "test-1");
  assert.match(first.tastePairsSha256, /^[0-9a-f]{64}$/);
  assert.notEqual(first.tastePairsSha256, second.tastePairsSha256);
});

test("summary reports PokeCatch Scorer freshness separately", () => {
  const text = summary({
    status: "changed",
    client: { live: { version: "0.6.252", appSha256: "a".repeat(64) }, changed: false },
    guide: { live: { growthRouteDataSha256: "b".repeat(64) }, changed: false },
    scorer: {
      live: { meta: { version: "0.8.2" }, tastePairsSha256: "c".repeat(64) },
      changed: true,
    },
    reference: null,
    cachePath: "/tmp/sources.json",
    usedCache: false,
    cacheAgeMs: 0,
    errors: [],
  });
  assert.match(text, /评分站：/);
  assert.match(text, /有更新/);
});
