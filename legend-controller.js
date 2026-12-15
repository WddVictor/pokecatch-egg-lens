(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchLegendController = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SETTINGS_KEY = "legendSettings";
  const limits = { seeds: [10, 60, 10], candidates: [1, 6, 1] };
  const REGIONS = new Set(["all", "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "mega"]);
  const SORTS = new Set(["region", "win-desc", "win-asc"]);

  function bounded(name, value, fallback = limits[name][2]) {
    const [min, max] = limits[name];
    const number = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
    return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.trunc(number))) : fallback;
  }

  function normalized(name, value, fallback) {
    if (name === "region") return REGIONS.has(value) ? value : fallback;
    if (name === "sort") return SORTS.has(value) ? value : fallback;
    return bounded(name, value, fallback);
  }

  function create({ computeScan, computeZone, signature, evaluationSignature, targets = () => [], now = Date.now,
    matchesRegion = (target, region) => region === "all" ? target?.region !== "mega" : target?.region === region,
    storage, cache, onChange, retainHistory = false }) {
    let save = null;
    let saveKey = null;
    let saveParts = null;
    let targetRows = [];
    let results = {};
    let scanParts = null;
    const scanCoverage = new Map();
    const tierCache = new Map();
    let settings = { seeds: 10, candidates: 1, region: "all", sort: "region" };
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
            editedSettings.has(name) ? settings[name] : normalized(name, stored[name], settings[name]),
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

    function contextParts() {
      if (!saveParts) return null;
      return { ...saveParts, "推荐队数": String(settings.candidates) };
    }

    function diffParts(before, after) {
      if (!before || !after) return [];
      return [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter(key => before[key] !== after[key])
        .map(key => key === "推荐队数"
          ? `${key}（${before[key] ?? "?"}→${after[key] ?? "?"}）` : key);
    }

    function entryOf(zone, tier, key, result, sourceSave) {
      const evaluationKey = evaluationSignature && Object.hasOwn(result, "current")
        ? evaluationSignature(sourceSave, zone) : undefined;
      return { zone, tier, key, result, ...(evaluationKey !== undefined && { evaluationKey }) };
    }

    function currentResult(entry, sourceSave = save) {
      const result = entry.result;
      if (!evaluationSignature || !result || !Object.hasOwn(result, "current")
        || (sourceSave && entry.evaluationKey === evaluationSignature(sourceSave, entry.zone))) return result;
      const { current, warnings, ...recommendation } = result;
      return recommendation;
    }

    function cachedEvaluation(entry, key, sourceSave) {
      if (!entry?.result || typeof entry.key !== "string" || entry.key.slice(entry.key.indexOf(":") + 1) !== String(key)
        || !Object.hasOwn(entry.result, "current")) return {};
      const result = currentResult(entry, sourceSave);
      if (!Object.hasOwn(result, "current")) return {};
      const { current, warnings } = result;
      return { current, ...(warnings !== undefined ? { warnings } : {}) };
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
        if (typeof entry.key !== "string" || entry.zone == null || entry.tier == null) continue;
        const result = entry.key === key ? currentResult(entry) : cachedEvaluation(entry, saveKey);
        if (!result || !Object.keys(result).length) continue;
        tierCache.set(`${entry.zone}/${entry.tier}`, { ...entry, key, result });
        results[entry.zone] = result;
        applied = true;
      }
      if (!applied) return;
      scanParts = storedCache.parts && typeof storedCache.parts === "object" ? storedCache.parts : null;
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
      Promise.resolve(cache.save({
        version: 1, at: at ?? now(), ...(scanParts ? { parts: scanParts } : {}), entries,
      })).catch(() => {});
    }

    function resultTier(zone, result, rows) {
      return result.tier ?? rows.find(row => String(row.zone) === String(zone))?.nextTier;
    }

    function isHistorical(entry) {
      if (!retainHistory) return false;
      const target = targetRows.find(row => String(row.zone) === String(entry.zone));
      return target && (target.complete || entry.tier < target.nextTier);
    }

    function displayResult(result) {
      return { ...result,
        ...(Array.isArray(result.teams) ? withSeedCount({ teams: result.teams }, settings.seeds) : {}),
        ...(Object.hasOwn(result, "current") ? withSeedCount({ current: result.current }, settings.seeds) : {}),
      };
    }

    function scannablePairs(rows) {
      return JSON.stringify(rows.filter(row => !row.complete && row.boss != null)
        .map(({ zone, nextTier }) => [zone, nextTier]).sort());
    }

    function snapshot() {
      const key = contextKey();
      const coverage = scanCoverage.get(settings.region);
      const targets = targetRows.filter(row => matchesRegion(row, settings.region));
      let stale = !!coverage && (coverage.key !== key || coverage.pairs !== scannablePairs(targets));
      const scanTiers = new Map(targets.filter(row => !row.complete).map(row => [String(row.zone), row.nextTier]));
      const resultsByTier = {};
      const staleTeamsByTier = {};
      const assign = (zone, tier, result) => {
        if (tier != null) (resultsByTier[zone] ??= {})[tier] = displayResult(result);
      };
      for (const entry of tierCache.values()) {
        assign(entry.zone, entry.tier, currentResult(entry));
        if (Array.isArray(entry.result.teams) &&
          (entry.key !== key || !withSeedCount({ teams: entry.result.teams }, settings.seeds))) {
          (staleTeamsByTier[entry.zone] ??= {})[entry.tier] = true;
          stale ||= scanTiers.get(String(entry.zone)) === entry.tier;
        }
      }
      const partial = {};
      for (const [zone, result] of Object.entries(active?.partial ?? {})) {
        const tier = resultTier(zone, result, active.rows);
        partial[zone] = currentResult(entryOf(zone, tier, active.key, result, active.save));
        assign(zone, tier, partial[zone]);
        if (tier != null && Array.isArray(result.teams)) {
          (staleTeamsByTier[zone] ??= {})[tier] = active.key !== key || !withSeedCount({ teams: result.teams }, settings.seeds);
        }
      }
      const normalized = Object.fromEntries(Object.entries(results)
        .map(([zone, result]) => {
          const entry = tierCache.get(`${zone}/${resultTier(zone, result, targetRows)}`);
          return [zone, displayResult(currentResult({ zone, evaluationKey: entry?.evaluationKey, result }))];
        }));
      const staleParts = stale ? diffParts(coverage?.parts ?? scanParts, contextParts()) : [];
      return { status, targets, results: { ...normalized, ...partial }, resultsByTier,
        staleTeamsByTier, progress, at, stale, staleParts, error, settings };
    }

    function cancel() {
      if (active) {
        const runState = active;
        active = null;
        commitCompleted(runState);
        status = at === null ? "idle" : "ready";
        progress = null;
        runState.abort.abort();
      }
      return snapshot();
    }

    function commitCompleted(runState) {
      const entries = Object.entries(runState.partial || {});
      if (!entries.length) return;
      let cached = false;
      for (const [zone, result] of entries) {
        if (!runState.complete.has(zone) || !runState.key) continue;
        results = { ...results, [zone]: result };
        const tier = resultTier(zone, result, runState.rows);
        if (tier == null) continue;
        tierCache.set(`${zone}/${tier}`, entryOf(zone, tier, runState.key, result, runState.save));
        cached = true;
      }
      if (cached) {
        at = now();
        persistCache();
      }
    }

    function syncSave(nextSave, asOf) {
      const rows = nextSave == null ? [] : targets(nextSave, asOf);
      const next = nextSave == null ? null : signature(nextSave, asOf, rows);
      const info = next && typeof next === "object" && typeof next.key === "string"
        ? { key: next.key, parts: next.parts || null }
        : { key: next, parts: null };
      save = nextSave;
      targetRows = rows;
      if (info.key !== saveKey) {
        saveKey = info.key;
        saveParts = info.parts;
        error = null;
        if (!active) status = at === null ? "idle" : "ready";
      } else if (info.parts) {
        saveParts = info.parts;
      }
      maybeApplyCache();
    }

    function updateSave(nextSave) {
      syncSave(nextSave, now());
      return snapshot();
    }

    function setSetting(name, value) {
      const next = normalized(name, value, null);
      if (next === null) return snapshot();
      editedSettings.add(name);
      if (next !== settings[name]) {
        settings = { ...settings, [name]: next };
        if (name === "candidates") forceCompute = true;
        if (name !== "sort") cancel();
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
      const runState = { abort: new AbortController(), partial: {}, complete: new Set(), rows: targetRows,
        save: startingSave, key: null, parts: null };
      active = runState;
      status = "computing";
      error = null;
      const signal = runState.abort.signal;
      const publish = (update, partial) => {
        if (active !== runState) return;
        progress = { ...progress, ...update };
        if (partial) {
          runState.partial = { ...runState.partial, ...partial };
          const zones = Object.keys(partial);
          const target = update?.zone ?? update?.region;
          if (target != null && Number.isInteger(update.teamCompleted) && update.teamCompleted === update.teamTotal) {
            for (const zone of zones) {
              if (String(zone) === String(target)) runState.complete.add(String(zone));
            }
          } else if (target == null && update?.done != null) {
            for (const zone of zones) runState.complete.add(String(zone));
          }
        }
        onChange?.();
      };
      try {
        if (loadingSettings) await loadingSettings;
        if (active !== runState) return snapshot();
        runState.parts = contextParts();
        const key = contextKey(startingKey);
        runState.key = key;
        let computed = true;
        if (action === "scan") {
          const region = settings.region;
          const cached = {};
          for (const { zone, nextTier } of runState.rows) {
            const entry = tierCache.get(`${zone}/${nextTier}`);
            const evaluation = cachedEvaluation(entry, startingKey, startingSave);
            const recommendation = entry?.result?.teams;
            const reusable = !forceCompute && entry?.key === key && Array.isArray(recommendation)
              ? withSeedCount({ teams: recommendation }, settings.seeds) : null;
            if (reusable || Object.hasOwn(evaluation, "current")) {
              cached[zone] = { ...evaluation, ...reusable, tier: nextTier };
            }
          }
          const scanned = await computeScan(startingSave, settings, publish, { asOf, signal, cached, ...(force && { force }) });
          if (active !== runState) return snapshot();
          results = { ...cached, ...runState.partial, ...scanned };
          scanParts = runState.parts;
          const coveredRegions = region === "all" ? [...REGIONS].filter(value => value !== "mega") : [region];
          for (const coveredRegion of coveredRegions) {
            const rows = runState.rows.filter(row => matchesRegion(row, coveredRegion));
            scanCoverage.set(coveredRegion, { key, parts: runState.parts, pairs: scannablePairs(rows) });
          }
          forceCompute = false;
          for (const [zoneKey, entry] of tierCache) {
            if (entry.key !== key && !isHistorical(entry)) tierCache.delete(zoneKey);
          }
          for (const [zone, result] of Object.entries(results)) {
            const tier = resultTier(zone, result, runState.rows);
            if (tier == null) continue;
            const zoneKey = `${zone}/${tier}`;
            const previous = tierCache.get(zoneKey);
            const reused = previous?.key === key && Array.isArray(result.teams) && result.teams === cached[zone]?.teams;
            if (reused) results[zone] = { ...result, teams: previous.result.teams };
            tierCache.set(zoneKey, entryOf(zone, tier, key, results[zone], startingSave));
          }
        } else {
          const zoneKey = `${zone}/${tier}`;
          const cached = tierCache.get(zoneKey);
          const current = cached?.key === key ? currentResult(cached, startingSave) : cachedEvaluation(cached, startingKey, startingSave);
          let result = current;
          const forced = forceCompute && action === "recommend";
          const field = action === "evaluate" ? "current" : "teams";
          computed = forced || !Object.hasOwn(current, field) || !withSeedCount({ [field]: current[field] }, settings.seeds);
          if (computed) {
            const publishZone = (update, partial) => publish(update, partial?.[zone]
              ? { [zone]: { ...current, ...partial[zone], tier } } : undefined);
            const patch = await computeZone(startingSave, zone, tier, settings, publishZone, { action, asOf, signal });
            if (active !== runState) return snapshot();
            result = { ...current, ...patch, tier };
            tierCache.set(zoneKey, entryOf(zone, tier, key, result, startingSave));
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
      setSort: value => setSetting("sort", value),
      cancel, snapshot,
    };
  }

  return { create };
});
