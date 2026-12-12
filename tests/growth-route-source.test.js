const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  isRoute,
  readArtifact,
  writeRoute,
  ensureRoute,
  resetCache,
} = require("../.agents/skills/pokecatch-growth-plan/scripts/route-source.cjs");
const { buildRouteFromGuide } = require("../.agents/skills/pokecatch-growth-plan/scripts/guide-route.cjs");
const { makeGuide } = require("./helpers/growth-guide.js");

const ROUTE = buildRouteFromGuide(makeGuide());

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "growth-artifact-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("readArtifact reports a missing compiled route", (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  const result = readArtifact({ tmpPath });
  assert.equal(result.route, null);
  assert.match(result.error, /没有已生成的路线产物/);
});

test("writeRoute then readArtifact round-trips the compiled route", (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  writeRoute(tmpPath, ROUTE);

  const result = readArtifact({ tmpPath });
  assert.equal(result.origin, "artifact");
  assert.equal(result.path, tmpPath);
  assert.deepEqual(result.route, ROUTE);
});

test("readArtifact rejects malformed JSON and incomplete shapes", (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  fs.mkdirSync(path.dirname(tmpPath), { recursive: true });

  fs.writeFileSync(tmpPath, "{ not json");
  assert.match(readArtifact({ tmpPath }).error, /不是有效 JSON/);

  fs.writeFileSync(tmpPath, JSON.stringify({ ...ROUTE, chapters: [] }));
  assert.match(readArtifact({ tmpPath }).error, /结构不完整/);
  assert.equal(isRoute({ ...ROUTE, chapters: [] }), false);
  assert.equal(isRoute(ROUTE), true);
});

test("ensureRoute reads the compiled artifact and honors force", async (t) => {
  const dir = tempDir(t);
  const tmpPath = path.join(dir, "tmp", "growth-route.json");
  writeRoute(tmpPath, ROUTE);
  resetCache();

  const first = await ensureRoute({ tmpPath });
  assert.equal(first.route.chapters[0].firstClears, 31);

  fs.unlinkSync(tmpPath);
  const cached = await ensureRoute({ tmpPath });
  assert.equal(cached.route.chapters[0].firstClears, 31);

  const refreshed = await ensureRoute({ tmpPath, force: true });
  assert.equal(refreshed.route, null);
  assert.match(refreshed.error, /没有已生成的路线产物/);
  resetCache();
});
