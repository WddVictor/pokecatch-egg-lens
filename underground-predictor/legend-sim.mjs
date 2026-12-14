import { rankedBattleContext, rankedCandidates, rankedRuns } from "./team-cache.mjs";

const STEP_LIMIT = 20_000;

function prepareZone({ Game, Adventure, CONFIG }, zone, tier, order) {
  const save = Game.S;
  const adventure = Adventure.ensure();
  const badge = CONFIG.UNDERGROUND.OPEN_BADGE;
  if (!adventure.badges.includes(badge)) adventure.badges.push(badge);
  const record = (save.elite ??= {})[zone.id] ??= {};
  record.t = tier - 1;
  if (record.r) record.r.t = record.t;
  for (const id of zone.forms ?? [zone.id]) {
    save.dex[id] ??= { caught: 1, n: 1 };
  }
  if (!zone.forms && !Game.owns(zone.id)) {
    save.mons.push({ id: zone.id, uid: `legend-owned-${zone.id}`, level: 1 });
  }
  if (zone.forms && zone.cond?.kind === "item" && !Game.keyHeld(zone.cond.item)) {
    save.items[zone.cond.item] = zone.cond.need ?? 1;
  }
  save.team = [...order];
  save.eventTeams[`zone:${zone.id}`] = [...order];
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

function fight(game, zone, tier, order, seed) {
  const { Game, Adventure } = game;
  const window = {};
  for (const key of ["when", "moon"]) {
    if (Object.hasOwn(zone, key)) window[key] = zone[key];
  }
  try {
    prepareZone(game, zone, tier, order);
    for (const key of Object.keys(window)) delete zone[key];
    enterZone(game, zone, tier);
    const party = Game.teamMons();
    if (!party.length || party.length !== order.length || party.some((mon, index) => mon.uid !== order[index])) {
      throw new Error(`BLOCKED: zone=${zone.id}, requested=${JSON.stringify(order)}, active=${JSON.stringify(Game.activeTeam())}`);
    }
    const maxHp = party.reduce((sum, mon) => sum + Game.maxHp(mon), 0);
    for (let step = 0; step < STEP_LIMIT; step++) {
      const battle = Game.S.adv.battle;
      const events = Adventure.step();
      const outcome = events.find(event => event.type === "victory" || event.type === "defeat"
        || (event.type === "fled" && event.lost === true));
      if (outcome) {
        const remaining = party.reduce((sum, mon) => sum
          + (outcome.type === "defeat" ? outcome.before[mon.uid] : Game.curHp(mon)), 0);
        return { win: outcome.type === "victory", hp: remaining / maxHp, turns: battle.turn + 1 };
      }
      if (!Game.S.adv.zone || (battle && !Game.S.adv.battle)) {
        const { type, lost } = events.at(-1) ?? {};
        throw new Error(`BLOCKED: zone=${zone.id}, tier=${tier}, seed=${seed}, terminal=${JSON.stringify({ type, lost })}`);
      }
    }
    throw new Error(`BLOCKED: zone=${zone.id}, tier=${tier}, seed=${seed} exceeded ${STEP_LIMIT} Adventure.step calls`);
  } finally {
    Object.assign(zone, window);
  }
}

function validateLegendZone(game, { zone, tier, teams }) {
  const { LegendZones, CONFIG } = game;
  if (!CONFIG.ELITE.TIERS.includes(tier)) throw new Error(`tier 必须是 ${CONFIG.ELITE.TIERS.join("、")} 之一`);
  const entry = LegendZones.get(zone);
  if (!entry) throw new Error(`BLOCKED: LegendZones.get(${zone}) returned undefined`);
  if (!Array.isArray(teams)) throw new Error("teams 必须是数组");
  return { zone, tier, teams, entry };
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

function simulateLegendZone(engine, { zone, tier, teams, entry, opponent }, context, seeds, onTeam) {
  return teams.map(({ team, order, source }, index) => {
    const runs = rankedRuns(engine, opponent, context, order, seeds,
      seed => `legend|${zone}|${tier}|${order.join()}|${seed}`,
      seed => fight(engine.game, entry, tier, order, seed));
    const result = {
      team, order, ...(source ? { source } : {}), seeds, wins: runs.filter(run => run.win).length,
      worstHp: Math.min(...runs.map(run => run.hp)),
      avgHp: runs.reduce((sum, run) => sum + run.hp, 0) / seeds, runs,
    };
    onTeam(result, index);
    return result;
  });
}

export async function simulateLegendBatch(engine, request, onProgress) {
  const { zones, save, asOf, seeds } = request;
  if (!save || typeof save !== "object" || Array.isArray(save)) throw new Error("save 必须是存档对象");
  if (!Number.isFinite(asOf) || !Number.isFinite(new Date(asOf).getTime())) throw new Error("asOf 必须是有效的时间戳");
  if (!Number.isSafeInteger(seeds) || seeds < 1) throw new Error("seeds 必须是正整数");
  if (!Array.isArray(zones)) throw new Error("zones 必须是数组");
  const loaded = typeof engine.load === "function" ? await engine.load(request) : engine;
  loaded.assertSnapshot(request);
  const { Game, LegendZones } = loaded.game;
  const entries = zones.map((zone) => {
    const entry = validateLegendZone(loaded.game, zone);
    const generate = zone.generate ?? request.generate;
    const candidates = Math.max(1, Math.min(6, Math.trunc(Number(zone.candidates ?? request.candidates) || 1)));
    const boss = { id: LegendZones.eliteFoe?.(entry.entry), level: 100, boss: true, elite: zone.tier };
    entry.opponent = ["legend", zone.zone, zone.tier, boss.id];
    if (!entry.teams.length && generate === "client") {
      const eligible = Game.S.mons.filter(mon => typeof mon?.uid === "string" && mon.uid &&
        Number(mon.level) === 100 && !Game.can?.(mon, "zone", zone.zone))
        .sort((left, right) => left.uid.localeCompare(right.uid));
      entry.teams = rankedCandidates(loaded, entry.opponent, candidates, eligible,
        (roster, count) => clientTeams(loaded.game, boss, roster, count));
    }
    return entry;
  });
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
