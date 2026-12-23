import { readFileSync } from "node:fs";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { loadEngine } from "./engine.mjs";
import { createWorkerGroup } from "./worker-group.mjs";

const RESULT_CHUNK_SIZE = 8;
const SEEDS_PER_JOB = 4;
const PROGRESS_INTERVAL_MS = 100;

if (!isMainThread) {
  const { bundle, request, withLoot, time } = workerData;
  const { game, simulate, setTime } = loadEngine(readFileSync(bundle, "utf8"), request);
  if (Number.isFinite(time)) setTime(time);
  const roster = new Map([
    ...game.Game.S.mons,
    ...Object.values(game.Game.S.fl?.copies || {}),
    ...(game.Game.S.under?.slots || []).flatMap(slot => slot.mons || []),
  ].filter(mon => mon && typeof mon.uid === "string").map(mon => [mon.uid, mon]));
  parentPort.on("message", async ({ uids, theme, start, seeds }) => {
    const runs = [];
    const flush = () => {
      if (runs.length) parentPort.postMessage({ runs: runs.splice(0) });
    };
    const progress = setInterval(flush, PROGRESS_INTERVAL_MS);
    try {
      const team = uids.map(uid => roster.get(uid));
      const cave = game.Underground.themeOf(theme);
      for (const seed of seeds) {
        runs.push(await simulate(team, cave, start, seed, withLoot));
        if (runs.length >= RESULT_CHUNK_SIZE) flush();
      }
      flush();
    } catch (error) {
      flush();
      parentPort.postMessage({ error: error.message || "工作线程模拟失败" });
    } finally {
      clearInterval(progress);
    }
  });
}

export function createSimulationPool(size, bundle, { save, asOf, build, mode, expedition }, { withLoot = mode === "remaining" } = {}) {
  const queue = [];
  const group = createWorkerGroup({
    url: new URL(import.meta.url),
    workerData: { bundle, request: { save, asOf, build }, withLoot, time: expedition?.start },
    size,
    onMessage: ({ runs, error }, slot, fail) => {
      if (!slot.job) return;
      if (error) return fail(new Error(error));
      const job = slot.job;
      job.runs.push(...runs);
      for (let index = 0; index < runs.length; index++) job.tick();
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

  function enqueue(params, tick) {
    return new Promise((resolve, reject) => {
      if (group.failure || group.closed) return reject(group.failure || new Error("本地模拟工作线程已关闭"));
      try {
        const idle = group.slots.find(slot => !slot.job);
        if (!idle && group.slots.length < size) group.start(group.slots.length + 1);
        queue.push({ params, tick, runs: [], resolve, reject });
        for (const slot of group.slots) dispatch(slot);
      } catch (error) {
        reject(error);
        group.fail(error);
      }
    });
  }

  return {
    async simulateBatch(team, theme, start, seeds, tick) {
      const uids = team.map(mon => mon.uid);
      const jobs = [];
      for (let index = 0; index < seeds.length; index += SEEDS_PER_JOB) {
        jobs.push(enqueue({ uids, theme: theme.key, start, seeds: seeds.slice(index, index + SEEDS_PER_JOB) }, tick));
      }
      return (await Promise.all(jobs)).flat();
    },
    close: () => group.close(),
  };
}
