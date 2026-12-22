import training from "../training.js";
import { availableMons, clientTeam, orderedTeam, rate, selectTeams, singleSeeds, teamKey } from "./solver.mjs";

const SAMPLES = 5;
const TEAM_LIMIT = 3;
const TIME_LIMIT_MS = 90_000;

export async function simulateUnderTraining(engine, request, report = () => {}) {
  const { game } = engine;
  const { Game, Underground } = game;
  const { bay, start, tiers, signal, expedition } = request;
  const themeKey = request.theme ?? request.save.under.next?.[bay];
  if (!themeKey) throw new Error("该槽位的主题尚未生成，请指定 theme");
  const theme = Underground.themeOf(themeKey);
  if (!theme?.types?.length || theme.key !== themeKey) throw new Error("无效的洞窟主题");
  if (!Underground.starts().includes(start)) throw new Error("该起始层不可用");
  if (!Underground.unlocked()) throw new Error("地下通道尚未解锁");
  if (bay !== undefined && bay >= Underground.slotsMax()) throw new Error("该地下通道槽位尚未解锁");
  if (Underground.left() <= 0) throw new Error("今天的地下通道派遣次数已用完");

  const deadline = performance.now() + TIME_LIMIT_MS;
  function checkBudget() {
    signal?.throwIfAborted();
    if (performance.now() >= deadline) throw new Error("地下通道养成分析超时");
  }

  checkBudget();
  const roster = [...availableMons(request, game).values()];
  const plan = training.shortlist(roster, {
    tiers,
    tierOf: mon => Game.tierOf?.(mon.id)?.key,
    score: mon => rate(mon, theme, game).reduce((sum, value) => sum + value, 0),
  });
  const seeds = singleSeeds(theme.key, start, "final", SAMPLES);
  const ratings = new WeakMap();
  // For an occupied bay, the preview models the next dispatch after that bay is free.
  const canDeploy = team => Boolean(expedition) || bay === undefined || !Underground.canSend(team.map(mon => mon.uid));

  // During one request the theme, start, seeds and each UID's other battle
  // inputs are fixed. Preserve order and separate both projected ranks.
  const medians = new Map();
  const trainedTeams = new Map();
  let baseline;
  async function measure(team) {
    const key = JSON.stringify(team.map(mon => [mon.uid, mon.level, mon.rank || 0]));
    if (!medians.has(key)) {
      const floors = [];
      for (const seed of seeds) {
        checkBudget();
        floors.push(await engine.simulate(team, theme, start, seed));
      }
      floors.sort((a, b) => a - b);
      medians.set(key, floors[Math.floor(SAMPLES / 2)]);
    }
    return medians.get(key);
  }

  async function evaluate(upgraded, kind) {
    checkBudget();
    const eligible = orderedTeam(roster.map(mon => mon.uid === upgraded?.uid ? upgraded : mon)
      .filter(mon => mon.level === 100));
    const recommended = clientTeam(eligible, theme, game);
    const scouted = selectTeams(eligible, theme, game, ratings, TEAM_LIMIT);
    const choices = new Map();
    for (const team of [recommended, ...scouted]) {
      if (!team || !canDeploy(team)) continue;
      const key = teamKey(team);
      if (!choices.has(key)) choices.set(key, team);
    }
    // Keep the reference winner even when a newly trained member changes
    // the shortlist. If it was in that team, replay with its new stats.
    const teams = [];
    if (upgraded) {
      const reference = (kind === "rank" && trainedTeams.get(upgraded.uid)) || baseline;
      if (reference) {
        const team = reference.map(mon => mon.uid === upgraded.uid ? upgraded : mon);
        teams.push(team);
        choices.delete(teamKey(team));
      }
      if (!teams.some(team => team.includes(upgraded))) {
        const candidate = [...choices.values()].find(team => team.includes(upgraded))
          || selectTeams(eligible, theme, game, ratings, TEAM_LIMIT, upgraded).find(canDeploy);
        if (candidate) {
          teams.push(candidate);
          choices.delete(teamKey(candidate));
        }
      }
    }
    teams.push(...[...choices.values()].slice(0, TEAM_LIMIT - teams.length));
    let best = null;
    let winner;
    for (const team of teams) {
      const floor = await measure(team);
      if (best === null || floor > best) {
        best = floor;
        winner = team;
      }
    }
    if (kind === "base") baseline = winner;
    if (kind === "level") trainedTeams.set(upgraded.uid, winner);
    return best;
  }

  return training.compare(plan, { evaluate, n: SAMPLES, scale: 1, onProgress: report, signal });
}
