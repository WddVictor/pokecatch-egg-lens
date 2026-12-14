# 共用宝可梦提取模块设计

## 意图

`data.js` 与 `battle-data.js` 目前由两个提取器分别解析同一份游戏客户端，
各自维护宝可梦名称和形态名称。结果是同一个 ID 在两个文件里可能叫不同名字：

- `data.js` 的 82 个形态使用中文标签和全角括号；
- `battle-data.js` 的非 Mega 形态直接使用客户端法语标签，例如
  `代欧奇希斯 (Forme Attaque)`、`洛托姆 (Forme Chaleur)`；
- 成长报告只读 `data.js`，所以 Mega 个体（例如 `71301` 超级暴鲤龙）只能显示 `#71301`。

目标是把“解析客户端 + 生成规范名称”收进一个共用提取模块，让两个生成文件
共用同一份 ID/名称事实，同时保留两个运行时文件的轻量接口。

## 目标

- 新增 `dev/lib/pokemon-data.cjs`，集中解析两个提取器共用的客户端数据。
- `dev/extract-pokemon-data.cjs` 与 `dev/extract-battle-data.cjs` 都使用该模块。
- `data.js` 的生成结果保持字节级不变。
- `battle-data.pokemon` 中凡是 `data.js` 也有的 ID，名称与 `data.js` 完全一致。
- 成长报告的 `nameOf(71301)` 返回 `超级暴鲤龙`。
- 新增一致性测试，防止两个生成文件再次漂移。

## 非目标

- 不合并 `data.js` 与 `battle-data.js` 两个运行时文件。
- 不改游戏客户端版本，不更新 `dev/local/`。
- 不改战斗数值、招式、学习表、队伍推荐或联盟逻辑。
- 不新增第三个运行时数据文件。
- 不手工编辑任何生成文件。

## 约束

- 当前输入固定为客户端 `v0.6.233`，SHA-256
  `5718a4349b4ceb6f57aa773ea5ad700f62535f0b44668933f931273a72c2a52b`；
  语言包 SHA-256
  `f7d3bb3baf5295831442abeb2d2574ec74031f30306bd42d97fc6ecfc8cb801d`。
- 生成文件只能通过提取器重建，使用临时文件 + `mv`。
- `dev/local/`、存档快照和登录态不进入仓库。
- 完成前运行 `TZ=Asia/Shanghai node --test tests/*.test.js`。

## 方案

考虑过三种做法：

1. **共用提取模块（选用）**：两个提取器保留各自的输出视图，但共用解析和命名。
2. **直接合并两个运行时文件**：可行，但会让只读图鉴的测试和 harness 解析 1 MB
   战斗数据，并需要改 `manifest.json`、全局名和大量测试，收益低于成本。
3. **只给成长报告加名称兜底**：能修 `#71301`，但不能消除两个生成文件的名称漂移。

选用方案 1：把共享放在生成期，而不是运行时。

## 设计

### 新模块 `dev/lib/pokemon-data.cjs`

对外只暴露两个入口：

- `parse(clientSource, languageSource)`：返回两个提取器共用的原始数据。
  - `zh`、`strings`
  - `pokemonList`（721 个基础种）
  - `dexForms`（`data.js` 当前使用的 82 个形态条目）
  - `battleForms`（`battle-data.js` 当前使用的 158 个形态条目，含 50 个 Mega）
  - `specials`（战斗专属个体）
  - `evolutions`（含客户端追加进化）
  - `questEggs`、`eggVariant`、`flipEvolutions`
- `buildNames(parsed)`：返回 `Map<id, name>`，按以下优先级生成：
  1. 721 个基础种：语言包名称；
  2. 82 个 `dexForms`：沿用 `data.js` 现有命名逻辑（中文标签、全角括号、
     洛托姆家电特殊名）；
  3. 其余 `battleForms`：同一套本地化标签；Mega 保留现有模板
     （`超级…` / `原始…`）；
  4. `specials`：保留现有 `special.name || strings[label] || label` 逻辑。

`data.js` 的形态名优先于 `battle-data.js` 的通用命名，确保共享 ID 完全一致。

### `dev/extract-pokemon-data.cjs`

删除重复的 `POKEDEX`、`FORMS`、`KALOS`、`EVOLUTIONS`、语言包解析，
改为调用 `parse` 和 `buildNames`。输出对象结构与顺序保持不变，确保
`data.js` 字节级不变。

### `dev/extract-battle-data.cjs`

删除重复的基础种、形态、进化、语言包解析，以及本地 `formName`。
战斗专属的 `moves`、`typeChart`、`config`、`candyRun`、`blocBoss`、
`legendZones`、`league` 等提取逻辑保持不变。`pokemon` 条目的名称从
`buildNames` 获取，其余字段仍由现有合并逻辑生成。

### 成长报告

`.agents/skills/pokecatch-growth-plan/scripts/plan.cjs` 的 `nameOf`
在 `data.js` 查不到时回退到 `battle-data.pokemon`，从而解析 Mega 个体。
同步更新该技能的 `SKILL.md` 名称规则：先 `data.js`，再 `battle-data.js`。

## 测试

新增 `tests/extraction-consistency.test.js`：

- `data.js` 的 721 个基础种全部存在于 `battle-data.pokemon`，且
  `name / key / legendary / mythical / captureRate` 一致；
- `data.js` 的 82 个形态全部存在，且名称一致；
- 守住 `battle-data` 的 881 个个体与 158 个形态数量。

更新 `tests/growth-plan.test.js`：

- `nameOf(71301) === "超级暴鲤龙"`。

先写测试并确认失败（当前 82 个形态名称不一致、`71301` 解析为 `#71301`），
再实现共享模块并重建生成文件。

## 验证

1. 用固定输入重建 `data.js` 与 `battle-data.js`。
2. `git diff data.js` 应为空。
3. `git diff battle-data.js` 只应包含生成时间和形态名称变化。
4. 运行成长报告，确认 R5 列表显示“超级暴鲤龙”。
5. 运行完整测试套件。

## 版本

本次是生成期一致性重构，不改变扩展功能入口，不单独 bump `manifest.json`。
若要与扩展发布同步，按项目约定先运行 `update-pokecatch-client` 检查，再决定
patch 版本。
