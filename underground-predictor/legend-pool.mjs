import { readFileSync } from "node:fs";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";
import {
  legendBattleEntry, prepareLegendEntry, simulateLegendRuns, legendTeamResult, validateLegendRequest,
} from "./legend-sim.mjs";
import {
  leagueBattleEntry, prepareLeagueEntry, simulateLeagueRuns, leagueTeamResult, sortLeagueResults, validateLeagueRequest,
} from "./league-sim.mjs";
import { createTeamCache, rankedBattleContext, rankedBattleKeys, rankedSeedPrefix } from "./team-cache.mjs";
import { createWorkerGroup } from "./worker-group.mjs";

export function startHostWatch({
  hostPid = Number(process.env.POKECATCH_HOST_PID),
  ppid = () => process.ppid,
  exit = code => process.exit(code),
  interval = 100,
} = {}) {
  if (!hostPid) return () => {};
  const timer = setInterval(() => {
    if (ppid() !== hostPid) {
      clearInterval(timer);
      exit(1);
    }
  }, interval);
  timer.unref?.();
  return () => clearInterval(timer);
}

if (!isMainThread) {
  const { bundle, request } = workerData;
  try {
    if (request.timeZone) process.env.TZ = request.timeZone;
    const engine = loadEngine(readFileSync(bundle, "utf8"), request);
    engine.assertSnapshot(request);
    const league = request.mode === "league";
    const prepareEntry = league ? prepareLeagueEntry : prepareLegendEntry;
    const battleEntry = league ? leagueBattleEntry : legendBattleEntry;
    const simulateRuns = league ? simulateLeagueRuns : simulateLegendRuns;
    const battles = new Map();
    parentPort.on("message", ({ type, id, entry, task }) => {
      try {
        if (type === "plan") {
          const plan = prepareEntry(engine, request, entry);
          const { region, zone, tier, memberCount, teams } = plan;
          battles.set(JSON.stringify([region ?? zone, tier]), plan);
          parentPort.postMessage({ type, id, plan: { region, zone, tier, memberCount, teams } });
          return;
        }
        if (type === "simulate") {
          const key = JSON.stringify([task.region ?? task.zone, task.tier]);
          let battle = battles.get(key);
          if (!battle) {
            battle = battleEntry(engine, task);
            battles.set(key, battle);
          }
          const [run] = simulateRuns(engine, battle, task.order, [task.seedIndex]);
          parentPort.postMessage({ type, id, run });
          return;
        }
        throw new Error(`未知的模拟任务：${type}`);
      } catch (error) {
        parentPort.postMessage({ type: "error", id, error: error.message || "传奇工作线程模拟失败" });
      }
    });
  } catch (error) {
    parentPort.postMessage({ type: "error", error: error.message || "传奇工作线程加载失败" });
  }
}

export async function simulateLegendPool({
  bundle, request, size = 6, onProgress, cacheEntries, persist, createGroup = createWorkerGroup,
}) {
  const league = request?.mode === "league";
  if (league) validateLeagueRequest(request);
  else validateLegendRequest(request);
  const entries = league ? request.regions : request.zones;
  if (!entries.length) return { results: {} };

  const maxWorkers = Math.max(1, Math.min(6, Math.trunc(Number(size) || 6)));
  const base = {
    mode: request.mode,
    save: request.save,
    asOf: request.asOf,
    build: request.build,
    timeZone: request.timeZone,
    generate: request.generate,
    candidates: request.candidates,
  };
  const results = {};
  const pendingCache = { candidates: [], battles: [] };
  const teamCache = cacheEntries && createTeamCache(cacheEntries, (type, runs) => {
    pendingCache[type].push(...runs);
    if (pendingCache[type].length >= 60) flushCache(type);
  });
  const queue = [];
  let queueHead = 0;
  let nextId = 1;
  let phaseReject = null;
  let settled = false;
  let group;
  let resolvePromise;
  let rejectPromise;
  const done = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  function flushCache(type) {
    if (!persist) {
      pendingCache[type].length = 0;
      return;
    }
    while (pendingCache[type].length) persist(type, pendingCache[type].splice(0, 60));
  }

  function flushAllCache() {
    for (const type of ["candidates", "battles"]) {
      try {
        flushCache(type);
      } catch {}
    }
  }

  function fail(error) {
    if (settled) return;
    settled = true;
    flushAllCache();
    phaseReject?.(error);
    phaseReject = null;
    void group?.close();
    rejectPromise(error);
  }

  function finish() {
    if (settled) return;
    settled = true;
    flushAllCache();
    void group?.close();
    resolvePromise({ results, ...(teamCache && { cache: teamCache.stats }) });
  }

  function dispatch(slot) {
    if (settled || group.failure || group.closed || slot.job || queueHead >= queue.length) return;
    const job = queue[queueHead];
    queueHead += 1;
    if (queueHead === queue.length) {
      queue.length = 0;
      queueHead = 0;
    }
    slot.job = job;
    try {
      slot.worker.postMessage(job.message);
    } catch (error) {
      fail(error);
    }
  }

  function pump() {
    if (settled || group.failure || group.closed) return;
    for (const slot of group.slots) dispatch(slot);
  }

  function handleMessage(message, slot) {
    if (settled || !message || typeof message !== "object") return;
    if (message.type === "error") {
      fail(new Error(message.error || "传奇工作线程失败"));
      return;
    }
    const job = slot.job;
    if (!job || message.id !== job.id) {
      fail(new Error("模拟工作线程返回了意外结果"));
      return;
    }
    slot.job = null;
    if (message.type === "plan" && job.kind === "plan") {
      try {
        job.resolve(message.plan);
      } catch (error) {
        fail(error);
        return;
      }
    } else if (message.type === "simulate" && job.kind === "simulate") {
      try {
        job.resolve(message.run);
      } catch (error) {
        fail(error);
        return;
      }
    } else {
      fail(new Error("模拟工作线程返回了无效结果"));
      return;
    }
    pump();
  }

  function runJobs(jobs) {
    if (!jobs.length) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      if (settled) {
        reject(new Error("模拟已关闭"));
        return;
      }
      phaseReject = reject;
      let remaining = jobs.length;
      const results = new Array(jobs.length);
      const wrapped = jobs.map((job, index) => {
        const id = nextId;
        nextId += 1;
        return {
          id,
          kind: job.message.type,
          message: { ...job.message, id },
          resolve: value => {
            job.onResult?.(value);
            results[index] = value;
            remaining -= 1;
            if (!remaining) {
              phaseReject = null;
              resolve(results);
            }
          },
        };
      });
      queue.push(...wrapped);
      pump();
    });
  }

  function startJobs(jobs, build = base.build) {
    if (!jobs.length) return Promise.resolve([]);
    group ??= createGroup({
      url: new URL(import.meta.url),
      workerData: { bundle, request: { ...base, build } },
      size: maxWorkers,
      onMessage: handleMessage,
      onFailure: fail,
    });
    const target = Math.min(maxWorkers, jobs.length);
    if (target > group.slots.length) group.start(target);
    return runJobs(jobs);
  }

  try {
    let loaded, context, plans;
    if (teamCache) {
      const planJobs = [];
      loaded = { ...loadEngine(readFileSync(bundle, "utf8"), base), teamCache };
      loaded.assertSnapshot(base);
      context = rankedBattleContext(loaded.game, base);
      const prepareEntry = league ? prepareLeagueEntry : prepareLegendEntry;
      plans = entries.map((entry, index) => {
        const plan = prepareEntry(loaded, base, entry, save => {
          planJobs.push({
            message: { type: "plan", entry },
            onResult: ({ teams }) => {
              save(teams.map(({ order }) => order));
              plans[index].teams = teams;
            },
          });
        });
        if (plan.teams) plan.teams = structuredClone(plan.teams);
        return plan;
      });
      await startJobs(planJobs, loaded.hash);
    } else {
      plans = await startJobs(entries.map(entry => ({ message: { type: "plan", entry } })));
    }
    const entryRecords = plans.map(plan => {
      const key = league ? plan.region : plan.zone;
      const teams = Array.isArray(plan.teams) ? plan.teams : [];
      const record = {
        key,
        tier: plan.tier,
        teams: [],
        teamTotal: teams.length,
        completed: 0,
        memberCount: plan.memberCount,
        opponent: plan.opponent,
      };
      results[key] = new Array(teams.length);
      for (const [teamIndex, teamSpec] of teams.entries()) {
        record.teams.push({
          entryRecord: record,
          teamIndex,
          teamSpec,
          order: teamSpec.order,
          runs: new Array(request.seeds),
          received: 0,
        });
      }
      return record;
    });
    const teamRecords = entryRecords.flatMap(record => record.teams);
    const total = teamRecords.length;
    let doneTeams = 0;

    function receiveRun(waiters, seedIndex, run) {
      for (const target of waiters) {
        target.runs[seedIndex] = run;
        target.received += 1;
        if (target.received !== request.seeds) continue;
        const { entryRecord } = target;
        const result = league
          ? leagueTeamResult(entryRecord, target.teamSpec, target.runs, request.seeds)
          : legendTeamResult(target.teamSpec, target.runs, request.seeds);
        results[entryRecord.key][target.teamIndex] = result;
        entryRecord.completed += 1;
        if (league && entryRecord.completed === entryRecord.teamTotal) {
          results[entryRecord.key] = sortLeagueResults(results[entryRecord.key]);
        }
        doneTeams += 1;
        onProgress?.({
          stage: league ? "league" : "legend",
          [league ? "region" : "zone"]: entryRecord.key,
          tier: entryRecord.tier, teamIndex: target.teamIndex, teamTotal: entryRecord.teamTotal,
          done: doneTeams, total, result,
        });
      }
    }

    const teamsByOrder = new Map();
    for (const teamRecord of teamRecords) {
      const { key, tier } = teamRecord.entryRecord;
      const identity = JSON.stringify([key, tier, teamRecord.order]);
      if (!teamsByOrder.has(identity)) teamsByOrder.set(identity, []);
      teamsByOrder.get(identity).push(teamRecord);
    }
    const simJobs = [];
    for (const waiters of teamsByOrder.values()) {
      const [{ order, entryRecord: { key, tier, opponent } }] = waiters;
      const keyForSeed = loaded && rankedBattleKeys(loaded, opponent, context, order);
      const prefix = keyForSeed && rankedSeedPrefix(league ? "league" : "legend", key, tier, order);
      for (let seedIndex = 0; seedIndex < request.seeds; seedIndex += 1) {
        const cacheKey = keyForSeed?.(prefix + seedIndex);
        const cached = cacheKey && teamCache.readBattle(cacheKey);
        if (cached !== undefined) {
          receiveRun(waiters, seedIndex, cached);
          continue;
        }
        const task = { [league ? "region" : "zone"]: key, tier, order, seedIndex };
        simJobs.push({
          message: { type: "simulate", task },
          onResult: run => {
            if (cacheKey) teamCache.recordBattle(cacheKey, run);
            receiveRun(waiters, seedIndex, run);
          },
        });
      }
    }
    await startJobs(simJobs, loaded?.hash);
    finish();
  } catch (error) {
    fail(error);
  }
  return done;
}
