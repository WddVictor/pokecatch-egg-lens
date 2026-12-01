(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./dex-source-data.js"), require("./engine.js").REGIONS);
  } else {
    root.PokecatchDexAcquisition = factory(root.PokecatchDexSourceData, root.PokecatchEggEngine.REGIONS);
  }
})(typeof self !== "undefined" ? self : this, function (data, regions) {
  const REGION_NAMES = { kanto: "关都", johto: "城都", hoenn: "丰缘", sinnoh: "神奥", unova: "合众" };
  const SEASONS = ["spring", "summer", "autumn", "winter"];
  const WEATHER = { rain: "雨天", storm: "雷雨", snow: "下雪", blizzard: "暴风雪", sun: "晴天",
    ash: "火山灰", sand: "沙暴", fog: "雾天", wind: "起风", gale: "强风" };
  const CONDITIONS = { ...WEATHER, morning: "早晨（08:00–10:00）", day: "白天（08:00–20:00）",
    night: "夜晚（20:00–08:00）", spring: "春季", summer: "夏季", autumn: "秋季", winter: "冬季" };
  const TYPES = { wild: "野外捕捉", gift: "剧情赠送", egg: "剧情蛋", fossil: "化石复活", static: "固定遭遇" };
  const STATUS_ORDER = { ready: 0, conditional: 1, blocked: 2, used: 3 };
  const SOURCE_ORDER = { gift: 0, egg: 1, fossil: 2, wild: 3, static: 4 };
  const HOUR = 3600000;

  function create(pokemon) {
    const byId = new Map();
    const nameOf = (id) => pokemon[id]?.name || `#${id}`;
    function add(id, route) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(route);
    }
    for (const { members, ...location } of data.wild) {
      for (const [id, conditions] of Object.entries(members)) add(+id, { ...location, kind: "wild", conditions });
    }
    for (const reward of data.rewards) for (const id of reward.ids) add(id, reward);

    function sourceStatus(route, save, now) {
      const adv = save.adv || {};
      const gifts = adv.gifts || {};
      const open = new Set(["kanto", data.chapters[adv.chapter]?.region, ...(save.travel?.to || []), save.link?.to, save.link?.from]);
      const unlocked = adv.unlocked ?? adv.chapter ?? 0;
      const chapter = data.chapters[route.chapter];
      const season = seasonOf(now);
      const phase = phaseOf(now, chapter.day && unlocked <= route.chapter);
      const weather = localWeather(chapter, now);
      const region = REGION_NAMES[chapter.region];
      const location = { type: TYPES[route.kind], place: route.place, chapter: chapter.name, region, kind: route.kind, index: route.chapter };
      const reasons = [];
      const notes = [];
      let needsWeather = false;

      if (route.key && gifts[route.key]) {
        if (route.kind === "egg" && (save.pension?.eggs || []).some((egg) => egg.id === route.ids[0]) && route.ids.length === 1) {
          return { ...location, status: "used", detail: "已领蛋 · 培育屋里有这只的蛋，等孵化后登记" };
        }
        const selected = Number.isInteger(gifts[route.key]) ? ` · 已选${nameOf(gifts[route.key])}` : "";
        return { ...location, status: "used", detail: `这份奖励已领取${selected}` };
      }
      if (route.starter) {
        const [key, required] = route.starter;
        if (Number.isInteger(gifts[key]) && gifts[key] !== required) {
          return { ...location, status: "used", detail: `需选${nameOf(required)}开局 · 已选${nameOf(gifts[key])}` };
        }
        if (!gifts[key]) reasons.push(`先选择${nameOf(required)}作为初始伙伴`);
      }
      if (!open.has(chapter.region)) reasons.push(`先解锁${region}`);
      if (route.chapter > unlocked) reasons.push(`推进到「${chapter.name}」章节`);
      if (route.badgeKey && !adv.badges?.includes(route.badgeKey)) reasons.push(`需要${route.badge}`);
      if (route.tide) {
        const tideLabel = route.tide === "low" ? "低潮" : "高潮";
        const low = Math.floor(now / (3 * HOUR)) % 2 === 0;
        if ((route.tide === "low") !== low) reasons.push(`等待${tideLabel}`);
        else notes.push(`${tideLabel}限定`);
      }
      if (route.phase) {
        if (!activePhase(route.phase, phase)) reasons.push(`等${CONDITIONS[route.phase]}`);
        else notes.push(`${CONDITIONS[route.phase]}限定`);
      }
      if (route.skies?.length) {
        const text = `需要${labelFor(route.skies)}`;
        if (weather === undefined) {
          needsWeather = true;
          reasons.push(`${text}，请看游戏天气`);
        } else if (!route.skies.includes(weather)) reasons.push(text);
        else notes.push(text);
      }
      if (route.after && !gifts[route.after]) {
        const quest = data.questLocations[route.after];
        reasons.push(quest ? `先在${quest.place}取得${quest.name}` : `先完成前置剧情（${route.after}）`);
      }
      if (route.caught) {
        const missing = route.caught.filter((id) => !save.dex?.[id]);
        if (missing.length) reasons.push(`先登记${missing.map(nameOf).join("、")}`);
      }
      if (route.item) {
        const label = data.items[route.item] || route.item;
        const amount = route.amount || 1;
        const inBag = Math.max(0, Number(save.items?.[route.item]) || 0);
        const stashed = Math.max(0, Number(save.link?.stash?.items?.[route.item]) || 0);
        const sum = inBag + (route.kind === "fossil" ? stashed : 0);
        if (sum < amount) {
          reasons.push(`缺 ${amount - sum} 个${label}`);
          const pickup = data.storyItems[route.item];
          if (pickup) reasons.push(gifts[pickup.key] ? `${pickup.place}的剧情奖励已领` : `可去${pickup.place}领取`);
        } else notes.push(`使用 ${amount} 个${label}`);
      }
      if (route.eggs && (!route.badgeKey || adv.badges?.includes(route.badgeKey))) {
        const baseline = adv.questFrom?.[route.key];
        const progress = baseline == null ? 0 : Math.max(0, (save.stats?.hatched || 0) - baseline);
        if (progress < route.eggs) reasons.push(`任务开始后孵化 ${route.eggs} 颗蛋（${progress}/${route.eggs}）`);
      }

      const fixedBlockers = reasons.length - Number(needsWeather);
      let status = fixedBlockers ? "blocked" : needsWeather ? "conditional" : "ready";
      if (route.conditions) {
        const availability = wildConditions(route.conditions, gifts, phase, season, weather);
        if (availability.status === "blocked" || !fixedBlockers) status = availability.status;
        if (availability.message) (availability.status === "ready" ? notes : reasons).push(availability.message);
      }
      if (route.key && adv.pending?.type === "gift" && adv.pending.gift?.key === route.key) notes.push("可在当前剧情选项领取");
      else if (route.fight) notes.push(`击败${nameOf(route.fight)}后领取`);
      if (route.chance) notes.push(`每次经过有 ${Math.round(route.chance * 100)}% 机会触发`);
      if (route.kind === "gift") {
        notes.push(route.ids.length > 1 ? `一次性奖励 · ${route.ids.length} 选 1` : "一次性奖励");
      } else if (route.kind === "egg") {
        notes.push(route.ids.length > 1 ? "领取后送到培育屋 · 孵化结果为随机候选之一" : "领取后到培育屋孵化");
      }
      return { ...location, status, detail: [...reasons, ...notes].join(" · ") };
    }

    function missing(save, region, now = Date.now()) {
      const range = regions[region];
      if (!range) return [];
      const rows = [];
      for (let id = range[0]; id <= range[1]; id++) {
        if (save.dex?.[id] || !pokemon[id]) continue;
        const candidates = (byId.get(id) || []).map((route) => sourceStatus(route, save, now));
        candidates.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
          || SOURCE_ORDER[a.kind] - SOURCE_ORDER[b.kind] || a.index - b.index);
        const unique = new Map();
        for (const source of candidates) {
          const key = `${source.kind}:${source.region}:${source.place}:${source.status}:${source.detail}`;
          if (!unique.has(key)) unique.set(key, source);
        }
        rows.push({ id, name: nameOf(id), sources: [...unique.values()] });
      }
      return rows;
    }

    return { missing };
  }

  function phaseOf(now, forcedDay) {
    const hour = new Date(now).getHours();
    if (forcedDay) return "day";
    if (hour < 8 || hour >= 20) return "night";
    return hour < 10 ? "morning" : "day";
  }

  function seasonOf(now) {
    const day = new Date(now);
    const dateNumber = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86400000;
    return SEASONS[Math.floor(dateNumber / 3) % SEASONS.length];
  }

  function localWeather(chapter, now) {
    const fixed = chapter.weather;
    if (Array.isArray(fixed)) return fixed[Math.floor(now / HOUR) % fixed.length];
    return fixed;
  }

  function activePhase(condition, phase) {
    return phase === condition || (phase === "morning" && condition === "day");
  }

  function labelFor(conditions) {
    return conditions.map((condition) => CONDITIONS[condition] || condition).join("或");
  }

  function wildConditions(table, gifts, phase, season, weather) {
    const unfinished = Object.keys(table).find((key) => key.startsWith("quest:") && !gifts[key.slice(6)]);
    if (unfinished) {
      const quest = data.rewards.find(({ key }) => key === unfinished.slice(6));
      return { status: "blocked", message: `先完成${quest?.place || "该地点"}的前置剧情` };
    }
    const seasons = SEASONS.filter((key) => table[key]);
    if (seasons.length && !seasons.includes(season)) {
      return { status: "blocked", message: `${labelFor(seasons)}才会出现` };
    }
    const phaseKeys = ["morning", "day", "night"];
    const weatherKeys = Object.keys(table).filter((key) => Object.hasOwn(WEATHER, key) && table[key]);
    const allowedPhases = phaseKeys.filter((key) => table[key] ?? (key === "morning" ? table.day ?? table.base : table.base));
    let present = table.base || 0;
    // Habitat entries are applied in client order when their condition is active.
    for (const [condition, weight] of Object.entries(table)) {
      if (condition !== "base" && (activePhase(condition, phase) || condition === season || condition === weather)) present = weight;
    }
    if (present) {
      const timeLimited = allowedPhases.includes(phase) && allowedPhases.length < phaseKeys.length;
      const only = seasons.length ? seasons : timeLimited
        ? allowedPhases.filter((key) => key !== "morning" || !allowedPhases.includes("day"))
        : weatherKeys.includes(weather) && !allowedPhases.includes(phase) ? [weather] : [];
      return { status: "ready", message: only.length ? `${labelFor(only)}可遇见` : "" };
    }
    if (weatherKeys.length && weather === undefined) {
      return { status: "conditional", message: `需要${labelFor(weatherKeys)}，请看游戏天气` };
    }
    const needed = [...allowedPhases.filter((key) => key !== "morning" || !allowedPhases.includes("day")), ...weatherKeys];
    return { status: "blocked", message: needed.length ? `需要${labelFor(needed)}` : "当前时段无法遇见" };
  }

  return { create, REGION_NAMES };
});
