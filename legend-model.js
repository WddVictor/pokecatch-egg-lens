(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./battle-data.js"), require("./team-rules.js"), require("./save-signature.js"));
  } else {
    root.PokecatchLegendModel = factory(root.PokecatchBattleData, root.PokecatchTeamRules, root.PokecatchSaveSignature);
  }
})(typeof self !== "undefined" ? self : this, function (defaultData, teamRules, saveSignatureModule) {
  const DAY_MS = 86_400_000;
  const WEEK_MS = 7 * DAY_MS;
  const WEATHER_SLOT_MS = 3_600_000;
  const TEAM_SIZE = 6;
  const MAX_TIER = 5;
  const UNDERGROUND_BADGE = "Forêt";
  const parisDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  });

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function weekStart(asOf) {
    const date = new Date(asOf);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(),
      date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  }

  function nightAt(save, asOf) {
    const hour = new Date(asOf).getHours();
    const tutorial = save.adv?.chapter === 0 && !(save.adv.unlocked > 0);
    return !tutorial && (hour >= 20 || hour < 8);
  }

  function windowOpen(save, zone, asOf) {
    const night = nightAt(save, asOf);
    if (zone.when && (zone.when === "night") !== night) return false;
    if (!zone.moon) return true;
    if (!night) return false;
    const { year, month, day } = Object.fromEntries(
      parisDate.formatToParts(Number(asOf) - 8 * 3_600_000).map(({ type, value }) => [type, value]),
    );
    const dayIndex = Date.UTC(+year, +month - 1, +day) / DAY_MS;
    const cycle = (dayIndex % 8 + 8) % 8;
    return zone.moon === (cycle < 2 ? "full" : cycle < 4 ? "wane" : cycle < 6 ? "new" : "wax");
  }

  function clearedTier(save, zone) {
    const record = save.elite?.[zone];
    return record?.r?.t ?? record?.t ?? 0;
  }

  function regionKey(region) {
    return region === "kanto2" ? "johto" : region || "kanto";
  }

  function matchesRegion(target, region) {
    return region === "all" ? target?.region !== "mega" : target?.region === region;
  }

  function create({ data, battle, weatherSlotMs = WEATHER_SLOT_MS }) {
    const dex = data.pokemon;
    const forms = data.forms || {};
    const species = Object.values(dex);
    const { ZONES, ROAM_ZONES, ELITE, MEGA_ZONES = [], MEGA_RAID } = data.legendZones;
    const megaById = new Map(MEGA_ZONES.map((zone) => [zone.id, zone]));
    const zones = new Map([...ROAM_ZONES, ...ZONES, ...MEGA_ZONES].map((zone) => [zone.id, zone]));
    const chromaOn = Boolean(ELITE.CHROMA_CONFIG?.ON);
    const megaCalendar = MEGA_RAID && new Intl.DateTimeFormat("en-CA", {
      timeZone: MEGA_RAID.TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    });
    const itemRewards = new Set(Object.values(ELITE.ITEMS).map(([id, tier]) => `${id}:${tier}`));
    const regions = new Map((data.dailyRegions || []).map((region) => [region.key, region]));
    const teamRulesOf = teamRules.create({ data, distinguishShiny: false });
    const saveSignature = saveSignatureModule.create({ data });
    const stable = value => JSON.stringify(value, saveSignature.sortKeys);

    function regionDone(save, key) {
      const region = regions.get(key);
      return Boolean(region && (save.adv?.unlocked > region.chapter || list(save.adv?.badges).includes(region.badge)));
    }

    function ownedIds(save) {
      const pension = list(save.pension?.mons).map((slot) => slot?.mon);
      const under = list(save.under?.slots).flatMap((slot) => list(slot?.mons));
      return new Set(list(save.mons).concat(pension, under).filter(Boolean).map((mon) => mon.id));
    }

    function conditionMet(save, zone, condition, owned) {
      if (!condition) return false;
      const { kind, ids, item, list: conditions, type, types, need, field, key } = condition;
      const badges = list(save.adv?.badges);
      const caught = (id) => Boolean(save.dex?.[id]);
      switch (kind) {
        case "all":
          return conditions.every((entry) => conditionMet(save, zone, entry, owned));
        case "owns":
          return ids.every((id) => owned.has(id));
        case "item":
        case "items":
          return (Number(save.items?.[item]) || 0) + (Number(save.link?.stash?.items?.[item]) || 0) >= (need ?? 1);
        case "league":
          return regionDone(save, condition.region);
        case "door":
          return Boolean(save.zoneDoors?.[key]);
        case "tally":
          return (save.stats?.byReg?.[zone.region]?.[field] ?? 0) >= need;
        case "stat":
          return (save.stats?.[field] ?? 0) >= need;
        case "eggs":
          return badges.includes(condition.badge) && save.adv.questFrom?.[key] != null
            && (save.stats?.hatched ?? 0) - save.adv.questFrom[key] >= need;
        case "elite":
          return clearedTier(save, condition.zone) >= condition.tier;
        case "type":
        case "types":
        case "dex":
        case "count": {
          const [first, last] = condition.dex || zone.dex;
          const required = species.filter((entry) => {
            if (entry.id < first || entry.id > last || entry.mythical) return false;
            if (kind === "dex") return true;
            if (kind === "types") {
              return entry.id !== zone.id && !(entry.legendary && entry.id >= zone.dex[0])
                && entry.types.some((entryType) => types.includes(entryType));
            }
            return !entry.legendary && (kind === "count" || entry.types.includes(type));
          });
          return kind === "count" ? required.filter((entry) => caught(entry.id)).length >= need
            : required.every((entry) => caught(entry.id));
        }
        default:
          return false;
      }
    }

    function registeredForm(save, zone, week) {
      const { id, week: savedWeek } = save.aurora || {};
      const weekMatches = !savedWeek || (Number.isFinite(week) && Date.parse(savedWeek) === week);
      return weekMatches && zone.forms.includes(id) ? id : null;
    }

    function zoneState(save, zone, owned, asOf, week) {
      const caught = (id) => Boolean(save.dex?.[id]);
      if (!zone || zone.wb || zone.mega || zone.mch) return "locked";
      if (!zone.forms && caught(zone.id) && owned.has(zone.id)) return "done";
      if (zone.roam) return "locked";
      if (!conditionMet(save, zone, zone.cond, owned)) {
        return zone.cond?.kind === "door" && list(save.adv?.badges).includes(zone.badge) ? "sealed" : "locked";
      }
      if (zone.forms) {
        if (zone.forms.every(caught)) return "done";
        const form = registeredForm(save, zone, week);
        return form != null && caught(form) ? "locked" : "open";
      }
      return windowOpen(save, zone, asOf) ? "open" : "locked";
    }

    function stateOf(save = {}, zone) {
      const asOf = Date.now();
      return zoneState(save, zones.get(Number(zone)), ownedIds(save), asOf, weekStart(asOf));
    }

    function bossOf(zone, week) {
      if (!zone.forms) return zone.boss ?? zone.id;
      const index = Math.floor(week / WEEK_MS);
      const form = zone.forms[index % zone.forms.length];
      return dex[form] ? form : null;
    }

    function zoneChroma(save, zone, boss) {
      const { cx, cxf } = save.elite?.[zone.id] ?? {};
      if (!zone.forms) return cx;
      if (boss == null) return undefined;
      if (cxf) return cxf[boss];
      if (!cx) return undefined;
      const mon = cx.uid && list(save.mons).find(mon => mon?.uid === cx.uid);
      const legacyBoss = zone.forms.includes(mon?.id) ? mon.id : cx.won ? bossOf(zone, weekStart(cx.won)) : null;
      return legacyBoss === boss ? cx : undefined;
    }

    function gemFor(boss, tier, rarity) {
      const types = dex[boss]?.types;
      const useSecond = tier === 3 || (tier === 5 && rarity === 4);
      const type = (useSecond && types?.[1]) || types?.[0];
      return type ? { type, rarity } : null;
    }

    function gemOf(zone) {
      const entry = zones.get(Number(zone));
      return entry ? gemFor(entry.boss ?? entry.id, 1, entry.mega ? 4 : 3) : null;
    }

    function megaLocalDate(time) {
      const { year, month, day } = Object.fromEntries(
        megaCalendar.formatToParts(time).map(({ type, value }) => [type, value]),
      );
      return `${year}-${month}-${day}`;
    }

    function megaLocalMidnight(date) {
      const utcMidnight = Date.parse(date);
      // Bracket local midnight to account for the time zone's changing UTC offset.
      let low = utcMidnight - DAY_MS;
      let high = utcMidnight + DAY_MS;
      while (low < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (megaLocalDate(middle) < date) low = middle + 1;
        else high = middle;
      }
      return low;
    }

    function megaBossFor(week) {
      const { ANCHOR, BOSSES } = MEGA_RAID;
      const index = Math.round((week - Date.parse(ANCHOR)) / WEEK_MS);
      return BOSSES[((index % BOSSES.length) + BOSSES.length) % BOSSES.length];
    }

    function nextMegaOpen(zone, week) {
      for (let offset = 1; offset <= MEGA_RAID.BOSSES.length; offset++) {
        const candidate = week + offset * WEEK_MS;
        if (megaBossFor(candidate) !== zone) continue;
        const nextOpenDate = new Date(candidate).toISOString().slice(0, 10);
        return { nextOpenDate, nextOpenAt: megaLocalMidnight(nextOpenDate) };
      }
      return { nextOpenDate: null, nextOpenAt: null };
    }

    function megaTargets(save, time, owned) {
      if (!MEGA_RAID?.ON || !megaById.size || !(regionDone(save, "kalos") || save.megaRaid?.ignoreLock)) return [];

      const localDate = Number.isFinite(time) ? Date.parse(megaLocalDate(time)) : NaN;
      const daysSinceOpen = (new Date(localDate).getUTCDay() - MEGA_RAID.WEEKDAY + 7) % 7;
      const week = localDate - daysSinceOpen * DAY_MS;
      const activeBoss = megaBossFor(week);
      return MEGA_RAID.BOSSES.flatMap((id) => {
        const zone = megaById.get(id);
        if (!zone) return [];
        const record = save.elite?.[id];
        const maxCleared = Math.min(clearedTier(save, id), MAX_TIER);
        const capDone = Boolean(record?.mc?.caught || record?.got?.[1] === "capture");
        const caught = Boolean(record?.cx?.caught);
        const complete = capDone && maxCleared >= MAX_TIER && caught;
        const nextTier = !capDone ? 7 : complete ? 6 : Math.min(maxCleared + 1, 6);
        const reward = !capDone ? "capture" : nextTier === 6 ? "shiny" : MEGA_RAID.REWARDS[nextTier] ?? null;
        const ownsBase = owned.has(zone.base);
        const active = daysSinceOpen === 0 && activeBoss === id;
        let reason = null;
        if (complete) reason = "done";
        else if (!ownsBase) reason = "missing-base";
        else if (daysSinceOpen !== 0) reason = "not-tuesday";
        else if (!active) reason = "not-this-week";
        return [{
          zone: id,
          boss: id,
          name: dex[id]?.name ?? zone.zone,
          zoneName: zone.zone,
          region: "mega",
          base: zone.base,
          baseName: dex[zone.base]?.name ?? String(zone.base),
          ownsBase,
          capDone,
          maxCleared,
          nextTier,
          complete,
          gem: reward === "gem" ? gemFor(id, nextTier, 4) : null,
          reward,
          chromaStage: caught ? 3 : maxCleared >= MAX_TIER ? 2 : 0,
          rotation: { active, ...nextMegaOpen(id, week) },
          open: reason === null,
          reason,
        }];
      });
    }

    function targets(save = {}, asOf = Date.now()) {
      const time = new Date(asOf).getTime();
      const week = weekStart(time);
      const owned = ownedIds(save);
      const rows = [];
      for (const zone of ZONES) {
        if (zone.wb || zone.noElite || zone.mega || zone.roam || zone.mch) continue;
        if (zoneState(save, zone, owned, time, week) !== "done") continue;
        const boss = bossOf(zone, week);
        const maxCleared = Math.min(clearedTier(save, zone.id), MAX_TIER);
        const cx = zoneChroma(save, zone, boss);
        const chromaStage = chromaOn ? (cx?.caught ? 3 : cx?.won ? 2 : maxCleared >= MAX_TIER ? 1 : 0) : 0;
        const complete = Boolean(cx?.caught) || (!chromaOn && maxCleared >= MAX_TIER);
        const finalTier = chromaOn ? 6 : MAX_TIER;
        const nextTier = complete ? finalTier : Math.min(maxCleared + 1, finalTier);
        const reward = ELITE.REWARDS[nextTier] ?? (nextTier === 6 ? "shiny" : null);
        const gemReward = ELITE.REWARDS[nextTier] === "gem" && !itemRewards.has(`${zone.id}:${nextTier}`);
        let reason = null;
        if (boss == null) reason = "form-pending";
        else if (!windowOpen(save, zone, time)) reason = "time-window";
        else if (!list(save.adv?.badges).includes(UNDERGROUND_BADGE)) reason = "elite-locked";
        rows.push({
          zone: zone.id,
          boss,
          name: dex[boss ?? zone.id]?.name ?? zone.title ?? zone.zone,
          region: zone.region,
          maxCleared,
          nextTier,
          complete,
          gem: gemReward ? gemFor(boss, nextTier, 3) : null,
          reward,
          chromaStage,
          open: reason === null,
          reason,
        });
      }
      return rows.concat(megaTargets(save, time, owned));
    }

    function usable(mon) {
      return Boolean(mon?.uid && dex[mon.id] && Number(mon.level) > 0 && Number.isFinite(Number(mon.level)));
    }

    function zoneAllowed(save, zone, mon) {
      if (!save.link) return true;
      const destination = regionKey(save.link.to);
      return (regionKey(zones.get(Number(zone))?.region) === destination) === (regionKey(mon.reg) === destination);
    }

    function eligible(save = {}, zone) {
      return list(save.mons).filter((mon) => usable(mon) && zoneAllowed(save, zone, mon));
    }

    function legendFillBlock(save, zone, tier, order, target = save && targets(save).find(row => row.zone === Number(zone))) {
      if (!target) return "该传说区域尚未通关或不可用";
      if (target.region === "mega") {
        if (target.reason === "done") {
          if (!target.ownsBase) return `尚未拥有 ${target.baseName}，无法挑战`;
          if (!target.rotation?.active) return "该团体战尚未开放";
        } else if (!target.open) {
          if (target.reason === "missing-base") return `尚未拥有 ${target.baseName}，无法挑战`;
          if (target.reason === "not-tuesday") return "今日不是周二，团体战未开放";
          if (target.reason === "not-this-week") return "本周不是该 Boss，无法前往";
          return "该团体战尚未开放";
        }
      }
      if (!Array.isArray(order) || order.length === 0) return "没有可填入的队伍";
      if (order.length > TEAM_SIZE) return `区域队伍最多 ${TEAM_SIZE} 只`;
      if (new Set(order).size !== order.length) return "队伍有重复成员";
      const byUid = new Map(eligible(save, zone).map((mon) => [mon.uid, mon]));
      const members = order.map((uid) => byUid.get(uid));
      if (members.includes(undefined)) return "有成员不在当前可选盒子或不可用";
      if (new Set(members.map(teamRulesOf.keyOf)).size !== members.length) return "队伍有重复物种或形态";
      if (members.some((mon, index) => members.slice(0, index).some((other) => teamRulesOf.apart(mon, other)))) {
        return "队伍有互斥成员";
      }
      if (members.filter(({ id }) => dex[id].legendary || dex[id].mythical).length > ELITE.LEGENDS) {
        return `传说与幻之宝可梦合计最多 ${ELITE.LEGENDS} 只`;
      }
      return null;
    }

    function expectedDamage(move, attacker, defender, attackerTypes, defenderTypes) {
      const physical = move.cat === "phys";
      const attack = physical ? attacker.atk : attacker.spa;
      const defense = physical ? defender.def : defender.spd;
      const stab = attackerTypes.includes(move.type) ? 1.5 : 1;
      return move.power * (move.acc / 100) * stab * battle.typeMultiplier(move.type, defenderTypes)
        * attack / Math.max(1, defense);
    }

    function configuredMove(key, mon) {
      const move = data.moves[key];
      return move ? { ...move, power: battle.movePower(key, mon), acc: battle.moveAcc(key, mon) } : null;
    }

    function scoreCandidates(save, zone, boss, tier) {
      const rules = data.legendZone;
      const effectiveTier = tier === 7 ? 1 : Math.min(tier, MAX_TIER);
      const enemy = { id: boss, level: data.config.maxLevel, rank: effectiveTier };
      const enemyTypes = dex[boss].types;
      const enemyStats = battle.statsOf(enemy);
      const [hpAdj, powerAdj] = (ELITE.ADJ[boss] ?? ELITE.ADJ[zone.id])?.[effectiveTier - 1] ?? [1, 1];
      const overrides = zone.elite?.[boss]?.[effectiveTier] ?? zone.elite?.[effectiveTier];
      const [chromaHp, chromaPower] = tier === 6 ? ELITE.CHROMA?.[boss] ?? ELITE.CHROMA?.[zone.id] ?? [1, 1] : [1, 1];
      const hpScale = overrides?.hp ?? (ELITE.BASE.hp ?? rules.HP) * hpAdj * ELITE.HP[effectiveTier];
      const power = (overrides?.power ?? (ELITE.BASE.power ?? rules.POWER) * powerAdj * ELITE.POWER[effectiveTier]) * chromaPower;
      enemy.hpMult = hpScale * chromaHp * (1 + data.config.enemyHpPerAlly * (TEAM_SIZE - 1));
      const enemyHp = Math.max(1, battle.maxHp(enemy, undefined, { hpBoost: 1 }));
      const counter = configuredMove(zone.counter, enemy);
      const burst = configuredMove(zone.burst, enemy);
      const shinyBonusOf = battle.ownedShinyBonus?.(save.dex);

      return eligible(save, zone.id).filter(mon => Number(mon.level) === 100).map((mon) => {
        const entry = dex[mon.id];
        const shinyBonus = shinyBonusOf?.(mon);
        const rank = Math.max(0, Math.min(data.config.rankMax, Math.trunc(mon.rank) || 0));
        const context = { rank: Math.min(rank, effectiveTier) + Math.max(0, rank - effectiveTier) * ELITE.OVER, hpBoost: 1 };
        const stats = battle.statsOf(mon, shinyBonus, context);
        const hp = Math.max(1, battle.maxHp(mon, shinyBonus, context));
        const attack = battle.bestMoveAgainst(mon, enemyTypes);
        const reply = battle.bestMoveAgainst(enemy, entry.types);
        const incoming = (move) => expectedDamage(move, enemyStats, stats, enemyTypes, entry.types);
        const burstMove = burst && battle.typeMultiplier(burst.type, entry.types) > 0 ? burst : reply;
        const pressure = (incoming(counter ?? reply) * rules.COUNTER * (rules.RAGE - 1)
          + incoming(burstMove) * rules.BURST) * power / (rules.RAGE * hp);
        const offense = expectedDamage(attack, stats, enemyStats, entry.types, enemyTypes) / enemyHp;
        const speed = (stats.spe - enemyStats.spe) / Math.max(1, stats.spe + enemyStats.spe);
        return {
          mon,
          key: teamRulesOf.keyOf(mon),
          legend: Boolean(entry.legendary || entry.mythical),
          score: offense - 0.35 * pressure + 0.05 * speed,
        };
      }).sort((left, right) => right.score - left.score);
    }

    function candidates(save = {}, zone, tier, count = 3, asOf = Date.now()) {
      const entry = zones.get(Number(zone));
      const limit = Math.trunc(count);
      if (!entry || !Number.isFinite(limit) || limit < 1) return [];
      const step = Number(tier);
      if (!ELITE.TIERS.includes(step) && !(step === 6 && (entry.mega || chromaOn)) && !(step === 7 && entry.mega)) return [];
      const boss = bossOf(entry, weekStart(asOf));
      if (!dex[boss]) return [];
      const ranked = scoreCandidates(save, entry, boss, step);

      function completeTeam(prefix, start) {
        const members = prefix.slice();
        let legends = members.filter((member) => member.legend).length;
        for (let index = start; index < ranked.length && members.length < TEAM_SIZE; index++) {
          const member = ranked[index];
          if (member.legend && legends >= ELITE.LEGENDS) continue;
          if (members.some((other) => other.mon.uid === member.mon.uid || other.key === member.key
            || teamRulesOf.apart(other.mon, member.mon))) continue;
          members.push({ ...member, index });
          legends += Number(member.legend);
        }
        return {
          members,
          fixed: prefix.length,
          score: members.reduce((sum, member) => sum + member.score, 0),
        };
      }

      const pending = [completeTeam([], 0)];
      const teams = [];
      const seen = new Set();
      while (pending.length && teams.length < limit + 2) {
        pending.sort((left, right) => right.members.length - left.members.length || right.score - left.score);
        const { members, fixed } = pending.shift();
        if (!members.length || members.length < (teams[0]?.team.length ?? 0)) break;
        if (members.length > (teams[0]?.team.length ?? 0)) {
          teams.length = 0;
          seen.clear();
        }
        const team = members.map(({ mon }) => mon);
        const order = team.map(({ uid }) => uid);
        const key = JSON.stringify([...order].sort());
        if (!seen.has(key)) {
          seen.add(key);
          teams.push({ team, order });
        }
        for (let slot = fixed; slot < members.length; slot++) {
          const prefix = members.slice(0, slot);
          let start = members[slot].index + 1;
          while (ranked.length - start >= members.length - slot) {
            const alternate = completeTeam(prefix, start);
            if (alternate.members.length >= members.length) {
              pending.push(alternate);
              break;
            }
            const replacement = alternate.members[slot];
            if (!replacement) break;
            start = replacement.index + 1;
          }
        }
      }
      return teams.slice(0, limit);
    }

    function currentTeam(save = {}, zone) {
      const byUid = new Map(list(save.mons).filter(usable).map((mon) => [mon.uid, mon]));
      const warnings = [];
      function resolve(uids) {
        return list(uids).flatMap((uid) => {
          const mon = byUid.get(uid);
          if (mon && zoneAllowed(save, zone, mon)) return [mon];
          warnings.push(`${uid} 不可用，已移除`);
          return [];
        });
      }

      const registered = resolve(save.eventTeams?.[`zone:${zone}`]);
      const link = save.link;
      const side = regionKey(zones.get(Number(zone))?.region) === regionKey(link?.to) ? "to" : "from";
      const adventure = link && side !== link.side ? link.stash?.team : save.team;
      const roster = registered.length ? registered : resolve(adventure);
      const source = registered.length ? "zone" : roster.length ? "adventure" : "none";
      const keys = new Set();
      const distinct = [];
      for (const mon of roster) {
        const key = teamRulesOf.keyOf(mon);
        if (keys.has(key)) warnings.push(`${mon.uid} 的物种或形态重复，已移除`);
        else if (distinct.some((other) => teamRulesOf.apart(other, mon))) warnings.push(`${mon.uid} 与队友互斥，已移除`);
        else {
          keys.add(key);
          distinct.push(mon);
        }
      }

      let legends = 0;
      const team = distinct.filter((mon) => {
        const { legendary, mythical } = dex[mon.id];
        if ((!legendary && !mythical) || legends++ < ELITE.LEGENDS) return true;
        warnings.push(`${mon.uid} 超出传说与幻之宝可梦数量上限，已移除`);
        return false;
      });
      if (team.length > TEAM_SIZE) warnings.push(`队伍超过 ${TEAM_SIZE} 只，已移除超出的成员`);
      return { team: team.slice(0, TEAM_SIZE), source, warnings };
    }

    function normalizedSave(save = {}) {
      const dex = Object.fromEntries(Object.entries(save.dex || {}).map(([id, entry]) => [id, {
        caught: Boolean(entry?.caught), shiny: Boolean(entry?.shiny),
      }]));
      const pension = { mons: list(save.pension?.mons).flatMap(({ mon }) =>
        mon?.id == null ? [] : [{ mon: { id: mon.id } }]) };
      const under = { slots: list(save.under?.slots).map(slot => ({
        mons: list(slot?.mons).flatMap(mon => mon?.id == null ? [] : [{ id: mon.id }]),
      })) };
      return { mons: trackedMons(save), dex, pension, under,
        link: save.link && { from: save.link.from, to: save.link.to, side: save.link.side } };
    }

    function evaluationSignature(save, zone) {
      return saveSignature.evaluation(currentTeam(save, zone));
    }

    function trackedMons(save = {}) {
      const all = list(save.mons);
      const maxed = all.filter(mon => Number(mon?.level) === 100);
      return [...maxed].sort((left, right) =>
        String(left.uid ?? left.id ?? "").localeCompare(String(right.uid ?? right.id ?? "")));
    }

    function signature(save = {}, zone, tier, order, seeds) {
      return saveSignature.signature(normalizedSave(save), [zone, tier, order, seeds]);
    }

    function signatureParts(save = {}) {
      const saved = saveSignature.save(normalizedSave(save));
      return {
        "盒子": stable(saved.mons),
        "图鉴": stable(saved.dex),
        "连线": stable(saved.link),
        "培育屋": stable(saved.pension),
        "地下通道": stable(saved.under),
      };
    }

    function rotationKey(rows = []) {
      const bosses = rows.filter(({ zone }) => zones.get(zone)?.forms).map(({ zone, boss }) => [zone, boss]);
      return bosses.length ? `:${JSON.stringify(bosses)}` : "";
    }

    function simulationEnvironment(save, asOf) {
      const { trainer, roam, travel, adv, buffs } = save;
      const expired = Object.entries(roam?.at || {})
        .filter(([, entry]) => entry?.until != null && entry.until <= asOf)
        .map(([id]) => id);
      return {
        "天气时段": String(Math.floor(asOf / weatherSlotMs)),
        "漫游到期": stable(expired),
        "训练家": stable(trainer),
        "漫游": stable(roam),
        "旅行": stable(travel),
        "战斗地点": stable([adv?.chapter, adv?.unlocked, adv?.badges, adv?.league?.back ?? adv?.zone?.back ?? adv?.event?.back]),
        "生效树果": stable(saveSignatureModule.activeBuffs(buffs, asOf)),
      };
    }

    function simulationSignature(save, asOf = Date.now()) {
      return stable([signature(save), simulationEnvironment(save, asOf)]);
    }

    function simulationParts(save, asOf = Date.now()) {
      return { ...signatureParts(save), ...simulationEnvironment(save, asOf) };
    }

    return { stateOf, targets, currentTeam, eligible, candidates, gemOf, signature, evaluationSignature, signatureParts, rotationKey,
      simulationSignature, simulationParts, legendFillBlock, matchesRegion };
  }

  let defaultModel;
  function legendFillBlock(save, zone, tier, order, target) {
    defaultModel ??= create({ data: defaultData });
    return defaultModel.legendFillBlock(save, zone, tier, order, target);
  }

  return { create, legendFillBlock, matchesRegion };
});
