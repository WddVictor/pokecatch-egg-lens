(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchQuest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const REGION_NAMES = { kanto: "关都", johto: "城都", hoenn: "丰缘", sinnoh: "神奥", unova: "合众", kalos: "卡洛斯" };
  const WEATHER = {
    storm: "雷雨", rain: "雨天", sun: "晴天", blizzard: "暴风雪",
    ash: "火山灰", snow: "下雪", fog: "雾天", sand: "沙暴",
  };
  const STATUS_LABELS = {
    ready: "现在能做",
    conditional: "等条件",
    blocked: "前置未完成",
    done: "已完成",
  };
  const ITEM_LABELS = { "axew-fang": "碎牙", soul: "灵魂" };
  const MANAPHY_FOLLOW_UP = "egg:490:shiny";

  function emptyCounts() {
    return { ready: 0, conditional: 0, blocked: 0, done: 0 };
  }

  function create({ data, chapters, regions, questData, eggCapacity } = {}) {
    const pokemon = data?.pokemon || {};
    const chapterList = Array.isArray(chapters) ? chapters : [];
    const regionRanges = regions || {};
    const quests = Array.isArray(questData?.quests) ? questData.quests : [];

    const nameOf = (id) => pokemon[id]?.name || `#${id}`;

    function regionOf(id) {
      for (const [key, range] of Object.entries(regionRanges)) {
        if (Array.isArray(range) && id >= range[0] && id <= range[1]) return key;
      }
      return null;
    }

    function makeContext(save, now, weather) {
      const adv = save.adv || {};
      const unlocked = adv.unlocked ?? adv.chapter ?? 0;
      return {
        save,
        now,
        weather,
        adv,
        eggCapacity: eggCapacity?.(save, now) ?? save.pension?.open?.eggs,
        dex: save.dex || {},
        items: save.items || {},
        stats: save.stats || {},
        gifts: adv.gifts || {},
        badges: Array.isArray(adv.badges) ? adv.badges : [],
        chapter: Number.isInteger(adv.chapter) ? adv.chapter : null,
        nodes: Array.isArray(adv.nodes) ? adv.nodes : [],
        chapterList,
        chapterOpen: (chapter) => typeof chapter === "number" && unlocked >= chapter,
        nameOf,
        regionOf,
      };
    }

    function buildEntry(entry, ctx) {
      const id = entry.id;
      const cardKey = entry.card || id;
      const speciesId = Array.isArray(entry.species) ? entry.species[0] : undefined;
      const missing = buildMissing(entry, ctx);
      const followUp = id === MANAPHY_FOLLOW_UP ? manaphyFollowUp(entry, ctx, missing) : null;
      const progress = followUp?.progress ?? buildProgress(entry, ctx);
      const nodeState = staticNodeState(entry, ctx);
      const { status, reason } = followUp ?? entryStatus(entry, ctx, progress, missing, nodeState);
      const shiny = followUp?.shiny ?? Boolean(entry.shiny);
      return {
        id,
        card: cardKey,
        name: entry.name || (speciesId != null ? nameOf(speciesId) : id),
        number: String(speciesId ?? entry.art ?? ""),
        artId: entry.art,
        kind: entry.kind || "static",
        shiny,
        status,
        statusLabel: STATUS_LABELS[status],
        statusReason: reason,
        progress,
        chips: buildChips(entry, ctx, status, nodeState, shiny),
        next: followUp?.next ?? nextText(entry, status, progress, missing, nodeState),
        nodeState,
        detail: followUp?.detail ?? (entry.text || ""),
        locations: buildLocations(entry, ctx),
        missing,
      };
    }

    function buildCard(entries, ctx) {
      const models = entries.map((entry) => buildEntry(entry, ctx));
      const first = entries[0];
      const cardKey = first.card || first.id;
      const multi = models.length > 1;
      const doneCount = models.filter((model) => model.status === "done").length;
      const totalCount = models.length;

      let status = "blocked";
      if (doneCount === totalCount) status = "done";
      else if (models.some((model) => model.status === "ready")) status = "ready";
      else if (models.some((model) => model.status === "conditional")) status = "conditional";

      const speciesId = Array.isArray(first.species) ? first.species[0] : undefined;
      const formsCard = cardKey === "rotom-forms";
      const progress = multi
        ? [{ key: "forms", label: "形态", current: doneCount, total: totalCount, done: doneCount === totalCount }]
        : models[0].progress;
      const reasonEntry = models.find((model) => model.status === status);
      const missing = multi ? dedupeMissing(models.flatMap((model) => model.missing)) : models[0].missing;
      const activeNames = models.filter((model) => model.nodeState === "active").map((model) => model.name);
      const hasReroll = models.some((model) => model.nodeState === "absent" && model.status === "ready");
      return {
        id: cardKey,
        card: cardKey,
        name: formsCard ? "洛托姆（5 形态）" : multi ? `${nameOf(speciesId)}（${totalCount} 形态）` : models[0].name,
        number: multi ? String(speciesId ?? first.art ?? "") : models[0].number,
        artId: multi ? (speciesId ?? first.art) : models[0].artId,
        kind: first.kind || "static",
        shiny: models.some((model) => model.shiny),
        status,
        statusLabel: STATUS_LABELS[status],
        statusReason: reasonEntry?.statusReason || STATUS_LABELS[status],
        progress,
        chips: multi ? [] : models[0].chips,
        next: multi
          ? (missing.some((item) => item.id === 479)
            ? "先抓基础洛托姆 #479；之后每个形态还要对应天气。"
            : activeNames.length
              ? `本关已生成：${activeNames.join("、")}。`
              : hasReroll
                ? "本关没刷出对应形态，重新进章重掷。"
                : "展开后按各形态的天气/时段逐个前往。")
          : models[0].next,
        detail: multi ? "" : models[0].detail,
        locations: multi ? dedupeLocations(models.flatMap((model) => model.locations)) : models[0].locations,
        missing,
        entries: multi ? models : [],
        doneCount,
        totalCount,
      };
    }

    function buildLocations(entry, ctx) {
      const raw = Array.isArray(entry.locations) && entry.locations.length
        ? entry.locations
        : [{ chapter: entry.chapter, place: entry.place }];
      return raw.map((location) => {
        const chapter = location.chapter;
        const info = ctx.chapterList[chapter] || null;
        const regionKey = info?.region || null;
        const open = Boolean(regionKey) && ctx.chapterOpen(chapter);
        return {
          chapter,
          place: location.place || entry.place || "",
          regionKey,
          regionName: REGION_NAMES[regionKey] || regionKey || "",
          chapterName: info?.name || "",
          jump: open ? { regionKey, chapter } : null,
          jumpBlocked: open ? null : "章节未开",
        };
      });
    }

    function buildMissing(entry, ctx) {
      const ids = Array.isArray(entry.requires?.dex) ? entry.requires.dex : [];
      return ids
        .filter((id) => !ctx.dex[id])
        .map((id) => ({ id, name: nameOf(id), regionKey: regionOf(id) }));
    }

    function buildProgress(entry, ctx) {
      if (entry.id === "axew-nest") {
        const current = Math.max(0, Number(ctx.items["axew-fang"]) || 0);
        const total = itemAmount(entry, "axew-fang", 10);
        return [{ key: "axew-fang", label: ITEM_LABELS["axew-fang"], current, total, done: current >= total }];
      }
      if (entry.id === "spiritomb") {
        const ghostIds = Array.isArray(entry.requires?.dex) ? entry.requires.dex : [];
        const ghostCurrent = ghostIds.filter((id) => ctx.dex[id]).length;
        const soul = itemAmount(entry, "soul", 108);
        const soulCurrent = Math.max(0, Number(ctx.items.soul) || 0);
        return [
          { key: "ghost", label: "幽灵", current: ghostCurrent, total: ghostIds.length, done: ghostCurrent >= ghostIds.length },
          { key: "soul", label: ITEM_LABELS.soul, current: soulCurrent, total: soul, done: soulCurrent >= soul },
        ];
      }
      if (entry.kind === "egg" && entry.requires?.eggs) {
        return [eggProgress(ctx.stats.hatched, entry.requires.eggs, ctx.adv.questFrom?.[entry.gift])];
      }
      const items = Array.isArray(entry.requires?.items) ? entry.requires.items : [];
      return items.map((item) => {
        const current = Math.max(0, Number(ctx.items[item.key]) || 0);
        const total = item.amount || 1;
        return { key: item.key, label: ITEM_LABELS[item.key] || item.key, current, total, done: current >= total };
      });
    }

    function manaphyFollowUp(entry, ctx, missing) {
      const species = entry.species[0];
      const owned = ownedMonsOf(ctx.save, species);
      const claimed = ctx.gifts[entry.gift];
      const shiny = Boolean(entry.shiny) && (claimed
        ? claimed !== "plain"
        : !(owned.length && owned.every((mon) => mon.shiny)));
      const reward = shiny ? "异色玛纳霏蛋" : "普通玛纳霏蛋";
      const badge = ctx.badges.includes(entry.requires.badgeKey);
      const hatched = Number(ctx.stats.hatched) || 0;
      const questFrom = ctx.adv.questFrom;
      const baseline = badge && !missing.length
        ? questFrom?.[entry.gift] ?? recoverEggBaseline(owned, hatched, questFrom?.[`egg:${species}`])
        : null;
      const egg = eggProgress(hatched, entry.requires.eggs, baseline);
      const detail = (shiny ? entry.text : entry.plainText) || "";
      const result = { progress: [egg], shiny, detail };
      if (claimed) {
        const reason = `已领取${reward}`;
        return { ...result, status: "done", reason, next: `${reason}。` };
      }
      if (!entryOpen(entry, ctx)) {
        return { ...result, status: "blocked", reason: "章节未开", next: "先推进到对应章节。" };
      }
      if (missing.length) {
        return { ...result, status: "blocked", reason: "需要登记玛纳霏", next: "先在图鉴登记玛纳霏，可孵化第一颗玛纳霏蛋。" };
      }
      if (!badge) {
        return { ...result, status: "blocked", reason: "需要神奥冠军", next: "先成为神奥冠军。" };
      }
      if (!egg.done) {
        const remaining = egg.total - egg.current;
        return {
          ...result,
          status: "conditional",
          reason: `还需孵化 ${remaining} 颗蛋`,
          next: `再孵化 ${remaining} 颗蛋，然后带玛纳霏去对应水路拾取道具。`,
        };
      }
      const team = activeAdventureSpecies(ctx.save);
      if (!entry.requires.team.every((id) => team.has(id))) {
        return { ...result, status: "conditional", reason: "当前队伍缺少玛纳霏", next: "把玛纳霏编入当前队伍，再去对应水路拾取道具。" };
      }
      return { ...result, status: "ready", reason: `可领取${reward}`, next: manaphyRouteAction(entry, ctx) };
    }

    function entryStatus(entry, ctx, progress, missing, nodeState) {
      if (ctx.gifts[entry.gift]) return { status: "done", reason: "已完成" };

      const requires = entry.requires || {};
      if (!entryOpen(entry, ctx)) return { status: "blocked", reason: "章节未开" };
      const giftKey = entry.after || requires.gift;
      if (giftKey && !ctx.gifts[giftKey]) return { status: "blocked", reason: "前置剧情未完成" };
      if (missing.length) {
        return { status: "blocked", reason: `缺前置：${missing.map((item) => item.name).join("、")}` };
      }
      if (requires.badgeKey && !ctx.badges.includes(requires.badgeKey)) {
        return { status: "blocked", reason: `需要徽章：${requires.badgeKey}` };
      }

      if (entry.id === "axew-nest") {
        const fang = progress.find((item) => item.key === "axew-fang");
        if (fang && !fang.done) return { status: "ready", reason: "去刷碎牙" };
      }
      if (entry.id === "spiritomb") {
        const soul = progress.find((item) => item.key === "soul");
        if (soul && !soul.done) return { status: "ready", reason: "去刷灵魂" };
      }

      if (nodeState === "active") {
        return { status: "ready", reason: `本关已生成 · 去${entry.place || "地点"}` };
      }
      if (nodeState === "absent") return absentStatus(entry, ctx);

      if (entry.id === "rotom-tv") {
        return ctx.now.phase === "night"
          ? { status: "ready", reason: "去森之洋馆" }
          : { status: "conditional", reason: "等到夜晚" };
      }
      if (entry.id === "red-gyarados") {
        const state = weatherState(entry, ctx);
        return weatherReady(entry, ctx)
          ? { status: "ready", reason: "去愤怒之湖" }
          : { status: "conditional", reason: weatherWaitReason(state) };
      }
      if (entry.id === "spiritomb") {
        return ctx.now.phase === "night"
          ? { status: "ready", reason: "现在可以唤醒" }
          : { status: "conditional", reason: "等到夜晚" };
      }
      if (entry.id === "marowak-ghost") return { status: "ready", reason: "去宝可梦塔" };

      if (entry.card === "rotom-forms") return formStatus(entry, ctx);
      if (entry.kind === "egg") return eggStatus(entry, ctx, progress);
      if (entry.weather || entry.skies) {
        return weatherReady(entry, ctx)
          ? { status: "ready", reason: "现在能做" }
          : { status: "conditional", reason: "看游戏天气" };
      }
      if (entry.phase) {
        return phaseReady(entry, ctx)
          ? { status: "ready", reason: "现在能做" }
          : { status: "conditional", reason: "等到对应时段" };
      }
      return { status: "ready", reason: "现在能做" };
    }

    function entryOpen(entry, ctx) {
      const chapters = Array.isArray(entry.locations) && entry.locations.length
        ? entry.locations.map((location) => location.chapter)
        : [entry.chapter];
      const valid = chapters.filter((chapter) => typeof chapter === "number");
      return valid.length > 0 && valid.some((chapter) => ctx.chapterOpen(chapter));
    }

    function weatherKeys(entry) {
      if (entry.weather) return [entry.weather];
      return Array.isArray(entry.skies) ? entry.skies : [];
    }

    function entryChapter(entry) {
      if (typeof entry.chapter === "number") return entry.chapter;
      return entry.locations?.[0]?.chapter ?? null;
    }

    // 固定遭遇的节点是在进入章节时生成的（天气与概率那时已判定）。
    // 节点存在 = 本关一定会遇到；节点不存在 = 这关没刷出，需重新进章。
    function staticNodeOf(entry, ctx) {
      const gift = entry.gift || entry.id;
      return ctx.nodes.find((node) => node && node.type === "static"
        && ((gift && node.once === gift) || (entry.art != null && node.id === entry.art))) || null;
    }

    function staticNodeState(entry, ctx) {
      if ((entry.kind || "static") !== "static") return null;
      const chapter = entryChapter(entry);
      if (chapter == null || ctx.chapter == null || !ctx.nodes.length) return null;
      if (ctx.chapter !== chapter) return "elsewhere";
      return staticNodeOf(entry, ctx) ? "active" : "absent";
    }

    function absentStatus(entry, ctx) {
      if (entry.phase && !phaseReady(entry, ctx)) {
        const wait = entry.phase === "night" ? "夜晚" : "白天";
        return { status: "conditional", reason: `等到${wait}后重新进章` };
      }
      const state = weatherState(entry, ctx);
      if (state && (!state.known || !state.match)) {
        const reason = state.known
          ? `等天气：${state.keys.map(weatherName).join("/")}后重新进章`
          : "看游戏天气，合适时重新进章";
        return { status: "conditional", reason };
      }
      return {
        status: "ready",
        reason: entry.chance ? "本关没刷出 · 重新进章重掷" : "本关没生成 · 重新进章",
      };
    }

    function weatherState(entry, ctx) {
      const keys = weatherKeys(entry);
      if (!keys.length) return null;
      const chapter = entryChapter(entry);
      if (!ctx.weather || ctx.weather.chapter !== chapter) {
        return { known: false, match: false, keys, chapter };
      }
      return {
        known: true,
        match: keys.includes(ctx.weather.key),
        keys,
        chapter,
        key: ctx.weather.key,
        label: ctx.weather.label,
      };
    }

    function weatherReady(entry, ctx) {
      const state = weatherState(entry, ctx);
      return Boolean(state?.known && state.match);
    }

    function phaseReady(entry, ctx) {
      if (entry.phase === "night") return ctx.now.phase === "night";
      if (entry.phase === "day") return ctx.now.phase !== "night";
      return true;
    }

    function weatherName(key) {
      return WEATHER[key] || key;
    }

    function weatherWaitReason(state) {
      return state.known
        ? `等天气：${state.keys.map(weatherName).join("/")}`
        : "看游戏天气";
    }

    function formStatus(entry, ctx) {
      if (entry.phase && !phaseReady(entry, ctx)) {
        return { status: "conditional", reason: "等到对应时段" };
      }
      const state = weatherState(entry, ctx);
      if (state && (!state.known || !state.match)) {
        return { status: "conditional", reason: weatherWaitReason(state) };
      }
      return { status: "ready", reason: "现在能做" };
    }

    function eggStatus(entry, ctx, progress) {
      if (entry.phase && !phaseReady(entry, ctx)) {
        return { status: "conditional", reason: "等到对应时段" };
      }
      const state = weatherState(entry, ctx);
      if (state && (!state.known || !state.match)) {
        return { status: "conditional", reason: weatherWaitReason(state) };
      }
      const egg = progress.find((item) => item.key === "egg");
      if (!egg) return { status: "ready", reason: "去对应地点找蛋" };
      if (!egg.started) {
        return { status: "conditional", reason: "未开始计数 · 首次进入对应章节后开始" };
      }
      if (!egg.done) return { status: "conditional", reason: `还需孵化 ${egg.total - egg.current} 颗蛋` };
      return { status: "ready", reason: "去培育屋领取" };
    }

    function buildChips(entry, ctx, status, nodeState, shiny) {
      const chips = [];
      if (shiny) chips.push({ kind: "shiny", label: "异色", state: "met" });
      if (status === "done") return chips;
      if (status !== "blocked" && nodeState === "active") {
        chips.push({ kind: "node", label: "本关：已生成", state: "active" });
      } else if (status !== "blocked" && nodeState === "absent") {
        chips.push({ kind: "node", label: "本关：未生成", state: "waiting" });
      }
      if (entry.phase) {
        const name = entry.phase === "night" ? "夜晚" : "白天";
        const active = status !== "done" && phaseReady(entry, ctx);
        const label = entry.id === "spiritomb" && !soulCollected(entry, ctx)
          ? `${name}（集满后）`
          : active ? `现在：${name}` : `等待：${name}`;
        chips.push({ kind: "phase", label, state: active ? "active" : "waiting" });
      }
      const state = weatherState(entry, ctx);
      if (state) {
        chips.push(state.known
          ? { kind: "weather", label: `当前：${state.label}`, state: state.match ? "active" : "waiting" }
          : { kind: "weather", label: "看游戏天气", state: "unknown" });
      }
      if (entry.chance) {
        chips.push({ kind: "chance", label: `${Math.round(entry.chance * 100)}% 概率/次`, state: "met" });
      }
      if (entry.kind === "egg") {
        const pension = ctx.save?.pension;
        const eggs = Array.isArray(pension?.eggs) ? pension.eggs : [];
        const openSlots = ctx.eggCapacity;
        if (typeof openSlots === "number" && eggs.length >= openSlots) {
          const label = entry.id === MANAPHY_FOLLOW_UP ? "孵化槽满，领取后自动排队" : "孵化槽满，等空位";
          chips.push({ kind: "pension", label, state: "waiting" });
        }
      }
      return chips;
    }

    function nextText(entry, status, progress, missing, nodeState) {
      if (status === "done") return `${entry.name}已完成。`;
      if (status === "blocked") {
        if (missing.length) return `先在图鉴登记：${missing.map((item) => item.name).join("、")}。`;
        if (entry.after || entry.requires?.gift) return "先完成前置剧情。";
        if (entry.requires?.badgeKey) return `先获得${entry.requires.badgeKey}。`;
        return "先推进到对应章节。";
      }
      if (entry.id === "axew-nest") {
        const fang = progress.find((item) => item.key === "axew-fang");
        if (!fang.done) return `集满 ${fang.total} 个碎牙后进洞会遇到牙牙。`;
      }
      if (entry.id === "spiritomb") {
        const soul = progress.find((item) => item.key === "soul");
        if (!soul.done) return `集满 ${soul.total} 个灵魂后，夜晚去灵魂之塔。`;
      }
      if (nodeState === "active") {
        if (entry.id === "axew-nest") return "进洞会遇到牙牙。";
        if (entry.id === "spiritomb") return "夜晚去灵魂之塔唤醒花岩怪。";
        return `本关已生成，去${entry.place || "地点"}。`;
      }
      if (nodeState === "absent") {
        if (status === "ready") {
          return entry.chance ? "本关没刷出，重新进章重掷。" : "本关没生成，重新进章。";
        }
        return "条件满足后重新进章。";
      }
      if (entry.kind === "egg") {
        const egg = progress.find((item) => item.key === "egg");
        if (!egg) return status === "ready" ? "天气合适，去对应地点找蛋。" : "条件满足后即可去做。";
        if (!egg.started) return "未开始计数 · 首次进入对应章节后开始。";
        return egg.done
          ? "孵化完成，去培育屋领取。"
          : `再孵化 ${egg.total - egg.current} 颗蛋即可领取。`;
      }
      return status === "ready" ? "现在可以去做。" : "条件满足后即可去做。";
    }

    function build(save, nowMs, options) {
      const now = nowOf(nowMs);
      const weather = normalizeWeather(options?.weather);
      const model = {
        hasSave: save != null,
        hasData: quests.length > 0,
        now,
        weather,
        counts: emptyCounts(),
        cards: [],
      };
      if (!model.hasSave || !model.hasData) return model;

      const ctx = makeContext(save, now, weather);
      const groups = new Map();
      for (const entry of quests) {
        const key = entry.card || entry.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(entry);
      }
      model.cards = [...groups.values()].map((entries) => buildCard(entries, ctx));
      for (const card of model.cards) model.counts[card.status] += 1;
      return model;
    }

    return { build };
  }

  function eggProgress(hatched, total, baseline) {
    const started = baseline != null;
    const current = started ? Math.min(total, Math.max(0, (Number(hatched) || 0) - baseline)) : 0;
    return { key: "egg", label: "孵蛋", current, total, done: current >= total, started };
  }

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function ownedMonsOf(save, id) {
    const mons = [
      ...list(save.mons),
      ...list(save.pension?.mons).map((entry) => entry?.mon),
      ...list(save.under?.slots).flatMap((slot) => list(slot?.mons).filter((mon) => !mon?.lent)),
      save.tradeOut?.mon,
      ...list(save.worldOuts).map((entry) => entry?.mon),
      save.tradeIn?.mon,
      ...list(save.mktOut).map((entry) => entry?.mon),
    ];
    return mons.filter((mon) => mon?.id === id);
  }

  function recoverEggBaseline(owned, hatched, originalBaseline) {
    const eggMons = owned.filter((mon) => mon.egg);
    if (!eggMons.length) return hatched;
    const eggKeys = eggMons.map((mon) => mon.ek);
    // Older individuals may lack an egg index. The client then uses the first quest's baseline.
    const recovered = eggKeys.every(Number.isInteger) ? Math.min(...eggKeys) + 1 : originalBaseline;
    return Math.min(hatched, recovered ?? hatched);
  }

  function activeAdventureSpecies(save) {
    const eligible = new Map(list(save.mons).filter((mon) => {
      if (!mon?.uid) return false;
      const region = mon.reg === "kanto2" ? "johto" : mon.reg || "kanto";
      return !save.link || (region === save.link.to) === (save.link.side === "to");
    }).map((mon) => [mon.uid, mon.id]));
    const road = list(save.road).filter((uid) => eligible.has(uid));
    return new Set((road.length ? road : list(save.team)).map((uid) => eligible.get(uid)));
  }

  function manaphyRouteAction(entry, ctx) {
    const location = entry.locations.find(({ chapter }) => chapter === ctx.chapter && ctx.chapterOpen(chapter));
    if (!location || !ctx.nodes.length) return "带玛纳霏进入对应水路拾取道具，蛋会送到培育屋。";
    const pending = ctx.nodes.slice(ctx.adv.node ?? 0).some((node) =>
      node?.type === "item" && !node.find && Object.hasOwn(node.loot || {}, entry.gift));
    return pending
      ? `继续前进到${location.place}拾取道具，蛋会送到培育屋。`
      : `带玛纳霏重新进入${location.place}拾取道具，蛋会送到培育屋。`;
  }

  function nowOf(nowMs) {
    const date = new Date(nowMs ?? Date.now());
    const hour = date.getHours();
    const phase = hour < 8 || hour >= 20 ? "night" : "day";
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const label = `${String(hour).padStart(2, "0")}:${minutes} · ${phase === "night" ? "夜晚" : "白天"}`;
    return { phase, label };
  }

  function normalizeWeather(input) {
    if (!input || !input.key) return null;
    return {
      key: input.key,
      label: WEATHER[input.key] || input.key,
      chapter: typeof input.chapter === "number" ? input.chapter : null,
      known: true,
    };
  }

  function itemAmount(entry, key, fallback) {
    const items = Array.isArray(entry.requires?.items) ? entry.requires.items : [];
    const found = items.find((item) => item.key === key);
    return found?.amount || fallback;
  }

  function soulCollected(entry, ctx) {
    return Math.max(0, Number(ctx.items.soul) || 0) >= itemAmount(entry, "soul", 108);
  }

  function dedupeMissing(missing) {
    const seen = new Set();
    return missing.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  function dedupeLocations(locations) {
    const seen = new Set();
    return locations.filter((location) => {
      const key = `${location.chapter}:${location.place}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  return { create };
});
