const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../dex-checklist.js");

const regions = { kanto: [1, 151], johto: [152, 251] };
const data = { pokemon: {
  1: { name: "妙蛙种子" }, 2: { name: "妙蛙草" }, 6: { name: "喷火龙" },
  152: { name: "菊草叶" }, 243: { name: "雷公" },
} };
const NOW = new Date(2026, 11, 1, 13).getTime();

const makeSave = (overrides = {}) => ({
  dex: {},
  adv: { chapter: 0, unlocked: 0, badges: [], gifts: {} },
  items: {},
  ...overrides,
});

const emptyPlan = (regionKey = "kanto") => ({
  region: regionKey === "johto" ? "城都" : "关都",
  regionKey,
  readyCount: 0,
  itemCount: 0,
  levelCount: 0,
  ready: [],
  blocked: [],
});

const basePlanner = {
  analyze: () => ({
    ...emptyPlan("kanto"),
    readyCount: 1,
    ready: [{
      targetId: 2, sourceName: "妙蛙种子", sourceLevel: 16, targetName: "妙蛙草",
      detail: "已达到 Lv.16", chips: [{ kind: "level", label: "已达到 Lv.16", state: "met" }],
    }],
  }),
};

const gift = {
  kind: "gift", type: "剧情赠送", place: "大木博士的研究所", region: "关都", regionKey: "kanto",
  chapter: "灰色徽章", index: 0, status: "ready", detail: "3 选 1", regionOpen: true,
  chips: [{ kind: "gift", label: "3 选 1", state: "met" }],
};
const wild = {
  kind: "wild", type: "野外捕捉", place: "常青森林", region: "关都", regionKey: "kanto",
  chapter: "灰色徽章", index: 0, status: "ready", detail: "白天可遇见", regionOpen: true,
  chips: [{ kind: "phase", label: "白天", state: "active" }],
};
const blocked = {
  kind: "wild", type: "野外捕捉", place: "白银山", region: "关都", regionKey: "kanto",
  chapter: "灰色徽章", index: 5, status: "blocked", detail: "还差 22 级",
  regionOpen: true, chips: [{ kind: "level", label: "还差 22 级", state: "waiting" }],
};

const baseAcquisition = { missing: () => [
  { id: 1, name: "妙蛙种子", sources: [gift, wild] },
  { id: 2, name: "妙蛙草", sources: [] },
  { id: 6, name: "喷火龙", sources: [blocked] },
] };

const noRoam = { analyze: () => ({ rows: [] }), formatDuration: () => "12:00" };
const make = ({ planner = basePlanner, acquisition = baseAcquisition, roam = noRoam,
  paths = null, forms = null, quest = null } = {}) =>
  create({ data, regions, planner, acquisition, roam, paths, forms, quest });
const byId = (model, id) => model.entries.find((entry) => entry.id === id);

test("build：进度、分组、首选与跳转", () => {
  const checklist = make();
  const save = makeSave();
  const model = checklist.build(save, NOW, "kanto");
  assert.equal(model.total, 3);
  assert.equal(model.registered, 0);
  assert.deepEqual(model.counts, { ready: 2, blocked: 1, unknown: 0 });

  const bulb = byId(model, 1);
  assert.equal(bulb.status, "ready");
  assert.equal(bulb.primary.kind, "gift");
  assert.deepEqual(bulb.primary.jump, { regionKey: "kanto", chapter: 0 });
  assert.equal(bulb.extra, 1);

  const ivy = byId(model, 2);
  assert.equal(ivy.status, "ready");
  assert.equal(ivy.primary.kind, "evolution");
  assert.equal(ivy.primary.jump, null);

  assert.equal(checklist.matches(bulb, "大木", "all"), true);
  assert.equal(checklist.matches(bulb, "大木", "blocked"), false);
});

test("used-only 与 no-source 落在 unknown 的不同原因", () => {
  const usedSource = {
    kind: "gift", type: "剧情赠送", place: "大木博士的研究所", chapter: "灰色徽章",
    status: "used", detail: "已领取", regionKey: "kanto", index: 0, regionOpen: true, chips: [],
  };
  const used = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [{ id: 1, name: "妙蛙种子", sources: [usedSource] }] },
  }).build(makeSave(), NOW, "kanto").entries[0];
  assert.equal(used.status, "unknown");
  assert.equal(used.usedOnly, true);
  assert.equal(used.unknownReason, "used");
  assert.equal(used.primary.kind, "gift");
  assert.equal(used.primary.jump, null);

  const none = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [{ id: 1, name: "妙蛙种子", sources: [] }] },
  }).build(makeSave(), NOW, "kanto").entries[0];
  assert.equal(none.status, "unknown");
  assert.equal(none.usedOnly, false);
  assert.equal(none.unknownReason, "no-source");
  assert.equal(none.primary, null);
});

test("planner 返回 null 时仍用地点来源构建，并按存档章节选地区", () => {
  const checklist = make({
    planner: { analyze: () => null },
    acquisition: { missing: () => [{ id: 152, name: "菊草叶", sources: [] }] },
  });
  const save = makeSave({ adv: { chapter: 14, unlocked: 14, badges: [], gifts: {} } });
  const model = checklist.build(save, NOW);
  assert.equal(model.regionKey, "johto");
  assert.equal(model.plannerAvailable, false);
  assert.equal(model.entries.length, 1);
  assert.equal(model.entries[0].name, "菊草叶");
});

test("后联盟章节在通关前禁用跳转，通关后恢复", () => {
  const postLeague = {
    kind: "wild", type: "野外捕捉", place: "白银山", region: "城都", regionKey: "johto",
    chapter: "白银山", index: 30, status: "blocked", detail: "先推进",
    regionOpen: true, chips: [{ kind: "chapter", label: "推进到「白银山」章节", state: "waiting" }],
  };
  const checklist = make({
    planner: { analyze: () => emptyPlan("johto") },
    acquisition: { missing: () => [{ id: 152, name: "菊草叶", sources: [postLeague] }] },
  });
  const save = makeSave({ adv: { chapter: 14, unlocked: 25, badges: [], gifts: {} } });
  const before = checklist.build(save, NOW, "johto");
  assert.equal(before.entries[0].primary.jump, null);
  assert.equal(before.entries[0].primary.jumpBlocked, "通关联盟后地图显示");

  save.adv.unlocked = 30;
  const after = checklist.build(save, NOW, "johto");
  assert.deepEqual(after.entries[0].primary.jump, { regionKey: "johto", chapter: 30 });
  assert.equal(after.entries[0].primary.jumpBlocked, null);
});

test("地区未解锁时 jumpBlocked 指向解锁", () => {
  const locked = {
    kind: "gift", type: "剧情赠送", place: "大木博士的研究所", region: "城都", regionKey: "johto",
    chapter: "飞翼徽章", index: 14, status: "blocked", detail: "先解锁城都",
    regionOpen: false, chips: [{ kind: "region", label: "先解锁城都", state: "waiting" }],
  };
  const model = make({
    planner: { analyze: () => emptyPlan("johto") },
    acquisition: { missing: () => [{ id: 152, name: "菊草叶", sources: [locked] }] },
  }).build(makeSave(), NOW, "johto");
  assert.equal(model.entries[0].primary.jump, null);
  assert.match(model.entries[0].primary.jumpBlocked, /^先解锁/);
});

test("游走神兽合并为 ready 来源，天气只展示", () => {
  const roam = {
    analyze: () => ({ rows: [{
      id: 243, name: "雷公", region: "johto", regionName: "城都", status: "here",
      at: { ch: 20 }, chapter: 20, chapterName: "第7章", chapterLabel: "城都 · 第7章",
      remainMs: 72000, weatherName: "雷雨", unlocked: true, caught: false,
    }] }),
    formatDuration: () => "12:00",
  };
  const model = make({
    planner: { analyze: () => emptyPlan("johto") },
    acquisition: { missing: () => [{ id: 243, name: "雷公", sources: [] }] },
    roam,
  }).build(makeSave({ adv: { chapter: 14, unlocked: 14, badges: [], gifts: {} } }), NOW, "johto");
  const entry = model.entries[0];
  assert.equal(entry.status, "ready");
  assert.equal(entry.primary.kind, "roamer");
  assert.deepEqual(entry.primary.jump, { regionKey: "johto", chapter: 20 });
  assert.ok(entry.primary.chips.some((chip) => chip.label === "雷雨" && chip.state === "met"));
  const remain = entry.primary.chips.find((chip) => chip.label.startsWith("剩 "));
  assert.equal(remain.label, "剩 2 分");
});

test("游走神兽：到期时不给倒计时，只标位置待刷新", () => {
  const roam = {
    analyze: () => ({ rows: [{
      id: 243, name: "雷公", region: "johto", regionName: "城都", status: "expired",
      at: { ch: 20 }, chapter: 20, chapterName: "第7章", chapterLabel: "城都 · 第7章",
      remainMs: -1000, weatherName: "雷雨", unlocked: true, caught: false,
    }] }),
    formatDuration: () => "12:00",
  };
  const entry = make({
    planner: { analyze: () => emptyPlan("johto") },
    acquisition: { missing: () => [{ id: 243, name: "雷公", sources: [] }] },
    roam,
  }).build(makeSave({ adv: { chapter: 14, unlocked: 14, badges: [], gifts: {} } }), NOW, "johto").entries[0];
  assert.equal(entry.status, "blocked");
  assert.equal(entry.primary.jump, null);
  assert.ok(entry.primary.chips.some((chip) => chip.label === "位置待刷新" && chip.state === "waiting"));
  assert.ok(!entry.primary.chips.some((chip) => chip.label.startsWith("剩 ")));
});

test("jumpRefusal 顺序：jumping → roam → chapter", () => {
  const checklist = make();
  assert.equal(checklist.jumpRefusal({ jumping: true }), "jumping");
  assert.equal(checklist.jumpRefusal({ roamRunning: true, chapter: 0 }), "roam");
  assert.equal(checklist.jumpRefusal({ roamRestarting: true, chapter: 0 }), "roam");
  assert.equal(checklist.jumpRefusal({ chapter: null }), "chapter");
  assert.equal(checklist.jumpRefusal({ chapter: -1 }), "chapter");
  assert.equal(checklist.jumpRefusal({ chapter: 0 }), null);
});

test("blocked 来源按章节先于来源类型排序", () => {
  const lateGift = {
    kind: "gift", type: "剧情赠送", place: "晚章赠送", region: "关都", regionKey: "kanto",
    chapter: "灰色徽章", index: 10, status: "blocked", detail: "x",
    regionOpen: true, chips: [{ kind: "level", label: "x", state: "waiting" }],
  };
  const earlyWild = {
    kind: "wild", type: "野外捕捉", place: "早章野外", region: "关都", regionKey: "kanto",
    chapter: "灰色徽章", index: 5, status: "blocked", detail: "y",
    regionOpen: true, chips: [{ kind: "level", label: "y", state: "waiting" }],
  };
  const entry = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [{ id: 1, name: "妙蛙种子", sources: [lateGift, earlyWild] }] },
  }).build(makeSave(), NOW, "kanto").entries[0];
  assert.equal(entry.primary.place, "早章野外");
});

test("build 不修改输入存档", () => {
  const checklist = make();
  const save = makeSave();
  const before = JSON.stringify(save);
  checklist.build(save, NOW, "kanto");
  assert.equal(JSON.stringify(save), before);
});

test("blocked 条目的首选来源优先 conditional", () => {
  const conditional = {
    kind: "wild", type: "野外捕捉", place: "常青森林", region: "关都", regionKey: "kanto",
    chapter: "灰色徽章", index: 0, status: "conditional", detail: "看游戏天气",
    regionOpen: true, chips: [{ kind: "weather", label: "看游戏天气", state: "unknown" }],
  };
  const lockedGift = {
    kind: "gift", type: "剧情赠送", place: "大木博士的研究所", region: "城都", regionKey: "johto",
    chapter: "飞翼徽章", index: 14, status: "blocked", detail: "先解锁城都",
    regionOpen: false, chips: [{ kind: "region", label: "先解锁城都", state: "waiting" }],
  };
  const entry = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [{ id: 1, name: "妙蛙种子", sources: [lockedGift, conditional] }] },
  }).build(makeSave(), NOW, "kanto").entries[0];
  assert.equal(entry.status, "blocked");
  assert.equal(entry.primary.status, "conditional");
});

test("游走神兽：locked/away/expired/caught 的归类", () => {
  const base = {
    id: 243, name: "雷公", region: "johto", regionName: "城都", at: { ch: 20 },
    chapter: 20, chapterName: "第7章", chapterLabel: "城都 · 第7章",
    remainMs: 72000, weatherName: "雷雨", caught: false,
  };
  const build = (row) => make({
    planner: { analyze: () => emptyPlan("johto") },
    acquisition: { missing: () => [{ id: 243, name: "雷公", sources: [] }] },
    roam: { analyze: () => ({ rows: [{ ...base, ...row }] }), formatDuration: () => "12:00" },
  }).build(makeSave({ adv: { chapter: 14, unlocked: 14, badges: [], gifts: {} } }), NOW, "johto").entries[0];

  const locked = build({ unlocked: false, status: "locked" });
  assert.equal(locked.status, "blocked");
  assert.equal(locked.primary.status, "blocked");
  assert.match(locked.primary.jumpBlocked, /^先解锁/);

  const away = build({ unlocked: true, status: "away" });
  assert.equal(away.status, "ready");
  assert.deepEqual(away.primary.jump, { regionKey: "johto", chapter: 20 });

  const expired = build({ unlocked: true, status: "expired", remainMs: -1 });
  assert.equal(expired.status, "blocked");
  assert.equal(expired.primary.jump, null);
  assert.ok(expired.primary.chips.some((chip) => chip.label === "位置待刷新"));

  const caught = build({ unlocked: true, status: "caught" });
  assert.equal(caught.status, "unknown");
  assert.equal(caught.usedOnly, true);
  assert.equal(caught.primary.status, "used");
});

test("混合状态的条目按 ready → blocked → unknown 排序", () => {
  const model = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [
      { id: 6, name: "喷火龙", sources: [] },
      { id: 2, name: "妙蛙草", sources: [blocked] },
      { id: 1, name: "妙蛙种子", sources: [wild] },
    ] },
  }).build(makeSave(), NOW, "kanto");
  assert.deepEqual(model.entries.map((entry) => entry.id), [1, 2, 6]);
});

test("全地图：跨地区聚合缺失，并按地区章节生成路线分组", () => {
  const johtoWild = {
    kind: "wild", type: "野外捕捉", place: "30号道路", region: "城都", regionKey: "johto",
    chapter: "飞翼徽章", index: 14, status: "blocked", detail: "先推进",
    regionOpen: true, chips: [{ kind: "chapter", label: "推进到「飞翼徽章」章节", state: "waiting" }],
  };
  const checklist = make({
    planner: { analyze: (save, now, region) => emptyPlan(region) },
    acquisition: {
      missing: (save, region) => region === "johto"
        ? [{ id: 152, name: "菊草叶", sources: [johtoWild] }]
        : [{ id: 1, name: "妙蛙种子", sources: [wild] }],
    },
  });
  const model = checklist.build(makeSave(), NOW, "all");
  assert.equal(model.global, true);
  assert.equal(model.regionKey, "all");
  assert.equal(model.regionName, "全地图");
  assert.equal(model.total, 5);
  assert.equal(model.registered, 3);
  assert.deepEqual(model.entries.map((entry) => entry.id), [1, 152]);
  assert.deepEqual(model.routes.map((route) => route.key), ["kanto:0", "johto:14"]);
  assert.equal(model.routes[1].regionName, "城都");
  assert.equal(model.routes[1].chapterName, "飞翼徽章");
  assert.equal(model.routes[1].count, 1);
  assert.equal(model.routes[1].places[0].place, "30号道路");
  assert.equal(model.routes[1].places[0].entries[0].status, "blocked");
  assert.match(model.routes[1].places[0].entries[0].search, /菊草叶/);
});

test("来源读取失败时标记 missingError，而不是假装地区已补齐", () => {
  const model = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => { throw new Error("boom"); } },
  }).build(makeSave(), NOW, "kanto");
  assert.equal(model.missingError, true);
  assert.deepEqual(model.entries, []);
});

test("行动清单：entry.action 与 actionCounts", () => {
  const fakePaths = {
    prepare: (id) => ({
      id, directSources: [], claims: [],
      paths: id === 2 ? [{
        steps: [{ kind: "evolve", status: "ready", label: "进化成妙蛙草", detail: "" }],
        status: "ready", claim: null,
      }] : [],
      forms: [],
    }),
    allocate: () => new Set(),
    finalize: (prepared) => prepared.paths.length
      ? { status: "direct-ready", group: "direct", next: prepared.paths[0].steps[0], paths: prepared.paths, forms: [] }
      : { status: "unknown", group: "unknown", next: null, paths: [], forms: [] },
  };
  const model = make({ paths: fakePaths }).build(makeSave(), NOW, "kanto");
  const ivy = model.entries.find((entry) => entry.id === 2);
  assert.equal(ivy.action.group, "direct");
  assert.equal(ivy.key, "species:2");
  assert.equal(ivy.kind, "species");
  assert.ok(model.actionCounts.direct >= 1);
  assert.equal(model.formProgress, null);
});

test("行动清单：actionCounts 按家族最佳形态改写后的分组统计", () => {
  const formsFixture = {
    families: new Map([[1, [{ id: 101, label: "妙蛙种子 · 形态" }]]]),
    list: [{ id: 101, base: 1, collectible: true, candidate: false }],
    owned: () => false,
    familyOf: (base) => base === 1 ? [{ id: 101, label: "妙蛙种子 · 形态" }] : [],
  };
  const fakePaths = {
    prepare: (id) => ({
      id, directSources: [], claims: [], paths: [],
      forms: id === 1
        ? [{ id: 101, label: "妙蛙种子 · 形态", owned: false, status: "direct-ready",
          group: "direct", next: { label: "去常青森林" }, paths: [] }]
        : [],
    }),
    allocate: () => new Set(),
    finalize: (prepared) => prepared.forms.length
      // 基础物种本身没有路径（unknown），但形态是 direct-ready。
      ? { status: "unknown", group: "unknown", next: null, paths: [], forms: prepared.forms }
      : { status: "unknown", group: "unknown", next: null, paths: [], forms: [] },
  };
  const model = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [{ id: 1, name: "妙蛙种子", sources: [] }] },
    paths: fakePaths,
    forms: formsFixture,
  }).build(makeSave(), NOW, "kanto");
  // 物种行按最佳形态记到 direct，而不是停留在改写前的 unknown。
  assert.equal(model.actionCounts.direct, 2);
  assert.equal(model.actionCounts.unknown, 0);
});

test("行动清单：allocate 收到存档背包与 link 仓库里的道具容量", () => {
  let capacities = null;
  const fakePaths = {
    prepare: (id) => ({ id, directSources: [], claims: [], paths: [], forms: [] }),
    allocate: (list, caps) => {
      capacities = caps;
      return new Set();
    },
    finalize: () => ({ status: "unknown", group: "unknown", next: null, paths: [], forms: [] }),
  };
  const model = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: { missing: () => [{ id: 1, name: "妙蛙种子", sources: [] }] },
    paths: fakePaths,
  }).build(makeSave({
    items: { "fire-stone": 2 },
    link: { stash: { items: { "fire-stone": 1, "water-stone": 1 } } },
  }), NOW, "kanto");
  assert.ok(model);
  assert.deepEqual(capacities, { "item:fire-stone": 3, "item:water-stone": 1 });
});

test("行动清单：组内按下一步的地区、章节、地点排序", () => {
  const fakePaths = {
    prepare: (id) => ({
      id, directSources: [], claims: [], forms: [],
      paths: [{ status: "conditional", steps: [{ kind: "source", status: "conditional", label: "x" }] }],
    }),
    allocate: () => new Set(),
    finalize: (prepared) => ({
      status: "conditional",
      group: "conditional",
      next: {
        kind: "source", status: "conditional", label: `x${prepared.id}`,
        regionKey: "kanto", chapter: prepared.id === 1 ? 5 : 2,
        place: prepared.id === 1 ? "B地点" : "A地点", sourceKind: "wild",
      },
      paths: prepared.paths,
      forms: [],
    }),
  };
  const model = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: {
      missing: () => [
        { id: 1, name: "妙蛙种子", sources: [] },
        { id: 2, name: "妙蛙草", sources: [] },
      ],
    },
    paths: fakePaths,
  }).build(makeSave(), NOW, "kanto");
  assert.deepEqual(model.entries.map((entry) => entry.id), [2, 1]);
});

test("行动清单：已登记基础物种 + 缺失形态生成 family 条目", () => {
  const formsFixture = {
    families: new Map([[1, [{ id: 101, label: "妙蛙种子 · 形态" }]]]),
    list: [{ id: 101, base: 1, collectible: true, candidate: false }],
    owned: () => false,
    familyOf: (base) => base === 1 ? [{ id: 101, label: "妙蛙种子 · 形态" }] : [],
  };
  const fakePaths = {
    prepare: (id) => ({
      id, directSources: [], claims: [], paths: [],
      forms: id === 1 ? [{
        id: 101, label: "妙蛙种子 · 形态", owned: false, status: "direct-ready",
        group: "direct", next: { label: "去常青森林" }, paths: [],
      }] : [],
    }),
    allocate: () => new Set(),
    finalize: (prepared) => prepared.forms.length
      ? { status: "direct-ready", group: "direct", next: prepared.forms[0].next, paths: [], forms: prepared.forms }
      : { status: "unknown", group: "unknown", next: null, paths: [], forms: [] },
  };
  const model = make({ paths: fakePaths, forms: formsFixture })
    .build(makeSave({ dex: { 1: true } }), NOW, "kanto");
  const family = model.entries.find((entry) => entry.key === "family:1");
  assert.ok(family);
  assert.equal(family.kind, "family");
  assert.equal(family.action.forms[0].id, 101);
  assert.equal(family.action.paths.length, 0);
  assert.equal(family.action.next.label, "去常青森林");
  assert.equal(family.status, "ready");
  assert.deepEqual(model.formProgress, { owned: 0, total: 1 });
  assert.match(family.search, /妙蛙种子 · 形态/);
});

test("行动清单：信息形态不计入统计，family-only 不取基础来源", () => {
  const formsFixture = {
    families: new Map([[1, []]]),
    list: [
      { id: 101, base: 1, collectible: false, candidate: false },
      { id: 102, base: 1, collectible: true, candidate: false },
      { id: 103, base: 1, collectible: false, candidate: true },
    ],
    owned: () => false,
    familyOf: () => [],
  };
  const fakePaths = {
    prepare: (id) => ({
      id, directSources: [], claims: [], paths: [],
      forms: id === 1 ? [
        { id: 101, label: "信息形态", owned: false, status: "direct-ready", group: "direct", next: { label: "去草动" }, paths: [] },
        { id: 102, label: "可收集形态", owned: false, status: "blocked", group: "blocked", next: { label: "等雨天" }, paths: [] },
        { id: 103, label: "候选形态", owned: false, status: "conditional", group: "conditional", next: { label: "等季节" }, paths: [] },
      ] : [],
    }),
    allocate: () => new Set(),
    finalize: (prepared) => prepared.forms.length
      ? { status: "direct-ready", group: "direct", next: { label: "去草动" }, paths: [], forms: prepared.forms }
      : { status: "unknown", group: "unknown", next: null, paths: [], forms: [] },
  };
  const model = make({ paths: fakePaths, forms: formsFixture })
    .build(makeSave({ dex: { 1: true } }), NOW, "kanto");
  const family = model.entries.find((entry) => entry.key === "family:1");
  assert.equal(family.action.forms.length, 3);
  const info = family.action.forms.find((form) => form.id === 101);
  assert.equal(info.collectible, false);
  assert.equal(info.candidate, false);
  // 家族分组只取 countable 形态，基础来源（direct）和信息形态（direct）都不参与。
  assert.equal(family.action.group, "conditional");
  assert.equal(family.action.next.label, "等季节");
  // 信息形态不计入 actionCounts：direct 只剩缺失物种本身。
  assert.equal(model.actionCounts.direct, 1);
  assert.equal(model.actionCounts.blocked, 1);
  assert.equal(model.actionCounts.conditional, 1);
  // 分母只算 collectible 形态；candidate 形态展示但不计入分母。
  assert.deepEqual(model.formProgress, { owned: 0, total: 1 });
});

test("行动清单：家族形态进度按可收集与归属统计", () => {
  const familyForms = [
    { id: 101, label: "信息形态" },
    { id: 102, label: "形态二" },
    { id: 103, label: "形态三" },
    { id: 104, label: "形态四" },
    { id: 105, label: "形态五" },
    { id: 106, label: "形态六" },
  ];
  const formsFixture = {
    families: new Map([[1, familyForms]]),
    list: familyForms.map((form, index) => ({
      ...form,
      base: 1,
      collectible: index > 0,
      candidate: false,
    })),
    owned: (id) => [102, 103, 104].includes(id) ? true : false,
    familyOf: (base) => base === 1 ? familyForms : [],
  };
  const fakePaths = {
    prepare: (id) => ({
      id, directSources: [], claims: [], paths: [],
      forms: id === 1 ? [
        { id: 101, label: "信息形态", owned: false, status: "unknown", group: "unknown", next: null, paths: [] },
        { id: 105, label: "形态五", owned: false, status: "unknown", group: "unknown", next: null, paths: [] },
        { id: 106, label: "形态六", owned: false, status: "unknown", group: "unknown", next: null, paths: [] },
      ] : [],
    }),
    allocate: () => new Set(),
    finalize: (prepared) => prepared.forms.length
      ? { status: "unknown", group: "unknown", next: null, paths: [], forms: prepared.forms }
      : { status: "unknown", group: "unknown", next: null, paths: [], forms: [] },
  };
  const model = make({ paths: fakePaths, forms: formsFixture })
    .build(makeSave({ dex: { 1: true } }), NOW, "kanto");
  const family = model.entries.find((entry) => entry.key === "family:1");
  assert.ok(family);
  // 信息形态不计入分母；已拥有的 102/103/104 计入分子。
  assert.deepEqual(family.familyProgress, { owned: 3, total: 5, unknown: 0 });
});

test("build：天气查询传给来源、进化与路径", () => {
  const query = { at() {}, next() {} };
  let sourceWeather = null;
  let pathWeather = null;
  let evolutionWeather = null;
  const fakePaths = {
    prepare: (id, ctx) => {
      pathWeather = ctx.weatherQuery;
      return null;
    },
    allocate: () => new Set(),
    finalize: () => ({ status: "unknown", group: "unknown", next: null, paths: [], forms: [] }),
  };
  const checklist = make({
    planner: { analyze: (save, now, region, weather) => {
      evolutionWeather = weather;
      return emptyPlan();
    } },
    acquisition: {
      missing: (save, region, now, weather) => {
        sourceWeather = weather;
        return [{ id: 1, name: "妙蛙种子", sources: [] }];
      },
    },
    paths: fakePaths,
  });
  checklist.build(makeSave(), NOW, "kanto", { weatherQuery: query });
  assert.equal(sourceWeather, query);
  assert.equal(evolutionWeather, query);
  assert.equal(pathWeather, query);
});
