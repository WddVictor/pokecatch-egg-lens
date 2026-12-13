# 章节循环批量设置 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在助手面板中加入「循环」页，读取当前循环，按 `全局索引|章节名` 批量清空并设置游戏原生循环开关。

**Architecture:** 新增纯逻辑模块 `loop-chapters.js` 负责解析、校验、联盟键映射和当前循环描述；`components.js` 只生成循环列表/预览 HTML；`content.js` 负责面板状态、地图定位和应用状态机，应用时只点击游戏原生 `.pg-loop`。不写存档，不调用游戏内部 API。

**Tech Stack:** Chrome MV3 content script、原生 JavaScript、`node:test`、现有 Shadow DOM 面板和样式文件。

**Spec:** `docs/superpowers/specs/2026-12-13-loop-chapter-batch-design.md`

**Status:** Implemented and verified on 2026-12-13.

## Global Constraints

- 版本从 `0.41.0` 升到 `0.42.0`，同时更新 `manifest.json`、README 和 wiring 测试。
- 全局章节索引沿用存档的 `0–101`；地区内编号由 `dex-source-data.js` 的章节顺序推导。
- 输入标题固定为「章节列表」；每行固定为 `全局索引|章节名`。
- 不新增剪贴板按钮、解释性提示或应用成功后的状态提示。
- 当前循环行可点击；普通章节用地图定位，联盟循环定位到对应地区的联盟行。只定位，不出发、不重开。
- 应用前完成全量校验；名字不匹配、索引不存在、未解锁或当前循环里有未知条目时，不触碰游戏状态。
- 联盟章节（`dex-wild-data.chapters[index].league`）映射到 `L` / `L:<地区>`，按整段联盟循环处理。
- 全程只点击游戏原生地区标签、章节行和 `.pg-loop`，不写 localStorage，不调用游戏 API。
- UI 单列、无动画、无 transition、无 blur；沿用现有面板样式和中文文案。
- 测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。
- 不创建 git commit；用户没有要求提交。

## Review Focus

- 输入 `83|错误名字`、越界索引或未解锁章节时，应用按钮禁用且不会打开地图或点击任何循环开关。
- 当前循环包含 `L:unova` 时，显示为联盟循环，清空时点 `data-ch="L"` 行里的 `data-loop="L:unova"`，不能按普通章节处理。
- 输入同一联盟地区的多个章节时合并为一个联盟循环，预览说明输入索引，不重复点击。
- 当前循环行点击后能定位地图行；游走挂机运行中拒绝跳转，不改变面板或循环。
- 保存 tick 到达时不会覆盖正在编辑的 textarea 内容，也不会把已输入内容清空。
- 应用中途找不到按钮时停止并显示错误，不继续点击，也不写存档。

---

### Task 1: 纯循环章节模型

**Files:**
- Create: `loop-chapters.js`
- Test: `tests/loop-chapters.test.js`

**Interfaces:**
- Produces: `self.PokecatchLoopChapters.create({ chapters, wildChapters, regionNames })`
- Produces: `parse(text, save) -> { rows, errors }`
- Produces: `current(save) -> rows`
- Produces: `plan(currentRows, targetRows) -> { clear, set, regions, unknown }`
- Produces: `chapterAt(index) -> row | null`
- Produces: `loopKeyOf(index) -> string | null`
- Produces: `describeKey(key) -> row | null`
- Row shape: `{ key, kind, badge, name, detail, regionKey, regionName, localIndex, league, indices, sortIndex, jump }`

- [ ] **Step 1: Write the failing model tests**

Add `tests/loop-chapters.test.js` using synthetic chapters:

```js
const chapters = [
  { name: "灰色徽章", region: "kanto" },
  { name: "四天王：科拿", region: "kanto" },
  { name: "联盟冠军", region: "kanto" },
  { name: "虫虫徽章", region: "unova" },
  { name: "四天王：婉龙", region: "unova" },
  { name: "联盟冠军", region: "unova" },
];
const wildChapters = [{}, { league: true }, { league: true }, {}, { league: true }, { league: true }];
const regionNames = { kanto: "关都", unova: "合众" };
```

Assertions must cover:

```js
assert.equal(model.chapterAt(3).localIndex, 1);
assert.equal(model.loopKeyOf(1), "L");
assert.equal(model.loopKeyOf(4), "L:unova");
const parsed = model.parse("3|虫虫徽章\n4|四天王：婉龙\n5|联盟冠军", { adv: { unlocked: 5 } });
assert.equal(parsed.errors.length, 0);
assert.equal(parsed.rows.length, 2);
assert.equal(parsed.rows[0].detail, "合众 · 第1章");
assert.equal(parsed.rows[1].key, "L:unova");
assert.deepEqual(parsed.rows[1].indices, [4, 5]);
assert.equal(parsed.rows[1].name, "联盟循环");
assert.match(model.parse("3|错误名字", { adv: { unlocked: 5 } }).errors[0], /不是「虫虫徽章」/);
assert.match(model.parse("9|不存在", { adv: { unlocked: 5 } }).errors[0], /不存在/);
assert.match(model.parse("4|四天王：婉龙", { adv: { unlocked: 3 } }).errors[0], /尚未解锁/);
assert.deepEqual(model.current({ adv: { loops: [3, "L:unova"] } }).map(row => row.key), ["3", "L:unova"]);
assert.equal(model.current({ adv: { loops: [3, "L:unova"] } })[1].detail, "合众 · 整段联盟");
assert.equal(model.current({ adv: { loops: ["bogus"] } })[0].kind, "unknown");
```

Also assert `plan`:

```js
const plan = model.plan(
  model.current({ adv: { loops: [3, "L:unova"] } }),
  model.parse("4|四天王：婉龙", { adv: { unlocked: 5 } }).rows,
);
assert.deepEqual(plan.clear.map(row => row.key), ["3", "L:unova"]);
assert.deepEqual(plan.set.map(row => row.key), ["L:unova"]);
assert.deepEqual(plan.regions, ["unova"]);
```

- [ ] **Step 2: Run the failing test**

Run: `node --test tests/loop-chapters.test.js`

Expected: FAIL because `loop-chapters.js` does not exist.

- [ ] **Step 3: Implement `loop-chapters.js`**

Use the project UMD pattern:

```js
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchLoopChapters = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function create({ chapters = [], wildChapters = [], regionNames = {} } = {}) { /* ... */ }
  return { create };
});
```

Implementation decisions:

- Derive each region start from the first chapter with that `region`.
- `league` comes from `wildChapters[index]?.league === true`.
- League key: `region === "kanto" ? "L" : "L:" + region`.
- `parse` accepts `|`, `｜`, comma, tab or whitespace after the integer; ignores blank lines and `#` comments.
- `parse` checks `Number.isInteger(index)`, `0 <= index < chapters.length`, exact chapter name, and `index <= unlocked`, where `unlocked = save?.adv?.unlocked ?? save?.adv?.chapter ?? 0`.
- Deduplicate by `loopKey`; for league rows keep every input index in `indices` and use detail `合众 · 输入 4、5`.
- `current` reads `save?.adv?.loops`; unknown keys produce `{ kind: "unknown", badge: String(key), name: "未知循环", detail: "存档里无法识别", jump: null }`.
- `plan` returns every current row with a jump in `clear`, every target row in `set`, and the unique region list.

- [ ] **Step 4: Run the model tests**

Run: `node --test tests/loop-chapters.test.js`

Expected: PASS.

---

### Task 2: 循环面板 HTML 与样式

**Files:**
- Modify: `components.js`
- Modify: `styles.js`
- Test: `tests/loop-components.test.js`

**Interfaces:**
- Consumes: row shape from Task 1.
- Produces: `components.loopCurrent(rows, busy = false) -> string`
- Produces: `components.loopPreview(rows) -> string`
- Produces: `components.loopErrors(errors) -> string`

- [ ] **Step 1: Write failing component/style tests**

Add `tests/loop-components.test.js`:

```js
const comp = require("../components.js").create(require("../view-model.js"));
const styles = require("../styles.js");
const rows = [
  { key: "83", kind: "chapter", badge: "83", name: "巨人洞窟", detail: "合众 · 第18章",
    regionKey: "unova", regionName: "合众", localIndex: 18, league: false,
    indices: [83], sortIndex: 83, jump: { kind: "chapter", regionKey: "unova", chapter: 83 } },
  { key: "L:unova", kind: "league", badge: "L:unova", name: "联盟循环",
    detail: "合众 · 整段联盟", regionKey: "unova", regionName: "合众",
    localIndex: null, league: true, indices: [77], sortIndex: 77,
    jump: { kind: "league", regionKey: "unova", key: "L:unova" } },
];
```

Assert:

```js
const current = comp.loopCurrent(rows);
assert.match(current, /data-loop-jump="chapter"[^>]*data-region="unova"[^>]*data-ch="83"/);
assert.match(current, /data-loop-jump="league"[^>]*data-loop-key="L:unova"/);
assert.match(current, /巨人洞窟/);
assert.match(current, /合众 · 第18章/);
assert.match(current, /联盟循环/);
assert.match(comp.loopCurrent(rows, true), /disabled/);
assert.match(comp.loopPreview(rows), /L:unova/);
assert.match(comp.loopPreview(rows), /合并/);
assert.match(comp.loopErrors(["索引 83 是「巨人洞窟」，不是「X」"]), /索引 83/);
assert.doesNotMatch(comp.loopPreview([]), /data-loop-jump/);
assert.match(styles, /\.loop-view/);
assert.match(styles, /\.loop-row/);
assert.match(styles, /\.loop-index\.league/);
assert.doesNotMatch(styles, /\banimation\s*:/);
assert.doesNotMatch(styles, /\btransition\s*:/);
```

- [ ] **Step 2: Run the failing tests**

Run: `node --test tests/loop-components.test.js`

Expected: FAIL because `loopCurrent`, `loopPreview`, `loopErrors` and styles are missing.

- [ ] **Step 3: Implement component helpers**

Add to the object returned by `components.js`:

- `loopCurrent(rows, busy)` renders a single-column list. Each jumpable row is a `<button type="button" class="loop-row loop-row-link" data-loop-jump="..." ...>`; unknown rows are non-clickable `<div>`. Add `disabled` when `busy`.
- `loopPreview(rows)` renders `<div class="loop-preview-list">`; league rows show `合并`.
- `loopErrors(errors)` returns `""` for no errors, otherwise `<ul>...`.
- Use the existing `esc` helper for text and attributes; no inline handlers, styles, or animation.

- [ ] **Step 4: Add styles**

Add `.loop-view`, `.loop-section`, `.loop-list`, `.loop-row`, `.loop-row-link`, `.loop-index`, `.loop-index.league`, `.loop-main`, `.loop-tag`, `.loop-empty`, `.loop-input`, `.loop-preview-list`, `.loop-error`, `.loop-apply` and related selectors. Use the existing `--panel`, `--line`, `--text`, `--muted`, `--dim`, `--gold`, `--green`, `--red` variables. Keep a single-column grid.

Also add:

```css
.panel[data-screen="loop"]{width:min(360px,calc(100vw - 36px))}
```

- [ ] **Step 5: Run component/style tests**

Run: `node --test tests/loop-components.test.js tests/styles.test.js`

Expected: PASS.

---

### Task 3: 面板接线、地图定位与原生循环应用

**Files:**
- Modify: `manifest.json`
- Modify: `content.js`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `self.PokecatchLoopChapters.create(...)`.
- Consumes: `components.loopCurrent`, `components.loopPreview`, `components.loopErrors`.
- Produces: `showScreen("loop")`, `renderLoop(save)`, `renderLoopPreview(save)`, `applyLoops()`.
- Produces: `openLeagueOnMap(regionKey, loopKey, label)`.
- Produces: `loopJumpToMap` interaction via `[data-loop-jump]`.

- [ ] **Step 1: Add wiring tests**

Extend `tests/wiring.test.js` with a test covering:

```js
const scripts = manifest.content_scripts[0].js;
assert.ok(scripts.indexOf("loop-chapters.js") >= 0);
assert.ok(scripts.indexOf("loop-chapters.js") < scripts.indexOf("content.js"));
assert.match(content, /PokecatchLoopChapters\.create/);
assert.match(content, /case "show-loop": showScreen\("loop"\)/);
assert.match(content, /class="loop-view"/);
assert.match(content, /data-loop-jump/);
assert.match(content, /async function applyLoops/);
assert.match(content, /openLeagueOnMap/);
assert.match(content, /\.pg-loop/);
assert.match(content, /aria-checked/);
assert.match(content, /function renderLoop/);
assert.match(content, /loopInput/);
assert.doesNotMatch(content, /navigator\.clipboard/);
assert.match(styles, /\.loop-view/);
assert.match(styles, /\.loop-row/);
```

- [ ] **Step 2: Run the failing wiring test**

Run: `node --test tests/wiring.test.js`

Expected: FAIL on the new loop assertions.

- [ ] **Step 3: Register the model and create the panel shell**

Add `loop-chapters.js` after `dex-wild-data.js` in `manifest.json`. In `content.js`:

- Create `loopModel = self.PokecatchLoopChapters.create({ chapters: self.PokecatchDexSourceData.chapters, wildChapters: self.PokecatchWildData.chapters, regionNames: dexRegions })`.
- Add `let loopInput = ""; let loopBusy = false; let loopError = "";`.
- Add the menu button `<button class="assistant-choice" data-act="show-loop">` with a two-arrow SVG and `<span>循环</span>`.
- Add `.loop-view` markup with:
  - `.loop-current-head` + count
  - `.loop-current`
  - `.loop-import-head` `<h2>章节列表</h2>`
  - `<textarea class="loop-input" placeholder="83|巨人洞窟" spellcheck="false">`
  - preview head + `.loop-preview`
  - `.loop-errors` hidden
  - `<button class="loop-apply" type="button" disabled>清空旧循环并应用</button>`
- Show/hide `.loop-view` in `showScreen`; title `循环`; include `loop` in `render()` and `tick()`.

- [ ] **Step 4: Implement rendering and input handling**

- `renderLoop(save)` sets current rows and count, preserves `.loop-input.value` from `loopInput`, and calls `renderLoopPreview(save)`.
- `renderLoopPreview(save)` calls `loopModel.parse(loopInput, save)`, renders preview/errors, combines `parse.errors` with `loopError`, and sets `loop-apply.disabled = loopBusy || errors.length > 0 || rows.length === 0`.
- Add an `input` listener on `.loop-input` that updates `loopInput`, clears `loopError`, and only re-renders preview. Do not replace the textarea.
- Add `.loop-apply` click handler calling `applyLoops()`.
- Add `data-loop-jump` click handler:
  - chapter: `openChapterOnMap(region, Number(ch), label)`
  - league: `openLeagueOnMap(region, loopKey, label)`

- [ ] **Step 5: Implement map row opening and apply state machine**

Refactor `openChapterOnMap` to use a shared `openMapRow({ regionKey, selector, label })` helper. Keep the existing roam/jumping refusal and "面板保持打开" behavior. Add `openLeagueOnMap` using selector `.mp-row[data-ch="L"]`.

`applyLoops()` must:

1. Re-read `readSave()`; if no save, set `loopError` and return.
2. Parse `loopInput`; if errors or no rows, return without touching game state.
3. Read current rows; if any has `kind === "unknown"`, set `loopError = "当前循环里有无法识别的条目"` and return.
4. Set `loopBusy = true`, render disabled state.
5. Open map via `#tabs [data-screen="map"]`, wait for `#screen-map.active`.
6. For each current row in `loopModel.plan(current, rows).clear`, open its region and click the matching `.pg-loop` only if `aria-checked === "true"`; wait until `adv.loops` no longer includes the key.
7. For each target row in `plan.set`, open its region and click the matching `.pg-loop` only if `aria-checked !== "true"`; wait until `adv.loops` includes the key.
8. Use selectors:
   - chapter: `.mp-row[data-ch="<index>"] .pg-loop[data-loop="<index>"]`
   - league: `.mp-row[data-ch="L"] .pg-loop[data-loop="<key>"]`
9. On any timeout/missing region/missing row/state mismatch: throw, set `loopError`, stop clicking.
10. `finally`: `loopBusy = false`, render current rows and preview from `readSave()`. Do not show a success message.

- [ ] **Step 6: Run wiring and model tests**

Run: `node --test tests/loop-chapters.test.js tests/loop-components.test.js tests/wiring.test.js`

Expected: PASS.

---

### Task 4: Version, README, and full verification

**Files:**
- Modify: `manifest.json`
- Modify: `README.md`
- Modify: `tests/wiring.test.js` if the version assertion needs an explicit loop feature check

**Interfaces:**
- Consumes: all prior tasks.
- Produces: `0.42.0`, documented menu and behavior.

- [ ] **Step 1: Bump the version**

Change `manifest.json` `version` from `0.41.0` to `0.42.0`. Update the README line:

```md
- 当前版本：`0.42.0`（`manifest.json` 是唯一来源；`tests/wiring.test.js` 会校验这里与本文件一致）。
```

- [ ] **Step 2: Update README behavior**

Add «循环» to the installation/menu list and usage section. State:

- 输入一行一个 `全局索引|章节名`。
- 应用会清空旧循环并设置新循环；名字、索引或解锁状态不匹配时不动游戏。
- 当前循环行可点击定位；普通章节定位到章节行，联盟循环定位到联盟行。
- 只设置循环，不点继续/出发；不写存档。

- [ ] **Step 3: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`

Expected: all tests pass, 0 failures.

- [ ] **Step 4: Review the final diff**

Run: `git diff --check` and `git diff --stat`.

Expected: no whitespace errors; only the planned source, test, README, manifest and docs files are changed.
