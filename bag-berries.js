(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchBagBerries = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STORAGE_KEY = "pokecatch-egg-lens-bag-berries";
  const HOUR = 60 * 60 * 1000;
  const CELL = ".bag-cell.berry[data-k]";

  function create({ storage, berries, now = Date.now }) {
    const families = new Map(Object.entries(berries).map(([key, berry]) => [key, berry.family]));
    let settings = { selected: [], nextAt: 0 };
    let draft = null;
    let unsaved = false;

    function restore() {
      if (unsaved) return;
      try {
        const saved = JSON.parse(storage.getItem(STORAGE_KEY));
        if (!Array.isArray(saved?.selected)) return;
        const byFamily = new Map();
        for (const key of saved.selected) {
          if (families.has(key)) byFamily.set(families.get(key), key);
        }
        const selected = [...byFamily.values()];
        const nextAt = Number.isFinite(saved.nextAt) && saved.nextAt > 0 ? saved.nextAt : now() + HOUR;
        settings = { selected, nextAt: selected.length ? nextAt : 0 };
      } catch {
        // If storage is unavailable, the current page keeps its configuration.
      }
    }

    function save(next) {
      settings = next;
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(next));
        unsaved = false;
      } catch {
        unsaved = true;
      }
    }

    restore();
    return {
      restore,
      snapshot() {
        return { selected: [...(draft ?? settings.selected)], editing: draft !== null, nextAt: settings.nextAt };
      },
      edit() {
        restore();
        draft = new Set(settings.selected);
      },
      toggle(key) {
        if (!draft || !families.has(key) || draft.delete(key)) return;
        for (const selected of draft) {
          if (families.get(selected) === families.get(key)) draft.delete(selected);
        }
        draft.add(key);
      },
      finish() {
        if (!draft) return;
        restore();
        const selected = [...draft];
        const nextAt = selected.length ? settings.nextAt || now() + HOUR : 0;
        save({ selected, nextAt });
        draft = null;
      },
      run(useBerry) {
        restore();
        const { selected, nextAt } = settings;
        const time = now();
        if (draft || !nextAt || time < nextAt) return false;
        // Persist the next due time before clicking, including when stock runs out.
        save({ selected, nextAt: time + HOUR });
        for (const key of selected) useBerry(key);
        return true;
      },
    };
  }

  function watch({ document, storage, berries, itemName, readSave }) {
    const win = document.defaultView;
    const model = create({ storage, berries });
    const timeFormat = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
    let panel;
    const observer = new win.MutationObserver(render);

    function render() {
      if (!panel) return;
      const { selected, editing, nextAt } = model.snapshot();
      let box = panel.querySelector(":scope > .bag-box");
      if (!selected.length && !editing && box?.classList.contains("pel-berry-empty")) {
        box.remove();
        return;
      }
      if (!box && (selected.length || editing)) {
        box = document.createElement("div");
        box.className = "zone-box bag-box pel-berry-empty";
        box.innerHTML = '<div class="zone-head"><b>树果</b></div>';
        panel.append(box);
      }
      const head = box?.querySelector(":scope > .zone-head");
      if (!head) return;
      const cells = [...box.querySelectorAll(CELL)];
      let controls = head.nextElementSibling;
      if (!controls?.matches(".pel-berry-controls")) {
        controls = document.createElement("div");
        controls.className = "pel-berry-controls";
        controls.innerHTML = '<div class="pel-berry-toolbar"><span aria-live="polite"></span>'
          + '<button type="button" class="btn outline small pel-berry-edit"></button></div>'
          + '<div class="pel-berry-unavailable" hidden></div>';
        head.after(controls);
      }
      controls.hidden = !cells.length && !selected.length && !editing;
      controls.querySelector(".pel-berry-edit").textContent = editing ? "完成" : "修改";
      controls.querySelector(".pel-berry-toolbar > span").textContent = editing ? `已选 ${selected.length} 种`
        : nextAt ? `下次自动使用 ${timeFormat.format(nextAt)}` : "自动使用未开启";

      for (const cell of cells) {
        const checked = selected.includes(cell.dataset.k);
        cell.classList.toggle("pel-berry-selected", checked);
        if (editing) {
          cell.setAttribute("role", "checkbox");
          cell.setAttribute("aria-checked", String(checked));
        } else {
          cell.removeAttribute("role");
          cell.removeAttribute("aria-checked");
        }
      }
      const missing = controls.querySelector(".pel-berry-unavailable");
      const visible = new Set(cells.map(cell => cell.dataset.k));
      missing.replaceChildren();
      if (editing) {
        for (const key of selected.filter(key => !visible.has(key))) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "btn outline small";
          button.dataset.pelBerry = key;
          button.setAttribute("role", "checkbox");
          button.setAttribute("aria-checked", "true");
          button.textContent = `✓ ${itemName(key)} · 无库存`;
          missing.append(button);
        }
      }
      missing.hidden = !missing.childElementCount;
    }

    document.addEventListener("click", event => {
      if (!panel?.contains(event.target)) return;
      const { editing } = model.snapshot();
      if (event.target.closest(".pel-berry-edit")) {
        event.stopPropagation();
        if (editing) model.finish();
        else model.edit();
      } else {
        const cell = editing && event.target.closest(CELL + ", [data-pel-berry]");
        if (!cell) return;
        event.stopPropagation();
        model.toggle(cell.dataset.k ?? cell.dataset.pelBerry);
      }
      render();
    }, true);

    function useBerry(key, save, now) {
      if (!(save.items?.[key] > 0)) return;
      // The game rerenders the grid after every use. Look up each button anew.
      const cell = panel.querySelector(`${CELL}[data-k="${key}"]`);
      if (!cell || cell.disabled) return;
      const { family, rank = 0 } = berries[key];
      const active = save.buffs?.[family];
      const appliesHere = active?.side !== "from" || save.link?.side !== "to";
      // The native UI requires confirmation before replacing a stronger berry.
      if (active?.until > now && appliesHere && (berries[active.key]?.rank ?? 0) > rank) return;
      cell.click();
    }

    function poll() {
      const current = document.getElementById("bag-panel");
      if (current !== panel) {
        observer.disconnect();
        panel = current;
        if (panel) observer.observe(panel, { childList: true });
        render();
      }
      const { editing, nextAt } = model.snapshot();
      if (editing || !nextAt || Date.now() < nextAt || !panel?.firstElementChild) return;
      const run = () => {
        if (!panel?.isConnected || document.body.classList.contains("launching") || document.querySelector(".tab-modal")) return;
        const save = readSave();
        const now = Date.now();
        if (save && model.run(key => useBerry(key, save, now))) render();
      };
      const locks = win.navigator.locks;
      if (locks) void locks.request(STORAGE_KEY, { ifAvailable: true }, lock => { if (lock) run(); });
      else run();
    }

    win.addEventListener("storage", event => {
      if (event.key !== STORAGE_KEY) return;
      model.restore();
      render();
    });
    poll();
    return poll;
  }

  return { create, watch };
});
