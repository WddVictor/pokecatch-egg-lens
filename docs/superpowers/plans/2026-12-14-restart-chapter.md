# 重开本章按钮 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在助手一级菜单加一个点击即重开当前章节的按钮，并复用游走挂机已有的游戏点击流程。

**Architecture:** 新增一个纯函数模块 `chapter-restart.js` 判断能否重开；`content.js` 把现有 `restartChapter` 拆成通用 `performChapterRestart`，游走挂机和手动按钮共用。菜单按钮只负责读取存档、调用拒绝原因、执行点击和失败提示。

**Tech Stack:** Chrome 扩展 content script、原生 DOM、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-14-restart-chapter-button-design.md`

> 后续布局调整（已确认）：重开本章改为菜单第 8 个普通图标，与其它图标同尺寸；后台运行移到标题栏，使用显示器图标 + 状态点。

## Global Constraints

- 点击立即执行；不弹二次确认，不显示成功提示。
- 按钮始终可点，不置灰；不能重开时用浮层提示原因。
- 只点击游戏自己的 `#chapter-btn`、`.mp-row[data-ch]`、`.mp-restart[data-restart]`；不写存档。
- mega/区域、活动、联盟、战斗塔不支持重开。
- 用户可见功能升版本：`0.44.0 → 0.45.0`。
- 生成数据必须通过 `dev/` 下的提取器生成，不手改。

## Review Focus

- 游走挂机正在重开时手动点按钮：不能和挂机抢 DOM；提示先停止挂机。
- 游戏在活动/区域/联盟/战斗塔：按钮仍可点，但必须明确提示游戏不提供「重新开始」。
- 地图已打开或不在冒险页：流程要先回到冒险页再打开章节地图。
- 找不到 `.mp-restart`：不能静默；提示具体原因。
- 连续点击按钮：忙碌标记挡住第二次执行，但不把按钮置灰。

---

### Task 1: 重开拒绝原因模块

**Files:**
- Create: `chapter-restart.js`
- Test: `tests/chapter-restart.test.js`

**Interfaces:**
- Produces: `self.PokecatchChapterRestart.refusal(save, state) -> string | null`
- `state` 可含 `roamRunning`、`roamRestarting`。

- [ ] **Step 1: Write the failing test**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { refusal } = require("../chapter-restart.js");

test("正常章节允许重开", () => {
  assert.equal(refusal({ adv: { chapter: 12 } }), null);
});

test("没有存档或章节", () => {
  assert.match(refusal(null), /存档/);
  assert.match(refusal({ adv: {} }), /章节/);
});

test("挂机中优先提示停止挂机", () => {
  assert.match(refusal({ adv: { chapter: 1 } }, { roamRunning: true }), /停止游走挂机/);
});

test("活动、区域、联盟、战斗塔分别给出原因", () => {
  assert.match(refusal({ adv: { chapter: 1, event: {} } }), /活动/);
  assert.match(refusal({ adv: { chapter: 1, zone: {} } }), /区域/);
  assert.match(refusal({ adv: { chapter: 1, league: {} } }), /联盟/);
  assert.match(refusal({ adv: { chapter: 1, tower: {} } }), /战斗塔/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/chapter-restart.test.js`
Expected: FAIL because `../chapter-restart.js` does not exist.

- [ ] **Step 3: Implement `refusal` in `chapter-restart.js`**

Use the UMD wrapper style used by `save-signature.js`; export `{ refusal }`. Return the exact strings from the spec.

- [ ] **Step 4: Run test to verify it passes**

Run: `TZ=Asia/Shanghai node --test tests/chapter-restart.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add chapter-restart.js tests/chapter-restart.test.js
git commit -m "feat: add chapter restart refusal model"
```

### Task 2: 通用重开流程与手动入口

**Files:**
- Modify: `content.js`
- Modify: `manifest.json`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `self.PokecatchChapterRestart.refusal`
- Produces: `performChapterRestart(chapter, { alive, log }) -> Promise<{ ok, message?, cancelled? }>`
- Produces: `restartCurrentChapter() -> Promise<void>`

- [ ] **Step 1: Add `chapter-restart.js` before `content.js` in manifest**

- [ ] **Step 2: Extract `performChapterRestart` from `restartChapter`**

Keep the same selectors and waits. `alive()` defaults to `() => true`; `log` is optional. Return `{ ok: true }`, `{ ok: false, message }`, or `{ ok: false, cancelled: true }`.

- [ ] **Step 3: Keep roam behavior**

`restartChapter(chapter, session)` wraps `performChapterRestart` with `alive: () => roamBot.running && roamBot.session === session` and `log: (message) => roamLog(message, "error")`; return `.ok`.

- [ ] **Step 4: Add `restartCurrentChapter`**

Read save, call `chapterRestart.refusal(save, { roamRunning: roamBot.running, roamRestarting: roamBot.restarting })`. If reason, `showDexToast(reason, 4000)` and return. Otherwise call `performChapterRestart(save.adv.chapter)`; on `{ ok: false, message }` call `showDexToast(message, 4000)`. Use a module-level `restartBusy` guard.

- [ ] **Step 5: Extend `showDexToast` with default duration**

`function showDexToast(text, durationMs = 2000)` so existing calls keep 2s.

- [ ] **Step 6: Wire the click branch**

Add `case "restart-chapter": void restartCurrentChapter(); break;` in the `[data-act]` switch.

- [ ] **Step 7: Add wiring assertions**

```js
test("wiring：重开本章复用章节重开流程", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("chapter-restart.js") >= 0);
  assert.ok(scripts.indexOf("chapter-restart.js") < scripts.indexOf("content.js"));
  assert.match(content, /PokecatchChapterRestart/);
  assert.match(content, /performChapterRestart/);
  assert.match(content, /restartCurrentChapter/);
  assert.match(content, /case "restart-chapter":/);
  assert.match(content, /\.mp-restart\[data-restart=/);
});
```

- [ ] **Step 8: Run the targeted tests**

Run: `TZ=Asia/Shanghai node --test tests/chapter-restart.test.js tests/wiring.test.js`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add content.js manifest.json tests/wiring.test.js
git commit -m "feat: reuse chapter restart flow from content script"
```

### Task 3: 一级菜单按钮

**Files:**
- Modify: `content.js`
- Modify: `styles.js`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `restartCurrentChapter()`

- [ ] **Step 1: Add the menu button after the background status**

```html
<button class="assistant-choice assistant-restart" data-act="restart-chapter" type="button">
  ${assistantIcon('<path d="M20 11a8 8 0 1 0-2.4 5.7"/><path d="M20 4v7h-7"/>')}
  <span>重开本章</span>
</button>
```

- [ ] **Step 2: Add the row style**

`.assistant-restart` spans `1 / -1`, switches to row layout, left-aligns text, removes `aspect-ratio`, and uses `min-height:40px`.

- [ ] **Step 3: Add wiring/style assertions**

Assert `data-act="restart-chapter"`, `重开本章`, and `/\.assistant-restart/`.

- [ ] **Step 4: Run targeted tests**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/styles.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content.js styles.js tests/wiring.test.js
git commit -m "feat: add restart chapter menu action"
```

### Task 4: 客户端元数据、README 与版本

**Files:**
- Modify: `README.md`
- Modify: `dev/README.md`
- Modify: `tests/battle-data.test.js`
- Modify: `manifest.json`

**Interfaces:**
- None.

- [ ] **Step 1: Update client pins**

`v0.6.233`; client SHA `b2c3cb2405f4a3fe460ae417908061c1e770ca2077fdbe1ad1e17d421d6a4356`; language SHA `595c3dbd0263abf64a445d130742919fdab97253da83e6cfee84240d04ec4c53`.

- [ ] **Step 2: Add the feature to README**

Add a **重开本章** bullet and update the menu description from two rows to include the bottom row.

- [ ] **Step 3: Bump the version**

`manifest.json`: `0.44.0 → 0.45.0`; README current version to `0.45.0`.

- [ ] **Step 4: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: all tests pass, 2 existing skips allowed.

- [ ] **Step 5: Commit**

```bash
git add README.md dev/README.md tests/battle-data.test.js manifest.json battle-data.js data.js dex-habitat-data.js dex-source-data.js dex-wild-data.js quest-data.js
git commit -m "feat: add restart chapter button and sync client data"
```
