const { test } = require("node:test");
const assert = require("node:assert/strict");
const comp = require("../components.js").create(require("../view-model.js"));

const card = (overrides = {}) => ({
  id: "axew-nest", card: "axew-nest", name: "牙牙", number: "610", artId: 610,
  kind: "static", shiny: false, status: "ready", statusLabel: "现在能做",
  statusReason: "去刷碎牙", progress: [{ key: "axew-fang", label: "碎牙", current: 0, total: 10, done: false }],
  chips: [{ kind: "phase", label: "现在：夜晚", state: "active" }],
  next: "集满 10 个碎牙后进洞会遇到牙牙。", detail: "",
  locations: [{ chapter: 72, place: "吹寄洞穴", regionKey: "unova", regionName: "合众",
    chapterName: "喷射徽章", jump: { regionKey: "unova", chapter: 72 }, jumpBlocked: null }],
  missing: [], entries: [], doneCount: 0, totalCount: 1,
  ...overrides,
});

const model = (cards) => ({
  hasSave: true, hasData: true,
  counts: { ready: 1, conditional: 1, blocked: 1, done: 1 },
  cards,
});

test("quest components：状态筛选和可展开的 ready 卡", () => {
  const html = comp.questChecklist(model([card()]));
  assert.match(html, /role="group" aria-label="任务状态"/);
  assert.match(html, /现在能做/);
  assert.match(html, /data-quest-filter="ready"[^>]*>可做 1/);
  assert.match(html, /data-quest-group="ready"/);
  assert.match(html, /#610/);
  assert.match(html, /牙牙/);
  assert.match(html, /data-quest-entries="axew-nest" hidden>.*去刷碎牙/);
  assert.match(html, /集满 10 个碎牙/);
  assert.match(html, /data-dex-jump/);
  assert.match(html, /data-ch="72"/);
  assert.match(html, /data-label="合众 · 喷射徽章"/);
  assert.match(html, /value="0"/);
  assert.match(html, /max="10"/);
});

test("quest components：缺失前置是可点击按钮，展开形态卡", () => {
  const spiritomb = card({
    id: "spiritomb", name: "花岩怪", status: "blocked", statusLabel: "前置未完成",
    missing: [{ id: 477, name: "黑夜魔灵", regionKey: "sinnoh" }],
    progress: [
      { key: "ghost", label: "幽灵", current: 10, total: 16, done: false },
      { key: "soul", label: "灵魂", current: 0, total: 108, done: false },
    ],
  });
  const forms = card({
    id: "rotom-forms", name: "洛托姆（5 形态）", status: "conditional",
    statusLabel: "等条件", entries: [card({ id: "rotom-fan", name: "旋转洛托姆" })],
    progress: [{ key: "forms", label: "形态", current: 0, total: 5, done: false }],
  });
  const html = comp.questChecklist(model([spiritomb, forms]));
  assert.match(html, /data-quest-dex="477"/);
  assert.match(html, /data-region="sinnoh"/);
  assert.match(html, /data-name="黑夜魔灵"/);
  assert.match(html, /data-quest-toggle="rotom-forms"/);
  assert.match(html, /data-quest-entries="rotom-forms"/);
  assert.match(html, /旋转洛托姆/);
});

test("quest components：章节未开禁用地图，未开始的蛋显示未开始", () => {
  const locked = card({
    id: "egg:490", name: "玛纳霏蛋", status: "blocked", statusLabel: "前置未完成",
    progress: [{ key: "egg", label: "孵蛋", current: 0, total: 20, done: false, started: false }],
    locations: [{
      chapter: 58, place: "220号水路", regionKey: "sinnoh", regionName: "神奥",
      chapterName: "灯塔徽章", jump: null, jumpBlocked: "章节未开",
    }],
  });
  const html = comp.questChecklist(model([locked]));
  assert.match(html, /未开始/);
  assert.match(html, /disabled/);
  assert.match(html, /章节未开/);
});

test("quest components：转义、无内联事件/样式、空态", () => {
  const html = comp.questChecklist(model([card({ name: "A&B <x>" })]));
  assert.match(html, /A&amp;B &lt;x&gt;/);
  assert.doesNotMatch(html, /\son\w+=/i);
  assert.doesNotMatch(html, /\sstyle=/i);
  assert.match(comp.questChecklist({ hasSave: false }), /没有找到可读取的本地存档/);
  assert.match(comp.questChecklist({ hasSave: true, hasData: false }), /任务数据读取失败/);
});

test("quest components：异色只作为 chip 出现，卡片不复用 quest-badge", () => {
  const html = comp.questChecklist(model([card({
    shiny: true,
    chips: [{ kind: "shiny", label: "异色", state: "met" }],
  })]));
  assert.equal((html.match(/异色/g) || []).length, 1);
  assert.doesNotMatch(html, /class="quest-badge"/);
});

test("quest components：玛纳霏后续显示领取水路和已领取的蛋", () => {
  const { create } = require("../quest.js");
  const quest = create({
    questData: require("../quest-data.js"),
    chapters: require("../dex-source-data.js").chapters,
  });
  const key = "egg:490:shiny";
  const save = {
    adv: { chapter: 65, unlocked: 65, badges: ["Maître Sinnoh"], gifts: {}, questFrom: { [key]: 20 } },
    mons: [{ id: 490, uid: "manaphy", shiny: true }],
    road: ["manaphy"],
    dex: { 490: { caught: 1, shiny: true } },
    stats: { hatched: 120 },
  };
  const render = () => comp.questChecklist(model(quest.build(save).cards.filter((entry) => entry.id === key)));
  const ready = render();
  assert.match(ready, /data-id="egg:490:shiny" data-status="ready"/);
  assert.match(ready, /水路拾取道具/);
  for (const chapter of [58, 59, 65]) assert.match(ready, new RegExp('data-ch="' + chapter + '"'));

  save.adv.gifts[key] = "plain";
  const done = render();
  assert.match(done, /data-id="egg:490:shiny" data-status="done"/);
  assert.match(done, /已领取普通玛纳霏蛋/);
  assert.doesNotMatch(done, /异色/);
});
