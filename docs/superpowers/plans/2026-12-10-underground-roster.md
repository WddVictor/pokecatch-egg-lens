# 地下通道推荐名单 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans with focused RED → GREEN verification.

**Goal:** 在现有「队伍 → 地下通道」实现已确认的 A 版名单。

**Architecture:** 保留 `recommendPanel` 的查询与动作模型。名单和已出发记录共用现有面板风格，查阅明细复用原生 `details` 及已有的重绘保留逻辑。

**Tech Stack:** 扩展现有 JavaScript、CSS、Node.js test runner。

**Spec:** 已确认的 A 版：细线分槽，不叠卡片。首行显示槽位、洞窟、起点和当前目标的预计层数或碎片；次行显示有序的小图标（16 px）和完整名字，右侧独立填入。点击槽位标题查看层数区间及次要收益。已出发队伍保留实际值并可打开单槽模拟对比。未选用小队卡片，避免四槽时增加高度。

## Global Constraints

- 以当前地下通道的安装、进度、缓存为基线，不修改求解、模拟、缓存或填队逻辑。
- 保留原有设置入口、不可安排原因、方案汇总与全部单槽比较信息；只改变默认可见层级。
- 只用合成 fixture 测试，不写存档、不发起探险、不提交。

## Review Focus

- 形态、闪光、长名：沿用现有资源路径，名字可换行，保留等级及阶数。
- 切换目标：只换成所选目标的方案和主指标，填入仍绑定槽位。
- 并发和重绘：忙碌时禁用填入、切换和快捷对比；详情展开状态不因进度刷新丢失。
- 已出发和无结果：在历史中可查看实际值，且可以进入正确的单槽；未计算时仍可打开单槽工具。

## Task 1: 名单、单槽对比与版本

**Files:** `tests/recommend-components.test.js`, `tests/underground-progress.test.js`, `tests/wiring.test.js`, `components.js`, `content.js`, `styles.js`, `README.md`, `manifest.json`。

- [x] 测试两目标名单的主指标、队伍顺序、精灵图、次要奖励折叠和已出发对比入口。
- [x] 运行 `TZ=Asia/Shanghai node --test tests/recommend-components.test.js tests/wiring.test.js`，确认新断言因旧布局失败。
- [x] 用现有资源、动作属性和 `data-rec-disclosure` 渲染名单。历史的「对比」选中同一个槽位并展开单槽工具，不自动计算。
- [x] 更新 `manifest.json` 和 README 到 `0.31.0`，描述新布局，不切换安装方式。
- [x] 重跑定向测试和 `TZ=Asia/Shanghai node --test tests/*.test.js`。用合成数据检查 Chromium 窄面板布局、目标切换及折叠，无横向溢出。
