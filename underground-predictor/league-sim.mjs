import data from "../battle-data.js";
import { rankedBattleContext, rankedCandidates, rankedRuns, rankedSeedPrefix } from "./team-cache.mjs";

const STEP_LIMIT = 20_000;
const CHAMPION_WEIGHT = 2;

function prepareLeague({ Game, Adventure, CONFIG }, region, tier, order) {
  const save = Game.S;
  const adventure = Adventure.ensure();
  const entry = data.league.regions[region];
  for (const badge of [CONFIG.UNDERGROUND.OPEN_BADGE, entry.championBadge]) {
    if (!adventure.badges.includes(badge)) adventure.badges.push(badge);
  }
  adventure.unlocked = Math.max(adventure.unlocked ?? 0, entry.lastChapter + 1);
  ((save.eliteLeague ??= {})[region] ??= {}).t = tier - 1;
  save.team = [...order];
  save.road = [...order];
  (save.eventTeams ??= {})[`league:${region}`] = [...order];
}

function enterLeague({ Adventure, LegendZones }, region, tier) {
  try {
    if (Adventure.startLeague(region, tier)) return;
    throw new Error(`returned false, leagueOpen=${LegendZones.leagueOpen(region)}, leagueCan=${LegendZones.leagueCan(region, tier)}`);
  } catch (error) {
    throw new Error(`BLOCKED: Adventure.startLeague(${region}, ${tier}): ${error.message}`, { cause: error });
  }
}

function fightLeague(game, region, tier, order, seed) {
  const { Game, Adventure, LegendZones } = game;
  prepareLeague(game, region, tier, order);
  enterLeague(game, region, tier);
  const party = Game.teamMons();
  if (!party.length || party.length !== order.length || party.some((mon, index) => mon.uid !== order[index])) {
    throw new Error(`BLOCKED: region=${region}, requested=${JSON.stringify(order)}, active=${JSON.stringify(Game.activeTeam())}`);
  }
  const members = LegendZones.leagueMembers(region);
  const maxHp = party.reduce((sum, mon) => sum + Game.maxHp(mon), 0);
  const hp = [];
  let battlesWon = 0;
  let turns = 0;
  for (let step = 0; step < STEP_LIMIT; step++) {
    const battle = Game.S.adv.battle;
    const beforeFace = Game.S.adv.face;
    const events = Adventure.step();
    for (const event of events) {
      if (event.type === "victory" || event.type === "defeat") {
        const face = Game.S.adv.face ?? beforeFace;
        const active = face ? party.map(mon => mon.uid === face.of ? Game.getMon(face.uid) ?? mon : mon) : party;
        const total = face ? active.reduce((sum, mon) => sum + Game.maxHp(mon), 0) : maxHp;
        hp.push(active.reduce((sum, mon) => sum
          + (event.type === "defeat" ? event.before[mon.uid] : Game.curHp(mon)), 0) / total);
        turns += battle.turn;
        if (event.type === "victory") battlesWon += 1;
      }
      if (event.type === "leagueEliteDone" || event.type === "defeat") {
        const cleared = event.type === "leagueEliteDone";
        return {
          cleared, battlesWon, furthest: cleared ? members.length : Math.min(battlesWon + 1, members.length),
          worstHp: Math.min(...hp), avgHp: hp.reduce((sum, value) => sum + value, 0) / hp.length, turns,
        };
      }
    }
    if (!Game.S.adv.league) {
      throw new Error(`BLOCKED: region=${region}, tier=${tier}, seed=${seed}, terminal=${events.at(-1)?.type}`);
    }
  }
  throw new Error(`BLOCKED: region=${region}, tier=${tier}, seed=${seed} exceeded ${STEP_LIMIT} Adventure.step calls`);
}

export function leagueCounterScore(game, entry) {
  const { Adventure } = game;
  const members = entry.entry.members;
  const weight = members.reduce((sum, member) => sum + (member.champion ? CHAMPION_WEIGHT : 1), 0);
  return mon => members.reduce((sum, member) => sum
    + member.team.reduce((total, id) => total + Adventure.counterParts(mon, { id, level: 100, boss: false }).value, 0)
      / member.team.length * (member.champion ? CHAMPION_WEIGHT : 1), 0) / weight;
}

function leagueTeams(game, entry, roster, count) {
  const { Adventure, Game } = game;
  const score = leagueCounterScore(game, entry);
  const bySpecies = new Map();
  for (const mon of roster) {
    const value = score(mon);
    if (!Number.isFinite(value)) continue;
    const key = Game.speciesOf?.(mon) ?? Game.beingOf?.(mon) ?? mon.id;
    const candidate = {
      ...mon, value, dot: 0, para: 0,
      legend: !!(Game.DEX[mon.id].legendary || Game.DEX[mon.id].mythical),
    };
    const previous = bySpecies.get(key);
    if (!previous || value > previous.value) bySpecies.set(key, candidate);
  }
  const pool = [...bySpecies.values()];
  const teams = [];
  for (let index = 0; index < count && pool.length; index++) {
    const raw = Adventure.counterTeam(pool, 6, 1);
    const order = raw.length ? Game.eliteTeam(raw) : [];
    if (order.length) {
      const team = order.map(uid => Game.getMon(uid)).filter(Boolean);
      if (team.length === order.length && !teams.some(row => row.order.join() === order.join())) {
        teams.push({ team, order, source: "client" });
      }
    }
    const selected = order.map(uid => pool.find(mon => mon.uid === uid)).filter(Boolean);
    const drop = selected.sort((left, right) => left.value - right.value)[0];
    if (!drop) break;
    pool.splice(pool.indexOf(drop), 1);
  }
  return teams;
}

export function validateLeagueRequest(request) {
  const { regions, save, asOf, seeds } = request;
  if (!save || typeof save !== "object" || Array.isArray(save)) throw new Error("save 必须是存档对象");
  if (!Number.isFinite(asOf) || !Number.isFinite(new Date(asOf).getTime())) throw new Error("asOf 必须是有效的时间戳");
  if (!Number.isSafeInteger(seeds) || seeds < 1) throw new Error("seeds 必须是正整数");
  if (!Array.isArray(regions)) throw new Error("regions 必须是数组");
}

export function leagueBattleEntry(loaded, { region, tier }) {
  const entry = data.league.regions[region];
  if (!entry?.members?.length) throw new Error(`BLOCKED: region=${region} 没有联盟成员`);
  if (!loaded.game.CONFIG.ELITE.TIERS.includes(tier)) throw new Error("tier 必须是有效的精英阶级");
  return {
    region,
    tier,
    entry,
    opponent: ["league", region, tier, entry.members],
    memberCount: loaded.game.LegendZones?.leagueMembers?.(region)?.length ?? entry.members.length,
  };
}

export function prepareLeagueEntry(loaded, request, group, deferCandidates) {
  const { region, tier, teams } = group;
  const battle = leagueBattleEntry(loaded, { region, tier });
  if (!Array.isArray(teams)) throw new Error("teams 必须是数组");
  const result = { ...battle, teams };
  const candidates = Math.max(1, Math.min(3, Math.trunc(Number(group.candidates ?? request.candidates) || 1)));
  if (!teams.length && (group.generate ?? request.generate) === "client") {
    const { Game } = loaded.game;
    const eligible = Game.S.mons.filter(mon => typeof mon?.uid === "string" && mon.uid && Game.DEX[mon.id] &&
      Number(mon.level) === 100 && !Game.can(mon, "region", region))
      .sort((left, right) => left.uid.localeCompare(right.uid));
    result.teams = rankedCandidates(loaded, result.opponent, candidates, eligible,
      (roster, count) => leagueTeams(loaded.game, result, roster, count), deferCandidates);
  }
  return result;
}

export function simulateLeagueRuns(loaded, entry, order, indices, context, prefix) {
  if (!indices.length) return [];
  prefix ??= rankedSeedPrefix("league", entry.region, entry.tier, order);
  return rankedRuns(loaded, entry.opponent, context, order, Array.from(indices, index => prefix + index),
    seed => fightLeague(loaded.game, entry.region, entry.tier, order, seed));
}

export function leagueTeamResult(entry, { team, order, source = "league" }, runs, seeds) {
  const failures = new Map();
  for (const run of runs.filter(run => !run.cleared)) {
    failures.set(run.furthest, (failures.get(run.furthest) ?? 0) + 1);
  }
  const mostCommonFurthest = [...failures].sort((left, right) => right[1] - left[1] || left[0] - right[0])[0]?.[0]
    ?? entry.memberCount;
  return {
    team,
    order,
    source,
    seeds,
    clears: runs.filter(run => run.cleared).length,
    worstHp: Math.min(...runs.map(run => run.worstHp)),
    avgHp: runs.reduce((sum, run) => sum + run.avgHp, 0) / seeds,
    mostCommonFurthest,
    runs,
  };
}

export function sortLeagueResults(results) {
  const turns = row => (row.runs || []).reduce((sum, run) => sum + run.turns, 0);
  return [...results].sort((left, right) => right.clears - left.clears || right.worstHp - left.worstHp
    || right.avgHp - left.avgHp || turns(left) - turns(right));
}

function simulateLeagueRegion(engine, entry, context, seeds, onTeam) {
  const { region, tier, teams, opponent } = entry;
  const indices = Array.from({ length: seeds }, (_, index) => index);
  const results = teams.map((teamSpec, index) => {
    const runs = simulateLeagueRuns(engine, { region, tier, entry, opponent }, teamSpec.order, indices, context);
    const result = leagueTeamResult(entry, teamSpec, runs, seeds);
    onTeam(result, index);
    return result;
  });
  return sortLeagueResults(results);
}

export async function simulateLeagueBatch(engine, request, onProgress) {
  validateLeagueRequest(request);
  const { seeds } = request;
  const loaded = typeof engine.load === "function" ? await engine.load(request) : engine;
  loaded.assertSnapshot(request);
  const entries = request.regions.map(group => prepareLeagueEntry(loaded, request, group));
  const total = entries.reduce((sum, { teams }) => sum + teams.length, 0);
  loaded.game.Game.stopSaving();
  const context = loaded.teamCache ? rankedBattleContext(loaded.game, request) : null;
  const results = {};
  let done = 0;
  for (const entry of entries) {
    const { region, tier, teams } = entry;
    results[region] = simulateLeagueRegion(loaded, entry, context, seeds, (result, teamIndex) => {
      done += 1;
      onProgress?.({ stage: "league", region, tier, teamIndex, teamTotal: teams.length, done, total, result });
    });
  }
  return { results };
}

export async function simulateLeague(engine, request, onProgress) {
  const group = request.regions?.[0] ?? {
    region: request.region, tier: request.tier, teams: request.teams,
  };
  const batch = await simulateLeagueBatch(engine, { ...request, regions: [group] }, event => {
    onProgress?.({ stage: event.stage, region: event.region, tier: event.tier,
      completed: event.done, total: event.total, result: event.result });
  });
  return { results: batch.results[group.region] };
}
