(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchChapterRestart = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function refusal(save, state = {}) {
    if (!save) return "没有找到存档";
    const adv = save.adv;
    if (!adv || !Number.isInteger(adv.chapter)) return "没有找到当前章节";
    if (state.roamRunning || state.roamRestarting) return "先停止游走挂机再重开";
    if (adv.event) return "当前在活动中，游戏不提供“重新开始”";
    if (adv.zone) return "当前在区域/传说战中，游戏不提供“重新开始”";
    if (adv.league) return "当前在联盟中，游戏不提供“重新开始”";
    if (adv.tower) return "当前在战斗塔/糖果工厂中，游戏不提供“重新开始”";
    return null;
  }

  return { refusal };
});
