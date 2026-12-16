(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggView = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function classify(row) {
    const eff = row.effective || row.natural;
    const parentShiny = !!(eff && eff.parent && eff.parent.mon && eff.parent.mon.shiny);
    const appliedByPending = !!row.appliedByPending;
    const naturalShiny = !!(row.natural && row.natural.shiny);
    const berryShiny = !!(row.berry && row.berry.shiny);
    const needsFeed = berryShiny && !naturalShiny && !appliedByPending;
    // 颜色表示亲本类型：自然闪或喂果才闪都要上色（Spec §6.1），普通蛋无色。
    const anyShiny = !!(eff && eff.shiny) || naturalShiny || berryShiny;
    const color = anyShiny ? (parentShiny ? "gold" : "red") : null;
    return { color, needsFeed, appliedByPending };
  }

  const clockFormat = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const weekdayFormat = new Intl.DateTimeFormat("zh-CN", { weekday: "short" });

  function formatClock(ms) {
    return clockFormat.format(new Date(ms));
  }

  function formatWeekdayTime(ms) {
    return weekdayFormat.format(new Date(ms)) + " " + formatClock(ms);
  }

  function formatRemain(ms) {
    if (ms == null || !Number.isFinite(ms)) return "—";
    if (ms <= 0) return "可孵化";
    const totalMinutes = Math.floor(ms / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h ? `${h}小时${m}分` : `${m}分`;
  }

  return { classify, formatClock, formatWeekdayTime, formatRemain };
});
