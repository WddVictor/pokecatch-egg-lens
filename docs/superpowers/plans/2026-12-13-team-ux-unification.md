# Team UX Unification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统一五个队伍标签的面板骨架、结果层级、填入规则和后台计算生命周期。

**Architecture:** 新增一个纯会话级的后台任务中心，只保存运行元数据并读取各控制器实时进度；五个队伍标签共用一套状态、任务条、动作组和折叠区组件。各玩法的计算、缓存和填入实现保持不变，只统一外壳与生命周期。

**Tech Stack:** Chrome Extension Manifest V3、原生 HTML/CSS/JavaScript UMD 模块、Node `node:test`、Chrome DevTools Protocol 验收。

**Spec:** `docs/superpowers/specs/2026-12-13-team-ux-unification-design.md`

## Global Constraints

- 用户可见交互改造完成后把扩展版本升到 `0.43.0`。
- `manifest.json` 是版本唯一来源；同一次修改同步 `README.md` 的当前版本。
- 升版本前先运行 `node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --json`。
- `dev/local/` 永远不提交。
- 全量验证命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。
- 任务中心是并发注册表，不是串行队列。
- 同一标签最多一个活动任务；不同标签可以并行。
- 关闭助手、切换队伍标签或切到其他助手页面都不取消任务。
- 只有明确取消才中止任务；刷新或关闭游戏页面会结束运行中的任务。
- 按钮按效果命名：`填入`、`填入并前往`、`前往地图`。
- 推荐结果直接显示；当前队伍、对手、历史和设置放到统一折叠区。
- 不重写推荐算法、模拟器协议、缓存签名或现有各玩法的填入实现。
- 当前工作区已有上一轮 `0.41.1` 修复；执行时把它们当作基线，不丢弃、不重复实现。
- 本次执行不自动 git commit，除非用户明确要求。

## Review Focus

- 同一标签被连续点击时，不能启动两个并行任务或留下无法取消的孤立计算。
- 关闭面板或切换标签时任务必须继续；显式取消后必须中止且忽略晚到的进度和结果。
- 任务完成后「查看」必须定位到正确的地区、槽位或行；目标消失时只回到标签，不报错。
- 填入前必须重新校验目标；同队时只能前往地图，不能再次写入；确认面板必须覆盖五种玩法。
- 未查看的完成状态不能丢失，已查看状态不能反复出现；刷新页面不能伪装成任务仍在运行。

---

### Task 1: 后台任务中心

**Files:**
- Create: `team-job-center.js`
- Test: `tests/team-job-center.test.js`

**Interfaces:**
- Consumes: 无。
- Produces: `self.PokecatchTeamJobCenter.create({ onChange, now })`。

`create` 返回：

```text
start({ tab, label, scope = "", focus = null, progress = () => null, cancel = () => {} }) -> Job
get(id) -> Job | null
update(id, patch) -> Job
succeed(id) -> Job
fail(id, error) -> Job
cancel(id) -> Job
markSeen(id) -> Job
remove(id) -> Job | null
forTab(tab) -> Job | null
snapshot() -> { jobs, running, latest, unseen, summary }
```

`Job` 包含 `id, tab, label, scope, focus, status, progress, startedAt, finishedAt, error, seen`。`progress` 在 snapshot 中通过调用 `progress()` 得到。

- [ ] **Step 1: 写失败测试，覆盖任务开始、同标签互斥和摘要**

```javascript
const { create } = require("../team-job-center.js");

test("team-job-center：启动、进度和同标签互斥", () => {
  let tick = 1;
  const center = create({ now: () => tick++ });
  const job = center.start({
    tab: "legend", label: "传说", scope: "全部地区",
    focus: { kind: "legend", zone: 250 },
    progress: () => ({ stage: "legend", done: 3, total: 8 }),
  });
  assert.equal(job.status, "running");
  assert.deepEqual(center.snapshot().running[0].progress, { stage: "legend", done: 3, total: 8 });
  assert.throws(() => center.start({ tab: "legend", label: "重复" }), /已有任务/);
});
```

- [ ] **Step 2: 运行测试，确认模块不存在而失败**

Run: `TZ=Asia/Shanghai node --test tests/team-job-center.test.js`

Expected: FAIL，`Cannot find module '../team-job-center.js'`。

- [ ] **Step 3: 实现任务状态和摘要**

实现 UMD 包装、单标签互斥、`start/get/update/succeed/fail/cancel/markSeen/remove/forTab/snapshot`。`start` 先删除同标签非运行任务；同标签仍有运行任务时抛错。`succeed` 和 `fail` 设置 `seen: false`；`cancel` 设置 `seen: true` 并调用取消函数。

- [ ] **Step 4: 增加完成、取消、收起和摘要测试**

```javascript
test("team-job-center：完成未查看、取消和摘要排序", () => {
  const center = create({ now: () => 1 });
  const legend = center.start({ tab: "legend", label: "传说" });
  const league = center.start({ tab: "league", label: "四天王" });
  assert.equal(center.snapshot().summary.activeCount, 2);
  assert.equal(center.snapshot().summary.job.id, league.id);
  center.succeed(league.id);
  assert.equal(center.snapshot().unseen[0].id, league.id);
  center.markSeen(league.id);
  assert.equal(center.snapshot().unseen.length, 0);
  center.cancel(legend.id);
  assert.equal(center.get(legend.id).status, "cancelled");
  assert.equal(center.snapshot().summary, null);
  center.remove(league.id);
  assert.equal(center.get(league.id), null);
  assert.deepEqual(create().snapshot().jobs, []);
});
```

- [ ] **Step 5: 运行测试并确认通过**

Run: `TZ=Asia/Shanghai node --test tests/team-job-center.test.js`

Expected: PASS，所有任务中心测试通过。

### Task 2: 共享队伍面板组件（先用于传说与四天王）

**Files:**
- Modify: `components.js`
- Test: `tests/team-ui.test.js`
- Test: `tests/legend-components.test.js`
- Test: `tests/league-components.test.js`

**Interfaces:**
- Consumes: `team-job-center` 的 job 形状。
- Produces: 内部组件 `teamPanel`, `teamHeader`, `teamStatus`, `teamJobTray`, `teamActionGroup`, `teamDisclosure`。

固定 HTML 契约：

```text
根节点：class="team-view" data-team-tab="<tab>"
顶部：class="team-head"
主按钮：class="team-primary" data-team-primary data-rec-refresh
状态：class="team-status" data-team-status data-tone="idle|running|success|error"
任务条：class="team-jobs" data-team-jobs
任务查看：data-team-job-view="<id>"
任务取消：data-team-job-cancel="<id>"
任务收起：data-team-job-dismiss="<id>"
动作组：class="team-actions"
折叠区：class="team-disclosure" data-team-disclosure="<key>" 且保留 data-rec-disclosure
```

- [ ] **Step 1: 写失败测试，验证传说与四天王使用共享骨架**

```javascript
test("team-ui：传说与四天王共用面板、状态和任务结构", () => {
  const legend = components.recommendPanel({ tab: "legend", status: "idle", jobs: [], targets: [] });
  const league = components.recommendPanel({ tab: "league", status: "idle", jobs: [], targets: [] });
  for (const [panel, tab] of [[legend, "legend"], [league, "league"]]) {
    assert.match(panel, /class="team-view"/);
    assert.match(panel, new RegExp(`data-team-tab="${tab}"`));
    assert.match(panel, /data-team-primary/);
    assert.match(panel, /data-team-status/);
    assert.match(panel, /data-team-jobs/);
  }
});
```

- [ ] **Step 2: 运行测试，确认共享类名不存在而失败**

Run: `TZ=Asia/Shanghai node --test tests/team-ui.test.js`

Expected: FAIL，输出仍是旧 `recommend-view` 结构。

- [ ] **Step 3: 实现共享组件并先迁移传说和四天王**

保留 `data-rec-refresh`、`data-rec-disclosure` 等现有事件契约，同时增加 `team-*` 类和属性。`teamJobTray([])` 返回空字符串；有任务时输出「查看 / 取消 / 收起」。`teamStatus` 统一 `data-tone`。

- [ ] **Step 4: 增加任务条和状态测试**

```javascript
test("team-ui：任务条显示进度、完成与收起", () => {
  const panel = components.recommendPanel({
    tab: "legend", status: "computing", at: 1000,
    jobs: [
      { id: "1", tab: "legend", label: "传说", scope: "全部地区", status: "running", progress: { done: 3, total: 8 } },
      { id: "2", tab: "league", label: "四天王", scope: "合众", status: "succeeded", seen: false },
    ],
  });
  assert.match(panel, /data-team-job-view="1"/);
  assert.match(panel, /data-team-job-cancel="1"/);
  assert.match(panel, /data-team-job-dismiss="2"/);
  assert.match(panel, /传说 · 全部地区/);
  assert.match(panel, /四天王 · 合众/);
});
```

- [ ] **Step 5: 运行组件测试并确认通过**

Run: `TZ=Asia/Shanghai node --test tests/team-ui.test.js tests/legend-components.test.js tests/league-components.test.js`

Expected: PASS。

### Task 3: 传说与四天王接入任务中心

**Files:**
- Modify: `content.js`
- Modify: `manifest.json`
- Modify: `tests/wiring.test.js`
- Modify: `tests/legend-controller.test.js`
- Modify: `tests/legend-focus.test.js`

**Interfaces:**
- Consumes: `PokecatchTeamJobCenter.create`, `teamPanel`, `teamJobTray`, `teamStatus`。
- Produces: `runTeamJob(tab, descriptor, work)`, `focusTeamJob(id)`, `teamJobCenter`。

`runTeamJob` 契约：

```text
runTeamJob("legend" | "league", {
  label, scope, focus, progress, cancel
}, asyncWork) -> Promise<result>
```

启动时注册任务；成功调用 `succeed`；失败调用 `fail`；明确取消后不再覆盖 `cancelled`。

- [ ] **Step 1: 写失败测试，验证关闭面板后传说和四天王继续**

```javascript
test("wiring：关闭面板或切换标签不取消传说与四天王任务", async () => {
  for (const tab of ["legend", "league"]) {
    const pending = runDelayedTeamJob(tab);
    context.showScreen(null);
    assert.equal(context.teamJobCenter.forTab(tab).status, "running");
    context.recommendTab = tab === "legend" ? "league" : "legend";
    assert.equal(context.teamJobCenter.forTab(tab).status, "running");
    finishJob();
    await pending;
    assert.equal(context.teamJobCenter.forTab(tab).status, "succeeded");
  }
});
```

用现有的 `leagueControllerContext` 和传说控制器测试夹具实现 `runDelayedTeamJob`，不要访问真实模拟器。

- [ ] **Step 2: 运行测试，确认关闭面板仍会取消任务**

Run: `TZ=Asia/Shanghai node --test --test-name-pattern='关闭面板|四天王|传说' tests/wiring.test.js`

Expected: FAIL，四天王状态变成 `idle` 或任务被取消。

- [ ] **Step 3: 用任务中心替换临时 `teamActivities`**

删除 `beginTeamActivity/finishTeamActivity/resumeTeamTab` 的临时 Map 逻辑。在 `manifest.json` 的 `content.js` 之前注册 `team-job-center.js`。加入 `teamJobCenter`、`runTeamJob`、`focusTeamJob`。`showScreen` 和标签切换不调用传说或四天王 `cancel()`。显式取消调用 `teamJobCenter.cancel(job.id)`。

- [ ] **Step 4: 写失败测试，验证任务查看定位到地区**

```javascript
test("wiring：任务查看回到对应地区并展开结果", async () => {
  const details = { open: false, scrollIntoView() { this.scrolled = true; } };
  context.shadow = { querySelector: selector =>
    selector === '[data-rec-disclosure="legend-zone-250"]' ? details : null };
  const job = context.teamJobCenter.start({
    tab: "legend", label: "传说", focus: { kind: "legend", zone: 250 },
  });
  context.teamJobCenter.succeed(job.id);
  await context.focusTeamJob(job.id);
  assert.equal(context.recommendTab, "legend");
  assert.equal(context.recommendFocus.zone, 250);
  assert.equal(details.open, true);
  assert.equal(details.scrolled, true);
});
```

- [ ] **Step 5: 实现定位和标签徽章**

给传说行加 `data-legend-zone`，四天王行加 `data-league-region`。`focusTeamJob` 先 `markSeen`，再切标签，找到目标详情并展开、滚动。目标不存在时只打开标签。标签徽章和助手摘要都从 `teamJobCenter.snapshot()` 读取。

- [ ] **Step 6: 运行接线和控制器测试**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/legend-controller.test.js tests/legend-focus.test.js`

Expected: PASS。

### Task 4: 地下通道接入任务中心

**Files:**
- Modify: `content.js`
- Modify: `components.js`
- Modify: `tests/wiring.test.js`
- Modify: `tests/recommend-components.test.js`

**Interfaces:**
- Consumes: `runTeamJob`, `teamJobTray`, `teamStatus`, `teamDisclosure`。
- Produces: 地下剩余与单槽计算都以 `tab: "under"` 注册任务；`focus` 为 `{ kind: "under", bay: number | null }`。

- [ ] **Step 1: 写失败测试，验证离开游戏地下界面后单槽任务继续**

```javascript
test("wiring：地下单槽任务关闭面板后继续并在返回时定位槽位", async () => {
  const pending = context.predictUndergroundWithDelay({ bay: 2 });
  context.showScreen(null);
  assert.equal(context.teamJobCenter.forTab("under").status, "running");
  finishUnderground({ recommended: { median: 90 } });
  await pending;
  await context.focusTeamJob(context.teamJobCenter.forTab("under").id);
  assert.equal(context.recommendTab, "under");
  assert.equal(context.undergroundBay, 2);
  assert.equal(context.undergroundReport.result.recommended.median, 90);
});
```

在测试文件顶部定义 `predictUndergroundWithDelay` 和 `finishUnderground`，只桩接 `simulationClient.request`，不启动真实本地模拟器。

- [ ] **Step 2: 运行测试，确认当前进度和结果仍依赖面板打开**

Run: `TZ=Asia/Shanghai node --test --test-name-pattern='地下.*关闭面板|地下.*定位' tests/wiring.test.js`

Expected: FAIL。

- [ ] **Step 3: 为地下请求加入 AbortController 和任务包装**

`predictUnderground` 与 `predictRemainingUnderground` 创建 `AbortController`，把 `signal` 传给 `simulationClient.request`。任务取消函数调用 `abort.abort()`。进度回调只更新任务元数据，不再依赖 `undergroundPanelOpen()`。

- [ ] **Step 4: 统一地下状态和任务条**

剩余槽位和单槽计算都通过 `runTeamJob("under", ...)` 注册。任务完成后保留 `undergroundReport` 或 `undergroundPlans` 结果；状态行、任务条和标签徽章从任务中心读取。给槽位加 `data-under-slot="<bay>"`。

- [ ] **Step 5: 写取消测试并确认通过**

```javascript
test("wiring：取消地下任务后忽略晚到结果", async () => {
  const pending = context.predictUndergroundWithDelay({ bay: 2 });
  const job = context.teamJobCenter.forTab("under");
  context.teamJobCenter.cancel(job.id);
  finishUnderground({ recommended: { median: 90 } });
  await pending.catch(() => {});
  assert.equal(context.undergroundReport, null);
  assert.equal(context.teamJobCenter.get(job.id).status, "cancelled");
});
```

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/recommend-components.test.js`

Expected: PASS。

### Task 5: 糖果工厂与方块首领接入任务中心

**Files:**
- Modify: `content.js`
- Modify: `components.js`
- Modify: `tests/wiring.test.js`
- Modify: `tests/recommend-components.test.js`

**Interfaces:**
- Consumes: `runTeamJob`, `teamJobTray`, `teamStatus`。
- Produces: 主推荐和当前队评估都注册为当前 `recommendTab` 的任务；`focus` 为 `null`。

- [ ] **Step 1: 写失败测试，验证关闭面板后糖果/方块计算继续**

```javascript
test("wiring：糖果与方块计算关闭面板后继续", async () => {
  for (const tab of ["candy", "bloc"]) {
    const pending = delayedRecommendation(tab);
    context.recommendTab = tab;
    context.showScreen(null);
    assert.equal(context.teamJobCenter.forTab(tab).status, "running");
    finishRecommendation();
    await pending;
    assert.equal(context.teamJobCenter.forTab(tab).status, "succeeded");
  }
});
```

在测试文件顶部定义 `delayedRecommendation` 和 `finishRecommendation`，桩接 `recommendController.refresh()` 的 Promise。

- [ ] **Step 2: 运行测试，确认 `showScreen` 仍调用 `recommendController.cancel()`**

Run: `TZ=Asia/Shanghai node --test --test-name-pattern='糖果.*继续|方块.*继续' tests/wiring.test.js`

Expected: FAIL。

- [ ] **Step 3: 包装 `refreshRecommend` 和 `refreshCurrent`**

`refreshRecommend` 用当前 `recommendTab` 启动「计算推荐」任务，覆盖 Raid 首页读取、`recommendController.refresh()` 和自动当前队评估。`refreshCurrent` 用当前标签启动「当前队伍」任务。`showScreen` 不再取消 `recommendController`；显式任务取消调用它。

- [ ] **Step 4: 统一糖果/方块的状态与任务条**

`recommendModel` 增加 `jobs`、`job` 和统一 `statusText`。推荐结果和当前队折叠区使用 Task 2 的共享组件。按钮仍是 `data-rec-refresh` 和 `data-rec-current-refresh`，但外层统一为 `team-*`。

- [ ] **Step 5: 运行测试**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/recommend-components.test.js`

Expected: PASS。

### Task 6: 统一填入确认与动作规则

**Files:**
- Modify: `content.js`
- Modify: `components.js`
- Modify: `tests/wiring.test.js`
- Modify: `tests/recommend-components.test.js`
- Modify: `tests/league-fill.test.js`

**Interfaces:**
- Consumes: 任务中心和五个现有填入函数。
- Produces: `openTeamFillDialog({ label, target, text, onConfirm })`、`closeTeamFillDialog()`。

统一对话框属性：

```text
data-team-fill-dialog
data-team-fill-confirm
data-team-fill-cancel
```

- [ ] **Step 1: 写失败测试，验证五种填入都使用同一对话框**

```javascript
test("wiring：五种填入共用同一确认对话框", () => {
  for (const fill of ["candy", "bloc", "under", "legend", "league"]) {
    const dialog = openFillFixture(fill);
    assert.match(dialog, /data-team-fill-dialog/);
    assert.match(dialog, /data-team-fill-confirm/);
    assert.match(dialog, /不开始挑战|不开始派遣/);
  }
});
```

`openFillFixture(fill)` 由测试文件提供，分别构造五种面板和对应填入状态，不调用真实存档写入。

- [ ] **Step 2: 运行测试，确认当前仍分成行内确认、旧模态框和直接填入**

Run: `TZ=Asia/Shanghai node --test --test-name-pattern='填入.*确认|共用.*对话框' tests/wiring.test.js tests/recommend-components.test.js tests/league-fill.test.js`

Expected: FAIL。

- [ ] **Step 3: 实现共享确认对话框**

把现有 `legend-fill-dialog` 改成共享队伍填入对话框。`fillConfirm` 和 `registeredFillPending` 合并成一个 `teamFillPending`。五种填入按钮只负责生成目标和文案，确认后调用现有玩法自己的填入函数。

- [ ] **Step 4: 实现按效果命名的动作组**

用 `teamActionGroup` 输出动作。只写队伍用 `填入`；写并跳转用 `填入并前往`；只跳转用 `前往地图`；同队且有地图入口时只显示 `已是推荐顺序` 和 `前往地图`，无地图入口时只显示 `已是推荐顺序`。

- [ ] **Step 5: 增加同队和取消测试**

```javascript
test("wiring：同队只允许前往地图，确认取消不写入", async () => {
  const same = renderFillFixture({ same: true });
  assert.match(same, /已是推荐顺序/);
  assert.match(same, /前往地图/);
  assert.doesNotMatch(same, /填入并前往/);
  const noMap = renderFillFixture({ same: true, map: false });
  assert.match(noMap, /已是推荐顺序/);
  assert.doesNotMatch(noMap, /前往地图/);
  const cancelled = await cancelFillFixture("legend");
  assert.equal(cancelled.writes, 0);
});
```

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/recommend-components.test.js tests/league-fill.test.js`

Expected: PASS。

### Task 7: 统一结果层级、折叠区和样式

**Files:**
- Modify: `components.js`
- Modify: `styles.js`
- Modify: `tests/team-ui.test.js`
- Modify: `tests/recommend-components.test.js`
- Modify: `tests/legend-components.test.js`
- Modify: `tests/league-components.test.js`

**Interfaces:**
- Consumes: `teamDisclosure`, `teamActionGroup`。
- Produces: 五个标签统一推荐优先和 `team-disclosure` 折叠区。

- [ ] **Step 1: 写失败测试，验证推荐先于次要信息**

```javascript
test("team-ui：五个标签推荐结果先于折叠详情", () => {
  for (const panel of fivePanelFixtures()) {
    const recommended = panel.indexOf('data-team-result="recommended"');
    const details = panel.indexOf('class="team-disclosure"');
    assert.ok(recommended >= 0);
    assert.ok(details === -1 || recommended < details);
  }
});
```

`fivePanelFixtures()` 由测试文件提供，返回五种标签的最小可渲染模型。

- [ ] **Step 2: 运行测试，确认当前详情标题和类名仍分散**

Run: `TZ=Asia/Shanghai node --test tests/team-ui.test.js tests/recommend-components.test.js tests/legend-components.test.js tests/league-components.test.js`

Expected: FAIL。

- [ ] **Step 3: 迁移五个标签的折叠区**

所有 `data-rec-disclosure` 容器统一加 `class="team-disclosure"` 和 `data-team-disclosure`。保留现有 `data-rec-disclosure` 以继续恢复展开状态。结果容器加 `data-team-result="recommended"`。

- [ ] **Step 4: 收敛样式**

把状态、任务条、动作组、折叠区统一到 `.team-*`。删除重复的 `legend-progress`、`under-sim-progress` 外壳和零散状态样式；保留玩法内容布局。窄屏下标签、主按钮、任务条和动作组必须换行且不横向溢出。

- [ ] **Step 5: 运行组件和全量测试**

Run: `TZ=Asia/Shanghai node --test tests/team-ui.test.js tests/recommend-components.test.js tests/legend-components.test.js tests/league-components.test.js`

Expected: PASS。

### Task 8: 文档、版本与全量验收

**Files:**
- Modify: `manifest.json`
- Modify: `README.md`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- Consumes: 前七个任务的完整实现。
- Produces: 版本 `0.43.0`、更新后的文档和完整验收结果。

- [ ] **Step 1: 运行客户端版本检查**

Run: `node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --json`

Expected: `status` 为 `up-to-date`；记录版本和哈希。若为 `update-available`，先按 `.agents/skills/update-pokecatch-client/SKILL.md` 更新并重新生成，不直接改生成文件。

- [ ] **Step 2: 更新版本和说明**

把 `manifest.json` 和 `README.md` 的版本改为 `0.43.0`。README 的五个队伍标签说明补充：

- 共用后台任务中心。
- 关闭助手或切换标签后任务继续。
- 助手入口和标签显示进度。
- 刷新或关闭游戏页面会结束运行中的任务。

- [ ] **Step 3: 写版本一致性和文档测试**

```javascript
test("wiring：队伍 UX 统一版本与 README", () => {
  assert.equal(manifest.version, "0.43.0");
  assert.match(readme, /当前版本：`0\.42\.0`/);
  assert.match(readme, /后台任务中心/);
});
```

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`

Expected: PASS。

- [ ] **Step 4: 运行全量测试**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`

Expected: 0 failures；记录 pass 和 skip 数量。

- [ ] **Step 5: 浏览器窄屏验收**

用合成存档在 390px 宽 Chrome 中验证：

1. 五个标签都能启动计算。
2. 关闭助手后任务继续，助手入口显示摘要。
3. 切换标签和切换到任务页面不取消任务。
4. 点助手摘要回到正确标签。
5. 传说/四天王任务展开正确地区，地下任务定位正确槽位。
6. 显式取消后任务停止，晚到结果不覆盖。
7. 五种填入都出现同一确认面板；同队只显示前往地图。
8. 推荐结果在折叠详情之前，窄屏没有横向溢出。

- [ ] **Step 6: 检查最终差异**

Run: `git diff --check`

Expected: 无输出，退出码 0。
