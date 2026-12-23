(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchUndergroundRequest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const themes = {
    flooded: "淹没洞窟", volcanic: "熔岩洞窟", crystal: "结晶洞窟",
    dark: "幽暗洞窟", ancient: "远古洞窟", galleries: "普通坑道",
  };

  function pageBuild(sources) {
    const builds = new Set(Array.from(sources, source =>
      /^https:\/\/pokecatch-online\.app\/bundle\/app\.([a-f0-9]{10})\.js(?:[?#].*)?$/.exec(source)?.[1]).filter(Boolean));
    return builds.size === 1 ? [...builds][0] : null;
  }

  function pick(value, keys) {
    return Object.fromEntries(keys.filter(key => Object.hasOwn(value || {}, key))
      .map(key => [key, value[key]]));
  }

  function expeditionAt(save, bay) {
    if (!Number.isInteger(bay) || !Array.isArray(save?.under?.slots)) return null;
    return save.under.slots.find((slot, index) => Number.isFinite(slot?.start) &&
      (Number.isInteger(slot.bay) ? slot.bay : index) === bay) ?? null;
  }

  function borrowedMember(save, uid) {
    if (typeof uid !== "string" || !uid.startsWith("f:")) return null;
    const mon = save?.fl?.copies?.[uid];
    return mon?.uid === uid && mon.lent && Number.isInteger(mon.id)
      && Number.isInteger(mon.level) && mon.level >= 1 && mon.level <= 100 ? mon : null;
  }

  function fillBlock(save, slot, now = Date.now(), { allowBorrowed = false } = {}) {
    const { bay, team } = slot;
    const uids = team.map(mon => mon.uid);
    if (!save || !Number.isInteger(bay) || bay < 0 || bay >= Math.min(4, 1 + (Number(save.under?.extra) || 0))) {
      return "目标槽位不可用，请重新计算";
    }
    if (expeditionAt(save, bay)) return `槽位 ${bay + 1} 已出发，未填入`;
    if (uids.length !== 3 || new Set(uids).size !== 3) return "推荐队伍不完整，请重新计算";
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    if (save.under?.day === day && uids.some(uid => save.under.used?.[uid])) return "推荐队员今天已派出，请重新计算";
    const owned = new Set((save.mons || []).map(mon => mon.uid));
    const candy = new Set((save.candy?.run?.mons || []).map(mon => mon.src));
    if (allowBorrowed) {
      const loan = uids.filter(uid => borrowedMember(save, uid));
      if (loan.length > 1) return "每支地下通道队伍只能借用一只宝可梦";
      if (save.fl?.day === day && loan.some(uid => save.fl.used?.[uid])) return "借用队员今天已派出，请重新计算";
      for (const uid of loan) owned.add(uid);
    }
    if (uids.some(uid => !owned.has(uid) || candy.has(uid))) return "推荐队员当前不可选，请重新计算";
    for (const [key, draft] of Object.entries(save.eventTeams || {})) {
      const other = /^under:([0-3])$/.exec(key);
      if (other && Number(other[1]) !== bay && Array.isArray(draft) && !expeditionAt(save, Number(other[1])) &&
          uids.some(uid => draft.includes(uid))) {
        return `与槽位 ${Number(other[1]) + 1} 的草稿冲突，未改动任一队伍`;
      }
    }
    return null;
  }

  function snapshot(save) {
    const dexMon = mon => pick(mon, ["id", "uid", "shiny", "reg", "ot"]);
    const under = pick(save?.under, ["best", "day", "extra", "next", "plates", "sent", "used"]);
    under.slots = Array.isArray(save?.under?.slots) ? save.under.slots.flatMap((slot, index) => slot ? [{
      ...pick(slot, ["id", "team", "theme", "from", "start", "recalled"]),
      bay: Number.isInteger(slot.bay) ? slot.bay : index,
      mons: Array.isArray(slot.mons) ? slot.mons : [],
      res: {
        ...pick(slot.res, Number.isFinite(slot.recalled) ? ["floors", "at"] : ["floors"]),
        ...(Array.isArray(slot.res?.loot) ? { loot: [slot.res.loot.flat().filter(drop => drop?.k === "plate")] } : {}),
      },
    }] : []) : [];
    const out = {
      ...pick(save, ["dex", "mons", "rotomForms", "seenShiny", "travel", "updatedAt", "v"]),
      adv: pick(save?.adv, ["badges", "chapter", "gifts", "paidLeaders", "unlocked"]),
      under,
      eventTeams: Object.fromEntries(Object.entries(save?.eventTeams || {}).filter(([key, team]) =>
        /^under:[0-3]$/.test(key) && Array.isArray(team))),
      pension: { mons: Array.isArray(save?.pension?.mons) ? save.pension.mons.filter(row => row?.mon)
        .map(row => ({ mon: dexMon(row.mon) })) : [] },
      candy: { run: { mons: Array.isArray(save?.candy?.run?.mons)
        ? save.candy.run.mons.map(mon => pick(mon, ["src"])) : [] } },
    };
    const borrowed = new Set(Object.values(out.eventTeams).flat().filter(uid => borrowedMember(save, uid)));
    if (borrowed.size) out.fl = {
      day: save.fl.day ?? null,
      used: Object.fromEntries([...borrowed].filter(uid => save.fl.used?.[uid]).map(uid => [uid, 1])),
      copies: Object.fromEntries([...borrowed].map(uid => [uid, {
        ...pick(borrowedMember(save, uid), ["uid", "id", "level", "xp", "rank", "shiny", "taste"]), lent: true,
      }])),
    };
    if (save?.link) out.link = { ...pick(save.link, ["from", "to", "side", "done", "cleared"]), stash: {} };
    return out;
  }

  function previewKey({ updatedAt, ...inputs }, build, settings) {
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(Date.now());
    return JSON.stringify([day, build, settings, inputs]);
  }

  return { snapshot, themes, pageBuild, expeditionAt, borrowedMember, fillBlock, previewKey };
});
