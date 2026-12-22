# 传说／四天王种子级并行模拟设计

## 目标

- 传说和四天王的模拟在保持最多 6 个工作线程的前提下，把调度粒度从「区域」细化到「区域 × 队伍 × 种子」。
- 单区扫描、单区推荐和当前队评估同样使用最多 6 路并行，不再因为只请求一个区而退化为单线程。
- 结果、逐队进度、取消、缓存和错误行为与现有逻辑等价。

## 非目标

- 不改变战斗规则、种子生成、采样数、排序公式或 `seeds` 语义。
- 不提高 6 个工作线程的上限，不改变 macOS 隔离进程模型和 120 秒无进度超时。
- 不改界面结构、任务中心、缓存文件格式或缓存键。
- 不对同一「区域/地区 × 队伍 × 种子」重复模拟，不自动重试失败任务。
- 不改变结果中的 `team`、`order`、`runs` 顺序或字段格式。

## 现有约束

- `worker.mjs` 目前只在 `zones`/`regions` 数组长度大于 1 时进入 `simulateLegendPool`；单区请求走单线程路径。
- `simulateLegendPool` 按区域分片，每个 worker 顺序执行区域内所有队伍和全部种子。
- 种子之间已经完全隔离且确定性：`engine.mjs` 每次用 `Game.sandbox(structuredClone(Game.S), ...)` 执行，并在 `runLegendTrial` 注入 seed 随机源。
- 战斗缓存键只依赖脚本哈希、对手、战斗环境、队伍和种子，与执行顺序无关。
- 传说和四天王共用 `legend-pool.mjs`，两端必须保持相同行为。
- 日常验收命令为 `TZ=Asia/Shanghai node --test tests/*.test.js`。

## 方案比较

1. **统一 6-worker 任务池，按「区域/地区 × 队伍 × 种子」调度（已选）**：保留 6 路上限，所有区域和单区请求都共用任务队列；区域数不足或工作量不均时也能利用空闲 worker，单区推荐同样受益。代价是要把「准备队伍」和「逐种子模拟」两阶段拆开，并调整进度和缓存统计汇总。
2. **只在区域内把种子切成多份并行**：改动小，但区域数达到 6 时不会更快，单区还需要额外开池，且区域间工作量仍不均衡。
3. **每个种子一个 worker 或提高 worker 上限**：每个 worker 都要重复加载完整游戏脚本，启动和内存成本高，不采用。

## 设计

### 入口统一

- `worker.mjs` 对 `mode === "legend" || mode === "league"` 且请求包含数组（`zones` / `regions`）的情况统一进入 `simulateLegendPool`，包括数组长度为 1 的单区请求。
- 保留旧式扁平单区请求（`zone` / `region`）的兼容路径。
- 最终输出仍为 `{ results: { [zone/region]: ... } }`，压缩和分片返回逻辑不变。

### 两阶段执行

- **准备阶段**：池主线程先启动 `min(6, max(1, zones/regions 数))` 个 worker。每个 worker 只加载一次游戏脚本，负责校验请求、快照、区域/地区阶数，并在需要时用客户端 Optimiser 生成候选队伍；返回每个队伍的 `team`、`order`、`source`（或保留请求中已传入的队伍）。
- **模拟阶段**：准备完成后，把每个「区域/地区 × 队伍」的种子拆成独立任务（默认每个任务 1 个种子；实现可按小批合并连续种子以减少 IPC），放入共享队列。若任务数更多，再增量启动 worker，总数不超过 6。
- 每个 worker 复用已加载的引擎，每次只从主线程领取一个任务，执行该种子的战斗并返回种子索引和单局结果；完成后由主线程派发下一任务。模拟阶段不再重复生成候选队伍。
- 同一「区域/地区 × 队伍 × 种子」只会生成一个任务，避免重复模拟。

### 汇总与进度

- 主线程按「区域/地区 × 队伍」收集各任务返回的单局结果，按原始种子顺序拼成 `runs`；全部种子到齐后，沿用现有公式生成队伍结果：
  - 传说：`wins`、`worstHp`、`avgHp`。
  - 四天王：`clears`、`worstHp`、`avgHp`、`mostCommonFurthest`，并按现有规则排序。
- 每支队伍全部种子完成后只发送一次 `progress`，继续携带 `teamIndex`、`teamTotal`、`done`、`total`、`result`。`done` 在队伍完成时递增。
- 进度事件可能按队伍实际完成顺序乱序到达，消费方已按 `teamIndex` 汇总，不依赖事件顺序；最终结果始终按请求顺序整理。

### 缓存与错误

- `candidates` / `battles` 缓存消息沿用现有协议和缓存键；已有种子的逐局结果仍由 `teamCache` 命中并统计为复用。
- 每个区域/地区只在准备阶段生成一次候选队伍；各 worker 的 `teamCache.stats` 按现有字段求和到最终结果的 `cache`。
- 任一 worker 报错、退出或请求被取消时，关闭并终止池中全部 worker，不返回部分结果；已经写出的缓存条目按现有机制保留。
- 保留现有快照校验、错误文案、进度格式和 `sandbox-exec` 隔离。

### 代码拆分与测试

- 从 `legend-sim.mjs` / `league-sim.mjs` 拆出可复用的「准备条目」「执行单局」「汇总队伍结果」函数；`simulateLegendBatch`、`simulateLeagueBatch` 的导出和单线程行为保持不变，供直接测试和任务池共用。
- 新增或扩展测试覆盖：
  - 多区和单区都经过任务池；单区 1 队多种子会使用多个 worker，结果与单线程逐字段一致。
  - 四天王的汇总、排序和 `runs` 顺序与单线程一致。
  - 进度事件字段、次数和最终 `done/total` 正确；完成顺序变化不改变结果。
  - 种子数增加时复用已有逐局缓存，只模拟新增种子，缓存统计汇总正确。
  - worker 失败会清理其他 worker，现有取消、宿主退出、压缩和分片测试继续通过。
  - `TZ=Asia/Shanghai node --test tests/*.test.js` 全部通过。
- 更新 `README.md` 中传说/四天王的并行说明：单区和多区都按种子并行，最多 6 个工作线程。

## 影响文件

- `underground-predictor/legend-pool.mjs`
- `underground-predictor/worker.mjs`
- `underground-predictor/legend-sim.mjs`
- `underground-predictor/league-sim.mjs`
- `tests/legend-batch.test.js` 及必要的模拟器测试
- `README.md`
