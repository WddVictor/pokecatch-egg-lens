(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchHunt = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SHINY_RATE = 1 / 2048;
  const SCAN_LIMIT = 50000;
  const SHINY_BUFFS = { "starf-berry": 2 };
  const SPECIES_SALT = 0;
  const LEVEL_SALT = 1;
  const HOUR = 3600000;
  const MINUTE = 60000;
  const SEASONS = ["spring", "summer", "autumn", "winter"];
  const STAGE_ODDS = [70, 25, 5];
  const PACE_WINDOW = 600000;
  const PACE_GAP = 60000;
  const PACE_MIN_BATTLES = 20;
  // 星桃果等闪光 buff 的持续时间（客户端 CONFIG.BUFF_MIN，分钟）。
  const BUFF_MIN = 60;
  // 普通道具节点的抽取池（客户端 CONFIG.ITEM_TABLE），权重按徽章数解锁树果。
  const ITEM_TABLE = [
    ["berry-oran", 18], ["berry-pecha", 8], ["berry-sitrus", 3],
    ["razz-berry", 6], ["golden-razz-berry", 4], ["nanab-berry", 4],
    ["enigma-berry", 4], ["pinap-berry", 4], ["lansat-berry", 4],
    ["starf-berry", 0.75], ["money", 29.75], ["stone", 10],
  ];
  const BERRY_BADGES = {
    "berry-pecha": 3,
    "golden-razz-berry": 3,
    "berry-sitrus": 6,
    "nanab-berry": 6,
    "enigma-berry": 6,
    "starf-berry": 8,
    "belue-berry": 8,
  };

  function phaseOf(now) {
    const hour = new Date(now).getHours();
    if (hour < 8 || hour >= 20) return "night";
    return hour < 10 ? "morning" : "day";
  }

  function seasonOf(now) {
    const day = new Date(now);
    const dateNumber = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86400000;
    return SEASONS[Math.floor(dateNumber / 3) % SEASONS.length];
  }

  function chapterWeather(chapter, now) {
    const fixed = chapter && chapter.weather;
    if (Array.isArray(fixed)) {
      return fixed.length ? fixed[Math.floor(now / HOUR) % fixed.length] : undefined;
    }
    return fixed || undefined;
  }

  // Only the most recent 10 minutes count; a gap over a minute starts a new
  // segment, and the trailing segment must cover at least 20 battles and a
  // minute of wall clock before its rate is trusted. Future timestamps are
  // ignored, and a segment containing a wildN rollback (leaving a shiny
  // battle) is dropped instead of producing a negative rate.
  function paceOf(samples, now = Date.now()) {
    if (!Array.isArray(samples)) return null;
    const recent = samples
      .filter((sample) => sample && Number.isFinite(+sample.at) && Number.isFinite(+sample.wildN))
      .filter((sample) => +sample.at <= now && now - +sample.at <= PACE_WINDOW)
      .sort((a, b) => +a.at - +b.at);
    if (recent.length < 2) return null;

    let startIndex = recent.length - 1;
    while (startIndex > 0 && +recent[startIndex].at - +recent[startIndex - 1].at <= PACE_GAP) {
      startIndex -= 1;
    }
    const segment = recent.slice(startIndex);
    for (let index = 1; index < segment.length; index++) {
      if (+segment[index].wildN - +segment[index - 1].wildN < 0) return null;
    }
    const first = segment[0];
    const last = segment[segment.length - 1];
    const spanMs = +last.at - +first.at;
    const battles = +last.wildN - +first.wildN;
    if (spanMs < PACE_GAP || battles < PACE_MIN_BATTLES) return null;
    return { perMinute: battles / (spanMs / MINUTE), spanMs, count: segment.length };
  }

  // 章节节点速度：同一个 chapter 内节点非递减的尾段；换章/节点表重建会断开。
  function nodePaceOf(samples, now = Date.now()) {
    if (!Array.isArray(samples)) return null;
    const recent = samples
      .filter((sample) => sample && Number.isFinite(+sample.at) && Number.isFinite(+sample.node))
      .filter((sample) => +sample.at <= now && now - +sample.at <= PACE_WINDOW)
      .map((sample) => ({
        at: +sample.at,
        node: Math.max(0, Math.floor(+sample.node)),
        chapter: sample.chapter == null ? null : +sample.chapter,
        nodeCount: Number.isFinite(+sample.nodeCount) ? Math.max(0, Math.floor(+sample.nodeCount)) : null,
      }))
      .sort((a, b) => a.at - b.at);
    if (recent.length < 2) return null;

    let startIndex = recent.length - 1;
    while (startIndex > 0) {
      const previous = recent[startIndex - 1];
      const current = recent[startIndex];
      if (current.chapter !== previous.chapter) break;
      if (current.at - previous.at > PACE_GAP) break;
      if (current.node < previous.node) break;
      startIndex -= 1;
    }
    const segment = recent.slice(startIndex);
    const first = segment[0];
    const last = segment[segment.length - 1];
    const spanMs = last.at - first.at;
    const nodes = last.node - first.node;
    if (spanMs < PACE_GAP || nodes < 2) return null;
    const perMinute = nodes / (spanMs / MINUTE);
    const remaining = last.nodeCount != null ? Math.max(0, last.nodeCount - last.node) : null;
    return {
      perMinute,
      spanMs,
      count: segment.length,
      chapter: last.chapter,
      node: last.node,
      nodeCount: last.nodeCount,
      remaining,
      etaMs: remaining != null ? (remaining / perMinute) * MINUTE : null,
    };
  }

  function formatEta(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "—";
    const totalMinutes = Math.round(ms / MINUTE);
    if (totalMinutes < 60) return `约 ${totalMinutes} 分钟`;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes ? `约 ${hours} 小时 ${minutes} 分` : `约 ${hours} 小时`;
  }

  function create(deps) {
    const qs = deps && deps.qs;
    const regions = (deps && deps.regions) || {};
    const chapters = (deps && deps.chapters) || [];
    const habitats = (deps && deps.habitats) || {};
    const pokemon = deps && deps.pokemon;
    const evolutions = deps && deps.evolutions;
    const habitatIndex = habitats.habitats || {};
    const habitatVariants = habitats.habitatVariants || {};
    const habitatsByKey = habitats.habitatsByKey || {};
    const encounters = habitats.encounters || {};
    const wildModel = deps && deps.wildModel;
    const wildData = deps && deps.wildData;
    const wildForms = new Map(((wildData && wildData.forms) || []).map((form) => [+form.id, form]));
    const wildFormBase = (wildData && wildData.formBase) || {};
    const officialRegions = new Map((wildData?.regions || []).filter(({ key }) => key).map((region) => [region.key, region]));
    const hordeRegion = wildData?.horde?.REGION;
    const hordeChapter = hordeRegion ? wildData.chapters?.findIndex(({ reg }) => reg === hordeRegion) : -1;
    if (typeof qs !== "function") throw new Error("hunt: qs is required");

    function wildFor(save, now, conditions) {
      if (!wildModel || typeof wildModel.create !== "function" || !wildData) return null;
      try {
        return wildModel.create({
          wild: wildData,
          habitat: habitats,
          pokemon: pokemon || {},
          evolutions: evolutions || {},
          save: save || {},
          now,
          conditions: conditions || null,
        });
      } catch (error) {
        return null;
      }
    }

    // 到达章节时已获得的徽章数；树果按此解锁（客户端 st() / BERRY_BADGES）。
    function badgesBefore(chapterIndex) {
      const list = wildData && Array.isArray(wildData.chapters) ? wildData.chapters : [];
      const chapter = list[chapterIndex];
      if (!chapter) return 0;
      const region = chapter.reg || "kanto";
      let badges = 0;
      for (let index = 0; index < chapterIndex; index++) {
        const entry = list[index];
        if (!entry || (entry.reg || "kanto") !== region) continue;
        if (Array.isArray(entry.steps)
          && entry.steps.some((step) => step && step.kind === "gym" && step.badge)) {
          badges += 1;
        }
      }
      return badges;
    }

    // 普通道具节点（没有 find/loot）的候选概率；到达时用 Math.random 抽，
    // 所以只能给出概率，不能确定具体道具。
    function itemOdds(chapterIndex) {
      const badges = badgesBefore(chapterIndex);
      const badgesByBerry = wildData?.berryBadges || BERRY_BADGES;
      const rows = (wildData?.itemTable || ITEM_TABLE)
        .map(([key, weight]) => ({ key, weight: badges < (badgesByBerry[key] || 0) ? 0 : weight }))
        .filter((row) => row.weight > 0);
      const total = rows.reduce((sum, row) => sum + row.weight, 0);
      if (!total) return [];
      return rows
        .map((row) => ({ key: row.key, p: row.weight / total }))
        .sort((a, b) => b.p - a.p);
    }

    function nameOf(id) {
      const numeric = +id;
      if (pokemon && pokemon[numeric] && pokemon[numeric].name) return pokemon[numeric].name;
      const form = wildForms.get(numeric);
      if (form) {
        const base = pokemon && pokemon[form.base];
        return `${base && base.name ? base.name : "#" + form.base} (${form.form || form.name || form.id})`;
      }
      return `#${numeric}`;
    }

    function baseOf(id) {
      const numeric = +id;
      return wildFormBase[numeric] != null ? +wildFormBase[numeric] : numeric;
    }

    let stageModel = null;
    let stageModelAt = 0;

    function seedOf(save) {
      return `${save?.trainer?.since ?? ""}:${save?.trainer?.id ?? ""}`;
    }

    function readWildN(save) {
      const value = save && save.wildN;
      if (Number.isFinite(value)) {
        return { value: Math.max(0, Math.floor(value)), source: "wildN" };
      }
      return {
        value: Math.max(0, Math.floor(+(save && save.stats && save.stats.battles) || 0)),
        source: "battles",
      };
    }

    function chapterOf(save) {
      const index = Number.isInteger(save?.adv?.chapter) ? save.adv.chapter : 0;
      const chapter = chapters[index] || null;
      const official = wildData?.chapters?.[index];
      const officialRegion = official ? (official.reg || "kanto") : null;
      return official && (!chapter || chapter.region !== officialRegion)
        ? { ...official, region: officialRegion }
        : chapter;
    }

    function regionDexComplete(save, regionKey) {
      const range = officialRegions.get(regionKey)?.dex || (hasOwn(regions, regionKey) ? regions[regionKey] : null);
      if (!range) return false;
      for (let id = range[0]; id <= range[1]; id++) {
        if (!save?.dex?.[id]) return false;
      }
      return true;
    }

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key);
    }

    function activeConditions(chapter, now) {
      const phase = phaseOf(now);
      const active = new Set([phase]);
      if (phase === "morning") active.add("day");
      const weather = chapterWeather(chapter, now);
      if (weather) active.add(weather);
      active.add(seasonOf(now));
      return active;
    }

    function levelRangeOf(node) {
      return Array.isArray(node.lv) && node.lv.length >= 2 ? [+node.lv[0], +node.lv[1]] : null;
    }

    function habitatAt(node, areasKey) {
      if (node.habitat) {
        if (typeof node.habitat === "object") return node.habitat;
        if (hasOwn(habitatsByKey, node.habitat)) return habitatsByKey[node.habitat];
        if (hasOwn(habitatIndex, node.habitat)) return habitatIndex[node.habitat];
        return null;
      }
      if (node.name) {
        if (areasKey) {
          const key = `${node.name}|${areasKey}`;
          if (hasOwn(habitatsByKey, key)) return habitatsByKey[key];
        }
        if (Array.isArray(node.species) && node.species.length) {
          const key = `${node.name}|species`;
          if (hasOwn(habitatsByKey, key)) return habitatsByKey[key];
        }
      }
      if (!areasKey) return null;
      const variants = habitatVariants[areasKey];
      if (Array.isArray(variants) && variants.length) {
        const named = node.name ? variants.find((variant) => variant.name === node.name) : null;
        return (named || variants[0]).value;
      }
      if (hasOwn(habitatIndex, areasKey)) return habitatIndex[areasKey];
      return null;
    }

    function habitatPool(habitat, node, chapter, now) {
      const active = activeConditions(chapter, now);
      const merged = { ...(habitat.base || {}) };
      // Client order matters: active conditions overwrite base, 0 removes an entry.
      for (const [condition, weights] of Object.entries(habitat)) {
        if (condition === "base" || !active.has(condition)) continue;
        for (const [id, weight] of Object.entries(weights)) {
          if (+weight <= 0) delete merged[id];
          else merged[id] = +weight;
        }
      }

      const range = chapter && hasOwn(regions, chapter.region) ? regions[chapter.region] : null;
      const allow = Array.isArray(habitat.allow) ? habitat.allow.map(Number) : [];
      const lvOffsets = habitat.lv || {};
      const level = levelRangeOf(node);
      const pool = [];
      for (const [id, weight] of Object.entries(merged)) {
        const numericId = +id;
        // Regional dex upper bound only: earlier-generation species are real spawns.
        if (range && numericId > range[1] && !allow.includes(numericId)) continue;
        const offset = level && lvOffsets[id] !== undefined ? +lvOffsets[id] : 0;
        pool.push({
          id: numericId,
          w: weight,
          min: level ? level[0] + offset : null,
          max: level ? level[1] + offset : null,
        });
      }
      const result = { pool, source: "habitat" };
      if (!level) result.levelUnknown = true;
      return result;
    }

    function encounterPool(areas, level) {
      const seen = new Set();
      const pool = [];
      for (const area of areas) {
        const entries = encounters[area];
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (!Array.isArray(entry)) continue;
          const id = +entry[0];
          if (!id || seen.has(id)) continue;
          seen.add(id);
          pool.push({
            id,
            w: 1,
            min: level ? level[0] : +entry[1],
            max: level ? level[1] : +entry[2],
          });
        }
      }
      return pool;
    }

    function activePool(node, chapterIndex, now = Date.now(), conditions = null, save = null, model = null) {
      if (!node) return { pool: [], source: "missing" };
      const activeModel = model || wildFor(save, now, conditions);
      if (activeModel) {
        const result = activeModel.poolFor(node, chapterIndex);
        return {
          pool: (result.pool || []).map((entry) => ({
            id: +entry.id,
            w: +entry.w,
            min: entry.min == null ? null : +entry.min,
            max: entry.max == null ? null : +entry.max,
          })),
          source: result.source,
          conditions: result.conditions,
          predictionUnavailable: result.predictionUnavailable,
        };
      }
      const chapter = chapters[chapterIndex] || null;
      const areas = Array.isArray(node.areas) ? node.areas : [];
      const areasKey = areas.length ? areas.join("+") : null;

      // Game Ra order: habitat first, then the node's own pool/species.
      const habitat = habitatAt(node, areasKey);
      if (habitat) return habitatPool(habitat, node, chapter, now);

      if (Array.isArray(node.pool)) {
        const active = activeConditions(chapter, now);
        const pool = node.pool
          .filter((entry) => !entry.when || !entry.when.length || entry.when.some((c) => active.has(c)))
          .map((entry) => ({ id: +entry.id, w: +entry.w, min: +entry.min, max: +entry.max }));
        return { pool, source: "node" };
      }

      const level = levelRangeOf(node);
      if (Array.isArray(node.species) && node.species.length && level) {
        return {
          pool: node.species.map((id) => ({ id: +id, w: 1, min: level[0], max: level[1] })),
          source: "node",
        };
      }

      const pool = encounterPool(areas, level);
      if (pool.length) return { pool, source: "encounters", approximate: true };
      return { pool: [], source: "missing" };
    }

    function rollSpecies(seed, n, salt = SPECIES_SALT) {
      return qs(`${seed}|wildsp|${n}|${salt}`);
    }

    // A region with a mythical roll consumes one wildsp roll before He, so
    // ordinary species/level use salt 1/2 there. Kalos has no such roll and
    // uses salt 0/1. way nodes always skip the mythical check; saltOffset
    // shifts the pair. phenom nodes have no base prediction.
    function pickBase(pool, seed, n, saltOffset = 0) {
      const entries = Array.isArray(pool) ? pool : [];
      let total = 0;
      for (const entry of entries) {
        if (+entry.w > 0) total += +entry.w;
      }
      if (!total) return null;

      let r = rollSpecies(seed, n, SPECIES_SALT + saltOffset) * total;
      let chosen = null;
      for (const entry of entries) {
        const weight = +entry.w;
        if (weight <= 0) continue;
        r -= weight;
        if (r <= 0) {
          chosen = entry;
          break;
        }
      }
      // Mirror He: if rounding leaves no entry selected, fall back to pool[0]
      // (even when its weight is 0) and take its level range verbatim.
      if (!chosen) {
        const first = entries[0];
        const firstMin = first.min ?? null;
        return {
          id: first.id,
          level: firstMin,
          min: firstMin,
          max: first.max ?? null,
        };
      }

      const min = chosen.min;
      const max = chosen.max;
      const hasLevel = min !== null && min !== undefined && max !== null && max !== undefined;
      const level = hasLevel
        ? +min + Math.floor(rollSpecies(seed, n, LEVEL_SALT + saltOffset) * (+max - +min + 1))
        : null;
      return { id: chosen.id, level, min, max };
    }

    // Follow only level-based evolutions, capped at three stages. Item and
    // trade evolutions have no level and are skipped, so the target keeps the
    // base form's probability.
    function stageOdds(id, level, chapterIndex) {
      const numericId = +id;
      if (wildModel && wildData) {
        if (!stageModel || Date.now() - stageModelAt > 60000) {
          stageModel = wildFor({}, Date.now(), null);
          stageModelAt = Date.now();
        }
        if (stageModel) return stageModel.stageOdds(numericId, level, chapterIndex);
      }
      if (!pokemon || !evolutions) return [{ id: numericId, p: 1 }];

      const chapter = chapters[chapterIndex] || null;
      const range = chapter && hasOwn(regions, chapter.region) ? regions[chapter.region] : null;
      const line = [numericId];
      while (line.length < STAGE_ODDS.length) {
        const list = evolutions[line[line.length - 1]];
        if (!Array.isArray(list)) break;
        // The client's region test is an upper bound only; earlier-generation
        // species (and forms) are real spawns in later regions.
        const next = list.find((entry) => entry
          && Number.isFinite(entry.level)
          && entry.level <= level
          && range
          && +entry.to <= range[1]);
        if (!next) break;
        line.push(+next.to);
      }

      const total = STAGE_ODDS.slice(0, line.length).reduce((sum, weight) => sum + weight, 0);
      return line.map((entryId, index) => ({ id: entryId, p: STAGE_ODDS[index] / total }));
    }

    function rateFor(save, regionKey, now = Date.now()) {
      const base = SHINY_RATE;
      const regionBonus = regionDexComplete(save, regionKey) ? 2 : 1;
      const buff = save?.buffs?.shiny;
      const buffMult = buff && Object.prototype.hasOwnProperty.call(SHINY_BUFFS, buff.key)
        ? SHINY_BUFFS[buff.key]
        : null;
      const active = buff && +buff.until > now && buffMult && !(buff.side === "from" && save.link?.side === "to") ? buffMult : 1;
      const rate = Math.min(1, Math.min(1, base * regionBonus) * active);
      return {
        base,
        regionBonus,
        buffMult: active,
        buffKey: active > 1 ? buff.key : null,
        rate,
      };
    }

    function roll(seed, n) {
      return qs(`${seed}|wild|${n}|0`);
    }

    function shinyAt(seed, n, rate) {
      return roll(seed, n) < rate;
    }

    function hordesUnlocked(save) {
      if (!(hordeChapter >= 0)) return false;
      return save?.adv?.chapter >= hordeChapter
        || (save?.adv?.unlocked >= hordeChapter && Array.isArray(save.travel?.to) && save.travel.to.includes(hordeRegion));
    }

    // Nodes only consume N when they are wild and not a free roamer; phenom and
    // way nodes count too, matching the adventure's own wildN accounting.
    function upcomingWild(save, now = Date.now(), rateAtN, conditions = null) {
      const start = readWildN(save);
      const adv = save?.adv;
      const chapterIndex = Number.isInteger(adv?.chapter) ? adv.chapter : 0;
      const chapter = chapterOf(save);
      const defaultRate = rateFor(save, chapter?.region || null, now).rate;
      const rateAt = typeof rateAtN === "function" ? rateAtN : () => defaultRate;
      const seed = seedOf(save);
      const model = wildFor(save, now, conditions);
      const nodes = Array.isArray(adv?.nodes) ? adv.nodes : [];
      const current = Number.isInteger(adv?.node) ? adv.node : 0;
      const startIndex = Math.max(0, Math.min(nodes.length, current + (adv?.battle ? 1 : 0)));

      const list = [];
      const hordePossible = hordesUnlocked(save);
      let counted = 0;
      for (let nodeIndex = startIndex; nodeIndex < nodes.length; nodeIndex++) {
        const node = nodes[nodeIndex];
        if (!node || node.type !== "wild") continue;
        if (roamerHere(save, node)) continue;

        const n = start.value + counted;
        counted += 1;
        const shiny = shinyAt(seed, n, rateAt(n));
        const place = node.name || "";

        if (node.phenom) {
          list.push({ nodeIndex, place, n, poolSource: "phenomenon", base: null, stages: [], shiny, predictionUnavailable: "phenomenon" });
          continue;
        }

        if (node.way) {
          // way skips the mythical check, so saltOffset stays 0.
          const base = !wildData?.horde && Array.isArray(node.pool)
            ? pickBase(node.pool.map((entry) => ({
              id: +entry.id,
              w: +entry.w,
              min: entry.min === undefined ? null : +entry.min,
              max: entry.max === undefined ? null : +entry.max,
            })), seed, n)
            : null;
          list.push({
            nodeIndex,
            place,
            n,
            poolSource: "way",
            base,
            stages: base ? [{ id: base.id, p: 1 }] : [],
            shiny,
            ...(base ? {} : { predictionUnavailable: "regional-rules" }),
          });
          continue;
        }

        const pool = activePool(node, chapterIndex, now, conditions, save, model);
        const region = officialRegions.get(chapter?.region);
        const saltOffset = region?.mythical ? 1 : 0;
        const unavailable = pool.predictionUnavailable
          || (hordePossible && !node.event && !(node.town && node.special) ? "horde-possible" : null)
          || (wildData?.horde && (!region?.mythical || node.event) ? "regional-rules" : null)
          || (wildData?.horde && (!pool.pool.length || pool.approximate || pool.source === "chapter") ? "pool-unavailable" : null);
        // Keep the existing ordinary encounter preview only when its inputs
        // still apply. The Horde decision and its level are separate.
        const base = unavailable ? null : pickBase(pool.pool, seed, n, saltOffset);
        // Hordes are generated at battle start. Keep the normal-battle
        // prediction as an explicitly-marked estimate instead of dropping it.
        const estimateBase = unavailable === "horde-possible"
          ? pickBase(pool.pool, seed, n, saltOffset)
          : null;
        list.push({
          nodeIndex,
          place,
          n,
          poolSource: pool.source,
          base,
          stages: base
            ? (model ? model.stageOdds(base.id, base.level, chapterIndex) : stageOdds(base.id, base.level, chapterIndex))
            : [],
          ...(estimateBase ? {
            estimateBase,
            estimateStages: model
              ? model.stageOdds(estimateBase.id, estimateBase.level, chapterIndex)
              : stageOdds(estimateBase.id, estimateBase.level, chapterIndex),
          } : {}),
          shiny,
          ...(base ? {} : { predictionUnavailable: unavailable || "pool-unavailable" }),
        });
      }

      return { start: start.value, source: start.source, nodes: list, hordePossible };
    }

    function nextShiny(save, now = Date.now(), rateOverride = null) {
      const start = readWildN(save);
      const rate = rateOverride || rateFor(save, chapterOf(save)?.region || null, now);
      const seed = seedOf(save);
      const end = start.value + SCAN_LIMIT;
      for (let n = start.value; n < end; n++) {
        if (roll(seed, n) < rate.rate) {
          return {
            start: start.value,
            source: start.source,
            n,
            distance: n - start.value,
            rate,
            capped: false,
          };
        }
      }
      return {
        start: start.value,
        source: start.source,
        n: null,
        distance: null,
        rate,
        capped: true,
      };
    }

    // With a pace, estimate the wall-clock time of each future battle so a
    // shiny buff expiring mid-scan lowers the rate from that N onward.
    // 只扫描前 windowN 场：喂果 buff 在这么久之后已经到期，之后再闪就不算喂果的收益。
    function nextShinyWithin(save, rate, windowN) {
      const start = readWildN(save);
      const seed = seedOf(save);
      const limit = start.value + Math.max(0, Math.min(SCAN_LIMIT, Math.floor(+windowN || 0)));
      for (let n = start.value; n < limit; n++) {
        if (roll(seed, n) < rate.rate) return { n, distance: n - start.value, start: start.value };
      }
      return null;
    }

    function nextShinyTimed(save, now = Date.now(), pace) {
      if (!pace) return nextShiny(save, now);
      const start = readWildN(save);
      const regionKey = chapterOf(save)?.region || null;
      const seed = seedOf(save);
      const end = start.value + SCAN_LIMIT;
      for (let n = start.value; n < end; n++) {
        const rate = rateFor(
          save,
          regionKey,
          now + (n - start.value) / pace.perMinute * MINUTE,
        );
        if (roll(seed, n) < rate.rate) {
          return {
            start: start.value,
            source: start.source,
            n,
            distance: n - start.value,
            rate,
            capped: false,
          };
        }
      }
      return {
        start: start.value,
        source: start.source,
        n: null,
        distance: null,
        rate: rateFor(save, regionKey, now),
        capped: true,
      };
    }

    // 节点一旦带上 roamer，就会一直按游走战处理，直到那只神兽被捕获；
    // 到期、换章不会改已经生成的节点，所以这里只看 caught。
    function roamerHere(save, node) {
      if (!node || !node.roamer) return false;
      const caught = Array.isArray(save?.roam?.caught) ? save.roam.caught : [];
      return !caught.some((id) => +id === +node.roamer);
    }

    function mapNode(save, distance, now = Date.now()) {
      const empty = {
        available: false,
        inChapter: false,
        nodeIndex: null,
        ordinal: null,
        name: "",
        remaining: 0,
      };
      const adv = save?.adv;
      if (!adv || !Array.isArray(adv.nodes)) return { ...empty, reason: "no-adventure" };
      if (adv.event || adv.zone || adv.tower || adv.league) return { ...empty, reason: "special" };
      if (!adv.nodes.length) return { ...empty, reason: "no-nodes" };

      const current = Number.isInteger(adv.node) ? adv.node : 0;
      const startIndex = Math.max(0, Math.min(adv.nodes.length, current + (adv.battle ? 1 : 0)));
      let total = 0;
      let target = null;
      for (let index = startIndex; index < adv.nodes.length; index++) {
        const node = adv.nodes[index];
        if (!node || node.type !== "wild") continue;
        if (roamerHere(save, node)) continue;
        total += 1;
        if (total - 1 === distance) {
          target = { nodeIndex: index, ordinal: total, name: node.name || "" };
        }
      }
      return {
        available: true,
        inChapter: !!target,
        nodeIndex: target ? target.nodeIndex : null,
        ordinal: target ? target.ordinal : null,
        name: target ? target.name : "",
        remaining: total,
      };
    }

    // 本轮第一只「闪且进化链包含目标」的节点；概率只算目标阶段，不乘闪率。
    function findTargetShiny(run, targetId) {
      if (targetId === null || !Number.isFinite(targetId) || !run || !Array.isArray(run.nodes)) {
        return null;
      }
      for (const entry of run.nodes) {
        if (!entry || !entry.shiny || !Array.isArray(entry.stages)) continue;
        let probability = 0;
        for (const stage of entry.stages) {
          if (!stage) continue;
          if (stage.id === targetId || baseOf(stage.id) === targetId) probability += +stage.p || 0;
        }
        if (probability <= 0) continue;
        return {
          id: entry.base ? baseOf(entry.base.id) : null,
          probability,
          // Without a level the stage odds are unknown, not certain.
          certainty: probability >= 0.999 && !!entry.base && entry.base.level != null,
          n: entry.n,
          nodeIndex: entry.nodeIndex,
          place: entry.place,
          base: entry.base || null,
          stages: entry.stages,
        };
      }
      return null;
    }

    function analyze(save, now = Date.now(), options = {}) {
      if (!save) return { ok: false, reason: "no-save", battleShiny: false };
      const adv = save.adv;
      if (!adv) return { ok: false, reason: "no-adventure", battleShiny: false };

      const chapter = chapterOf(save);
      const chapterName = chapter?.name || "";
      const regionKey = chapter?.region || null;
      const battle = adv.battle;
      const enemies = battle?.kind === "wild" && Array.isArray(battle.enemies) ? battle.enemies.filter(Boolean) : [];
      const shinyCount = enemies.filter((enemy) => enemy.shiny).length;
      const battleShiny = shinyCount > 0;
      const leadEnemy = enemies.find((enemy) => enemy.shiny) || enemies[0];
      const battleHorde = battle?.kind === "wild" && battle.horde ? {
        size: enemies.length,
        shinyCount,
        displayEnemy: leadEnemy ? { id: leadEnemy.id, level: leadEnemy.level ?? null, shiny: !!leadEnemy.shiny } : null,
      } : null;

      if (adv.event || adv.zone || adv.tower || adv.league) {
        return {
          ok: false,
          reason: "special",
          battleShiny,
          battleHorde,
          chapterIndex: adv.chapter,
          chapterName,
          regionKey,
        };
      }

      if (battleShiny) {
        const start = readWildN(save);
        return {
          ok: true,
          battleShiny: true,
          battleHorde,
          chapterIndex: adv.chapter,
          chapterName,
          regionKey,
          start: start.value,
          source: start.source,
          nextN: null,
          distance: null,
          rate: rateFor(save, regionKey, now),
          node: null,
        };
      }

      const pace = paceOf(options.paceSamples, now);
      const start = readWildN(save);
      const rateAtN = pace
        ? (n) => rateFor(save, regionKey, now + (n - start.value) / pace.perMinute * MINUTE).rate
        : () => rateFor(save, regionKey, now).rate;
      const next = nextShinyTimed(save, now, pace);
      const currentRate = rateFor(save, regionKey, now);

      if (next.capped) {
        return {
          ok: false,
          reason: "scan-limit",
          battleShiny,
          battleHorde,
          chapterIndex: adv.chapter,
          chapterName,
          regionKey,
        };
      }

      const override = options.conditions || null;
      const run = upcomingWild(save, now, rateAtN, override);
      const model = wildFor(save, now, override);
      const nextShinyResult = { ...next, inRun: false, runNode: null };
      if (next.n !== null) {
        const entry = run.nodes.find((node) => node.n === next.n) || null;
        if (entry) {
          nextShinyResult.inRun = true;
          nextShinyResult.runNode = entry;
        }
      }

      const targetId = options.targetId === null || options.targetId === undefined
        ? null
        : +options.targetId;
      const currentNode = save.adv && Array.isArray(save.adv.nodes) ? save.adv.nodes[save.adv.node] : null;
      let conditionsInfo;
      if (model && currentNode) {
        const info = model.conditions(currentNode);
        conditionsInfo = {
          ...info,
          indoor: model.day.indoorNode(currentNode),
          weatherSource: override ? "game" : "model",
        };
      } else {
        conditionsInfo = {
          phase: phaseOf(now),
          weather: chapterWeather(chapter, now),
          season: seasonOf(now),
          indoor: false,
          weatherSource: "legacy",
        };
      }

      return {
        ok: true,
        battleShiny,
        battleHorde,
        chapterIndex: adv.chapter,
        chapterName,
        regionKey,
        start: next.start,
        source: next.source,
        nextN: next.n,
        distance: next.distance,
        rate: currentRate,
        nextRate: next.rate,
        node: mapNode(save, next.distance, now),
        pace,
        run,
        nextShiny: nextShinyResult,
        targetShiny: findTargetShiny(run, targetId),
        conditions: conditionsInfo,
      };
    }

    return {
      readWildN,
      rateFor,
      roll,
      shinyAt,
      upcomingWild,
      nextShiny,
      nextShinyTimed,
      nextShinyWithin,
      paceOf,
      nodePaceOf,
      itemOdds,
      formatEta,
      mapNode,
      analyze,
      activePool,
      rollSpecies,
      pickBase,
      stageOdds,
      nameOf,
      baseOf,
      STAGE_ODDS,
      SHINY_BUFFS,
      BUFF_MIN: wildData?.buffMinutes ?? BUFF_MIN,
      phaseOf,
      seasonOf,
      chapterWeather,
      HOUR,
      SPECIES_SALT,
      LEVEL_SALT,
    };
  }

  return { create, SHINY_RATE, SCAN_LIMIT, SHINY_BUFFS, SPECIES_SALT, LEVEL_SALT, STAGE_ODDS };
});
