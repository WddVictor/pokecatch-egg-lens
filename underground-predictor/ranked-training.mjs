import training from "../training.js";
import { legendBattleEntry, prepareLegendEntry, simulateLegendRuns } from "./legend-sim.mjs";
import { leagueBattleEntry, leagueCounterScore, prepareLeagueEntry, simulateLeagueRuns } from "./league-sim.mjs";
import { rankedSeedPrefix } from "./team-cache.mjs";

const SEEDS = 10;
const TIERS = new Set(training.tiers);

function validateRequest(engine, request) {
  const { mode, tab, save, build, asOf, timeZone, zone, region, tier, tiers = [], seeds } = request;
  if (mode !== "training" || (tab !== "legend" && tab !== "league")) throw new Error("无效的养成玩法");
  if (!save || typeof save !== "object" || Array.isArray(save)) throw new Error("save 必须是存档对象");
  if (!Number.isFinite(asOf) || !Number.isFinite(new Date(asOf).getTime())) throw new Error("asOf 必须是有效的时间戳");
  if (timeZone !== undefined) {
    if (typeof timeZone !== "string" || !timeZone) throw new Error("无效的时区");
    new Intl.DateTimeFormat(undefined, { timeZone });
  }
  if (build !== undefined && (typeof build !== "string"
    || !/^(?:[a-f0-9]{10}|[a-f0-9]{64})$/.test(build) || !engine.hash?.startsWith(build))) {
    throw new Error("游戏版本不匹配，请更新模拟器的本地游戏脚本");
  }
  if (seeds !== SEEDS) throw new Error("养成模拟需要 10 局样本");
  if (!Array.isArray(tiers) || tiers.some(key => !TIERS.has(key))) throw new Error("无效的稀有度筛选");
  if (tab === "legend" && (!Number.isSafeInteger(zone) || zone <= 0)) throw new Error("无效的传说区域");
  if (tab === "league" && (typeof region !== "string" || !region)) throw new Error("无效的联盟地区");
  if (!Number.isInteger(tier) || tier < 1) throw new Error("无效的精英阶级");
  engine.assertSnapshot(request);
}

function applyUpgrade(Game, replacement, kind) {
  if (!replacement) return;
  const mon = Game.getMon(replacement.uid);
  if (!mon || mon.id !== replacement.id) throw new Error("养成候选与 Box 不匹配");
  mon.level = replacement.level;
  if (kind === "rank") mon.rank = replacement.rank;
}

export async function simulateRankedTraining(engine, request, report) {
  validateRequest(engine, request);
  const { game } = engine;
  const { Game, Adventure } = game;
  const { tab, tier, tiers, signal } = request;
  const legend = tab === "legend";
  const scope = legend ? "zone" : "region";
  const target = request[scope];
  const spec = { [scope]: target, tier, teams: [], generate: "client", candidates: 1 };
  const prepare = legend ? prepareLegendEntry : prepareLeagueEntry;
  const run = legend ? simulateLegendRuns : simulateLeagueRuns;
  const entry = (legend ? legendBattleEntry : leagueBattleEntry)(engine, spec);
  const score = legend ? mon => Adventure.counterParts(mon, entry.boss)?.value : leagueCounterScore(game, entry);
  const plan = training.shortlist(Game.S.mons, {
    tiers,
    tierOf: mon => Game.tierOf(mon.id)?.key,
    eligible: mon => typeof mon.uid === "string" && Boolean(Game.DEX[mon.id])
      && !Game.can(mon, scope, target),
    score,
    group: mon => mon.id,
    limit: 3,
  });

  const indices = Array.from({ length: SEEDS }, (_, index) => index);
  let baselineOrder;
  let baselineWins = null;
  let prefix = rankedSeedPrefix(tab, target, tier, []);
  const evaluate = (replacement, kind) => {
    const { teams: [team] } = Game.sandbox(structuredClone(Game.S), () => {
      applyUpgrade(Game, replacement, kind);
      return prepare({ game }, request, spec);
    });
    if (!team) return null;
    const { order } = team;
    if (kind === "base") {
      baselineOrder = order;
      prefix = rankedSeedPrefix(tab, target, tier, order);
    } else if (!order.includes(replacement.uid) && baselineOrder?.length === order.length
      && order.every((uid, i) => uid === baselineOrder[i])) {
      return baselineWins;
    }
    // The client rejects nested sandboxes. Install the upgrade again inside the trial's own copy.
    const uncached = {
      game,
      runLegendTrial: (seed, fight) => engine.runLegendTrial(seed, () => {
        applyUpgrade(Game, replacement, kind);
        return fight();
      }),
    };
    const wins = run(uncached, entry, order, indices, null, prefix)
      .filter(result => legend ? result.win : result.cleared).length;
    if (kind === "base") baselineWins = wins;
    return wins;
  };
  return training.compare(plan, { evaluate, n: SEEDS, scale: 100 / SEEDS, onProgress: report, signal });
}
