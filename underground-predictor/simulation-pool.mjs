import { readFileSync } from "node:fs";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";
import { createWorkerGroup } from "./worker-group.mjs";

if (!isMainThread) {
  const { bundle, request, withLoot, time } = workerData;
  const { game, simulate, setTime } = loadEngine(readFileSync(bundle, "utf8"), request);
  if (Number.isFinite(time)) setTime(time);
  const roster = new Map([
    ...game.Game.S.mons,
    ...(game.Game.S.under?.slots || []).flatMap(slot => slot.mons || []),
  ].filter(mon => mon && typeof mon.uid === "string").map(mon => [mon.uid, mon]));
  parentPort.on("message", async ({ uids, theme, start, seeds }) => {
    try {
      const team = uids.map(uid => roster.get(uid));
      const cave = game.Underground.themeOf(theme);
      for (const seed of seeds) parentPort.postMessage({ run: await simulate(team, cave, start, seed, withLoot) });
    } catch (error) {
      parentPort.postMessage({ error: error.message || "工作线程模拟失败" });
    }
  });
}

export function createSimulationPool(size, bundle, { save, asOf, build, mode, expedition }, { withLoot = mode === "remaining" } = {}) {
  const queue = [];
  const group = createWorkerGroup({
    url: new URL(import.meta.url),
    workerData: { bundle, request: { save, asOf, build }, withLoot, time: expedition?.start },
    size,
    onMessage: ({ run, error }, slot, fail) => {
      if (!slot.job) return;
      if (error) return fail(new Error(error));
      const job = slot.job;
      job.runs.push(run);
      job.tick();
      if (job.runs.length === job.params.seeds.length) {
        slot.job = null;
        job.resolve(job.runs);
        dispatch(slot);
      }
    },
    onFailure: error => {
      for (const slot of group.slots) slot.job?.reject(error);
      for (const job of queue.splice(0)) job.reject(error);
    },
  });

  function dispatch(slot) {
    if (group.closed || group.failure || slot.job || !queue.length) return;
    slot.job = queue.shift();
    try { slot.worker.postMessage(slot.job.params); }
    catch (error) { group.fail(error); }
  }

  return {
    simulateBatch(team, theme, start, seeds, tick) {
      if (!seeds.length) return Promise.resolve([]);
      return new Promise((resolve, reject) => {
        if (group.failure || group.closed) return reject(group.failure || new Error("本地模拟工作线程已关闭"));
        try {
          const idle = group.slots.find(slot => !slot.job);
          if (!idle && group.slots.length < size) group.start(group.slots.length + 1);
          queue.push({ params: { uids: team.map(mon => mon.uid), theme: theme.key, start, seeds }, tick, runs: [], resolve, reject });
          for (const slot of group.slots) dispatch(slot);
        } catch (error) {
          reject(error);
          group.fail(error);
        }
      });
    },
    close: () => group.close(),
  };
}
