import { readFileSync } from "node:fs";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";
import { simulateLegendBatch } from "./legend-sim.mjs";
import { simulateLeagueBatch } from "./league-sim.mjs";
import { createWorkerGroup } from "./worker-group.mjs";

if (!isMainThread) {
  const { bundle, request } = workerData;
  try {
    if (request.timeZone) process.env.TZ = request.timeZone;
    const engine = loadEngine(readFileSync(bundle, "utf8"), request);
    parentPort.on("message", async ({ zones, seeds }) => {
      try {
        const league = request.mode === "league";
        const simulate = league ? simulateLeagueBatch : simulateLegendBatch;
        const result = await simulate(
          engine,
          { ...request, [league ? "regions" : "zones"]: zones, seeds },
          progress => parentPort.postMessage({ type: "progress", progress }),
        );
        parentPort.postMessage({ type: "done", results: result.results });
      } catch (error) {
        parentPort.postMessage({ type: "error", error: error.message || "传奇工作线程模拟失败" });
      }
    });
  } catch (error) {
    parentPort.postMessage({ type: "error", error: error.message || "传奇工作线程加载失败" });
  }
}

export async function simulateLegendPool({ bundle, request, size = 6, onProgress }) {
  const entries = request.mode === "league" ? request.regions : request.zones;
  const zones = Array.isArray(entries) ? entries : [];
  if (!zones.length) return { results: {} };
  const count = Math.max(1, Math.min(size, zones.length));
  const groups = Array.from({ length: count }, () => []);
  for (const [index, zone] of zones.entries()) groups[index % count].push(zone);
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
  let settled = false;
  let remaining = count;
  let resolvePromise;
  let rejectPromise;
  const done = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  const close = () => group.close();
  const fail = error => {
    if (settled) return;
    settled = true;
    void close();
    rejectPromise(error);
  };
  const finish = () => {
    if (settled) return;
    settled = true;
    void close();
    resolvePromise({ results });
  };
  const group = createWorkerGroup({
    url: new URL(import.meta.url),
    workerData: { bundle, request: base },
    size: count,
    onMessage: (message, slot, fail) => {
      if (message?.type === "progress") {
        onProgress?.(message.progress);
        return;
      }
      if (message?.type === "error") {
        fail(new Error(message.error || "传奇工作线程失败"));
        return;
      }
      if (message?.type === "done" && !settled) {
        slot.done = true;
        Object.assign(results, message.results || {});
        remaining -= 1;
        if (!remaining) finish();
      }
    },
    onFailure: fail,
  });

  try {
    group.start(count);
  } catch (error) {
    fail(error);
    return done;
  }
  for (const [index, zonesOfWorker] of groups.entries()) {
    const slot = group.slots[index];
    try {
      slot.worker.postMessage({ zones: zonesOfWorker, seeds: request.seeds });
    } catch (error) {
      fail(error);
      return done;
    }
  }
  return done;
}
