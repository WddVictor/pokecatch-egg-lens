(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchUnderground = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function create({ data, battle, engine, chapters }) {
    const cfg = data.underground || {};
    const battleCfg = data.config || {};
    const statusMoves = data.statusMoves || {};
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

    function shuffle(rows, random) {
      const out = [...rows];
      for (let index = out.length - 1; index > 0; index--) {
        const pick = Math.floor(random() * (index + 1));
        [out[index], out[pick]] = [out[pick], out[index]];
      }
      return out;
    }

    function localDayKey(date = new Date()) {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    }

    function maxDex(save) {
      // The client's regionDone is story/badge based, not dex-catch based.
      const unlocked = Number(save?.adv?.unlocked);
      if (!Number.isFinite(unlocked)) return 151;
      if (unlocked > 82) return 649;
      if (unlocked > 64) return 493;
      if (unlocked > 47) return 386;
      if (unlocked > 29) return 251;
      return 151;
    }

    function isFinal(id, cap) {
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

    function damage(level, power, attack, defense) {
      return Math.floor(Math.floor(Math.floor(2 * level / 5 + 2) * power * attack /
        Math.max(1, defense)) / 50) + 2;
    }

    function bestMoveFor(attacker, defender) {
      const entry = entryOf(attacker.id);
      if (!entry) return battle.bestMoveAgainst(attacker, entryOf(defender.id)?.types || []);
      const own = battle.statsOf(attacker);
      const foe = battle.statsOf(defender);
      const banned = Array.isArray(attacker.ban) ? attacker.ban : [];
      let best = null;
      let bestScore = -1;
      for (const [unlock, key] of entry.learnAll || []) {
        if (unlock > attacker.level || battleCfg.moveBlacklist.includes(key) || banned.includes(key)) continue;
        const move = data.moves[key];
        if (!move) continue;
        const power = battle.movePower(key, attacker);
        if (power <= 0) continue;
        const attack = move.cat === "phys" ? own.atk : own.spa;
        const defense = Math.max(1, move.cat === "phys" ? foe.def : foe.spd);
        const stab = entry.types.includes(move.type) ? 1.5 : 1;
        const score = ((2 * attacker.level / 5 + 2) * power * attack / defense / 50 + 2) *
          battle.moveAcc(key, attacker) / 100 * stab *
          battle.typeMultiplier(move.type, entryOf(defender.id)?.types || []);
        if (score > bestScore) {
          bestScore = score;
          best = { key, type: move.type, cat: move.cat, power, acc: battle.moveAcc(key, attacker) };
        }
      }
      return best || battle.bestMoveAgainst(attacker, entryOf(defender.id)?.types || []);
    }

    function hit(attacker, defender, move, random, attackerStatus = null, defenderStatus = null) {
      if (random() * 100 > (move.acc ?? 100)) return 0;
      const own = battle.statsOf(attacker);
      const foe = battle.statsOf(defender);
      let attack = move.cat === "phys" ? own.atk : own.spa;
      let defense = move.cat === "phys" ? foe.def : foe.spd;
      if (attackerStatus === "burn" && move.cat === "phys") attack *= 0.75;
      if (attackerStatus === "poison" && move.cat === "spec") attack *= 0.75;
      if (defenderStatus === "sleep" && move.cat === "phys") defense *= 0.75;
      if (defenderStatus === "freeze" && move.cat === "spec") defense *= 0.75;
      const ownTypes = entryOf(attacker.id)?.types || [];
      const foeTypes = entryOf(defender.id)?.types || [];
      const stab = ownTypes.includes(move.type) ? 1.5 : 1;
      const effect = battle.typeMultiplier(move.type, foeTypes);
      const variation = 0.85 + 0.15 * random();
      const critical = random() < 1 / 24 ? 1.5 : 1;
      return Math.max(1, Math.round(damage(attacker.level, move.power, attack, defense) *
        stab * effect * variation * critical));
    }

    function monOf(actor) {
      return actor?.mon || actor;
    }

    function maxHpOf(actor) {
      return battle.maxHp(monOf(actor));
    }

    function applyStatus(actor, move, random) {
      const effect = statusMoves[move.key];
      if (!effect || actor.status || actor.confused > 0) return;
      if (random() * 100 >= effect[1]) return;
      const status = effect[0];
      if (!["burn", "poison", "sleep", "freeze", "paralysis", "confusion"].includes(status)) return;
      if (status === "confusion") {
        actor.confused = 2 + Math.floor(random() * 4);
        return;
      }
      actor.status = status;
      actor.statusTurns = status === "sleep" ? 1 + Math.floor(random() * 3)
        : status === "paralysis" ? 3 : 5;
    }

    function clearStatus(actor) {
      actor.status = null;
      actor.statusTurns = 0;
      actor.confused = 0;
    }

    function canAct(actor, random) {
      if (actor.status === "sleep") {
        actor.statusTurns -= 1;
        if (actor.statusTurns <= 0) clearStatus(actor);
        return false;
      }
      if (actor.status === "freeze") {
        if (random() < 0.2) clearStatus(actor);
        return false;
      }
      if (actor.status === "paralysis") {
        actor.statusTurns -= 1;
        if (actor.statusTurns <= 0) clearStatus(actor);
        if (random() < 0.25) return false;
      }
      if (actor.confused > 0) {
        actor.confused -= 1;
        if (actor.confused <= 0) {
          actor.confused = 0;
        } else if (random() < 0.33) {
          actor.hp = Math.max(0, actor.hp - Math.max(1, Math.floor(maxHpOf(actor) / 8)));
          return false;
        }
      }
      return true;
    }

    function tickStatus(actor) {
      if (actor.status !== "burn" && actor.status !== "poison") return;
      actor.hp = Math.max(0, actor.hp - Math.max(1, Math.floor(maxHpOf(actor) / 8)));
      actor.statusTurns -= 1;
      if (actor.statusTurns <= 0) clearStatus(actor);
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
      if (!theme || !team.length) {
        return { floor: 0, guards: 0, camps: 0, allKo: false, theme: theme?.key || null };
      }
      const start = Math.max(1, Math.floor(Number(context.start) || 1));
      const enemyMult = Number.isFinite(context?.enemyMult) ? context.enemyMult : 0.9;
      const run = Number.isInteger(context?.run) ? context.run
        : (Number.isInteger(save?.under?.n) && save.under.n >= 0 ? save.under.n : 0);
      const fightRandom = engine.awayDice(save, `under|${run}|fight`);
      const plan = planFor(theme, run, start, save);
      const rows = [];
      for (let floor = start; floor <= (cfg.FLOORS || 500); floor++) {
        const wild = plan.foes[floor - 1];
        if (wild == null) continue;
        rows.push({
          floor,
          wild,
          camp: plan.camps.includes(floor),
          guard: plan.gfoes[floor] != null,
          guardId: plan.gfoes[floor],
        });
      }
      const states = team.map((mon) => ({ mon, hp: battle.maxHp(mon), status: null, statusTurns: 0, confused: 0 }));
      const heal = () => states.forEach((state) => {
        state.hp = battle.maxHp(state.mon);
        clearStatus(state);
      });
      const shuffleTeam = () => {
        const next = shuffle(states, fightRandom);
        for (let index = 0; index < states.length; index++) states[index] = next[index];
      };
      const fight = (id, current, isGuard=true) => {
        const enemy = {
          id,
          level: levelAt(current),
          statMult: statMultAt(current) * (isGuard ? (cfg.GUARD_MULT || 2) : 1),
          status: null,
          statusTurns: 0,
          confused: 0,
        };
        let enemyHp = battle.maxHp(enemy);
        let turns = 0;
        while (enemyHp > 0 && states.some((state) => state.hp > 0) && turns++ < 200) {
          const active = states.find((state) => state.hp > 0);
          if (!active) break;
          const playerFirst = battle.statsOf(active.mon).spe >= battle.statsOf(enemy).spe;
          const playerTurn = () => {
            if (active.hp <= 0) return;
            const move = bestMoveFor(active.mon, enemy);
            enemyHp -= hit(active.mon, enemy, move, fightRandom);
          };
          const enemyTurn = () => {
            const target = states.find((state) => state.hp > 0);
            if (!target) return;
            const move = bestMoveFor(enemy, target.mon);
            target.hp -= Math.round(hit(enemy, target.mon, move, fightRandom) * enemyMult);
          };
          if (playerFirst) {
            playerTurn();
            if (enemyHp <= 0) break;
            enemyTurn();
          } else {
            enemyTurn();
            if (!states.some((state) => state.hp > 0)) break;
            playerTurn();
          }
        }
        return enemyHp <= 0 && states.some((state) => state.hp > 0);
      };
      let floor = start - 1;
      let guards = 0;
      let camps = 0;
      let allKo = false;
      const trace = [];
      for (const row of rows) {
        if (row.floor < start) continue;
        if (!states.some((state) => state.hp > 0)) { allKo = true; break; }
        shuffleTeam();
        if (!fight(row.wild, row.floor, false)) {
          allKo = true;
          if (options.trace) trace.push({ floor: row.floor, hp: Object.fromEntries(states.map((state) => [state.mon.uid, 0])), lost: "wild" });
          break;
        }
        if (row.camp) {
          shuffleTeam();
          camps += 1;
          heal();
        }
        if (row.guard) {
          shuffleTeam();
          if (!fight(row.guardId, row.floor, true)) {
            allKo = true;
            if (options.trace) trace.push({ floor: row.floor, hp: Object.fromEntries(states.map((state) => [state.mon.uid, 0])), lost: "guard" });
            break;
          }
          guards += 1;
        }
        floor = row.floor;
        if (options.trace) {
          trace.push({
            floor,
            hp: Object.fromEntries(states.map((state) => [state.mon.uid, Math.round(state.hp / Math.max(1, battle.maxHp(state.mon)) * 100) / 100])),
          });
        }
        if (floor >= (cfg.FLOORS || 500)) break;
      }
      const result = { floor, guards, camps, allKo, theme: theme.key, start };
      if (options.trace) result.trace = trace;
      return result;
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
        mon && !used.has(mon.uid) && !candy.has(mon.uid) &&
        !exclude.has(mon.uid) && entryOf(mon.id));
    }

    function currentTeam(save, bay) {
      const slot = (save?.under?.slots || []).find((row) => row.bay === bay);
      const raw = slot?.mons || slot?.team || [];
      const byUid = new Map((save?.mons || []).map((mon) => [mon.uid, mon]));
      return raw.map((row) => byUid.get(typeof row === "string" ? row : row.uid || row.src))
        .filter(Boolean);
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

    function recommend(save, context, exclude = new Set()) {
      const theme = context?.theme || themes.find((row) => row.key === context?.themeKey);
      if (!theme) return { ok: false, reason: "no-theme" };
      const pool = eligible(save, exclude).map((mon) => ({
        mon,
        score: themeScore(mon, theme),
      })).sort((left, right) => right.score - left.score ||
        left.mon.uid.localeCompare(right.mon.uid));
      if (!pool.length) {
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
      let best = null;
      const evaluate = (team) => {
        if (new Set(team.map((mon) => mon.uid)).size !== team.length) return;
        const prediction = simulate(team, { ...context, theme }, save);
        if (compare(prediction, best?.prediction)) best = { team, prediction };
      };
      for (let a = 0; a < candidates.length; a++) {
        for (let b = a + 1; b < candidates.length; b++) {
          for (let c = b + 1; c < candidates.length; c++) {
            evaluate([candidates[a], candidates[b], candidates[c]]);
          }
        }
      }
      if (best) {
        for (const order of permutations(best.team)) evaluate(order);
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
      return bayContexts.map((context) => {
        const result = recommend(save, context, used);
        for (const uid of result.order || []) used.add(uid);
        return result;
      });
    }

    function current(save, context) {
      const team = currentTeam(save, context?.bay);
      if (!team.length) return { ok: false, reason: "empty", team: [] };
      const slot = (save?.under?.slots || []).find((row) => row.bay === context?.bay);
      if (slot?.res) {
        const res = slot.res;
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
            start: context?.start || 1,
            actual: true,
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

    return {
      recommend,
      recommendAll,
      current,
      currentTeam,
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
