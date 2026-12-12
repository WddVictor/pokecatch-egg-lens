# 四天王／精英联盟整套队伍推荐设计

## 目标

在「队伍推荐」页新增第 5 个标签「四天王」，按当前存档给出每个地区精英联盟的整套联盟战推荐：

1. 列出已开放联盟的地区、下一阶（精英 I–V）、四天王与冠军名单。
2. 计算当前登记队伍或冒险队伍整套通关的采样结果。
3. 用客户端战斗规则生成并模拟推荐队伍，按全通率和最差血量排序。
4. 支持把推荐队伍填入 `league:<地区>`，只填队，不开始挑战。

推荐针对「四天王＋冠军等客户端联盟成员连续作战、每场前回满、失败回第一位」这一整套流程，不按单个四天王拆开推荐。关都等地区为 5 场，合众在固定客户端中为 6 场；实现必须使用客户端实际成员数，不硬编码 5。

## 为什么

精英联盟要求同一支队伍连续击败全部联盟成员，游戏原生界面只显示当前下一阶和成员名单，不能回答：

- 这套盒子现在能否整套通关；
- 如果失败，通常倒在第几位；
- 哪些宝可梦能同时应付全体成员的属性与招式；
- 有没有比游戏自动选队更强的整套阵容。

传说 Boss 标签已经验证了「客户端真实战斗 + 本地模拟器 + 手动刷新 + 缓存 + 填入」的路径。联盟可以复用同一套基础设施，但必须把单场胜负改成整套全通，并单独处理联盟队伍键和失败回退。

## 目标与非目标

**目标**

- 只列出满足游戏内联盟开放条件、且尚未全通 V 的地区。
- 每个地区只计算当前 `nextTier`，不预测更高阶。
- 显示当前队伍来源：联盟登记队伍、冒险队伍或不可用。
- 默认模拟 10 个种子、推荐 1 队；可配置 10–60 个种子、1–3 队。
- 推荐结果同时表达全通率、最常倒在第几位和最差剩余血量。
- 扫描按地区流式返回，支持取消和进度。
- 结果缓存；存档、队伍、游戏版本或模拟环境变化后标旧，手动刷新才重算。
- 支持填入联盟登记队伍，并在填入前预检成员、顺序和地区资格。
- 刷新只属于「四天王」标签，不触发糖果、方块首领、地下通道或传说计算。

**非目标**

- 不模拟未开放的更高阶，不把 10 次采样写成必然通关。
- 不在打开标签或存档轮询时自动扫描。
- 不自动开始挑战，不直接修改真实存档。
- 不模拟普通联盟章节、道馆训练家或后续冠军巡游；通关信号是 `leagueEliteDone`。
- 不对失败自动重试，不把多次失败后的通关包装成一次通关。
- 不展示完整战斗日志、逐招伤害或逐场概率。
- 不把四天王各自的最优单场队伍拼成一套队伍；推荐始终按全体成员整体评分和整套模拟。

**反目标**

- 不把「打赢冠军」当成「整套通关」。
- 不把第一次 `victory` 当成联盟完成。
- 不因为昼夜、天气或游走变化隐藏一个已开放的联盟。
- 不在登记队伍存在但非法时静默改用冒险队伍。
- 不因为扫描耗时超限就把五次失败当成一次成功。
- 不在填入过程中开始战斗。

## 现有基础与约束

- `save-wire.js` 已解包 `eliteLeague`、`eventTeams`、`team`、`mons`、`adv`、`link` 等字段。
- `legend-model.js` 已提供候选过滤、同种/形态去重、互斥和传说数量限制的可复用规则。
- `legend-controller.js` 已提供目标列表、手动扫描、单区计算、渐进结果、缓存和过期状态。
- `legend-sim.mjs` 已证明可以在本地 Node 中加载客户端、使用 `Game.sandbox()`、注入确定性随机源并逐事件推进。
- `content.js` 已有原生队伍选择器填入、顺序校验和失败恢复流程。
- `battle-data.js` 目前没有联盟成员队伍、联盟阶级倍率或联盟开放章节范围，需要扩展生成数据。
- 客户端确认的联盟规则：
  - `leagueOpen(region)` 需要地下通道开放、地区剧情完成、且该地区存在联盟章节。
  - `leagueCan(region, tier)` 只允许 `tier === leagueBest + 1`。
  - `leagueBest = save.eliteLeague?.[region]?.t ?? 0`，范围 I–V。
  - 联盟队伍使用 `eventTeams["league:<region>"]`；没有登记时使用冒险队伍。
  - 五场战斗前都有宝可梦中心，失败会回到第一位；通关先发出 `leagueEliteDone`，之后才继续普通联盟章节。
  - 联盟队伍最多 6 只、最多 1 只传说/幻之宝可梦，并按物种/形态去重和互斥。
  - 原生选队键为 `league:<region>`，入口按钮为 `[data-lg-team="<region>"]`。

## 方案比较

### 候选生成

1. **冠军优先**：只按最后一位冠军配队，再跑整套联盟战验证。扫描最快，但容易在前几位非冠军成员处翻车；不采用。
2. **成员加权综合分（已选）**：对每位成员用客户端 `counterParts` 计算候选克制分，非冠军成员各占 1 份权重，冠军占 2 份权重；生成基础队后再用完整整套联盟战模拟验证。速度接近传说 Boss，且能把冠军压力纳入配队。
3. **逐成员锚点搜索**：分别围绕每位成员生成候选，再加综合队，全部跑整套联盟战。覆盖更全，但默认扫描时间和 CPU 明显更高，留作后续扩展。

### 控制器复用

1. **复制一套联盟控制器（未选）**：改动最小，但缓存、取消、过期和进度逻辑会重复。
2. **把 `legend-controller.js` 的最小假设参数化（已选）**：只移除把目标键强制转成数字的假设，保留数字键的传说行为和字符串键的联盟行为；联盟使用独立的设置和缓存键，避免结果串用。
3. **抽出全新通用模拟控制器（未选）**：最干净，但会牵动已经稳定的传说和地下通道流程，收益不足以覆盖回归风险。

### 界面入口

1. **新增第 5 个标签「四天王」（已选）**：和其他队伍玩法并列，入口稳定，和现有推荐页结构一致。
2. **并入「传说」标签**：少一个标签，但两类目标、缓存和填入键不同，容易混淆。
3. **单独助手页面**：入口更显眼，但队伍功能分散，菜单变长。

## 数据

扩展 `dev/extract-battle-data.cjs`，从 `dev/local/` 的客户端生成到 `battle-data.js`：

```text
league: {
  regions: {
    kanto: {
      lastChapter: 13,
      championBadge: "Maître",
      championLeader: "Blue",
      members: [
        { leader, sprite, type, champion: false, team: [87, 91, 73, 80, 124, 131] },
        ...
        { leader, sprite, type, champion: true, team: [...] }
      ]
    },
    ...
  }
}
```

同时把 `CONFIG.ELITE.LEAGUE` 提取到 `legendZones.ELITE.LEAGUE`：

- `POWER`：I–V 的联盟训练家强度倍率。
- `FRAMES`：获得联盟边框的阶数。

契约：

- `members` 必须按游戏实际顺序排列，最后一位为 `champion: true`。
- `lastChapter` 是该地区最后一个联盟章节（冠军章），不是地区最后一个普通章节。
- `championBadge` 与 `championLeader` 用于复刻客户端 `regionDone`。`adv.paidLeaders` 对应的冠军付费重赛不作为联盟开放依据：付费重赛本身意味着联盟已经完成，客户端也不会用它单独开放联盟。
- `team` 只用于展示和候选评分；真实战斗仍由客户端 `Adventure.startLeague` 生成。
- 形态缺失或联盟章节结构变化时，提取器明确失败，不生成猜测数据。
- 重新生成 `battle-data.js` 时沿用 `dev/README.md` 的临时文件替换流程，不提交 `dev/local/`。

## 共享模型

新增 `league-model.js`，UMD 纯函数，不访问 DOM、不写存档：

```text
targets(save, asOf)                 -> 可开放地区、下一阶、成员、完成状态
currentTeam(save, region)           -> 联盟登记队伍 / 冒险队伍 / 不可用原因
eligible(save, region)              -> 可参赛 PC 个体
candidates(save, region, tier)      -> 廉价候选描述（由本地模拟器生成实际队伍）
signature(save, region, tier, order, seeds)
simulationSignature(save, asOf)
leagueFillBlock(save, region, tier, order) -> string | null
```

### 目标

- 遍历 `data.league.regions`，只保留：
  - 地下通道已开放（`adv.badges` 含 `Forêt`）；
  - 地区剧情完成：接受 `adv.unlocked > lastChapter` 或对应冠军徽章；不把 `adv.paidLeaders` 当作联盟开放依据；
  - 存在联盟成员。
- `maxCleared = save.eliteLeague?.[region]?.t ?? 0`。
- `complete = maxCleared >= 5`。
- `nextTier = complete ? 5 : maxCleared + 1`。
- 已完成 V 的地区保留「已全通」行，但不生成新扫描目标和填入按钮。
- `open` 只表示「下一阶可挑战」，不阻止读取缓存或展开历史结果。

### 当前队伍

- 如果当前正进行该地区的联盟挑战（`save.adv.league?.reg === region`），当前队伍优先取 `save.adv.league.team`，来源标为“挑战中”；此时填入按钮禁用，并提示结束当前挑战后再填。
- 否则优先读取 `save.eventTeams["league:<region>"]`。
- 登记队伍为空时，按地区连接方向读取冒险队伍：
  - 同侧使用 `save.team`；
  - 切换到目的地时使用 `save.link.stash.team`。
- 使用与客户端一致的归一化：
  - 只保留 PC 中可用个体；
  - 按物种/形态去重；
  - 应用互斥关系；
  - 最多 1 只传说/幻之宝可梦；
  - 最多 6 只，非法成员显示 warning。
- 登记队伍原始数组非空、但归一化后为空时，显示“登记队伍不可用”和 warning，不回退冒险队伍。
- 登记队伍原始数组为空时，才按客户端行为回退到进行中的挑战队伍或冒险队伍。

### 候选

扩展只描述目标；实际候选由本地模拟器使用客户端 `Adventure.counterTeam` 生成：

1. 对每只合法个体，分别计算它对五个成员队伍的成员分；每个成员分是该个体对该成员队伍全部物种的 `counterParts` 平均值。
2. 每个 `counterParts` 输入必须与客户端多对手选队一致：`{ id: 对手物种 ID, level: 100, boss: false }`；不设置 `rank`、`elite` 或 `statMult`。
3. 五个成员分按四天王权重 1.0、冠军权重 2.0 加权，作为个体综合分。
4. 按物种/形态保留每个物种的最高分个体。
5. 调用 `Adventure.counterTeam(pool, 6, 1)` 生成基础队。
6. 用 `Game.eliteTeam` 归一化顺序、物种和传说数量。
7. 需要多队时，移除当前队中综合分最低的成员后重新生成，最多 3 队；不足时返回实际数量，不用重复个体凑数。

冠军权重是初始常量，放在本地模拟器集中配置；后续可用实战记录校准，但不能把权重写死进 UI 文案。

## 本地模拟器

新增 `underground-predictor/league-sim.mjs`，复用现有 sandbox、随机源和进度协议。

### 请求

```text
{
  mode: "league",
  save,
  asOf,
  seeds,
  regions: [
    { region: "kanto", tier: 1, teams: [], generate: "client", candidates: 1 }
  ],
  build,
  acceptCompressedResults: true
}
```

### 准备沙箱

每次试跑在 `Game.sandbox()` 中复制存档：

1. 确保地下通道开放徽章存在。
2. 确保地区剧情完成；必要时补足地区冠军徽章或 `adv.unlocked`。
3. 把 `save.eliteLeague[region].t` 设为 `tier - 1`，满足 `leagueCan`。
4. 设置 `save.team`、`save.road` 和 `save.eventTeams["league:<region>"]` 都为推荐顺序。
5. 调用 `Adventure.startLeague(region, tier)`。
6. 校验 `Game.teamMons()` 的 UID 和顺序与请求一致；不一致立即报 `BLOCKED`。

### 整套联盟战

循环 `Adventure.step()`：

- 收到 `leagueEliteDone`：整套通关，停止。
- 收到 `defeat`：本次失败，停止，使用 `defeat.before` 计算失败时的剩余血量。
- 其他事件继续推进，直到安全上限。
- 绝对不能把第一次 `victory` 当结束，也不能等 `chapterEnd`；`chapterEnd` 已包含后续普通联盟章节。

每次运行返回：

```text
{
  cleared: boolean,
  battlesWon: number,
  furthest: number,       // 1–members.length；失败时第几位倒下
  worstHp: number,        // 五场中的最低剩余血量比例
  avgHp: number,
  turns: number
}
```

### 结果与排序

每队汇总：

```text
{
  team, order, source, seeds, clears,
  worstHp, avgHp, mostCommonFurthest, runs
}
```

排序：

1. `clears` 降序；
2. `worstHp` 降序；
3. `avgHp` 降序；
4. `turns` 升序（只作为稳定排序的最后一项）。

界面显示 `全通 N/seeds`；有失败时显示 `最常倒在第 X 位`。没有失败时显示 `最差血量 Y%`。

### 批量与进度

- 一次扫描用一个批量请求，宿主加载一次客户端脚本。
- 进度包含 `stage:"league"`、`region`、`teamIndex`、`teamTotal`、`done`、`total`。
- 单区评估或单区推荐仍复用同一入口，数组长度为 1。
- 使用现有 4–6 路 worker，按地区/队伍/种子分发；结果与顺序无关，按请求地区汇总。
- 取消请求时 abort 所有 worker，不写缓存。

## 刷新与缓存

- 打开「四天王」标签只读取存档和缓存，不自动扫描。
- 点击标签自己的刷新图标才启动扫描。
- 扫描只请求推荐队伍；当前队伍通过展开详情里的「计算当前队」单独评估，不把当前队混入默认批量扫描，避免默认耗时翻倍。
- 设置：
  - 地区：全部或单地区；
  - 种子数：10–60，默认 10；
  - 推荐队数：1–3，默认 1。
- 设置保存到 `leagueSettings`，缓存保存到 `leagueCacheV1`，与传说缓存分开。
- 缓存键包含：
  - 游戏脚本 build；
  - `simulationSignature(save, asOf)`（覆盖存档、队伍、联盟进度、地区连接和模拟天气槽）；
  - 地区；
  - 阶；
  - 推荐队数；
  - 种子数；
  - 队伍 UID 顺序。
- 点击刷新总是重算当前范围；设置改变时取消未完成请求并标旧。
- 扫描使用点击时的存档快照；扫描期间存档变化时，完成后按当前存档标旧。

## 界面

标签栏变为：

```text
糖果工厂 | 方块首领 | 地下通道 | 传说 | 四天王
```

顶部控制：

```text
全部地区 ▾   模拟 10 次 ▾   推荐 1 队 ▾   [↻]
```

每个地区一行：

```text
关都   精英 I   [四天王]  [冠军]   全通 9/10 · 最常倒在冠军   ▸
```

- 每位成员头像使用各自队伍第一只宝可梦的图标，冠军加「冠军」标签。
- 展开后显示：
  - 成员名单：名字、属性、冠军标记、队伍成员；
  - 当前配队及来源（挑战中 / 联盟登记 / 冒险队伍）；
  - 「计算当前队」按钮与当前配队通过率；
  - 推荐队伍，默认折叠；
  - 每队显示 `全通 N/10`、最差血量、倒在第几位；
  - 「填入」按钮；
  - warning 列表。
- 已全通 V 的地区显示「已全通」，不显示填入。
- 未扫描时显示空状态和刷新提示，不生成猜测结果。
- 扫描中显示 `已模拟 X / Y 区`、确定型进度条和取消按钮。
- 样式复用现有 `rec-*`、`legend-*`、头像网格和折叠详情，不引入新视觉体系。

## 填入联盟队伍

- 原生入口：地图中当前地区的联盟行 `.mp-row[data-ch="L"]`，进入联盟详情后切到 `[data-lg-view="elite"]`，点击 `[data-lg-team="<region>"]`。
- 选队键：`league:<region>`。
- 容量 6，允许少于 6 只；推荐不足时按实际数量填入并明确显示缺口。
- 填入前检查：
  - 地区目标存在且 `tier === nextTier`；
  - 地区尚未全通；
  - 当前没有正在进行的同地区联盟挑战；
  - 所有 UID 在 PC 且可用于该地区；
  - 物种/形态不重复；
  - 不存在互斥成员；
  - 传说/幻之宝可梦合计不超过 1。
- 填入流程：
  1. 预检推荐成员都能在原生选择器里找到；
  2. 确认覆盖该地区的联盟登记队伍；
  3. 清空后按推荐顺序逐只填入；
  4. 核对 `save.eventTeams["league:<region>"]` 的 UID 顺序；
  5. 不开始挑战，不自动回滚半成品。
- 填入前确认文案明确写出「将清空该地区的联盟登记队伍，再按推荐顺序填入，不开始挑战」。
- 填入失败时提示检查联盟登记队伍；不做自动重试或自动开始。

## 文件划分

- 新增：`league-model.js`、`underground-predictor/league-sim.mjs`
- 修改：`legend-controller.js`（目标键不再强制数字，保持数字键兼容）
- 修改：`dev/extract-battle-data.cjs`、`battle-data.js`
- 修改：`underground-predictor/engine.mjs`（支持 `mode:"league"`）
- 修改：`underground-predictor/worker.mjs`、`underground-predictor/predict.mjs`
- 修改：`components.js`、`styles.js`、`content.js`
- 修改：`manifest.json`（加载顺序、版本 `0.38.0`）
- 修改：`README.md`
- 新增：`tests/league-model.test.js`、`tests/league-sim.test.js`、`tests/league-components.test.js`、`tests/league-fill.test.js`
- 修改：`tests/battle-data.test.js`、`tests/legend-controller.test.js`、`tests/wiring.test.js`

## 测试与验收

**数据**

- `battle-data.js` 包含六个地区的联盟成员名单，顺序正确，最后一位为冠军；合众 6 位，其余地区 5 位。
- Kanto 冠军为 Blue，成员的队伍 ID 与客户端一致。
- `ELITE.LEAGUE.POWER` 和 `FRAMES` 被提取。

**模型**

- `eliteLeague.kanto.t = 0` 显示精英 I；`t = 5` 显示已全通。
- 地区剧情未完成、地下通道未开放时不生成可扫描目标；只有 `adv.unlocked > lastChapter` 或对应冠军徽章视为完成，`adv.paidLeaders` 单独存在时不开放联盟。
- 登记队伍为空时回退冒险队伍；登记队伍原始非空但归一化后为空时显示不可用，不回退。
- 同地区联盟挑战进行中时，当前队伍取 `adv.league.team`，来源为“挑战中”，并禁用填入。
- `leagueFillBlock` 拒绝重复、互斥、地区不符、超过 1 只传说和错误阶数。

**模拟**

- 同一存档、地区、阶、顺序和种子得到相同结果。
- 首次 `victory` 不结束；`leagueEliteDone` 才算全通；首次 `defeat` 记录失败位置。
- 失败时使用 `defeat.before`，成功时取五场中的最低剩余血量。
- 模拟不修改请求存档，也不写入真实存档。
- 候选生成队伍不超过 6 只、传说不超过 1 只、顺序不重复。

**控制器与界面**

- 打开标签不自动扫描；点击刷新才扫描。
- 扫描只跑联盟，不调用传说、糖果、方块首领或地下通道。
- 默认扫描不包含当前队伍；点击「计算当前队」才单独模拟当前队。
- 缓存命中不重复模拟；存档或版本变化后标旧。
- 结果按 `clears → worstHp → avgHp` 排序。
- 已全通地区不显示填入；未扫描显示空状态。
- 填入只写 `eventTeams["league:<region>"]`，不开始挑战。

**全量**

```bash
TZ=Asia/Shanghai node --test tests/*.test.js
```

现有功能不得回归；`manifest.json` 与 README 版本一致。

## 风险

- 客户端联盟章节、成员或队伍结构变化时，提取器需要同步；失败时明确报错，不猜数据。
- 成员综合分是启发式，可能漏掉“针对某一位成员换入冷门成员”的队伍；最终结果仍由整套联盟战模拟决定。
- 每次扫描的模拟量约为传说 Boss 的 5 倍；默认 1 队、10 种子控制首次等待，更多队伍作为显式选项。
- 10 个种子只能筛查，不能证明必然通关；界面必须保留采样口径。
- 原生地图和联盟详情 DOM 变化只影响填入，不影响模拟和展示。
- 联盟失败会自动回到第一位；模拟必须在第一次 `defeat` 停止，不能把后续重试算进同一次结果。

## 留给实现者

- 冠军权重 `2.0` 的最终取值，以及是否按成员队伍总种族值归一化。
- 缓存存放细节、worker 分发粒度和进度消息格式。
- 联盟行中成员头像、属性标签、冠军标记的具体排版。
- 填入确认文案和地图导航的容错细节。
- 后续是否加入「五锚点搜索」作为可选的高精度模式。
