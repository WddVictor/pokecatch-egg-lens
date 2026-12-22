const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);

function model(overrides = {}) {
  return {
    hasSave: true,
    running: false,
    targetId: 243,
    options: [
      { id: 243, name: "雷公", label: "城都 · 第2章", selected: true },
      { id: 244, name: "炎帝", label: "城都 · 第7章", selected: false },
    ],
    rows: [
      {
        id: 243, name: "雷公", chapterLabel: "城都 · 第2章", weatherName: "雷雨",
        remainText: "1:00", statusText: "在本章", status: "here", selected: true,
      },
      {
        id: 244, name: "炎帝", chapterLabel: "城都 · 第7章", weatherName: "晴天",
        remainText: "2:00", statusText: "在别章", status: "away", selected: false,
      },
      {
        id: 245, name: "水君", chapterLabel: "城都 · 第1章", weatherName: "雨天",
        remainText: "已到期", statusText: "待刷新", status: "expired", selected: false,
      },
    ],
    status: { text: "雷公 在本章", kind: "here", live: "城都 · 第2章 · 1:00" },
    message: "",
    canStart: true,
    attempts: 2,
    limits: { minutes: 0, attempts: 50 },
    tries: { total: 5 },
    rateText: "6.0%",
    rateNote: "金色蔓莓果",
    log: [{ time: "21:14", text: "未捕获，准备重开（第 2 次）", level: "info" }],
    note: "只点游戏自己的按钮",
    ...overrides,
  };
}

test("roamPanel：目标选择、状态、统计与开始/停止", () => {
  const html = comp.roamPanel(model());
  assert.match(html, /class="roam-status" data-kind="here"/);
  assert.match(html, /雷公 在本章/);
  assert.match(html, /data-roam-live>城都 · 第2章 · 1:00/);
  assert.match(html, /<select class="roam-target" aria-label="挂机目标">/);
  assert.match(html, /<option value="243" selected>雷公 · 城都 · 第2章<\/option>/);
  assert.match(html, /data-act="roam-start"/);
  assert.doesNotMatch(html, /data-act="roam-stop"/);
  assert.match(html, /本次重开/);
  assert.match(html, /<b>2<\/b>/);
  assert.match(html, /累计尝试/);
  assert.match(html, /<b>5<\/b>/);
  assert.match(html, /6\.0%/);
  assert.match(html, /金色蔓莓果/);
  assert.match(html, /<details class="roam-disclosure" data-roam-disclosure="settings">/);
  assert.match(html, /data-roam-limit="minutes"[^>]*value="0"/);
  assert.match(html, /data-roam-limit="attempts"[^>]*value="50"/);
  assert.match(html, /分钟 · 0 = 不限/);
  assert.match(html, /次 · 0 = 不限/);
});

test("roamPanel：roster 带目标、状态、倒计时与 aria-current", () => {
  const html = comp.roamPanel(model());
  assert.match(html, /data-roam-target="243" data-state="here" aria-current="true"/);
  assert.match(html, /data-mon-detail="243"/);
  assert.match(html, /data-roam-remain="243">1:00/);
  assert.match(html, /data-state="away"/);
  assert.match(html, /data-state="expired"/);
  assert.match(html, /城都 · 第2章 · 雷雨/);
  assert.match(html, /art\/still\/243\.png/);
});

test("roamPanel：运行中目标锁定、上限与滑条可调，启用停止", () => {
  const html = comp.roamPanel(model({ running: true }));
  assert.match(html, /<select class="roam-target" aria-label="挂机目标" disabled>/);
  assert.doesNotMatch(html, /data-roam-limit="minutes"[^>]*disabled/);
  assert.doesNotMatch(html, /data-roam-limit="attempts"[^>]*disabled/);
  assert.doesNotMatch(html, /data-act="roam-start"/);
  assert.match(html, /data-act="roam-stop">停止/);
});

test("roamPanel：不能开始、停止原因与日志", () => {
  const html = comp.roamPanel(model({
    canStart: false,
    message: "先前往 城都 · 第7章",
    log: [{ time: "21:15", text: "炎帝 已换到 城都 · 第7章", level: "error" }],
  }));
  assert.match(html, /data-act="roam-start" disabled/);
  assert.match(html, /先前往 城都 · 第7章/);
  assert.match(html, /data-level="error"/);
  assert.match(html, /炎帝 已换到/);
});

test("roamPanel：没有存档", () => {
  assert.match(comp.roamPanel({ hasSave: false }), /没有找到存档/);
  assert.match(comp.roamPanel(null), /没有找到存档/);
});

test("roamPanel：收工时间与开关，运行中禁用", () => {
  const html = comp.roamPanel(model({
    limits: { minutes: 0, attempts: 50, stopAt: "23:30", stopEnabled: true },
  }));
  assert.match(html, /data-roam-stop="time"[^>]*type="time"[^>]*value="23:30"/);
  assert.match(html, /data-roam-stop="enabled"[^>]*checked/);
  assert.match(html, /到点收工/);

  const off = comp.roamPanel(model({
    limits: { minutes: 0, attempts: 50, stopAt: "00:30", stopEnabled: false },
  }));
  assert.doesNotMatch(off, /data-roam-stop="enabled"[^>]*checked/);

  const running = comp.roamPanel(model({
    running: true,
    limits: { minutes: 0, attempts: 50, stopAt: "23:30", stopEnabled: true },
  }));
  assert.doesNotMatch(running, /data-roam-stop="time"[^>]*disabled/);
  assert.doesNotMatch(running, /data-roam-stop="enabled"[^>]*disabled/);
});

test("roamPanel：拟人保护滑条、预估与风险提示", () => {
  const html = comp.roamPanel(model({
    protection: 40,
    pacingInfo: {
      cycleText: "游戏循环 ≈ 90 秒 · 估算上限 ≈ 40 次/时",
      estimateText: "预计 约 29 次遭遇/时 · 约 0.9 小时/只（捕获率 4.0%）",
      actualText: "实际 12 次/时",
      hint: "⚠ 保护偏低：预计约 29 次遭遇/时，长休息很少，节奏可能偏机械",
      warn: true,
    },
  }));
  assert.match(html, /data-roam-protect="level"[^>]*type="range"[^>]*min="0"[^>]*max="100"[^>]*value="40"/);
  assert.match(html, /data-roam-protect-value>40</);
  assert.match(html, /class="roam-protect-hint warn"/);
  assert.match(html, /29 次遭遇\/时/);
  assert.match(html, /实际 12 次\/时/);

  const running = comp.roamPanel(model({ running: true, protection: 75 }));
  assert.doesNotMatch(running, /data-roam-protect="level"[^>]*disabled/);
});

test("roamPanel：转义名称与日志，不输出内联事件/样式", () => {
  const html = comp.roamPanel(model({
    options: [{ id: 243, name: "<雷公>", label: "城都", selected: true }],
    rows: [{
      id: 243, name: "<雷公>", chapterLabel: "城都", weatherName: "",
      remainText: "1:00", statusText: "在本章", status: "here", selected: true,
    }],
    status: { text: "<雷公> 在本章", kind: "here" },
    log: [{ time: "21:14", text: "<script>alert(1)</script>", level: "info" }],
    note: "<b>只点按钮</b>",
  }));
  assert.doesNotMatch(html, /<雷公>/);
  assert.match(html, /&lt;雷公&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  assert.doesNotMatch(html, /style=/);
});
