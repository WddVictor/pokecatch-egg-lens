(function () {
  if (window.__pokecatchEggLens) return;
  window.__pokecatchEggLens = true;

  const engine = self.PokecatchEggEngine.create(self.PokecatchEggData);
  let host = null;
  let shadow = null;
  let panelOpen = false;
  let activeTab = "current";
  let lastSaveText = "";
  let lastRenderAt = 0;

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));

  const pct = (rate) => `${(rate * 100).toFixed(rate < 0.01 ? 3 : 2)}%`;

  const fmtTime = (ms) => {
    if (ms == null || !Number.isFinite(ms)) return "—";
    return new Date(ms).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const fmtRemain = (ms) => {
    if (ms == null) return "—";
    if (ms <= 0) return "可孵化";
    const total = Math.floor(ms / 60000);
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h ? `${h}小时${m}分` : `${m}分`;
  };

  const badge = (on, onText = "是", offText = "否") =>
    `<span class="badge ${on ? "yes" : "no"}">${on ? onText : offText}</span>`;

  function readSave() {
    try {
      const text = localStorage.getItem("gachamon-save-v1");
      lastSaveText = text || "";
      return engine.readSave(text);
    } catch (error) {
      return null;
    }
  }

  function eventLine(label, info, showModes = false) {
    if (!info) return `<div class="row muted"><span>${label}</span><span>扫描范围内没有</span></div>`;
    const modes = showModes
      ? `<br>${badge(info.natural.shiny, "自然闪", "自然否")} ${badge(info.berry.shiny, "喂果闪", "喂果否")}`
      : "";
    return `<div class="row"><span>${label}</span><span><b>k=${info.k}</b> · ${fmtTime(info.at)} · ${esc(info.natural.speciesName)}${modes}</span></div>`;
  }

  function currentTab(analysis) {
    if (!analysis || analysis.error) {
      return `<div class="empty">${esc(analysis?.error || "没有找到存档")}</div>`;
    }
    const eggs = analysis.currentEggs.length
      ? analysis.currentEggs.map((egg) => `
        <div class="egg">
          <div class="egg-main">
            <div class="egg-name">${esc(egg.speciesName)} <span class="dex">#${String(egg.speciesId).padStart(3, "0")}</span></div>
            <div class="egg-sub">k=${egg.k ?? "—"} ${egg.sp ? `· 亲本闪光 sp=${esc(egg.sp)}` : "· 普通亲本"} ${egg.bx ? "· 谜芝果" : ""}</div>
          </div>
          <div class="egg-right">
            ${badge(egg.shiny, "闪光", "非闪光")}
            <div class="egg-sub">${egg.ready ? "可孵化" : `剩 ${fmtRemain(egg.remainingMs)}`}</div>
          </div>
        </div>`).join("")
      : `<div class="empty">当前没有蛋</div>`;

    const parentNames = analysis.parents.map((row) => esc(engine.nameOf(row.mon.id))).join("、") || "无";
    return `
      <div class="summary">
        <div><b>${analysis.parents.length}</b><span>产蛋亲本</span></div>
        <div><b>${analysis.currentEggs.length}/${analysis.capacity}</b><span>蛋槽</span></div>
        <div><b>${analysis.berryCount}</b><span>谜芝果</span></div>
        <div><b>${analysis.pendingBx}</b><span>待用加成</span></div>
      </div>
      <div class="note">亲本：${parentNames}${analysis.ditto ? " · 百变怪已就位" : " · 没有百变怪"}</div>
      ${analysis.paused ? `<div class="warn">蛋槽已满，产蛋暂停</div>` : ""}
      <h3>当前蛋</h3>
      ${eggs}
      <div class="foot">只读本地存档；不调用 egg_open，不向服务器发请求。</div>`;
  }

  function slotCard(row) {
    return `
      <div class="slot">
        <div class="slot-head">
          <div>
            <b>${esc(engine.nameOf(row.mon.id))}</b>
            <span class="dex">#${String(row.mon.id).padStart(3, "0")}</span>
          </div>
          ${row.shinyParent ? `<span class="badge yes">闪光亲本</span>` : `<span class="badge no">普通亲本</span>`}
        </div>
        <div class="slot-egg">蛋 → <b>${esc(row.speciesName)}</b> <span class="dex">#${String(row.speciesId).padStart(3, "0")}</span></div>
        <div class="rates">
          <span>自然 ${pct(row.naturalRate)}</span>
          <span>喂果 ${pct(row.berryRate)}</span>
        </div>
        ${eventLine("下次选中", row.nextSelection, true)}
        ${eventLine("自然蛋闪", row.firstNatural)}
        ${eventLine("喂果单闪", row.firstBerry)}
      </div>`;
  }

  function slotsTab(analysis) {
    if (!analysis || analysis.error) {
      return `<div class="empty">${esc(analysis?.error || "没有找到存档")}</div>`;
    }
    const cards = analysis.slots.map(slotCard).join("");
    const ditto = analysis.ditto
      ? `<div class="slot ditto"><div class="slot-head"><div><b>百变怪</b><span class="dex">#132</span></div><span class="badge yes">孵化条件</span></div><div class="slot-egg">不产蛋；只负责让培育屋开始产蛋。</div></div>`
      : `<div class="warn">培育屋里没有百变怪，当前不会产蛋。</div>`;
    return `
      <div class="note">每个槽位按“这只会被选中为亲本”时计算；选择顺序是当前培育屋的非百变怪顺序。</div>
      ${cards}${ditto}
      <div class="foot">“自然”= 不喂谜芝果；“喂果”= 下一颗蛋带 bx=1。</div>`;
  }

  function timelineTab(analysis) {
    if (!analysis || analysis.error) {
      return `<div class="empty">${esc(analysis?.error || "没有找到存档")}</div>`;
    }
    if (!analysis.timeline.length) {
      return `<div class="empty">当前没有可预测的后续蛋（可能没有百变怪或蛋槽已满）。</div>`;
    }
    const rows = analysis.timeline.slice(0, 20).map((row) => `
      <tr>
        <td>${row.k}</td>
        <td>${fmtTime(row.layAt)}</td>
        <td>${fmtTime(row.hatchAt)}</td>
        <td>${esc(engine.nameOf(row.natural.parent.mon.id))}<br><span class="dex">→ ${esc(row.natural.speciesName)}</span></td>
        <td>${badge(row.natural.shiny)}</td>
        <td>${badge(row.berry.shiny)}</td>
      </tr>`).join("");
    return `
      <div class="note">
        下一次产蛋：${analysis.nextLayAt == null ? "暂停" : fmtTime(analysis.nextLayAt)}
        ${analysis.pendingBx ? ` · 已有 ${analysis.pendingBx} 个待用加成` : ""}
      </div>
      <table>
        <thead><tr><th>k</th><th>产蛋</th><th>孵化</th><th>亲本 → 蛋</th><th>自然</th><th>喂果</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="foot">按 4 小时一颗、蛋槽有空计算；“自然”和“喂果”是两种假设。</div>`;
  }

  function berryTab(analysis) {
    if (!analysis || analysis.error) {
      return `<div class="empty">${esc(analysis?.error || "没有找到存档")}</div>`;
    }
    const natural = analysis.nextNatural
      ? `k=${analysis.nextNatural.k} · ${fmtTime(analysis.nextNatural.at)} · ${esc(analysis.nextNatural.natural.speciesName)}`
      : "扫描范围内没有";
    const berry = analysis.nextBerry
      ? `k=${analysis.nextBerry.k} · ${fmtTime(analysis.nextBerry.at)} · ${esc(analysis.nextBerry.berry.speciesName)}`
      : "扫描范围内没有";
    const plan = analysis.berryPlan.length
      ? analysis.berryPlan.slice(0, 6).map((row) => `
        <div class="plan">
          <div><b>${esc(row.speciesName)}</b> · k=${row.k}</div>
          <div class="muted">在 ${fmtTime(row.windowStart)} 之后、${fmtTime(row.windowEnd)} 之前喂 1 个谜芝果</div>
          <div class="muted">预计 ${fmtTime(row.hatchAt)} 孵化</div>
        </div>`).join("")
      : `<div class="empty">未来 ${analysis.timeline.length} 颗蛋里没有“自然不闪、喂果变闪”的目标。</div>`;
    return `
      <div class="berry-head">
        <div><b>${analysis.berryCount}</b><span>谜芝果库存</span></div>
        <div><b>${analysis.pendingBx}</b><span>待用加成</span></div>
      </div>
      <div class="row"><span>下一次自然闪</span><span>${natural}</span></div>
      <div class="row"><span>下一次喂果闪</span><span>${berry}</span></div>
      <h3>喂果方案</h3>
      ${plan}
      <div class="foot">谜芝果只影响下一颗产出的蛋；如果已有待用加成，会先消耗库存加成。</div>`;
  }

  function bodyFor(analysis) {
    if (activeTab === "slots") return slotsTab(analysis);
    if (activeTab === "timeline") return timelineTab(analysis);
    if (activeTab === "berry") return berryTab(analysis);
    return currentTab(analysis);
  }

  function render() {
    if (!shadow || !panelOpen) return;
    const save = readSave();
    const analysis = save ? engine.analyze(save, Date.now(), { lookahead: 60, scan: 3000 }) : null;
    const body = shadow.querySelector(".egg-lens-body");
    const scrollTop = body ? body.scrollTop : 0;
    const content = bodyFor(analysis);
    if (body) {
      body.innerHTML = content;
      body.scrollTop = scrollTop;
    } else {
      shadow.querySelector(".egg-lens-panel").insertAdjacentHTML(
        "beforeend",
        `<div class="egg-lens-body">${content}</div>`
      );
    }
    shadow.querySelectorAll(".egg-lens-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.tab === activeTab);
    });
    lastRenderAt = Date.now();
  }

  function togglePanel(force) {
    panelOpen = force == null ? !panelOpen : force;
    if (!shadow) return;
    const panel = shadow.querySelector(".egg-lens-panel");
    const button = shadow.querySelector(".egg-lens-button");
    panel.classList.toggle("open", panelOpen);
    button.classList.toggle("open", panelOpen);
    button.setAttribute("aria-expanded", String(panelOpen));
    if (panelOpen) render();
  }

  function mount() {
    if (host) return;
    host = document.createElement("div");
    host.id = "pokecatch-egg-lens-root";
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .egg-lens-button {
          position: fixed; right: 18px; bottom: 86px; z-index: 2147483646;
          border: 1px solid #d8b45a; border-radius: 999px;
          background: linear-gradient(145deg, #242735, #15161d);
          color: #f5e4b8; font: 600 13px/1.2 system-ui, -apple-system, "PingFang SC", sans-serif;
          padding: 10px 15px; cursor: pointer; box-shadow: 0 8px 28px rgba(0,0,0,.45);
        }
        .egg-lens-button:hover { filter: brightness(1.15); }
        .egg-lens-button.open { display: none; }
        .egg-lens-panel {
          position: fixed; right: 18px; bottom: 86px; z-index: 2147483647;
          width: min(470px, calc(100vw - 36px)); max-height: min(78vh, calc(100vh - 110px));
          display: none; flex-direction: column;
          border: 1px solid #6a5321; border-radius: 16px;
          background: #14161c; color: #e9e9ee;
          box-shadow: 0 18px 60px rgba(0,0,0,.62);
          font: 12px/1.45 system-ui, -apple-system, "PingFang SC", sans-serif;
          overflow: hidden;
        }
        .egg-lens-panel.open { display: flex; }
        .egg-lens-head {
          display: flex; align-items: center; gap: 10px;
          padding: 12px 14px 10px; border-bottom: 1px solid #2a2c35;
          background: linear-gradient(180deg, #1c1f29, #15171e);
        }
        .egg-lens-title { font-size: 15px; font-weight: 700; color: #f4dfac; letter-spacing: .02em; }
        .local {
          font-size: 9px; font-weight: 800; letter-spacing: .08em;
          color: #8be9b2; border: 1px solid #2f6b4b; border-radius: 999px;
          padding: 2px 6px; background: #10261c;
        }
        .egg-lens-head .spacer { flex: 1; }
        .egg-lens-close, .egg-lens-refresh {
          border: 0; background: transparent; color: #a8aab4;
          cursor: pointer; font-size: 14px; padding: 4px 6px;
        }
        .egg-lens-close:hover, .egg-lens-refresh:hover { color: #fff; }
        .egg-lens-tabs { display: flex; gap: 4px; padding: 8px 10px 0; border-bottom: 1px solid #2a2c35; }
        .egg-lens-tab {
          border: 0; background: transparent; color: #8e919c; cursor: pointer;
          padding: 7px 9px; border-radius: 8px 8px 0 0; font: inherit;
        }
        .egg-lens-tab.active { color: #f4dfac; background: #222531; }
        .egg-lens-body { padding: 12px 14px 16px; overflow: auto; }
        h3 { margin: 15px 0 7px; font-size: 12px; color: #c9b06c; font-weight: 700; }
        .summary, .berry-head {
          display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; margin-bottom: 10px;
        }
        .berry-head { grid-template-columns: repeat(2, 1fr); }
        .summary > div, .berry-head > div {
          background: #1c1f28; border: 1px solid #2c2f3a; border-radius: 10px;
          padding: 8px 6px; text-align: center;
        }
        .summary b, .berry-head b { display: block; font-size: 16px; color: #f4dfac; }
        .summary span, .berry-head span { display: block; font-size: 10px; color: #9699a5; }
        .note, .foot, .muted { color: #9699a5; }
        .note { margin: 8px 0 2px; }
        .foot { margin-top: 14px; padding-top: 10px; border-top: 1px solid #2a2c35; font-size: 10px; }
        .warn { color: #ffcf6b; background: #2c2312; border: 1px solid #5b471e; border-radius: 9px; padding: 7px 9px; margin: 8px 0; }
        .egg, .slot, .plan {
          background: #1b1e27; border: 1px solid #2d303b; border-radius: 11px;
          padding: 9px 10px; margin: 8px 0;
        }
        .egg { display: flex; gap: 10px; align-items: center; justify-content: space-between; }
        .egg-right { text-align: right; }
        .egg-name { font-size: 14px; font-weight: 700; color: #f1f1f4; }
        .egg-sub { font-size: 10px; color: #9699a5; margin-top: 3px; }
        .dex { color: #858896; font-size: 10px; }
        .badge {
          display: inline-block; border-radius: 999px; padding: 1px 7px;
          font-size: 10px; font-weight: 700; white-space: nowrap;
        }
        .badge.yes { color: #9af5bd; background: #12301f; border: 1px solid #2f7650; }
        .badge.no { color: #8e919c; background: #20232c; border: 1px solid #343744; }
        .slot-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .slot-head b { font-size: 13px; }
        .slot-egg { margin-top: 5px; color: #c9cbd5; }
        .rates { display: flex; gap: 10px; color: #9699a5; font-size: 10px; margin: 4px 0 6px; }
        .row { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; color: #b9bbc5; }
        .row span:last-child { text-align: right; }
        .row.muted { color: #777a86; }
        .ditto { border-style: dashed; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th { color: #8f929e; font-weight: 600; text-align: left; padding: 4px 3px; border-bottom: 1px solid #2d303b; }
        td { padding: 5px 3px; border-bottom: 1px solid #242731; vertical-align: top; }
        td:nth-child(1), td:nth-child(5), td:nth-child(6) { white-space: nowrap; }
        .empty { color: #9699a5; padding: 12px 0; text-align: center; }
        .plan { font-size: 11px; }
        .plan b { color: #f4dfac; }
      </style>
      <button class="egg-lens-button" type="button" aria-expanded="false">🥚 蛋镜 <span class="local">LOCAL</span></button>
      <section class="egg-lens-panel" aria-label="PokeCatch 蛋镜">
        <div class="egg-lens-head">
          <span class="egg-lens-title">蛋镜</span>
          <span class="local">LOCAL ONLY</span>
          <span class="spacer"></span>
          <button class="egg-lens-refresh" type="button" title="刷新">↻</button>
          <button class="egg-lens-close" type="button" title="关闭">✕</button>
        </div>
        <nav class="egg-lens-tabs">
          <button class="egg-lens-tab active" data-tab="current" type="button">当前</button>
          <button class="egg-lens-tab" data-tab="slots" type="button">槽位</button>
          <button class="egg-lens-tab" data-tab="timeline" type="button">时间线</button>
          <button class="egg-lens-tab" data-tab="berry" type="button">谜芝果</button>
        </nav>
        <div class="egg-lens-body"></div>
      </section>`;

    shadow.querySelector(".egg-lens-button").addEventListener("click", () => togglePanel(true));
    shadow.querySelector(".egg-lens-close").addEventListener("click", () => togglePanel(false));
    shadow.querySelector(".egg-lens-refresh").addEventListener("click", () => render());
    shadow.querySelectorAll(".egg-lens-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        activeTab = tab.dataset.tab;
        render();
      });
    });
  }

  function tick() {
    if (!shadow) return;
    const text = localStorage.getItem("gachamon-save-v1");
    if (!panelOpen && text === lastSaveText) return;
    if (!panelOpen || Date.now() - lastRenderAt > 900) render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
  setInterval(tick, 1000);
})();
