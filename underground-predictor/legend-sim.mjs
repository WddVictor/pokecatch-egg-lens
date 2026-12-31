import { rankedBattleContext, rankedCandidates, rankedRuns, rankedSeedPrefix } from "./team-cache.mjs";

const STEP_LIMIT = 20_000;

function prepareZone({ Game, Adventure, CONFIG, LegendZones }, zone, tier, order) {
  const save = Game.S;
  save.team = [...order];
  save.eventTeams[`zone:${zone.id}`] = [...order];
  if (tier === 0) return;
  const adventure = Adventure.ensure();
  const badge = CONFIG.UNDERGROUND.OPEN_BADGE;
  if (!adventure.badges.includes(badge)) adventure.badges.push(badge);
  const record = (save.elite ??= {})[zone.id] ??= {};
  record.t = tier === 7 ? 0 : tier - 1;
  if (record.r) record.r.t = record.t;
  if (tier === 6 || tier === 7) delete record.cx;
  if (tier === 6 && zone.forms && record.cxf) {
    delete record.cxf[LegendZones.eliteFoe(zone)];
  }
  if (zone.mega) {
    if (tier === 7) {
      delete record.mc;
      if (record.got?.[1] === "capture") delete record.got[1];
    } else {
      record.mc = { caught: 1 };
    }
    (save.megaRaid ??= {}).ignoreLock = true;
    if (!Game.owns(zone.base)) {
      save.mons.push({ id: zone.base, uid: `legend-owned-${zone.base}`, level: 1 });
    }
  }
  for (const id of zone.forms ?? [zone.id]) {
    save.dex[id] ??= { caught: 1, n: 1 };
  }
  if (!zone.mega && !zone.forms && !Game.owns(zone.id)) {
    save.mons.push({ id: zone.id, uid: `legend-owned-${zone.id}`, level: 1 });
  }
  if (zone.forms && zone.cond?.kind === "item" && !Game.keyHeld(zone.cond.item)) {
    save.items[zone.cond.item] = zone.cond.need ?? 1;
  }
}

function enterZone({ Adventure, LegendZones }, zone, tier) {
  try {
    if (Adventure.startZone(zone.id, tier)) return;
    throw new Error(`returned false, state=${LegendZones.state(zone)}, eliteShown=${LegendZones.eliteShown(zone)}, `
      + `eliteOpen=${LegendZones.eliteOpen(zone)}, eliteCan=${LegendZones.eliteCan(zone.id, tier)}`);
  } catch (error) {
    throw new Error(`BLOCKED: Adventure.startZone(${zone.id}, ${tier}): ${error.message}`, { cause: error });
  }
}

function withMegaGate(game, entry, fn) {
  if (!entry.mega) return fn();
  const { MegaRaid } = game;
  if (!MegaRaid) throw new Error("游戏脚本缺少 MegaRaid");
  const { open, isBoss, gone } = MegaRaid;
  try {
    MegaRaid.open = () => true;
    MegaRaid.isBoss = () => true;
    if (typeof gone === "function") MegaRaid.gone = () => false;
    return fn();
  } finally {
    MegaRaid.open = open;
    MegaRaid.isBoss = isBoss;
    if (typeof gone === "function") MegaRaid.gone = gone;
  }
}

function fight(game, zone, tier, order, seed) {
  const { Game, Adventure } = game;
  const window = {};
  for (const key of ["when", "moon"]) {
    if (Object.hasOwn(zone, key)) window[key] = zone[key];
  }
  try {
    prepareZone(game, zone, tier, order);
    for (const key of Object.keys(window)) delete zone[key];
    return withMegaGate(game, zone, () => {
      enterZone(game, zone, tier);
      const party = Game.teamMons();
      if (!party.length || party.length !== order.length || party.some((mon, index) => mon.uid !== order[index])) {
        throw new Error(`BLOCKED: zone=${zone.id}, requested=${JSON.stringify(order)}, active=${JSON.stringify(Game.activeTeam())}`);
      }
      const maxHp = party.reduce((sum, mon) => sum + Game.maxHp(mon), 0);
      for (let step = 0; step < STEP_LIMIT; step++) {
        const battle = Game.S.adv.battle;
        const beforeFace = Game.S.adv.face;
        const events = Adventure.step();
        const outcome = events.find(event => event.type === "victory" || event.type === "defeat"
          || (event.type === "fled" && event.lost === true));
        if (outcome) {
          const face = Game.S.adv.face ?? beforeFace;
          const active = face ? party.map(mon => mon.uid === face.of ? Game.getMon(face.uid) ?? mon : mon) : party;
          const remaining = outcome.type === "fled" ? 0 : active.reduce((sum, mon) => sum
            + (outcome.type === "defeat" ? outcome.before[mon.uid] : Game.curHp(mon)), 0);
          const total = face ? active.reduce((sum, mon) => sum + Game.maxHp(mon), 0) : maxHp;
          return { win: outcome.type === "victory", hp: remaining / total, turns: battle.turn + 1 };
        }
        if (!Game.S.adv.zone || (battle && !Game.S.adv.battle)) {
          const { type, lost } = events.at(-1) ?? {};
          throw new Error(`BLOCKED: zone=${zone.id}, tier=${tier}, seed=${seed}, terminal=${JSON.stringify({ type, lost })}`);
        }
      }
      throw new Error(`BLOCKED: zone=${zone.id}, tier=${tier}, seed=${seed} exceeded ${STEP_LIMIT} Adventure.step calls`);
    });
  } finally {
    Object.assign(zone, window);
  }
}

function validateLegendZone(game, { zone, tier, teams }) {
  const { LegendZones, CONFIG } = game;
  const entry = LegendZones.get(zone);
  if (!entry) throw new Error(`BLOCKED: LegendZones.get(${zone}) returned undefined`);
  const maxTier = entry.mega ? 7 : CONFIG.ELITE.CHROMA?.ON ? 6 : 5;
  const minTier = entry.mega || entry.wb || entry.mch || entry.roam ? 1 : 0;
  if (!Number.isInteger(tier) || tier < minTier || tier > maxTier) {
    throw new Error(`tier 必须是 ${minTier}–${maxTier} 之间的整数`);
  }
  if (!Array.isArray(teams)) throw new Error("teams 必须是数组");
  return { zone, tier, teams, entry };
}

export function validateLegendRequest(request) {
  const { zones, save, asOf, seeds } = request;
  if (!save || typeof save !== "object" || Array.isArray(save)) throw new Error("save 必须是存档对象");
  if (!Number.isFinite(asOf) || !Number.isFinite(new Date(asOf).getTime())) throw new Error("asOf 必须是有效的时间戳");
  if (!Number.isSafeInteger(seeds) || seeds < 1) throw new Error("seeds 必须是正整数");
  if (!Array.isArray(zones)) throw new Error("zones 必须是数组");
}

function clientTeams(game, boss, roster, count) {
  const { Adventure, Game } = game;
  const bySpecies = new Map();
  for (const mon of roster) {
    const key = Game.speciesOf?.(mon) ?? Game.beingOf?.(mon) ?? mon.id;
    const parts = Adventure.counterParts(mon, boss);
    if (!Number.isFinite(parts?.value)) continue;
    const entry = {
      ...mon,
      ...parts,
      legend: !!(Game.DEX[mon.id]?.legendary || Game.DEX[mon.id]?.mythical),
    };
    const previous = bySpecies.get(key);
    if (!previous || entry.value > previous.value) bySpecies.set(key, entry);
  }
  const pool = [...bySpecies.values()];
  const teams = [];
  for (let step = 0; step < count && pool.length; step++) {
    const raw = Adventure.counterTeam(pool, 6, 1);
    const order = raw.length ? Game.eliteTeam(raw) : [];
    if (order.length) {
      const team = order.map((uid) => Game.getMon(uid)).filter(Boolean);
      if (team.length === order.length && !teams.some((row) => row.order.join() === order.join())) {
        teams.push({ team, order, source: "client" });
      }
    }
    const selected = order.map((uid) => pool.find((mon) => mon.uid === uid)).filter(Boolean);
    const drop = selected.sort((left, right) => left.value - right.value)[0];
    if (!drop) break;
    pool.splice(pool.indexOf(drop), 1);
  }
  return teams;
}

function legendBattlePlan(game, validated) {
  const { LegendZones } = game;
  const effectiveTier = validated.tier === 7 ? 1 : Math.min(validated.tier, 5);
  const nativeRank = Boolean(validated.entry.mega || validated.tier === 6);
  const boss = {
    id: validated.tier === 0 ? LegendZones.foe(validated.entry) : LegendZones.eliteFoe?.(validated.entry),
    level: validated.tier === 0 ? validated.entry.level : 100, boss: true,
    ...(nativeRank ? { rank: effectiveTier } : {}), elite: effectiveTier,
  };
  return {
    battle: {
      zone: validated.zone,
      tier: validated.tier,
      entry: validated.entry,
      boss,
      opponent: ["legend", validated.zone, validated.tier, boss.id],
    },
    nativeRank,
  };
}

export function legendBattleEntry(loaded, { zone, tier }) {
  return legendBattlePlan(loaded.game, validateLegendZone(loaded.game, { zone, tier, teams: [] })).battle;
}

export function prepareLegendEntry(loaded, request, zoneSpec, deferCandidates) {
  const { game } = loaded;
  const validated = validateLegendZone(game, zoneSpec);
  const { battle, nativeRank } = legendBattlePlan(game, validated);
  const { boss } = battle;
  const generate = zoneSpec.generate ?? request.generate;
  const candidates = Math.max(1, Math.min(6, Math.trunc(Number(zoneSpec.candidates ?? request.candidates) || 1)));
  if (!validated.teams.length && generate === "client") {
    const eligible = game.Game.S.mons.filter(mon => typeof mon?.uid === "string" && mon.uid &&
      Number(mon.level) === 100 && !game.Game.can?.(mon, "zone", zoneSpec.zone))
      .sort((left, right) => left.uid.localeCompare(right.uid));
    const candidateKey = nativeRank ? [...battle.opponent, "counter-rank-v1"] : battle.opponent;
    validated.teams = rankedCandidates(loaded, candidateKey, candidates, eligible,
      (roster, count) => clientTeams(game, boss, roster, count), deferCandidates);
  }
  return { ...battle, teams: validated.teams };
}

export function simulateLegendRuns(loaded, entry, order, indices, context, prefix) {
  if (!indices.length) return [];
  prefix ??= rankedSeedPrefix("legend", entry.zone, entry.tier, order);
  return rankedRuns(loaded, entry.opponent, context, order, Array.from(indices, index => prefix + index),
    seed => fight(loaded.game, entry.entry, entry.tier, order, seed));
}

export function legendTeamResult({ team, order, source }, runs, seeds) {
  return {
    team,
    order,
    ...(source ? { source } : {}),
    seeds,
    wins: runs.filter(run => run.win).length,
    worstHp: Math.min(...runs.map(run => run.hp)),
    avgHp: runs.reduce((sum, run) => sum + run.hp, 0) / seeds,
    runs,
  };
}

function simulateLegendZone(engine, { zone, tier, teams, entry, opponent }, context, seeds, onTeam) {
  const indices = Array.from({ length: seeds }, (_, index) => index);
  return teams.map((teamSpec, index) => {
    const runs = simulateLegendRuns(engine, { zone, tier, entry, opponent }, teamSpec.order, indices, context);
    const result = legendTeamResult(teamSpec, runs, seeds);
    onTeam(result, index);
    return result;
  });
}

export async function simulateLegendBatch(engine, request, onProgress) {
  validateLegendRequest(request);
  const { seeds } = request;
  const loaded = typeof engine.load === "function" ? await engine.load(request) : engine;
  loaded.assertSnapshot(request);
  const entries = request.zones.map(zone => prepareLegendEntry(loaded, request, zone));
  const total = entries.reduce((sum, { teams }) => sum + teams.length, 0);
  loaded.game.Game.stopSaving();
  const context = loaded.teamCache ? rankedBattleContext(loaded.game, request) : null;
  const results = {};
  let done = 0;
  for (const entry of entries) {
    const { zone, tier, teams } = entry;
    results[zone] = simulateLegendZone(loaded, entry, context, seeds, (result, teamIndex) => {
      done += 1;
      onProgress?.({ stage: "legend", zone, tier, teamIndex, teamTotal: teams.length, done, total, result });
    });
  }
  return { results };
}

export async function simulateLegend(engine, request, onProgress) {
  const { zone, tier, teams } = request;
  const batch = await simulateLegendBatch(engine, { ...request, zones: [{ zone, tier, teams }] }, event => {
    onProgress?.({ stage: event.stage, zone, tier, completed: event.done, total: event.total, result: event.result });
  });
  return { results: batch.results[zone] };
}
