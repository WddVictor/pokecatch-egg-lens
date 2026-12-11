(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./dex-source-data.js"), require("./engine.js").REGIONS);
  } else {
    root.PokecatchDexAcquisition = factory(root.PokecatchDexSourceData, root.PokecatchEggEngine.REGIONS);
  }
})(typeof self !== "undefined" ? self : this, function (data, regions) {
  const REGION_NAMES = { kanto: "关都", johto: "城都", hoenn: "丰缘", sinnoh: "神奥", unova: "合众", kalos: "卡洛斯" };
  const SEASONS = ["spring", "summer", "autumn", "winter"];
  const WEATHER = { rain: "雨天", storm: "雷雨", snow: "下雪", blizzard: "暴风雪", sun: "晴天",
    ash: "火山灰", sand: "沙暴", fog: "雾天", wind: "起风", gale: "强风" };
  const CONDITIONS = { ...WEATHER, morning: "早晨（08:00–10:00）", day: "白天（08:00–20:00）",
    night: "夜晚（20:00–08:00）", spring: "春季", summer: "夏季", autumn: "秋季", winter: "冬季" };
  const TYPE_NAMES = { normal: "一般", fire: "火", water: "水", electric: "电", grass: "草",
    ice: "冰", fighting: "格斗", poison: "毒", ground: "地面", flying: "飞行", psychic: "超能力",
    bug: "虫", rock: "岩石", ghost: "幽灵", dragon: "龙", dark: "恶", steel: "钢", fairy: "妖精" };
  const TYPES = { wild: "野外捕捉", gift: "剧情赠送", egg: "剧情蛋", fossil: "化石复活", static: "固定遭遇" };
  const STATUS_ORDER = { ready: 0, conditional: 1, blocked: 2, used: 3 };
  const SOURCE_ORDER = { gift: 0, egg: 1, fossil: 2, wild: 3, static: 4 };
  const HOUR = 3600000;
  const SAFARI_DATE = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });

  // 一次性来源的资源键：同一份礼物/蛋/道具/固定遭遇只能服务一个目标。
  function resourceOf(route) {
    if ((route.kind === "gift" || route.kind === "egg") && route.key) return `${route.kind}:${route.key}`;
    if (route.item) return `item:${route.item}`;
    if (route.kind === "static") return `static:${route.chapter}:${route.place}:${(route.ids || []).join(",")}`;
    return null;
  }

  function create(pokemon) {
    const byId = new Map();
    const nameOf = (id) => pokemon[id]?.name || `#${id}`;
    function add(id, route) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(route);
    }
    for (const { members, ...location } of data.wild) {
      for (const [id, conditions] of Object.entries(members)) {
        add(+id, { ...location, kind: "wild", conditions, regionalPattern: +id === 666 });
      }
    }
    for (const reward of data.rewards) for (const id of reward.ids) add(id, reward);

    function weatherOf(chapterIndex, query, now) {
      if (query && typeof query.at === "function") {
        try {
          return query.at(chapterIndex);
        } catch (error) {
          return undefined;
        }
      }
      const key = localWeather(data.chapters[chapterIndex], now);
      return key === undefined ? undefined : { key, source: "fixed" };
    }

    function safariType(now) {
      const types = data.safariDays?.types;
      if (!Array.isArray(types) || !types.length) return null;
      const parts = Object.fromEntries(SAFARI_DATE.formatToParts(new Date(now))
        .map((part) => [part.type, part.value]));
      const day = Math.floor(Date.UTC(+parts.year, +parts.month - 1, +parts.day) / 86400000);
      return types[((day % types.length) + types.length) % types.length];
    }

    function typeName(key) {
      return TYPE_NAMES[key] || key;
    }

    function sourceStatus(route, save, now, weatherQuery, id) {
      const adv = save.adv || {};
      const gifts = adv.gifts || {};
      const open = new Set(["kanto", data.chapters[adv.chapter]?.region, ...(save.travel?.to || []), save.link?.to, save.link?.from]);
      const unlocked = adv.unlocked ?? adv.chapter ?? 0;
      const chapter = data.chapters[route.chapter];
      const season = seasonOf(now);
      const phase = phaseOf(now, chapter.day && unlocked <= route.chapter);
      const current = weatherOf(route.chapter, weatherQuery, now);
      const region = REGION_NAMES[chapter.region];
      const location = { type: TYPES[route.kind], place: route.place, chapter: chapter.name, region, regionKey: chapter.region, regionOpen: open.has(chapter.region), kind: route.kind, index: route.chapter, resource: resourceOf(route) };
      const reasons = [];
      const notes = [];
      const chips = [];
      const need = (kind, label, state = "waiting") => {
        reasons.push(label);
        chips.push({ kind, label, state });
      };
      const note = (kind, label, state = "met") => {
        notes.push(label);
        chips.push({ kind, label, state });
      };
      let needsWeather = false;

      if (route.key && gifts[route.key]) {
        if (route.kind === "egg" && (save.pension?.eggs || []).some((egg) => egg.id === route.ids[0]) && route.ids.length === 1) {
          return {
            ...location,
            status: "used",
            detail: "已领蛋 · 培育屋里有这只的蛋，等孵化后登记",
            chips: [{ kind: "egg", label: "已领蛋", state: "met" }],
          };
        }
        const selected = Number.isInteger(gifts[route.key]) ? ` · 已选${nameOf(gifts[route.key])}` : "";
        return {
          ...location,
          status: "used",
          detail: `这份奖励已领取${selected}`,
          chips: [{ kind: "gift", label: "已领取", state: "met" }],
        };
      }
      if (route.starter) {
        const [key, required] = route.starter;
        if (Number.isInteger(gifts[key]) && gifts[key] !== required) {
          return {
            ...location,
            status: "used",
            detail: `需选${nameOf(required)}开局 · 已选${nameOf(gifts[key])}`,
            chips: [{ kind: "starter", label: `需选${nameOf(required)}开局`, state: "met" }],
          };
        }
        if (!gifts[key]) need("starter", `先选择${nameOf(required)}作为初始伙伴`);
      }
      if (!open.has(chapter.region)) need("region", `先解锁${region}`);
      if (route.chapter > unlocked) need("chapter", `推进到「${chapter.name}」章节`);
      if (route.safari) {
        const today = safariType(now);
        const types = data.safariDays?.members?.[id] || [];
        if (!today || !types.length) {
          need("safari", "朋友狩猎当天属性未知", "unknown");
        } else if (types.includes(today)) {
          note("safari", `今天朋友狩猎：${typeName(today)}属性`, "active");
        } else {
          need("safari", `今天朋友狩猎：${typeName(today)}属性 · 等${types.map(typeName).join("/")}属性日`);
        }
      }
      if (route.badgeKey && !adv.badges?.includes(route.badgeKey)) need("badge", `需要${route.badge}`);
      if (route.tide) {
        const tideLabel = route.tide === "low" ? "低潮" : "高潮";
        const low = Math.floor(now / (3 * HOUR)) % 2 === 0;
        if ((route.tide === "low") !== low) need("tide", `等待${tideLabel}`);
        else note("tide", `${tideLabel}限定`);
      }
      if (route.phase) {
        if (!activePhase(route.phase, phase)) need("phase", `等${CONDITIONS[route.phase]}`);
        else note("phase", `${CONDITIONS[route.phase]}限定`);
      }
      if (route.after && !gifts[route.after]) {
        const quest = data.questLocations[route.after];
        need("quest", quest ? `先在${quest.place}取得${quest.name}` : `先完成前置剧情（${route.after}）`);
      }
      if (route.caught) {
        const missing = route.caught.filter((id) => !save.dex?.[id]);
        if (missing.length) need("dex", `先登记${missing.map(nameOf).join("、")}`);
      }
      if (route.item) {
        const label = data.items[route.item] || route.item;
        const amount = route.amount || 1;
        const inBag = Math.max(0, Number(save.items?.[route.item]) || 0);
        const stashed = Math.max(0, Number(save.link?.stash?.items?.[route.item]) || 0);
        const sum = inBag + (route.kind === "fossil" ? stashed : 0);
        if (sum < amount) {
          need("item", `缺 ${amount - sum} 个${label}`);
          const pickup = data.storyItems[route.item];
          if (pickup) need("quest", gifts[pickup.key] ? `${pickup.place}的剧情奖励已领` : `可去${pickup.place}领取`);
        } else note("item", `使用 ${amount} 个${label}`);
      }
      if (route.eggs && (!route.badgeKey || adv.badges?.includes(route.badgeKey))) {
        const baseline = adv.questFrom?.[route.key];
        const progress = baseline == null ? 0 : Math.max(0, (save.stats?.hatched || 0) - baseline);
        if (progress < route.eggs) need("eggs", `任务开始后孵化 ${route.eggs} 颗蛋（${progress}/${route.eggs}）`);
      }

      const forecast = (keys) => (reasons.length === 0 && weatherQuery && typeof weatherQuery.next === "function"
        ? weatherQuery.next(route.chapter, keys)
        : undefined);
      if (route.skies?.length) {
        if (!current) {
          needsWeather = true;
          need("weather", `需要${labelFor(route.skies)}，请看游戏天气`, "unknown");
        } else if (!route.skies.includes(current.key)) {
          need("weather", weatherWaitText(route.skies, current, forecast(route.skies), now), "waiting");
        } else {
          note("weather", weatherNowText(current), "active");
        }
      }

      const fixedBlockers = reasons.length - Number(needsWeather);
      let status = fixedBlockers ? "blocked" : needsWeather ? "conditional" : "ready";
      if (route.conditions) {
        const availability = wildConditions(route.conditions, gifts, phase, season, current, forecast, now);
        if (availability.status === "blocked" || !fixedBlockers) status = availability.status;
        if (availability.message) {
          if (availability.status === "ready") {
            note("habitat", availability.message, "active");
          } else {
            const kind = conditionChipKind(route.conditions);
            need(kind, availability.message, availability.status === "conditional" ? "unknown" : "waiting");
          }
        }
      }
      if (status === "ready" && route.regionalPattern) {
        status = "conditional";
        need("habitat", "花纹由游戏按设备时区决定", "unknown");
      }
      if (route.key && adv.pending?.type === "gift" && adv.pending.gift?.key === route.key) note("pending", "可在当前剧情选项领取");
      else if (route.fight) note("fight", `击败${nameOf(route.fight)}后领取`);
      if (route.chance) note("chance", `每次经过有 ${Math.round(route.chance * 100)}% 机会触发`);
      if (route.kind === "gift") {
        note("gift", route.ids.length > 1 ? `一次性奖励 · ${route.ids.length} 选 1` : "一次性奖励");
      } else if (route.kind === "egg") {
        note("egg", route.ids.length > 1 ? "领取后送到培育屋 · 孵化结果为随机候选之一" : "领取后到培育屋孵化");
      }
      return { ...location, status, detail: [...reasons, ...notes].join(" · "), chips };
    }

    function sourcesFor(id, save, now, weatherQuery) {
      return (byId.get(id) || []).map((route) => sourceStatus(route, save, now, weatherQuery, id));
    }

    function missing(save, region, now = Date.now(), weatherQuery) {
      const range = regions[region];
      if (!range) return [];
      const rows = [];
      for (let id = range[0]; id <= range[1]; id++) {
        if (save.dex?.[id] || !pokemon[id]) continue;
        const candidates = sourcesFor(id, save, now, weatherQuery);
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

    return { missing, sourcesFor, sourceStatus };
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

  function formatChangeTime(at, now) {
    const date = new Date(at);
    const base = new Date(now);
    const sameDay = date.getFullYear() === base.getFullYear()
      && date.getMonth() === base.getMonth()
      && date.getDate() === base.getDate();
    return `${sameDay ? "" : "明天"}${String(date.getHours()).padStart(2, "0")}:00`;
  }

  function weatherNowText(info) {
    const prefix = info.source === "live" ? "现在" : info.source === "model" ? "推算" : "当前";
    const name = info.key ? (CONDITIONS[info.key] || info.key) : "无天气";
    return `${prefix}：${name}`;
  }

  function weatherWaitText(keys, info, next, now) {
    const need = labelFor(keys);
    const nowText = weatherNowText(info);
    if (next === undefined) return `需要${need} · ${nowText}`;
    if (!next) return `${nowText} · 24小时内无${need}`;
    return `${nowText} · 预计${formatChangeTime(next.at, now)}转${need}`;
  }

  function activePhase(condition, phase) {
    return phase === condition || (phase === "morning" && condition === "day");
  }

  function labelFor(conditions) {
    return conditions.map((condition) => CONDITIONS[condition] || condition).join("或");
  }

  function conditionChipKind(conditions) {
    const keys = Object.keys(conditions || {});
    if (keys.some((key) => Object.hasOwn(WEATHER, key))) return "weather";
    if (keys.some((key) => key === "morning" || key === "day" || key === "night")) return "phase";
    if (keys.some((key) => SEASONS.includes(key))) return "season";
    return "habitat";
  }

  function wildConditions(table, gifts, phase, season, current, forecast, now) {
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
      if (condition !== "base" && (activePhase(condition, phase) || condition === season || condition === current?.key)) present = weight;
    }
    if (present) {
      const timeLimited = allowedPhases.includes(phase) && allowedPhases.length < phaseKeys.length;
      const weatherOnly = weatherKeys.length > 0 && !!current
        && weatherKeys.includes(current.key) && !allowedPhases.includes(phase);
      const only = seasons.length ? seasons : timeLimited
        ? allowedPhases.filter((key) => key !== "morning" || !allowedPhases.includes("day"))
        : weatherOnly ? [current.key] : [];
      const message = only.length
        ? (weatherOnly ? weatherNowText(current) : `${labelFor(only)}可遇见`)
        : "";
      return { status: "ready", message };
    }
    if (weatherKeys.length && !current) {
      return { status: "conditional", message: `需要${labelFor(weatherKeys)}，请看游戏天气` };
    }
    const phaseReady = allowedPhases.length === 0
      || allowedPhases.includes(phase)
      || (phase === "morning" && allowedPhases.includes("day"));
    const unmetWeather = weatherKeys.filter((key) => !current || key !== current.key);
    if (unmetWeather.length && current) {
      const text = weatherWaitText(unmetWeather, current, phaseReady ? forecast(unmetWeather) : undefined, now);
      return { status: "blocked", message: allowedPhases.length ? `需要${labelFor(allowedPhases)} · ${text}` : text };
    }
    const needed = [...allowedPhases.filter((key) => key !== "morning" || !allowedPhases.includes("day")), ...unmetWeather];
    return { status: "blocked", message: needed.length ? `需要${labelFor(needed)}` : "当前时段无法遇见" };
  }

  return { create, REGION_NAMES };
});
