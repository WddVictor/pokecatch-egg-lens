const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { qs } = require("../engine.js");
const { forecast, match, monForCard } = require("../taste-forecast.js");
const { createEstimator, metrics, expeditionMetrics, spots } = require("../native-team-estimates.js");

test("原生队伍旁显示样本胜率和联盟全通率", () => {
  assert.deepEqual(metrics("zone:250", { wins: 7, seeds: 10 }), ["助手模拟", "样本胜率 70%", "7/10 局"]);
  assert.deepEqual(metrics("zone:71501", { wins: 0, seeds: 10 }), ["助手模拟", "样本胜率 0%", "0/10 局"]);
  assert.deepEqual(metrics("league:kanto", { clears: 3, seeds: 10 }), ["助手模拟", "全通率 30%", "3/10 局"]);
});

test("出发后的地下槽位在卡片底部显示本趟记录，召回时按实际到达层", () => {
  const card = { dataset: { bay: "0" } };
  const anchor = { closest: selector => selector === ".ug-bay" ? card : null, matches: selector => selector === ".ug-sac" };
  const document = { querySelectorAll: selector => selector.includes(".ug-bay:not(.idle) .ug-sac") ? [anchor] : [] };
  assert.equal(spots(document)[0]?.expedition, true);
  const slot = { start: 10000, end: 30000, res: { floors: 6, at: [0, 1, 2, 3, 4, 5] } };
  const { read } = require("../underground-progress.js");
  const recordAt = (slot, now) => read({ under: { slots: [slot] } }, now)[0];
  assert.deepEqual(expeditionMetrics(recordAt(slot, 15000)), ["本趟结果", "最终到达 6 层"]);
  assert.deepEqual(expeditionMetrics(recordAt({ ...slot, recalled: 15000 }, 30000)), ["已召回", "到达 2 层"]);
});

test("方块预测按个体续算，排除上一次讨厌项并标出两级匹配", () => {
  const trainer = { since: 1795000000000, id: "12345" };
  const mon = { uid: "migg0000synthetic" };
  const first = forecast(trainer, mon, 4, qs);
  assert.deepEqual(first, [
    { draw: 1, hate: "def", like: "atk" },
    { draw: 2, hate: "atk", like: "spa" },
    { draw: 3, hate: "def", like: "spa" },
    { draw: 4, hate: "spd", like: "def" },
  ]);
  assert.deepEqual(forecast(trainer, { ...mon, td: 1, taste: { h: first[0].hate } }, 3, qs), first.slice(1));
  assert.deepEqual(first.map(row => match(row, ["spa", "def"])), ["hate", "", "perfect", ""]);
});

test("同种同级闪光个体使用打开详情的 UID，缺少 UID 时避免串用", () => {
  const card = { querySelector: selector => selector.endsWith("img.art")
    ? { getAttribute: () => "assets/pokemon/art/shiny/130.gif?r=2" }
    : { textContent: "Lv. 100" } };
  const first = { uid: "one", id: 130, shiny: true, level: 100 };
  const second = { ...first, uid: "two" };
  assert.equal(monForCard(card, [first, second], "two"), second);
  assert.equal(monForCard(card, [first, second]), null);
  assert.equal(monForCard(card, [first, { ...second, shiny: false }]), first);
});

test("地下模拟只匹配原槽位主题、起始层及队员状态", () => {
  const contents = fs.readFileSync(require.resolve("../content.js"), "utf8");
  const mons = [6, 9, 25].map(id => ({ uid: `test-${id}`, id, level: 100 }));
  const order = mons.map(mon => mon.uid);
  const save = { mons, under: { next: ["dark"] } };
  const slot = { bay: 0, team: mons, theme: "dark", start: 25, median: 42, p10: 38, p90: 45 };
  const context = vm.createContext({
    undergroundReports: new Map(),
    undergroundPlans: { plan: { slots: [slot] }, samples: 5, source: { save, build: "fixture" } },
    undergroundSlotStart: () => 25,
    gameBuild: () => "fixture",
    saveSignatureOf: () => require("../save-signature.js").create(),
    self: { PokecatchUndergroundRequest: require("../underground-request.js") },
  });
  vm.runInContext(contents.slice(contents.indexOf("  function sameTeamOrder"), contents.indexOf("  async function findPickerCell"))
    + contents.slice(contents.indexOf("  function undergroundEstimateKey"), contents.indexOf("  const nativeDailyEstimates")), context);
  const find = (current = save, arranged = order) => context.nativeUndergroundEstimate(current, 0, arranged);
  assert.deepEqual(metrics("under:0", find().entry, find().samples), ["助手模拟", "中位 42 层", "P10–P90 38–45 层 · 5 局"]);
  assert.equal(find(save, [...order].reverse()), undefined);
  assert.equal(find({ ...save, under: { next: ["crystal"] } }), undefined);
  assert.equal(find({ ...save, mons: [{ ...mons[0], rank: 1 }, ...mons.slice(1)] }), undefined);
  context.undergroundSlotStart = () => 1;
  assert.equal(find(), undefined);

  const uid = "f:friend:borrowed";
  const lent = { ...mons[2], uid, lent: { name: "friend" } };
  const borrowedOrder = [...order.slice(0, 2), uid];
  const withBorrowed = {
    ...save, mons: mons.slice(0, 2), eventTeams: { "under:0": borrowedOrder },
    fl: { copies: { [uid]: lent } },
  };
  context.undergroundSlotStart = () => 25;
  context.undergroundReports.set(0, {
    source: { save: withBorrowed, build: "fixture", selection: { bay: 0, theme: "dark", start: 25 } },
    result: { current: { ...slot, team: [...mons.slice(0, 2), lent] }, seeds: [1, 2, 3, 4, 5] },
  });
  assert.equal(find(withBorrowed, borrowedOrder)?.entry.median, 42);
  assert.equal(find({ ...withBorrowed, fl: { copies: {} } }, borrowedOrder), null);
  const changed = { ...withBorrowed, fl: { copies: { [uid]: { ...lent, rank: 1 } } } };
  assert.equal(find(changed, borrowedOrder), undefined);
});

test("多个地下完整槽位依次自动模拟，同一阵容只发一次请求", async () => {
  const calls = [];
  const pending = [];
  const estimator = createEstimator({ request: (slot, signal) => {
    calls.push({ slot, signal });
    return new Promise(resolve => pending.push(resolve));
  }, refresh() {} });
  const first = { id: "under:0", key: "first" };
  const second = { id: "under:1", key: "second" };
  estimator.sync([first, second], true);
  assert.equal(calls.length, 0);
  estimator.sync([first, second]);
  estimator.sync([first, second]);
  assert.deepEqual(calls.map(call => call.slot), [first]);
  pending.shift()({ entry: { median: 80 }, samples: 5 });
  await new Promise(setImmediate);
  estimator.sync([first, second]);
  assert.deepEqual(calls.map(call => call.slot), [first, second]);
  assert.equal(estimator.result(first).entry.median, 80);

  const edited = { id: "under:1", key: "changed-start" };
  estimator.sync([first, edited]);
  assert.ok(calls[1].signal.aborted);
  pending.shift()({ entry: { median: 60 }, samples: 5 });
  await new Promise(setImmediate);
  assert.equal(estimator.result(second), undefined);
  estimator.sync([first, edited]);
  assert.deepEqual(calls.map(call => call.slot), [first, second, edited]);
  pending.shift()({ entry: { median: 100 }, samples: 5 });
  await new Promise(setImmediate);
  estimator.sync([first, edited]);
  assert.equal(calls.length, 3);
  assert.equal(estimator.result(edited).entry.median, 100);
});

function nativeGame({ bay, kind = "zone:250", tier = 2, order = [], shown = order.length, build = "1122334455",
  renderedIds, awayIds = [], pension, secondId = 9, team = ["a", "b"], cached, day = { canRecommend: true }, copies = {} } = {}) {
  const data = require("../battle-data.js");
  const save = { team, eventTeams: { [kind]: order }, adv: {}, fl: { copies }, pension,
    mons: [{ uid: "a", id: 6, level: 100 }, { uid: "b", id: secondId, level: 100 }] };
  if (day.blockedReason === "run-active") save.candy = { run: { ...day, mons: save.mons } };
  const anchor = { closest: () => ({ querySelector: () => ({ disabled: true }) }), querySelectorAll(selector) {
    if (selector === ".lz-mon:not(.free, .lz-away)") return Array(shown).fill({});
    if (selector === ".lz-mon") return renderedIds ? [] : Array(6).fill({});
    if (selector === "img[data-id]") return [...(renderedIds ?? []), ...awayIds].map(id => ({
      dataset: { id: String(id) }, closest: selector => selector === ".lz-away" && awayIds.includes(id) ? {} : null,
    }));
    return [];
  } };
  let lines;
  const requests = [];
  const snapshot = { resultsByTier: { [kind.split(":")[1]]: { [tier]: { teams: cached ? [cached] : [] } } },
    staleCurrentByTier: {}, staleTeamsByTier: {} };
  const source = fs.readFileSync(require.resolve("../content.js"), "utf8");
  const context = vm.createContext({
    self: { PokecatchUndergroundRequest: require("../underground-request.js"),
      PokecatchNativeTeamEstimates: require("../native-team-estimates.js") },
    gameBuild: () => build, readSave: () => save, activeTeamPicker: () => null,
    localDayKey: () => "2026-12-23", teamJobCenter: { snapshot: () => ({ jobs: [] }) },
    undergroundPlanStatus: "idle", fillStatus: null, document: { querySelector: () => null },
    nativeUndergroundSettings: () => ({ build, start: 1, theme: "dark", memberKey: "test-members" }),
    nativeUndergroundEstimate: () => null,
    legendModel: require("../legend-model.js").create({ data }),
    leagueModel: require("../league-model.js").create({ data }),
    legendController: { updateSave: () => snapshot }, leagueController: { updateSave: () => snapshot },
    saveSignatureOf: () => require("../save-signature.js").create({ data }),
    readCandyContext: () => day, recommendSignature: () => "daily",
    recommender: { currentTeam: () => save.mons, currentCandy: () => ({ score: 123 }) },
    paintNativeTeams: get => { lines = get({ anchor, kind, tier, bay, boss: 250 }); },
    autoNativeTeams: { result: () => null, sync: slots => requests.push(...slots) },
  });
  vm.runInContext(source.slice(source.indexOf("  function readNativeFillTeam"), source.indexOf("  async function findPickerCell"))
    + source.slice(source.indexOf("  const nativeDailyEstimates"), source.indexOf("  const paintNativeTeams"))
    + source.slice(source.indexOf("  function rankedNativeSlot"), source.indexOf("  let nativeTeamFrame")), context);
  context.refreshNativeTeamEstimates();
  return { lines, requests, save, context };
}

for (const kind of ["zone:250", "zone:71501", "league:kanto"]) {
  test(`原生 ${kind} 未登记时显示冒险队评估，不写登记队伍`, () => {
    const { lines, requests, save } = nativeGame({ kind });
    assert.match(lines?.join(" ") ?? "", /冒险队/);
    assert.deepEqual([...requests[0].order], ["a", "b"]);
    assert.deepEqual(save.eventTeams[kind], []);
  });
}

test("原生队伍的布局类名更换后仍能核对图像顺序并模拟，顺序冲突不显示旧成绩", () => {
  const options = { order: ["a", "b"], shown: 0, renderedIds: [6, 9] };
  const matching = nativeGame(options);
  assert.deepEqual([...matching.requests[0]?.order ?? []], ["a", "b"]);
  const mismatch = nativeGame({ ...options, renderedIds: [9, 6],
    cached: { order: ["a", "b"], wins: 7, seeds: 10 } });
  assert.equal(mismatch.requests.length, 0);
  assert.doesNotMatch(mismatch.lines.join(" "), /70%/);
  assert.match(mismatch.lines.join(" "), /同步|核对/);
});

test("原生队伍同步中、成员缺失或构建无法识别时显示原因，不能错用冒险队", () => {
  for (const [options, reason] of [
    [{ order: ["a"], shown: 2 }, /同步|核对/],
    [{ order: ["missing"] }, /成员|队员/],
    [{ order: ["a"], build: null }, /游戏版本/],
  ]) {
    const { lines, requests } = nativeGame(options);
    assert.equal(requests.length, 0);
    assert.match(lines?.join(" ") ?? "", reason);
  }
});

test("原生模拟保留借用队员和真实出场顺序", () => {
  const uid = "f:friend:copy";
  const { requests } = nativeGame({ order: [uid, "b"], copies: { [uid]: { uid, id: 25, level: 100, lent: true } } });
  assert.deepEqual(Array.from(requests[0].team, mon => mon.id), [25, 9]);
});

test("原生评估从尚未整理的登记跳过暂离队员，仅在无可出战登记时回退", () => {
  const pension = { mons: [{ mon: { uid: "away", id: 25, level: 100 } }] };
  const partial = nativeGame({ order: ["a", "away"], renderedIds: [6], awayIds: [25], pension });
  assert.deepEqual([...partial.requests[0].order], ["a"]);
  assert.doesNotMatch(partial.lines.join(" "), /冒险队/);

  const empty = nativeGame({ order: ["away"], renderedIds: [], awayIds: [25], pension });
  assert.match(empty.lines.join(" "), /冒险队/);
  assert.deepEqual([...empty.requests[0].order], ["a", "b"]);
});

test("糖果工厂读取当天属性后仍有当前队评分", () => {
  const { lines } = nativeGame({ kind: "candy", order: ["a", "b"],
    day: { day: "2026-12-23", type: "fire", canRecommend: true } });
  assert.deepEqual(lines, ["助手预估", "相对强度 123"]);
});

test("联盟队伍可按地区识别原生挑战阶数，无需旧布局类名", () => {
  const map = { querySelector: selector => selector.includes('[data-league="kanto"]') ? { dataset: { tier: "3" } } : null };
  const anchor = { dataset: { lgTeam: "kanto" }, matches: () => false,
    closest: selector => selector === "#screen-map" ? map : null };
  assert.deepEqual(spots({ querySelectorAll: () => [anchor] }), [{ anchor, kind: "league:kanto", tier: 3 }]);
});

test("游戏按精英规则过滤同种成员时，只估算实际出场者，普通捕获保留两只", () => {
  for (const kind of ["zone:250", "zone:71501", "league:kanto"]) {
    const options = { kind, order: ["a", "b"], renderedIds: [6] };
    const filtered = nativeGame({ ...options, secondId: 6 });
    assert.deepEqual([...filtered.requests[0]?.order ?? []], ["a"]);
    assert.deepEqual(filtered.save.eventTeams[kind], ["a", "b"]);
  }
  const capture = nativeGame({ tier: 0, secondId: 6 });
  assert.deepEqual([...capture.requests[0].order], ["a", "b"]);
  const empty = nativeGame({ team: [] });
  assert.equal(empty.requests.length, 0);
  assert.equal(empty.lines, null);
});

test("糖果挑战中的原生评分跟随出场成员，即使登记为空", () => {
  const day = { day: "2026-12-23", type: "fire", canRecommend: true, blockedReason: "run-active" };
  const { lines } = nativeGame({ kind: "candy", day });
  assert.deepEqual(lines, ["助手预估", "相对强度 123"]);
});

test("游戏脚本节点移除后可识别唯一官方预加载脚本，遇到冲突时不猜测", () => {
  const build = "123456789a";
  const url = hash => `https://pokecatch-online.app/bundle/app.${hash}.js`;
  const source = fs.readFileSync(require.resolve("../content.js"), "utf8");
  const read = (scripts, preload) => {
    const context = vm.createContext({
      self: { PokecatchUndergroundRequest: require("../underground-request.js") },
      document: { scripts: scripts.map(src => ({ src })), querySelectorAll: selector =>
        selector.includes("preload") ? preload.map(href => ({ href })) : [] },
    });
    vm.runInContext(source.slice(source.indexOf("  function gameBuild()"), source.indexOf("  async function requestLegend")), context);
    return context.gameBuild();
  };
  assert.equal(read([], [url(build)]), build);
  assert.equal(read([url(build)], [url(build)]), build);
  assert.equal(read([], [url(build), url("bbbbbbbbbb")]), null);
  assert.equal(read([url(build), url("bbbbbbbbbb")], [url(build)]), null);
  assert.equal(read([], [url(build).replace(".app/", ".app.invalid/")]), null);
});

test("地下空闲槽可按原生 data 属性挂载评估，不依赖旧样式类", () => {
  const card = { dataset: { bay: "1" } };
  const anchor = { dataset: { p: "slots" }, matches: () => false, querySelector: () => ({}),
    closest: selector => selector.includes("data-bay") ? card : null };
  const document = { querySelectorAll: selector => selector.includes('data-p="slots"') ? [anchor] : [] };
  assert.deepEqual(spots(document), [{ anchor, kind: "under:1", bay: 1, expedition: false }]);
});

test("日常活动样式类改名后仍在选队区显示一次评估", () => {
  for (const [kind, selector] of [["candy", "[data-cr-team]"], ["bloc", "[data-bb-team]"]]) {
    const group = {};
    const root = { matches: name => name === `#${kind}-root`, closest: () => null,
      querySelector: name => name === selector ? { parentElement: group } : null };
    const document = { querySelectorAll: name => name.includes(selector) ? [root] : [] };
    assert.deepEqual(spots(document), [{ kind, anchor: group }]);
  }
});

test("游戏重绘队伍栏时及时刷新，添加助手成绩本身不触发下一轮", () => {
  const { watch } = require("../native-team-estimates.js");
  const roots = [{}, {}, {}];
  const observed = [];
  let refreshes = 0, report;
  const document = {
    querySelectorAll: () => roots,
    defaultView: { MutationObserver: class {
      constructor(fn) { report = fn; }
      observe(node) { observed.push(node); }
    } },
  };
  watch(document, () => { refreshes++; });
  assert.deepEqual(observed, roots);
  const insert = selector => report([{ addedNodes: [{ nodeType: 1, matches: pattern => pattern.includes(selector),
    querySelector: () => null }], removedNodes: [] }]);
  insert(".pel-team-estimate");
  insert(".other");
  assert.equal(refreshes, 0);
  insert("[data-lz-team]");
  assert.equal(refreshes, 1);
});

test("空登记栏改换样式后可识别六个空位，无法识别的结构不猜测队员", () => {
  const { rosterMatches } = require("../native-team-estimates.js");
  const anchor = { querySelectorAll: () => [], children: Array.from({ length: 6 }, () => ({ textContent: "+" })) };
  assert.equal(rosterMatches(anchor, []), true);
  assert.equal(rosterMatches(anchor, [{ id: 6 }]), false);
  anchor.children.pop();
  assert.equal(rosterMatches(anchor, []), false);
});

test("传说原生栏的灰色队员不参与出场顺序校验", () => {
  const { rosterMatches } = require("../native-team-estimates.js");
  const away = { dataset: { id: "25" }, closest: selector => selector === ".lz-away" ? {} : null };
  const active = { dataset: { id: "6" }, closest: () => null };
  const anchor = { querySelectorAll: selector => selector === "img[data-id]" ? [active, away] : [] };
  assert.equal(rosterMatches(anchor, [{ id: 6 }]), true);
  assert.equal(rosterMatches(anchor, [{ id: 6 }, { id: 25 }]), false);
  const onlyAway = { querySelectorAll: selector => selector === "img[data-id]" || selector === ".lz-mon" ? [away] : [] };
  assert.equal(rosterMatches(onlyAway, []), true);
});

test("联盟未读到对应地区阶数时保留原位提示，不拿其他地区的阶数模拟", () => {
  const map = { querySelector: () => null };
  const anchor = { dataset: { lgTeam: "johto" }, matches: () => false,
    closest: selector => selector === "#screen-map" ? map : null };
  const [spot] = spots({ querySelectorAll: () => [anchor] });
  assert.equal(spot?.kind, "league:johto");
  const { lines, requests } = nativeGame({ kind: spot.kind, tier: spot.tier });
  assert.match(lines.join(" "), /阶数/);
  assert.equal(requests.length, 0);
});


test("地下派遣按钮禁用时原生队伍仍可评估", () => {
  const { requests, lines } = nativeGame({ bay: 0, kind: "under:0", order: ["a", "b", "c"] });
  assert.equal(requests[0]?.mode, "current");
  assert.match(lines.join(" "), /预估中/);
});
