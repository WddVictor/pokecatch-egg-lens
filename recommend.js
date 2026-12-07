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

    const BOSS_SIZE = data.blocBoss?.TEAM || 10;
    const BOSS_CANDIDATES = 80;
    const BOSS_BEAM = 8;

    function validTeam(mons) {
      const keys = new Set();
      for (let index = 0; index < mons.length; index++) {
        const key = keyOf(mons[index]);
        if (keys.has(key)) return false;
        keys.add(key);
        for (let previous = 0; previous < index; previous++) {
          if (apart(mons[index], mons[previous])) return false;
        }
      }
      return true;
    }

    function planOf(mons, context) {
      return battle.blocBossPlan(mons, context.boss, context.taste, context.day);
    }

    async function optimizeOrder(mons, context) {
      let best = { mons: mons.slice(), plan: planOf(mons, context) };
      let improved = true;
      for (let pass = 0; improved && pass < 6; pass++) {
        improved = false;
        for (let left = 0; left < best.mons.length; left++) {
          for (let right = left + 1; right < best.mons.length; right++) {
            const next = best.mons.slice();
            [next[left], next[right]] = [next[right], next[left]];
            const plan = planOf(next, context);
            if (betterPlan(plan, best.plan)) {
              best = { mons: next, plan };
              improved = true;
            }
            if ((left + right) % 8 === 0) {
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          }
        }
      }
      return best;
    }

    async function optimizeRoster(startMons, context, candidates) {
      let best = await optimizeOrder(startMons, context);
      for (let round = 0; round < 3; round++) {
        let improved = false;
        for (let slot = 0; slot < best.mons.length; slot++) {
          const used = new Set(best.mons.map((mon) => mon.uid));
          for (let index = 0; index < candidates.length; index++) {
            const row = candidates[index];
            if (used.has(row.uid)) continue;
            const next = best.mons.slice();
            next[slot] = row;
            if (!validTeam(next)) continue;
            const plan = planOf(next, context);
            if (betterPlan(plan, best.plan)) {
              best = await optimizeOrder(next, context);
              improved = true;
            }
            if (index % 12 === 11) await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
        if (!improved) break;
      }
      return best;
    }

    async function beamTeams(candidates, context) {
      let beam = [{ mons: [], plan: null }];
      for (let depth = 0; depth < BOSS_SIZE; depth++) {
        const next = [];
        for (const state of beam) {
          const used = new Set(state.mons.map((mon) => mon.uid));
          for (const row of candidates) {
            if (used.has(row.uid)) continue;
            const mons = [...state.mons, row];
            if (!validTeam(mons)) continue;
            next.push({ mons, plan: planOf(mons, context) });
            if (next.length % 48 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
        const unique = new Map();
        for (const state of next) {
          const key = state.mons.map((mon) => mon.uid).sort().join("|");
          const previous = unique.get(key);
          if (!previous || betterPlan(state.plan, previous.plan)) unique.set(key, state);
        }
        beam = [...unique.values()]
          .sort((left, right) => betterPlan(left.plan, right.plan) ? -1 : 1)
          .slice(0, BOSS_BEAM);
      }
      return beam.map((state) => state.mons);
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

      const candidates = pool.map((mon) => ({
        source: mon,
        score: bossCounter(mon, context.boss),
      })).sort((a, b) => b.score - a.score || a.source.uid.localeCompare(b.source.uid))
        .slice(0, BOSS_CANDIDATES)
        .map((row) => row.source);
      const byUid = new Map(pool.map((mon) => [mon.uid, mon]));
      const currentUids = currentTeam(save, "bloc");
      const seeds = [];
      if (currentUids.length && currentUids.every((uid) => byUid.has(uid))) {
        seeds.push(currentUids.map((uid) => byUid.get(uid)));
      }
      const counterSeed = candidates.slice(0, BOSS_SIZE);
      if (counterSeed.length) seeds.push(counterSeed);
      seeds.push(...await beamTeams(candidates, context));

      const initial = seeds
        .filter((mons) => mons.length && validTeam(mons))
        .map((mons) => ({ mons, plan: planOf(mons, context), key: mons.map((mon) => mon.uid).sort().join("|") }));
      const unique = new Map();
      for (const seed of initial) {
        const previous = unique.get(seed.key);
        if (!previous || betterPlan(seed.plan, previous.plan)) unique.set(seed.key, seed);
      }
      const ranked = [...unique.values()]
        .sort((left, right) => betterPlan(left.plan, right.plan) ? -1 : 1)
        .slice(0, 5);
      let best = null;
      for (const seed of ranked) {
        const optimized = await optimizeRoster(seed.mons, context, candidates);
        if (!best || betterPlan(optimized.plan, best.plan)) best = optimized;
      }
      if (!best) {
        return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的宝可梦"] };
      }

      const bossName = dex[context.boss]?.name || "首领";
      const reasonOf = (mon, index) => {
        const attack = battle.bestMoveAgainst(mon, dex[context.boss].types);
        return battle.typeMultiplier(attack.type, dex[context.boss].types) > 1
          ? `克制${bossName}`
          : index === 0 ? "首发" : "模拟评分";
      };
      const finalTeam = best.mons.map((mon, index) => ({
        ...candidateInfo(mon),
        score: bossCounter(mon, context.boss),
        reason: reasonOf(mon, index),
      }));
      const warnings = [];
      if (finalTeam.length < BOSS_SIZE) {
        warnings.push(`资格不足：只有 ${finalTeam.length} 只可参赛，需要 ${BOSS_SIZE} 只`);
      }
      return {
        ok: true,
        team: finalTeam,
        order: finalTeam.map((row) => row.uid),
        warnings,
        candidates: pool.length,
        context: { ...context },
        prediction: makePrediction(best.plan, context),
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
