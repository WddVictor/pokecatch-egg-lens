import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import wire from "../save-wire.js";
import requestShape from "../underground-request.js";
import training from "../training.js";
import { simulateRankedTraining } from "./ranked-training.mjs";
import { simulateUnderTraining } from "./under-training.mjs";
import { simulateTowerPool } from "./tower-pool.mjs";
import { loadEngine } from "./engine.mjs";
import { simulateLegendPool, startHostWatch } from "./legend-pool.mjs";
import { simulateLegend, simulateLegendBatch } from "./legend-sim.mjs";
import { simulateLeague, simulateLeagueBatch } from "./league-sim.mjs";
import { createSimulationPool } from "./simulation-pool.mjs";
import { normalizeRequest, solve } from "./solver.mjs";
import { createTrialSimulation, trialContext } from "./trial-cache.mjs";
import { createTeamCache } from "./team-cache.mjs";

const MAX_LEGEND_FRAME = 1024 * 1024;
const LEGEND_CHUNK_DATA_SIZE = 512 * 1024;
const write = json => process.stdout.write(json + "\n");
const emit = message => write(JSON.stringify(message));
let lastProgress = 0;
let trialSimulation;
const report = progress => {
  const now = performance.now();
  const simulationProgress = progress.stage === "legend" || progress.stage === "league";
  if (!simulationProgress && progress.completed > 0 && progress.completed < progress.total && now - lastProgress < 250) return;
  lastProgress = now;
  const message = { type: "progress", progress: trialSimulation ? { ...progress, cache: trialSimulation.stats } : progress };
  if (!simulationProgress) {
    emit(message);
    return;
  }
  const json = JSON.stringify(message);
  if (Buffer.byteLength(json) <= MAX_LEGEND_FRAME) {
    write(json);
  } else {
    const { result, ...counts } = progress;
    emit({ type: "progress", progress: counts });
  }
};

function emitLegendResult(result, request, cache) {
  const json = JSON.stringify({ ok: true, result, cache });
  if (Buffer.byteLength(json) <= MAX_LEGEND_FRAME) {
    write(json);
    return;
  }
  if (request.acceptCompressedResults !== true) throw new Error("传说结果超过消息上限，请使用支持压缩的客户端");
  const encoding = "gzip-base64";
  const data = gzipSync(JSON.stringify(result)).toString("base64");
  const compressed = JSON.stringify({ ok: true, result: { encoding, data }, cache });
  if (Buffer.byteLength(compressed) <= MAX_LEGEND_FRAME) {
    write(compressed);
    return;
  }
  if (request.progress !== true) throw new Error("传说结果超过消息上限，请开启分片传输");
  let chunkCount = 0;
  for (let offset = 0; offset < data.length; offset += LEGEND_CHUNK_DATA_SIZE) {
    emit({ type: "progress", progress: {
      stage: "legend-result-chunk", index: chunkCount, data: data.slice(offset, offset + LEGEND_CHUNK_DATA_SIZE),
    } });
    chunkCount += 1;
  }
  emit({ ok: true, result: { encoding, chunkCount }, cache });
}

function workerRequest(input) {
  if (input.mode === "training") {
    if (!["under", "legend", "league"].includes(input.tab)) throw new Error("无效的养成玩法");
    if (input.tiers != null && (!Array.isArray(input.tiers) || input.tiers.some(key => !training.tiers.includes(key)))) {
      throw new Error("无效的稀有度筛选");
    }
    if (input.tab === "under") {
      const single = normalizeRequest({ ...input, mode: undefined }, wire, requestShape);
      return { ...single, mode: "training", tab: input.tab, tiers: input.tiers ?? [],
        start: input.start ?? single.start, theme: input.theme ?? single.save.under.next?.[single.bay] ?? single.expedition?.theme };
    }
    return input;
  }
  return ["tower", "legend", "league"].includes(input.mode) ? input : normalizeRequest(input, wire, requestShape);
}

const stopHostWatch = startHostWatch();
try {
  report({ stage: "loading" });
  const payload = JSON.parse(readFileSync(0, "utf8"));
  const [bundle, size, cacheMode] = process.argv.slice(2);
  const input = cacheMode ? payload.request : payload;
  const cacheEntries = cacheMode ? payload.teams : undefined;
  const request = workerRequest(input);
  if (request.timeZone) process.env.TZ = request.timeZone;
  const load = () => loadEngine(readFileSync(bundle, "utf8"), request);
  const persist = (type, runs) => emit({ type, runs });
  if (request.mode === "training") {
    const engine = loadEngine(readFileSync(bundle, "utf8"), { ...request, mode: request.tab });
    const simulate = request.tab === "under" ? simulateUnderTraining : simulateRankedTraining;
    emit({ ok: true, result: await simulate(engine, request, report) });
  } else if (request.mode === "tower") {
    const result = await simulateTowerPool({ bundle, request, size, onProgress: report });
    emit({ ok: true, result });
  } else if (request.mode === "legend" || request.mode === "league") {
    const league = request.mode === "league";
    const entries = league ? request.regions : request.zones;
    const batch = Array.isArray(entries);
    if (batch && entries.length > 0) {
      const { cache, ...result } = await simulateLegendPool({ bundle, request, size: 6, onProgress: report,
        cacheEntries, persist });
      emitLegendResult(result, request, cache);
    } else {
      const simulate = league
        ? (batch ? simulateLeagueBatch : simulateLeague)
        : (batch ? simulateLegendBatch : simulateLegend);
      const hostPid = Number(process.env.POKECATCH_HOST_PID);
      const engine = load();
      const teamCache = cacheEntries && createTeamCache(cacheEntries, persist);
      const result = await simulate({ ...engine, teamCache, runLegendTrial(seed, fight) {
        if (hostPid && process.ppid !== hostPid) process.exit(1);
        return engine.runLegendTrial(seed, fight);
      } }, request, report);
      if (batch) emitLegendResult(result, request, teamCache?.stats);
      else emit({ ok: true, result, cache: teamCache?.stats });
    }
  } else {
    const engine = load();
    const teamCache = cacheEntries && createTeamCache(cacheEntries, persist);
    const pool = createSimulationPool(Number(size), bundle, request, { withLoot: false });
    try {
      if (pool && cacheMode) {
        trialSimulation = createTrialSimulation(trialContext(request, engine), payload.trials, pool.simulateBatch,
          runs => emit({ type: "trials", runs }));
      }
      const result = await solve(request, { ...engine, teamCache, simulateBatch: trialSimulation?.simulateBatch ?? pool?.simulateBatch }, report);
      emit({ ok: true, result, ...(trialSimulation ? { cache: trialSimulation.stats } : {}),
        ...(teamCache && { candidateCache: { reused: teamCache.stats.candidatesReused, computed: teamCache.stats.candidatesComputed } }) });
    } finally {
      await pool?.close();
    }
  }
} catch (error) {
  emit({ ok: false, error: error.message || "地下通道模拟失败" });
} finally {
  stopHostWatch();
}
