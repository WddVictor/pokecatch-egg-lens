# 传说区域 Boss 通过率与配队 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在「队伍」页新增「传说」标签，按已完成区域列出下一阶 Boss，用本地模拟器跑 10 个种子的真实战斗，展示当前队伍通过率和最多 5 队可折叠候选，并支持填入该区域队伍。

**Architecture:** 新增 `legend-model.js` 负责目标/阶数/队伍归一化和候选生成；扩展本地模拟器用 `Game.sandbox()` + `Adventure.startZone()` + `Adventure.step()` + `Game.setDice()` 跑真实 6v1；新增 `legend-controller.js` 管理扫描、缓存和刷新隔离；`components.js` 渲染列表与详情，`content.js` 接入标签、原生选队器和填入。

**Tech Stack:** 原生 JavaScript UMD、Node `node:test`、Node `vm`/本地模拟器、Chrome content scripts、Chrome native messaging。

**Spec:** `docs/superpowers/specs/2026-12-10-legend-zone-boss-design.md`

## Global Constraints

- 不执行 `git commit` / `git push`，除非用户明确要求。
- 版本按新功能升至 `0.32.0`；`manifest.json` 与 README 同步，`tests/wiring.test.js` 校验。
- 不提交 `dev/local/`；`battle-data.js` 由提取器生成，不手改。
- 不新增运行时依赖；保持 UMD/无构建模式。
- 本地模拟器仅支持 macOS + Node 22+；其他平台显示不可用，不回退到近似结果。
- 默认模拟 10 个种子，可选 10–60；默认推荐 1 队，可选 1–6。
- 只在用户点击「传说」标签的刷新按钮后扫描；打开标签、切换标签、存档轮询不自动计算。
- 传说刷新不得调用糖果工厂、方块首领推荐或地下通道模拟，也不得切换游戏页面。
- 只列有精英阶的区域；排除 `wb`、`noElite`、`mega`、`ROAM_ZONES`；第一版只做 I–V，忽略 chroma。
- 已完成区域不因昼夜/月相关闭而隐藏；关闭只作为标签，仍可模拟。
- 只模拟 `nextTier = min(maxCleared + 1, 5)`；不模拟更高阶。
- 填入只向 `eventTeams["zone:<id>"]` 追加缺少的 UID，保留原前缀并核对顺序。中途失败时提示已追加的成员可能已保存，整个过程不移除成员或开始挑战。
- UI 复用现有 `rec-*`、头像网格和 `<details>` 折叠；`styles.js` 不新增 `animation`/`transition`/`@keyframes`。
- 全量测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。

## Review Focus

- 已完成但当前时间窗口关闭的 Boss 仍出现在列表，显示「未开放」，仍能模拟。测试放在 Task 2。
- 只出现下一阶，`maxCleared = 1` 不出现 III，`maxCleared >= 5` 显示全通。测试放在 Task 2。
- 区域登记队伍被客户端归一化（剔除/去重/限制传说）时显示实际出战队伍和原因，不静默换成冒险队伍。测试放在 Task 2。
- 传说刷新只走传说模拟请求，不触发糖果/首领/地下通道。测试放在 Task 5。
- Task 7 验证空队和正确前缀可追加，前缀不符时停止。中途失败要保留原前缀、提示检查已追加成员，移除操作数必须为零。

---

### Task 1: 提取区域传说与精英阶数据

**Files:**
- Modify: `dev/extract-battle-data.cjs`
- Modify: `battle-data.js`（生成）
- Test: `tests/battle-data.test.js`

**Interfaces:**
- Produces: `battle-data.js` 新增
  - `legendZones.ZONES: Array<{ id, region, zone, boss?, forms?, hp, power, burst?, weather?, level, when?, moon?, noElite?, wb?, mega?, cond? }>`
  - `legendZones.ELITE: { TIERS, REWARDS, HURT, RESIST, BASE, HP, POWER, LEGENDS, ADJ, CHROMA }`
  - `legendZone: { RAGE, BURST, COUNTER, HP, POWER }`

- [ ] **Step 1: Write the failing data-shape test**

```js
test("battle-data：区域传说与精英阶常量完整", () => {
  const zones = data.legendZones?.ZONES || [];
  const hooh = zones.find((zone) => zone.id === 250);
  assert.ok(hooh, "应包含凤王区域");
  assert.equal(hooh.region, "johto");
  assert.equal(data.legendZones.ELITE.LEGENDS, 1);
  assert.deepEqual(data.legendZones.ELITE.TIERS, [1, 2, 3, 4, 5]);
  assert.equal(data.legendZones.ELITE.HURT[5], 60);
  assert.equal(data.legendZones.ELITE.ADJ[250].length, 5);
  assert.equal(data.legendZone.RAGE, 8);
  assert.ok(zones.some((zone) => zone.id === 382 && zone.region === "hoenn"));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: FAIL，`data.legendZones` 为 `undefined`。

- [ ] **Step 3: Extend `dev/extract-battle-data.cjs`**

复用现有字面量提取方式，从客户端追加：

- `a.LegendZones={ZONES:y,...ELITE_ADJ:at,...}` 前找到 `y`、`at`、`$a` 三个纯数据字面量。
- `a.CONFIG.ELITE` 和 `a.CONFIG.LEGEND_ZONE`。
- 周形态所需的 `forms`、`weekKey` 数据若已在 `FORMS` 中则复用，不重复生成。

只求值从已知锚点截出的表达式，不执行客户端模块。生成文件继续记录输入 sha256。

- [ ] **Step 4: Regenerate and run the test**

Run: `node --expose-internals dev/extract-battle-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > battle-data.js.tmp && mv battle-data.js.tmp battle-data.js`
Then: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: PASS。

- [ ] **Step 5: Verify the pinned fixture still passes**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js tests/recommend.test.js`
Expected: PASS，现有糖果/首领数据不回归。

---

### Task 2: 目标、阶数、当前队伍与资格归一化

**Files:**
- Create: `legend-model.js`
- Create: `tests/legend-model.test.js`
- Modify: `manifest.json`（在 `battle-model.js` 后加载）
- Modify: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `battle-data.js`、`battle-model.js`。
- Produces: `create({ data, battle })` 返回：
  - `stateOf(save, zone): "done"|"locked"|"sealed"|"open"`
  - `targets(save, asOf): Array<Target>`
  - `currentTeam(save, zone): { team: Mon[], source: "zone"|"adventure"|"none", warnings: string[] }`
  - `eligible(save, zone): Mon[]`
  - `gemOf(zone): { type: string, rarity: 3|4 } | null`
  - `signature(save, zone?, tier?, order?, seeds?): string`

`Target = { zone, boss, name, region, maxCleared, nextTier, complete, gem, open, reason }`

- [ ] **Step 1: Write the failing target/team test**

```js
test("legend targets：只列已完成、只到下一阶、时间关闭仍保留", () => {
  const save = {
    mons: [{ uid: "a", id: 250, level: 100 }, { uid: "b", id: 6, level: 100 }],
    team: ["a", "b"],
    eventTeams: {},
    dex: { 250: {} },
    elite: { 250: { t: 1 } },
    adv: { badges: ["Maître Johto"], chapter: 29, unlocked: 29 },
    under: { best: 100 },
  };
  const rows = model.targets(save, Date.now());
  const hooh = rows.find((row) => row.zone === 250);
  assert.equal(hooh.nextTier, 2);
  assert.equal(hooh.complete, false);
  assert.equal(rows.some((row) => row.zone === 250 && row.nextTier > 2), false);
  assert.ok(rows.every((row) => row.zone !== 243), "游走神兽不应出现");
});

test("legend currentTeam：登记为空回退冒险，登记存在则归一化并报告变化", () => {
  const save = {
    mons: [
      { uid: "a", id: 250, level: 100 },
      { uid: "b", id: 6, level: 100 },
      { uid: "c", id: 6, level: 100 },
      { uid: "d", id: 150, level: 100 },
    ],
    team: ["a", "b"],
    eventTeams: { "zone:250": ["a", "b", "c", "d"] },
  };
  const current = model.currentTeam(save, 250);
  assert.equal(current.source, "zone");
  assert.equal(current.team.length, 3);
  assert.ok(current.warnings.some((text) => /重复|传说/.test(text)));
});

test("legend targets：maxCleared >= 5 显示全通，不生成 VI", () => {
  const save = {
    mons: [{ uid: "a", id: 250, level: 100 }],
    team: ["a"], eventTeams: {}, dex: { 250: {} },
    elite: { 250: { t: 6 } }, adv: {}, under: { best: 100 },
  };
  const hooh = model.targets(save, Date.now()).find((row) => row.zone === 250);
  assert.equal(hooh.nextTier, 5);
  assert.equal(hooh.complete, true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-model.test.js`
Expected: FAIL，`model.targets is not a function`。

- [ ] **Step 3: Implement `legend-model.js`**

- 移植客户端 `LegendZones.state` 的纯存档判定；只把 `"done"` 作为已完成。
- 排除 `wb`、`noElite`、`mega`、`roam`。
- `maxCleared` 取 `save.elite[zone].r?.t ?? save.elite[zone].t ?? 0`，并 `Math.min(raw, 5)`。
- 精英周形态按 `LegendZones.eliteFoe` 使用评估时刻的 UTC 周轮换。形态数据缺失时返回 `boss=null`、`reason="form-pending"`。
- 当前队伍按客户端 `zoneTeam`/`eliteTeam` 规则归一化：剔除不可用、按物种/形态去重、最多 1 只传说；变化写入 `warnings`。
- `open` 只影响显示标签，不影响 `targets` 是否返回。

- [ ] **Step 4: Run tests and wiring**

Run: `TZ=Asia/Shanghai node --test tests/legend-model.test.js tests/wiring.test.js`
Expected: PASS；`manifest.json` 的 `legend-model.js` 位于 `battle-model.js` 之后、`content.js` 之前。

---

### Task 3: 候选队伍生成

**Files:**
- Modify: `legend-model.js`
- Modify: `tests/legend-model.test.js`

**Interfaces:**
- Produces: `candidates(save, zone, tier, count): Array<{ team: Mon[], order: string[] }>`

- [ ] **Step 1: Write the failing candidate test**

```js
test("legend candidates：数量、去重、传说限制和属性偏好", () => {
  const save = {
    mons: [
      { uid: "water", id: 382, level: 100, rank: 5 },
      { uid: "grass", id: 3, level: 100, rank: 5 },
      { uid: "fire", id: 6, level: 100, rank: 5 },
      { uid: "electric", id: 135, level: 100, rank: 5 },
      { uid: "rock", id: 377, level: 100, rank: 5 },
      { uid: "ice", id: 144, level: 100, rank: 5 },
      { uid: "dragon", id: 149, level: 100, rank: 5 },
    ],
    team: [], eventTeams: {}, dex: { 250: {} }, elite: { 250: { t: 1 } },
    adv: {}, under: { best: 100 },
  };
  const teams = model.candidates(save, 250, 2, 3);
  assert.equal(teams.length, 3);
  assert.ok(teams.every((row) => row.team.length <= 6 && row.order.length === row.team.length));
  assert.ok(teams.every((row) => row.team.filter((mon) => mon.legendary).length <= 1));
  assert.ok(teams.every((row) => new Set(row.order).size === row.order.length));
});

test("legend candidates：不足 6 只时返回部分队伍", () => {
  const thin = { ...save, mons: save.mons.slice(0, 4) };
  const teams = model.candidates(thin, 250, 2, 3);
  assert.ok(teams.length >= 1);
  assert.ok(teams[0].team.length <= 4);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-model.test.js`
Expected: FAIL，`model.candidates is not a function`。

- [ ] **Step 3: Implement candidate generation**

- 对每只 `eligible` 个体用 `battle.statsOf`、`battle.maxHp`、`battle.bestMoveAgainst`、`battle.typeMultiplier` 算对 Boss 的输出/承伤/速度分。
- 贪心选最多 6 只，最多 1 只传说，按物种/形态去重；再做有限替换，生成 `count + 2` 队候选。
- 去重后截取 `count` 队；不足 6 只时按实际数量返回，不重复个体。
- 同一输入必须稳定排序。

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-model.test.js`
Expected: PASS。

---

### Task 4: 本地模拟器跑真实 6v1

**Files:**
- Create: `underground-predictor/legend-sim.mjs`
- Modify: `underground-predictor/engine.mjs`
- Modify: `underground-predictor/worker.mjs`
- Create: `tests/legend-sim.test.js`

**Interfaces:**
- Consumes: `loadEngine()` 返回 `{ game }`，其中 `game.Adventure`、`game.LegendZones`、`game.Game` 可用。
- Produces:
  - `simulateLegend(engine, request): Promise<{ results: Array<{ team, order, seeds, wins, worstHp, avgHp, runs: Array<{ win, hp, turns }> }> }>`
  - `request = { save, zone, tier, teams: [{ order, team }], seeds, asOf }`
  - `worker.mjs` 支持 `payload.mode === "legend"`，输出 `{ ok: true, result }`。

- [ ] **Step 1: Write the failing integration test**

```js
const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");
test("legend-sim：能进入区域精英战并返回胜负", { skip: !fs.existsSync(bundle) }, async () => {
  const source = fs.readFileSync(bundle, "utf8");
  const engine = loadEngine(source, { save, asOf, build: null });
  const result = await simulateLegend(engine, {
    save, zone: 250, tier: 1, seeds: 2, asOf,
    teams: [{ order: ["a", "b", "c", "d", "e", "f"], team: sixLevel100Mons }],
  });
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].runs.length, 2);
  assert.ok(result.results[0].wins >= 0 && result.results[0].wins <= 2);
  assert.ok(result.results[0].worstHp >= 0 && result.results[0].worstHp <= 1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-sim.test.js`
Expected: FAIL，`legend-sim.mjs` 不存在或 `game.LegendZones` 为 `undefined`。

- [ ] **Step 3: Extend `engine.mjs`**

- 为 `request.mode === "legend"` 选择包含 `a.LegendZones` 的结束锚点（例如 `a.Roaming=function`），不要只切到 `a.Events`。
- 保持现有地下通道切片不变。
- 断言 `game.Game.sandbox`、`game.Adventure.startZone`、`game.Adventure.step`、`game.Game.setDice`、`game.Game.awayDice`、`game.LegendZones.get` 都存在；缺一即抛出明确错误。

- [ ] **Step 4: Implement `legend-sim.mjs`**

- 对每个种子：`Game.sandbox(save, () => { ... })`。
- 在沙箱内把 `elite[zone].t` 设为 `tier - 1`，补足区域完成/地下通道条件，只绕过时间门槛。
- 设置 `Game.S.team = order`，`Game.setDice(Game.awayDice("legend|" + zone + "|" + tier + "|" + order.join() + "|" + seed))`。
- 调用 `Adventure.startZone(zone, tier)`；循环 `Adventure.step()` 直到 `victory`/`defeat`，设安全上限（20000 步）。
- 记录每个种子的胜负、队伍剩余 HP 比例、回合数；结束后 `Game.setDice(null)`。
- 不写真实存档；`Game.stopSaving()`。

- [ ] **Step 5: Branch `worker.mjs` and run the integration test**

在 `worker.mjs` 读取 payload 后，若 `payload.mode === "legend"`，直接调 `simulateLegend`；否则走现有地下通道求解。

Run: `TZ=Asia/Shanghai node --test tests/legend-sim.test.js`
Expected: PASS（有 `dev/local/pokecatch-app.js` 时）；没有本地脚本时 SKIP。

---

### Task 5: 控制器、缓存与 native 桥接

**Files:**
- Create: `legend-controller.js`
- Create: `tests/legend-controller.test.js`
- Modify: `background.js`
- Modify: `content.js`
- Modify: `manifest.json`

**Interfaces:**
- Produces: `create({ computeScan, computeZone, signature, now })` 返回：
  - `updateSave(save): Snapshot`
  - `scan(): Promise<Snapshot>`
  - `evaluate(zone, tier): Promise<Snapshot>`
  - `recommend(zone, tier): Promise<Snapshot>`
  - `setSeeds(n)`, `setCandidates(n)`, `cancel()`, `snapshot()`
  - `Snapshot = { status, targets, results, progress, at, stale, error, settings }`

- [ ] **Step 1: Write the failing controller test**

```js
test("legend-controller：扫描合并结果、缓存失效、刷新隔离", async () => {
  const calls = [];
  const controller = create({
    signature: (save) => save.adv.chapter + ":" + save.elite?.[250]?.t,
    computeScan: async (save, settings, onProgress) => {
      calls.push("scan");
      onProgress?.({ done: 1, total: 2 });
      return { 250: { current: null, teams: [] } };
    },
    computeZone: async () => { calls.push("zone"); return {}; },
    now: () => 1,
  });
  controller.updateSave({ adv: { chapter: 1 }, elite: { 250: { t: 1 } } });
  await controller.scan();
  assert.deepEqual(calls, ["scan"]);
  assert.equal(controller.snapshot().results[250] !== undefined, true);
  controller.updateSave({ adv: { chapter: 2 }, elite: { 250: { t: 1 } } });
  assert.equal(controller.snapshot().stale, true);
  assert.equal(calls.includes("candy"), false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-controller.test.js`
Expected: FAIL，`legend-controller.js` 不存在。

- [ ] **Step 3: Implement `legend-controller.js`**

- 保存 `targets`、按 zone 的结果、`status`、`progress`、`settings`、`at`、`stale`。
- `updateSave` 重新算目标签名；签名变化标旧但不自动重算。
- `scan` 调一次 `computeScan`；进度回调合并到 `progress`。
- `evaluate`/`recommend` 只更新对应 zone；不触碰 `results` 其他区。
- `setSeeds`/`setCandidates`/`setRegion` 持久化到 `chrome.storage.local`（键 `legendSettings`），默认 10/1/全部地区，推荐队限制 1–6。

- [ ] **Step 4: Bridge legend requests**

- 复用 `background.js` 的 `underground:predict` 通道；请求体加 `mode: "legend"`。
- `predictWithProgress` 的进度阶段白名单加 `"legend"`，每完成一区/一队刷新一次。
- `content.js` 增加 `legendRunId`，在 `chrome.runtime.onMessage` 中只处理 `message.runId === legendRunId` 的进度。
- 传说刷新只调用 `legendController.scan()`；不得调用 `refreshRecommend()`、`refreshCurrent()` 或 `predictUnderground()`。

- [ ] **Step 5: Run controller and wiring tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-controller.test.js tests/wiring.test.js`
Expected: PASS；`legend-controller.js` 在 `content.js` 之前加载。

---

### Task 6: 传说标签 UI

**Files:**
- Modify: `components.js`
- Modify: `styles.js`
- Modify: `content.js`
- Create: `tests/legend-components.test.js`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- Produces: `components.legendPanel(model): string`
- `model = { tab:"legend", status, targets, results, progress, at, stale, error, settings, fillConfirm, fillStatus }`

- [ ] **Step 1: Write the failing render test**

```js
test("legend panel：标签、下一阶、折叠候选和设置", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", at: 1, stale: false,
    settings: { seeds: 10, candidates: 3 },
    progress: { done: 12, total: 12 },
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2, maxCleared: 1, complete: false, open: false, gem: { type: "fire", rarity: 3 } }],
    results: { 250: { current: null, teams: [{ order: ["a"], team: [{ uid: "a", id: 250, level: 100 }], wins: 10, seeds: 10, worstHp: 0.42 }] } },
  });
  assert.match(html, /data-rec-tab="legend"/);
  assert.match(html, /凤王/);
  assert.match(html, /阶 II|II/);
  assert.match(html, /10\/10/);
  assert.match(html, /模拟 10 次/);
  assert.match(html, /推荐 1 队/);
  assert.match(html, /<details/);
  assert.match(html, /未开放/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-components.test.js`
Expected: FAIL，`components.legendPanel is not a function`。

- [ ] **Step 3: Implement renderer**

- `components.legendPanel(model)` 返回完整的 `recommend-view`，包含 `糖果工厂 | 方块首领 | 地下通道 | 传说` 的共享 tab 栏；`components.recommendPanel` 在 `tab === "legend"` 时直接委托给它。
- 列表按地区分组；行内显示 Boss 名、下一阶、宝石、最佳结果、展开箭头；未开放行加标签。
- 展开后显示阶选择器、当前配队、最多 5 队候选（默认折叠）、填入按钮。
- 顶部设置：`全部地区 ▾`、`模拟 10 次 ▾`、`推荐 1 队 ▾`，值来自 `model.settings`。
- 计算中显示进度和取消；空/错误状态复用 `rec-state`。

- [ ] **Step 4: Add styles**

- 复用 `rec-*` 类；新增 `.legend-view`、`.legend-row`、`.legend-teams`、`.legend-gem` 等最小选择器。
- 不加动画/过渡；现有 wiring 测试会拒绝 `animation`/`transition`/`@keyframes`。

- [ ] **Step 5: Wire content.js and run tests**

- `recommendTab` 允许 `"legend"`；`renderRecommend` 分支调用 `legendController.snapshot()`。
- 点击 `[data-rec-tab="legend"]` 只切换视图并渲染缓存，不自动扫描。
- Run: `TZ=Asia/Shanghai node --test tests/legend-components.test.js tests/wiring.test.js`
Expected: PASS。

---

### Task 7: 填入区域队伍

**Files:**
- Modify: `legend-model.js`
- Modify: `content.js`
- Create: `tests/legend-fill.test.js`

**Interfaces:**
- Produces: `legendFillBlock(save, zone, tier, order): string | null`
- `content.js` 新增 `fillLegendTeam(zone, tier)`，复用 `runTeamFill("zone:" + zone, ...)`。
- V1 is add-only: never clear/remove existing zone members. Allow only when the current zone team is empty or its UID order is a prefix of the target; otherwise return a reason to clear/adjust in-game first.

- [ ] **Step 1: Write the failing fill-validation test**

```js
test("legend fill：只允许下一阶、只追加、非法成员拒绝", () => {
  const save = {
    mons: [
      { uid: "a", id: 250, level: 100 },
      { uid: "b", id: 6, level: 100 },
      { uid: "c", id: 150, level: 100 },
      { uid: "d", id: 3, level: 100 },
    ],
    team: [], eventTeams: {}, dex: { 250: {} }, elite: { 250: { t: 1 } }, adv: {}, under: { best: 100 },
  };
  assert.equal(model.legendFillBlock(save, 250, 2, ["a", "b"]), null);
  save.eventTeams["zone:250"] = ["a"];
  assert.equal(model.legendFillBlock(save, 250, 2, ["a", "b"]), null);
  save.eventTeams["zone:250"] = ["b"];
  assert.match(model.legendFillBlock(save, 250, 2, ["a", "b"]), /前缀|顺序/);
  save.eventTeams["zone:250"] = ["a", "b", "d"];
  assert.match(model.legendFillBlock(save, 250, 2, ["a", "b"]), /额外|清空/);
  assert.match(model.legendFillBlock(save, 250, 3, ["a", "b"]), /下一阶/);
  assert.match(model.legendFillBlock(save, 250, 2, ["a", "b", "c"]), /传说/);
  assert.match(model.legendFillBlock(save, 250, 2, ["missing"]), /不可用/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-fill.test.js`
Expected: FAIL，`model.legendFillBlock is not a function`。

- [ ] **Step 3: Implement validation and fill**

- `legendFillBlock` 检查：zone 已完成、`tier === nextTier`、所有 UID 在 PC、最多 1 只传说、顺序不重复；当前区域队伍为空或是目标前缀，否则要求先在游戏里清空/调整。
- `openTeamPicker` 新增 `zone:<id>` 分支：打开冒险地图，找到该区域的 `.mp-row[data-zone]`，进入详情，点击 `[data-lz-team="<id>"]`；精英页优先带 `data-lz-tier` 的按钮。
- `readNativeFillTeam("zone:<id>")` 读 `save.eventTeams["zone:<id>"]`。
- `runTeamFill` 的容量为 6，允许少于 6；只追加缺失成员，不清空原队；填入后核对 UID 顺序；失败只报告可能已保存的追加，不删除原成员。
- 只对 `nextTier` 显示填入；已通关阶只复算。

- [ ] **Step 4: Run fill tests and full suite**

Run: `TZ=Asia/Shanghai node --test tests/legend-fill.test.js tests/team-fill.test.js`
Expected: PASS。

---

### Task 8: 批量扫描与性能

**Files:**
- Modify: `underground-predictor/worker.mjs`
- Modify: `underground-predictor/legend-sim.mjs`
- Modify: `content.js`
- Create: `tests/legend-batch.test.js`

**Interfaces:**
- Produces: `simulateLegendBatch(engine, { save, asOf, zones, seeds }): { results: Record<zone, TeamResult[]> }`
- `worker.mjs` 在 `mode:"legend"` 且 payload 含 `zones` 数组时，加载一次引擎，按区/队循环并流式报告进度。
- `content.js` 的 `computeScan` 发一个批量请求，而不是每区一个 native 请求；单区 evaluate/recommend 仍可复用同一入口（`zones` 长度为 1）。

- [ ] **Step 1: Write the failing batch test**

```js
test("legend batch：一次加载跑多个区域并逐区返回", async () => {
  let loads = 0;
  const batch = await simulateLegendBatch({
    load: async () => { loads += 1; return { run: async (zone) => ({ zone, wins: 1 }) }; },
  }, {
    save, asOf, seeds: 10,
    zones: [{ zone: 250, tier: 2, teams: [] }, { zone: 382, tier: 1, teams: [] }],
  });
  assert.deepEqual(Object.keys(batch.results).sort(), ["250", "382"]);
  assert.equal(loads, 1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-batch.test.js`
Expected: FAIL，`simulateLegendBatch` 不存在。

- [ ] **Step 3: Implement batch simulation**

- 在 `legend-sim.mjs` 中按 `zones` 顺序循环，复用同一个 engine；每队完成后通过 `onProgress` 报告 `{ zone, teamIndex, teamTotal, done, total }`。
- `worker.mjs` 读取 `zones`，只加载一次 bundle，调用批量入口；单区请求仍走同一批次逻辑。
- `content.js` 的 `computeScan` 组装所有 `targets` 的 `{ zone, tier, teams }`，发一个 `mode:"legend"` 请求；`evaluate/recommend` 发长度为 1 的批次。
- 保持 `legendRunId` 隔离、取消和进度合并；如果批量请求失败，显示明确错误，不回退到逐区风暴。

- [ ] **Step 4: Measure and verify**

Run: `TZ=Asia/Shanghai node --test tests/legend-batch.test.js`
Expected: PASS。

Manual check: 扫描 10 个区域 × 1 队 × 10 种子，只出现一次 native 冷启动；记录总耗时到 `docs/superpowers/legend-performance.md`（只记本地测量，不提交真实存档）。

---

### Task 9: 版本、文档与全量验证

**Files:**
- Modify: `manifest.json`
- Modify: `README.md`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- Consumes: 前 8 个任务的成品。
- Produces: 可安装的 `0.32.0` 扩展与更新后的文档。

- [ ] **Step 1: Update version and README**

- `manifest.json` 版本 `0.32.0`。
- README 当前版本改为 `` `0.32.0` ``；在「队伍」段落加入「传说」标签的行为、10 种子/1 队默认、地区选择、已捕获区域、下一阶、填入区域队伍、macOS 本地模拟器。
- `tests/wiring.test.js` 增加传说文件加载顺序和 `recommendTab === "legend"` 的断言。

- [ ] **Step 2: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: PASS，现有蛋镜/图鉴/任务/游走/巡猎/队伍/地下通道测试不回归。

- [ ] **Step 3: Manual acceptance**

- 用匹配的 `dev/local/pokecatch-app.js` 和合成存档：凤王 `maxCleared=1` 只出现阶 II。
- 时间关闭的已完成 Boss 仍显示并标「未开放」；点刷新只跑传说。
- 10 种子、1 队默认；改成 20 种子/5 队或单地区后刷新生效并持久化。
- 候选队伍默认折叠；展开显示顺序、`10/10`、最差血量。
- 填入保留 `eventTeams["zone:<id>"]` 原前缀，按顺序追加；全程零移除、零挑战。部分追加后失败时，提示已追加的成员可能已保存，请检查区域登记队伍。
- 后续工作包括扩充候选阵容、按通关状态筛选和显示下次开放时间。

- [ ] **Step 4: Final check**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: PASS。不要执行 `git commit` / `git push`。

## Post-plan change (2026-12-11)

- 游戏客户端已从 `v0.6.22` 更新到 `v0.6.221`；生成数据、固定哈希和 README 已同步。
- 批量扫描现在由本地模拟器调用客户端 Optimiser 生成推荐队伍（默认 1 队，可配 1–6 队），每队只跑 1 种顺序；扩展的启发式候选不再进入批量扫描，当前队只在单区评估时计算。扫描范围可选全部地区或单个地区。
- 新增仓库内 skill：`.agents/skills/update-pokecatch-client`。扩展版本升级前先运行它的检查脚本。
- 真实存档实测：36 个区域 / 3 队 / 108 队 / 1,080 场 / 约 70 秒（默认 1 队会更快）。
