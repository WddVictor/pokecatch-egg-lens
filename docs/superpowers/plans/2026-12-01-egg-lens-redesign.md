# PokeCatch 蛋镜重设计 实现计划

> 注：`dev/harness.html` 已在后续清理中移除；文中涉及 harness 的步骤仅作历史记录。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把四标签的只读预测面板改成「行动条 + 蛋盘 + 按宝可梦查询」的单屏扩展，并修正待用靛莓果（pendingBx）的模拟。

**Architecture:** 保留零构建的 MV3 content script。`engine.js` 只加两处纯计算（待用果、假设亲本）；新增两个 UMD 纯模块 `view-model.js`（分类、行动条状态、格式化、搜索）和 `components.js`（HTML 字符串构建），可用 `node --test` 测；`content.js` 只做挂载、渲染循环与事件。

**Tech Stack:** 原生 JS classic scripts、Shadow DOM、Node 22 `node:test`（仅开发）、无依赖、无构建。

**Spec:** `docs/superpowers/specs/2026-12-01-egg-lens-redesign-design.md`
视觉参考：`design/egg-tray.html`（已确认的最终外观）。

## Global Constraints

- 仓库已 `git init`（分支 `main`，基线提交 `a761593`）。每个任务结束时提交一次：`git add -A && git commit -m "task N: <一句话>"`，消息末尾固定加一行 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。
- 零构建：manifest 的 `js` 顺序必须是 `data.js → engine.js → view-model.js → components.js → styles.js → content.js`。
- 只读：不写 `localStorage`，不调用任何游戏接口，不发 XHR/WebSocket。唯一网络行为是加载游戏自身的图片。
- 图标基址：`const ASSET_BASE = self.__eggLensAssetBase || "https://pokecatch-online.app"`；路径 `assets/items/mystery-egg.png`、`assets/pokemon/art/still/{id}.png`、`assets/pokemon/art/shiny/still/{id}.png`、`assets/items/belue-berry.png`。
- 术语：靛莓果（不是“谜芝果”）。
- 无任何 `transition` / `animation`。
- 测试命令固定为 `TZ=Asia/Shanghai node --test tests/*.test.js`（Node ≥ 18，当前 22）。
- 界面文案为简体中文；时间用本地时区。

## Review Focus

最容易让使用者踩坑、而测试最容易漏掉的五种情况，每条都要有测试或手工验证：

1. **假设换亲本把进度清零**：`planFor` 若重置 `nextK`/`nextLayAt`，ETA 会整体偏移最多 4 小时 → Task 2 测试。
2. **蛋槽满或没有百变怪时 `nextLayAt` 为 null**：任何 `layAt()` 运算都会炸或产生 NaN → Task 1/3 测试。
3. **图标 404 / 页面 CSP 拦截内联 `onerror`**：面板出现破图或报错 → Task 8 用捕获式 `error` 事件兜底并手工验证。
4. **时区导致“周几”错位**：用固定时间戳 + `TZ=Asia/Shanghai` 断言 → Task 4 测试。
5. **存档字段缺失**（`pension.eggs`、`items`、`open`、`laid` 都没有）：`analyze` 抛错导致整个面板空白 → Task 1 测试。

---

## File Structure

| 文件 | 职责 |
|---|---|
| `engine.js`（改） | 待用果参与模拟；`canBreed`；`planFor` 假设亲本 |
| `view-model.js`（新） | `classify`、`actionState`、时间格式化、物种搜索（纯函数） |
| `components.js`（新） | 行动条、蛋格、浮窗、蛋槽带、图例、物种卡（返回 HTML 字符串） |
| `styles.js`（新） | 面板 CSS 字符串（取自 `design/egg-tray.html`，去掉 hover 缩放等动效） |
| `content.js`（重写） | shadow root、渲染循环、事件委托、浮窗定位、图片兜底 |
| `manifest.json`（改） | 加入新脚本，版本 0.2.0 |
| `README.md`（改） | 隐私表述、术语、新结构 |
| `tests/fixtures.js`（新） | 固定数据、`NOW`、`makeSave()`、`makeEngine()` |
| `tests/engine.test.js`（新） | 待用果、canBreed、planFor、字段缺失 |
| `tests/view-model.test.js`（新） | classify、actionState、格式化、搜索 |
| `tests/components.test.js`（新） | HTML 构建器的类名与文案 |
| `dev/harness.html`（新） | 本地假存档 + 各边界场景，手工/预览验证 |

---

### Task 1: engine — 待用果参与模拟 + canBreed

**Files:**
- Modify: `engine.js`（`create()` 内的 `simulate`/`analyze`，新增 `canBreed`）
- Create: `tests/fixtures.js`
- Create: `tests/engine.test.js`

**Interfaces:**
- Produces:
  - `engine.canBreed(id: number) -> boolean`（`LAYS[id] != null` 放行，如 490）
  - `analyze().timeline[i]` 新增 `appliedByPending: boolean` 与 `effective: Sim`（`effective = appliedByPending ? berry : natural`）
  - `analyze().berryPlan` 排除 `appliedByPending` 的蛋；`windowStart = Math.max(now, layAt - EGG_GOAL)`
  - `analyze().paused` 为 true 时 `nextLayAt === null`（已有行为，测试锁定）

- [ ] **Step 1: 写测试夹具 `tests/fixtures.js`**

```js
globalThis.self = globalThis;
const engineModule = require("../engine.js");

const DATA = {
  pokemon: {
    25: { name: "皮卡丘", key: "pikachu" },
    133: { name: "伊布", key: "eevee" },
    132: { name: "百变怪", key: "ditto" },
    172: { name: "皮丘", key: "pichu" },
    489: { name: "霏欧纳", key: "phione" },
    490: { name: "玛纳霏", key: "manaphy", mythical: true },
    137: { name: "多边兽", key: "porygon" },
  },
  evolutions: { 172: [{ to: 25 }] },
};

const NOW = Date.UTC(2026, 11, 1, 13, 14); // Asia/Shanghai 2026-12-01 21:14（周二）
const EGG_GOAL = 240 * 60 * 1000;

function makeSave(opts = {}) {
  const {
    laid = 36, bx = 0, shinyParent = false, eggs = [], items = {}, openEggs = 4,
    mons = [{ mon: { id: 133, shiny: shinyParent } }, { mon: { id: 132 } }],
  } = opts;
  return {
    trainer: { since: "s", id: "1" }, // seed "s:1"
    pension: { mons, eggs, open: { eggs: openEggs }, egg: 0, tick: NOW, laid, bx },
    travel: { to: [] },
    items,
  };
}

const makeEngine = () => engineModule.create(DATA);

module.exports = { engineModule, DATA, NOW, EGG_GOAL, makeSave, makeEngine };
```

- [ ] **Step 2: 写失败测试 `tests/engine.test.js`**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeSave, makeEngine, NOW, EGG_GOAL } = require("./fixtures.js");
const eng = makeEngine();

test("canBreed：玛纳霏按 LAYS 放行，百变怪与 NO_EGG 不可产", () => {
  assert.equal(eng.canBreed(490), true);
  assert.equal(eng.canBreed(133), true);
  assert.equal(eng.canBreed(132), false);
  assert.equal(eng.canBreed(137), false);
});

test("待用果覆盖的蛋用喂果结果，且不再进入喂果方案", () => {
  const a = eng.analyze(makeSave({ laid: 36, bx: 1 }), NOW, { lookahead: 5, scan: 300 });
  assert.equal(a.timeline[0].k, 36);
  assert.equal(a.timeline[0].appliedByPending, true);
  assert.equal(a.timeline[0].natural.shiny, false);
  assert.equal(a.timeline[0].effective.shiny, true);
  assert.equal(a.berryPlan.some((r) => r.k === 36), false);
});

test("首颗的喂果窗口从 now 开始，到产出时间结束", () => {
  const a = eng.analyze(makeSave({ laid: 36, items: { "belue-berry": 3 } }), NOW, { lookahead: 5, scan: 300 });
  const row = a.berryPlan.find((r) => r.k === 36);
  assert.equal(row.windowStart, NOW);
  assert.equal(row.windowEnd, NOW + EGG_GOAL);
});

test("蛋槽满时暂停且 nextLayAt 为 null，不抛错", () => {
  const eggs = [1, 2, 3, 4].map((n) => ({ id: 133, k: n, hatchAt: NOW + 1000 * n }));
  const a = eng.analyze(makeSave({ eggs }), NOW);
  assert.equal(a.paused, true);
  assert.equal(a.nextLayAt, null);
});

test("没有百变怪时不产蛋：nextLayAt 为 null，时间线为空", () => {
  const a = eng.analyze(makeSave({ mons: [{ mon: { id: 133 } }] }), NOW);
  assert.equal(a.ditto, false);
  assert.equal(a.nextLayAt, null);
  assert.deepEqual(a.timeline, []);
});

test("存档字段缺失时不抛错", () => {
  const bare = { trainer: { since: "s", id: "1" }, pension: { mons: [{ mon: { id: 133 } }, { mon: { id: 132 } }] } };
  const a = eng.analyze(bare, NOW);
  assert.equal(a.timeline[0].k >= 0, true);
  assert.equal(a.berryCount, 0);
});
```

- [ ] **Step 3: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/engine.test.js`
Expected: FAIL（`eng.canBreed is not a function` 等）

- [ ] **Step 4: 实现**

在 `create()` 返回对象中加入 `canBreed(id)`：

```js
function canBreed(id) {
  if (id === DITTO || NO_EGG.includes(id)) return false;
  if (LAYS[id] != null) return true;
  const entry = pokemon[id];
  if (!entry || entry.noEgg) return false;
  return !isLegendary(baseEvolution(id));
}
```

在 `analyze()` 中：

- 计算 `const appliedByPending = k < nextK + pendingBx;`
- `simulate(k, false)` 与 `simulate(k, true)` 仍分别代表“不喂 / 喂”两种假设，**不要改 `simulate` 本身**；`effective = appliedByPending ? berry : natural` 在 timeline 行上派生。
- 每个 timeline 行加 `appliedByPending` 与 `effective`（`appliedByPending ? berry : natural`）。
- `berryPlan` 条件改为 `!row.natural.shiny && row.berry.shiny && !row.appliedByPending`；`windowStart = Math.max(now, row.layAt - EGG_GOAL)`。
- `paused` 时 `nextLayAt` 保持 `null`，且不产生 timeline（现有 `layAt` 已返回 null）。
- 没有百变怪（`!save.pension.mons.some(m => m.mon.id === DITTO)`）时同样不产蛋：`nextLayAt = null`，`timeline = []`。原因是游戏帮助里写明“有百变怪在培育屋，其他宝可梦才产蛋”。

- [ ] **Step 5: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/engine.test.js`
Expected: PASS（全部通过）

- [ ] **Step 6: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。然后提交：`git add -A && git commit -m "task 1: pending berry simulation + canBreed"`（附 Co-Authored-By 行）。

---

### Task 2: engine — planFor 假设亲本

**Files:**
- Modify: `engine.js`（`create()` 内新增 `planFor`，并在返回对象导出）
- Modify: `tests/engine.test.js`

**Interfaces:**
- Consumes: Task 1 的 `canBreed`、`eggSpecies`、`roll`、`rateFor` 内部逻辑。
- Produces: `engine.planFor(save, targetId, now?, options?) -> PlanResult`
  - 成功：`{ ok: true, targetId, targetName, eggId, eggName, parentName, naturalRate, berryRate, nextK, firstNatural: {k, at} | null, firstBerry: {k, at, windowStart, windowEnd} | null, shinyVariant: { naturalRate, berryRate, firstNatural: {k, at} | null } }`
  - 失败：`{ ok: false, error: "这只宝可梦不能产蛋" }`
  - 基线：`nextK`/`nextLayAt` 沿用存档；`pendingBx` 作用于前 N 颗；`options.scan` 默认 5000。
  - `firstNatural` 用“不再额外喂果”的现实结果：`k < nextK + pendingBx` 用喂果 roll，否则用自然 roll；`firstBerry` 只找 `k >= nextK + pendingBx` 且自然不闪、喂果闪的蛋；`shinyVariant.firstNatural` 同样应用待用规则（闪光亲本 1/16，喂果 1/8）。

- [ ] **Step 1: 写失败测试（追加到 `tests/engine.test.js`）**

```js
test("planFor：沿用当前进度，给出首颗自然闪与喂果闪", () => {
  const p = eng.planFor(makeSave({ laid: 36 }), 133, NOW, { scan: 3000 });
  assert.equal(p.ok, true);
  assert.equal(p.eggId, 133);
  assert.equal(p.nextK, 36);
  assert.equal(p.firstBerry.k, 36);
  assert.equal(p.firstBerry.at, NOW + EGG_GOAL); // 进度不重置
  assert.equal(p.firstBerry.windowStart, NOW);
  assert.equal(p.firstNatural.k, 2040);
});

test("planFor：闪光亲本变体的首闪更早", () => {
  const p = eng.planFor(makeSave({ laid: 36 }), 133, NOW, { scan: 3000 });
  assert.equal(p.shinyVariant.firstNatural.k, 36);
});

test("planFor：不可产目标返回错误", () => {
  const p = eng.planFor(makeSave({}), 132, NOW);
  assert.equal(p.ok, false);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/engine.test.js`
Expected: FAIL（`eng.planFor is not a function`）

- [ ] **Step 3: 实现 `planFor`**

签名：`planFor(save, targetId, now = Date.now(), options = {})`。

- `if (!canBreed(targetId)) return { ok: false, error: "这只宝可梦不能产蛋" };`
- 用与 `analyze` 相同的公式算 `seed`、`openRegions`、`eggs`、`capacity`、`nextK`、`progress`；**假设此刻培育屋里有百变怪**，所以 `nextLayAt` 只受蛋槽是否已满影响：`paused = eggs.length >= capacity`；`nextLayAt = paused ? null : now + max(0, EGG_GOAL - progress)`。
- 构造单个亲本：`{ slot: 0, entry: { mon }, mon: { id: targetId, shiny: false }, eligible: true, eggId: eggSpecies(targetId, openRegions) }`；闪光变体同样构造但 `shiny: true`。
- `layAt(k) = nextLayAt + (k - nextK) * EGG_GOAL`。
- 扫描 `k` 从 `nextK` 到 `nextK + scan`：分别算 `natural` 与 `berry`；记录两者最早为闪的 k。喂果窗口 `windowStart = Math.max(now, at - EGG_GOAL)`、`windowEnd = at`。
- 待用果：读 `pendingBx = Math.max(0, +save.pension?.bx || 0)`；`firstNatural` 取“现实”结果（前 `pendingBx` 颗用 `berry`，其后用 `natural`）；`firstBerry` 跳过前 `pendingBx` 颗；闪光变体同样处理。
- 返回 Task 接口中列出的字段；`scan` 默认 `5000`，并夹在 `[1, 5000]`。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/engine.test.js`
Expected: PASS（全部通过）

- [ ] **Step 5: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。

---

### Task 3: view-model — classify 与 actionState

**Files:**
- Create: `view-model.js`
- Create: `tests/view-model.test.js`

**Interfaces:**
- Produces（UMD 全局 `self.PokecatchEggView`，Node 可直接 `require`）：
  - `classify(row) -> { color: "red"|"gold"|null, needsFeed: boolean, appliedByPending: boolean }`
    - `row` 形如 `{ natural: Sim, berry: Sim, effective: Sim, appliedByPending: boolean }`，`Sim` 有 `{ shiny, parent: { mon: { shiny } } }`。
  - `actionState(analysis, now) -> { kind, ... }`，`kind ∈ { "no-save", "no-parents", "paused", "feed", "pending", "no-berries", "no-opportunity" }`：
    - `no-save`：`{}`
    - `no-parents`：`{}`
    - `paused`：`{ firstHatchAt }`（取 `currentEggs` 中最小 `hatchAt`，没有则 `null`）
    - `feed`：`{ k, at, windowStart, windowEnd, stock }`
    - `pending`：`{ n, max: 4, at, shiny }`（`shiny` 取自 `timeline[0].effective.shiny`）
    - `no-berries`：`{ at }`
    - `no-opportunity`：`{ scanCount, stock }`

- [ ] **Step 1: 写失败测试**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");

const sim = (shiny, parentShiny) => ({ shiny, parent: { mon: { shiny: parentShiny } } });

test("classify：自然闪按亲本颜色，无果标", () => {
  const r = view.classify({
    natural: sim(true, false), berry: sim(true, false), effective: sim(true, false), appliedByPending: false,
  });
  assert.deepEqual(r, { color: "red", needsFeed: false, appliedByPending: false });
});

test("classify：喂果才闪（普通亲本）= 红 + 果标", () => {
  const r = view.classify({
    natural: sim(false, false), berry: sim(true, false), effective: sim(false, false), appliedByPending: false,
  });
  assert.deepEqual(r, { color: "red", needsFeed: true, appliedByPending: false });
});

test("classify：待用果覆盖 = 金色 + 已生效，不提示喂", () => {
  const r = view.classify({
    natural: sim(false, true), berry: sim(true, true), effective: sim(true, true), appliedByPending: true,
  });
  assert.deepEqual(r, { color: "gold", needsFeed: false, appliedByPending: true });
});

test("classify：普通蛋无颜色", () => {
  const r = view.classify({
    natural: sim(false, false), berry: sim(false, false), effective: sim(false, false), appliedByPending: false,
  });
  assert.deepEqual(r, { color: null, needsFeed: false, appliedByPending: false });
});

test("actionState：七种状态", () => {
  assert.equal(view.actionState(null, 0).kind, "no-save");
  assert.equal(view.actionState({ parents: [] }, 0).kind, "no-parents");
  assert.equal(view.actionState({ ditto: false, parents: [1] }, 0).kind, "no-parents");
  assert.equal(view.actionState({ parents: [1], paused: true, currentEggs: [{ hatchAt: 5 }, { hatchAt: 3 }] }, 0).kind, "paused");
  assert.equal(view.actionState({ parents: [1], paused: true, currentEggs: [{ hatchAt: 5 }, { hatchAt: 3 }] }, 0).firstHatchAt, 3);
  assert.equal(view.actionState({ parents: [1], berryPlan: [{ k: 36, layAt: 9, windowStart: 5, windowEnd: 9 }], berryCount: 2 }, 0).kind, "feed");
  assert.equal(view.actionState({ parents: [1], berryPlan: [], pendingBx: 1, timeline: [{ effective: sim(true, true), layAt: 9 }] }, 0).kind, "pending");
  assert.equal(view.actionState({ parents: [1], berryPlan: [{ k: 9, layAt: 9 }], berryCount: 0 }, 0).kind, "no-berries");
  assert.equal(view.actionState({ parents: [1], berryPlan: [], pendingBx: 0, timeline: [{ k: 1 }, { k: 2 }], berryCount: 0 }, 0).kind, "no-opportunity");
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/view-model.test.js`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现 `view-model.js`**

UMD 包装与 `engine.js` 相同。`classify` 规则见 Spec §7：

```js
function classify(row) {
  const eff = row.effective || row.natural;
  const parentShiny = !!(eff && eff.parent && eff.parent.mon && eff.parent.mon.shiny);
  const appliedByPending = !!row.appliedByPending;
  const naturalShiny = !!(row.natural && row.natural.shiny);
  const berryShiny = !!(row.berry && row.berry.shiny);
  const needsFeed = berryShiny && !naturalShiny && !appliedByPending;
  const color = (naturalShiny || berryShiny) ? (parentShiny ? "gold" : "red") : null;
  return { color, needsFeed, appliedByPending };
}
```

`actionState` 按 Spec §5.2 的优先级分支实现：`!analysis || analysis.error` → `no-save`；`!analysis.parents.length || analysis.ditto === false` → `no-parents`；其余依次。返回上述对象。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/view-model.test.js`
Expected: PASS（全部通过）

- [ ] **Step 5: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。

---

### Task 4: view-model — 时间格式化与物种搜索

**Files:**
- Modify: `view-model.js`
- Modify: `tests/view-model.test.js`

**Interfaces:**
- Produces：
  - `formatClock(ms) -> "21:14"`
  - `formatWeekdayTime(ms) -> "周二 21:14"`
  - `formatRemain(ms) -> "3小时44分" | "可孵化" | "—"`
  - `searchSpecies(pokemon, query, limit = 8) -> [{ id, name, key }]`（中文名包含、id 前缀、key 包含，去重按 id 升序）

- [ ] **Step 1: 写失败测试**

```js
const NOW = Date.UTC(2026, 11, 1, 13, 14);
test("formatWeekdayTime / formatClock（Asia/Shanghai）", () => {
  assert.equal(view.formatClock(NOW), "21:14");
  assert.equal(view.formatWeekdayTime(NOW), "周二 21:14");
});
test("formatRemain", () => {
  assert.equal(view.formatRemain(3 * 3600e3 + 44 * 60e3), "3小时44分");
  assert.equal(view.formatRemain(0), "可孵化");
  assert.equal(view.formatRemain(null), "—");
});
test("searchSpecies：名字、图鉴号、英文 key", () => {
  const { DATA } = require("./fixtures.js");
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "伊布").map((x) => x.id), [133]);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "133").map((x) => x.id), [133]);
  assert.deepEqual(view.searchSpecies(DATA.pokemon, "eevee").map((x) => x.id), [133]);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/view-model.test.js`
Expected: FAIL（函数未定义）

- [ ] **Step 3: 实现**

- `formatClock`：`new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms))`。
- `formatWeekdayTime`：`weekday: "short"` 的结果 + 空格 + `formatClock`。
- `formatRemain`：`ms == null → "—"`；`ms <= 0 → "可孵化"`；否则 `总分钟 → h/m`，`h ? `${h}小时${m}分` : `${m}分``。
- `searchSpecies`：遍历 `Object.entries(pokemon)`，匹配 `entry.name.includes(q)` 或 `String(id).startsWith(q)` 或 `entry.key.includes(q.toLowerCase())`；结果按 id 升序取 `limit`。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/view-model.test.js`
Expected: PASS（全部通过）

- [ ] **Step 5: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。

---

### Task 5: components — 时间视图的 HTML 构建器

**Files:**
- Create: `components.js`
- Create: `tests/components.test.js`

**Interfaces:**
- Consumes: `view-model.js`（每个构建器接收 `view` 或直接调用全局 `self.PokecatchEggView`；推荐 `create(view)` 工厂，Node 里 `require("../view-model.js")` 后传入）。
- Produces（`self.PokecatchEggComponents.create(view)` 返回）：
  - `actionBar(state) -> string`
  - `eggCell(row) -> string`（类名 `cell`、`g-red`/`g-gold`、`berry`、`chk`、`when`）
  - `tooltip(row) -> string`（含 `自然`、`喂果`、窗口文案）
  - `laidStrip(eggs) -> string`（`蛋槽` 标题 + 每颗剩余时间）
  - `legend() -> string`（两色 + 两种果标）
  - `assetUrl(kind, id)`：`"egg" | "mon" | "shiny" | "berry"`，用 `ASSET_BASE` 拼接

- [ ] **Step 1: 写失败测试**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);

const row = {
  k: 36,
  layAt: Date.UTC(2026, 11, 1, 13, 14) + 4 * 3600e3,
  hatchAt: Date.UTC(2026, 11, 1, 13, 14) + 8 * 3600e3,
  speciesId: 133, speciesName: "伊布", parentName: "伊布",
  natural: { shiny: false, parent: { mon: { shiny: false } } },
  berry: { shiny: true, parent: { mon: { shiny: false } } },
  effective: { shiny: false, parent: { mon: { shiny: false } } },
  appliedByPending: false,
};

test("eggCell：喂果机会 = 红 + 果标", () => {
  const html = comp.eggCell(row);
  assert.match(html, /class="cell/);
  assert.match(html, /g-red/);
  assert.match(html, /class="berry"/);
  assert.doesNotMatch(html, /class="chk"/);
});

test("eggCell：已生效 = 果标 + 绿勾", () => {
  const html = comp.eggCell({ ...row, appliedByPending: true, effective: { ...row.berry } });
  assert.match(html, /class="chk"/);
});

test("actionBar：喂果文案带窗口", () => {
  const html = comp.actionBar({ kind: "feed", k: 36, at: row.layAt, windowStart: row.layAt - 4 * 3600e3, windowEnd: row.layAt, stock: 3 });
  assert.match(html, /喂 1 个靛莓果/);
  assert.match(html, /21:14–01:14/);
});

test("laidStrip 与 legend", () => {
  assert.match(comp.laidStrip([{ speciesId: 133, speciesName: "伊布", hatchAt: Date.now() + 60000, shiny: false }]), /蛋槽/);
  assert.match(comp.legend(), /普通亲本出闪/);
  assert.match(comp.legend(), /已生效/);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/components.test.js`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

结构照搬 `design/egg-tray.html` 的蛋格/图例/浮窗标记，但：

- 图标用 `assetUrl()` 生成；`chk` 圆点只在 `classify(row).appliedByPending` 时出现。
- `actionBar` 按 `state.kind` 输出 Spec §5.2 的七种文案；时间用 `view.formatWeekdayTime` / `formatClock`。
- `tooltip` 输出物种（闪光时用 shiny 图）、产出/孵化、亲本、两种概率（`view` 里没有概率格式化的，直接用百分比字符串）、喂果窗口。
- 所有构建器转义用户可见文本（沿用 `content.js` 现有的 `esc`，移到 components 内部）。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/components.test.js`
Expected: PASS（全部通过）

- [ ] **Step 5: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。

---

### Task 6: components — 按宝可梦结果卡

**Files:**
- Modify: `components.js`
- Modify: `tests/components.test.js`

**Interfaces:**
- Produces: `speciesCard(plan) -> string`（plan 为 Task 2 的 `PlanResult`）；`searchBox(query) -> string`；`quickChips(ids, pokemon) -> string`。

- [ ] **Step 1: 写失败测试**

```js
test("speciesCard：主数字、窗口、对比与不可产", () => {
  const plan = {
    ok: true, targetId: 133, targetName: "伊布", eggId: 133, eggName: "伊布", parentName: "伊布",
    naturalRate: 1 / 512, berryRate: 1 / 256, nextK: 36,
    firstNatural: { k: 2040, at: 1 },
    firstBerry: { k: 36, at: 2, windowStart: 0, windowEnd: 2 },
    shinyVariant: { naturalRate: 1 / 16, berryRate: 1 / 8, firstNatural: { k: 36, at: 2 } },
  };
  const html = comp.speciesCard(plan);
  assert.match(html, /伊布/);
  assert.match(html, /第 36 颗/);
  assert.match(html, /换成闪光亲本/);
  assert.match(html, /喂 1 个靛莓果/);
  assert.match(comp.speciesCard({ ok: false, error: "这只宝可梦不能产蛋" }), /不能产蛋/);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/components.test.js`
Expected: FAIL

- [ ] **Step 3: 实现**

- 主结果取 `firstBerry` 与 `firstNatural` 中更早的一个；喂果更早时主行显示“第 k 颗 · 时间”，下一行显示窗口，并附“不喂果：第 k 颗 · 日期”。
- 对比格：`换成闪光亲本：第 k 颗 · 时间`。
- 概率行：普通/闪光两组百分比。
- `plan.ok === false` 时只显示错误文案。
- `searchBox`：`<input placeholder="输入名字或图鉴号，如 伊布 / 133">`；`quickChips` 渲染当前可产物种。

- [ ] **Step 4: 跑测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/components.test.js`
Expected: PASS（全部通过）

- [ ] **Step 5: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。

---

### Task 7: content.js 重写 + styles.js + manifest + dev harness（时间视图跑通）

**Files:**
- Create: `styles.js`（CSS 字符串，UMD）
- Rewrite: `content.js`
- Modify: `manifest.json`（`js` 顺序与 `version`）
- Create: `dev/harness.html`
- Create: `dev/assets/items/mystery-egg.png`、`dev/assets/items/belue-berry.png`、`dev/assets/pokemon/art/still/298.png`、`dev/assets/pokemon/art/shiny/still/298.png`、`dev/assets/pokemon/art/still/172.png`（本地副本）

**Interfaces:**
- Consumes: `self.PokecatchEggEngine`、`self.PokecatchEggView`、`self.PokecatchEggComponents.create(view)`、`self.PokecatchEggStyles`。
- Produces: 一个可运行的面板；全局 `self.__eggLensAssetBase` 可覆盖图标基址。

- [ ] **Step 1: 写 `styles.js`**

把 `design/egg-tray.html` 的 `<style>` 内容搬进来（去掉 `transition` 与 `.showtip .eggwrap{transform:…}`），对外：

```js
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggStyles = factory();
})(typeof self !== "undefined" ? self : this, function () { return `...css...`; });
```

- [ ] **Step 2: 重写 `content.js` 的面板骨架与渲染**

- `mount()`：建 `#pokecatch-egg-lens-root` + shadow root；注入 `<style>`、悬浮按钮、面板（bar、seg、行动条容器、视图容器）。
- `render()`：`readSave()` → `engine.analyze(save, Date.now(), { lookahead: 60, scan: 3000 })`；时间视图渲染 `actionBar + laidStrip + tray + legend + footer`；重绘保留滚动位置。
- `tick()`：每 2 秒比较 `localStorage`；面板打开、页面可见，且存档签名（影响预测的字段）变化才重绘。
- 删除四标签实现。

- [ ] **Step 3: 更新 `manifest.json`**

```json
"version": "0.2.0",
"js": ["data.js", "engine.js", "view-model.js", "components.js", "styles.js", "content.js"]
```

- [ ] **Step 4: 创建 `dev/harness.html`**

同一目录下加载六个脚本；先按 `location.search` 的 `case` 写假存档到 `localStorage`，再加载脚本：

- `normal`：`laid: 36`，`items: {"belue-berry": 3}`，亲本 `[298, 132]`，`open.eggs: 4`
- `pending`：同上但 `bx: 1`
- `paused`：`eggs` 填满 4 颗，`hatchAt: now + i*1h`
- `no-ditto`：亲本只有 `[298]`
- `no-berries`：`items: {}`
- `no-save`：不写存档

在 `dev/assets/` 下按游戏的路径结构放本地副本：`items/mystery-egg.png`、`items/belue-berry.png`、`pokemon/art/still/298.png`、`pokemon/art/shiny/still/298.png`、`pokemon/art/still/172.png`（从 `design/assets/` 复制并改名）。页面内设置 `self.__eggLensAssetBase = "../dev"`。

- [ ] **Step 5: 手工验证（时间视图）**

Run: 在 `.claude/launch.json` 的 `design` 服务上打开 `/dev/harness.html?case=normal`
Expected:
- 面板打开后行动条显示「喂 1 个靛莓果 → … 这颗会闪」；
- 蛋盘至少 18 颗，第一颗 k=36 有红/金光与果标；
- 无 transition（悬停不缩放）、无 console 报错；
- `?case=pending` 时对应蛋的果标带绿勾；若扫描范围内还有更晚的喂果机会，行动条显示那一次（不是已生效的那颗），否则显示“待用 n/4”。

- [ ] **Step 6: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js` 全绿，且 Step 5 无报错。

---

### Task 8: 浮窗悬停/钉住 + 图片兜底

**Files:**
- Modify: `content.js`（事件、浮窗定位、error 捕获）

**Interfaces:**
- Consumes: `components.tooltip(row)`。

- [ ] **Step 1: 实现浮窗**

- shadow root 上委托 `pointerover`/`pointerout`，`event.target.closest(".cell")` 取 `data-k`，查 `analysis.timeline` 对应行。
- 浮窗是 shadow root 下唯一的 `.tip` 元素，`position: fixed`；锚点用蛋格的 `getBoundingClientRect()`，上方空间不足则翻到下方；左右夹在视口内。
- 点击蛋格钉住（`pinnedK`），再次点击或 `Esc` 取消；钉住时 `pointerout` 不关闭。
- 槽内蛋（`data-laid`）用简化浮窗：物种、是否闪、孵化时间、亲本（若 `egg.pa`），无概率与窗口。

- [ ] **Step 2: 图片兜底**

- 在 shadow root 上 `addEventListener("error", handler, true)`；`IMG` 失败时替换为 `<span class="img-fallback">` + 图鉴号或首字。
- 兜底徽章样式加进 `styles.js`。

- [ ] **Step 3: 手工验证**

在 harness 打开 `?case=normal`，并临时把 `__eggLensAssetBase` 改为 `"../nope"`：
Expected: 图标全部显示兜底徽章；悬停仍出浮窗；钉住后 `Esc` 关闭；浮窗不越过面板边缘；无动画。

- [ ] **Step 4: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js` 全绿；Step 3 通过。

---

### Task 9: 按宝可梦视图

**Files:**
- Modify: `content.js`（视图切换、搜索、结果渲染）

- [ ] **Step 1: 实现**

- 分段控件切换 `state.view`（`"time"` / `"species"`），重绘。
- 搜索框 `input` 事件：`view.searchSpecies(data.pokemon, query)`；命中唯一时调 `engine.planFor(save, id, Date.now(), { scan: 5000 })` 渲染 `speciesCard`；无命中显示“没有找到这只宝可梦”。
- 快捷项：`analysis.parents` 的蛋物种，点击填入搜索。
- 切换视图不重置搜索框内容。

- [ ] **Step 2: 手工验证**

harness 打开 `?case=normal` → 点「按宝可梦」→ 输入伊布/133：
Expected: 显示第 k 颗、时间、喂果窗口、两组概率、换成闪光亲本的对比；输入“百变怪”显示“不能产蛋”。

- [ ] **Step 3: 检查点**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js` 全绿；Step 2 通过。

---

### Task 10: README + 边界场景 + 最终验证

**Files:**
- Modify: `README.md`

- [ ] **Step 1: 更新 README**

- 功能改为：行动条、蛋盘、按宝可梦、待用果与库存。
- 数据来源加图标路径。
- 把“扩展不包含 fetch / XMLHttpRequest / WebSocket 或任何服务器请求”改为：“不向游戏接口发请求、不读改服务器数据；仅加载游戏自身的图片资源（蛋、宝可梦、靛莓果图标）。”
- 术语统一为靛莓果。

- [ ] **Step 2: 边界场景手工验证（harness）**

| case | 期望 |
|---|---|
| `no-save` | 面板显示“没有找到存档”，按钮仍在 |
| `no-ditto` | 行动条“没有可产蛋的亲本组合”；没有未来蛋 |
| `paused` | 行动条“蛋槽已满 · 等 … 后继续”；只显示蛋槽带 |
| `no-berries` | 行动条“靛莓果用完 · 最近一次机会 …”；蛋盘仍显示果标 |
| `pending` | 对应蛋绿勾；若有更晚机会行动条显示那一次，否则“待用 n/4” |
| `normal` | 全部正常 |

- [ ] **Step 3: 最终检查**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全绿。

手工：扩展重新加载后，面板无 console 报错；全程无 `fetch`/XHR/WebSocket；无任何 CSS 动画。

- [ ] **Step 4: 检查点**

完成。把结果与遗留项（若有）报告给用户。

---

## Self-Review 记录

- 规范覆盖：§5.1–5.6 → Task 5–9；§6 → Task 5/7；§7.1 → Task 1；§7.2 → Task 3/5；§8 → Task 1/2；§10 → Task 7/10；§11 → Task 10；§12 → Task 10。
- 类型一致性：`classify`、`actionState`、`planFor` 的字段在 Task 2/3/5 中同名；`PlanResult` 在 Task 2 定义、Task 6/9 消费。
- Review Focus 的五条分别落在 Task 2、Task 1/3、Task 8、Task 4、Task 1。
