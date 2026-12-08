(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchWildModel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const HOUR = 3600000;
  const INDOOR = /cave|tunnel|tower|mansion|silph|power-plant|well|ruins-of-alph-interior|ice-path|whirl|mortar|falls|dragons-den|seafoam|mt-moon|victory-road|-b?\d+f\b|underground|dojo|rocket-hq|house|lab|department|game-corner|pokemon-center|mt-silver-(?!outside)/;
  const SHORT_INDOOR = /^(cave|gym|pokecenter)/;
  const REGION_DEX = { kanto: [1, 151], johto: [152, 251], hoenn: [252, 386], sinnoh: [387, 493], unova: [494, 649] };
  const FORM_KEYS = { 412: { cave: 41201, mountain: 41201, town: 41202 } };

  function create(deps) {
    const wild = deps.wild || {};
    const habitatData = deps.habitat || {};
    const pokemon = deps.pokemon || {};
    const evolutions = deps.evolutions || {};
    const save = deps.save || {};
    const now = deps.now || Date.now();
    const override = deps.conditions || null;
    const chapters = wild.chapters || [];
    const forms = wild.forms || [];
    const formMap = Object.fromEntries(forms.map((form) => [form.id, form]));
    const baby = new Set(wild.baby || []);
    const DEX = {};
    for (const [id, entry] of Object.entries(pokemon)) {
      DEX[id] = { ...entry, types: wild.types?.[id] || [], baby: baby.has(+id) };
    }
    const legendary = new Set(wild.legendary || []);
    const mythical = new Set(wild.mythical || []);
    for (const form of forms) {
      const base = DEX[form.base] || {};
      DEX[form.id] = { ...base, id: form.id, base: form.base, form: form.form, types: form.types, name: `${base.name || "#" + form.base} (${form.form})` };
    }
    const evoAll = { ...evolutions };
    for (const [id, list] of Object.entries(wild.formEvolutions || {})) evoAll[id] = list;
    const PREVO = {};
    for (const [from, list] of Object.entries(evoAll)) for (const entry of list || []) if (PREVO[entry.to] == null) PREVO[entry.to] = { from: +from, ...entry };
    const isLegend = (id) => legendary.has(+id) || mythical.has(+id);
    const unownIds = new Set(wild.unown?.ids || []);
    const regionKey = (chapter) => chapters[chapter]?.reg || "kanto";
    const regionTable = Object.fromEntries((wild.regions || []).filter(({ dex }) => dex).map(({ key, dex }) => [key, dex]));
    const regionDex = (chapter) => regionTable[regionKey(chapter)] || REGION_DEX[regionKey(chapter)] || [1, 151];
    const regionOf = (chapter) => ({ key: regionKey(chapter), dex: regionDex(chapter) });
    const firstChapterOf = (key) => chapters.findIndex((entry) => entry.reg === key);
    const bandOf = (chapter) => {
      const ranges = (chapters[chapter]?.steps || []).map((step) => step.lv).filter(Boolean);
      return ranges.length ? [Math.min(...ranges.map((range) => range[0])), Math.max(...ranges.map((range) => range[1]))] : [2, 5];
    };
    const levelAt = (chapter, level) => level;
    const story = {
      CHAPTERS: chapters,
      REGIONS: [],
      regionOf,
      firstChapterOf,
      bandOf,
      levelAt,
      routeBand: bandOf,
      RARE_WILD: wild.rareWild || {},
      RARE_SHARE: wild.rareShare || 0,
      TOWNS: [],
    };
    const phases = wild.phases || [];
    const seasons = wild.seasons || [];
    const phaseIndex = (date = new Date(now)) => {
      const hour = date.getHours();
      return hour >= 20 || hour < 8 ? 2 : hour >= 10 ? 1 : 0;
    };
    const forcedDay = () => {
      const adv = save.adv || {};
      return !!chapters[adv.chapter]?.day && !(adv.unlocked > adv.chapter);
    };
    const phase = () => override?.phase || phases[forcedDay() ? 1 : phaseIndex(new Date(now))]?.key || "day";
    const dayNumber = (date = now) => {
      const d = new Date(date);
      return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    };
    const season = () => override?.season || seasons[Math.floor(dayNumber() / 3) % 4]?.key || "spring";
    const indoorArea = (area) => INDOOR.test(area || "");
    const indoorNode = (node) => {
      if (!node) return false;
      if (node.type === "heal" || node.kind === "heal" || node.bg === "pokecenter") return true;
      if (typeof node.indoor === "boolean") return node.indoor;
      return node.type === "gift" || node.kind === "gift" || SHORT_INDOOR.test(node.bg || "") || !!(node.areas?.length && node.areas.every(indoorArea));
    };
    const weight = (id, base, time, area) => {
      if (indoorArea(area)) return time ? Math.max(...time) : base;
      const index = phases.findIndex((entry) => entry.key === phase());
      if (time) return time[index];
      const table = wild.timeWeights?.[id];
      return table ? base * table[index] : base;
    };
    const DAYTIME = {
      PHASES: phases,
      SEASONS: seasons,
      phase,
      index: () => phases.findIndex((entry) => entry.key === phase()),
      indexAt: phaseIndex,
      season,
      indoorArea,
      indoorNode,
      weight,
    };
    const W = wild.weather || {};
    const slotOf = (time) => Math.floor(time / (W.SLOT_MS || HOUR));
    const hash = (text) => {
      let h = 2166136261;
      for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
      h ^= h >>> 16;
      h = Math.imul(h, 2246822507);
      h ^= h >>> 13;
      h = Math.imul(h, 3266489909);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
    const climateOf = (node) => {
      const base = (typeof node?.climate === "string" ? W.CLIMATES?.[node.climate] : node?.climate) || W.CLIMATES?.[node?.bg];
      const key = regionKey(node?.ch ?? save.adv?.chapter);
      const off = W.REGION_OFF?.[key];
      const weights = W.REGION_WEIGHTS?.[key];
      if (!off && !weights) return base || null;
      const de = { ...(base || {}) };
      for (const name of off || []) delete de[name];
      for (const group of [weights?.all, weights?.[node?.bg]]) {
        for (const [name, value] of Object.entries(group || {})) if (de[name]) de[name] *= value;
      }
      return Object.keys(de).length ? de : null;
    };
    const chapterClimate = (chapter) => {
      const fe = {};
      for (const step of chapters[chapter]?.steps || []) {
        if (step.kind !== "route" || step.indoor) continue;
        for (const [key, value] of Object.entries(climateOf({ ...step, ch: chapter }) || {})) fe[key] = (fe[key] || 0) + value;
      }
      return Object.keys(fe).length ? fe : null;
    };
    const translateWeather = (key, climate, night) => {
      const ok = (name) => climate[name] && !(night && W.TYPES?.[name]?.daylight);
      if (ok(key)) return key;
      return (W.TRANSLATE?.[key] || []).find(ok) || null;
    };
    const weatherFromClimate = (key, climate, slot, night) => {
      const chance = (value) => hash(key + "|" + value) < (W.CHANCE || 0.54);
      let streak = 0;
      while (streak < 64 && chance(slot - streak)) streak++;
      if (streak % 2 === 0) return null;
      const entries = Object.entries(climate).filter(([name]) => !(night && W.TYPES?.[name]?.daylight));
      if (!entries.length) return null;
      const total = entries.reduce((sum, [, value]) => sum + value, 0);
      let roll = hash(slot + "|" + key) * total;
      let pick = entries[0][0];
      for (const [name, value] of entries) {
        if ((roll -= value) <= 0) { pick = name; break; }
      }
      return translateWeather(pick, climate, night);
    };
    const weatherAtSlot = (node, slot) => {
      const base = climateOf(node);
      if (!base || indoorNode(node)) return null;
      const chapter = node?.ch ?? save.adv?.chapter;
      const key = chapter != null && chapters[chapter] && node.name !== "Parc de la pension" ? "ch" + chapter : node?.name;
      const climate = key === node?.name ? base : chapterClimate(chapter) || base;
      const night = slot === slotOf(now) ? phase() === "night" : phaseIndex(new Date(slot * (W.SLOT_MS || HOUR))) === 2;
      return weatherFromClimate(key, climate, slot, night);
    };
    const chapterWeatherAt = (chapter, time) => {
      const entry = chapters[chapter];
      if (!entry) return undefined;
      const slot = slotOf(time);
      const fixed = entry.weather;
      if (fixed) return Array.isArray(fixed) ? fixed[slot % fixed.length] : fixed;
      const climate = chapterClimate(chapter);
      if (!climate) return null;
      return weatherFromClimate("ch" + chapter, climate, slot, phaseIndex(new Date(time)) === 2);
    };
    const chapterFixed = (node, slot) => {
      const weather = chapters[node?.ch ?? save.adv?.chapter]?.weather;
      if (!weather || node?.name === "Parc de la pension") return null;
      return Array.isArray(weather) ? weather[slot % weather.length] : weather;
    };
    const weatherCurrent = (node) => {
      // Game conditions override: when the game DOM knows the phase/season but
      // has no current weather, treat weather as unknown (no weather subset)
      // instead of falling back to the model's own forecast.
      if (override) {
        if (!Object.prototype.hasOwnProperty.call(override, "weather")) return null;
        return indoorNode(node) ? null : override.weather;
      }
      if (node && node.weather !== undefined) return node.weather;
      if (!node || indoorNode(node)) return null;
      const slot = slotOf(now);
      return chapterFixed(node, slot) || weatherAtSlot(node, slot);
    };
    const weatherMult = (node, id) => {
      const weather = weatherCurrent(node);
      const type = W.TYPES?.[weather];
      if (!type) return 1;
      return (DEX[id]?.types || []).reduce((mult, name) => mult * (type.encounters?.[name] ?? 1), 1);
    };
    const WEATHER = { current: weatherCurrent, chapterAt: chapterWeatherAt, encounterMult: weatherMult, climateOf, TYPES: W.TYPES, SLOT_MS: W.SLOT_MS, CHANCE: W.CHANCE };
    const baseOf = (id) => formMap[id]?.base ?? id;
    const isForm = (id) => !!formMap[id];
    const seasonOf = (id) => formMap[id]?.season ?? (forms.some((form) => form.base === id && form.season) ? "spring" : null);
    const formsOf = (id) => [id, ...forms.filter((form) => form.base === id).map((form) => form.id)];
    const formLabel = (id) => formMap[id]?.form || null;
    const FORMS = { LIST: forms, isForm, baseOf, seasonOf, formsOf, label: formLabel };
    // Active berry buffs scale wild weights when no special mode is running.
    const tierList = wild.tiers || [];
    const tierIndexById = wild.tierIndex || {};
    const buffBerries = wild.buffBerries || {};
    const tierOf = (id) => tierList[tierIndexById[baseOf(+id)] ?? tierIndexById[+id] ?? 0] || { key: "common" };
    const activeBerry = (family) => {
      const active = save.buffs?.[family];
      if (!active || !(active.until > now) || (active.side === "from" && save.link?.side === "to")) return null;
      const berry = Object.hasOwn(buffBerries, active.key) ? buffBerries[active.key] : null;
      return berry?.family === family ? berry : null;
    };
    const rareBerry = activeBerry("rare");
    const dexMult = activeBerry("dex")?.mult ?? 1;
    const caughtHere = (id) => !!save.dex?.[id]?.regs?.[regionKey(save.adv?.chapter ?? 0)];
    const buffsActive = () => {
      const adv = save.adv || {};
      return !adv.event && !adv.zone && !adv.league && (!!rareBerry || dexMult > 1);
    };
    const familyMult = (id) => {
      const tier = tierOf(id).key;
      const rareMult = rareBerry?.only ? Number(tier === rareBerry.only)
        : tier === rareBerry?.tier ? rareBerry.mult : 1;
      return rareMult * (caughtHere(id) ? 1 : dexMult);
    };
    const config = {
      WEATHER: W,
      CONDITIONAL_WILD: wild.conditionalWild,
      TIME_WEIGHTS: wild.timeWeights,
      WILD_EVOLVED_LEVELS: wild.wildEvolvedLevels,
      STAGE_ODDS: wild.stageOdds,
      MAX_LEVEL: wild.maxLevel,
      TRAINER_ITEM_EVO_LEVEL: wild.trainerItemEvoLevel,
      DAILY_SPOTS: wild.dailySpots,
      ZONE_EXTRAS: wild.zoneExtras,
      PHENOMENA: wild.phenomena,
      TIME_EVOLUTIONS: wild.timeEvolutions,
    };
    const a = {
      CONFIG: config,
      STORY: story,
      WEATHER,
      DAYTIME,
      FORMS,
      POKEDEX: Object.values(DEX),
      ENCOUNTERS: habitatData.encounters || {},
      HABITATS: habitatData.habitatsByKey || habitatData.habitats || {},
      UNOWN: { isUnown: (id) => unownIds.has(+id), ids: [...unownIds] },
      EVOLUTIONS: evoAll,
      Game: { S: save, DEX, now: () => now, random: Math.random },
      Roaming: { weatherAt: () => null, here: () => null, free: () => false, level: () => 0, update: () => [] },
      SCENES: undefined,
    };
    const h = story;
    const s = config;
    const g = (to, chapter) => baseOf(+to) <= regionDex(chapter)[1];

    const habitatKey = (node) => node?.habitat || (node?.areas?.length ? `${node.name}|${node.areas.join("+")}` : (node?.species?.length ? `${node.name}|species` : null));
    const sameKey = (aKey, bKey) => aKey && (aKey === bKey || (bKey && bKey.startsWith(aKey + "|")));
    const rotatingPool = (key) => (s.DAILY_SPOTS || []).some((spot) =>
      spot.zones?.length > 1 && spot.zones.some((zone) => sameKey(zone, key)));
    function H(node) {
      const key = habitatKey(node);
      const base = a.HABITATS[key] || null;
      const extras = [
        ...(s.DAILY_SPOTS || []).filter((spot) => spot.zones?.length === 1 && sameKey(spot.zones[0], key)),
        ...Object.entries(s.ZONE_EXTRAS || {}).filter(([day]) => sameKey(day, key)).map(([, spot]) => spot),
      ];
      if (!base || !extras.length) return base;
      const merged = { ...base.base };
      const total = Object.values(base.base || {}).reduce((sum, value) => sum + value, 0);
      const babies = [];
      for (const spot of extras) {
        const pool = spot.pool || { [spot.id]: 1 };
        const sum = Object.values(pool).reduce((acc, value) => acc + value, 0);
        const share = total * spot.share / (1 - spot.share);
        for (const [id, value] of Object.entries(pool)) {
          const form = FORM_KEYS[id]?.[node.bg] ?? +id;
          merged[form] = Math.round(((merged[form] || 0) + share * value / sum) * 100) / 100;
          if (spot.babies) babies.push(form);
        }
      }
      return { ...base, base: merged, allow: babies };
    }
    function Re(areas, chapter, lv) {
      const out = [];
      for (const area of areas || []) {
        const entries = a.ENCOUNTERS[area] || [];
        const staticOnly = entries.every((entry) => /static/.test(entry[4]));
        for (const [id, min, max, baseWeight, method, time] of entries) {
          if ((/gift|static|npc-trade|pokeflute|squirt-bottle|roaming|honey-tree|pokemon-ranger|feebas-tile/.test(method)
            && !/walk|surf|rod/.test(method) && !(staticOnly && /static/.test(method))) || max >= 100) continue;
          let value = DAYTIME.weight(id, baseWeight, time, area);
          if (!value) continue;
          const walk = /walk/.test(method);
          const rodOnly = /rod/.test(method) && !walk && !/surf/.test(method);
          if (rodOnly) { value *= 0.15; } else if (/surf/.test(method) && !walk) { value *= 0.5; } else if (/headbutt|rock-smash/.test(method) && !walk) { value *= 0.25; }
          if (isLegend(id) || DEX[id]?.baby) continue;
          if (lv) out.push({ id, min: lv[0], max: lv[1], w: value });
          else out.push({ id, min: levelAt(chapter, min), max: levelAt(chapter, rodOnly ? Math.min(max, min + 10) : max), w: value });
        }
      }
      const rare = (areas || []).flatMap((area) => h.RARE_WILD[area] || []);
      if (out.length && rare.length) {
        const total = out.reduce((sum, entry) => sum + entry.w, 0);
        const min = Math.min(...out.map((entry) => entry.min));
        const max = Math.max(...out.map((entry) => entry.max));
        for (const item of rare) {
          const original = typeof item === "number" ? item : item.id;
          const id = lv ? L(original, (lv[0] + lv[1]) / 2, chapter) : original;
          const finalShare = id !== original && !(evoAll[id] || []).length ? item.final : undefined;
          const share = finalShare ?? item.share ?? h.RARE_SHARE;
          out.push({ id, min, max, w: total * share });
        }
      }
      return oe(out);
    }
    const prevoRoot = (id) => {
      let current = id;
      while (PREVO[current] && !DEX[PREVO[current].from]?.baby) current = PREVO[current].from;
      return current;
    };
    function oe(list) {
      const seen = new Set(list.map((entry) => entry.id));
      const extra = [];
      for (const entry of list) {
        const root = prevoRoot(entry.id);
        if (root !== entry.id && !seen.has(root) && !isLegend(root)) {
          seen.add(root);
          entry.w /= 2;
          extra.push({ ...entry, id: root });
        }
      }
      return list.concat(extra);
    }
    function Je(habitat, node, chapter) {
      const indoor = indoorNode(node);
      const conditions = new Set();
      if (!indoor) {
        conditions.add(phase());
        const weather = weatherCurrent(node);
        if (weather) conditions.add(weather);
        const seasonKey = season();
        if (seasonKey) conditions.add(seasonKey);
      }
      if (conditions.has("morning")) conditions.add("day");
      const currentSeason = season();
      const seasonKeys = new Set(seasons.map((entry) => entry.key));
      const active = (key, id) => conditions.has(key) || (seasonKeys.has(key) && key === seasonOf(+id));
      const previewDepth = (id) => {
        let depth = 0;
        let current = id;
        while (PREVO[current] && !DEX[PREVO[current].from]?.baby) { depth += 1; current = PREVO[current].from; }
        return depth;
      };
      const pt = Re(node.areas, chapter, node.lv);
      const band = node.lv || bandOf(chapter) || [2, 5];
      const nonEvolved = pt.filter((entry) => !previewDepth(entry.id));
      const usable = nonEvolved.length ? nonEvolved : pt;
      const minLevel = usable.length ? Math.min(...usable.map((entry) => entry.min)) : (band[0] ?? 2);
      const maxLevel = usable.length ? Math.max(...usable.map((entry) => entry.max)) : (band[1] ?? 5);
      const levelOf = (id) => {
        const own = pt.filter((entry) => entry.id === id);
        const offset = habitat.lv?.[id] ?? previewDepth(id) * (s.WILD_EVOLVED_LEVELS || 0);
        const bump = (level) => Math.min(s.MAX_LEVEL || 100, level + offset);
        return own.length
          ? { min: bump(Math.min(...own.map((entry) => entry.min))), max: bump(Math.max(...own.map((entry) => entry.max))) }
          : { min: bump(minLevel), max: bump(maxLevel) };
      };
      const maxId = regionOf(chapter)?.dex?.[1] ?? 151;
      const kept = (id) => id <= maxId || (a.UNOWN?.isUnown(id) && maxId >= 201) || (isForm(id) && baseOf(id) <= maxId);
      const allowed = (id) => kept(id) && !isLegend(id) && (!DEX[id]?.baby || (habitat.allow || []).includes(id));
      const baseWeights = habitat.base || {};
      const weights = { ...baseWeights };
      const whens = {};
      const onWeights = {};
      const zeroed = new Set();
      const gifts = save.adv?.gifts || {};
      const quest = new Set();
      for (const [key, pool] of Object.entries(habitat)) {
        if (key.startsWith("quest:") && !gifts[key.slice(6)]) for (const id of Object.keys(pool)) quest.add(+id);
      }
      for (const [key, pool] of Object.entries(habitat)) {
        if (key === "base" || key === "lv" || key === "allow" || key.startsWith("quest:")) continue;
        for (const [id, value] of Object.entries(pool)) {
          if (baseWeights[id] > 0) {
            if ((key === "night" || key === "day") && value === 0) {
              whens[id] = [key === "night" ? "day" : "night"];
              onWeights[id] = baseWeights[id];
            }
          } else if (value > 0) {
            (whens[id] ||= []).push(key);
            if (onWeights[id] == null) onWeights[id] = value;
          }
          if (active(key, id)) {
            if (value === 0) zeroed.add(id);
            weights[id] = baseWeights[id] > 0 ? weights[id] * value / baseWeights[id] : value;
          }
        }
      }
      const seasonWeights = {};
      for (const entry of seasons) {
        for (const [id, value] of Object.entries(habitat[entry.key] || {})) {
          if (value > 0) {
            (seasonWeights[id] ||= []).push(entry.key);
            onWeights[id] = Math.max(onWeights[id] || 0, value);
          }
        }
      }
      for (const [id, keys] of Object.entries(seasonWeights)) {
        whens[id] = keys;
        if (currentSeason && !keys.includes(currentSeason)) zeroed.add(id);
      }
      for (const id of zeroed) weights[id] = 0;
      const pool = Object.entries(weights)
        .filter(([id, value]) => value > 0 && allowed(+id) && !quest.has(+id))
        .map(([id, value]) => ({ id: +id, ...levelOf(+id), w: value, when: whens[id], on: true }));
      for (const id of Object.keys(whens)) {
        if (!allowed(+id) || quest.has(+id) || pool.some((entry) => entry.id === +id)) continue;
        pool.push({ id: +id, ...levelOf(+id), w: 0, off: true, on: false, when: whens[id], wOn: onWeights[id] });
      }
      // A species whose entire level range is below its level evolution
      // becomes its predecessor. Merge overlapping rows in client pool order.
      const merged = new Map();
      for (const entry of pool) {
        for (let previous = PREVO[entry.id];
          previous?.level > 1 && DEX[previous.from] && !DEX[previous.from].baby && entry.max < previous.level;
          previous = PREVO[entry.id]) {
          Object.assign(entry, { id: previous.from, ...levelOf(previous.from) });
        }
        const existing = merged.get(entry.id);
        if (!existing || (existing.off && !entry.off)) {
          merged.set(entry.id, entry);
        } else if (!entry.off) {
          existing.w += entry.w;
          existing.min = Math.min(existing.min, entry.min);
          existing.max = Math.max(existing.max, entry.max);
          existing.when = existing.when && entry.when ? [...new Set([...existing.when, ...entry.when])] : undefined;
        }
      }
      return [...merged.values()];
    }
    const ra = (node) => {
      const set = new Set();
      if (!node || indoorNode(node)) return set;
      const current = phase();
      set.add(current === "morning" ? "day" : current);
      const weather = weatherCurrent(node);
      if (weather) set.add(weather);
      set.add(season());
      return set;
    };
    const ce = (node) => node.pool || (node.species && node.lv ? node.species.filter((id) => !DEX[id]?.baby).map((id) => ({ id, min: node.lv[0], max: node.lv[1], w: 1 })) : null);
    function L(id, level, chapter) {
      let current = id;
      for (let entry; (entry = (evoAll[current] || []).find((candidate) => g(candidate.to, chapter) && candidate.level && candidate.level <= level));) current = entry.to;
      return current;
    }
    function G(list, node, chapter) {
      let pool = list.map((entry) => ({ ...entry, w: entry.w * weatherMult(node, entry.id) }));
      if (!node?.bg) return pool;
      const indoor = indoorNode(node);
      const ruleSet = s.CONDITIONAL_WILD || { OFF: 0, DROP: 0.2, RULES: [] };
      const activeSet = new Set([phase(), weatherCurrent(node)].filter(Boolean));
      const maxId = node?.dex?.[1] ?? regionOf(chapter)?.dex?.[1] ?? 151;
      const allowedSet = ie(chapter);
      const total = pool.reduce((sum, entry) => sum + entry.w, 0);
      const min = Math.min(...pool.map((entry) => entry.min));
      const max = Math.max(...pool.map((entry) => entry.max));
      for (const rule of ruleSet.RULES) {
        const match = rule.area || rule.place
          ? (rule.area ? (node.areas || []).includes(rule.area) : node.name === rule.place)
          : (!indoor && (!rule.bg || rule.bg === node.bg));
        if (!match) continue;
        const on = rule.when.every((key) => activeSet.has(key));
        if (on && rule.drop) pool = pool.map((entry) => rule.drop.includes(entry.id) ? { ...entry, w: entry.w * ruleSet.DROP } : entry);
        for (const [id, share] of rule.add || []) {
          const target = rule.evolve ? L(id, (min + max) / 2, chapter) : id;
          if (target <= maxId && !isLegend(target) && !DEX[target]?.baby && (rule.only || allowedSet.has(target))) {
            pool.push({ id: target, min, max, w: total * share * (on ? 1 : ruleSet.OFF), off: !on, when: rule.when, on, wOn: total * share });
          }
        }
      }
      return pool;
    }
    const ieCache = new Map();
    function ie(chapter) {
      if (ieCache.has(chapter)) return ieCache.get(chapter);
      const set = new Set();
      const first = Math.max(0, firstChapterOf(regionKey(chapter)));
      for (let index = first; index <= chapter; index++) {
        for (const step of chapters[index]?.steps || []) {
          const pool = ce(step) || (step.areas ? Re(step.areas, index, step.lv) : []);
          for (const entry of pool) set.add(entry.id);
        }
      }
      ieCache.set(chapter, set);
      return set;
    }
    function Pa(chapter) {
      return Re(chapters[chapter]?.steps?.flatMap((step) => step.areas || []) || [], chapter, bandOf(chapter));
    }
    function He(list, roller) {
      const total = list.reduce((sum, entry) => sum + entry.w, 0);
      let roll = roller() * total;
      for (const entry of list) if ((roll -= entry.w) <= 0) return { id: entry.id, level: entry.min + Math.floor(roller() * (entry.max - entry.min + 1)) };
      return { id: list[0].id, level: list[0].min };
    }
    function Ce(node, chapter, mode) {
      const habitat = H(node);
      const special = !habitat && node.special && node.pool
        ? node.pool.filter((entry) => !entry.when || entry.when.some((key) => ra(node).has(key)))
        : null;
      let pool = habitat
        ? Je(habitat, node, chapter)
        : special?.length
          ? special.map((entry) => ({ ...entry, when: undefined }))
          : (ce(node) || (node.areas ? Re(node.areas, chapter, node.lv) : []));
      let inactive = [];
      if (pool.some((entry) => entry.w > 0)) {
        if (!habitat && !special?.length) pool = G(pool, node, chapter);
        inactive = mode ? pool.filter((entry) => entry.off) : [];
        pool = pool.filter((entry) => !entry.off);
      } else {
        pool = Pa(chapter);
      }
      const total = pool.reduce((sum, entry) => sum + entry.w, 0) || 1;
      const merged = new Map();
      for (const entry of pool) {
        const current = merged.get(entry.id) || { id: entry.id, w: 0, min: entry.min, max: entry.max, when: entry.when };
        if (!entry.when) current.when = undefined;
        current.w += entry.w;
        current.min = Math.min(current.min, entry.min);
        current.max = Math.max(current.max, entry.max);
        merged.set(entry.id, current);
      }
      const out = [...merged.values()]
        .filter((entry) => entry.w > 1e-9)
        .map((entry) => ({ ...entry, pct: entry.w / total, on: true }))
        .sort((left, right) => right.pct - left.pct);
      for (const entry of inactive) {
        if (merged.has(entry.id) || out.some((row) => row.id === entry.id)) continue;
        out.push({ id: entry.id, min: entry.min, max: entry.max, when: entry.when, on: false, pct: entry.wOn / (total + entry.wOn) });
      }
      return out;
    }
    // The wild battle uses Ra/ba, not the guide's Ce: the raw pool in game
    // order, with no dedup/sort. Ce stays for the dex guide tables.
    function Ra(node, chapter) {
      const habitat = H(node);
      if (habitat) {
        const pool = Je(habitat, node, chapter).filter((entry) => entry.w > 0);
        if (pool.length) return pool;
      }
      if (node && node.special && Array.isArray(node.pool)) {
        const cond = ra(node);
        const pool = node.pool.filter((entry) => !entry.when || entry.when.some((key) => cond.has(key)));
        if (pool.length) return pool;
      }
      const own = ce(node);
      if (own) return G(own, node, chapter);
      const areas = node && node.areas ? Re(node.areas, chapter, node.lv) : [];
      return areas.length ? G(areas, node, chapter) : Pa(chapter);
    }
    function ba(node, chapter) {
      const pool = Ra(node, chapter);
      const range = node && Array.isArray(node.dex) ? node.dex : null;
      return range
        ? pool.filter((entry) => +entry.id >= +range[0] && +entry.id <= +range[1])
        : pool;
    }
    const sourceOf = (node) => {
      if (H(node)) return "habitat";
      if (node?.special && node.pool) return "node";
      if (ce(node)) return "node";
      if (node?.areas?.length) return "encounters";
      return "chapter";
    };
    const conditions = (node) => ({ phase: phase(), weather: weatherCurrent(node), season: season() });
    const ge = (id, level, chapter) => {
      const line = [id];
      for (let entry; line.length < 3 && (entry = (evoAll[line[line.length - 1]] || []).find((candidate) => g(candidate.to, chapter) && (candidate.level ? candidate.level <= level : false)));) line.push(entry.to);
      return line;
    };
    const odds = (line) => {
      const stages = (s.STAGE_ODDS || [70, 25, 5]).slice(0, line.length);
      const total = stages.reduce((sum, value) => sum + value, 0);
      return line.map((id, index) => ({ id, p: stages[index] / total }));
    };
    const stageOdds = (id, level, chapter) => {
      const stages = odds(ge(id, level, chapter));
      if (!buffsActive()) return stages;
      const weighted = stages.map(({ id, p }) => ({ id, p: p * familyMult(id) }));
      const total = weighted.reduce((sum, { p }) => sum + p, 0);
      return total > 0 ? weighted.map(({ id, p }) => ({ id, p: p / total })) : stages;
    };
    // With a rare/dex buff active, each pool weight is
    // multiplied by the expected tier/dex multiplier of its evolution line.
    const scalePool = (pool, chapter) => {
      if (!buffsActive()) return pool;
      const weighted = pool.map((entry) => {
        const expected = odds(ge(entry.id, entry.max, chapter))
          .reduce((sum, stage) => sum + stage.p * familyMult(stage.id), 0);
        return expected === 1 ? entry : { ...entry, w: entry.w * expected };
      });
      return weighted.some(({ w }) => w > 0) ? weighted : pool;
    };

    const poolFor = (node, chapter) => {
      if (!node) return { pool: [], source: "missing", conditions: conditions(node) };
      const pool = scalePool(ba(node, chapter), chapter).filter(({ w }) => w > 0);
      return {
        pool,
        source: sourceOf(node),
        conditions: conditions(node),
        predictionUnavailable: rotatingPool(habitatKey(node)) ? "rotating-pool" : null,
      };
    };

    return { poolFor, sourceOf, stageOdds, DEX, FORMS, weather: WEATHER, day: DAYTIME, conditions, baseOf, isForm, seasonOf, label: formLabel };
  }

  return { create };
});
