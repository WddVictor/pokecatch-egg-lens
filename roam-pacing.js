(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchRoamPacing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KEY = "pokecatch-egg-lens-roam-pacing";
  const ENERGY_MIN = 0.12;
  const ENERGY_MAX = 0.95;
  const ENERGY_START = 0.75;
  const RECOVERY_PER_MIN = 0.015;
  const STOP_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const STOP_WINDOW_MS = 30 * 60 * 1000;
  const LINGER_MAX_MS = 8 * 60 * 1000;
  const DEFAULT_CYCLE_MS = 90000;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function localDate(now) {
    const date = new Date(now);
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function random() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashText(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function moodFor(seed, date) {
    return (hashText(`${seed >>> 0}|${date}`) % 1001) / 1000 - 0.5;
  }

  function personaFrom(seed) {
    const random = mulberry32(seed);
    return {
      paceMs: 4000 + Math.floor(random() * 5000),
      patience: 6 + Math.floor(random() * 7),
      breakiness: 0.3 + random() * 0.4,
      appetite: 0.3 + random() * 0.4,
    };
  }

  function createState(seed, now) {
    const normalized = seed >>> 0;
    const date = localDate(now);
    return {
      version: 1,
      seed: normalized,
      draws: 0,
      persona: personaFrom(normalized),
      energy: ENERGY_START,
      energyAt: now,
      streak: 0,
      recentRestarts: [],
      day: {
        date,
        mood: moodFor(normalized, date),
        restarts: 0,
        activeMs: 0,
        stopped: false,
      },
    };
  }

  function validState(value) {
    if (!value || typeof value !== "object") return false;
    if (value.version !== 1) return false;
    if (!Number.isFinite(value.seed) || !Number.isFinite(value.draws)) return false;
    const persona = value.persona;
    if (!persona || typeof persona !== "object") return false;
    if (!(persona.paceMs >= 4000 && persona.paceMs <= 9000)) return false;
    if (!(persona.patience >= 6 && persona.patience <= 12)) return false;
    if (!(persona.breakiness >= 0.3 && persona.breakiness <= 0.7)) return false;
    if (!(persona.appetite >= 0.3 && persona.appetite <= 0.7)) return false;
    if (!Number.isFinite(value.energy) || !Number.isFinite(value.energyAt)) return false;
    if (!Number.isFinite(value.streak)) return false;
    const day = value.day;
    if (!day || typeof day.date !== "string") return false;
    if (!Number.isFinite(day.mood) || !Number.isFinite(day.restarts)) return false;
    if (!Number.isFinite(day.activeMs) || typeof day.stopped !== "boolean") return false;
    return true;
  }

  function save(storage, state) {
    try {
      storage.setItem(KEY, JSON.stringify(state));
    } catch (error) {
      // 存储不可用时只在内存里生效。
    }
    return state;
  }

  function normalizeState(value) {
    if (!validState(value)) return null;
    const recentRestarts = Array.isArray(value.recentRestarts)
      ? value.recentRestarts.filter((at) => Number.isFinite(+at)).map(Number).slice(-200)
      : [];
    return { ...value, recentRestarts };
  }

  function load(storage, now) {
    let parsed = null;
    try {
      const text = storage && storage.getItem(KEY);
      parsed = text ? JSON.parse(text) : null;
    } catch (error) {
      parsed = null;
    }
    const normalized = normalizeState(parsed);
    if (normalized) return normalized;
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const state = createState(seed, now);
    save(storage, state);
    return state;
  }

  function stopAtMs(now, config) {
    if (!config || !config.enabled) return null;
    const match = STOP_TIME.exec(String(config.time == null ? "" : config.time));
    if (!match) return null;
    const date = new Date(now);
    date.setHours(Number(match[1]), Number(match[2]), 0, 0);
    const at = date.getTime();
    return at > now ? at : null;
  }

  function sessionStopAt(state, now, config) {
    if (state && state.day && state.day.date === localDate(now) && state.day.stopped) {
      return null;
    }
    return stopAtMs(now, config);
  }

  function stopReason(ctx, now) {
    if (!ctx) return null;
    if (ctx.stopAtMs != null && now >= ctx.stopAtMs) return "daily-stop";
    if (ctx.minutes > 0 && now - ctx.startedAt > ctx.minutes * 60000) return "timeout";
    return null;
  }

  function liveStopAt(now, startedAt, config) {
    if (!config || !config.enabled) return null;
    const match = STOP_TIME.exec(String(config.time == null ? "" : config.time));
    if (!match) return null;
    const date = new Date(now);
    date.setHours(Number(match[1]), Number(match[2]), 0, 0);
    const at = date.getTime();
    if (at > now) return at;
    if (!Number.isFinite(Number(startedAt))) return null;
    const start = new Date(Number(startedAt));
    const startMinutes = start.getHours() * 60 + start.getMinutes();
    const stopMinutes = Number(match[1]) * 60 + Number(match[2]);
    return startMinutes < stopMinutes ? now : null;
  }

  function targetRate(protection, cycleMs) {
    const level = clamp(Number(protection) || 0, 0, 100);
    const cycle = Number.isFinite(+cycleMs) && +cycleMs > 0 ? +cycleMs : DEFAULT_CYCLE_MS;
    const restShare = clamp(0.1 + (level / 100) * 0.5, 0.1, 0.6);
    return ((1 - restShare) * 3600000) / cycle;
  }

  function cycleEstimate(samples) {
    const values = (Array.isArray(samples) ? samples : [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b);
    if (!values.length) return null;
    return values[Math.floor(values.length / 2)];
  }

  function recentRate(state, now) {
    const list = state && Array.isArray(state.recentRestarts) ? state.recentRestarts : [];
    return list.filter((at) => {
      const value = Number(at);
      return Number.isFinite(value) && value <= now && now - value < 3600000;
    }).length;
  }

  function sampleCleanCycle(samples, prev, now, chapter) {
    const list = (Array.isArray(samples) ? samples : []).slice(-5);
    if (!prev || !prev.cleanCycle
        || !Number.isFinite(+prev.lastRestartAt)
        || prev.lastRestartChapter !== chapter) {
      return { samples: list, sampled: false };
    }
    const gap = now - +prev.lastRestartAt;
    if (gap < 10000 || gap > 10 * 60000) return { samples: list, sampled: false };
    list.push(gap);
    if (list.length > 5) list.shift();
    return { samples: list, sampled: true };
  }

  function beginSession(state, now) {
    const date = localDate(now);
    const sameDay = state.day && state.day.date === date;
    const day = sameDay
      ? { ...state.day }
      : { date, mood: moodFor(state.seed, date), restarts: 0, activeMs: 0, stopped: false };
    const minutes = Math.max(0, (now - state.energyAt) / 60000);
    const recentRestarts = (Array.isArray(state.recentRestarts) ? state.recentRestarts : [])
      .filter((at) => Number.isFinite(+at) && now - +at < 3600000)
      .map(Number)
      .slice(-200);
    return {
      ...state,
      streak: 0,
      energy: clamp(state.energy + minutes * RECOVERY_PER_MIN, ENERGY_MIN, ENERGY_MAX),
      energyAt: now,
      recentRestarts,
      day: { ...day, activeMs: 0 },
    };
  }

  function normal(random) {
    const u1 = Math.max(1e-9, random());
    const u2 = random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  function humanDelay(state, random) {
    const median = Math.max(500, state.persona.paceMs * (1.5 - state.energy));
    let ms = Math.exp(Math.log(median) + 0.7 * normal(random));
    ms = clamp(ms, 2000, 90000);
    if (random() < 0.06) ms += 20000 + random() * 70000;
    return Math.round(clamp(ms, 2000, 190000));
  }

  function weightedPick(entries, roll) {
    let total = 0;
    for (const entry of entries) total += Math.max(0, entry[1]);
    let target = roll * total;
    for (const entry of entries) {
      target -= Math.max(0, entry[1]);
      if (target < 0) return entry[0];
    }
    return entries[entries.length - 1][0];
  }

  function lingerBattles(appetite, remaining, random) {
    if (remaining <= 0) return 0;
    const pChapter = 0.03 + 0.04 * appetite;
    const p46 = 0.1 + 0.05 * (appetite - 0.5);
    const p13 = 0.25;
    const p0 = 1 - pChapter - p46 - p13;
    const roll = random();
    let extra;
    if (roll < p0) extra = 0;
    else if (roll < p0 + p13) extra = 1 + Math.floor(random() * 3);
    else if (roll < p0 + p13 + p46) extra = 4 + Math.floor(random() * 3);
    else extra = remaining;
    return Math.min(extra, remaining);
  }

  function decide(state, ctx, now) {
    const date = localDate(now);
    const sameDay = state.day && state.day.date === date;
    const current = {
      ...state,
      day: sameDay
        ? { ...state.day }
        : { date, mood: moodFor(state.seed, date), restarts: 0, activeMs: 0, stopped: false },
    };

    const minutes = Math.max(0, (now - current.energyAt) / 60000);
    current.energy = clamp(current.energy + minutes * RECOVERY_PER_MIN, ENERGY_MIN, ENERGY_MAX);
    current.energyAt = now;

    const random = mulberry32((current.seed ^ Math.imul(current.draws + 1, 2654435761)) >>> 0);
    current.draws += 1;

    current.streak += 1;
    current.day.restarts += 1;
    current.energy = clamp(
      current.energy - (0.05 + (random() * 0.04 - 0.02)),
      ENERGY_MIN,
      ENERGY_MAX,
    );

    current.recentRestarts = (Array.isArray(current.recentRestarts) ? current.recentRestarts : [])
      .filter((at) => Number.isFinite(+at) && now - +at < 3600000)
      .map(Number)
      .slice(-200);
    const target = Number(ctx && ctx.targetPerHour) > 0 ? Number(ctx.targetPerHour) : 0;
    const rate = target ? recentRate(current, now) : 0;
    const pressure = target ? clamp((target - rate) / Math.max(target, 1), -1, 1) : 0;
    const grind = Math.max(0, pressure);
    const relax = Math.max(0, -pressure);

    const tired = clamp(1 - current.energy + 0.1 * current.day.mood, 0, 1);
    const fatigue = Math.min(1.5, current.streak / current.persona.patience);

    if (ctx && ctx.stopAtMs != null) {
      if (now >= ctx.stopAtMs) {
        if (localDate(ctx.stopAtMs) === date) current.day.stopped = true;
        return { state: current, action: { action: "end", reason: "daily-stop" } };
      }
      const left = ctx.stopAtMs - now;
      if (left <= STOP_WINDOW_MS) {
        const closeness = 1 - left / STOP_WINDOW_MS;
        const chance = Math.min(0.8, 0.05 + 0.3 * closeness + 0.15 * tired * fatigue);
        if (random() < chance) {
          current.day.stopped = true;
          return { state: current, action: { action: "end", reason: "daily-stop" } };
        }
      }
    }

    const breakiness = current.persona.breakiness;
    const pick = weightedPick([
      ["restart", (3.2 + 2.0 * current.energy) * (1 + 2.0 * grind) * (1 - 0.6 * relax)],
      ["linger", (0.7 + 0.8 * current.persona.appetite) * (1 + 2.0 * relax) * (1 - 0.5 * grind)],
      ["short", (0.5 + 1.0 * tired * breakiness) * (1 + 2.0 * relax) * (1 - 0.5 * grind)],
      ["long", (0.05 + 0.35 * tired * breakiness + (fatigue >= 1 ? 0.1 : 0))
        * (1 + 2.5 * relax) * (1 - 0.7 * grind)],
    ], random());

    if (pick === "restart") {
      current.recentRestarts = [...current.recentRestarts, now].slice(-200);
      return { state: current, action: { action: "restart", delayMs: humanDelay(current, random) } };
    }
    if (pick === "linger") {
      const remaining = Math.max(0, Math.floor(Number(ctx && ctx.remainingWild) || 0));
      const extra = lingerBattles(current.persona.appetite, remaining, random);
      if (extra <= 0) {
        current.recentRestarts = [...current.recentRestarts, now].slice(-200);
        return { state: current, action: { action: "restart", delayMs: humanDelay(current, random) } };
      }
      return {
        state: current,
        action: {
          action: "linger",
          extraBattles: extra,
          maxMs: LINGER_MAX_MS,
          delayMs: humanDelay(current, random),
        },
      };
    }
    if (pick === "short") {
      return {
        state: current,
        action: {
          action: "pause",
          kind: "short",
          pauseMs: Math.round(20000 + random() * 60000),
          delayMs: humanDelay(current, random),
        },
      };
    }
    current.streak = 0;
    return {
      state: current,
      action: {
        action: "pause",
        kind: "long",
        pauseMs: Math.round(120000 + random() * 240000),
        delayMs: humanDelay(current, random),
      },
    };
  }

  return {
    KEY,
    localDate,
    createState,
    load,
    save,
    stopAtMs,
    sessionStopAt,
    stopReason,
    liveStopAt,
    targetRate,
    cycleEstimate,
    recentRate,
    sampleCleanCycle,
    DEFAULT_CYCLE_MS,
    beginSession,
    decide,
  };
});
