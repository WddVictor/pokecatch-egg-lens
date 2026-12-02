# 游走挂机 · 拟人保护滑条与捕捉预估 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把「次数/小时」输入换成「拟人保护」滑条；bot 从实测游戏循环估算该强度下的遭遇次数、平均捕获时间与风险提示。

**Architecture:** `roam-pacing.js` 增加保护强度到目标频率的映射、干净周期中位数、最近 60 分钟重开频率，并让 `decide` 按目标频率做反馈；`content.js` 采集重开周期、计算目标、生成预估模型并实时更新实际频率；`components.js`/`styles.js` 增加滑条、预估和风险提示。

**Tech Stack:** 原生 JavaScript、UMD、Chrome MV3 content script、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-02-roam-protection-slider-design.md`

## Global Constraints

- 不引入战斗时长输入；循环从实际运行中估算，标明是近似值。
- 不修改存档、不调用游戏内部 API、不新增服务器请求。
- 所有用户可见文本走 `esc`；无内联事件、内联样式或动画。
- 纯逻辑沿用 UMD，可被 `node --test` 直接 `require`。
- 测试命令：`node --test tests/*.test.js`；无第三方依赖。
- **不提交 commit，除非用户明确要求。** 每个任务结束时汇报测试结果。

## Review Focus

- **干净周期污染**：停顿、继续本章、页面隐藏、换章/前往期间不得采样；只采两次重开之间无其他动作的周期。
- **旧状态迁移**：已有 localStorage 没有 `recentRestarts` 时必须补 `[]`，不能丢人设、精力或当天状态。
- **捕获率来源**：预估必须用当前捕获率（4% / 5% / 6%），不能硬编码 4%。
- **频率窗口**：实际频率只统计最近 60 分钟，旧记录要清理，数组不能无限增长。
- **反馈起步**：会话开始时最近一小时没有记录，bot 会先偏快地跑一阵；必须收敛而不是持续满速或振荡。
- **运行中调整**：滑条、时间上限、重开上限、收工时间都可以运行中调整；目标选择仍锁定。时间/次数调小到已超过要立即停；收工时间变更按设计 §4.7 重算。

---

### Task 1: 频率/循环/保护的纯函数与状态

**Files:**
- Modify: `roam-pacing.js`
- Test: `tests/roam-pacing.test.js`

**Interfaces:**
- Produces:
  - `DEFAULT_CYCLE_MS = 90000`
  - `targetRate(protection: number, cycleMs: number) -> number`
  - `cycleEstimate(samples: number[]) -> number | null`
  - `recentRate(state: State, now: number) -> number`
  - `liveStopAt(now: number, startedAt: number, config: { enabled, time }) -> number | null`
  - `State.recentRestarts: number[]`
  - `load` 对旧状态补 `recentRestarts: []`。

- [ ] **Step 1: 写失败的测试**

```js
test("targetRate：保护强度映射休息占比与频率", () => {
  assert.equal(Math.round(pacing.targetRate(75, 90000)), 21);
  assert.equal(Math.round(pacing.targetRate(0, 90000)), 36);
  assert.equal(Math.round(pacing.targetRate(100, 90000)), 16);
  assert.equal(Math.round(pacing.targetRate(75, 0)), 21);
  assert.equal(pacing.DEFAULT_CYCLE_MS, 90000);
});

test("cycleEstimate：中位数、空与非法值", () => {
  assert.equal(pacing.cycleEstimate([]), null);
  assert.equal(pacing.cycleEstimate([90000]), 90000);
  assert.equal(pacing.cycleEstimate([80000, 100000, 90000]), 90000);
  assert.equal(pacing.cycleEstimate([-1, 0, "x", 60000]), 60000);
});

test("recentRate：只统计最近 60 分钟", () => {
  const state = pacing.createState(1, NOW);
  state.recentRestarts = [NOW - 1000, NOW - 59 * 60000, NOW - 61 * 60000, NOW + 1000];
  assert.equal(pacing.recentRate(state, NOW), 2);
});

test("load：旧状态没有 recentRestarts 时补空数组并保留人设", () => {
  const old = pacing.createState(9, NOW);
  delete old.recentRestarts;
  const store = memory(old);
  const loaded = pacing.load(store, NOW);
  assert.deepEqual(loaded.recentRestarts, []);
  assert.equal(loaded.seed, old.seed);
  assert.deepEqual(loaded.persona, old.persona);
});

test("liveStopAt：运行中改收工时间的规则", () => {
  const now = new Date(2026, 11, 2, 10, 0, 0).getTime();
  const started = new Date(2026, 11, 2, 9, 0, 0).getTime();
  const later = new Date(2026, 11, 2, 23, 30, 0).getTime();
  assert.equal(pacing.liveStopAt(now, started, { enabled: false, time: "23:30" }), null);
  assert.equal(pacing.liveStopAt(now, started, { enabled: true, time: "23:30" }), later);
  assert.equal(pacing.liveStopAt(now, started, { enabled: true, time: "09:30" }), now);
  assert.equal(
    pacing.liveStopAt(now, new Date(2026, 11, 2, 10, 0, 0).getTime(), { enabled: true, time: "09:30" }),
    null,
  );
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam-pacing.test.js`
Expected: FAIL，`targetRate/cycleEstimate/recentRate` 不存在，或旧状态迁移失败。

- [ ] **Step 3: 实现**

- `DEFAULT_CYCLE_MS = 90000`。
- `liveStopAt(now, startedAt, config)`：配置停用或时间无效 → `null`；今天的停止时刻晚于 `now` → 该时刻；已过且 `startedAt` 的时分早于停止时分 → `now`（下一轮询停）；否则 `null`（会话在收工时间之后开始，今天不收工）。
- `targetRate(protection, cycleMs)`：
  - `p = clamp(Number(protection) || 0, 0, 100)`；`cycle = Number.isFinite(+cycleMs) && +cycleMs > 0 ? +cycleMs : DEFAULT_CYCLE_MS`。
  - `restShare = clamp(0.1 + (p / 100) * 0.5, 0.1, 0.6)`。
  - 返回 `(1 - restShare) * 3600000 / cycle`。
- `cycleEstimate(samples)`：过滤有限正数，排序，取 `values[Math.floor(values.length / 2)]`；空数组返回 `null`。
- `recentRate(state, now)`：过滤 `recentRestarts` 中 `Number.isFinite`、`<= now`、`now - at < 3600000` 的个数。
- `createState` 增加 `recentRestarts: []`。
- `validState` 不要求 `recentRestarts`；新增 `normalizeState(value)`：合法状态下补 `recentRestarts`（数组则过滤有限数字并取最后 200 条，否则 `[]`）。`load` 用它。
- `beginSession` 复制并清理 `recentRestarts`：保留最近 60 分钟、最多 200 条。
- 导出 `DEFAULT_CYCLE_MS`、`targetRate`、`cycleEstimate`、`recentRate`、`liveStopAt`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/roam-pacing.test.js`
Expected: PASS。

- [ ] **Step 5: 汇报**

不要 commit。

---

### Task 2: 按目标频率反馈

**Files:**
- Modify: `roam-pacing.js`
- Test: `tests/roam-pacing.test.js`（追加）

**Interfaces:**
- Consumes: Task 1 的 `recentRate`、`State.recentRestarts`。
- Produces: `decide(state, ctx, now)`，`ctx` 新增 `targetPerHour: number`（0 或缺省 = 不反馈）。

- [ ] **Step 1: 写失败的测试**

```js
test("decide：实际频率高于目标时更愿意休息", () => {
  function pauses(busy) {
    let count = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = pacing.createState(seed, NOW);
      if (busy) {
        state.recentRestarts = Array.from({ length: 30 }, (_, i) => NOW - i * 60000);
      }
      const { action } = pacing.decide(
        state,
        { stopAtMs: null, remainingWild: 3, targetPerHour: 10 },
        NOW,
      );
      if (action.action === "pause") count += 1;
    }
    return count;
  }
  assert.ok(pauses(true) > pauses(false));
});

test("decide：记录重开时间并清理过期记录", () => {
  const state = pacing.createState(3, NOW);
  state.recentRestarts = [NOW - 61 * 60000];
  const result = pacing.decide(state, { stopAtMs: null, remainingWild: 3, targetPerHour: 60 }, NOW);
  assert.ok(result.state.recentRestarts.every((at) => NOW - at < 3600000));
  if (result.action.action === "restart") {
    assert.ok(result.state.recentRestarts.includes(NOW));
  }
});

test("decide：保护 75 时按 90 秒循环收敛到约 20 次/小时", () => {
  const cycleMs = 90000;
  const target = pacing.targetRate(75, cycleMs);
  let now = NOW;
  let state = pacing.beginSession(pacing.createState(7, now), now);
  let restarts = 0;
  const end = now + 4 * 3600 * 1000;
  while (now < end) {
    const result = pacing.decide(
      state,
      { stopAtMs: null, remainingWild: 4, targetPerHour: target },
      now,
    );
    state = result.state;
    const action = result.action;
    if (action.action === "end") break;
    if (action.action === "restart") {
      restarts += 1;
      now += action.delayMs + cycleMs;
    } else if (action.action === "linger") {
      now += action.delayMs + action.extraBattles * cycleMs;
    } else if (action.action === "pause") {
      now += action.pauseMs;
    }
  }
  const rate = restarts / ((now - NOW) / 3600000);
  assert.ok(rate >= 15 && rate <= 27, `rate=${rate}`);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam-pacing.test.js`
Expected: FAIL，反馈未实现（busy/quiet 的停顿数相同，或目标模拟偏差过大）。

- [ ] **Step 3: 实现**

在 `decide` 中：

- 先把 `current.recentRestarts` 清理为最近 60 分钟、最多 200 条。
- `const target = Number(ctx && ctx.targetPerHour) > 0 ? Number(ctx.targetPerHour) : 0;`
- `const rate = target ? recentRate(current, now) : 0;`
- `const pressure = target ? clamp((target - rate) / Math.max(target, 1), -1, 1) : 0;`
- `const grind = Math.max(0, pressure);`，`const relax = Math.max(0, -pressure);`
- 权重改为：

```js
const weights = [
  ["restart", (3.2 + 2.0 * current.energy) * (1 + 2.0 * grind) * (1 - 0.6 * relax)],
  ["linger", (0.7 + 0.8 * current.persona.appetite) * (1 + 2.0 * relax) * (1 - 0.5 * grind)],
  ["short", (0.5 + 1.0 * tired * breakiness) * (1 + 2.0 * relax) * (1 - 0.5 * grind)],
  ["long", (0.05 + 0.35 * tired * breakiness + (fatigue >= 1 ? 0.1 : 0))
    * (1 + 2.5 * relax) * (1 - 0.7 * grind)],
];
```

- 选择 `restart` 时，把 `now` 加入 `current.recentRestarts`，再截到 200 条。
- 其他动作保留清理后的列表。
- 未传 `targetPerHour` 时 `target = 0`，权重退化为现有静态值，旧测试不变。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/roam-pacing.test.js`
Expected: PASS（含原有测试）。

- [ ] **Step 5: 汇报**

不要 commit。

---

### Task 3: 控制器采集周期与生成预估

**Files:**
- Modify: `content.js`
  - 配置常量约 37–60 行
  - `roamBot` 约 76–100 行
  - `roamModel` 约 680–720 行
  - `updateRoamLive` 约 730–765 行
  - `startRoam` / `stopRoam` 约 1020–1120 行
  - `roamTick` 的隐藏分支与 restart 分支
  - `applyPacing` / `scheduleRestart` / `startNavigate` 约 1260–1450 行
- Test: `tests/wiring.test.js`（追加）

**Interfaces:**
- Consumes: `pacing.DEFAULT_CYCLE_MS/targetRate/cycleEstimate/recentRate`；`roam.captureRate`。
- Produces（content 内部）：
  - `roamBot` 新字段：`protection: number`、`cycleSamples: number[]`、`lastRestartAt: number`、`lastRestartChapter: number|null`、`cleanCycle: boolean`。
  - `roamModel` 返回 `protection` 与 `pacingInfo: { cycleText, estimateText, actualText, hint, warn }`。
  - `roamConfig.protection`、`parseProtection`。

- [ ] **Step 1: 写失败的接线测试**

```js
test("wiring：content.js 接入保护强度、周期估算与捕捉预估", () => {
  assert.match(content, /targetRate/);
  assert.match(content, /cycleEstimate/);
  assert.match(content, /recentRate/);
  assert.match(content, /cycleSamples/);
  assert.match(content, /pacingInfo/);
  assert.match(content, /data-roam-actual/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/wiring.test.js`
Expected: FAIL。

- [ ] **Step 3: 接入配置与状态**

- 常量：`ROAM_DEFAULT_PROTECTION = 75`；`parseProtection(value, fallback)` 用 `Number`，有限则 `clamp(0, 100)` 取整，否则 fallback。
- `roamConfig` 增加 `protection: ROAM_DEFAULT_PROTECTION`；读取旧配置时 `parseProtection(stored.protection, ROAM_DEFAULT_PROTECTION)`。
- `saveRoamConfig` 写入 `protection`。
- `roamBot` 增加五个字段，初值 `protection: 75, cycleSamples: [], lastRestartAt: 0, lastRestartChapter: null, cleanCycle: false`。
- `startRoam`：同步保护值、重置上述五个字段、`roamBot.protection = roamConfig.protection`。`stopRoam` 同样清理 `cycleSamples/lastRestartAt/lastRestartChapter/cleanCycle`。

- [ ] **Step 4: 采集干净周期**

- `scheduleRestart` 成功重开后（`roamLog("已重开本章")` 附近）：
  ```js
  roamBot.lastRestartAt = Date.now();
  roamBot.lastRestartChapter = st.snap.chapter;
  roamBot.cleanCycle = true;
  ```
- `roamTick` 的 `case "restart"`，在 PC 满检查之后、`applyPacing` 之前采样：
  ```js
  const cycleNow = Date.now();
  const chapter = save.adv && save.adv.chapter;
  if (roamBot.cleanCycle && roamBot.lastRestartAt
      && roamBot.lastRestartChapter === chapter
      && cycleNow - roamBot.lastRestartAt >= 10000
      && cycleNow - roamBot.lastRestartAt <= 10 * 60000) {
    roamBot.cycleSamples.push(cycleNow - roamBot.lastRestartAt);
    if (roamBot.cycleSamples.length > 5) roamBot.cycleSamples.shift();
  }
  roamBot.cleanCycle = false;
  ```
- `applyPacing` 的 `pause` 和 `linger` 分支：`roamBot.cleanCycle = false;`。
- `startNavigate`：`roamBot.cleanCycle = false; roamBot.cycleSamples = [];`。
- `roamTick` 的 `hidden` 分支：`roamBot.cleanCycle = false;`。

- [ ] **Step 5: 目标频率与模型**

- `decidePacing(save)`：
  ```js
  const cycleMs = pacing.cycleEstimate(roamBot.cycleSamples) || pacing.DEFAULT_CYCLE_MS;
  const targetPerHour = pacing.targetRate(roamBot.protection, cycleMs);
  const decision = pacing.decide(
    pacingState,
    { stopAtMs: roamBot.stopAtMs, remainingWild: roam.remainingWildNodes(save), targetPerHour },
    Date.now(),
  );
  ```
- `roamModel`：
  - `const cycleMs = pacing.cycleEstimate(roamBot.cycleSamples);`
  - `const protection = roamBot.running ? roamBot.protection : roamConfig.protection;`
  - `const targetPerHour = pacing.targetRate(protection, cycleMs || pacing.DEFAULT_CYCLE_MS);`
  - `const actualRate = pacing.recentRate(pacingState, now);`
  - `const captureRate = rate.rate;`（`rate` 已在函数里由 `roam.captureRate` 得到）
  - `const estimateRate = Math.round(targetPerHour);`
  - `const hoursPerCatch = targetPerHour > 0 && captureRate > 0 ? 1 / (targetPerHour * captureRate) : null;`
  - `cycleText`：有 `cycleMs` 时 `游戏循环 ≈ ${Math.round(cycleMs / 1000)} 秒 · 估算上限 ≈ ${Math.floor(3600000 / cycleMs)} 次/时`；否则 `游戏循环 估算中 · 暂按 90 秒估算`。
  - `estimateText`：`hoursPerCatch != null ? `预计 约 ${estimateRate} 次遭遇/时 · 约 ${hoursPerCatch.toFixed(1)} 小时/只（捕获率 ${rateText}）` : "预计 —"`。
  - `actualText`：`实际 ${actualRate} 次/时`。
  - `hint`/`warn`：
    - `protection < 50` → `⚠ 保护偏低：预计约 ${estimateRate} 次遭遇/时，长休息很少，节奏可能偏机械`，`warn: true`。
    - `protection > 85` → `提示：保护很高，预计约 ${estimateRate} 次/时，效率较低`，`warn: false`。
    - 否则 `建议 50–85`，`warn: false`。
  - 返回 `protection` 和 `pacingInfo: { cycleText, estimateText, actualText, hint, warn }`。
- `renderRoam` 的 key 加入 `model.protection`、`model.pacingInfo.cycleText`、`estimateText`、`hint`、`warn`。
- `updateRoamLive`：更新 `[data-roam-actual]` 的文本为 `实际 ${pacing.recentRate(pacingState, Date.now())} 次/时`。

- [ ] **Step 6: 运行接线测试**

Run: `node --test tests/wiring.test.js tests/roam-pacing.test.js`
Expected: PASS。

- [ ] **Step 7: 汇报**

不要 commit。

---

### Task 4: 面板滑条与预估 UI

**Files:**
- Modify: `components.js`：`roamPanel` 约 375–420 行
- Modify: `styles.js`：游走段约 280–310 行
- Test: `tests/roam-components.test.js`、`tests/wiring.test.js`（追加）

- [ ] **Step 1: 写失败的组件测试**

```js
test("roamPanel：拟人保护滑条、预估与风险提示", () => {
  const html = comp.roamPanel(model({
    protection: 40,
    pacingInfo: {
      cycleText: "游戏循环 ≈ 90 秒 · 估算上限 ≈ 40 次/时",
      estimateText: "预计 约 29 次遭遇/时 · 约 0.9 小时/只（捕获率 4.0%）",
      actualText: "实际 12 次/时",
      hint: "⚠ 保护偏低：预计约 29 次遭遇/时，长休息很少，节奏可能偏机械",
      warn: true,
    },
  }));
  assert.match(html, /data-roam-protect="level"[^>]*type="range"[^>]*min="0"[^>]*max="100"[^>]*value="40"/);
  assert.match(html, /data-roam-protect-value>40</);
  assert.match(html, /class="roam-protect-hint warn"/);
  assert.match(html, /29 次遭遇\/时/);
  assert.match(html, /实际 12 次\/时/);

  const running = comp.roamPanel(model({
    running: true,
    protection: 75,
    limits: { minutes: 0, attempts: 50, stopAt: "23:30", stopEnabled: true },
  }));
  assert.doesNotMatch(running, /data-roam-protect="level"[^>]*disabled/);
  assert.doesNotMatch(running, /data-roam-limit="minutes"[^>]*disabled/);
  assert.doesNotMatch(running, /data-roam-limit="attempts"[^>]*disabled/);
  assert.doesNotMatch(running, /data-roam-stop="time"[^>]*disabled/);
  assert.match(running, /<select class="roam-target" disabled>/);
});

// tests/wiring.test.js（追加）
test("wiring：styles.js 有保护滑条与预估样式", () => {
  assert.match(styles, /\.roam-protect-input/);
  assert.match(styles, /\.roam-protect-hint\.warn/);
  assert.match(styles, /\.roam-rate/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam-components.test.js tests/wiring.test.js`
Expected: FAIL。

- [ ] **Step 3: 实现组件**

在 `roamPanel` 读取：

```js
const protection = model.protection == null ? 75 : model.protection;
const info = model.pacingInfo || {};
```

在 `.roam-limits` 之后、`.roam-stats` 之前插入：

```js
+ `<div class="roam-protect">`
+ `<label class="roam-protect-row"><span>拟人保护</span>`
+ `<input class="roam-protect-input" data-roam-protect="level" type="range" min="0" max="100" step="1" value="${esc(protection)}">`
+ `<b data-roam-protect-value>${esc(protection)}</b></label>`
+ `<p class="roam-protect-hint${info.warn ? " warn" : ""}" data-roam-protect-hint>${esc(info.hint || "建议 50–85")}</p>`
+ `</div>`
+ `<div class="roam-rate">`
+ `<span data-roam-estimate>${esc(info.estimateText || "")}</span>`
+ `<span data-roam-cycle>${esc(info.cycleText || "")}</span>`
+ `<span data-roam-actual>${esc(info.actualText || "")}</span>`
+ `</div>`
```

- [ ] **Step 4: 加样式**

```css
.roam-protect{margin-top:10px}
.roam-protect-row{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:10.5px}
.roam-protect-input{flex:1;min-width:0;accent-color:var(--gold)}
.roam-protect-row b{min-width:22px;text-align:right;color:var(--text);font-variant-numeric:tabular-nums}
.roam-protect-hint{margin:4px 0 0;color:var(--dim);font-size:10px}
.roam-protect-hint.warn{color:#ecd6a2}
.roam-rate{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;color:var(--muted);font-size:10px}
.roam-rate span{white-space:nowrap}
```

- [ ] **Step 5: 运行测试**

Run: `node --test tests/roam-components.test.js tests/wiring.test.js`
Expected: PASS。

- [ ] **Step 6: 汇报**

不要 commit。

---

### Task 5: 滑条事件与配置同步

**Files:**
- Modify: `content.js`：`syncRoamProtectionFromPanel`、`input`/`change` 监听、`startRoam`、`editing` 选择器
- Test: `tests/wiring.test.js`（追加）

- [ ] **Step 1: 写失败的接线测试**

```js
test("wiring：content.js 有保护滑条同步与运行中调整", () => {
  assert.match(content, /data-roam-protect/);
  assert.match(content, /syncRoamProtectionFromPanel/);
  assert.match(content, /parseProtection/);
  assert.match(content, /liveStopAt/);
  assert.match(content, /checkRoamLimits/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/wiring.test.js`
Expected: FAIL。

- [ ] **Step 3: 实现同步**

- `function syncRoamProtectionFromPanel()`：查 `[data-roam-protect="level"]`，`roamConfig.protection = parseProtection(input.value, roamConfig.protection)`，`saveRoamConfig()`；把 `[data-roam-protect-value]` 的文本更新为保护值；运行中同时 `roamBot.protection = roamConfig.protection`。
- `function refreshRoamStopAt(now = Date.now())`：运行中用 `pacing.liveStopAt(now, roamBot.startedAt, { enabled, time })` 重算 `roamBot.stopAtMs`；未运行用 `pacing.sessionStopAt(pacingState, now, { enabled, time })`。
- `function checkRoamLimits()`：尝试数达到上限，或 `pacing.stopReason` 返回 `daily-stop`/`timeout` 时 `stopRoam(...)` 并返回 `true`。在 `roamTick` 的 hidden 检查之后、休息/linger 之前调用。
- `input` 监听：`[data-roam-limit]` 不再因运行中而忽略，更新配置即可；`[data-roam-protect]` 更新配置、数值文本和 `roamBot.protection`。
- `change` 监听：`[data-roam-limit]` 运行中也可同步并重绘；`[data-roam-stop]` 运行中也可同步，随后 `refreshRoamStopAt()`；`[data-roam-protect]` 运行中也可同步并重绘。
- `startRoam` 在 `syncRoamPacingFromPanel()` 之后调用 `syncRoamProtectionFromPanel()`，再初始化 pacing 和 `roamBot.protection`。
- `renderRoam` 的 `editing` 选择器加入 `[data-roam-protect]`。

- [ ] **Step 4: 运行接线测试**

Run: `node --test tests/wiring.test.js tests/roam-components.test.js`
Expected: PASS。

- [ ] **Step 5: 汇报**

不要 commit。

---

### Task 6: 全量测试与手动验收

**Files:**
- Test: 全部 `tests/*.test.js`

- [ ] **Step 1: 跑全量测试**

Run: `node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 2: 手动验收（真实页面）**

- 滑条默认 75，显示建议 50–85；拖到 40 出现风险提示，拖到 90 显示效率提示。
- 跑过 1–2 次干净重开后，面板出现游戏循环与估算上限；预计遭遇/时、小时/只随滑条和捕获率变化。
- 实际遭遇/时随运行更新；停止后仍显示最近 60 分钟的实际值。
- 运行中滑条可调；拖动后预估和风险提示立即更新，目标频率在下一次决策生效。
- 在休息/继续本章/切换标签页期间，循环样本不应被污染；换章后估算重新开始。
- 刷新页面后，保护值和节奏人设保留；循环估算重新开始。

- [ ] **Step 3: 汇报**

汇报测试输出、手动验收结果和改动文件；不要 commit。
