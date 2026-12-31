(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggComponents = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const fallbackRoot = typeof globalThis !== "undefined" ? globalThis : {};
  const DEFAULT_ASSET_BASE = "https://pokecatch-online.app";
  const PENDING_MAX = 4;
  const EGG_GOAL = 240 * 60 * 1000;
  const TYPE_NAMES = {
    normal: "普通", fire: "火", water: "水", grass: "草", electric: "电", ice: "冰",
    fighting: "格斗", poison: "毒", ground: "地面", flying: "飞行", psychic: "超能",
    bug: "虫", rock: "岩石", ghost: "幽灵", dragon: "龙", dark: "恶", steel: "钢", fairy: "妖精",
  };
  const LEGEND_RANKS = ["I", "II", "III", "IV", "V"];
  const TOWER_TIERS = Object.entries({
    common: "常见", uncommon: "少见", rare: "稀有", legendary: "传说", unique: "独一无二", mega: "至尊",
  });
  const allTowerTiers = TOWER_TIERS.map(([key]) => key);
  const selectedTowerTiers = tiers => tiers?.length ? tiers : allTowerTiers;
  function towerTiersMatch(selection, tiers) {
    const applied = selectedTowerTiers(tiers);
    return selection.length === applied.length && selection.every(tier => applied.includes(tier));
  }
  const HUNT_NODE_ICONS = {
    wild: '<circle cx="12" cy="12" r="8"/><path d="M4 12h6m4 0h6"/><circle cx="12" cy="12" r="2"/>',
    trainer: '<path d="m4 4 16 16M4 4v5m0-5h5m11 0L4 20m16-16v5m0-5h-5M3 17l4 4m10-4 4 4"/>',
    gym: '<path d="M4 20h16M5 9h14l-7-5-7 5Zm2 0v11m5-11v11m5-11v11"/>',
    item: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm-8 4.5 8 4.5 8-4.5M12 12v9"/>',
    heal: '<path d="M12 5v14M5 12h14"/>',
    npcTrade: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
    gift: '<path d="M4 10h16v4H4zM6 14v6h12v-6m-6-4v10m0-10C5 9 7 3 10 6l2 4c7-1 5-7 2-4l-2 4Z"/>',
    riddle: '<path d="M9 8a3 3 0 1 1 5 2c-1.4 1.1-2 1.7-2 4m0 4h.01"/>',
    static: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
    event: '<path d="m12 3 2.4 6 6.6.5-5 4.3 1.6 6.4-5.6-3.5-5.6 3.5L8 13.8 3 9.5 9.6 9 12 3Z"/>',
    way: '<path d="M4 19v-7a8 8 0 0 1 16 0v7M9 19v-7a3 3 0 0 1 6 0v7"/>',
  };
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));

  const pct = (rate) => {
    if (rate == null || !Number.isFinite(+rate)) return "—";
    return `${(+rate * 100).toFixed(+rate < 0.01 ? 3 : 2)}%`;
  };

  const trimPct = (rate) => pct(rate).replace(/\.?0+%$/, "%");

  // A UID identifies a box member. A species-only target (e.g. an opponent)
  // always opens the game's Pokédex, even if the player owns a copy.
  function pokemonButton({ id, uid }, body, className = "", hint = "") {
    if (!Number.isSafeInteger(id) || id <= 0) return body;
    const title = [uid ? "在游戏中查看个体详情" : "在游戏中查看图鉴", hint].filter(Boolean).join(" · ");
    return `<button type="button" data-mon-detail="${id}"`
      + (uid ? ` data-uid="${esc(uid)}"` : "")
      + (className ? ` class="${esc(className)}"` : "")
      + ` title="${esc(title)}" aria-haspopup="dialog">${body}</button>`;
  }

  function assetScope() {
    if (typeof self !== "undefined" && self) return self;
    return fallbackRoot;
  }

  function assetUrl(kind, id) {
    const raw = assetScope().__eggLensAssetBase;
    const base = String(raw || DEFAULT_ASSET_BASE).replace(/\/+$/, "");
    switch (kind) {
      case "egg":
        return `${base}/assets/items/mystery-egg.png`;
      case "mon":
        return `${base}/assets/pokemon/art/still/${encodeURIComponent(id)}.png`;
      case "shiny":
        return `${base}/assets/pokemon/art/shiny/still/${encodeURIComponent(id)}.png`;
      case "berry":
        return `${base}/assets/items/belue-berry.png`;
      case "item":
        return `${base}/assets/items/${encodeURIComponent(id)}.png`;
      default:
        return "";
    }
  }

  function huntNodeArt(node, name) {
    if (node.speciesId != null) {
      return `<img class="hunt-node-art" src="${esc(assetUrl("mon", node.speciesId))}" alt="${name}" loading="lazy" decoding="async">`;
    }
    const shape = Object.hasOwn(HUNT_NODE_ICONS, node.type)
      ? HUNT_NODE_ICONS[node.type]
      : '<path d="M6 21V4m0 1c4-3 8 3 13 0v9c-5 3-9-3-13 0"/>';
    return `<svg class="hunt-node-art" viewBox="0 0 24 24" focusable="false">${shape}</svg>`;
  }

  function huntNodeRows(nodes) {
    const rows = [];
    for (let start = 0; start < nodes.length; start += 3) {
      const buttons = [];
      const details = [];
      for (const [column, node] of nodes.slice(start, start + 3).entries()) {
        const id = `hunt-node-detail-${start + column}`;
        const name = esc(node.main || "—");
        const step = esc(node.step);
        const position = node.past ? "已过" : node.tag === "current" ? "当前" : node.tag === "next" ? "下一只" : "";
        const status = [position, node.estimated ? "估算" : "", node.shiny ? "闪光" : "", node.statusText].filter(Boolean).join(" · ");
        const lines = [status, node.sub, ...(Array.isArray(node.detail) ? node.detail : [])].filter(Boolean);
        if (node.place && !lines.some((line) => line.startsWith("地点："))) lines.push(`地点：${node.place}`);

        buttons.push(`<button class="hunt-node-cell" type="button" data-type="${esc(node.type || "unknown")}"`
          + ` data-key="${esc(node.key ?? node.index ?? start + column)}"`
          + (node.estimated ? ' data-estimated="true"' : "")
          + (node.shiny ? ' data-shiny="true"' : "")
          + (node.status ? ` data-status="${esc(node.status)}"` : "")
          + (node.past ? ' data-past="true"' : "")
          + (position === "当前" ? ' data-current="true" aria-current="step"' : position === "下一只" ? ' data-next="true"' : "")
          + (status ? ` aria-description="${esc(status)}"` : "")
          + ` aria-controls="${id}" aria-expanded="false">`
          + `<span class="hunt-node-icon" aria-hidden="true">${huntNodeArt(node, name)}</span>`
          + `<span class="hunt-node-label"><span class="hunt-node-step">${step}</span> <b class="hunt-node-main">${name}`
          + (node.estimated ? '<span class="hunt-node-est" aria-hidden="true">*</span>' : "")
          + `</b></span>`
          + `</button>`);

        details.push(`<div class="hunt-node-detail" id="${id}" hidden>`
          + `<b>${step} ${pokemonButton({ id: node.speciesId }, name)}</b>`
          + (lines.length ? lines.map((line) => `<span>${esc(line)}</span>`).join("") : "<span>暂无详情</span>")
          + `</div>`);
      }
      rows.push(`<div class="hunt-node-row">${buttons.join("")}${details.join("")}</div>`);
    }
    return rows.join("");
  }

  function parentOf(row) {
    const variants = [row.effective, row.natural, row.berry].filter(Boolean);
    let mon = null;
    for (const variant of variants) {
      if (variant.parent && variant.parent.mon) {
        mon = variant.parent.mon;
        break;
      }
    }
    const name = row.parentName
      || (row.effective && row.effective.parentName)
      || (row.natural && row.natural.parentName)
      || "";
    return { name, shiny: !!(mon && mon.shiny), id: mon ? mon.id : null };
  }

  function create(viewOverride) {
    const view = viewOverride
      || assetScope().PokecatchEggView
      || fallbackRoot.PokecatchEggView;
    if (!view) throw new Error("PokecatchEggComponents.create requires view-model.js");

    const clockOf = (ms) => (ms == null || !Number.isFinite(+ms) ? "—" : view.formatClock(+ms));
    const weekdayOf = (ms) =>
      (ms == null || !Number.isFinite(+ms) ? "—" : view.formatWeekdayTime(+ms));
    function eggCell(row) {
      const cls = view.classify(row);
      const colorClass = cls.color ? ` g-${cls.color}` : "";
      const berry = cls.needsFeed || cls.appliedByPending
        ? `<img class="berry" src="${esc(assetUrl("berry"))}" alt="靛莓果">`
        : "";
      const chk = cls.appliedByPending ? `<span class="chk">✓</span>` : "";
      return `<button class="cell${colorClass}" type="button" data-k="${esc(row.k)}">`
        + `<span class="eggwrap">${berry}<img class="egg" src="${esc(assetUrl("egg"))}" alt="">${chk}</span>`
        + `<img class="mon" src="${esc(assetUrl("mon", row.speciesId))}" alt="${esc(row.speciesName)}">`
        + `<span class="when">${esc(weekdayOf(row.layAt))}</span>`
        + `</button>`;
    }

    function tooltip(row) {
      const cls = view.classify(row);
      const shiny = cls.color !== null;
      const parent = parentOf(row);
      const naturalRate = row.rateNatural != null
        ? row.rateNatural
        : (row.natural && row.natural.rate);
      const berryRate = row.rateBerry != null
        ? row.rateBerry
        : (row.berry && row.berry.rate);
      const dex = row.speciesId == null ? "" : String(row.speciesId).padStart(3, "0");
      const dexLine = dex ? `#${esc(dex)}${shiny ? " · 闪光" : ""}` : (shiny ? "闪光" : "");
      const pillText = cls.appliedByPending ? (row.appliedByAuto ? "自动喂果" : "已生效") : (cls.needsFeed ? "喂果闪" : "");
      const parentMini = parent.id == null
        ? ""
        : `<img class="mini" src="${esc(assetUrl(parent.shiny ? "shiny" : "mon", parent.id))}" alt="">`;

      const feedNeeded = cls.needsFeed;
      let windowStart = row.windowStart;
      let windowEnd = row.windowEnd;
      if (windowEnd == null) windowEnd = row.layAt;
      if (windowStart == null && row.layAt != null) {
        // 窗口已经过去的蛋不再提示，起点不早于现在。
        windowStart = Math.max(Date.now(), row.layAt - EGG_GOAL);
      }
      const feedWindow = feedNeeded && windowStart != null && windowEnd != null
        ? `<div class="tip-feed"><img class="feed-berry" src="${esc(assetUrl("berry"))}" alt="">`
          + `${esc(clockOf(windowStart))}–${esc(clockOf(windowEnd))} 喂 ${esc(row.berryNeeded || 1)} 个靛莓果</div>`
        : (cls.appliedByPending
          ? `<div class="tip-feed">${row.appliedByAuto ? "预计由自动喂果覆盖" : "已由待用果覆盖，无需再喂"}</div>`
          : "");

      const k = row.k == null ? "—" : row.k;
      return `<div class="tip">`
        + `<div class="tip-h">`
        + pokemonButton({ id: row.speciesId }, `<img class="tip-mon" src="${esc(assetUrl(shiny ? "shiny" : "mon", row.speciesId))}" alt="${esc(row.speciesName)}">`)
        + `<div class="tip-name"><b>${pokemonButton({ id: row.speciesId }, esc(row.speciesName))}</b>${dexLine ? `<em>${dexLine}</em>` : ""}</div>`
        + `${pillText ? `<span class="pill gold">${pillText}</span>` : ""}`
        + `</div>`
        + `<div class="tip-when">${esc(weekdayOf(row.hatchAt))} 孵化</div>`
        + `<div class="tip-row"><span>亲本</span><b>${pokemonButton(parent, parentMini + esc(parent.name || "—")
          + (parent.shiny ? "（闪光）" : "（普通）"))}</b></div>`
        + `<div class="tip-row"><span>概率</span><b>自然 ${esc(pct(naturalRate))} · 喂果 ${esc(pct(berryRate))}</b></div>`
        + feedWindow
        + `<div class="tip-foot">第 ${esc(k)} 颗 · 点击钉住</div>`
        + `</div>`;
    }

    function laidStrip(eggs, now = Date.now(), capacity = PENDING_MAX) {
      const list = (Array.isArray(eggs) ? eggs : []).slice(0, capacity);
      const chips = list.map((egg, index) => {
        const remain = egg.remainingMs != null
          ? egg.remainingMs
          : (egg.hatchAt != null ? +egg.hatchAt - now : null);
        return `<button class="laid-chip" type="button" data-laid="${esc(index)}">`
          + `<img class="laid-egg" src="${esc(assetUrl("egg"))}" alt="">`
          + (egg.speciesId != null ? `<img class="laid-mon" src="${esc(assetUrl(egg.shiny ? "shiny" : "mon", egg.speciesId))}" alt="${esc(egg.speciesName)}">` : `<span class="laid-name">${esc(egg.speciesName)}</span>`)
          + (egg.two ? `<span>双蛋</span>` : "")
          + `<span class="laid-remain">${esc(view.formatRemain(remain))}</span>`
          + `</button>`;
      }).join("");
      const empty = '<span class="laid-empty">空槽</span>'.repeat(Math.max(0, capacity - list.length));
      return `<div class="laid"><span class="laid-title">蛋槽 <b>${list.length}/${capacity}</b></span>`
        + `<div class="laid-list">${chips}${empty}</div></div>`;
    }

    function legend(analysis) {
      const berry = esc(assetUrl("berry"));
      const multiplier = analysis?.dittoMultiplier || 1;
      const rate = value => `${(value * multiplier * 100).toFixed(2)}%`;
      const shinyBerryRate = rate(1 / 8).replace(/\.?0+%$/, "%");
      return `<div class="legend">`
        + `<span><i class="red"></i>普通亲本出闪 <b>${rate(1 / 512)}</b> · 喂果 <b>${rate(1 / 256)}</b></span>`
        + `<span><i class="gold"></i>闪光亲本出闪 <b>${rate(1 / 16)}</b> · 喂果 <b>${shinyBerryRate}</b></span>`
        + `<span><img class="bleg" src="${berry}" alt="">需喂 1 个靛莓果</span>`
        + `<span><span class="bleg-wrap"><img class="bleg" src="${berry}" alt=""><i class="chk">✓</i></span>已生效</span>`
        + `</div>`;
    }

    const ACTION_GROUPS = ["direct", "chain", "conditional", "blocked", "unknown", "pending", "used"];
    const ACTION_GROUP_LABELS = {
      direct: "现在就能拿",
      chain: "先抓再进化",
      conditional: "等条件",
      blocked: "等条件",
      unknown: "未收录",
      pending: "待确认",
      used: "机会已用",
    };
    const ACTION_STATUS_LABELS = {
      "direct-ready": "现在就能拿",
      "chain-ready": "先抓再进化",
      conditional: "等条件",
      blocked: "等条件",
      unknown: "未收录",
      pending: "待确认",
      used: "机会已用",
    };
    const ACTION_GROUP_TITLES = {
      direct: "现在就能拿",
      chain: "先抓再进化",
      conditional: "等条件",
      blocked: "等条件",
      unknown: "未收录",
      pending: "待确认",
      used: "机会已用",
    };
    // 条件与阻塞合并成一个「等条件」章节，行内仍保留各自的 data-status。
    const ACTION_SECTIONS = [
      { key: "direct", groups: ["direct"] },
      { key: "chain", groups: ["chain"] },
      { key: "waiting", groups: ["conditional", "blocked"] },
      { key: "unknown", groups: ["unknown"] },
      { key: "pending", groups: ["pending"] },
      { key: "used", groups: ["used"] },
    ];

    const actionLabelOf = (action) =>
      ACTION_STATUS_LABELS[action && action.status]
      || ACTION_GROUP_LABELS[action && action.group]
      || "未收录";

    const dexJumpButton = (way) => {
      if (!way) return "";
      if (way.jump) {
        const label = [way.regionName, way.chapterName].filter(Boolean).join(" · ");
        return `<button class="dex-jump" type="button" data-dex-jump data-region="${esc(way.jump.regionKey)}"`
          + ` data-ch="${esc(way.jump.chapter)}" data-label="${esc(label)}"`
          + ` title="地图：${esc(label)}">地图 ›</button>`;
      }
      if (way.jumpBlocked) {
        return `<button class="dex-jump" type="button" disabled title="${esc(way.jumpBlocked)}">地图</button>`;
      }
      return "";
    };

    const actionPathSteps = (steps) => {
      const list = Array.isArray(steps) ? steps : [];
      return list.map((step) =>
        `<span class="dex-path-step" data-status="${esc(step && step.status)}">`
        + `${esc(step && step.label)}</span>`).join(" → ");
    };

    // 条件 chip：等待/未知/已满足都用 data-state 区分，文案全部转义。
    const actionChips = (chips) => {
      const list = Array.isArray(chips) ? chips : [];
      if (!list.length) return "";
      return `<span class="dex-chips">`
        + list.map((chip) =>
          `<span class="dex-chip-tag" data-kind="${esc(chip && chip.kind)}"`
          + ` data-state="${esc(chip && chip.state)}">${esc(chip && chip.label)}</span>`).join("")
        + `</span>`;
    };

    // 展开后的每条路径逐步列出条件和说明，避免只显示动作标签。
    const actionStepNotes = (steps) => {
      const notes = (Array.isArray(steps) ? steps : []).map((step) => {
        const chips = actionChips(step && step.chips);
        const detail = step && step.detail
          ? `<span class="dex-step-detail">${esc(step.detail)}</span>` : "";
        if (!chips && !detail) return "";
        return `<li class="dex-step-note">`
          + `<span class="dex-step-label">${esc(step && step.label)}</span>`
          + chips + detail + `</li>`;
      }).filter(Boolean);
      if (!notes.length) return "";
      return `<ul class="dex-step-notes">${notes.join("")}</ul>`;
    };

    const actionWayItem = (way) => {
      const path = way && way.path;
      return `<li class="dex-way" data-status="${esc(path && path.status)}">`
        + (way && way.prefix ? `<span class="dex-way-form">${esc(way.prefix)}</span>` : "")
        + (path
          ? `<span class="dex-way-path">${actionPathSteps(path.steps)}</span>`
            + actionStepNotes(path.steps)
          : `<span class="dex-way-detail">${esc(way && way.detail)}</span>`)
        + (path && path.alternative ? `<span class="dex-alternative">备选</span>` : "")
        + `</li>`;
    };

    function dexActions(model) {
      if (!model) return `<p class="dex-empty">没有找到可读取的本地存档</p>`;
      const count = (value) => (value == null ? 0 : value);
      const actionCounts = model.actionCounts || {};
      const entries = Array.isArray(model.entries) ? model.entries : [];
      const allCount = Object.values(actionCounts)
        .reduce((sum, value) => sum + (Number.isFinite(+value) ? +value : 0), 0);
      const filterOption = (key, label, value) =>
        `<option value="${key}">${label} ${esc(count(value))}</option>`;
      const modeTab = (key, label, pressed) =>
        `<button class="dex-mode" type="button" data-dex-view="${key}"`
        + ` aria-pressed="${pressed ? "true" : "false"}">${label}</button>`;
      const formEntryCount = entries.filter((entry) =>
        entry.kind === "family" || (Array.isArray(entry.action && entry.action.forms)
          && entry.action.forms.length > 0)).length;
      const summary = `<div class="dex-summary">`
        + `<div class="dex-summary-top"><span class="dex-region">${esc(model.regionName)}图鉴</span>`
        + `<span class="dex-progress-num"><b>${esc(count(model.registered))}</b>`
        + ` / ${esc(count(model.total))}</span></div>`
        + `<progress class="dex-progress" value="${esc(count(model.registered))}"`
        + ` max="${esc(count(model.total))}"></progress>`
        + `<div class="dex-now">${esc(model.now ? model.now.label : "")}</div>`
        + (model.formProgress
          ? `<div class="dex-form-progress">形态 ${esc(count(model.formProgress.owned))}`
            + `/${esc(count(model.formProgress.total))}</div>`
          : "")
        + `<div class="dex-toolbar"><div class="dex-modes" role="group" aria-label="图鉴视图">`
        + modeTab("action", "行动", true)
        + modeTab("route", "路线", false)
        + `</div><select class="dex-status-select" aria-label="获取状态">`
        + filterOption("all", "全部", allCount)
        + filterOption("direct", "现在就能拿", actionCounts.direct)
        + filterOption("chain", "先抓再进化", actionCounts.chain)
        + filterOption("waiting", "等条件", count(actionCounts.conditional) + count(actionCounts.blocked))
        + filterOption("unknown", "未收录", actionCounts.unknown)
        + filterOption("pending", "待确认", actionCounts.pending)
        + filterOption("used", "机会已用", actionCounts.used)
        + `</select><label class="dex-forms-filter"><input type="checkbox" data-dex-filter-forms>只看形态 ${formEntryCount}</label></div></div>`;

      const formWays = (form) => (Array.isArray(form.paths) ? form.paths : [])
        .map((path) => actionWayItem({ path })).join("");

      const formChip = (form) => {
        const infoOnly = form.collectible === false && form.candidate === false;
        const pending = form.group === "pending" || form.owned === "unknown";
        const status = pending ? "pending" : (form.group || "unknown");
        const label = form.label || `#${form.id}`;
        return `<button class="dex-form-chip${infoOnly ? " dex-muted" : ""}" type="button"`
          + ` data-dex-form="${esc(form.id)}" data-status="${esc(status)}"`
          + ` aria-expanded="false">`
          + `<span class="dex-form-label">${esc(label)}</span>`
          + `<span class="dex-form-status">${esc(actionLabelOf(pending ? { status: "pending" } : form))}</span>`
          + `</button>`
          + `<ul class="dex-form-ways" data-dex-form-ways="${esc(form.id)}" hidden>`
          + (form.detail ? `<li class="dex-form-detail">${esc(form.detail)}</li>` : "")
          + formWays(form)
          + `</ul>`;
      };

      const formsBlock = (forms, isUnown) => {
        if (!forms.length) return "";
        if (isUnown) {
          return `<div class="dex-letter-grid">`
            + forms.map((form) => {
              const label = form.label || "";
              const letter = form.letter || String(label).split(" ").pop() || "";
              const unknown = form.owned === "unknown";
              // 字母格只展示状态，没有点击行为，用非交互元素避免看起来可点。
              return `<span class="dex-letter${unknown ? " dex-muted" : ""}"`
                + ` data-dex-letter="${esc(form.id)}"`
                + ` data-status="${esc(form.group || "unknown")}"`
                + ` role="img" aria-label="${esc(unknown ? `${label} 待确认` : label)}"`
                + ` title="${esc(unknown ? "存档未记录该字母" : label)}">`
                + `${esc(unknown ? "?" : letter)}</span>`;
            }).join("")
            + `</div>`;
        }
        return `<div class="dex-forms">${forms.map(formChip).join("")}</div>`;
      };

      const actionRow = (entry) => {
        const action = entry.action || {};
        const group = ACTION_GROUPS.includes(action.group) ? action.group : "unknown";
        const paths = Array.isArray(action.paths) ? action.paths : [];
        const forms = Array.isArray(action.forms) ? action.forms : [];
        const key = entry.key || `${entry.kind === "family" ? "family" : "species"}:${entry.id}`;
        const isUnown = forms.length > 0 && forms.every((form) =>
          Number.isInteger(form.id) && form.id >= 20101 && form.id <= 20128);
        const next = action.next || null;
        const formsUnknown = forms.length > 0 && forms.every((form) => form && form.owned === "unknown");
        const pending = group === "pending" || action.pending === true
          || (group === "unknown" && formsUnknown);
        const noNext = pending ? "存档缺少形态记录" : action.unknownReason === "legendary" ? "本地未收录获取方式" : "";
        const hasForms = entry.kind === "family" || forms.length > 0;
        const progress = entry.familyProgress || null;
        const badge = forms.length && progress && progress.total > 0
          ? `<span class="dex-family-badge">${isUnown ? "字母" : "形态"}`
            + ` ${esc(progress.unknown > 0 ? "?" : progress.owned)}`
            + `/${esc(isUnown ? 28 : progress.total)}</span>`
          : "";

        const ways = paths.map((path) => ({ path }));
        if (isUnown) {
          for (const form of forms) {
            if (Array.isArray(form.paths) && form.paths.length) {
              for (const path of form.paths) ways.push({ path, prefix: form.label });
            } else if (form.detail) {
              ways.push({ prefix: form.label, detail: form.detail });
            }
          }
        }
        const nextExtra = next && ((Array.isArray(next.chips) && next.chips.length) || next.detail)
          ? `<div class="dex-next-extra">${actionChips(next.chips)}`
            + (next.detail ? `<span class="dex-next-detail">${esc(next.detail)}</span>` : "")
            + `</div>`
          : "";
        // 推荐的下一步可能是孵蛋/进化（没有地图），仍用可跳转的来源给地图入口。
        const jumpSource = [next, entry.primary]
          .find((way) => way && way.jump)
          || [next, entry.primary].find((way) => way && way.jumpBlocked)
          || null;
        const hunt = next?.sourceKind === "wild" && Number.isInteger(next.huntId)
          ? `<button type="button" class="dex-jump" data-dex-hunt="${next.huntId}" title="设置巡猎目标，查看当前章节节点">巡猎${esc(next.huntName)}</button>` : "";
        const detailBody = nextExtra + hunt + formsBlock(forms, isUnown)
          + (ways.length ? `<ul class="dex-ways">${ways.map(actionWayItem).join("")}</ul>` : "");
        const toggle = detailBody
          ? `<button class="dex-more" type="button" data-dex-toggle="${esc(key)}" aria-expanded="false">详情</button>`
          : "";
        return `<div class="dex-action" data-dex-action="${esc(key)}"`
          + ` data-status="${esc(group)}" data-forms="${hasForms ? "1" : "0"}"`
          + ` data-search="${esc(entry.search || "")}">`
          + pokemonButton({ id: entry.id }, `<img class="dex-art" src="${esc(assetUrl("mon", entry.id))}" alt="${esc(entry.name)}" loading="lazy" decoding="async">`)
          + `<div class="dex-action-main">`
          + `<div class="dex-action-head"><span class="dex-no">#${esc(entry.number)}</span>`
          + `<b class="dex-name">${pokemonButton({ id: entry.id }, esc(entry.name))}</b>${badge}`
          + `<span class="dex-pill" data-status="${esc(pending ? "pending" : group)}">`
          + `${esc(pending ? "待确认" : (group === "direct" ? "可获取" : group === "chain" ? "进化" : actionLabelOf(action)))}</span></div>`
          + `<div class="dex-next"><span class="dex-next-label">${esc(next?.label || noNext)}</span>`
          + `<span class="dex-row-actions">${toggle}${dexJumpButton(jumpSource)}</span></div>`
          + (detailBody ? `<div class="dex-entry-details" data-dex-ways="${esc(key)}" hidden>${detailBody}</div>` : "")
          + `</div></div>`;
      };

      const groups = ACTION_SECTIONS.map((section) => {
        const rows = entries.filter((entry) => {
          const value = entry.action && ACTION_GROUPS.includes(entry.action.group)
            ? entry.action.group
            : "unknown";
          return section.groups.includes(value);
        });
        if (!rows.length) return "";
        return `<section class="dex-group" data-dex-group="${section.key}">`
          + `<h3 class="dex-group-title">${ACTION_GROUP_TITLES[section.groups[0]]}`
          + ` <span>${rows.length}</span></h3>`
          + `${rows.map(actionRow).join("")}</section>`;
      }).join("");

      return summary
        + groups
        + (entries.length ? "" : `<p class="dex-empty">没有需要收集的宝可梦</p>`)
        + `<p class="dex-no-matches dex-empty" hidden>没有符合搜索的宝可梦</p>`;
    }

    function dexChecklist(model) {
      if (!model) return `<p class="dex-empty">没有找到可读取的本地存档</p>`;
      const count = (value) => (value == null ? 0 : value);
      const routes = Array.isArray(model.routes) ? model.routes : [];
      const modeTab = (key, label, pressed) =>
        `<button class="dex-mode" type="button" data-dex-view="${key}"`
        + ` aria-pressed="${pressed ? "true" : "false"}">${label}</button>`;
      const summary = `<div class="dex-summary">`
        + `<div class="dex-summary-top"><span class="dex-region">${esc(model.regionName)}图鉴</span>`
        + `<span class="dex-progress-num"><b>${esc(count(model.registered))}</b>`
        + ` / ${esc(count(model.total))}</span></div>`
        + `<progress class="dex-progress" value="${esc(count(model.registered))}"`
        + ` max="${esc(count(model.total))}"></progress>`
        + `<div class="dex-now">${esc(model.now ? model.now.label : "")}</div>`
        + (model.formProgress
          ? `<div class="dex-form-progress">形态 ${esc(count(model.formProgress.owned))}`
            + `/${esc(count(model.formProgress.total))}</div>`
          : "")
        + `<div class="dex-modes" role="group" aria-label="图鉴视图">`
        + modeTab("action", "行动", false)
        + modeTab("route", "路线", true)
        + `</div></div>`
        + `<p class="dex-note">仅列直接来源</p>`;

      const routeRow = (row) =>
        `<li class="dex-route-row" data-status="${esc(row.status)}" data-search="${esc(row.search)}">`
        + pokemonButton({ id: row.id }, `<img class="dex-route-art" src="${esc(assetUrl("mon", row.id))}" alt="${esc(row.name)}" loading="lazy" decoding="async">`)
        + `<span class="dex-no">#${esc(row.number)}</span>`
        + `<b class="dex-route-name">${pokemonButton({ id: row.id }, esc(row.name))}</b>`
        + `<span class="dex-pill" data-status="${esc(row.status)}">${esc(row.statusLabel)}</span>`
        + (row.detail ? `<span class="dex-route-detail">${esc(row.detail)}</span>` : "")
        + `</li>`;
      const routeSection = (route) => {
        const title = [route.regionName, route.chapterName].filter(Boolean).join(" · ");
        return `<section class="dex-route" data-dex-route="${esc(route.key)}">`
          + `<div class="dex-route-head"><b class="dex-route-title">${esc(title)}</b>`
          + `<span class="dex-route-count">缺 ${esc(route.count)} 只</span>`
          + `${dexJumpButton(route)}</div>`
          + route.places.map((place) =>
            `<div class="dex-route-place">`
            + `<h4 class="dex-route-place-title">${esc(place.place)}<span>${place.entries.length}</span></h4>`
            + `<ul class="dex-route-list">${place.entries.map(routeRow).join("")}</ul>`
            + `</div>`).join("")
          + `</section>`;
      };

      const body = routes.map(routeSection).join("");
      const scope = model.global ? "全地图" : "这个地区";
      const errorNote = model.missingError && !body
        ? `<p class="dex-note">来源数据读取失败，无法判断${scope}是否已经补齐。</p>`
        : (model.missingError ? `<p class="dex-note">来源数据读取失败，先显示已读取的部分。</p>` : "");
      const empty = body
        ? ""
        : model.missingError
          ? ""
          : `<p class="dex-empty">没有可列出的路线</p>`;
      return summary
        + errorNote
        + body
        + empty
        + `<p class="dex-no-matches dex-empty" hidden>没有符合搜索的缺失宝可梦</p>`;
    }

    function roamPanel(model) {
      if (!model || !model.hasSave) {
        return `<div class="roam-empty">没有找到存档</div>`;
      }
      const options = (model.options || []).map((option) =>
        `<option value="${esc(option.id)}"${option.selected ? " selected" : ""}>`
        + `${esc(option.name)} · ${esc(option.label)}</option>`
      ).join("");
      const rows = (model.rows || []).map((row) => {
        const art = row.id == null
          ? ""
          : pokemonButton({ id: row.id }, `<img class="roam-art" src="${esc(assetUrl("mon", row.id))}" alt="${esc(row.name)}">`);
        const current = row.selected ? ` aria-current="true"` : "";
        return `<li class="roam-row" data-roam-target="${esc(row.id)}" data-state="${esc(row.status)}"${current}>`
          + `${art}`
          + `<div class="roam-row-main"><b>${pokemonButton({ id: row.id }, esc(row.name))}</b>`
          + `<small>${esc(row.chapterLabel)}${row.weatherName ? ` · ${esc(row.weatherName)}` : ""}</small></div>`
          + `<span class="roam-row-side">`
          + `<span class="roam-row-state">${esc(row.statusText)}</span>`
          + `<span class="roam-remain" data-roam-remain="${esc(row.id)}">${esc(row.remainText)}</span>`
          + `</span></li>`;
      }).join("");
      const log = (model.log || []).map((entry) =>
        `<li data-level="${esc(entry.level || "info")}">`
        + `<time>${esc(entry.time)}</time>${esc(entry.text)}</li>`
      ).join("");
      const live = model.status.live
        ? `<span class="roam-live" data-roam-live>${esc(model.status.live)}</span>`
        : "";
      const minutes = model.limits && model.limits.minutes != null ? model.limits.minutes : 0;
      const attempts = model.limits && model.limits.attempts != null ? model.limits.attempts : 50;
      const stopAt = model.limits && model.limits.stopAt ? model.limits.stopAt : "23:30";
      const stopEnabled = !model.limits || model.limits.stopEnabled !== false;
      const protection = model.protection == null ? 75 : model.protection;
      const info = model.pacingInfo || {};
      return `<div class="roam">`
        + `<div class="roam-controls">`
        + (options
          ? `<select class="roam-target" aria-label="挂机目标"${model.running ? " disabled" : ""}>${options}</select>`
          : `<span class="roam-muted">暂无可挂机目标</span>`)
        + `<div class="roam-actions">`
        + (model.running ? '<button class="roam-btn" type="button" data-act="roam-stop">停止</button>'
          : `<button class="roam-btn primary" type="button" data-act="roam-start"${model.canStart ? "" : " disabled"}>开始挂机</button>`)
        + `</div></div>`
        + `<div class="roam-status" data-kind="${esc(model.status.kind || "idle")}">`
        + `<b>${esc(model.status.text || "")}</b>${live}</div>`
        + (model.message ? `<p class="roam-message">${esc(model.message)}</p>` : "")
        + `<div class="roam-stats">`
        + `<div><small>本次重开</small><b>${esc(model.attempts == null ? 0 : model.attempts)}</b></div>`
        + `<div><small>累计尝试</small><b>${esc(model.tries && model.tries.total != null ? model.tries.total : "—")}</b></div>`
        + `<div><small>捕获率</small><b>${esc(model.rateText || "—")}</b></div>`
        + `</div>`
        + `<details class="roam-disclosure" data-roam-disclosure="settings"><summary>上限、收工与拟人保护</summary>`
        + `<div class="roam-limits">`
        + `<label class="roam-limit"><span>时间上限</span>`
        + `<input class="roam-limit-input" data-roam-limit="minutes" type="number" min="0" step="1" inputmode="numeric" value="${esc(minutes)}">`
        + `<em>分钟 · 0 = 不限</em></label>`
        + `<label class="roam-limit"><span>重开上限</span>`
        + `<input class="roam-limit-input" data-roam-limit="attempts" type="number" min="0" step="1" inputmode="numeric" value="${esc(attempts)}">`
        + `<em>次 · 0 = 不限</em></label>`
        + `<label class="roam-limit"><span>收工时间</span>`
        + `<input class="roam-limit-input" data-roam-stop="time" type="time" value="${esc(stopAt)}">`
        + `</label>`
        + `<label class="roam-check"><input type="checkbox" data-roam-stop="enabled"${stopEnabled ? " checked" : ""}> 到点收工</label>`
        + `</div>`
        + `<div class="roam-protect">`
        + `<label class="roam-protect-row"><span>拟人保护</span>`
        + `<input class="roam-protect-input" data-roam-protect="level" type="range" min="0" max="100" step="1" value="${esc(protection)}">`
        + `<b data-roam-protect-value>${esc(protection)}</b></label>`
        + `<p class="roam-protect-hint${info.warn ? " warn" : ""}" data-roam-protect-hint>${esc(info.hint || "建议 50–85")}</p>`
        + `</div>`
        + `<div class="roam-rate">`
        + `<span data-roam-estimate>${esc(info.estimateText || "")}</span>`
        + `<span data-roam-cycle>${esc(info.cycleText || "")}</span>`
        + `<span data-roam-actual>${esc(info.actualText || "")}</span>`
        + `<span>捕获果 ${esc(model.rateNote || "无")}</span>`
        + `</div>`
        + `<p class="roam-note">${esc(model.note || "")}</p></details>`
        + (rows ? `<details class="roam-disclosure" data-roam-disclosure="targets"><summary>游走列表</summary><ul class="roam-list">${rows}</ul></details>` : "")
        + (log
          ? `<details class="roam-disclosure roam-log-wrap" data-roam-disclosure="log"><summary>最近日志 · ${(model.log || []).length}</summary>`
            + `<ol class="roam-log">${log}</ol></details>`
          : "")
        + `</div>`;
    }

    function huntPanel(model) {
      const data = model || {};
      if (!data.ok) {
        return `<div class="hunt" data-state="${esc(data.reason || "unknown")}">`
          + `<p class="hunt-empty">${esc(data.message || "没有找到存档")}</p>`
          + `</div>`;
      }
      const target = data.target || null;
      const targetShiny = data.targetShiny || null;
      const nextShinyOptions = Array.isArray(data.nextShinyOptions) ? data.nextShinyOptions : [];
      const battleHorde = data.battleHorde;
      const nodes = Array.isArray(data.nodes) ? data.nodes : [];
      const rateOptions = Array.isArray(data.rateOptions) ? data.rateOptions : [];
      const rateHtml = rateOptions.length
        ? rateOptions.map((option) => `<span class="hunt-rate-opt"${option.active ? ` data-active="true"` : ""}>`
          + `<em>${esc(option.label)}</em><b>${esc(option.text)}</b>`
          + (option.active ? `<i>当前</i>` : "")
          + `</span>`).join("")
        : `<b>${esc(data.rateText || "—")}</b>`;

      const stageHtml = (stages) => (Array.isArray(stages) ? stages : [])
        .filter((stage) => stage && stage.name)
        .map((stage) => `<span class="hunt-stage">${pokemonButton({ id: stage.id }, esc(stage.name))}`
          + (stage.p != null && Number.isFinite(+stage.p) ? ` ${esc(trimPct(stage.p))}` : "")
          + `</span>`)
        .join("");

      const nodesBlock = nodes.length
        ? `<div class="hunt-nodes">`
          + `<div class="hunt-nodes-head"><span>本章节点</span><b>${nodes.length}</b></div>`
          + `<div class="hunt-node-grid">${huntNodeRows(nodes)}</div>`
          + (nodes.some((node) => node.status || node.shiny)
            ? `<div class="hunt-node-legend">`
              + `<span><i data-shiny="true" aria-hidden="true"></i>闪光</span>`
              + `<span><i data-status="unseen" aria-hidden="true"></i>未发现</span>`
              + `<span><i data-status="seen" aria-hidden="true"></i>已发现未收集</span>`
              + `<span><i data-status="caught" aria-hidden="true"></i>已收集</span>`
              + `</div>` : "")
          + `</div>`
        : "";

      const targetCard = target
        ? `<div class="hunt-target-card">`
          + `<div class="hunt-target-head"><span>目标</span><b>${pokemonButton({ id: target.id }, esc(target.name || "—"))}</b>`
          + (target.number != null ? `<em>#${esc(target.number)}</em>` : "")
          + `</div>`
          + (targetShiny
            ? `<p class="hunt-target-shiny"><span>目标闪</span><b>N ${esc(targetShiny.n)}</b>`
              + (targetShiny.distanceText ? `<em>${esc(targetShiny.distanceText)}</em>` : "")
              + (targetShiny.etaText ? `<em>${esc(targetShiny.etaText)}</em>` : "")
              + `</p>`
              + `<p class="hunt-target-where">${esc(targetShiny.place || "—")} · ${pokemonButton({ id: targetShiny.baseId }, esc(targetShiny.baseName || "—"))}`
              + (targetShiny.level != null ? ` · Lv.${esc(targetShiny.level)}` : "")
              + `</p>`
              + `<p class="hunt-target-prob">`
              + (targetShiny.certainty ? "确定" : `目标概率 ${esc(targetShiny.probabilityText || "—")}`)
              + `</p>`
              + (stageHtml(targetShiny.stages)
                ? `<p class="hunt-target-stages">${stageHtml(targetShiny.stages)}</p>`
                : "")
            : `<p class="hunt-target-empty">本轮内没有已知目标闪</p>`)
          + `</div>`
        : "";

      const nextShinyWhere = (row) => {
        if (row.inRun !== true) return "本轮内到不了";
        const where = [row.place, row.baseName].filter(Boolean).join(" · ");
        if (!where) return "本轮内到不了";
        const level = row.level != null ? ` Lv.${esc(row.level)}` : "";
        return `在列表中 · ${esc(row.place)} · ${pokemonButton({ id: row.baseId }, esc(row.baseName))}${level}`;
      };

      const nextShinyRow = nextShinyOptions.length
        ? `<div class="hunt-next-any">`
          + `<span class="hunt-next-head">下一只闪（任意）</span>`
          + nextShinyOptions.map((option) => `<div class="hunt-next-opt"${option.active ? ` data-active="true"` : ""}>`
            + `<em>${esc(option.label)}</em>`
            + (option.n != null ? `<b>N ${esc(option.n)}</b>` : "")
            + (option.distanceText ? `<span>${esc(option.distanceText)}</span>` : "")
            + (option.etaText ? `<em>${esc(option.etaText)}</em>` : "")
            + `<em class="hunt-next-where">${nextShinyWhere(option)}</em>`
            + (option.active ? `<i>当前</i>` : "")
            + (option.recommended ? `<i class="hunt-next-rec">推荐</i>` : "")
            + `</div>`).join("")
          + (data.nextShinyAdvice
            ? `<span class="hunt-next-advice">${esc(data.nextShinyAdvice)}</span>`
            : "")
          + (data.nextShinyEstimated
            ? `<span class="hunt-next-caveat">按普通战估算，群聚会改写</span>`
            : "")
          + `</div>`
        : "";

      return `<div class="hunt" data-state="ok">`
        + `<div class="hunt-chapter"><span>当前</span><b>${esc(data.chapterLabel || "—")}</b></div>`
        + (data.chapterText ? `<p class="hunt-chapter-eta">${esc(data.chapterText)}</p>` : "")
        + (battleHorde
          ? `<p class="hunt-current">当前群聚战 · ${esc(battleHorde.size)} 只${battleHorde.shinyCount ? ` · ${esc(battleHorde.shinyCount)} 只闪光` : ""}</p>`
          : data.battleShiny ? `<p class="hunt-current">当前这只就是闪</p>` : "")
        + targetCard
        + nextShinyRow
        + (data.distanceText ? `<div class="hunt-next"><span>下一只闪</span><b>${esc(data.distanceText)}</b></div>` : "")
        + (data.nodeText ? `<p class="hunt-node">${esc(data.nodeText)}</p>` : "")
        + `<p class="hunt-rate"><span>闪光率</span>${rateHtml}`
        + (data.rateNote ? `<em class="hunt-rate-note">${esc(data.rateNote)}</em>` : "")
        + `</p>`
        + (data.sourceText ? `<p class="hunt-source">${esc(data.sourceText)}</p>` : "")
        + nodesBlock
        + (data.paceText ? `<p class="hunt-pace">${esc(data.paceText)}</p>` : "")
        + (data.conditionsText ? `<p class="hunt-conditions">${esc(data.conditionsText)}</p>` : "")
        + `<p class="hunt-note">${esc(data.note || "只做预测，不会点击游戏。")}</p>`
        + (data.caveatText ? `<p class="hunt-caveat">${esc(data.caveatText)}</p>` : "")
        + `</div>`;
    }


    function questChecklist(model) {
      if (!model || !model.hasSave) {
        return `<div class="quest-view"><p class="quest-empty">没有找到可读取的本地存档</p></div>`;
      }
      if (!model.hasData) {
        return `<div class="quest-view"><p class="quest-empty">任务数据读取失败</p></div>`;
      }

      const counts = model.counts || {};
      const n = (value) => (value == null ? 0 : value);
      const cards = Array.isArray(model.cards) ? model.cards : [];

      const filterChip = (key, label, count, pressed) =>
        `<button class="quest-chip" type="button" data-quest-filter="${key}" aria-pressed="${pressed ? "true" : "false"}">`
        + `${label} ${n(count)}</button>`;
      const summary = `<div class="quest-filters quest-status" role="group" aria-label="任务状态">`
        + filterChip("all", "全部", cards.length, true)
        + filterChip("ready", "可做", counts.ready, false)
        + filterChip("conditional", "等条件", counts.conditional, false)
        + filterChip("blocked", "前置", counts.blocked, false)
        + filterChip("done", "完成", counts.done, false)
        + `</div>`;

      const chipTag = (item) =>
        `<span class="quest-chip-tag" data-state="${esc(item.state)}">${esc(item.label)}</span>`;

      const metaOf = (location) =>
        [location.regionName, location.chapterName].filter(Boolean).join(" · ");

      const jumpButton = (location) => {
        if (!location) return "";
        if (location.jump) {
          const label = metaOf(location);
          return `<button class="quest-jump" type="button" data-dex-jump data-region="${esc(location.jump.regionKey)}"`
            + ` data-ch="${esc(location.jump.chapter)}" data-label="${esc(label)}">地图 ›</button>`;
        }
        if (location.jumpBlocked) {
          return `<button class="quest-jump" type="button" disabled title="${esc(location.jumpBlocked)}">地图</button>`;
        }
        return "";
      };

      const progressRow = (item) => {
        if (!item) return "";
        const current = item.current == null ? 0 : item.current;
        const total = item.total == null ? 0 : item.total;
        const started = item.started !== false;
        const count = started ? `${current}/${total}` : "未开始";
        return `<div class="quest-progress" data-key="${esc(item.key || "")}">`
          + `<span class="quest-progress-label">${esc(item.label || "")}</span>`
          + `<progress class="quest-bar" value="${esc(current)}" max="${esc(total)}"></progress>`
          + `<span class="quest-progress-count">${esc(count)}</span>`
          + `</div>`;
      };

      const missingRow = (missing) => {
        if (!Array.isArray(missing) || !missing.length) return "";
        const buttons = missing.map((item) =>
          `<button class="quest-missing-link" type="button" data-quest-dex="${esc(item.id)}"`
          + ` data-region="${esc(item.regionKey || "")}" data-name="${esc(item.name)}">${esc(item.name)}</button>`
        ).join("、");
        return `<div class="quest-missing">缺：${buttons}</div>`;
      };

      const locationRow = (location) => {
        const meta = metaOf(location);
        return `<li class="quest-location">`
          + `<span class="quest-location-place">${esc(location.place || "")}</span>`
          + (meta ? `<span class="quest-location-meta">${esc(meta)}</span>` : "")
          + `${jumpButton(location)}</li>`;
      };

      const entryRow = (entry) => {
        const chips = (entry.chips || []).map(chipTag).join("");
        const locations = (entry.locations || []).map((location) => {
          const meta = metaOf(location);
          return `<div class="quest-location">`
            + `<span class="quest-location-place">${esc(location.place || "")}</span>`
            + (meta ? `<span class="quest-location-meta">${esc(meta)}</span>` : "")
            + `${jumpButton(location)}</div>`;
        }).join("");
        return `<li class="quest-entry" data-id="${esc(entry.id)}" data-status="${esc(entry.status)}">`
          + `<div class="quest-entry-head"><b>${pokemonButton({ id: entry.artId }, esc(entry.name))}</b>`
          + `<span class="quest-pill" data-status="${esc(entry.status)}">${esc(entry.statusLabel)}</span></div>`
          + (chips ? `<div class="quest-chips">${chips}</div>` : "")
          + (entry.next ? `<div class="quest-next">${esc(entry.next)}</div>` : "")
          + (locations ? `<div class="quest-locations">${locations}</div>` : "")
          + `</li>`;
      };

      const cardHtml = (card) => {
        const done = card.status === "done";
        const entries = Array.isArray(card.entries) ? card.entries : [];
        const locations = Array.isArray(card.locations) ? card.locations : [];
        const forms = entries.length > 0;
        const multiLocation = !forms && locations.length > 1;
        const chips = (card.chips || []).map(chipTag).join("");
        const progress = done ? "" : (card.progress || []).map(progressRow).join("");
        const singleJump = !done && !forms && !multiLocation && locations.length === 1
          ? jumpButton(locations[0]) : "";
        const label = forms ? `${card.totalCount || entries.length} 个形态`
          : multiLocation ? `${locations.length} 个地点` : "详情";
        const next = done ? "" : card.next || card.statusReason;
        const extra = (card.statusReason && card.statusReason !== next ? `<div class="quest-reason">${esc(card.statusReason)}</div>` : "")
          + (chips ? `<div class="quest-chips">${chips}</div>` : "")
          + (card.detail ? `<div class="quest-detail">${esc(card.detail)}</div>` : "")
          + (!done && forms ? `<ul class="quest-entries">${entries.map(entryRow).join("")}</ul>` : "")
          + (!done && multiLocation ? `<ul class="quest-locations">${locations.map(locationRow).join("")}</ul>` : "");
        const toggle = extra
          ? `<button class="quest-more" type="button" data-quest-toggle="${esc(card.id)}" aria-expanded="false">${esc(label)}</button>` : "";
        return `<div class="quest-card" data-id="${esc(card.id)}" data-status="${esc(card.status)}">`
          + pokemonButton({ id: card.artId }, `<img class="quest-art" src="${esc(assetUrl("mon", card.artId))}" alt="${esc(card.name)}">`)
          + `<div class="quest-card-main">`
          + `<div class="quest-card-head"><span class="quest-no">#${esc(card.number)}</span>`
          + `<b class="quest-name">${pokemonButton({ id: card.artId }, esc(card.name))}</b>`
          + `<span class="quest-pill" data-status="${esc(card.status)}">${esc(card.statusLabel)}</span></div>`
          + progress
          + (next ? `<div class="quest-next">${esc(next)}</div>` : "")
          + missingRow(card.missing)
          + `</div>`
          + ((toggle || singleJump) ? `<div class="quest-row-actions">${toggle}${singleJump}</div>` : "")
          + (extra ? `<div class="quest-extra" data-quest-entries="${esc(card.id)}" hidden>${extra}</div>` : "")
          + `</div>`;
      };

      const groups = [
        { status: "ready", label: "现在能做" },
        { status: "conditional", label: "等条件" },
        { status: "blocked", label: "前置未完成" },
        { status: "done", label: "已完成" },
      ];
      const body = groups.map((group) => {
        const groupCards = cards.filter((card) => card.status === group.status);
        if (!groupCards.length) return "";
        return `<section class="quest-group" data-quest-group="${group.status}">`
          + `${groupCards.map(cardHtml).join("")}</section>`;
      }).join("");
      const empty = body
        ? `<p class="quest-empty" hidden>没有符合筛选的任务</p>`
        : `<p class="quest-empty">这个存档暂时没有任务宝可梦</p>`;

      return `<div class="quest-view">${summary}${body}${empty}</div>`;
    }

    function undergroundProgressPanel(squads, nameOf, prediction, tabBusy) {
      if (!squads.length) return '<p class="under-progress-empty">暂无已出发队伍</p>';
      const labels = { running: "探索中", finished: "已结束 · 待领取", recalled: "已撤回" };
      const disabled = tabBusy || prediction?.status === "computing" || prediction?.status === "busy" ? " disabled" : "";
      return '<div class="under-history"><h3>已出发</h3><ul class="under-progress-list">' + squads.map(({ bay, members, floor, result, status }) => {
        const names = members.map(id => pokemonButton({ id }, esc(nameOf(id)), "", "地下派遣中，暂不可查看个体"));
        const reached = result !== null
          ? `最终到达 ${result} 层`
          : (floor === null ? "暂无最终层数" : `最终到达 ${floor} 层`);
        const memberList = members.length > 3
          ? `<details class="under-progress-members" data-rec-disclosure="squad-${bay}"><summary>${names.slice(0, 2).join("、")}等 ${members.length} 只</summary>${names.join("、")}</details>`
          : (names.length ? `<div class="under-progress-members">${names.join("、")}</div>` : "");
        const compare = prediction?.bays.some(row => row.bay === bay)
          ? `<button class="under-compare-action" type="button" data-under-compare="${esc(bay)}" aria-controls="under-single-compare" aria-label="对比槽位 ${esc(bay + 1)}"${disabled}>对比</button>` : "";
        return '<li class="under-progress-squad"><div>'
          + `<header><strong>槽位 ${esc(bay + 1)}</strong><span>${labels[status]}</span></header>${memberList}</div>`
          + `<div class="under-progress-actions"><span class="under-progress-floor">${reached}</span>${compare}</div>`
          + "</li>";
      }).join("") + "</ul></div>";
    }

    function undergroundMemberName(mon, nameOf) {
      return (nameOf(mon.id) || `#${mon.id}`) + (mon.lent ? "（好友）" : "");
    }

    function undergroundMemberLevel(mon) {
      return `Lv.${mon.level}${mon.rank ? ` R${mon.rank}` : ""}`;
    }

    function undergroundTeamRoster(team, nameOf, showLevels = false) {
      return '<ol class="under-team" role="list" aria-label="宝可梦出场顺序">' + team.map(mon => {
        const name = undergroundMemberName(mon, nameOf);
        const body = `<img src="${esc(assetUrl(mon.shiny ? "shiny" : "mon", mon.id))}" alt="${mon.shiny && !showLevels ? "闪光" : ""}" decoding="async">`
          + `<span>${esc(showLevels ? `${mon.shiny ? "闪光" : ""}${name} ${undergroundMemberLevel(mon)}` : name)}</span>`;
        return `<li>${pokemonButton(mon, body)}</li>`;
      }).join("") + "</ol>";
    }

    function undergroundCacheLine(cache) {
      const { reused, simulated } = cache || {};
      return Number.isSafeInteger(reused) && reused >= 0 && Number.isSafeInteger(simulated) && simulated >= 0 && reused + simulated > 0
        ? `已复用 ${reused} 局 · 本次模拟 ${simulated} 局` : "";
    }

    function undergroundSimulationProgress(progress) {
      const labels = { friends: "正在读取游戏好友名单", prepare: "正在准备当前游戏版本", loading: "正在启动本地模拟器", scout: "初筛队伍", sample: "模拟候选队伍", refine: "复算入围队伍", combine: "整理推荐结果" };
      const label = labels[progress?.stage] || labels.loading;
      const { total, completed, bay } = progress || {};
      const determinate = Number.isInteger(total) && total > 0 && Number.isInteger(completed) && completed >= 0 && completed <= total;
      const currentSlot = Number.isInteger(bay) && bay >= 0 && bay < 4 ? ` · 槽位 ${bay + 1}` : "";
      const cache = undergroundCacheLine(progress?.cache);
      return `<div class="under-sim-progress"><p class="under-predict-note">${label}${currentSlot}${determinate ? ` · ${completed} / ${total} 局` : ""}</p>`
        + `<progress aria-label="${label}"${determinate ? ` value="${completed}" max="${total}"` : ""}></progress>`
        + (cache ? `<p class="under-predict-note">${cache}</p>` : "") + "</div>";
    }

    function undergroundRunLabel(progress, label) {
      const { total, completed } = progress || {};
      return Number.isInteger(total) && total > 0 && Number.isInteger(completed)
        ? `${label} ${completed}/${total}` : label;
    }

    const undergroundUnavailable = {
      theme: "请先打开游戏地下通道生成主题",
      start: "起始层不可用",
      team: "没有可用的 100 级三人队",
      friend: "暂无可借用的 100 级好友宝可梦",
      "friend-team": "可用成员无法组成含 1 只好友宝可梦的 100 级三人队",
    };

    function undergroundFriendEstimate(teams) {
      return teams.some(team => team?.some(mon => mon.approximate))
        ? '<p class="under-predict-note">好友成绩按游戏选队器显示的属性估算，口味和异色图鉴加成以游戏内为准。</p>' : "";
    }

    function undergroundRemainingPanel(model, nameOf, tabBusy) {
      if (!model) return "";
      const { empty, result, status, message, setup } = model;
      const busy = tabBusy || status === "computing" || status === "filling" || status === "busy";
      const disabled = busy ? " disabled" : "";
      const plan = result?.plan;
      const number = value => Number(value).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
      const filled = new Set(plan?.slots.map(slot => slot.bay));
      const unavailable = new Set(result?.unavailable.map(slot => slot.bay));
      const omitted = result?.available.filter(bay => !filled.has(bay) && !unavailable.has(bay)) || [];
      const setupLabel = { missing: "安装本地模拟器", prepare: "准备当前游戏版本", update: "更新本地模拟器进度支持", check: "检查本地模拟器" }[setup];
      const slotRow = slot => {
        const teamDetails = slot.team.map(mon => pokemonButton(mon,
          esc(`${mon.shiny ? "闪光" : ""}${undergroundMemberName(mon, nameOf)} ${undergroundMemberLevel(mon)}`))).join("、");
        const summary = `<span class="under-slot-heading"><span class="under-slot-label"><strong>槽位 ${esc(slot.bay + 1)}</strong>`
          + `<small>${esc(slot.theme)} · ${esc(slot.start)} 层起</small></span><span class="under-slot-metric">预计 <strong>${esc(slot.median)} 层</strong></span></span>`;
        const details = `<div class="under-slot-details"><span>模拟区间（P10–P90）${esc(slot.p10)}–${esc(slot.p90)} 层</span>`
          + `<span>${teamDetails}</span></div>`;
        return `<li class="under-roster-slot" data-under-slot="${esc(slot.bay)}">`
          + teamDisclosure({ key: `under-slot-${slot.bay}`, titleHtml: summary, body: details, className: "under-disclosure" })
          + `<div class="under-slot-team">${undergroundTeamRoster(slot.team, nameOf)}`
          + `<button class="under-fill" type="button" data-under-fill="${esc(slot.bay)}" aria-label="填入槽位 ${esc(slot.bay + 1)}"${disabled}>填入</button></div></li>`;
      };
      const cache = undergroundCacheLine(result?.cache);
      return '<div class="under-remaining" data-team-result="recommended">'
        + (setupLabel ? `<div class="under-predict-controls"><button class="under-setup" type="button" data-under-setup${disabled}>${setupLabel}</button></div>` : "")
        + (status === "computing" ? undergroundSimulationProgress(model.progress) : "")
        + (!empty ? '<p class="under-predict-note">没有未出发的槽位</p>' : "")
        + (message ? `<p class="under-predict-note" role="status">${esc(message)}</p>` : "")
        + (result?.preview ? previewNote(result.samples, { perSlot: true }) : "")
        + undergroundFriendEstimate(plan?.slots.map(slot => slot.team) ?? [])
        + (plan?.slots.length ? `<ol class="under-roster" role="list" aria-label="推荐槽位">${plan.slots.map(slotRow).join("")}</ol>` : "")
        + (result ? result.unavailable.map(({ bay, reason }) => `<p class="under-predict-note">槽位 ${esc(bay + 1)}：${esc(undergroundUnavailable[reason] || "不可安排")}</p>`).join("")
          + (omitted.length ? `<p class="under-predict-note">${esc(omitted.map(bay => `槽位 ${bay + 1}`).join("、"))} 未安排（可用队伍不足）</p>` : "")
          + teamDisclosure({
            key: "under-plan",
            title: "方案明细",
            className: "under-disclosure under-plan-details",
            body: `<div class="under-slot-details">`
              + `<span>${esc(result.samples)} 局采样${cache ? ` · ${cache}` : ""}</span>`
              + (plan?.slots.length ? `<span>最深一队中位数 ${esc(plan.peakMedian)} 层 · 平均中位数 ${esc(number(plan.averageMedian))} 层</span>` : "")
              + "</div>",
          }) : "") + "</div>";
    }

    function undergroundPredictionPanel(model, nameOf, training, tabBusy) {
      if (!model) return "";
      if (!model.bays.length) return '<p class="rec-state">暂无可选槽位</p>' + trainingTools("under", training, true, nameOf);
      const busy = model.status === "computing";
      const disabled = tabBusy || busy || model.status === "busy" ? " disabled" : "";
      const bays = model.bays.map(({ bay, theme, occupied }) =>
        `<option value="${bay}"${bay === model.bay ? " selected" : ""}>槽位 ${bay + 1}${theme ? ` · ${esc(theme)}` : ""}${occupied ? " · 已出发" : ""}</option>`).join("");
      const starts = model.starts.map(start =>
        `<option value="${start}"${start === model.start ? " selected" : ""}>${start} 层起</option>`).join("");
      const themeSelect = model.themes ? `<select aria-label="假设洞窟主题" data-under-theme${disabled}>${Object.entries(model.themes)
        .map(([key, label]) => `<option value="${esc(key)}"${key === model.theme ? " selected" : ""}>${esc(label)}</option>`).join("")}</select>` : "";
      const result = model.result;
      const actual = result?.actual;
      const cache = undergroundCacheLine(result?.cache);
      const record = actual && (actual.floor == null ? "暂无记录层数"
        : `${actual.recalled ? "撤回时到达" : "最终到达"} ${actual.floor} 层`);
      const describe = (title, row, fill = false) => {
        const button = fill && !model.occupied && row.team.length === 3
          ? `<button class="under-fill" type="button" data-under-single-fill="${esc(model.bay)}"${disabled}>填入</button>` : "";
        return `<div class="under-predict-team"><strong>${title}</strong>${button}${undergroundTeamRoster(row.team, nameOf, true)}`
          + `<span>中位数 ${esc(row.median)} 层 · P10–P90 ${esc(row.p10)}–${esc(row.p90)} 层</span></div>`;
      };
      return '<div class="under-predict"><div class="under-predict-controls">'
        + `<select aria-label="地下通道槽位" data-under-bay${disabled}>${bays}</select>`
        + themeSelect
        + `<select aria-label="地下通道起始层" data-under-start${model.occupied ? " disabled" : disabled}>${starts}</select>`
        + recommendationActions(`<button type="button" data-under-predict${disabled}>${busy ? undergroundRunLabel(model.progress, "计算中…") : "计算推荐"}</button>`, "under", disabled)
        + "</div>"
        + (busy ? undergroundSimulationProgress(model.progress) : "")
        + (model.themes ? '<p class="under-predict-note">游戏尚未生成主题，可选择一个洞窟预估</p>' : "")
        + (model.error ? `<p class="under-predict-note" role="status">${esc(model.error)}</p>` : "")
        + (result ? (result.preview ? previewNote(result.seeds?.length) : "")
          + (actual ? `<div class="under-predict-team"><strong>游戏记录</strong><span>${esc(record)}</span></div>` : "")
          + (result.current ? describe(actual ? "已出发队伍 · 模拟" : "当前队", result.current) : "")
          + undergroundFriendEstimate([result.recommended?.team])
          + (result.recommended ? describe(actual ? "推荐队 · 模拟" : "推荐队", result.recommended, true)
            : `<p class="under-predict-note">${esc(undergroundUnavailable[result.recommendationUnavailable] || "盒子里暂无可用的推荐队伍")}</p>`)
          + `<p class="under-predict-note">${esc(result.theme)} · ${esc(result.start)} 层起${result.preview ? "" : ` · ${result.seeds.length} 局`} · ${actual ? "按出发设置模拟" : "出发前估计"}</p>`
          + (cache ? `<p class="under-predict-note">${cache}</p>` : "")
          + (result.currentUnavailable ? `<p class="under-predict-note">${actual ? "已出发队伍记录不完整" : "当前队伍资料不完整或队员组合无效"}</p>` : "") : "")
        + (training?.dispatch ? `<p class="training-note">下次派遣养成 · ${esc(training.dispatch)}</p>` : "")
        + trainingTools("under", training, Boolean(disabled), nameOf) + "</div>";
    }

    function recommendTabs(tab) {
      const tabs = [["candy", "糖果工厂"], ["bloc", "方块首领"], ["under", "地下通道"], ["legend", "传说"], ["league", "四天王"], ["tower", "对战塔"]];
      return '<div class="rec-tabs" role="group" aria-label="队伍视图">' + tabs.map(([key, title]) =>
        `<button class="rec-tab" data-rec-tab="${key}" type="button" aria-pressed="${tab === key}">${title}`
        + `<span class="team-activity" data-team-activity="${key}" hidden></span>`
        + "</button>").join("") + "</div>";
    }

    function teamJobTone(job) {
      if (job.status === "running") return "running";
      if (job.status === "succeeded") return "success";
      if (job.status === "failed") return "error";
      return "idle";
    }

    function teamJobProgress(job) {
      const progress = job.progress;
      if (job.status === "running") {
        if (progress?.stage === "prepare") return "准备中";
        const total = progress?.total || progress?.teamTotal;
        const done = progress?.total ? (progress.done ?? progress.completed) : progress?.teamCompleted;
        return total > 0 && Number.isInteger(done) && done >= 0 && done <= total
          ? `${done}/${total}` : "计算中";
      }
      return { succeeded: "已完成", failed: "失败", cancelled: "已取消" }[job.status] || "";
    }

    function teamJobTray(jobs = []) {
      return jobs.filter(job => job.status === "running"
        || (job.seen === false && (job.status === "succeeded" || job.status === "failed")))
        .map(job => `<div class="team-job" data-team-job="${esc(job.id)}">`
          + `<span><b>${esc(job.label)}</b>${job.scope ? ` · ${esc(job.scope)}` : ""}</span>`
          + `<em>${esc(teamJobProgress(job))}</em>`
          + `<button type="button" data-team-job-view="${esc(job.id)}">查看</button>`
          + (job.status === "running"
            ? `<button type="button" data-team-job-cancel="${esc(job.id)}">取消</button>`
            : `<button type="button" data-team-job-dismiss="${esc(job.id)}">收起</button>`)
          + "</div>").join("");
    }

    function teamStatus({ at, stale, staleParts = [], error, idleText = "", running = null, cancelTab = null, cancelAttr = "", extra = "" }) {
      const tone = running ? teamJobTone(running) : error ? "error" : stale ? "error" : at ? "success" : "idle";
      const staleReason = Array.isArray(staleParts) && staleParts.length
        ? `：${staleParts.map(part => esc(part)).join("、")}` : "";
      const text = running
        ? `<b>${esc(running.label)}</b>${running.scope ? ` · ${esc(running.scope)}` : ""} · ${esc(teamJobProgress(running))}`
        : error ? ""
          : at || stale
            ? `${at ? `更新于 ${esc(clockOf(at))}` : ""}${stale ? `${at ? " · " : ""}模拟条件已变化${staleReason}，结果已过期` : ""}`
            : esc(idleText);
      const view = running?.id ? `<button type="button" data-team-job-view="${esc(running.id)}">查看</button>` : "";
      const cancel = running && cancelTab
        ? `<button class="team-cancel" type="button" data-team-cancel="${esc(cancelTab)}"${running.id ? ` data-team-job-cancel="${esc(running.id)}"` : ""}${cancelAttr ? ` ${cancelAttr}` : ""}>取消</button>`
        : "";
      return `<div class="team-status" data-team-status data-tone="${esc(tone)}">`
        + (text ? `<span class="team-status-text">${text}</span>` : "")
        + view + cancel
        + (error ? `<div class="rec-state" role="status">${esc(error)}</div>` : "")
        + extra
        + "</div>";
    }

    function teamPanel({ tab, header, scope = "", jobs = [], status = "", body = "" }) {
      const tray = teamJobTray(jobs.filter(job => job.tab !== tab));
      const last = jobs.find(job => job.tab === tab);
      const duration = last?.status === "succeeded" && Number.isFinite(last.startedAt) && Number.isFinite(last.finishedAt)
        ? Math.max(0, last.finishedAt - last.startedAt) : null;
      const timing = duration === null ? "" : '<div class="team-status" data-team-timing>上次'
        + esc([last.label, last.scope].filter(Boolean).join(" · "))
        + (last.cached ? " · 已复用结果" : "") + " · 耗时 "
        + (duration < 10 ? duration + " 毫秒" : (duration / 1000).toFixed(2) + " 秒") + "</div>";
      const feedback = `<div class="team-feedback">${status}${timing}</div>`;
      return `<div class="team-view" data-team-tab="${esc(tab)}">${recommendTabs(tab)}`
        + `<div class="team-head">${scope || feedback}${header}</div>`
        + (scope ? feedback : "")
        + `<div class="team-jobs" data-team-jobs${tray ? "" : " hidden"}>${tray ? `<b>后台任务</b>${tray}` : ""}</div>`
        + `<div class="team-body">${body}</div></div>`;
    }

    function teamActionGroup(actions = []) {
      const items = actions.filter(Boolean);
      return items.length ? `<div class="team-actions">${items.join("")}</div>` : "";
    }

    function previewButton(scope, disabled) {
      return `<button class="team-secondary" type="button" data-team-preview="${scope}"${disabled ? " disabled" : ""}>快速预览</button>`;
    }

    function recommendationActions(primary, scope, disabled) {
      return `<div class="team-recommend-actions">${previewButton(scope, disabled)}${primary}</div>`;
    }

    function previewNote(samples, { perSlot = false, daily = false, noWins = false } = {}) {
      const count = Number.isInteger(samples) && samples > 0 ? `${perSlot ? "每槽 " : ""}${samples} 局 · ` : "";
      const hint = noWins ? " · 暂无胜场，可补算更多局" : "";
      return `<p class="team-preview-note">快速预览 · ${daily ? "确定性参考 · 近似选队" : `${count}近似`}${hint}</p>`;
    }

    function rankedPreviewNote(result, teams, metric) {
      if (!result?.preview) return "";
      const counts = new Set(teams.map(team => team.seeds));
      const noWins = teams.length > 0 && teams.every(team => team[metric] === 0 && team.seeds > 0);
      return previewNote(counts.size === 1 ? teams[0].seeds : null, { noWins });
    }

    function runningTeamJob(jobs, tab, training) {
      return jobs.find(job => job.tab === tab && job.status === "running")
        ?? (training?.status === "running" ? { tab, label: "养成对比", status: "running", progress: training.progress } : null);
    }

    function trainingFilter(training, busy) {
      if (!training) return "";
      const selected = training.tiers ?? allTowerTiers;
      const label = selected.length === allTowerTiers.length ? "全部" : selected.length ? `${selected.length} 种` : "未选择";
      return teamDisclosure({
        key: "training-rarity",
        title: `养成稀有度 · ${label}`,
        className: "training-filter",
        body: `<fieldset data-training-filter${busy ? " disabled" : ""}><legend>养成候选稀有度</legend><div>`
          + TOWER_TIERS.map(([key, title]) => `<label><input type="checkbox" data-training-rarity value="${key}"${selected.includes(key) ? " checked" : ""}>${title}</label>`).join("")
          + `</div><p>${selected.length ? "筛选要培养的个体，配队仍可使用全部合资格成员。" : "请至少选择一个稀有度。"}</p></fieldset>`,
      });
    }

    function trainingButton(target, tier, training, busy) {
      if (!training) return "";
      const disabled = busy || training.tiers?.length === 0;
      return `<button class="team-secondary" type="button" data-training="${esc(target)}" data-training-tier="${esc(tier)}"${disabled ? " disabled" : ""}>养成对比</button>`;
    }

    const trainingNumber = value => Number(value.toFixed(2)).toString();
    const trainingMetrics = {
      legend: { label: "胜场", value: (score, n) => `${score}/${n}`, unit: "个百分点" },
      league: { label: "全通", value: (score, n) => `${score}/${n}`, unit: "个百分点" },
      under: { label: "中位层数", value: score => `${trainingNumber(score)} 层`, unit: "层" },
      candy: { label: "相对强度", value: trainingNumber, unit: "强度" },
      bloc: {
        label: "首领进度",
        value: ({ step, pct, label }) => `打空 ${step} 条${label ? ` · 首领 ${label}` : ""} · 剩余 ${pct}%`,
        unit: "条血条",
      },
    };

    function trainingResults(tab, training, target, tier, nameOf) {
      if (!training || training.target !== String(target) || training.tier !== tier) return "";
      const { status, result, error, progress } = training;
      const message = (text, tone = "") => `<p class="training-status" data-tone="${tone}" role="status">${esc(text)}</p>`;
      if (status === "running") {
        const { completed, total } = progress || {};
        const count = Number.isInteger(total) && total > 0 && Number.isInteger(completed) && completed >= 0 && completed <= total;
        return message(count ? `正在比较养成方案 · ${completed} / ${total}` : "正在准备养成对比…", "running");
      }
      if (status === "error") return message(error || "养成对比失败，请重试。", "error");
      if (status === "stale") return message("养成对比已过期，请重新计算。", "stale");
      if (status !== "ready" || !result) return "";
      const { counts, level = [], rank = [], base, n } = result;
      if (result.reason === "no-day") return message("请先读取 Raid 首页的今日活动。");
      if (result.reason === "run-active") return message("今天的挑战正在进行，队伍已锁定。");
      if (base == null) {
        return message(counts?.level || counts?.rank ? "当前没有合法队伍可作对照，请先准备可参赛的 100 级成员。" : "没有符合条件的养成候选。");
      }
      const metric = trainingMetrics[tab];
      const daily = tab === "candy" || tab === "bloc";
      const identityOf = ({ id, level, rank, shiny }) => `${id}/${level}/${rank}/${shiny}`;
      const copies = new Map();
      for (const row of [...level, ...rank]) {
        const key = identityOf(row);
        if (!copies.has(key)) copies.set(key, new Set());
        copies.get(key).add(row.uid);
      }
      const group = (title, kind, rows) => `<section class="training-group"><h4>${title}</h4>`
        + (rows.length ? `<ul role="list">${rows.map(row => {
          const name = nameOf?.(row.id) || `#${row.id}`;
          const suffix = copies.get(identityOf(row)).size > 1 ? ` · #${String(row.uid).slice(-6)}` : "";
          const magnitude = Math.abs(row.delta);
          const sign = row.delta > 0 ? "+" : row.delta < 0 ? "−" : "";
          const change = `${sign}${magnitude > 0 && magnitude < 0.005 ? "<0.01" : trainingNumber(magnitude)} ${metric.unit}`;
          const label = row.delta === 0 ? " · 无提升" : row.delta < 0 ? " · 模拟下降" : "";
          const rankLabel = kind === "rank" ? `R${row.rank} → R${row.rank + 1}` : `R${row.rank}`;
          return `<li><div class="training-row-head"><strong>${pokemonButton(row, (row.shiny ? "闪光 " : "") + esc(name))}</strong>`
            + `<small>Lv.${esc(row.level)} · ${esc(rankLabel + suffix)}</small></div>`
            + `<div class="training-score"><span>${metric.label} ${esc(metric.value(row.before, row.n ?? n))} → ${esc(metric.value(row.after, row.n ?? n))}</span>`
            + `<b${row.delta > 0 ? ' class="training-positive"' : ""}>${esc(change + label)}</b></div></li>`;
        }).join("")}</ul>` : `<p class="training-note">${counts?.[kind] ? "暂无可比较的结果。" : "没有符合条件的候选。"}</p>`)
        + "</section>";
      const method = daily ? "确定性参考 · 按今日条件快速选队" : `${esc(n)} 局配对模拟 · 近似${tab === "under" ? " · 下次派遣" : ""}`;
      const blocNote = tab === "bloc" ? "首领剩余血量越低越好，收益以打掉的血条计。" : "";
      return `<div class="training-results"><p class="training-note">${method}。${blocNote}</p>`
        + group("培养到 100 级", "level", level) + group("升一阶的收益", "rank", rank)
        + '<p class="training-note">每项最多比较 3 只，队伍可能调整。升阶上限 R5，与同一只的原阶满级比较。升阶后需重练，材料成本未计入。</p></div>';
    }

    function trainingTools(tab, training, busy, nameOf) {
      if (!training) return "";
      return `<div class="training-tools">${trainingFilter(training, busy)}${trainingButton("", 0, training, busy)}</div>`
        + trainingResults(tab, training, "", 0, nameOf);
    }

    function teamDisclosure({ key, title, titleHtml = "", body, open = false, className = "", id = "" }) {
      const classes = ["team-disclosure", className].filter(Boolean).join(" ");
      return `<details class="${classes}"${id ? ` id="${esc(id)}"` : ""} data-team-disclosure="${esc(key)}" data-rec-disclosure="${esc(key)}"${open ? " open" : ""}>`
        + `<summary>${titleHtml || esc(title)}</summary>${body}</details>`;
    }

    function recommendTeamGrid(team, nameOf, away = []) {
      const members = (team || []).map(mon => ({ mon }));
      for (const member of away) members.splice(Math.min(member.position, members.length), 0, member);
      return `<div class="rec-grid">${members.map(({ mon, position, reason }, index) => pokemonButton(reason ? { id: mon.id } : mon, `
          <b class="rec-order">${(team?.length ? index : position ?? index) + 1}</b>
          <img src="${esc(assetUrl(mon.shiny ? "shiny" : "mon", mon.id))}" alt="">
          <span class="rec-name">${esc(mon.name || nameOf?.(mon.id) || `#${mon.id}`)}</span>
          <small class="rec-lv">${reason ? esc(reason) : `Lv.${esc(mon.level)}${mon.rank ? ` · ${esc(mon.rank)}阶` : ""}`}</small>
        `, reason ? "rec-mon rec-mon-away" : "rec-mon", [reason || mon.reason, `Lv.${mon.level}`, mon.rank ? `${mon.rank}阶` : ""].filter(Boolean).join(" · "))).join("")}</div>`;
    }

    function awayRegistration(away, nameOf, label) {
      return away.length ? `<div class="legend-team"><div class="rec-subhead"><b>${label} · 暂离</b></div>${recommendTeamGrid([], nameOf, away)}</div>` : "";
    }

    function matchesCurrentTeam(entry, roster, source) {
      return Boolean(roster.length && entry?.source === source && entry?.order?.length === roster.length
        && roster.every((mon, index) => mon.uid === entry.order[index]));
    }

    function recommendRefresh(busy, stale, label, animate = true, unavailable = false) {
      const spinner = busy && animate ? '<span class="rec-spinner" data-rec-spinner aria-hidden="true"></span>' : "";
      return `<button class="team-primary rec-refresh" data-team-primary data-rec-refresh type="button"${busy || unavailable ? " disabled" : ""}>${spinner}${busy ? "计算中" : esc(label)}`
        + (stale ? '<i class="rec-stale" data-rec-stale></i>' : "") + "</button>";
    }

    function rankedControls(tab, regionChoices, region, sort, seeds, candidates, disabled) {
      const options = (choices, chosen, label) => choices.map(value =>
        `<option value="${esc(value)}"${value === chosen ? " selected" : ""}>${esc(label(value))}</option>`).join("");
      const counts = [...new Set([10, 20, 30, 40, 50, 60, seeds])].sort((left, right) => left - right);
      const sizes = tab === "legend" ? [1, 2, 3, 4, 5, 6] : [1, 2, 3];
      const regions = regionChoices.map(([value, label]) =>
        `<option value="${esc(value)}"${value === region ? " selected" : ""}>${esc(label)}</option>`).join("");
      return '<div class="ranked-controls">'
        + `<select aria-label="扫描地区" data-${tab}-setting="region"${disabled}>${regions}</select>`
        + teamSortSelect(tab, sort)
        + `<details class="team-settings" data-rec-disclosure="${tab}-settings"><summary>模拟设置 · ${esc(seeds)} 次 · ${esc(candidates)} 队</summary>`
        + `<div><select aria-label="模拟次数" data-${tab}-setting="seeds"${disabled}>${options(counts, seeds, value => `模拟 ${value} 次`)}</select>`
        + `<select aria-label="推荐队数" data-${tab}-setting="candidates"${disabled}>${options(sizes, candidates, value => `推荐 ${value} 队`)}</select></div></details></div>`;
    }

    function targetTools(tab) {
      const hint = tab === "legend" ? "查找首领、地区或宝石" : "查找地区或训练家";
      return '<div class="target-tools" data-target-tools>'
        + `<input type="search" data-target-query aria-label="${hint}" placeholder="${hint}" autocomplete="off">`
        + '<select data-target-filter aria-label="仅筛选展示结果，不改变扫描范围">'
        + '<option value="all">全部目标</option><option value="open">开放未通关</option>'
        + '<option value="win">模拟有胜场</option><option value="new">未计算推荐</option></select>'
        + '<div data-target-summary hidden><span role="status" data-target-count></span>'
        + '<button type="button" data-target-clear>清除筛选</button></div></div>';
    }

    function targetAttributes(names, open, teams, metric, evaluated) {
      const state = teams.some(team => team[metric] > 0) ? "win" : evaluated ? "done" : "new";
      return `data-target-name="${esc(names.filter(Boolean).join(" "))}" data-target-open="${open ? 1 : 0}" data-target-state="${state}"`;
    }

    function legendProgress(progress) {
      const scanning = progress?.total > 0;
      const total = scanning ? progress.total : progress?.teamTotal;
      const done = scanning ? progress.done : progress?.teamCompleted;
      const count = total > 0 && Number.isInteger(done) && done >= 0 && done <= total;
      const label = progress?.stage === "prepare" ? "正在准备当前游戏版本"
        : count ? `已模拟 ${done} / ${total} ${scanning ? "区" : "队"}` : "正在准备模拟";
      return `<div class="legend-progress"><span role="status">${label}</span>`
        + `<progress aria-label="传说模拟进度" value="${count ? done : 0}" max="${count ? total : 1}"></progress></div>`;
    }

    function sampleRate(label, count, seeds) {
      if (!Number.isInteger(seeds) || seeds <= 0 || !Number.isInteger(count) || count < 0 || count > seeds) return "";
      return ` · ${label} ${Math.round(count * 1000 / seeds) / 10}%`;
    }

    function legendMetrics(row) {
      return `${esc(row.wins)}/${esc(row.seeds)} · 最差血量 ${trimPct(row.worstHp)}`
        + sampleRate("样本胜率", row.wins, row.seeds);
    }

    const TEAM_SORT_LABELS = { region: "按地区", "win-desc": "胜率从高到低", "win-asc": "胜率从低到高" };

    function teamSortMode(settings) {
      return Object.hasOwn(TEAM_SORT_LABELS, settings?.sort) ? settings.sort : "region";
    }

    function teamSortSelect(tab, sort) {
      return `<select aria-label="结果排序" data-${tab}-setting="sort">${Object.entries(TEAM_SORT_LABELS).map(([value, label]) =>
        `<option value="${value}"${value === sort ? " selected" : ""}>${label}</option>`).join("")}</select>`;
    }

    function rankedResultOf(key, nextTier, maxTier, { tiers = {}, results = {}, resultsByTier = {} }) {
      const picked = tiers[key];
      const tier = Number.isInteger(picked) && picked >= 1 && picked <= maxTier ? picked : nextTier;
      const latest = results[key];
      const result = resultsByTier[key]?.[tier] ?? ((latest?.tier ?? nextTier) === tier ? latest : null);
      return { tier, result };
    }

    function sortTeamTargets(targets, sort, teamsOf, metric, limit) {
      if (sort === "region") return targets;
      return targets.map(target => {
        const rates = (teamsOf(target) || []).slice(0, limit)
          .filter(team => Number.isFinite(team?.[metric]) && Number.isFinite(team.seeds) && team.seeds > 0)
          .map(team => team[metric] / team.seeds);
        return { target, rate: Math.max(-1, ...rates) };
      }).sort((left, right) => {
        if (left.rate < 0 || right.rate < 0) return right.rate - left.rate;
        return sort === "win-asc" ? left.rate - right.rate : right.rate - left.rate;
      }).map(({ target }) => target);
    }

    function registeredMapButton(kind, label = "前往地图") {
      return `<button class="rec-fill" type="button" data-registered-map="${kind}">${esc(label)}</button>`;
    }

    function registeredTeamButton(mode, key, tier, teamKey, disabled, state) {
      if (state?.block) return "";
      return `<button class="rec-fill" type="button" data-${mode}-fill="${key}" data-${mode}-tier="${esc(tier)}" data-${mode}-team="${teamKey}"${disabled}>填入并前往</button>`;
    }

    function legendPanel(model) {
      const { status, targets = [], regionNames = {}, nameOf, settings, at, stale, staleParts = [], error,
        progress, fillState, staleTeamsByTier = {}, jobs = [], training, megaAnnouncement, currentTeamOf } = model;
      const busy = status === "computing";
      const running = runningTeamJob(jobs, "legend", training);
      const disabled = busy || running ? " disabled" : "";
      const seeds = settings?.seeds ?? 10;
      const candidateLimit = Math.min(6, settings?.candidates ?? 1);
      const region = settings?.region ?? "all";
      const sort = teamSortMode(settings);
      const maxTierOf = target => target.maxTier ?? (target.region === "mega" ? 7 : 6);
      const resultOf = target => rankedResultOf(target.zone, target.nextTier, maxTierOf(target), model);
      const regionChoices = [
        ["all", "全部地区"], ["mega", "Mega 周本"], ["kanto", "关都"], ["johto", "城都"], ["hoenn", "丰缘"],
        ["sinnoh", "神奥"], ["unova", "合众"], ["kalos", "卡洛斯"],
      ];
      const legendRankLabel = tier => tier === 6 ? "✦" : tier === 7 ? "捕获" : LEGEND_RANKS[tier - 1];
      const legendRewardLabel = gem => gem ? `${gem.rarity === 4 ? "至尊" : ""}${TYPE_NAMES[gem.type] || gem.type}宝石` : "";
      const megaStatus = (target, tier) => target.complete ? "已捕获 ✦" : !target.capDone ? "待捕获"
        : tier !== target.nextTier ? `下一阶 ${legendRankLabel(target.nextTier)}` : target.nextTier === 6 ? "✦ 待捕获" : "";
      const options = (choices, selected, label) => choices.map(choice =>
        `<option value="${esc(choice)}"${choice === selected ? " selected" : ""}>${label(choice)}</option>`).join("");
      const groups = new Map();
      for (const target of targets) {
        const region = target.region || "kanto";
        if (!groups.has(region)) groups.set(region, []);
        groups.get(region).push(target);
      }
      const row = target => {
        const { zone, boss, name, nextTier, complete, open, gem, reason } = target;
        const { tier, result } = resultOf(target);
        const mega = target.region === "mega";
        const gemLabel = legendRewardLabel(gem);
        const progressStatus = mega ? megaStatus(target, tier) : complete ? "已全通"
          : tier !== nextTier ? `下一阶 ${legendRankLabel(nextTier)}`
          : nextTier === 6 ? (target.chromaStage === 2 ? "✦ 待捕获" : "✦ 异色") : "";
        const rewardLabel = mega ? { capture: "捕获", frame: "边框" }[target.reward] : "";
        const announced = mega && (megaAnnouncement?.zones?.includes(zone) || megaAnnouncement?.zone === zone);
        const rotationLabel = announced && !complete ? (megaAnnouncement.upcoming ? "下期预告" : "今日开放") : "";
        const challengeOpen = mega ? announced && !megaAnnouncement.upcoming && target.ownsBase : open;
        const previous = !result?.teams && result?.previousTeams?.length;
        const teams = (result?.teams ?? result?.previousTeams ?? []).slice(0, candidateLimit);
        const zoneKey = esc(zone);
        const tierChoices = Array.from({ length: maxTierOf(target) }, (_, index) => index + 1);
        const teamHtml = (entry, key, label) => {
          const members = entry.team || [];
          const byUid = new Map(members.map(mon => [mon.uid, mon]));
          const ordered = entry.order ? entry.order.map(uid => byUid.get(uid)).filter(Boolean) : members;
          const count = `${ordered.length}/6`;
          const hasMetrics = key !== "current" || Number.isInteger(entry.seeds);
          const showFill = Boolean(ordered.length) && (key !== "current" || (hasMetrics && entry.source === "adventure"));
          const state = showFill ? fillState?.(target, tier, entry.order ?? ordered.map(mon => mon.uid)) : null;
          const metrics = hasMetrics ? `<span>${previous && key !== "current" ? "需重新计算评分" : legendMetrics(entry)}</span>` : "";
          return `<div class="legend-team"${key !== "current" ? ' data-team-result="recommended"' : ""}><div class="rec-subhead"><b>${label}</b>${metrics}<em>${count}</em>`
            + (showFill ? teamActionGroup([registeredTeamButton("legend", zoneKey, tier, key, disabled, state)]) : "")
            + `</div>${state?.block ? `<p class="rec-target-message">${esc(state.block)}</p>` : ""}${recommendTeamGrid(ordered, nameOf, entry.source === "zone" && key === "current" ? entry.away : undefined)}</div>`;
        };
        const live = currentTeamOf?.(zone, tier);
        const evaluated = result?.current;
        const matchesRoster = live && matchesCurrentTeam(evaluated, live.team, live.source);
        const current = live ? (live.team.length ? { ...(matchesRoster ? evaluated : {}), ...live } : null) : evaluated;
        const warnings = live?.warnings ?? result?.warnings ?? [];
        const source = { zone: " · 区域登记", adventure: " · 冒险队伍" }[current?.source] || "";
        const mapLink = registeredMapButton(`zone:${zoneKey}`, mega ? "前往团体战" : "前往地图");
        const controls = '<div class="legend-controls">'
          + (boss == null ? "" : `<select aria-label="${esc(name)}目标阶" data-legend-rank="${zoneKey}"${disabled}>${options(tierChoices, tier, value => value <= 5 ? `阶 ${legendRankLabel(value)}` : legendRankLabel(value))}</select>`
            + `<button type="button" data-legend-recommend="${zoneKey}"${disabled}>计算推荐</button>`)
          + trainingButton(zone, tier, training, disabled || boss == null) + mapLink + "</div>";
        const recommendations = teams.length
          ? teams.map((team, index) => teamHtml(team, index, previous ? `旧版阵容 ${index + 1}` : teams.length === 1 ? "推荐队伍" : `推荐 ${index + 1}`)).join("")
          : Array.isArray(result?.teams) ? '<p class="rec-target-message">暂无可用的推荐队伍</p>' : "";
        const details = teamDisclosure({
          key: `legend-zone-${zoneKey}`,
          title: "对手与当前队",
          body: `<div class="legend-body"><div class="rec-target-header">`
            + pokemonButton({ id: boss }, `<img class="legend-boss" src="${esc(assetUrl("mon", boss))}" alt="" loading="lazy" decoding="async"><span>${esc(name)}</span>`) + "</div>"
            + `<div class="legend-controls"><button type="button" data-legend-evaluate="${zoneKey}"${disabled}>计算当前队</button></div>`
            + (current ? teamHtml(current, "current", `当前配队${source}`)
              : `<div class="rec-state">${current === null ? "无可用的当前配队" : "暂无当前配队结果"}</div>`)
            + (live && live.source !== "zone" ? awayRegistration(live.away ?? [], nameOf, "区域登记") : "")
            + (warnings.length ? `<ul class="rec-warnings">${warnings.map(warning => `<li>${esc(warning)}</li>`).join("")}</ul>` : "")
            + "</div>",
        });
        const attrs = targetAttributes([name, target.baseName, target.zoneName, regionNames[target.region], target.region,
          boss && `#${boss}`, gemLabel, rewardLabel], challengeOpen && !complete && boss != null, teams, "wins", Array.isArray(result?.teams));
        return `<section class="legend-row" data-rec-target data-legend-zone="${zoneKey}" ${attrs}><div class="rec-target-header">`
          + `<span class="legend-boss-label"><strong>${pokemonButton({ id: boss }, esc(name))}</strong>`
          + (mega && target.zoneName ? `<span>${esc(target.zoneName)}</span>` : "")
          + (!mega && sort !== "region" && groups.size > 1 ? `<span>${esc(regionNames[target.region || "kanto"] || target.region || "kanto")}</span>` : "")
          + (progressStatus ? `<span>${esc(progressStatus)}</span>` : "")
          + (!complete && gem ? `<img class="legend-gem" src="${esc(assetUrl("item", `gem-${gem.type}`))}" alt="${esc(gemLabel)}" title="${esc(gemLabel)}">` : "")
          + (rewardLabel ? `<span>${esc(rewardLabel)}</span>` : "")
          + (mega && !complete && !target.ownsBase ? `<small class="legend-closed">需拥有${esc(target.baseName)}</small>` : "")
          + (rotationLabel ? `<small class="legend-closed">${esc(rotationLabel)}</small>` : "")
          + (!mega && open === false && reason !== "form-pending" ? `<small class="legend-closed">${reason === "elite-locked" ? "精英挑战尚未解锁"
            : reason === "time-window" ? "当前时段无法挑战" : "游戏内未开放"}</small>` : "")
          + (teams.length && staleTeamsByTier[zone]?.[tier] ? '<small class="legend-closed">评分已过期</small>' : "")
          + `</span>${controls}</div>`
          + (boss == null ? '<p class="rec-target-message">进入区域后确定本周形态</p>'
            : rankedPreviewNote(result, teams, "wins") + recommendations + trainingResults("legend", training, zone, tier, nameOf) + details)
          + "</section>";
      };
      const rankedList = () => {
        const ordered = sortTeamTargets([...groups.values()].flat(), sort,
          target => target.boss == null ? null : resultOf(target).result?.teams, "wins", candidateLimit);
        return `<section class="rec-section">${ordered.map(row).join("")}</section>`;
      };
      const body = '<section class="legend-view" data-rec-section="legend">'
        + (busy ? legendProgress(progress) : "")
        + (targets.length ? targetTools("legend") + '<p class="rec-state" data-target-empty hidden>没有匹配的传说目标</p>' : "")
        + trainingFilter(training, Boolean(disabled))
        + (groups.size ? (sort === "region" ? [...groups].map(([region, rows]) => `<section class="rec-section"><h3>${esc(regionNames[region] || region)}</h3>${rows.map(row).join("")}</section>`).join("") : rankedList())
          : status === "error" || busy ? "" : `<p class="rec-state">${region === "mega" ? "通关卡洛斯联盟后开放" : "暂无传说区域"}</p>`)
        + "</section>";
      return teamPanel({
        tab: "legend",
        header: recommendationActions(recommendRefresh(busy, stale, `扫描${regionChoices.find(([id]) => id === region)?.[1] || "全部地区"}`, false, Boolean(running)), "", disabled),
        scope: rankedControls("legend", regionChoices, region, sort, seeds, candidateLimit, disabled),
        jobs,
        status: teamStatus({
          at, stale, staleParts, error: status === "error" ? (error || "计算失败，请重试。") : "", idleText: "尚未计算",
          running: running ?? (busy ? { tab: "legend", label: "传说", scope: "", status: "running", progress } : null),
          cancelTab: busy || running ? "legend" : null, cancelAttr: "data-legend-cancel",
        }),
        body,
      });
    }

    function leaguePanel(model) {
      const { status, targets = [], currentTeams = {},
        regionNames = {}, nameOf, settings, at, stale, staleParts = [], error, progress, activeRegion, activeMessage, fillState, staleTeamsByTier = {},
        jobs = [], training } = model;
      const busy = status === "computing";
      const running = runningTeamJob(jobs, "league", training);
      const disabled = busy || running ? " disabled" : "";
      const seeds = settings?.seeds ?? 10;
      const candidates = Math.min(3, settings?.candidates ?? 1);
      const region = settings?.region ?? "all";
      const sort = teamSortMode(settings);
      const resultOf = target => rankedResultOf(target.region, target.nextTier, LEGEND_RANKS.length, model);
      const regionChoices = [
        ["all", "全部地区"], ["kanto", "关都"], ["johto", "城都"], ["hoenn", "丰缘"],
        ["sinnoh", "神奥"], ["unova", "合众"], ["kalos", "卡洛斯"],
      ];
      const options = (choices, selected, label) => choices.map(choice =>
        `<option value="${esc(choice)}"${choice === selected ? " selected" : ""}>${esc(label(choice))}</option>`).join("");
      const pokemonIcon = (id, label = nameOf?.(id) || `#${id}`) =>
        pokemonButton({ id }, `<img class="legend-boss" src="${esc(assetUrl("mon", id))}" alt="${esc(label)}" loading="lazy" decoding="async">`, "", label);
      const row = target => {
        const { region, nextTier, complete, open, members = [] } = target;
        const key = esc(region);
        const { tier, result } = resultOf(target);
        const previous = !result?.teams && result?.previousTeams?.length;
        const teams = (result?.teams ?? result?.previousTeams ?? []).slice(0, candidates);
        const active = region === activeRegion;
        const { team: roster = [], source, warnings = [], away = [] } = currentTeams[region] || {};
        const evaluated = result?.current;
        const matchesRoster = matchesCurrentTeam(evaluated, roster, source);
        const metrics = entry => {
          const failedMember = members[entry.mostCommonFurthest - 1];
          const failure = failedMember?.champion ? "冠军" : `第 ${entry.mostCommonFurthest} 位`;
          return `全通 ${esc(entry.clears)}/${esc(entry.seeds)}`
            + (entry.clears < entry.seeds ? ` · 最常倒在${esc(failure)}` : "")
            + ` · 最差血量 ${trimPct(entry.worstHp)}`
            + sampleRate("样本全通率", entry.clears, entry.seeds);
        };
        const teamHtml = (entry, teamKey, label) => {
          const team = entry.team || [];
          const byUid = new Map(team.map(mon => [mon.uid, mon]));
          const ordered = entry.order ? entry.order.map(uid => byUid.get(uid)).filter(Boolean) : team;
          const state = ordered.length ? fillState?.(target, tier, entry.order ?? ordered.map(mon => mon.uid)) : null;
          return `<div class="legend-team"${teamKey !== "current" ? ' data-team-result="recommended"' : ""}><div class="rec-subhead"><b>${label}</b><span>${previous ? "需重新计算评分" : metrics(entry)}</span><em>${ordered.length}/6</em>`
            + (ordered.length ? teamActionGroup([registeredTeamButton("league", key, tier, teamKey, disabled, active ? { block: activeMessage } : state)]) : "")
            + `</div>${!active && state?.block ? `<p class="rec-target-message">${esc(state.block)}</p>` : ""}${recommendTeamGrid(ordered, nameOf)}</div>`;
        };
        const sourceLabel = { active: "挑战中", league: "联盟登记", adventure: "冒险队伍" }[source] || "不可用";
        const unavailable = source === "league" ? "联盟登记队伍不可用" : "无可用的当前配队";
        const currentHtml = `<div class="legend-team"><div class="rec-subhead"><b>当前配队 · ${sourceLabel}</b>`
          + (matchesRoster ? `<span>${metrics(evaluated)}</span>` : "")
          + `<em>${roster.length}/6</em>`
          + (matchesRoster && !active
            ? teamActionGroup([registeredTeamButton("league", key, tier, "current", disabled, fillState?.(target, tier, evaluated.order))]) : "") + "</div>"
          + (roster.length ? recommendTeamGrid(roster, nameOf, source === "league" ? away : undefined) : `<div class="rec-state">${unavailable}</div>`)
          + (evaluated && !matchesRoster ? `<div class="rec-state">队伍已变更${roster.length ? "，请重新计算当前队" : ""}</div>` : "")
          + (warnings.length ? `<ul class="rec-warnings">${warnings.map(warning => `<li>${esc(warning)}</li>`).join("")}</ul>` : "")
          + "</div>" + (source !== "league" || !roster.length ? awayRegistration(away, nameOf, "联盟登记") : "");
        const choices = LEGEND_RANKS.map((rank, index) => index + 1);
        const memberHtml = members.map(member => `<div class="league-member${member.champion ? " league-champion" : ""}">`
          + `${member.champion ? "冠军 · " : ""}${esc(member.leader)} · ${esc(TYPE_NAMES[member.type] || member.type)}`
          + `<div class="league-member-roster">${(member.team || []).map(id => pokemonIcon(id)).join("")}</div></div>`).join("");
        const details = teamDisclosure({
          key: `league-region-${key}`,
          title: "对手队伍与当前队",
          body: `<div class="legend-body">${memberHtml ? `<div class="league-members">${memberHtml}</div>` : ""}`
            + `<div class="legend-controls"><button type="button" data-league-evaluate="${key}"${disabled}>计算当前队</button></div>`
            + `${currentHtml}</div>`,
        });
        const attrs = targetAttributes([regionNames[region], region],
          open && !complete, teams, "clears", Array.isArray(result?.teams));
        return `<section class="league-row" data-rec-target data-league-region="${key}" ${attrs}><div class="rec-target-header"><span class="legend-boss-label"><strong>${esc(regionNames[region] || region)}</strong>`
          + (complete ? "<span>已全通</span>" : tier !== nextTier ? `<span>下一阶 精英 ${esc(LEGEND_RANKS[nextTier - 1])}</span>` : "")
          + (open === false && !complete ? '<small class="legend-closed">未开放</small>' : "")
          + (teams.length && staleTeamsByTier[region]?.[tier] ? '<small class="legend-closed">评分已过期</small>' : "")
          + `</span><div class="legend-controls"><select aria-label="${esc(regionNames[region] || region)}目标阶" data-league-tier="${key}"${disabled}>${options(choices, tier, value => `精英 ${LEGEND_RANKS[value - 1]}`)}</select>`
          + `<button type="button" data-league-recommend="${key}"${disabled}>计算推荐</button>`
          + trainingButton(region, tier, training, disabled)
          + registeredMapButton(`league:${key}`)
          + "</div></div>"
          + (active && activeMessage ? `<p class="rec-target-message">${esc(activeMessage)}</p>` : "")
          + rankedPreviewNote(result, teams, "clears")
          + (teams.length ? teams.map((team, index) => teamHtml(team, index, previous ? `旧版阵容 ${index + 1}` : teams.length === 1 ? "推荐队伍" : `推荐 ${index + 1}`)).join("")
            : Array.isArray(result?.teams) ? '<p class="rec-target-message">暂无可用的推荐队伍</p>' : "")
          + trainingResults("league", training, region, tier, nameOf)
          + `${details}</section>`;
      };
      const total = progress?.total > 0 ? progress.total : progress?.teamTotal;
      const done = progress?.total > 0 ? progress.done : progress?.teamCompleted;
      const count = total > 0 && Number.isInteger(done) && done >= 0 && done <= total;
      const progressLabel = progress?.stage === "prepare" ? "正在准备当前游戏版本"
        : count ? `已模拟 ${done} / ${total} ${progress?.total > 0 ? "区" : "队"}` : "正在准备模拟";
      const ordered = sortTeamTargets(targets, sort, target => resultOf(target).result?.teams, "clears", candidates);
      const body = '<section class="league-view" data-rec-section="league">'
        + (targets.length ? targetTools("league") + '<p class="rec-state" data-target-empty hidden>没有匹配的四天王地区</p>' : "")
        + trainingFilter(training, Boolean(disabled))
        + (busy ? `<div class="legend-progress"><span role="status">${progressLabel}</span><progress aria-label="四天王模拟进度" value="${count ? done : 0}" max="${count ? total : 1}"></progress></div>` : "")
        + (ordered.length ? ordered.map(row).join("") : status === "error" || busy ? "" : '<p class="rec-state">暂无四天王地区</p>')
        + "</section>";
      return teamPanel({
        tab: "league",
        header: recommendationActions(recommendRefresh(busy, stale, `扫描${regionChoices.find(([id]) => id === region)?.[1] || "全部地区"}`, false, Boolean(running)), "", disabled),
        scope: rankedControls("league", regionChoices, region, sort, seeds, candidates, disabled),
        jobs,
        status: teamStatus({
          at, stale, staleParts, error: status === "error" ? (error || "计算失败，请重试。") : "", idleText: "尚未计算",
          running: running ?? (busy ? { tab: "league", label: "四天王", scope: "", status: "running", progress } : null),
          cancelTab: busy || running ? "league" : null, cancelAttr: "data-league-cancel",
        }),
        body,
      });
    }

    function towerPanel(model) {
      const { result, jobs = [], status, at, progress, cached, error, stale, top, nameOf, tiers, draftTiers, applyingFilter } = model;
      const running = jobs.find(job => job.tab === "tower" && job.status === "running");
      const busy = model.busy || !!running || status === "running" || status === "loading" || applyingFilter;
      const selected = draftTiers ?? selectedTowerTiers(tiers);
      const filterPending = draftTiers != null && !towerTiersMatch(draftTiers, tiers);
      const emptySelection = selected.length === 0;
      const options = TOWER_TIERS.map(([key, label]) => `<label><input type="checkbox" data-tower-tier value="${key}"${selected.includes(key) ? " checked" : ""}>${label}</label>`).join("");
      const action = filterPending ? "应用筛选" : result ? "重新评估" : "评估 Box";
      const filterMessage = emptySelection ? "请至少选择一个稀有度。"
        : filterPending && !busy ? "应用后显示所选稀有度的推荐。" : "";
      const labels = TOWER_TIERS.filter(([key]) => selected.includes(key)).map(([, label]) => label);
      const selection = labels.length === TOWER_TIERS.length ? "全部" : labels.length > 2
        ? `已选 ${labels.length} 档` : labels.join("、") || "未选择";
      const scope = '<div class="tower-filter">'
        + `<details class="team-settings" data-rec-disclosure="tower-filter"><summary>推荐稀有度 · ${selection}</summary>`
        + `<fieldset data-tower-filter aria-describedby="tower-filter-scope"${busy ? " disabled" : ""}><legend>推荐稀有度</legend>`
        + `<div class="tower-filter-options">${options}</div>`
        + '<p id="tower-filter-scope">仅筛选培养和升阶推荐，整盒参战</p></fieldset></details>'
        + (filterMessage ? `<p class="tower-filter-message" role="status">${filterMessage}</p>` : "") + "</div>";
      const intro = status === "cancelled" ? (result ? "已取消，保留本次已完成的样本" : "已取消")
        : status === "loading" ? "正在读取本周评估…" : running ? "正在准备对战塔…" : "点击「评估 Box」开始模拟";
      const timing = Number.isFinite(model.elapsedMs)
        ? (model.reusedBase ? "复用基准 · 筛选耗时 " : "完整评估 ") + (model.elapsedMs / 1000).toFixed(2) + " 秒" : "";
      const note = stale ? "模拟条件已变化，当前显示上一份快照" : cached ? "已复用本地结果" : timing;
      const setup = model.setup ? '<div class="under-predict-controls"><button type="button" data-under-setup>安装本地模拟器</button></div>' : "";
      let body = running && progress?.total
        ? `<div class="legend-progress"><progress aria-label="对战塔模拟进度" value="${esc(progress.done)}" max="${esc(progress.total)}"></progress></div>` : "";
      if (result?.n) {
        const { n, max, median, average, p90, distribution } = result;
        const min = Math.min(...Object.keys(distribution).map(Number));
        const width = Math.max(1, Math.ceil((max - min + 1) / 14));
        const bins = Array.from({ length: Math.floor((max-min)/width) + 1 }, () => 0);
        for (const [floor,count] of Object.entries(distribution)) bins[Math.floor((Number(floor)-min)/width)] += count;
        const peak = Math.max(...bins);
        const bars = bins.map((count, i) => {
          const start = min + i * width;
          const end = Math.min(max, start + width - 1);
          const title = `${start}${end === start ? "" : "–" + end} 层 · ${count} 局`;
          return `<span title="${esc(title)}" aria-label="${esc(title)}"><b>${count || ""}</b><i style="height:${Math.round(35*count/peak)}px"></i><small>${esc(start)}</small></span>`;
        }).join("");
        const stat = (label, value) => `<div><small>${label}</small><strong>${esc(value)}</strong></div>`;
        const list = (kind, title) => {
          const rows = result[kind];
          const entries = rows.map((row,i) => {
            const change = kind === "level" ? `${row.rank || 0}阶 · Lv.${row.level}→100`
              : `${row.rank} → ${row.rank + 1} 阶${row.level < 100 ? " · Lv." + row.level + " 先练满" : ""}`;
            const delta = row.n ? `${row.delta > 0 ? "+" : ""}${row.delta.toFixed(1)} 层` : "待评估";
            const name = nameOf?.(row.id) || "#" + row.id;
            return pokemonButton(row, `<span>${i+1}</span><img src="${esc(assetUrl(row.shiny ? "shiny" : "mon",row.id))}" alt="">`
              + `<span><b>${esc(name)}${row.shiny ? " ✦" : ""}</b><small>${esc(change)}</small></span>`
              + `<span data-gain="${row.delta > 0 ? "up" : row.delta < 0 ? "down" : "neutral"}"><b>${delta}</b>`
              + `<small>${row.n ? `${esc(row.improved)}/${esc(row.n)} 局提升` : "—"}</small></span>`, "tower-row");
          }).join("");
          return `<section class="tower-list"><h4>${title}<small>初筛 ${rows.length} / ${esc(result.counts[kind])} 只</small></h4>`
            + (entries || '<p>没有符合条件的候选</p>') + "</section>";
        };
        body += `<div class="tower-box"><div class="tower-meta"><b>${esc(result.week)} 当周 · ${esc(n)} 局${n < 100 ? "（初估）" : ""}</b><span>历史最高 ${esc(top || 0)} 层</span></div>`
          + '<div class="tower-stats">' + stat("模拟最高",max) + stat("中位数",median)
          + stat("平均层数",average.toFixed(1)) + stat("第 90 百分位",p90) + "</div>";
        if (!filterPending && !applyingFilter) {
          body += '<div class="tower-ranks">' + list("level","培养收益") + list("rank","升阶收益") + "</div>";
        }
        body += teamDisclosure({ key: "tower-stats", title: "层数分布与收益说明",
          body: `<div class="tower-chart" aria-label="通关层数分布">${bars}</div><p>横轴为通关层数，柱顶为局数。样本最高不代表上限。</p>`
            + "<p>同种只选最高阶，同阶按预计提升初筛。培养对比当前 Box。升阶对比先练满与升一阶后练回 100 级，不重复计算练级收益。按同种子平均多过的层数排序，未检查材料。</p>",
        }) + "</div>";
      }
      return teamPanel({ tab: "tower", jobs: jobs.filter(job => job.tab !== "tower"),
        header: recommendRefresh(busy, stale, action, false, emptySelection), scope,
        status: teamStatus({ at, running, error, idleText: intro, cancelTab: "tower",
          extra: (note ? `<span>${note}</span>` : "") + setup }), body });
    }

    function recommendPanel(model) {
      if (model?.tab === "tower") return towerPanel(model);
      if (model?.tab === "legend") return legendPanel(model);
      if (model?.tab === "league") return leaguePanel(model);
      const status = model?.status || "idle";
      const result = model?.result || null;
      const error = model?.error || "";
      const stale = !!(result && (model?.stale || result?.stale));
      const context = model?.context || null;
      const training = model?.training;
      const jobs = model?.jobs || [];
      const reasonText = (reason) => ({
        "no-day": "点「计算推荐」读取 Raid 首页的今日活动。",
        "run-active": "今天的挑战进行中，队伍已锁定。",
        "no-team": "没有可参赛的宝可梦。",
      }[reason] || error || "暂时无法推荐");
      const tab = model?.tab === "under" || model?.tab === "bloc" ? model.tab : "candy";
      const sections = [
        { key: "candy", size: 6, data: result?.candy, ctx: context?.candy },
        { key: "bloc", size: 10, data: result?.bloc, ctx: context?.bloc },
      ];
      if (tab === "under") {
        const comparison = model.prediction;
        const comparing = comparison?.status === "computing";
        const running = runningTeamJob(jobs, tab, training);
        const remainingBusy = model.remaining?.status === "computing" || running?.label === "地下剩余";
        const tabBusy = Boolean(running || comparing || remainingBusy || model.remaining?.status === "filling");
        const remainingDisabled = !model.remaining?.empty || tabBusy;
        const body = `<section class="under-view" data-rec-section="under">${undergroundRemainingPanel(model.remaining, model.nameOf, tabBusy)}`
          + `${undergroundProgressPanel(model.squads || [], model.nameOf, comparison, tabBusy)}`
          + (comparison ? teamDisclosure({
            key: "under-compare",
            id: "under-single-compare",
            className: "under-disclosure under-single",
            titleHtml: `单槽对比${comparing ? ` · ${esc(undergroundRunLabel(comparison.progress, "计算中…"))}` : ""}`,
            body: undergroundPredictionPanel(comparison, model.nameOf, training, tabBusy),
            open: comparing || (training?.status != null && training.status !== "idle"),
          }) : "") + "</section>";
        return teamPanel({
          tab: "under",
          scope: model.remaining ? `<strong class="under-available">空闲槽位 ${esc(model.remaining.empty)} 个</strong>` : "",
          header: recommendationActions(`<button class="team-primary rec-refresh" data-team-primary data-under-remaining type="button"${remainingDisabled ? " disabled" : ""}>`
            + `${remainingBusy ? "计算中" : "计算推荐"}</button>`, "remaining", remainingDisabled),
          jobs,
          status: teamStatus({
            running,
            cancelTab: running ? "under" : null,
            cancelAttr: "data-under-cancel",
            error: model.remaining?.error || comparison?.error || "",
            idleText: "",
          }),
          body,
        });
      }
      const dailyJob = jobs.find(job => (job.tab === "candy" || job.tab === "bloc") && job.status === "running");
      const running = runningTeamJob(jobs, tab, training)
        ?? (!dailyJob && status === "computing" ? { tab, label: "计算推荐", status: "running", progress: null } : null);
      const busy = status === "computing" || Boolean(running);
      const disabled = busy ? " disabled" : "";
      const itemNames = {
        "taste-spicy": "红色宝可方块", "taste-sour": "黄色宝可方块", "taste-dry": "蓝色宝可方块",
        "taste-bitter": "绿色宝可方块", "taste-sweet": "粉红色宝可方块", "mystery-candy": "彩虹宝可方块",
      };
      const predictionLine = (prediction) => {
        if (!prediction) return "";
        const loot = Object.entries(prediction.items || {}).filter(([, count]) => count > 0);
        return `<div class="rec-prediction">${prediction.allKo
          ? `预计打空 ${prediction.step} 条血条后被击倒`
          : `预计打空 ${prediction.step} 条血条 · 停在首领${esc(prediction.label)} · 剩余 ${prediction.pct}%`}`
          + `${loot.length ? `<span class="rec-loot-row">预计获得${loot.map(([key, count]) => `
            <span class="rec-loot" title="${esc(itemNames[key] || key)} ×${count}">
              <img src="${esc(assetUrl("item", key))}" alt=""><b>×${count}</b>
            </span>`).join("")}</span>` : ""}`
          + `</div>`;
      };
      const scoreLine = (data, key) => key === "candy" && data?.ok && Number.isFinite(data.score)
        ? `<div class="rec-score">相对强度 ${Math.round(data.score)}</div>` : "";
      const sectionHtml = (section) => {
        const data = section.data;
        const current = model?.current?.[section.key];
        const ctx = section.ctx || {};
        const meta = section.key === "candy"
          ? (ctx.type ? `今日属性 ${esc(TYPE_NAMES[ctx.type] || ctx.type)}` : "未读取当天属性")
          : (ctx.boss ? pokemonButton({ id: ctx.boss }, `首领 #${esc(ctx.boss)}`) : "未读取当天首领");
        const currentBody = current?.ok
          ? predictionLine(current.prediction) + scoreLine(current, section.key) + recommendTeamGrid(current.team)
          : current?.ok === false ? `<div class="rec-state">${esc(reasonText(current.reason))}</div>` : "";
        const currentHead = `<div class="rec-subhead">`
          + `<button class="rec-current-refresh" data-rec-current-refresh type="button" title="刷新当前队伍预测" aria-label="刷新当前队伍预测"${disabled}>`
          + `${model?.currentStatus === "computing" ? '<span class="rec-spinner" data-rec-spinner></span>' : "评估当前队伍"}`
          + `${model?.currentStale ? '<i class="rec-stale" data-rec-current-stale></i>' : ""}</button>`
          + `<em>${current?.ok ? `${current.team.length}/${section.size}` : ""}</em></div>`;
        let recommendedBody = "";
        if (data?.ok === false) {
          recommendedBody = `<div class="rec-state">${esc(data.warnings?.[0] || reasonText(data.reason))}</div>`;
        } else if (data?.ok) {
          const warns = (data.warnings || []).map((text) => `<li>${esc(text)}</li>`).join("");
          recommendedBody = (warns ? `<ul class="rec-warnings">${warns}</ul>` : "")
            + predictionLine(data.prediction) + scoreLine(data, section.key) + recommendTeamGrid(data.team);
        } else if (status === "computing") {
          recommendedBody = '<div class="rec-state">正在计算…</div>';
        } else {
          recommendedBody = "";
        }
        const canFill = data?.ok && data.team.length === section.size && ctx.canRecommend && ctx.blockedReason !== "run-active";
        const fillButton = canFill
          ? teamActionGroup([`<button class="rec-fill" data-rec-fill="${section.key}" type="button"${disabled}>填入</button>`]) : "";
        return `<section class="rec-section" data-rec-section="${section.key}" data-team-result="recommended">`
          + `<div class="rec-section-head"><span>${meta}</span>`
          + `<em>${data?.ok ? `${data.team.length}/${section.size}` : ""}</em></div>`
          + `<div class="rec-subhead"><b>推荐队伍</b>${fillButton}</div>`
          + (model?.preview && data ? previewNote(null, { daily: true }) : "")
          + recommendedBody
          + trainingTools(tab, training, busy, model?.nameOf)
          + teamDisclosure({
            key: `${section.key}-current`,
            title: "当前队伍",
            body: `${currentHead}${currentBody}`,
          })
          + "</section>";
      };
      return teamPanel({
        tab,
        header: recommendationActions(recommendRefresh(status === "computing", !busy && stale, "计算推荐", true, busy), "", busy),
        jobs,
        status: teamStatus({
          at: model?.at,
          stale,
          error: status === "error" ? (error || "计算失败，请重试。") : "",
          idleText: "读取 Raid 首页后即可推荐",
          running,
          cancelTab: running ? tab : null,
        }),
        body: `<div data-rec-view>${sectionHtml(sections.find((section) => section.key === tab))}</div>`,
      });
    }

    function loopCurrent(rows, busy = false) {
      return loopRows(rows, { busy });
    }

    function loopPreview(rows) {
      return loopRows(rows, { preview: true });
    }

    function loopErrors(errors) {
      if (!Array.isArray(errors) || !errors.length) return "";
      return `<ul>${errors.map((error) => `<li>${esc(error)}</li>`).join("")}</ul>`;
    }

    function loopRows(rows, { preview = false, busy = false } = {}) {
      if (!Array.isArray(rows) || !rows.length) {
        return `<div class="loop-empty">${preview ? "还没有可应用的章节" : "当前没有循环章节"}</div>`;
      }
      return `<div class="loop-list${preview ? " loop-preview-list" : ""}">${rows.map((row) => {
        const index = `<span class="loop-index${row.league ? " league" : ""}">${esc(row.badge)}</span>`;
        const main = `<span class="loop-main"><b>${esc(row.name)}</b><small>${esc(row.detail)}</small></span>`;
        if (!preview) {
          const tag = `<span class="loop-tag${row.league ? " league-tag" : ""}">${row.league ? "联盟" : "章节"}</span>`;
          if (!row.jump) {
            return `<div class="loop-row">${index}${main}${tag}</div>`;
          }
          const jump = row.jump.kind === "league"
            ? `data-loop-jump="league" data-region="${esc(row.regionKey)}" data-loop-key="${esc(row.key)}"`
            : `data-loop-jump="chapter" data-region="${esc(row.regionKey)}" data-ch="${esc(row.jump.chapter)}"`;
          return `<button class="loop-row loop-row-link" type="button" ${jump} data-label="${esc(row.name)}"`
            + ` aria-label="在地图中定位${esc(row.name)}"${busy ? " disabled" : ""}>`
            + `${index}${main}<span class="loop-row-end">${tag}<span class="loop-chev" aria-hidden="true">›</span></span></button>`;
        }
        return `<div class="loop-row loop-row-preview"><span class="loop-check" aria-hidden="true">✓</span>`
          + `${index}${main}<span class="loop-ok">${row.league ? "合并" : ""}</span></div>`;
      }).join("")}</div>`;
    }

    return {
      pokemonButton,
      eggCell,
      tooltip,
      laidStrip,
      legend,
      dexActions,
      dexChecklist,
      roamPanel,
      huntPanel,
      questChecklist,
      recommendPanel,
      towerTiersMatch,
      legendPanel,
      leaguePanel,
      loopCurrent,
      loopPreview,
      loopErrors,
      undergroundProgressPanel,
      assetUrl,
    };
  }

  return { create };
});
