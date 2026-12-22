const crypto = require("node:crypto");
const routeSource = require("./route-source.cjs");
const tasteSource = require("./taste-source.cjs");

const GUIDE_PAGE = "https://eeeeeeeedison.github.io/pokecatch-online-guide/guide/growth-route";
const GUIDE_DATA_URL =
  "https://raw.githubusercontent.com/EEEEEEEEdison/pokecatch-online-guide/main/docs/.vitepress/data/growth-route.json";
const DEFAULT_TIMEOUT_MS = 12000;
const STAT_NAMES = {
  atk: "物攻",
  def: "物防",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};
const FLAVOR_NAMES = {
  spicy: "辣味",
  dry: "涩味",
  sweet: "甜味",
  bitter: "苦味",
  sour: "酸味",
};

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function todayShanghai() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function requireArray(value, name, length) {
  if (!Array.isArray(value) || (length != null && value.length !== length)) {
    throw new Error(`攻略数据缺少 ${name}`);
  }
  return value;
}

function numberFromLabel(label, fallback = 0) {
  const match = /([0-9]+(?:\.[0-9]+)?)/.exec(String(label || ""));
  return match ? Number(match[1]) : fallback;
}

function statName(key) {
  return STAT_NAMES[key] || key || "属性";
}

function flavorName(ref) {
  const key = String(ref || "").split("_")[0];
  return FLAVOR_NAMES[key] || "口味";
}

function chapterUpgradeLabel(action, target) {
  if (action.kind === "rank") return `${action.nameZh} R${target}`;
  if (action.kind === "level") return `${action.nameZh} Lv${target}`;
  if (action.kind === "taste") {
    if (action.tasteKind === "open") {
      return `${action.nameZh} 开口味（+${statName(action.main)}）`;
    }
    return `${action.nameZh} ${flavorName(action.ref)} ${action.toLabel}`;
  }
  return `${action.nameZh} ${action.kind}`;
}

function chapterUpgrade(action, tastePairs = {}) {
  if (action.kind === "taste") {
    const target =
      action.tasteKind === "open" ? 0 : Math.round(numberFromLabel(action.toLabel));
    const open = action.tasteKind === "open";
    const pair = tastePairs[String(action.id)] || [];
    return {
      id: action.id,
      kind: open ? "taste-open" : "taste",
      target,
      ...(open
        ? {
            liked: action.main || pair[0] || null,
            ...(action.bad || action.disliked || pair[1]
              ? { disliked: action.bad || action.disliked || pair[1] }
              : {}),
          }
        : { flavor: String(action.ref || "").split("_")[0] || null }),
      label: chapterUpgradeLabel(action, target),
    };
  }
  if (action.kind === "rank") {
    return {
      id: action.id,
      kind: "rank",
      target: action.toRank,
      label: chapterUpgradeLabel(action, action.toRank),
    };
  }
  if (action.kind === "level") {
    const target = numberFromLabel(action.toLabel, 100);
    return {
      id: action.id,
      kind: "level",
      target,
      label: chapterUpgradeLabel(action, target),
    };
  }
  return null;
}

function buildRouteFromGuide(guide, taste = null) {
  if (!guide || typeof guide !== "object") throw new Error("攻略数据不是对象");
  const prerequisites = guide.prerequisites || {};
  const regular = requireArray(prerequisites.regularIds, "regularIds", 4).map((entry) => entry.id);
  const legends = requireArray(prerequisites.legendIds, "legendIds", 45).map((entry) => entry.id);
  const bench = requireArray(prerequisites.benchLegendIds, "benchLegendIds", 5).map((entry) => entry.id);
  const stages = requireArray(guide.stages, "stages", 7);
  const actions = requireArray(guide.actions, "actions");

  const chapters = stages.map((stage) => {
    if (!stage?.summary || !Number.isFinite(Number(stage.summary.battleCount))) {
      throw new Error(`第 ${stage?.number || "?"} 章缺少 summary.battleCount`);
    }
    if (!Number.isFinite(Number(stage.summary.gemsEarned))) {
      throw new Error(`第 ${stage?.number || "?"} 章缺少 summary.gemsEarned`);
    }
    return {
      n: stage.number,
      title: stage.titleZh,
      firstClears: Number(stage.summary.battleCount),
      gems: Number(stage.summary.gemsEarned),
    };
  });

  const stageOne = stages[0];
  const start = actions.findIndex((action) => action.uid === stageOne.startActionUid);
  const end = actions.findIndex((action) => action.uid === stageOne.endActionUid);
  if (start < 0 || end < start) throw new Error("无法定位第 1 章动作区间");
  const eliteLeagueRegions = [
    ...new Set(
      actions
        .filter((action) => action.mode === "league")
        .map((action) => /^league\/([^/]+)\/\d+$/.exec(action.ref || "")?.[1])
        .filter(Boolean),
    ),
  ];
  if (!eliteLeagueRegions.length) throw new Error("攻略数据缺少精英联盟地区");
  const tastePairs = { ...(taste?.tastePairs || guide.tastePairs || {}) };
  const ch1Upgrades = actions
    .slice(start, end + 1)
    .map((action) => chapterUpgrade(action, tastePairs))
    .filter(Boolean);
  if (ch1Upgrades.length !== 11) {
    throw new Error(`第 1 章养成动作应为 11 项，实际 ${ch1Upgrades.length} 项`);
  }

  const cartridges = {};
  for (const gate of guide.gates || []) {
    const name = gate?.nameZh || "";
    const key = name.includes("火焰卡带")
      ? "fire"
      : name.includes("水流卡带")
        ? "water"
        : name.includes("闪电卡带")
          ? "lightning"
          : null;
    if (!key || gate.foeId !== 649) continue;
    cartridges[key] = { id: gate.foeId, tier: gate.tier };
  }
  for (const key of ["fire", "water", "lightning"]) {
    if (!cartridges[key]) throw new Error(`攻略数据缺少 ${key} 卡带解锁信息`);
  }

  const keyCarries = [];
  for (const stage of stages) {
    for (const id of stage.summary?.r5Reached || []) {
      keyCarries.push({ id, targetRank: 5, chapter: stage.number });
    }
  }

  if (!Number.isFinite(Number(guide.baseline?.eliteLeagueTotal))) {
    throw new Error("攻略数据缺少 baseline.eliteLeagueTotal");
  }

  let bloc = null;
  let blocTotal = Number(guide.baseline?.blocTotalCount);
  for (const stage of stages) {
    const match = /方块稳\s*(\d+)\s*阶\s*(\d+)\/(\d+)/.exec(stage.titleZh || "");
    if (!match) continue;
    bloc = { stage: Number(match[1]), count: Number(match[2]) };
    blocTotal = Number(match[3]);
    break;
  }
  if (!bloc) {
    for (const stage of stages) {
      for (const anchor of stage.anchors || []) {
        if (anchor.kind !== "bloc_r5") continue;
        if (!bloc || anchor.count > bloc.count) {
          bloc = { stage: stage.number, count: anchor.count };
        }
      }
    }
  }
  if (!bloc) throw new Error("攻略数据缺少方块 5 阶门槛");
  if (!Number.isFinite(blocTotal)) {
    throw new Error("攻略数据缺少方块总数");
  }

  return {
    source: GUIDE_PAGE,
    tasteSource: taste?.source || GUIDE_PAGE,
    checked: todayShanghai(),
    core: { regular, legends, bench },
    chapters,
    ch1Upgrades,
    cartridges,
    tastePairs,
    keyCarries,
    eliteLeagueRegions,
    eliteLeagueTotal: Number(guide.baseline.eliteLeagueTotal),
    bloc: {
      stage: bloc.stage,
      count: bloc.count,
      total: blocTotal,
    },
  };
}

function routeSemantics(route) {
  if (!route) return null;
  return {
    source: route.source,
    tasteSource: route.tasteSource || null,
    core: route.core,
    chapters: (route.chapters || []).map((chapter) => ({
      n: chapter.n,
      title: chapter.title,
      firstClears: chapter.firstClears,
      gems: chapter.gems,
    })),
    ch1Upgrades: (route.ch1Upgrades || []).map((upgrade) => ({
      id: upgrade.id,
      kind: upgrade.kind,
      target: upgrade.target,
      liked: upgrade.liked,
      disliked: upgrade.disliked,
      flavor: upgrade.flavor,
    })),
    tastePairs: route.tastePairs || {},
    cartridges: route.cartridges,
    keyCarries: route.keyCarries,
    eliteLeagueRegions: route.eliteLeagueRegions || [],
    eliteLeagueTotal: route.eliteLeagueTotal,
    bloc: route.bloc,
  };
}

function routeFingerprint(route) {
  return sha256(JSON.stringify(routeSemantics(route)));
}

function sameRouteContent(left, right) {
  return JSON.stringify(routeSemantics(left)) === JSON.stringify(routeSemantics(right));
}

function inheritLabels(candidate, previous) {
  if (!previous?.ch1Upgrades) return candidate;
  const labels = new Map(
    previous.ch1Upgrades.map((upgrade) => [
      `${upgrade.id}:${upgrade.kind}:${upgrade.target}`,
      upgrade.label,
    ]),
  );
  return {
    ...candidate,
    ch1Upgrades: candidate.ch1Upgrades.map((upgrade) => ({
      ...upgrade,
      label:
        labels.get(`${upgrade.id}:${upgrade.kind}:${upgrade.target}`) || upgrade.label,
    })),
  };
}

async function fetchGuideRoute({
  guideUrl,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const url = guideUrl || process.env.POKECATCH_GUIDE_ROUTE_URL || GUIDE_DATA_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: { "user-agent": "pokecatch-growth-plan/1.0" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("攻略数据不是有效 JSON");
    }
  } finally {
    clearTimeout(timer);
  }
}

function routeStatus(result) {
  if (!result) return null;
  return {
    path: result.path || null,
    origin: result.origin || null,
    latest: result.latest ?? null,
    regenerated: Boolean(result.regenerated),
    tasteSource: result.route?.tasteSource || null,
    guideFingerprint: result.guideFingerprint || null,
    guideGeneratedAt: result.guideGeneratedAt || null,
    warning: result.warning || null,
  };
}

async function ensureLatestRoute({
  tmpPath = routeSource.DEFAULT_TMP_PATH,
  guideUrl,
  scorerUrl,
  fetchImpl,
  timeoutMs,
} = {}) {
  const [guideResult, tasteResult] = await Promise.allSettled([
    fetchGuideRoute({ guideUrl, fetchImpl, timeoutMs }),
    tasteSource.fetchTasteSource({ url: scorerUrl, fetchImpl, timeoutMs }),
  ]);
  if (guideResult.status === "rejected") {
    throw new Error(`无法获取最新养成路线：${guideResult.reason?.message || guideResult.reason}`);
  }
  if (tasteResult.status === "rejected") {
    const error = tasteResult.reason;
    const message = error?.message || String(error);
    if (error?.code === "INVALID_SCORER_DATA") {
      throw new Error(`最新糖果口味推荐不可用：${message}`);
    }
    throw new Error(`无法获取最新糖果口味推荐：${message}`);
  }
  const guide = guideResult.value;
  const taste = tasteResult.value;

  const previous = routeSource.readArtifact({ tmpPath }).route;
  let candidate;
  try {
    candidate = inheritLabels(buildRouteFromGuide(guide, taste), previous);
    if (!routeSource.isRoute(candidate)) {
      throw new Error("生成的路线结构不完整");
    }
  } catch (error) {
    throw new Error(`最新养成路线不可用：${error.message}`);
  }

  const guideFingerprint = routeFingerprint(candidate);
  const guideGeneratedAt = guide.generatedAt || null;
  if (previous && sameRouteContent(previous, candidate)) {
    const result = {
      route: previous,
      path: tmpPath,
      origin: "artifact",
      latest: true,
      regenerated: false,
      guideFingerprint,
      guideGeneratedAt,
      error: null,
    };
    routeSource.setCachedRoute(result);
    return result;
  }

  try {
    routeSource.writeRoute(tmpPath, candidate);
  } catch (error) {
    throw new Error(`无法写入路线产物 ${tmpPath}：${error.message}`);
  }
  const result = {
    route: candidate,
    path: tmpPath,
    origin: "artifact",
    latest: true,
    regenerated: true,
    guideFingerprint,
    guideGeneratedAt,
    error: null,
  };
  routeSource.setCachedRoute(result);
  return result;
}

module.exports = {
  GUIDE_PAGE,
  GUIDE_DATA_URL,
  buildRouteFromGuide,
  routeSemantics,
  routeFingerprint,
  sameRouteContent,
  inheritLabels,
  fetchGuideRoute,
  ensureLatestRoute,
  routeStatus,
};
