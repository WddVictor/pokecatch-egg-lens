(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchRecommendController = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function create({ compute, signature, now = Date.now }) {
    const state = {
      context: null,
      signature: "",
      status: "idle",
      preview: false,
      result: null,
      at: null,
      stale: false,
      error: null,
      seq: 0,
    };

    function snapshot() {
      return {
        status: state.status,
        preview: state.preview,
        result: state.result,
        at: state.at,
        stale: state.stale,
        error: state.error,
        context: state.context,
      };
    }

    function updateContext(context) {
      const next = signature(context);
      if (next !== state.signature) {
        state.context = context;
        state.signature = next;
        state.seq += 1;
        state.stale = true;
        if (!state.result) state.status = "idle";
        else if (state.status === "computing") state.status = "ready";
      } else {
        state.context = context;
      }
      return snapshot();
    }

    function refresh({ reuse = false, preview = false } = {}) {
      if (reuse && state.status === "ready" && !state.stale && state.result && (preview || !state.preview)) {
        return Promise.resolve({ ...snapshot(), cached: true });
      }
      const seq = ++state.seq;
      state.status = "computing";
      state.error = null;
      let pending;
      try {
        pending = Promise.resolve(compute(state.context, { preview }));
      } catch (error) {
        pending = Promise.reject(error);
      }
      return pending.then((result) => {
        if (seq !== state.seq) return snapshot();
        state.status = "ready";
        state.result = result;
        state.preview = preview;
        state.at = now();
        state.stale = false;
        state.error = null;
        return snapshot();
      }, (error) => {
        if (seq !== state.seq) return snapshot();
        state.status = "error";
        state.error = error && error.message ? error.message : String(error || "计算失败");
        return snapshot();
      });
    }

    function cancel() {
      state.seq += 1;
      if (state.status === "computing") {
        state.status = state.result ? "ready" : "idle";
      }
    }

    return { updateContext, refresh, cancel, snapshot };
  }

  return { create };
});
