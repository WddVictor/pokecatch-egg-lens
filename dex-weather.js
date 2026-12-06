(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchDexWeather = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const HOUR = 3600000;
  const HORIZON_SLOTS = 24;

  function create({ model, now = Date.now(), live = null } = {}) {
    const atCache = new Map();
    const nextCache = new Map();

    const modelAt = (chapter, time) => {
      try {
        return model && model.weather && typeof model.weather.chapterAt === "function"
          ? model.weather.chapterAt(chapter, time)
          : undefined;
      } catch (error) {
        return undefined;
      }
    };

    const at = (chapter) => {
      if (!Number.isInteger(chapter)) return undefined;
      if (atCache.has(chapter)) return atCache.get(chapter);
      let result;
      if (live && live.valid && chapter === live.chapter) {
        result = { key: live.key == null ? null : live.key, source: "live" };
      } else {
        const key = modelAt(chapter, now);
        result = key === undefined ? undefined : { key, source: "model" };
      }
      atCache.set(chapter, result);
      return result;
    };

    const next = (chapter, keys) => {
      const list = Array.isArray(keys) ? keys.filter(Boolean) : [];
      if (!Number.isInteger(chapter) || !list.length) return null;
      const cacheKey = `${chapter}|${list.slice().sort().join(",")}`;
      if (nextCache.has(cacheKey)) return nextCache.get(cacheKey);
      let result = null;
      const start = Math.floor(now / HOUR) + 1;
      for (let index = 0; index < HORIZON_SLOTS; index++) {
        const slot = start + index;
        const key = modelAt(chapter, slot * HOUR);
        if (key === undefined) { result = undefined; break; }
        if (list.includes(key)) { result = { at: slot * HOUR, key }; break; }
      }
      nextCache.set(cacheKey, result);
      return result;
    };

    return { at, next };
  }

  function pickConditions({ snapshot, snapshotChapter, chapter } = {}) {
    if (!snapshot || !Object.keys(snapshot).length) return {};
    return snapshotChapter === chapter ? snapshot : {};
  }

  return { create, pickConditions };
});
