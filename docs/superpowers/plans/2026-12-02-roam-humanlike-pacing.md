# 游走挂机拟人节奏 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让游走挂机的重开节奏从固定 2.5 秒变成带人设、带精力、可休息与收工的拟人节奏，减少机械的脚本特征。

**Architecture:** 新增纯逻辑 `roam-pacing.js` 负责持久人设、精力漂移、五类行为决策与收工时间计算；`roam.js` 增加存档计数辅助；`content.js` 在执行「重开」前向节奏模块要决定，并执行重开、继续本关、停顿、长休息、收工；`components.js`/`styles.js` 增加收工时间控件与休息状态样式。

**Tech Stack:** 原生 JavaScript、UMD、Chrome MV3 content script、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-02-roam-humanlike-pacing-design.md`

## Global Constraints

- 不修改存档、不调用游戏内部 API、不新增服务器请求。
- 所有点击仍然只在页面可见时执行；按钮找不到就停止，不猜测坐标。
- 所有用户可见文本用现有 `esc` 转义；不加内联事件、内联样式或动画。
- 纯逻辑模块沿用 UMD，可被 `node --test` 直接 `require`。
- 测试命令：`node --test tests/*.test.js`；无第三方依赖。
- **不提交 commit，除非用户明确要求。** 每个任务结束时停下来汇报改动文件和测试结果。

## Review Focus

- **页面隐藏**：隐藏时不得补点休息、linger 或重开；`visibilityState === "hidden"` 的判断必须排在休息/linger 分支之前。
- **会话清理**：手动停止或重新开始时必须清掉 `restUntil`、`linger`、`resumeDelayMs` 和 `restartTimer`；旧 session token 必须阻止延迟动作。
- **恢复分流**：休息或 linger 结束后先重读存档，按 caught / battle / here / away / expired 分流，不能盲目重开。
- **linger 计数**：`wildN` 缺失回退 `stats.battles`，`0` 是有效值；章节切换、节点走完、12 分钟超时都必须结束 linger。
- **收工边界**：会话开始时间已过当天收工时间时本次不自动收工；关闭收工后永不产生 `end`。
- **持久状态损坏**：localStorage 内容损坏时 `load` 不抛错，并生成新的随机种子，不能退化成一串固定可预测行为。

---

### Task 1: 节奏模块的持久状态与人设

**Files:**
- Create: `roam-pacing.js`
- Test: `tests/roam-pacing.test.js`

**Interfaces:**
- Produces:
  - `KEY: string`（`"pokecatch-egg-lens-roam-pacing"`）
  - `localDate(now: number) -> "YYYY-MM-DD"`
  - `createState(seed: number, now: number) -> State`
  - `load(storage: { getItem, setItem }, now: number) -> State`
  - `save(storage, state) -> State`
  - `stopAtMs(now: number, config: { enabled: boolean, time: string }) -> number | null`
  - `sessionStopAt(state: State, now: number, config: { enabled, time }) -> number | null`（当天已收工则返回 `null`，实现手动 override）
  - `beginSession(state: State, now: number) -> State`
  - `State` 形状：
    ```js
    {
      version: 1,
      seed: number,
      draws: number,
      persona: { paceMs: number, patience: number, breakiness: number, appetite: number },
      energy: number,
      energyAt: number,
      streak: number,
      day: { date: string, mood: number, restarts: number, activeMs: number, stopped: boolean },
    }
    ```

- [ ] **Step 1: 写失败的测试**

```js
// tests/roam-pacing.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const pacing = require("../roam-pacing.js");

const NOW = new Date(2026, 11, 2, 12, 0, 0).getTime();

function memory(initial) {
  let text = initial == null ? null : JSON.stringify(initial);
  return {
    getItem: () => text,
    setItem: (_key, value) => { text = value; },
  };
}

test("load：缺失时创建人设并持久化，损坏时回退", () => {
  const store = memory();
  const state = pacing.load(store, NOW);
  assert.equal(state.version, 1);
  assert.equal(state.day.date, pacing.localDate(NOW));
  assert.ok(state.persona.paceMs >= 4000 && state.persona.paceMs <= 9000);
  assert.ok(state.persona.patience >= 6 && state.persona.patience <= 12);
  assert.ok(state.persona.breakiness >= 0.3 && state.persona.breakiness <= 0.7);
  assert.ok(state.persona.appetite >= 0.3 && state.persona.appetite <= 0.7);
  assert.equal(state.energy, 0.75);
  assert.equal(state.draws, 0);

  pacing.save(store, state);
  const again = pacing.load(store, NOW);
  assert.equal(again.seed, state.seed);
  assert.deepEqual(again.persona, state.persona);

  const broken = memory();
  broken.setItem(pacing.KEY, "not json");
  const fallback = pacing.load(broken, NOW);
  assert.equal(fallback.version, 1);
  assert.ok(Number.isFinite(fallback.seed));
});

test("stopAtMs：关闭/无效/已过点返回 null，未到返回当天时刻", () => {
  assert.equal(pacing.stopAtMs(NOW, { enabled: false, time: "23:30" }), null);
  assert.equal(pacing.stopAtMs(NOW, { enabled: true, time: "25:00" }), null);
  const evening = new Date(2026, 11, 2, 23, 30, 0, 0).getTime();
  assert.equal(pacing.stopAtMs(NOW, { enabled: true, time: "23:30" }), evening);
  const late = new Date(2026, 11, 2, 23, 45, 0, 0).getTime();
  assert.equal(pacing.stopAtMs(late, { enabled: true, time: "23:30" }), null);
});

test("sessionStopAt：当天已收工后手动再开始不自动收工", () => {
  const state = pacing.createState(5, NOW);
  const evening = new Date(2026, 11, 2, 23, 30, 0, 0).getTime();
  state.day.stopped = true;
  assert.equal(pacing.sessionStopAt(state, NOW, { enabled: true, time: "23:30" }), null);
  state.day.stopped = false;
  assert.equal(pacing.sessionStopAt(state, NOW, { enabled: true, time: "23:30" }), evening);
});

test("beginSession：重置连续失败、跨天重置当天状态，且不修改输入", () => {
  const old = pacing.createState(7, new Date(2026, 11, 1, 22, 0).getTime());
  old.streak = 9;
  old.day.restarts = 12;
  old.energy = 0.2;
  old.energyAt = new Date(2026, 11, 1, 23, 0).getTime();
  const at = new Date(2026, 11, 2, 9, 0).getTime();
  const next = pacing.beginSession(old, at);
  assert.equal(next.streak, 0);
  assert.equal(next.day.restarts, 0);
  assert.equal(next.day.date, pacing.localDate(at));
  assert.ok(next.energy > old.energy);
  assert.equal(old.streak, 9);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam-pacing.test.js`
Expected: FAIL，`roam-pacing.js` 不存在或导出缺失。

- [ ] **Step 3: 实现 `roam-pacing.js` 的持久层**

UMD 外壳与 `roam.js` 一致。实现：

- `localDate(now)`：用本地时间拼 `YYYY-MM-DD`。
- `mulberry32(seed)`：标准 32 位 PRNG。
- `personaFrom(seed)`：依次抽 4 个数，得到 `paceMs = 4000 + floor(r * 5000)`、`patience = 6 + floor(r * 7)`、`breakiness = 0.3 + r * 0.4`、`appetite = 0.3 + r * 0.4`。
- `moodFor(seed, date)`：对 `seed` 和 `date` 做 FNV-1a 哈希，映射到 `[-0.5, 0.5]`。
- `createState(seed, now)`：返回 Interfaces 中的完整 State，`energy = 0.75`、`energyAt = now`、`streak = 0`、当天字段为 `date/mood/0/0/false`。
- `load(storage, now)`：`try` 读取并解析；校验 `version === 1`、`seed` 有限、`persona` 四个字段在范围内、`energy/energyAt` 有限、`day.date` 是字符串。不合法时用 `(Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0` 生成种子，调用 `createState`，并 `save` 回存储。读取或写入抛错时静默忽略。
- `save(storage, state)`：`JSON.stringify` 后写入 `KEY`，捕获异常；返回 `state`。
- `stopAtMs(now, config)`：`enabled` 为假或时间不匹配 `^([01]\d|2[0-3]):([0-5]\d)$` 时返回 `null`；否则用 `new Date(now)` 的当天日期设置时分秒为 0，返回晚于 `now` 的时间戳，否则 `null`。
- `sessionStopAt(state, now, config)`：若 `state.day.date === localDate(now)` 且 `state.day.stopped` 为真，返回 `null`（当天收工后手动再开始不再自动收工）；否则返回 `stopAtMs(now, config)`。
- `beginSession(state, now)`：返回新对象；若 `localDate(now) !== state.day.date`，重置 `day`（`date`、`mood = moodFor(seed, date)`、`restarts: 0`、`activeMs: 0`、`stopped: false`）；按 `(now - state.energyAt) / 60000` 以 `0.015/分钟` 恢复精力并夹在 `[0.12, 0.95]`；`streak = 0`、`energyAt = now`。不原地修改输入。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/roam-pacing.test.js`
Expected: PASS（4 个测试）。

- [ ] **Step 5: 汇报**

汇报新增文件与测试结果；不要 commit。

---

### Task 2: 决策引擎 `decide`

**Files:**
- Modify: `roam-pacing.js`
- Test: `tests/roam-pacing.test.js`（追加）

**Interfaces:**
- Consumes: Task 1 的 `State`、`localDate`、`stopAtMs`。
- Produces: `decide(state, ctx, now) -> { state: State, action: Action }`
  - `ctx = { stopAtMs: number | null, remainingWild: number }`
  - `Action`：
    - `{ action: "restart", delayMs: number }`
    - `{ action: "linger", extraBattles: number, maxMs: 720000, delayMs: number }`
    - `{ action: "pause", pauseMs: number, kind: "short" | "long", delayMs: number }`
    - `{ action: "end", reason: "daily-stop" }`

- [ ] **Step 1: 写失败的测试**

```js
test("decide：固定状态可复现，且不原地修改输入", () => {
  const state = pacing.createState(1234, NOW);
  const ctx = { stopAtMs: null, remainingWild: 4 };
  const a = pacing.decide(state, ctx, NOW);
  const b = pacing.decide(state, ctx, NOW);
  assert.deepEqual(a, b);
  assert.notEqual(a.state, state);
  assert.equal(state.draws, 0);
});

test("decide：每场消耗精力，离线按分钟恢复并夹紧", () => {
  const state = pacing.createState(99, NOW);
  state.energy = 0.75;
  const low = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
  assert.ok(low.state.energy < 0.75 && low.state.energy >= 0.12);

  const tired = pacing.createState(99, NOW);
  tired.energy = 0.12;
  tired.energyAt = NOW - 60 * 60 * 1000;
  const recovered = pacing.decide(tired, { stopAtMs: null, remainingWild: 3 }, NOW);
  assert.ok(recovered.state.energy > 0.12 && recovered.state.energy <= 0.95);
});

test("decide：重开延迟在 2–270 秒，低精力总体更慢", () => {
  function delays(energy) {
    const values = [];
    for (let seed = 1; seed <= 200; seed++) {
      const state = pacing.createState(seed, NOW);
      state.energy = energy;
      const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
      if (action.action === "restart") values.push(action.delayMs);
    }
    return values;
  }
  const fast = delays(0.9);
  const slow = delays(0.2);
  assert.ok(fast.length > 0 && slow.length > 0);
  assert.ok(fast.every((ms) => ms >= 2000 && ms <= 270000));
  assert.ok(slow.every((ms) => ms >= 2000 && ms <= 270000));
  const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  assert.ok(median(slow) > median(fast));
});

test("decide：连续失败超过耐心后长休息明显增多", () => {
  function longBreaks(streak) {
    let count = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = pacing.createState(seed, NOW);
      state.streak = streak;
      const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
      if (action.action === "pause" && action.kind === "long") count += 1;
    }
    return count;
  }
  assert.ok(longBreaks(20) > longBreaks(0));
});

test("decide：收工只在窗口内可能，过点必收工，关闭永不收工", () => {
  const far = pacing.decide(pacing.createState(1, NOW), { stopAtMs: NOW + 3600000, remainingWild: 1 }, NOW);
  assert.notEqual(far.action.action, "end");

  for (let seed = 1; seed <= 20; seed++) {
    const passed = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: NOW - 1000, remainingWild: 1 }, NOW);
    assert.equal(passed.action.action, "end");
    assert.equal(passed.action.reason, "daily-stop");
  }

  let ends = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const near = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: NOW + 10 * 60000, remainingWild: 1 }, NOW);
    if (near.action.action === "end") ends += 1;
  }
  assert.ok(ends > 0 && ends < 100);

  for (let seed = 1; seed <= 100; seed++) {
    const open = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: null, remainingWild: 1 }, NOW);
    assert.notEqual(open.action.action, "end");
  }
});

test("decide：继续本关不超过剩余野外，剩余为 0 时不会 linger，停顿时长有界", () => {
  const lingers = [];
  const pauses = { short: [], long: [] };
  for (let seed = 1; seed <= 400; seed++) {
    const state = pacing.createState(seed, NOW);
    state.streak = seed % 15;
    const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 5 }, NOW);
    if (action.action === "linger") lingers.push(action);
    if (action.action === "pause") pauses[action.kind].push(action.pauseMs);
  }
  assert.ok(lingers.length > 0);
  assert.ok(lingers.every((a) => a.extraBattles >= 1 && a.extraBattles <= 5));
  assert.ok(lingers.every((a) => a.maxMs === 12 * 60000 && a.delayMs >= 2000));
  assert.ok(pauses.short.length > 0 && pauses.long.length > 0);
  assert.ok(pauses.short.every((ms) => ms >= 30000 && ms <= 240000));
  assert.ok(pauses.long.every((ms) => ms >= 300000 && ms <= 1800000));

  for (let seed = 1; seed <= 200; seed++) {
    const { action } = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: null, remainingWild: 0 }, NOW);
    assert.notEqual(action.action, "linger");
  }
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam-pacing.test.js`
Expected: FAIL，`pacing.decide is not a function`。

- [ ] **Step 3: 实现 `decide`**

签名：`function decide(state, ctx, now) -> { state, action }`。返回新对象，不修改输入。

1. 复制状态；跨天时重置 `day`（同 Task 1 的 `beginSession` 逻辑，但不重置 `streak`）。
2. 精力恢复：`minutes = max(0, (now - s.energyAt) / 60000)`，`s.energy = clamp(s.energy + minutes * 0.015, 0.12, 0.95)`；`s.energyAt = now`。
3. 建随机流：`const rng = mulberry32((s.seed ^ Math.imul(s.draws + 1, 2654435761)) >>> 0); s.draws += 1;`。
4. `s.streak += 1; s.day.restarts += 1;`；`s.energy = clamp(s.energy - (0.07 + (rng() * 0.06 - 0.03)), 0.12, 0.95)`。
5. 先算疲劳度：
   ```js
   const tired = clamp(1 - s.energy + 0.1 * s.day.mood, 0, 1);
   const fatigue = Math.min(1.5, s.streak / s.persona.patience);
   ```
6. 收工判断（在抽行为之前）：
   - `ctx.stopAtMs != null && now >= ctx.stopAtMs` → `s.day.stopped = true`，返回 `{ action: "end", reason: "daily-stop" }`。
   - 否则当 `ctx.stopAtMs != null` 且 `left = stopAtMs - now <= 30 * 60000`：`closeness = 1 - left / (30 * 60000)`；若 `rng() < min(0.8, 0.05 + 0.30 * closeness + 0.15 * tired * fatigue)` → `s.day.stopped = true`，返回 `daily-stop`。窗口外不会收工。
7. 计算权重并抽一个：
   ```js
   const b = s.persona.breakiness;
   const weights = [
     ["restart", 1.4 + 1.6 * s.energy],
     ["linger", 0.5 + 0.8 * s.persona.appetite],
     ["short", 0.35 + 1.1 * tired * b],
     ["long", 0.25 + 1.8 * tired * b + (fatigue >= 1 ? 1.5 : 0)],
   ];
   ```
   按总权重在四类行为里抽 `action`；`end` 只由第 6 步产生。
8. 生成延迟 `humanDelay(s, rng)`：
   - `median = s.persona.paceMs * (1.5 - s.energy)`（不小于 500）。
   - `ms = exp(ln(median) + 0.7 * z)`，`z` 用 Box-Muller（两个 `rng()`，`u1` 取 `max(1e-9, u)`）。
   - 先把 `ms` 夹在 `[2000, 90000]`；8% 概率再叠加 `30000 + rng() * 150000`；最后 `round` 并夹在 `[2000, 270000]`。
9. 行为：
   - `restart` → `{ action: "restart", delayMs }`。
   - `linger` → 用 `rng()` 按 `p0 = 1 - pChapter - p46 - p13`、`p13 = 0.25`、`p46 = 0.15 + 0.10 * (appetite - 0.5)`、`pChapter = 0.05 + 0.10 * appetite` 抽：`0` 场、`1–3` 场、`4–6` 场或整章；`extra = min(extra, remainingWild)`；若 `extra === 0` 改为返回 `restart`；否则 `{ action: "linger", extraBattles: extra, maxMs: 720000, delayMs }`。
   - `short` → `{ action: "pause", kind: "short", pauseMs: round(30000 + rng() * 210000), delayMs: humanDelay(s, rng) }`。
   - `long` → `{ action: "pause", kind: "long", pauseMs: round(300000 + rng() * 1500000), delayMs: humanDelay(s, rng) }`。
10. 导出 `decide`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/roam-pacing.test.js`
Expected: PASS（10 个测试）。

- [ ] **Step 5: 汇报**

汇报测试结果；不要 commit。

---

### Task 3: `roam.js` 的野外计数辅助

**Files:**
- Modify: `roam.js`
- Test: `tests/roam.test.js`（追加）

**Interfaces:**
- Produces:
  - `wildCount(save) -> number`：`wildN` 有限时优先，否则回退 `max(0, floor(stats.battles))`；`0` 是有效值。
  - `remainingWildNodes(save) -> number`：`adv.node` 之后、`type === "wild"` 的节点数；无节点数组返回 0。

- [ ] **Step 1: 写失败的测试**

```js
test("wildCount：wildN 优先、缺失回退 stats.battles、0 有效", () => {
  assert.equal(roam.wildCount({ wildN: 42, stats: { battles: 7 } }), 42);
  assert.equal(roam.wildCount({ stats: { battles: 7 } }), 7);
  assert.equal(roam.wildCount({ wildN: 0, stats: { battles: 7 } }), 0);
  assert.equal(roam.wildCount(null), 0);
});

test("remainingWildNodes：只数当前节点之后的野外节点", () => {
  const nodes = [
    { type: "wild" }, { type: "roamer" }, { type: "wild" },
    { type: "gym" }, { type: "wild" },
  ];
  assert.equal(roam.remainingWildNodes({ adv: { node: 1, nodes } }), 2);
  assert.equal(roam.remainingWildNodes({ adv: { node: 4, nodes } }), 0);
  assert.equal(roam.remainingWildNodes({}), 0);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam.test.js`
Expected: FAIL，`roam.wildCount is not a function`。

- [ ] **Step 3: 实现并导出**

在 `roam.js` 的 `create` 返回对象中加入：

```js
function wildCount(save) {
  const value = save && save.wildN;
  if (Number.isFinite(value)) return Math.max(0, Math.floor(value));
  return Math.max(0, Math.floor(+((save && save.stats && save.stats.battles) || 0)));
}

function remainingWildNodes(save) {
  const adv = (save && save.adv) || {};
  if (!Array.isArray(adv.nodes)) return 0;
  const current = Number.isInteger(adv.node) ? adv.node : -1;
  return adv.nodes.filter((node, index) => index > current && node && node.type === "wild").length;
}
```

注意 `wildCount` 用 `Number.isFinite(value)`（不做 `+value`），避免 `null` 被当成 0。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/roam.test.js`
Expected: PASS。

- [ ] **Step 5: 汇报**

不要 commit。

---

### Task 4: 把决策接进挂机控制器

**Files:**
- Modify: `manifest.json`（在 `roam.js` 后加 `roam-pacing.js`）
- Modify: `content.js`
  - 顶部常量与配置：约 31–51 行
  - `roamBot` 字段：约 76–91 行
  - 配置保存与同步：约 865–897 行
  - `startRoam` / `stopRoam` / `roamTick` / `scheduleRestart`：约 991–1196 行
  - `navigate` 分支：约 1097–1127 行（抽出 `startNavigate`）
- Test: `tests/wiring.test.js`（追加）

**Interfaces:**
- Consumes: `pacing.load/save/beginSession/decide/sessionStopAt`、`roam.wildCount/remainingWildNodes`。
- Produces（content 内部）：
  - `applyPacing(action)`、`resumePacing(delayMs)`、`handleLinger()`、`startNavigate(chapter)`、`decidePacing(save)`。
  - `roamBot` 新字段：`restUntil: number`、`restKind: "" | "short" | "long"`、`resumeDelayMs: number`、`pendingRestartDelay: number`、`linger: null | { startWild, extraBattles, startedAt, maxMs, delayMs, chapter }`、`stopAtMs: number | null`。

- [ ] **Step 1: 写失败的接线测试**

```js
test("wiring：roam-pacing.js 在 roam.js 与 content.js 之间加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const roamIndex = scripts.indexOf("roam.js");
  const pacingIndex = scripts.indexOf("roam-pacing.js");
  const contentIndex = scripts.indexOf("content.js");
  assert.ok(pacingIndex > roamIndex && pacingIndex < contentIndex);
});

test("wiring：content.js 接入节奏决策、收工与继续本关", () => {
  assert.match(content, /PokecatchRoamPacing/);
  assert.match(content, /pacing\.load/);
  assert.match(content, /pacing\.beginSession/);
  assert.match(content, /pacing\.decide/);
  assert.match(content, /pacing\.sessionStopAt/);
  assert.match(content, /remainingWildNodes/);
  assert.match(content, /restUntil/);
  assert.match(content, /roamBot\.linger/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/wiring.test.js`
Expected: FAIL。

- [ ] **Step 3: 接入常量、配置与状态**

- `manifest.json`：在 `"roam.js",` 后加入 `"roam-pacing.js",`。
- `content.js` 顶部：
  ```js
  const pacing = self.PokecatchRoamPacing;
  let pacingState = pacing.load(localStorage, Date.now());
  ```
- 常量：
  ```js
  const ROAM_DEFAULT_STOP = "23:30";
  const parseStopTime = (value, fallback) =>
    /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? "")) ? String(value) : fallback;
  ```
- `roamConfig = { minutes: 0, attempts: ROAM_DEFAULT_ATTEMPTS, stopAt: ROAM_DEFAULT_STOP, stopEnabled: true }`；读取旧配置时用 `parseStopTime(stored.stopAt, ROAM_DEFAULT_STOP)` 和 `stored.stopEnabled !== false`。
- `roamBot` 加入 Interfaces 中的六个字段（初始 `restUntil: 0, restKind: "", resumeDelayMs: 0, pendingRestartDelay: 0, linger: null, stopAtMs: null`）。
- `saveRoamConfig` 写入 `stopAt`、`stopEnabled`。

- [ ] **Step 4: 接入开始/停止清理**

- `startRoam` 在 `syncRoamLimitsFromPanel()` 后：
  ```js
  pacingState = pacing.beginSession(pacingState, Date.now());
  pacing.save(localStorage, pacingState);
  roamBot.restUntil = 0;
  roamBot.restKind = "";
  roamBot.resumeDelayMs = 0;
  roamBot.pendingRestartDelay = 0;
  roamBot.linger = null;
  roamBot.stopAtMs = pacing.sessionStopAt(pacingState, Date.now(), {
    enabled: roamConfig.stopEnabled,
    time: roamConfig.stopAt,
  });
  ```
- `stopRoam` 清理 `restUntil`、`restKind`、`resumeDelayMs`、`pendingRestartDelay`、`roamBot.linger = null`（已有的 timer/restartTimer 清理保持不变）。

- [ ] **Step 5: 实现决策与四类动作**

新增函数：

```js
function decidePacing(save) {
  const decision = pacing.decide(
    pacingState,
    { stopAtMs: roamBot.stopAtMs, remainingWild: roam.remainingWildNodes(save) },
    Date.now(),
  );
  pacingState = decision.state;
  pacing.save(localStorage, pacingState);
  return decision.action;
}

function applyPacing(action) {
  if (action.action === "end") {
    stopRoam("rest", action.reason === "daily-stop" ? "到收工时间，今天先到这" : "今天收工");
    return;
  }
  if (action.action === "pause") {
    const minutes = Math.max(1, Math.round(action.pauseMs / 60000));
    roamBot.phase = "resting";
    roamBot.restUntil = Date.now() + action.pauseMs;
    roamBot.restKind = action.kind;
    roamBot.resumeDelayMs = action.delayMs || 0;
    roamLog(action.kind === "long" ? `长休息约 ${minutes} 分钟` : `短暂停顿约 ${minutes} 分钟`);
    return;
  }
  if (action.action === "linger") {
    const save = readSave();
    roamBot.phase = "lingering";
    roamBot.linger = {
      startWild: roam.wildCount(save),
      extraBattles: action.extraBattles,
      startedAt: Date.now(),
      maxMs: action.maxMs,
      delayMs: action.delayMs,
      chapter: save && save.adv ? save.adv.chapter : null,
    };
    roamLog(`先在当前章节再打 ${action.extraBattles} 场，然后重开`);
    return;
  }
  roamBot.phase = "restarting";
  roamLog(`未捕获，准备重开（第 ${roamBot.attempts} 次）`);
  scheduleRestart(action.delayMs);
}
```

`pause` 的 action 在 Task 2 里没有 `delayMs`；在 `decide` 的 pause 分支里补上同一次 `humanDelay(s, rng)` 的 `delayMs`，并同步更新 Task 2 的 Action 形状为 `{ action: "pause", pauseMs, kind, delayMs }`。

- [ ] **Step 6: 改造 `scheduleRestart` 与 `navigate` 复用**

- `scheduleRestart(delayMs = ROAM_RESTART_DELAY)`，把 `setTimeout(..., ROAM_RESTART_DELAY)` 改为 `delayMs`。
- 定时器回调开头、`alive()` 之后加入：
  ```js
  if (document.visibilityState === "hidden") {
    roamBot.pendingRestartDelay = delayMs || ROAM_RESTART_DELAY;
    return;
  }
  ```
  这样长延迟期间切走标签页不会直接以「重开失败」停止，回到可见后由 `pendingRestartDelay` 分支继续。
- 把 `case "navigate"` 里从 `if (roamBot.restarting) return;` 到 `.finally` 的整段抽成 `startNavigate(chapter)`；`case "navigate"` 调用 `startNavigate(result.chapter)` 后 `return`。

- [ ] **Step 7: 在 `roamTick` 中加入休息、linger 与待重开分支**

顺序必须是：`running` 检查 → `hidden` 检查 → 读取 `save`/`adv` → 休息 → linger → pendingRestart → 现有 pending/gym 与 `roam.next`。把新分支插在现有 `const adv = save.adv || {}` 之后、礼物/道馆检查之前；`hidden` 检查保持最前。

```js
if (roamBot.restUntil) {
  if (Date.now() < roamBot.restUntil) {
    roamBot.phase = "resting";
    if (screen === "roam") renderRoam(readSave());
    else updateRoamBadges();
    return;
  }
  const delay = roamBot.resumeDelayMs;
  roamBot.restUntil = 0;
  roamBot.restKind = "";
  roamBot.resumeDelayMs = 0;
  resumePacing(delay);
  return;
}
if (roamBot.linger) {
  handleLinger();
  return;
}
if (roamBot.pendingRestartDelay) {
  if (adv.battle) {
    roamBot.phase = "battle";
    if (screen === "roam") renderRoam(save);
    else updateRoamBadges();
    return;
  }
  const delay = roamBot.pendingRestartDelay;
  roamBot.pendingRestartDelay = 0;
  resumePacing(delay);
  return;
}
```

`pendingRestartDelay` 用于「休息结束时正好有一场普通战斗在打」：`resumePacing` 发现战斗时把延迟存起来，等战斗结束再重开，避免一直停在等待。

`resumePacing(delayMs = ROAM_RESTART_DELAY)`：
- 重读存档；没有存档停止。
- `roam.state`：`caught` → 停止并捕获提示；`battle` → `roamBot.pendingRestartDelay = delayMs || ROAM_RESTART_DELAY` 并设阶段 `battle`；`here` → 阶段 `restarting` 并 `scheduleRestart(delayMs)`；`away` → `startNavigate(st.row.chapter)`；其余 → 按现有 `stopMessageFor` 停止。

`handleLinger()`：
- 重读存档；`roam.state`：`caught` → 停止；`battle` → 阶段 `battle`；`away` → 清空 `linger` 并 `startNavigate`；`expired/locked/unknown` → 停止。
- 结束条件（任一）：
  - `roam.wildCount(save) - linger.startWild >= linger.extraBattles`
  - `Date.now() - linger.startedAt >= linger.maxMs`
  - `adv.chapter !== linger.chapter`
  - `adv.nodes?.length && adv.node >= adv.nodes.length - 1`
- 结束时保存 `delay = linger.delayMs`，清空 `linger`，调用 `resumePacing(delay)`；否则阶段 `lingering`。

- [ ] **Step 8: 在 `restart` 分支改用决策**

把原 `case "restart"` 中的日志与 `scheduleRestart()` 替换为：

```js
const action = decidePacing(save);
applyPacing(action);
break;
```

保留 PC 满检查。

- [ ] **Step 9: 运行接线测试**

Run: `node --test tests/wiring.test.js tests/roam-pacing.test.js tests/roam.test.js`
Expected: PASS。

- [ ] **Step 10: 汇报**

不要 commit。

---

### Task 5: 状态、倒计时与日志

**Files:**
- Modify: `content.js`：`roamStatusText` 约 553–597 行、`updateRoamLive` 约 682–699 行、`roamModel` 的 `note` 约 677–678 行
- Test: `tests/wiring.test.js`（追加）

- [ ] **Step 1: 写失败的接线测试**

```js
test("wiring：content.js 有休息与继续本关的状态文案", () => {
  assert.match(content, /case "resting"/);
  assert.match(content, /case "lingering"/);
  assert.match(content, /长休息中/);
  assert.match(content, /再打.*场后重开/);
  assert.match(content, /kind: "resting"/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/wiring.test.js`
Expected: FAIL。

- [ ] **Step 3: 实现状态文案**

`roamStatusText` 的 `if (roamBot.running)` 分支加入：

```js
case "resting": {
  const minutes = Math.max(1, Math.ceil((roamBot.restUntil - Date.now()) / 60000));
  return {
    text: roamBot.restKind === "long" ? "长休息中" : "短暂停顿",
    kind: "resting",
    live: `约 ${minutes} 分钟后继续`,
  };
}
case "lingering": {
  const save = readSave();
  const left = save && roamBot.linger
    ? Math.max(0, roamBot.linger.extraBattles - (roam.wildCount(save) - roamBot.linger.startWild))
    : 0;
  return { text: "继续本章", kind: "here", live: `再打 ${left} 场后重开` };
}
```

- [ ] **Step 4: 让 live 倒计时不被目标章节覆盖**

`updateRoamLive` 中已有 `const save = readSave()`。把 `const live = ...` 之后的分支改为：

```js
if (live && roamBot.running && roamBot.phase === "resting") {
  live.textContent = `约 ${Math.max(1, Math.ceil((roamBot.restUntil - Date.now()) / 60000))} 分钟后继续`;
} else if (live && roamBot.running && roamBot.phase === "lingering" && roamBot.linger) {
  const left = save
    ? Math.max(0, roamBot.linger.extraBattles - (roam.wildCount(save) - roamBot.linger.startWild))
    : roamBot.linger.extraBattles;
  live.textContent = `再打 ${left} 场后重开`;
} else if (live && target) {
  // 现有目标章节与剩余时间逻辑
}
```

- [ ] **Step 5: 更新面板说明**

`roamModel` 的 `note` 改为：

`"只点游戏自己的地图与“重新开始”按钮，不修改存档。失败后会按拟人节奏决定重开、继续本章、短暂停顿或长休息；收工时间可在面板里改，关闭后不收工。"`

- [ ] **Step 6: 运行接线测试**

Run: `node --test tests/wiring.test.js`
Expected: PASS。

- [ ] **Step 7: 汇报**

不要 commit。

---

### Task 6: 面板收工控件

**Files:**
- Modify: `components.js`：`roamPanel` 约 346–414 行
- Modify: `styles.js`：游走样式约 250–307 行
- Modify: `content.js`：`roamModel` 的 `limits`、`renderRoam` 的 `editing` 选择器、`change` 事件处理约 1444–1458 行、`syncRoamLimitsFromPanel` 约 884–897 行
- Test: `tests/roam-components.test.js`、`tests/wiring.test.js`（追加）

**Interfaces:**
- `model.limits` 新增 `stopAt: "HH:MM"`、`stopEnabled: boolean`。
- DOM：`[data-roam-stop="time"]`（`type="time"`）、`[data-roam-stop="enabled"]`（checkbox）。

- [ ] **Step 1: 写失败的组件测试**

```js
test("roamPanel：收工时间与开关，运行中禁用", () => {
  const html = comp.roamPanel(model({
    limits: { minutes: 0, attempts: 50, stopAt: "23:30", stopEnabled: true },
  }));
  assert.match(html, /data-roam-stop="time"[^>]*type="time"[^>]*value="23:30"/);
  assert.match(html, /data-roam-stop="enabled"[^>]*checked/);
  assert.match(html, /到点收工/);

  const off = comp.roamPanel(model({
    limits: { minutes: 0, attempts: 50, stopAt: "00:30", stopEnabled: false },
  }));
  assert.doesNotMatch(off, /data-roam-stop="enabled"[^>]*checked/);

  const running = comp.roamPanel(model({
    running: true,
    limits: { minutes: 0, attempts: 50, stopAt: "23:30", stopEnabled: true },
  }));
  assert.match(running, /data-roam-stop="time"[^>]*disabled/);
  assert.match(running, /data-roam-stop="enabled"[^>]*disabled/);
});

// tests/wiring.test.js（追加）
test("wiring：styles.js 有休息状态样式且无动画", () => {
  assert.match(styles, /\.roam-status\[data-kind="resting"\]/);
  assert.match(styles, /\.roam-check/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/roam-components.test.js`
Expected: FAIL。

- [ ] **Step 3: 实现组件**

在 `roamPanel` 读取：

```js
const stopAt = model.limits && model.limits.stopAt ? model.limits.stopAt : "23:30";
const stopEnabled = !model.limits || model.limits.stopEnabled !== false;
```

在 `.roam-limits` 内追加：

```js
+ `<label class="roam-limit"><span>收工时间</span>`
+ `<input class="roam-limit-input" data-roam-stop="time" type="time" value="${esc(stopAt)}"${model.running ? " disabled" : ""}>`
+ `</label>`
+ `<label class="roam-check"><input type="checkbox" data-roam-stop="enabled"${stopEnabled ? " checked" : ""}${model.running ? " disabled" : ""}> 到点收工</label>`
```

- [ ] **Step 4: 加样式**

在 `styles.js` 的游走段追加（无动画、无 transition）：

```css
.roam-check{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:10.5px}
.roam-check input{width:13px;height:13px;accent-color:var(--gold)}
.roam-status[data-kind="resting"]{border-color:rgba(140,170,255,.3);background:rgba(90,120,220,.07);color:#c6d2f0}
```

- [ ] **Step 5: 接入模型与事件**

- `roamModel` 的 `limits` 改为 `{ minutes, attempts, stopAt: roamConfig.stopAt, stopEnabled: roamConfig.stopEnabled }`。
- `renderRoam` 的重绘 key 在 `model.limits.minutes`、`model.limits.attempts` 后加入 `model.limits.stopAt`、`model.limits.stopEnabled`，否则改收工设置不会重绘。
- `renderRoam` 的 `editing` 选择器改为 `.roam-target, [data-roam-limit], [data-roam-stop]`。
- 新增：
  ```js
  function syncRoamPacingFromPanel() {
    if (!shadow) return;
    const enabled = shadow.querySelector('[data-roam-stop="enabled"]');
    const time = shadow.querySelector('[data-roam-stop="time"]');
    if (enabled) roamConfig.stopEnabled = !!enabled.checked;
    if (time) roamConfig.stopAt = parseStopTime(time.value, roamConfig.stopAt);
    saveRoamConfig();
  }
  ```
- 在 `shadow` 的 `change` 监听里，处理完 `[data-roam-limit]` 后加入：
  ```js
  const stop = target.closest("[data-roam-stop]");
  if (stop && !roamBot.running) {
    syncRoamPacingFromPanel();
    roamBot.lastRenderKey = "";
    renderRoam(readSave());
    return;
  }
  ```
- `startRoam` 在 `syncRoamLimitsFromPanel()` 后调用 `syncRoamPacingFromPanel()`（Task 4 的 pacing 初始化放在其后）。

- [ ] **Step 6: 运行组件与接线测试**

Run: `node --test tests/roam-components.test.js tests/wiring.test.js`
Expected: PASS。

- [ ] **Step 7: 汇报**

不要 commit。

---

### Task 7: 全量测试与手动验收

**Files:**
- Test: 全部 `tests/*.test.js`

- [ ] **Step 1: 跑全量测试**

Run: `node --test tests/*.test.js`
Expected: 全部 PASS，无新增失败。

- [ ] **Step 2: 手动验收（真实页面或开发 harness）**

- 开始挂机，等待一次未捕获：重开间隔不应再固定为 2.5 秒，日志与状态能显示「短暂停顿 / 长休息 / 继续本章」。
- 在 DevTools 把 `localStorage["pokecatch-egg-lens-roam-pacing"]` 的 `energy` 改成 `0.15` 后刷新并开始，应更容易出现长休息。
- 把「收工时间」设为几分钟后，观察它在配置时间前 0–30 分钟内随机收工；关闭「到点收工」后不再出现收工。
- 刷新页面：人设、当天统计与精力不应回到初始值。
- 休息或 linger 中切走标签页：不得点击；切回后按存档重新分流。

- [ ] **Step 3: 汇报**

汇报测试输出、手动验收结果、改动文件清单；不要 commit。
