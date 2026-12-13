const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const { create: createLegendController } = require("../legend-controller.js");

const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("legend panel：推荐队与填入直接可见，当前队评估按需展开", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", at: 1, stale: false,
    settings: { seeds: 10 },
    progress: { done: 12, total: 12 },
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2, maxCleared: 1, complete: false, open: false, gem: { type: "fire", rarity: 3 } }],
    results: { 250: { current: null, teams: [{ order: ["ho-oh"], team: [{ uid: "ho-oh", id: 250, level: 100 }], wins: 10, seeds: 10, worstHp: 0.42 }] } },
  });
  assert.match(html, /data-rec-tab="legend"[^>]*aria-pressed="true"/);
  assert.match(html, /凤王/);
  assert.match(html, /阶 II/);
  assert.match(html, /art\/still\/250\.png/);
  assert.match(html, /items\/gem-fire\.png/);
  assert.match(html, /10\/10/);
  assert.match(html, /42%/);
  assert.match(html, /value="10" selected>模拟 10 次/);
  assert.match(html, /value="1" selected>推荐 1 队/);
  assert.match(html, /value="all" selected>全部地区/);
  const split = html.indexOf('data-rec-disclosure="legend-zone-250"');
  const main = html.slice(0, split);
  const details = html.slice(split);
  assert.match(main, /data-legend-recommend="250"/);
  assert.match(main, /data-legend-fill="250"/);
  assert.match(main, /data-uid="ho-oh"/);
  assert.doesNotMatch(main, /data-legend-evaluate|class="legend-boss"/);
  assert.match(details, /data-legend-evaluate="250"/);
  assert.match(html, /未开放/);
});

test("legend panel：批量计算按钮显示扫描范围", () => {
  const html = components.legendPanel({ tab: "legend", status: "ready" });
  assert.match(html, /data-rec-refresh[^>]*>扫描全部地区<\/button>/);
  const regional = components.legendPanel({ tab: "legend", settings: { region: "johto" } });
  assert.match(regional, /data-rec-refresh[^>]*>扫描城都<\/button>/);
});

test("legend panel：共享标签，按地区归组，当前队按出场顺序展示，推荐至多五队", () => {
  const first = { uid: "first", id: 25, level: 100 };
  const second = { uid: "second", id: 6, level: 99 };
  const result = { team: [second, first], order: ["first", "second"], wins: 8, seeds: 20, worstHp: 0.2 };
  const model = {
    tab: "legend", status: "ready", settings: { seeds: 20, candidates: 5 },
    regionNames: { johto: "城都", kanto: "关都" },
    targets: [
      { zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 },
      { zone: 150, boss: 150, name: "超梦", region: "kanto", nextTier: 5, complete: true },
      { zone: 249, boss: 249, name: "洛奇亚", region: "johto", nextTier: 1 },
    ],
    results: { 250: { tier: 2, current: { ...result, source: "zone" }, teams: Array(6).fill(result) } },
  };
  const html = components.recommendPanel(model);
  assert.equal(html, components.legendPanel(model));
  assert.deepEqual([...html.matchAll(/data-rec-tab="([^"]+)"/g)].map(match => match[1]), ["candy", "bloc", "under", "legend", "league"]);
  assert.match(html, /城都[\s\S]*凤王[\s\S]*洛奇亚[\s\S]*关都[\s\S]*超梦[\s\S]*已全通/);
  assert.match(html, /当前配队[\s\S]*区域登记[\s\S]*8\/20[\s\S]*20%[\s\S]*data-uid="first"[\s\S]*data-uid="second"/);
  assert.match(html, /data-legend-rank="250"[^>]*><option value="1">阶 I<\/option><option value="2" selected>阶 II<\/option><\/select>/);
  assert.equal([...html.matchAll(/data-legend-fill="250"/g)].length, 5);
  assert.match(html, /value="20" selected>模拟 20 次/);
  assert.match(html, /value="5" selected>推荐 5 队/);
  const fewer = components.legendPanel({ ...model, settings: { seeds: 20, candidates: 2 } });
  assert.equal([...fewer.matchAll(/data-legend-fill="250"/g)].length, 2);
});

test("legend panel：登记队不重复提供填入，冒险队回退可登记", () => {
  const team = { team: [{ uid: "first", id: 25, level: 100 }], order: ["first"], wins: 10, seeds: 10, worstHp: 0.5 };
  const model = {
    tab: "legend", status: "ready",
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 }],
    results: { 250: { tier: 2, current: { ...team, source: "zone" }, teams: [team] } },
  };
  assert.doesNotMatch(components.legendPanel(model), /data-legend-team="current"/);
  const adventure = { ...model, results: { 250: { tier: 2, current: { ...team, source: "adventure" }, teams: [] } } };
  assert.match(components.legendPanel(adventure), /data-legend-team="current"/);
});

test("legend panel：过期评分、挑战时段和登记限制分别显示", () => {
  const team = { order: ["a"], team: [{ uid: "a", id: 25 }], wins: 10, seeds: 10 };
  const model = {
    targets: [{ zone: 250, boss: 250, name: "凤王", nextTier: 1, open: false, reason: "time-window" }],
    resultsByTier: { 250: { 1: { teams: [team] } } },
    staleTeamsByTier: { 250: { 1: true } },
  };
  const available = components.legendPanel(model);
  assert.match(available, /当前时段无法挑战/);
  assert.match(available, /评分已过期/);
  assert.match(available, /data-legend-fill="250"[^>]*>填入并前往/);
  assert.match(available, /data-registered-map="zone:250"[^>]*>前往地图/);
  const same = components.legendPanel({ ...model, fillState: () => ({ same: true }) });
  assert.match(same, /data-registered-map="zone:250"[^>]*>前往地图/);
  assert.doesNotMatch(same, /data-legend-fill=/);
  const blocked = components.legendPanel({ ...model, fillState: () => ({ block: "推荐成员已离开盒子" }) });
  assert.match(blocked, /推荐成员已离开盒子/);
  assert.match(blocked, /data-registered-map="zone:250"/);
  assert.doesNotMatch(blocked, /data-legend-fill=/);
});

test("legend panel：已通关阶仅显示该阶结果且不提供填入", () => {
  const model = {
    tab: "legend", status: "ready", tiers: { 250: 1 },
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 }],
    results: { 250: { tier: 1, current: { team: [{ uid: "first", id: 25 }], wins: 9, seeds: 10, worstHp: 0 } } },
  };
  const html = components.legendPanel(model);
  assert.match(html, /<option value="1" selected>阶 I/);
  assert.match(html, /9\/10 · 最差血量 0%/);
  assert.doesNotMatch(html, /data-legend-fill/);
  assert.doesNotMatch(components.legendPanel({ ...model, tiers: {} }), /9\/10/);
});

test("legend panel：扫描 II、评估 I、切回 II 后仍显示 II 的最佳结果和两类队伍", async () => {
  const team = { team: [{ uid: "first", id: 25, level: 100 }], seeds: 10, worstHp: 0.42 };
  const tierTwo = { tier: 2, current: { ...team, wins: 8 }, teams: [{ ...team, wins: 10 }] };
  const calls = [];
  const controller = createLegendController({
    signature: () => "same-save",
    now: () => 1,
    targets: () => [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 }],
    computeScan: async () => { calls.push("scan II"); return { 250: tierTwo }; },
    computeZone: async (_save, zone, tier, _settings, _publish, { action }) => {
      calls.push([zone, tier, action]);
      return { current: { ...team, wins: 7 } };
    },
  });
  const render = tier => components.recommendPanel({ ...controller.snapshot(), tab: "legend", tiers: { 250: tier } });
  controller.updateSave({});
  await controller.scan();
  assert.match(render(2), /推荐队伍<\/b><span>10\/10/);

  await controller.evaluate(250, 1);
  const selectedOne = render(1);
  const selectedTwo = render(2);
  assert.match(selectedTwo, /value="2" selected>阶 II/);
  assert.match(selectedTwo, /当前配队<\/b><span>8\/10/);
  assert.match(selectedTwo, /推荐队伍<\/b><span>10\/10/);
  assert.doesNotMatch(selectedTwo, /7\/10/);
  assert.match(selectedOne, /当前配队<\/b><span>7\/10/);
  assert.doesNotMatch(selectedOne, /推荐队伍<\/b>/);
  assert.deepEqual(calls, ["scan II", [250, 1, "evaluate"]]);
});

test("legend panel：计算使用静态指示和确定型进度条", () => {
  const html = components.legendPanel({ status: "computing" });
  assert.doesNotMatch(html, /data-rec-spinner/);
  assert.match(html, /data-rec-refresh[^>]*disabled[^>]*>计算中<\/button>/);
  assert.match(html, /正在准备模拟/);
  assert.match(html, /<progress[^>]*value="0" max="1"/);
});

test("legend panel：自动准备游戏脚本时显示当前阶段", () => {
  const html = components.legendPanel({ status: "computing", progress: { stage: "prepare" } });
  assert.match(html, /正在准备当前游戏版本/);
  assert.match(html, /<progress[^>]*value="0" max="1"/);
});

test("legend panel：扫描进度、取消、过期和错误状态", () => {
  const computing = components.legendPanel({ status: "computing", progress: { done: 2, total: 6 }, stale: true });
  assert.match(computing, /2 \/ 6 区/);
  assert.match(computing, /<progress[^>]*value="2" max="6"/);
  assert.match(computing, /data-legend-cancel/);
  assert.match(computing, /data-rec-stale/);
  const failed = components.legendPanel({ status: "error", error: "模拟器<未安装>" });
  assert.match(failed, /class="rec-state"[^>]*>模拟器&lt;未安装&gt;/);
  assert.doesNotMatch(failed, /data-legend-cancel/);
  assert.match(components.legendPanel({ status: "idle" }), /class="rec-state"[^>]*>暂无传说区域/);
});
