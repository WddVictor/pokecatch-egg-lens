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
  const HATCH_GOAL = 270 * 60 * 1000;
  const HATCH_MINUTES = [265, 260, 250, 240, 230, 210, 210];
  const TWIN_CHANCE = [5, 7, 10, 13, 16, 20, 25];
  const DITTO_MULTIPLIER = [1.03, 1.05, 1.08, 1.12, 1.18, 1.25, 1.3];
  const SPARE_MINUTES = [10, 9, 8, 7, 6, 5, 4];
  const SPARE_ITEMS = [1, 1, 2, 3, 3, 4, 4];
  const FEED_BERRIES = [["berry-oran", 5], ["berry-pecha", 15], ["berry-sitrus", 30], ["belue-berry", 0]];
  const SUPPORT_IDS = new Set([132, 113, 440, 242, 241, 115, 517, 765, 357, 420, 669, 213, 263, 446,
    399, 163, 417, 504, 216, 43, 19, 272, 167, 276, 190, 177, 161, 120, 278, 396, 531,
    682, 307, 36, 226, 322, 200, 325, 366, 52, 198, 509, 707, 108, 316, 684, 582, 415,
    50, 74, 299, 659, 95, 524, 302, 151, 251, 385, 492, 494, 719]);
  const PENSION_LEVELS = [[60, "slots"], [800, "eggs"], [2500, "support"], [6000, "slots"],
    [13000, "eggs"], [25000, "slots"], [44000, "eggs"]];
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
    function modernPension(save, options) {
      return options.modernPension ?? !!(save.pension?.supIn || save.pension?.mons?.some(entry => entry.sup));
    }

    function pensionState(save, modern) {
      const pension = save.pension || {};
      const mons = pension.mons || [];
      if (!modern) return { guests: mons, supports: [], ditto: mons.find(entry => entry.mon?.id === DITTO)?.mon };
      const supports = mons.filter(entry => entry.sup && SUPPORT_IDS.has(forms[entry.mon?.id]?.base ?? entry.mon?.id));
      let guests = mons.filter(entry => !entry.sup);
      if (!pension.supIn && supports.length === 0) {
        const candidates = guests.filter(entry => entry.mon?.id === DITTO);
        const migrated = candidates.find(entry => entry.mon.shiny) || candidates[0];
        if (migrated) {
          guests = guests.filter(entry => entry !== migrated);
          supports.push(migrated);
        }
      }
      return { guests, supports, ditto: supports.find(entry => entry.mon?.id === DITTO)?.mon };
    }

    function pensionPoints(save) {
      const pension = save.pension || {};
      let points = Number.isFinite(pension.pts) ? pension.pts : (+save.stats?.hatched || 0) * 500;
      for (const [kind, count] of Object.entries(pension.open || {})) {
        const thresholds = PENSION_LEVELS.filter(([, type]) => type === kind);
        points = Math.max(points, thresholds[count - 2]?.[0] || 0);
      }
      return points;
    }

    function eggProgress(save, modern) {
      const pension = save.pension || {};
      const progress = +pension.egg || 0;
      return modern && pension.eggGoal > 0 && pension.eggGoal !== EGG_GOAL
        ? Math.min(progress * EGG_GOAL / pension.eggGoal, EGG_GOAL)
        : progress;
    }

    function saveSignature(save, options = {}) {
      if (!save) return "";
      const pension = save.pension || {};
      const modern = modernPension(save, options);
      const tick = +pension.tick || 0;
      const egg = eggProgress(save, modern);
      return JSON.stringify([
        modern,
        save.trainer?.since ?? "",
        save.trainer?.id ?? "",
        save.travel?.to || [],
        pension.mons || [],
        pension.eggs || [],
        pension.open || {},
        parentsOf(save, modern).map((parent) => parent.eggId),
        tick + EGG_GOAL - egg,
        modern ? pensionPoints(save) : null,
        modern ? pension.supIn ?? null : null,
        modern ? pension.prep?.feed ?? null : null,
        modern ? FEED_BERRIES.map(([item]) => +save.items?.[item] || 0) : null,
        pension.laid ?? null,
        +pension.bx || 0,
        Math.max(0, Math.floor(+(save.items?.[BERRY_ITEM] || 0))),
        Number.isFinite(pension.laid)
          ? null
          : Math.max(0, Math.floor(+(save.stats?.hatched || 0))),
      ]);
    }

    function parentsOf(save, modern = false) {
      const mons = save.pension?.mons || [];
      const state = pensionState(save, modern);
      const firstDitto = modern ? -1 : mons.findIndex((entry) => entry.mon?.id === DITTO);
      const openRegions = openRegionsOf(save);
      const kalosDone = (save.adv?.unlocked ?? 0) > 100 || !!save.adv?.badges?.includes("Maître Kalos");
      return mons.flatMap((entry, slot) => {
        if (!state.guests.includes(entry) || slot === firstDitto || !isEligible(entry.mon, save.adv?.gifts)) return [];
        const mon = entry.mon;
        const gem = save.mega?.[mon.shiny ? "s" : "g"]?.audinite;
        if (modern && (forms[mon.id]?.base ?? mon.id) === 531 && kalosDone
          && !(+gem?.[0] > 0 || +gem?.[1] > 0)
          && state.guests.some(guest => guest.mon !== mon)) return [];
        return [{
          slot,
          entry,
          mon: entry.mon,
          eligible: true,
          eggId: eggSpecies(entry.mon.id, openRegions),
        }];
      });
    }

    function eggCapacity(save, modern, now, state) {
      const eggs = save.pension?.eggs?.length || 0;
      const open = save.pension?.open?.eggs ?? 1;
      let points = modern ? pensionPoints(save) : 0;
      if (modern && state.guests.length) {
        const lastTick = +save.pension?.tick || now;
        const offline = Math.min(Math.max(0, now - lastTick), 8 * 3600000 + (+save.pension?.prep?.away || 0));
        points += state.guests.reduce((total, entry) => total + Math.floor(((+entry.candy || 0) + offline) / (5 * 60000)), 0);
      }
      const earned = modern ? 1 + PENSION_LEVELS.filter(([threshold, kind]) => kind === "eggs" && points >= threshold).length : 1;
      return Math.min(INCUBATOR, Math.max(open, eggs, earned, 1));
    }

    function nextEggK(save) {
      if (Number.isFinite(save.pension?.laid)) return save.pension.laid;
      return Math.max(0, Math.floor(+save.stats?.hatched || 0)) + (save.pension?.eggs?.length || 0);
    }

    function rateFor(egg) {
      let rate = BASE_RATE;
      if (egg?.sp) rate = Math.max(+egg.sp === 2 ? PARENT_RATE : OLD_PARENT_RATE, rate);
      if (egg?.bx) rate *= BERRY_MULT;
      rate *= +egg?.sd || 1;
      return rate;
    }

    function isShiny(egg, seed) {
      if (!egg) return false;
      if ("shiny" in egg) return !!egg.shiny;
      if (+egg.id === 490) return false;
      if (Number.isInteger(egg.so)) return egg.so === 1;
      return (Number.isInteger(egg.k) ? roll(seed, egg.k, 0) : qs(String(egg.uid ?? egg.laidAt))) < rateFor(egg);
    }

    function simulate(k, useBerry, ctx, twinOf) {
      if (!ctx.parents.length) return null;
      const parentIndex = twinOf?.parentIndex ?? Math.floor(roll(ctx.seed, k, 1) * ctx.parents.length);
      const parent = ctx.parents[parentIndex];
      const isVariant = eggVariant && parent.eggId === eggVariant.egg
        && eggVariant.parents.includes(parent.mon.id) && roll(ctx.seed, k, 2) < eggVariant.rate;
      const egg = {
        k,
        id: twinOf?.speciesId ?? (isVariant ? eggVariant.form : parent.eggId),
        sp: parent.mon.shiny ? 2 : undefined,
        bx: useBerry ? 1 : undefined,
        sd: ctx.dittoMultiplier,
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
        shiny: egg.id !== 490 && shinyRoll < rate,
      };
    }

    function feedSchedule(save, now, lastTick, spare, rank, pending) {
      const items = FEED_BERRIES.slice(0, spare ? SPARE_ITEMS[rank] : 0)
        .map(([key, minutes]) => ({ key, minutes, count: Math.max(0, Math.floor(+save.items?.[key] || 0)) }));
      const interval = spare ? SPARE_MINUTES[rank] * 60000 : Infinity;
      const queue = Array.from({ length: pending }, () => false);
      let time = Math.min(now, lastTick);
      let progress = eggProgress(save, true);
      let feed = Math.min(interval, Math.max(0, +save.pension?.prep?.feed || 0));

      function nextBerry() {
        const shiny = items.find(item => item.key === BERRY_ITEM && item.count > 0 && queue.length < 4);
        if (shiny) return shiny;
        const available = items.filter(item => item.minutes && item.count > 0);
        return available.filter(item => item.minutes * 60000 <= EGG_GOAL - progress).at(-1) || available[0];
      }

      function advance(until = Infinity) {
        while (time < until && progress < EGG_GOAL) {
          const berry = nextBerry();
          if (berry && feed >= interval) {
            feed = 0;
            berry.count--;
            if (berry.key === BERRY_ITEM) queue.push(true);
            else progress += Math.min(berry.minutes * 60000, EGG_GOAL - progress);
            continue;
          }
          const step = Math.min(until - time, EGG_GOAL - progress, berry ? interval - feed : Infinity);
          time += step;
          progress += step;
          if (berry) feed += step;
        }
        return time;
      }

      advance(now);
      if (time < now) time = now;
      return {
        queue,
        next() {
          const at = advance();
          progress -= EGG_GOAL;
          return at;
        },
      };
    }

    function analyze(save, now = Date.now(), options = {}) {
      if (!save) return { error: "没有找到保存数据" };
      const seed = seedOf(save);
      const openRegions = openRegionsOf(save);
      const modern = modernPension(save, options);
      const state = pensionState(save, modern);
      const parents = parentsOf(save, modern);
      const eggs = save.pension?.eggs || [];
      const capacity = eggCapacity(save, modern, now, state);
      const nextK = nextEggK(save);
      const paused = eggs.length >= capacity;
      const pendingBx = Math.max(0, +save.pension?.bx || 0);
      const ditto = !!state.ditto;
      const lift = state.supports.some(entry => (forms[entry.mon?.id]?.base ?? entry.mon?.id) === 494);
      const supportRank = mon => Math.min(5, Math.max(0, Math.floor(+mon?.rank || 0))) + (lift && (forms[mon.id]?.base ?? mon.id) !== 494 ? 1 : 0);
      const hatchSupport = state.supports.find(entry => [113, 440, 242].includes(forms[entry.mon?.id]?.base ?? entry.mon?.id))?.mon;
      const spareSupport = state.supports.find(entry => (forms[entry.mon?.id]?.base ?? entry.mon?.id) === 492)?.mon;
      const hatchGoal = modern ? (hatchSupport ? HATCH_MINUTES[supportRank(hatchSupport)] * 60000 : HATCH_GOAL) : EGG_GOAL;
      const dittoMultiplier = modern && state.ditto?.shiny ? DITTO_MULTIPLIER[supportRank(state.ditto)] : 1;
      const twinChance = hatchSupport ? TWIN_CHANCE[supportRank(hatchSupport)] : 0;
      const lastTick = +save.pension?.tick || now;
      const elapsed = Math.max(0, now - lastTick);
      const progress = Math.min(EGG_GOAL, eggProgress(save, modern) + elapsed);
      const canLay = !paused && parents.length && ditto;
      const schedule = canLay && modern && spareSupport
        ? feedSchedule(save, now, lastTick, spareSupport, supportRank(spareSupport), pendingBx)
        : null;
      const nextLayAt = canLay ? (schedule ? schedule.next() : now + Math.max(0, EGG_GOAL - progress)) : null;
      const ctx = { seed, openRegions, parents, nextK, nextLayAt, dittoMultiplier };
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

      const predictions = [];
      const queue = schedule?.queue || Array.from({ length: pendingBx }, () => false);
      let k = nextK;
      let layIndex = 0;
      let previousLayAt = now;
      while (parents.length && predictions.length < scan) {
        const at = nextLayAt == null ? null : layIndex && schedule ? schedule.next() : nextLayAt + layIndex * EGG_GOAL;
        const natural = simulate(k, false, ctx);
        const double = modern && natural.speciesId !== 17201
          && qs(`${seed}|two|${k}|0`) * 100 < twinChance;
        const addEgg = (eggK, twinOf) => {
          const naturalEgg = twinOf ? simulate(eggK, false, ctx, twinOf) : natural;
          const berry = simulate(eggK, true, ctx, twinOf);
          const appliedByPending = queue.length > 0;
          const appliedByAuto = appliedByPending && queue.shift();
          predictions.push({
            k: eggK, layAt: at, hatchAt: at == null ? null : at + hatchGoal,
            natural: naturalEgg, berry, appliedByPending, appliedByAuto, twin: !!twinOf,
            windowStart: previousLayAt,
            effective: appliedByPending ? berry : naturalEgg,
          });
        };
        addEgg(k++, null);
        if (double && predictions.length < scan) addEgg(k++, natural);
        previousLayAt = at;
        layIndex++;
      }
      const timeline = nextLayAt == null ? [] : predictions.slice(0, lookahead);

      const slots = parents.map((parent, index) => {
        let firstNatural = null;
        let firstBerry = null;
        let nextSelection = null;
        for (const row of predictions) {
          const { k, natural, berry } = row;
          if (!natural || natural.parentIndex !== index) continue;
          if (!nextSelection) nextSelection = { k, at: row.layAt, natural, berry };
          if (!firstNatural && natural.shiny) firstNatural = { k, at: row.layAt, natural, berry };
          if (!firstBerry && berry.shiny) firstBerry = { k, at: row.layAt, natural, berry };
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
          naturalRate: rateFor({ sp: parent.mon.shiny ? 2 : undefined, sd: dittoMultiplier }),
          berryRate: rateFor({ sp: parent.mon.shiny ? 2 : undefined, bx: 1, sd: dittoMultiplier }),
          nextSelection,
          firstNatural,
          firstBerry,
        };
      });

      const berryPlan = [];
      for (const row of timeline) {
        if (!row.natural.shiny && row.berry.shiny && !row.appliedByPending) {
          row.berryNeeded = row.twin && !timeline.find(previous => previous.k === row.k - 1)?.appliedByPending ? 2 : 1;
          berryPlan.push({
            k: row.k,
            speciesId: row.natural.speciesId,
            speciesName: row.natural.speciesName,
            parentName: nameOf(row.natural.parent.mon.id),
            windowStart: Math.max(now, row.windowStart),
            windowEnd: row.layAt,
            hatchAt: row.hatchAt,
            berryNeeded: row.berryNeeded,
          });
        }
      }

      let nextNatural = null;
      let nextBerry = null;
      for (const row of predictions) {
        const { k, natural, berry } = row;
        if (!natural) break;
        if (!nextNatural && natural.shiny) nextNatural = { k, at: row.layAt, natural, berry };
        if (!nextBerry && berry.shiny) nextBerry = { k, at: row.layAt, natural, berry };
        if (nextNatural && nextBerry) break;
      }

      return {
        seed,
        openRegions,
        parents,
        allParents: state.guests.map((entry) => entry.mon),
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
        dittoMultiplier,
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
      eggCapacity: (save, options = {}) => {
        const modern = modernPension(save, options);
        return eggCapacity(save, modern, options.now ?? Date.now(), pensionState(save, modern));
      },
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
