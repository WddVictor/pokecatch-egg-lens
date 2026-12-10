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

test("huntPanel：章节节点进度与剩余时间", () => {
  const html = comp.huntPanel(model({ chapterText: "本章节点 21/34 · 剩 13 · 约 6 分钟" }));
  assert.match(html, /class="hunt-chapter-eta"/);
  assert.match(html, /本章节点 21\/34 · 剩 13 · 约 6 分钟/);
  assert.doesNotMatch(comp.huntPanel(model()), /hunt-chapter-eta/);
});

test("huntPanel：不喂果与喂果概率常显，当前项带 tag", () => {
  const plain = comp.huntPanel(model({
    rateOptions: [
      { key: "plain", label: "不喂果", text: "1/2048", active: true },
      { key: "berry", label: "喂星桃果", text: "1/1024", active: false },
    ],
  }));
  assert.match(plain, /不喂果/);
  assert.match(plain, /1\/2048/);
  assert.match(plain, /喂星桃果/);
  assert.match(plain, /1\/1024/);
  assert.match(plain, /data-active="true"/);
  assert.match(plain, />当前</);

  const berry = comp.huntPanel(model({
    rateOptions: [
      { key: "plain", label: "不喂果", text: "1/2048", active: false },
      { key: "berry", label: "喂星桃果", text: "1/1024", active: true },
    ],
  }));
  assert.match(berry, /hunt-rate-opt" data-active="true"/);
  assert.match(berry, />当前</);
});

test("huntPanel：当前战斗就是闪时不显示下一只", () => {
  const html = comp.huntPanel(model({ battleShiny: true, distanceText: "", nodeText: "" }));
  assert.match(html, /当前这只就是闪/);
  assert.doesNotMatch(html, /下一只闪/);
  assert.doesNotMatch(html, /hunt-next/);
});

test("huntPanel：当前群聚战显示已生成数量与闪光数量", () => {
  const html = comp.huntPanel(model({
    battleShiny: true,
    battleHorde: { size: 5, shinyCount: 2 },
    distanceText: "",
  }));
  assert.match(html, /当前群聚战 · 5 只 · 2 只闪光/);
  assert.doesNotMatch(html, /当前这只就是闪/);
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

test("huntPanel：目标闪主卡显示概率与 ETA", () => {
  const html = comp.huntPanel(model({
    target: { id: 263, name: "蛇纹熊", number: "263" },
    targetShiny: {
      n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟",
      place: "Route 104", baseName: "蛇纹熊", baseId: 263, level: 3,
      probabilityText: "74%", certainty: false, stages: [{ name: "直冲熊", p: 0.26 }],
    },
    nextShinyOptions: [
      { key: "plain", label: "不喂果", active: true, n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟", inRun: true, place: "Route 104", baseName: "蛇纹熊", level: 3 },
      { key: "berry", label: "喂星桃果", active: false, n: 73370, distanceText: "还差 6 场", etaText: "约 3 分钟", inRun: true, place: "Route 104", baseName: "蛇纹熊", level: 3 },
    ],
    nodes: [{ step: 5, type: "wild", main: "蛇纹熊", sub: "Lv.3 · N 73376 · 目标 74%", shiny: true, tag: null }],
  }));
  assert.match(html, /目标闪/);
  assert.match(html, /蛇纹熊/);
  assert.match(html, /目标概率 74%/);
  assert.match(html, /约 6 分钟/);
  assert.match(html, /class="hunt-node-cell"/);
  assert.match(html, /data-shiny="true"/);
  assert.match(html, /目标 74%/);
});

test("huntPanel：节点网格显示野生/训练家/道具/回复", () => {
  const html = comp.huntPanel(model({
    nodes: [
      { step: 5, type: "wild", main: "蛇纹熊", sub: "Lv.3 · N 73376", shiny: false, tag: null },
      { step: 6, type: "trainer", main: "训练家", sub: "Lv.22–23", shiny: false, tag: null },
      { step: 7, type: "item", main: "道具", sub: "金钱 41% · 橙橙果 25%", shiny: false, tag: null },
      { step: 8, type: "heal", main: "回复", sub: "", shiny: false, tag: null },
    ],
  }));
  assert.match(html, /本章节点/);
  assert.match(html, /训练家/);
  assert.match(html, /Lv\.22–23/);
  assert.match(html, /金钱 41% · 橙橙果 25%/);
  assert.match(html, />回复</);
  assert.match(html, /data-type="wild"/);
  assert.match(html, /data-type="trainer"/);
  assert.match(html, /data-type="item"/);
  assert.match(html, /data-type="heal"/);
});

test("huntPanel：本轮没有目标闪时明确说明，不假装即将到来", () => {
  const html = comp.huntPanel(model({
    target: { id: 25, name: "皮卡丘", number: "025" },
    targetShiny: null,
    nextShinyOptions: [
      { key: "plain", label: "不喂果", active: true, n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟", inRun: true, place: "Route 104", baseName: "蛇纹熊", level: 3 },
    ],
    nodes: [],
  }));
  assert.match(html, /本轮内没有已知目标闪/);
  assert.doesNotMatch(html, /即将到来/);
});

test("huntPanel：群聚估算的野生节点带星号与说明", () => {
  const html = comp.huntPanel(model({
    nodes: [
      {
        key: "101:10", index: 10, step: 11, type: "wild", speciesId: 168,
        main: "阿利多斯", estimated: true, tag: "next", shiny: true,
        sub: "Lv.100 · N 102596",
        detail: ["地点：Safari des Amis", "按普通战估算，群聚可能替换"],
      },
    ],
  }));
  const tile = html.match(/<button class="hunt-node-cell"[^>]*data-key="101:10"[^>]*>[\s\S]*?<\/button>/)?.[0];
  assert.ok(tile, "节点使用原生按钮");
  assert.match(tile, /data-estimated="true"/);
  assert.match(tile, /data-shiny="true"/);
  assert.match(tile, /aria-description="下一只 · 估算 · 闪光"/);
  assert.match(tile, /阿利多斯<span class="hunt-node-est"/);
  assert.match(html, /按普通战估算，群聚可能替换/);
});

test("huntPanel：下一只闪显示不喂果/喂果两档、精确 N 与位置", () => {
  const inside = comp.huntPanel(model({
    target: { id: 25, name: "皮卡丘", number: "025" },
    targetShiny: null,
    nextShinyOptions: [
      { key: "plain", label: "不喂果", active: true, recommended: false, n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟", inRun: true, place: "Route 104", baseName: "蛇纹熊", level: 3 },
      { key: "berry", label: "喂星桃果", active: false, recommended: true, n: 73370, distanceText: "还差 6 场", etaText: "约 3 分钟", inRun: true, place: "Route 104", baseName: "蛇纹熊", level: 3 },
    ],
    nextShinyAdvice: "喂星桃果可提前 6 场",
    nodes: [],
  }));
  assert.match(inside, /不喂果/);
  assert.match(inside, /喂星桃果/);
  assert.match(inside, /N 73376/);
  assert.match(inside, /N 73370/);
  assert.match(inside, /在列表中 · Route 104 · 蛇纹熊 Lv\.3/);
  assert.match(inside, /data-active="true"/);
  assert.match(inside, /hunt-next-rec/);
  assert.match(inside, /喂星桃果可提前 6 场/);
  assert.match(inside, /hunt-next-advice/);

  const outside = comp.huntPanel(model({
    target: null,
    targetShiny: null,
    nextShinyOptions: [
      { key: "plain", label: "不喂果", active: true, n: 90000, distanceText: "还差 2000 场", etaText: "约 2 小时", inRun: false, place: "", baseName: "", level: null },
    ],
    nodes: [],
  }));
  assert.match(outside, /N 90000/);
  assert.match(outside, /本轮内到不了/);

  const same = comp.huntPanel(model({
    target: null,
    targetShiny: null,
    nextShinyOptions: [
      { key: "plain", label: "不喂果", active: true, recommended: true, n: 82244, distanceText: "还差 850 场", etaText: "约 50 分钟", inRun: false, place: "", baseName: "", level: null },
      { key: "berry", label: "喂星桃果", active: false, recommended: false, n: 82244, distanceText: "还差 850 场", etaText: "约 50 分钟", inRun: false, place: "", baseName: "", level: null },
    ],
    nextShinyAdvice: "下一只闪相同，喂果不会提前，建议先不喂",
    nodes: [],
  }));
  assert.match(same, /建议先不喂/);
  assert.match(same, /推荐/);
});

test("huntPanel：群聚解锁后下一只闪仍显示 N，但标记为估算", () => {
  const html = comp.huntPanel(model({
    target: null,
    targetShiny: null,
    nextShinyEstimated: true,
    nextShinyOptions: [
      { key: "plain", label: "不喂果", active: true, n: 103396, distanceText: "还差 788 场", etaText: "约 5 小时", inRun: false, place: "", baseName: "", level: null },
    ],
    nodes: [],
  }));
  assert.match(html, /下一只闪（任意）/);
  assert.match(html, /N 103396/);
  assert.match(html, /按普通战估算，群聚会改写/);
});

test("huntPanel：无节点时保留空状态提示", () => {
  const html = comp.huntPanel(model({ nodeText: "等待游戏生成节点" }));
  assert.match(html, /class="hunt-node"/);
  assert.match(html, /等待游戏生成节点/);
});

test("huntPanel：闪光节点保留收集状态，图标和名称之外的信息放在详情中", () => {
  const html = comp.huntPanel(model({
    nodes: [
      {
        key: "50:4", index: 4, step: 5, type: "wild", speciesId: 54, status: "unseen", statusText: "未发现",
        main: "可达鸭", sub: "Lv.25", tag: "current", shiny: true,
        detail: ["地点：Route 208", "N 81062"],
      },
      {
        key: "50:5", index: 5, step: 6, type: "trainer", status: null,
        main: "训练家", sub: "Lv.25–26", tag: null, shiny: false,
        detail: ["地点：Route 208", "队伍到达时随机生成"],
      },
    ],
  }));
  const tile = html.match(/<button class="hunt-node-cell"[^>]*data-key="50:4"[^>]*>[\s\S]*?<\/button>/)?.[0];
  assert.ok(tile, "节点使用原生按钮");
  assert.match(tile, /data-shiny="true"/);
  assert.match(tile, /data-status="unseen"/);
  assert.match(tile, /aria-expanded="false"/);
  assert.match(tile, /aria-description="当前 · 闪光 · 未发现"/);
  assert.match(tile, /\/assets\/pokemon\/art\/still\/54\.png/);
  assert.match(tile, /class="hunt-node-step">5<\/span>\s*<b class="hunt-node-main">可达鸭<\/b>/);
  assert.doesNotMatch(tile, /Lv\.25|81062|Route 208|hunt-tag/);
  const detailId = tile.match(/aria-controls="([^"]+)"/)[1];
  const details = html.match(new RegExp(`<div class="hunt-node-detail" id="${detailId}" hidden>[\\s\\S]*?<\\/div>`))?.[0];
  assert.ok(details, "节点按钮关联默认折叠的详情");
  assert.match(details, /Lv\.25/);
  assert.match(details, /地点：Route 208/);
  assert.match(details, /N 81062/);
  assert.match(html, /class="hunt-node-legend"/);
  assert.match(html, /已发现未收集/);
  assert.match(html, /data-status="caught"/);
});

test("huntPanel：已过节点保留原卡片并单独标记，当前和下一只不继承", () => {
  const html = comp.huntPanel(model({
    nodes: [
      {
        key: "50:3", index: 3, step: 4, type: "wild", status: "seen", statusText: "已发现未收集",
        main: "金色可达鸭", sub: "Lv.25 · N 81061", past: true, tag: null, shiny: true,
      },
      {
        key: "50:4", index: 4, step: 5, type: "wild", status: "unseen", statusText: "未发现",
        main: "可达鸭", sub: "Lv.25 · N 81062", past: false, tag: "current", shiny: false,
      },
      {
        key: "50:5", index: 5, step: 6, type: "wild", status: "caught", statusText: "已收集",
        main: "哥达鸭", sub: "Lv.26 · N 81063", past: false, tag: "next", shiny: false,
      },
    ],
  }));
  const cells = html.match(/<button class="hunt-node-cell"[\s\S]*?<\/button>/g);
  assert.equal(cells.length, 3);
  assert.match(cells[0], /data-past="true"/);
  assert.match(cells[0], /aria-description="已过 · 闪光 · 已发现未收集"/);
  assert.doesNotMatch(cells[0], /data-current=|data-next=/);
  assert.doesNotMatch(cells[1], /data-past=|已过/);
  assert.match(cells[1], /data-current="true"/);
  assert.doesNotMatch(cells[2], /data-past=|已过/);
  assert.match(cells[2], /data-next="true"/);
  assert.match(html, /本章节点/);
  assert.match(html, /金色可达鸭/);
});

test("huntPanel：当前节点和下一只野生提供无障碍状态", () => {
  const html = comp.huntPanel(model({
    nodes: [
      { step: 12, type: "trainer", main: "训练家", sub: "Lv.22–23", shiny: false, tag: "current" },
      { step: 13, type: "wild", main: "甲", sub: "Lv.5 · N 100", shiny: false, tag: "next" },
    ],
  }));
  assert.match(html, /aria-description="当前"/);
  assert.match(html, /aria-description="下一只"/);
  assert.match(html, />甲</);
  assert.match(html, /data-current="true"/);
  assert.match(html, /data-next="true"/);
});
