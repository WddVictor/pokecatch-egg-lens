import { Worker } from "node:worker_threads";

export function createWorkerGroup({ url, workerData, size = 1, onMessage, onFailure }) {
  const slots = [];
  let closed = false;
  let failure = null;

  function fail(error) {
    if (closed || failure) return;
    failure = error;
    onFailure?.(error);
  }

  function start(count = size) {
    while (!closed && slots.length < count) {
      const worker = new Worker(url, { workerData });
      const slot = { worker, job: null };
      slots.push(slot);
      worker.on("message", message => {
        if (!closed && !failure) onMessage?.(message, slot, fail);
      });
      worker.on("error", fail);
      worker.on("exit", code => {
        if (!closed && !failure && code !== 0) fail(new Error(`模拟工作线程退出：${code}`));
      });
    }
    return slots;
  }

  async function close() {
    closed = true;
    await Promise.all(slots.map(slot => slot.worker.terminate().catch(() => {})));
  }

  return {
    slots,
    start,
    close,
    fail,
    get failure() { return failure; },
    get closed() { return closed; },
  };
}
