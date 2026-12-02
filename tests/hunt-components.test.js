const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);

function model(overrides = {}) {
  return {
    ok: true,
    reason: "",
    message: "",
    chapterLabel: "城都 · 愤怒之湖",
    battleShiny: false,
    distanceText: "还差 37 场普通野外",
    nodeText: "往后第 9 个野外节点 · 愤怒之湖",
    rateText: "1/2048",
    rateNote: "图鉴集齐 ×2 · 星桃果 ×2 → 1/512",
    sourceText: "",
    note: "只做预测，不会点击游戏。",
    ...overrides,
  };
}

test("huntPanel：章节、距离、节点、闪光率与只读提示", () => {
  const html = comp.huntPanel(model());
  assert.match(html, /class="hunt" data-state="ok"/);
  assert.match(html, /当前/);
  assert.match(html, /城都 · 愤怒之湖/);
  assert.match(html, /还差 37 场普通野外/);
  assert.match(html, /往后第 9 个野外节点 · 愤怒之湖/);
  assert.match(html, /1\/2048/);
  assert.match(html, /图鉴集齐 ×2 · 星桃果 ×2 → 1\/512/);
  assert.match(html, /只做预测，不会点击游戏。/);
});

test("huntPanel：当前战斗就是闪时不显示下一只", () => {
  const html = comp.huntPanel(model({ battleShiny: true, distanceText: "", nodeText: "" }));
  assert.match(html, /当前这只就是闪/);
  assert.doesNotMatch(html, /下一只闪/);
  assert.doesNotMatch(html, /hunt-next/);
});

test("huntPanel：本章不足与回退来源", () => {
  const html = comp.huntPanel(model({
    nodeText: "本章还剩 12 场普通野外，下一只闪在更后面",
    sourceText: "存档没有 wildN，按战斗次数估算",
  }));
  assert.match(html, /本章还剩 12 场普通野外，下一只闪在更后面/);
  assert.match(html, /存档没有 wildN，按战斗次数估算/);
});

test("huntPanel：不可用状态文案", () => {
  assert.match(comp.huntPanel({ ok: false, reason: "no-save", message: "没有找到存档" }), /没有找到存档/);
  assert.match(comp.huntPanel({ ok: false, reason: "special", message: "巡猎只在普通章节有效" }), /巡猎只在普通章节有效/);
  assert.match(comp.huntPanel({ ok: false, reason: "scan-limit", message: "5 万场内没有算到闪光" }), /5 万场内没有算到闪光/);
});

test("huntPanel：转义且没有内联事件或样式", () => {
  const html = comp.huntPanel(model({
    chapterLabel: '<img src=x onerror=alert(1)>',
    distanceText: '<b>37</b>',
    nodeText: '<svg onload=alert(2)>',
    rateNote: '<em onmouseover=alert(3)>',
    sourceText: '<b>source</b>',
  }));
  assert.match(html, /&lt;img/);
  assert.match(html, /&lt;b&gt;37/);
  assert.match(html, /&lt;svg/);
  assert.match(html, /&lt;em/);
  assert.match(html, /&lt;b&gt;source/);
  assert.doesNotMatch(html, /<[^>]*\son\w+=/i);
  assert.doesNotMatch(html, /<[^>]*\sstyle=/i);
});

test("huntPanel：空模型不抛错", () => {
  const html = comp.huntPanel({});
  assert.match(html, /没有找到存档/);
});
