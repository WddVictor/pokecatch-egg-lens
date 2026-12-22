(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./training.js"), require("./save-signature.js"));
  } else {
    root.PokecatchTrainingController = factory(root.PokecatchTraining, root.PokecatchSaveSignature);
  }
})(typeof self !== "undefined" ? self : this, function (training, signatures) {
  const { mons } = signatures.create();

  function keyOf({ tab, build, target, tier, tiers, conditions, save }) {
    // Normal scans ignore sub-cap members. Every one of them can change a training result.
    return JSON.stringify([tab, build, target, tier, tiers, conditions, mons(save?.mons)]);
  }

  function create(notify = () => {}) {
    const cache = new Map();
    let state = { status: "idle", target: "", tier: 0 };
    let selected = [...training.tiers];
    let active;

    function snapshot(currentKey) {
      const { key, ...view } = state;
      if (key && currentKey && currentKey(selected, view.target, view.tier) !== key) view.status = "stale";
      if (view.status === "stale") {
        delete view.result;
        delete view.error;
      }
      return { ...view, tiers: [...selected] };
    }

    function select(tiers) {
      if (active) return;
      selected = training.tiers.filter(key => tiers.includes(key));
      if (state.status === "ready") state = { status:"stale", target:state.target, tier:state.tier };
    }

    function cancel() {
      if (!active) return;
      active.abort();
      active = null;
      state = { status: "idle", target: "", tier: 0 };
    }

    async function run({ target = "", tier = 0, key, compute }) {
      if (active) return snapshot();
      const task = new AbortController();
      active = task;
      state = { status:"running", target, tier };
      const onProgress = progress => {
        if (active !== task) return;
        state.progress = progress;
        notify();
      };
      let id;
      try {
        if (!selected.length) throw new Error("请至少选择一种稀有度");
        id = key(selected);
        const cached = cache.has(id);
        const result = cached ? cache.get(id) : await compute({ signal:task.signal, tiers:[...selected], onProgress });
        task.signal.throwIfAborted();
        if (!Array.isArray(result?.level) || !Array.isArray(result?.rank)) throw new Error("未返回有效的养成结果");
        cache.delete(id);
        cache.set(id, result);
        if (cache.size > 4) cache.delete(cache.keys().next().value);
        state = { status:"ready", target, tier, result, key:id };
        return { ...snapshot(), cached };
      } catch (error) {
        if (active !== task) return { status: "cancelled" };
        state = { status:"error", target, tier, key:id, error:error.message || "养成评估失败" };
        return snapshot();
      } finally {
        if (active === task) active = null;
      }
    }

    return { snapshot, select, run, cancel };
  }
  return { create, keyOf };
});
