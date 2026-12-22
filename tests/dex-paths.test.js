const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { create } = require("../dex-paths.js");

const data = {
  pokemon: { 1: { name: "妙蛙种子" }, 2: { name: "妙蛙草" }, 3: { name: "妙蛙花" } },
  evolutions: { 1: [{ to: 2, level: 16 }], 2: [{ to: 3, level: 32 }] },
};
const regions = { kanto: [1, 151] };
const acquisition = {
  sourcesFor: (id) => id === 1 ? [{
    kind: "wild", type: "野外捕捉", status: "ready", place: "1号道路",
    region: "关都", regionKey: "kanto", chapter: "灰色徽章", index: 0,
    chips: [], detail: "", regionOpen: true, resource: null,
  }] : [],
};
const ctx = (over = {}) => ({
  save: { dex: {}, adv: { chapter: 0, unlocked: 0 } },
  now: Date.now(), region: "kanto",
  planRows: new Map(), readyTargets: new Set(), ownedIds: new Set(),
  roamById: new Map(), questByForm: new Map(),
  ...over,
});
const paths = create({ data, acquisition, regions, wildData: {}, forms: null, noEgg: [], lays: {} });

test("直接来源：一步可做，状态 direct-ready", () => {
  const action = paths.finalize(paths.prepare(1, ctx()));
  assert.equal(action.status, "direct-ready");
  assert.equal(action.group, "direct");
  assert.equal(action.next.label, "1号道路 抓妙蛙种子");
});

test("两段进化：下一步是抓基础形态，状态 chain-ready，后续步骤带等级", () => {
  const action = paths.finalize(paths.prepare(3, ctx()));
  assert.equal(action.status, "chain-ready");
  assert.equal(action.group, "chain");
  assert.match(action.next.label, /1号道路.*妙蛙种子/);
  const comp = require("../components.js").create(require("../view-model.js"));
  const view = next => comp.dexActions({ entries: [{ id: 3, name: "妙蛙花", action: { ...action, next } }] });
  assert.match(view(action.next), /data-dex-hunt="1"[^>]*>巡猎妙蛙种子</);
  assert.doesNotMatch(view({ ...action.next, sourceKind: "gift" }), /data-dex-hunt/);
  assert.equal(action.paths[0].steps.length, 3);
  assert.match(action.paths[0].steps[1].label, /Lv\.16/);
  assert.match(action.paths[0].steps[2].label, /Lv\.32/);
});

test("拥有基础形态且等级不足：下一步是进化，状态 blocked", () => {
  const prepared = paths.prepare(3, ctx({
    ownedIds: new Set([1]),
    planRows: new Map([[2, { targetId: 2, detail: "还差 11 级（需 Lv.16）", chips: [] }]]),
  }));
  const action = paths.finalize(prepared);
  assert.equal(action.status, "blocked");
  assert.match(action.next.label, /练到 Lv\.16/);
});

test("等级阻挡：下一步是练级动作，完整等级差留在 detail", () => {
  const prepared = paths.prepare(3, ctx({
    ownedIds: new Set([1]),
    planRows: new Map([[2, {
      targetId: 2, detail: "还差 11 级（需 Lv.16）",
      chips: [{ kind: "level", label: "还差 11 级（需 Lv.16）", state: "waiting" }],
    }]]),
  }));
  const action = paths.finalize(prepared);
  assert.equal(action.next.label, "练到 Lv.16");
  assert.equal(action.next.detail, "还差 11 级（需 Lv.16）");

  const multi = paths.finalize(paths.prepare(3, ctx({
    ownedIds: new Set([1]),
    planRows: new Map([[2, {
      targetId: 2, detail: "还差 11 级（需 Lv.16） · 缺 1 个火之石",
      chips: [
        { kind: "item", label: "缺 1 个火之石", state: "waiting" },
        { kind: "level", label: "还差 11 级（需 Lv.16）", state: "waiting" },
      ],
    }]]),
  })));
  assert.equal(multi.next.label, "缺 1 个火之石 · 练到 Lv.16");
});

const timeData = {
  pokemon: { 133: { name: "伊布" }, 196: { name: "太阳伊布" } },
  evolutions: { 133: [{ to: 196, item: "soothe-bell" }] },
};
const timePaths = create({
  data: timeData,
  acquisition: {
    sourcesFor: (id) => id === 133 ? [{
      kind: "wild", type: "野外捕捉", status: "ready", place: "1号道路",
      region: "关都", regionKey: "kanto", chapter: "灰色徽章", index: 0,
      chips: [], detail: "", regionOpen: true, resource: null,
    }] : [],
  },
  regions, wildData: { timeEvolutions: { 196: "day" } }, forms: null, noEgg: [], lays: {},
});

test("时间进化：未拥有前形态时，未来步骤标出白天", () => {
  const action = timePaths.finalize(timePaths.prepare(196, ctx()));
  const step = action.paths[0].steps[1];
  assert.match(step.label, /白天/);
  assert.ok(step.chips.some((chip) => chip.label === "白天"));
});

test("时间进化：只有时段阻挡时，下一步写等白天而不是已满足的道具", () => {
  const prepared = timePaths.prepare(196, ctx({
    ownedIds: new Set([133]),
    planRows: new Map([[196, {
      targetId: 196, source: 0, detail: "需要白天",
      chips: [{ kind: "phase", label: "需要白天", state: "waiting" }],
    }]]),
  }));
  const action = timePaths.finalize(prepared);
  assert.match(action.next.label, /白天/);
  assert.doesNotMatch(action.next.label, /安抚之铃/);
  assert.equal(action.next.detail, "需要白天");
});

test("孵蛋：拥有进化形时宝宝可孵，否则先获得父母", () => {
  const babyData = {
    pokemon: { 25: { name: "皮卡丘" }, 172: { name: "皮丘" } },
    evolutions: { 172: [{ to: 25 }] },
  };
  const allRegions = { kanto: [1, 151], johto: [152, 251] };
  const babyPaths = create({ data: babyData, acquisition: { sourcesFor: () => [] }, regions: allRegions, wildData: {}, noEgg: [], lays: {} });
  const johto = ctx({ save: { dex: {}, adv: { chapter: 0, unlocked: 0 }, travel: { to: ["johto"] } } });

  const ready = babyPaths.finalize(babyPaths.prepare(172, { ...johto, ownedIds: new Set([25]) }));
  assert.equal(ready.status, "direct-ready");
  assert.match(ready.next.label, /孵蛋.*皮卡丘/);

  const blocked = babyPaths.finalize(babyPaths.prepare(172, johto));
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.next.label, /先获得皮卡丘/);

  // 城都未解锁时，即使拥有皮卡丘也不能显示 ready。
  const locked = babyPaths.finalize(babyPaths.prepare(172, ctx({ ownedIds: new Set([25]) })));
  assert.equal(locked.status, "blocked");
  assert.match(locked.next.label, /先解锁城都/);
});

test("孵蛋：LAYS 放行幻兽，noEgg 与传说不生成路径", () => {
  const data = {
    pokemon: {
      137: { name: "多边兽" },
      233: { name: "多边兽２型" },
      489: { name: "霏欧纳", mythical: true },
      490: { name: "玛纳霏", mythical: true },
    },
    evolutions: { 137: [{ to: 233 }], 489: [{ to: 490 }] },
  };
  const lays = { 490: 489, 489: 489 };
  const made = create({ data, acquisition: { sourcesFor: () => [] }, regions, wildData: {}, noEgg: [137], lays });

  const laid = made.finalize(made.prepare(489, ctx({ ownedIds: new Set([490]) })));
  assert.equal(laid.status, "direct-ready");
  assert.match(laid.next.label, /孵蛋.*玛纳霏/);

  // 没有 LAYS 放行时，幻兽不生成孵蛋路径。
  const strict = create({ data, acquisition: { sourcesFor: () => [] }, regions, wildData: {}, noEgg: [137], lays: {} });
  assert.equal(strict.finalize(strict.prepare(489, ctx())).status, "unknown");

  // noEgg 里的宝宝不生成孵蛋路径。
  assert.equal(made.finalize(made.prepare(137, ctx({ ownedIds: new Set([233]) }))).status, "unknown");
});

test("特殊野外：现象/每日点/稀有刷新都标等条件，不给假跳转", () => {
  const fullRegions = { kanto: [1, 151], johto: [152, 251], hoenn: [252, 386], sinnoh: [387, 493], unova: [494, 649] };
  const wildData = {
    phenomena: { KINDS: { dust: { pool: { 529: 5, evolved: 15, local: 79 } } } },
    dailySpots: [{ id: 349, zones: ["Route 119|rse:hoenn-route-119-area", "Route 120|rse:hoenn-route-120-area"] }],
    rareWild: { "kanto-route-3-area": [{ id: 4, share: 0.005 }, 100] },
  };
  const specialPaths = create({ data, acquisition: { sourcesFor: () => [] }, regions: fullRegions, wildData, noEgg: [], lays: {} });

  const dust = specialPaths.specialSourcesFor(529)[0];
  assert.equal(dust.kind, "special");
  assert.equal(dust.type, "特殊野外");
  assert.equal(dust.status, "conditional");
  assert.equal(dust.chapter, null);
  assert.equal(dust.jump, null);
  assert.equal(dust.jumpBlocked, null);
  assert.equal(dust.resource, null);
  assert.equal(dust.regionKey, "unova");
  assert.deepEqual(dust.chips, [{ kind: "special", label: "沙尘", state: "unknown" }]);
  assert.match(dust.detail, /沙尘/);
  assert.match(dust.place, /合众.*沙尘/);

  const daily = specialPaths.specialSourcesFor(349)[0];
  assert.equal(daily.status, "conditional");
  assert.match(daily.detail, /每日/);
  assert.equal(daily.regionKey, "hoenn");
  assert.match(daily.detail, /Route 119/);
  assert.doesNotMatch(daily.detail, /Route 118/);

  const rare = specialPaths.specialSourcesFor(4)[0];
  assert.equal(rare.status, "conditional");
  assert.match(rare.detail, /稀有/);
  assert.equal(rare.regionKey, "kanto");
  // 稀有池里的数字条目同样进入来源。
  assert.equal(specialPaths.specialSourcesFor(100)[0].regionKey, "kanto");

  // 不在任何池里的编号与非数字键返回空。
  assert.deepEqual(specialPaths.specialSourcesFor(9999), []);
  assert.deepEqual(specialPaths.specialSourcesFor("evolved"), []);

  // 即使上游给了跳转规则，特殊来源也不能假装能跳到具体地图。
  const prepared = specialPaths.prepare(529, ctx({
    jumpFor: () => ({ jump: { regionKey: "unova", chapter: 3 }, jumpBlocked: null }),
  }));
  const action = specialPaths.finalize(prepared);
  assert.equal(action.status, "conditional");
  assert.equal(action.group, "conditional");
  assert.equal(action.next.jump, null);
});

test("资源分配：同一只个体只能服务一个 ready 目标", () => {
  const prepared = [
    { id: 2, claims: [{ token: "2:0", resources: ["mon:kanto:0"], priority: 1 }] },
    { id: 3, claims: [{ token: "3:0", resources: ["mon:kanto:0"], priority: 2 }] },
  ];
  const blocked = paths.allocate(prepared);
  assert.ok(blocked.has("3:0"));
  assert.ok(!blocked.has("2:0"));
});

test("资源分配：道具容量决定多目标是否都能 ready", () => {
  // 真实数据：风速狗和九尾共用火之石，但各自持有不同的六尾/卡蒂狗。
  const realScope = { self: {} };
  runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), realScope);
  const realData = realScope.self.PokecatchEggData;
  const firePaths = create({
    data: realData,
    acquisition: require("../dex-acquisition.js").create(realData.pokemon),
    regions: { kanto: [1, 151] },
    wildData: {}, forms: null, noEgg: [], lays: {},
  });
  const prepare = (target, root, source) => firePaths.prepare(target, {
    save: { dex: {}, adv: { chapter: 0, unlocked: 0 }, travel: { to: [] } },
    now: Date.now(), region: "kanto", ownedIds: new Set([root]),
    readyTargets: new Set([target]),
    planRows: new Map([[target, {
      targetId: target, source, item: "fire-stone",
      detail: "使用 1 个火之石",
      chips: [{ kind: "item", label: "使用 1 个火之石", state: "met" }],
    }]]),
    roamById: new Map(), questByForm: new Map(),
  });
  const arcanine = prepare(59, 58, 1);
  const ninetales = prepare(38, 37, 2);
  assert.ok(arcanine.claims.some((claim) => claim.resources.includes("item:fire-stone")));
  assert.ok(ninetales.claims.some((claim) => claim.resources.includes("item:fire-stone")));

  // 两颗火之石：两个目标都能 ready。
  assert.deepEqual([...firePaths.allocate([arcanine, ninetales], { "item:fire-stone": 2 })], []);
  // 一颗火之石或默认容量：只能留下一个目标，另一个退回备选。
  assert.deepEqual([...firePaths.allocate([arcanine, ninetales], { "item:fire-stone": 1 })],
    ["species:38:0"]);
  assert.deepEqual([...firePaths.allocate([arcanine, ninetales])], ["species:38:0"]);
});

test("资源分配：被抢占的路径标备选，入口不能显示 ready", () => {
  const noSourcePaths = create({
    data, regions, wildData: {},
    acquisition: { sourcesFor: () => [] },
    noEgg: [], lays: {},
  });
  const prepared = noSourcePaths.prepare(3, ctx({
    ownedIds: new Set([1]),
    planRows: new Map([[2, { targetId: 2, source: 0, detail: "已达到 Lv.16", chips: [] }]]),
    readyTargets: new Set([2]),
  }));
  const blocked = new Set([prepared.paths[0].claim]);
  const action = noSourcePaths.finalize(prepared, blocked);
  assert.equal(action.status, "blocked");
  assert.ok(action.paths[0].alternative);
  assert.match(`${action.next.label} ${action.next.detail}`, /备选|共用|只能/);
});

const realScope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), realScope);
const realData = realScope.self.PokecatchEggData;
const formData = require("../dex-wild-data.js");
const questData = require("../quest-data.js");
const formsModule = require("../dex-forms.js").create({ data: realData, wildData: formData, questData });

const formPaths = create({
  data: realData,
  acquisition: {
    sourcesFor: (id) => id === 479 ? [{
      kind: "wild", type: "野外捕捉", status: "ready", place: "森之洋馆",
      region: "神奥", regionKey: "sinnoh", chapter: "森之洋馆", index: 49,
      chips: [], detail: "", regionOpen: true, resource: null,
    }] : [],
  },
  regions: { sinnoh: [387, 493] },
  wildData: formData,
  forms: formsModule,
  noEgg: [], lays: {},
});

test("形态：任务形态用任务状态，未知归属标待确认", () => {
  const rotomQuest = {
    id: "rotom-heat", artId: 47901, status: "conditional", statusLabel: "等条件",
    chips: [], next: "等晴天", locations: [{ place: "227号道路", chapter: 65, regionKey: "sinnoh" }],
  };
  const heatAction = formPaths.finalize(formPaths.prepare(479, ctx({
    region: "sinnoh",
    questByForm: new Map([[47901, rotomQuest]]),
  })));
  const heat = heatAction.forms.find((form) => form.id === 47901);
  assert.equal(heat.status, "conditional");
  assert.equal(heat.next.place, "227号道路");
  assert.match(heat.next.label, /等晴天/);

  // 没有形态家族的基础物种不生成形态条目。
  assert.deepEqual(paths.finalize(paths.prepare(1, ctx())).forms, []);

  const unownAction = formPaths.finalize(formPaths.prepare(201, ctx({
    save: { dex: { 201: true }, adv: { chapter: 0, unlocked: 0 } },
    region: "sinnoh",
    questByForm: new Map(),
  })));
  const letter = unownAction.forms.find((form) => form.id === 20101);
  assert.equal(letter.owned, "unknown");
  assert.equal(letter.status, "pending");
  assert.equal(letter.group, "pending");
  assert.equal(letter.detail, "存档未记录该形态");
  assert.match(letter.next?.detail || "存档未记录该形态", /未记录/);
});

test("形态：任务缺失时回退基础来源，ready 形态参与资源分配", () => {
  const prepared = formPaths.prepare(479, ctx({ region: "sinnoh", questByForm: new Map() }));
  const heat = prepared.forms.find((form) => form.id === 47901);
  assert.equal(heat.owned, false);
  assert.equal(heat.status, "direct-ready");
  assert.equal(heat.group, "direct");
  assert.match(heat.next.label, /森之洋馆/);
  assert.ok(heat.paths[0].steps.some((step) => step.kind === "form"));
  assert.match(heat.paths[0].steps.find((step) => step.kind === "form").detail, /形态：/);
  assert.ok(prepared.claims.some((claim) => claim.token === "form:47901:0"));
});

test("形态：存档个体（电脑/培育屋/地下）已拥有的形态不再列出", () => {
  const base = { dex: {}, adv: { chapter: 0, unlocked: 0 } };
  const saves = [
    { ...base, mons: [{ id: 47901 }] },
    { ...base, pension: { mons: [{ mon: { id: 47901 } }] } },
    { ...base, under: { slots: [{ mons: [{ id: 47901 }] }] } },
  ];
  for (const save of saves) {
    const action = formPaths.finalize(formPaths.prepare(479, ctx({
      save,
      region: "sinnoh",
      questByForm: new Map(),
    })));
    assert.ok(!action.forms.some((form) => form.id === 47901));
    assert.ok(action.forms.some((form) => form.id === 47902));
  }
});

test("特殊野外作为进化链根：丑丑鱼/结草儿的目标不再落到未收录", () => {
  const realAcquisition = require("../dex-acquisition.js").create(realData.pokemon);
  const realPaths = create({
    data: realData,
    regions: require("../engine.js").REGIONS,
    acquisition: realAcquisition,
    forms: formsModule,
    wildData: formData,
    noEgg: [], lays: {},
  });
  const emptySave = { dex: {}, adv: { chapter: 0, unlocked: 0 }, travel: { to: ["hoenn", "sinnoh"] } };
  const realCtx = (region) => ctx({ save: emptySave, region });

  // 美纳斯：丑丑鱼（每日特殊点）→ 美丽鳞片。
  const milotic = realPaths.finalize(realPaths.prepare(350, realCtx("hoenn")));
  assert.equal(milotic.status, "conditional");
  assert.equal(milotic.group, "conditional");
  assert.match(milotic.next.label, /每日特殊点/);
  assert.match(milotic.next.detail, /Route 119/);
  assert.match(milotic.paths[0].steps[1].label, /美丽鳞片/);

  // 结草贵妇 / 绅士蛾：结草儿（蜜树特殊野外）→ Lv.20。
  for (const id of [413, 414]) {
    const action = realPaths.finalize(realPaths.prepare(id, realCtx("sinnoh")));
    assert.equal(action.status, "conditional");
    assert.equal(action.group, "conditional");
    assert.match(action.next.label, /每日特殊点/);
    assert.equal(action.unknownReason, undefined);
    assert.equal(action.paths[0].steps.length, 2);
  }
});
