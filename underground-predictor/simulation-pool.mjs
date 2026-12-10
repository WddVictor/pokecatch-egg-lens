import { readFileSync } from "node:fs";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";

if (!isMainThread) {
  const { bundle, request } = workerData;
  const { game, simulate } = loadEngine(readFileSync(bundle, "utf8"), request);
  const roster = new Map(game.Game.S.mons.map(mon => [mon.uid, mon]));
  parentPort.on("message", async ({ uids, theme, start, seeds }) => {
    try {
      const team = uids.map(uid => roster.get(uid));
      const cave = game.Underground.themeOf(theme);
      for (const seed of seeds) parentPort.postMessage({ run: await simulate(team, cave, start, seed, true) });
    } catch (error) {
      parentPort.postMessage({ error: error.message || "工作线程模拟失败" });
    }
  });
}

export function createSimulationPool(size, bundle, { save, asOf, build }) {
  const queue = [];
  const slots = [];
  let failure;
  let closed = false;

  function fail(error) {
    if (closed || failure) return;
    failure = error;
    for (const slot of slots) slot.job?.reject(error);
    for (const job of queue.splice(0)) job.reject(error);
  }

  function dispatch(slot) {
    if (closed || failure || slot.job || !queue.length) return;
    slot.job = queue.shift();
    try { slot.worker.postMessage(slot.job.params); }
    catch (error) { fail(error); }
  }

  function addWorker() {
    const worker = new Worker(new URL(import.meta.url), { workerData: { bundle, request: { save, asOf, build } } });
    const slot = { worker, job: null };
    slots.push(slot);
    worker.on("message", ({ run, error }) => {
      if (closed || failure || !slot.job) return;
      if (error) return fail(new Error(error));
      const job = slot.job;
      job.runs.push(run);
      job.tick();
      if (job.runs.length === job.params.seeds.length) {
        slot.job = null;
        job.resolve(job.runs);
        dispatch(slot);
      }
    });
    worker.on("error", fail);
    worker.on("exit", () => fail(new Error("本地模拟工作线程意外退出")));
  }

  return {
    simulateBatch(team, theme, start, seeds, tick) {
      if (!seeds.length) return Promise.resolve([]);
      return new Promise((resolve, reject) => {
        if (failure || closed) return reject(failure || new Error("本地模拟工作线程已关闭"));
        try {
          const idle = slots.find(slot => !slot.job);
          if (!idle && slots.length < size) addWorker();
          queue.push({ params: { uids: team.map(mon => mon.uid), theme: theme.key, start, seeds }, tick, runs: [], resolve, reject });
          for (const slot of slots) dispatch(slot);
        } catch (error) {
          reject(error);
          fail(error);
        }
      });
    },
    async close() {
      closed = true;
      await Promise.all(slots.map(slot => slot.worker.terminate()));
    },
  };
}
