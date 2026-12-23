(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchNativeTeamEstimates = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TEAM_SELECTOR = [
    "#screen-underground.active .ug-bay.idle .ug-slots",
    "#screen-underground.active .ug-bay:not(.idle) .ug-sac",
    "#screen-raid.active #candy-root .cr-team-h",
    "#screen-raid.active #bloc-root .bb-tiles",
    "#screen-raid.active [data-mr-team]",
    "#screen-map.active [data-lz-team]",
    "#screen-map.active [data-lg-team]",
  ].join(", ");

  function spots(document) {
    return [...document.querySelectorAll(TEAM_SELECTOR)].flatMap(anchor => {
      if (anchor.closest("[hidden]")) return [];
      const expedition = anchor.matches(".ug-sac");
      if (expedition || anchor.matches(".ug-slots")) {
        const bay = Number(anchor.closest(".ug-bay").dataset.bay);
        return [{ anchor, kind: `under:${bay}`, bay, expedition }];
      }
      if (anchor.matches(".cr-team-h")) return [{ anchor, kind: "candy", inside: true }];
      if (anchor.matches(".bb-tiles")) return [{ anchor, kind: "bloc" }];
      const { mrTeam, mrTier, lzTeam, lzTier, lzChroma, lgTeam } = anchor.dataset;
      if (lgTeam) {
        const tier = Number(anchor.closest(".lg-elite")?.querySelector("[data-league][data-tier]")?.dataset.tier);
        return tier > 0 ? [{ anchor, kind: `league:${lgTeam}`, tier }] : [];
      }
      const zone = Number(mrTeam ?? lzTeam);
      const tier = Number(mrTier ?? (lzChroma ? 6 : lzTier ?? 0));
      const details = anchor.closest(".mp-det");
      if (tier === 0 && details?.querySelector("button.mp-go[data-zone]:disabled")) return [];
      const boss = Number(details?.querySelector("[data-lz-elite]")?.dataset.lzElite) || zone;
      return [{ anchor, kind: `zone:${zone}`, tier, boss }];
    });
  }

  function metrics(kind, entry, samples) {
    if (kind === "candy") return Number.isFinite(entry?.score)
      ? ["助手预估", `相对强度 ${Math.round(entry.score)}`] : null;
    if (kind === "bloc") {
      const result = entry?.prediction;
      if (!result) return null;
      const rainbow = result.items?.["mystery-candy"] || 0;
      const colored = Object.entries(result.items || {}).reduce((sum, [key, count]) =>
        key.startsWith("taste-") ? sum + count : sum, 0);
      const end = result.allKo ? "全队被击倒" : `${result.label} 剩余 ${result.pct}%`;
      return ["助手预估", `打空 ${result.step} 条血条`,
        [end, colored && `方块 ×${colored}`, rainbow && `彩虹 ×${rainbow}`].filter(Boolean).join(" · ")];
    }
    if (kind.startsWith("under:")) return Number.isFinite(entry?.median)
      ? ["助手模拟", `中位 ${entry.median} 层`, `P10–P90 ${entry.p10}–${entry.p90} 层${samples ? ` · ${samples} 局` : ""}`] : null;
    const league = kind.startsWith("league:");
    const count = league ? entry?.clears : entry?.wins;
    const seeds = entry?.seeds;
    if (!Number.isInteger(seeds) || seeds < 1 || !Number.isInteger(count) || count < 0 || count > seeds) return null;
    const rate = Math.round(count * 1000 / seeds) / 10;
    return ["助手模拟", `${league ? "全通率" : "胜率"} ${rate}%`, `${count}/${seeds} 局`];
  }

  function expeditionMetrics(record) {
    if (record?.status === "recalled" && Number.isInteger(record.floor)) return ["已召回", `到达 ${record.floor} 层`];
    if (Number.isInteger(record?.result)) return ["本趟结果", `最终到达 ${record.result} 层`];
    return null;
  }

  function create(document) {
    const mounted = new Map();
    return function render(getMetrics) {
      const current = new Set();
      const slots = spots(document);
      for (const spot of slots) {
        const lines = getMetrics(spot);
        if (!lines) continue;
        const { anchor, inside, expedition } = spot;
        current.add(anchor);
        let badge = mounted.get(anchor);
        if (!badge?.isConnected) {
          badge = document.createElement("div");
          badge.className = "pel-team-estimate";
          if (expedition) badge.classList.add("pel-expedition-result");
          badge.append(...["small", "strong", "span"].map(tag => document.createElement(tag)));
          if (inside) anchor.append(badge);
          else anchor.after(badge);
          mounted.set(anchor, badge);
        }
        [...badge.children].forEach((line, index) => {
          const value = lines[index] || "";
          if (line.textContent !== value) line.textContent = value;
          line.hidden = !value;
        });
      }
      for (const [anchor, badge] of mounted) {
        if (current.has(anchor)) continue;
        badge.remove();
        mounted.delete(anchor);
      }
    };
  }

  function createEstimator({ request, refresh }) {
    const reports = new Map();
    let active;

    function result({ id, key }) {
      const report = reports.get(id);
      return report?.key === key ? report : undefined;
    }

    async function evaluate(slot, controller) {
      const { id, key } = slot;
      const { signal } = controller;
      try {
        const report = await request(slot, signal);
        if (signal.aborted) return;
        reports.set(id, { key, ...report });
      } catch (error) {
        if (!signal.aborted) reports.set(id, { key, error: error.message || "当前队伍模拟失败" });
      } finally {
        active = null;
        refresh();
      }
    }

    function sync(slots, paused = false) {
      for (const [id, report] of reports) {
        if (report.error && !slots.some(slot => slot.id === id && slot.key === report.key)) reports.delete(id);
      }
      if (active) {
        if (paused || !slots.some(slot => slot.id === active.id && slot.key === active.key)) active.controller.abort();
        return;
      }
      if (paused) return;
      const next = slots.find(slot => !result(slot));
      if (!next) return;
      const controller = new AbortController();
      active = { id: next.id, key: next.key, controller };
      void evaluate(next, controller);
    }

    return { result, sync };
  }

  return { spots, metrics, expeditionMetrics, create, createEstimator };
});
