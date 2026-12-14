const STATS = ["atk", "def", "spa", "spd", "spe"];
const STAT_NAMES = {
  atk: "物攻",
  def: "物防",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};
const FLAVORS = {
  atk: "spicy",
  def: "sour",
  spa: "dry",
  spd: "bitter",
  spe: "sweet",
};
const FLAVOR_NAMES = {
  spicy: "辣味",
  sour: "酸味",
  dry: "涩味",
  bitter: "苦味",
  sweet: "甜味",
};
const FLAVOR_STAT = Object.fromEntries(
  Object.entries(FLAVORS).map(([stat, flavor]) => [flavor, stat]),
);
const MAX = 25;
const CAP = 0.2;
const LIN = 0.4;
const LIKE0 = 0.1;
const HASH_SEEDS = [24348, 41597, 15337, 49222];

function tasteCurve(value) {
  const normalized = Math.min(Math.max(Number(value) || 0, 0), MAX) / MAX;
  return CAP
    * ((1 - LIN) * (1 - (1 - normalized) ** 2) + LIN * normalized);
}

function tasteInverse(target) {
  let low = 0;
  let high = MAX;
  for (let index = 0; index < 50; index += 1) {
    const middle = (low + high) / 2;
    if (tasteCurve(middle) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

const BASE_LIKE = tasteInverse(LIKE0);

function hashFloat(text) {
  let left = 1779033703 ^ ((HASH_SEEDS[0] << 16) | HASH_SEEDS[1]);
  let right = 3144134277 ^ ((HASH_SEEDS[2] << 16) | HASH_SEEDS[3]);
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    left = Math.imul(left ^ code, 2654435761);
    right = Math.imul(right ^ code, 1597334677);
  }
  left = Math.imul(left ^ (left >>> 16), 2246822507)
    ^ Math.imul(right ^ (right >>> 13), 3266489909);
  right = Math.imul(right ^ (right >>> 16), 2246822507)
    ^ Math.imul(left ^ (left >>> 13), 3266489909);
  return (4294967296 * (2097151 & right) + (left >>> 0)) / 9007199254740992;
}

function trainerSeed(trainer) {
  return `${trainer?.since ?? ""}:${trainer?.id ?? ""}`;
}

function drawSequence({ trainer, uid, td, previous, count }) {
  if (typeof uid !== "string" || !uid) throw new Error("缺少宝可梦 UID");
  let prev = previous || null;
  let current = Math.max(0, Math.floor(Number(td) || 0));
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    let counter = 0;
    const random = () => hashFloat(
      `${trainerSeed(trainer)}|taste|${uid}:${current}|${counter++}`,
    );
    const dislikedPool = STATS.filter((stat) => stat !== prev?.h);
    const disliked = dislikedPool[Math.floor(random() * dislikedPool.length)];
    const likedPool = STATS.filter((stat) => stat !== disliked);
    const liked = likedPool[Math.floor(random() * likedPool.length)];
    const taste = {
      h: disliked,
      up: { [liked]: BASE_LIKE },
      sw: {},
      n: 0,
    };
    rows.push({
      ordinal: index + 1,
      td: current,
      liked,
      disliked,
      taste,
    });
    prev = taste;
    current += 1;
  }
  return rows;
}

function feedTaste(taste, flavor) {
  if (!taste?.h) return null;
  const stat = FLAVOR_STAT[flavor];
  if (!stat || stat === taste.h) return null;
  const up = { ...(taste.up || {}) };
  const sw = { ...(taste.sw || {}) };
  const raised = STATS
    .filter((entry) => (up[entry] || 0) > 0)
    .sort((left, right) => up[right] - up[left]);
  if (!(up[stat] > 0) && raised.length >= 2) {
    const reset = raised[raised.length - 1];
    up[reset] = 0;
    delete sw[reset];
  }
  const other = STATS
    .filter((entry) => entry !== stat && (up[entry] || 0) > 0)
    .sort((left, right) => up[right] - up[left])[0];
  if (other) {
    const state = sw[other] || {
      e0: tasteCurve(up[other]),
      n: Math.max(1, Math.ceil(up[other] - 1e-9)),
      i: 0,
    };
    const nextIndex = state.i + 1;
    if (nextIndex >= state.n) {
      up[other] = 0;
      delete sw[other];
    } else {
      sw[other] = { ...state, i: nextIndex };
      up[other] = tasteInverse(state.e0 * (1 - nextIndex / state.n) ** 2);
    }
    const remaining = CAP - STATS
      .filter((entry) => entry !== stat)
      .reduce((sum, entry) => sum + tasteCurve(up[entry] || 0), 0);
    up[stat] = Math.min(
      MAX,
      (up[stat] || 0) + 1,
      tasteInverse(Math.max(0, remaining)),
    );
  } else {
    if ((up[stat] || 0) >= MAX - 1e-9) return null;
    up[stat] = Math.min(MAX, (up[stat] || 0) + 1);
  }
  for (const entry of STATS) {
    if ((up[entry] || 0) > 1e-9) up[entry] = Math.round(up[entry] * 1e6) / 1e6;
    else delete up[entry];
  }
  return { h: taste.h, up, sw, n: (taste.n || 0) + 1 };
}

function feedToStat(taste, stat, target = 20) {
  if (!taste || !stat || stat === taste.h) {
    return { count: 0, taste, reached: false, blocked: true };
  }
  let current = taste;
  let count = 0;
  while (count < 100 && (current.up?.[stat] || 0) < target - 1e-9) {
    const next = feedTaste(current, FLAVORS[stat]);
    if (!next) return { count, taste: current, reached: false, blocked: true };
    current = next;
    count += 1;
  }
  return {
    count,
    taste: current,
    reached: (current.up?.[stat] || 0) >= target - 1e-9,
    blocked: false,
  };
}

function topTaste(taste) {
  return STATS
    .filter((stat) => (taste?.up?.[stat] || 0) > 0)
    .sort((left, right) => taste.up[right] - taste.up[left])[0] || null;
}

function tasteLabel(taste) {
  if (!taste?.h) return "未开口味";
  const liked = topTaste(taste);
  const value = liked ? Number(taste.up[liked]).toFixed(1) : "0.0";
  return `喜欢${STAT_NAMES[liked] || liked} +${value}% / 讨厌${STAT_NAMES[taste.h] || taste.h}`;
}

const STAT_ALIASES = new Map([
  ["atk", "atk"],
  ["attack", "atk"],
  ["物攻", "atk"],
  ["攻击", "atk"],
  ["def", "def"],
  ["defense", "def"],
  ["物防", "def"],
  ["防御", "def"],
  ["spa", "spa"],
  ["spatk", "spa"],
  ["特攻", "spa"],
  ["spd", "spd"],
  ["spdef", "spd"],
  ["特防", "spd"],
  ["spe", "spe"],
  ["speed", "spe"],
  ["速度", "spe"],
]);

function parsePair(value) {
  if (Array.isArray(value) && value.length === 2) {
    value = `${value[0]},${value[1]}`;
  }
  const parts = String(value || "")
    .split(/[\s,，/+]+/)
    .filter(Boolean)
    .map((part) => part.replace(/^[+＋-]/, "").toLowerCase());
  if (parts.length !== 2) {
    throw new Error("口味目标需要两项，例如：特攻,物攻 或 spa,atk");
  }
  const liked = STAT_ALIASES.get(parts[0]);
  const disliked = STAT_ALIASES.get(parts[1]);
  if (!liked || !disliked) {
    throw new Error("口味目标只支持 物攻/物防/特攻/特防/速度（或 atk/def/spa/spd/spe）");
  }
  if (liked === disliked) throw new Error("喜欢和讨厌不能是同一个属性");
  return { liked, disliked };
}

function pairLabel(pair) {
  return `+${STAT_NAMES[pair.liked]} / −${STAT_NAMES[pair.disliked]}`;
}

function planTaste({ trainer, mon, target, maxDraws = 500 }) {
  const startTd = Math.max(0, Math.floor(Number(mon?.td) || 0));
  const draws = drawSequence({
    trainer,
    uid: mon?.uid,
    td: startTd,
    previous: mon?.taste || null,
    count: maxDraws,
  });
  const firstPerfect = draws.find(
    (draw) => draw.liked === target.liked && draw.disliked === target.disliked,
  ) || null;
  const firstOnlyDisliked = draws.find(
    (draw) => draw.disliked === target.disliked,
  ) || null;
  const firstOnlyLiked = draws.find(
    (draw) => draw.liked === target.liked,
  ) || null;
  let practical = null;
  if (firstOnlyDisliked) {
    const feed = feedToStat(firstOnlyDisliked.taste, target.liked, 20);
    practical = {
      ...firstOnlyDisliked,
      feedCount: feed.count,
      finalTaste: feed.taste,
      reached: feed.reached,
      blocked: feed.blocked,
    };
  }
  return {
    startTd,
    nextDraws: draws.slice(0, 5),
    firstPerfect,
    firstOnlyDisliked,
    firstOnlyLiked,
    practical,
  };
}

module.exports = {
  BASE_LIKE,
  STATS,
  STAT_NAMES,
  FLAVORS,
  FLAVOR_NAMES,
  FLAVOR_STAT,
  hashFloat,
  trainerSeed,
  drawSequence,
  feedTaste,
  feedToStat,
  topTaste,
  tasteLabel,
  parsePair,
  pairLabel,
  planTaste,
};
