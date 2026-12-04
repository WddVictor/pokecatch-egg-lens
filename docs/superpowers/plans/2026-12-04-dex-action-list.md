# 图鉴行动清单 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把图鉴追踪从「物种 + 直接来源」改成「可收集项 + 获取路径」的行动清单，按下一步动作分组排序，并支持阶段 1 可推导的形态。

**Architecture:** 新增 `dex-forms.js`（运行时形态注册表/归属）和 `dex-paths.js`（来源图、多级进化、孵蛋、特殊野外、形态路径、跨条目资源分配）；`dex-acquisition.js` 暴露单只来源查询；`dex-checklist.js` 组合行动条目并保留路线视图；`components.js` 新增行动清单渲染；`content.js`/`styles.js` 接线和样式。阶段 1 不新增生成文件，不改 `dev/local`。

**Tech Stack:** 原生 JavaScript（UMD/IIFE，无构建）、Node 22 `node:test`、Chrome 扩展 content script。

**Spec:** `docs/superpowers/specs/2026-12-04-dex-action-list-design.md`

## Global Constraints

- 只读：不写存档、不自动点击游戏、不发服务器请求；地图跳转只点已有地图标签/章节行。
- 零构建、无新依赖；所有模块保持 UMD（`module.exports` + `root.Pokecatch...`）模式。
- 阶段 1：只使用仓库现有数据文件（`data.js`、`dex-*`、`quest-data.js`），不读 `dev/local/`，不新增生成文件。
- 测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。
- 提交信息用中文，不加 `Co-Authored-By` 或其他署名尾注。
- 所有新 UI 文案为中文；插入 HTML 的文本必须经过 `esc()`。
- 扩展版本从 `0.7.0` 升到 `0.8.0`。
- `manifest.json` 的脚本顺序：`dex-forms.js`、`dex-paths.js` 必须在 `dex-checklist.js` 之前、`dex-acquisition.js` 之后。

## Review Focus

1. 同一只个体/同一颗进化石/一次性礼物被多个目标声明时，只能让一个目标显示「现在能做」，其余必须是「备选」，不能假报 ready。
2. 多级进化链的第一步若需要章节/地区/徽章/天气/时段，入口必须是「等条件」，不能因为最终目标可进化就显示「现在能拿」。
3. 现象/每日点只有区域级信息时必须是「等条件」，不能给具体地图跳转或假报「现在能拿」。
4. 形态归属未知时必须显示「待确认」，不能算作已收集或未收集。
5. 形态名、字母、搜索词和特殊字符必须正确转义，不产生内联脚本/样式，且搜索能命中形态名。

---

### Task 1: `dex-acquisition` 暴露单只来源查询

**Files:**
- Modify: `dex-acquisition.js:156-176`（`missing` 与返回值）
- Test: `tests/dex-acquisition.test.js`

**Interfaces:**
- Consumes: 现有 `byId`、`sourceStatus(route, save, now)`。
- Produces: `acquisition.sourcesFor(id: number, save: object, now: number): Source[]`，`Source` 与 `missing()` 里的 source 同形（`kind/type/status/place/region/regionKey/chapter/index/chips/detail/regionOpen`）。

- [ ] **Step 1: 写失败测试**

在 `tests/dex-acquisition.test.js` 末尾加：

```js
test("sourcesFor：返回单只宝可梦的全部已判定来源", () => {
  const save = { dex: {}, adv: { chapter: 0, unlocked: 0, gifts: {} } };
  const sources = acquisition.sourcesFor(4, save, DAY);
  assert.ok(sources.some((s) => s.kind === "gift" && s.status === "ready" && /3 选 1/.test(s.detail)));
  assert.deepEqual(acquisition.sourcesFor(151, save, DAY), []);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js`
Expected: FAIL，`acquisition.sourcesFor is not a function`。

- [ ] **Step 3: 实现 `sourcesFor` 并让 `missing` 复用它**

在 `dex-acquisition.js` 的 `missing` 前加：

```js
function sourcesFor(id, save, now) {
  return (byId.get(id) || []).map((route) => sourceStatus(route, save, now));
}
```

把 `missing` 里的 `const candidates = (byId.get(id) || []).map(...)` 改成 `const candidates = sourcesFor(id, save, now);`，返回对象改成 `{ missing, sourcesFor }`。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js`
Expected: PASS，原有用例全部通过。

- [ ] **Step 5: 提交**

```bash
git add dex-acquisition.js tests/dex-acquisition.test.js
git commit -m "refactor: 图鉴来源支持按单只查询"
```

---

### Task 2: 运行时形态注册表 `dex-forms.js`

**Files:**
- Create: `dex-forms.js`
- Create: `tests/dex-forms.test.js`
- Modify: `manifest.json`（在 `dex-wild-data.js` 后加入 `dex-forms.js`）

**Interfaces:**
- Consumes: `dex-wild-data.js` 的 `forms`、`unown`；`data.js` 的 `pokemon`；可选 `quest-data.js`。
- Produces:
  ```js
  create({ data, wildData, questData }): {
    list: FormEntry[],
    families: Map<number, FormEntry[]>,
    familyOf(baseId: number): FormEntry[],
    label(formId: number): string,
    baseOf(formId: number): number,
    isForm(id: number): boolean,
    owned(formId: number, save: object): true | false | "unknown",
  }
  ```
  `FormEntry = { id, base, slug, name, label, collectible, candidate, unown, letter? }`。

- [ ] **Step 1: 写失败测试**

创建 `tests/dex-forms.test.js`：

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const scope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
const data = scope.self.PokecatchEggData;
const wildData = require("../dex-wild-data.js");
const questData = require("../quest-data.js");
const { create } = require("../dex-forms.js");

const forms = create({ data, wildData, questData });

test("形态注册表：51 个形态 + 28 个未知图腾字母", () => {
  assert.equal(wildData.forms.length, 51);
  assert.equal(forms.list.filter((form) => !form.unown).length, 51);
  assert.equal(forms.list.filter((form) => form.unown).length, 28);
});

test("可收集标记：洛托姆/结草儿/海兔东计入，飘浮泡泡不计入", () => {
  assert.equal(forms.list.find((form) => form.id === 47901).collectible, true);
  assert.equal(forms.list.find((form) => form.id === 41201).collectible, true);
  assert.equal(forms.list.find((form) => form.id === 42201).collectible, true);
  assert.equal(forms.list.find((form) => form.id === 35101).collectible, false);
  assert.equal(forms.list.find((form) => form.id === 58501).candidate, true);
  assert.equal(forms.list.find((form) => form.id === 20101).candidate, true);
});

test("中文优先：洛托姆家电用任务名，其他回退基础名 + 形态名", () => {
  assert.equal(forms.label(47904), "旋转洛托姆");
  assert.match(forms.label(58501), /四季鹿/);
  assert.equal(forms.label(20101), "未知图腾 A");
});

test("归属：礼物/存档/个体，未知时返回 unknown", () => {
  assert.equal(forms.owned(47901, { adv: { gifts: { "rotom-heat": true } } }), true);
  assert.equal(forms.owned(47901, {}), false);
  assert.equal(forms.owned(58501, {}), "unknown");
  assert.equal(forms.owned(20101, { dex: { 201: true } }), "unknown");
  assert.equal(forms.owned(20101, { dex: { 20101: true } }), true);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-forms.test.js`
Expected: FAIL，`Cannot find module '../dex-forms.js'`。

- [ ] **Step 3: 实现 `dex-forms.js`**

UMD 外壳与现有模块一致。核心规则：

```js
const COLLECTIBLE_BASES = new Set([479, 412, 413, 422, 423]);
const CANDIDATE_BASES = new Set([201, 585, 586]);
const UNOWN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ?!".split("");
```

- 普通形态来自 `wildData.forms`：`name` 先查 `questData.quests.find(q => q.art === form.id)?.name`，否则 `` `${data.pokemon[form.base]?.name || "#" + form.base} · ${form.form}` ``。
- 未知图腾来自 `wildData.unown.ids`（28 个）：`name = `未知图腾 ${UNOWN_LETTERS[index]}``，`slug = `unown-${letter}``，`unown: true`，`collectible: false`，`candidate: true`。
- `collectible = COLLECTIBLE_BASES.has(form.base)`；`candidate = CANDIDATE_BASES.has(form.base)`。
- `owned(formId, save)`：
  1. `save.dex?.[formId]` → `true`。
  2. `save.adv?.gifts?.[entry.slug]` → `true`。
  3. `save.mons` / `save.pension?.mons` / `save.under?.slots` 中任一个体的 `id` 或 `mon.id`/`mon.form` 等于 `formId` → `true`。
  4. 若该形态有已知礼物通道（`questData` 里存在 `art === formId` 的条目）→ `false`。
  5. 否则 → `"unknown"`。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-forms.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add dex-forms.js tests/dex-forms.test.js manifest.json
git commit -m "feat: 图鉴形态注册表"
```

---

### Task 3: 路径核心——直接来源、多级进化、状态与选择

**Files:**
- Create: `dex-paths.js`
- Create: `tests/dex-paths.test.js`
- Modify: `manifest.json`（在 `dex-forms.js` 后加入 `dex-paths.js`）

**Interfaces:**
- Consumes: `acquisition.sourcesFor`；`data.evolutions`；`data.pokemon`；`dex-wild-data.js` 的 `timeEvolutions`；`dex-planner` 的 `NIGHT/DAY/PARTY` 常量（通过 `ctx` 传入的 `planRows`/`readyTargets` 使用）。
- Produces:
  ```js
  create({ data, acquisition, quest?, forms?, wildData?, noEgg?, lays?, regions? }): {
    prepare(id: number, ctx: Ctx): Prepared,
    finalize(prepared: Prepared, blockedTokens?: Set<string>): Action,
    allocate(preparedList: Prepared[]): Set<string>,
  }
  ```
  ```ts
  Ctx = { save, now, region, planRows: Map<number, object>, readyTargets: Set<number>,
          ownedIds: Set<number>, roamById: Map<number, object>, weather?: object,
          questByForm?: Map<number, object>,
          jumpFor?: (source: object) => { jump: object|null, jumpBlocked: string|null } }
  Prepared = { id, directSources: Source[], paths: Path[], claims: Claim[], forms: PreparedForm[] }
  Path = { steps: Step[], status: "ready"|"conditional"|"blocked"|"used", score: number,
           claim: string|null, alternative?: boolean }
  Step = { kind: "source"|"evolve"|"breed"|"special"|"form", status, label, detail, place,
           regionKey, regionName, chapter, chapterName, chips, jump, jumpBlocked }
  Claim = { token: string, resources: string[], priority: number }
  Action = { status: "direct-ready"|"chain-ready"|"conditional"|"blocked"|"used"|"unknown",
             group: "direct"|"chain"|"conditional"|"blocked"|"used"|"unknown",
             next: Step|null, paths: Path[],
             unknownReason?: "no-source"|"used"|"legendary" }
  ```

- [ ] **Step 1: 写失败测试（直接来源 + 两段进化 + 条件）**

创建 `tests/dex-paths.test.js`，用合成数据：

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-paths.test.js`
Expected: FAIL，`Cannot find module '../dex-paths.js'`。

- [ ] **Step 3: 实现 `prepare`/`finalize` 的最小核心**

实现要点：

- `prepare` 不判断目标是否已登记；调用方决定是否使用 species 路径（已登记的基础物种仍要用来算形态）。
- 构建 `prevo`：`data.evolutions` 反向映射；`baseEvolution(id)` 循环到没有前形态。
- `directSources = acquisition.sourcesFor(id, ctx.save, ctx.now)`；每条直接来源生成一条单步路径：
  ```js
  step = { kind: "source", status: source.status, label: `${source.place} 抓${name}`,
           detail: source.detail, place: source.place, regionKey: source.regionKey,
           regionName: source.region, chapter: source.index, chapterName: source.chapter,
           chips: source.chips, jump: ..., jumpBlocked: ... }
  ```
  - 按来源类型换动词：wild/static「抓/遇见」、gift/egg「领取」、fossil「复活」、roamer「遇」、special「遇」。
  - 跳转用 `ctx.jumpFor(source)` 补齐；缺省返回 `{ jump: null, jumpBlocked: null }`。checklist 会传入与 `acquisitionWay` 相同的规则（地区未开/联盟章节/后联盟）。
- 游走神兽：`ctx.roamById.get(id)` 存在时生成单步路径（`here/away → ready`、`unlocked === false → blocked`、`caught → used`、其他 → `conditional`），`label = `游走神兽 · ${chapterLabel}``，`jump` 用 `at.ch`。
- 链路径：从目标往回收集所有前形态，直到基础形态。对每个祖先 `root`：
  - 若 `ctx.ownedIds.has(root)`：路径从 `root → ... → id` 的进化步骤开始。
  - 否则：把 `root` 的最佳直接来源作为第一步，再拼进化步骤。基础形态的来源直接调 `acquisition.sourcesFor(root, save, now)` 并取排序后的最佳来源，不要递归 `prepare`。
  - 每个进化步骤：
    - `ctx.readyTargets.has(target)` → `ready`，`label = `进化成${targetName}``，claim 资源 `mon:${region}:${planRows.get(target).source}` + 道具。
    - `ctx.planRows.get(target)` → `blocked`，`label = row.detail`。
    - 否则 → `blocked`，`label = `先获得${prevoName} → 练到 Lv.${level}``（有道具时写道具）。
- `finalize`：
  - 按 `status`（ready < conditional < blocked < used < none）、未满足条件数、步数、章节、来源类型排序。
  - 选第一条非 `alternative` 路径；没有则选最佳并标 `alternative`，状态降为 `blocked`。
  - `status` = 第一步 status 映射：`ready` 且 `steps.length === 1` → `direct-ready`；`ready` 且多步 → `chain-ready`；其余同名。
  - `next` = 第一步。
  - 没有路径时：若所有路径都是 `used` → `used`；否则 `unknown`，`unknownReason = pokemon[id]?.legendary || pokemon[id]?.mythical ? "legendary" : "no-source"`。
- 本任务 `allocate` 返回空 Set；Task 4 实现。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-paths.test.js`
Expected: PASS（前三个用例）。

- [ ] **Step 5: 提交**

```bash
git add dex-paths.js tests/dex-paths.test.js manifest.json
git commit -m "feat: 图鉴获取路径支持多级进化"
```

---

### Task 4: 跨条目资源分配与 `resource`

**Files:**
- Modify: `dex-acquisition.js`（在 `sourceStatus` 返回的 `location` 里加 `resource`）
- Modify: `dex-paths.js`（`prepare` 生成 `claims`，`allocate` 贪心分配，`finalize` 处理备选）
- Test: `tests/dex-acquisition.test.js`、`tests/dex-paths.test.js`

**Interfaces:**
- `Source` 新增 `resource: string|null`：
  - `gift:` / `egg:` 来源：`${kind}:${route.key}`（如 `gift:starter`、`egg:egg:636`）
  - 化石/道具来源：`item:${route.item}`
  - 固定遭遇：`static:${chapter}:${place}:${ids.join(",")}`
  - 其他：`null`
- `Claim = { token, resources, priority }`；`token = `species:${id}:${pathIndex}` 或 `form:${formId}:${pathIndex}``。
- `allocate(preparedList)` → 被抢占的 token 集合；`finalize` 把对应路径标 `alternative`。

- [ ] **Step 1: 写失败测试**

在 `tests/dex-acquisition.test.js` 加：

```js
test("来源带资源键：三选一礼物共享同一个 gift 资源", () => {
  const save = { dex: {}, adv: { chapter: 0, unlocked: 0, gifts: {} } };
  const bulba = acquisition.sourcesFor(4, save, DAY).find((s) => s.kind === "gift");
  const char = acquisition.sourcesFor(1, save, DAY).find((s) => s.kind === "gift");
  assert.equal(bulba.resource, "gift:starter");
  assert.equal(char.resource, "gift:starter");
});
```

在 `tests/dex-paths.test.js` 加：

```js
test("资源分配：同一只个体只能服务一个 ready 目标", () => {
  const prepared = [
    { id: 2, claims: [{ token: "2:0", resources: ["mon:kanto:0"], priority: 1 }] },
    { id: 3, claims: [{ token: "3:0", resources: ["mon:kanto:0"], priority: 2 }] },
  ];
  const blocked = paths.allocate(prepared);
  assert.ok(blocked.has("3:0"));
  assert.ok(!blocked.has("2:0"));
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
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js tests/dex-paths.test.js`
Expected: FAIL，`resource` 为 `undefined`，`allocate` 未实现或返回空。

- [ ] **Step 3: 实现资源键、claims 与贪心分配**

- `dex-acquisition.js`：`sourceStatus` 的 `location` 里加 `resource`（按上面的规则；`route.key` 只对 gift/egg 生效）。
- `dex-paths.js`：
  - `prepare` 给每条 `status === "ready"` 的路径的第一条步骤生成 claim：
    - 来源步骤：`resources = source.resource ? [source.resource] : []`；无资源也生成 claim（空资源不冲突）。
    - 进化步骤：`resources = [`mon:${ctx.region}:${row.source}`, ...(row.item ? [`item:${row.item}`] : [])]`。
    - `priority = -score`（分数越高越优先；或用 `100 - score`）。
  - `allocate`：收集所有 claims，按 `priority` 升序、`resources.length` 降序排序；逐个用 `used` 集合占资源；冲突则把 token 加入 `blocked`。
  - `finalize`：路径 claim 在 blocked 中则标 `alternative: true`；选第一条非 alternative；若全部被抢占，选最佳并返回 `blocked`，`next.label` 保留原动作，`next.detail` 追加「（与其他目标共用，暂为备选）」。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js tests/dex-paths.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add dex-acquisition.js dex-paths.js tests/dex-acquisition.test.js tests/dex-paths.test.js
git commit -m "feat: 图鉴目标之间分配共享资源"
```

---

### Task 5: 孵蛋路径

**Files:**
- Modify: `dex-planner.js`（导出 `ownedIds(save)`）
- Modify: `dex-paths.js`（`prepare` 加 breed 路径）
- Test: `tests/dex-planner.test.js`、`tests/dex-paths.test.js`

**Interfaces:**
- `planner.ownedIds(save): Set<number>`：PC、培育屋、地下洞窟里的物种编号。
- `prepare` 对「没有前形态且可繁殖」的目标生成 breed 路径：
  - 有已拥有的父母种 → 单步 ready，`label = `培育屋孵蛋（拥有${parentName}）``，资源 `breed:${id}`。
  - 没有 → `blocked`，`label = `先获得${parentName}``。
  - `noEgg` 里的 id、传说/幻兽（`LAYS` 除外）不生成。
  - `lays` 映射（490 → 489）按父母种处理。

- [ ] **Step 1: 写失败测试**

`tests/dex-planner.test.js` 加：

```js
test("ownedIds：汇总 PC、培育屋与地下洞窟的物种", () => {
  const save = localSave({
    mons: [{ uid: "mouse", id: 25, level: 10 }],
    pension: { mons: [{ mon: { id: 133 } }] },
    under: { slots: [{ mons: [{ id: 132 }] }] },
  });
  assert.deepEqual([...planner.ownedIds(save)].sort((a, b) => a - b), [25, 132, 133]);
});
```

（按 `tests/dex-planner.test.js` 现有 `DATA`/`create` 的命名调整；若文件里没有，使用文件里已有的 fixture。）

`tests/dex-paths.test.js` 加：

```js
test("孵蛋：拥有进化形时宝宝可孵，否则先获得父母", () => {
  const babyData = {
    pokemon: { 25: { name: "皮卡丘" }, 172: { name: "皮丘" } },
    evolutions: { 172: [{ to: 25 }] },
  };
  const babyPaths = create({ data: babyData, acquisition: { sourcesFor: () => [] }, regions, wildData: {}, noEgg: [], lays: {} });

  const ready = babyPaths.finalize(babyPaths.prepare(172, ctx({ ownedIds: new Set([25]) })));
  assert.equal(ready.status, "direct-ready");
  assert.match(ready.next.label, /孵蛋.*皮卡丘/);

  const blocked = babyPaths.finalize(babyPaths.prepare(172, ctx()));
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.next.label, /先获得皮卡丘/);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-planner.test.js tests/dex-paths.test.js`
Expected: FAIL，`ownedIds` 未定义 / 没有孵蛋路径。

- [ ] **Step 3: 实现 `ownedIds` 与 breed 路径**

- `dex-planner.js`：基于 `pcMons(save)`、`save.pension.mons`、`save.under.slots` 收集 `mon.id`，返回 Set；导出到模块返回值。
- `dex-paths.js`：
  - 构建 `breedParents`：对每个物种 `s`，`base = baseEvolution(s)`；若 `base !== s`，`breedParents[base].add(s)`；再额外加 `breedParents[489].add(490)`（`LAYS`）。
  - `isBabyCandidate(id) = breedParents.has(id) && !noEgg.includes(id) && (!pokemon[id].legendary && !pokemon[id].mythical || lays)`。
  - 在 `prepare` 里，若目标有 `breedParents` 且可繁殖：
    - 找一个 `breedParents.get(id)` 中 `ctx.ownedIds.has(parent)` 的父母；有则 breed ready。
    - 否则 breed blocked，父母名取 `breedParents.get(id)` 的第一个（多于一个时用「或」连接）。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-planner.test.js tests/dex-paths.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add dex-planner.js dex-paths.js tests/dex-planner.test.js tests/dex-paths.test.js
git commit -m "feat: 图鉴支持孵蛋获取路径"
```

---

### Task 6: 特殊野外来源（现象/每日点/稀有刷新）

**Files:**
- Modify: `dex-paths.js`（构建 `specialById`，`prepare` 合并特殊来源）
- Test: `tests/dex-paths.test.js`

**Interfaces:**
- `create` 增加 `specialSourcesFor(id): Source[]`（便于测试和复用）。
- 特殊来源统一 `status: "conditional"`，`kind: "special"`，`type: "特殊野外"`，`chapter: null`，`jump: null`，`detail` 写明区域/候选。

- [ ] **Step 1: 写失败测试**

```js
test("特殊野外：现象/每日点/稀有刷新都标等条件，不给假跳转", () => {
  const wildData = {
    phenomena: { KINDS: { dust: { pool: { 529: 5 } } } },
    dailySpots: [{ id: 349, zones: ["Route 119|rse:hoenn-route-119-area"] }],
    rareWild: { "kanto-route-3-area": [{ id: 4, share: 0.005 }] },
  };
  const specialPaths = create({ data, acquisition: { sourcesFor: () => [] }, regions, wildData, noEgg: [], lays: {} });

  const dust = specialPaths.specialSourcesFor(529)[0];
  assert.equal(dust.status, "conditional");
  assert.match(dust.detail, /沙尘/);
  assert.equal(dust.jump, null);

  const daily = specialPaths.specialSourcesFor(349)[0];
  assert.equal(daily.status, "conditional");
  assert.match(daily.detail, /每日/);

  const rare = specialPaths.specialSourcesFor(4)[0];
  assert.equal(rare.status, "conditional");
  assert.match(rare.detail, /稀有/);

  const action = specialPaths.finalize(specialPaths.prepare(529, ctx()));
  assert.equal(action.status, "conditional");
  assert.equal(action.group, "conditional");
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-paths.test.js`
Expected: FAIL，`specialSourcesFor` 不存在 / 没有路径。

- [ ] **Step 3: 实现特殊来源**

- 在 `create` 里一次性构建 `specialById: Map<number, Source[]>`：
  - `wildData.phenomena?.KINDS`：每个 kind 的 `pool` 数字键 → id；`place = "合众 · " + { grass:"草动", dust:"沙尘", shadow:"影子", ripple:"水面波纹" }[kind]`，`regionKey: "unova"`，`detail` 写「在合众的草地/洞穴/水面路线遇到…时出现」。
  - `wildData.dailySpots`：`spot.pool` 的数字键或 `spot.id` → id；`regionKey` 由 id 范围推出；`place = "每日特殊点"`，`detail` 写「在候选区域确认今日特殊点：…」（zones 取前 2 个）。
  - `wildData.rareWild`：每个 area 数组里的 `{id}` 或数字 → id；`regionKey` 由 id 范围推出；`place = "稀有刷新"`，`detail` 写「常规路线低概率稀有刷新」。
  - 统一 `chips: [{ kind: "special", label: 类型, state: "unknown" }]`。
- `specialSourcesFor(id)` 返回 `specialById.get(id) || []`。
- `prepare` 将特殊来源合并进 `directSources` 并生成路径；`finalize` 的 `conditional` 映射为 group `conditional`。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-paths.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add dex-paths.js tests/dex-paths.test.js
git commit -m "feat: 图鉴接入现象与每日特殊点"
```

---

### Task 7: 形态路径（洛托姆/结草儿/海兔东/未知图腾/季形态）

**Files:**
- Modify: `dex-paths.js`（`prepare` 生成 `forms`，`finalize` 返回 `forms`）
- Test: `tests/dex-paths.test.js`

**Interfaces:**
- `PreparedForm = { id, label, owned: true|false|"unknown", status, group, next, paths }`。
- `Action` 新增 `forms: PreparedForm[]`。
- 形态来源：
  - 任务形态（`questByForm` 有对应 `artId`）→ 用任务条目的 `status/locations/chips`。
  - 其余 → 继承基础物种的直接来源，加一步 `form` 说明（如「形态：夏季」「形态：沙地」）。
  - `forms.owned(...) === "unknown"` → 状态 `unknown`，`next: null`，detail「存档未记录该形态」。
  - `forms.owned(...) === true` → 不出现在 `forms` 列表。

- [ ] **Step 1: 写失败测试**

```js
// 文件顶部补：const { readFileSync } = require("node:fs");
//             const { runInNewContext } = require("node:vm");
const realScope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), realScope);
const realData = realScope.self.PokecatchEggData;
const formData = require("../dex-wild-data.js");
const questData = require("../quest-data.js");
const formsModule = require("../dex-forms.js").create({ data: realData, wildData: formData, questData });

test("形态：任务形态用任务状态，未知归属标待确认", () => {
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

  const unownAction = formPaths.finalize(formPaths.prepare(201, ctx({
    save: { dex: { 201: true } },
    region: "sinnoh",
    questByForm: new Map(),
  })));
  const letter = unownAction.forms.find((form) => form.id === 20101);
  assert.equal(letter.owned, "unknown");
  assert.equal(letter.status, "unknown");
  assert.match(letter.next?.detail || "存档未记录该形态", /未记录/);
});
```

（用真实的 `data.js` 和 `dex-wild-data.js`；`ctx` 的 `save` 要含 `adv`/`dex`。）

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-paths.test.js`
Expected: FAIL，`prepared.forms` 为空或没有 `questByForm` 处理。

- [ ] **Step 3: 实现形态路径**

- `prepare(id, ctx)` 里，若 `forms` 存在且 `forms.familyOf(id).length`：
  - 对每个 `form`：
    - `owned = forms.owned(form.id, ctx.save)`：`true` 跳过；`"unknown"` 生成 unknown 形态；`false` 生成路径。
    - 任务来源：`ctx.questByForm.get(form.id)`；把任务 `status` 映射为 `ready/conditional/blocked/used`（`done` → `used`），`next` 用 `entry.next`，地点用 `locations[0]`。
    - 否则：取基础物种的直接来源，每条生成 `form` 步骤，`label = `${source.place} 遇${form.label}``，`detail` 加形态条件；`status` 继承来源。
  - 形态路径同样生成 claim（任务/基础来源的资源），并放进 `prepared.claims`，让 Task 4 的全局分配能看到它们。
- `finalize` 对每个形态路径跑同样的选择逻辑（应用 blocked tokens），返回 `forms`。
- `forms` 为空时返回 `[]`。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-paths.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add dex-paths.js tests/dex-paths.test.js
git commit -m "feat: 图鉴形态支持独立获取路径"
```

---

### Task 8: 组合进行动清单模型

**Files:**
- Modify: `dex-checklist.js`（`create` 依赖、`build` 两遍处理、`actionCounts`/`formProgress`、family 条目）
- Test: `tests/dex-checklist.test.js`

**Interfaces:**
- `create` 新增依赖：`paths`、`forms`、`quest`（都可选；缺失时保持旧行为）。
- `build(save, now, regionKey, options?)`：`options.weather` 透传给 `quest.build`。
- `model` 新增：
  - `entries[].action: Action|null`
  - `entries[].key: string`（`species:<id>` 或 `family:<id>`）
  - `model.actionCounts: { direct, chain, conditional, blocked, unknown, used } | null`
  - `model.formProgress: { owned, total } | null`
- `model.counts` 保留旧字段，避免路线视图回归。

- [ ] **Step 1: 写失败测试**

在 `tests/dex-checklist.test.js` 加一个 fake paths：

```js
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
  assert.equal(model.entries.find((entry) => entry.id === 2).action.group, "direct");
  assert.ok(model.actionCounts.direct >= 1);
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
  assert.equal(family.action.forms[0].id, 101);
});
```

`make` 需要接收 `paths` 和 `forms` 并传给 `create`：

```js
const make = ({ planner = basePlanner, acquisition = baseAcquisition, roam = noRoam,
               paths = null, forms = null } = {}) =>
  create({ data, regions, planner, acquisition, roam, paths, forms });
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-checklist.test.js`
Expected: FAIL，`make` 不接收 `paths` / `actionCounts` 未定义。

- [ ] **Step 3: 实现两遍构建**

`build` 改为（`paths` 或 `forms` 缺失时跳过整套 action/family 逻辑，保持旧行为）：

1. 第一遍（现有循环）：收集每个地区的 `planRows`、`readyTargets`、`roamById`、`ownedIds`、`missing` 和旧 `ways`；对每个 `missing` id 调 `paths.prepare(id, ctx)`；对 `forms.families` 里每个基础 id 也调 `paths.prepare(id, ctx)`（即使已登记，只取 `forms`）。
2. 收集所有 prepared，`const blocked = paths.allocate(allPrepared)`。
3. 第二遍：对每个 prepared 调 `paths.finalize(prepared, blocked)`，写入 `entry.action`、`entry.key`；`entry.family` 用 `action.forms`。
   - 若 `action.forms` 非空，家族行的入口状态取基础 action 与所有 form action 中最好的一组（顺序 `direct → chain → conditional → blocked → unknown → used`），`next` 取该 action 的 `next`；`paths` 仍保留基础 action 的路径。
4. 对已登记的基础物种 + 有缺失形态的情况，生成 `family:<id>` 条目（无 species 条目时），`action` 只含 forms；补旧 `status` 字段（`direct/chain → ready`、`conditional/blocked → blocked`、`unknown/used → unknown`），避免旧 `counts` 出现 `undefined`。
5. `entry.search` 在现有搜索串后追加 `action.forms.map((form) => form.label).join(" ")` 和 `action.next?.place`，让形态名和下一步地点可搜。
5. `actionCounts`：按叶子收集项计数（物种缺失算 1，每个非 owned 形态算 1），按 `action.group` 累加。
6. `formProgress`：`forms.list` 中 `collectible` 且在当前地区的形态，`owned === true` 的分子 / 总数。
7. `model.counts` 保持原逻辑；`buildRoutes` 跳过没有 `ways` 的 family 条目。

`ctx` 构造：

```js
const ctx = {
  save, now, region,
  planRows, readyTargets,
  ownedIds: typeof planner.ownedIds === "function" ? planner.ownedIds(save) : new Set(),
  roamById,
  weather: options.weather || null,
  questByForm,
  jumpFor: (source) => jumpForSource(source, save),
};
```

`questByForm` 在 `build` 开始时只算一次（`quest ? questMap(quest.build(...)) : new Map()`），复用到各地区的 ctx。

`jumpForSource` 复用现有 `acquisitionWay` 的规则：地区未开 → `jumpBlocked`；联盟章节 → `jumpBlocked`；后联盟且未通关 → `jumpBlocked`；否则 `jump = { regionKey, chapter: index }`。

`questMap` 把卡片的 `entries` 拍平（单卡没有 `entries` 时用卡片本身），以 `artId` 为键；`quest.build` 抛错时退回空 Map。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-checklist.test.js`
Expected: PASS，旧路线用例也通过。

- [ ] **Step 5: 提交**

```bash
git add dex-checklist.js tests/dex-checklist.test.js
git commit -m "feat: 图鉴组合行动清单模型"
```

---

### Task 9: 行动清单渲染 `dexActions`

**Files:**
- Modify: `components.js`（新增 `dexActions`，导出；路线视图保留 `dexChecklist`）
- Test: `tests/dex-components.test.js`

**Interfaces:**
- `components.dexActions(model): string`
  - 摘要：进度条、`形态 n/m`（有 `formProgress` 时）、状态 chips：
    `data-dex-filter="all|direct|chain|conditional|blocked|unknown|used"`。
  - 视图 tab：`data-dex-view="action"`（pressed）与 `data-dex-view="route"`。
  - 分组：`data-dex-group="direct|chain|conditional|blocked|unknown|used"`。
  - 行：`data-dex-action="<key>" data-status="<group>" data-search="..."`；
    `data-dex-toggle="<key>"` 展开 `data-dex-ways="<key>"`。
  - 形态 chip：`data-dex-form="<formId>" data-status="<group>"`；未知图腾格：`data-dex-letter="<formId>"`。
- `components.dexChecklist(model)` 只渲染路线视图（顶部说明「按路线只列直接来源」），保留现有 `data-dex-route` 结构。

- [ ] **Step 1: 写失败测试**

在 `tests/dex-components.test.js` 加一个行动模型 fixture，断言：

```js
test("dexActions：分组、下一步、形态 chip 与字母格", () => {
  const html = comp.dexActions({
    regionName: "关都", total: 151, registered: 87,
    actionCounts: { direct: 2, chain: 3, conditional: 1, blocked: 4, unknown: 5, used: 1 },
    formProgress: { owned: 1, total: 5 },
    now: { label: "14:20 · 白天" },
    entries: [{
      key: "species:3", kind: "species", id: 3, number: "003", name: "妙蛙花",
      action: {
        status: "chain-ready", group: "chain",
        next: { label: "1号道路 抓妙蛙种子", place: "1号道路", regionKey: "kanto",
                chapter: 0, chapterName: "灰色徽章", jump: { regionKey: "kanto", chapter: 0 } },
        paths: [{ steps: [{ kind: "source", status: "ready", label: "1号道路 抓妙蛙种子" },
                          { kind: "evolve", status: "blocked", label: "练到 Lv.16" }] }],
        forms: [],
      },
      search: "003 3 妙蛙花 1号道路",
    }, {
      key: "family:479", kind: "family", id: 479, number: "479", name: "洛托姆",
      action: {
        status: "conditional", group: "conditional",
        next: { label: "227号道路 等晴天", place: "227号道路" },
        paths: [], forms: [{ id: 47901, label: "加热洛托姆", status: "conditional", group: "conditional" }],
      },
      search: "479 洛托姆 加热洛托姆",
    }],
  });
  assert.match(html, /data-dex-filter="chain"/);
  assert.match(html, /data-dex-group="chain"/);
  assert.match(html, /data-dex-action="species:3"/);
  assert.match(html, /class="dex-next"/);
  assert.match(html, /1号道路 抓妙蛙种子/);
  assert.match(html, /data-dex-form="47901"/);
  assert.match(html, /data-dex-form-ways="47901" hidden/);
  assert.match(html, /data-dex-toggle="family:479"/);
  assert.doesNotMatch(html, /style=|onclick=/);
});
```

再加一个未知图腾格断言：

```js
test("dexActions：未知图腾字母格转义并标状态", () => {
  const html = comp.dexActions({
    regionName: "全地图", total: 649, registered: 300,
    actionCounts: {}, now: { label: "" },
    entries: [{
      key: "family:201", kind: "family", id: 201, number: "201", name: "未知图腾",
      action: { status: "unknown", group: "unknown", next: null, paths: [],
        forms: [{ id: 20101, label: "未知图腾 A", status: "unknown", group: "unknown" }] },
      search: "201 未知图腾 A",
    }],
  });
  assert.match(html, /data-dex-letter="20101"/);
  assert.match(html, /未知图腾 A/);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-components.test.js`
Expected: FAIL，`comp.dexActions is not a function`。

- [ ] **Step 3: 实现 `dexActions`**

- 复用现有 `esc`、`assetUrl`、`chipTag`、`jumpButton` 风格。
- 摘要/分组/行按上面结构输出；`all` chip 的数量用 `Object.values(actionCounts).reduce((a, b) => a + b, 0)`；`statusLabel` 映射：
  `direct-ready → 现在就能拿`、`chain-ready → 先抓再进化`、`conditional → 等条件`、`blocked → 等条件`、`unknown → 未收录`、`used → 机会已用`。
- 行内 `next` 为空时显示 `.dex-muted` 文案：`unknownReason === "legendary"` → 「传说/幻兽 · 本地资料未收录获取方式」，否则「本地资料暂无获取方式」。
- `action.forms` 非空时渲染家族 chips；`kind === "family"` 或 `forms.length` 时显示 `data-dex-toggle`。
- 形态 chip 是 `<button data-dex-form="<formId>" aria-expanded="false">`；该形态的备选路径渲染在同级 `<ul data-dex-form-ways="<formId>" hidden>`，点击由 content 切换。
- 路径步骤用 `→` 连接，超过 4 步截断为「…」。
- 未知图腾（`forms.every(f => f.id >= 20101 && f.id <= 20128)`）渲染字母格。
- 路线视图 `dexChecklist`：删掉行动状态 chips，改为一行说明 + 现有 route sections；保留 `data-dex-view` tabs 以切回行动。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-components.test.js`
Expected: PASS（旧路线用例按新结构更新）。

- [ ] **Step 5: 提交**

```bash
git add components.js tests/dex-components.test.js
git commit -m "feat: 图鉴行动清单界面"
```

---

### Task 10: content 接线、样式、manifest 与 README

**Files:**
- Modify: `content.js`（初始化顺序、`renderDex`、`dexView`、`filterDex`、`openDexFor`、事件）
- Modify: `styles.js`（行动行/下一步/形态/字母格）
- Modify: `manifest.json`（脚本顺序、版本 `0.8.0`）
- Modify: `README.md`（图鉴功能说明）
- Test: `tests/wiring.test.js`、`tests/styles.test.js`

**Interfaces:**
- `content.js` 初始化：
  ```js
  const quest = self.PokecatchQuest.create({...});           // 移到 dexModel 之前
  const forms = self.PokecatchDexForms.create({ data, wildData: self.PokecatchWildData, questData: self.PokecatchQuestData });
  const dexPaths = self.PokecatchDexPaths.create({
    data, regions: self.PokecatchEggEngine.REGIONS, acquisition, forms,
    wildData: self.PokecatchWildData,
    noEgg: self.PokecatchEggEngine.NO_EGG, lays: self.PokecatchEggEngine.LAYS,
  });
  const dexModel = self.PokecatchDexChecklist.create({
    data, regions, planner: dex, acquisition, roam, paths: dexPaths, forms, quest,
  });
  ```
- `renderDex` 调 `dexModel.build(save, now.getTime(), region.value || undefined, { weather: readSceneWeather() })`；面板徽章改成「可做 N」，N = `actionCounts.direct + actionCounts.chain`（没有 actionCounts 时回退到旧 `counts.ready`）。
- `dexView` 默认 `"action"`；事件 `data-dex-view` 接受 `action|route`。
- `filterDex` 用 `item.dataset.status`（行动组）匹配 `dexStatus`；搜索不变。
- `openDexFor` 设 `dexView = "action"`，滚动到 `[data-dex-action]` 或 `[data-dex-action="family:<id>"]`。
- 搜索 placeholder 改为「搜索宝可梦 / 形态 / 编号 / 地点」。

- [ ] **Step 1: 写失败测试**

在 `tests/wiring.test.js` 加：

```js
test("wiring：content 接入形态与路径模块，图鉴默认为行动视图", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-forms.js") >= 0);
  assert.ok(scripts.indexOf("dex-forms.js") < scripts.indexOf("dex-paths.js"));
  assert.ok(scripts.indexOf("dex-paths.js") < scripts.indexOf("dex-checklist.js"));
  assert.match(content, /PokecatchDexForms/);
  assert.match(content, /PokecatchDexPaths/);
  assert.match(content, /dexView = "action"/);
  assert.match(content, /readSceneWeather\(\)/);
});
```

在 `tests/styles.test.js` 加：

```js
test("styles：行动清单与形态样式存在", () => {
  assert.match(styles, /\.dex-next/);
  assert.match(styles, /\.dex-path/);
  assert.match(styles, /\.dex-form-chip/);
  assert.match(styles, /\.dex-letter-grid/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/styles.test.js`
Expected: FAIL，缺少模块/选择器/默认视图。

- [ ] **Step 3: 接线与样式**

- `content.js`：按上面的初始化顺序改；`renderDex` 的 `html` 选择：
  ```js
  const html = dexView === "route" ? components.dexChecklist(model) : components.dexActions(model);
  ```
  `lastDexHtml` 仍按整段 HTML diff。
- 事件：在 `data-dex-toggle` 旁加 `data-dex-form` 分支，切换 `[data-dex-form-ways="<formId>"]`，用 `openedDex` 的 `form:<formId>` 记住展开状态。
- `filterDex`：行动视图用 `.dex-action`，按 `dexStatus` 过滤；路线视图用 `.dex-route-row`，只按搜索过滤。切到路线视图时把 `dexStatus` 重置为 `all`；空状态文案按视图区分。
- `styles.js`：新增 `.dex-next`、`.dex-path`、`.dex-path-step`、`.dex-forms`、`.dex-form-chip`、`.dex-letter-grid`、`.dex-letter`、`.dex-family-badge`；沿用现有配色变量。
- `manifest.json`：脚本顺序 `...dex-wild-data.js, dex-forms.js, dex-paths.js, quest-data.js...`（`dex-paths` 不依赖 `quest-data`，但 `quest.js` 在 content 里初始化）；版本 `0.8.0`。
- `README.md`：把「图鉴补全」改成「图鉴行动清单」，说明行动分组、下一步、形态、路线视图和阶段 1 的「待确认」口径。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/styles.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add content.js styles.js manifest.json README.md tests/wiring.test.js tests/styles.test.js
git commit -m "feat: 图鉴行动清单接线与样式"
```

---

### Task 11: 全量验证与验收记录

**Files:**
- No source changes expected; fix any failures in the owning task.
- Modify: `README.md`（补一行验收记录）

- [ ] **Step 1: 跑全量测试**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: PASS，0 failures。

- [ ] **Step 2: 用真实数据做一次模型冒烟**

Run:

```bash
TZ=Asia/Shanghai node -e '
global.self={}; require("./data.js");
const D=self.PokecatchEggData;
const regions=require("./engine.js").REGIONS;
const planner=require("./dex-planner.js").create(D);
const acquisition=require("./dex-acquisition.js").create(D.pokemon);
const forms=require("./dex-forms.js").create({data:D,wildData:require("./dex-wild-data.js"),questData:require("./quest-data.js")});
const paths=require("./dex-paths.js").create({data:D,acquisition,regions,forms,wildData:require("./dex-wild-data.js"),noEgg:require("./engine.js").NO_EGG,lays:require("./engine.js").LAYS});
const checklist=require("./dex-checklist.js").create({data:D,regions,planner,acquisition,paths,forms});
const save={dex:{},adv:{chapter:0,unlocked:0,badges:[],gifts:{}},items:{},mons:[],team:[],road:[],pension:{mons:[]},under:{slots:[]}};
const model=checklist.build(save,Date.now(),"kanto");
const bulb=model.entries.find(e=>e.id===3);
console.log("妙蛙花", bulb?.action?.status, bulb?.action?.next?.label);
console.log("counts", JSON.stringify(model.actionCounts));
'
```

Expected: 妙蛙花是 `chain-ready`，空存档下下一步为「大木博士的研究所 领取妙蛙种子」；`actionCounts.chain > 0`。

勘误（Task 11 验收时更正）：本计划原先写的「下一步包含 1号道路」不成立。空存档下初始赠礼可领取，且赠礼来源优先级高于野外（`dex-paths.js` 的 `SOURCE_ORDER`）；数据集里 1号道路只出 7/16/19，不含妙蛙种子，妙蛙种子在常青森林。领取初始赠礼后才轮到常青森林。

- [ ] **Step 3: 手工验收清单（浏览器内，只读）**

- 打开图鉴 → 行动视图默认；摘要显示五个分组。
- 妙蛙花行显示「先抓再进化」和下一步「大木博士的研究所 领取妙蛙种子」（初始赠礼领取后改为常青森林），地图按钮跳到灰色徽章。（勘误：原写法「1号道路 抓妙蛙种子」不可能出现，1号道路不含妙蛙种子。）
- 洛托姆家族行显示形态进度与家电 chips；点开能看到天气条件。
- 未知图腾行显示字母格和「存档未记录该形态」说明。
- 螺钉地鼠/丑丑鱼显示「等条件」，没有假地图按钮。
- 切到「按路线」仍只列直接来源，顶部有口径说明。
- 搜索「洛托姆」「未知图腾 A」「1号道路」都能命中。
- 不写存档、不自动点击。

- [ ] **Step 4: 更新 README 验收记录**

在 README 的「图鉴」相关说明后加一行：本轮自动测试通过；浏览器实机验收由用户在游戏中补记。

- [ ] **Step 5: 提交**

```bash
git add README.md
git commit -m "docs: 记录图鉴行动清单验收"
```

---

## Self-Review

- **Spec coverage:** 直接来源、多级进化、孵蛋、特殊野外、形态、跨条目分配、行动分组、路线视图、只读约束、版本号均有对应任务。
- **Type consistency:** `prepare/finalize/allocate`、`Action/Prepared/Claim/FormEntry` 在 Task 3–9 中名称一致；`ownedIds` 在 Task 5 定义、Task 8 使用。
- **Review Focus:** 共享资源（Task 4）、链首条件（Task 3）、特殊来源不假跳（Task 6）、形态未知（Task 2/7）、转义与搜索（Task 9）都有测试。
- **Stage 2:** 明确不在本计划；`dex-form-data.js` 与客户端提取留到后续。

---

## Errata（最终整支审查修复，2026-12-04）

计划里几处界面/模型口径写漏，已在合并前修正：

- **下一步条件与详情渲染**：原计划只要求「下一步动作」，实现漏了 `next.chips` / `next.detail` 和展开路径里每步的 `chips` / `detail`；条件行（如杰尼龟雨天）实际不可见。现已在 `.dex-next`、`.dex-ways`、`.dex-form-ways` 渲染，并补真实数据集成测试。
- **形态归属未知**：原计划说标「待确认」，但实现把它混进了「未收录」和「本地资料暂无获取方式」。现在未知归属形态单独成 `pending` 分组（待确认），家族行不再声称没有获取方式。
- **特殊野外作为进化链根**：原计划的来源图包含特殊野外，但链式路径只取了 `sourcesFor(root)`，导致丑丑鱼/结草儿等特殊根断链（350/413/414 落成未收录）。现已合并 `specialSourcesFor(root)`。
- **道具容量**：原计划只要求「同一颗火之石只让一个目标 ready」，未考虑存档持有多颗。`allocate` 增加可选容量表，`dex-checklist` 按 `save.items` 与 `save.link.stash.items` 传入。
- **等级阻挡文案**：planner 的 `level` chip 原先直接展示「还差 N 级」，不符合「下一步是具体动作」；现在 `next.label` 为「练到 Lv.N」，完整等级差留在 `detail`。
- **组内排序**：原计划要求按下一步地点排序，实现仍按旧状态排序；现已按分组 → 地区/章节/地点 → 路径长度/来源/编号，旧比较只作兜底。
- **「只看形态」**：原计划的摘要开关未实现；现已加入 `data-dex-filter="forms"` 并在 `content.js` 过滤。
- **审阅小修**：`.dex-form-ways` 占满整行；未知图腾字母改为非交互 `span`；`actionCounts` 在家族最佳形态改写后统计；`conditional` + `blocked` 合并为 `data-dex-group="waiting"`；仅「机会已用」的行显示「机会已用」并保留已用路径。
