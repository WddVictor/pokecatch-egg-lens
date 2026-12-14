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
  return {
    stats,
    select(inputs, selectOrders) {
      const key = fingerprint(["candidate-v1", inputs]);
      if (candidateOrders.has(key)) {
        stats.candidatesReused++;
        return candidateOrders.get(key);
      }
      stats.candidatesComputed++;
      return remember(candidateOrders, "candidates", key, selectOrders());
    },
    run(inputs, seeds, simulate) {
      const batch = fingerprint(["battle-v1", inputs]);
      const fresh = [];
      try {
        return seeds.map(seed => {
          const key = fingerprint([batch, seed]);
          if (battleResults.has(key)) {
            stats.battlesReused++;
            return battleResults.get(key);
          }
          const value = simulate(seed);
          stats.battlesSimulated++;
          battleResults.set(key, value);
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
  const { zone, league, event } = Game.S.adv || {};
  return [zone?.level, zone?.elite, Boolean(zone && !zone.mch), league?.tier, event?.level,
    roster.map(member => [mon(member), Game.shinyStat?.(member)])];
}

export function rankedCandidates(engine, opponent, count, eligible, select) {
  const { game, teamCache, hash } = engine;
  const { Game } = game;
  if (!teamCache || !hash) return select(eligible, count);
  const orders = teamCache.select([hash, opponent, count, candidateRosterKey(game, eligible)],
    () => select(eligible, count).map(({ order }) => order));
  return orders.map(order => ({ order, team: order.map(uid => Game.getMon(uid)), source: "client" }));
}

export function rankedBattleContext(game, { mode, asOf, timeZone }) {
  const { Game, CONFIG } = game;
  const { trainer, roam, travel, adv, link, buffs } = Game.S;
  const expired = Object.entries(roam?.at || {}).filter(([, entry]) => entry?.until != null && entry.until <= asOf)
    .map(([id]) => id).sort();
  return [Math.floor(asOf / CONFIG.WEATHER.SLOT_MS), timeZone ?? process.env.TZ,
    game.DAYTIME?.phase?.()?.key,
    trainer?.id, trainer?.since, roam, expired, travel?.to,
    adv?.chapter, adv?.unlocked, adv?.badges,
    mode === "legend" && (adv?.league?.back ?? adv?.zone?.back ?? adv?.event?.back ?? adv?.chapter),
    link && [link.from, link.to, link.side, link.done, link.cleared],
    signatures.activeBuffs(buffs, asOf)];
}

export function rankedRuns(engine, opponent, context, order, seeds, seedOf, fight) {
  const { game: { Game }, runLegendTrial, teamCache, hash } = engine;
  const simulate = seed => runLegendTrial(seed, () => fight(seed));
  const seedKeys = Array.from({ length: seeds }, (_, index) => seedOf(index));
  const allies = order.map(uid => Game.getMon?.(uid));
  if (!teamCache || !hash || allies.some(member => !member || Number(member.level) !== 100)) return seedKeys.map(simulate);
  const team = allies.map(member => [mon(member), Game.shinyStat?.(member)]);
  return teamCache.run([hash, opponent, context, team], seedKeys, simulate);
}
