(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchLegendController = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SETTINGS_KEY = "legendSettings";
  const PREVIEW_SEEDS = 5;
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
    let cacheLoaded = !cache?.load;
    let cacheApplied = false;
    let cacheWritePending = false;
    let cacheWrite = null;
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
      const finish = data => {
        storedCache = data;
        cacheLoaded = true;
        maybeApplyCache();
        onChange?.();
      };
      Promise.resolve()
        .then(() => cache.load())
        .then(finish, () => finish(null));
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
      let result = entry.result;
      if (result?.previousTeams && entry.key !== contextKey()) {
        const { previousTeams, ...rest } = result;
        result = rest;
      }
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

    const teamRuns = entry => entry?.leagueRuns ?? entry?.runs;
    const sampleCount = entry => teamRuns(entry)?.length ?? entry?.seeds ?? 0;
    const teamSampleCount = teams => teams?.length ? Math.min(...teams.map(sampleCount)) : 0;

    function teamAtSeedCount(entry, seeds) {
      if (!entry) return null;
      const source = teamRuns(entry);
      if (!Array.isArray(source)) return entry.seeds == null || entry.seeds === seeds ? entry : null;
      if (source.length < seeds) return null;
      const runs = source.slice(0, seeds);
      if (Array.isArray(entry.leagueRuns) || Object.hasOwn(entry, "clears")) {
        const failures = new Map();
        let clears = 0;
        for (const run of runs) {
          if (run.cleared) clears++;
          else failures.set(run.furthest, (failures.get(run.furthest) ?? 0) + 1);
        }
        const mostCommonFurthest = [...failures].sort((left, right) => right[1] - left[1] || left[0] - right[0])[0]?.[0]
          ?? runs[0]?.furthest ?? entry.mostCommonFurthest;
        return { ...entry, [entry.leagueRuns ? "leagueRuns" : "runs"]: runs, seeds, clears, mostCommonFurthest,
          worstHp: runs.length ? Math.min(...runs.map(run => run.worstHp)) : 0,
          avgHp: runs.length ? runs.reduce((sum, run) => sum + run.avgHp, 0) / runs.length : 0 };
      }
      return { ...entry, runs, seeds, wins: runs.filter(run => run.win).length,
        worstHp: runs.length ? Math.min(...runs.map(run => run.hp)) : 0,
        avgHp: runs.length ? runs.reduce((sum, run) => sum + run.hp, 0) / runs.length : 0 };
    }

    function withSeedCount(result, seeds) {
      if (!result) return null;
      const row = entry => teamAtSeedCount(entry, seeds);
      const teams = Array.isArray(result.teams) ? result.teams.map(row).filter(Boolean) : undefined;
      if (teams && teams.length !== result.teams.length) return null;
      const current = result.current ? row(result.current) : result.current;
      if (result.current && !current) return null;
      return { ...result, ...(teams ? { teams } : {}), ...(result.current ? { current } : {}) };
    }

    function preserveSamples(runState, zone, result) {
      if (!Array.isArray(result.teams)) return result;
      const tier = resultTier(zone, result, runState.rows);
      const entry = tierCache.get(`${zone}/${tier}`);
      const previous = entry?.key === runState.key ? entry.result : null;
      if (!runState.preview) {
        if (!previous?.teams?.length || result.preview) return result;
        const teams = result.teams.map(team => {
          if (!Array.isArray(team?.order)) return team;
          const match = previous.teams.find(row => row.order?.length === team.order.length
            && row.order.every((uid, index) => uid === team.order[index]));
          return sampleCount(match) > sampleCount(team) ? match : team;
        });
        return teams.every((team, index) => team === result.teams[index]) ? result : { ...result, teams };
      }
      const retained = teamSampleCount(previous?.teams) > teamSampleCount(result.teams) ? previous.teams : result.teams;
      const teams = retained.map(entry => {
        const count = sampleCount(entry);
        return entry && count !== entry.seeds ? teamAtSeedCount(entry, count) ?? entry : entry;
      });
      const { preview, ...recommendation } = result;
      const evaluation = Object.hasOwn(result, "current") ? {} : cachedEvaluation(entry, runState.saveKey, runState.save);
      return { ...evaluation, ...recommendation, teams, ...(teamSampleCount(teams) < settings.seeds && { preview: true }) };
    }

    // V1 keys include both the page build and the client SHA used to generate
    // battle data. Only those two fields may differ for a roster-only restore.
    function previousRoster(entry, key, members) {
      const prefix = /^([1-6]):[a-f0-9]{10}:\["[a-f0-9]{64}",\[\],(?=\{)/;
      if (!save.trainer?.id || !prefix.test(key) || !prefix.test(entry.key)
        || entry.key.replace(prefix, "$1:") !== key.replace(prefix, "$1:")) return null;
      const rows = entry.result?.teams ?? entry.result?.previousTeams;
      if (!Array.isArray(rows)) return null;
      const previousTeams = [];
      for (const row of rows) {
        const order = row?.order;
        if (!Array.isArray(order) || !order.length || order.length > 6 || new Set(order).size !== order.length
          || !Array.isArray(row.team) || row.team.length !== order.length) continue;
        const team = row.team.map(mon => members.get(mon?.uid));
        if (team.some((mon, i) => !mon || mon.id !== row.team[i].id || !order.includes(mon.uid))
          || new Set(team).size !== order.length) continue;
        previousTeams.push({ team, order });
      }
      return previousTeams.length ? { tier: entry.tier, previousTeams } : null;
    }

    function maybeApplyCache() {
      if (cacheApplied || !cacheLoaded || !save || loadingSettings) return;
      if (saveParts && Object.hasOwn(saveParts, "游戏版本") && !saveParts["游戏版本"]) return;
      cacheApplied = true;
      const key = contextKey();
      const liveZones = new Set(Object.keys(results));
      let members;
      let applied = false;
      for (const entry of Array.isArray(storedCache?.entries) ? storedCache.entries : []) {
        if (typeof entry.key !== "string" || entry.zone == null || entry.tier == null) continue;
        let result = entry.key === key ? currentResult(entry) : cachedEvaluation(entry, saveKey);
        if (entry.key !== key && !Object.hasOwn(result, "current")) {
          members ??= new Map((save.mons || []).filter(mon => mon?.uid && Number(mon.level) === 100)
            .map(mon => [mon.uid, mon]));
          result = previousRoster(entry, key, members);
        }
        if (!result || !Object.keys(result).length) continue;
        const zoneKey = `${entry.zone}/${entry.tier}`;
        const live = tierCache.get(zoneKey);
        if (live) {
          if (live.key !== key) continue;
          const combined = { ...result, ...live.result };
          if (combined.teams) delete combined.previousTeams;
          if (teamSampleCount(result.teams) > teamSampleCount(live.result.teams)) {
            combined.teams = result.teams;
            if (result.preview || (live.result.preview && teamSampleCount(result.teams) < settings.seeds)) combined.preview = true;
            else delete combined.preview;
          }
          const evaluationKey = Object.hasOwn(live.result, "current") ? live.evaluationKey : entry.evaluationKey;
          tierCache.set(zoneKey, { ...live, evaluationKey, result: combined });
          if (resultTier(entry.zone, results[entry.zone] ?? {}, targetRows) === entry.tier) results[entry.zone] = combined;
        } else {
          tierCache.set(zoneKey, { ...entry, key, result });
          if (!liveZones.has(String(entry.zone))) results[entry.zone] = result;
        }
        applied = true;
      }
      if (applied && at === null) {
        scanParts = storedCache.parts && typeof storedCache.parts === "object" ? storedCache.parts : null;
        at = Number.isFinite(storedCache.at) ? storedCache.at : now();
        if (!active) status = "ready";
      }
      if (cacheWritePending) persistCache();
    }

    function forCache(result) {
      const row = entry => entry ? {
        ...entry,
        ...(Array.isArray(entry.runs) && !Object.hasOwn(entry, "clears")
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
      if (!cacheLoaded) {
        cacheWritePending = true;
        return;
      }
      cacheWritePending = false;
      const key = contextKey();
      const entries = [...tierCache.values()]
        .filter(entry => entry.key === key)
        .map(entry => ({ ...entry, result: forCache(entry.result) }));
      if (!entries.length) return;
      const data = {
        version: 1, at: at ?? now(), ...(scanParts ? { parts: scanParts } : {}), entries,
      };
      const write = async () => cache.save(data);
      const pending = (cacheWrite ? cacheWrite.then(write) : write()).catch(() => {});
      cacheWrite = pending;
      pending.then(() => {
        if (cacheWrite === pending) cacheWrite = null;
      });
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
      const { preview, ...visible } = result;
      const asPreview = preview && teamSampleCount(result.teams) < settings.seeds;
      return { ...visible,
        ...(asPreview && { preview: true }),
        ...(Array.isArray(result.teams) && !asPreview ? withSeedCount({ teams: result.teams }, settings.seeds) : {}),
        ...(Object.hasOwn(result, "current") ? withSeedCount({ current: result.current }, settings.seeds) : {}),
      };
    }

    function scannablePairs(rows) {
      return JSON.stringify(rows.filter(row => !row.complete && (row.boss != null || row.members?.length))
        .map(({ zone, nextTier }) => [zone, nextTier]).sort());
    }

    function staleTeams(result, entryKey, key) {
      return Array.isArray(result.teams) && (entryKey !== key
        || (!result.preview && !withSeedCount({ teams: result.teams }, settings.seeds)));
    }

    function snapshot() {
      const key = contextKey();
      const coverage = scanCoverage.get(settings.region);
      const targets = targetRows.filter(row => matchesRegion(row, settings.region));
      let stale = !!coverage && (coverage.key !== key || coverage.pairs !== scannablePairs(targets));
      const scanTiers = new Map(targets.filter(row => !row.complete).map(row => [String(row.zone), row.nextTier]));
      const resultsByTier = {};
      const staleTeamsByTier = {};
      const staleCurrentByTier = {};
      const assign = (zone, tier, result) => {
        if (tier != null) (resultsByTier[zone] ??= {})[tier] = displayResult(result);
      };
      for (const entry of tierCache.values()) {
        const visible = currentResult(entry);
        assign(entry.zone, entry.tier, visible);
        if (visible?.current && !Object.hasOwn(cachedEvaluation(entry, saveKey), "current")) {
          (staleCurrentByTier[entry.zone] ??= {})[entry.tier] = true;
        }
        if (staleTeams(entry.result, entry.key, key)) {
          (staleTeamsByTier[entry.zone] ??= {})[entry.tier] = true;
        }
      }
      const partial = {};
      for (const [zone, result] of Object.entries(active?.partial ?? {})) {
        const tier = resultTier(zone, result, active.rows);
        const visible = currentResult(entryOf(zone, tier, active.key, result, active.save));
        partial[zone] = displayResult(visible);
        assign(zone, tier, visible);
        if (tier != null && visible?.current) {
          (staleCurrentByTier[zone] ??= {})[tier] = active.saveKey !== saveKey;
        }
        if (tier != null && Array.isArray(result.teams)) {
          if (staleTeams(result, active.key, key)) (staleTeamsByTier[zone] ??= {})[tier] = true;
          else if (staleTeamsByTier[zone]) delete staleTeamsByTier[zone][tier];
        }
      }
      stale ||= [...scanTiers].some(([zone, tier]) => staleTeamsByTier[zone]?.[tier]);
      const normalized = Object.fromEntries(Object.entries(results)
        .map(([zone, result]) => {
          const entry = tierCache.get(`${zone}/${resultTier(zone, result, targetRows)}`);
          return [zone, displayResult(currentResult({ zone, key: entry?.key, evaluationKey: entry?.evaluationKey, result }))];
        }));
      const staleParts = stale ? diffParts(coverage?.parts ?? scanParts, contextParts()) : [];
      return { status, targets, results: { ...normalized, ...partial }, resultsByTier,
        staleTeamsByTier, staleCurrentByTier, progress, at, stale, staleParts, error, settings };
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

    async function run(action, zone, tier, { force = false, preview = false } = {}) {
      const asOf = now();
      syncSave(save, asOf);
      if (save == null) return snapshot();
      cancel();
      const startingSave = structuredClone(save);
      const startingKey = saveKey;
      const runState = { abort: new AbortController(), partial: {}, complete: new Set(), rows: targetRows,
        save: startingSave, saveKey: startingKey, key: null, parts: null, preview: preview === true };
      active = runState;
      status = "computing";
      error = null;
      const signal = runState.abort.signal;
      let reused = false;
      const markCached = () => { reused = true; };
      const publish = (update, partial) => {
        if (active !== runState) return;
        progress = { ...progress, ...update };
        if (partial) {
          for (const [zone, result] of Object.entries(partial)) {
            runState.partial[zone] = preserveSamples(runState, zone, result);
          }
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
          const scanSettings = runState.preview ? { ...settings, seeds: PREVIEW_SEEDS } : settings;
          const cached = {};
          for (const row of runState.rows) {
            if (runState.preview && (row.complete || !matchesRegion(row, region))) continue;
            const { zone, nextTier } = row;
            const entry = tierCache.get(`${zone}/${nextTier}`);
            const evaluation = cachedEvaluation(entry, startingKey, startingSave);
            const recommendation = entry?.result?.teams;
            const short = entry?.result?.preview && teamSampleCount(recommendation) < scanSettings.seeds;
            const reusable = !forceCompute && entry?.key === key && Array.isArray(recommendation) && (!short || runState.preview)
              ? runState.preview && teamSampleCount(recommendation) >= PREVIEW_SEEDS
                ? { teams: recommendation }
                : withSeedCount({ teams: recommendation }, scanSettings.seeds) : null;
            if (reusable || Object.hasOwn(evaluation, "current")) {
              cached[zone] = { ...evaluation, ...reusable, tier: nextTier };
            }
          }
          const scanned = await computeScan(startingSave, scanSettings, publish, { asOf, signal, cached, markCached, ...(force && { force }) });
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
            results[zone] = preserveSamples(runState, zone, result);
            const tier = resultTier(zone, result, runState.rows);
            if (tier == null) continue;
            const zoneKey = `${zone}/${tier}`;
            const previous = tierCache.get(zoneKey);
            const reused = previous?.key === key && Array.isArray(result.teams) && result.teams === cached[zone]?.teams;
            if (reused && !runState.preview) results[zone] = { ...result, teams: previous.result.teams };
            tierCache.set(zoneKey, entryOf(zone, tier, key, results[zone], startingSave));
          }
        } else {
          const zoneKey = `${zone}/${tier}`;
          const cached = tierCache.get(zoneKey);
          const current = cached?.key === key ? currentResult(cached, startingSave) : cachedEvaluation(cached, startingKey, startingSave);
          let result = current;
          const forced = action === "recommend"
            && (forceCompute || (current.preview && teamSampleCount(current.teams) < settings.seeds));
          const field = action === "evaluate" ? "current" : "teams";
          computed = forced || !Object.hasOwn(current, field) || !withSeedCount({ [field]: current[field] }, settings.seeds);
          if (computed) {
            const mergeZone = patch => {
              const combined = { ...current, ...patch, tier };
              if (action === "recommend" && Array.isArray(patch.teams)) {
                delete combined.preview;
                delete combined.previousTeams;
              }
              return combined;
            };
            const publishZone = (update, partial) => publish(update, partial?.[zone]
              ? { [zone]: mergeZone(partial[zone]) } : undefined);
            const patch = await computeZone(startingSave, zone, tier, settings, publishZone, { action, asOf, signal, markCached });
            if (active !== runState) return snapshot();
            result = preserveSamples(runState, zone, mergeZone(patch));
            tierCache.set(zoneKey, entryOf(zone, tier, key, result, startingSave));
            if (action === "recommend") forceCompute = false;
          }
          results = { ...results, [zone]: result };
        }
        if (computed) {
          at = now();
          persistCache();
        } else markCached();
        status = "ready";
      } catch (failure) {
        if (active !== runState) return snapshot();
        status = "error";
        error = failure?.message || String(failure || "计算失败");
      }
      active = null;
      progress = null;
      return status === "ready" && reused ? { ...snapshot(), cached: true } : snapshot();
    }

    return {
      updateSave, scan: options => run("scan", undefined, undefined, options),
      evaluate: (zone, tier) => run("evaluate", zone, Number(tier)),
      recommend: (zone, tier) => run("recommend", zone, Number(tier)),
      setSeeds: value => setSetting("seeds", value), setCandidates: value => setSetting("candidates", value),
      setRegion: value => setSetting("region", value),
      setSort: value => setSetting("sort", value),
      cancel, snapshot, readProgress: () => progress,
    };
  }

  return { create };
});
