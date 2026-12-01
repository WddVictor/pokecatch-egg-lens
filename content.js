(function () {
  if (window.__pokecatchEggLens) return;
  window.__pokecatchEggLens = true;

  const engine = self.PokecatchEggEngine.create(self.PokecatchEggData);
  const view = self.PokecatchEggView;
  const components = self.PokecatchEggComponents.create(view);
  const STYLES = self.PokecatchEggStyles || "";
  const SAVE_KEY = "gachamon-save-v1";

  let host = null;
  let shadow = null;
  let panelOpen = false;
  let lastSaveText = "";

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));

  function readSave() {
    let text = "";
    try {
      text = localStorage.getItem(SAVE_KEY) || "";
    } catch (error) {
      text = "";
    }
    lastSaveText = text;
    if (!text) return null;
    try {
      return engine.readSave(text);
    } catch (error) {
      return null;
    }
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

  function gridView(analysis) {
    if (!analysis) return `<div class="empty">没有找到存档</div>`;
    const cells = timelineRows(analysis).map((row) => components.eggCell(row)).join("");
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

  function render() {
    if (!shadow || !panelOpen) return;
    const now = Date.now();
    const save = readSave();
    let analysis = null;
    if (save) {
      try {
        analysis = engine.analyze(save, now, { lookahead: 60, scan: 3000 });
      } catch (error) {
        analysis = null;
      }
    }
    const actionEl = shadow.querySelector(".action");
    const laidEl = shadow.querySelector(".laid-slot");
    const viewEl = shadow.querySelector(".view");
    const legendEl = shadow.querySelector(".legend-slot");
    const footEl = shadow.querySelector(".foot-slot");
    if (actionEl) actionEl.innerHTML = components.actionBar(view.actionState(analysis, now));
    if (laidEl) laidEl.innerHTML = analysis ? components.laidStrip(analysis.currentEggs, now) : "";
    if (legendEl) legendEl.innerHTML = analysis ? components.legend() : "";
    if (footEl) footEl.innerHTML = analysis ? footer(analysis) : "";
    const scrollTop = viewEl ? viewEl.scrollTop : 0;
    if (viewEl) {
      viewEl.innerHTML = gridView(analysis);
      viewEl.scrollTop = scrollTop;
    }
    updateBar(analysis);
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
      </section>`;

    shadow.querySelector(".launch").addEventListener("click", () => togglePanel(true));
    shadow.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const action = target.closest("[data-act]");
      if (action) {
        if (action.dataset.act === "close") togglePanel(false);
        else render();
      }
    });
  }

  function tick() {
    if (!shadow || !panelOpen) return;
    let text = "";
    try {
      text = localStorage.getItem(SAVE_KEY) || "";
    } catch (error) {
      return;
    }
    if (text !== lastSaveText) render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
  setInterval(tick, 1000);
})();
