(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PokecatchDexForms = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const COLLECTIBLE_BASES = new Set([172, 412, 413, 422, 423, 479, 666, 669, 670, 671, 676, 678, 710, 711]);
  const CANDIDATE_BASES = new Set([201, 585, 586]);
  const UNOWN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ?!".split("");

  function matches(mon, formId) {
    return !!mon && (mon.id === formId || mon.form === formId);
  }

  function hasMon(entries, formId) {
    if (!Array.isArray(entries)) return false;
    return entries.some((entry) => {
      if (!entry || typeof entry !== "object") return false;
      if (matches(entry, formId) || matches(entry.mon, formId)) return true;
      return Array.isArray(entry.mons) && entry.mons.some((mon) => matches(mon, formId));
    });
  }

  function create({ data, wildData, questData } = {}) {
    const pokemon = (data && data.pokemon) || {};
    const questByArt = new Map();
    for (const quest of (questData && questData.quests) || []) {
      if (quest && Number.isInteger(quest.art)) questByArt.set(quest.art, quest);
    }

    const list = [];
    const byId = new Map();

    function add(entry) {
      list.push(entry);
      byId.set(entry.id, entry);
    }

    for (const form of (wildData && wildData.forms) || []) {
      const quest = questByArt.get(form.id);
      const baseName = pokemon[form.base]?.name || `#${form.base}`;
      const name = quest?.name || data?.forms?.[form.id]?.name || `${baseName} · ${form.form}`;
      add({
        id: form.id,
        base: form.base,
        slug: form.slug,
        name,
        label: name,
        collectible: COLLECTIBLE_BASES.has(form.base),
        candidate: CANDIDATE_BASES.has(form.base),
        unown: false,
      });
    }

    const unownIds = (wildData && wildData.unown && wildData.unown.ids) || [];
    const unownLetters = wildData?.unown?.letters || UNOWN_LETTERS;
    unownIds.forEach((id, index) => {
      const letter = unownLetters[index];
      if (!letter) return;
      const name = `未知图腾 ${letter}`;
      add({
        id,
        base: 201,
        slug: `unown-${letter}`,
        name,
        label: name,
        collectible: false,
        candidate: true,
        unown: true,
        letter,
      });
    });

    const families = new Map();
    for (const entry of list) {
      if (!families.has(entry.base)) families.set(entry.base, []);
      families.get(entry.base).push(entry);
    }

    function familyOf(baseId) {
      return families.get(baseId) || [];
    }

    function label(formId) {
      const entry = byId.get(formId);
      if (entry) return entry.label;
      return pokemon[formId]?.name || `#${formId}`;
    }

    function baseOf(formId) {
      const entry = byId.get(formId);
      return entry ? entry.base : formId;
    }

    function isForm(id) {
      return byId.has(id);
    }

    function owned(formId, save) {
      const entry = byId.get(formId);
      if (!entry) return "unknown";
      const state = save || {};
      if (state.dex && state.dex[formId]) return true;
      const gifts = state.adv && state.adv.gifts;
      if (gifts && gifts[entry.slug]) return true;
      if (hasMon(state.mons, formId)
        || hasMon(state.pension && state.pension.mons, formId)
        || hasMon(state.under && state.under.slots, formId)) return true;
      if (questByArt.has(formId)) return false;
      return "unknown";
    }

    return { list, families, familyOf, label, baseOf, isForm, owned };
  }

  return { create };
});
