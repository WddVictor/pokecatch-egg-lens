(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchHunt = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SHINY_RATE = 1 / 2048;
  const SCAN_LIMIT = 50000;
  const SHINY_BUFFS = { "starf-berry": 2 };

  function create(deps) {
    const qs = deps && deps.qs;
    const regions = (deps && deps.regions) || {};
    const chapters = (deps && deps.chapters) || [];
    if (typeof qs !== "function") throw new Error("hunt: qs is required");

    function seedOf(save) {
      return `${save?.trainer?.since ?? ""}:${save?.trainer?.id ?? ""}`;
    }

    function readWildN(save) {
      const value = save && save.wildN;
      if (Number.isFinite(value)) {
        return { value: Math.max(0, Math.floor(value)), source: "wildN" };
      }
      return {
        value: Math.max(0, Math.floor(+(save && save.stats && save.stats.battles) || 0)),
        source: "battles",
      };
    }

    function chapterOf(save) {
      const index = Number.isInteger(save?.adv?.chapter) ? save.adv.chapter : 0;
      return chapters[index] || null;
    }

    function regionDexComplete(save, regionKey) {
      const range = Object.prototype.hasOwnProperty.call(regions, regionKey) ? regions[regionKey] : null;
      if (!range) return false;
      for (let id = range[0]; id <= range[1]; id++) {
        if (!save?.dex?.[id]) return false;
      }
      return true;
    }

    function rateFor(save, regionKey, now = Date.now()) {
      const base = SHINY_RATE;
      const regionBonus = regionDexComplete(save, regionKey) ? 2 : 1;
      const buff = save?.buffs?.shiny;
      const buffMult = buff && Object.prototype.hasOwnProperty.call(SHINY_BUFFS, buff.key)
        ? SHINY_BUFFS[buff.key]
        : null;
      const active = buff && +buff.until > now && buffMult ? buffMult : 1;
      const rate = Math.min(1, Math.min(1, base * regionBonus) * active);
      return {
        base,
        regionBonus,
        buffMult: active,
        buffKey: active > 1 ? buff.key : null,
        rate,
      };
    }

    function roll(seed, n) {
      return qs(`${seed}|wild|${n}|0`);
    }

    function nextShiny(save, now = Date.now()) {
      const start = readWildN(save);
      const rate = rateFor(save, chapterOf(save)?.region || null, now);
      const seed = seedOf(save);
      const end = start.value + SCAN_LIMIT;
      for (let n = start.value; n < end; n++) {
        if (roll(seed, n) < rate.rate) {
          return {
            start: start.value,
            source: start.source,
            n,
            distance: n - start.value,
            rate,
            capped: false,
          };
        }
      }
      return {
        start: start.value,
        source: start.source,
        n: null,
        distance: null,
        rate,
        capped: true,
      };
    }

    // 节点一旦带上 roamer，就会一直按游走战处理，直到那只神兽被捕获；
    // 到期、换章不会改已经生成的节点，所以这里只看 caught。
    function roamerHere(save, node) {
      if (!node || !node.roamer) return false;
      const caught = Array.isArray(save?.roam?.caught) ? save.roam.caught : [];
      return !caught.some((id) => +id === +node.roamer);
    }

    function mapNode(save, distance, now = Date.now()) {
      const empty = {
        available: false,
        inChapter: false,
        nodeIndex: null,
        ordinal: null,
        name: "",
        remaining: 0,
      };
      const adv = save?.adv;
      if (!adv || !Array.isArray(adv.nodes)) return { ...empty, reason: "no-adventure" };
      if (adv.event || adv.zone || adv.tower || adv.league) return { ...empty, reason: "special" };
      if (!adv.nodes.length) return { ...empty, reason: "no-nodes" };

      const current = Number.isInteger(adv.node) ? adv.node : 0;
      const startIndex = Math.max(0, Math.min(adv.nodes.length, current + (adv.battle ? 1 : 0)));
      let total = 0;
      let target = null;
      for (let index = startIndex; index < adv.nodes.length; index++) {
        const node = adv.nodes[index];
        if (!node || node.type !== "wild") continue;
        if (roamerHere(save, node)) continue;
        total += 1;
        if (total - 1 === distance) {
          target = { nodeIndex: index, ordinal: total, name: node.name || "" };
        }
      }
      return {
        available: true,
        inChapter: !!target,
        nodeIndex: target ? target.nodeIndex : null,
        ordinal: target ? target.ordinal : null,
        name: target ? target.name : "",
        remaining: total,
      };
    }

    function analyze(save, now = Date.now()) {
      if (!save) return { ok: false, reason: "no-save", battleShiny: false };
      const adv = save.adv;
      if (!adv) return { ok: false, reason: "no-adventure", battleShiny: false };

      const chapter = chapterOf(save);
      const chapterName = chapter?.name || "";
      const regionKey = chapter?.region || null;
      const battleShiny = !!(
        adv.battle
        && adv.battle.kind === "wild"
        && Array.isArray(adv.battle.enemies)
        && adv.battle.enemies.some((enemy) => enemy && enemy.shiny)
      );

      if (adv.event || adv.zone || adv.tower || adv.league) {
        return {
          ok: false,
          reason: "special",
          battleShiny,
          chapterIndex: adv.chapter,
          chapterName,
          regionKey,
        };
      }

      if (battleShiny) {
        const start = readWildN(save);
        return {
          ok: true,
          battleShiny: true,
          chapterIndex: adv.chapter,
          chapterName,
          regionKey,
          start: start.value,
          source: start.source,
          nextN: null,
          distance: null,
          rate: rateFor(save, regionKey, now),
          node: null,
        };
      }

      const next = nextShiny(save, now);
      if (next.capped) {
        return {
          ok: false,
          reason: "scan-limit",
          battleShiny,
          chapterIndex: adv.chapter,
          chapterName,
          regionKey,
        };
      }

      return {
        ok: true,
        battleShiny,
        chapterIndex: adv.chapter,
        chapterName,
        regionKey,
        start: next.start,
        source: next.source,
        nextN: next.n,
        distance: next.distance,
        rate: next.rate,
        node: mapNode(save, next.distance, now),
      };
    }

    return { readWildN, rateFor, roll, nextShiny, mapNode, analyze };
  }

  return { create, SHINY_RATE, SCAN_LIMIT, SHINY_BUFFS };
});
