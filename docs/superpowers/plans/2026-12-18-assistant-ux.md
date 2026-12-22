# 助手界面简化 Implementation Plan

**Goal** 让常用功能容易找到，首屏看到核心结论。

**Architecture** 保留 Shadow DOM 与现有事件委托。用原生 details 和已有的展开状态恢复逻辑。

**Tech Stack** JavaScript、CSS 容器查询、Node 测试、Chrome。

**Spec** [助手界面简化](../specs/2026-12-18-assistant-ux-design.md)

## Global Constraints

不改变模拟条件、缓存、样本、存档写入和确认步骤。使用合成数据验收。

## Review Focus

窄屏、任务取消、切页恢复、键盘焦点、过期结果。

## Tasks

- [x] 在 tests/team-ui.test.js 覆盖常用设置、提示与后台任务。在 tests/tower-filter-ui.test.js 验证结果顺序。先运行对应测试确认失败。
- [x] 在 components.js 调整队伍导航、设置与统计信息。用 content.js 现有选择器恢复焦点和展开状态。
- [x] 在 styles.js 和 content.js 优化菜单、文字对比度、控件和窄屏布局。同步 manifest.json 和 README.md。
- [x] 增加首页队伍直达、传说与四天王列表筛选和图鉴转巡猎，验证任务状态、搜索光标及返回位置。
- [x] 用合成内容检查默认宽度和窄屏，运行 TZ=Asia/Shanghai node --test tests/*.test.js 与 git diff --check。
