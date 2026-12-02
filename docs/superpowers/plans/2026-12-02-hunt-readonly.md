# 巡猎只读预测 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在助手面板新增只读「巡猎」页，显示当前章节下一只普通野外闪还差多少场、落在第几个野外节点。

**Architecture:** 新增纯逻辑 `hunt.js`，从存档计算 `wildN`、闪光率、下一只闪编号和节点位置；`content.js` 增加只读页面与轮询入口；`components.js`/`styles.js` 负责渲染。无任何写操作或游戏点击。

**Tech Stack:** 原生 JavaScript、UMD、Chrome MV3 content script、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-02-hunt-readonly-design.md`

## Global Constraints

- 不修改存档、不调用游戏内部 API、不点击游戏按钮。
- 只预测**当前普通章节**的**下一只普通野外闪**；不做目标物种、跨章节或列表。
- 闪光公式：`Qs(\`${trainer.since}:${trainer.id}|wild|${N}|0\`) < min(1, min(1, 1/2048 × (地区图鉴集齐 ? 2 : 1)) × 闪光 buff)`。
- `wildN` 不存在时回退 `max(0, floor(stats.battles))`。
- 扫描上限 50000 场；超出显示「算不到」，不猜。
- 未捕获的游走神兽节点不计入普通野外；事件、传说区、战斗塔、联盟直接不可用。
- 所有用户可见文本用 `esc` 转义；不加内联事件或内联样式。
- 不提交 commit，除非用户明确要求。

## Review Focus

- **战斗中的节点偏移**：`adv.battle` 存在时当前节点已消耗，下一个节点从 `adv.node + 1` 开始；否则从 `adv.node` 开始。
- **游走节点计数**：`node.roamer` 只要该神兽还没在 `roam.caught` 里就跳过；到期、换章都不改变已生成节点，捕获后才按普通野外计数。
- **地区图鉴范围**：用 `REGIONS[regionKey]` 的闭区间逐只检查 `dex[id]`，不能只数已登记数量。
- **buff 到期**：`save.buffs.shiny.until <= now` 时倍率必须是 1；未知 buff key 不能假装加成。
- **wildN 回退**：`wildN` 缺失时与游戏一致地按 `stats.battles` 起算；`0` 是有效值，不能当成缺失。

---

### Task 1: 纯逻辑 `hunt.js`

**Files:**
- Create: `hunt.js`
- Test: `tests/hunt.test.js`

**Interfaces:**
- Consumes: `engine.js` 的 `qs` 与 `REGIONS`；`dex-source-data.js` 的 `chapters`（`{ name, region }[]`）。
- Produces:
  - `create({ qs, regions, chapters })`
  - `readWildN(save) -> { value: number, source: "wildN" | "battles" }`
  - `rateFor(save, regionKey, now) -> { base, regionBonus, buffMult, buffKey, rate }`
  - `nextShiny(save, now) -> { start, source, n, distance, rate, capped }`
  - `mapNode(save, distance, now) -> { available, reason?, inChapter, nodeIndex, ordinal, name, remaining }`
  - `analyze(save, now) -> { ok, reason?, chapterIndex, chapterName, regionKey, start, source, nextN, distance, rate, node, battleShiny }`
  - Constants: `SHINY_RATE = 1/2048`, `SCAN_LIMIT = 50000`, `SHINY_BUFFS = { "starf-berry": 2 }`

- [ ] **Step 1: Write failing tests**

Create `tests/hunt.test.js` with:

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../engine.js");
const { chapters } = require("../dex-source-data.js");
const huntModule = require("../hunt.js");

const NOW = Date.UTC(2026, 11, 2, 12, 0);
const SEED = { since: "2026-12-02", id: "00001" }; // qs("2026-12-02:00001|wild|36|0") < 1/2048

function makeHunt(overrides = {}) {
  return huntModule.create({
    qs: overrides.qs || engine.qs,
    regions: engine.REGIONS,
    chapters: overrides.chapters || chapters,
  });
}

function baseSave(overrides = {}) {
  return {
    trainer: { ...SEED },
    stats: { battles: 0 },
    dex: {},
    buffs: {},
    roam: { at: {} },
    adv: {
      chapter: 15,
      node: 0,
      nodes: [
        { type: "wild", name: "Route 42" },
        { type: "trainer" },
        { type: "wild", name: "Lake of Rage", roamer: 243 },
        { type: "item" },
        { type: "wild", name: "Route 43" },
        { type: "wild", name: "Route 44" },
      ],
      battle: null,
    },
    ...overrides,
  };
}
```

Tests must assert:

- `readWildN`：`{ wildN: 42 } -> { value: 42, source: "wildN" }`；缺失时 `stats.battles: 17 -> { value: 17, source: "battles" }`；`wildN: 0` 仍取 `0`。
- `rateFor`：基础 `1/2048`；kanto 1..151 全登记后 `regionBonus: 2`；`buffs.shiny = { key: "starf-berry", until: NOW + 1000 }` 时 `buffMult: 2`；到期后 `1`；两者叠加 `rate === 4/2048`。
- `nextShiny`：`wildN: 30` 时返回 `n: 36, distance: 6`；用 `engine.qs` 断言 `roll(35) >= rate` 且 `roll(36) < rate`；`wildN: 36` 时 `distance: 0`。
- `nextShiny` 上限：注入 `qs: () => 0.5` 时 `capped: true`。
- `mapNode`：`roam.caught` 不含 243 时，distance `0 -> nodeIndex 0 / ordinal 1 / name "Route 42" / remaining 3`；distance `1 -> nodeIndex 4 / name "Route 43"`；distance `2 -> nodeIndex 5 / name "Route 44"`；distance `3 -> inChapter: false / remaining 3`。
- `mapNode` 游走到期/捕获：`roam.at[243].until = NOW - 1` 仍跳过该节点；`roam.caught = [243]` 时按普通野外计数，distance `1 -> name "Lake of Rage"`。
- `mapNode` 战斗中：`adv.battle = { kind: "wild" }`、`adv.node = 0` 时从索引 1 开始，distance `0` 落在 `Route 43`（roamer 仍在本章时）。
- `mapNode` 特殊模式：`adv.event = {}` 返回 `{ available: false, reason: "special" }`。
- `analyze`：`wildN: 35` 返回 `ok: true`、`chapterName`、`regionKey: "johto"`、`start: 35`、`source: "wildN"`、`nextN: 36`、`distance: 1`、`node.name: "Route 43"`。
- `analyze`：无存档/无 `adv`/特殊模式/`battle.enemies[0].shiny` 的 `battleShiny` 标志。

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/hunt.test.js`

Expected: FAIL with `Cannot find module '../hunt.js'`.

- [ ] **Step 3: Implement `hunt.js`**

Follow the UMD pattern used by `roam.js`. Key implementation decisions:

- `readWildN(save)` uses `Number.isFinite(save.wildN)` (not `+`) so `null` is missing and `0` is valid.
- `regionDexComplete(save, regionKey)` loops `regions[regionKey]` inclusive and checks `save.dex?.[id]` truthy.
- `rateFor` returns the factors and final `rate`; unknown buff keys yield `buffMult: 1`.
- `nextShiny` scans `N` from `start` to `start + SCAN_LIMIT` inclusive; `roll = qs(`${seed}|wild|${N}|0`)`.
- `mapNode`:
  - no `adv`/`nodes` → `{ available: false, reason: "no-adventure" }`
  - `adv.event || adv.zone || adv.tower || adv.league` → `{ available: false, reason: "special" }`
  - `startIndex = clamp(adv.node ?? 0, 0, nodes.length) + (adv.battle ? 1 : 0)`
  - skip non-`wild`; skip free roamer nodes; count the rest; `ordinal` is 1-based from `startIndex`.
  - `remaining` is the total consuming wild nodes from `startIndex` to the end, even when the target is beyond the chapter.
- `analyze` composes them; special modes and scan limit return `ok: false` with `reason`.
- Export `{ create, SHINY_RATE, SCAN_LIMIT, SHINY_BUFFS }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/hunt.test.js`

Expected: PASS, all hunt tests green.

---

### Task 2: 巡猎面板组件

**Files:**
- Modify: `components.js`（在返回对象中加入 `huntPanel`）
- Create: `tests/hunt-components.test.js`

**Interfaces:**
- Consumes: `esc` inside `components.js`；不依赖 view-model。
- Produces: `huntPanel(model)`，model 由 `content.js` 构造：
  ```js
  {
    ok, reason, message,
    chapterLabel, battleShiny, distanceText, nodeText,
    rateText, rateNote, sourceText, note
  }
  ```

- [ ] **Step 1: Write failing component tests**

Create `tests/hunt-components.test.js`:

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);
```

Tests:

- `ok` 模型包含 `data-state="ok"`、`当前`、`城都 · 愤怒之湖`、`还差 37 场普通野外`、`往后第 9 个野外节点 · 愤怒之湖`、`1/2048`、`图鉴集齐 ×2 · 星桃果 ×2 → 1/512`、`只做预测，不会点击游戏。`
- `battleShiny: true` 包含 `当前这只就是闪`。
- `node inChapter:false` 的文案原样显示「本章还剩 12 场普通野外，下一只闪在更后面」。
- 状态模型（`ok:false`）分别包含 `没有找到存档`、`巡猎只在普通章节有效`、`5 万场内没有算到闪光`。
- 转义：`chapterLabel: '<img src=x onerror=1>'` 输出 `&lt;img`，且 HTML 不含 `onerror=` 或 ` style=`。
- 空模型不抛错。

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/hunt-components.test.js`

Expected: FAIL with `comp.huntPanel is not a function`.

- [ ] **Step 3: Implement `huntPanel`**

Add the function near `roamPanel` and export it. Use only `esc` and string concatenation; no inline event/style.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/hunt-components.test.js`

Expected: PASS.

---

### Task 3: 面板接线、样式与 manifest

**Files:**
- Modify: `content.js`
- Modify: `styles.js`
- Modify: `manifest.json`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `self.PokecatchHunt.create({ qs, regions, chapters })`、`components.huntPanel(model)`.
- Produces: `screen === "hunt"`、`.hunt-view`、菜单按钮 `data-act="show-hunt"`。

- [ ] **Step 1: Write failing wiring tests**

Create `tests/wiring.test.js`:

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "styles.js"), "utf8");
```

Assert:

- `manifest.content_scripts[0].js` includes `"hunt.js"` and its index is before `"content.js"`.
- `content.js` contains `PokecatchHunt.create`, `show-hunt`, `renderHunt`, `.hunt-view`, and `screen === "hunt"`.
- `styles.js` contains `.hunt-view` and `.hunt-next`.
- `styles.js` still has no `animation:` / `transition:` / `@keyframes`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/wiring.test.js`

Expected: FAIL on `hunt.js` missing from manifest.

- [ ] **Step 3: Implement wiring**

`content.js`:

- 在 `roam` 初始化后新增：
  ```js
  const hunt = self.PokecatchHunt.create({
    qs: self.PokecatchEggEngine.qs,
    regions: self.PokecatchEggEngine.REGIONS,
    chapters: self.PokecatchDexSourceData.chapters,
  });
  ```
- 新增 `let lastHuntKey = "";`。
- 新增 `huntModel(save)`：调用 `hunt.analyze(save, Date.now())`，把结果转成组件模型；地区名用 `dexRegions[regionKey]`，buff 名用 `"starf-berry" -> "星桃果"`；错误状态给出原因文案。
- 新增 `renderHunt(save)`：`JSON.stringify(model)` 与 `lastHuntKey` 比较，写入 `.hunt-view`。
- `render()` 增加 `else if (screen === "hunt") renderHunt(save);`。
- `showScreen()` 增加标题 `"巡猎"`、`.hunt-view` 显隐、焦点回到返回键。
- mount HTML 增加菜单按钮与 `<div class="hunt-view" hidden></div>`。
- 点击 switch 增加 `case "show-hunt": showScreen("hunt"); break;`。
- `tick()` 增加 `else if (screen === "hunt") renderHunt(changed ? parseSave(text) : lastSave);`。

`styles.js`：

- 在 roam 样式后追加 `.hunt-view`、`.hunt`、`.hunt-chapter`、`.hunt-next`、`.hunt-node`、`.hunt-rate`、`.hunt-source`、`.hunt-note`、`.hunt-empty`、`.hunt-current`；复用现有颜色变量，不加动画/过渡。

`manifest.json`：

- `js` 数组在 `"roam.js"` 后、`"content.js"` 前加入 `"hunt.js"`。

- [ ] **Step 4: Run tests**

Run: `node --test tests/wiring.test.js tests/hunt-components.test.js tests/hunt.test.js`

Expected: PASS.

---

### Task 4: 开发预览与验证

**Files:**
- Local only (ignored, not committed): `dev/hunt-harness.html`

- [ ] **Step 1: Add a hunt fixture**

在 `dev/hunt-harness.html` 的 save 中加入：

```js
adv: {
  chapter: 15,
  node: 0,
  nodes: [
    { type: "wild", name: "Route 42" },
    { type: "trainer" },
    { type: "wild", name: "Lake of Rage", roamer: 243 },
    { type: "item" },
    { type: "wild", name: "Route 43" },
    { type: "wild", name: "Route 44" },
  ],
  battle: null,
},
wildN: 30,
stats: { battles: 0 },
```

并加一个 `?case=hunt` 分支：写入该存档，在自动打开面板后点击 `[data-act="show-hunt"]`，让预览直接停在巡猎页。

- [ ] **Step 2: Add script tag**

在 `view-model.js` 前或后加入 `<script src="../hunt.js"></script>`，确保在 `content.js` 之前。

- [ ] **Step 3: Run full test suite**

Run: `node --test tests/*.test.js`

Expected: PASS, all tests green.

- [ ] **Step 4: Preview**

用本地静态服务器打开 `/dev/hunt-harness.html?case=hunt`，确认：

- 页面显示当前章节、距离、节点、闪光率。
- 只读提示存在，没有按钮会改变游戏状态。
- 切换 `?case=no-save` 时显示「没有找到存档」。

- [ ] **Step 5: Report, do not commit**

汇报改动文件、测试结果和预览结果。除非用户明确要求，不执行 `git commit`。

---

## Self-Review

- Spec coverage：目标、公式、节点映射、边界、只读约束、测试与预览均有对应任务。
- Step scan：每个测试步骤给出断言；实现步骤给出签名与关键分支；没有「处理边界」这类空话。
- Type consistency：`readWildN`、`rateFor`、`nextShiny`、`mapNode`、`analyze` 的返回字段在 Task 1/2/3 中保持一致。
- Review Focus：战斗偏移、游走计数、地区图鉴范围、buff 到期、wildN 回退均在 Task 1 的测试中覆盖。
- Proportion：计划只描述接口和测试，不抄实现。
