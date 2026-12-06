# 图鉴 · 行动清单天气自读与转天气预测 设计

- 日期：2026-12-06
- 状态：待确认
- 范围：只读；只改图鉴行动清单的天气判定与展示，不自动前往、不自动挂机、不改任务页

## 1. 意图

天气限定路线现在经常只写「请看游戏天气」，即使玩家已经站在目标章节也一样，因为图鉴清单没有接页面实时天气，也没接巡猎已有的天气模型。

本轮让行动清单自己回答两件事：

- 目标章节现在是什么天气（当前章节用页面实测，其它章节用模型推算）。
- 如果现在不是需要的天气，24 小时内最早几点转成需要的天气。

目标是把「等条件」从一句提示变成可执行的时间信息，同时保留「不知道就说不知道」的边界。

## 2. 现状与约束

- 章节天气按小时变化。`dex-acquisition.js` 的 `localWeather` 只读 `chapter.weather`，而章节数据里只有第 40 章有固定天气数组；224 条野外路线中 138 条带天气条件，所以大量条目显示「请看游戏天气」。
- 游戏页面能读到当前章节天气：`#zone-panel` 的天气条（含「持续到 HH:MM」）、战斗中的 `#arena[data-weather]`、以及 `[data-cond]`。`content.js` 的 `readGameConditions()` 已在巡猎里解析这些来源。
- `wild-model.js` + `dex-wild-data.js` 已从客户端复刻天气模型：按章节、整点槽、气候权重、地区偏移计算天气；84 个章节都有可用的室外路线气候。巡猎已经把它用于后续节点预测。
- 天气与存档无关，只取决于章节和时间槽（`SLOT_MS = 1h`）；同一章节同一小时只有一个天气，没有天气也是有效状态。
- 任务页（`quest.js`）的规则保持不变：只在当前章节匹配时采信页面实测天气。

## 3. 目标 / 非目标 / 反目标

**目标**

- 当前章节显示实测天气；其它章节显示模型推算。
- 天气不满足时，给出 24 小时内最早转成所需天气的整点；24 小时内没有就明说。
- 模型和页面都拿不到时，继续显示「请看游戏天气」，不冒充已知。
- 只影响带天气条件的来源；无天气路线和现有分组排序不变。

**非目标**

- 不自动跳转、不自动重开、不挂机。
- 不改任务页、游走神兽和巡猎的天气口径。
- 不预测「天气 + 时段」组合何时同时满足；只回答天气本身。
- 不做超过 24 小时的长预报。

**反目标**

- 把模型推算写成确定事实而不标注。
- 模型不可用时假装知道，或把未知当成「无天气」。
- 为每条路线重复扫描 24 小时，拖慢渲染。

## 4. 方案

考虑过三种：

- **A. 只接页面实时天气**：只在当前章节有效，其它章节仍要玩家自己看。最准但覆盖太小。
- **B. 实时 + 模型**：当前章节用实测，其它章节用模型推算当前小时。能覆盖整张清单，但没有回答「什么时候能做」。
- **C. B + 转天气时间（采用）**：在 B 的基础上，天气不匹配时用模型找 24 小时内最早的匹配整点。最省事，复用巡猎已有模型，新增逻辑集中在一处。

### 4.1 天气查询层

新增 `dex-weather.js`（UMD，零构建）：接收 `wild-model`、`dex-wild-data`、栖息地数据和图鉴数据，对外提供一次构建内的查询对象：

- `query({ save, now, live })`
  - `live`：`{ key, chapter, valid }`。`valid: true` 且 `key: null` 表示「确定没有天气」；`valid: false` 表示没读到。
  - `at(chapter)`：章节是当前章节且 `live.valid` 时返回 `{ key, source: "live" }`；否则返回 `{ key, source: "model" }`。模型给不出时返回 `undefined`。
  - `next(chapter, keys)`：从下一个整点起扫 24 个槽，返回最早一个 `{ at, key }`，没有则 `null`。
  - 按 `(chapter)` 和 `(chapter, keys)` 做构建内缓存，避免重复计算。

`wild-model.js` 增加一个纯查询 `weather.chapterAt(chapter, time)`：固定章节天气优先，其次用现有气候/哈希/地区偏移算法；夜晚按时间判断，不依赖玩家当前章节。返回值是天气 key 或 `null`，章节数据缺失时返回 `undefined`。现有 `weather.current` 行为不变，巡猎不受影响。

### 4.2 实时天气

`content.js` 把 `readSceneWeather()` 扩展成 `readLiveWeather()`：

- 优先复用 `readGameConditions()` 的天气（含战斗前的 `lastGameConditions` 快照）。
- 退回 `#arena.dataset.weather`。
- 返回 `{ key, chapter: save.adv.chapter, valid }`；只有读到游戏界面（或已有快照）时 `valid` 才为真。

`renderDex` 每次构建时创建一次 `dex-weather` 查询，把查询对象传给 `dexModel.build`；`quest.build` 继续接收原来的 `{ key, chapter }` 形状。

### 4.3 判定与文案

`dex-acquisition.js` 的 `localWeather` 改为可注入的天气查询；`dex-checklist.js` 和 `dex-paths.js` 把同一个查询透传给来源判定。没有查询时保持现有行为。

天气 chip：

- 实测且匹配：`现在：雨天`，`state: "active"`，来源可 `ready`。
- 模型且匹配：`推算：雨天`，`state: "active"`，来源可 `ready`。
- 实测不匹配：`现在：晴天 · 预计14:00转雨天`，`state: "waiting"`，来源 `blocked`。
- 模型不匹配：`推算：晴天 · 预计14:00转雨天`，`state: "waiting"`。
- 24 小时内没有：文案改成 `… · 24小时内无雨天`。
- 现在确定无天气：当前值写「无天气」。
- 完全未知：`需要雨天，请看游戏天气`，`state: "unknown"`，来源 `conditional`。

转天气时间只在目标路线其它条件都满足、天气是唯一待办时显示；章节未解锁、地区未开、徽章不够或道具不足时，仍以那些条件为主，不显示时间。跨天时写「明天03:00」。

### 4.4 涉及文件

- 新增 `dex-weather.js`，加进 `manifest.json`（在 `wild-model.js` 之后、`content.js` 之前）和 `dev/harness.html`。
- `wild-model.js`：新增 `weather.chapterAt`。
- `dex-acquisition.js`：天气改为可选查询，保持无查询时的旧行为。
- `dex-paths.js`：`prepare` 把 `ctx.weather` 传给 `acquisition.sourcesFor`。
- `dex-checklist.js`：`build` 接收天气查询，传给 `acquisition.missing` 与路径准备。
- `content.js`：`readLiveWeather`、构建查询、接线；删除或替换 `readSceneWeather` 的旧调用。
- `components.js`、`styles.js`：预计不需要改，chip 仍用 `kind` + `state`。
- `README.md`：更新图鉴清单与天气限制的说明；删掉「只能读取固定章节天气」的过时描述。
- 版本：`0.8.1 → 0.9.0`（新功能升第二位）。

## 5. 测试

按现有约定只写关键行为：

- `wild-model`：`chapterAt` 在第 40 章按槽返回 `storm/sun`；动态章节在固定时间给出稳定结果；章节数据缺失返回 `undefined`。
- `dex-weather`：当前章节实测覆盖模型；其它章节用模型；`next` 找到最早的匹配整点，24 小时内没有返回 `null`。
- `dex-acquisition`：天气已知且匹配时来源 `ready`；不匹配时 `blocked` 且文案带「预计」；未知时仍是「请看游戏天气」。
- 接线测试：`manifest.json` 顺序、`content.js` 使用新查询、`dev/harness.html` 加载 `dex-weather.js`。

不新增逐分支的文案测试。现有 `quest`、`hunt` 测试保持通过。

## 6. 风险与边界

- 模型是客户端复刻，非当前章节的结果是推算；文案用「推算/预计」明确区分。当前章节优先用页面实测，避免模型漂移时误导。
- 页面 DOM 结构变化时 `readLiveWeather` 可能读不到；此时退回模型，而不是当成「无天气」。
- 天气按章节整点变化，不处理跨章瞬间的旧快照；与任务页现有口径一致。
- 只回答天气，不承诺「转天气后路线一定可做」；其它条件由现有 chip 继续展示。
