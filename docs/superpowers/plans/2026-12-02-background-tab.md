# 后台继续运行 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 通过 `chrome.debugger` + focus emulation，让当前 PokeCatch 标签页在切后台后继续运行，并在助手首页提供默认关闭的开关。

**Architecture:** 新增 background service worker 按 `tabId` 管理调试会话；content script 通过 `chrome.runtime` 消息读取/切换状态，并监听后台推送复位。

**Tech Stack:** Chrome MV3、原生 JS（UMD 风格模块）、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-02-background-tab-design.md`

## Global Constraints

- 只读：不写存档、不调用游戏接口。
- 仅支持 `https://pokecatch-online.app/*`。
- attach 版本固定 `"1.3"`；命令固定 `"Emulation.setFocusEmulationEnabled"`，参数 `{ enabled: true }` / `{ enabled: false }`。
- 不自动恢复会话；中断后开关复位为关闭。
- 不提交 Git（用户未要求）。

## Review Focus

- 同一标签页连续点击开关：不能重复 attach 或遗留重复 detach。
- 外部 detach / 标签页关闭 / 离开站点：状态必须复位，不能再向已关闭标签页发消息。
- attach 失败（DevTools 已连接、非目标站点）：开关保持关闭并给出可读原因。
- 其他标签页：不得被启用 focus emulation，后台行为保持正常。
- 扩展后台不可用（消息失败）：开关不能卡在「开启中」。

---

### Task 1: 后台会话状态机

**Files:**
- Create: `background.js`
- Test: `tests/background.test.js`

**Interfaces:**
- Produces: `self.PokecatchBackground.create(chromeApi)` → `{ handleMessage(message, sender), isAllowedUrl(url), MESSAGE }`；消息类型 `"bg-tab:get"` / `"bg-tab:set"` / 推送 `"bg-tab:state"`。
- Produces: 自动在 service worker 环境注册监听。

- [ ] **Step 1: 写失败测试**

测试覆盖：开启时 attach 一次并发送 `{ enabled: true }`；关闭时先 `{ enabled: false }` 再 detach；非目标站点拒绝；外部 detach 复位并推送；标签页关闭 / 离开站点清理；attach 失败返回可读错误且不留下会话。

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/background.test.js`
Expected: FAIL，`background.js` 不存在。

- [ ] **Step 3: 实现 `background.js`**

UMD 导出 `create`；`create` 内维护 `sessions` / `pending` 两个 Map，注册 `runtime.onMessage`、`debugger.onDetach`、`debugger.onEvent`（`Page.frameNavigated`）、`tabs.onRemoved`、`tabs.onUpdated`；用 `Page.getFrameTree` 探测会话是否仍属于本扩展；浏览器环境自动 `create(chrome)`。

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/background.test.js`
Expected: PASS。

### Task 2: Manifest

**Files:**
- Modify: `manifest.json`

- [ ] **Step 1: 增加权限与后台入口**

`"permissions": ["debugger"]`，`"background": { "service_worker": "background.js" }`。

- [ ] **Step 2: 校验 JSON 与权限**

Run: `node -e "const m=require('./manifest.json'); console.log(m.permissions, m.background.service_worker)"`
Expected: `[ 'debugger' ] background.js`。

### Task 3: 助手首页开关

**Files:**
- Modify: `content.js`
- Modify: `styles.js`
- Modify: `tests/styles.test.js`（如现有样式测试有约定）

**Interfaces:**
- Consumes: Task 1 的 `bg-tab:get` / `bg-tab:set` / `bg-tab:state`。
- Produces: `.assistant-switch` 按钮（`role="switch"`、`aria-checked`）与 `.bg-status` 状态文案。

- [ ] **Step 1: 写标记与状态逻辑测试（如可复用现有测试结构）**

至少覆盖样式包含开关类名；状态更新函数对 off / pending / on / error 的 `aria-checked` 与文案映射。

- [ ] **Step 2: 实现开关**

菜单内新增按钮；`bgState` 取值 `off | pending | on | error`；进入菜单查询状态；监听后台推送；消息失败回到 `off`。

- [ ] **Step 3: 运行全部测试**

Run: `node --test tests/`
Expected: 全部 PASS。

### Task 4: 本地验收页与文档

**Files:**
- Create: `dev/focus-test.html`
- Create: `dev/focus-test-server.cjs`
- Modify: `README.md`

- [ ] **Step 1: 建测试页**

页面显示 `document.hidden`、`visibilityState`、`setInterval` 计数、`requestAnimationFrame` 计数和最近一次可见性变化；无需依赖游戏。

- [ ] **Step 2: 补 README**

说明开关位置、权限提示、会话结束条件，以及锁屏/睡眠无法保持运行。

- [ ] **Step 3: 独立 Chrome 配置验收**

用临时 `--user-data-dir` 加载扩展，验证切标签、最小化、关闭开关、其他标签页后台行为。
