(function () {
  if (window.__pokecatchEggLens) return;
  window.__pokecatchEggLens = true;

  const engine = self.PokecatchEggEngine.create(self.PokecatchEggData);
  const data = self.PokecatchEggData || {};
  const view = self.PokecatchEggView;
  const components = self.PokecatchEggComponents.create(view);
  const EGG_ART = components.assetUrl("egg").replace(/["\\]/g, "\\$&");
  const STYLES = (self.PokecatchEggStyles || "").replace("__EGG_LENS_EGG__", () => EGG_ART);
  const SAVE_KEY = "gachamon-save-v1";
  const POLL_MS = 2000;

  let host = null;
  let shadow = null;
  let panelOpen = false;
  let lastSaveText = "";
  let lastSaveKey = "";
  let renderRows = new Map();
  let renderEggs = [];
  let renderSave = null;
  let renderAnalysis = null;
  let activeKey = null;
  let pinnedKey = null;

  // 视图与搜索是面板状态：切到时间视图再回来，搜索内容保持不变。
  const state = { view: "time", query: "" };
  const viewScroll = { time: 0, species: 0 };
  let renderedView = null;

  const TIP_GAP = 12;
  const TIP_MARGIN = 8;

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));

  function readSaveText() {
    try {
      return localStorage.getItem(SAVE_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function parseSave(text) {
    lastSaveText = text;
    if (!text) return null;
    try {
      return engine.readSave(text);
    } catch (error) {
      return null;
    }
  }

  function readSave() {
    return parseSave(readSaveText());
  }

  // components 的行构建器期望扁平字段；timeline 行本身把数据挂在 natural 下。
  function timelineRows(analysis) {
    const plans = new Map();
    for (const plan of analysis.berryPlan || []) plans.set(plan.k, plan);
    return (analysis.timeline || []).map((row) => {
      const parentMon = row.natural.parent && row.natural.parent.mon;
      const parentId = parentMon ? parentMon.id : null;
      const flat = {
        ...row,
        speciesId: row.natural.speciesId,
        speciesName: row.natural.speciesName,
        parentId,
        parentName: parentId == null ? "" : engine.nameOf(parentId),
        parentShiny: !!(parentMon && parentMon.shiny),
      };
      const plan = plans.get(row.k);
      if (plan) {
        flat.windowStart = plan.windowStart;
        flat.windowEnd = plan.windowEnd;
      }
      return flat;
    });
  }

  function keyOfElement(el) {
    if (!el) return null;
    if (el.dataset.k != null) return `k:${el.dataset.k}`;
    if (el.dataset.laid != null) return `laid:${el.dataset.laid}`;
    return null;
  }

  function resolveAnchor(target) {
    if (!(target instanceof Element)) return null;
    const el = target.closest("[data-k],[data-laid]");
    return el && shadow && shadow.contains(el) ? el : null;
  }

  function anchorForKey(key) {
    if (!shadow || !key) return null;
    const sep = key.indexOf(":");
    const field = key.slice(0, sep);
    const value = key.slice(sep + 1);
    for (const node of shadow.querySelectorAll(`[data-${field}]`)) {
      if (node.dataset[field] === value) return node;
    }
    return null;
  }

  // egg.pa 的形态未固定：数字、id 对象或 { mon } 都接受。
  function eggParent(egg) {
    const pa = egg && egg.pa;
    if (pa == null) return null;
    let id = null;
    let shiny = false;
    let name = "";
    if (typeof pa === "number" || (typeof pa === "string" && pa.trim() !== "")) {
      id = Number(pa);
    } else if (typeof pa === "object") {
      const mon = pa.mon && typeof pa.mon === "object" ? pa.mon : pa;
      if (mon.id != null) id = Number(mon.id);
      else if (pa.speciesId != null) id = Number(pa.speciesId);
      shiny = !!mon.shiny;
      if (typeof pa.name === "string") name = pa.name;
    }
    if (!Number.isFinite(id)) id = null;
    if (!name && id != null) name = engine.nameOf(id);
    if (!name) return null;
    return { id, name, shiny };
  }

  function laidTooltip(egg, index) {
    const shiny = !!egg.shiny;
    const id = egg.speciesId != null ? egg.speciesId : egg.id;
    const dex = id == null ? "" : `#${String(id).padStart(3, "0")}`;
    const meta = [dex, shiny ? "闪光" : "普通"].filter(Boolean).join(" · ");
    const art = components.assetUrl(shiny ? "shiny" : "mon", id);
    const hatch = egg.hatchAt != null
      ? `${view.formatWeekdayTime(egg.hatchAt)} 孵化`
      : "孵化时间未知";
    const remain = egg.remainingMs != null ? ` · 剩余 ${view.formatRemain(egg.remainingMs)}` : "";
    const parent = eggParent(egg);
    const mini = parent && parent.id != null
      ? `<img class="mini" src="${esc(components.assetUrl(parent.shiny ? "shiny" : "mon", parent.id))}" alt="">`
      : "";
    const parentRow = parent
      ? `<div class="tip-row"><span>亲本</span><b>${mini}${esc(parent.name)}（${parent.shiny ? "闪光" : "普通"}）</b></div>`
      : "";
    const name = egg.speciesName || (id == null ? "蛋" : engine.nameOf(id));
    return `<div class="tip">`
      + `<div class="tip-h">`
      + `<img class="tip-mon" src="${esc(art)}" alt="">`
      + `<div class="tip-name"><b>${esc(name)}</b>${meta ? `<em>${esc(meta)}</em>` : ""}</div>`
      + `${shiny ? `<span class="pill gold">闪光</span>` : ""}`
      + `</div>`
      + `<div class="tip-when">${esc(hatch)}${esc(remain)}</div>`
      + parentRow
      + `<div class="tip-foot">槽内第 ${esc(index + 1)} 颗 · 点击钉住</div>`
      + `</div>`;
  }

  function tipHtmlForKey(key) {
    if (!key) return "";
    if (key.startsWith("k:")) {
      const row = renderRows.get(key.slice(2));
      return row ? components.tooltip(row) : "";
    }
    if (key.startsWith("laid:")) {
      const index = Number(key.slice(5));
      const egg = renderEggs[index];
      return egg ? laidTooltip(egg, index) : "";
    }
    return "";
  }

  function positionTip(anchor) {
    const layer = shadow && shadow.querySelector("#tip-layer");
    const tip = layer && layer.firstElementChild;
    if (!layer || !tip || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    let top = rect.top - height - TIP_GAP;
    let below = false;
    if (top < TIP_MARGIN) {
      top = rect.bottom + TIP_GAP;
      below = true;
    }
    const maxTop = window.innerHeight - height - TIP_MARGIN;
    if (top > maxTop) top = Math.max(TIP_MARGIN, maxTop);
    let left = rect.left + rect.width / 2 - width / 2;
    const maxLeft = window.innerWidth - width - TIP_MARGIN;
    if (left < TIP_MARGIN) left = TIP_MARGIN;
    else if (left > maxLeft) left = Math.max(TIP_MARGIN, maxLeft);
    layer.style.left = `${Math.round(left)}px`;
    layer.style.top = `${Math.round(top)}px`;
    layer.classList.toggle("below", below);
  }

  function showTip(key, pinned) {
    if (!shadow || !key) return;
    const layer = shadow.querySelector("#tip-layer");
    const anchor = anchorForKey(key);
    if (!layer || !anchor) {
      hideTip();
      return;
    }
    const html = tipHtmlForKey(key);
    if (!html) {
      hideTip();
      return;
    }
    layer.innerHTML = html;
    const tip = layer.firstElementChild;
    if (pinned && tip) {
      const foot = tip.querySelector(".tip-foot");
      if (foot) foot.textContent = foot.textContent.replace("点击钉住", "已钉住 · Esc 取消");
    }
    layer.classList.add("on");
    positionTip(anchor);
    activeKey = key;
    if (pinned) pinnedKey = key;
  }

  function hideTip() {
    if (shadow) {
      const layer = shadow.querySelector("#tip-layer");
      if (layer) {
        layer.classList.remove("on");
        layer.innerHTML = "";
      }
    }
    activeKey = null;
  }

  function unpinAndHide() {
    pinnedKey = null;
    hideTip();
  }

  function refreshTipAfterRender() {
    const key = pinnedKey || activeKey;
    if (!key) return;
    const anchor = anchorForKey(key);
    if (!anchor) {
      unpinAndHide();
      return;
    }
    showTip(key, !!pinnedKey);
  }

  function footer(analysis) {
    const count = analysis.currentEggs.length;
    const parts = [`蛋槽 ${count}/${analysis.capacity}`];
    if (analysis.nextLayAt == null) {
      parts.push(!analysis.ditto || !analysis.parents.length ? "不会产蛋" : "蛋槽已满");
    } else {
      parts.push(`下一颗 ${view.formatWeekdayTime(analysis.nextLayAt)} 产出`);
    }
    if (analysis.timeline && analysis.timeline.length) {
      parts.push("孵化再 +4h", "以下为按当前亲本与 k 的预测");
    }
    return `<div class="foot">${esc(parts.join(" · "))}</div>`;
  }

  function gridView(analysis, rows) {
    if (!analysis) return `<div class="empty">没有找到存档</div>`;
    const cells = (rows || []).map((row) => components.eggCell(row)).join("");
    return cells ? `<div class="grid">${cells}</div>` : "";
  }

  function updateBar(analysis) {
    const stock = shadow.querySelector(".stock");
    if (!stock) return;
    if (!analysis) {
      stock.textContent = "";
      return;
    }
    const pending = analysis.pendingBx > 0
      ? ` · 待用 ${Math.min(4, analysis.pendingBx)}/4`
      : "";
    stock.textContent = `靛莓果 ${analysis.berryCount}${pending}`;
  }

  // 快捷项：当前培育屋能产的蛋物种（亲本的 eggId），顺带已有蛋槽里的物种。
  function quickSpeciesIds(analysis) {
    if (!analysis) return [];
    const ids = [];
    const add = (value) => {
      if (value == null) return;
      const id = Number(value);
      if (!Number.isFinite(id) || ids.includes(id)) return;
      ids.push(id);
    };
    for (const parent of analysis.parents || []) add(parent.eggId);
    for (const egg of analysis.currentEggs || []) add(egg.speciesId);
    return ids;
  }

  function speciesResultsHtml(save, analysis) {
    if (!save) return `<div class="empty">没有找到存档</div>`;
    const query = String(state.query || "").trim();
    if (!query) {
      const chips = components.quickChips(quickSpeciesIds(analysis), data.pokemon);
      return `<div class="res"><div class="res-line">输入名字或图鉴号，或选择当前可产物种</div>${chips}</div>`;
    }
    const results = view.searchSpecies(data.pokemon, query);
    if (!results.length) return `<div class="empty">没有找到这只宝可梦</div>`;
    // 名字完全相等优先于子串命中：输入「伊布」直接看伊布，而不是水伊布等一列。
    const exact = results.find((entry) => entry.name === query);
    if (results.length === 1 || exact) {
      const target = exact || results[0];
      const plan = engine.planFor(save, target.id, Date.now(), { scan: 5000 });
      return components.speciesCard(plan);
    }
    const chips = results.map((entry) => {
      const dex = `#${String(entry.id).padStart(3, "0")}`;
      return `<button class="chip" type="button" data-name="${esc(entry.name)}">${esc(entry.name)} ${esc(dex)}</button>`;
    }).join("");
    return `<div class="res">${chips}</div>`;
  }

  function speciesViewHtml(save, analysis) {
    return `<div class="species">`
      + components.searchBox(state.query)
      + `<div class="species-results">${speciesResultsHtml(save, analysis)}</div>`
      + `</div>`;
  }

  function render(saveArg) {
    if (!shadow || !panelOpen) return;
    const now = Date.now();
    const save = saveArg === undefined ? readSave() : saveArg;
    lastSaveKey = engine.saveSignature(save);
    let analysis = null;
    if (save) {
      try {
        analysis = engine.analyze(save, now, { lookahead: 60, scan: 3000 });
      } catch (error) {
        analysis = null;
      }
    }
    renderSave = save;
    renderAnalysis = analysis;
    const rows = analysis ? timelineRows(analysis) : [];
    renderRows = new Map(rows.map((row) => [String(row.k), row]));
    renderEggs = analysis && Array.isArray(analysis.currentEggs) ? analysis.currentEggs : [];
    const actionEl = shadow.querySelector(".action");
    const laidEl = shadow.querySelector(".laid-slot");
    const viewEl = shadow.querySelector(".view");
    const legendEl = shadow.querySelector(".legend-slot");
    const footEl = shadow.querySelector(".foot-slot");
    const timeBtn = shadow.querySelector('[data-view="time"]');
    const speciesBtn = shadow.querySelector('[data-view="species"]');
    if (timeBtn) timeBtn.classList.toggle("on", state.view === "time");
    if (speciesBtn) speciesBtn.classList.toggle("on", state.view === "species");

    // 视图切换与每秒重绘都保持各自视图的滚动位置；搜索框焦点与光标也保持。
    if (viewEl && renderedView) viewScroll[renderedView] = viewEl.scrollTop;
    const input = shadow.querySelector(".search-input");
    const hadFocus = !!(input && shadow.activeElement === input);
    const caret = hadFocus ? input.selectionStart : 0;

    if (state.view === "time") {
      if (actionEl) actionEl.innerHTML = components.actionBar(view.actionState(analysis, now));
      if (laidEl) laidEl.innerHTML = analysis ? components.laidStrip(analysis.currentEggs, now) : "";
      if (legendEl) legendEl.innerHTML = analysis ? components.legend() : "";
      if (footEl) footEl.innerHTML = analysis ? footer(analysis) : "";
      if (viewEl) viewEl.innerHTML = gridView(analysis, rows);
    } else {
      if (actionEl) actionEl.innerHTML = "";
      if (laidEl) laidEl.innerHTML = "";
      if (legendEl) legendEl.innerHTML = "";
      if (footEl) footEl.innerHTML = "";
      if (viewEl) viewEl.innerHTML = speciesViewHtml(save, analysis);
    }
    if (viewEl) viewEl.scrollTop = viewScroll[state.view] || 0;
    renderedView = state.view;

    if (hadFocus) {
      const next = shadow.querySelector(".search-input");
      if (next) {
        next.focus();
        try {
          next.setSelectionRange(caret, caret);
        } catch (error) {
          // 输入框不可选时忽略。
        }
      }
    }
    updateBar(analysis);
    refreshTipAfterRender();
  }

  function togglePanel(force) {
    panelOpen = force == null ? !panelOpen : force;
    if (!shadow) return;
    const panel = shadow.querySelector(".panel");
    const launch = shadow.querySelector(".launch");
    if (panel) panel.classList.toggle("open", panelOpen);
    if (launch) {
      launch.classList.toggle("open", panelOpen);
      launch.setAttribute("aria-expanded", String(panelOpen));
    }
    if (panelOpen) render();
    else unpinAndHide();
  }

  function mount() {
    if (host) return;
    host = document.createElement("div");
    host.id = "pokecatch-egg-lens-root";
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${STYLES}</style>
      <button class="launch" type="button" aria-expanded="false">🥚 蛋镜 <span class="local">LOCAL</span></button>
      <section class="panel" aria-label="PokeCatch 蛋镜">
        <div class="bar">
          <span class="brand">蛋镜</span><span class="local">LOCAL</span>
          <span class="push"></span>
          <span class="stock"></span>
          <button class="ghost" data-act="refresh" type="button" title="刷新">↻</button>
          <button class="ghost" data-act="close" type="button" title="关闭">✕</button>
        </div>
        <div class="seg">
          <button class="on" data-view="time" type="button">时间</button>
          <button data-view="species" type="button">按宝可梦</button>
        </div>
        <div class="action"></div>
        <div class="laid-slot"></div>
        <div class="view"></div>
        <div class="legend-slot"></div>
        <div class="foot-slot"></div>
      </section>
      <div id="tip-layer" aria-hidden="true"></div>`;

    shadow.querySelector(".launch").addEventListener("click", () => togglePanel(true));
    shadow.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const action = target.closest("[data-act]");
      if (action) {
        if (action.dataset.act === "close") togglePanel(false);
        else render();
      }
      const seg = target.closest("[data-view]");
      if (seg) {
        const next = seg.dataset.view;
        if ((next === "time" || next === "species") && state.view !== next) {
          state.view = next;
          unpinAndHide();
          render();
        }
        return;
      }
      const chip = target.closest(".chip");
      if (chip && state.view === "species") {
        // 快捷项无 data-name，取按钮文字；多结果项带完整名字。
        const name = chip.dataset.name || chip.textContent.trim();
        if (name) {
          state.query = name;
          render();
          const input = shadow.querySelector(".search-input");
          if (input) {
            input.focus();
            try {
              input.setSelectionRange(input.value.length, input.value.length);
            } catch (error) {
              // 输入框不可选时忽略。
            }
          }
        }
        return;
      }
      const anchor = resolveAnchor(target);
      if (!anchor) {
        unpinAndHide();
        return;
      }
      const key = keyOfElement(anchor);
      if (!key) return;
      if (pinnedKey === key) unpinAndHide();
      else {
        pinnedKey = key;
        showTip(key, true);
      }
    });

    shadow.addEventListener("pointerover", (event) => {
      if (pinnedKey) return;
      const anchor = resolveAnchor(event.target);
      if (!anchor) return;
      const key = keyOfElement(anchor);
      if (!key || key === activeKey) return;
      showTip(key, false);
    });

    shadow.addEventListener("pointerout", (event) => {
      if (pinnedKey) return;
      const anchor = resolveAnchor(event.target);
      if (!anchor) return;
      if (event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget)) return;
      const key = keyOfElement(anchor);
      if (key === activeKey) hideTip();
    });

    // 搜索输入只换结果区，不重建输入框，避免每敲一个字就丢焦点。
    shadow.addEventListener("input", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || !target.classList.contains("search-input")) return;
      if (state.view !== "species") return;
      state.query = target.value;
      const resultsEl = shadow.querySelector(".species-results");
      if (resultsEl) resultsEl.innerHTML = speciesResultsHtml(renderSave, renderAnalysis);
    });

    const viewEl = shadow.querySelector(".view");
    if (viewEl) {
      viewEl.addEventListener("scroll", () => {
        if (pinnedKey) {
          const anchor = anchorForKey(pinnedKey);
          if (anchor) positionTip(anchor);
        } else {
          hideTip();
        }
      }, { passive: true });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && (pinnedKey || activeKey)) unpinAndHide();
    });

    document.addEventListener("click", (event) => {
      if (!pinnedKey) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (path.includes(host)) return;
      unpinAndHide();
    });

    // 图片 404 兜底：捕获阶段接住 shadow 内所有 IMG 的 error，换成首字徽章。
    shadow.addEventListener("error", (event) => {
      const target = event.target;
      if (!target || target.tagName !== "IMG" || !shadow.contains(target)) return;
      const alt = (target.getAttribute("alt") || "").trim();
      const label = alt ? Array.from(alt)[0] : "?";
      const classes = target.getAttribute("class");
      const span = document.createElement("span");
      span.className = classes ? `img-fallback ${classes}` : "img-fallback";
      span.textContent = label;
      span.title = alt || "图片";
      if (target.parentNode) target.parentNode.replaceChild(span, target);
    }, true);
  }

  function tick() {
    if (!shadow || !panelOpen || document.visibilityState === "hidden") return;
    const text = readSaveText();
    if (text === lastSaveText) return;
    const save = parseSave(text);
    if (engine.saveSignature(save) === lastSaveKey) return;
    render(save);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
  document.addEventListener("visibilitychange", () => {
    // 回到前台强制刷新一次，补上隐藏期间的时间与“剩余”显示。
    if (document.visibilityState === "visible") render();
  });
  setInterval(tick, POLL_MS);
})();
