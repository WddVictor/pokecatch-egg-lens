const fs = require("node:fs");
const path = require("node:path");

const SKILL_ROOT = path.resolve(__dirname, "..");
const DEFAULT_TMP_PATH = path.join(SKILL_ROOT, "tmp", "growth-route.json");
const CORE_TOTAL = { regular: 4, legends: 45, bench: 5 };

let cached = null;

function isRoute(value) {
  if (!value || typeof value !== "object") return false;
  const core = value.core;
  if (!core || typeof core !== "object") return false;
  for (const [key, count] of Object.entries(CORE_TOTAL)) {
    if (!Array.isArray(core[key]) || core[key].length !== count) return false;
  }
  if (!Array.isArray(value.chapters) || value.chapters.length !== 7) return false;
  if (!value.chapters.every((chapter) => typeof chapter?.title === "string" && chapter.title)) {
    return false;
  }
  if (!Array.isArray(value.ch1Upgrades) || value.ch1Upgrades.length !== 11) return false;
  const cartridges = value.cartridges;
  if (!cartridges || typeof cartridges !== "object") return false;
  for (const key of ["fire", "water", "lightning"]) {
    const entry = cartridges[key];
    if (!entry || !Number.isFinite(Number(entry.id)) || !Number.isFinite(Number(entry.tier))) {
      return false;
    }
  }
  if (!Array.isArray(value.keyCarries)) return false;
  if (!Array.isArray(value.eliteLeagueRegions) || !value.eliteLeagueRegions.length) return false;
  if (!Number.isFinite(Number(value.eliteLeagueTotal))) return false;
  if (typeof value.tasteSource !== "string" || !value.tasteSource) return false;
  if (
    !value.tastePairs
    || typeof value.tastePairs !== "object"
    || Array.isArray(value.tastePairs)
    || !Object.keys(value.tastePairs).length
  ) {
    return false;
  }
  const bloc = value.bloc;
  if (!bloc || typeof bloc !== "object") return false;
  if (![bloc.stage, bloc.count, bloc.total].every((item) => Number.isFinite(Number(item)))) {
    return false;
  }
  return typeof value.source === "string" && value.source.length > 0;
}

function readRouteFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { route: null, error: null };
    return { route: null, error: `读取 ${file} 失败：${error.message}` };
  }
  try {
    const route = JSON.parse(text);
    if (!isRoute(route)) return { route: null, error: `${file} 的路线结构不完整` };
    return { route, path: file, error: null };
  } catch (error) {
    return { route: null, error: `${file} 不是有效 JSON：${error.message}` };
  }
}

function readArtifact({ tmpPath = DEFAULT_TMP_PATH } = {}) {
  const result = readRouteFile(tmpPath);
  if (result.route) {
    return { route: result.route, path: tmpPath, origin: "artifact", error: null };
  }
  return {
    route: null,
    path: null,
    origin: null,
    error: result.error || `没有已生成的路线产物 ${tmpPath}；请联网运行一次。`,
  };
}

function writeRoute(tmpPath, route) {
  fs.mkdirSync(path.dirname(tmpPath), { recursive: true });
  const temporary = `${tmpPath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(route, null, 2)}\n`);
  fs.renameSync(temporary, tmpPath);
}

async function ensureRoute({ tmpPath = DEFAULT_TMP_PATH, force = false } = {}) {
  if (cached && !force) return cached;
  cached = readArtifact({ tmpPath });
  return cached;
}

function getCachedRoute() {
  return cached;
}

function setCachedRoute(result) {
  cached = result;
  return cached;
}

function resetCache() {
  cached = null;
}

module.exports = {
  DEFAULT_TMP_PATH,
  isRoute,
  readRouteFile,
  readArtifact,
  writeRoute,
  ensureRoute,
  getCachedRoute,
  setCachedRoute,
  resetCache,
};
