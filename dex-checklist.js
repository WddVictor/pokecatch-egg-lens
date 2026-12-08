(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./dex-planner.js"), require("./dex-acquisition.js"));
  } else {
    root.PokecatchDexChecklist = factory(root.PokecatchDexPlanner, root.PokecatchDexAcquisition);
  }
})(typeof self !== "undefined" ? self : this, function (plannerModule, acquisitionModule) {
  const SOURCE_ORDER = { gift: 0, egg: 1, fossil: 2, evolution: 3, roamer: 4, wild: 5, static: 6 };
  const ENTRY_STATUS_ORDER = { ready: 0, blocked: 1, unknown: 2 };
  const WAY_STATUS_RANK = { conditional: 0, blocked: 1, used: 2 };
  const PHASE_NAMES = { morning: "早晨", day: "白天", night: "夜晚" };
  const GROUP_ORDER = {
    direct: 0, chain: 1, conditional: 2, blocked: 3, unknown: 4, pending: 5, used: 6,
  };
  const ACTION_GROUPS = ["direct", "chain", "conditional", "blocked", "unknown", "pending", "used"];
  const LEGACY_STATUS = {
    direct: "ready", chain: "ready", conditional: "blocked",
    blocked: "blocked", unknown: "unknown", pending: "unknown", used: "unknown",
  };

  function create({ data, regions, planner, acquisition, roam, paths, forms, quest } = {}) {
    const pokemon = (data && data.pokemon) || {};
    const regionRanges = regions || {};
    const regionOrder = new Map(Object.keys(regionRanges).map((key, index) => [key, index]));
    const story = (plannerModule && plannerModule.STORY) || {};

    // 存档里的道具数量：同一件进化道具能同时服务多个目标的只有实际持有份数。
    function itemCapacities(save) {
      const capacities = {};
      const add = (items) => {
        for (const [key, value] of Object.entries(items || {})) {
          const amount = Math.max(0, Math.floor(Number(value) || 0));
          if (!amount) continue;
          const resource = `item:${key}`;
          capacities[resource] = (capacities[resource] || 0) + amount;
        }
      };
      add(save && save.items);
      add(save && save.link && save.link.stash && save.link.stash.items);
      return capacities;
    }

    function regionNameOf(key) {
      return story[key]?.name
        || (acquisitionModule && acquisitionModule.REGION_NAMES && acquisitionModule.REGION_NAMES[key])
        || key;
    }

    function resolveRegion(save, now, regionKey) {
      if (regionKey && Object.hasOwn(regionRanges, regionKey)) return regionKey;
      try {
        const current = plannerModule && typeof plannerModule.currentRegion === "function"
          ? plannerModule.currentRegion(save, now)
          : null;
        if (current && Object.hasOwn(regionRanges, current)) return current;
      } catch (error) {
        // 章节字段异常时退回第一个地区。
      }
      return Object.hasOwn(regionRanges, "kanto") ? "kanto" : Object.keys(regionRanges)[0];
    }

    function regionIsDone(save, regionKey) {
      try {
        return !!(plannerModule
          && typeof plannerModule.regionDone === "function"
          && plannerModule.regionDone(save, regionKey));
      } catch (error) {
        return false;
      }
    }

    function regionHasId(regionKey, id) {
      const range = regionRanges[regionKey];
      return Array.isArray(range) && id >= range[0] && id <= range[1];
    }

    // 与 acquisitionWay 相同的跳转规则，供 dex-paths 的步骤复用。
    function jumpForSource(source, save) {
      if (!source) return { jump: null, jumpBlocked: null };
      const regionKey = source.regionKey;
      const chapter = Number.isInteger(source.index) ? source.index : null;
      if (!regionKey || chapter == null) return { jump: null, jumpBlocked: null };

      const regionName = source.region || regionNameOf(regionKey);
      const league = story[regionKey]?.league || null;
      if (source.regionOpen === false) return { jump: null, jumpBlocked: `先解锁${regionName}` };
      if (league && chapter >= league[0] && chapter <= league[1]) {
        return { jump: null, jumpBlocked: "联盟章节不在地图列表" };
      }
      if (league && chapter > league[1] && !regionIsDone(save, regionKey)) {
        return { jump: null, jumpBlocked: "通关联盟后地图显示" };
      }
      return { jump: { regionKey, chapter }, jumpBlocked: null };
    }

    // 任务卡片拍平成 artId → 条目；多形态卡用 entries，单卡用卡片本身。
    function questMap(model) {
      const map = new Map();
      for (const card of (model && model.cards) || []) {
        if (!card) continue;
        const rows = Array.isArray(card.entries) && card.entries.length ? card.entries : [card];
        for (const row of rows) {
          if (row && Number.isInteger(row.artId)) map.set(row.artId, row);
        }
      }
      return map;
    }

    // 候选里最好的一组：direct → chain → conditional → blocked → unknown → used。
    function bestOf(candidates) {
      let best = null;
      let bestOrder = 9;
      for (const candidate of candidates || []) {
        if (!candidate) continue;
        const order = GROUP_ORDER[candidate.group] ?? 9;
        if (order < bestOrder) {
          best = candidate;
          bestOrder = order;
        }
      }
      return best;
    }

    function legacyStatusOf(group) {
      return LEGACY_STATUS[group] || "unknown";
    }

    function actionSearch(action) {
      const parts = [];
      for (const form of (action && action.forms) || []) {
        if (form && form.label) parts.push(form.label);
      }
      if (action && action.next && action.next.place) parts.push(action.next.place);
      return parts;
    }

    function appendActionSearch(search, action) {
      return [search, ...actionSearch(action)].filter(Boolean).join(" ");
    }

    function countPokemonInRange([first, last]) {
      let total = 0;
      for (const key of Object.keys(pokemon)) {
        const id = Number(key);
        if (Number.isInteger(id) && id >= first && id <= last) total += 1;
      }
      return total;
    }

    function formatRoamMinutes(ms) {
      if (ms == null || !Number.isFinite(+ms) || +ms <= 0) return "";
      return `剩 ${Math.max(1, Math.ceil(+ms / 60000))} 分`;
    }

    function nowInfo(now) {
      const date = new Date(now);
      const hour = date.getHours();
      const phase = hour < 8 || hour >= 20 ? "night" : hour < 10 ? "morning" : "day";
      const minute = String(date.getMinutes()).padStart(2, "0");
      return {
        phase,
        label: `${String(hour).padStart(2, "0")}:${minute} · ${PHASE_NAMES[phase]}`,
      };
    }

    function evolutionWay(row, isReady, regionKey) {
      return {
        kind: "evolution",
        typeLabel: "进化",
        status: isReady ? "ready" : "blocked",
        statusLabel: isReady ? "可进化" : "等条件",
        place: `${row.sourceName} Lv.${row.sourceLevel} → ${row.targetName}`,
        regionKey,
        regionName: regionNameOf(regionKey),
        chapter: null,
        chapterName: "",
        chips: row.chips || [],
        detail: row.detail + (row.alternative ? ` · 备选 · ${row.alternative}` : ""),
        alternative: row.alternative || null,
        jump: null,
        jumpBlocked: null,
      };
    }

    function acquisitionStatusLabel(source) {
      if (source.status === "ready") {
        if (source.kind === "gift" || source.kind === "egg") return "可领取";
        if (source.kind === "fossil") return "可复活";
        return "现在可遇见";
      }
      if (source.status === "conditional") return "需确认天气";
      if (source.status === "used") return "已领取";
      return "等条件";
    }

    function acquisitionWay(source, ctx) {
      const kind = source.kind || "wild";
      const regionKey = source.regionKey || ctx.region;
      const regionName = source.region || regionNameOf(regionKey);
      const chapter = Number.isInteger(source.index) ? source.index : null;
      const league = story[regionKey]?.league || null;
      const used = source.status === "used";
      let jump = null;
      let jumpBlocked = null;

      if (!used && chapter != null) {
        if (source.regionOpen === false) {
          jumpBlocked = `先解锁${regionName}`;
        } else if (league && chapter >= league[0] && chapter <= league[1]) {
          jumpBlocked = "联盟章节不在地图列表";
        } else if (league && chapter > league[1] && !regionIsDone(ctx.save, regionKey)) {
          jumpBlocked = "通关联盟后地图显示";
        } else {
          jump = { regionKey, chapter };
        }
      }

      return {
        kind,
        typeLabel: source.type || "来源",
        status: source.status,
        statusLabel: acquisitionStatusLabel(source),
        place: source.place || "",
        regionKey,
        regionName,
        chapter,
        chapterName: source.chapter || "",
        chips: source.chips || [],
        detail: source.detail || "",
        alternative: null,
        jump,
        jumpBlocked,
      };
    }

    function roamerWay(row, ctx) {
      const regionKey = row.region || ctx.region;
      const regionName = row.regionName || regionNameOf(regionKey);
      const chapter = Number.isInteger(row.at?.ch) ? row.at.ch : null;
      const unlocked = row.unlocked !== false;
      const ready = unlocked && (row.status === "here" || row.status === "away");
      const used = row.status === "caught";
      const chips = [];

      if (row.chapterLabel) {
        chips.push({ kind: "roam", label: row.chapterLabel, state: row.status === "here" ? "active" : "met" });
      }
      const remain = formatRoamMinutes(row.remainMs);
      if (remain) {
        chips.push({ kind: "roam", label: remain, state: "met" });
      }
      if (row.weatherName) {
        chips.push({ kind: "weather", label: row.weatherName, state: "met" });
      }
      if (!unlocked) {
        chips.push({ kind: "badge", label: `需要${row.unlock || "解锁"}`, state: "waiting" });
      } else if (!ready && !used) {
        chips.push({ kind: "roam", label: "位置待刷新", state: "waiting" });
      }

      return {
        kind: "roamer",
        typeLabel: "游走神兽",
        status: used ? "used" : ready ? "ready" : "blocked",
        statusLabel: used ? "已领取" : ready ? "现在可遇见" : "等条件",
        place: row.chapterName || row.chapterLabel || "",
        regionKey,
        regionName,
        chapter,
        chapterName: row.chapterName || "",
        chips,
        detail: [row.chapterLabel, remain, row.weatherName].filter(Boolean).join(" · "),
        alternative: null,
        jump: ready && chapter != null ? { regionKey, chapter } : null,
        jumpBlocked: !unlocked ? `先解锁${regionName}` : null,
      };
    }

    function compareWays(a, b) {
      const aReady = a.status === "ready" ? 0 : 1;
      const bReady = b.status === "ready" ? 0 : 1;
      if (aReady !== bReady) return aReady - bReady;

      if (aReady === 0) {
        const aEvolution = a.kind === "evolution" ? 1 : 0;
        const bEvolution = b.kind === "evolution" ? 1 : 0;
        if (aEvolution !== bEvolution) return aEvolution - bEvolution;
      } else {
        const aUsed = a.status === "used" ? 1 : 0;
        const bUsed = b.status === "used" ? 1 : 0;
        if (aUsed !== bUsed) return aUsed - bUsed;
        const aRank = WAY_STATUS_RANK[a.status] ?? 9;
        const bRank = WAY_STATUS_RANK[b.status] ?? 9;
        if (aRank !== bRank) return aRank - bRank;
        const aWaiting = (a.chips || []).filter((chip) => chip.state === "waiting").length;
        const bWaiting = (b.chips || []).filter((chip) => chip.state === "waiting").length;
        if (aWaiting !== bWaiting) return aWaiting - bWaiting;
      }

      const aChapter = Number.isInteger(a.chapter) ? a.chapter : 9999;
      const bChapter = Number.isInteger(b.chapter) ? b.chapter : 9999;
      const aOrder = SOURCE_ORDER[a.kind] ?? 9;
      const bOrder = SOURCE_ORDER[b.kind] ?? 9;
      if (aReady === 0) {
        if (aOrder !== bOrder) return aOrder - bOrder;
        if (aChapter !== bChapter) return aChapter - bChapter;
      } else {
        if (aChapter !== bChapter) return aChapter - bChapter;
        if (aOrder !== bOrder) return aOrder - bOrder;
      }

      return String(a.place || "").localeCompare(String(b.place || ""));
    }

    function buildEntry({ id, name, sources }, ctx) {
      const ways = [];
      const evolution = ctx.planRows.get(id);
      if (evolution) ways.push(evolutionWay(evolution, ctx.readyTargets.has(id), ctx.region));
      for (const source of sources || []) {
        if (source) ways.push(acquisitionWay(source, ctx));
      }
      const roamer = ctx.roamById.get(id);
      if (roamer) ways.push(roamerWay(roamer, ctx));

      const hasReady = ways.some((way) => way.status === "ready");
      const hasBlocked = ways.some((way) => way.status === "conditional" || way.status === "blocked");
      const status = hasReady ? "ready" : hasBlocked ? "blocked" : "unknown";
      const usedOnly = status === "unknown" && ways.length > 0
        && ways.every((way) => way.status === "used");
      const unknownReason = status === "unknown" ? (usedOnly ? "used" : "no-source") : null;
      const sorted = ways.slice().sort(compareWays);
      const number = String(id).padStart(3, "0");
      const search = [
        number,
        id,
        name,
        ...sorted.flatMap((way) => [way.place, way.chapterName, way.regionName, way.typeLabel]),
      ].filter(Boolean).join(" ");

      return {
        id,
        name,
        number,
        status,
        usedOnly,
        unknownReason,
        primary: sorted[0] || null,
        ways: sorted,
        extra: Math.max(0, sorted.length - 1),
        search,
      };
    }

    // 路线视图：按「地区 + 章节」聚合，章节内再按地点列出缺失宝可梦。
    function buildRoutes(entries) {
      const regionOrder = new Map(Object.keys(regionRanges).map((key, index) => [key, index]));
      const groups = new Map();
      for (const entry of entries) {
        if (!entry.ways) continue;
        for (const way of entry.ways) {
          if (!Number.isInteger(way.chapter) || way.status === "used") continue;
          const key = `${way.regionKey}:${way.chapter}`;
          let group = groups.get(key);
          if (!group) {
            group = {
              key,
              regionKey: way.regionKey,
              regionName: way.regionName,
              chapter: way.chapter,
              chapterName: way.chapterName || "",
              jump: way.jump || null,
              jumpBlocked: way.jumpBlocked || null,
              places: new Map(),
            };
            groups.set(key, group);
          }
          if (!group.jump && way.jump) group.jump = way.jump;
          if (!group.jumpBlocked && way.jumpBlocked) group.jumpBlocked = way.jumpBlocked;

          const placeKey = way.place || way.typeLabel || "其他";
          let place = group.places.get(placeKey);
          if (!place) {
            place = { place: placeKey, entries: [] };
            group.places.set(placeKey, place);
          }
          if (place.entries.some((row) => row.id === entry.id)) continue;
          place.entries.push({
            id: entry.id,
            name: entry.name,
            number: entry.number,
            status: way.status === "ready" ? "ready" : "blocked",
            statusLabel: way.statusLabel || "",
            detail: way.detail || "",
            search: [entry.number, entry.id, entry.name, way.regionName, way.chapterName, placeKey, way.typeLabel]
              .filter(Boolean).join(" "),
          });
        }
      }

      const list = [...groups.values()].map(({ places, ...group }) => {
        const rows = [...places.values()].sort((a, b) => a.place.localeCompare(b.place, "zh"));
        const ids = new Set(rows.flatMap((place) => place.entries.map((row) => row.id)));
        return { ...group, count: ids.size, places: rows };
      });
      list.sort((a, b) => {
        const aRegion = regionOrder.get(a.regionKey) ?? 99;
        const bRegion = regionOrder.get(b.regionKey) ?? 99;
        if (aRegion !== bRegion) return aRegion - bRegion;
        if (a.chapter !== b.chapter) return a.chapter - b.chapter;
        return String(a.chapterName).localeCompare(String(b.chapterName), "zh");
      });
      return list;
    }

    // 旧排序只在行动排序完全打平时兜底，保证没有 action 的模型行为不变。
    function compareEntriesLegacy(a, b) {
      const aStatus = ENTRY_STATUS_ORDER[a.status] ?? 9;
      const bStatus = ENTRY_STATUS_ORDER[b.status] ?? 9;
      if (aStatus !== bStatus) return aStatus - bStatus;
      if (a.status === "unknown") return a.id - b.id;

      if (a.status === "blocked") {
        const aRank = WAY_STATUS_RANK[a.primary?.status] ?? 9;
        const bRank = WAY_STATUS_RANK[b.primary?.status] ?? 9;
        if (aRank !== bRank) return aRank - bRank;
      }

      const aChapter = Number.isInteger(a.primary?.chapter) ? a.primary.chapter : 9999;
      const bChapter = Number.isInteger(b.primary?.chapter) ? b.primary.chapter : 9999;
      if (aChapter !== bChapter) return aChapter - bChapter;

      if (a.status === "ready") {
        const aEvolution = a.primary?.kind === "evolution" ? 1 : 0;
        const bEvolution = b.primary?.kind === "evolution" ? 1 : 0;
        if (aEvolution !== bEvolution) return aEvolution - bEvolution;
      }

      return a.id - b.id;
    }

    function entryGroupOf(entry) {
      if (entry && entry.action && ACTION_GROUPS.includes(entry.action.group)) {
        return entry.action.group;
      }
      if (entry && entry.status === "ready") return "direct";
      if (entry && entry.status === "blocked") return "conditional";
      return "unknown";
    }

    function nextOf(entry) {
      if (entry && entry.action && entry.action.next) return entry.action.next;
      return entry && entry.primary ? entry.primary : null;
    }

    // 行动清单排序：分组 → 下一步地区/章节/地点 → 路径长度 → 来源 → 编号。
    function compareEntries(a, b) {
      const aGroup = GROUP_ORDER[entryGroupOf(a)] ?? 9;
      const bGroup = GROUP_ORDER[entryGroupOf(b)] ?? 9;
      if (aGroup !== bGroup) return aGroup - bGroup;

      const aNext = nextOf(a);
      const bNext = nextOf(b);
      const aRegion = aNext && aNext.regionKey != null
        ? (regionOrder.get(aNext.regionKey) ?? 99) : 99;
      const bRegion = bNext && bNext.regionKey != null
        ? (regionOrder.get(bNext.regionKey) ?? 99) : 99;
      if (aRegion !== bRegion) return aRegion - bRegion;

      const aChapter = Number.isInteger(aNext?.chapter) ? aNext.chapter : 9999;
      const bChapter = Number.isInteger(bNext?.chapter) ? bNext.chapter : 9999;
      if (aChapter !== bChapter) return aChapter - bChapter;

      const place = String(aNext?.place || "").localeCompare(String(bNext?.place || ""), "zh");
      if (place) return place;

      const aPath = a.action && a.action.paths && a.action.paths[0];
      const bPath = b.action && b.action.paths && b.action.paths[0];
      const aLength = aPath && Array.isArray(aPath.steps) ? aPath.steps.length : 9999;
      const bLength = bPath && Array.isArray(bPath.steps) ? bPath.steps.length : 9999;
      if (aLength !== bLength) return aLength - bLength;

      const aSource = SOURCE_ORDER[aNext?.sourceKind] ?? 9;
      const bSource = SOURCE_ORDER[bNext?.sourceKind] ?? 9;
      if (aSource !== bSource) return aSource - bSource;

      if (a.id !== b.id) return a.id - b.id;
      return compareEntriesLegacy(a, b);
    }

    function build(save, now = Date.now(), regionKey, options = {}) {
      if (!save || !save.dex || typeof save.dex !== "object") return null;
      const global = regionKey === "all";
      const buildRegions = global
        ? Object.keys(regionRanges)
        : [resolveRegion(save, now, regionKey)];

      const withActions = !!(paths
        && typeof paths.prepare === "function"
        && typeof paths.allocate === "function"
        && typeof paths.finalize === "function");
      const familyBases = forms && forms.families && typeof forms.families.keys === "function"
        ? [...forms.families.keys()]
        : [];
      const withForms = withActions && !!forms
        && typeof forms.familyOf === "function"
        && typeof forms.owned === "function";

      // 形态的收集标记只影响统计和家族分组；collectible/candidate 都为 false 的只作信息展示。
      const formFlags = new Map();
      if (withForms) {
        const addFlags = (form) => {
          if (!form || !Number.isInteger(form.id) || formFlags.has(form.id)) return;
          if (typeof form.collectible !== "boolean" && typeof form.candidate !== "boolean") return;
          formFlags.set(form.id, {
            collectible: form.collectible === true,
            candidate: form.candidate === true,
          });
        };
        for (const form of Array.isArray(forms.list) ? forms.list : []) addFlags(form);
        for (const baseId of familyBases) {
          for (const form of forms.familyOf(baseId) || []) addFlags(form);
        }
      }
      const flagsOf = (form) => formFlags.get(form && form.id) || null;
      const isCountableForm = (form) => {
        const flags = flagsOf(form);
        return !flags || flags.collectible || flags.candidate;
      };
      const decorateForms = (formList) => {
        for (const form of formList || []) {
          const flags = flagsOf(form);
          if (!flags) continue;
          form.collectible = flags.collectible;
          form.candidate = flags.candidate;
        }
      };
      // 家族进度只算 countable 形态；存档不记录归属时计入 unknown，不假装未收集。
      const familyProgressOf = (baseId, save) => {
        if (!withForms || !Number.isInteger(baseId)) return null;
        let familyForms = [];
        try {
          familyForms = forms.familyOf(baseId) || [];
        } catch (error) {
          familyForms = [];
        }
        if (!familyForms.length && Array.isArray(forms.list)) {
          familyForms = forms.list.filter((form) => form && form.base === baseId);
        }
        let owned = 0;
        let total = 0;
        let unknown = 0;
        for (const form of familyForms) {
          if (!form || !Number.isInteger(form.id) || !isCountableForm(form)) continue;
          total += 1;
          let ownership = false;
          try {
            ownership = forms.owned(form.id, save);
          } catch (error) {
            ownership = "unknown";
          }
          if (ownership === true) owned += 1;
          else if (ownership === "unknown") unknown += 1;
        }
        return { owned, total, unknown };
      };

      let questByForm = new Map();
      if (withForms && quest && typeof quest.build === "function") {
        try {
          questByForm = questMap(quest.build(save, now, { weather: options.weather || null }));
        } catch (error) {
          questByForm = new Map();
        }
      }

      const ownedIds = planner && typeof planner.ownedIds === "function"
        ? planner.ownedIds(save)
        : new Set();

      let roamRows = [];
      if (roam && typeof roam.analyze === "function") {
        try {
          roamRows = roam.analyze(save, now)?.rows || [];
        } catch (error) {
          roamRows = [];
        }
      }

      let total = 0;
      let missingError = false;
      let plannerAvailable = true;
      const states = [];
      const preparedAll = [];

      // 第一遍：旧的 ways 与 dex-paths 的 prepare 一起收集，allocate 之后才能定稿。
      for (const region of buildRegions) {
        let plan = null;
        try {
          plan = planner.analyze(save, now, region, options.weatherQuery) || null;
        } catch (error) {
          plan = null;
        }
        plannerAvailable = plannerAvailable && !!plan;

        let missing = [];
        try {
          missing = acquisition.missing(save, region, now, options.weatherQuery || null) || [];
        } catch (error) {
          missing = [];
          missingError = true;
        }

        total += countPokemonInRange(regionRanges[region] || [1, 151]);
        const planRows = new Map();
        if (plan) {
          for (const row of [...(plan.ready || []), ...(plan.blocked || [])]) planRows.set(row.targetId, row);
        }
        const readyTargets = new Set((plan?.ready || []).map((row) => row.targetId));
        const regionRoamRows = roamRows.filter((row) => row.region === region);
        const roamById = new Map(regionRoamRows.map((row) => [row.id, row]));
        const ctx = {
          save,
          now,
          region,
          planRows,
          readyTargets,
          ownedIds,
          roamById,
          weather: options.weather || null,
          weatherQuery: options.weatherQuery || null,
          questByForm,
          jumpFor: (source) => jumpForSource(source, save),
        };

        const rows = [];
        const preparedById = new Map();
        const missingIds = new Set();
        for (const row of missing) {
          missingIds.add(row.id);
          rows.push({ id: row.id, entry: buildEntry(row, ctx) });
          if (!withActions) continue;
          let prepared = null;
          try {
            prepared = paths.prepare(row.id, ctx);
          } catch (error) {
            prepared = null;
          }
          if (prepared) {
            preparedById.set(row.id, prepared);
            preparedAll.push(prepared);
          }
        }
        if (withForms) {
          for (const baseId of familyBases) {
            if (!Number.isInteger(baseId) || !regionHasId(region, baseId)) continue;
            if (preparedById.has(baseId)) continue;
            let prepared = null;
            try {
              prepared = paths.prepare(baseId, ctx);
            } catch (error) {
              prepared = null;
            }
            if (prepared) {
              preparedById.set(baseId, prepared);
              preparedAll.push(prepared);
            }
          }
        }
        states.push({ region, rows, preparedById, missingIds });
      }

      const blocked = withActions ? paths.allocate(preparedAll, itemCapacities(save)) : new Set();

      const entries = [];
      let actionCounts = null;
      if (withActions) {
        actionCounts = {};
        for (const group of ACTION_GROUPS) actionCounts[group] = 0;
      }
      const countedForms = new Set();
      const countGroup = (group) => {
        if (!actionCounts) return;
        actionCounts[GROUP_ORDER[group] == null ? "unknown" : group] += 1;
      };
      const countForm = (form) => {
        if (!form || !isCountableForm(form)) return;
        if (Number.isInteger(form.id)) {
          if (countedForms.has(form.id)) return;
          countedForms.add(form.id);
        }
        countGroup(form.group);
      };

      // 第二遍：每个 prepared 只 finalize 一次，再写回条目与家族行。
      for (const state of states) {
        const finalized = new Map();
        if (withActions) {
          for (const [id, prepared] of state.preparedById) {
            const action = paths.finalize(prepared, blocked);
            decorateForms(action.forms);
            finalized.set(id, action);
          }
        }

        for (const { id, entry } of state.rows) {
          entry.key = `species:${id}`;
          entry.kind = "species";
          entry.action = null;
          entries.push(entry);
          if (!withActions) continue;
          const action = finalized.get(id) || null;
          if (!action) continue;

          const countable = (action.forms || []).filter(isCountableForm);
          const best = bestOf([action, ...countable]);
          if (best && countable.length > 0) {
            action.status = best.status;
            action.group = best.group;
            action.next = best.next ?? null;
            action.pending = best.group === "pending";
            if (best.unknownReason) action.unknownReason = best.unknownReason;
          }
          // 家族最佳形态可能改写分组，计数必须放在改写之后，摘要 chip 才和渲染分组一致。
          countGroup(action.group);
          entry.action = action;
          entry.family = action.forms || [];
          entry.familyProgress = (action.forms || []).length
            ? familyProgressOf(id, save)
            : null;
          for (const form of action.forms || []) countForm(form);
          entry.search = appendActionSearch(entry.search, action);
        }

        if (!withForms) continue;
        for (const baseId of familyBases) {
          if (!Number.isInteger(baseId) || !regionHasId(state.region, baseId)) continue;
          const speciesEntry = state.missingIds.has(baseId);
          const registered = !!(save.dex && save.dex[baseId]);
          if (speciesEntry && !registered) continue;

          const action = finalized.get(baseId);
          if (!action || !(action.forms || []).length) continue;
          // 基础物种已登记：家族行只看 countable 形态，不拿基础物种的来源当下一步。
          const best = bestOf((action.forms || []).filter(isCountableForm));

          const formAction = {
            status: best ? best.status : "unknown",
            group: best ? best.group : "unknown",
            next: best ? (best.next ?? null) : null,
            paths: [],
            forms: action.forms,
          };
          if (best && best.group === "pending") formAction.pending = true;
          if (best && best.unknownReason) formAction.unknownReason = best.unknownReason;
          if (!formAction.unknownReason && action.unknownReason) {
            formAction.unknownReason = action.unknownReason;
          }

          const name = pokemon[baseId]?.name || `#${baseId}`;
          const number = String(baseId).padStart(3, "0");
          const entry = {
            id: baseId,
            kind: "family",
            key: `family:${baseId}`,
            name,
            number,
            status: legacyStatusOf(formAction.group),
            usedOnly: formAction.group === "used",
            unknownReason: formAction.group === "used" ? "used"
              : formAction.group === "unknown" ? (formAction.unknownReason || "no-source") : null,
            primary: null,
            ways: [],
            extra: 0,
            action: formAction,
            family: action.forms,
            familyProgress: familyProgressOf(baseId, save),
            search: "",
          };
          entry.search = appendActionSearch([number, baseId, name].filter(Boolean).join(" "), formAction);
          entries.push(entry);
          for (const form of action.forms) countForm(form);
        }
      }

      entries.sort(compareEntries);
      const counts = { ready: 0, blocked: 0, unknown: 0 };
      for (const entry of entries) counts[entry.status] += 1;
      const speciesCount = states.reduce((sum, state) => sum + state.rows.length, 0);

      let formProgress = null;
      if (withForms && Array.isArray(forms.list) && typeof forms.owned === "function") {
        let owned = 0;
        let formTotal = 0;
        for (const form of forms.list) {
          // 分母只算可收集形态；candidate（未知图腾字母、季形态）展示但不计入分母。
          if (!form || form.collectible !== true || !Number.isInteger(form.base)) continue;
          if (!buildRegions.some((region) => regionHasId(region, form.base))) continue;
          formTotal += 1;
          if (forms.owned(form.id, save) === true) owned += 1;
        }
        formProgress = { owned, total: formTotal };
      }

      return {
        global,
        regionKey: global ? "all" : buildRegions[0],
        regionName: global ? "全地图" : regionNameOf(buildRegions[0]),
        total,
        registered: Math.max(0, total - speciesCount),
        missingCount: speciesCount,
        counts,
        actionCounts,
        formProgress,
        plannerAvailable,
        missingError,
        now: nowInfo(now),
        entries,
        routes: buildRoutes(entries),
      };
    }

    function matches(entry, query, status) {
      if (!entry) return false;
      if (status && status !== "all" && entry.status !== status) return false;
      const q = String(query ?? "").trim().replace(/^#/, "");
      return !q || String(entry.search || "").includes(q);
    }

    function jumpRefusal(state = {}) {
      if (state.jumping) return "jumping";
      if (state.roamRunning || state.roamRestarting) return "roam";
      if (!Number.isInteger(state.chapter) || state.chapter < 0) return "chapter";
      return null;
    }

    return { build, matches, jumpRefusal };
  }

  return { create };
});
