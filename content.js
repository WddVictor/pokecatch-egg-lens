(function () {
  if (window.__pokecatchEggLens) return;
  window.__pokecatchEggLens = true;

  const engine = self.PokecatchEggEngine.create(self.PokecatchEggData);
  const dex = self.PokecatchDexPlanner.create(self.PokecatchEggData);
  const acquisition = self.PokecatchDexAcquisition.create(self.PokecatchEggData.pokemon);
  const dexRegions = self.PokecatchDexAcquisition.REGION_NAMES;
  const view = self.PokecatchEggView;
  const components = self.PokecatchEggComponents.create(view);
  const EGG_ART = components.assetUrl("egg").replace(/["\\]/g, "\\$&");
  const STYLES = (self.PokecatchEggStyles || "").replace("__EGG_LENS_EGG__", () => EGG_ART);
  const SAVE_KEY = "gachamon-save-v1";
  const POLL_MS = 2000;

  let host = null;
  let shadow = null;
  let screen = null;
  let lastSaveText = "";
  let lastSave = null;
  let lastSaveKey = "";
  let lastDexHour = null;
  let lastDexHtml = "";
  let renderRows = new Map();
  let incubatingEggs = [];
  let activeKey = null;
  let pinnedKey = null;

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
    try {
      lastSave = text ? engine.readSave(text) : null;
    } catch (error) {
      lastSave = null;
    }
    return lastSave;
  }

  function readSave() {
    const text = readSaveText();
    return text === lastSaveText ? lastSave : parseSave(text);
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
      const egg = incubatingEggs[index];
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

  function renderEggs(save) {
    const now = Date.now();
    lastSaveKey = engine.saveSignature(save);
    let analysis = null;
    if (save) {
      try {
        analysis = engine.analyze(save, now, { lookahead: 60, scan: 3000 });
      } catch (error) {
        analysis = null;
      }
    }
    const rows = analysis ? timelineRows(analysis) : [];
    renderRows = new Map(rows.map((row) => [String(row.k), row]));
    incubatingEggs = analysis && Array.isArray(analysis.currentEggs) ? analysis.currentEggs : [];
    const actionEl = shadow.querySelector(".action");
    const laidEl = shadow.querySelector(".laid-slot");
    const viewEl = shadow.querySelector(".view");
    const legendEl = shadow.querySelector(".legend-slot");
    const footEl = shadow.querySelector(".foot-slot");
    const scrollTop = viewEl?.scrollTop ?? 0;

    if (actionEl) actionEl.innerHTML = components.actionBar(view.actionState(analysis, now));
    if (laidEl) laidEl.innerHTML = analysis ? components.laidStrip(analysis.currentEggs, now) : "";
    if (legendEl) legendEl.innerHTML = analysis ? components.legend() : "";
    if (footEl) footEl.innerHTML = analysis ? footer(analysis) : "";
    if (viewEl) {
      viewEl.innerHTML = gridView(analysis, rows);
      viewEl.scrollTop = scrollTop;
    }
    updateBar(analysis);
    refreshTipAfterRender();
  }

  function renderDex(save) {
    const now = new Date();
    lastDexHour = now.getHours();
    let summary = null;
    const region = shadow.querySelector(".dex-filter-region");
    try {
      summary = dex.analyze(save, now.getTime(), screen === "dex" ? region.value : undefined);
    } catch (error) {
      // 保留入口，让存档恢复或升级格式后可以重新计算。
    }
    const badge = shadow.querySelector(".dex-badge");
    badge.hidden = !summary;
    if (summary) badge.textContent = `可补 ${summary.readyCount} 格`;

    if (screen !== "dex") return;
    const filters = shadow.querySelector(".dex-filters");
    filters.hidden = !summary;
    const html = components.dexChecklist(summary, summary ? acquisition.missing(save, summary.regionKey, now.getTime()) : []);
    if (html === lastDexHtml) return;
    const list = shadow.querySelector(".dex-view");
    const scrollTop = list.scrollTop;
    const results = list.querySelector(".dex-results");
    const opened = new Set([...results.querySelectorAll(".dex-species[open]")].map(({ dataset }) => dataset.id));
    results.innerHTML = html;
    for (const detail of results.querySelectorAll(".dex-species")) detail.open = opened.has(detail.dataset.id);
    filterDex();
    list.scrollTop = scrollTop;
    lastDexHtml = html;
  }

  function filterDex() {
    const query = shadow.querySelector(".dex-filter-query").value.trim().replace(/^#/, "");
    const rows = shadow.querySelectorAll(".dex-species");
    let matches = 0;
    for (const row of rows) {
      row.hidden = !row.dataset.search.includes(query);
      if (!row.hidden) matches++;
    }
    const empty = shadow.querySelector(".dex-no-matches");
    if (empty) empty.hidden = !query || !rows.length || matches > 0;
  }

  function render(save = readSave()) {
    if (screen === "eggs") renderEggs(save);
    else if (screen) renderDex(save);
  }

  function showScreen(next) {
    unpinAndHide();
    screen = next;
    const panel = shadow.querySelector(".panel");
    const launch = shadow.querySelector(".launch");
    panel.classList.toggle("open", !!screen);
    launch.classList.toggle("open", !!screen);
    launch.setAttribute("aria-expanded", String(!!screen));
    if (!screen) {
      launch.focus({ preventScroll: true });
      return;
    }

    panel.dataset.screen = screen;
    const title = screen === "eggs" ? "蛋镜" : (screen === "dex" ? "图鉴补全" : "助手");
    shadow.querySelector(".brand").textContent = title;
    panel.setAttribute("aria-label", title);
    shadow.querySelector(".assistant-menu").hidden = screen !== "menu";
    shadow.querySelector(".egg-view").hidden = screen !== "eggs";
    shadow.querySelector(".dex-view").hidden = screen !== "dex";
    shadow.querySelector(".stock").hidden = screen !== "eggs";
    const back = shadow.querySelector('[data-act="back"]');
    back.hidden = screen === "menu";
    shadow.querySelector('[data-act="refresh"]').hidden = screen === "menu";
    render();
    const focus = screen === "menu" ? shadow.querySelector('[data-act="show-eggs"]') : back;
    focus.focus({ preventScroll: true });
  }

  function mount() {
    if (host) return;
    host = document.createElement("div");
    host.id = "pokecatch-egg-lens-root";
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${STYLES}</style>
      <button class="launch" type="button" aria-expanded="false" aria-controls="assistant-panel">助手</button>
      <section class="panel" id="assistant-panel" aria-label="助手">
        <div class="bar">
          <button class="ghost" data-act="back" type="button" title="返回" aria-label="返回" hidden>‹</button>
          <span class="brand">助手</span>
          <span class="push"></span>
          <span class="stock" hidden></span>
          <button class="ghost" data-act="refresh" type="button" title="刷新" aria-label="刷新" hidden>↻</button>
          <button class="ghost" data-act="close" type="button" title="关闭" aria-label="关闭">✕</button>
        </div>
        <div class="assistant-menu">
          <button class="assistant-choice" data-act="show-eggs" type="button">蛋镜</button>
          <button class="assistant-choice" data-act="show-dex" type="button">
            <span>图鉴补全</span><span class="dex-badge" hidden></span>
          </button>
        </div>
        <div class="egg-view" hidden>
          <div class="action"></div>
          <div class="laid-slot"></div>
          <div class="view"></div>
          <div class="legend-slot"></div>
          <div class="foot-slot"></div>
        </div>
        <div class="dex-view" hidden>
          <div class="dex-filters" hidden>
            <select class="dex-filter-region" aria-label="图鉴地区">
              <option value="">当前地区</option>
              ${Object.entries(dexRegions).map(([key, name]) => `<option value="${esc(key)}">${esc(name)}</option>`).join("")}
            </select>
            <input class="dex-filter-query" type="search" aria-label="搜索缺失宝可梦" placeholder="搜索缺失宝可梦 / 编号">
          </div>
          <div class="dex-results"></div>
        </div>
      </section>
      <div id="tip-layer" aria-hidden="true"></div>`;

    shadow.querySelector(".launch").addEventListener("click", () => showScreen("menu"));
    shadow.querySelector(".dex-filter-query").addEventListener("input", filterDex);
    shadow.querySelector(".dex-filter-region").addEventListener("change", () => render());
    shadow.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const action = target.closest("[data-act]");
      if (action) {
        switch (action.dataset.act) {
          case "close": showScreen(null); break;
          case "back": showScreen("menu"); break;
          case "show-eggs": showScreen("eggs"); break;
          case "show-dex": showScreen("dex"); break;
          case "refresh":
            unpinAndHide();
            render();
            break;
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
    if (!screen || document.visibilityState === "hidden") return;
    const text = readSaveText();
    const changed = text !== lastSaveText;
    if (screen === "eggs") {
      if (!changed) return;
      const save = parseSave(text);
      if (engine.saveSignature(save) !== lastSaveKey) renderEggs(save);
    } else if (changed || new Date().getHours() !== lastDexHour) {
      renderDex(changed ? parseSave(text) : lastSave);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
  document.addEventListener("visibilitychange", () => {
    // 回到前台强制刷新一次，补上隐藏期间的时间与“剩余”显示。
    if (screen && document.visibilityState === "visible") render();
  });
  setInterval(tick, POLL_MS);
})();
