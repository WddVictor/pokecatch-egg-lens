(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchSimulationClient = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function create({ send, now = Date.now, randomUUID } = {}) {
    const runs = new Map();

    function abortError() {
      return typeof DOMException === "function"
        ? new DOMException("Aborted", "AbortError")
        : Object.assign(new Error("Aborted"), { name: "AbortError" });
    }

    async function request({ request, signal, onProgress, onRun }) {
      const runId = randomUUID?.()
        ?? globalThis.crypto?.randomUUID?.()
        ?? `run-${now()}-${Math.random().toString(36).slice(2)}`;
      let settled = false;
      const release = () => {
        if (runs.get(runId)?.release === release) runs.delete(runId);
      };
      runs.set(runId, { onProgress, release });
      onRun?.(runId);
      const cancel = () => {
        if (settled) return;
        release();
        void send({ type: "underground:predict", request: { mode: request.mode }, runId, cancel: true });
      };
      if (signal) {
        if (signal.aborted) {
          release();
          throw signal.reason ?? abortError();
        }
        signal.addEventListener("abort", cancel, { once: true });
      }
      try {
        const response = await send({ type: "underground:predict", request, runId });
        if (signal?.aborted) throw signal.reason ?? abortError();
        let result = response?.result;
        if (response?.ok && result?.encoding === "gzip-base64") {
          const bytes = Uint8Array.from(atob(result.data), character => character.charCodeAt(0));
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"), { signal });
          result = await new Response(stream).json();
        }
        return { ...response, result, runId };
      } finally {
        settled = true;
        signal?.removeEventListener("abort", cancel);
        release();
      }
    }

    function handleMessage(message) {
      if (message?.type !== "underground:progress") return false;
      const run = runs.get(message.runId);
      if (!run) return false;
      run.onProgress?.(message.progress);
      return true;
    }

    return { request, handleMessage };
  }

  return { create };
});
