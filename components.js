(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggComponents = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const fallbackRoot = typeof globalThis !== "undefined" ? globalThis : {};
  const DEFAULT_ASSET_BASE = "https://pokecatch-online.app";
  const PENDING_MAX = 4;
  const EGG_GOAL = 240 * 60 * 1000;
  const dateTimeFormat = new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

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
      default:
        return "";
    }
  }

  function dateTime(ms) {
    if (ms == null || !Number.isFinite(+ms)) return "—";
    return dateTimeFormat.format(new Date(+ms));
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
    // 复用 pct，再按 Spec §5.5 的结果卡文案处理尾零与两位小数（0.195% → 0.20%，12.50% → 12.5%）。
    const rateText = (rate) => {
      const text = pct(rate);
      if (text === "—") return text;
      const value = parseFloat(text);
      return `${value < 1 ? value.toFixed(2) : parseFloat(value.toFixed(2))}%`;
    };

    function actionBar(state) {
      const s = state || { kind: "no-save" };
      let body;
      switch (s.kind) {
        case "no-save":
          body = "没有找到存档";
          break;
        case "no-parents":
          body = "没有可产蛋的亲本组合 · 需要百变怪 + 1 只可产蛋宝可梦";
          break;
        case "paused": {
          const when = s.firstHatchAt == null || !Number.isFinite(+s.firstHatchAt)
            ? ""
            : weekdayOf(s.firstHatchAt);
          body = when ? `蛋槽已满 · 等 ${esc(when)} 后继续` : "蛋槽已满 · 等孵化后继续";
          break;
        }
        case "feed":
          body = `${esc(clockOf(s.windowStart))}–${esc(clockOf(s.windowEnd))} 喂 1 个靛莓果`
            + ` <span>→ ${esc(clockOf(s.at))} 这颗会闪</span>`;
          break;
        case "pending": {
          const n = s.n == null ? 0 : s.n;
          const max = s.max == null ? PENDING_MAX : s.max;
          body = `下一颗已吃靛莓果 · 待用 ${esc(n)}/${esc(max)}`;
          if (s.shiny) body += ` <span>→ ${esc(clockOf(s.at))} 会闪</span>`;
          break;
        }
        case "no-berries":
          body = `靛莓果用完 · 最近一次机会 ${esc(dateTime(s.at))}（需要 1 个）`;
          break;
        case "no-opportunity": {
          const scanCount = s.scanCount == null ? 0 : s.scanCount;
          const stock = s.stock == null ? 0 : s.stock;
          body = `未来 ${esc(scanCount)} 颗内没有喂果机会 · 靛莓果 ${esc(stock)}`;
          break;
        }
        default:
          return "";
      }
      return `<div class="banner">${body}</div>`;
    }

    function eggCell(row) {
      const cls = view.classify(row);
      const colorClass = cls.color ? ` g-${cls.color}` : "";
      const berry = cls.needsFeed || cls.appliedByPending
        ? `<img class="berry" src="${esc(assetUrl("berry"))}" alt="靛莓果">`
        : "";
      const chk = cls.appliedByPending ? `<span class="chk">✓</span>` : "";
      return `<div class="cell${colorClass}" data-k="${esc(row.k)}">`
        + `<div class="eggwrap">${berry}<img class="egg" src="${esc(assetUrl("egg"))}" alt="">${chk}</div>`
        + `<img class="mon" src="${esc(assetUrl("mon", row.speciesId))}" alt="${esc(row.speciesName)}">`
        + `<span class="when">${esc(weekdayOf(row.layAt))}</span>`
        + `</div>`;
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
      const pillText = cls.appliedByPending ? "已生效" : (cls.needsFeed ? "喂果闪" : "");
      const parentMini = parent.id == null
        ? ""
        : `<img class="mini" src="${esc(assetUrl(parent.shiny ? "shiny" : "mon", parent.id))}" alt="">`;

      const feedNeeded = cls.needsFeed;
      let windowStart = row.windowStart;
      let windowEnd = row.windowEnd;
      if (windowEnd == null) windowEnd = row.layAt;
      if (windowStart == null && row.layAt != null) {
        const span = row.hatchAt != null && row.hatchAt > row.layAt
          ? row.hatchAt - row.layAt
          : EGG_GOAL;
        // 窗口已经过去的蛋不再提示，起点不早于现在。
        windowStart = Math.max(Date.now(), row.layAt - span);
      }
      const feedWindow = feedNeeded && windowStart != null && windowEnd != null
        ? `<div class="tip-feed"><img class="feed-berry" src="${esc(assetUrl("berry"))}" alt="">`
          + `${esc(clockOf(windowStart))}–${esc(clockOf(windowEnd))} 喂 1 个靛莓果</div>`
        : (cls.appliedByPending
          ? `<div class="tip-feed">已由待用果覆盖，无需再喂</div>`
          : "");

      const k = row.k == null ? "—" : row.k;
      return `<div class="tip">`
        + `<div class="tip-h">`
        + `<img class="tip-mon" src="${esc(assetUrl(shiny ? "shiny" : "mon", row.speciesId))}" alt="">`
        + `<div class="tip-name"><b>${esc(row.speciesName)}</b>${dexLine ? `<em>${dexLine}</em>` : ""}</div>`
        + `${pillText ? `<span class="pill gold">${pillText}</span>` : ""}`
        + `</div>`
        + `<div class="tip-when">${esc(weekdayOf(row.layAt))} 产出 · ${esc(clockOf(row.hatchAt))} 孵化</div>`
        + `<div class="tip-row"><span>亲本</span><b>${parentMini}`
        + `${esc(parent.name || "—")}（${parent.shiny ? "闪光" : "普通"}）</b></div>`
        + `<div class="tip-row"><span>概率</span><b>自然 ${esc(pct(naturalRate))} · 喂果 ${esc(pct(berryRate))}</b></div>`
        + feedWindow
        + `<div class="tip-foot">第 ${esc(k)} 颗 · 点击钉住</div>`
        + `</div>`;
    }

    function laidStrip(eggs, now = Date.now()) {
      const list = (Array.isArray(eggs) ? eggs : []).slice(0, PENDING_MAX);
      const chips = list.map((egg, index) => {
        const remain = egg.remainingMs != null
          ? egg.remainingMs
          : (egg.hatchAt != null ? +egg.hatchAt - now : null);
        return `<div class="laid-chip" data-laid="${esc(index)}">`
          + `<img class="laid-egg" src="${esc(assetUrl("egg"))}" alt="">`
          + `<span class="laid-name">${esc(egg.speciesName)}</span>`
          + `<span class="laid-remain">${esc(view.formatRemain(remain))}</span>`
          + `</div>`;
      }).join("");
      return `<div class="laid"><span class="laid-title">蛋槽 <b>${list.length}/${PENDING_MAX}</b></span>`
        + `<div class="laid-list">${chips}</div></div>`;
    }

    function legend() {
      const berry = esc(assetUrl("berry"));
      return `<div class="legend">`
        + `<span><i class="red"></i>普通亲本出闪 <b>0.20%</b> · 喂果 <b>0.39%</b></span>`
        + `<span><i class="gold"></i>闪光亲本出闪 <b>6.25%</b> · 喂果 <b>12.5%</b></span>`
        + `<span><img class="bleg" src="${berry}" alt="">需喂 1 个靛莓果</span>`
        + `<span><span class="bleg-wrap"><img class="bleg" src="${berry}" alt=""><i class="chk">✓</i></span>已生效</span>`
        + `</div>`;
    }

    // PlanResult 的 at 与 k 单调对应；按更早的第 k 颗比较，at 作为兜底。
    function earlierOf(a, b) {
      if (!a) return b;
      if (!b) return a;
      const ak = Number(a.k);
      const bk = Number(b.k);
      if (Number.isFinite(ak) && Number.isFinite(bk) && ak !== bk) return ak < bk ? a : b;
      const aa = Number(a.at);
      const ba = Number(b.at);
      if (Number.isFinite(aa) && Number.isFinite(ba)) return aa <= ba ? a : b;
      return a;
    }

    function speciesCard(plan) {
      const p = plan || {};
      if (p.ok === false) return esc(p.error || "");

      const natural = p.firstNatural || null;
      const berry = p.firstBerry || null;
      const berryFirst = !!berry && (!natural || earlierOf(berry, natural) === berry);
      const primary = berryFirst ? berry : natural;
      const other = berryFirst ? natural : berry;
      const resultText = (r) => `第 ${esc(r.k == null ? "—" : r.k)} 颗 · ${esc(dateTime(r.at))}`;

      const name = p.targetName || p.eggName || "";
      const dexId = p.targetId == null ? p.eggId : p.targetId;
      const dex = dexId == null ? "" : `<em>#${esc(String(dexId).padStart(3, "0"))}</em>`;
      const pill = primary && berryFirst ? `<span class="pill amber">喂果 ✦</span>` : "";

      const feedHint = primary && berryFirst
        ? `${esc(clockOf(berry.windowStart))}–${esc(clockOf(berry.windowEnd))} 喂 1 个靛莓果`
        : "";
      const secondary = primary && other
        ? `${berryFirst ? "不喂果" : "喂果"}：${resultText(other)}`
        : "";
      const shinyFirst = p.shinyVariant && p.shinyVariant.firstNatural;
      const compare = shinyFirst ? `换成闪光亲本：${resultText(shinyFirst)}` : "";

      const shiny = p.shinyVariant || {};
      const prob = `普通亲本：自然 ${esc(rateText(p.naturalRate))} · 喂果 ${esc(rateText(p.berryRate))}`
        + `<br>闪光亲本：自然 ${esc(rateText(shiny.naturalRate))} · 喂果 ${esc(rateText(shiny.berryRate))}`;

      const eggLine = p.eggId != null && p.targetId != null && +p.eggId !== +p.targetId
        ? `<div class="res-line">蛋：${esc(p.eggName || "")} #${esc(String(p.eggId).padStart(3, "0"))}</div>`
        : "";
      // 蛋槽满时引擎不预测任何结果，卡面要说明是暂停而不是扫不到。
      const bigText = primary
        ? resultText(primary)
        : (p.paused ? "蛋槽已满 · 孵出一颗后再查" : "扫描范围内没有");

      return `<div class="res">`
        + `<div class="res-top"><b>${esc(name)}</b>${dex}${pill}</div>`
        + eggLine
        + `<div class="res-big">${bigText}</div>`
        + (feedHint ? `<div class="res-line">${feedHint}</div>` : "")
        + (secondary ? `<div class="res-line">${secondary}</div>` : "")
        + (compare ? `<div class="res-compare">${compare}</div>` : "")
        + `<div class="res-prob">${prob}</div>`
        + `<div class="res-note">假设现在替换亲本，k 从当前计数继续</div>`
        + `</div>`;
    }

    function searchBox(query) {
      return `<input class="search-input" type="text"`
        + ` placeholder="输入名字或图鉴号，如 伊布 / 133"`
        + ` value="${esc(query)}">`;
    }

    function quickChips(ids, pokemon) {
      const list = Array.isArray(ids) ? ids : [];
      return list.map((id) => {
        const entry = pokemon && pokemon[id];
        return entry && entry.name
          ? `<button class="chip">${esc(entry.name)}</button>`
          : "";
      }).join("");
    }

    return {
      actionBar,
      eggCell,
      tooltip,
      laidStrip,
      legend,
      speciesCard,
      searchBox,
      quickChips,
      assetUrl,
    };
  }

  return { create };
});
