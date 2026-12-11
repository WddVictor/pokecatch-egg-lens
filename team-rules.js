(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchTeamRules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function create({ data, distinguishShiny = false } = {}) {
    const forms = data?.forms || {};
    const singleBases = new Set(Object.values(forms)
      .filter((form) => form.single)
      .map((form) => form.base));
    const teamApart = data?.config?.teamApart || [];

    function keyOf(mon) {
      const form = forms[mon?.id];
      if (form?.mega) return "mega";
      if (form?.single || singleBases.has(mon?.id)) return `sp:${form?.base ?? mon.id}`;
      return distinguishShiny ? `${mon?.shiny ? "shiny" : "mon"}:${mon?.id}` : String(mon?.id);
    }

    function apart(left, right) {
      return teamApart.some(([id, ids]) =>
        (left?.id === id && ids.includes(right?.id)) || (right?.id === id && ids.includes(left?.id)));
    }

    return { keyOf, apart };
  }

  return { create };
});
