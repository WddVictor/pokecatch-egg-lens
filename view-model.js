(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggView = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PENDING_MAX = 4;

  function classify(row) {
    const eff = row.effective || row.natural;
    const parentShiny = !!(eff && eff.parent && eff.parent.mon && eff.parent.mon.shiny);
    const appliedByPending = !!row.appliedByPending;
    const naturalShiny = !!(row.natural && row.natural.shiny);
    const berryShiny = !!(row.berry && row.berry.shiny);
    const needsFeed = berryShiny && !naturalShiny && !appliedByPending;
    // 颜色表示亲本类型：自然闪或喂果才闪都要上色（Spec §6.1），普通蛋无色。
    const anyShiny = !!(eff && eff.shiny) || naturalShiny || berryShiny;
    const color = anyShiny ? (parentShiny ? "gold" : "red") : null;
    return { color, needsFeed, appliedByPending };
  }

  function firstHatchOf(eggs) {
    let min = null;
    for (const egg of eggs || []) {
      const hatchAt = egg && egg.hatchAt;
      if (hatchAt == null) continue;
      if (min == null || hatchAt < min) min = hatchAt;
    }
    return min;
  }

  function planAt(plan) {
    return plan.windowEnd != null ? plan.windowEnd : plan.layAt;
  }

  function actionState(analysis, now) {
    if (!analysis || analysis.error) return { kind: "no-save" };
    if (!analysis.parents || !analysis.parents.length || analysis.ditto === false) {
      return { kind: "no-parents" };
    }
    if (analysis.paused) {
      return { kind: "paused", firstHatchAt: firstHatchOf(analysis.currentEggs) };
    }
    const plan = analysis.berryPlan && analysis.berryPlan[0];
    const stock = Math.max(0, +analysis.berryCount || 0);
    if (plan && stock > 0) {
      return {
        kind: "feed",
        k: plan.k,
        at: planAt(plan),
        windowStart: plan.windowStart,
        windowEnd: plan.windowEnd,
        stock,
      };
    }
    const pendingBx = Math.max(0, +analysis.pendingBx || 0);
    if (pendingBx > 0) {
      const row = analysis.timeline && analysis.timeline[0];
      return {
        kind: "pending",
        n: pendingBx,
        max: PENDING_MAX,
        at: row ? row.layAt : null,
        shiny: !!(row && row.effective && row.effective.shiny),
      };
    }
    if (plan) return { kind: "no-berries", at: planAt(plan) };
    return {
      kind: "no-opportunity",
      scanCount: analysis.timeline ? analysis.timeline.length : 0,
      stock,
    };
  }

  const clockFormat = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const weekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "short" });

  function formatClock(ms) {
    return clockFormat.format(new Date(ms));
  }

  function formatWeekdayTime(ms) {
    return weekdayFormat.format(new Date(ms)) + " " + formatClock(ms);
  }

  function formatRemain(ms) {
    if (ms == null || !Number.isFinite(ms)) return "—";
    if (ms <= 0) return "可孵化";
    const totalMinutes = Math.floor(ms / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h ? `${h}小时${m}分` : `${m}分`;
  }

  function searchSpecies(pokemon, query, limit = 8) {
    const q = String(query == null ? "" : query).trim();
    if (!q) return [];
    const qLower = q.toLowerCase();
    const seen = new Set();
    const results = [];
    for (const [rawId, entry] of Object.entries(pokemon || {})) {
      if (!entry) continue;
      const id = Number(rawId);
      if (seen.has(id)) continue;
      const name = String(entry.name || "");
      const key = String(entry.key || "");
      if (name.includes(q) || String(rawId).startsWith(q) || key.includes(qLower)) {
        seen.add(id);
        results.push({ id, name, key });
      }
    }
    results.sort((a, b) => a.id - b.id);
    return results.slice(0, Math.max(0, limit));
  }

  return { classify, actionState, formatClock, formatWeekdayTime, formatRemain, searchSpecies };
});
