# 助手位置拖动 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让助手按钮及展开面板可以拖动，保留点击操作并在刷新后恢复位置。

**Architecture:** 新增无 DOM 的 `positioner.js` 管理位置校验、拖动状态和坐标约束；`content.js` 将 Shadow DOM 中的按钮、标题栏和面板接入 Pointer Events，`styles.js` 提供拖柄与拖动状态样式。

**Tech Stack:** Chrome MV3 content script、原生 JavaScript UMD、Pointer Events、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-03-assistant-drag-design.md`

## Global Constraints

- 按钮和面板共用位置；不改变其他助手功能。
- 使用当前站点 `localStorage`，不读取或修改游戏存档。
- 保留 Shadow DOM 隔离、无动画、无模糊、无新增依赖。
- 用户已批准当前实现方案；用户未要求 Git 提交，因此不提交。

## Review Focus

- 单击与小于阈值的指针移动不应被当成拖动：Task 1 测试拖动判定，Task 2 测试抑制拖动后的点击。
- 标题栏返回、刷新和关闭按钮不得移动面板：Task 2 检查交互元素排除。
- 非法存储、存储不可用、极小窗口和缩放不得造成助手丢失或脚本异常：Task 1 测试校验与约束，Task 2 测试接线。
- 拖动到面板外部后松开或取消，不得遗留拖动状态：Task 1 测试结束状态，Task 2 使用 Pointer Capture。
- 面板展开后尺寸变化不得把助手挤到屏幕外：Task 2 检查应用可见元素位置的时机。

---

### Task 1: 位置模型与拖动状态

**Files:**
- Create: `positioner.js`
- Test: `tests/positioner.test.js`

**Interfaces:**
- Produces: `PokecatchEggPositioner.create({ storage, key, margin = 18, gap = 86, threshold = 5 })`，返回位置模型。
- 位置模型提供 `getPosition(rect, viewport)`、`clamp(position, rect, viewport)`、`begin(event, rect)`、`move(event, rect, viewport)`、`end(position, rect, viewport)`、`cancel()`、`isDragging()`；`end` 直接使用最后已应用的坐标，不读取可能被样式覆盖的旧矩形。
- 存储键为 `pokecatch-egg-lens-position`，值为视口归一化 left/top 的 JSON。

- [x] **Step 1: 写关键行为失败测试**

覆盖：缺失/非法存储回退；按原视口恢复归一化位置；拖动阈值与偏移计算；边界约束；拖动结束后状态复位。

- [x] **Step 2: 确认测试失败**

Run: `node --test tests/positioner.test.js`
Expected: FAIL，模块不存在。

- [x] **Step 3: 实现无 DOM 位置模型**

导出 UMD `PokecatchEggPositioner`，只用注入的存储和元素矩形，不依赖游戏数据或第三方库。

- [x] **Step 4: 确认测试通过**

Run: `node --test tests/positioner.test.js`
Expected: PASS。

### Task 2: Shadow DOM 接线与拖柄样式

**Files:**
- Modify: `content.js:43-166,2194-2312`
- Modify: `styles.js:14-41`
- Modify: `manifest.json:17-36`
- Modify: `tests/wiring.test.js`
- Modify: `dev/harness.html:86-96`
- Modify: `dev/dex-harness.html`
- Modify: `dev/roam-harness.html`
- Modify: `tests/dev-harness.test.js`

**Interfaces:**
- Consumes: Task 1 的位置模型。
- Produces: `.launch` 和 `.bar` 拖柄；`[data-dragging="true"]` 状态；启动按钮 click 的拖动抑制。

- [x] **Step 1: 写接线失败测试**

断言 `positioner.js` 在 `content.js` 前加载；所有加载 `content.js` 的开发页也先加载位置模块；`content.js` 创建模型、接入 pointer capture、排除标题栏操作按钮并抑制拖动点击；`styles.js` 有拖动光标与状态样式且保持无动画。

- [x] **Step 2: 确认测试失败**

Run: `node --test tests/wiring.test.js tests/dev-harness.test.js`
Expected: FAIL，尚无位置模块接线。

- [x] **Step 3: 实现位置应用与 Pointer Events 接线**

在挂载后加载位置，监听拖柄 `pointerdown`、`pointermove`、`pointerup`、`pointercancel` / `lostpointercapture`；对标题栏操作控件跳过拖动。展开及窗口尺寸变化时重新应用可见元素位置；禁止原生选择/拖拽，普通点击不阻止默认行为。文档补一句拖动用法。

- [x] **Step 4: 确认接线与全量测试通过**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

### Task 3: 浏览器实际验收

**Files:**
- Modify: 只修改验收中发现的助手拖动相关实现或测试。

- [x] **Step 1: 启动开发预览**

使用 `.claude/launch.json` 的 `design` 配置和 `preview_start`，打开 `/dev/harness.html`。

- [x] **Step 2: 验证按钮及面板交互**

用 Pointer Events 实际拖动：移动后保持窗口内；普通单击仍打开；标题栏按钮仍可用；收起再打开保持位置；刷新后恢复；缩小窗口后仍可见。

- [x] **Step 3: 检查错误并保存验收证据**

用控制台、网络与布局检查确认无错误，用截图保留最终面板状态；若发现问题，回到对应测试先复现再修复。
