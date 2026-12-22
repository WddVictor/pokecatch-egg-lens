(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchTraining = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const kinds = ["level", "rank"];
  const tiers = ["common", "uncommon", "rare", "legendary", "unique", "mega"];

  function upgraded(mon, kind) {
    return { ...mon, level: 100, xp: 0, rank: (mon.rank || 0) + Number(kind === "rank") };
  }

  // The filter applies only to investment targets. Each mode chooses its
  // baseline and all teammates from its ordinary unrestricted roster.
  function shortlist(mons, { tiers: selected = [], tierOf, eligible = () => true, score, group = mon => mon.id, limit = 3 }) {
    const filter = new Set(selected);
    const plan = { counts: {} };
    for (const kind of kinds) {
      const groups = new Map();
      for (const mon of mons) {
        if (!mon?.uid || !mon.id || !(mon.level > 0 && mon.level <= 100)) continue;
        if (kind === "level" ? mon.level >= 100 : mon.rank >= 5) continue;
        if (filter.size && !filter.has(tierOf(mon))) continue;
        const next = upgraded(mon, kind);
        if (!eligible(next, kind)) continue;
        const value = score(next, kind, mon);
        if (!Number.isFinite(value)) continue;
        const key = group(mon);
        const best = groups.get(key);
        if (!best || value > best.value || (value === best.value && mon.level > best.mon.level)) {
          groups.set(key, { mon, value });
        }
      }
      plan.counts[kind] = groups.size;
      plan[kind] = [...groups.values()].sort((a, b) => b.value - a.value)
        .slice(0, limit).map(row => row.mon);
    }
    return plan;
  }

  async function compare(plan, { evaluate, n = 1, scale = 1, onProgress, signal }) {
    const result = { level: [], rank: [], base: null, n, counts: plan.counts };
    const trained = new Map();
    const needsTraining = new Set([...plan.level, ...plan.rank].filter(m => m.level < 100).map(m => m.uid));
    const total = 1 + needsTraining.size + plan.rank.length;
    let completed = 0;
    function report() { onProgress?.({ stage: "training", completed, total }); }
    const value = score => typeof score === "number" ? score : score?.value;
    async function run(mon, kind) {
      signal?.throwIfAborted();
      const score = await evaluate(mon ? upgraded(mon, kind) : null, kind);
      signal?.throwIfAborted();
      completed++;
      report();
      return Number.isFinite(value(score)) ? score : null;
    }
    if (total === 1) return result;
    report();
    result.base = await run(null, "base");
    if (result.base == null) return result;
    for (const kind of kinds) {
      for (const mon of plan[kind]) {
        const { uid, id, level, rank = 0, shiny } = mon;
        // Ranking up also requires retraining. Charge only the extra rank
        // by comparing to this exact individual at level 100 in both runs.
        if (level < 100 && !trained.has(uid)) trained.set(uid, await run(mon, "level"));
        const before = kind === "rank" && level < 100 ? trained.get(uid) : result.base;
        const after = kind === "rank" ? await run(mon, kind) : trained.get(uid);
        if (before == null || after == null) continue;
        const delta = (value(after) - value(before)) * scale;
        result[kind].push({ uid, id, level, rank, shiny: !!shiny, n, before, after, delta });
      }
      result[kind].sort((a, b) => b.delta - a.delta);
      result[kind] = result[kind].slice(0, 3);
    }
    return result;
  }

  // Wild encounters index base species only. The client also raises a
  // non-legendary base to the minimum rarity of its Mega forms.
  function tierResolver(wild, data) {
    const indices = { ...wild.tierIndex };
    for (const mon of Object.values(data.pokemon)) {
      if (mon.unique) indices[mon.id] = 4;
      if (!mon.mega) continue;
      const base = data.pokemon[mon.base];
      if (!base || base.legendary || base.mythical) {
        indices[mon.id] = 5;
      } else {
        const total = Object.values(mon.stats).reduce((sum, stat) => sum + stat, 0);
        indices[mon.base] = Math.max(indices[mon.base] ?? 0, total >= 600 ? 2 : 1);
        indices[mon.id] = indices[mon.base];
      }
    }
    return mon => wild.tiers[indices[mon.id] ?? indices[data.pokemon[mon.id]?.base]]?.key;
  }

  return { tiers, shortlist, compare, tierResolver };
});
