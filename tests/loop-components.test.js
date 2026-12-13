const { test } = require("node:test");
const assert = require("node:assert/strict");

const comp = require("../components.js").create(require("../view-model.js"));
const styles = require("../styles.js");

const rows = [
  {
    key: "83", kind: "chapter", badge: "83", name: "巨人洞窟",
    detail: "合众 · 第18章", regionKey: "unova", regionName: "合众",
    localIndex: 18, league: false, indices: [83], sortIndex: 83,
    jump: { kind: "chapter", regionKey: "unova", chapter: 83 },
  },
  {
    key: "L:unova", kind: "league", badge: "L:unova", name: "联盟循环",
    detail: "合众 · 整段联盟", regionKey: "unova", regionName: "合众",
    localIndex: null, league: true, indices: [77], sortIndex: 77,
    jump: { kind: "league", regionKey: "unova", key: "L:unova" },
  },
];

test("loopCurrent：普通章节和联盟循环都渲染为可点击行", () => {
  const html = comp.loopCurrent(rows);
  assert.match(html, /data-loop-jump="chapter"[^>]*data-region="unova"[^>]*data-ch="83"/);
  assert.match(html, /data-loop-jump="league"[^>]*data-region="unova"[^>]*data-loop-key="L:unova"/);
  assert.match(html, /巨人洞窟/);
  assert.match(html, /合众 · 第18章/);
  assert.match(html, /联盟循环/);
  assert.match(html, /合众 · 整段联盟/);
  assert.match(html, /aria-label="在地图中定位巨人洞窟"/);
  assert.doesNotMatch(html, /onclick=|style=/);
});

test("loopCurrent：忙时禁用定位按钮，未知条目不可点击", () => {
  const html = comp.loopCurrent([
    ...rows,
    { key: "bogus", kind: "unknown", badge: "bogus", name: "未知循环",
      detail: "存档里无法识别", regionKey: null, regionName: "", localIndex: null,
      league: false, indices: [], sortIndex: Infinity, jump: null },
  ], true);
  assert.match(html, /disabled/);
  assert.match(html, /未知循环/);
  assert.doesNotMatch(html, /data-loop-jump="chapter"[^>]*disabled[^>]*data-ch="bogus"/);
});

test("loopPreview：显示普通章节、联盟合并和空状态", () => {
  const html = comp.loopPreview(rows);
  assert.match(html, /L:unova/);
  assert.match(html, /联盟循环/);
  assert.match(html, /合并/);
  assert.match(html, /合众 · 整段联盟/);
  assert.match(comp.loopPreview([]), /还没有可应用的章节/);
  assert.doesNotMatch(comp.loopPreview([]), /data-loop-jump/);
});

test("loopErrors：校验错误列表与空状态", () => {
  assert.equal(comp.loopErrors([]), "");
  const html = comp.loopErrors(["索引 83 是「巨人洞窟」，不是「X」", "索引 99 不存在"]);
  assert.match(html, /索引 83/);
  assert.match(html, /索引 99/);
  assert.match(html, /<ul>/);
});

test("loopCurrent：空列表显示当前没有循环章节", () => {
  assert.match(comp.loopCurrent([]), /当前没有循环章节/);
});

test("styles：循环面板为单列且无动画", () => {
  assert.match(styles, /\.loop-view/);
  assert.match(styles, /\.loop-row/);
  assert.match(styles, /\.loop-index\.league/);
  assert.match(styles, /\.panel\[data-screen="loop"\]/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});
