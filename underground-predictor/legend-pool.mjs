import { readFileSync } from "node:fs";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";
import { simulateLegendBatch } from "./legend-sim.mjs";

if (!isMainThread) {
  const { bundle, request } = workerData;
  try {
    if (request.timeZone) process.env.TZ = request.timeZone;
    const engine = loadEngine(readFileSync(bundle, "utf8"), request);
    parentPort.on("message", async ({ zones, seeds }) => {
      try {
        const result = await simulateLegendBatch(
          engine,
          { ...request, zones, seeds },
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
  const zones = Array.isArray(request.zones) ? request.zones : [];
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
  };
  const results = {};
  const workers = [];
  let settled = false;
  let remaining = count;

  return await new Promise((resolve, reject) => {
    const close = () => Promise.all(workers.map(worker => worker.terminate().catch(() => {})));
    const fail = error => {
      if (settled) return;
      settled = true;
      void close();
      reject(error);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      void close();
      resolve({ results });
    };

    for (const [index, group] of groups.entries()) {
      let worker;
      try {
        worker = new Worker(new URL(import.meta.url), { workerData: { bundle, request: base } });
      } catch (error) {
        fail(error);
        return;
      }
      workers.push(worker);
      let done = false;
      worker.on("message", message => {
        if (message?.type === "progress") {
          onProgress?.(message.progress);
          return;
        }
        if (message?.type === "error") {
          fail(new Error(message.error || "传奇工作线程失败"));
          return;
        }
        if (message?.type === "done" && !settled) {
          done = true;
          Object.assign(results, message.results || {});
          remaining -= 1;
          if (!remaining) finish();
        }
      });
      worker.on("error", fail);
      worker.on("exit", code => {
        if (!settled && !done && code !== 0) fail(new Error(`传奇工作线程退出：${code}`));
      });
      try {
        worker.postMessage({ zones: group, seeds: request.seeds });
      } catch (error) {
        fail(error);
        return;
      }
    }
  });
}
