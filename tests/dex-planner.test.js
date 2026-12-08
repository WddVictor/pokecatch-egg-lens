const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { create, currentRegion, regionDone } = require("../dex-planner.js");

const scope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
const planner = create(scope.self.PokecatchEggData);

function localSave(overrides = {}) {
  return {
    mons: [
      { uid: "seed", id: 1, level: 16 },
      { uid: "mouse", id: 25, level: 20 },
      { uid: "eevee", id: 133, level: 20 },
      { uid: "puppy", id: 58, level: 20 },
      { uid: "lizard", id: 4, level: 14 },
    ],
    dex: {},
    items: { "thunder-stone": 1 },
    ...overrides,
  };
}

test("只把能同时完成的进化计入顶部，并列出缺道具和缺等级", () => {
  const save = localSave();
  const before = JSON.stringify(save);
  const result = planner.analyze(save);
  assert.equal(result.region, "关都");
  assert.equal(result.readyCount, 2);
  assert.deepEqual(result.ready.map(({ targetId }) => targetId).sort((a, b) => a - b), [2, 26, 135]);
  assert.match(result.ready.find(({ alternative }) => alternative).alternative, /共用.*雷之石/);
  assert.match(result.blocked.find(({ targetId }) => targetId === 59).detail, /缺 1 颗火之石/);
  assert.match(result.blocked.find(({ targetId }) => targetId === 5).detail, /还差 2 级/);
  assert.equal(JSON.stringify(save), before);
});

test("同一只伊布的进化分支最多补一格，登记过的目标从清单移除", () => {
  const save = localSave({
    mons: [{ uid: "eevee", id: 133, level: 20 }],
    items: { "thunder-stone": 1, "water-stone": 1, "fire-stone": 1 },
    dex: { 134: { caught: 1 } },
  });
  const result = planner.analyze(save);
  assert.equal(result.readyCount, 1);
  assert.deepEqual(result.ready.map(({ targetId }) => targetId), [135, 136]);
  assert.match(result.ready[1].alternative, /同一只伊布/);
});

test("选择能补最多格的道具分配组合", () => {
  const save = localSave({
    mons: [{ uid: "eevee", id: 133, level: 20 }, { uid: "mouse", id: 25, level: 20 }],
    items: { "thunder-stone": 1, "fire-stone": 1 },
  });
  const result = planner.analyze(save);
  assert.equal(result.readyCount, 2);
  assert.deepEqual(result.ready.filter(({ alternative }) => !alternative).map(({ targetId }) => targetId), [26, 136]);
});

test("等级上限、另一地区的道具和时段不会被算成现在能补", () => {
  const save = localSave({
    mons: [{ uid: "wartortle", id: 8, level: 20, reg: "kanto" }, { uid: "puppy", id: 58, level: 20, reg: "kanto" }],
    items: {},
    adv: { chapter: 0, unlocked: 0 },
    link: { side: "from", from: "kanto", to: "johto", stash: { items: { "fire-stone": 1 } } },
  });
  const result = planner.analyze(save);
  assert.equal(result.readyCount, 0);
  assert.match(result.blocked.find(({ targetId }) => targetId === 9).detail, /等级上限 Lv\.20/);
  assert.match(result.blocked.find(({ targetId }) => targetId === 59).detail, /火之石在另一地区/);

  const johto = localSave({
    mons: [{ uid: "eevee", id: 133, level: 18, reg: "johto" }],
    items: { "soothe-bell": 1 },
    adv: { chapter: 14, unlocked: 14 },
  });
  const night = planner.analyze(johto, new Date(2026, 11, 1, 23).getTime());
  assert.deepEqual(night.ready.map(({ targetId }) => targetId), [197]);
  assert.match(night.blocked.find(({ targetId }) => targetId === 196).detail, /白天/);
});

const day = new Date(2026, 11, 1, 13).getTime();
const night = new Date(2026, 11, 1, 23).getTime();

test("chips：缺等级、缺道具、需要夜晚、已达成的等级", () => {
  const result = planner.analyze(localSave(), day);
  const chipsOf = (targetId) => result.blocked.find((row) => row.targetId === targetId).chips;
  assert.ok(chipsOf(5).some((chip) =>
    chip.kind === "level" && /还差 2 级/.test(chip.label) && chip.state === "waiting"));
  assert.ok(chipsOf(59).some((chip) =>
    chip.kind === "item" && /缺 1 颗火之石/.test(chip.label) && chip.state === "waiting"));
  const johto = localSave({
    mons: [{ uid: "eevee", id: 133, level: 18, reg: "johto" }],
    items: { "soothe-bell": 1 },
    adv: { chapter: 14, unlocked: 14 },
  });
  const umbreon = planner.analyze(johto, day).blocked.find((row) => row.targetId === 197);
  assert.ok(umbreon.chips.some((chip) =>
    chip.kind === "phase" && chip.label === "需要夜晚" && chip.state === "waiting"));
  const ivysaur = planner.analyze(localSave(), day).ready.find((row) => row.targetId === 2);
  assert.ok(ivysaur.chips.some((chip) =>
    chip.kind === "level" && chip.state === "met"));
});

test("currentRegion 与 regionDone", () => {
  assert.equal(currentRegion({ adv: { chapter: 20 } }, day), "johto");
  assert.equal(currentRegion({}, day), "kanto");
  assert.equal(regionDone({ adv: { unlocked: 29 } }, "johto"), false);
  assert.equal(regionDone({ adv: { unlocked: 30 } }, "johto"), true);
  assert.equal(regionDone({ adv: { unlocked: 14 } }, "kanto"), true);
});

test("ownedIds：汇总 PC、培育屋与地下洞窟的物种", () => {
  const save = localSave({
    mons: [{ uid: "mouse", id: 25, level: 10 }],
    pension: { mons: [{ mon: { id: 133 } }] },
    under: { slots: [{ mons: [{ id: 132 }] }] },
  });
  assert.deepEqual([...planner.ownedIds(save)].sort((a, b) => a - b), [25, 132, 133]);
});

test("压缩存档：完整解包的等阶阻止进化且不修改输入", () => {
  const save = {
    fmt: 2,
    mz: {
      m: [["00000001", 25, 20, 1234, 0, 0, 500, { rank: 1 }]],
      r: ["kanto"],
      w: ["常青森林"],
    },
    dex: {},
    items: { "thunder-stone": 1 },
  };
  const before = JSON.stringify(save);
  const result = planner.analyze(save);
  assert.equal(result.readyCount, 0);
  const blocked = result.blocked.find(({ targetId }) => targetId === 26);
  assert.ok(blocked);
  assert.ok(blocked.chips.some((chip) => chip.kind === "rank"));
  assert.equal(JSON.stringify(save), before);
});

test("卡洛斯章节 84–101，冠军完成和等级上限跟随实际进度", () => {
  assert.equal(currentRegion({ adv: { chapter: 83 } }, day), "unova");
  assert.equal(currentRegion({ adv: { chapter: 84 } }, day), "kalos");
  assert.equal(currentRegion({ adv: { chapter: 101 } }, day), "kalos");
  assert.equal(regionDone({ adv: { unlocked: 100 } }, "kalos"), false);
  assert.equal(regionDone({ adv: { unlocked: 100, badges: ["Maître Kalos"] } }, "kalos"), true);
  const analyze = (chapter) => planner.analyze(localSave({
    adv: { chapter, unlocked: chapter },
    mons: [{ id: 651, uid: "quilladin", level: 18, reg: "kalos" }],
  }), day);
  assert.equal(analyze(84).region, "卡洛斯");
  assert.match(analyze(84).blocked.find(({ targetId }) => targetId === 652).detail, /等级上限 Lv\.18/);
  assert.match(analyze(86).blocked.find(({ targetId }) => targetId === 652).detail, /等级上限 Lv\.27/);
  assert.ok(!analyze(88).blocked.find(({ targetId }) => targetId === 652).chips.some(({ kind }) => kind === "cap"));
});

test("卡洛斯特殊进化保留真实时段、天气、翻转和消耗品", () => {
  const save = localSave({
    adv: { chapter: 95, unlocked: 95 },
    mons: [
      { id: 705, level: 50, reg: "kalos" }, { id: 674, level: 32, reg: "kalos" },
      { id: 686, level: 30, reg: "kalos" }, { id: 696, level: 39, reg: "kalos" },
      { id: 698, level: 39, reg: "kalos" }, { id: 682, level: 30, reg: "kalos" },
      { id: 684, level: 30, reg: "kalos" }, { id: 665, level: 12, reg: "kalos" },
    ],
    items: { "whipped-dream": 1 },
  });
  const result = planner.analyze(save, day);
  const blocked = (id) => result.blocked.find(({ targetId }) => targetId === id);
  assert.deepEqual(result.ready.map(({ targetId }) => targetId), [685, 697]);
  assert.match(blocked(683).detail, /香袋/);
  assert.match(blocked(687).detail, /翻转/);
  assert.match(blocked(675).detail, /夜晚/);
  assert.match(blocked(699).detail, /夜晚/);
  assert.ok(blocked(706).chips.some(({ kind, state }) => kind === "weather" && state === "unknown"));
  assert.ok(blocked(666).chips.some(({ kind, state }) => kind === "form" && state === "unknown"));
  const rain = planner.analyze(save, night, "kalos", { at: () => ({ key: "fog", source: "live" }) });
  assert.deepEqual(rain.ready.map(({ targetId }) => targetId), [675, 685, 699, 706]);
  const forecast = planner.analyze(save, day, "kalos", { at: () => ({ key: "fog", source: "model" }) });
  assert.ok(!forecast.ready.some(({ targetId }) => targetId === 706));
});
