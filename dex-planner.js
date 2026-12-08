(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./engine.js").REGIONS, require("./save-wire.js"));
  } else {
    root.PokecatchDexPlanner = factory(root.PokecatchEggEngine.REGIONS, root.PokecatchSaveWire);
  }
})(typeof self !== "undefined" ? self : this, function (regions, saveWire) {
  // 章节编号与 100 级以下的道馆上限取自本地游戏客户端。
  const STORY = {
    kanto: { name: "关都", start: 0, league: [9, 13], caps: [[0, 20], [1, 24], [2, 30], [3, 38], [4, 46], [5, 54], [6, 62], [7, 70], [8, 75], [9, 83], [10, 88], [11, 93], [12, 95]] },
    johto: { name: "城都", start: 14, league: [25, 29], caps: [[14, 18], [15, 24], [16, 30], [17, 38], [18, 46], [19, 54], [21, 62], [22, 66], [23, 70], [24, 75], [25, 83], [26, 88], [27, 93], [28, 95]] },
    hoenn: { name: "丰缘", start: 31, league: [43, 47], caps: [[31, 18], [32, 22], [33, 27], [34, 32], [35, 37], [36, 42], [37, 47], [38, 52], [39, 57], [40, 62], [41, 67], [42, 72], [43, 83], [44, 88], [45, 93], [46, 95]] },
    sinnoh: { name: "神奥", start: 48, league: [60, 64], caps: [[48, 18], [49, 22], [50, 27], [51, 32], [52, 37], [53, 42], [54, 47], [55, 52], [56, 57], [57, 62], [58, 67], [59, 72], [60, 83], [61, 88], [62, 93], [63, 95]] },
    unova: { name: "合众", start: 66, league: [77, 82], caps: [[66, 18], [67, 22], [68, 27], [69, 32], [70, 38], [71, 43], [72, 48], [73, 55], [74, 58], [75, 63], [76, 70], [77, 83], [78, 88], [79, 93], [80, 95]] },
    kalos: { name: "卡洛斯", start: 84, league: [96, 100], champion: "Maître Kalos", caps: [[84, 18], [85, 22], [86, 27], [87, 32], [88, 37], [89, 42], [90, 47], [91, 52], [92, 57], [93, 62], [94, 67], [95, 72], [96, 83], [97, 88], [98, 93], [99, 95]] },
  };
  const REGION_KEYS = Object.keys(STORY);
  const NIGHT = new Set([197, 358, 414, 461, 472, 675, 699]);
  const DAY = new Set([113, 196, 315, 413, 448, 697, 41301, 41302]);
  const PARTY = { 226: 223, 589: 616, 617: 588 };
  const WEATHER = { rain: "雨天", storm: "雷雨", fog: "雾天" };
  const ITEM_NAMES = {
    "dawn-stone": "觉醒之石", "deep-sea-scale": "深海鳞片", "deep-sea-tooth": "深海之牙",
    "dragon-scale": "龙之鳞片", "dusk-stone": "暗之石", electirizer: "电力增幅器",
    "fire-stone": "火之石", "ice-stone": "冰之石", "kings-rock": "王者之证",
    "leaf-stone": "叶之石", "link-cable": "连接线", magmarizer: "熔岩增幅器",
    "metal-coat": "金属膜", "moon-stone": "月之石", "oval-stone": "浑圆之石",
    "prism-scale": "美丽鳞片", protector: "护具", "razor-claw": "锐利之爪",
    "razor-fang": "锐利之牙", "reaper-cloth": "灵界之布", "shed-shell": "美丽空壳",
    sachet: "香袋", "whipped-dream": "泡沫奶油",
    "shiny-stone": "光之石", "soothe-bell": "安抚之铃", "sun-stone": "日之石",
    "thunder-stone": "雷之石", "up-grade": "升级数据", "water-stone": "水之石",
  };

  function evolutionConditions(edge, flipEvolutions) {
    const { to, party, weather } = edge;
    return {
      phase: NIGHT.has(to) ? "night" : DAY.has(to) ? "day" : null,
      party: party ?? PARTY[to],
      weather,
      weatherLabel: weather?.map((key) => WEATHER[key] || key).join("或"),
      manual: flipEvolutions[to] ? "在游戏内翻转卡片后进化" : null,
      form: to === 666 ? "花纹受时区与个体影响" : to === 678 || to === 67801 ? "进化形态由个体决定" : null,
    };
  }

  function normalize(save) {
    return save && saveWire && typeof saveWire.unpack === "function"
      ? saveWire.unpack(save)
      : save;
  }

  function pcMons(save) {
    return Array.isArray(save?.mons) ? save.mons : null;
  }

  // 已拥有的物种：PC、培育屋和地下洞窟都算，蛋与空位忽略。
  function ownedIds(save) {
    save = normalize(save);
    const ids = new Set();
    if (!save) return ids;
    const add = (mon) => {
      const id = Number(mon?.id);
      if (Number.isInteger(id)) ids.add(id);
    };
    for (const mon of pcMons(save) || []) add(mon);
    for (const entry of save.pension?.mons || []) add(entry?.mon);
    for (const slot of save.under?.slots || []) {
      for (const mon of slot?.mons || []) add(mon);
    }
    return ids;
  }

  function storyState(save, now) {
    const chapter = save.adv?.chapter ?? STORY[save.link?.[save.link?.side]]?.start ?? 0;
    const unlocked = save.adv?.unlocked ?? chapter;
    const current = REGION_KEYS.findLast((key) => STORY[key].start <= chapter) || "kanto";
    const open = new Set(["kanto", current, ...(save.travel?.to || []), save.link?.to, save.link?.from]);
    const capOf = (key) => STORY[key]?.caps.find(([index]) => index >= unlocked)?.[1] ?? 100;
    const cap = REGION_KEYS.filter((key) => open.has(key)).map(capOf).find((level) => level < 100) ?? 100;
    const hour = new Date(now).getHours();
    const night = !(chapter === 0 && unlocked <= 0) && (hour >= 20 || hour < 8);
    return { current, open, night, capFor: (key) => save.link ? capOf(key) : cap };
  }

  function liveWeatherAt(query, chapter) {
    if (!Number.isInteger(chapter)) return undefined;
    try {
      const result = query?.at?.(chapter);
      return result?.source === "live" ? result : undefined;
    } catch {
      return undefined;
    }
  }

  function count(items, key) {
    return Math.max(0, Math.floor(Number(items?.[key]) || 0));
  }

  function itemQuantity(item, amount) {
    const unit = item.endsWith("-stone") ? "颗" : "个";
    return `${amount} ${unit}${ITEM_NAMES[item] || item}`;
  }

  function byTarget(a, b) {
    return a.targetId - b.targetId;
  }

  // 有共享个体、目标或道具的候选一起搜索，独立的候选各自计算。
  function bestPlan(rows, inventory) {
    const keysOf = (row) => ["mon:" + row.source, "dex:" + row.targetId, ...(row.item ? ["item:" + row.item] : [])];
    const connected = new Map();
    for (const row of rows) {
      for (const key of keysOf(row)) {
        if (!connected.has(key)) connected.set(key, []);
        connected.get(key).push(row);
      }
    }

    const remaining = new Set(rows);
    const selected = [];
    for (const row of remaining) {
      remaining.delete(row);
      const group = [row];
      for (const candidate of group) {
        for (const key of keysOf(candidate)) {
          for (const neighbor of connected.get(key)) {
            if (remaining.delete(neighbor)) group.push(neighbor);
          }
          connected.set(key, []);
        }
      }
      selected.push(...chooseGroup(group, inventory));
    }
    return selected;
  }

  function chooseGroup(group, inventory) {
    const targets = new Set(group.map((row) => row.targetId));
    const freeTargets = new Set();
    const itemTargets = new Map();
    const bySource = new Map();
    for (const row of group) {
      if (!bySource.has(row.source)) bySource.set(row.source, []);
      bySource.get(row.source).push(row);
      if (row.item) {
        if (!itemTargets.has(row.item)) itemTargets.set(row.item, new Set());
        itemTargets.get(row.item).add(row.targetId);
      } else {
        freeTargets.add(row.targetId);
      }
    }
    const sources = [...bySource.values()].sort((a, b) => a.length - b.length);
    let budget = freeTargets.size;
    for (const [item, demands] of itemTargets) budget += Math.min(count(inventory, item), demands.size);
    const upperBound = Math.min(sources.length, targets.size, budget);
    const stock = { ...inventory };
    const path = [];
    let best = [];

    function visit(index) {
      if (path.length > best.length) best = [...path];
      if (best.length === upperBound || path.length + Math.min(targets.size, sources.length - index) <= best.length) return;

      for (const row of sources[index]) {
        const { targetId, item } = row;
        if (!targets.has(targetId) || (item && count(stock, item) === 0)) continue;
        targets.delete(targetId);
        if (item) stock[item]--;
        path.push(row);
        visit(index + 1);
        path.pop();
        if (item) stock[item]++;
        targets.add(targetId);
      }
      visit(index + 1);
    }
    visit(0);
    return best;
  }

  function create(data) {
    const nameOf = (id) => data.pokemon[id]?.name || `#${id}`;
    const flipEvolutions = data.flipEvolutions || { 687: true };

    function analyze(save, now = Date.now(), regionKey, weatherQuery) {
      save = normalize(save);
      if (!save || !save.dex || typeof save.dex !== "object") return null;
      const pc = pcMons(save);
      if (!pc) return null;

      const story = storyState(save, now);
      const currentRegion = Object.hasOwn(regions, story.current) ? story.current : "kanto";
      const region = Object.hasOwn(regions, regionKey) ? regionKey : currentRegion;
      const [firstId, lastId] = regions[region];
      const party = new Set([...(save.team || []), ...(save.road || [])]);
      const team = new Set(pc.filter((mon) => party.has(mon?.uid)).map((mon) => mon.id));
      const daycare = (save.pension?.mons || []).map(({ mon }) => ({ mon, where: "先从培育屋取回" }));
      const underground = (save.under?.slots || []).flatMap(({ mons }) =>
        (mons || []).map((mon) => ({ mon, where: "先从地下洞窟取回" })));
      const sources = [...pc.map((mon) => ({ mon })), ...daycare, ...underground];
      const ready = [];
      const blocked = new Map();

      sources.forEach(({ mon, where }, source) => {
        if (!mon || !Number.isFinite(mon.level)) return;
        const reg = mon.reg === "kanto2" ? "johto" : (mon.reg || "kanto");
        const otherSide = save.link && (reg === save.link.to) !== (save.link.side === "to");
        const stash = save.link?.stash?.items;
        const bag = otherSide ? stash : save.items;
        const evolutionCap = story.capFor(reg);

        for (const edge of data.evolutions[mon.id] || []) {
          const { to: targetId, level, item } = edge;
          if (targetId < firstId || targetId > lastId || save.dex[targetId]) continue;
          // 游戏保留多边兽进化家族的关系，但禁用了这两条进化。
          if ((mon.id === 137 && targetId === 233) || (mon.id === 233 && targetId === 474)) continue;

          const itemName = ITEM_NAMES[item] || item;
          const needsItem = !!item && !count(bag, item);
          const needsLevel = !!level && mon.level < level;
          const reasons = [];
          const chips = [];
          const wait = (kind, label, state = "waiting") => {
            reasons.push(label);
            chips.push({ kind, label, state });
          };
          if (!story.open.has(region)) wait("region", `先解锁${STORY[region].name}`);
          if (needsItem) {
            const hasElsewhere = count(otherSide ? save.items : stash, item);
            wait("item", hasElsewhere ? `${itemName}在另一地区的背包` : `缺 ${itemQuantity(item, 1)}`);
          }
          if (needsLevel) {
            wait("level", `还差 ${level - mon.level} 级（需 Lv.${level}）`);
            if (evolutionCap < level) wait("cap", `当前等级上限 Lv.${evolutionCap}，先推进剧情`);
          }
          const { phase, party, weather, weatherLabel, manual, form } = evolutionConditions(edge, flipEvolutions);
          if (phase === "night" && !story.night) wait("phase", "需要夜晚");
          if (phase === "day" && story.night) wait("phase", "需要白天");
          if (party && !team.has(party)) wait("party", `队伍需要${nameOf(party)}`);
          if (weather?.length) {
            const current = liveWeatherAt(weatherQuery, save.adv?.chapter);
            if (!current) wait("weather", `需要${weatherLabel}，请看当前游戏天气`, "unknown");
            else if (!weather.includes(current.key)) wait("weather", `需要${weatherLabel}`);
            else chips.push({ kind: "weather", label: `当前：${WEATHER[current.key] || current.key}`, state: "met" });
          }
          if (manual) wait("manual", manual);
          if (form) wait("form", form, "unknown");
          if (mon.rank > 0) wait("rank", "个体已升阶，无法进化");
          if (otherSide) wait("side", "先切换到该宝可梦所属地区");
          if (where) wait("storage", where);
          if (!reasons.length) {
            chips.push(item
              ? { kind: "item", label: `使用 ${itemQuantity(item, 1)}`, state: "met" }
              : { kind: "level", label: `已达到 Lv.${level}`, state: "met" });
          }

          const row = {
            source, targetId, item, needsItem, needsLevel, chips,
            sourceName: nameOf(mon.id), sourceLevel: mon.level, targetName: nameOf(targetId), shiny: !!mon.shiny,
            detail: reasons.length ? reasons.join(" · ") : (item ? `使用 ${itemQuantity(item, 1)}` : `已达到 Lv.${level}`),
          };
          if (!reasons.length) {
            ready.push(row);
          } else {
            const previous = blocked.get(targetId);
            if (!previous || reasons.length < previous.reasonCount ||
                (reasons.length === previous.reasonCount && mon.level > previous.row.sourceLevel)) {
              blocked.set(targetId, { reasonCount: reasons.length, row });
            }
          }
        }
      });

      const selected = bestPlan(ready.sort(byTarget), save.items || {}).sort(byTarget);
      const choices = new Map(selected.map((row) => [row.targetId, row]));
      const selectedSources = new Set(selected.map((row) => row.source));
      for (const row of ready) {
        blocked.delete(row.targetId);
        if (choices.has(row.targetId)) continue;
        const alternative = selectedSources.has(row.source)
          ? `同一只${row.sourceName}的进化分支`
          : `共用 ${itemQuantity(row.item, count(save.items, row.item))}`;
        choices.set(row.targetId, { ...row, alternative });
      }
      const gaps = [...blocked.values()].map(({ row }) => row).sort(byTarget);
      return {
        region: STORY[region].name,
        regionKey: region,
        readyCount: selected.length,
        itemCount: gaps.filter((row) => row.needsItem).length,
        levelCount: gaps.filter((row) => row.needsLevel).length,
        ready: [...choices.values()],
        blocked: gaps,
      };
    }

    return { analyze, ownedIds };
  }

  function currentRegion(save, now = Date.now()) {
    return storyState(save, now).current;
  }

  function regionDone(save, regionKey) {
    const story = STORY[regionKey];
    if (!story?.league) return false;
    return (save?.adv?.unlocked ?? 0) > story.league[1]
      || !!(story.champion && save?.adv?.badges?.includes(story.champion));
  }

  return { create, currentRegion, regionDone, evolutionConditions, STORY };
});
