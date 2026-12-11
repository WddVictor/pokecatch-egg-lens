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

  function create({ computeScan, computeZone, signature, targets = () => [], now = Date.now, storage, onChange }) {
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
        onChange?.();
      });
    }

    function contextKey(key = saveKey) {
      return `${settings.seeds}/${settings.candidates}/${settings.region}:${key}`;
    }

    function resultTier(zone, result, rows) {
      return result.tier ?? rows.find(row => row.zone === Number(zone))?.nextTier;
    }

    function snapshot() {
      const key = contextKey();
      let stale = scanKey !== null && scanKey !== key;
      const resultsByTier = {};
      const assign = (zone, tier, result) => {
        if (tier != null) (resultsByTier[zone] ??= {})[tier] = result;
      };
      for (const entry of tierCache.values()) {
        assign(entry.zone, entry.tier, entry.result);
        stale ||= entry.key !== key;
      }
      for (const [zone, result] of Object.entries(active?.partial ?? {})) assign(zone, resultTier(zone, result, active.rows), result);
      return { status, targets: targetRows, results: { ...results, ...active?.partial }, resultsByTier, progress, at, stale, error, settings };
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
      const key = nextSave == null ? null : `${JSON.stringify([new Date(asOf).toDateString(), rows])}:${signature(nextSave, asOf)}`;
      save = nextSave;
      targetRows = rows;
      if (key !== saveKey) {
        saveKey = key;
        error = null;
        if (!active) status = at === null ? "idle" : "ready";
      }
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

    async function run(action, zone, tier) {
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
          const scanned = await computeScan(startingSave, settings, publish, { asOf, signal });
          if (active !== runState) return snapshot();
          results = { ...runState.partial, ...scanned };
          scanKey = key;
          for (const [zoneKey, entry] of tierCache) {
            if (entry.key !== key) tierCache.delete(zoneKey);
          }
          for (const [zone, result] of Object.entries(results)) {
            const tier = resultTier(zone, result, runState.rows);
            if (tier != null) tierCache.set(`${zone}/${tier}`, { key, zone, tier, result });
          }
        } else {
          const zoneKey = `${zone}/${tier}`;
          const cached = tierCache.get(zoneKey);
          const current = cached?.key === key ? cached.result : {};
          let result = current;
          computed = !Object.hasOwn(current, action === "evaluate" ? "current" : "teams");
          if (computed) {
            const publishZone = (update, partial) => publish(update, partial?.[zone]
              ? { [zone]: { ...current, ...partial[zone], tier } } : undefined);
            const patch = await computeZone(startingSave, zone, tier, settings, publishZone, { action, asOf, signal });
            if (active !== runState) return snapshot();
            result = { ...current, ...patch, tier };
            tierCache.set(zoneKey, { key, zone, tier, result });
          }
          results = { ...results, [zone]: result };
        }
        if (computed) at = now();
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
      updateSave, scan: () => run("scan"),
      evaluate: (zone, tier) => run("evaluate", Number(zone), Number(tier)),
      recommend: (zone, tier) => run("recommend", Number(zone), Number(tier)),
      setSeeds: value => setSetting("seeds", value), setCandidates: value => setSetting("candidates", value),
      setRegion: value => setSetting("region", value),
      cancel, snapshot,
    };
  }

  return { create };
});
