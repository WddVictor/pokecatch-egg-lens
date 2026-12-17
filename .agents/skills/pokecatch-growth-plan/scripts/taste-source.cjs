const crypto = require("node:crypto");

const SCORER_PAGE = "https://wddvictor.github.io/pokecatch-scorer";
const SCORER_SCORES_URL = `${SCORER_PAGE}/scores.js`;
const DEFAULT_TIMEOUT_MS = 12000;
const STATS = new Set(["atk", "def", "spa", "spd", "spe"]);

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function parseScoresSource(source) {
  if (typeof source !== "string") throw new Error("评分站数据不是文本");
  const match = /^\s*window\.SCORES\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(source);
  if (!match) throw new Error("评分站数据缺少 window.SCORES");
  let scores;
  try {
    scores = JSON.parse(match[1]);
  } catch {
    throw new Error("评分站数据不是有效 JSON");
  }
  if (!scores || typeof scores !== "object" || Array.isArray(scores)) {
    throw new Error("评分站数据格式不正确");
  }
  return scores;
}

function validPair(taste) {
  const up = taste?.up;
  const down = taste?.down;
  return STATS.has(up) && STATS.has(down) && up !== down ? [up, down] : null;
}

function tastePairsFromScores(scores) {
  if (!Array.isArray(scores?.pokemon)) throw new Error("评分站数据缺少 pokemon");
  const pairs = {};
  for (const pokemon of scores.pokemon) {
    const rawId = pokemon?.id;
    if (rawId == null || rawId === "") continue;
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) continue;
    const pair = validPair(pokemon?.taste);
    if (!pair) continue;
    pairs[String(id)] = pair;
  }
  if (!Object.keys(pairs).length) throw new Error("评分站没有可用的糖果口味推荐");
  return pairs;
}

function tastePairsFingerprint(pairs) {
  const entries = Object.entries(pairs || {}).sort(([left], [right]) => {
    const leftId = Number(left);
    const rightId = Number(right);
    if (Number.isFinite(leftId) && Number.isFinite(rightId) && leftId !== rightId) {
      return leftId - rightId;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  });
  return sha256(JSON.stringify(entries));
}

async function fetchTasteSource({
  url,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const target = url || process.env.POKECATCH_SCORER_SCORES_URL || SCORER_SCORES_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(target, {
      signal: controller.signal,
      headers: { "user-agent": "pokecatch-growth-plan/1.0" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    let scores;
    let tastePairs;
    try {
      scores = parseScoresSource(text);
      tastePairs = tastePairsFromScores(scores);
    } catch (error) {
      error.code = "INVALID_SCORER_DATA";
      throw error;
    }
    return {
      source: SCORER_PAGE,
      sourceUrl: target,
      meta: scores.meta && typeof scores.meta === "object" ? scores.meta : null,
      scoresSha256: sha256(text),
      tastePairsSha256: tastePairsFingerprint(tastePairs),
      tastePairs,
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  SCORER_PAGE,
  SCORER_SCORES_URL,
  DEFAULT_TIMEOUT_MS,
  parseScoresSource,
  tastePairsFromScores,
  tastePairsFingerprint,
  fetchTasteSource,
};
