# 传说／四天王种子级并行模拟 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把传说和四天王的模拟调度从「区域」细化到「区域/地区 × 队伍 × 种子」，所有请求（含单区）最多使用 6 个工作线程并行。

**Architecture:** 保留现有 6-worker 上限，先在 worker 中准备各区/地区的候选队伍，再把每个队伍的种子拆成独立任务放入共享队列；worker 复用已加载引擎，主线程按原始种子顺序汇总结果并维持现有进度、缓存和错误语义。

**Tech Stack:** Node.js 22+ ESM/CJS 混合、`node:worker_threads`、Node 内置 `node:test`、macOS `sandbox-exec` 隔离原生进程。

**Spec:** `docs/superpowers/specs/2026-12-17-legend-seed-parallel-design.md`

## Global Constraints

- 最多 6 个工作线程；不提高上限，不改变 `predict.mjs` 的 macOS 隔离、120 秒无进度超时和压缩/分片返回逻辑。
- 不改战斗规则、种子派生、排序公式、`seeds` 语义、缓存键和缓存文件格式。
- 单区请求（`zones`/`regions` 数组长度为 1）也必须走任务池，并可使用多个 worker。
- 旧式扁平请求（`zone`/`region` 字段）保留单进程兼容路径。
- 每个「区域/地区 × 队伍 × 种子」任务只能执行一次；任何 worker 失败都要终止整个池且不返回部分结果。
- 已有逐局缓存必须继续复用；`cache` 统计字段保持 `candidatesReused`、`candidatesComputed`、`battlesReused`、`battlesSimulated`。
- 缓存写入成批发送且每批不超过 60 条；完成或失败前必须 flush。
- 验收命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。
- 本次为性能功能改动，版本从 `0.47.3` 升到 `0.48.0`（`manifest.json` 与 `README.md` 同步）；客户端预检已确认 live 为 `v0.6.252` 且与本地一致、changelog 为空。
- 工作区已有其它未提交改动；只修改本计划列出的文件，不提交、不创建分支。

## Review Focus

- **空队伍条目**：某些区域/地区没有可用队伍时，应返回空数组、不生成任务或进度，`total` 只统计实际队伍。
- **少任务边界**：只有 1 个种子或 1 个任务时不能无谓启动 6 个 worker，也不能挂起。
- **乱序种子完成**：种子任务可能乱序返回，`runs` 必须按 seedIndex 复原，`done` 连续且不重复。
- **缓存批次上限**：`persist` 单批超过 60 条会被 `trial-store` 忽略；必须分批 flush 且结束时强制 flush。
- **四天王全通关**：没有任何失败局时 `mostCommonFurthest` 必须回退到 `memberCount`，跨 worker 后不能丢失。

---

### Task 1: 抽出可复用的准备、单种子模拟和汇总函数

**Files:**
- Modify: `underground-predictor/legend-sim.mjs`
- Modify: `underground-predictor/league-sim.mjs`
- Test: `tests/legend-sim.test.js`, `tests/league-sim.test.js`

**Interfaces:**
- Consumes: 现有 `rankedCandidates`、`rankedRuns`、`rankedBattleContext`、`validateLegendZone` 逻辑。
- Produces:
  - `legend-sim.mjs`:
    - `validateLegendRequest(request)`：校验 `save`、`asOf`、`seeds`、`zones`，错误文案与现有 `simulateLegendBatch` 一致。
    - `legendBattleEntry(loaded, { zone, tier })` → `{ zone, tier, entry, opponent }`；不生成队伍。
    - `prepareLegendEntry(loaded, request, zoneSpec)` → `{ zone, tier, teams, entry, opponent }`；`teams` 为 `[{ team, order, source? }]`。
    - `simulateLegendRuns(loaded, entry, order, indices, context)` → 按 `indices` 顺序返回单局结果数组；内部复用 `rankedRuns` 和原 seed key 格式。
    - `legendTeamResult(teamSpec, runs, seeds)` → 现有传说队伍结果对象（含 `runs` 顺序、`wins`、`worstHp`、`avgHp`，`source` 为空时不写字段）。
  - `league-sim.mjs`:
    - `validateLeagueRequest(request)`：校验 `save`、`asOf`、`seeds`、`regions`，错误文案与现有 `simulateLeagueBatch` 一致。
    - `leagueBattleEntry(loaded, { region, tier })` → `{ region, tier, entry, opponent, memberCount }`；不生成队伍。
    - `prepareLeagueEntry(loaded, request, group)` → `{ region, tier, teams, entry, opponent, memberCount }`。
    - `simulateLeagueRuns(loaded, entry, order, indices, context)` → 按 `indices` 顺序返回单局结果数组；内部复用 `rankedRuns` 和原 seed key 格式。
    - `leagueTeamResult(entry, teamSpec, runs, seeds)` → 现有四天王队伍结果对象；`mostCommonFurthest` 无失败局时取 `entry.memberCount`，`source` 默认 `"league"`。
    - `sortLeagueResults(results)` → 现有四天王排序（`clears`、`worstHp`、`avgHp` 降序，`turns` 升序）。
  - `simulateLegendBatch`、`simulateLegend`、`simulateLeagueBatch`、`simulateLeague` 导出与单线程行为不变。

- [ ] **Step 1: 写失败测试（传说）**

在 `tests/legend-sim.test.js` 新增测试，导入 `prepareLegendEntry`、`simulateLegendRuns`、`legendTeamResult`、`validateLegendRequest`，并在有本地 bundle 时用 `makeRequest(250, [464, 369, 526, 248, 409, 377])` 验证：

```js
const entry = prepareLegendEntry(loaded, request, { zone: 250, tier: 1, teams: request.teams });
const runs = simulateLegendRuns(loaded, entry, entry.teams[0].order, [0, 1], null);
assert.deepEqual(legendTeamResult(entry.teams[0], runs, 2), (await simulateLegend(loaded, request)).results[0]);
assert.doesNotThrow(() => validateLegendRequest(request));
assert.throws(() => validateLegendRequest({ ...request, seeds: 0 }), /seeds/);
```

另加不依赖 bundle 的 `legendTeamResult` 汇总断言（不同 `win`/`hp` 的 3 局生成 `wins=1`、`worstHp`、`avgHp`，并保留 `runs` 顺序）。

- [ ] **Step 2: 写失败测试（四天王）**

在 `tests/league-sim.test.js` 新增测试，验证：

```js
const entry = { memberCount: 5 };
const row = leagueTeamResult(entry, { team: [], order: ["a"], source: "client" }, allClearedRuns, 2);
assert.equal(row.mostCommonFurthest, 5);
assert.equal(row.source, "client");
assert.deepEqual(sortLeagueResults([slow, healthy, failed]), [healthy, slow, failed]);
```

并在有 bundle 时用 `makeLeagueRequest` 对比 `prepareLeagueEntry` + `simulateLeagueRuns` + `leagueTeamResult` 与 `simulateLeague` 的单队结果。

- [ ] **Step 3: 运行测试确认 RED**

Run: `TZ=Asia/Shanghai node --test tests/legend-sim.test.js tests/league-sim.test.js`
Expected: 新测试因缺少 `prepareLegendEntry` / `simulateLegendRuns` / `leagueTeamResult` 等导出而失败。

- [ ] **Step 4: 实现 legend helpers 并重构 `simulateLegendBatch`**

在 `underground-predictor/legend-sim.mjs` 提取上述函数；`legendBattleEntry` 负责现有 boss/opponent/rank 计算，`prepareLegendEntry` 只额外处理候选生成；`simulateLegendBatch` 使用 `validateLegendRequest`、`loaded.assertSnapshot`、`zones.map(prepareLegendEntry)` 和新的 helpers，保持 `onProgress` 字段与顺序不变。`simulateLegendRuns` 对每个索引调用 `rankedRuns` 的单种子形式，保持原 seed key `legend|${zone}|${tier}|${order.join()}|${index}`。

- [ ] **Step 5: 实现 league helpers 并重构 `simulateLeagueBatch`**

在 `underground-predictor/league-sim.mjs` 提取上述函数；`memberCount` 优先取 `loaded.game.LegendZones?.leagueMembers?.(region)?.length ?? entry.members.length`；`leagueTeamResult` 保留失败众数和排序所需所有字段；`simulateLeagueBatch` 单线程行为保持一致。

- [ ] **Step 6: 运行测试确认 GREEN**

Run: `TZ=Asia/Shanghai node --test tests/legend-sim.test.js tests/league-sim.test.js`
Expected: 新旧测试全部通过。

---

### Task 2: 重写 `legend-pool.mjs` 为两阶段种子任务池

**Files:**
- Modify: `underground-predictor/legend-pool.mjs`
- Test: `tests/legend-pool.test.js`（新建）

**Interfaces:**
- Consumes: Task 1 的全部 helpers；`createWorkerGroup`、`createTeamCache`、`rankedBattleContext`。
- Produces:
  - `simulateLegendPool({ bundle, request, size = 6, onProgress, cacheEntries, persist, createGroup = createWorkerGroup })` → `{ results, cache? }`；`createGroup` 仅用于测试注入。
  - worker 线程协议：
    - 主线程 → worker：`{ type: "plan", id, entry }`，`{ type: "simulate", id, task: { zone | region, tier, order, seedIndex } }`。
    - worker → 主线程：`{ type: "plan", id, plan, cache? }`（传说 plan=`{ zone, tier, teams }`，四天王 plan=`{ region, tier, teams, memberCount }`），`{ type: "simulate", id, run, cache? }`，以及原有 `{ type: "candidates" | "battles", runs }`、`{ type: "error", error }`。
  - worker 基础请求只含 `{ mode, save, asOf, build, timeZone, generate, candidates }`；worker 启动时加载一次引擎、校验快照、按需创建 `teamCache` 并计算一次 `rankedBattleContext`。

- [ ] **Step 1: 写任务池假 worker 测试**

新建 `tests/legend-pool.test.js`，实现一个 `createFakeGroup` 辅助函数，记录 `start(count)`、活动槽位数和收到的消息，并在 `postMessage` 后通过 `setImmediate` 返回响应。测试：

1. **单区多种子并行**：`mode:"legend"`、1 个 zone、1 队、6 个种子、`size:6`；断言启动到 6 个槽位、同一时刻有 6 个 `simulate` 任务在途、结果 `runs` 按 seedIndex `[0..5]` 排序、`wins`/`worstHp`/`avgHp` 正确、进度事件 `teamIndex=0`、`teamTotal=1`、`done=1`、`total=1`。
2. **乱序完成**：假 worker 让 seed 1 在 seed 0 之前返回；断言 `runs[0]`、`runs[1]` 仍对应原 seedIndex，且 `done` 连续无重复。
3. **多条目与空队伍**：两个 legend zone（一个空队、一个 1 队）加一个 league region；断言空队结果为 `[]` 且不产生进度，`total` 只统计实际队伍；四天王最终结果按 `sortLeagueResults` 排序。
4. **任务边界**：1 个种子时只启动 1 个模拟 worker；`seeds` 为 0 等无效请求按 Task 1 校验报错。
5. **缓存统计与分批 persist**：假 worker 在响应中带累计 `cache` 统计并发送候选/战斗缓存消息；断言最终 `cache` 为各槽位求和，`persist` 每批不超过 60 条，并在 resolve 前 flush 完剩余条目。
6. **失败清理**：一个槽位返回 `error`；断言 Promise 拒绝、所有槽位都被 terminate、其它在途任务不再派发。

- [ ] **Step 2: 运行测试确认 RED**

Run: `TZ=Asia/Shanghai node --test tests/legend-pool.test.js`
Expected: 失败；旧 `simulateLegendPool` 不支持 `createGroup`，且单区/种子级任务协议尚不存在。

- [ ] **Step 3: 实现 worker 线程分支**

在 `legend-pool.mjs` 的 `!isMainThread` 分支中：

- 读取 `workerData`，设置 `TZ`，`loadEngine` 一次；对 `legend`/`league` 调用 `assertSnapshot(request)`；有 `cacheEntries` 时创建 `teamCache` 并复用现有缓存消息 `parentPort.postMessage({ type, runs })`。
- 计算一次 `context = teamCache ? rankedBattleContext(engine.game, request) : null`。
- `plan` 消息分别调用 `prepareLegendEntry` / `prepareLeagueEntry`，返回 `plan` 与 `cache: teamCache?.stats`。
- `simulate` 消息：传说用 `legendBattleEntry(engine, { zone, tier })` + `simulateLegendRuns(engine, battle, order, [seedIndex], context)`；四天王用 `leagueBattleEntry` + `simulateLeagueRuns`；返回 `{ type: "simulate", id, run, cache }`。
- 任何异常都转为 `{ type: "error", error }`，不抛未处理异常。

- [ ] **Step 4: 实现主线程调度和汇总**

在 `simulateLegendPool` 中：

- 先用 `validateLegendRequest` / `validateLeagueRequest` 校验请求（把 `zones`/`regions` 传全）；空数组返回 `{ results: {} }`。
- 创建 worker group；先以 `Math.min(size, Math.max(1, entries.length))` 启动准备阶段 worker，用 FIFO 队列和每槽位单任务派发 `plan` 任务；任一槽位完成后派发下一个，错误/退出调用 `fail` 关闭全部 worker。
- 准备阶段收齐后构建每个条目的队伍列表和总队伍数 `total`；空队伍条目直接写入 `results[key] = []`。为每支队每个 seedIndex 生成 `{ teamId, seedIndex }` 任务（每个任务 1 个种子），若任务数更多则把 worker 数增量启动到 `Math.min(size, tasks.length)`。
- 收到 `simulate` 结果后放入该队 `runs[seedIndex]`；该队全部种子到齐后，用 `legendTeamResult` / `leagueTeamResult` 生成结果、写入 `results[key][teamIndex]`，发送进度：传说 `{ stage:"legend", zone, tier, teamIndex, teamTotal, done: ++done, total, result }`，四天王 `{ stage:"league", region, tier, teamIndex, teamTotal, done: ++done, total, result }`；四天王条目全部队伍到齐后对 `results[key]` 调用 `sortLeagueResults`。
- 每个槽位保存最近响应的累计 `cache` 统计；结束时按 worker 求和到 `cache`（仅当 `cacheEntries` 存在时返回）。
- `candidates`/`battles` 缓存消息进入 `pending` 缓冲，达到 60 条立即按最多 60 条一批调用 `persist(type, batch)`；结束时 flush 全部剩余条目。`fail` 时先 flush 再关闭 worker 并 reject。

- [ ] **Step 5: 运行测试确认 GREEN**

Run: `TZ=Asia/Shanghai node --test tests/legend-pool.test.js`
Expected: 全部通过。

- [ ] **Step 6: 加真实客户端单区集成测试**

在 `tests/legend-pool.test.js`（或 `tests/legend-batch.test.js`）新增测试，依赖存在的 bundle（否则 skip）：调用 `simulateLegendPool` 处理单区 1 队 2 种子的请求，与 `simulateLegendBatch` 结果深度相等，并验证返回的 `runs` 长度为 2。

Run: `TZ=Asia/Shanghai node --test tests/legend-pool.test.js`
Expected: 通过（无 bundle 时该用例 skip，其余通过）。

---

### Task 3: 单区走任务池、进度断言与文档/版本

**Files:**
- Modify: `underground-predictor/worker.mjs`
- Modify: `tests/league-sim.test.js`
- Modify: `tests/legend-batch.test.js`（如需要补充单区数组回归测试）
- Modify: `README.md`
- Modify: `manifest.json`

**Interfaces:**
- Consumes: Task 2 的 `simulateLegendPool`。
- Produces: `mode === "legend" || mode === "league"` 且请求带 `zones`/`regions` 数组（含长度 1）时全部走任务池；旧扁平请求保持原路径。

- [ ] **Step 1: 写/调整失败测试**

- 在 `tests/legend-batch.test.js` 增加单区 `zones: [{ zone, tier, teams }]` 原生请求回归测试（用 `predict.mjs --native --bundle`，断言 `response.ok`、`response.result.results[zone]` 有结果、`runs` 按种子顺序），并在 `worker.mjs` 改动前记录当前行为无法证明任务池已接管；任务池单区并行由 Task 2 的假 worker 测试保证。
- 更新 `tests/league-sim.test.js` 两个原生并行进度测试为新的全局进度语义：`teamIndex`/`teamTotal` 保持按地区，`total` 为整个请求的队伍总数，`done` 是全局完成队伍数（按集合/排序断言，不依赖到达顺序）：
  - 2 地区 × 1 队：`total=2`，两个进度的 `done` 集合为 `{1,2}`。
  - 2 地区 × 每区 2 队：`total=4`，4 个进度的 `done` 集合为 `{1,2,3,4}`，按地区分组的 `teamIndex` 集合均为 `{0,1}`、`teamTotal=2`。

- [ ] **Step 2: 运行测试确认 RED**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`
Expected: 新断言在当前按 worker 分组进度的实现下失败（`total`/`done` 为局部值）。

- [ ] **Step 3: 更新 `worker.mjs` 路由**

把 `if (batch && entries.length > 1)` 改为 `if (batch && entries.length > 0)`，继续以 `size: 6` 调用 `simulateLegendPool`；保留非数组扁平请求的旧分支和 `emitLegendResult` 压缩/分片逻辑。

- [ ] **Step 4: 更新 README 与版本号**

- `README.md` 传说/四天王段落写明：单区和多区都按种子并行，最多 6 个工作线程。
- `manifest.json` 版本 `0.47.3` → `0.48.0`，同步更新 `README.md` 的“当前版本”一行，保持 `tests/wiring.test.js` 一致。

- [ ] **Step 5: 运行全量测试**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部通过（仅保留原有跳过项）。

---

## Self-Review

**Spec coverage**
- 目标（种子级并行、单区并行、最多 6 worker）：Task 2 任务池与 Task 3 路由覆盖。
- 非目标（不改战斗/种子/缓存键/UI/上限）：Task 1 复用现有公式与缓存键，Task 2 不改缓存格式，Task 3 只改路由/文档/版本。
- 两阶段执行与汇总进度：Task 2 Steps 3-4；四天王排序与 `memberCount`：Task 1 + Task 2。
- 缓存与错误：Task 2 Step 1 第 5/6 条与 Step 4。
- 测试与文档：Task 2 Step 6、Task 3 Step 1-5。

**Step scan**
- 每个测试 step 都给出了可失败的断言或具体行为；每个实现 step 给出了精确导出/消息字段/文件位置；没有 TBD 或“自行补充”。

**Type consistency**
- `prepareLegendEntry` / `prepareLeagueEntry` 的输出结构、worker `plan` 消息字段和主线程消费一致。
- `simulateLegendRuns` / `simulateLeagueRuns` 接收 `(loaded, entry, order, indices, context)`，worker 和直接 batch 共用。
- 进度字段与 `content.js` 消费字段 `teamIndex`/`teamTotal`/`zone`/`region`/`result` 一致；`done`/`total` 为全局队伍进度。

**Review Focus test coverage**
- 空队伍条目 → Task 2 Step 1 第 3 条。
- 少任务边界 → Task 2 Step 1 第 4 条。
- 乱序种子完成 → Task 2 Step 1 第 2 条。
- 缓存批次上限 → Task 2 Step 1 第 5 条。
- 四天王全通关 `mostCommonFurthest` → Task 1 Step 2。
