(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchBattleModel = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
  const TASTE_STATS = ["atk", "def", "spa", "spd", "spe"];
  const BOSS_TASTE_ALL = "all";

  function create(data) {
    const cfg = data.config;
    const dex = data.pokemon;
    const moves = data.moves;
    const typeChart = data.typeChart;
    const candy = data.candyRun;
    const bloc = data.blocBoss;
    const bossStages = new Map();
    const blocMoves = new Map();
    const rankMax = cfg.rankMax ?? 5;
    const regions = data.dailyRegions || [];
    const shinyDex = data.shinyDex;
    const shinyExcluded = new Set(shinyDex?.excluded);
    const shinySpecies = regions.map(({ key, dex: [first, last] }) => ({
      key,
      ids: Object.values(dex).filter(({ id, legendary, mythical }) =>
        id >= first && id <= last && !legendary && !mythical && !shinyExcluded.has(id))
        .map(({ id }) => id),
    }));

    function entryOf(id) {
      return dex[id] || null;
    }

    function levelOf(mon) {
      return Math.min(cfg.maxLevel, Math.max(1, Math.floor(Number(mon?.level) || 5)));
    }

    function rankOf(mon) {
      return Math.min(rankMax, Math.max(0, Math.floor(Number(mon?.rank) || 0)));
    }

    function tasteMult(taste, stat) {
      if (!taste || !(stat in (cfg.tastes?.FLAVORS || {}))) return 1;
      const value = Math.max(0, Number(taste.up?.[stat]) || 0);
      const curve = Math.min(Math.max(value, 0), cfg.tastes.MAX) / cfg.tastes.MAX;
      const gain = cfg.tastes.CAP * ((1 - cfg.tastes.LIN) * (1 - (1 - curve) ** 2) + cfg.tastes.LIN * curve);
      return 1 + gain - (stat === taste.h ? cfg.tastes.DIS0 : 0);
    }

    function ownedShinyBonus(progress) {
      if (!shinyDex?.ON) return () => cfg.shinyStatBonus;
      const shinyBases = new Set(Object.entries(progress || {})
        .filter(([, entry]) => entry?.shiny)
        .map(([id]) => data.forms?.[id]?.base ?? Number(id)));
      const bonuses = new Map(shinySpecies.map(({ key, ids }) => {
        const count = ids.filter((id) => shinyBases.has(id)).length;
        const steps = Math.min(shinyDex.STEPS, Math.floor(count * shinyDex.STEPS / Math.max(1, ids.length)));
        return [key, steps * (shinyDex.MAX / shinyDex.STEPS)];
      }));
      return (mon) => {
        const id = dex[mon.id]?.num ?? mon.id;
        const region = data.forms?.[mon.id]?.region ||
          regions.find(({ dex: [first, last] }) => id >= first && id <= last)?.key;
        return bonuses.get(region) ?? 0;
      };
    }

    function ownedArceusBonus(save, replacements = []) {
      const list = value => Array.isArray(value) ? value : [];
      const replacementsByUid = new Map(replacements.filter(mon => mon?.uid).map(mon => [mon.uid, mon]));
      const owned = [
        ...list(save?.mons),
        ...list(save?.pension?.mons).map(slot => slot?.mon),
        ...list(save?.under?.slots).flatMap(slot => list(slot?.mons).filter(mon => !mon?.lent)),
      ].filter(Boolean).map(mon => replacementsByUid.get(mon.uid) || mon);
      const ownedUids = new Set(owned.map(mon => mon.uid).filter(Boolean));
      const isArceus = id => id === 493 || data.forms?.[id]?.base === 493;
      const forms = new Set(owned.filter(mon => isArceus(mon.id) && rankOf(mon) >= 5).map(mon => mon.id));
      const totalForms = 1 + Object.values(data.forms || {}).filter(form => form.base === 493).length;
      const bonus = forms.size >= totalForms ? cfg.arceus?.allStat : forms.size * (cfg.arceus?.formStat || 0);
      return mon => mon?.uid && !mon.foe && isArceus(mon.id) &&
        (ownedUids.has(mon.uid) || ownedUids.has(mon.src)) ? (bonus || 0) : 0;
    }

    function statsOf(mon, shinyBonus = cfg.shinyStatBonus, { rank = rankOf(mon), arceusBonus = 0 } = {}) {
      const entry = entryOf(mon?.id);
      if (!entry) return { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
      const level = levelOf(mon);
      const multiplier = (mon?.shiny ? 1 + shinyBonus : 1) * (1 + arceusBonus) *
        (Number(mon?.statMult) || 1) * cfg.rankStat ** rank;
      const stat = (key) => Math.floor(
        (Math.floor(2 * entry.stats[key] * level / 100) + 5) *
        multiplier * tasteMult(mon?.taste, key));
      return {
        hp: Math.floor((Math.floor(2 * entry.stats.hp * level / 100) + level + 10) * multiplier),
        atk: stat("atk"),
        def: stat("def"),
        spa: stat("spa"),
        spd: stat("spd"),
        spe: stat("spe"),
      };
    }

    function maxHp(mon, shinyBonus, context) {
      return hpWithStats(mon, statsOf(mon, shinyBonus, context), context);
    }

    function hpWithStats(mon, stats, context) {
      const scale = Math.min(cfg.hpLevelMax, 1 + cfg.hpLevelScale * levelOf(mon) / 100);
      return Math.floor(stats.hp * scale * (context?.hpBoost ?? cfg.hpBoost) * (Number(mon?.hpMult) || 1));
    }

    function movePower(key, mon) {
      if (cfg.signaturePower[key] != null && !mon?.learn) return cfg.signaturePower[key];
      if (cfg.movePowerOverrides[key] != null) return cfg.movePowerOverrides[key];
      const move = moves[key];
      const power = move?.power || 0;
      const multi = cfg.multiHit[key];
      if (multi == null) return power;
      if (Array.isArray(multi)) return multi.reduce((sum, value) => sum + value, 0);
      if (multi === "2-5") {
        return power * cfg.multiHitOdds.reduce((sum, value, index) => sum + value * (index + 2), 0);
      }
      return power * multi;
    }

    function moveAcc(key, mon) {
      const power = movePower(key, mon);
      if (power <= 0) return moves[key]?.acc || 100;
      const [low, high, floor] = cfg.accCurve;
      const ratio = Math.min(1, Math.max(0, power - low) / Math.max(1, high - low));
      return 100 - (100 - floor) * ratio;
    }

    function typeMultiplier(moveType, targetTypes) {
      let value = 1;
      for (const type of targetTypes || []) value *= typeChart[moveType]?.[type] ?? 1;
      return value;
    }

    function struggle() {
      const move = moves.struggle || { name: "Lutte", type: "normal", power: 50, acc: 100, cat: "phys" };
      return { key: "struggle", type: move.type, cat: move.cat, power: move.power, acc: move.acc };
    }

    function bestMoveAgainst(mon, targetTypes, context = {}) {
      const entry = entryOf(mon?.id);
      if (!entry) return struggle();
      const level = levelOf(mon);
      const all = entry.learnAll || [];
      const banned = Array.isArray(mon?.ban) ? mon.ban : [];
      const filtered = banned.length ? all.filter(([, key]) => !banned.includes(key)) : all;
      const usable = banned.length && filtered.some(([unlock, key]) =>
        unlock <= level && moves[key] && !cfg.moveBlacklist.includes(key) && movePower(key, mon) > 0)
        ? filtered
        : all;
      let best = null;
      let bestScore = -Infinity;
      for (const [unlock, key] of usable) {
        if (unlock > level || cfg.moveBlacklist.includes(key)) continue;
        const move = moves[key];
        if (!move) continue;
        const basePower = movePower(key, mon);
        const power = context.candy ? (cfg.powerHp?.[key]?.low?.at(-1)?.[1] ?? basePower) : basePower;
        if (power <= 0) continue;
        const physical = move.cat === "phys";
        const attack = context.candy ? context.stats[physical ? "atk" : "spa"] :
          entry.stats[physical ? "atk" : "spa"];
        const defense = context.candy ? Math.max(1, context.targetStats[physical ? "def" : "spd"]) : 1;
        const damage = context.candy ? (2 * level / 5 + 2) * power * attack / defense / 50 + 2 : power * attack;
        const score = damage * (moveAcc(key, mon) / 100) *
          (entry.types.includes(move.type) ? 1.5 : 1) *
          typeMultiplier(move.type, targetTypes);
        if (score > bestScore) {
          bestScore = score;
          best = { key, type: move.type, cat: move.cat, power, acc: moveAcc(key, mon) };
        }
      }
      return best || struggle();
    }

    function hash(text) {
      let value = 2166136261;
      for (const char of String(text)) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
      return value >>> 0;
    }

    function rng(seed) {
      let state = seed % 2147483647 || 1;
      return () => {
        state = state * 16807 % 2147483647;
        return state / 2147483647;
      };
    }

    function candyLevel(floor) {
      const curve = candy.CURVE;
      const levelAt = (value) => {
        for (let index = 1; index < curve.length; index++) {
          const [from, low] = curve[index - 1];
          const [to, high] = curve[index];
          if (value <= to) return low + (high - low) * (value - from) / (to - from);
        }
        return curve[curve.length - 1][1];
      };
      return Math.min(100, Math.floor(levelAt(floor)));
    }

    function candyPool(type, maxDex) {
      const cap = Math.max(151, Math.floor(Number(maxDex) || 151));
      const eligible = (id, entry) => id <= cap && entry &&
        !entry.legendary && !entry.mythical && !entry.baby && entry.types?.includes(type);
      const all = Object.entries(dex)
        .filter(([id, entry]) => eligible(Number(id), entry))
        .map(([id]) => Number(id));
      const preferred = all.filter((id) => !(data.evolutions[id] || [])
        .some((evolution) => evolution.to <= cap));
      if (preferred.length >= candy.SIZE) return preferred;
      if (all.length) return all;
      // The pinned client only tries these caps when the current type pool is empty.
      const next = [151, 251, 386, 493].find((value) => value > cap);
      return next ? candyPool(type, next) : [];
    }

    function candyFloor(day, type, floor, maxDex) {
      const target = Math.max(1, Math.floor(Number(floor) || 1));
      const seed = rng(hash(`candy|${day || ""}|${target}`));
      const pool = candyPool(type, maxDex);
      const level = candyLevel(target);
      const rank = target < candy.RANK_FROM
        ? 0
        : Math.min(rankMax, 1 + Math.floor((target - candy.RANK_FROM) / candy.RANK_EVERY));
      const statMult = 1 + candy.OVER_AFTER *
        Math.max(0, target - (candy.RANK_FROM + (rankMax - 1) * candy.RANK_EVERY));
      const team = pool.length ? Array.from({ length: candy.SIZE }, () => pool[Math.floor(seed() * pool.length)]) : [];
      seed(); // trainer class draw, kept for the same RNG sequence shape
      return { floor: target, type, level, rank, statMult, team };
    }

    function favoriteStat(taste) {
      if (taste === BOSS_TASTE_ALL || TASTE_STATS.includes(taste)) return taste;
      const found = Object.entries(cfg.tastes?.FLAVORS || {})
        .find(([, flavor]) => flavor === taste);
      return found ? found[0] : taste;
    }

    function isMulti(taste) {
      return taste === (bloc.MULTI?.TASTE || BOSS_TASTE_ALL);
    }

    function stepsOf(taste) {
      return isMulti(taste) ? bloc.MULTI.STEPS : bloc.STEPS;
    }

    function tasteItem(taste) {
      const stat = favoriteStat(taste);
      const flavor = cfg.tastes?.FLAVORS?.[stat];
      return flavor ? `taste-${flavor}` : "mystery-candy";
    }

    function lootAt(day, taste, step) {
      const row = stepsOf(taste)[step];
      if (!row) return [];
      const loot = [];
      if (row.g) {
        if (!isMulti(taste)) {
          loot.push([tasteItem(taste), row.g]);
        } else {
          const prior = stepsOf(taste).slice(1, step)
            .reduce((sum, item) => sum + (item.g || 0), 0);
          const offset = hash(`blocall|${day}`) % TASTE_STATS.length;
          const counts = {};
          for (let index = 0; index < row.g; index++) {
            const stat = TASTE_STATS[(offset + prior + index) % TASTE_STATS.length];
            counts[stat] = (counts[stat] || 0) + 1;
          }
          for (const stat of TASTE_STATS) {
            if (counts[stat]) loot.push([tasteItem(stat), counts[stat]]);
          }
        }
      }
      if (row.rb) loot.push(["mystery-candy", row.rb]);
      return loot;
    }

    function lootTotal(day, taste, step) {
      const items = {};
      for (let index = 1; index <= step; index++) {
        for (const [key, count] of lootAt(day, taste, index)) {
          items[key] = (items[key] || 0) + count;
        }
      }
      return items;
    }

    function bossAt(boss, index, taste) {
      const entry = entryOf(boss);
      const step = stepsOf(taste)[index];
      const sum = STATS.reduce((total, key) => total + (entry?.stats?.[key] || 0), 0);
      const scale = bloc.BST / Math.max(1, sum);
      const level = step.lv;
      const rank = step.r || 0;
      const multiplier = cfg.rankStat ** rank;
      const favorite = favoriteStat(taste);
      const stat = (key) => Math.floor(
        (Math.floor(2 * entry.stats[key] * scale * level / 100) + 5) *
        multiplier * (key === favorite ? 1 + bloc.LIKE : 1));
      const hp = Math.floor((Math.floor(2 * entry.stats.hp * scale * level / 100) + level + 10) * multiplier);
      return {
        id: boss,
        level,
        rank,
        types: entry.types,
        stats: { atk: stat("atk"), def: stat("def"), spa: stat("spa"), spd: stat("spd"), spe: stat("spe") },
        hp: Math.round(hp * bloc.HP_K * (step.hp ?? 1)),
      };
    }

    function damage(level, power, attack, defense) {
      return Math.floor(Math.floor(Math.floor(2 * level / 5 + 2) * power * attack / Math.max(1, defense)) / 50) + 2;
    }

    function stagesFor(boss, taste) {
      const key = JSON.stringify([boss, taste]);
      if (!bossStages.has(key)) {
        if (bossStages.size >= 16) bossStages.delete(bossStages.keys().next().value);
        bossStages.set(key, []);
      }
      return bossStages.get(key);
    }

    function blocMoveAgainst(mon, level, boss, types) {
      const key = JSON.stringify([boss, mon.id, level, !!mon.learn, Array.isArray(mon.ban) ? mon.ban : []]);
      if (!blocMoves.has(key)) {
        if (blocMoves.size >= 4096) blocMoves.delete(blocMoves.keys().next().value);
        blocMoves.set(key, bestMoveAgainst(mon, types));
      }
      return blocMoves.get(key);
    }

    function blocBossPlan(team, boss, taste, day = "", shinyBonusOf, seed, arceusBonusOf) {
      const entry = entryOf(boss);
      if (!entry) return { step: 0, pct: 1, dmg: 0, got: 0, rb: 0, allKo: false, dur: 0, items: {} };
      const random = rng(hash(seed ?? `${day}|${team.map((mon) => mon.uid).join()}`));
      const steps = stepsOf(taste);
      const stages = stagesFor(boss, taste);
      const stageAt = index => stages[index] ?? (stages[index] = bossAt(boss, index, taste));
      let step = 0;
      let bossState = stageAt(0);
      let bossHp = bossState.hp;
      let totalDamage = 0;
      let lastAt = 0;
      let alive = [];
      team.forEach((mon, index) => {
        const level = levelOf(mon);
        const move = blocMoveAgainst(mon, level, boss, entry.types);
        const shinyBonus = shinyBonusOf?.(mon);
        const stats = statsOf(mon, shinyBonus, { arceusBonus: arceusBonusOf?.(mon) });
        const types = entryOf(mon.id)?.types || [];
        alive.push({
          types,
          stats,
          move,
          cat: move.cat === "spec" ? "spa" : "atk",
          level: Math.min(100, level),
          stab: types.includes(move.type) ? 1.5 : 1,
          effect: Math.max(0.25, typeMultiplier(move.type, entry.types)),
          hp: hpWithStats(mon, stats),
          ko: false,
          hitAt: 0.3 + index * bloc.HIT_S / team.length,
          specialAt: bloc.SPECIAL_S * (0.35 + 0.65 * index / team.length),
        });
      });

      const hitBoss = (fighter, multiplier) => {
        const defense = fighter.cat === "atk" ? bossState.stats.def : bossState.stats.spd;
        const critical = random() < 1 / 16;
        const variation = 0.85 + 0.15 * random();
        const amount = Math.round(damage(fighter.level, fighter.move.power, fighter.stats[fighter.cat], defense) *
          fighter.stab * fighter.effect * variation * (critical ? 1.5 : 1) * multiplier * bloc.TEAM_K);
        totalDamage += amount;
        let remaining = amount;
        while (remaining >= bossHp && step < steps.length - 1) {
          remaining -= bossHp;
          step += 1;
          bossState = stageAt(step);
          bossHp = bossState.hp;
        }
        bossHp = Math.max(0, bossHp - remaining);
      };

      const bossInterval = bloc.BOSS_S / (favoriteStat(taste) === "spe" ? 1 + bloc.LIKE : 1);
      let bossClock = bossInterval;
      const bossMoves = bloc.MOVES[boss] || [];
      let moveIndex = Math.floor(random() * Math.max(1, bossMoves.length));
      for (let turns = 0; turns < 20000 && alive.length; turns++) {
        let clock = bossClock;
        let target;
        let kind = "boss";
        for (const fighter of alive) {
          if (fighter.specialAt < clock) {
            clock = fighter.specialAt;
            target = fighter;
            kind = "special";
          }
          if (fighter.hitAt < clock) {
            clock = fighter.hitAt;
            target = fighter;
            kind = "hit";
          }
        }
        if (clock >= bloc.RIPOSTE_S) break;
        if (kind === "hit") {
          hitBoss(target, 1);
          target.hitAt = clock + bloc.HIT_S * (0.92 + 0.16 * random());
        } else if (kind === "special") {
          hitBoss(target, bloc.SPECIAL_X);
          target.specialAt = clock + bloc.SPECIAL_S;
          target.hitAt = Math.max(target.hitAt, clock + 1);
        } else {
          const key = bossMoves[moveIndex++ % Math.max(1, bossMoves.length)];
          const move = moves[key];
          if (!move) break;
          const spread = bloc.SPREAD.includes(key);
          const power = movePower(key);
          const stab = entry.types.includes(move.type) ? 1.5 : 1;
          const targets = spread ? alive : [alive[Math.floor(random() * alive.length)]];
          let anyKo = false;
          for (const fighter of targets) {
            const defense = move.cat === "spec" ? fighter.stats.spd : fighter.stats.def;
            const amount = Math.round(damage(bossState.level, power, move.cat === "spec" ? bossState.stats.spa : bossState.stats.atk, defense) *
              stab * typeMultiplier(move.type, fighter.types) *
              (0.85 + 0.15 * random()) * (spread ? bloc.SPREAD_X : 1) * bloc.BOSS_K);
            fighter.hp = Math.max(0, fighter.hp - amount);
            if (!fighter.hp) {
              fighter.ko = true;
              anyKo = true;
            }
          }
          if (anyKo) alive = alive.filter(fighter => !fighter.ko);
          bossClock = clock + bossInterval;
        }
        lastAt = clock;
      }

      const allKo = !alive.length;
      const got = steps.slice(1, step + 1).reduce((sum, row) => sum + (row.g || 0), 0);
      const rb = steps.slice(1, step + 1).reduce((sum, row) => sum + (row.rb || 0), 0);
      return {
        step,
        pct: bossHp / Math.max(1, bossState.hp),
        dmg: totalDamage,
        got,
        rb,
        allKo,
        dur: allKo ? lastAt : bloc.RIPOSTE_S,
        items: lootTotal(day, taste, step),
      };
    }

    return {
      ownedShinyBonus,
      ownedArceusBonus,
      statsOf,
      maxHp,
      movePower,
      moveAcc,
      typeMultiplier,
      bestMoveAgainst,
      candyPool,
      candyFloor,
      blocBossPlan,
      bossAt,
      stepsOf,
      favoriteStat,
    };
  }

  return { create };
});
