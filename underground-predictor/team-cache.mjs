import { createHash } from "node:crypto";
import signatures from "../save-signature.js";

const { mon } = signatures.create();
const fingerprint = value => createHash("sha256").update(JSON.stringify(value, signatures.sortKeys)).digest("hex");

export function createTeamCache({ candidates = [], battles = [] } = {}, persist = () => {}) {
  const candidateOrders = new Map(candidates);
  const battleResults = new Map(battles);
  const stats = { candidatesReused: 0, candidatesComputed: 0, battlesReused: 0, battlesSimulated: 0 };
  function remember(entries, kind, key, value) {
    entries.set(key, value);
    persist(kind, [[key, value]]);
    return value;
  }
  function readBattle(key) {
    if (!battleResults.has(key)) return undefined;
    stats.battlesReused++;
    return battleResults.get(key);
  }
  function storeBattle(key, value) {
    stats.battlesSimulated++;
    battleResults.set(key, value);
  }
  return {
    stats,
    select(inputs, selectOrders, defer) {
      const key = fingerprint(["candidate-v1", inputs]);
      if (candidateOrders.has(key)) {
        stats.candidatesReused++;
        return candidateOrders.get(key);
      }
      const save = orders => {
        stats.candidatesComputed++;
        return remember(candidateOrders, "candidates", key, orders);
      };
      if (defer) return defer(save);
      return save(selectOrders());
    },
    readBattle,
    recordBattle(key, value) {
      storeBattle(key, value);
      persist("battles", [[key, value]]);
    },
    run(keyForSeed, seeds, simulate) {
      const fresh = [];
      try {
        return seeds.map(seed => {
          const key = keyForSeed(seed);
          const cached = readBattle(key);
          if (cached !== undefined) return cached;
          const value = simulate(seed);
          storeBattle(key, value);
          fresh.push([key, value]);
          return value;
        });
      } finally {
        for (let index = 0; index < fresh.length; index += 60) persist("battles", fresh.slice(index, index + 60));
      }
    },
  };
}

export function candidateRosterKey(game, roster) {
  const { Game } = game;
  return [...signatures.rankedCaps(Game.S.adv),
    roster.map(member => [mon(member), Game.shinyStat?.(member)]),
    ...(roster.some(member => Game.isArceus?.(member.id)) ? [signatures.arceusRoster(Game.S)] : [])];
}

export function rankedCandidates(engine, opponent, count, eligible, select, defer) {
  const { game, teamCache, hash } = engine;
  const { Game } = game;
  if (!teamCache || !hash) return select(eligible, count);
  const orders = teamCache.select([hash, opponent, count, candidateRosterKey(game, eligible)],
    () => select(eligible, count).map(({ order }) => order), defer);
  return orders?.map(order => ({ order, team: order.map(uid => Game.getMon(uid)), source: "client" }));
}

export function rankedBattleContext(game, { asOf, timeZone }) {
  const { trainer, travel, adv, link, buffs } = game.Game.S;
  const phase = game.DAYTIME?.phase?.()?.key;
  const night = phase ? phase === "night" : signatures.rankedNight(asOf);
  // Weather changes are tolerated when reusing trials. The client also applies a separate night damage modifier.
  return [timeZone ?? process.env.TZ, night,
    ...signatures.rankedTrainer(trainer), travel?.to, adv?.unlocked, adv?.badges,
    link && [link.from, link.to, link.side, link.done, link.cleared],
    signatures.activeBuffs(buffs, asOf)];
}

export function rankedSeedPrefix(mode, key, tier, order) {
  return `${mode}|${key}|${tier}|${order.join()}|`;
}

export function rankedBattleKeys(engine, opponent, context, order) {
  const { game: { Game }, teamCache, hash } = engine;
  if (!teamCache || !hash) return null;
  const allies = order.map(uid => Game.getMon?.(uid));
  if (allies.some(member => !member || Number(member.level) !== 100)) return null;
  const team = allies.map(member => [mon(member), Game.shinyStat?.(member)]);
  const arceus = allies.some(member => Game.isArceus?.(member.id)) ? [signatures.arceusRoster(Game.S)] : [];
  const batch = fingerprint(["battle-v2", [hash, opponent, context, team, ...arceus]]);
  return seed => fingerprint([batch, seed]);
}

export function rankedRuns(engine, opponent, context, order, seeds, fight) {
  const simulate = seed => engine.runLegendTrial(seed, () => fight(seed));
  const keyForSeed = rankedBattleKeys(engine, opponent, context, order);
  return keyForSeed ? engine.teamCache.run(keyForSeed, seeds, simulate) : seeds.map(simulate);
}
