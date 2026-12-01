globalThis.self = globalThis;
const engineModule = require("../engine.js");

const DATA = {
  pokemon: {
    25: { name: "皮卡丘", key: "pikachu" },
    133: { name: "伊布", key: "eevee" },
    132: { name: "百变怪", key: "ditto" },
    172: { name: "皮丘", key: "pichu" },
    489: { name: "霏欧纳", key: "phione" },
    490: { name: "玛纳霏", key: "manaphy", mythical: true },
    137: { name: "多边兽", key: "porygon" },
  },
  evolutions: { 172: [{ to: 25 }] },
};

const NOW = Date.UTC(2026, 11, 1, 13, 14); // Asia/Shanghai 2026-12-01 21:14（周二）
const EGG_GOAL = 240 * 60 * 1000;

function makeSave(opts = {}) {
  const {
    laid = 36, bx = 0, shinyParent = false, eggs = [], items = {}, openEggs = 4,
    mons = [{ mon: { id: 133, shiny: shinyParent } }, { mon: { id: 132 } }],
  } = opts;
  return {
    trainer: { since: "s", id: "1" }, // seed "s:1"
    pension: { mons, eggs, open: { eggs: openEggs }, egg: 0, tick: NOW, laid, bx },
    travel: { to: [] },
    items,
  };
}

const makeEngine = () => engineModule.create(DATA);

module.exports = { engineModule, DATA, NOW, EGG_GOAL, makeSave, makeEngine };
