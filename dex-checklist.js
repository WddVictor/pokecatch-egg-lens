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

  function create({ data, regions, planner, acquisition, roam } = {}) {
    const pokemon = (data && data.pokemon) || {};
    const regionRanges = regions || {};
    const story = (plannerModule && plannerModule.STORY) || {};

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

    function compareEntries(a, b) {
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

    function build(save, now = Date.now(), regionKey) {
      if (!save || !save.dex || typeof save.dex !== "object") return null;
      const global = regionKey === "all";
      const buildRegions = global
        ? Object.keys(regionRanges)
        : [resolveRegion(save, now, regionKey)];

      let roamRows = [];
      if (roam && typeof roam.analyze === "function") {
        try {
          roamRows = roam.analyze(save, now)?.rows || [];
        } catch (error) {
          roamRows = [];
        }
      }

      const entries = [];
      let total = 0;
      let missingError = false;
      let plannerAvailable = true;

      for (const region of buildRegions) {
        let plan = null;
        try {
          plan = planner.analyze(save, now, region) || null;
        } catch (error) {
          plan = null;
        }
        plannerAvailable = plannerAvailable && !!plan;

        let missing = [];
        try {
          missing = acquisition.missing(save, region, now) || [];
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
        const ctx = { save, region, planRows, readyTargets, roamById };
        for (const row of missing) entries.push(buildEntry(row, ctx));
      }

      entries.sort(compareEntries);
      const counts = { ready: 0, blocked: 0, unknown: 0 };
      for (const entry of entries) counts[entry.status] += 1;

      return {
        global,
        regionKey: global ? "all" : buildRegions[0],
        regionName: global ? "全地图" : regionNameOf(buildRegions[0]),
        total,
        registered: Math.max(0, total - entries.length),
        missingCount: entries.length,
        counts,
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
