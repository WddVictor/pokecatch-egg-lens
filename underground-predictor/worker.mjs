import { readFileSync } from "node:fs";
import wire from "../save-wire.js";
import requestShape from "../underground-request.js";
import { loadEngine } from "./engine.mjs";
import { createSimulationPool } from "./simulation-pool.mjs";
import { normalizeRequest, solve } from "./solver.mjs";
import { createTrialSimulation, trialContext } from "./trial-cache.mjs";

const emit = message => process.stdout.write(JSON.stringify(message) + "\n");
let lastProgress = 0;
let trialSimulation;
const report = progress => {
  const now = performance.now();
  if (progress.completed > 0 && progress.completed < progress.total && now - lastProgress < 250) return;
  lastProgress = now;
  emit({ type: "progress", progress: trialSimulation ? { ...progress, cache: trialSimulation.stats } : progress });
};

try {
  report({ stage: "loading" });
  const payload = JSON.parse(readFileSync(0, "utf8"));
  const [bundle, size, cacheMode] = process.argv.slice(2);
  const request = normalizeRequest(cacheMode ? payload.request : payload, wire, requestShape);
  process.env.TZ = request.timeZone;
  const engine = loadEngine(readFileSync(bundle, "utf8"), request);
  const pool = request.mode === "remaining" ? createSimulationPool(Number(size), bundle, request) : null;
  try {
    if (pool && cacheMode) {
      trialSimulation = createTrialSimulation(trialContext(request, engine), payload.trials, pool.simulateBatch,
        runs => emit({ type: "trials", runs }));
    }
    const result = await solve(request, { ...engine, simulateBatch: trialSimulation?.simulateBatch ?? pool?.simulateBatch }, report);
    emit({ ok: true, result, ...(trialSimulation ? { cache: trialSimulation.stats } : {}) });
  } finally {
    await pool?.close();
  }
} catch (error) {
  emit({ ok: false, error: error.message || "地下通道模拟失败" });
}
