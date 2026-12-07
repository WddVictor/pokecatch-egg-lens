(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchUnderground = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function create({ data, battle, engine, chapters }) {
    const cfg = data.underground || {};
    const dex = data.pokemon || {};
    const evolutions = data.evolutions || {};
    const themes = cfg.THEMES || [];
    const teamSize = cfg.TEAM || 3;
    const pools = new Map();

    function entryOf(id) {
      return dex[id] || null;
    }

    function nameOf(id) {
      return entryOf(id)?.name || `#${id}`;
    }

    function localDayKey(date = new Date()) {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    }

    // The client's pool cap is `Math.max(151, ...completedRegions.map(r => r.dex[1]))`
    // (live bundle `ce()`), so living in Unova keeps the whole national dex in
    // play. Region order and chapter blocks come from the chapter list.
    const REGION_DEX = [[1, 151], [152, 251], [252, 386], [387, 493], [494, 649]];
    function regionOrder() {
      const order = [];
      for (const chapter of chapters || []) {
        if (!order.includes(chapter.region)) order.push(chapter.region);
      }
      return order;
    }

    // The live client's `regionDone(key)` (bundle `Nt()`) marks a region done
    // once its league is cleared: `unlocked` past the region's last chapter,
    // or the region's league champion badge. The later live save at 06:02 CST
    // cleared Unova (`unlocked=84`, `Maître Unys` badge) and its real foes
    // only matched with the full 1..649 pool, so the badge has to count.
    const LEAGUE_BADGES = {
      kanto: "Maître", johto: "Maître Johto", hoenn: "Maître Hoenn",
      sinnoh: "Maître Sinnoh", unova: "Maître Unys",
    };
    function doneRegions(save) {
      const unlocked = Number(save?.adv?.unlocked);
      const badges = Array.isArray(save?.adv?.badges) ? save.adv.badges : [];
      const order = regionOrder();
      if (!Number.isFinite(unlocked)) return [];
      return order.filter((region) => {
        const indices = (chapters || []).map((row, index) => (row.region === region ? index : -1)).filter((i) => i >= 0);
        if (!indices.length) return false;
        const last = indices[indices.length - 1];
        const badge = LEAGUE_BADGES[region];
        return unlocked > last || (badge != null && badges.includes(badge));
      });
    }

    function maxDex(save) {
      const order = regionOrder();
      const cap = Math.max(151, ...doneRegions(save).map((region) => {
        const position = order.indexOf(region);
        const row = REGION_DEX[position] || REGION_DEX[REGION_DEX.length - 1];
        return row[1];
      }));
      return cap;
    }

    // Final-form filter for the wild pool. Item evolutions never gate it:
    // the live bundle rebuilds `EVOLUTIONS` after load, re-adds Porygon's
    // item chain (137 -> 233 -> 474), and still draws 137 as a wild foe.
    // Keeping only that one species reproduces every live run's foe list
    // exactly (volcanic/crystal/dark, plus galleries once its save's own
    // Porygon fix is applied), so the rule stays deliberately narrow.
    const WILD_ITEM_EVOLUTION = 137;
    function isFinal(id, cap) {
      if (id === WILD_ITEM_EVOLUTION) return true;
      const next = evolutions[id];
      return !Array.isArray(next) || !next.some((row) => row.to <= cap && dex[row.to]);
    }

    function ee(min, max, types) {
      return Object.values(dex).filter((entry) =>
        entry.id >= min && entry.id <= max &&
        !entry.legendary && !entry.mythical && !entry.baby && !entry.unique &&
        entry.types.some((type) => types.includes(type)) &&
        isFinal(entry.id, max)
      ).map((entry) => entry.id);
    }

    function poolFor(theme, save) {
      const cap = maxDex(save);
      const key = `${theme.key}|${theme.types.join(",")}|${cap}`;
      const cached = pools.get(key);
      if (cached) return cached;
      const wild = ee(1, cap, theme.types);
      let guard = ee(387, 493, theme.types).map(entryOf).filter(Boolean);
      guard.sort((left, right) => {
        const total = (row) => Object.values(row.stats || {}).reduce((sum, value) => sum + value, 0);
        return total(right) - total(left) || left.id - right.id;
      });
      const out = {
        wild: wild.length ? wild : (guard.length ? guard.map((row) => row.id) : [25]),
        guard: guard.slice(0, cfg.GUARD_POOL || 10).map((row) => row.id),
      };
      if (!out.guard.length) out.guard = out.wild;
      pools.set(key, out);
      return out;
    }

    function levelAt(floor) {
      return Math.min(100, Math.round((cfg.LV0 || 30) + (floor - 1) * (cfg.STEP || 0.7)));
    }

    function statMultAt(floor) {
      const cap = Math.ceil((100 - (cfg.LV0 || 30)) / (cfg.STEP || 0.7)) + 1;
      const over = Math.max(0, Math.min(floor, cfg.DEEP_FROM || 200) - cap) * (cfg.OVER || 0.007);
      const deep = Math.max(0, floor - (cfg.DEEP_FROM || 200)) * (cfg.DEEP_OVER ?? cfg.OVER ?? 0.007);
      return 1 + over + deep;
    }

    function planFor(theme, run, start, save) {
      const planRandom = engine.awayDice(save, `under|${run}|plan`);
      const pool = poolFor(theme, save);
      const nodes = [];
      const floorAt = [];
      const foes = [];
      const gfoes = Object.create(null);
      const camps = [];
      const first = Math.max(1, Math.floor(Number(start) || 1));
      for (let floor = 1; floor <= (cfg.FLOORS || 500); floor++) {
        if (floor < first) {
          foes.push(null);
          continue;
        }
        const wild = pool.wild[Math.floor(planRandom() * pool.wild.length)];
        const camp = planRandom() < (cfg.CAMP || 0);
        const guard = !!(cfg.GUARD_EVERY && floor % cfg.GUARD_EVERY === 0);
        const guardId = guard ? pool.guard[Math.floor(planRandom() * pool.guard.length)] : null;
        foes.push(wild);
        nodes.push({ type: "wild", id: wild, level: levelAt(floor), statMult: statMultAt(floor), floor });
        floorAt.push(floor);
        if (camp) {
          nodes.push({ type: "heal", floor });
          floorAt.push(floor);
          camps.push(floor);
        }
        if (guard) {
          nodes.push({ type: "heal", floor });
          floorAt.push(floor);
          nodes.push({
            type: "guard",
            id: guardId,
            level: levelAt(floor),
            statMult: statMultAt(floor) * (cfg.GUARD_MULT || 2),
            floor,
          });
          floorAt.push(floor);
          gfoes[floor] = guardId;
        }
      }
      return { nodes, floorAt, foes, gfoes, camps };
    }

    function nightAt(timestamp) {
      const hour = new Date(timestamp).getHours();
      return hour >= 20 || hour < 8;
    }

    function casinoUnlocked(save) {
      const region = chapters?.[save?.adv?.chapter]?.region;
      if (!region) return false;
      const badges = save?.adv?.badges || [];
      return (data.casinos || []).some((row) => row.regions.includes(region) && badges.includes(row.after));
    }

    function simulate(team, context, save = null, options = {}) {
      const theme = context?.theme || themes.find((row) => row.key === context?.themeKey) || themes[0];
      const start = Math.max(1, Math.floor(Number(context?.start) || 1));
      if (!theme || !team.length) {
        return { floor: 0, guards: 0, camps: 0, allKo: false, lost: null, theme: theme?.key || null, start };
      }
      const run = Number.isInteger(context?.run) ? context.run
        : (Number.isInteger(save?.under?.n) && save.under.n >= 0 ? save.under.n : 0);
      const plan = context?.plan || planFor(theme, run, start, save);
      const night = typeof context?.night === "boolean" ? context.night : nightAt(context?.sentAt ?? Date.now());
      const result = engine.simulateAdventure({
        save,
        team,
        nodes: plan.nodes,
        floorAt: plan.floorAt,
        camps: plan.camps,
        run,
        night,
        casinoUnlocked: typeof context?.casinoUnlocked === "boolean" ? context.casinoUnlocked : casinoUnlocked(save),
        trace: options.trace || null,
        captureMode: options.captureMode || "none",
        captureTrace: options.captureTrace || null,
        captureTeam: !!options.captureTeam,
      });
      const out = {
        floor: result.floors,
        guards: result.guards,
        camps: result.camps.length,
        allKo: !!result.lost,
        lost: result.lost,
        theme: theme.key,
        start,
      };
      if (options.trace) out.trace = result.trace || [];
      return out;
    }

    function candidateInfo(mon) {
      const entry = entryOf(mon.id);
      return {
        uid: mon.uid,
        id: mon.id,
        name: entry?.name || `#${mon.id}`,
        level: Number(mon.level) || 0,
        shiny: !!mon.shiny,
        types: entry?.types || [],
      };
    }

    function themeScore(mon, theme) {
      const entry = entryOf(mon.id);
      if (!entry) return -Infinity;
      const stats = battle.statsOf(mon);
      const attack = battle.bestMoveAgainst(mon, theme.types);
      const offense = attack.power * (attack.cat === "phys" ? stats.atk : stats.spa) *
        Math.max(0.25, battle.typeMultiplier(attack.type, theme.types)) *
        (entry.types.includes(attack.type) ? 1.5 : 1);
      let incoming = 1;
      for (const type of theme.types) incoming *= battle.typeMultiplier(type, entry.types);
      return offense / Math.max(0.25, incoming) + stats.hp / 10;
    }

    function usedToday(save) {
      if (save?.under?.day !== localDayKey()) return new Set();
      return new Set(Object.keys(save.under.used || {}));
    }

    function candyUids(save) {
      return new Set((save?.candy?.run?.mons || []).map((mon) => mon.src || mon.uid).filter(Boolean));
    }

    function eligible(save, exclude = new Set()) {
      const used = usedToday(save);
      const candy = candyUids(save);
      return (save?.mons || []).filter((mon) =>
        mon && Number(mon.level) >= 100 && !used.has(mon.uid) && !candy.has(mon.uid) &&
        !exclude.has(mon.uid) && entryOf(mon.id));
    }

    // The client's rt() fans a team out into the first slots: repeatedly add
    // the mon that maximises the summed dt() (its own multi-move score) until
    // the slot count is filled. The underground recomputes this through
    // `zs() → ft()` on every step, so the stored slot.mons order is not the
    // battle order. The summation's opponent list is constant across the
    // insertion loop, so the pick reduces to "highest dt() first" with the
    // stable existing order as the tie-breaker.
    function battleOrder(team, slots = teamSize) {
      const chosen = [];
      const rest = [...team];
      while (chosen.length < slots && rest.length) {
        let bestIndex = 0;
        let bestValue = -Infinity;
        rest.forEach((mon, index) => {
          const value = attackScore(mon, team);
          if (value > bestValue) {
            bestValue = value;
            bestIndex = index;
          }
        });
        chosen.push(rest.splice(bestIndex, 1)[0]);
      }
      return chosen;
    }

    // dt(): max over learnable moves of
    //   ((lvl*2/5+2) * power * atk/def / 50 + 2) * acc/100 * STAB * typeEff
    // then scaled by LEVEL_GAP ** (attacker.level - target.level). The target
    // list is the whole team, so the ordering only needs a stable reference.
    function attackScore(mon, targets) {
      const rival = targets.find((row) => row.uid !== mon.uid) || targets[0];
      if (!rival) return 0;
      const own = battle.statsOf(mon);
      const foe = battle.statsOf(rival);
      let best = 0;
      for (const [unlock, key] of mon.learnAll || []) {
        if (unlock > mon.level || (mon.ban || []).includes(key)) continue;
        const move = data.moves?.[key];
        if (!move || (move.power || 0) <= 0) continue;
        const power = battle.movePower(key, mon);
        if (power <= 0) continue;
        const phys = move.cat === "phys";
        const stab = (data.pokemon?.[mon.id]?.types || []).includes(move.type) ? 1.5 : 1;
        const eff = battle.typeMultiplier(move.type, data.pokemon?.[rival.id]?.types || []);
        const score = ((2 * mon.level / 5 + 2) * power * (phys ? own.atk : own.spa) /
          Math.max(1, phys ? foe.def : foe.spd) / 50 + 2) *
          (battle.moveAcc(key, mon) / 100) * stab * eff;
        if (score > best) best = score;
      }
      return best * (data.config?.levelGap ?? 1.06) ** (mon.level - rival.level);
    }

    function currentTeam(save, bay) {
      const slot = (save?.under?.slots || []).find((row) => row.bay === bay);
      const raw = slot?.mons || slot?.team || [];
      // The trimmed save fixture has no PC, but a real save keeps the slot's
      // own mon snapshots, so fall back to those before giving up.
      const byUid = new Map([
        ...(save?.mons || []).map((mon) => [mon.uid, mon]),
        ...(Array.isArray(slot?.mons) ? slot.mons.map((mon) => [mon.uid, mon]) : []),
      ]);
      const team = raw.map((row) => byUid.get(typeof row === "string" ? row : row.uid || row.src))
        .filter(Boolean);
      return battleOrder(team);
    }

    function compare(left, right) {
      if (!right) return true;
      if (left.floor !== right.floor) return left.floor > right.floor;
      if (left.allKo !== right.allKo) return left.allKo === false;
      return left.guards > right.guards;
    }

    function permutations(rows) {
      if (rows.length <= 1) return [rows];
      const out = [];
      rows.forEach((row, index) => {
        const rest = rows.slice(0, index).concat(rows.slice(index + 1));
        for (const tail of permutations(rest)) out.push([row, ...tail]);
      });
      return out;
    }

    // Search limits: instead of simulating every 20-choose-3 trio, score each
    // candidate once, then simulate only the trios built from the strongest ones
    // and order only the best few teams.
    const SEARCH = {
      soloPool: 14,
      firstPool: 10,
      secondPool: 7,
      topTeams: 3,
      orderPasses: 2,
    };

    function recommend(save, context, exclude = new Set(), stats = null) {
      const theme = context?.theme || themes.find((row) => row.key === context?.themeKey);
      if (!theme) return { ok: false, reason: "no-theme" };
      const pool = eligible(save, exclude).map((mon) => ({
        mon,
        score: themeScore(mon, theme),
      })).sort((left, right) => right.score - left.score ||
        left.mon.uid.localeCompare(right.mon.uid));
      if (!pool.length) {
        if (stats) {
          stats.candidates = 0;
          stats.simulations = 0;
        }
        return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的宝可梦"] };
      }
      const topByScore = pool.slice(0, 5).map((row) => row.mon);
      const hpOf = (mon) => battle.maxHp(mon);
      const bstOf = (mon) => Object.values(entryOf(mon.id)?.stats || {})
        .reduce((sum, value) => sum + value, 0);
      const bulkOf = (mon) => {
        const stats = battle.statsOf(mon);
        return stats.hp + stats.def + stats.spd;
      };
      const topByHp = [...pool].sort((left, right) =>
        hpOf(right.mon) - hpOf(left.mon) || left.mon.uid.localeCompare(right.mon.uid))
        .slice(0, 5).map((row) => row.mon);
      const topByBst = [...pool].sort((left, right) =>
        bstOf(right.mon) - bstOf(left.mon) || left.mon.uid.localeCompare(right.mon.uid))
        .slice(0, 5).map((row) => row.mon);
      const topByBulk = [...pool].sort((left, right) =>
        bulkOf(right.mon) - bulkOf(left.mon) || left.mon.uid.localeCompare(right.mon.uid))
        .slice(0, 5).map((row) => row.mon);
      const candidateMap = new Map();
      for (const mon of [...topByScore, ...topByHp, ...topByBst, ...topByBulk]) {
        if (!candidateMap.has(mon.uid)) candidateMap.set(mon.uid, mon);
      }
      const candidates = [...candidateMap.values()].slice(0, 20);
      const search = {
        ...context,
        theme,
        run: Number.isInteger(context?.run) ? context.run
          : (Number.isInteger(save?.under?.n) && save.under.n >= 0 ? save.under.n : 0),
        start: Math.max(1, Math.floor(Number(context?.start) || 1)),
        night: typeof context?.sentAt === "number" ? nightAt(context.sentAt) : nightAt(Date.now()),
        casinoUnlocked: casinoUnlocked(save),
      };
      search.plan = planFor(theme, search.run, search.start, save);

      // Count the work up front so the UI can show "done/total" while the
      // search runs in a worker.
      const soloTotal = candidates.length;
      const leadersCount = Math.min(SEARCH.soloPool, soloTotal);
      let trioTotal = 0;
      for (let a = 0; a < leadersCount; a++) {
        for (let b = a + 1; b < leadersCount; b++) {
          for (let c = b + 1; c < leadersCount; c++) {
            if (a >= SEARCH.firstPool) continue;
            if (b >= SEARCH.secondPool) continue;
            trioTotal += 1;
          }
        }
      }
      const orderTotal = Math.min(trioTotal, SEARCH.topTeams) * SEARCH.orderPasses * 2;
      let simulations = 0;
      if (stats) {
        stats.total = soloTotal + trioTotal + orderTotal;
        stats.done = 0;
      }
      const step = () => {
        simulations += 1;
        if (stats) {
          stats.done = simulations;
          if (stats.progress) stats.progress(stats.total);
        }
      };
      const evaluate = (team) => {
        if (!team.length || new Set(team.map((mon) => mon.uid)).size !== team.length) return null;
        step();
        return simulate(team, search, save);
      };
      const rank = (rows) => rows.sort((left, right) =>
        (right.prediction.floor - left.prediction.floor) ||
        ((left.prediction.allKo ? 1 : 0) - (right.prediction.allKo ? 1 : 0)) ||
        (right.prediction.guards - left.prediction.guards));

      // Stage 1: one simulation per candidate to find who carries the run.
      const solos = rank(candidates.map((mon) => {
        const prediction = evaluate([mon]);
        return { mon, prediction };
      }).filter((row) => row.prediction));
      const leaders = solos.slice(0, SEARCH.soloPool).map((row) => row.mon);
      const orderKey = new Map(solos.map((row, index) => [row.mon.uid, index]));

      // Stage 2: enumerate trios, but only simulate the ones whose members all
      // rank inside the first/second tier. This keeps coverage without paying
      // for thousands of clearly weaker trios.
      const trios = [];
      for (let a = 0; a < leaders.length; a++) {
        for (let b = a + 1; b < leaders.length; b++) {
          for (let c = b + 1; c < leaders.length; c++) {
            const team = [leaders[a], leaders[b], leaders[c]];
            const ranks = team.map((mon) => orderKey.get(mon.uid)).sort((x, y) => x - y);
            if (ranks[0] >= SEARCH.firstPool) continue;
            if (ranks[1] >= SEARCH.secondPool) continue;
            const prediction = evaluate(team);
            if (prediction) trios.push({ team, prediction });
          }
        }
      }
      const bestTrios = rank(trios).slice(0, SEARCH.topTeams);

      // Stage 3: only the best few trios get their order refined. Two passes of
      // adjacent swaps cover the usual "+1 floor from a better lead" gains with
      // far fewer simulations than all six permutations.
      let best = null;
      for (const row of bestTrios) {
        let current = [...row.team];
        let currentPrediction = row.prediction;
        for (let pass = 0; pass < SEARCH.orderPasses; pass++) {
          let improved = false;
          for (let index = 0; index + 1 < current.length; index++) {
            const swapped = [...current];
            [swapped[index], swapped[index + 1]] = [swapped[index + 1], swapped[index]];
            const prediction = evaluate(swapped);
            if (prediction && compare(prediction, currentPrediction)) {
              current = swapped;
              currentPrediction = prediction;
              improved = true;
            }
          }
          if (!improved) break;
        }
        if (compare(currentPrediction, best?.prediction)) best = { team: current, prediction: currentPrediction };
      }
      if (stats) {
        stats.ok = !!best;
        stats.candidates = solos.length;
        stats.simulations = simulations;
      }
      if (!best) return { ok: false, reason: "no-team", team: [], order: [], warnings: ["没有可参赛的宝可梦"] };
      const team = best.team.map((mon) => ({
        ...candidateInfo(mon),
        score: Math.round(themeScore(mon, theme)),
        reason: "主题克制",
      }));
      return {
        ok: true,
        team,
        order: team.map((row) => row.uid),
        warnings: team.length < teamSize ? [`资格不足：只有 ${team.length} 只可参赛`] : [],
        prediction: best.prediction,
        theme: theme.key,
      };
    }

    function recommendAll(save, bayContexts) {
      const used = new Set();
      return bayContexts.map((context, index) => {
        const result = recommend(save, { ...context, run: (save?.under?.n ?? 0) + index }, used);
        for (const uid of result.order || []) used.add(uid);
        return result;
      });
    }

    // Same as recommendAll, but reports the running simulation totals so a
    // worker can stream "done/total" progress to the panel.
    function recommendAllWithStats(save, bayContexts, onProgress = null) {
      const used = new Set();
      const bays = [];
      let done = 0;
      let total = 0;
      bayContexts.forEach((context, index) => {
        // Let the bay report its own counters before and after the search so the
        // caller can stream progress while the first bay is still running.
        const stats = {
          progress(totalKnown) {
            if (totalKnown) total = Math.max(total, done + Number(totalKnown));
            if (onProgress) onProgress({ bay: index, done, total });
          },
        };
        const result = recommend(save, { ...context, run: (save?.under?.n ?? 0) + index }, used, stats);
        for (const uid of result.order || []) used.add(uid);
        done += Number(stats.done) || 0;
        total = Math.max(total, done);
        bays.push(result);
        if (onProgress) onProgress({ bay: index, done, total });
      });
      return { bays, done, total };
    }

    function current(save, context) {
      const team = currentTeam(save, context?.bay);
      if (!team.length) return { ok: false, reason: "empty", team: [] };
      const slot = (save?.under?.slots || []).find((row) => row.bay === context?.bay);
      if (slot?.res) {
        const res = slot.res;
        // The save already holds the finished run. Show it as "actual" but keep
        // the engine's re-simulation beside it so the modelling gap stays visible.
        // Slots store no run index. The client increments under.n per send, so
        // runs in this save were n-slots ... n-1; sort by send time and mirror
        // that for a stable re-simulation without touching the save.
        const sentSlots = [...(save?.under?.slots || [])]
          .filter((row) => row?.res)
          .sort((left, right) => (Number(left.start) || 0) - (Number(right.start) || 0));
        const runBase = Number(save?.under?.n);
        const sentIndex = sentSlots.indexOf(slot);
        const run = Number.isInteger(runBase) && sentIndex >= 0
          ? runBase - sentSlots.length + sentIndex
          : undefined;
        const simulated = simulate(team, {
          ...context,
          theme: context?.theme || themes.find((row) => row.key === slot.theme) || null,
          themeKey: context?.themeKey || slot.theme,
          start: Number(slot.from) || context?.start || 1,
          sentAt: Number(slot.start) || context?.sentAt,
          ...(run == null ? {} : { run }),
        }, save);
        return {
          ok: true,
          team: team.map(candidateInfo),
          order: team.map((mon) => mon.uid),
          prediction: {
            floor: Number(res.floors) || 0,
            guards: Number(res.guards) || 0,
            camps: Array.isArray(res.camps) ? res.camps.length : 0,
            allKo: !!res.lost,
            theme: slot.theme || context?.themeKey || null,
            start: Number(slot.from) || context?.start || 1,
            actual: true,
            simulated,
          },
        };
      }
      return {
        ok: true,
        team: team.map(candidateInfo),
        order: team.map((mon) => mon.uid),
        prediction: simulate(team, context, save),
      };
    }

    function themeList() {
      return themes.map((theme) => ({ ...theme }));
    }

    function recommendStats(save, context, exclude = new Set()) {
      const stats = {};
      recommend(save, context, exclude, stats);
      return stats;
    }

    return {
      recommend,
      recommendStats,
      recommendAll,
      recommendAllWithStats,
      current,
      currentTeam,
      battleOrder,
      eligible,
      simulate,
      planFor,
      poolFor,
      nightAt,
      casinoUnlocked,
      themeScore,
      themeList,
      levelAt,
      statMultAt,
    };
  }

  return { create };
});
