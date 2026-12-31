(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchTeamRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function isArceus(id) {
    return id === 493 || (Number.isInteger(id) && id >= 49301 && id <= 49317);
  }

  function expeditionKey(mon) {
    return isArceus(mon.id) ? `arceus:${Boolean(mon.shiny)}` : mon.uid;
  }

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function registeredTeam(save, key, byUid, rules, capacity) {
    const registered = list(save.eventTeams?.[key]);
    const savedPositions = list(save.teamAway?.[key])
      .filter(entry => Array.isArray(entry) && Number.isInteger(entry[1]) && entry[1] >= 0)
      .sort((left, right) => left[1] - right[1]);
    if (!registered.length && !savedPositions.length) return { order: [], away: [] };

    const busy = new Map();
    const remember = (mon, reason) => {
      if (mon?.uid && !busy.has(mon.uid)) busy.set(mon.uid, { mon, reason });
    };
    for (const slot of list(save.pension?.mons)) remember(slot?.mon, "培育屋");
    for (const slot of list(save.under?.slots)) {
      for (const mon of list(slot?.mons)) if (!mon?.lent) remember(mon, "地下通道");
    }
    remember(save.tradeOut?.mon, "交换中");
    remember(save.tradeIn?.mon, "交换中");
    for (const offer of [...list(save.worldOuts), ...list(save.mktOut)]) remember(offer?.mon, "交换中");
    // A save can arrive before the game moves a departed UID into teamAway.
    const positions = new Map(registered.map((uid, position) => [uid, position]));
    for (const [uid, position] of savedPositions) positions.set(uid, position);
    const box = new Set(list(save.mons).map(mon => mon?.uid));
    const away = [...positions].flatMap(([uid, position]) => {
      const member = busy.get(uid);
      return member && !box.has(uid) ? [{ ...member, position }] : [];
    }).sort((left, right) => left.position - right.position);

    const awayUids = new Set(away.map(({ mon }) => mon.uid));
    const order = registered.filter(uid => !awayUids.has(uid));
    const ready = order.map(uid => byUid.get(uid)).filter(Boolean);
    // The game restores a returned UID when it reads the registration.
    for (const [uid, position] of savedPositions) {
      const member = byUid.get(uid);
      if (!member || ready.length >= capacity || ready.some(other =>
        other.uid === uid || rules.keyOf(other) === rules.keyOf(member) || rules.apart(other, member))) continue;
      const next = ready[position];
      order.splice(next ? order.indexOf(next.uid) : order.length, 0, uid);
      ready.splice(position, 0, member);
    }
    return { order, away: away.slice(0, Math.max(0, capacity - ready.length)) };
  }

  function create({ data, distinguishShiny = false } = {}) {
    const forms = data?.forms || {};
    const singleBases = new Set(Object.values(forms)
      .filter((form) => form.single)
      .map((form) => form.base));
    const teamApart = data?.config?.teamApart || [];

    function keyOf(mon) {
      const form = forms[mon?.id];
      if (form?.mega) return "mega";
      if (form?.single || singleBases.has(mon?.id)) return `sp:${form?.base ?? mon.id}`;
      return distinguishShiny ? `${mon?.shiny ? "shiny" : "mon"}:${mon?.id}` : String(mon?.id);
    }

    function apart(left, right) {
      return teamApart.some(([id, ids]) =>
        (left?.id === id && ids.includes(right?.id)) || (right?.id === id && ids.includes(left?.id)));
    }

    return { keyOf, apart };
  }

  return { create, registeredTeam, isArceus, expeditionKey };
});
