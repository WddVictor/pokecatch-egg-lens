(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./team-rules.js"), require("./save-signature.js"));
  } else {
    root.PokecatchLeagueModel = factory(root.PokecatchTeamRules, root.PokecatchSaveSignature);
  }
})(typeof self !== "undefined" ? self : this, function (teamRules, saveSignatureModule) {
  const TEAM_SIZE = 6;
  const MAX_TIER = 5;
  const WEATHER_SLOT_MS = 3_600_000;

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function regionKey(region) {
    return region === "kanto2" ? "johto" : region || "kanto";
  }

  function regionDone(save, entry) {
    return (save.adv?.unlocked ?? 0) > entry.lastChapter
      || list(save.adv?.badges).includes(entry.championBadge);
  }

  function create({ data }) {
    const dex = data.pokemon;
    const rules = teamRules.create({ data, distinguishShiny: false });
    const saveSignature = saveSignatureModule.create({ data });
    const stable = value => JSON.stringify(value, saveSignature.sortKeys);
    const legendLimit = data.legendZones.ELITE.LEGENDS;

    function targets(save = {}, asOf = Date.now()) {
      if (!list(save.adv?.badges).includes("Forêt")) return [];
      return Object.entries(data.league.regions).flatMap(([region, entry]) => {
        if (!list(entry.members).length || !regionDone(save, entry)) return [];
        const maxCleared = save.eliteLeague?.[region]?.t ?? 0;
        const complete = maxCleared >= MAX_TIER;
        return [{
          zone: region, region, nextTier: complete ? MAX_TIER : maxCleared + 1,
          maxCleared, complete, open: !complete, members: entry.members,
        }];
      });
    }

    function usable(mon) {
      return Boolean(mon?.uid && dex[mon.id] && Number(mon.level) > 0 && Number.isFinite(Number(mon.level)));
    }

    function regionAllowed(save, region, mon) {
      if (!save.link) return true;
      const destination = regionKey(save.link.to);
      return (regionKey(region) === destination) === (regionKey(mon.reg) === destination);
    }

    function eligible(save = {}, region) {
      return list(save.mons).filter((mon) => usable(mon) && regionAllowed(save, region, mon));
    }

    function currentTeam(save = {}, region) {
      const byUid = new Map(eligible(save, region).map((mon) => [mon.uid, mon]));
      const active = save.adv?.league?.reg === region;
      const registered = list(save.eventTeams?.[`league:${region}`]);
      const side = regionKey(region) === regionKey(save.link?.to) ? "to" : "from";
      const adventure = save.link && side !== save.link.side ? save.link.stash?.team : save.team;
      const roster = active ? list(save.adv.league.team) : registered.length ? registered : list(adventure);
      const warnings = [];
      const distinct = [];
      const keys = new Set();
      let legends = 0;
      for (const uid of roster) {
        const mon = byUid.get(uid);
        if (!mon) {
          warnings.push(`${uid} 不可用，已移除`);
          continue;
        }
        const key = rules.keyOf(mon);
        if (keys.has(key)) {
          warnings.push(`${uid} 的物种或形态重复，已移除`);
        } else if (distinct.some((other) => rules.apart(other, mon))) {
          warnings.push(`${uid} 与队友互斥，已移除`);
        } else {
          keys.add(key);
          distinct.push(mon);
        }
      }
      const team = distinct.filter((mon) => {
        const { legendary, mythical } = dex[mon.id];
        if ((!legendary && !mythical) || legends++ < legendLimit) return true;
        warnings.push(`${mon.uid} 超出传说与幻之宝可梦数量上限，已移除`);
        return false;
      });
      if (team.length > TEAM_SIZE) warnings.push(`队伍超过 ${TEAM_SIZE} 只，已移除超出的成员`);
      const source = active ? "active" : registered.length ? "league" : team.length ? "adventure" : "none";
      return { team: team.slice(0, TEAM_SIZE), source, warnings };
    }

    function leagueFillBlock(save, region, tier, order, target = save && targets(save).find(row => row.region === region)) {
      if (save?.adv?.league?.reg === region) return "联盟挑战进行中，请先结束挑战";
      if (!target) return "该联盟尚未开放";
      if (target.complete || tier !== target.nextTier) return "只能填入当前下一阶";
      if (!Array.isArray(order) || !order.length) return "没有可填入的队伍";
      if (order.length > TEAM_SIZE) return `联盟队伍最多 ${TEAM_SIZE} 只`;
      if (new Set(order).size !== order.length) return "队伍有重复成员";
      const byUid = new Map(eligible(save, region).map((mon) => [mon.uid, mon]));
      const members = order.map((uid) => byUid.get(uid));
      if (members.includes(undefined)) return "有成员不在当前可选盒子或不可用";
      if (new Set(members.map(rules.keyOf)).size !== members.length) return "队伍有重复物种或形态";
      if (members.some((mon, index) => members.slice(0, index).some((other) => rules.apart(mon, other)))) {
        return "队伍有互斥成员";
      }
      if (members.filter(({ id }) => dex[id].legendary || dex[id].mythical).length > legendLimit) {
        return `传说与幻之宝可梦合计最多 ${legendLimit} 只`;
      }
      return null;
    }

    function normalizedSave(save = {}) {
      const eventTeams = Object.fromEntries(Object.entries(save.eventTeams || {})
        .filter(([key, team]) => /^league:/.test(key) && Array.isArray(team) && team.length));
      return { ...save, mons: trackedMons(save), eventTeams, pension: [], under: [] };
    }

    function trackedMons(save = {}) {
      const all = list(save.mons);
      const maxed = all.filter(mon => Number(mon?.level) === 100);
      return [...maxed].sort((left, right) =>
        String(left.uid ?? left.id ?? "").localeCompare(String(right.uid ?? right.id ?? "")));
    }

    function signature(save = {}, region, tier, order, seeds) {
      const { unlocked, badges, paidLeaders, league } = save.adv || {};
      return saveSignature.signature(normalizedSave(save), [
        region, tier, order, seeds,
        { eliteLeague: save.eliteLeague, unlocked, badges, paidLeaders, league },
      ]);
    }

    function simulationData(save = {}, asOf = Date.now()) {
      const { trainer, roam, travel, adv, buffs } = save;
      const expired = Object.entries(roam?.at || {})
        .filter(([, entry]) => entry?.until != null && entry.until <= asOf)
        .map(([id]) => id);
      return {
        hour: Math.floor(asOf / WEATHER_SLOT_MS), expired, trainer, roam, travel, chapter: adv?.chapter,
        activeBuffs: saveSignatureModule.activeBuffs(buffs, asOf), signature: signature(save),
      };
    }

    function simulationSignature(save = {}, asOf = Date.now()) {
      return stable(simulationData(save, asOf));
    }

    function simulationParts(save = {}, asOf = Date.now()) {
      const { hour, expired, trainer, roam, travel, chapter, activeBuffs } = simulationData(save, asOf);
      const saved = saveSignature.save(normalizedSave(save));
      const { unlocked, badges, paidLeaders, league } = save.adv || {};
      return {
        "盒子": stable(saved.mons),
        "队伍": stable(saved.team),
        "联盟登记": stable(saved.eventTeams),
        "图鉴": stable(saved.dex),
        "连线": stable(saved.link),
        "四天王进度": stable({ eliteLeague: save.eliteLeague, unlocked, badges, paidLeaders, league }),
        "天气时段": String(hour),
        "漫游到期": stable(expired),
        "训练家": stable(trainer),
        "漫游": stable(roam),
        "旅行": stable(travel),
        "战斗地点": stable(chapter),
        "生效树果": stable(activeBuffs),
      };
    }

    return { targets, currentTeam, eligible, signature, simulationSignature, simulationParts, leagueFillBlock };
  }

  return { create };
});
