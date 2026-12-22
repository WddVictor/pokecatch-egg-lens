import { readFileSync } from "node:fs";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";
import { prepareTower, runTower, schedule, summarize } from "./tower-sim.mjs";
import { createWorkerGroup } from "./worker-group.mjs";

if (!isMainThread) {
  const { bundle, request } = workerData;
  const engine = loadEngine(readFileSync(bundle, "utf8"), request);
  parentPort.on("message", task => {
    if (task === "plan") parentPort.postMessage({ plan: prepareTower(engine, request.tiers) });
    else parentPort.postMessage({ trial: runTower(engine, task) });
  });
}

export function reportNow(done, total, baseCount, key, elapsed) {
  return done === total || (key === "base" && [1, 6, 10, 100].includes(baseCount)) || elapsed >= 250;
}

export async function simulateTowerPool({ bundle, request, size, onProgress }) {
  if (!Number.isSafeInteger(request.asOf) || !Array.isArray(request.save?.mons)) {
    throw new Error("对战塔需要有效的时间和 Box 存档");
  }
  const floors = request.baseFloors;
  const reuse = Array.isArray(floors) && floors.length === 100 &&
    Array.from(floors).every(floor => Number.isSafeInteger(floor) && floor >= 0);
  let group;
  try {
    return await new Promise((resolve, reject) => {
      let plan,
        tasks,
        total,
        next = 0,
        baseCount = 0,
        last = -Infinity;
      const trials = [];
      const boxIndices = new Map(request.save.mons.map((mon, index) => [mon.uid, index]));
      function publish() {
        last = performance.now();
        const result = summarize(plan, trials, boxIndices);
        const done = trials.length;
        if (done === total) {
          result.baseFloors = trials.filter(t => t.key === "base").sort((a, b) => a.seed - b.seed).map(t => t.floor);
        }
        onProgress?.({ stage: "tower", done, total, result });
        if (done === total) resolve(result);
      }
      const dispatch = slot => {
        if (next < tasks.length) slot.worker.postMessage(tasks[next++]);
      };
      function receive(message, slot) {
        if (message.plan) {
          plan = message.plan;
          tasks = schedule(plan);
          total = tasks.length;
          if (reuse) {
            floors.forEach((floor, i) => trials.push({ key: "base", seed: i + 1, floor }));
            tasks = tasks.filter(t => t.key !== "base");
            baseCount = floors.length;
            publish();
            if (!tasks.length) return;
            group.start();
          }
          group.slots.forEach(dispatch);
          return;
        }
        if (message.trial.key === "base") baseCount++;
        trials.push(message.trial);
        dispatch(slot);
        const done = trials.length;
        // Publish the first result immediately, then limit DOM work on the game tab.
        if (reportNow(done, total, baseCount, message.trial.key, performance.now() - last)) publish();
      }
      group = createWorkerGroup({
        url: new URL(import.meta.url),
        workerData: { bundle, request },
        size: Math.min(6, Math.max(1, Number(size) || 1)),
        onFailure: reject,
        onMessage(message, slot) {
          try {
            receive(message, slot);
          } catch (error) {
            reject(error);
          }
        },
      });
      group.start(reuse ? 1 : undefined)[0].worker.postMessage("plan");
    });
  } finally {
    await group?.close();
  }
}
