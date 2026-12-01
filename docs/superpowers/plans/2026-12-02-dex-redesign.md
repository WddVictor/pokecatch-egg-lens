# 图鉴补全重设计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把「图鉴补全」改成按可行动程度分组的缺失宝可梦卡片流，并支持安全跳到游戏地图的对应地区与章节。

**Architecture:** 新增纯数据模块 `dex-checklist.js`，组合现有 `dex-planner`、`dex-acquisition` 和可选的 `roam`，输出统一视图模型；`components.js` 只负责把模型渲染成 HTML；`content.js` 负责筛选、展开、状态保持和地图跳转。`dex-planner` 与 `dex-acquisition` 增加结构化条件字段，状态机不变。

**Tech Stack:** Chrome MV3 content script、零构建 UMD 脚本、`node:test`、Shadow DOM。

**Spec:** `docs/superpowers/specs/2026-12-02-dex-redesign-design.md`

## Global Constraints

- 面板宽度 `min(470px, 100vw - 36px)`；不新增构建步骤或依赖。
- 测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。
- 生成 HTML 不带内联事件属性或内联样式；动态高亮游戏 DOM 时除外。
- 跳转只点 `#tabs [data-screen="map"]`、`.rg.open[data-rg]`、`.mp-row[data-ch]`；绝不点 `.mp-go`、`.mp-restart`、`.rg[data-depart]`。
- 存档只读；不修改 `save`，不发网络请求。
- 不修改 `roam.js` 或游走状态机；当前工作区已有未提交游走改动，保留并在其上叠加。
- 现有 `tests/styles.test.js` 禁止 `transition`、`animation`、`@keyframes`、`blur()`；新样式必须遵守。
- 提交信息不加 `Co-Authored-By` 尾注。

## Review Focus

1. 存档存在但读不到 PC 个体：图鉴仍应显示地点来源，不能整页变成「没有存档」。
2. 后联盟章节（城都 30、神奥 65、合众 83）在通关联盟前地图没有数字行：跳转必须预先禁用，不能给一个必失败的按钮。
3. 只有已领取/已用掉来源的宝可梦：必须进「机会已用」子组，不能标成「资料未收录」。
4. 游走挂机运行或正在重开时：图鉴跳转必须拒绝，避免和 `.mp-restart` 抢同一张地图。
5. 本地无法确定游戏内天气：来源必须是 `conditional` + 「看游戏天气」，不能算 `ready`。

## Preflight

- [ ] Run `git status --short`. 当前工作区已有未提交的游走挂机改动，且正好修改了本计划要动的 `components.js`、`content.js`、`styles.js`、`manifest.json`、`README.md`，并新增 `roam.js`、测试和 `dev/roam-*`。
- [ ] 在 Task 1 之前，让用户先把游走挂机改动单独提交，或明确同意把两者放在同一分支/提交里。本计划的 `git add <file>` 按整文件暂存，脏工作区会把两个功能混在一起。`dev/roam-spike.js` 是临时验证脚本，是否提交由用户决定。
- [ ] 基础干净后再建分支（例如 `git switch -c feat/dex-redesign`），然后开始 Task 1。

---

### Task 1: Planner 结构化 chips 与地区辅助

**Files:**
- Modify: `dex-planner.js`
- Test: `tests/dex-planner.test.js`

**Interfaces:**
- Consumes: 现有 `create(data).analyze(save, now, regionKey)`
- Produces:
  - `analyze` 的每条 `ready` / `blocked` 行增加 `chips: Array<{kind:string,label:string,state:"active"|"waiting"|"unknown"|"met"}>`，`detail` 保留。
  - `currentRegion(save, now = Date.now()) -> "kanto"|"johto"|"hoenn"|"sinnoh"|"unova"`
  - `regionDone(save, regionKey) -> boolean`
  - `STORY[regionKey]` 增加 `league: [firstChapter, lastChapter]`：关都 `[9,13]`、城都 `[25,29]`、丰缘 `[43,47]`、神奥 `[60,64]`、合众 `[77,82]`。
  - 模块导出变为 `{ create, currentRegion, regionDone, STORY }`。

- [ ] **Step 1: Write failing tests**

在 `tests/dex-planner.test.js` 追加：

```js
const day = new Date(2026, 11, 1, 13).getTime();
const night = new Date(2026, 11, 1, 23).getTime();

test("chips：缺等级、缺道具、需要夜晚、已达成的等级", () => {
  const result = planner.analyze(localSave(), day);
  const chipsOf = (targetId) => result.blocked.find((row) => row.targetId === targetId).chips;
  assert.ok(chipsOf(5).some((chip) =>
    chip.kind === "level" && /还差 2 级/.test(chip.label) && chip.state === "waiting"));
  assert.ok(chipsOf(59).some((chip) =>
    chip.kind === "item" && /缺 1 颗火之石/.test(chip.label) && chip.state === "waiting"));
  const umbreon = planner.analyze(localSave(), day).blocked.find((row) => row.targetId === 197);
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
```

把文件顶部的 `const { create } = require("../dex-planner.js");` 改成同时取出 `currentRegion` 与 `regionDone`。

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/dex-planner.test.js`
Expected: FAIL — `currentRegion is not a function` / `chips` 为 `undefined`。

- [ ] **Step 3: Implement**

在 `dex-planner.js`：

- 给 `STORY` 每个地区加 `league` 数组。
- 在 `analyze` 里为每行建 `chips`：
  - `!story.open.has(region)` → `{ kind: "region", label: "先解锁" + STORY[region].name, state: "waiting" }`
  - 缺道具 → `{ kind: "item", label: hasElsewhere ? itemName + "在另一地区的背包" : "缺 " + itemQuantity(item, 1), state: "waiting" }`
  - 缺等级 → `{ kind: "level", label: "还差 " + (level - mon.level) + " 级（需 Lv." + level + "）", state: "waiting" }`
  - 等级上限 → `{ kind: "cap", label: "当前等级上限 Lv." + evolutionCap + "，先推进剧情", state: "waiting" }`
  - 夜晚/白天 → `{ kind: "phase", label: "需要夜晚" / "需要白天", state: "waiting" }`
  - 队伍需要某只 → `{ kind: "party", label: "队伍需要" + nameOf(...), state: "waiting" }`
  - 已升阶 → `{ kind: "rank", label: "个体已升阶，无法进化", state: "waiting" }`
  - 另一地区 → `{ kind: "side", label: "先切换到该宝可梦所属地区", state: "waiting" }`
  - 寄存在培育屋/地下洞窟 → `{ kind: "storage", label: where, state: "waiting" }`
  - 无阻碍时：有道具 → `{ kind: "item", label: "使用 " + itemQuantity(item, 1), state: "met" }`；否则 → `{ kind: "level", label: "已达到 Lv." + level, state: "met" }`。
- `currentRegion(save, now)` 复用 `storyState(save, now).current`。
- `regionDone(save, regionKey)`：`save?.adv?.unlocked > STORY[regionKey].league[1]`。
- 底部返回值改为 `{ create, currentRegion, regionDone, STORY }`。

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/dex-planner.test.js`
Expected: PASS。
Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add dex-planner.js tests/dex-planner.test.js
git commit -m "feat: 图鉴进化来源增加结构化条件"
```

---

### Task 2: Acquisition 结构化 chips 与地区元数据

**Files:**
- Modify: `dex-acquisition.js`
- Test: `tests/dex-acquisition.test.js`

**Interfaces:**
- Consumes: 现有 `create(pokemon).missing(save, region, now)`
- Produces: 每个来源增加
  - `chips: Array<{kind:string,label:string,state:"active"|"waiting"|"unknown"|"met"}>`
  - `regionKey: string`
  - `regionOpen: boolean`

- [ ] **Step 1: Write failing tests**

在 `tests/dex-acquisition.test.js` 追加：

```js
test("来源带结构化 chips、regionKey 与 regionOpen", () => {
  const save = { dex: {}, adv: { chapter: 1, unlocked: 1 } };
  const route = at(dex(save), 4, "3号道路");
  assert.equal(route.regionKey, "kanto");
  assert.equal(route.regionOpen, true);
  assert.ok(route.chips.some((chip) => chip.kind === "phase" && chip.state === "waiting"));

  const weather = at(dex(save), 7, "1号道路");
  assert.equal(weather.status, "conditional");
  assert.ok(weather.chips.some((chip) => chip.kind === "weather" && chip.state === "unknown"));

  const gift = at(dex({ dex: {}, adv: { chapter: 0, unlocked: 0 } }), 4, "大木博士的研究所", "gift");
  assert.ok(gift.chips.some((chip) => /3 选 1/.test(chip.label) && chip.state === "met"));

  const locked = entry(dex({ dex: {}, adv: { chapter: 0, unlocked: 0 } }, "unova"), 515)
    .sources.find((source) => source.type === "剧情赠送");
  assert.equal(locked.regionOpen, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js`
Expected: FAIL — `regionKey` / `chips` 为 `undefined`。

- [ ] **Step 3: Implement**

在 `dex-acquisition.js`：

- `location` 增加 `regionKey: chapter.region`、`regionOpen: open.has(chapter.region)`。
- 在 `sourceStatus` 里加：
  ```js
  const chips = [];
  const need = (kind, label, state = "waiting") => {
    reasons.push(label);
    chips.push({ kind, label, state });
  };
  const note = (kind, label, state = "met") => {
    notes.push(label);
    chips.push({ kind, label, state });
  };
  ```
- 把现有 `reasons.push(...)` / `notes.push(...)` 按下表替换（`detail` 的输出顺序保持不变）：

| 现有内容 | 调用 | kind |
| --- | --- | --- |
| `先解锁${region}` | `need` | `region` |
| `推进到「...」章节` | `need` | `chapter` |
| `需要${route.badge}` | `need` | `badge` |
| 潮汐等待 / 潮汐限定 | `need` / `note` | `tide` |
| 时段等待 / 时段限定 | `need` / `note` | `phase` |
| 天气不匹配 / 天气未知 / 天气匹配 | `need(..., "waiting")` / `need(..., "unknown")` / `note` | `weather` |
| 前置剧情 | `need` | `quest` |
| 前置登记 | `need` | `dex` |
| 缺道具 / 使用道具 | `need` / `note` | `item` |
| 孵化任务进度 | `need` | `eggs` |
| 初始伙伴 | `need` | `starter` |
| 一次性 / 3 选 1 / 蛋说明 | `note` | `gift` / `egg` |
| 击败某只 / 概率 / 当前剧情可领 | `note` | `fight` / `chance` / `pending` |

- `wildConditions` 的 `availability.message` 用 `availability.status === "ready" ? note : need`，`conditional` 的 chip `state` 用 `"unknown"`，`kind` 用 `"habitat"`。
- 所有提前 `return` 的 `used` 分支也要带 `chips`（至少一个 `{ kind: "gift"/"starter", label: "已领取"/"需选...", state: "waiting" }`）。
- 每个来源返回 `...location, status, detail, chips`。

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js`
Expected: PASS。
Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add dex-acquisition.js tests/dex-acquisition.test.js
git commit -m "feat: 图鉴来源增加结构化条件与地区状态"
```

---

### Task 3: Checklist 视图模型

**Files:**
- Create: `dex-checklist.js`
- Test: `tests/dex-checklist.test.js`

**Interfaces:**
- Consumes: `dex-planner.js` 的 `create/analyze/currentRegion/regionDone/STORY`；`dex-acquisition.js` 的 `create/missing/REGION_NAMES`；可选 `roam.analyze/formatDuration`。`create` 收到的是 `planner` / `acquisition` / `roam` 实例；`currentRegion`、`regionDone`、`STORY` 从 factory 捕获的模块对象取，不从实例取。
- Produces:
  ```js
  const model = checklist.build(save, now, regionKey);
  // 返回 null（没有存档/save.dex）或：
  // {
  //   regionKey, regionName, total, registered, missingCount,
  //   counts: { ready, blocked, unknown },
  //   plannerAvailable: boolean,
  //   now: { phase, label },
  //   entries: [{
  //     id, name, number, status, usedOnly, unknownReason,
  //     primary: way, ways: [way], extra, search
  //   }]
  // }
  checklist.matches(entry, query, status) -> boolean
  checklist.jumpRefusal({ jumping, roamRunning, roamRestarting, chapter }) -> null | "jumping" | "roam" | "chapter"
  ```
- `way` 形状见设计稿 §5.2。
- 模块导出 `{ create }`；`create({ data, regions, planner, acquisition, roam })`。

- [ ] **Step 1: Write failing tests**

新建 `tests/dex-checklist.test.js`，用注入的 fake 实例控制数据：

```js
const { create } = require("../dex-checklist.js");

const regions = { kanto: [1, 151], johto: [152, 251] };
const data = { pokemon: {
  1: { name: "妙蛙种子" }, 2: { name: "妙蛙草" }, 6: { name: "喷火龙" },
  152: { name: "菊草叶" }, 243: { name: "雷公" },
} };
const planner = { analyze: () => ({
  region: "关都", regionKey: "kanto", readyCount: 1, itemCount: 0, levelCount: 0,
  ready: [{ targetId: 2, sourceName: "妙蛙种子", sourceLevel: 16, targetName: "妙蛙草",
    detail: "已达到 Lv.16", chips: [{ kind: "level", label: "已达到 Lv.16", state: "met" }] }],
  blocked: [],
}) };
const acquisition = { missing: () => [
  { id: 1, name: "妙蛙种子", sources: [
    { kind: "gift", type: "剧情赠送", place: "大木博士的研究所", region: "关都", regionKey: "kanto",
      chapter: "灰色徽章", index: 0, status: "ready", detail: "3 选 1", regionOpen: true,
      chips: [{ kind: "gift", label: "3 选 1", state: "met" }] },
    { kind: "wild", type: "野外捕捉", place: "常青森林", region: "关都", regionKey: "kanto",
      chapter: "灰色徽章", index: 0, status: "ready", detail: "白天可遇见", regionOpen: true,
      chips: [{ kind: "phase", label: "白天", state: "active" }] },
  ] },
  { id: 2, name: "妙蛙草", sources: [] },
  { id: 6, name: "喷火龙", sources: [{
    kind: "wild", type: "野外捕捉", place: "白银山", region: "关都", regionKey: "kanto",
    chapter: "灰色徽章", index: 5, status: "blocked", detail: "还差 22 级",
    regionOpen: true, chips: [{ kind: "level", label: "还差 22 级", state: "waiting" }],
  }] },
] };
const roam = { analyze: () => ({ rows: [] }), formatDuration: () => "12:00" };
const checklist = create({ data, regions, planner, acquisition, roam });
const NOW = new Date(2026, 11, 1, 13).getTime();
const save = { dex: {}, adv: { chapter: 0, unlocked: 0, badges: [], gifts: {} }, items: {} };

test("build：进度、分组、首选与跳转", () => {
  const model = checklist.build(save, NOW, "kanto");
  assert.equal(model.total, 3);
  assert.equal(model.registered, 0);
  assert.deepEqual(model.counts, { ready: 2, blocked: 1, unknown: 0 });
  const byId = (id) => model.entries.find((entry) => entry.id === id);
  const bulb = byId(1);
  assert.equal(bulb.primary.kind, "gift");
  assert.deepEqual(bulb.primary.jump, { regionKey: "kanto", chapter: 0 });
  assert.equal(bulb.extra, 1);
  const ivy = byId(2);
  assert.equal(ivy.primary.kind, "evolution");
  assert.equal(ivy.primary.jump, null);
  assert.equal(checklist.matches(bulb, "大木", "all"), true);
  assert.equal(checklist.matches(bulb, "大木", "blocked"), false);
});
```

再追加这些测试；每个用例各建一个只返回目标条目的 `create(...)`，不要复用上面那份 kanto fake：

- `used-only`：`acquisition.missing` 只返回 `{ id: 1, name: "妙蛙种子", sources: [{ kind: "gift", type: "剧情赠送", place: "大木博士的研究所", chapter: "灰色徽章", status: "used", detail: "已领取", regionKey: "kanto", index: 0, regionOpen: true, chips: [] }] }`，`planner` 返回空 → `status === "unknown"`、`usedOnly === true`、`unknownReason === "used"`、`primary.jump === null`。
- `no-source`：`acquisition.missing` 返回 `{ id: 1, name: "妙蛙种子", sources: [] }` 且无进化 → `unknownReason === "no-source"`。
- `planner null`：`planner = { analyze: () => null }`，`acquisition.missing` 返回 `{ id: 152, name: "菊草叶", sources: [] }`，`save.adv.chapter = 14`，`build(save, NOW)` 不带 region → `regionKey === "johto"`、`plannerAvailable === false`、`entries.length === 1`。
- 后联盟章节：johto 来源 `index: 30`、`regionOpen: true`、`status: "blocked"`；`save.adv.unlocked = 25` → `primary.jump === null`、`primary.jumpBlocked === "通关联盟后地图显示"`；`unlocked = 30` → `primary.jump.chapter === 30`。
- 地区未解锁：johto 来源 `regionOpen: false` → `jumpBlocked` 以 `"先解锁"` 开头。
- 游走：johto build，`roam.analyze` 返回 `{ id: 243, region: "johto", status: "here", at: { ch: 20 }, chapterLabel: "城都 · 第7章", chapterName: "第7章", remainMs: 72000, weatherName: "雷雨", unlocked: true }` → 条目 243 的 `primary.kind === "roamer"`、`jump.chapter === 20`、chips 含天气但 `status === "ready"`。
- `jumpRefusal`：`jumping` → `"jumping"`；`roamRunning` / `roamRestarting` → `"roam"`；`chapter: null` → `"chapter"`；`chapter: 0` → `null`。
- 输入 save 不被修改：`assert.equal(JSON.stringify(save), before)`。

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/dex-checklist.test.js`
Expected: FAIL — `Cannot find module '../dex-checklist.js'`。

- [ ] **Step 3: Implement `dex-checklist.js`**

UMD 包装，依赖 `dex-planner.js` 与 `dex-acquisition.js`。实现：

- `create({ data, regions, planner, acquisition, roam })` 返回 `{ build, matches, jumpRefusal }`。
- `build`：无 `save` / `save.dex` → `null`；否则
  - 地区：`Object.hasOwn(regions, regionKey) ? regionKey : plannerModule.currentRegion(save, now)`，再退回 `"kanto"`。
  - `plan = planner.analyze(save, now, regionKey)`，异常或 `null` 时 `plan = null`。
  - `missing = acquisition.missing(save, modelRegion, now)`，异常时用 `[]`；`roam.analyze` 同理。单个来源异常不应让整页消失。
  - 进化行按 `targetId` 合并；`ready` 行是 ready，`blocked` 行是 blocked；`alternative` 原样保留。
  - acquisition 来源转 way：`jump` 仅当 `index` 是整数、`regionOpen`、且不是 `used`；后联盟章节用 `plannerModule.regionDone(save, source.regionKey)` 判断；联盟章节返回 `jumpBlocked: "联盟章节不在地图列表"`。注意来源可以跨地区（例如关都缺失的宝可梦有城都来源），`jump.regionKey` 用来源自己的地区，不是当前浏览的地区。
  - roam 行按 `row.region === modelRegion` 合并；`here`/`away` 为 ready，`locked`/`expired`/`unknown` 为 blocked；天气 chip 用 `state: "met"`。
  - 状态/首选/排序按设计稿 §5.3–§5.7。
  - `total` 数 `data.pokemon` 中落在 `regions[regionKey]` 的数量；`registered = total - missing.length`。
  - `search` 拼入 number、id、name、所有 way 的 `place`、`chapterName`、`regionName`、`typeLabel`。
- `matches(entry, query, status)`：去掉 `#` 后对 `entry.search` 做 `includes`；`status !== "all"` 时要求 `entry.status === status`。
- `jumpRefusal`：按上面的返回顺序检查。

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/dex-checklist.test.js`
Expected: PASS。
Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add dex-checklist.js tests/dex-checklist.test.js
git commit -m "feat: 新增图鉴补全视图模型"
```

---

### Task 4: Dex 卡片渲染

**Files:**
- Modify: `components.js`
- Test: `tests/dex-components.test.js`

**Interfaces:**
- Consumes: Task 3 的 model。
- Produces: `components.dexChecklist(model) -> string`，替换旧的 `(summary, missing)` 签名。旧 `dexSources` 删除。

- [ ] **Step 1: Write failing tests**

新建 `tests/dex-components.test.js`，构造一个含 `ready`、`used`、`no-source` 三种条目的模型，断言：

```js
assert.match(html, /<progress class="dex-progress" value="87" max="151">/);
assert.match(html, /data-dex-filter="ready"[^>]*>现在能补 23/);
assert.match(html, /data-dex-group="ready"/);
assert.match(html, /class="dex-art" src="https:\/\/pokecatch-online\.app\/assets\/pokemon\/art\/still\/1\.png"/);
assert.match(html, /data-dex-jump data-region="kanto" data-ch="0"/);
assert.match(html, /class="dex-jump" disabled title="通关联盟后地图显示"/);
assert.match(html, /<h4 class="dex-subtitle">机会已用<\/h4>/);
assert.doesNotMatch(html, /style=|onclick=/);
assert.match(html, /&lt;script&gt;/); // 名字转义
```

模型里的条目要覆盖：`unknownReason: "used"` 且无 jump；`unknownReason: "no-source"`；`extra > 0` 时出现「全部 N 处来源」。

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/dex-components.test.js`
Expected: FAIL — 旧 `dexChecklist` 不识别模型。

- [ ] **Step 3: Implement `dexChecklist(model)`**

- `!model` → 现有「没有找到可读取的本地存档」。
- 摘要：`<div class="dex-summary">` 内放地区名、`<progress class="dex-progress" value="${registered}" max="${total}">`、`now.label`、四个筛选按钮：
  ```html
  <button class="dex-chip" data-dex-filter="all" aria-pressed="true">全部 151</button>
  <button class="dex-chip" data-dex-filter="ready" aria-pressed="false">现在能补 23</button>
  <button class="dex-chip" data-dex-filter="blocked" aria-pressed="false">等条件 41</button>
  <button class="dex-chip" data-dex-filter="unknown" aria-pressed="false">暂无来源 34</button>
  ```
- `!plannerAvailable` → `<p class="dex-note">无法读取持有宝可梦，进化来源未计算</p>`。
- 按 `status` 分组，用 `<section class="dex-group" data-dex-group="ready|blocked|unknown">`；`unknown` 内按 `unknownReason` 分 `<div class="dex-subgroup" data-dex-subgroup="used|no-source">`，并分别加 `<h4 class="dex-subtitle">机会已用</h4>` / `<h4 class="dex-subtitle">资料未收录</h4>`。
- 组内为空时不渲染该组；整个地区没有缺失条目时渲染 `<p class="dex-empty">这个地区的图鉴已经补齐了</p>`。
- 末尾渲染 `<p class="dex-no-matches dex-empty" hidden>没有符合搜索的缺失宝可梦</p>`，供 Task 6 的 `filterDex` 使用。
- 卡片 HTML：
  - `<div class="dex-card" data-id data-status data-unknown data-search>`
  - `<img class="dex-art" ...>`、`#编号`、名字、状态 pill（`现在能补` / `等条件` / `机会已用` / `暂无来源`）。
  - 首选来源：类型、地点、`地区 · 章节`、最多 3 个 chip。
  - 跳转按钮：有 `jump` → `<button class="dex-jump" data-dex-jump data-region="${regionKey}" data-ch="${chapter}" data-label="${regionName} · ${chapterName}">`；有 `jumpBlocked` → 同名按钮加 `disabled` 和 `title`；否则不渲染。
  - `extra > 0` → `<button class="dex-more" data-dex-toggle="${id}" aria-expanded="false">全部 ${ways.length} 处来源 ▾</button>` 和 `<ul class="dex-ways" data-dex-ways="${id}" hidden>`。
  - 展开区每条 way：类型、地点、`statusLabel`、全部 chips、`detail`、可跳转按钮；`used` way 不渲染按钮。
- 所有文本用 `esc`；不拼接内联事件/样式。

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/dex-components.test.js`
Expected: PASS。
Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add components.js tests/dex-components.test.js
git commit -m "feat: 图鉴补全改为卡片流"
```

---

### Task 5: Dex 样式

**Files:**
- Modify: `styles.js`
- Test: `tests/styles.test.js`

**Interfaces:**
- Produces: Task 4 用到的类：`.dex-summary`、`.dex-progress`、`.dex-chip`、`.dex-group`、`.dex-subgroup`、`.dex-subtitle`、`.dex-card`、`.dex-art`、`.dex-pill`、`.dex-primary`、`.dex-type`、`.dex-meta`、`.dex-chips`、`.dex-chip-tag`、`.dex-jump`、`.dex-more`、`.dex-ways`、`.dex-way`、`.dex-note`。

- [ ] **Step 1: Write failing test**

在 `tests/styles.test.js` 追加：

```js
test("styles：图鉴卡片使用新类名且不引入动画", () => {
  for (const cls of ["dex-card", "dex-art", "dex-pill", "dex-chips", "dex-jump", "dex-progress"]) {
    assert.match(styles, new RegExp(`\\.${cls}\\b`));
  }
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/styles.test.js`
Expected: FAIL — 新类名不存在。

- [ ] **Step 3: Implement styles**

- 删除旧的 `.dex-row`、`.dex-species`、`.dex-way-status` 等只被旧组件使用的规则，保留 `.dex-view`、`.dex-empty`、`.dex-filters`。
- 新样式沿用 `--bg/--panel/--line/--text/--muted/--dim/--gold`，新增 `--green:#7fdca7`。
- `progress.dex-progress` 用 `appearance:none`，轨道 `var(--line)`，值 `var(--gold)`；写 `::-webkit-progress-bar` 与 `::-webkit-progress-value`。
- 卡片用 grid：图标 40px、正文、右侧按钮；`min-width:0`、`overflow-wrap:anywhere`。
- chip 状态：
  - `[data-state="active"]` 绿
  - `[data-state="waiting"]` 金
  - `[data-state="unknown"]` 灰
  - `[data-state="met"]` 灰蓝
- `.dex-jump` 金色描边小按钮；`:disabled` 降透明度；`:focus-visible` 金色 outline。
- `.dex-ways` 用 `border-top` 分隔，`[hidden]` 生效。
- 不加 `transition` / `animation` / `blur()`。

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/styles.test.js`
Expected: PASS。
Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add styles.js tests/styles.test.js
git commit -m "feat: 图鉴补全卡片样式"
```

---

### Task 6: Content 渲染、筛选与展开

**Files:**
- Modify: `content.js`
- Modify: `manifest.json`
- Modify: `dev/harness.html`
- Test: 开发预览（`dev/harness.html`）+ 全量 node 测试

**Interfaces:**
- Consumes: `dex-checklist.js` 的 `create/build/matches`；`components.dexChecklist(model)`。
- Produces: 可用的图鉴面板：分组、搜索、状态筛选、展开/收起、滚动与展开状态保持。

- [ ] **Step 1: Wire the checklist and fix the harness**

- `content.js` 顶部：
  ```js
  const dexModel = self.PokecatchDexChecklist.create({
    data: self.PokecatchEggData,
    regions: self.PokecatchEggEngine.REGIONS,
    planner: dex,
    acquisition,
    roam,
  });
  ```
- 状态：`let dexStatus = "all"; const openedDex = new Set(); let lastDexMinute = "";`
- `renderDex(save)` 改为：
  - 开头设置 `lastDexMinute = \`${now.getHours()}:${now.getMinutes()}\``；
  - `const model = dexModel.build(save, now.getTime(), region.value || undefined)`；
  - badge 文本 `可补 ${model.counts.ready} 只`；
  - HTML = `components.dexChecklist(model)`；
  - 重绘后对每个 `[data-dex-ways]` 设置 `hidden = !openedDex.has(id)`，同步 `aria-expanded`；
  - 按当前 `dexStatus` 更新筛选 chip 的 `aria-pressed`；
  - 调 `filterDex()`，恢复 `scrollTop`。
- `filterDex()`：
  - 读搜索词与 `dexStatus`；
  - 对每个 `.dex-card` 调 `dexModel.matches({ search: card.dataset.search, status: card.dataset.status }, query, dexStatus)`；
  - 隐藏空的分组/子组；
  - 无结果时显示 `.dex-no-matches`。
- 事件：
  - `[data-dex-filter]` → 设置 `dexStatus`、更新 `aria-pressed`、`filterDex()`；
  - `[data-dex-toggle]` → 切换对应 `[data-dex-ways]` 的 `hidden` 与 `aria-expanded`，维护 `openedDex`；
  - `[data-dex-jump]` 暂不处理（Task 7）。
- `tick()` 的地区分支改成按分钟：保存变化或 `HH:mm` 变化时 `renderDex(...)`。
- `manifest.json` 在 `roam.js` 后加 `"dex-checklist.js"`。
- `dev/harness.html` 的 `<script>` 列表加 `../roam.js` 和 `../dex-checklist.js`（当前工作区已有 roam 代码，不加会直接报错）；假存档补 `adv: { chapter: 0, unlocked: 0, badges: [], gifts: {} }` 和 `roam: { at: {}, caught: [] }`。

- [ ] **Step 2: Verify in the dev harness**

Run preview server, open `http://localhost:4173/dev/harness.html`, click 图鉴补全。检查：
- 摘要显示 `关都图鉴`、进度、四个筛选 chip；
- 卡片有图标、编号、首选来源、chip；
- 输入「常青」只剩来源含常青的卡片；
- 点「全部 N 处来源」展开/收起；
- 等 2 秒轮询后展开状态和滚动位置不丢；
- 控制台无报错。

- [ ] **Step 3: Run all tests**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 4: Commit**

```bash
git add content.js manifest.json dev/harness.html
git commit -m "feat: 图鉴补全接入卡片流与筛选"
```

---

### Task 7: 地图跳转与安全边界

**Files:**
- Modify: `content.js`
- Modify: `styles.js`
- Create: `dev/dex-harness.html`
- Test: 开发预览（`dev/dex-harness.html`）+ 全量 node 测试

**Interfaces:**
- Consumes: `dexModel.jumpRefusal({ jumping, roamRunning, roamRestarting, chapter })`；按钮的 `data-region`、`data-ch`、`data-label`。
- Produces: `openChapterOnMap(regionKey, chapter, label)`；成功后收起面板并 toast；失败只提示不收起。

- [ ] **Step 1: Implement the jump controller**

在 `content.js` 加：

```js
let jumping = false;

async function openChapterOnMap(regionKey, chapter, label) {
  const refusal = dexModel.jumpRefusal({
    jumping,
    roamRunning: roamBot.running,
    roamRestarting: roamBot.restarting,
    chapter,
  });
  if (refusal === "jumping") return false;
  if (refusal === "roam") { showDexToast("先停止游走挂机再跳转"); return false; }
  if (refusal === "chapter") { showDexToast("这一章没有地图位置"); return false; }
  jumping = true;
  try {
    const tab = document.querySelector('#tabs [data-screen="map"]');
    if (!tab || tab.classList.contains("locked")) { showDexToast("没找到游戏地图"); return false; }
    tab.click();
    if (!await waitFor(() => document.querySelector("#screen-map.active"), 1500)) {
      showDexToast("没找到游戏地图"); return false;
    }
    const region = await waitFor(() => document.querySelector(`.rg.open[data-rg="${regionKey}"]`), 1500);
    if (!region) { showDexToast("该地区尚未解锁"); return false; }
    region.click();
    const row = await waitFor(() => document.querySelector(`.mp-row[data-ch="${chapter}"]`), 1500);
    if (!row) { showDexToast("地图上没有找到这一章"); return false; }
    row.scrollIntoView({ block: "center" });
    row.click();
    await delay(120);
    const fresh = document.querySelector(`.mp-row[data-ch="${chapter}"]`);
    if (fresh) {
      fresh.scrollIntoView({ block: "center" });
      fresh.style.outline = "2px solid #e9b85f";
      fresh.style.outlineOffset = "2px";
      setTimeout(() => { fresh.style.outline = ""; fresh.style.outlineOffset = ""; }, 2500);
    }
    const detail = document.querySelector("#screen-map .pg-info");
    if (detail) {
      detail.style.outline = "2px solid #e9b85f";
      setTimeout(() => { detail.style.outline = ""; }, 2500);
    }
    showScreen(null);
    showDexToast(`已定位：${label}`);
    return true;
  } finally {
    jumping = false;
  }
}
```

- `showDexToast(text)` 与 `#dex-toast`：在 mount 的 shadow HTML 里加 `<div class="dex-toast" id="dex-toast" hidden></div>`；样式用 `.roam-toast, .dex-toast { ... }` 共用现有规则；2 秒后隐藏。
- 点击处理在 `[data-act]` 之前加：
  ```js
  const jump = target.closest("[data-dex-jump]");
  if (jump) {
    if (!jump.disabled) {
      openChapterOnMap(jump.dataset.region, Number(jump.dataset.ch), jump.dataset.label);
    }
    return;
  }
  ```
- 安全：不点 `.mp-go`、`.mp-restart`、`.rg[data-depart]`；`jumping` 阻止重入；`roamBot.running || roamBot.restarting` 时拒绝。

- [ ] **Step 2: Create the dex harness**

`dev/dex-harness.html`：

- 加载顺序：`data.js`、`engine.js`、`dex-planner.js`、`dex-source-data.js`、`dex-acquisition.js`、`roam.js`、`dex-checklist.js`、`view-model.js`、`components.js`、`styles.js`、`content.js`。
- 假存档同 `dev/harness.html`，补 `adv` 与 `roam`。
- 假游戏 DOM：
  ```html
  <nav id="tabs"><button data-screen="map">地图</button></nav>
  <section class="screen" id="screen-map"></section>
  ```
- 脚本模拟：
  - 点 `[data-screen="map"]` → `#screen-map.classList.add("active")`，渲染 `.rg.open[data-rg="kanto"]` 等地区卡；
  - 点地区卡 → 渲染 `.mp-row[data-ch="0"]` 到 `data-ch="8"`；
  - 点章节行 → 生成/更新 `.pg-info.det-in`，把 `window.__mapMock = { region, chapter }`；
  - 任何 `.mp-go` / `.mp-restart` / `[data-depart]` 点击都写 `window.__mapMock.forbidden = true`。
  - 支持 `?fail=map|region|row` 分别模拟地图 tab 缺失、地区卡缺失、章节行缺失。
- 自动打开扩展面板，和 `dev/harness.html` 一样。

- [ ] **Step 3: Verify jump and failures in preview**

用 preview server 打开 `dev/dex-harness.html`：
- 点一张可跳转卡片的「地图」→ `window.__mapMock` 的 `region === "kanto"`、`chapter === 0`、`forbidden` 不为 true；面板收起；toast 出现。
- 点一张禁用按钮 → 不发起点，没有 toast。
- `?fail=map` / `?fail=region` / `?fail=row` → 分别出现对应提示，面板不收起。
- 游走挂机运行时拒绝：在 harness 里临时把 `roamBot` 暴露出来不可行，改为手动检查 `jumpRefusal` 的 node 测试；真实游戏里开始挂机后点地图应提示先停止。
- 控制台无报错。

- [ ] **Step 4: Run all tests**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add content.js styles.js dev/dex-harness.html
git commit -m "feat: 图鉴来源跳转到游戏地图"
```

---

### Task 8: README 与最终验证

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update README**

- 「图鉴补全」功能描述改为：按「现在能补 / 等条件 / 暂无来源」分组，卡片显示来源、地点、天气/时段，可跳到游戏地图对应章节。
- 「使用」小节补充搜索支持地点、状态筛选、展开全部来源、地图按钮的安全边界（不出发、不重开）。
- 「数据来源」加入 `dex-checklist.js`：组合进化、野外/剧情/化石/游走来源并计算分组。
- 注意事项补充：未通关联盟时，后联盟章节（城都 30、神奥 65、合众 83）的地图行不显示，跳转按钮会禁用；本地资料未收录的活动/限时来源单独归类。

- [ ] **Step 2: Final verification**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

Run preview:
- `http://localhost:4173/dev/harness.html`：图鉴分组、搜索、展开、2 秒轮询状态保持。
- `http://localhost:4173/dev/dex-harness.html`：跳转成功、三种失败提示、禁用按钮不发起点。
- 真实游戏：点「现在能补」卡的地图按钮，确认地图打开到对应地区/章节、玩家没有移动；开始游走挂机后点地图按钮，确认提示先停止。

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: 更新图鉴补全说明"
```

---

## Self-Review Notes

- **Spec coverage:** Task 1 覆盖进化 chips/currentRegion/regionDone；Task 2 覆盖来源 chips/regionOpen；Task 3 覆盖分组、首选、排序、搜索、used-only、no-source、planner-null、后联盟/锁定地区、游走、jumpRefusal；Task 4 覆盖卡片、chips、跳转按钮、used/no-source 子组；Task 5 覆盖视觉约束；Task 6 覆盖筛选、展开、状态保持、manifest/harness；Task 7 覆盖跳转、安全边界、harness；Task 8 覆盖文档和最终验证。
- **Review Focus tests:** PC 不可读 → Task 3；后联盟章节 → Task 3；used-only → Task 3 + Task 4；游走并发 → Task 3 `jumpRefusal` + Task 7 手动；天气未知 → Task 2。
- **Type consistency:** `chips` 统一为 `{kind,label,state}`；`way.jump` 统一为 `{regionKey,chapter}`；`jumpBlocked` 是字符串或 `null`；`matches(entry, query, status)` 与 content 调用一致。
