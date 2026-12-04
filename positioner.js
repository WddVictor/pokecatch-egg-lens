(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggPositioner = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEFAULT_KEY = "pokecatch-egg-lens-position";

  function create(options = {}) {
    const storage = options.storage;
    const key = options.key || DEFAULT_KEY;
    const margin = Number.isFinite(options.margin) ? Math.max(0, options.margin) : 18;
    const edgeMargin = Number.isFinite(options.edgeMargin) ? Math.max(0, options.edgeMargin) : 8;
    const gap = Number.isFinite(options.gap) ? Math.max(0, options.gap) : 86;
    const threshold = Number.isFinite(options.threshold) ? Math.max(0, options.threshold) : 5;
    let saved = null;
    let drag = null;

    try {
      const value = JSON.parse(storage && storage.getItem(key) || "null");
      if (value && typeof value.x === "number" && typeof value.y === "number"
        && Number.isFinite(value.x) && Number.isFinite(value.y)
        && value.x >= 0 && value.x <= 1 && value.y >= 0 && value.y <= 1) {
        saved = { x: value.x, y: value.y };
      }
    } catch (error) {
      // 存储不可用时使用默认位置，拖动仍可在当前页面生效。
    }

    function sizeOf(rect) {
      return { width: Math.max(0, rect.width), height: Math.max(0, rect.height) };
    }

    function clamp(position, rect, viewport) {
      const size = sizeOf(rect);
      const minLeft = Math.min(edgeMargin, Math.max(0, viewport.width - size.width));
      const minTop = Math.min(edgeMargin, Math.max(0, viewport.height - size.height));
      const maxLeft = Math.max(minLeft, viewport.width - size.width - edgeMargin);
      const maxTop = Math.max(minTop, viewport.height - size.height - edgeMargin);
      return {
        left: Math.min(maxLeft, Math.max(minLeft, Number.isFinite(position.left) ? position.left : minLeft)),
        top: Math.min(maxTop, Math.max(minTop, Number.isFinite(position.top) ? position.top : minTop)),
      };
    }

    function getPosition(rect, viewport) {
      if (saved) return clamp({ left: saved.x * viewport.width, top: saved.y * viewport.height }, rect, viewport);
      return clamp({
        left: viewport.width - rect.width - margin,
        top: viewport.height - rect.height - gap,
      }, rect, viewport);
    }

    function begin(event, rect) {
      if (event.button !== 0 || event.pointerId == null) return false;
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        dragging: false,
      };
      return true;
    }

    function move(event, rect, viewport) {
      if (!drag || event.pointerId !== drag.pointerId) return null;
      if (!drag.dragging) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < threshold) {
          return { dragging: false };
        }
        drag.dragging = true;
      }
      return {
        dragging: true,
        ...clamp({ left: event.clientX - drag.offsetX, top: event.clientY - drag.offsetY }, rect, viewport),
      };
    }

    function setPosition(position, rect, viewport) {
      const bounded = clamp(position, rect, viewport);
      saved = { x: bounded.left / viewport.width, y: bounded.top / viewport.height };
      try {
        if (storage) storage.setItem(key, JSON.stringify(saved));
      } catch (error) {
        // 仅当前页面保留位置。
      }
      return bounded;
    }

    function end(position, rect, viewport) {
      if (!drag) return false;
      const dragging = drag.dragging;
      drag = null;
      if (dragging && position && rect && viewport) setPosition(position, rect, viewport);
      return dragging;
    }

    function cancel(pointerId) {
      if (pointerId != null && (!drag || drag.pointerId !== pointerId)) return false;
      const dragging = !!(drag && drag.dragging);
      drag = null;
      return dragging;
    }

    return {
      clamp,
      getPosition,
      begin,
      move,
      end,
      setPosition,
      cancel,
      isDragging: () => !!(drag && drag.dragging),
    };
  }

  return { create, DEFAULT_KEY };
});
