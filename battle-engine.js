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

    return { awayDice, fixedRoll, damage, hitPowers, minPower };
  }

  return { create };
});
