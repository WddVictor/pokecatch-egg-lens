(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./team-rules.js"));
  else root.PokecatchUndergroundRequest = factory(root.PokecatchTeamRules);
})(typeof self !== "undefined" ? self : this, function ({ isArceus, expeditionKey }) {
  const themes = {
    flooded: "淹没洞窟", volcanic: "熔岩洞窟", crystal: "结晶洞窟",
    dark: "幽暗洞窟", ancient: "远古洞窟", galleries: "普通坑道",
    lush: "繁茂洞窟", industrial: "工业洞窟", frozen: "冰封洞窟",
    ossuary: "骸骨洞窟", hideout: "巢穴", meteor: "陨石洞窟",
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

  const parisDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" });

  function loanDetails(mon) {
    return { ...pick(mon, ["uid", "id", "level", "xp", "rank", "shiny", "sb", "taste", "approximate"]), lent: true };
  }

  // Read the game's same-account friend cache with the same expiry as the client.
  function friendOffers(storage, now = Date.now()) {
    try {
      const account = JSON.parse(storage?.getItem("pokecatch-cloud-user"))?.user;
      const cached = JSON.parse(storage?.getItem("pokecatch-cloud-friends"));
      if (!account || account !== cached?.user || !Number.isFinite(cached.at) ||
          Math.abs(now - cached.at) >= 3600000 || parisDay.format(now) !== parisDay.format(cached.at) ||
          !Array.isArray(cached.friends)) return [];
      return cached.friends.flatMap(friend => {
        if (friend?.status !== "accepted" || typeof friend.uid !== "string" || !friend.uid || !Array.isArray(friend.lend)) return [];
        return friend.lend.flatMap(mon => {
          if (!Number.isInteger(mon?.id) || typeof mon.u !== "string" || !mon.u || mon.level !== 100) return [];
          const uid = "f:" + friend.uid + ":" + mon.u;
          return [{ uid, id: mon.id, level: 100, xp: 0, shiny: Boolean(mon.shiny),
            ...(mon.shiny && mon.sb >= 0 && { sb: Math.min(mon.sb | 0, 20) }),
            ...(mon.rank >= 1 && mon.rank <= 5 && { rank: mon.rank | 0 }),
            ...(mon.taste && { taste: mon.taste }), lent: true }];
        });
      });
    } catch (error) {
      return [];
    }
  }

  function deepest(save) {
    return Math.max(Number(save?.under?.best) || 0, Number(save?.under?.top) || 0);
  }

  function fillBlock(save, slot) {
    const { bay, team } = slot;
    const uids = team.map(mon => mon.uid);
    if (!save || !Number.isInteger(bay) || bay < 0 || bay >= Math.min(4, 1 + (Number(save.under?.extra) || 0))) {
      return "目标槽位不可用，请重新计算";
    }
    if (expeditionAt(save, bay)) return `槽位 ${bay + 1} 已出发，未填入`;
    if (uids.length !== 3 || new Set(uids).size !== 3) return "推荐队伍不完整，请重新计算";
    const owned = new Set((save.mons || []).map(mon => mon.uid));
    const candy = new Set((save.candy?.run?.mons || []).map(mon => mon.src));
    const loans = team.filter(mon => mon.uid?.startsWith("f:"));
    if (loans.length !== 1) return "推荐队伍须有 1 只好友宝可梦，请重新计算";
    const loan = loans[0];
    const day = parisDay.format(Date.now());
    const friendUsed = save.fl?.day === day ? save.fl.used || {} : {};
    const prefix = loan.uid.split(":", 2).join(":") + ":";
    const unavailableLoan = (!loan.lent && !borrowedMember(save, loan.uid)) || friendUsed[loan.uid] ||
      Object.keys(friendUsed).filter(uid => friendUsed[uid] && uid.startsWith(prefix)).length >= 3;
    const used = save.under?.day === day ? save.under.used : null;
    if (unavailableLoan || uids.some(uid => (!owned.has(uid) && uid !== loan.uid) || candy.has(uid) || used?.[uid])) {
      return "推荐队员当前不可选，请重新计算";
    }
    const arceus = team.filter(mon => isArceus(mon.id));
    if (arceus.length > 1) return "每支地下队伍只能派一只阿尔宙斯";
    if (arceus.length) {
      const key = expeditionKey(arceus[0]);
      const alreadyOut = (save.under?.slots || []).flatMap(slot => slot?.mons || []);
      if (alreadyOut.some(mon => !mon?.lent && mon && expeditionKey(mon) === key) ||
          save.mons?.some(mon => mon && used?.[mon.uid] && expeditionKey(mon) === key)) {
        return "同类阿尔宙斯已出发，请重新计算";
      }
    }
    for (const [key, draft] of Object.entries(save.eventTeams || {})) {
      const other = /^under:([0-3])$/.exec(key);
      if (other && Number(other[1]) !== bay && Array.isArray(draft) && !expeditionAt(save, Number(other[1])) &&
          uids.some(uid => draft.includes(uid))) {
        return `与槽位 ${Number(other[1]) + 1} 的草稿冲突，未改动任一队伍`;
      }
    }
    return null;
  }

  function snapshot(save, { includeFriends = false, storage, nativeOffers } = {}) {
    const dexMon = mon => pick(mon, ["id", "uid", "shiny", "reg", "ot", "rank"]);
    const under = pick(save?.under, ["best", "top", "rec", "day", "extra", "next", "plates", "sent", "used"]);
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
    const borrowed = new Map(Object.values(out.eventTeams).flat().flatMap(uid => {
      const mon = borrowedMember(save, uid);
      return mon ? [[uid, loanDetails(mon)]] : [];
    }));
    if (includeFriends) {
      for (const uid of Object.keys(save?.fl?.copies || {})) {
        const mon = borrowedMember(save, uid);
        if (mon) borrowed.set(uid, loanDetails(mon));
      }
      const cached = new Map(friendOffers(storage).map(mon => [mon.uid, mon]));
      for (const mon of nativeOffers ?? cached.values()) {
        const known = cached.get(mon.uid) ?? borrowed.get(mon.uid);
        const matches = known && known.id === mon.id && known.level === mon.level &&
          Boolean(known.shiny) === Boolean(mon.shiny) && (known.rank || 0) === (mon.rank || 0);
        borrowed.set(mon.uid, loanDetails(matches ? known : mon));
      }
    }
    if (borrowed.size) out.fl = {
      day: save?.fl?.day ?? null,
      used: Object.fromEntries(Object.keys(save?.fl?.used || {}).filter(uid =>
        save.fl.used[uid] && (includeFriends ? uid.startsWith("f:") : borrowed.has(uid))).map(uid => [uid, 1])),
      copies: Object.fromEntries(borrowed),
    };
    if (save?.link) out.link = { ...pick(save.link, ["from", "to", "side", "done", "cleared"]), stash: {} };
    return out;
  }

  function previewKey({ updatedAt, under: { sent, ...under }, ...inputs }, build, settings) {
    const day = parisDay.format(Date.now());
    return JSON.stringify([day, build, settings, under, inputs]);
  }

  return { snapshot, themes, pageBuild, expeditionAt, borrowedMember, loanDetails, friendOffers, deepest, fillBlock, previewKey };
});
