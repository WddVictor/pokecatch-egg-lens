const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../quest.js");
const questData = require("../quest-data.js");
const chapters = require("../dex-source-data.js").chapters;
const regions = require("../engine.js").REGIONS;

const NAMES = {
  92:"鬼斯",93:"鬼斯通",94:"耿鬼",200:"梦妖",429:"梦妖魔",302:"勾魂眼",
  353:"怨影娃娃",354:"诅咒娃娃",355:"夜巡灵",356:"彷徨夜灵",477:"黑夜魔灵",
  292:"脱壳忍者",425:"飘飘球",426:"随风球",478:"雪妖女",479:"洛托姆",
  442:"花岩怪",610:"牙牙",130:"暴鲤龙",105:"嘎啦嘎啦",104:"卡拉卡拉",
  636:"燃烧虫",490:"玛纳霏",
};

const NOW = new Date(2026, 11, 1, 14).getTime(); // 白天
const NIGHT = new Date(2026, 11, 1, 21).getTime();

function makeSave(overrides = {}) {
  return {
    stats: { hatched: 90 },
    items: {},
    dex: {
      92:1,93:1,94:1,200:1,429:1,302:1,353:1,354:1,355:1,356:1,130:1,105:1,
    },
    adv: {
      unlocked: 83,
      chapter: 83,
      badges: ["Maître Sinnoh", "Maître Unys"],
      gifts: { "marowak-ghost": true, "silph-scope": true },
      questFrom: { "egg:490": 77 },
    },
    pension: { eggs: [{}], open: { eggs: 4 } },
    ...overrides,
  };
}

function build(save = makeSave(), options = {}) {
  const quest = create({ data: { pokemon: NAMES }, chapters, regions, questData });
  return quest.build(save, options.now ?? NOW, { weather: options.weather ?? null });
}

test("quest：牙牙显示碎牙进度、ready 和章节跳转", () => {
  const card = build().cards.find((c) => c.id === "axew-nest");
  assert.equal(card.status, "ready");
  assert.deepEqual(card.progress[0], {
    key: "axew-fang", label: "碎牙", current: 0, total: 10, done: false,
  });
  assert.equal(card.locations[0].jump.chapter, 72);
  assert.equal(card.locations[0].regionKey, "unova");
});

test("quest：花岩怪缺 6 只幽灵时 blocked，并列出名字", () => {
  const card = build().cards.find((c) => c.id === "spiritomb");
  assert.equal(card.status, "blocked");
  assert.deepEqual(card.missing.map((m) => m.id).sort((a, b) => a - b),
    [292, 425, 426, 477, 478, 479]);
  assert.equal(card.progress.find((p) => p.key === "ghost").current, 10);
  assert.equal(card.progress.find((p) => p.key === "soul").current, 0);
});

test("quest：洛托姆本体按夜晚/白天切换", () => {
  assert.equal(build().cards.find((c) => c.id === "rotom-tv").status, "conditional");
  assert.equal(build(makeSave(), { now: NIGHT }).cards.find((c) => c.id === "rotom-tv").status, "ready");
});

test("quest：红暴只在已知雷雨时 ready", () => {
  const base = makeSave();
  assert.equal(build(base).cards.find((c) => c.id === "red-gyarados").status, "conditional");
  assert.equal(build(base, { weather: { key: "storm", chapter: 20 } })
    .cards.find((c) => c.id === "red-gyarados").status, "ready");
  assert.equal(build(base, { weather: { key: "sun", chapter: 20 } })
    .cards.find((c) => c.id === "red-gyarados").status, "conditional");
});

test("quest：嘎啦嘎啦已完成", () => {
  assert.equal(build().cards.find((c) => c.id === "marowak-ghost").status, "done");
});

test("quest：没有存档 / 没有任务数据不抛异常", () => {
  assert.deepEqual(build(null).cards, []);
  const quest = create({ data: { pokemon: NAMES }, chapters, regions, questData: null });
  const model = quest.build(makeSave(), NOW, {});
  assert.equal(model.hasData, false);
  assert.deepEqual(model.cards, []);
});

test("quest：data.pokemon 没有的名字用 #id", () => {
  const custom = { quests: [{
    id: "custom", card: "custom", name: "测试", kind: "static", chapter: 72, place: "X",
    species: [610], art: 999, gift: "custom", order: 1, requires: { dex: [999] },
  }] };
  const quest = create({ data: { pokemon: NAMES }, chapters, regions, questData: custom });
  const card = quest.build(makeSave(), NOW, {}).cards[0];
  assert.equal(card.missing[0].name, "#999");
});

test("quest：不修改传入的 save", () => {
  const save = makeSave();
  const before = JSON.stringify(save);
  build(save);
  assert.equal(JSON.stringify(save), before);
});
