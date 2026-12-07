(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchTeamFill = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function plan({ target, current, capacity, available, keyOf, conflicts, allowPartial = false } = {}) {
    const add = Array.isArray(target) ? [...target] : [];
    const clear = Array.isArray(current) ? [...current] : [];
    if (!add.length) return { ok: false, reason: "empty" };
    if (!allowPartial && add.length !== capacity) {
      return { ok: false, reason: "count", expected: capacity, actual: add.length };
    }
    if (add.length > capacity) return { ok: false, reason: "count", expected: capacity, actual: add.length };
    if (new Set(add).size !== add.length) return { ok: false, reason: "duplicate" };
    if (available) {
      const missing = add.filter((uid) => !available.has(uid));
      if (missing.length) return { ok: false, reason: "missing", missing };
    }
    if (keyOf) {
      const keys = add.map((uid) => keyOf(uid));
      if (new Set(keys).size !== keys.length) return { ok: false, reason: "duplicate-key" };
    }
    if (conflicts) {
      for (let left = 0; left < add.length; left++) {
        for (let right = left + 1; right < add.length; right++) {
          if (conflicts(add[left], add[right])) {
            return { ok: false, reason: "conflict", left: add[left], right: add[right] };
          }
        }
      }
    }
    if (add.length === clear.length && add.every((uid, index) => uid === clear[index])) {
      return { ok: true, unchanged: true, clear: [], add: [] };
    }
    return { ok: true, unchanged: false, clear, add };
  }

  return { plan };
});
