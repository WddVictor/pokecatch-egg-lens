const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");

const components = require("../components.js").create(require("../view-model.js"));
const content = readFileSync(require.resolve("../content.js"), "utf8");
const labels = {
  common: "常见", uncommon: "少见", rare: "稀有", legendary: "传说", unique: "独一无二", mega: "至尊",
};
const result = {
  week: "2026-12-14", n: 100, max: 40, median: 40, average: 40, p90: 40, distribution: { 40: 100 },
  counts: { level: 1, rank: 1 },
  level: [{ id: 25, level: 90, rank: 1, n: 10, delta: 1, improved: 2 }],
  rank: [{ id: 26, level: 100, rank: 2, n: 10, delta: 2, improved: 3 }],
};
const panel = model => components.recommendPanel({ tab: "tower", status: "ready", tiers: [], result, ...model });
test("对战塔先读层数和两榜，图表、算法和稀有度按需展开", () => {
  const html = panel({ tiers: ["rare", "mega"] });
  assert.match(html, /data-rec-disclosure="tower-filter"><summary>[^<]*稀有[^<]*至尊/);
  assert.match(html, /模拟最高[\s\S]*中位数[\s\S]*培养收益[\s\S]*升阶收益[\s\S]*data-rec-disclosure="tower-stats"><summary>.*分布.*<\/summary>[\s\S]*tower-chart/);
  assert.match(html, /样本最高不代表上限/);
});
const checkedTiers = html => [...html.matchAll(/<input[^>]*data-tower-tier[^>]*value="([^"]+)"[^>]* checked[^>]*>/g)]
  .map(match => match[1]);

test("Tower shows actual timing and guards against a retry during cancellation", () => {
  assert.match(panel({ elapsedMs: 4310 }), /完整评估 4.31 秒/);
  assert.match(panel({ elapsedMs: 920, reusedBase: true }), /复用基准 · 筛选耗时 0.92 秒/);
  assert.match(panel({ busy: true, status: "cancelled" }), /<fieldset[^>]*data-tower-filter[^>]* disabled/);
});

test("Tower defaults to all six localized tiers and identifies the recommendation scope", () => {
  const html = panel({});
  assert.deepEqual(checkedTiers(html), Object.keys(labels));
  for (const label of Object.values(labels)) assert.ok(html.includes(label), label);
  assert.match(html, /仅筛选培养和升阶推荐，整盒参战/);
  assert.match(html, /培养收益[\s\S]*#25[\s\S]*升阶收益[\s\S]*#26/);
  assert.doesNotMatch(components.recommendPanel({ tab: "candy" }), /data-tower-tier/);
});

test("an unapplied selection keeps the full-Box baseline and hides both older recommendation lists", () => {
  const html = panel({ draftTiers: ["rare", "mega"] });
  assert.deepEqual(checkedTiers(html), ["rare", "mega"]);
  assert.match(html, /模拟最高[\s\S]*40/);
  assert.match(html, /data-rec-refresh[^>]*>应用筛选<\/button>/);
  assert.doesNotMatch(html, /class="tower-list"|#25|#26/);
});

test("clearing all choices asks for a tier and disables Apply", () => {
  const html = panel({ draftTiers: [] });
  assert.deepEqual(checkedTiers(html), []);
  assert.match(html, /请至少选择一个稀有度/);
  assert.match(html, /data-rec-refresh[^>]*disabled[^>]*>应用筛选<\/button>/);
  assert.doesNotMatch(html, /class="tower-list"/);
});

test("Tower filter and action are disabled during assessment preparation and progress", () => {
  for (const status of ["loading", "running"]) {
    const html = panel({ status, tiers: ["unique"] });
    assert.deepEqual(checkedTiers(html), ["unique"]);
    assert.match(html, /<fieldset[^>]*data-tower-filter[^>]* disabled/);
    assert.match(html, /data-rec-refresh[^>]*disabled[^>]*>计算中<\/button>/);
  }
});

test("applied filter with no candidates reports both empty lists and retains the full-Box baseline", () => {
  const html = panel({ tiers: ["legendary", "mega"], result: { ...result, counts: { level: 0, rank: 0 }, level: [], rank: [] } });
  assert.deepEqual(checkedTiers(html), ["legendary", "mega"]);
  assert.match(html, /模拟最高[\s\S]*40/);
  assert.match(html, /培养收益[\s\S]*没有符合条件的候选[\s\S]*升阶收益[\s\S]*没有符合条件的候选/);
});

function mountTower(snapshot = { status: "ready", tiers: [], result }) {
  const save = { mons: [{ id: 25 }, { id: 26 }] };
  const calls = [];
  const handlers = {};
  const controller = {
    snapshot: () => snapshot,
    ensure: async (...args) => { calls.push(args); },
  };
  const tabSelector = '[data-rec-tab="tower"]';
  const refreshSelector = "[data-rec-refresh]";
  const tierSelector = key => '[data-tower-tier][value="' + key + '"]';
  const shadow = { addEventListener: (type, handler) => { handlers[type] = handler; }, activeElement: null };
  const elements = new Map();
  class Element {
    constructor(selector, options = {}) { Object.assign(this, { selector }, options); }
    matches(selector) { return this.selector === selector || selector === ":disabled" && this.disabled; }
    closest(selector) { return this.matches(selector) ? this : null; }
    focus() { shadow.activeElement = this; }
  }
  const slot = {
    querySelector: selector => elements.get(selector),
    querySelectorAll: () => [],
    contains: element => [...elements.values()].includes(element),
    set innerHTML(html) {
      this.html = html;
      elements.clear();
      shadow.activeElement = null;
      const tab = new Element(tabSelector, { dataset: { recTab: "tower" } });
      elements.set(tabSelector, tab);
      elements.set('[data-rec-tab][aria-pressed="true"]', tab);
      const refresh = html.match(/<button[^>]*data-rec-refresh[^>]*>/)?.[0];
      if (refresh) elements.set(refreshSelector, new Element(refreshSelector, { disabled: refresh.includes(" disabled") }));
      const disabled = /<fieldset[^>]*data-tower-filter[^>]* disabled/.test(html);
      const controls = [...html.matchAll(/<input[^>]*data-tower-tier[^>]*value="([^"]+)"[^>]*>/g)]
        .map(([input, value]) => new Element(tierSelector(value), { value, disabled, checked: input.includes(" checked") }));
      const fieldset = { querySelectorAll: () => controls };
      for (const control of controls) {
        control.matches = selector => selector === "[data-tower-tier]" || selector === ":disabled" && disabled;
        control.closest = selector => selector === "[data-tower-filter]" ? fieldset : null;
        elements.set(control.selector, control);
      }
    },
  };
  shadow.querySelector = selector => selector === ".recommend-slot" ? slot : slot.querySelector(selector);
  const context = vm.createContext({
    components, shadow, Element, CSS: { escape: value => value }, recommendTab: "tower", recommendPositions: new Map(),
    lastRecommendHtml: "", teamJobCenter: { snapshot: () => ({ jobs: [] }) }, readSave: () => save,
    self: { PokecatchTower: { create: () => controller }, PokecatchBattleData: { pokemon: {} } },
    engine: { nameOf: () => null }, gameBuild: () => "test-build",
    renderTeamIfOpen: () => context.renderRecommend(save), updateTeamActivity() {}, stopRecommendSpinner() {},
    legendPanelOpen: () => false, leaguePanelOpen: () => false,
  });
  const section = (start, end) => content.slice(content.indexOf(start), content.indexOf(end, content.indexOf(start)));
  vm.runInContext(section("  let towerController;", "  let recommendFocus"), context);
  vm.runInContext(section("  function renderRecommend(save,", "  function openGameTab("), context);
  vm.runInContext(section('    shadow.addEventListener("change"', '    shadow.addEventListener("click"'), context);
  vm.runInContext("function clickRefresh(target) { " + section('      const recRefresh = target.closest(', '      const registeredMap =') + " }", context);
  const render = () => context.renderRecommend(save);
  render();
  calls.length = 0;
  return {
    calls, save, render, slot, shadow,
    change(key, checked) {
      const control = slot.querySelector(tierSelector(key));
      assert.ok(control, "missing " + key + " rarity control");
      control.focus();
      control.checked = checked;
      handlers.change({ target: control });
    },
    apply() {
      const button = slot.querySelector(refreshSelector);
      button.focus();
      context.clickRefresh(button);
    },
    setSnapshot: value => { snapshot = value; },
    settle: () => new Promise(resolve => setImmediate(resolve)),
  };
}

test("checkbox edits keep focus and apply once with the original Box and all chosen tiers", async () => {
  const tower = mountTower({ status: "ready", tiers: ["common"], result });
  tower.change("rare", true);
  tower.change("mega", true);
  tower.change("common", false);
  assert.equal(tower.shadow.activeElement.value, "common");
  assert.ok(tower.slot.contains(tower.shadow.activeElement));
  assert.deepEqual(tower.calls, []);

  tower.apply();
  assert.equal(tower.calls.length, 1);
  assert.equal(tower.calls[0][0], tower.save);
  assert.equal(tower.calls[0][1], "test-build");
  assert.equal(tower.calls[0][2], false);
  assert.deepEqual(Array.from(tower.calls[0][3]), ["rare", "mega"]);
  assert.match(tower.slot.html, /data-rec-refresh[^>]*disabled/);
  assert.equal(tower.shadow.activeElement.selector, '[data-rec-tab="tower"]');
  await tower.settle();
  assert.doesNotMatch(tower.slot.html, /class="tower-list"/);

  tower.setSnapshot({ status: "ready", tiers: ["mega", "rare"], result });
  tower.render();
  assert.match(tower.slot.html, /培养收益[\s\S]*升阶收益/);
  tower.calls.length = 0;
  tower.apply();
  assert.deepEqual(tower.calls.filter(args => args.length > 2), [[tower.save, "test-build", true]]);
});

test("clearing the final checkbox never applies the controller's all-tier sentinel", () => {
  const tower = mountTower({ status: "ready", tiers: ["common"], result });
  tower.change("common", false);
  tower.apply();
  assert.deepEqual(tower.calls, []);
});

test("selecting all six again accepts a snapshot normalized to the all-tier sentinel", async () => {
  const tower = mountTower({ status: "ready", tiers: ["common"], result });
  for (const key of ["uncommon", "rare", "legendary", "unique", "mega"]) tower.change(key, true);
  tower.apply();
  assert.deepEqual(Array.from(tower.calls[0][3]), Object.keys(labels));
  tower.setSnapshot({ status: "ready", tiers: [], result });
  await tower.settle();
  assert.deepEqual(checkedTiers(tower.slot.html), Object.keys(labels));
  assert.match(tower.slot.html, /class="tower-ranks"/);
  assert.doesNotMatch(tower.slot.html, /应用筛选/);
});
