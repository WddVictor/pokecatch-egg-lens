(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchSaveSignature = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const VOLATILE_MON_FIELDS = new Set([
    "hp", "status", "sleep", "xp", "wins", "tries", "caughtAt", "where",
    "ot", "orig", "rid", "td", "wk", "bit", "fav", "pity", "ebx", "noEgg",
  ]);

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function sortKeys(_key, value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  }

  function activeBuffs(value, asOf) {
    return Object.fromEntries(Object.entries(value || {})
      .filter(([, buff]) => buff?.key && buff.until > asOf)
      .map(([family, { key, side }]) => [family, [key, side]]));
  }

  function rankedNight(asOf) {
    const hour = new Date(asOf).getHours();
    return hour >= 20 || hour < 8;
  }

  function rankedTrainer(trainer) {
    return [trainer?.id, trainer?.since];
  }

  function rankedCaps(adv) {
    const { zone, league, event } = adv || {};
    return [zone?.level, zone?.elite, Boolean(zone && !zone.mch), league?.tier, event?.level];
  }

  function create({ data } = {}) {
    const stable = value => JSON.stringify(value, sortKeys);
    function mon(value) {
      if (!value) return value;
      return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !VOLATILE_MON_FIELDS.has(key))
        .sort(([left], [right]) => left.localeCompare(right)));
    }

    function mons(value) {
      return list(value).map(mon);
    }

    function evaluation({ team, source, warnings }) {
      return JSON.stringify([source, warnings, team.map(member => ({
        ...mon(member), ...(Number(member.level) < 100 && { xp: member.xp }),
      }))], sortKeys);
    }

    function dex(value) {
      return Object.fromEntries(Object.entries(value || {}).map(([id, entry]) => [id, {
        caught: entry?.caught,
        shiny: entry?.shiny,
      }]));
    }

    function shinyIds(value) {
      return Object.entries(value || {})
        .filter(([, entry]) => entry?.shiny)
        .map(([id]) => id).join(",");
    }

    function link(value) {
      return value && {
        from: value.from,
        to: value.to,
        side: value.side,
        team: value.stash?.team,
      };
    }

    function save(value = {}) {
      return {
        mons: mons(value.mons),
        team: value.team,
        eventTeams: value.eventTeams,
        dex: dex(value.dex),
        link: link(value.link),
        pension: list(value.pension?.mons).map(({ mon: entry }) => mon(entry)),
        under: list(value.under?.slots).map(slot => ({ mons: mons(slot?.mons) })),
      };
    }

    function signature(value, extras = []) {
      return JSON.stringify([
        data?.generated?.sha256?.client,
        ...extras,
        save(value),
      ], sortKeys);
    }

    function rankedParts(value = {}, asOf) {
      const maxed = list(value.mons).filter(member => Number(member?.level) === 100)
        .sort((left, right) => String(left.uid ?? left.id).localeCompare(String(right.uid ?? right.id)));
      const { adv, buffs, trainer, travel, link } = value;
      const parts = {
        "盒子": stable(mons(maxed)),
        "异色图鉴": shinyIds(value.dex),
        "连线": stable(link && [link.from, link.to, link.side, link.done, link.cleared]),
      };
      if (asOf === undefined) return parts;
      return {
        ...parts,
        "昼夜": rankedNight(asOf) ? "夜间" : "白天",
        "训练家": stable(rankedTrainer(trainer)),
        "旅行": stable(travel?.to),
        "冒险解锁": stable([adv?.unlocked, adv?.badges]),
        "参战等级与阶数上限": stable(rankedCaps(adv)),
        "生效树果": stable(activeBuffs(buffs, asOf)),
      };
    }

    function rankedSignature(value, extras, asOf) {
      return stable([data?.generated?.sha256?.client, extras, rankedParts(value, asOf)]);
    }

    return { mon, mons, evaluation, dex, shinyIds, link, save, signature, sortKeys, rankedParts, rankedSignature };
  }

  return { create, sortKeys, activeBuffs, rankedNight, rankedTrainer, rankedCaps };
});
