# 游戏脚本自动准备 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 缺少当前游戏脚本时不再显示手动准备入口，计算时沿用现有自愈；只有自动准备失败后才显示手动入口。

**Architecture:** 前端新增 `auto` 设置状态，表示“已安装、支持进度，但当前 build 未缓存”。该状态不渲染设置按钮。自动准备失败进入 `prepare` 并按 build 记住失败，防止状态刷新把手动兜底覆盖掉。后台下载、校验和重试逻辑保持不变。

**Tech Stack:** Chrome extension、原生 messaging、Node.js test runner、`vm` 接线测试。

**Spec:** `docs/superpowers/specs/2026-12-14-auto-prepare-bundle-design.md`

## Global Constraints

- 只有本地模拟器已安装、支持进度且识别到有效 build、但当前脚本未就绪时，才进入 `auto`。
- `auto` 不触发下载，也不渲染“准备当前游戏版本”。
- 自动准备失败后，同一 build 的 `prepare` 状态必须跨面板切换、窗口失焦再聚焦保持。
- build 变化、准备成功或进入 `missing` / `update` / `check` 时清除失败记录。
- 不改变原生消息协议、下载地址、16 MiB 上限和 SHA-256 前 10 位校验。
- 版本按修复升到 `0.45.1`，同一提交同步 `manifest.json` 与 README。
- 开始版本变更前运行 `.agents/skills/update-pokecatch-client/scripts/check-client.mjs --json`。
- 完成前运行 `TZ=Asia/Shanghai node --test tests/*.test.js`。

## Review Focus

- 本地模拟器未安装或旧版不支持进度时，不能被误映射成 `auto` 而藏掉安装入口。
- 自动准备失败后，窗口失焦再聚焦不能把 `prepare` 洗回 `auto`。
- build 更新后，旧 build 的失败记录不能继续显示手动入口。
- `auto` 不能被当成 `ready`，否则会误清掉上一次计算结果或失败提示。
- 页面识别不到唯一 build 时，不能把未知版本当成可自动准备。

---

### Task 1: 前端状态机与接线测试

**Files:**
- Modify: `content.js:291`（失败 build 记录）
- Modify: `content.js:3680-3701`（状态映射与失败记录）
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `gameBuild(): string | null`、`sendBgMessage(message): Promise<{ ok, installed, progress, ready }>`、`applyUndergroundResponse(response)`
- Produces: `undergroundSetupFailedBuild: string | null`；状态值新增 `"auto"`；失败时状态为 `"prepare"`

- [x] **Step 1: 写失败测试**

在 `tests/wiring.test.js` 增加接线测试，覆盖：

```js
assert.equal(context.undergroundSetupState, "auto"); // 已安装、支持进度、build 未缓存
assert.equal(context.undergroundSetupState, "prepare"); // bundle-required 后
assert.equal(context.undergroundSetupState, "prepare"); // 同 build 再查状态，失败记录保留
assert.equal(context.undergroundSetupState, "auto"); // build 变化后清除旧失败
assert.equal(context.undergroundSetupState, "ready"); // ready 后清除失败
assert.equal(context.undergroundSetupState, "check"); // 没有有效 build
```

测试上下文从 `content.js` 中抽取 `refreshUndergroundSetup` 和 `applyUndergroundResponse`，提供可控的 `gameBuild`、`sendBgMessage`、`renderRecommend`。

- [x] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`

Expected: FAIL，当前状态检查把“build 未缓存”映射为 `prepare`，没有 `auto` 和失败记录。

- [x] **Step 3: 实现状态映射**

在 `content.js` 顶部增加 `let undergroundSetupFailedBuild = null;`。

`refreshUndergroundSetup` 的状态选择改为：

```js
let next = !response.ok ? "check"
  : !response.installed ? "missing"
    : !response.progress ? "update"
      : response.ready ? "ready"
        : build ? "auto" : "check";
```

随后：

- build 与失败记录不同，先清除失败记录；
- `next === "auto"` 且 `undergroundSetupFailedBuild === build` 时改为 `prepare`；
- `next` 为 `ready`、`missing`、`update` 或 `check` 时清除失败记录；
- 仍按现有逻辑只在状态变化时重绘，并在进入 `ready` 时清理旧计划消息。

`applyUndergroundResponse` 遇到 `bundle-required` 时记录 `gameBuild()` 并保持 `prepare`；`ready` 和 `setup-required` 时清除记录。`requestLegend` 和 `requestLeague` 收到响应后也调用它，让任一标签的自动准备失败都能在回到地下通道时显示手动入口。

接线测试还覆盖传说与四天王的 `bundle-required` 响应会调用该处理。

- [x] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`

Expected: PASS。

### Task 2: 组件回归测试

**Files:**
- Test: `tests/recommend-components.test.js`

**Interfaces:**
- Consumes: `components.recommendPanel({ tab: "under", remaining: { setup } })`
- Produces: `setup: "auto"` 不渲染 `data-under-setup`；“准备当前游戏版本”只由 `setup: "prepare"` 渲染。

- [x] **Step 1: 写组件测试**

增加：

```js
test("可自动准备游戏脚本时不显示手动准备入口", () => {
  const html = components.recommendPanel({
    tab: "under", nameOf: () => "", squads: [],
    remaining: { empty: 2, setup: "auto", status: "idle" },
  });
  assert.doesNotMatch(html, /data-under-setup|准备当前游戏版本|安装本地模拟器/);
});
```

保留现有 `setup: "prepare"` 必须显示按钮的断言。

- [x] **Step 2: 运行测试确认通过或暴露缺口**

Run: `TZ=Asia/Shanghai node --test tests/recommend-components.test.js`

Expected: PASS。若失败，说明 `auto` 被错误加入了设置按钮映射，修正 `components.js` 后重跑。

### Task 3: 版本、README 与全量验证

**Files:**
- Modify: `manifest.json`
- Modify: `README.md:28`
- Modify: `README.md:54`

**Interfaces:**
- Consumes: 已确认设计中的修复版本 `0.45.0 → 0.45.1`
- Produces: manifest 与 README 版本一致；README 说明自动准备与手动兜底

- [x] **Step 1: 检查线上客户端**

Run: `node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --json`

Expected: `status: "up-to-date"`。若为 `update-available` 或 `missing-local`，先按 `update-pokecatch-client` 技能更新 `dev/local` 并重新生成数据，再继续版本变更。

- [x] **Step 2: 更新版本与文档**

把 `manifest.json` 的版本改为 `0.45.1`，README 的“当前版本”同步改为 `0.45.1`。在地下通道使用说明中补一句：自动准备失败时才显示手动准备入口。

- [x] **Step 3: 运行全量测试**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`

Expected: 全部通过。

- [x] **Step 4: 检查最终差异**

Run: `git diff --check && git status --short`

Expected: 无空白错误；只包含设计稿、计划、`content.js`、`tests/wiring.test.js`、`tests/recommend-components.test.js`、`manifest.json` 和 README 的预期修改。
