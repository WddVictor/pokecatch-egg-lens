(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchHuntNodeHistory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function create() {
    let chapterIndex = null;
    let signatures = [];
    let snapshots = new Map();

    function reset() {
      chapterIndex = null;
      signatures = [];
      snapshots = new Map();
    }

    // Battle state changes while the chapter's generated nodes stay the same.
    // Compare stable generation fields, not object identity or the current battle.
    function signature(node) {
      if (!node || typeof node !== "object") return JSON.stringify(node);
      const identity = {};
      for (const key of Object.keys(node).sort()) {
        if (key === "battle" || key === "enemies" || key === "caught") continue;
        identity[key] = node[key];
      }
      return JSON.stringify(identity);
    }

    function merge(input) {
      const rawNodes = Array.isArray(input.rawNodes) ? input.rawNodes : [];
      const incoming = Array.isArray(input.nodes) ? input.nodes : [];
      const nextSignatures = rawNodes.map(signature);
      if (chapterIndex !== input.chapterIndex
        || nextSignatures.length < signatures.length
        || nextSignatures.some((value, index) => value !== signatures[index])) {
        reset();
      }
      chapterIndex = input.chapterIndex;
      signatures = nextSignatures;

      for (const node of incoming) {
        if (!node || !Number.isInteger(node.index) || node.index < 0 || node.index >= rawNodes.length) continue;
        const key = `${input.chapterIndex}:${node.index}`;
        const previous = node.index < input.currentIndex || !node.main ? snapshots.get(key) : null;
        // Only passed nodes inherit missing display data. A fresh card's
        // ordinary state must not be overwritten by a previous shiny battle.
        const enriched = { ...node };
        if (previous) {
          for (const field of ["main", "speciesId", "sub", "status", "statusText", "shiny", "estimated", "n", "targetProbability"]) {
            if (!enriched[field] && previous[field]) enriched[field] = previous[field];
          }
          if ((!Array.isArray(enriched.detail) || !enriched.detail.length) && previous.detail) {
            enriched.detail = previous.detail;
          }
        }
        snapshots.set(key, { ...enriched, key, detail: Array.isArray(enriched.detail) ? [...enriched.detail] : [] });
      }

      let currentTagSeen = false;
      let nextTagSeen = false;
      return rawNodes.map((raw, index) => {
        const saved = snapshots.get(`${input.chapterIndex}:${index}`) || {};
        const past = index < input.currentIndex;
        const fresh = index >= input.currentIndex
          && incoming.some((node) => node && node.index === index);
        let tag = past ? null : saved.tag || null;
        if (tag === "current") {
          if (!fresh || index !== input.currentIndex || currentTagSeen) tag = null;
          else currentTagSeen = true;
        }
        if (tag === "next") {
          if (!fresh || nextTagSeen) tag = null;
          else nextTagSeen = true;
        }
        return {
          key: `${input.chapterIndex}:${index}`,
          index,
          step: index + 1,
          type: raw && raw.type || "unknown",
          place: raw && raw.name || "",
          ...saved,
          main: saved.main || TYPE_NAMES[raw && raw.type] || (raw && raw.type) || "节点",
          sub: saved.sub || "",
          detail: Array.isArray(saved.detail) ? [...saved.detail] : [],
          status: saved.status || null,
          statusText: saved.statusText || "",
          shiny: !!saved.shiny,
          estimated: !!saved.estimated,
          n: saved.n == null ? null : saved.n,
          targetProbability: saved.targetProbability || "",
          past,
          tag,
        };
      });
    }

    return { merge, reset };
  }

  const TYPE_NAMES = {
    wild: "野生", trainer: "训练家", gym: "道馆", item: "道具", heal: "回复",
    npcTrade: "交换", gift: "礼物", riddle: "谜题", static: "定点", event: "活动", way: "秘道",
  };

  return { create, TYPE_NAMES };
});
