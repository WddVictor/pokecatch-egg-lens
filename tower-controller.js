(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./save-signature.js"));
  else root.PokecatchTower = factory(root.PokecatchSaveSignature);
})(typeof self !== "undefined" ? self : this, function ({ arceusRoster }) {
  const CACHE = "towerAssessmentV5";
  const TIERS = ["common", "uncommon", "rare", "legendary", "unique", "mega"];

  function weekOf(at) {
    const date = new Date(at);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }

  function signature(save, build, at) {
    // Preserve source order for ties. Tower copies these fields and starts at full HP.
    const mons = [...save.mons, ...(save.under?.slots || []).flatMap(s => s?.mons || [])];
    const shinyMons = [...mons, ...(save.pension?.mons || []).map(slot => slot?.mon)].filter(mon => mon?.shiny);
    const legacy = shinyMons.some(mon => !mon.ot && mon.caughtAt < Date.UTC(2026, 9, 27));
    const shiny = shinyMons.length ? Object.keys(save.dex || {}).filter(id => save.dex[id]?.shiny) : [];
    const arceus = arceusRoster(save);
    return JSON.stringify([
      build,
      weekOf(at),
      save.trainer?.id,
      save.link?.to,
      save.autoSwitch !== false,
      shiny,
      shinyMons.map(mon => [mon.id, !!save.dex?.[mon.id], !mon.ot && mon.caughtAt < Date.UTC(2026, 9, 27)]),
      legacy ? Object.keys(save.dex || {}) : null,
      save.mons.length,
      mons.map(m => [m.uid, m.id, m.reg, m.level, !!m.shiny, m.rank || 0, m.taste, m.ban]),
      ...(arceus.some(group => group.length) ? [arceus] : []),
    ]);
  }

  async function digest(key) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
  }

  function create({ request, run, storage, now = Date.now, notify = () => {} }) {
    let state = { status: "idle" };
    let tiers = [],
      cache,
      current,
      checked,
      busy = false;
    const snapshot = () => ({ ...state, tiers: [...tiers], busy });

    async function ensure(save, build, force = false, selection) {
      const applying = Array.isArray(selection);
      const manual = force || applying;
      const selected = applying ? TIERS.filter(key => selection.includes(key)) : tiers;
      const next = selected.length === TIERS.length ? [] : selected;
      const filter = next.join(",") || "all";
      const asOf = now();
      const valid = build && Array.isArray(save?.mons);
      const key = valid ? signature(save, build, asOf) : null;
      if (busy || !manual) {
        state.stale = !!current && key !== current;
        if (busy || !valid || key === current || key === checked || state.status === "cancelled") return;
      }
      if (!valid) {
        current = null;
        checked = null;
        state = { status: "error", error: !build ? "未识别到游戏版本，请刷新游戏页" : "暂未读到 Box 存档" };
        return;
      }
      // The cache signature includes box order. Resolve indices against this
      // assessment's save only, keeping individual UIDs out of persistent storage.
      const forDisplay = result => {
        const view = { ...result };
        for (const kind of ["level", "rank"]) {
          if (!Array.isArray(result[kind])) continue;
          view[kind] = result[kind].map(row => {
            const mon = save.mons[row.boxIndex];
            return mon?.id === row.id ? { ...row, uid: mon.uid } : row;
          });
        }
        return view;
      };
      busy = true;
      if (manual) {
        tiers = next;
        current = key;
        state = { status: "loading" };
      } else {
        checked = key;
      }
      try {
        const hash = await digest(key);
        if (cache?.hash !== hash) {
          const saved = await storage?.get(CACHE).catch(() => null);
          if (!manual && saved?.[CACHE]?.hash !== hash) return;
          cache = saved?.[CACHE]?.hash === hash ? saved[CACHE] : { hash, entries: {} };
        }
        const hit = cache.entries[filter];
        if (!force && hit?.result?.n === 100) {
          current = key;
          state = { status: "ready", at: hit.at, result: forDisplay(hit.result), cached: true };
          return;
        }
        if (!manual) return;
        const controller = new AbortController();
        const { signal } = controller;
        const cancel = () => {
          controller.abort();
          state.status = "cancelled";
          state.progress = null;
        };
        state.status = "running";
        const baseline = force ? undefined : cache.baseFloors;
        const trialTime = baseline ? cache.asOf : asOf;
        await run({ label: "对战塔", progress: () => state.progress, cancel }, async () => {
          const reply = await request({
            request: { mode: "tower", save, build, asOf: trialTime, tiers, baseFloors: baseline },
            signal,
            onProgress(progress) {
              if (signal.aborted || state.status !== "running") return;
              state.progress = progress;
              if (progress.result) state.result = forDisplay(progress.result);
              notify();
            },
          });
          signal.throwIfAborted();
          if (!reply?.ok || reply.result?.n !== 100) {
            state.setup = ["setup-required", "bundle-required"].includes(reply?.code);
            throw new Error(reply?.error || "对战塔模拟未完成，请检查本地模拟器");
          }
          const { baseFloors, ...result } = reply.result;
          const entry = { at: now(), result };
          if (force) cache.entries = {};
          cache.asOf = trialTime;
          cache.baseFloors = baseFloors;
          cache.entries[filter] = entry;
          state = { status: "ready", at: entry.at, result: forDisplay(result), stale: state.stale, elapsedMs: entry.at - asOf, reusedBase: !!baseline };
          if (storage) await storage.set({ [CACHE]: cache }).catch(() => {});
        });
      } catch (error) {
        if (manual && state.status !== "cancelled") {
          state.status = "error";
          state.error = error.message || "对战塔模拟失败";
        }
      } finally {
        busy = false;
        notify();
      }
    }

    return { snapshot, ensure };
  }
  return { create, signature };
});
