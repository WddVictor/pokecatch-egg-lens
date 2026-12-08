(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./save-wire.js"));
  else root.PokecatchEggEngine = factory(root.PokecatchSaveWire);
})(typeof self !== "undefined" ? self : this, function (saveWire) {
  const REGIONS = {
    kanto: [1, 151],
    johto: [152, 251],
    hoenn: [252, 386],
    sinnoh: [387, 493],
    unova: [494, 649],
    kalos: [650, 721],
  };
  const NO_EGG = [137, 442, 479, 47901, 47902, 47903, 47904, 47905, 556, 707, 17201];
  const QUEST_EGG = new Set([442, 479]);
  const LAYS = { 490: 489, 489: 489 };
  const DITTO = 132;
  const BASE_RATE = 1 / 512;
  const PARENT_RATE = 1 / 16;
  const OLD_PARENT_RATE = 0.1;
  const BERRY_MULT = 2;
  const EGG_GOAL = 240 * 60 * 1000;
  const INCUBATOR = 4;
  const BERRY_ITEM = "belue-berry";

  const QS_B = [24348, 41597, 15337, 49222];

  function qs(value) {
    let a = 1779033703 ^ ((QS_B[0] << 16) | QS_B[1]);
    let b = 3144134277 ^ ((QS_B[2] << 16) | QS_B[3]);
    for (let i = 0; i < value.length; i++) {
      const c = value.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)) / 9007199254740992;
  }

  function create(data) {
    const pokemon = data.pokemon || {};
    const forms = data.forms || {};
    const questEggs = data.questEggs || {};
    const eggVariant = data.eggVariant;
    const evolutions = data.evolutions || {};
    const prev = {};
    for (const [from, list] of Object.entries(evolutions)) {
      for (const entry of list || []) {
        if (!(entry.to in prev)) prev[entry.to] = +from;
      }
    }

    function seedOf(save) {
      return `${save.trainer?.since ?? ""}:${save.trainer?.id ?? ""}`;
    }

    function roll(seed, k, salt) {
      return qs(`${seed}|egg|${k}|${salt}`);
    }

    function nameOf(id) {
      return forms[id]?.name || pokemon[forms[id]?.base ?? id]?.name || `#${id}`;
    }

    function baseEvolution(id) {
      let x = forms[id]?.base ?? id;
      const seen = new Set();
      while (prev[x] != null && !seen.has(x)) {
        seen.add(x);
        x = prev[x];
      }
      return x;
    }

    function openRegionsOf(save) {
      const keys = ["kanto", ...(save.travel?.to || [])];
      return [...new Set(keys)].filter((key) => REGIONS[key]);
    }

    function isOpen(id, openRegions) {
      return openRegions.some((key) => {
        const range = REGIONS[key];
        return range && id >= range[0] && id <= range[1];
      });
    }

    function eggSpecies(parentId, openRegions) {
      if (LAYS[parentId] != null) return LAYS[parentId];
      if (forms[parentId]?.egg != null) return forms[parentId].egg;
      let x = forms[parentId]?.base ?? parentId;
      const seen = new Set();
      while (prev[x] != null && !seen.has(x) && isOpen(prev[x], openRegions)) {
        seen.add(x);
        x = prev[x];
      }
      return x;
    }

    function regionOf(id, openRegions) {
      const base = forms[id]?.base ?? id;
      for (const key of openRegions) {
        const range = REGIONS[key];
        if (range && base >= range[0] && base <= range[1]) return key;
      }
      return "kanto";
    }

    function isLegendary(id) {
      const entry = pokemon[id];
      return !!entry && (entry.legendary || entry.mythical);
    }

    function isEligible(mon, gifts) {
      if (!mon || mon.noEgg) return false;
      const base = forms[mon.id]?.base ?? mon.id;
      if (QUEST_EGG.has(base)) {
        return !!gifts?.[questEggs[mon.id]] && !!gifts?.[questEggs[base]];
      }
      return base === DITTO || canBreed(mon.id);
    }

    function canBreed(id) {
      const base = forms[id]?.base ?? id;
      if (base === DITTO || NO_EGG.includes(id) || NO_EGG.includes(base)) return false;
      if (LAYS[id] != null) return true;
      const entry = pokemon[base];
      if (!entry || entry.noEgg) return false;
      return !isLegendary(baseEvolution(id));
    }

    function readSave(raw) {
      const value = typeof raw === "string" ? JSON.parse(raw) : raw;
      const save = value && typeof value === "object" ? value : null;
      return save && saveWire && typeof saveWire.unpack === "function"
        ? saveWire.unpack(save)
        : save;
    }

    // 只看会改变蛋镜输出的字段；存档的时间戳推进、统计等不应触发整盘重绘。
    // tick 与 egg 一起推进时 nextLayAt 不变，所以合并成同一个进度锚点。
    function saveSignature(save) {
      if (!save) return "";
      const pension = save.pension || {};
      const tick = +pension.tick || 0;
      const egg = +pension.egg || 0;
      return JSON.stringify([
        save.trainer?.since ?? "",
        save.trainer?.id ?? "",
        save.travel?.to || [],
        pension.mons || [],
        pension.eggs || [],
        pension.open || {},
        parentsOf(save).map((parent) => parent.eggId),
        tick + EGG_GOAL - egg,
        pension.laid ?? null,
        +pension.bx || 0,
        Math.max(0, Math.floor(+(save.items?.[BERRY_ITEM] || 0))),
        Number.isFinite(pension.laid)
          ? null
          : Math.max(0, Math.floor(+(save.stats?.hatched || 0))),
      ]);
    }

    function parentsOf(save) {
      const mons = save.pension?.mons || [];
      const firstDitto = mons.findIndex((entry) => entry.mon?.id === DITTO);
      const openRegions = openRegionsOf(save);
      return mons.flatMap((entry, slot) => {
        if (slot === firstDitto || !isEligible(entry.mon, save.adv?.gifts)) return [];
        return [{
          slot,
          entry,
          mon: entry.mon,
          eligible: true,
          eggId: eggSpecies(entry.mon.id, openRegions),
        }];
      });
    }

    function eggCapacity(save) {
      const eggs = save.pension?.eggs?.length || 0;
      const open = save.pension?.open?.eggs ?? 1;
      return Math.min(INCUBATOR, Math.max(open, eggs, 1));
    }

    function nextEggK(save) {
      if (Number.isFinite(save.pension?.laid)) return save.pension.laid;
      return Math.max(0, Math.floor(+save.stats?.hatched || 0)) + (save.pension?.eggs?.length || 0);
    }

    function rateFor(egg) {
      let rate = BASE_RATE;
      if (egg?.sp) rate = Math.max(+egg.sp === 2 ? PARENT_RATE : OLD_PARENT_RATE, rate);
      if (egg?.bx) rate *= BERRY_MULT;
      return rate;
    }

    function isShiny(egg, seed) {
      if (!egg) return false;
      if ("shiny" in egg) return !!egg.shiny;
      if (Number.isInteger(egg.so)) return egg.so === 1;
      if (!Number.isInteger(egg.k)) return false;
      return roll(seed, egg.k, 0) < rateFor(egg);
    }

    function simulate(k, useBerry, ctx) {
      if (!ctx.parents.length) return null;
      const parentIndex = Math.floor(roll(ctx.seed, k, 1) * ctx.parents.length);
      const parent = ctx.parents[parentIndex];
      const isVariant = eggVariant && parent.eggId === eggVariant.egg
        && eggVariant.parents.includes(parent.mon.id) && roll(ctx.seed, k, 2) < eggVariant.rate;
      const egg = {
        k,
        id: isVariant ? eggVariant.form : parent.eggId,
        sp: parent.mon.shiny ? 2 : undefined,
        bx: useBerry ? 1 : undefined,
      };
      const rate = rateFor(egg);
      const shinyRoll = roll(ctx.seed, k, 0);
      return {
        k,
        parentIndex,
        parent,
        speciesId: egg.id,
        speciesName: nameOf(egg.id),
        sp: egg.sp,
        bx: egg.bx,
        rate,
        shinyRoll,
        shiny: shinyRoll < rate,
      };
    }

    function layAt(k, ctx) {
      if (ctx.nextLayAt == null || k < ctx.nextK) return null;
      return ctx.nextLayAt + (k - ctx.nextK) * EGG_GOAL;
    }

    function analyze(save, now = Date.now(), options = {}) {
      if (!save) return { error: "没有找到保存数据" };
      const seed = seedOf(save);
      const openRegions = openRegionsOf(save);
      const parents = parentsOf(save);
      const eggs = save.pension?.eggs || [];
      const capacity = eggCapacity(save);
      const nextK = nextEggK(save);
      const paused = eggs.length >= capacity;
      const pendingBx = Math.max(0, +save.pension?.bx || 0);
      const ditto = (save.pension?.mons || []).some((entry) => entry.mon.id === DITTO);
      const lastTick = +save.pension?.tick || now;
      const elapsed = Math.max(0, now - lastTick);
      const progress = Math.min(EGG_GOAL, (+save.pension?.egg || 0) + elapsed);
      const nextLayAt = paused || !parents.length || !ditto ? null : now + Math.max(0, EGG_GOAL - progress);
      const ctx = { seed, openRegions, parents, nextK, nextLayAt };
      const lookahead = Math.max(1, Math.min(5000, +options.lookahead || 60));
      const scan = Math.max(lookahead, Math.min(5000, +options.scan || 2000));

      const currentEggs = eggs.map((egg) => ({
        ...egg,
        speciesId: egg.id,
        speciesName: nameOf(egg.id),
        shiny: isShiny(egg, seed),
        rate: rateFor(egg),
        ready: egg.hatchAt != null && now >= egg.hatchAt,
        remainingMs: egg.hatchAt != null ? Math.max(0, egg.hatchAt - now) : null,
      }));

      // 暂停（蛋槽满）、无百变怪或无可育亲本时下一颗没有产出时间，也就不预测后续任何蛋。
      const timeline = [];
      if (nextLayAt != null) {
        for (let i = 0; i < lookahead; i++) {
          const k = nextK + i;
          const natural = simulate(k, false, ctx);
          const berry = simulate(k, true, ctx);
          if (!natural) break;
          const at = layAt(k, ctx);
          const appliedByPending = k < nextK + pendingBx;
          timeline.push({
            k,
            layAt: at,
            hatchAt: at == null ? null : at + EGG_GOAL,
            natural,
            berry,
            appliedByPending,
            effective: appliedByPending ? berry : natural,
          });
        }
      }

      const slots = parents.map((parent, index) => {
        let firstSelection = null;
        let firstNatural = null;
        let firstBerry = null;
        let nextSelection = null;
        for (let k = nextK; k < nextK + scan; k++) {
          const natural = simulate(k, false, ctx);
          const berry = simulate(k, true, ctx);
          if (!natural || natural.parentIndex !== index) continue;
          if (!nextSelection) nextSelection = { k, at: layAt(k, ctx), natural, berry };
          if (!firstNatural && natural.shiny) firstNatural = { k, at: layAt(k, ctx), natural, berry };
          if (!firstBerry && berry.shiny) firstBerry = { k, at: layAt(k, ctx), natural, berry };
          if (nextSelection && firstNatural && firstBerry) break;
        }
        return {
          index,
          slot: parent.slot,
          mon: parent.mon,
          parentName: nameOf(parent.mon.id),
          speciesId: parent.eggId,
          speciesName: nameOf(parent.eggId),
          shinyParent: !!parent.mon.shiny,
          naturalRate: rateFor({ sp: parent.mon.shiny ? 2 : undefined }),
          berryRate: rateFor({ sp: parent.mon.shiny ? 2 : undefined, bx: 1 }),
          nextSelection,
          firstNatural,
          firstBerry,
        };
      });

      const berryPlan = [];
      for (const row of timeline) {
        if (!row.natural.shiny && row.berry.shiny && !row.appliedByPending) {
          berryPlan.push({
            k: row.k,
            speciesId: row.natural.speciesId,
            speciesName: row.natural.speciesName,
            parentName: nameOf(row.natural.parent.mon.id),
            windowStart: Math.max(now, row.layAt - EGG_GOAL),
            windowEnd: row.layAt,
            hatchAt: row.hatchAt,
          });
        }
      }

      let nextNatural = null;
      let nextBerry = null;
      for (let k = nextK; k < nextK + scan; k++) {
        const natural = simulate(k, false, ctx);
        const berry = simulate(k, true, ctx);
        if (!natural) break;
        if (!nextNatural && natural.shiny) nextNatural = { k, at: layAt(k, ctx), natural, berry };
        if (!nextBerry && berry.shiny) nextBerry = { k, at: layAt(k, ctx), natural, berry };
        if (nextNatural && nextBerry) break;
      }

      return {
        seed,
        openRegions,
        parents,
        allParents: (save.pension?.mons || []).map((entry) => entry.mon),
        currentEggs,
        capacity,
        paused,
        pendingBx,
        nextK,
        nextLayAt,
        berryCount: Math.max(0, Math.floor(+(save.items?.[BERRY_ITEM] || 0))),
        timeline,
        slots,
        berryPlan,
        nextNatural,
        nextBerry,
        ditto,
      };
    }

    return {
      REGIONS,
      NO_EGG,
      LAYS,
      DITTO,
      EGG_GOAL,
      BERRY_ITEM,
      qs,
      create,
      analyze,
      readSave,
      saveSignature,
      nameOf,
      baseEvolution,
      eggSpecies,
      canBreed,
      rateFor,
      isShiny,
      seedOf,
      roll,
    };
  }

  return { create, qs, REGIONS, NO_EGG, LAYS, DITTO, EGG_GOAL, BERRY_ITEM };
});
