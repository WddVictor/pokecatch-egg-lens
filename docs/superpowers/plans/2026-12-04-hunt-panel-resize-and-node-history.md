# 巡猎面板调整大小与节点保留 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让助手各功能页可以调整并记住尺寸，巡猎保留同章旧节点并移动进度 tag，同时提高节点状态边框辨识度。

**Architecture:** 新增无 DOM 的 `panel-resizer.js` 负责尺寸、键盘调整和存储，新增 `hunt-node-history.js` 负责同章展示快照合并与失效。`content.js` 接入现有 Pointer Events 与巡猎模型，`components.js` 和 `styles.js` 只负责展示过去节点和状态边框。

**Tech Stack:** Chrome MV3 content script、原生 JavaScript UMD、Pointer Events、Shadow DOM、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-04-hunt-panel-resize-and-node-history-design.md`

## Global Constraints

- 保留完整内容，不做默认紧凑模式；各非菜单功能页分别保存尺寸，菜单不保存大尺寸。
- 未保存尺寸时沿用现有自适应高度；保存过的功能页使用固定高度，现有内容区滚动。
- 最小宽 280px、最小高 160px，最大不超过视口减 16px；更小的视口以可用空间为准。
- 同章保留展示快照；换章、节点重建或数组截断时清缓存，不跨章拼接预测。
- 当前页面会话内缓存，不持久化玩家节点或存档数据。
- 使用原生 JavaScript UMD、零依赖、零构建；保持 Shadow DOM 隔离，不添加动画、过渡或模糊。
- 不修改 `hunt.js` 预测公式，不读取真实存档快照，不修改游戏存档或点击游戏。
- 这是三项小功能，完成后将扩展 `0.6.3` 升至 `0.7.0`，顶栏沿用现有版本显示。
- 用户未要求 Git 提交；保留工作区改动，不提交、不推送。

## Review Focus

- 保存位置的面板在调整大小时不得被位置校正拉走：Task 1 测试矩形输出，Task 2 测试拖动期间跳过位置应用。
- 固定尺寸在小视口、页面切换和无效存储下不得遮挡整个页面或产生双滚动：Task 1 测试约束，Task 2 测试每页尺寸和接线。
- 闪战提前返回不能跳过节点合并，离开闪战不能丢失列表：Task 3 在所有有效返回前合并。
- 同章索引回退不能误清缓存，换章、重建和截断必须清理：Task 3 用序列签名与长度测试区分。
- 当前／闪／收集状态组合不能只靠 CSS 覆盖顺序猜测：Task 4 验证共存属性与明确组合选择器。

---

### Task 1: 可测试的面板尺寸模型

**Files:**
- Create: `panel-resizer.js`
- Test: `tests/panel-resizer.test.js`

**Interfaces:**
- Produces: UMD `PokecatchEggPanelResizer.create({ storage, key = "pokecatch-egg-lens-panel-size" })`。
- `sizeFor(screen, rect, viewport)`：返回 `{ width, height }` 或菜单的 `null`；无保存值时返回受限的 `rect` 尺寸，供拖动起点使用。
- `startResize(event, rect, viewport)`：校验主指针并记录起点。
- `resize(event, viewport)`：按指针位移返回受限 `{ left, top, width, height }`，其中 left/top 保持起始矩形位置；无活动操作返回 `null`。
- `finishResize(screen, rect, viewport)`：结束当前操作、保存该功能页尺寸并返回受限矩形；取消操作提供 `cancelResize(pointerId?)`，不保存。
- `applySavedSize(screen, rect, viewport)`：返回受限矩形 `{ left, top, width, height }`，无保存值或菜单返回 `null`；`hasSavedSize(screen)` 返回是否有有效尺寸，`clearSavedSize(screen)` 供未来重置界面使用。
- `keyboardResize(screen, rect, key, shiftKey, viewport)`：支持方向键，默认步长 16px，Shift 为 64px；返回受限矩形并保存，不能处理时返回 `null`。
- 存储结构为 `{ [screen]: { width, height } }`，仅允许 `eggs`、`dex`、`quest`、`roam`、`hunt`，存储失败不阻断操作。

- [ ] **Step 1: 写关键尺寸行为失败测试**

使用合成视口与内存存储，断言：默认 `sizeFor("hunt")` 保持原尺寸；`applySavedSize` 只恢复有保存值的功能页；拖拽左右／上下调整宽高且 left/top 不变；最小 280×160、最大视口减 16px；各页独立恢复；菜单 `null`；非法 JSON、越界尺寸和抛错存储回退；方向键及 Shift 步长正确且会保存。

```js
const model = resizer.create({ storage: memoryStorage() });
model.startResize({ pointerId: 1, button: 0, clientX: 568, clientY: 488 },
  { left: 400, top: 200, width: 470, height: 300 }, VIEWPORT);
assert.deepEqual(model.resize(
  { pointerId: 1, clientX: 468, clientY: 438 }, VIEWPORT),
  { left: 400, top: 200, width: 370, height: 250 });
```

- [ ] **Step 2: 确认测试失败**

Run: `node --test tests/panel-resizer.test.js`
Expected: FAIL，`panel-resizer.js` 不存在。

- [ ] **Step 3: 实现尺寸模型**

采用与 `positioner.js` 相同的 UMD 和注入存储模式。所有输出经过同一个尺寸约束函数，不依赖 DOM 或游戏数据；宽高按完整像素处理，仅活动指针可结束操作。

- [ ] **Step 4: 确认模型测试通过**

Run: `node --test tests/panel-resizer.test.js`
Expected: PASS。

### Task 2: Shadow DOM 调整大小接线

**Files:**
- Modify: `content.js:196-199,2417-2564,2573-2582,2641`
- Modify: `styles.js:24-52`
- Modify: `manifest.json:30-35`
- Create: `dev/hunt-harness.html`
- Modify: `.claude/launch.json`
- Test: `tests/wiring.test.js`
- Test: `tests/dev-harness.test.js`

**Interfaces:**
- Consumes: Task 1 的 `PokecatchEggPanelResizer`；现有 `positioner.clamp(position, rect, viewport)`。
- Produces: `.panel-resize` 手柄、`data-resizable="true"` 状态；`applyPanelSize()` 负责恢复尺寸，`applyAssistantPosition()` 在尺寸变化后校正位置。
- `dev/hunt-harness.html` 是本任务新建的独立合成预览，不读取 `gachamon-save-v1` 或玩家存档；`.claude/launch.json` 新增 `hunt-panel` 配置，使用当前 worktree 绝对路径和 4176 端口。`tests/dev-harness.test.js` 自动枚举并检查其脚本顺序。

- [ ] **Step 1: 写面板接线失败测试**

断言 manifest 在 `positioner.js` 后、`content.js` 前加载 `panel-resizer.js`；所有加载 `content.js` 的开发 HTML 同样先加载。检查 Shadow DOM 中有带 `aria-label="调整面板大小"` 和 `tabindex="0"` 的手柄、独立 Pointer Capture / cancel、键盘接线、菜单隐藏手柄、拖动时不调用位置应用；保留现有 `.bar` 按钮排除规则。

- [ ] **Step 2: 确认测试失败**

Run: `node --test tests/wiring.test.js tests/dev-harness.test.js`
Expected: FAIL，尚无 resizer 加载与手柄。

- [ ] **Step 3: 添加手柄和受限尺寸样式**

在 `.panel` 末尾添加原生 `button.panel-resize`。仅 `data-resizable="true"` 的非菜单面板显示；使用右下角斜向手柄和 `nwse-resize`，内容底部留出空间，焦点样式沿用金色。保存过尺寸的页面设置固定 `height` 与受限 `width`，不新增滚动容器。

- [ ] **Step 4: 接入 Pointer Events 与页面生命周期**

`showScreen` 和窗口 resize 调用 `applyPanelSize()`；手柄 `pointerdown` 取消位置拖动并启动尺寸操作，独立处理 move/up/cancel/lost capture。拖动期间不调用 `applyAssistantPosition()`；结束后先应用矩形，再用 `positioner.clamp` 校正并保存现有位置，避免后续刷新跳位。键盘事件使用 Task 1 的接口。菜单清除固定尺寸并隐藏手柄。

- [ ] **Step 5: 建立合成巡猎预览与静态服务配置**

创建 `dev/hunt-harness.html`，用合成章节、固定 trainer seed 和内存中的 save 提供「推进、结束闪战、索引回退、换章」按钮，载入与 manifest 相同的运行脚本；不得读取或覆盖 `gachamon-save-v1`。`.claude/launch.json` 新增 `hunt-panel`，命令为 `python3 -m http.server 4176 --directory /Users/victor/Development/pokecatch-egg-lens/.claude/worktrees/loving-thompson-c7c4b4`。开发页可使用专用合成存储键，不接触真实站点存储。

- [ ] **Step 6: 运行相关与全量回归**

Run: `node --test tests/panel-resizer.test.js tests/wiring.test.js tests/dev-harness.test.js`
Expected: PASS。

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

### Task 3: 同章节点快照与进度切换

**Files:**
- Create: `hunt-node-history.js`
- Modify: `content.js:1217-1285,1394-1597`
- Modify: `manifest.json:28-35`
- Modify: `dev/hunt-harness.html`
- Test: `tests/hunt-node-history.test.js`
- Test: `tests/wiring.test.js`
- Test: `tests/dev-harness.test.js`

**Interfaces:**
- Produces: UMD `PokecatchHuntNodeHistory.create()`，返回 `merge({ chapterIndex, currentIndex, rawNodes, nodes })` 与 `reset()`。
- `rawNodes` 是当前章原始节点数组；`nodes` 是包含当前及未来的新展示卡片。返回完整卡片数组。
- 每张输入／输出卡片保留 `{ key, index, step, type, place, main, sub, detail, status, statusText, shiny, n, targetProbability, tag }`，输出增加 `past: boolean`。
- 合并时按节点身份签名识别重建，按数组长度识别截断；同章索引回退保留快照，重新计算 tag。仅小于 `currentIndex` 的卡片为 `past: true` 且 `tag: null`；当前及未来卡片为 `past: false`。

- [ ] **Step 1: 写历史合并失败测试**

用两章合成节点数组断言：旧野生卡片保留名称、Lv、N、详情；最新快照优先于首次内容；旧 tag 清除且当前／下一只各最多一个；同章索引回退不清缓存；换章、同索引不同原始节点、数组截断会重置；普通类型／地点卡片无预测时仍有内容；`reset()` 可清空。

```js
const history = nodeHistory.create();
history.merge({ chapterIndex: 4, currentIndex: 1, rawNodes,
  nodes: [{ key: "4:1", index: 1, main: "蛇纹熊", sub: "Lv.3 · N 42", tag: "current" }] });
const merged = history.merge({ chapterIndex: 4, currentIndex: 2, rawNodes,
  nodes: [{ key: "4:2", index: 2, main: "训练家", tag: "current" }] });
assert.equal(merged[1].main, "蛇纹熊");
assert.equal(merged[1].sub, "Lv.3 · N 42");
assert.equal(merged[1].past, true);
assert.equal(merged[1].tag, null);
```

- [ ] **Step 2: 确认历史测试失败**

Run: `node --test tests/hunt-node-history.test.js`
Expected: FAIL，历史模块不存在。

- [ ] **Step 3: 实现独立历史合成器**

按 `type`、`name` 和节点生成字段构造稳定签名，排除战斗临时状态。缓存不可变快照，避免后续 tag 修改污染旧卡片；只在身份变化或数组缩短时丢弃缓存。

- [ ] **Step 4: 提取全部章节卡片并接入合成器**

把现有 `advNodes.map(...)` 改为对全部原始节点生成基础卡片：过去／无预测的野生节点至少显示「野生」和地点，道具概率沿用现有只读候选；仅当前／未来节点附加 `run` 预测。将 `chapterIndex` 添加到成功模型供 history 使用。

把 `info.battleShiny` 的提前返回改为统一出口：保留当前闪提示和顶部模型字段，但仍走本章卡片构造与 `history.merge`，允许其他预测字段为空。无存档、非普通章节、节点数组无效等状态调用 `reset()`，防止再次进入时串章。

- [ ] **Step 5: 加载模块并运行回归**

将 `hunt-node-history.js` 放在 `hunt.js` 后、`content.js` 前，同步开发预览。更新关键接线断言，验证模块与 `history.merge` 存在。

Run: `node --test tests/hunt-node-history.test.js tests/wiring.test.js tests/dev-harness.test.js tests/hunt.test.js`
Expected: PASS。

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

### Task 4: 过去标记与高对比状态边框

**Files:**
- Modify: `components.js:500-538`
- Modify: `styles.js:451-500`
- Test: `tests/hunt-components.test.js`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: Task 3 的 `node.past`、现有 `node.tag` / `node.status` / `node.shiny`。
- Produces: `data-past="true"`、`hunt-tag[data-kind="past"]`；列表标题「本章节点」。

- [ ] **Step 1: 写组件与边框失败测试**

用过去闪卡、当前未发现卡、下一只已收集卡断言：`data-past` 和「已过」仅出现在旧卡；当前／下一只属性继续存在；标题为「本章节点」。CSS 检查整圈 `border-color`，过去／当前／下一只有明确规则，闪＋当前、闪＋下一只等组合不会意外丢失金色状态边框；检查无动画和过渡。

- [ ] **Step 2: 确认展示测试失败**

Run: `node --test tests/hunt-components.test.js tests/wiring.test.js`
Expected: FAIL，尚无过去标记与强调规则。

- [ ] **Step 3: 渲染过去状态并强化边框**

组件按 `past` 添加属性和「已过」tag，改列表标题。使用不透明 `#8fb3ff`（未发现）、`#ffb37a`（已发现未收集）、`#6f9a7a`（已收集）、`#ffc24a`（闪光）设置整圈边框；闪光优先。当前／下一只使用清晰的辅助外轮廓，避免覆盖收集状态；旧卡片降低背景亮度，不降低整圈边框可读性。保持现有网格、字体和展开行为。

- [ ] **Step 4: 确认展示与全量测试通过**

Run: `node --test tests/hunt-components.test.js tests/wiring.test.js`
Expected: PASS。

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

### Task 5: 版本与浏览器验收

**Files:**
- Modify: `manifest.json:3`
- Modify: 仅验收发现的上述实现、测试或合成开发预览。

**Interfaces:**
- Produces: 扩展版本 `0.7.0`；可复查的浏览器验收结果与截图。

- [ ] **Step 1: 更新版本并运行全量测试**

把 manifest 版本从 `0.6.3` 改为 `0.7.0`，不修改其他 manifest 权限。

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS，顶栏版本接线不回归。

- [ ] **Step 2: 启动合成数据预览并检查面板**

用 Task 2 新增的 `hunt-panel` 配置调用 `preview_start`，打开 `dev/hunt-harness.html`。实际拖手柄缩小、放大、刷新、切功能页，确认尺寸独立恢复；拖标题栏不与 resize 冲突，窄视口下面板完整可见且内容只在一个区域滚动。

- [ ] **Step 3: 验证节点状态和视觉层级**

用开发预览的合成场景推进当前节点、结束闪战、同章回退及换章，验证卡片保留与 tag 切换。检查未发现／已发现／已收集／闪光整圈边框、当前和下一只有清楚辅助强调、展开详情仍正常。检查浏览器控制台与网络错误，截图保存最终效果。

- [ ] **Step 4: 最终回归与交付**

若预览发现问题，先在所属 Task 添加或修改失败测试，再修复并重跑相关测试。最后再次运行全量命令并报告实际覆盖和未能验证的真实游戏场景；不提交、不推送。

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。
