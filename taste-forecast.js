(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchTasteForecast = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATS = { atk: "攻击", def: "防御", spa: "特攻", spd: "特防", spe: "速度" };
  const ORDER = Object.keys(STATS);
  const MIN_RESULTS = 15;
  const PAGE_SIZE = 50;

  function forecast(trainer, mon, count, roll) {
    const seed = `${trainer?.since ?? ""}:${trainer?.id ?? ""}`;
    const used = Math.max(0, Math.floor(Number(mon.td) || 0));
    let previousHate = mon.taste?.h;
    return Array.from({ length: count }, (_, index) => {
      const prefix = `${seed}|taste|${mon.uid}:${used + index}|`;
      const hates = ORDER.filter(stat => stat !== previousHate);
      const hate = hates[Math.floor(roll(prefix + "0") * hates.length)];
      const likes = ORDER.filter(stat => stat !== hate);
      const like = likes[Math.floor(roll(prefix + "1") * likes.length)];
      previousHate = hate;
      return { draw: used + index + 1, hate, like };
    });
  }

  function match({ like, hate }, target) {
    if (!target || hate !== target[1]) return "";
    return like === target[0] ? "perfect" : "hate";
  }

  function monForCard(card, mons, hintedUid) {
    const sprite = card?.querySelector(".mon-card .dc-hero img.art")?.getAttribute("src") || "";
    const art = /(?:^|\/)assets\/pokemon\/((?:(?:art|anim)\/)?(?:shiny\/)?(?:still\/)?)(\d+)\.(?:png|gif|webp)(?:[?#]|$)/.exec(sprite);
    const level = Number(card?.querySelector(".mon-card .dc-fact .lvl")?.textContent.match(/\d+/)?.[0]);
    if (!art) return null;
    const matches = mons.filter(mon => mon?.id === Number(art[2]) && !!mon.shiny === art[1].includes("shiny/")
      && (!level || Number(mon.level) === level));
    return matches.find(mon => mon.uid === hintedUid) ?? (matches.length === 1 ? matches[0] : null);
  }

  function watch({ document, readSave, roll, loadTarget }) {
    let root, observer, card, uid, hint, forecastUid, modal, panel, target, key;
    let limit = PAGE_SIZE;

    function capture(event) {
      const element = event.target;
      if (element.closest?.(".mon-modal .dc-nav:not(:disabled)")) uid = null;
      if (event.type === "keydown") {
        if (["ArrowLeft", "ArrowRight"].includes(event.key) && card?.isConnected) uid = null;
        return;
      }
      if (event.type === "click" && element.closest?.('.mon-modal .gt-tile[data-gt="open"]')) {
        const currentCard = element.closest(".mon-modal");
        const save = readSave();
        forecastUid = monForCard(currentCard, save?.mons || [], currentCard === card ? uid : hint)?.uid;
        return;
      }
      if (root?.classList.contains("open")) return;
      const cell = element.closest?.(".pc-cell[data-uid], .slot.filled[data-uid], .tcard[data-uid], .ug-rk-mon[data-uid]");
      hint = cell?.dataset.uid;
      uid = null;
      forecastUid = undefined;
    }

    function paint() {
      if (!modal || !panel) return;
      const save = readSave();
      const mon = save?.mons?.find(member => member?.uid === forecastUid);
      if (!mon) {
        if (key === "missing") return;
        key = "missing";
        panel.stock.textContent = "";
        panel.rows.replaceChildren();
        panel.more.hidden = true;
        panel.message.textContent = "无法识别这个个体，请从盒子里的宝可梦卡片重新打开。";
        return;
      }
      const stock = Math.max(0, Math.floor(Number(save.items?.["mystery-candy"]) || 0));
      const total = Math.max(MIN_RESULTS, stock);
      const count = Math.min(limit, total);
      const nextKey = JSON.stringify([save.trainer?.id, save.trainer?.since, mon.id, mon.td, mon.taste?.h, stock, target, count]);
      if (key === nextKey) return;
      key = nextKey;
      const used = Math.max(0, Math.floor(Number(mon.td) || 0));
      panel.stock.textContent = `库存 ×${stock}`;
      panel.message.textContent = target
        ? `已使用 ${used} 次 · 推荐增${STATS[target[0]]}／减${STATS[target[1]]}`
        : `已使用 ${used} 次`;
      const rows = forecast(save.trainer, mon, count, roll);
      panel.rows.innerHTML = rows.map(row => {
        const quality = match(row, target);
        return `<li class="${quality}"${row.draw === rows[0].draw ? ' aria-current="step"' : ""}>
          <small>#${row.draw}</small><span class="pel-taste-down" data-stat="${row.hate}">减${STATS[row.hate]}</span>
          <span class="pel-taste-up" data-stat="${row.like}">增${STATS[row.like]}</span>
          ${quality === "perfect" ? '<b>完美</b>' : quality === "hate" ? '<b>讨厌项符合</b>' : ""}</li>`;
      }).join("");
      panel.more.hidden = count === total;
      panel.more.textContent = `再显示 ${Math.min(PAGE_SIZE, total - count)} 次（${count}/${total}）`;
    }

    function refresh() {
      if (!root?.isConnected) {
        observer?.disconnect();
        root = document.getElementById("modal-root");
        if (root) {
          observer = new MutationObserver(refresh);
          observer.observe(root, { childList: true, attributes: true, attributeFilter: ["class"] });
        }
      }
      const nextCard = root?.querySelector(".mon-modal");
      if (nextCard && nextCard !== card) {
        uid = hint ?? uid ?? forecastUid;
        hint = forecastUid = undefined;
      }
      card = nextCard;
      const next = root?.classList.contains("open") ? root.querySelector(".gt-modal") : null;
      if (next !== modal) {
        if (modal) forecastUid = undefined;
        modal = next;
        panel?.element.remove();
        panel = null;
        target = null;
        key = null;
        limit = PAGE_SIZE;
        if (next) {
          const section = document.createElement("aside");
          section.className = "pel-taste";
          section.innerHTML = `<details open><summary>彩虹宝可方块预测 <span class="pel-taste-stock"></span></summary>
            <div class="pel-taste-meta"></div><ol aria-label="彩虹宝可方块使用顺序"></ol><button type="button" hidden></button></details>`;
          document.body.append(section);
          panel = {
            element: section,
            stock: section.querySelector(".pel-taste-stock"), message: section.querySelector(".pel-taste-meta"),
            rows: section.querySelector("ol"), more: section.querySelector("button"),
          };
          panel.more.addEventListener("click", () => { limit += PAGE_SIZE; paint(); });
          const mon = readSave()?.mons?.find(member => member?.uid === forecastUid);
          if (mon) {
            void loadTarget(mon.id).then(recommended => {
              if (modal !== next) return;
              target = recommended;
              paint();
            }).catch(() => {});
          }
        }
      }
      paint();
    }

    document.addEventListener("click", capture, true);
    document.addEventListener("keydown", capture, true);
    return refresh;
  }

  return { forecast, match, monForCard, watch };
});
