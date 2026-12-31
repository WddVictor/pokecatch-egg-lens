(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./team-rules.js"), require("./save-signature.js"), require("./training.js"));
  } else {
    root.PokecatchRecommend = factory(root.PokecatchTeamRules, root.PokecatchSaveSignature, root.PokecatchTraining);
  }
})(typeof self !== "undefined" ? self : this, function (teamRules, signatures, trainingTools) {
  const CANDY_SIZE = 6;
  const CANDY_FLOORS = 20;
  const TRAINING_BATCH_SIZE = 64;

  function create({ data, battle, regions, gameBuild = () => null }) {
    const cfg = data.config;
    const dex = data.pokemon;
    const dailyRegions = data.dailyRegions || [];
    const rules = teamRules.create({ data, distinguishShiny: true });
    const { mon } = signatures.create();
    const keyOfInputs = inputs => JSON.stringify(inputs, signatures.sortKeys);
    const candidateCache = new Map();
    const battleCache = new Map();
    const candyWindowCache = new Map();
    const candyScoreCache = new Map();

    function memo(cache, limit, build, inputs, compute) {
      if (!build) return compute();
      const key = JSON.stringify([build, ...inputs]);
      if (cache.has(key)) {
        const value = cache.get(key);
        cache.delete(key);
        cache.set(key, value);
        return value;
      }
      const value = compute();
      if (cache.size >= limit) cache.delete(cache.keys().next().value);
      cache.set(key, value);
      return value;
    }

    function candidateKey(pool, memberKey) {
      return pool.map(memberKey).sort();
    }

    function maxDex(save) {
      const unlocked = Number(save?.adv?.unlocked) || 0;
      const badges = Array.isArray(save?.adv?.badges) ? save.adv.badges : [];
      return Math.max(151, ...dailyRegions
        .filter(({ chapter, badge }) => unlocked > chapter || (badge && badges.includes(badge)))
        .map(({ dex: [, last] }) => last));
    }

    function regionKey(region) {
      return region === "kanto2" ? "johto" : (region || "kanto");
    }

    function groupOf(save, region) {
      if (!save?.link) return "all";
      return regionKey(region) === regionKey(save.link.to) ? "to" : "from";
    }

    function keyOf(mon) {
      return rules.keyOf(mon);
    }

    function apart(left, right) {
      return rules.apart(left, right);
    }

    function eligible(save) {
      return (Array.isArray(save?.mons) ? save.mons : []).filter((mon) =>
        mon && Number.isFinite(Number(mon.level)) && dex[mon.id] && groupOf(save, mon.reg) !== "to");
    }

    function candidateMons(save) {
      return eligible(save).filter(mon => Number(mon.level) === 100);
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

    function currentTeam(save, key, pool) {
      if (key === "candy" && save?.candy?.run?.mons?.length) {
        return save.candy.run.mons.filter((mon) => dex[mon?.id])
          .map((mon) => ({ ...mon, uid: mon.src || mon.uid }));
      }
      const uids = key === "candy" ? save?.eventTeams?.candy : save?.eventTeams?.bloc;
      const byUid = new Map((pool ?? eligible(save)).map((mon) => [mon.uid, mon]));
      const size = key === "candy" ? (data.candyRun?.TEAM || CANDY_SIZE) : BOSS_SIZE;
      return (Array.isArray(uids) ? uids : []).map((uid) => byUid.get(uid)).filter(Boolean).slice(0, size);
    }

    function candyShinyBonus(save) {
      const bonusOf = battle.ownedShinyBonus?.(save?.dex);
      if (!bonusOf) return undefined;
      const list = value => Array.isArray(value) ? value : [];
      const owned = [
        ...list(save?.mons),
        ...list(save?.pension?.mons).map(slot => slot?.mon),
        ...list(save?.under?.slots).flatMap(slot => list(slot?.mons).filter(mon => !mon?.lent)),
      ];
      const ownedUids = new Set(owned.map(member => member?.uid).filter(Boolean));
      return member => member?.uid && (ownedUids.has(member.uid) || ownedUids.has(member.src))
        ? bonusOf(member) : member?.sb >= 0 ? member.sb / 100 : cfg.shinyStatBonus;
    }

    function candyFloors(context, cap) {
      const floors = [];
      const enemies = new Map();
      for (let offset = 0; offset < CANDY_FLOORS; offset++) {
        const number = (Number(context.floor) || 1) + offset;
        if (number % (data.candyRun?.STEP || 5) === 0) continue;
        const floor = battle.candyFloor(context.day, context.type, number, cap);
        if (!floor.team.length) continue;
        const weight = 1 / (1 + offset * 0.18);
        for (const id of floor.team) {
          const entry = dex[id];
          if (!entry) continue;
          const key = JSON.stringify([id, floor.level, floor.rank, floor.statMult]);
          if (!enemies.has(key)) enemies.set(key, { id, level: floor.level, rank: floor.rank, statMult: floor.statMult });
          floors.push({ mon: enemies.get(key), weight });
        }
      }
      return floors;
    }

    function candyFighter(member, shinyBonus, arceusBonus) {
      const types = dex[member.id]?.types || [];
      const statsContext = { arceusBonus };
      const stats = battle.statsOf(member, shinyBonus, statsContext);
      const hp = Math.max(1, battle.maxHp(member, shinyBonus, statsContext));
      const targetKey = JSON.stringify([types, stats.def, stats.spd]);
      const attacks = new Map();
      function damageAgainst(foe) {
        if (!attacks.has(foe.targetKey)) {
          const attack = battle.bestMoveAgainst(member, foe.types, { candy: true, stats, targetStats: foe.stats });
          const physical = attack.cat === "phys";
          const stab = types.includes(attack.type) ? 1.5 : 1;
          const effect = battle.typeMultiplier(attack.type, foe.types);
          const power = attack.power * (attack.acc / 100) * Math.max(0, effect) * stab *
            (physical ? stats.atk : stats.spa);
          attacks.set(foe.targetKey, { power, physical });
        }
        const { power, physical } = attacks.get(foe.targetKey);
        return power / Math.max(1, physical ? foe.stats.def : foe.stats.spd) / foe.hp;
      }
      return { types, targetKey, stats, hp, damageAgainst };
    }

    function candyWindow(context, cap) {
      const floors = candyFloors(context, cap);
      const foes = new Map();
      return (member, shinyBonus, arceusBonus) => {
        if (!floors.length) return { score: 0 };
        const own = candyFighter(member, shinyBonus, arceusBonus);
        const matchups = new Map();
        let score = 0;
        for (const { mon: enemy, weight } of floors) {
          if (!matchups.has(enemy)) {
            if (!foes.has(enemy)) foes.set(enemy, candyFighter(enemy));
            const foe = foes.get(enemy);
            const matchup = own.damageAgainst(foe) - foe.damageAgainst(own) * 0.35 +
              Math.max(-1, Math.min(1, (own.stats.spe - foe.stats.spe) / 100)) * 0.05;
            matchups.set(enemy, matchup);
          }
          score += matchups.get(enemy) * weight;
        }
        return { score, lead: matchups.get(floors[0].mon) };
      };
    }

    function candyScorer(build, context, cap, memberKey, shinyBonusOf, arceusBonusOf) {
      const inputs = [context.day, context.type, Number(context.floor) || 1, cap];
      const evaluate = memo(candyWindowCache, 8, build, inputs, () => candyWindow(context, cap));
      return member => {
        const shinyBonus = shinyBonusOf?.(member);
        const arceusBonus = arceusBonusOf?.(member);
        return build
          ? memo(candyScoreCache, 4096, build, [...inputs, memberKey(member), shinyBonus, arceusBonus],
            () => evaluate(member, shinyBonus, arceusBonus))
          : evaluate(member, shinyBonus, arceusBonus);
      };
    }

    function blocPlanner(build, context, shinyBonusOf, seed, arceusBonusOf) {
      const keys = new WeakMap();
      const memberKey = member => {
        if (!keys.has(member)) keys.set(member, keyOfInputs([mon(member), shinyBonusOf?.(member), arceusBonusOf?.(member)]));
        return keys.get(member);
      };
      const { boss, taste, day } = context;
      const evaluate = (team) => {
        const { step, pct, dmg, allKo, items } = battle.blocBossPlan(team, boss, taste, day, shinyBonusOf, seed, arceusBonusOf);
        return { step, pct, dmg, allKo, items };
      };
      const planOf = build && seed === undefined
        ? team => memo(battleCache, 4096, build, ["bloc", boss, taste, day, team.map(memberKey)], () => evaluate(team))
        : evaluate;
      return { memberKey, planOf };
    }

    function reuseOrderedPlans(pool, planOf) {
      const indices = new Map(pool.map((member, index) => [member, index]));
      const plans = new Map();
      return team => {
        const key = team.map(member => indices.get(member)).join(",");
        const cached = plans.get(key);
        if (cached) return cached;
        const plan = planOf(team);
        if (plans.size >= 16384) plans.delete(plans.keys().next().value);
        plans.set(key, plan);
        return plan;
      };
    }

    function reasonFor(mon, context, selected) {
      const attack = battle.bestMoveAgainst(mon, [context.type]);
      if (battle.typeMultiplier(attack.type, [context.type]) > 1) {
        return `克制${context.type}`;
      }
      if (selected.length === 0) return "首发";
      return "综合评分";
    }

    function bossCounter(mon, bossId, shinyBonusOf, arceusBonusOf) {
      const entry = dex[bossId];
      if (!entry) return 0;
      const attack = battle.bestMoveAgainst(mon, entry.types);
      const stats = battle.statsOf(mon, shinyBonusOf?.(mon), { arceusBonus: arceusBonusOf?.(mon) });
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

    function canInsert(mons, member, replaced = -1) {
      const key = keyOf(member);
      return mons.every((other, index) => index === replaced || (keyOf(other) !== key && !apart(member, other)));
    }

    function sortByScore(left, right) {
      return right.score - left.score || left.uid.localeCompare(right.uid);
    }

    function blocCandidates(pool, scoreOf) {
      return pool.map(member => ({ uid: member.uid, score: scoreOf(member), member }))
        .sort(sortByScore).map(row => row.member);
    }

    function quickBloc(candidates, currentMons, planOf) {
      function fill(start) {
        const mons = [...start];
        const used = new Set(start.map(member => member.uid));
        for (const member of candidates) {
          if (mons.length >= BOSS_SIZE) break;
          if (used.has(member.uid) || !canInsert(mons, member)) continue;
          mons.push(member);
          used.add(member.uid);
        }
        return mons;
      }

      const seeds = [fill([])];
      const currentUids = new Set(currentMons.map(member => member.uid));
      if (currentMons.length && currentUids.size === currentMons.length && validTeam(currentMons)) {
        seeds.push(fill(currentMons));
      }
      const size = Math.max(...seeds.map(team => team.length));
      let best = null;
      for (const team of seeds) {
        if (!team.length || team.length < size) continue;
        const middle = Math.ceil(team.length / 2);
        const orders = [team, team.slice().reverse(), [...team.slice(middle), ...team.slice(0, middle)]];
        for (const mons of orders) {
          const plan = planOf(mons);
          if (!best || betterPlan(plan, best.plan)) best = { mons, plan };
        }
      }
      return best;
    }

    async function optimizeOrder(mons, planOf) {
      let best = { mons: mons.slice(), plan: planOf(mons) };
      let improved = true;
      for (let pass = 0; improved && pass < 6; pass++) {
        improved = false;
        for (let left = 0; left < best.mons.length; left++) {
          for (let right = left + 1; right < best.mons.length; right++) {
            const next = best.mons.slice();
            [next[left], next[right]] = [next[right], next[left]];
            const plan = planOf(next);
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

    async function optimizeRoster(startMons, planOf, candidates) {
      let best = await optimizeOrder(startMons, planOf);
      for (let round = 0; round < 3; round++) {
        let improved = false;
        for (let slot = 0; slot < best.mons.length; slot++) {
          const used = new Set(best.mons.map((mon) => mon.uid));
          for (let index = 0; index < candidates.length; index++) {
            const row = candidates[index];
            if (used.has(row.uid) || !canInsert(best.mons, row, slot)) continue;
            const next = best.mons.slice();
            next[slot] = row;
            const plan = planOf(next);
            if (betterPlan(plan, best.plan)) {
              best = await optimizeOrder(next, planOf);
              improved = true;
            }
            if (index % 12 === 11) await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
        if (!improved) break;
      }
      return best;
    }

    async function beamTeams(candidates, planOf) {
      let beam = [{ mons: [], plan: null }];
      for (let depth = 0; depth < BOSS_SIZE; depth++) {
        const next = [];
        for (const state of beam) {
          const used = new Set(state.mons.map((mon) => mon.uid));
          for (const row of candidates) {
            if (used.has(row.uid) || !canInsert(state.mons, row)) continue;
            const mons = [...state.mons, row];
            next.push({ mons, plan: planOf(mons) });
            if (next.length % 48 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
        if (!next.length) break;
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

    async function fullBloc(candidates, currentMons, planOf) {
      const seeds = [];
      if (currentMons.length) seeds.push(currentMons);
      const counterSeed = candidates.slice(0, BOSS_SIZE);
      if (counterSeed.length) seeds.push(counterSeed);
      seeds.push(...await beamTeams(candidates, planOf));

      const initial = seeds
        .filter((mons) => mons.length && validTeam(mons))
        .map((mons) => ({ mons, plan: planOf(mons), key: mons.map((mon) => mon.uid).sort().join("|") }));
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
        const optimized = await optimizeRoster(seed.mons, planOf, candidates);
        if (!best || betterPlan(optimized.plan, best.plan)) best = optimized;
      }
      return best;
    }

    function validBlocContext(context) {
      return context?.day && context.boss && dex[context.boss] && battle.bossAt;
    }

    async function bloc(save, context, { preview = false } = {}) {
      if (!validBlocContext(context)) return { ok: false, reason: "no-day" };
      const pool = candidateMons(save);
      if (!pool.length) {
        return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的 100 级宝可梦"] };
      }

      const build = gameBuild();
      const shinyBonusOf = battle.ownedShinyBonus?.(save?.dex);
      const arceusBonusOf = battle.ownedArceusBonus?.(save);
      const { memberKey, planOf: evaluate } = blocPlanner(build, context, shinyBonusOf, undefined, arceusBonusOf);
      const planOf = reuseOrderedPlans(pool, evaluate);
      const scoreOf = member => bossCounter(member, context.boss, shinyBonusOf, arceusBonusOf);
      const shortlist = memo(candidateCache, 32, build,
        [preview ? "bloc-preview" : "bloc", context.boss, context.taste, build && candidateKey(pool, memberKey)],
        () => {
          const ranked = blocCandidates(pool, scoreOf);
          return (preview ? ranked : ranked.slice(0, BOSS_CANDIDATES)).map(member => member.uid);
        });
      const byUid = new Map(pool.map(member => [member.uid, member]));
      const candidates = shortlist.map(uid => byUid.get(uid));
      const currentMons = currentTeam(save, "bloc", pool);
      const best = preview ? quickBloc(candidates, currentMons, planOf) : await fullBloc(candidates, currentMons, planOf);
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
        score: scoreOf(mon),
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
      const pool = candidateMons(save);
      if (!pool.length) {
        return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的 100 级宝可梦"] };
      }

      const build = gameBuild();
      const floor = Number(context.floor) || 1;
      const cap = maxDex(save);
      const shinyBonusOf = candyShinyBonus(save);
      const arceusBonusOf = battle.ownedArceusBonus?.(save);
      const keys = build ? new Map(pool.map(member => [member, keyOfInputs(mon(member))])) : null;
      const memberKey = member => keys.get(member);
      const result = memo(candidateCache, 32, build,
        ["candy", context.day, context.type, floor, cap, build && candidateKey(pool, member =>
          keyOfInputs([memberKey(member), shinyBonusOf?.(member), arceusBonusOf?.(member)]))],
        () => selectCandy(pool, context, candyScorer(build, context, cap, memberKey, shinyBonusOf, arceusBonusOf)));
      return { ...result, context: { ...context, floor } };
    }

    function selectCandy(pool, context, scoreOf) {
      const size = data.candyRun?.TEAM || CANDY_SIZE;
      const scored = pool.map(member => ({ ...candidateInfo(member), ...scoreOf(member), source: member }))
        .sort(sortByScore);

      const picked = [];
      for (const row of scored) {
        if (picked.length >= size) break;
        if (picked.some((team) => keyOf(team.source) === keyOf(row.source))) continue;
        if (picked.some((team) => apart(team.source, row.source))) continue;
        picked.push(row);
      }
      if (picked[0]?.lead !== undefined) {
        picked.sort((left, right) => right.lead - left.lead || left.uid.localeCompare(right.uid));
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
        team: team.map(({ source, lead, ...row }) => row),
        order: team.map((row) => row.uid),
        score: team.reduce((total, row) => total + row.score, 0),
        warnings,
        candidates: scored.length,
      };
    }

    async function yieldTraining(signal) {
      signal?.throwIfAborted();
      await new Promise(resolve => setTimeout(resolve, 0));
      signal?.throwIfAborted();
    }

    async function shortlistTraining(mons, { tiers, tierOf, signal, score }) {
      const scores = { level: new WeakMap(), rank: new WeakMap() };
      for (let start = 0; start < mons.length; start += TRAINING_BATCH_SIZE) {
        await yieldTraining(signal);
        // Apply the shared filters while scoring batches. Rank the scores together
        // so copies of a species in different batches compete for the same slot.
        trainingTools.shortlist(mons.slice(start, start + TRAINING_BATCH_SIZE), {
          tiers,
          tierOf,
          limit: 0,
          score(projected, kind, original) {
            const value = score(projected);
            scores[kind].set(original, value);
            return value;
          },
        });
      }
      return trainingTools.shortlist(mons, {
        score: (_projected, kind, original) => scores[kind].get(original),
      });
    }

    function localScores(scoreOf) {
      const scores = new WeakMap();
      return member => {
        if (!scores.has(member)) scores.set(member, scoreOf(member));
        return scores.get(member);
      };
    }

    function unavailableTraining(reason) {
      return { ok: false, reason, base: null, n: 1, level: [], rank: [], counts: { level: 0, rank: 0 } };
    }

    function candyTraining(save, context) {
      const evaluate = candyWindow(context, maxDex(save));
      const shinyBonusOf = candyShinyBonus(save);
      const scoreWith = (member, bonusOf) => evaluate(member, shinyBonusOf?.(member), bonusOf?.(member));
      const scoreOf = localScores(member => scoreWith(member, teamRules.isArceus(member.id)
        ? battle.ownedArceusBonus?.(save, [member]) : undefined));
      return {
        score: member => scoreOf(member).score,
        evaluate(roster) {
          const bonusOf = battle.ownedArceusBonus?.(save, roster);
          return roster.length ? selectCandy(roster, context, member => scoreWith(member, bonusOf)).score : null;
        },
      };
    }

    function blocTraining(save, context) {
      const shinyBonusOf = battle.ownedShinyBonus?.(save?.dex);
      const score = localScores(member => bossCounter(member, context.boss, shinyBonusOf,
        teamRules.isArceus(member.id) ? battle.ownedArceusBonus?.(save, [member]) : undefined));
      // Pair the random draws across the baseline and every hypothetical lineup.
      const seed = `bloc-training|${context.day}|${context.boss}|${context.taste}`;
      return {
        score,
        evaluate(roster) {
          const bonusOf = battle.ownedArceusBonus?.(save, roster);
          const { planOf } = blocPlanner(null, context, shinyBonusOf, seed, bonusOf);
          const currentMons = currentTeam(save, "bloc", roster);
          const ranked = blocCandidates(roster, member => bossCounter(member, context.boss, shinyBonusOf, bonusOf));
          const best = quickBloc(ranked, currentMons, reuseOrderedPlans(roster, planOf));
          if (!best) return null;
          const { plan } = best;
          const { step, pct, label } = makePrediction(plan, context);
          return { value: step + (1 - plan.pct), step, pct, label };
        },
      };
    }

    async function training(save, tab, context, { tiers, tierOf = () => undefined, signal, onProgress } = {}) {
      signal?.throwIfAborted();
      if (tab === "candy") {
        if (!context?.day || !context.type) return unavailableTraining("no-day");
      } else if (tab !== "bloc" || !validBlocContext(context)) {
        return unavailableTraining("no-day");
      }
      const mons = eligible(save).filter(member => typeof member.uid === "string" && member.uid);
      const pool = mons.filter(member => Number(member.level) === 100);
      const mode = tab === "candy" ? candyTraining(save, context) : blocTraining(save, context);
      const plan = await shortlistTraining(mons, { tiers, tierOf, signal, score: mode.score });
      return trainingTools.compare(plan, {
        n: 1,
        signal,
        onProgress,
        async evaluate(replacement) {
          await yieldTraining(signal);
          if (!replacement) {
            for (let index = 0; index < pool.length; index++) {
              if (index && index % TRAINING_BATCH_SIZE === 0) await yieldTraining(signal);
              mode.score(pool[index]);
            }
          }
          const roster = replacement ? [...pool.filter(member => member.uid !== replacement.uid), replacement] : pool;
          return mode.evaluate(roster);
        },
      });
    }

    function currentCandy(save, context) {
      if (!context?.day || !context.type) return { ok: false, reason: "no-day" };
      const team = currentTeam(save, "candy");
      if (!team.length) return { ok: false, reason: "no-team", team: [], score: 0 };
      const scoreOf = candyScorer(gameBuild(), context, maxDex(save), member => keyOfInputs(mon(member)),
        candyShinyBonus(save), battle.ownedArceusBonus?.(save));
      const rows = team.map((member) => ({
        ...candidateInfo(member),
        score: scoreOf(member).score,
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
      if (!validBlocContext(context)) return { ok: false, reason: "no-day" };
      const team = currentTeam(save, "bloc");
      if (!team.length) return { ok: false, reason: "no-team", team: [] };
      const shinyBonusOf = battle.ownedShinyBonus?.(save?.dex);
      const arceusBonusOf = battle.ownedArceusBonus?.(save);
      const { planOf } = blocPlanner(gameBuild(), context, shinyBonusOf, undefined, arceusBonusOf);
      const plan = planOf(team);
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
      candidateMons,
      candy,
      bloc,
      training,
      current,
      currentCandy,
      currentBloc,
      currentTeam,
      maxDex,
      keyOf,
    };
  }

  return { create };
});
