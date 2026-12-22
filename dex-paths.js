(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchDexPaths = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const STATUS_ORDER = { ready: 0, conditional: 1, blocked: 2, used: 3 };
  const SOURCE_ORDER = { gift: 0, egg: 1, fossil: 2, evolution: 3, roamer: 4, wild: 5, static: 6, special: 7 };
  const ACQUISITION_ORDER = { gift: 0, egg: 1, fossil: 2, wild: 3, static: 4 };
  const VERBS = { wild: "抓", static: "遇见", gift: "领取", egg: "领取", fossil: "复活", roamer: "遇", special: "遇" };
  const GROUPS = {
    "direct-ready": "direct",
    "chain-ready": "chain",
    conditional: "conditional",
    blocked: "blocked",
    used: "used",
    unknown: "unknown",
  };
  const ITEM_NAMES = {
    "dawn-stone": "觉醒之石", "deep-sea-scale": "深海鳞片", "deep-sea-tooth": "深海之牙",
    "dragon-scale": "龙之鳞片", "dusk-stone": "暗之石", electirizer: "电力增幅器",
    "fire-stone": "火之石", "ice-stone": "冰之石", "kings-rock": "王者之证",
    "leaf-stone": "叶之石", "link-cable": "连接线", magmarizer: "熔岩增幅器",
    "metal-coat": "金属膜", "moon-stone": "月之石", "oval-stone": "浑圆之石",
    "prism-scale": "美丽鳞片", protector: "护具", "razor-claw": "锐利之爪",
    "razor-fang": "锐利之牙", "reaper-cloth": "灵界之布", "shed-shell": "美丽空壳",
    "shiny-stone": "光之石", "soothe-bell": "安抚之铃", "sun-stone": "日之石",
    "thunder-stone": "雷之石", "up-grade": "升级数据", "water-stone": "水之石",
    sachet: "香袋", "whipped-dream": "泡沫奶油",
  };

  const REGION_NAMES = { kanto: "关都", johto: "城都", hoenn: "丰缘", sinnoh: "神奥", unova: "合众", kalos: "卡洛斯" };
  const QUEST_STATUS = { ready: "ready", conditional: "conditional", blocked: "blocked", done: "used" };
  const SEASON_NAMES = { spring: "春季", summer: "夏季", autumn: "秋季", winter: "冬季" };
  const WEATHER_NAMES = {
    sun: "晴天", rain: "雨天", storm: "雷雨", snow: "下雪", blizzard: "暴风雪",
    ash: "火山灰", sand: "沙暴", fog: "雾天", wind: "起风", gale: "强风",
  };
  const FORM_SUFFIX_NAMES = {
    sandy: "沙地", trash: "垃圾", east: "东海", sunny: "晴天", rainy: "雨天",
    snowy: "雪天", heat: "加热", wash: "清洗", frost: "结冰", fan: "旋转", mow: "切割",
  };
  const PHENOMENA = {
    grass: { label: "草动", detail: "在合众的草地路线遇到草动时出现" },
    dust: { label: "沙尘", detail: "在合众的洞穴/山路遇到沙尘时出现" },
    shadow: { label: "影子", detail: "在合众的驿站/码头遇到影子时出现" },
    ripple: { label: "水面波纹", detail: "在合众的湖面/海滩遇到水面波纹时出现" },
  };

  function create({ data, acquisition, quest, forms, wildData, noEgg, lays, regions } = {}) {
    const pokemon = (data && data.pokemon) || {};
    const evolutions = (data && data.evolutions) || {};
    const timeEvolutions = (wildData && wildData.timeEvolutions) || {};
    const nameOf = (id) => pokemon[id]?.name || `#${id}`;

    // 形态的时段/天气/季节条件只存在于野生数据里，注册表条目只保留展示字段。
    const formMeta = new Map();
    for (const form of (wildData && wildData.forms) || []) {
      if (form && Number.isInteger(form.id)) formMeta.set(form.id, form);
    }

    // 反向进化表：目标 → 前形态。仓库数据里每个目标只有一个前形态。
    const prevo = new Map();
    for (const [from, list] of Object.entries(evolutions)) {
      for (const edge of list || []) {
        if (edge && !prevo.has(edge.to)) prevo.set(edge.to, { from: Number(from), ...edge });
      }
    }

    function baseEvolution(id) {
      const seen = new Set();
      let current = id;
      while (prevo.has(current) && !seen.has(current)) {
        seen.add(current);
        current = prevo.get(current).from;
      }
      return current;
    }

    // 蛋的物种 → 能产下它的进化形态；LAYS 放行的幻兽（玛纳霏 → 霏欧纳）按父母种处理。
    const breedParents = new Map();
    const noEggList = Array.isArray(noEgg) ? noEgg : [];
    const laysMap = lays && typeof lays === "object" ? lays : {};
    const addBreedParent = (baby, parent) => {
      // 自己不能作为自己的孵蛋父母，LAYS 里的 489 → 489 只是游戏规则写法的冗余。
      if (!Number.isInteger(baby) || !Number.isInteger(parent) || baby === parent) return;
      if (!breedParents.has(baby)) breedParents.set(baby, new Set());
      breedParents.get(baby).add(parent);
    };
    for (const key of Object.keys(pokemon)) {
      const species = Number(key);
      if (!Number.isInteger(species)) continue;
      const base = baseEvolution(species);
      if (base !== species) addBreedParent(base, species);
    }
    for (const [parent, baby] of Object.entries(laysMap)) {
      addBreedParent(Number(baby), Number(parent));
    }

    function canHatchEgg(id) {
      if (!breedParents.has(id)) return false;
      if (noEggList.includes(id)) return false;
      const entry = pokemon[id];
      if (entry?.noEgg) return false;
      if (!entry?.legendary && !entry?.mythical) return true;
      // LAYS 放行的幻兽仍能产蛋（霏欧纳）。
      return Object.hasOwn(laysMap, id)
        || Object.values(laysMap).some((baby) => Number(baby) === id);
    }

    // 特殊野外：现象/每日点/稀有刷新只给出候选区域，不知道今天的实际点位，
    // 所以永远是 conditional，也不能附带地图跳转。
    const specialById = new Map();
    function addSpecial(id, source) {
      if (!Number.isInteger(id)) return;
      if (!specialById.has(id)) specialById.set(id, []);
      specialById.get(id).push(source);
    }

    function specialSource({ place, detail, label, regionKey }) {
      return {
        kind: "special",
        type: "特殊野外",
        status: "conditional",
        place,
        region: regionKey ? REGION_NAMES[regionKey] || regionKey : "未知",
        regionKey: regionKey || null,
        chapter: null,
        chapterName: "",
        detail,
        chips: [{ kind: "special", label, state: "unknown" }],
        jump: null,
        jumpBlocked: null,
        resource: null,
      };
    }

    function poolIds(pool) {
      if (!pool || typeof pool !== "object") return [];
      return Object.keys(pool)
        .filter((key) => /^\d+$/.test(key))
        .map(Number);
    }

    const phenomena = wildData && wildData.phenomena && wildData.phenomena.KINDS;
    if (phenomena && typeof phenomena === "object") {
      for (const [kind, entry] of Object.entries(phenomena)) {
        const info = PHENOMENA[kind] || { label: kind, detail: `在合众的路线遇到${kind}时出现` };
        for (const id of poolIds(entry && entry.pool)) {
          addSpecial(id, specialSource({
            place: `合众 · ${info.label}`,
            detail: info.detail,
            label: info.label,
            regionKey: "unova",
          }));
        }
      }
    }

    const dailySpots = wildData && Array.isArray(wildData.dailySpots) ? wildData.dailySpots : [];
    for (const spot of dailySpots) {
      if (!spot) continue;
      const ids = poolIds(spot.pool);
      if (Number.isInteger(spot.id)) ids.push(spot.id);
      const zones = (Array.isArray(spot.zones) ? spot.zones : [])
        .slice(0, 2)
        .map((zone) => String(zone).split("|")[0]);
      const candidate = zones.length ? `：${zones.join("、")}` : "";
      for (const id of ids) {
        addSpecial(id, specialSource({
          place: "每日特殊点",
          detail: `在候选区域确认每日特殊点${candidate}`,
          label: "每日特殊点",
          regionKey: regionKeyOf(id),
        }));
      }
    }

    const rareWild = wildData && wildData.rareWild && typeof wildData.rareWild === "object" ? wildData.rareWild : {};
    for (const list of Object.values(rareWild)) {
      for (const entry of Array.isArray(list) ? list : []) {
        const id = typeof entry === "number" ? entry : entry && entry.id;
        addSpecial(id, specialSource({
          place: "稀有刷新",
          detail: "常规路线低概率稀有刷新",
          label: "稀有刷新",
          regionKey: regionKeyOf(id),
        }));
      }
    }
    for (const [id, sources] of specialById) {
      specialById.set(id, dedupeSources(sources));
    }

    function specialSourcesFor(id) {
      return specialById.get(id) || [];
    }

    function ancestorsOf(id) {
      const ancestors = [];
      const seen = new Set([id]);
      let current = id;
      while (prevo.has(current)) {
        const parent = prevo.get(current).from;
        if (seen.has(parent)) break;
        ancestors.push(parent);
        seen.add(parent);
        current = parent;
      }
      return ancestors;
    }

    // 从 root 到 id 的进化边；没有完整链路时返回 null。
    function chainFrom(root, id) {
      const edges = [];
      let current = id;
      while (current !== root) {
        const edge = prevo.get(current);
        if (!edge) return null;
        edges.push({ from: edge.from, to: current, level: edge.level, item: edge.item });
        current = edge.from;
      }
      return edges.reverse();
    }

    function dedupeSources(sources) {
      const unique = new Map();
      for (const source of sources || []) {
        if (!source) continue;
        const key = `${source.kind}:${source.region}:${source.place}:${source.status}:${source.detail}`;
        if (!unique.has(key)) unique.set(key, source);
      }
      return [...unique.values()];
    }

    function sortSources(sources) {
      return sources.slice().sort((a, b) => {
        const status = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
        if (status) return status;
        const kind = (ACQUISITION_ORDER[a.kind] ?? 9) - (ACQUISITION_ORDER[b.kind] ?? 9);
        if (kind) return kind;
        return (Number.isInteger(a.index) ? a.index : 9999) - (Number.isInteger(b.index) ? b.index : 9999);
      });
    }

    function jumpOf(source, ctx) {
      if (source && source.kind === "special") return { jump: null, jumpBlocked: null };
      if (typeof ctx.jumpFor !== "function") return { jump: null, jumpBlocked: null };
      const value = ctx.jumpFor(source) || {};
      return { jump: value.jump || null, jumpBlocked: value.jumpBlocked || null };
    }

    function sourceStep(source, id, ctx) {
      const kind = source.kind || "wild";
      const name = nameOf(id);
      const { jump, jumpBlocked } = jumpOf(source, ctx);
      return {
        kind: "source",
        status: source.status,
        label: `${source.place || ""} ${VERBS[kind] || "抓"}${name}`,
        detail: source.detail || "",
        place: source.place || "",
        regionKey: source.regionKey || ctx.region || null,
        regionName: source.region || "",
        chapter: Number.isInteger(source.index) ? source.index : null,
        chapterName: source.chapter || "",
        chips: source.chips || [],
        jump,
        jumpBlocked,
        sourceKind: kind,
        ...(kind === "wild" ? { huntId: id, huntName: name } : {}),
      };
    }

    function roamerStep(row, ctx) {
      const regionKey = row.region || ctx.region || null;
      const chapter = Number.isInteger(row.at?.ch) ? row.at.ch : null;
      const unlocked = row.unlocked !== false;
      const ready = unlocked && (row.status === "here" || row.status === "away");
      let status = "conditional";
      if (row.status === "caught") status = "used";
      else if (ready) status = "ready";
      else if (!unlocked) status = "blocked";

      const chips = [];
      if (row.chapterLabel) {
        chips.push({ kind: "roam", label: row.chapterLabel, state: ready ? "active" : "met" });
      }
      if (!unlocked) {
        chips.push({ kind: "badge", label: `需要${row.unlock || "解锁"}`, state: "waiting" });
      } else if (!ready && status !== "used") {
        chips.push({ kind: "roam", label: "位置待刷新", state: "waiting" });
      }

      return {
        kind: "source",
        status,
        label: `游走神兽 · ${row.chapterLabel || ""}`,
        detail: [row.chapterLabel, row.weatherName].filter(Boolean).join(" · "),
        place: row.chapterName || row.chapterLabel || "",
        regionKey,
        regionName: row.regionName || "",
        chapter,
        chapterName: row.chapterName || "",
        chips,
        jump: ready && chapter != null ? { regionKey, chapter } : null,
        jumpBlocked: !unlocked ? `先解锁${row.regionName || ""}` : null,
        sourceKind: "roamer",
      };
    }

    function itemName(item) {
      return ITEM_NAMES[item] || item;
    }

    function evolutionCondition(edge) {
      const parts = [];
      if (edge.level) parts.push(`练到 Lv.${edge.level}`);
      if (edge.item) parts.push(`使用${itemName(edge.item)}`);
      if (edge.party) parts.push(`队伍带上${nameOf(edge.party)}`);
      if (edge.weather?.length) parts.push(edge.weather.map((key) => WEATHER_NAMES[key] || key).join("或"));
      if (data?.flipEvolutions?.[edge.to]) parts.push("在详情翻转宝可梦");
      return parts.length ? parts.join(" · ") : "进化";
    }

    // 时间进化：目标编号 → 白天/夜晚。没有规划行时也要把时段写进路径。
    function timeEvolutionOf(target) {
      const phase = timeEvolutions[String(target)];
      if (phase !== "day" && phase !== "night") return null;
      return { phase, label: phase === "day" ? "白天" : "夜晚" };
    }

    function currentPhase(ctx) {
      const now = ctx.now == null ? Date.now() : ctx.now;
      const hour = new Date(now).getHours();
      return hour >= 20 || hour < 8 ? "night" : "day";
    }

    function blockersLabel(chips) {
      return chips.map((chip) => {
        const text = String(chip.label || "");
        if (chip.kind === "phase") {
          const name = text.replace(/^需要/, "").replace(/限定$/, "") || "条件";
          return `等${name}`;
        }
        // 等级阻挡的下一步是练级动作，完整的「还差 N 级」保留在 detail 里。
        if (chip.kind === "level") {
          const match = text.match(/Lv\.?\s*(\d+)/);
          if (match) return `练到 Lv.${match[1]}`;
        }
        return text;
      }).filter(Boolean).join(" · ");
    }

    function evolveStep(edge, target, ctx) {
      const row = ctx.planRows && typeof ctx.planRows.get === "function" ? ctx.planRows.get(target) : null;
      const ready = !!(ctx.readyTargets && typeof ctx.readyTargets.has === "function" && ctx.readyTargets.has(target));
      const time = row ? null : timeEvolutionOf(target);
      const chips = row?.chips
        ? [...row.chips]
        : time
          ? [{ kind: "phase", label: time.label, state: currentPhase(ctx) === time.phase ? "met" : "waiting" }]
          : [];
      const base = {
        kind: "evolve",
        place: "",
        regionKey: ctx.region || null,
        regionName: "",
        chapter: null,
        chapterName: "",
        chips,
        jump: null,
        jumpBlocked: null,
        sourceKind: "evolution",
      };

      if (ready) {
        return {
          ...base,
          status: "ready",
          label: `进化成${nameOf(target)}`,
          detail: row?.detail || "",
        };
      }
      if (row) {
        const waiting = chips.filter((chip) => chip.state === "waiting" || chip.state === "unknown");
        const condition = evolutionCondition(edge);
        return {
          ...base,
          status: "blocked",
          // 下一步必须指向真正的阻挡条件；完整的「还差 N 级」等保留在 detail 里。
          label: waiting.length ? blockersLabel(waiting)
            : condition !== "进化" ? condition : (row.detail || "进化"),
          detail: row.detail || "",
        };
      }
      const condition = evolutionCondition(edge);
      return {
        ...base,
        status: "blocked",
        label: `先获得${nameOf(edge.from)} → ${time ? `${condition} · ${time.label}` : condition}`,
        detail: time ? `${time.label}限定` : "",
      };
    }

    // 编号所属地区：与 engine.eggSpecies 一致，只有开图地区才能爬进化链得到该蛋。
    function regionKeyOf(id) {
      for (const [key, range] of Object.entries(regions || {})) {
        if (Array.isArray(range) && id >= range[0] && id <= range[1]) return key;
      }
      return null;
    }

    function openRegionsOf(save) {
      return new Set(["kanto", ...((save && save.travel && save.travel.to) || [])]);
    }

    function breedStep(id, ctx) {
      const parents = [...breedParents.get(id)];
      const owned = (parent) => !!(ctx.ownedIds && typeof ctx.ownedIds.has === "function" && ctx.ownedIds.has(parent));
      const parent = parents.find(owned);
      const regionKey = regionKeyOf(id);
      const lockedRegion = regionKey && !openRegionsOf(ctx.save).has(regionKey) ? regionKey : null;
      const ready = parent != null && !lockedRegion;
      let label;
      if (lockedRegion) label = `先解锁${REGION_NAMES[lockedRegion] || lockedRegion}`;
      else if (ready) label = `培育屋孵蛋（拥有${nameOf(parent)}）`;
      else label = `先获得${parents.map(nameOf).join("或")}`;
      return {
        kind: "breed",
        status: ready ? "ready" : "blocked",
        label,
        detail: "",
        place: "",
        regionKey: regionKey || ctx.region || null,
        regionName: "",
        chapter: null,
        chapterName: "",
        chips: [],
        jump: null,
        jumpBlocked: null,
        sourceKind: "breed",
      };
    }

    function unmetOf(step) {
      return (step.chips || []).filter((chip) => chip.state === "waiting" || chip.state === "unknown").length;
    }

    // 评分：状态 → 未满足条件数 → 步数 → 章节 → 来源类型，越小越好。
    function scorePath(steps) {
      const first = steps[0];
      if (!first) return Number.MAX_SAFE_INTEGER;
      const status = STATUS_ORDER[first.status] ?? 9;
      const unmet = Math.min(unmetOf(first), 99);
      const length = Math.min(steps.length, 99);
      const chapter = Number.isInteger(first.chapter) ? first.chapter : 9999;
      const source = SOURCE_ORDER[first.sourceKind] ?? 9;
      return status * 1e10 + unmet * 1e8 + length * 1e6 + chapter * 10 + source;
    }

    function makePath(steps) {
      return {
        steps,
        status: steps[0] ? steps[0].status : "blocked",
        score: scorePath(steps),
        claim: null,
      };
    }

    function comparePaths(a, b) {
      if (a.score !== b.score) return a.score - b.score;
      return String(a.steps[0]?.place || "").localeCompare(String(b.steps[0]?.place || ""), "zh");
    }

    // 形态条件的中文说明：季节/天气优先，其次按 slug 后缀，例如 burmy-sandy → 沙地。
    function formCondition(form) {
      if (form.unown) return `形态：字母 ${form.letter || ""}`.trim();
      const meta = formMeta.get(form.id) || {};
      if (meta.season && SEASON_NAMES[meta.season]) return `形态：${SEASON_NAMES[meta.season]}`;
      if (Array.isArray(meta.weather) && meta.weather.length) {
        const label = meta.weather.map((key) => WEATHER_NAMES[key] || key).join("或");
        return `形态：需要${label}`;
      }
      const suffix = String(form.slug || "").split("-").slice(1).pop();
      if (suffix && FORM_SUFFIX_NAMES[suffix]) return `形态：${FORM_SUFFIX_NAMES[suffix]}`;
      if (suffix) return `形态：${suffix}`;
      return meta.form ? `形态：${meta.form}` : "";
    }

    function formStep(form, source, ctx) {
      const name = form.label || (forms && typeof forms.label === "function" ? forms.label(form.id) : `#${form.id}`);
      return {
        kind: "form",
        status: source.status,
        label: `${source.place || ""} 遇${name}`,
        detail: [formCondition(form), source.detail].filter(Boolean).join(" · "),
        place: source.place || "",
        regionKey: source.regionKey || ctx.region || null,
        regionName: source.region || "",
        chapter: Number.isInteger(source.index) ? source.index : null,
        chapterName: source.chapter || "",
        chips: source.chips || [],
        jump: null,
        jumpBlocked: null,
        sourceKind: "form",
      };
    }

    function questFormStep(entry, form, ctx) {
      const location = (Array.isArray(entry.locations) && entry.locations[0]) || {};
      const regionKey = location.regionKey || ctx.region || null;
      const label = [location.place, entry.next].filter(Boolean).join(" ")
        || form.label || `#${form.id}`;
      return {
        kind: "source",
        status: QUEST_STATUS[entry.status] || "blocked",
        label,
        detail: entry.statusLabel || "",
        place: location.place || "",
        regionKey,
        regionName: location.regionName || REGION_NAMES[regionKey] || "",
        chapter: Number.isInteger(location.chapter) ? location.chapter : null,
        chapterName: location.chapterName || "",
        chips: Array.isArray(entry.chips) ? entry.chips : [],
        jump: location.jump || null,
        jumpBlocked: location.jumpBlocked || null,
        sourceKind: "static",
      };
    }

    // 形态路径与物种路径用同一套选择规则，只是形态的 ready 一律算直接可做。
    function selectForm(paths, blocked) {
      const ordered = (paths || []).slice().sort(comparePaths);
      for (const path of ordered) {
        if (path.claim && blocked.has(path.claim)) path.alternative = true;
      }

      let chosen = ordered.find((path) => !path.alternative) || null;
      let forced = false;
      if (!chosen && ordered.length) {
        chosen = ordered[0];
        chosen.alternative = true;
        forced = true;
      }
      if (!chosen) return { status: "unknown", group: "unknown", next: null, paths: ordered };

      const first = chosen.steps[0] || null;
      let status = first ? first.status : "blocked";
      if (status === "ready") status = "direct-ready";
      if (forced) {
        status = "blocked";
        if (first && !String(first.detail || "").includes("与其他目标共用")) {
          first.detail = [first.detail, "（与其他目标共用，暂为备选）"].filter(Boolean).join(" · ");
        }
      }

      return {
        status,
        group: GROUPS[status] || "unknown",
        next: first,
        paths: [chosen, ...ordered.filter((path) => path !== chosen)],
      };
    }

    function prepare(id, ctx = {}) {
      const now = ctx.now == null ? Date.now() : ctx.now;
      const sourcesFor = (target) => (acquisition && typeof acquisition.sourcesFor === "function"
        ? acquisition.sourcesFor(target, ctx.save, now, ctx.weatherQuery) || []
        : []);

      const directSources = dedupeSources([...sourcesFor(id), ...specialSourcesFor(id)]);
      const paths = [];
      const resourcesByPath = new Map();
      for (const source of directSources) {
        const path = makePath([sourceStep(source, id, ctx)]);
        resourcesByPath.set(path, source.resource ? [source.resource] : []);
        paths.push(path);
      }

      const roamer = ctx.roamById && typeof ctx.roamById.get === "function" ? ctx.roamById.get(id) : null;
      if (roamer) {
        const path = makePath([roamerStep(roamer, ctx)]);
        resourcesByPath.set(path, []);
        paths.push(path);
      }

      for (const root of ancestorsOf(id)) {
        const chain = chainFrom(root, id);
        if (!chain || !chain.length) continue;
        const steps = [];
        const owned = !!(ctx.ownedIds && typeof ctx.ownedIds.has === "function" && ctx.ownedIds.has(root));
        let resources = [];
        if (!owned) {
          // 进化链的根也要算上特殊野外，否则只能靠现象/每日点获得的物种（如丑丑鱼）会断链。
          const best = sortSources(dedupeSources([
            ...sourcesFor(root),
            ...specialSourcesFor(root),
          ]))[0];
          if (!best) continue;
          steps.push(sourceStep(best, root, ctx));
          resources = best.resource ? [best.resource] : [];
        } else {
          const row = ctx.planRows && typeof ctx.planRows.get === "function" ? ctx.planRows.get(chain[0].to) : null;
          if (row && row.source != null) {
            resources = [`mon:${ctx.region}:${row.source}`, ...(row.item ? [`item:${row.item}`] : [])];
          }
        }
        for (const edge of chain) steps.push(evolveStep(edge, edge.to, ctx));
        const path = makePath(steps);
        resourcesByPath.set(path, resources);
        paths.push(path);
      }

      if (canHatchEgg(id)) {
        const path = makePath([breedStep(id, ctx)]);
        resourcesByPath.set(path, [`breed:${id}`]);
        paths.push(path);
      }

      paths.sort(comparePaths);
      const claims = [];
      paths.forEach((path, index) => {
        if (path.status !== "ready") return;
        const token = `species:${id}:${index}`;
        path.claim = token;
        claims.push({ token, resources: resourcesByPath.get(path) || [], priority: -path.score });
      });

      const formEntries = [];
      if (forms && typeof forms.familyOf === "function" && typeof forms.owned === "function") {
        for (const form of forms.familyOf(id) || []) {
          if (!form || !Number.isInteger(form.id)) continue;
          const ownership = forms.owned(form.id, ctx.save);
          const owned = ownership === true ? true : ownership === "unknown" ? "unknown" : false;
          if (owned === true) continue;
          const label = form.label
            || (typeof forms.label === "function" ? forms.label(form.id) : `#${form.id}`);
          if (owned === "unknown") {
            // 存档不记录该形态时不能假装能拿，也不能编造来源；单独标成「待确认」。
            formEntries.push({
              id: form.id, label, owned, status: "pending", group: "pending",
              next: null, paths: [], detail: "存档未记录该形态", unknownReason: "unrecorded",
            });
            continue;
          }

          const questEntry = ctx.questByForm && typeof ctx.questByForm.get === "function"
            ? ctx.questByForm.get(form.id) : null;
          const formPaths = [];
          const formResources = new Map();
          if (questEntry) {
            const path = makePath([questFormStep(questEntry, form, ctx)]);
            formResources.set(path, questEntry.id ? [`gift:${questEntry.id}`] : []);
            formPaths.push(path);
          } else {
            for (const source of directSources) {
              const path = makePath([
                sourceStep(source, id, ctx),
                formStep(form, source, ctx),
              ]);
              formResources.set(path, source.resource ? [source.resource] : []);
              formPaths.push(path);
            }
          }

          formPaths.sort(comparePaths);
          formPaths.forEach((path, index) => {
            if (path.status !== "ready") return;
            const token = `form:${form.id}:${index}`;
            path.claim = token;
            claims.push({ token, resources: formResources.get(path) || [], priority: -path.score });
          });
          formEntries.push({
            id: form.id, label, owned, status: "blocked", group: "blocked",
            next: null, paths: formPaths, detail: "",
          });
        }
      }
      for (const entry of formEntries) {
        // 归属未知的形态保持「待确认」，不要被 selectForm 改回未收录。
        if (entry.owned === "unknown") {
          entry.status = "pending";
          entry.group = "pending";
          entry.next = null;
          continue;
        }
        Object.assign(entry, selectForm(entry.paths, new Set()));
        if (entry.status === "unknown" && !entry.detail) {
          entry.detail = "本地资料暂无该形态的获取方式";
          entry.unknownReason = "no-source";
        }
      }

      return { id, directSources, paths, claims, forms: formEntries };
    }

    function finalize(prepared, blockedTokens) {
      const blocked = blockedTokens instanceof Set ? blockedTokens : new Set();
      const paths = ((prepared && prepared.paths) || []).slice().sort(comparePaths);
      const formEntries = ((prepared && prepared.forms) || [])
        .map((form) => {
          if (form.owned === "unknown") {
            return { ...form, status: "pending", group: "pending", next: null, paths: [] };
          }
          return { ...form, ...selectForm(form.paths, blocked) };
        });

      for (const path of paths) {
        if (path.claim && blocked.has(path.claim)) path.alternative = true;
      }

      let chosen = paths.find((path) => !path.alternative) || null;
      let forced = false;
      if (!chosen && paths.length) {
        chosen = paths[0];
        chosen.alternative = true;
        forced = true;
      }

      if (!chosen) {
        const usedOnly = paths.length > 0 && paths.every((path) => path.status === "used");
        const monster = pokemon[prepared && prepared.id];
        const unknownReason = usedOnly ? "used"
          : (monster?.legendary || monster?.mythical) ? "legendary" : "no-source";
        return {
          status: usedOnly ? "used" : "unknown",
          group: usedOnly ? "used" : "unknown",
          next: null,
          paths,
          forms: formEntries,
          unknownReason,
        };
      }

      const ordered = [chosen, ...paths.filter((path) => path !== chosen)];
      const first = chosen.steps[0] || null;
      let status = first ? first.status : "blocked";
      if (status === "ready") status = chosen.steps.length === 1 ? "direct-ready" : "chain-ready";
      if (forced) {
        status = "blocked";
        // 没有分到资源的路径仍保留最佳动作，但入口必须说明它只是备选。
        if (first && !String(first.detail || "").includes("与其他目标共用")) {
          first.detail = [first.detail, "（与其他目标共用，暂为备选）"].filter(Boolean).join(" · ");
        }
      }

      return {
        status,
        group: GROUPS[status] || "unknown",
        next: first,
        paths: ordered,
        forms: formEntries,
      };
    }

    // 跨条目分配：分数高（priority 小）且资源多的声明先占资源，冲突的 token 退为备选。
    // capacities 可选，默认每份资源只有 1 个；存档里的道具数量决定 item:<key> 能同时服务几个目标。
    function allocate(preparedList, capacities) {
      const claims = [];
      for (const prepared of preparedList || []) {
        for (const claim of (prepared && prepared.claims) || []) {
          if (claim && claim.token) claims.push(claim);
        }
      }
      claims.sort((a, b) => (a.priority - b.priority)
        || ((b.resources || []).length - (a.resources || []).length));

      const capacityOf = (resource) => {
        if (!capacities || !Object.hasOwn(capacities, resource)) return 1;
        const value = Number(capacities[resource]);
        return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 1;
      };

      const used = new Map();
      const blocked = new Set();
      for (const claim of claims) {
        // 同一份声明里重复列出同一资源也只占一份。
        const resources = [...new Set(claim.resources || [])];
        if (resources.some((resource) => (used.get(resource) || 0) >= capacityOf(resource))) {
          blocked.add(claim.token);
          continue;
        }
        for (const resource of resources) used.set(resource, (used.get(resource) || 0) + 1);
      }
      return blocked;
    }

    return { prepare, finalize, allocate, specialSourcesFor };
  }

  return { create };
});
