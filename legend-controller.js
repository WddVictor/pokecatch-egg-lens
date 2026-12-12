(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchLegendController = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SETTINGS_KEY = "legendSettings";
  const limits = { seeds: [10, 60, 10], candidates: [1, 6, 1] };
  const REGIONS = new Set(["all", "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos"]);

  function bounded(name, value, fallback = limits[name][2]) {
    const [min, max] = limits[name];
    const number = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
    return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.trunc(number))) : fallback;
  }

  function normalized(name, value, fallback) {
    if (name === "region") return REGIONS.has(value) ? value : (fallback ?? "all");
    return bounded(name, value, fallback);
  }

  function create({ computeScan, computeZone, signature, targets = () => [], now = Date.now, storage, cache, onChange, retainHistory = false }) {
    let save = null;
    let saveKey = null;
    let targetRows = [];
    let results = {};
    let scanKey = null;
    const tierCache = new Map();
    let settings = { seeds: 10, candidates: 1, region: "all" };
    let status = "idle";
    let progress = null;
    let at = null;
    let error = null;
    let active = null;
    let writes = Promise.resolve();
    let storedCache = null;
    let cacheLoaded = false;
    let cacheApplied = false;
    let forceCompute = false;
    const editedSettings = new Set();
    let loadingSettings;

    if (storage?.get) {
      loadingSettings = (async () => {
        try {
          const stored = (await storage.get(SETTINGS_KEY))?.[SETTINGS_KEY];
          if (!stored) return;
          settings = Object.fromEntries(Object.keys(settings).map(name => [name,
            editedSettings.has(name) ? settings[name] : normalized(name, stored[name], name === "region" ? "all" : undefined),
          ]));
        } catch {
        }
      })().finally(() => {
        loadingSettings = null;
        maybeApplyCache();
        onChange?.();
      });
    }

    if (cache?.load) {
      Promise.resolve()
        .then(() => cache.load())
        .then(data => {
          storedCache = data;
          cacheLoaded = true;
          maybeApplyCache();
          onChange?.();
        })
        .catch(() => {
          cacheLoaded = true;
        });
    }

    function contextKey(key = saveKey) {
      return `${settings.candidates}:${key}`;
    }

    function withSeedCount(result, seeds) {
      if (!result) return null;
      const row = entry => {
        if (!entry) return null;
        if (!Array.isArray(entry.runs)) return entry.seeds == null || entry.seeds === seeds ? entry : null;
        if (entry.runs.length < seeds) return null;
        const runs = entry.runs.slice(0, seeds);
        return {
          ...entry,
          runs,
          seeds,
          wins: runs.filter(run => run.win).length,
          worstHp: runs.length ? Math.min(...runs.map(run => run.hp)) : 0,
          avgHp: runs.length ? runs.reduce((sum, run) => sum + run.hp, 0) / runs.length : 0,
        };
      };
      const teams = Array.isArray(result.teams) ? result.teams.map(row).filter(Boolean) : undefined;
      if (teams && teams.length !== result.teams.length) return null;
      const current = result.current ? row(result.current) : result.current;
      if (result.current && !current) return null;
      return { ...result, ...(teams ? { teams } : {}), ...(result.current ? { current } : {}) };
    }

    function maybeApplyCache() {
      if (cacheApplied || !cacheLoaded || !save || loadingSettings) return;
      cacheApplied = true;
      if (!Array.isArray(storedCache?.entries)) return;
      const key = contextKey();
      let applied = false;
      for (const entry of storedCache.entries) {
        if (entry.key !== key || entry.zone == null || entry.tier == null) continue;
        if (!withSeedCount(entry.result, settings.seeds)) continue;
        tierCache.set(`${entry.zone}/${entry.tier}`, { key, zone: entry.zone, tier: entry.tier, result: entry.result });
        results[entry.zone] = entry.result;
        applied = true;
      }
      if (!applied) return;
      scanKey = key;
      at = Number.isFinite(storedCache.at) ? storedCache.at : now();
      if (!active) status = "ready";
    }

    function forCache(result) {
      const row = entry => entry ? {
        ...entry,
        ...(Array.isArray(entry.runs)
          ? { runs: entry.runs.map(run => ({ win: !!run.win, hp: run.hp })) }
          : {}),
      } : entry;
      return {
        ...result,
        ...(Array.isArray(result?.teams) ? { teams: result.teams.map(row) } : {}),
        ...(result?.current ? { current: row(result.current) } : {}),
      };
    }

    function persistCache() {
      if (!cache?.save) return;
      const key = contextKey();
      const entries = [...tierCache.values()]
        .filter(entry => entry.key === key)
        .map(entry => ({ ...entry, result: forCache(entry.result) }));
      if (!entries.length) return;
      Promise.resolve(cache.save({ version: 1, at: at ?? now(), entries })).catch(() => {});
    }

    function resultTier(zone, result, rows) {
      return result.tier ?? rows.find(row => String(row.zone) === String(zone))?.nextTier;
    }

    function isHistorical(entry) {
      if (!retainHistory) return false;
      const target = targetRows.find(row => String(row.zone) === String(entry.zone));
      return target && (target.complete || entry.tier < target.nextTier);
    }

    function snapshot() {
      const key = contextKey();
      let stale = scanKey !== null && scanKey !== key;
      const resultsByTier = {};
      const assign = (zone, tier, result) => {
        if (tier != null) (resultsByTier[zone] ??= {})[tier] = withSeedCount(result, settings.seeds) ?? result;
      };
      for (const entry of tierCache.values()) {
        assign(entry.zone, entry.tier, entry.result);
        stale ||= !isHistorical(entry) && (entry.key !== key || !withSeedCount(entry.result, settings.seeds));
      }
      for (const [zone, result] of Object.entries(active?.partial ?? {})) assign(zone, resultTier(zone, result, active.rows), result);
      const normalized = Object.fromEntries(Object.entries(results)
        .map(([zone, result]) => [zone, withSeedCount(result, settings.seeds) ?? result]));
      return { status, targets: targetRows, results: { ...normalized, ...active?.partial }, resultsByTier, progress, at, stale, error, settings };
    }

    function cancel() {
      if (active) {
        const { abort } = active;
        active = null;
        status = at === null ? "idle" : "ready";
        progress = null;
        abort.abort();
      }
      return snapshot();
    }

    function syncSave(nextSave, asOf) {
      const rows = nextSave == null ? [] : targets(nextSave, asOf);
      const key = nextSave == null ? null : signature(nextSave, asOf);
      save = nextSave;
      targetRows = rows;
      if (key !== saveKey) {
        saveKey = key;
        error = null;
        if (!active) status = at === null ? "idle" : "ready";
      }
      maybeApplyCache();
    }

    function updateSave(nextSave) {
      syncSave(nextSave, now());
      return snapshot();
    }

    function setSetting(name, value) {
      const next = name === "region" ? (REGIONS.has(value) ? value : null) : bounded(name, value, null);
      if (next === null) return snapshot();
      editedSettings.add(name);
      if (next !== settings[name]) {
        settings = { ...settings, [name]: next };
        if (name === "candidates") forceCompute = true;
        cancel();
      }
      if (storage?.update || storage?.set) {
        const loaded = loadingSettings;
        writes = writes.then(async () => {
          if (loaded) await loaded;
          if (storage.update) {
            await storage.update(name, next);
          } else {
            const stored = storage.get ? (await storage.get(SETTINGS_KEY))?.[SETTINGS_KEY] : settings;
            await storage.set({ [SETTINGS_KEY]: { ...stored, [name]: next } });
          }
        }).catch(() => {});
      }
      return snapshot();
    }

    async function run(action, zone, tier, { force = false } = {}) {
      const asOf = now();
      syncSave(save, asOf);
      if (save == null) return snapshot();
      cancel();
      const startingSave = structuredClone(save);
      const startingKey = saveKey;
      const runState = { abort: new AbortController(), partial: {}, rows: targetRows };
      active = runState;
      status = "computing";
      error = null;
      const signal = runState.abort.signal;
      const publish = (update, partial) => {
        if (active !== runState) return;
        progress = { ...progress, ...update };
        runState.partial = { ...runState.partial, ...partial };
        onChange?.();
      };
      try {
        if (loadingSettings) await loadingSettings;
        if (active !== runState) return snapshot();
        const key = contextKey(startingKey);
        let computed = true;
        if (action === "scan") {
          const cached = {};
          if (!forceCompute) {
            for (const { zone, nextTier } of runState.rows) {
              const entry = tierCache.get(`${zone}/${nextTier}`);
              if (entry?.key !== key) continue;
              const result = withSeedCount(entry.result, settings.seeds);
              if (result) cached[zone] = result;
            }
          }
          const scanned = await computeScan(startingSave, settings, publish, { asOf, signal, cached, ...(force && { force }) });
          if (active !== runState) return snapshot();
          results = { ...cached, ...runState.partial, ...scanned };
          scanKey = key;
          forceCompute = false;
          for (const [zoneKey, entry] of tierCache) {
            if (entry.key !== key && !isHistorical(entry)) tierCache.delete(zoneKey);
          }
          for (const [zone, result] of Object.entries(results)) {
            const tier = resultTier(zone, result, runState.rows);
            if (tier != null) tierCache.set(`${zone}/${tier}`, { key, zone, tier, result });
          }
        } else {
          const zoneKey = `${zone}/${tier}`;
          const cached = tierCache.get(zoneKey);
          const current = cached?.key === key ? (withSeedCount(cached.result, settings.seeds) || {}) : {};
          let result = current;
          const forced = forceCompute && action === "recommend";
          computed = forced || !Object.hasOwn(current, action === "evaluate" ? "current" : "teams");
          if (computed) {
            const publishZone = (update, partial) => publish(update, partial?.[zone]
              ? { [zone]: { ...current, ...partial[zone], tier } } : undefined);
            const patch = await computeZone(startingSave, zone, tier, settings, publishZone, { action, asOf, signal });
            if (active !== runState) return snapshot();
            result = { ...current, ...patch, tier };
            tierCache.set(zoneKey, { key, zone, tier, result });
            if (action === "recommend") forceCompute = false;
          }
          results = { ...results, [zone]: result };
        }
        if (computed) {
          at = now();
          persistCache();
        }
        status = "ready";
      } catch (failure) {
        if (active !== runState) return snapshot();
        status = "error";
        error = failure?.message || String(failure || "计算失败");
      }
      active = null;
      progress = null;
      return snapshot();
    }

    return {
      updateSave, scan: options => run("scan", undefined, undefined, options),
      evaluate: (zone, tier) => run("evaluate", zone, Number(tier)),
      recommend: (zone, tier) => run("recommend", zone, Number(tier)),
      setSeeds: value => setSetting("seeds", value), setCandidates: value => setSetting("candidates", value),
      setRegion: value => setSetting("region", value),
      cancel, snapshot,
    };
  }

  return { create };
});
