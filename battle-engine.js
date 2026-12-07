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

    function makeState(mon) {
      return { mon, hp: battle.maxHp(mon), status: null, sleep: 0, bit: 0, confused: 0 };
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
      return { mon, hp: battle.maxHp(mon), status: null, sleep: 0, bit: 0, confused: 0 };
    }

    function order(active, enemy, random) {
      const allySpeed = battle.statsOf(active.mon).spe;
      const enemySpeed = battle.statsOf(enemy.mon).spe;
      if (allySpeed === enemySpeed) return random() < 0.5 ? ["ally", "enemy"] : ["enemy", "ally"];
      return allySpeed > enemySpeed ? ["ally", "enemy"] : ["enemy", "ally"];
    }

    function simpleAttack(attacker, defender, random, enemySide) {
      const move = battle.bestMoveAgainst(attacker.mon, typesOf(defender.mon));
      if (random() * 100 > (move.acc ?? 100)) return 0;
      const own = battle.statsOf(attacker.mon);
      const foe = battle.statsOf(defender.mon);
      const effectiveness = Math.min(cfg.typeEffMax ?? 4, Math.max(cfg.typeEffMin ?? 0,
        battle.typeMultiplier(move.type, typesOf(defender.mon))));
      if (!effectiveness) return 0;
      const attack = move.cat === "phys" ? own.atk : own.spa;
      const defense = move.cat === "phys" ? foe.def : foe.spd;
      const stab = typesOf(attacker.mon).includes(move.type) ? 1.5 : 1;
      const critical = random() < (cfg.critChance ?? 1 / 24) ? (cfg.critMult ?? 1.5) : 1;
      const variation = 0.85 + 0.15 * random();
      let amount = damage({
        level: attacker.mon.level,
        power: move.power,
        attack,
        defense,
        stab,
        effectiveness,
        levelGap: (cfg.levelGap ?? 1.06) ** (attacker.mon.level - defender.mon.level),
        critical,
        variation,
      });
      if (enemySide) amount = Math.max(1, Math.round(amount * (cfg.enemyDamage?.trainer ?? 1)));
      defender.hp = Math.max(0, defender.hp - amount);
      return amount;
    }

    function simulateAdventure({ save, team, nodes, floorAt, camps, run, night = false, casinoUnlocked = false, rng }) {
      const random = rng || awayDice(save, `under|${run}|fight`);
      const states = team.map(makeState);
      const maxFloor = floorAt.length ? floorAt[floorAt.length - 1] : 0;
      let nodeIndex = 0;
      let floors = 0;
      let guards = 0;
      let lost = null;
      let steps = 0;
      let enemyCounter = 0;

      const syncFloor = () => {
        floors = nodeIndex < floorAt.length ? floorAt[nodeIndex] - 1 : maxFloor;
      };

      while (nodeIndex < nodes.length) {
        shuffle(states, random);
        const node = nodes[nodeIndex];
        steps += 1;
        if (node.type === "heal") {
          for (const state of states) {
            state.hp = battle.maxHp(state.mon);
            state.status = null;
            state.sleep = 0;
            state.bit = 0;
            state.confused = 0;
          }
          nodeIndex += 1;
          syncFloor();
          continue;
        }

        const enemy = makeEnemy(node, enemyCounter++, random);
        let active = states.find((state) => state.hp > 0) || null;
        let queue = [];
        let won = false;
        let rounds = 0;
        while (enemy.hp > 0 && states.some((state) => state.hp > 0) && rounds++ < (cfg.maxRounds ?? 200)) {
          steps += 1;
          if (!active || active.hp <= 0) {
            active = states.find((state) => state.hp > 0) || null;
            queue = [];
          }
          if (!active) break;
          if (!queue.length) queue = order(active, enemy, random);
          const side = queue.shift();
          if (side === "ally") simpleAttack(active, enemy, random, false);
          else simpleAttack(enemy, active, random, true);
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
          break;
        }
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
      };
    }

    return { awayDice, fixedRoll, damage, hitPowers, minPower, simulateAdventure };
  }

  return { create };
});
