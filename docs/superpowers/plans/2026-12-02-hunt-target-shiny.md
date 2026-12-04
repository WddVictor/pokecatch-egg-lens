# 巡猎目标闪光 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让巡猎支持选择目标闪光，并在当前这一轮章节节点内精确显示每个野外节点的基础形态、等级、是否闪、目标概率与预计时间。

**Architecture:** 新增一个从客户端 bundle 提取的 habitat 权重数据文件；把随机数、出现池、基础形态、进化阶段、本轮节点序列和 pace 全部做成 `hunt.js` 里的纯函数；`content.js` 负责目标搜索、pace 采样和渲染接线；`components.js` / `styles.js` 只负责结果面板的 HTML 与样式。

**Tech Stack:** 原生 JavaScript（UMD，零构建）、Chrome Extension MV3、Node `node:test`、现有 `engine.js` 的 `qs`。

**Spec:** `docs/superpowers/specs/2026-12-02-hunt-target-shiny-design.md`

## Global Constraints

- 零构建：所有模块是直接运行的 UMD 脚本；`manifest.json` 的加载顺序必须保持 `dex-habitat-data.js` 在 `hunt.js` 之前。
- 只读：不修改存档、不点击游戏、不自动重开/抓闪。
- 不引入内联事件属性或内联样式；动态高亮游戏 DOM 时除外。
- 现有巡猎字段与测试必须继续通过；新功能只做增量。
- 测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`；单文件反馈用 `TZ=Asia/Shanghai node --test tests/hunt.test.js`。
- 自动测试只使用合成 seed；不提交玩家的 `trainer.since` / `trainer.id`。
- 提交信息不加 `Co-Authored-By` 或其它 AI 署名。
- 只覆盖当前这一轮 `adv.nodes`；不跨重开/换章推算。

## Review Focus

- 现象 / `way` 节点漏算或误算 N：整张野外列表和 ETA 会错位；由 Task 5 的节点计数测试覆盖。
- habitat 条件合并错误（night 覆盖、0 权重移除、morning→day）：基础形态会错；由 Task 2 的夜间/天气/早晨测试覆盖。
- 把石头/道具进化当成野外随机进化：会给永远不会出现的目标 100% 误报；由 Task 4 的石头进化测试覆盖。
- starf 到期后仍用旧闪光率扫长距离：下一只闪的 N 会偏早；由 Task 6 的 timed-rate 测试覆盖。
- 当前战斗、自由游走、`wildN` 缺失回退的 off-by-one：N 会偏一；由 Task 5 的当前战斗/游走/回退测试覆盖。

---

### Task 1: 提取 habitat 权重数据并接入 manifest

**Files:**
- Create: `dev/extract-habitat-data.cjs`
- Create: `dex-habitat-data.js`（生成文件，提交）
- Modify: `manifest.json`（`content_scripts[0].js`）
- Test: `tests/habitat-data.test.js`

**Interfaces:**
- Produces: `self.PokecatchHabitatData = { habitats, encounters }`，Node 下 `module.exports` 同一对象。
- `habitats[areasKey]` 是客户端 `a.HABITATS[key]` 去掉第一个 `|` 前步骤名后的值；`areasKey = key.split("|").slice(1).join("|")`。
- `encounters[areaId]` 是客户端 `a.ENCOUNTERS[areaId]` 的原始数组。

- [ ] **Step 1: 写失败的数据契约测试**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../dex-habitat-data.js");

test("habitat data：按 areas 键控并保留真实权重", () => {
  const route101 = data.habitats["rse:hoenn-route-101-area"];
  assert.deepEqual(route101.base, { 252: 5, 261: 25, 263: 35, 265: 30 });
  assert.equal(route101.night[261], 45);
  assert.ok(data.habitats["rse:hoenn-route-102-area+rse:hoenn-route-103-area"]);
  assert.ok(Array.isArray(data.encounters["kanto-route-1-area"]));
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/habitat-data.test.js`
Expected: FAIL，`Cannot find module '../dex-habitat-data.js'`。

- [ ] **Step 3: 写提取脚本并生成数据文件**

新建 `dev/extract-habitat-data.cjs`，复制 `dev/extract-dex-sources.cjs` 里的 `literal` / `extract`，只提取：

```js
const habitats = extract(client, 'a.HABITATS=');
const encounters = extract(client, 'a.ENCOUNTERS=');
const keyed = Object.fromEntries(Object.entries(habitats).map(([key, value]) => [
  key.includes("|") ? key.split("|").slice(1).join("|") : key,
  value,
]));
```

输出 UMD（与 `dex-source-data.js` 相同风格）：

```js
(function (root) {
  const data = { habitats: /* ... */, encounters: /* ... */ };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchHabitatData = data;
})(typeof self !== "undefined" ? self : this);
```

生成命令（用与 `dex-source-data.js` 相同的本地客户端 `app.js`；找不到时停下来问用户要路径）：

```bash
node --expose-internals dev/extract-habitat-data.cjs <本地游戏 app.js> > dex-habitat-data.js
```

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/habitat-data.test.js`
Expected: PASS。

- [ ] **Step 5: 接入 manifest 并加 wiring 断言**

在 `manifest.json` 的 `content_scripts[0].js` 中，把 `"dex-habitat-data.js"` 放到 `"dex-source-data.js"` 之后、`"hunt.js"` 之前。在 `tests/wiring.test.js` 加：

```js
test("wiring：habitat 数据在 hunt.js 之前加载", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-habitat-data.js") >= 0);
  assert.ok(scripts.indexOf("dex-habitat-data.js") < scripts.indexOf("hunt.js"));
});
```

- [ ] **Step 6: 提交**

```bash
git add dev/extract-habitat-data.cjs dex-habitat-data.js tests/habitat-data.test.js tests/wiring.test.js manifest.json
git commit -m "feat: 提取野外出现池权重"
```

---

### Task 2: 出现池条件与 `activePool`

**Files:**
- Modify: `hunt.js`
- Test: `tests/hunt.test.js`

**Interfaces:**
- `create(deps)` 新增可选 `deps.habitats`（Task 1 的数据对象）、`deps.regions`（已有）、`deps.chapters`（已有）。
- `activePool(node, chapterIndex, now) -> { pool: [{ id, w, min, max }], source: "node" | "habitat" | "encounters" | "missing", levelUnknown?: true }`
- `deps.habitats` 形状：`{ habitats, habitatVariants, habitatsByKey, encounters }`；`activePool` 按游戏 `Ra` 的顺序解析：habitat（`node.habitat` / 全键 `${name}|${areas}` / `${name}|species` / 名字变体）→ `node.pool` → `node.species` + `node.lv` → `encounters` → missing。
- 内部：`phaseOf(now) -> "night" | "morning" | "day"`；`seasonOf(now) -> "spring" | "summer" | "autumn" | "winter"`；`chapterWeather(chapter, now) -> string | undefined`；`HOUR = 3600000`。

- [ ] **Step 1: 写失败的节点池与 habitat 测试**

先把 `makeHunt` 扩展为透传新依赖：`huntModule.create({ qs, regions, chapters, habitats, pokemon, evolutions, ...overrides })`。再在测试文件顶部加 `const NOON = Date.UTC(2026, 11, 2, 4, 0); // 上海 12:00`。

```js
test("activePool：节点 pool 按 when 过滤，morning 同时算 day", () => {
  const hunt = makeHunt();
  const node = { type: "wild", pool: [
    { id: 1, min: 2, max: 5, w: 70 },
    { id: 4, min: 2, max: 5, w: 30, when: ["night"] },
    { id: 7, min: 2, max: 5, w: 20, when: ["day"] },
  ] };
  assert.deepEqual(hunt.activePool(node, 0, NOON).pool.map((p) => p.id), [1, 7]);
  const morning = Date.UTC(2026, 11, 2, 1, 0); // 上海 09:00
  assert.deepEqual(hunt.activePool(node, 0, morning).pool.map((p) => p.id), [1, 7]);
  const night = Date.UTC(2026, 11, 2, 13, 0); // 上海 21:00
  assert.deepEqual(hunt.activePool(node, 0, night).pool.map((p) => p.id), [1, 4]);
});

test("activePool：habitat 的 night 覆盖、0 权重移除与天气追加", () => {
  const habitats = {
    habitats: {
      "test-area": {
        base: { 1: 70, 4: 30 },
        night: { 1: 0, 4: 80, 7: 20 },
        rain: { 7: 50 },
      },
    },
    encounters: {},
  };
  const chapters = [{ name: "测试", region: "kanto", weather: "rain" }];
  const hunt = makeHunt({ habitats, chapters });
  const node = { type: "wild", areas: ["test-area"], lv: [2, 5] };

  const day = hunt.activePool(node, 0, NOON);
  assert.equal(day.source, "habitat");
  assert.deepEqual(day.pool, [
    { id: 1, w: 70, min: 2, max: 5 },
    { id: 4, w: 30, min: 2, max: 5 },
    { id: 7, w: 50, min: 2, max: 5 },
  ]);

  const night = hunt.activePool(node, 0, Date.UTC(2026, 11, 2, 13, 0));
  assert.deepEqual(night.pool.map((p) => [p.id, p.w]), [[4, 80], [7, 50]]);
});

test("activePool：冲突键按全键/名字消歧，node.species 优先于 habitat", () => {
  const habitats = {
    habitats: { "test-area": { base: { 1: 70 } } },
    habitatVariants: { "test-area": [
      { name: "Land", key: "Land|test-area", value: { base: { 1: 70 } } },
      { name: "Sea", key: "Sea|test-area", value: { base: { 4: 80 } } },
    ] },
    habitatsByKey: { "Sea|test-area": { base: { 4: 80 } } },
    encounters: {},
  };
  const hunt = makeHunt({ habitats });
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Sea", areas: ["test-area"], lv: [2, 5] }, 0, NOON).pool,
    [{ id: 4, w: 80, min: 2, max: 5 }],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Other", areas: ["test-area"], lv: [2, 5] }, 0, NOON).pool,
    [{ id: 1, w: 70, min: 2, max: 5 }],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", species: [7], lv: [2, 5] }, 0, NOON).pool,
    [{ id: 7, w: 1, min: 2, max: 5 }],
  );
});

test("activePool：habitat 优先、跨世代上限、species 无 lv 回退与 lv 偏移", () => {
  const habitats = {
    habitats: {},
    habitatVariants: {},
    habitatsByKey: {
      "Both|test-area": { base: { 25: 100 } },
      "Special|species": { base: { 7: 60, 9: 40 } },
      "Cross|test-area": { base: { 16: 70, 152: 30, 252: 10 } },
      "Level|test-area": { base: { 1: 100 }, lv: { 1: 3 } },
    },
    encounters: {},
  };
  const hunt = makeHunt({ habitats });
  const johto = 15; // dex-source-data[15].region === "johto"

  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Both", areas: ["test-area"], lv: [2, 5], pool: [{ id: 1, min: 2, max: 5, w: 1 }] }, johto, NOON).pool.map((p) => p.id),
    [25],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Special", species: [7], lv: [2, 5] }, johto, NOON).pool.map((p) => p.id),
    [7, 9],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Cross", areas: ["test-area"], lv: [2, 5] }, johto, NOON).pool.map((p) => p.id),
    [16, 152],
  );
  assert.deepEqual(
    hunt.activePool({ type: "wild", name: "Level", areas: ["test-area"], lv: [2, 5] }, johto, NOON).pool,
    [{ id: 1, w: 100, min: 5, max: 8 }],
  );
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: FAIL，`activePool is not a function`。

- [ ] **Step 3: 实现 `activePool` 与条件辅助函数**

- 活动条件集合：`phase`；若 `phase === "morning"` 再加入 `"day"`；`chapterWeather` 有值时加入；`seasonOf` 有值时加入。
- habitat 解析优先：`node.habitat`；否则全键 `${node.name}|${areasKey}`；否则 `${node.name}|species`（`node.species` 没有 `lv` 时也要能回退）；否则 `habitatVariants[areasKey]` 里按 `name === node.name` 选变体；否则第一个变体；否则 `habitats[areasKey]`。先复制 `base`，再按 habitat 对象的键顺序应用活动条件；`w <= 0` 删除，否则覆盖/追加。只保留 `id <= regions[chapter.region][1]` 的 id（区域图鉴上限，不要用下界包含；跨世代早世代物种要保留）或 `allow` 里的婴儿例外。`min`/`max` 取 `node.lv`，再加 `habitat.lv[id]` 的偏移；没有 `lv` 时返回 `levelUnknown: true` 且 `min/max = null`。
- `node.pool` 其次：保留 `!when || when.length === 0 || when.some((c) => active.has(c))`；条目转成 `{ id: +id, w: +w, min: +min, max: +max }`。
- `node.species` 且 `node.lv` 再次：作为 `[{ id, w: 1, min: lv[0], max: lv[1] }]` 池（对应游戏的 `ce(l)`）。
- `areas` 最后按每个 area 查 `habitats.encounters[areaId]`；找不到返回 `{ pool: [], source: "missing" }`。encounters 的精确权重复刻留给后续任务，先返回 `source: "encounters"` 的候选（权重 1），并在返回里带 `approximate: true`。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: PASS（新增测试通过，旧测试仍通过）。

- [ ] **Step 5: 提交**

```bash
git add hunt.js tests/hunt.test.js
git commit -m "feat: 计算巡猎野外出现池"
```

---

### Task 3: 固定随机数与基础形态/等级

**Files:**
- Modify: `hunt.js`
- Test: `tests/hunt.test.js`

**Interfaces:**
- `rollSpecies(seed, n, salt = 0) -> number`：`qs(`${seed}|wildsp|${n}|${salt}`)`。
- `pickBase(pool, seed, n, saltOffset = 0) -> { id, level, min, max } | null`：按池顺序加权；物种用 `SPECIES_SALT + saltOffset`，等级用 `LEVEL_SALT + saltOffset`。
- 普通野外节点在 `He` 之前会消耗一个 `wildsp` 随机数做地区幻兽/Mew 判定，所以调用时传 `saltOffset = 1`（物种 salt 1、等级 salt 2）；`way` 节点跳过该判定，传 0（salt 0/1）；`phenom` 基础形态留空。
- 导出 `SPECIES_SALT = 0`、`LEVEL_SALT = 1`（测试可读）。

- [ ] **Step 1: 写失败的抽取测试**

```js
test("pickBase：已知 seed/N 的加权抽取与等级", () => {
  const hunt = makeHunt();
  const pool = [
    { id: 1, w: 50, min: 2, max: 5 },
    { id: 4, w: 50, min: 2, max: 5 },
  ];
  assert.deepEqual(hunt.pickBase(pool, "test-seed", 100), { id: 1, level: 5, min: 2, max: 5 });
  assert.deepEqual(hunt.pickBase(pool, "test-seed", 100, 1), { id: 4, level: 4, min: 2, max: 5 });

  const route101 = [
    { id: 252, w: 5, min: 2, max: 3 },
    { id: 261, w: 25, min: 2, max: 3 },
    { id: 263, w: 35, min: 2, max: 3 },
    { id: 265, w: 30, min: 2, max: 3 },
  ];
  assert.deepEqual(hunt.pickBase(route101, "test-seed", 73376), { id: 263, level: 3, min: 2, max: 3 });
});

test("pickBase：空池、零权重与单个候选", () => {
  const hunt = makeHunt();
  assert.equal(hunt.pickBase([], "test-seed", 0), null);
  assert.deepEqual(
    hunt.pickBase([{ id: 9, w: 0, min: 2, max: 2 }, { id: 10, w: 1, min: 2, max: 2 }], "test-seed", 0),
    { id: 10, level: 2, min: 2, max: 2 },
  );
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: FAIL，`pickBase is not a function`。

- [ ] **Step 3: 实现 `rollSpecies` 与 `pickBase`**

- `rollSpecies` 用 `deps.qs`；`pickBase` 先算 `total = sum(w)`，`r = rollSpecies(seed, n, SPECIES_SALT + saltOffset) * total`，按顺序减 `w`，`r <= 0` 选中；零权重条目跳过。
- 选中后用 `rollSpecies(seed, n, LEVEL_SALT + saltOffset)` 算 `level = min + floor(r1 * (max - min + 1))`；`min/max` 缺失时 `level = null`。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add hunt.js tests/hunt.test.js
git commit -m "feat: 预测野外基础形态与等级"
```

---

### Task 4: 等级进化链与阶段概率

**Files:**
- Modify: `hunt.js`
- Test: `tests/hunt.test.js`

**Interfaces:**
- `create(deps)` 新增可选 `deps.pokemon`、`deps.evolutions`。
- `stageOdds(id, level, chapterIndex) -> [{ id, p }]`：只跟等级进化，最多 3 阶，按 `STAGE_ODDS` 截断并归一化；单阶段 `[{ id, p: 1 }]`。
- 导出 `STAGE_ODDS = [70, 25, 5]`。

- [ ] **Step 1: 写失败的进化链测试**

```js
const POKEMON = { 1: { name: "种子" }, 2: { name: "草" }, 3: { name: "花" }, 25: { name: "皮卡丘" }, 26: { name: "雷丘" } };
const EVOLUTIONS = {
  1: [{ to: 2, level: 16 }],
  2: [{ to: 3, level: 32 }],
  25: [{ to: 26, item: "thunder-stone" }],
};

test("stageOdds：只算等级进化，2/3 阶段概率归一化", () => {
  const hunt = makeHunt({ pokemon: POKEMON, evolutions: EVOLUTIONS });
  const two = hunt.stageOdds(1, 20, 0);
  assert.deepEqual(two.map((s) => s.id), [1, 2]);
  assert.ok(Math.abs(two[0].p - 70 / 95) < 1e-9);
  assert.ok(Math.abs(two[1].p - 25 / 95) < 1e-9);

  const three = hunt.stageOdds(1, 40, 0);
  assert.deepEqual(three.map((s) => s.id), [1, 2, 3]);
  assert.deepEqual(three.map((s) => s.p), [0.7, 0.25, 0.05]);
});

test("stageOdds：石头进化不算，缺口目标概率为 0", () => {
  const hunt = makeHunt({ pokemon: POKEMON, evolutions: EVOLUTIONS });
  assert.deepEqual(hunt.stageOdds(25, 40, 0), [{ id: 25, p: 1 }]);
  assert.equal(hunt.stageOdds(1, 40, 0).some((s) => s.id === 26), false);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: FAIL，`stageOdds is not a function`。

- [ ] **Step 3: 实现 `stageOdds`**

- 起点 `line = [id]`；循环最多 3 个阶段：在 `evolutions[line[last]]` 里找第一个 `level` 有限、`level <= 当前等级` 且 `to <= regions[chapter.region][1]` 的进化；只检查图鉴上限，不设下界（跨世代早世代物种是真实野外物种）；找到就 push。
- 概率：`STAGE_ODDS.slice(0, line.length)`，总和归一化；返回 `line.map((id, i) => ({ id, p }))`。
- 没有 `evolutions` / `pokemon` 时返回 `[{ id, p: 1 }]`。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add hunt.js tests/hunt.test.js
git commit -m "feat: 计算野外等级进化阶段概率"
```

---

### Task 5: 本轮野外序列与 N 消耗

**Files:**
- Modify: `hunt.js`
- Test: `tests/hunt.test.js`

**Interfaces:**
- `shinyAt(seed, n, rate) -> boolean`：`roll(seed, n) < rate`。
- `upcomingWild(save, now, rateAtN?) -> { start, source, nodes }`
  - `nodes: [{ nodeIndex, place, n, poolSource, base: { id, level, min, max } | null, stages: [{ id, p }], shiny }]`
  - `rateAtN` 可选，默认用当前章节当前 rate。
- 按设计 §2.4 计数：`type === "wild"` 且非未捕获自由游走才消耗 N；`phenom` / `way` 计入；当前 wild 战斗从 `adv.node + 1` 开始。

- [ ] **Step 1: 写失败的 N 消耗测试**

```js
test("upcomingWild：wild 计数，trainer/static 跳过，自由游走不计数，已捕获游走计数", () => {
  const nodes = [
    { type: "wild", name: "W0", pool: [{ id: 1, min: 2, max: 2, w: 1 }] },
    { type: "trainer" },
    { type: "wild", name: "W2", roamer: 243 },
    { type: "wild", name: "W3", roamer: 244, pool: [{ id: 4, min: 2, max: 2, w: 1 }] },
    { type: "wild", name: "W4", phenom: "grass" },
    { type: "wild", name: "W5", way: true, pool: [{ id: 7, min: 2, max: 2, w: 1 }] },
    { type: "static" },
  ];
  const save = baseSave({
    wildN: 100,
    adv: { chapter: 15, node: 0, nodes, battle: null },
    roam: { at: {}, caught: [244] },
  });
  const result = makeHunt().upcomingWild(save, NOW);
  assert.equal(result.start, 100);
  assert.deepEqual(result.nodes.map((r) => [r.nodeIndex, r.n]), [[0, 100], [3, 101], [4, 102], [5, 103]]);
});

test("upcomingWild：当前 wild 战斗从下一个节点开始，phenom 计入但基础形态待确认", () => {
  const nodes = [
    { type: "wild", name: "current" },
    { type: "wild", name: "next", phenom: "grass" },
    { type: "wild", name: "after", pool: [{ id: 1, min: 2, max: 2, w: 1 }] },
  ];
  const save = baseSave({
    wildN: 200,
    adv: { chapter: 15, node: 0, battle: { kind: "wild" }, nodes },
  });
  const result = makeHunt().upcomingWild(save, NOW);
  assert.deepEqual(result.nodes.map((r) => [r.nodeIndex, r.n, r.poolSource]), [[1, 200, "phenomenon"], [2, 201, "node"]]);
  assert.equal(result.nodes[0].base, null);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: FAIL，`upcomingWild is not a function`。

- [ ] **Step 3: 实现 `upcomingWild`**

- `const start = readWildN(save)`；`startIndex = adv.node + (adv.battle ? 1 : 0)`；遍历 `adv.nodes`。
- 跳过 `type !== "wild"`；跳过未捕获的 `node.roamer`（`roam.caught` 不含它）。
- `n = start + counted`；`counted++`。
- `node.phenom`：`poolSource: "phenomenon"`，`base: null`，仍 push。
- `node.way`：`poolSource: "way"`，用 `pool` 的 base（如果有），仍 push。
- 其他：`activePool` → `pickBase` → `stageOdds`；`shiny = shinyAt(seed, n, rateAtN(n))`。
- 本轮节点用尽时返回现有节点；`analyze` 负责「下一只闪在更后面」。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add hunt.js tests/hunt.test.js
git commit -m "feat: 枚举巡猎本轮野外序列"
```

---

### Task 6: pace、按时间调整的闪光率与 `analyze`

**Files:**
- Modify: `hunt.js`
- Test: `tests/hunt.test.js`

**Interfaces:**
- `paceOf(samples, now) -> { perMinute, spanMs, count } | null`：`samples: [{ at, wildN }]`；只取最近 10 分钟，间隔 > 60 秒断开，取最后一段；至少 20 场且 ≥ 60 秒。
- `formatEta(ms) -> string`：`约 18 分钟` / `约 1 小时 20 分` / `—`。
- `nextShinyTimed(save, now, pace) -> { n, distance }`：按 `timeAtN = now + (n - start) / perMinute * 60000` 取 `rateFor(save, region, timeAtN).rate`；`pace` 为空时等价现有 `nextShiny`。
- `analyze(save, now, options = {})` 新增：
  - `options.targetId`
  - `options.paceSamples`
  - 返回新增 `run`、`nextShiny`、`targetShiny`、`pace`、`conditions`；保留现有 `nextN` / `distance` / `node` 字段。
- `targetShiny` = 本轮 `run.nodes` 里第一只 `shiny && stages.some(s => s.id === targetId)`，带 `id`（基础形态 id）、`probability`（目标阶段 p 之和）和 `certainty`（probability >= 0.999）。

- [ ] **Step 1: 写失败的 pace 与 timed-rate 测试**

```js
test("paceOf：最近 10 分钟、间隔断开与样本不足", () => {
  const hunt = makeHunt();
  const samples = Array.from({ length: 11 }, (_, i) => ({ at: NOW + i * 10000, wildN: 100 + i * 10 }));
  const pace = hunt.paceOf(samples, NOW + 100000);
  assert.equal(Math.round(pace.perMinute), 60);
  assert.equal(pace.count, 11);

  const gapped = [...samples.slice(0, 2), { at: NOW + 200000, wildN: 200 }];
  assert.equal(hunt.paceOf(gapped, NOW + 200000), null);
  assert.equal(hunt.paceOf([{ at: NOW, wildN: 100 }], NOW), null);
});

test("nextShinyTimed：buff 到期后使用较低率，N 晚于当前率", () => {
  const hunt = makeHunt();
  const save = baseSave({
    wildN: 0,
    buffs: { shiny: { key: "starf-berry", until: NOW + 1000 } },
    adv: { chapter: 15, node: 0, nodes: [], battle: null },
  });
  const fast = hunt.nextShinyTimed(save, NOW, null);
  const timed = hunt.nextShinyTimed(save, NOW, { perMinute: 60, spanMs: 60000, count: 60 });
  assert.ok(timed.n >= fast.n);
});

test("analyze：目标闪概率与 certainty", () => {
  const hunt = makeHunt({
    qs: (value) => (value.includes("|wild|") ? 0 : 0.5),
    pokemon: POKEMON,
    evolutions: EVOLUTIONS,
  });
  const save = baseSave({
    wildN: 100,
    adv: {
      chapter: 0,
      node: 0,
      battle: null,
      nodes: [{ type: "wild", name: "x", pool: [{ id: 1, min: 20, max: 20, w: 1 }] }],
    },
  });
  const result = hunt.analyze(save, NOW, { targetId: 2 });
  assert.equal(result.run.nodes[0].shiny, true);
  assert.equal(result.run.nodes[0].base.id, 1);
  assert.equal(result.targetShiny.id, 1);
  assert.ok(Math.abs(result.targetShiny.probability - 25 / 95) < 1e-9);
  assert.equal(result.targetShiny.certainty, false);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: FAIL，`paceOf is not a function`。

- [ ] **Step 3: 实现 `paceOf` / `formatEta` / `nextShinyTimed` / `analyze`**

- `paceOf`：过滤 `now - at <= 600000`；按时间排序；从后往前找连续段（相邻间隔 ≤ 60000）；段内 `ΔwildN / Δ分钟`；不足返回 null。
- `nextShinyTimed`：复用现有扫描；`rateAtN(n)` 用 `rateFor(save, region, now + (n - start) / pace.perMinute * 60000)`；无 pace 用 `rateFor(..., now)`。
- `analyze`：先算 `run = upcomingWild(save, now, rateAtN)`；`pace = paceOf(options.paceSamples, now)`；`nextShiny = nextShinyTimed`；`targetShiny` 按上面的定义；`conditions = { phase, weather, season }`；保留现有字段。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/hunt.test.js`
Expected: PASS（旧 `analyze` 测试也通过）。

- [ ] **Step 5: 提交**

```bash
git add hunt.js tests/hunt.test.js
git commit -m "feat: 巡猎 pace 与目标闪分析"
```

---

### Task 7: 巡猎结果面板

**Files:**
- Modify: `components.js`
- Test: `tests/hunt-components.test.js`

**Interfaces:**
- `huntPanel(model)` 继续接受旧字段；新增可选字段：
  - `target: { id, name, number } | null`
  - `targetShiny: { n, distanceText, etaText, place, baseName, baseId, level, probabilityText, certainty, stages: [{ name, p }] } | null`
  - `nextShiny: { n, distanceText, etaText, place, baseName, baseId, level, probabilityText, inRun } | null`
  - `upcoming: [{ n, place, baseName, baseId, level, shiny, targetProbability, stages: [{ name, p }] }]`
  - `paceText`、`conditionsText`、`caveatText`
- 目标搜索栏不在这里渲染（它在 `content.js` 的静态 HTML）；`huntPanel` 只渲染主卡、下一只闪、本轮列表、状态行和空状态。

- [ ] **Step 1: 写失败的面板测试**

```js
test("huntPanel：目标闪主卡显示概率与 ETA", () => {
  const html = comp.huntPanel(model({
    target: { id: 263, name: "蛇纹熊", number: "263" },
    targetShiny: {
      n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟",
      place: "Route 104", baseName: "蛇纹熊", baseId: 263, level: 3,
      probabilityText: "74%", certainty: false, stages: [{ name: "直冲熊", p: 0.26 }],
    },
    nextShiny: { n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟", place: "Route 104", baseName: "蛇纹熊", baseId: 263, level: 3, probabilityText: "74%", inRun: true },
    upcoming: [{ n: 73376, place: "Route 104", baseName: "蛇纹熊", baseId: 263, level: 3, shiny: true, targetProbability: "74%", stages: [{ name: "直冲熊", p: 0.26 }] }],
  }));
  assert.match(html, /目标闪/);
  assert.match(html, /蛇纹熊/);
  assert.match(html, /目标概率 74%/);
  assert.match(html, /约 6 分钟/);
  assert.match(html, /data-shiny="true"/);
  assert.match(html, /data-target="true"/);
});

test("huntPanel：本轮没有目标闪时明确说明，不假装即将到来", () => {
  const html = comp.huntPanel(model({
    target: { id: 25, name: "皮卡丘", number: "025" },
    targetShiny: null,
    nextShiny: { n: 73376, distanceText: "还差 12 场", etaText: "约 6 分钟", place: "Route 104", baseName: "蛇纹熊", baseId: 263, level: 3, probabilityText: "0%", inRun: true },
    upcoming: [],
  }));
  assert.match(html, /本轮内没有目标闪/);
  assert.match(html, /不是目标/);
  assert.doesNotMatch(html, /即将到来/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/hunt-components.test.js`
Expected: FAIL，新文案/类名不存在。

- [ ] **Step 3: 实现面板渲染**

- 保留现有 `.hunt-chapter`、`.hunt-current`、`.hunt-next`、`.hunt-rate`、`.hunt-source`、`.hunt-note`。
- 在旧「下一只闪」块之前插入目标主卡 `.hunt-target-card`；没有目标时整块不渲染。
- 有 `targetShiny`：显示「目标闪」、`N`、地点、基础形态、`目标概率 X%`、`etaText`；`certainty` 为 true 时显示「确定」而不是概率。
- 没有 `targetShiny` 但选了目标：显示「本轮内没有目标闪」。
- `nextShiny` 存在时在目标卡下方显示「下一只闪（任意）」一行；`probabilityText === "0%"` 时显示「不是目标」。
- 列表 `.hunt-upcoming`：每行 `[data-shiny]`、`[data-target]`（目标链包含时）、`N`、地点、基础形态、等级、阶段概率。
- 状态行 `.hunt-pace`、`.hunt-conditions`、`.hunt-caveat`；全部 `esc`。
- 旧模型（没有新字段）只渲染旧内容，旧测试保持通过。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/hunt-components.test.js`
Expected: PASS（旧测试也通过）。

- [ ] **Step 5: 提交**

```bash
git add components.js tests/hunt-components.test.js
git commit -m "feat: 巡猎目标闪结果面板"
```

---

### Task 8: content.js 目标搜索、pace 与渲染接线

**Files:**
- Modify: `content.js`
- Test: `tests/wiring.test.js`

**Interfaces:**
- `hunt` 依赖新增：`habitats: self.PokecatchHabitatData`、`pokemon: self.PokecatchEggData.pokemon`、`evolutions: self.PokecatchEggData.evolutions`。
- 常量：`HUNT_TARGET_KEY = "pokecatch-egg-lens-hunt-target"`、`HUNT_PACE_KEY = "pokecatch-egg-lens-hunt-pace"`、`HUNT_PACE_MS = 10000`、`HUNT_PACE_KEEP = 60`。
- 函数：`loadHuntTarget()`、`setHuntTarget(id)`、`renderHuntTarget()`、`loadPaceSamples()`、`savePaceSamples()`、`paceTick()`、`recordPace(save)`、`huntModel(save)`、`renderHunt(save)`。

- [ ] **Step 1: 写失败的 wiring 断言**

```js
test("wiring：content.js 接入 habitat、目标搜索与 pace", () => {
  assert.match(content, /PokecatchHabitatData/);
  assert.match(content, /hunt-target-query/);
  assert.match(content, /data-hunt-target/);
  assert.match(content, /HUNT_PACE_KEY/);
  assert.match(content, /paceTick/);
  assert.match(content, /huntTargetId/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`
Expected: FAIL，匹配不到新接入。

- [ ] **Step 3: 实现接线**

- `hunt` create 增加 `habitats` / `pokemon` / `evolutions`。
- 在 `mount()` 的 `.hunt-view` 里放静态目标栏：
  ```html
  <div class="hunt-target-bar">
    <label for="hunt-target-query">目标</label>
    <input id="hunt-target-query" class="hunt-target-query" type="search" placeholder="搜索宝可梦 / 编号" autocomplete="off">
    <button class="hunt-target-clear" type="button" data-act="hunt-clear" hidden>清除</button>
    <div class="hunt-target-results" hidden></div>
  </div>
  <div class="hunt-results"></div>
  ```
- `input` 事件用 `self.PokecatchEggData.pokemon` 过滤名字/编号/key，最多 8 条，渲染 `[data-hunt-target="id"]` 按钮；点击设置目标、写 localStorage、清空搜索结果、重渲染。`hunt-clear` 清除目标。
- `huntTargetId` 启动时从 localStorage 读，校验 `pokemon[id]`。
- `paceTick`：仅在 `document.visibilityState === "visible"` 或 `bgState === "on"` 时读取 `readSave()`，把 `{ at: Date.now(), wildN }` 推入缓冲；裁剪到 `HUNT_PACE_KEEP`；写 localStorage。用 `setInterval(paceTick, HUNT_PACE_MS)` 启动。
- `huntModel(save)` 调 `hunt.analyze(save, Date.now(), { targetId: huntTargetId, paceSamples })`；把 `run` / `targetShiny` / `nextShiny` / `pace` / `conditions` 映射成 Task 7 的模型字段；名字用 `pokemon`，概率用百分比字符串，`certainty` 用 `probability >= 0.999`。
- `renderHunt` 只替换 `.hunt-results` 的 `innerHTML`，保留滚动；目标栏不重绘，避免输入框失焦。
- `showScreen("hunt")` 时调用 `renderHuntTarget()`；`tick()` 的 hunt 分支保持 `renderHunt(...)`。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add content.js tests/wiring.test.js
git commit -m "feat: 巡猎目标选择与 pace 接线"
```

---

### Task 9: 样式、README 与实机验收

**Files:**
- Modify: `styles.js`
- Modify: `README.md`
- Modify: `tests/wiring.test.js`
- Test: `tests/wiring.test.js`、`tests/hunt-components.test.js`

**Interfaces:**
- 新样式类：`.hunt-target-bar`、`.hunt-target-query`、`.hunt-target-clear`、`.hunt-target-results`、`.hunt-target-result`、`.hunt-target-card`、`.hunt-upcoming`、`.hunt-row`、`.hunt-row[data-shiny="true"]`、`.hunt-row[data-target="true"]`、`.hunt-stage`、`.hunt-pace`、`.hunt-conditions`、`.hunt-caveat`。
- 不引入 `animation` / `transition` / `@keyframes`。

- [ ] **Step 1: 写失败的样式 wiring 断言**

```js
test("wiring：styles.js 有巡猎目标与野外列表样式", () => {
  assert.match(styles, /\.hunt-target-bar/);
  assert.match(styles, /\.hunt-upcoming/);
  assert.match(styles, /\.hunt-row\[data-shiny="true"\]/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`
Expected: FAIL，样式类不存在。

- [ ] **Step 3: 实现样式与 README**

- 目标栏在 470px 面板内单行搜索；结果列表绝对定位/浮层，最多 8 条；主卡复用现有 `.hunt-next` 的视觉语言；列表行紧凑，闪和目标的标记用现有颜色变量。
- README 的「巡猎」条目改为：目标选择、本轮野外基础形态/等级/是否闪/目标概率、下一只闪与 ETA、只读；数据来源加 `dex-habitat-data.js`；注意里补「基础形态确定，最终形态按阶段概率随机」「只覆盖本轮」。
- 手工验收：在真实游戏里记录接下来 3 场野外的基础形态/等级与面板预测对照；记录一次多阶段进化的实际结果，确认只影响最终形态。把结果写进 README 的一行验收记录，不提交 seed。

- [ ] **Step 4: 运行全部测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: PASS（全部测试）。

- [ ] **Step 5: 提交**

```bash
git add styles.js README.md tests/wiring.test.js
git commit -m "feat: 巡猎目标面板样式与说明"
```

---

## Self-Review

- **Spec coverage:** §2.1/2.2 由 Task 3/4/5/6 覆盖；§2.4 由 Task 5 覆盖；§2.5 由 Task 4/6/7 覆盖；§5.1 由 Task 1/2 覆盖；§6 由 Task 2–6 覆盖；§7 由 Task 7/8/9 覆盖；§8 由 Task 5/6/9 覆盖；§9 由每个任务的测试覆盖。
- **Type consistency:** `activePool` 返回 `{ pool: [{ id, w, min, max }], source }`；`pickBase` 返回 `{ id, level, min, max }`；`stageOdds` 返回 `[{ id, p }]`；`upcomingWild` 返回 `{ start, source, nodes }`；`analyze` 返回新增 `run` / `nextShiny` / `targetShiny` / `pace` / `conditions`，旧字段保留。
- **Review Focus tests:** 每个 Review Focus 条目在 Task 2/4/5/6 的测试里有对应断言。
- **Proportion:** 计划只写接口、测试断言和算法要点，没有写实现体；每个任务可独立提交和验证。
