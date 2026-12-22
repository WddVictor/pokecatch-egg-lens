(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggPanelResizer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEFAULT_KEY = "pokecatch-egg-lens-panel-size";
  const SCREENS = new Set(["eggs", "dex", "quest", "roam", "hunt", "recommend", "loop", "growth"]);
  const MIN_WIDTH = 280;
  const MIN_HEIGHT = 160;
  const EDGE = 8;

  function create(options = {}) {
    const storage = options.storage;
    const key = options.key || DEFAULT_KEY;
    let saved = {};
    let drag = null;

    try {
      const value = JSON.parse(storage && storage.getItem(key) || "null");
      if (value && typeof value === "object" && !Array.isArray(value)) {
        for (const screen of SCREENS) {
          const size = value[screen];
          if (size && Number.isFinite(size.width) && size.width > 0
            && Number.isFinite(size.height) && size.height > 0) {
            saved[screen] = { width: size.width, height: size.height };
          }
        }
      }
    } catch (error) {
      // 存储不可用时仍允许本次页面调整。
    }

    function persist() {
      try {
        if (storage) storage.setItem(key, JSON.stringify(saved));
      } catch (error) {
        // 本次页面继续保留尺寸。
      }
    }

    function constrain(rect, viewport) {
      const maxWidth = Math.max(0, viewport.width - EDGE * 2);
      const maxHeight = Math.max(0, viewport.height - EDGE * 2);
      return {
        left: rect.left,
        top: rect.top,
        width: Math.round(Math.min(maxWidth, Math.max(Math.min(MIN_WIDTH, maxWidth), rect.width))),
        height: Math.round(Math.min(maxHeight, Math.max(Math.min(MIN_HEIGHT, maxHeight), rect.height))),
      };
    }

    function sizeFor(screen, rect, viewport) {
      if (!SCREENS.has(screen)) return null;
      const source = saved[screen] || rect;
      const size = constrain({ left: 0, top: 0, ...source }, viewport);
      return { width: size.width, height: size.height };
    }

    function applySavedSize(screen, rect, viewport) {
      if (!SCREENS.has(screen) || !saved[screen]) return null;
      return constrain({ ...rect, ...saved[screen] }, viewport);
    }

    function startResize(event, rect, viewport) {
      if (event.button !== 0 || event.pointerId == null) return false;
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        rect: constrain(rect, viewport),
      };
      return true;
    }

    function resize(event, viewport) {
      if (!drag || event.pointerId !== drag.pointerId) return null;
      return constrain({
        ...drag.rect,
        width: drag.rect.width + event.clientX - drag.startX,
        height: drag.rect.height + event.clientY - drag.startY,
      }, viewport);
    }

    function finishResize(screen, rect, viewport) {
      if (!drag || !SCREENS.has(screen)) return null;
      drag = null;
      const next = constrain(rect, viewport);
      saved[screen] = { width: next.width, height: next.height };
      persist();
      return next;
    }

    function cancelResize(pointerId) {
      if (!drag || (pointerId != null && drag.pointerId !== pointerId)) return false;
      drag = null;
      return true;
    }

    function clearSavedSize(screen) {
      if (!SCREENS.has(screen)) return false;
      delete saved[screen];
      persist();
      return true;
    }

    function keyboardResize(screen, rect, key, shiftKey, viewport) {
      if (!SCREENS.has(screen)) return null;
      const delta = shiftKey ? 64 : 16;
      const movement = {
        ArrowLeft: [-delta, 0],
        ArrowRight: [delta, 0],
        ArrowUp: [0, -delta],
        ArrowDown: [0, delta],
      }[key];
      if (!movement) return null;
      const next = constrain({ ...rect, width: rect.width + movement[0], height: rect.height + movement[1] }, viewport);
      saved[screen] = { width: next.width, height: next.height };
      persist();
      return next;
    }

    return {
      sizeFor,
      applySavedSize,
      hasSavedSize: (screen) => SCREENS.has(screen) && !!saved[screen],
      startResize,
      resize,
      finishResize,
      cancelResize,
      clearSavedSize,
      keyboardResize,
    };
  }

  return { create, DEFAULT_KEY };
});
