(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchRecommend = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const CANDY_SIZE = 6;
  const CANDY_FLOORS = 20;

  function create({ data, battle, regions }) {
    const cfg = data.config;
    const dex = data.pokemon;
    const forms = data.forms || {};
    const singleBases = new Set(Object.values(forms)
      .filter((form) => form.single)
      .map((form) => form.base));
    const leagueCaps = [[13, 151], [29, 251], [47, 386], [64, 493]];

    function maxDex(save) {
      const unlocked = Number(save?.adv?.unlocked);
      let value = 151;
      for (const [chapter, cap] of leagueCaps) {
        if (Number.isFinite(unlocked) && unlocked > chapter) value = Math.max(value, cap);
      }
      if (Number.isFinite(unlocked) && unlocked > 82) value = 649;
      if (!Number.isFinite(unlocked)) return 151;
      return Math.min(649, Math.max(151, value));
    }

    function regionKey(region) {
      return region === "kanto2" ? "johto" : (region || "kanto");
    }

    function groupOf(save, region) {
      if (!save?.link) return "all";
      return regionKey(region) === regionKey(save.link.to) ? "to" : "from";
    }

    function keyOf(mon) {
      const form = forms[mon.id];
      if (form?.single || singleBases.has(mon.id)) return `sp:${form?.base ?? mon.id}`;
      return `${mon.shiny ? "shiny" : "mon"}:${mon.id}`;
    }

    function apart(left, right) {
      return (cfg.teamApart || []).some(([id, list]) =>
        (left.id === id && list.includes(right.id)) || (right.id === id && list.includes(left.id)));
    }

    function eligible(save) {
      return (Array.isArray(save?.mons) ? save.mons : []).filter((mon) => {
        if (!mon || mon.egg || !Number.isFinite(Number(mon.level)) || !dex[mon.id]) return false;
        if (save.link && groupOf(save, mon.reg || "kanto") === "to") return false;
        return true;
      });
    }

    function candidateInfo(mon) {
      const entry = dex[mon.id];
      return {
        uid: mon.uid,
        id: mon.id,
        name: entry?.name || `#${mon.id}`,
        level: Number(mon.level),
        rank: Math.max(0, Math.floor(Number(mon.rank) || 0)),
        shiny: !!mon.shiny,
        types: entry?.types || [],
      };
    }

    function currentTeam(save, key) {
      if (key === "candy" && save?.candy?.run?.mons?.length) {
        return save.candy.run.mons.map((mon) => ({ ...mon, uid: mon.src || mon.uid }));
      }
      const uids = key === "candy" ? save?.eventTeams?.candy : save?.eventTeams?.bloc;
      const byUid = new Map((save?.mons || []).map((mon) => [mon.uid, mon]));
      return (Array.isArray(uids) ? uids : []).map((uid) => byUid.get(uid)).filter(Boolean);
    }

    function candyFloors(save, context) {
      const cap = maxDex(save);
      const floors = [];
      for (let offset = 0; offset < CANDY_FLOORS; offset++) {
        const number = (Number(context.floor) || 1) + offset;
        if (number % (data.candyRun?.STEP || 5) === 0) continue;
        const floor = battle.candyFloor(context.day, context.type, number, cap);
        if (!floor.team.length) continue;
        const weight = 1 / (1 + offset * 0.18);
        for (const id of floor.team) {
          const entry = dex[id];
          if (!entry) continue;
          floors.push({
            mon: { id, level: floor.level, rank: floor.rank, statMult: floor.statMult },
            types: entry.types,
            weight,
          });
        }
      }
      return floors;
    }

    function matchupScore(mon, enemy) {
      const enemyMon = enemy.mon;
      const enemyTypes = enemy.types || dex[enemyMon.id]?.types || [];
      const ownTypes = dex[mon.id]?.types || [];
      const own = battle.statsOf(mon);
      const foe = battle.statsOf(enemyMon);
      const attack = battle.bestMoveAgainst(mon, enemyTypes);
      const counter = battle.bestMoveAgainst(enemyMon, ownTypes);
      const stab = ownTypes.includes(attack.type) ? 1.5 : 1;
      const effect = battle.typeMultiplier(attack.type, enemyTypes);
      const offense = attack.power * (attack.acc / 100) * Math.max(0, effect) * stab *
        (attack.cat === "phys" ? own.atk : own.spa) /
        Math.max(1, attack.cat === "phys" ? foe.def : foe.spd);
      const incomingStab = enemyTypes.includes(counter.type) ? 1.5 : 1;
      const incomingEffect = battle.typeMultiplier(counter.type, ownTypes);
      const threat = counter.power * (counter.acc / 100) * Math.max(0, incomingEffect) * incomingStab *
        (counter.cat === "phys" ? foe.atk : foe.spa) /
        Math.max(1, counter.cat === "phys" ? own.def : own.spd);
      return offense / Math.max(1, battle.maxHp(enemyMon)) -
        threat / Math.max(1, battle.maxHp(mon)) * 0.35 +
        Math.max(-1, Math.min(1, (own.spe - foe.spe) / 100)) * 0.05;
    }

    function reasonFor(mon, context, selected) {
      const attack = battle.bestMoveAgainst(mon, [context.type]);
      if (battle.typeMultiplier(attack.type, [context.type]) > 1) {
        return `克制${context.type}`;
      }
      if (selected.length === 0) return "首发";
      return "综合评分";
    }

    function bossCounter(mon, bossId) {
      const entry = dex[bossId];
      if (!entry) return 0;
      const attack = battle.bestMoveAgainst(mon, entry.types);
      const stats = battle.statsOf(mon);
      return attack.power * (attack.acc / 100) *
        Math.max(0.25, battle.typeMultiplier(attack.type, entry.types)) *
        (attack.cat === "phys" ? stats.atk : stats.spa);
    }

    function betterPlan(left, right) {
      if (!right) return true;
      if (left.step !== right.step) return left.step > right.step;
      if (left.pct !== right.pct) return left.pct < right.pct;
      if (left.dmg !== right.dmg) return left.dmg > right.dmg;
      return false;
    }

    function planKey(plan) {
      return `${plan.step}|${plan.pct}|${plan.dmg}`;
    }

    async function bloc(save, context) {
      if (!context || !context.day || !context.boss) {
        return { ok: false, reason: "no-day" };
      }
      if (save?.bloc?.played === context.day) {
        return { ok: false, reason: "played" };
      }
      if (!dex[context.boss] || !battle.bossAt) {
        return { ok: false, reason: "no-day" };
      }
      const pool = eligible(save);
      if (!pool.length) {
        return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的宝可梦"] };
      }

      const preselected = pool.map((mon) => ({
        ...candidateInfo(mon),
        score: bossCounter(mon, context.boss),
        source: mon,
      })).sort((a, b) => b.score - a.score || a.uid.localeCompare(b.uid)).slice(0, 24);

      const chosen = [];
      while (chosen.length < 10) {
        let best = null;
        let bestPlan = null;
        for (let index = 0; index < preselected.length; index++) {
          const row = preselected[index];
          if (chosen.some((picked) => keyOf(picked.source) === keyOf(row.source))) continue;
          if (chosen.some((picked) => apart(picked.source, row.source))) continue;
          const plan = battle.blocBossPlan([...chosen.map((picked) => picked.source), row.source],
            context.boss, context.taste, context.day);
          if (betterPlan(plan, bestPlan) ||
              (bestPlan && planKey(plan) === planKey(bestPlan) && (!best || row.uid < best.uid))) {
            best = row;
            bestPlan = plan;
          }
          if (index % 8 === 7) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (!best || !bestPlan) break;
        chosen.push(best);
      }

      let improved = true;
      for (let pass = 0; improved && pass < 2; pass++) {
        improved = false;
        for (let left = 0; left < chosen.length; left++) {
          for (let right = left + 1; right < chosen.length; right++) {
            const current = chosen.map((row) => row.source);
            const currentPlan = battle.blocBossPlan(current, context.boss, context.taste, context.day);
            [chosen[left], chosen[right]] = [chosen[right], chosen[left]];
            const swappedPlan = battle.blocBossPlan(chosen.map((row) => row.source),
              context.boss, context.taste, context.day);
            if (betterPlan(swappedPlan, currentPlan)) {
              improved = true;
            } else {
              [chosen[left], chosen[right]] = [chosen[right], chosen[left]];
            }
            if ((left + right) % 6 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      }

      const warnings = [];
      if (chosen.length < 10) {
        warnings.push(`资格不足：只有 ${chosen.length} 只可参赛，需要 10 只`);
      }
      const bossName = dex[context.boss]?.name || "首领";
      const team = chosen.map((row, index) => {
        const attack = battle.bestMoveAgainst(row.source, dex[context.boss].types);
        const reason = battle.typeMultiplier(attack.type, dex[context.boss].types) > 1
          ? `克制${bossName}`
          : index === 0 ? "首发" : "模拟评分";
        return { ...candidateInfo(row.source), score: row.score, reason };
      });
      const finalPlan = chosen.length
        ? battle.blocBossPlan(chosen.map((row) => row.source), context.boss, context.taste, context.day)
        : null;
      return {
        ok: true,
        team,
        order: team.map((row) => row.uid),
        warnings,
        candidates: pool.length,
        context: { ...context },
        prediction: makePrediction(finalPlan, context),
      };
    }

    async function candy(save, context) {
      if (!context || !context.day || !context.type) {
        return { ok: false, reason: "no-day" };
      }
      if (save?.candy?.run) {
        return { ok: false, reason: "run-active" };
      }
      if (save?.candy?.played === context.day) {
        return { ok: false, reason: "played" };
      }
      const pool = eligible(save);
      if (!pool.length) {
        return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的宝可梦"] };
      }

      const size = data.candyRun?.TEAM || CANDY_SIZE;
      const floors = candyFloors(save, context);

      const scored = pool.map((mon) => {
        const score = floors.reduce((total, enemy) =>
          total + matchupScore(mon, enemy) * enemy.weight, 0);
        return { ...candidateInfo(mon), score, source: mon };
      }).sort((a, b) => b.score - a.score || a.uid.localeCompare(b.uid));

      const picked = [];
      for (const row of scored) {
        if (picked.length >= size) break;
        if (picked.some((team) => keyOf(team.source) === keyOf(row.source))) continue;
        if (picked.some((team) => apart(team.source, row.source))) continue;
        picked.push(row);
      }
      if (floors.length) {
        const lead = floors[0];
        picked.sort((a, b) => matchupScore(b.source, lead) - matchupScore(a.source, lead) ||
          a.uid.localeCompare(b.uid));
      }
      const team = picked.map((row, index) => ({
        ...row,
        reason: reasonFor(row.source, context, picked.slice(0, index)),
      }));

      const warnings = [];
      if (team.length < size) {
        warnings.push(`资格不足：只有 ${team.length} 只可参赛，需要 ${size} 只`);
      }
      return {
        ok: true,
        team: team.map(({ source, ...row }) => row),
        order: team.map((row) => row.uid),
        score: team.reduce((total, row) => total + row.score, 0),
        warnings,
        candidates: scored.length,
        context: { ...context, floor: Number(context.floor) || 1 },
      };
    }

    function currentCandy(save, context) {
      if (!context?.day || !context.type) return { ok: false, reason: "no-day" };
      const team = currentTeam(save, "candy");
      if (!team.length) return { ok: false, reason: "no-team", team: [], score: 0 };
      const floors = candyFloors(save, context);
      const rows = team.map((mon) => ({
        ...candidateInfo(mon),
        score: floors.reduce((total, enemy) => total + matchupScore(mon, enemy) * enemy.weight, 0),
      }));
      return {
        ok: true,
        team: rows,
        order: rows.map((row) => row.uid),
        score: rows.reduce((total, row) => total + row.score, 0),
      };
    }

    function makePrediction(plan, context) {
      if (!plan) return null;
      const steps = context.taste === (data.blocBoss?.MULTI?.TASTE || "all")
        ? data.blocBoss.MULTI.STEPS
        : data.blocBoss.STEPS;
      const stage = steps[Math.min(plan.step, steps.length - 1)];
      const roman = stage?.r ? ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][stage.r] : "";
      return {
        step: plan.step,
        pct: Math.round(plan.pct * 100),
        allKo: plan.allKo,
        label: stage ? (stage.r ? `阶${roman}` : `Lv.${stage.lv}`) : "",
        items: plan.items || {},
      };
    }

    function currentBloc(save, context) {
      if (!context?.day || !context.boss) return { ok: false, reason: "no-day" };
      if (save?.bloc?.played === context.day) return { ok: false, reason: "played" };
      if (!dex[context.boss] || !battle.bossAt) return { ok: false, reason: "no-day" };
      const team = currentTeam(save, "bloc");
      if (!team.length) return { ok: false, reason: "no-team", team: [] };
      const plan = battle.blocBossPlan(team, context.boss, context.taste, context.day);
      return {
        ok: true,
        team: team.map(candidateInfo),
        order: team.map((mon) => mon.uid),
        prediction: makePrediction(plan, context),
      };
    }

    function current(save, context) {
      if (!context) return { candy: { ok: false, reason: "no-day" }, bloc: { ok: false, reason: "no-day" } };
      return {
        candy: currentCandy(save, context.candy || {}),
        bloc: currentBloc(save, context.bloc || {}),
      };
    }

    return {
      eligible,
      candy,
      bloc,
      current,
      currentTeam,
      maxDex,
      keyOf,
    };
  }

  return { create };
});
