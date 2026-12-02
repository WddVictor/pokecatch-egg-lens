# 后台继续运行 · 设计

- 日期：2026-12-02
- 状态：已确认，进入实现
- 范围：Chrome MV3 扩展；助手首页新增独立开关

## 1. 意图

切换标签页或最小化窗口后，PokeCatch 自己仍能实时走图和战斗。扩展用 Chrome DevTools 的 focus emulation（`Emulation.setFocusEmulationEnabled`）让游戏页继续读到 `document.hidden === false`，而不是由扩展代替游戏运行。

## 2. 目标 / 非目标

**目标**

- 助手首页有默认关闭的「后台继续运行」开关，普通冒险和游走挂机都可使用。
- 由后台 service worker 用 `chrome.debugger.attach({ tabId }, "1.3")` 连接当前 PokeCatch 标签页，并发送 `Emulation.setFocusEmulationEnabled { enabled: true }`。
- 开关反映实际连接状态；关闭开关、关闭标签页、离开 `pokecatch-online.app` 时结束会话。
- Chrome 中断连接时开关自动复位为关闭，等用户再次主动开启。

**非目标**

- 不读写存档、不调用游戏接口，存档保持只读。
- 不自动恢复会话；浏览器重启或扩展重载后默认关闭。
- 不处理锁屏 / 整机睡眠：系统挂起时游戏无法继续实时运行。

## 3. 方案

只有一条合理路径：popup 和 offscreen 文档都无法对指定标签页启用 focus emulation，因此由 background service worker 持有会话，content script 只负责开关和状态显示。

| 方案 | 说明 | 结论 |
|---|---|---|
| A. background service worker 持有 chrome.debugger 会话 | 按 tabId 管理，content script 通过 runtime 消息控制 | **选用** |
| B. 在 content script 直接调 chrome.debugger | content script 无该 API，也无法跨标签页清理 | 不可行 |
| C. offscreen / popup 持有连接 | popup 失焦即关，offscreen 无法 attach 指定 tab | 不可行 |

## 4. 设计

- `manifest.json` 增加必需权限 `"debugger"` 和 `"background": { "service_worker": "background.js" }`。Chrome 安装时显示高权限提示。
- `background.js` 按 `tabId` 维护会话：
  - 开启：校验 URL 属于 `https://pokecatch-online.app/` → `chrome.debugger.attach({ tabId }, "1.3")` → `Emulation.setFocusEmulationEnabled { enabled: true }`。
  - 关闭：先发送 `{ enabled: false }`，再 `chrome.debugger.detach({ tabId })`；两步失败都忽略，保证开关能复位。
  - 同一标签页重复开启不重复 attach。
- 会话结束条件：
  - content script 请求关闭；
  - `tabs.onRemoved`（标签页关闭）；
  - debugger 的 `Page.frameNavigated` 发现主框架离开站点（无需 `tabs` 权限，离开站点后仍能拿到新 URL）；
  - `chrome.debugger.onDetach`（用户点掉原生调试提示、打开 DevTools、Chrome 中断）。
  - 后三种情况通过 `tabs.sendMessage` 通知页面把开关复位；不自动重连。
- 查询开关状态时用 `Page.getFrameTree` 探测调试会话是否仍属于本扩展；`debugger.getTargets().attached` 会把外部 CDP / DevTools 也算进来，不能单独作为依据。静默断开时清理会话并复位开关。
- 站内刷新后重新下发 `Emulation.setFocusEmulationEnabled`，避免刷新丢失 focus emulation。
- content script 在助手首页菜单增加开关：
  - 默认关闭，状态为「关闭 / 开启中 / 已开启 / 失败」。
  - 点击发送 `bg-tab:set`；进入首页时发送 `bg-tab:get` 查询实际状态；监听 `bg-tab:state` 推送。
  - 失败时保持关闭并显示原因（例如「已有调试器连接此标签页」）。
- 每个 PokeCatch 标签页有独立会话，互不影响。
- 游戏页自身已有轮询逻辑不变；扩展不向游戏发请求。

## 5. 验收

使用独立 Chrome 配置 + 本地测试页（`dev/focus-test.html`）：

1. 开启后切换标签页或最小化窗口，目标页 `document.hidden === false`，计时器与 requestAnimationFrame 继续运行。
2. 其他标签页保持正常后台行为（`document.hidden === true`）。
3. 关闭开关后，目标页恢复 `document.hidden === true`，计时器暂停。
4. 标签页关闭、离开站点、Chrome 中断连接后，开关显示关闭。
5. macOS 锁屏与整机睡眠不在验收范围。
