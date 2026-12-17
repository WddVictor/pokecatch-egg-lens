#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const routeSource = require("./route-source.cjs");
const guideRoute = require("./guide-route.cjs");
const tasteSource = require("./taste-source.cjs");

const ROOT = path.resolve(__dirname, "../../../..");
const CACHE_DIR = path.resolve(__dirname, "../tmp");
const CACHE_PATH = path.join(CACHE_DIR, "sources.json");
const CACHE_SCHEMA = 2;
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;
const GUIDE_ORIGIN = "https://eeeeeeeedison.github.io";

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function short(value, length = 12) {
  return typeof value === "string" && value ? value.slice(0, length) : "?";
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "pokecatch-growth-plan/1.0" },
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

function growthRouteFingerprint(source) {
  const start = source.indexOf('__name:"GrowthRouteView"');
  if (start < 0) throw new Error("Missing GrowthRouteView in guide bundle");
  const next = source.indexOf('__name:"', start + 50);
  const region = source.slice(start, next > 0 ? next : start + 200000);
  const strings = [...region.matchAll(/"((?:[^"\\]|\\.){1,200})"/g)].map((match) => match[1]);
  const numbers = [...region.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)(?![\w.])/g)].map((match) => match[1]);
  const canonical = JSON.stringify({
    strings: strings.sort(),
    numbers: numbers.sort(),
  });
  return sha256(canonical);
}

function readCache() {
  try {
    const cache = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8"));
    if (cache?.schema !== CACHE_SCHEMA || !cache.client || !cache.guide || !cache.scorer) return null;
    return cache;
  } catch {
    return null;
  }
}

function writeCache(client, guide, scorer) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cache = {
    schema: CACHE_SCHEMA,
    checkedAt: new Date().toISOString(),
    client,
    guide,
    scorer,
  };
  const temporary = `${CACHE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(cache, null, 2));
  fs.renameSync(temporary, CACHE_PATH);
  return cache;
}

function cacheAgeMs(cache) {
  const time = Date.parse(cache?.checkedAt || "");
  return Number.isFinite(time) ? Math.max(0, Date.now() - time) : Infinity;
}

function checkClient() {
  const script = path.join(
    ROOT,
    ".agents/skills/update-pokecatch-client/scripts/check-client.mjs",
  );
  const output = execFileSync(process.execPath, [script, "--json"], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(output).live || {};
}

async function checkGuide(route) {
  const html = await fetchText(route.source);
  const appMatch = /src="(\/pokecatch-online-guide\/assets\/app\.[^"]+\.js)"/.exec(html);
  if (!appMatch) throw new Error("Missing guide app bundle");
  const appUrl = new URL(appMatch[1], GUIDE_ORIGIN).href;
  const app = await fetchText(appUrl);
  return {
    htmlSha256: sha256(html),
    growthRouteDataSha256: growthRouteFingerprint(app),
    appUrl,
  };
}

async function checkScorer({ fetchImpl = fetch, scorerUrl } = {}) {
  const source = await tasteSource.fetchTasteSource({ url: scorerUrl, fetchImpl });
  return {
    sourceUrl: source.sourceUrl,
    scoresSha256: source.scoresSha256,
    tastePairsSha256: source.tastePairsSha256,
    meta: source.meta,
  };
}

function referenceFingerprint(resolved) {
  if (!resolved?.route || !resolved.path) return null;
  return {
    path: resolved.path,
    sha256: sha256(fs.readFileSync(resolved.path)),
    checked: resolved.route.checked || null,
  };
}

function compare(previous, current, keys) {
  if (!previous) return null;
  return keys.some((key) => previous[key] && previous[key] !== current[key]);
}

async function checkSources({ refresh = false, maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  const cached = routeSource.getCachedRoute();
  const resolved = cached?.route ? cached : await guideRoute.ensureLatestRoute();
  const previous = readCache();
  const reference = referenceFingerprint(resolved);
  const result = {
    ok: true,
    status: "error",
    cachePath: CACHE_PATH,
    cacheAgeMs: null,
    usedCache: false,
    cacheError: null,
    reference,
    client: { live: null, previous: previous?.client || null, changed: false },
    guide: { live: null, previous: previous?.guide || null, changed: false },
    scorer: { live: null, previous: previous?.scorer || null, changed: false },
    errors: [],
  };

  const age = cacheAgeMs(previous);
  if (previous && !refresh && age <= maxAgeMs) {
    result.client.live = previous.client;
    result.guide.live = previous.guide;
    result.scorer.live = previous.scorer;
    result.usedCache = true;
    result.cacheAgeMs = age;
    result.status = "up-to-date";
    return result;
  }

  try {
    result.client.live = checkClient();
  } catch (error) {
    result.errors.push(`client: ${error.message}`);
  }
  try {
    if (resolved.route) result.guide.live = await checkGuide(resolved.route);
    else result.errors.push(`guide: ${resolved.error || "路线参考不可用"}`);
  } catch (error) {
    result.errors.push(`guide: ${error.message}`);
  }
  try {
    result.scorer.live = await checkScorer();
  } catch (error) {
    result.errors.push(`scorer: ${error.message}`);
  }

  if (result.errors.length) {
    result.ok = false;
    result.status = "error";
    return result;
  }

  result.client.changed = compare(
    result.client.previous,
    result.client.live,
    ["appSha256", "languageSha256"],
  );
  result.guide.changed = compare(
    result.guide.previous,
    result.guide.live,
    ["growthRouteDataSha256"],
  );
  result.scorer.changed = compare(
    result.scorer.previous,
    result.scorer.live,
    ["tastePairsSha256"],
  );
  result.cacheAgeMs = 0;
  result.status = !previous
    ? "first-run"
    : result.client.changed || result.guide.changed || result.scorer.changed
      ? "changed"
      : "up-to-date";

  try {
    writeCache(result.client.live, result.guide.live, result.scorer.live);
  } catch (error) {
    result.cacheError = error.message;
  }
  return result;
}

function statusText(value) {
  if (value === null) return "首次记录";
  return value ? "有更新" : "与上次一致";
}

function summary(result) {
  const lines = [];
  if (result.client.live) {
    const live = result.client.live;
    lines.push(
      `客户端：v${live.version || "?"} / SHA ${short(live.appSha256)}（${statusText(result.client.changed)}）`,
    );
  } else {
    lines.push("客户端：无法核对");
  }
  if (result.guide.live) {
    lines.push(
      `攻略：SHA ${short(result.guide.live.growthRouteDataSha256)}（${statusText(result.guide.changed)}）`,
    );
  } else {
    lines.push("攻略：无法核对");
  }
  if (result.scorer?.live) {
    const live = result.scorer.live;
    const version = live.meta?.version ? ` / v${live.meta.version}` : "";
    lines.push(
      `评分站：SHA ${short(live.tastePairsSha256)}${version}（${statusText(result.scorer.changed)}）`,
    );
  } else {
    lines.push("评分站：无法核对");
  }
  if (result.reference) {
    lines.push(`路线产物：${path.basename(result.reference.path)} / SHA ${short(result.reference.sha256)} / checked ${result.reference.checked || "?"}`);
  } else {
    lines.push(`路线产物：未找到已生成的 tmp/growth-route.json`);
  }
  lines.push(`缓存：${result.cachePath}${result.usedCache ? `（${Math.round((result.cacheAgeMs || 0) / 60000)} 分钟前）` : "（已刷新）"}`);
  if (result.cacheError) lines.push(`缓存写入失败：${result.cacheError}`);
  if (result.errors.length) lines.push(`错误：${result.errors.join("；")}`);
  lines.push(
    `总体：${
      result.status === "first-run"
        ? "首次记录"
        : result.status === "changed"
          ? "有更新"
          : result.status === "up-to-date"
            ? "与上次一致"
            : "无法核对"
    }`,
  );
  return lines.join("\n");
}

if (require.main === module) {
  checkSources({ refresh: process.argv.includes("--refresh") })
    .then((result) => {
      if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
      else console.log(summary(result));
    })
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}

module.exports = {
  sha256,
  growthRouteFingerprint,
  readCache,
  writeCache,
  cacheAgeMs,
  checkClient,
  checkGuide,
  checkScorer,
  referenceFingerprint,
  checkSources,
  summary,
  CACHE_PATH,
};
