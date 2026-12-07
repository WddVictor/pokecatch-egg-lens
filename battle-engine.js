(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchBattleEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function create({ data, battle }) {
    const cfg = data.config || {};
    const moves = data.moves || {};
    const statusMoves = data.statusMoves || {};
    const statusMeta = data.statusMeta || {};
    const nightDamage = data.nightDamage || {};
    const enemyDamage = cfg.enemyDamage || {};
    const enemyMultiplierFor = (node) => (
      enemyDamage[node?.type === "trainer" || node?.type === "gym" ? "trainer" : "wild"] ?? 1
    );
    const missed = new WeakSet();
    const decisionCache = new Map();

    function moveCacheKey(kind, attacker, defender, side, night) {
      return [
        kind, side, night ? 1 : 0,
        attacker.uid, attacker.id, attacker.level, attacker.hp ?? "", attacker.status ?? "",
        defender.uid, defender.id, defender.level, defender.hp ?? "",
      ].join("|");
    }

    function mlen(text) {
      let left = 1779033703 ^ (24348 << 16 | 41597);
      let right = 3144134277 ^ (15337 << 16 | 49222);
      for (let index = 0; index < text.length; index++) {
        const code = text.charCodeAt(index);
        left = Math.imul(left ^ code, 2654435761);
        right = Math.imul(right ^ code, 1597334677);
      }
      left = Math.imul(left ^ left >>> 16, 2246822507) ^ Math.imul(right ^ right >>> 13, 3266489909);
      right = Math.imul(right ^ right >>> 16, 2246822507) ^ Math.imul(left ^ left >>> 13, 3266489909);
      return (4294967296 * (2097151 & right) + (left >>> 0)) / 9007199254740992;
    }

    function trainerSeed(save) {
      return `${save?.trainer?.since ?? ""}:${save?.trainer?.id ?? ""}`;
    }

    function fixedRoll(save, kind, key, index = 0) {
      return mlen(`${trainerSeed(save)}|${kind}|${key}|${index}`);
    }

    function awayDice(save, key) {
      const words = [0, 1, 2, 3].map((index) =>
        Math.floor(fixedRoll(save, "away", key, index) * 4294967296) | 0);
      return () => {
        const mixed = (words[0] + words[1] | 0) + words[3] | 0;
        words[3] = words[3] + 1 | 0;
        words[0] = words[1] ^ words[1] >>> 9;
        words[1] = words[2] + (words[2] << 3) | 0;
        words[2] = (words[2] << 21 | words[2] >>> 11) + mixed | 0;
        return (mixed >>> 0) / 4294967296;
      };
    }

    function damage({ level, power, attack, defense, stab = 1, effectiveness = 1, levelGap = 1, critical = 1, variation = 1 }) {
      const base = (2 * level / 5 + 2) * power * attack / Math.max(1, defense) / 50 + 2;
      return Math.max(1, Math.floor(base * stab * effectiveness * levelGap * critical * variation));
    }

    function hitPowers(key, rng) {
      const multi = cfg.multiHit?.[key];
      const move = moves[key];
      const power = move?.power || 0;
      if (multi == null) return null;
      if (Array.isArray(multi)) return [...multi];
      let count = multi;
      if (multi === "2-5") {
        count = 2;
        let roll = rng();
        for (let index = 0; index < cfg.multiHitOdds.length && (roll -= cfg.multiHitOdds[index]) > 0; index++) {
          count = index + 3;
        }
      }
      return Array(count).fill(power);
    }

    function minPower(key) {
      if (cfg.multiHit?.[key] === "2-5") return 2 * (moves[key]?.power || 0);
      return battle.movePower(key);
    }

    function typesOf(mon) {
      return data.pokemon?.[mon?.id]?.types || [];
    }

    function statusMult(mon, stat) {
      const row = cfg.statusFx?.STAT?.[mon?.status];
      return row && row[0] === stat ? row[1] : 1;
    }

    function nightMult(type, night) {
      if (!night || (type !== "ghost" && type !== "dark")) return 1;
      return nightDamage[type] ?? 1;
    }

    function clampEff(value) {
      return Math.min(cfg.typeEffMax ?? 4, Math.max(cfg.typeEffMin ?? 0, value));
    }

    // The client's "swaps to the foe's type" trick (id === Gs) is gated by
    // SWAP_DAMAGE; the underground keeps the real attacking type.
    function effectiveAttacker(attacker, defender, swap = true) {
      return swap ? swapSource(attacker, defender) : attacker;
    }

    function swapSource(attacker, defender) {
      return attacker?.id === 132 && defender?.id !== 132 ? { ...attacker, id: defender.id } : attacker;
    }

    function learnOf(mon) {
      const all = data.pokemon?.[mon?.id]?.learnAll || [];
      const banned = Array.isArray(mon?.ban) ? mon.ban : [];
      if (!banned.length) return all;
      const filtered = all.filter(([, key]) => !banned.includes(key));
      // The client's learnOf checks movePower only; the blacklist is applied by
      // the callers, so a ban that leaves only blacklisted moves must not fall
      // back to the full list.
      const usable = filtered.some(([unlock, key]) =>
        unlock <= mon.level && moves[key] && battle.movePower(key, mon) > 0);
      return usable ? filtered : all;
    }

    function canApplyStatus(mon, status) {
      const immune = statusMeta.immunities?.[status] || [];
      return !typesOf(mon).some((type) => immune.includes(type));
    }

    function statusEffect(moveKey, rng) {
      const raw = statusMoves[moveKey];
      if (!raw) return null;
      const move = moves[moveKey];
      const cap = statusMeta.signature?.includes(moveKey) ? (statusMeta.caps?.signature ?? 75)
        : (move?.power || 0) > 0 ? (statusMeta.caps?.damaging ?? 30) : (statusMeta.caps?.status ?? 75);
      let status = raw[0];
      if (status === "tri") status = ["burn", "paralysis", "freeze"][Math.floor(rng() * 3)];
      return { status, chance: Math.min(raw[1], cap) };
    }

    function statusResistFactor(sr, status) {
      if (!(cfg.statusResist?.ON || []).includes(status)) return 1;
      return Math.max(cfg.statusResist.FLOOR ?? 0.25, (cfg.statusResist.STEP ?? 0.6) ** sr);
    }

    // Client `Rs(target, src, status)`: the resistance chain belongs to the
    // source (the attacker that is applying the status), not the defender.
    // `Ns(src, target, status)` increments `src.sr[target.uid]`, and the
    // global `Gs()` average only applies on the very first attempt.
    function statusResist(state, target, status) {
      if (!(cfg.statusResist?.ON || []).includes(status)) return 1;
      const counters = state.sr || (state.sr = Object.create(null));
      const previous = counters[target.mon.uid];
      if (previous == null) {
        let sum = 0;
        const lands = cfg.statusResist.EDGE_LANDS ?? 6;
        for (let index = 0; index < lands; index++) sum += statusResistFactor(index, status);
        return sum / Math.max(1, lands);
      }
      return statusResistFactor(previous, status);
    }

    function recordStatusResist(state, target, status) {
      if (!(cfg.statusResist?.ON || []).includes(status)) return;
      const counters = state.sr || (state.sr = Object.create(null));
      counters[target.mon.uid] = (counters[target.mon.uid] || 0) + 1;
    }

    function inflictStatus(state, status, rng) {
      if (status === "confusion") {
        state.confused = 2 + Math.floor(rng() * 4);
        return;
      }
      state.status = status;
      state.sleep = status === "sleep" ? 1 + Math.floor(rng() * 3) : 0;
      state.bit = 0;
    }

    function beforeAction(state, rng) {
      if (state.status === "sleep") {
        if (state.sleep > 0) {
          state.sleep -= 1;
          return { skip: true, selfHit: 0 };
        }
        state.status = null;
      } else if (state.status === "freeze") {
        if (rng() >= (cfg.thawChance ?? 0.2)) return { skip: true, selfHit: 0 };
        state.status = null;
      } else if (state.status === "paralysis") {
        state.bit = (state.bit || 0) + 1;
        if (rng() < (cfg.fullParaChance ?? 0.25)) return { skip: true, selfHit: 0 };
      }
      if (state.confused > 0) {
        state.confused -= 1;
        if (state.confused <= 0) {
          state.confused = 0;
        } else if (rng() < (cfg.confusionSelfHit ?? 0.33)) {
          const stats = battle.statsOf(state.mon);
          const selfHit = Math.max(1, Math.floor((2 * state.mon.level / 5 + 2) * 40 * stats.atk / Math.max(1, stats.def) / 50 + 2));
          return { skip: true, selfHit };
        }
      }
      return { skip: false, selfHit: 0 };
    }

    function tickStatus(state) {
      if (state.status === "paralysis") {
        const turns = cfg.statusFx?.PARA_TURNS ?? 3;
        if ((state.bit || 0) >= turns) {
          state.status = null;
          return { damage: 0, cleared: true };
        }
        return { damage: 0, cleared: false };
      }
      if (state.status !== "burn" && state.status !== "poison") return { damage: 0, cleared: false };
      const amount = Math.max(1, Math.floor(battle.maxHp(state.mon) / 8));
      state.bit = (state.bit || 0) + 1;
      const turns = cfg.statusFx?.DOT_TURNS ?? 5;
      const cleared = turns > 0 && state.bit >= turns;
      if (cleared) state.status = null;
      return { damage: amount, cleared };
    }

    function statAfterStatus(mon, key) {
      return battle.statsOf(mon)[key] * statusMult(mon, key);
    }

    function bestScoredMove(attacker, defender, night, swap = true) {
      const source = effectiveAttacker(attacker, defender, swap);
      const own = battle.statsOf(source);
      const foe = battle.statsOf(defender);
      let best = null;
      let bestScore = -Infinity;
      for (const [unlock, key] of learnOf(source)) {
        if (unlock > source.level || (cfg.moveBlacklist || []).includes(key)) continue;
        const move = moves[key];
        if (!move) continue;
        const power = battle.movePower(key, source);
        if (power <= 0) continue;
        const eff = clampEff(battle.typeMultiplier(move.type, typesOf(defender)));
        if (!eff) continue;
        const attack = statAfterStatus(source, move.cat === "phys" ? "atk" : "spa");
        const defense = Math.max(1, statAfterStatus(defender, move.cat === "phys" ? "def" : "spd"));
        const stab = typesOf(source).includes(move.type) ? 1.5 : 1;
        const acc = battle.moveAcc(key, source);
        const score = ((2 * source.level / 5 + 2) * power * attack / defense / 50 + 2) *
          (acc / 100) * stab * eff * nightMult(move.type, night);
        if (score > bestScore) {
          bestScore = score;
          best = { key, type: move.type, cat: move.cat, power, acc };
        }
      }
      return best;
    }

    function statusMoveFor(attacker, defender) {
      let candidate = null;
      // `Ps()` overwrites `K` on every eligible status move, so the last
      // learnable one wins (e.g. Sweet Kiss after Confuse Ray), not the first.
      for (const [unlock, key] of learnOf(attacker)) {
        if (unlock > attacker.level || (cfg.moveBlacklist || []).includes(key)) continue;
        const move = moves[key];
        if (!move || (move.power || 0) > 0) continue;
        const raw = statusMoves[key];
        if (!raw || !canApplyStatus(defender, raw[0])) continue;
        if (!clampEff(battle.typeMultiplier(move.type, typesOf(defender)))) continue;
        candidate = {
          key,
          type: move.type,
          cat: move.cat,
          chance: Math.min(move.acc || raw[1], statusMeta.caps?.status ?? 75),
        };
      }
      return candidate;
    }

    function killMove(attacker, defender, side, night, cache = decisionCache, swap = true) {
      const source = effectiveAttacker(attacker, defender, swap);
      const key = moveCacheKey("kill", source, defender, side, night);
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      let best = null;
      for (const [unlock, key] of learnOf(source)) {
        if (unlock > source.level || (cfg.moveBlacklist || []).includes(key)) continue;
        const move = moves[key];
        if (!move) continue;
        const power = battle.movePower(key, source);
        if (power <= 0) continue;
        const eff = clampEff(battle.typeMultiplier(move.type, typesOf(defender)));
        if (!eff) continue;
        const attack = statAfterStatus(source, move.cat === "phys" ? "atk" : "spa");
        const defense = Math.max(1, statAfterStatus(defender, move.cat === "phys" ? "def" : "spd"));
        const stab = typesOf(source).includes(move.type) ? 1.5 : 1;
        const amount = damage({
          level: source.level,
          power: minPower(key),
          attack,
          defense,
          stab,
          // The client's kill check (Vn) uses xs()/moves only; Weather and
          // NIGHT_DAMAGE are applied in Es() when the hit actually lands.
          effectiveness: eff,
          levelGap: (cfg.levelGap ?? 1.06) ** (source.level - defender.level),
          critical: 1,
          variation: 0.85,
        });
        const projected = side === "enemy" ? Math.max(1, Math.round(amount * (cfg.enemyDamage?.wild ?? 1))) : amount;
        if (projected < battle.curHp(defender)) continue;
        const acc = battle.moveAcc(key, source);
        if (!best || acc > best.acc || (acc === best.acc && power > best.power)) {
          best = { key, type: move.type, cat: move.cat, power, acc };
        }
      }
      cache.set(key, best);
      return best;
    }

    function chooseMove(attacker, defender, { side = "player", rng, night = false, cache = decisionCache, swap = true } = {}) {
      const source = effectiveAttacker(attacker, defender, swap);
      // The client's tunnel loop (`vs()` → `Kn()`) only looks for a
      // guaranteed KO on the boss/zone path (`Da?Fn(Da.att,…)`). Ordinary
      // wild and guard battles always take `An()/hn()`, the highest score;
      // preferring a theoretical KO here overrides that order and moves
      // later random draws, which is what pulled galleries/dark off by 7~10
      // floors. Keep killMove for boss paths only.
      const status = statusMoveFor(source, defender);
      // Only the 30% status roll depends on RNG, so the scored move is reused
      // for the same matchup instead of rescanning every learnable move.
      const scoreKey = moveCacheKey("scored", source, defender, side, night);
      let scored = cache.get(scoreKey);
      if (scored === undefined) {
        scored = bestScoredMove(source, defender, night, swap);
        cache.set(scoreKey, scored);
      }
      if (status && (rng() < (cfg.statusMoveChance ?? 0.3) || !scored)) {
        return { kind: "status", moveKey: status.key };
      }
      return { kind: "attack", moveKey: scored?.key || "struggle" };
    }

    function attack({ attacker, defender, moveKey, rng, enemyMultiplier = 1, night = false }) {
      const move = moves[moveKey];
      if (!move) return { move: null, hits: [], damage: 0, crit: false, eff: 1, miss: false, nothing: true };
      const power = battle.movePower(moveKey, attacker);
      const info = { key: moveKey, type: move.type, cat: move.cat, power, acc: battle.moveAcc(moveKey, attacker) };
      if (power <= 0) return { move: info, hits: [], damage: 0, crit: false, eff: 1, miss: false, nothing: true };

      if (missed.has(attacker)) missed.delete(attacker);
      else if (rng() * 100 > info.acc) {
        missed.add(attacker);
        return { move: info, hits: [], damage: 0, crit: false, eff: 1, miss: true, nothing: false };
      }

      const eff = clampEff(battle.typeMultiplier(move.type, typesOf(defender)));
      if (!eff) return { move: info, hits: [], damage: 0, crit: false, eff: 0, miss: false, nothing: false };

      const attackStat = statAfterStatus(attacker, move.cat === "phys" ? "atk" : "spa");
      const defenseStat = Math.max(1, statAfterStatus(defender, move.cat === "phys" ? "def" : "spd"));
      const stab = typesOf(attacker).includes(move.type) ? 1.5 : 1;
      const levelGap = (cfg.levelGap ?? 1.06) ** (attacker.level - defender.level);
      const effective = eff * nightMult(move.type, night);
      const powers = hitPowers(moveKey, rng);
      const hits = (powers || [power]).map((hitPower) => {
        const crit = rng() < (cfg.critChance ?? 1 / 24);
        const variation = 0.85 + 0.15 * rng();
        let amount = damage({
          level: attacker.level,
          power: hitPower,
          attack: attackStat,
          defense: defenseStat,
          stab,
          effectiveness: effective,
          levelGap,
          critical: crit ? (cfg.critMult ?? 1.5) : 1,
          variation,
        });
        if (enemyMultiplier !== 1) amount = Math.max(1, Math.round(amount * enemyMultiplier));
        return { d: amount, crit };
      });
      return {
        move: info,
        hits,
        damage: hits.reduce((sum, hit) => sum + hit.d, 0),
        crit: hits.some((hit) => hit.crit),
        eff,
        miss: false,
        nothing: false,
      };
    }

    // The client's An(): pick the highest *typeless* damage score (so neutral
    // 150 power beats a 2x super-effective 40 power move), then apply the type
    // chart afterwards. An adds a 5% jitter, but it only ever reorders moves
    // within that band, so the pick is the same with or without it; leaving it
    // out keeps the picker deterministic (no hidden Math.random in scoring).
    function animaPick(attacker, targets) {
      const source = attacker;
      const foes = targets.map((target) => ({
        def: Math.max(1, statAfterStatus(target, "def")),
        spd: Math.max(1, statAfterStatus(target, "spd")),
      }));
      let best = null;
      let bestScore = -1;
      for (const [unlock, key] of learnOf(source)) {
        if (unlock > source.level || (cfg.moveBlacklist || []).includes(key)) continue;
        const move = moves[key];
        const power = move ? battle.movePower(key, source) : 0;
        if (power <= 0) continue;
        const phys = move.cat === "phys";
        const attack = statAfterStatus(source, phys ? "atk" : "spa");
        let score = 0;
        for (const foe of foes) {
          score += (2 * source.level / 5 + 2) * power * attack / (phys ? foe.def : foe.spd) / 50 + 2;
        }
        if (score > bestScore) {
          bestScore = score;
          best = { key, type: move.type, cat: move.cat, power, acc: battle.moveAcc(key, source) };
        }
      }
      return best;
    }

    // Jt is HP-independent: the client keys the memo on uid|id|level|rank|foe
    // (no HP) and scores `maxHp / estimate`. `snap` mirrors the client's
    // `qa => qa.status ? {...qa, status:null} : qa` copy, with HP stripped so a
    // damaged ally cannot pick a different move than the client would.
    function scoreSnapshot(mon) {
      const copy = mon?.status ? { ...mon, status: null } : { ...mon };
      copy.hp = null;
      return copy;
    }

    // The client's tn() only applies TYPE_CHART effectiveness and never the
    // night multiplier; attack() still applies it on real hits. Jt swaps to
    // An() for the foe -> ally leg, but the ally -> foe leg uses tn().
    function survival(attacker, target, targetMaxHp, foeLeg = false) {
      attacker = scoreSnapshot(attacker);
      target = scoreSnapshot(target);
      const move = (foeLeg ? animaPick(attacker, [target]) : null) ||
        killMove(attacker, target, "enemy", false, decisionCache, false) ||
        bestScoredMove(attacker, target, false, false);
      if (!move) return 1000;
      const eff = clampEff(battle.typeMultiplier(move.type, typesOf(target)));
      if (!eff) return 1000;
      const attackStat = statAfterStatus(attacker, move.cat === "phys" ? "atk" : "spa");
      const defenseStat = Math.max(1, statAfterStatus(target, move.cat === "phys" ? "def" : "spd"));
      const stab = typesOf(attacker).includes(move.type) ? 1.5 : 1;
      const amount = damage({
        level: attacker.level,
        power: move.power,
        attack: attackStat,
        defense: defenseStat,
        stab,
        effectiveness: eff,
        levelGap: (cfg.levelGap ?? 1.06) ** (attacker.level - target.level),
        critical: 1,
        variation: 0.925,
      }) * (move.acc ?? 100) / 100;
      return amount > 0 ? Math.max(1, targetMaxHp / amount) : 1000;
    }

    // Mirrors the client's ys()/Jt/An scoring. Jt stores an HP-independent
    // log2(taken/dealt) under uid|id|level|rank|enemyUid|enemyId, ys averages
    // it across the foes on field and adds 0.1 when the ally is already in play.
    // The foe's move comes from An (typeless score, effectiveness applied
    // afterwards), and neither scoring path applies the Ditto type swap.
    function chooseActive(team, foes, night = false, stickyUid = null, activeCache = null, swap = false) {
      const clean = (mon) => mon?.status ? { ...mon, status: null } : mon;
      const enemies = (Array.isArray(foes) ? foes : [foes]).filter(Boolean).map(clean);
      const cache = activeCache || new Map();
      if (!enemies.length) return team[0] || null;
      const enemyKey = enemies.map((enemy) => `${enemy.uid ?? ""}|${enemy.id ?? ""}`).join(",");
      const scored = team.map((mon, index) => {
        const cleanMon = clean(mon);
        const hpKey = `${mon.uid}|${mon.id}|${mon.level}|${mon.rank || 0}|${enemyKey}`;
        let score = cache.get(hpKey);
        if (score === undefined) {
          // Jt = log2(ct/qc): ct = dt(ally, foe) * maxHp(ally) / dt(foe, ally),
          // qc = maxHp(foe). The maxHp(ally) factor scales `taken`, i.e. how
          // long the ally survives the foe, exactly as zt() scores it.
          const total = enemies.reduce((sum, enemy) => {
            const taken = survival(enemy, cleanMon, battle.maxHp(cleanMon), true);
            const dealt = survival(cleanMon, enemy, battle.maxHp(enemy), false);
            return sum + Math.log2(taken / dealt);
          }, 0);
          score = total / enemies.length;
          cache.set(hpKey, score);
        }
        return { mon, index, score: score + (stickyUid != null && mon.uid === stickyUid ? 0.1 : 0) };
      });
      scored.sort((left, right) => right.score - left.score || left.index - right.index);
      return scored[0]?.mon || null;
    }

    function makeState(mon) {
      const copy = { ...mon };
      return { mon: copy, hp: battle.maxHp(copy), status: null, sleep: 0, bit: 0, confused: 0 };
    }

    function shuffle(states, random) {
      for (let index = states.length - 1; index > 0; index--) {
        const pick = Math.floor(random() * (index + 1));
        [states[index], states[pick]] = [states[pick], states[index]];
      }
    }

    function makeEnemy(node, counter, random) {
      random(); // makeMon uid draw
      const mon = { uid: `e${counter}`, id: node.id, level: node.level, statMult: node.statMult || 1 };
      return { mon, hp: battle.maxHp(mon), status: null, sleep: 0, bit: 0, confused: 0, sr: Object.create(null) };
    }

    function speedOf(state) {
      const speed = battle.statsOf(state.mon).spe;
      return state.status === "paralysis" ? speed * 0.25 : speed;
    }

    function order(active, enemy, random) {
      const entries = [
        { side: "ally", spe: speedOf(active) },
        { side: "enemy", spe: speedOf(enemy) },
      ];
      entries.sort((left, right) => right.spe - left.spe || random() - 0.5);
      return entries.map((entry) => entry.side);
    }

    function simulateAdventure({ save, team, nodes, floorAt, camps, run, night = false, casinoUnlocked = false, rng, trace = null, captureMode = "none", captureTrace = null, captureTeam = false }) {
      const random = rng || awayDice(save, `under|${run}|fight`);
      const states = team.map(makeState);
      const maxFloor = floorAt.length ? floorAt[floorAt.length - 1] : 0;
      let nodeIndex = 0;
      let floors = 0;
      let guards = 0;
      let lost = null;
      let steps = 0;
      let enemyCounter = 0;
      let road = null;
      let lastActive = null;

      const captured = new Set(team.map((mon) => mon.id));

      const syncFloor = () => {
        const previous = floors;
        floors = nodeIndex < floorAt.length ? floorAt[nodeIndex] - 1 : maxFloor;
        if (trace && floors !== previous) {
          trace.push({
            floor: floors,
            hp: Object.fromEntries(states.map((state) => [
              state.mon.uid,
              Math.round(state.hp / Math.max(1, battle.maxHp(state.mon)) * 100) / 100,
            ])),
            active: lastActive,
          });
        }
      };
      const alive = () => states.filter((state) => state.hp > 0);

      while (nodeIndex < nodes.length) {
        const node = nodes[nodeIndex];
        if (node.type !== "heal") {
          shuffle(states, random);
          if (Array.isArray(road)) shuffle(road, random);
        }
        steps += 1;
        if (node.type === "heal") {
          for (const state of states) {
            state.hp = battle.maxHp(state.mon);
            state.status = null;
            state.sleep = 0;
            state.bit = 0;
            state.confused = 0;
          }
          road = states.map((state) => state.mon.uid);
          nodeIndex += 1;
          syncFloor();
          continue;
        }

        const enemy = makeEnemy(node, enemyCounter++, random);
        // Ts() builds a fresh battle with allies:[], so the first picker of a battle gets no sticky bonus.
        // Every mon was just healed or keeps its HP across battles, so the pick
        // scoring can be reused for the whole battle run.
        const moveCache = new Map();
        // The client's Jt memo is invalidated whenever the active battle
        // object changes (the tunnel replaces `_().battle` per battle), so a
        // (mon, foe) pair is rescored per battle, not reused across the run.
        const pickCache = new Map();
        const starting = chooseActive(alive().map((state) => state.mon), enemy.mon, night, null, pickCache);
        let active = states.find((state) => state.mon.uid === starting?.uid) || null;
        lastActive = active?.mon.uid || null;
        let queue = [];
        let won = false;
        let stalledFlee = false;
        let turn = 0;
        let calm = 0;
        const sr = Object.create(null);
        while (enemy.hp > 0 && alive().length) {
          steps += 1;
          if (!active || active.hp <= 0) {
            const next = chooseActive(alive().map((state) => state.mon), enemy.mon, night, null, pickCache);
            active = states.find((state) => state.mon.uid === next?.uid) || null;
            lastActive = active?.mon.uid || null;
            queue = [];
          }
          if (!active) break;
          if (!queue.length) {
            turn += 1;
            calm = 0;
            if (calm > (cfg.stallRounds ?? 8) || turn > (cfg.maxRounds ?? 200)) {
              const playerHp = states.reduce((sum, state) => sum + state.hp, 0);
              const playerMax = states.reduce((sum, state) => sum + battle.maxHp(state.mon), 0);
              stalledFlee = !(playerHp / Math.max(1, playerMax) > enemy.hp / Math.max(1, battle.maxHp(enemy.mon)));
              won = true;
              break;
            }
            queue = order(active, enemy, random);
          }
          const side = queue.shift();
          const attacker = side === "ally" ? active : enemy;
          const defender = side === "ally" ? enemy : active;
          const check = beforeAction(attacker, random);
          if (check.selfHit > 0) {
            attacker.hp = Math.max(0, attacker.hp - check.selfHit);
            calm = 0;
          }
          if (!check.skip) {
            random(); // An / U target draw before chooseMove
            const decision = chooseMove(attacker.mon, defender.mon, { side, rng: random, night, cache: moveCache });
            if (decision.kind === "status") {
              const move = moves[decision.moveKey];
              const raw = statusMoves[decision.moveKey];
              const status = raw?.[0];
              const chance = Math.min(move?.acc || raw?.[1] || 100, statusMeta.caps?.status ?? 75);
              const factor = statusResist(attacker, defender, status);
              if (status && canApplyStatus(defender.mon, status) && random() * 100 < chance * factor) {
                inflictStatus(defender, status, random);
                recordStatusResist(attacker, defender, status);
                calm = 0;
              }
            } else {
              const result = attack({
                attacker: attacker.mon,
                defender: defender.mon,
                moveKey: decision.moveKey,
                rng: random,
                // Tunnel wild/guard nodes use ENEMY_DAMAGE.wild (0.85).
                enemyMultiplier: enemyMultiplierFor(node),
                night,
              });
              if (result.damage) {
                defender.hp = Math.max(0, defender.hp - result.damage);
                calm = 0;
              }
              if (result.damage && defender.hp > 0) {
                if (defender.status === "freeze" && moves[decision.moveKey]?.type === "fire") {
                  defender.status = null;
                }
                const effect = statusEffect(decision.moveKey, random);
                if (effect) {
                  const factor = statusResist(attacker, defender, effect.status);
                  if (random() * 100 < effect.chance * factor && canApplyStatus(defender.mon, effect.status)) {
                    inflictStatus(defender, effect.status, random);
                    recordStatusResist(attacker, defender, effect.status);
                    calm = 0;
                  }
                }
              }
            }
          }
          if (attacker.hp > 0) {
            const tick = tickStatus(attacker);
            if (tick.damage) {
              attacker.hp = Math.max(0, attacker.hp - tick.damage);
              calm = 0;
            }
          }
          if (enemy.hp <= 0) {
            won = true;
            break;
          }
          if (active.hp <= 0) {
            active = null;
            queue = [];
          }
        }
        if (!won) {
          lost = node.type === "guard" ? "guard" : "wild";
          // The live tunnel derives `floors` from the plan's floorAt only after
          // advancing `dn.node`, and `guards` only after a guard battle is won.
          // A loss therefore stops at the node's floor minus one; the last
          // floorAt must not leak through as "cleared".
          if (Number.isFinite(node.floor)) {
            floors = Math.min(floors, Math.max(0, node.floor - 1));
          }
          break;
        }
        if (captureMode !== "none") {
          const owned = captureMode === "tracked" ? captured.has(enemy.mon.id)
            : save?.dex?.[enemy.mon.id] ||
              (Array.isArray(save?.dexIds) && save.dexIds.some((value) => Number(value) === enemy.mon.id));
          if (captureMode === "all" || !owned) {
            const rate = data.pokemon?.[enemy.mon.id]?.captureRate || 0;
            const prob = Math.min(cfg.captureMax ?? 0.6, rate * (cfg.captureBonus ?? 0.6) / 255);
            const qa = Math.pow(prob, 0.25);
            let shakes = 0;
            for (; shakes < 4 && random() < qa; shakes++) {}
            if (shakes === 4) {
              captured.add(enemy.mon.id);
              if (captureTeam && states.length < 6) {
                states.push(makeState({ uid: enemy.mon.uid, id: enemy.mon.id, level: enemy.mon.level }));
                if (Array.isArray(road) && road.length < 6 && !road.includes(enemy.mon.uid)) road.push(enemy.mon.uid);
              }
            }
            if (captureTrace) captureTrace.push({ floor: floors, id: enemy.mon.id, shakes, success: shakes === 4 });
          }
        }
        // The client only rolls coins on trainer wins, not on wild/guard battles in the tunnel.
        if (casinoUnlocked && !stalledFlee && node.type === "trainer") random();
        if (node.type === "guard") guards += 1;
        nodeIndex += 1;
        syncFloor();
      }

      return {
        floors,
        guards,
        camps: camps.filter((floor) => floor <= floors + 1),
        lost,
        steps,
        trace,
        captureTrace,
      };
    }

    return {
      awayDice,
      fixedRoll,
      damage,
      hitPowers,
      minPower,
      canApplyStatus,
      statusEffect,
      statusResistFactor,
      statusResist,
      recordStatusResist,
      inflictStatus,
      beforeAction,
      tickStatus,
      chooseMove,
      killMove,
      chooseActive,
      survival,
      effectiveAttacker,
      attack,
      simulateAdventure,
    };
  }

  return { create };
});
