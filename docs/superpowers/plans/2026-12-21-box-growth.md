# Box Growth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Show the top three independent improvements to Box coverage in 200 ms.

**Architecture:** Package a local, lazy score table generated with scorer. Merge each upgraded individual into sorted target lists, then render a cached read-only plan.

**Tech Stack:** Node 22, MV3, vanilla JS, Chromium

**Spec:** docs/superpowers/specs/2026-12-21-box-growth-design.md

## Global Constraints
No saves in repo. No network or simulation when opening. Fixed neutral R5 medians. Default 2/2/1 weights. Cold 200 ms, warm 50 ms with 1000 individuals.

## Review Focus
Check client mismatch, missing forms, duplicate individuals, conflicting teams and refresh while loading.

### Task 1. Scoring data
- [x] Assert client fingerprint and R5 reference in tests/box-growth.test.js. Run node --test tests/box-growth.test.js before implementation.
- [x] Refresh data via dev/extract-battle-data.cjs and sibling extractors. Implement dev/build-growth.cjs to write growth.bin (length-prefixed JSON metadata, Float32 rows by form, shiny, rank and target). Verify reference samples during generation and run tests again.

### Task 2. Planner
- [x] Assert missing forms, conflicts, duplicate actions, stale builds and full recomputation equality in tests/box-growth.test.js. Watch them fail.
- [x] Add box-growth.js with decode(buffer), create(data,table,rules) returning evaluate(save,build). Test score, modes and actions using node --test tests/box-growth.test.js.

### Task 3. Integration
- [x] Verify lazy entry and stale load handling in tests/box-growth.test.js before connecting content.js, panel-resizer.js, styles.js and manifest.json.
- [x] Render expandable suggestions, update version and README.md together. Use dev/benchmark-growth.cjs to exercise the unpacked extension on a synthetic page. Run TZ=Asia/Shanghai node --test tests/*.test.js. Review only this change and keep existing edits intact.

## Client review / 客户端核对

对照 HEAD:README.md（9f50942，v0.6.252），匹配到 9 条更新。工作区输入从 v0.6.27 升至 v0.6.292。原始客户端和语言包保留在忽略目录。以下为摘要。

| 版本 | English summary | 中文摘要及影响 |
| --- | --- | --- |
| 0.6.292 | Duplicate XP and stalled battle fixes, Tower navigation | 调整重复个体经验和僵局胜负，塔入口移动。评分按练满估算，不预测经验。核查模拟器与新版逐局一致性。 |
| 0.6.291 | Shiny raid catches from first victory, Day Care and duplicate fixes | 异色战首胜即可捕获，培育屋提示和重复个体升级修复。验证第六档沙盒阶段、形态和恢复。养成只读取持有个体。 |
| 0.6.29 | Market demand and supply, icons, League rewards | 市场供需、图标和联盟首胜奖励调整，提分不依赖金钱收益。 |
| 0.6.281 | Market golden hour | 市场限时活动，不影响战斗评分。 |
| 0.6.28 | Hourly market conditions and shiny demand | 交易市场每小时变化，闪光交易按需求成交，交易栏不参与评估。 |
| 0.6.272 | Shiny trade availability | 闪光交易按图鉴筛选，盒子计算不受影响。 |
| 0.6.271 | Trade expiry and daily limits | 交易过期返还和每日次数修复，只计当前盒子。 |
| 0.6.27 | Trade balance, raid frames, Day Care text | 交易平衡、团体战相框和培育屋说明调整，不影响覆盖分。 |
| 0.6.26 | Mega preview, trade and rank-up guidance | Mega 预告、交易和升阶说明更新。只对满级个体推荐升阶，材料未核算。 |

| 输入 | 旧 SHA-256 | 新 SHA-256 |
| --- | --- | --- |
| 客户端 | 2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8 | 34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919 |
| 简体中文 | a56531464e2102807e08a7d9632fa2fcb1944b0db223506431f85dd1afc987a2 | d66374e36884fcbddfdf866ff2110e40456690c71da853dd9e24d7723142594e |

重建 data.js、dex-source-data.js、quest-data.js、dex-wild-data.js、dex-habitat-data.js、battle-data.js。战斗提取器起初无法定位改名后的 LegendZones 局部绑定，改用结构定位后通过。

## 验收结果

Scorer 0.9.2，客户端 v0.6.292，Chromium 159.0.8154.6。每轮重新启动浏览器并使用空白配置和实际解压扩展。拦截游戏页面，在空白页面上写入 1000 只合成个体的压缩格式存档。测量从触发养成计划入口到三条建议渲染完成，等待两次动画帧回调并核对可见范围。未清除系统文件缓存，未模拟游戏本身的渲染负载。

| 10 轮样本 | 中位数（毫秒） | 最慢（毫秒） |
| --- | ---: | ---: |
| 冷启动 | 59.25 | 75.0 |
| 页面刷新 | 33.55 | 66.6 |
| 缓存命中 | 32.40 | 33.3 |
| 盒子变更 | 33.35 | 34.2 |
| 只有三个物种的重复盒子 | 33.90 | 66.7 |

原有防重复逻辑在候补很多且席位不足时耗时过长。现对每个目标保留每种前两名，只有入选前三的动作才生成替换明细。新增固定 R5 普通和闪光对局复算、重复个体和明细重算测试。完整测试 997 项通过、2 项跳过。
