# 传说模拟：Mega 周本与异色阶段设计

## 目标

在「队伍 → 传说」中补齐两类目前被排除的内容：

1. **Mega 周本**（客户端 `Raid Méga légendaire`，中文「传说超级团体战」）：

   - 在扫描地区下拉框中新增独立选项「Mega 周本」。
   - 选中「Mega 周本」时只列出 8 只传说 Mega；不选中时（包括「全部地区」）不出现 Mega 周本。
   - 8 只无论本周是否轮换到都可以模拟，并标出当前/下次轮换时间。
   - 按当前客户端流程：先「捕获」本体（步骤 7，`mcap`），捕获后开放 I–V 阶，V 阶后的 ✦ 异色阶段也作为一档纳入。
   - 支持把推荐队伍填入对应 `eventTeams["zone:<Mega形态ID>"]`，走 Raid 首页的团体战原生选队器。

2. **普通传说区的异色阶段（✦）**：

   - 已通关 V 阶但尚未捕获异色的普通传说区域，下一目标和阶选择器包含「✦」。
   - 只有真正捕获异色（`save.elite[zone].cx.caught`）才视为全通；仅击败过异色（`cx.won`）仍显示待捕获。
   - ✦ 作为第 6 阶支持推荐、当前队评估和填入，战斗规则由客户端真实执行。

## 为什么

现有「传说」模拟只覆盖普通区域精英 I–V：

- `legend-model.js` 明确排除了 `mega` 区域，`battle-data.js` 也没有提取 `LegendZones.MEGA_ZONES` 与 `MegaRaid` 的轮换信息。
- 普通区域的 `complete` 只看 `maxCleared >= 5` 或 `cx`，没有把异色捕获纳入目标；所以已经打完 V 阶但还没拿到异色的区域会被当成「已全通」。
- Mega 周本是每周二 24 小时轮换的独立玩法，只有一只可挑战、要求拥有本体；当前客户端流程还要先捕获本体，再打 I–V，最后处理 ✦。用户无法在现有页面提前比较 8 只 Boss 的通过率或准备队伍。

## 目标与非目标

### 目标

- 8 只 Mega 周本始终全部列出（在已解锁的存档上），按客户端循环顺序展示；当前/下次开放时间清楚可见。
- 普通传说区支持 I–V + ✦，Mega 周本支持捕获（●）+ I–V + ✦；两者都支持目标、阶选择、批量扫描、当前队评估、推荐与填入。
- Mega 周本作为独立地区筛选，与其他地区互斥；「全部地区」只包含六个普通地区。
- ✦ 模拟仍以客户端真实战斗的胜负和最差血量为准；不把 1% 捕获概率折算成胜率。
- 结果缓存、标旧、排序、推荐队数与种子数设置继续沿用现有传说页逻辑。
- 新增用户可见功能，按仓库约定升级扩展次版本号。

### 非目标

- 不实现每日异色团体战（3 人、2 位同伴）和章节超级团体战（天气触发、掉超级石）。
- 不联网调用游戏的 `mega_week` 云接口；轮换按客户端本地公式计算。
- 不模拟捕获概率、投球次数或树果效果；Mega 本体捕获（步骤 7）与 ✦ 异色捕获都只判断战斗是否能赢，不计算 1% 捕获概率。
- 不自动开始挑战，不直接改写存档里的队伍；填入仍通过游戏原生队伍选择器完成。
- 不改变普通传说区 I–V 的模拟、排序和队伍规则。
- 不在卡洛斯联盟未通关时把 Mega 周本混入普通地区列表。

### 反目标

- 不能因为打完 V 阶就把未捕获异色的普通区域或 Mega 周本标成「已全通」。
- 不能在「全部地区」里顺手带上 Mega 周本，破坏它与普通地区的互斥筛选。
- 不能在未拥有本体、不是当前轮换 Boss 或当前非开放时间时仍显示可填入。
- 不能把时间拨到某只 Boss 的周二来绕过门槛，导致天气、游走、树果等战斗环境变化。
- 不能用直接写 `localStorage` 代替原生选队器和现有填入校验。
- 不能破坏旧缓存中的普通 I–V 结果，或让 Mega 周本每周轮换时无谓清空模拟结果。

## 约束

- 扩展运行在 Chrome 扩展隔离环境，不能直接读取游戏页面的 `a.Cloud` / `a.MegaRaid` 运行时对象；数据来自 `dev/extract-battle-data.cjs` 生成到 `battle-data.js`。
- 客户端线上 Mega 周本的当周 Boss 来自服务器 `mega_week`；扩展不联网，使用客户端本地公式（巴黎时间、周二、8 周一循环、锚点 `2026-12-01`）推算。若服务器临时改过当周 Boss，页面上的「今日开放」可能不准；8 只仍可模拟，填入会被原生面板的安全检查拦住。
- 正式客户端在未登录或当前不是周二的线上环境下不会显示可挑战的团体战面板；扩展仍可按本地规则展示/模拟，但「填入并前往」依赖游戏内面板真实出现，面板缺失时给出明确错误提示。
- 客户端 Mega 周本的队伍也存在 `eventTeams["zone:<Mega形态ID>"]`，但选队入口不在冒险地图，而在 Raid 首页的传说超级团体战面板。
- 客户端 Mega 周本和普通区域异色阶段共用精英战斗路径：普通区域异色用 `Adventure.startZone(zone, 6)`，内部把阶数转成 5 并带上 `chroma` 标记；v0.6.247 的 Mega 周本先进入捕获阶段 `Adventure.startZone(zone, 7)`（内部按 Elite I 数值并带上 `mcap` 标记），捕获后才开放 Elite I–V 与 ✦。
- 普通区域的异色阶段有 `ELITE.CHROMA` 倍率；Mega 区域没有对应倍率，因此 Mega 的 ✦ 战斗数值与 V 阶相同。
- 客户端 v0.6.247 的 Mega 周本捕获前置：`capDone` = `save.elite[zone].mc.caught || save.elite[zone].got?.[1] === "capture"`（兼容旧存档）；`MegaRaid.nextStep` = `!capDone ? 7 : eliteNext || (chromaStage === 2 ? 6 : 0)`；只有 `mc.caught`（或旧字段）之后才能进入 I–V。
- 没有浏览器页面的真实客户端环境时，模拟器通过本地 `sandbox-exec` 和 `dev/local/pokecatch-app.js` 运行，测试依赖该文件存在。

## 方案比较

### 1. Mega 周本的列表与地区筛选

1. **独立 `mega` 地区 + 8 只全部列出（已选）**
   - 下拉框新增「Mega 周本」；「全部地区」只表示六个普通地区，且与 Mega 互斥。
   - 8 只常在列表中，标出当前/下次开放时间；任意一只都能模拟。
   - 代价是需要把 Mega 目标从普通区域循环中拆出，并统一处理筛选、分组和缓存。
2. 把 Mega 放在卡洛斯地区或「全部地区」中
   - 实现最少，但和 Mega 是独立周本、用户要求互斥筛选的预期不符。
3. 只显示本周轮换到的一只
   - 最贴近游戏入口，但无法提前准备其他 Boss，违背「都拉出来」。

### 2. 捕获阶段与 V 阶后的 ✦ 异色阶段

1. **普通区域与 Mega 周本都纳入第 6 档「✦」，Mega 额外支持捕获阶段 7（已选）**
   - 完成判定与游戏一致：以 `cx.caught` 为准；`cx.won` 只表示击败过异色。
   - 模拟仍用客户端真实战斗，普通区域的 `ELITE.CHROMA` 倍率由客户端自动应用。
   - Mega 在 v0.6.247 先捕获本体：步骤 7 使用 Elite I 数值和 1% 捕获；捕获后才开放 I–V。
   - 代价是模型、阶选择器、模拟器校验、填入标题和现有测试都要扩展到 6/7。
2. 只给 Mega 加 ✦，普通地区保持 I–V
   - 范围小，但用户明确要求普通地区也补齐，而且会把未捕获异色的普通区域显示成全通。
3. 只展示 ✦ 状态，不做第 6 档模拟/填入
   - 少改模拟器，但无法为 V 阶后的队伍给出胜率和填入；与「都做」不符。

### 3. Mega 周本的模拟方式

1. **沙箱内绕过周轮换和本体门槛，保持当前时间和真实战斗（已选）**
   - 和现有模拟器绕过时间窗口/通关门槛的方式一致；天气、游走、树果、种子都保持 `asOf` 对应状态。
   - 复用 `Adventure.startZone` / `Adventure.step` 和客户端真实数值，不用自写战斗模型。
2. 把沙箱时间拨到每只 Boss 对应的周二
   - 不需要绕过周轮换判断，但会改变天气时段、游走位置、树果有效期和 `asOf` 快照，结果不再代表当前盒子能打的真实环境。
3. 只模拟当前周轮换 Boss
   - 用户已要求 8 只全部列出并可模拟，排除。

### 4. Mega 周本的填入

1. **复用原生选队器，新增 Raid 首页团体战导航（已选）**
   - 填入前校验开放状态、本体、当前阶和队伍规则；通过后打开 `#evt-pick`，复用 `runTeamFill` 的校验与恢复逻辑。
   - 代价是 `content.js` 需要多一条导航路径，且要在打开面板前给出明确失败原因。
2. 第一版只展示推荐，不提供填入
   - 范围小，但用户明确要求「要的」。
3. 直接写 `eventTeams` 到 localStorage
   - 绕过原生选队器和存档一致性，违反现有填入流程，排除。

## 已确认的决策

- 「全部地区」与「Mega 周本」互斥；「全部地区」只看六个普通地区。
- Mega 周本 8 只全部列出，任意一只都可以模拟。
- 普通传说区做 I–V + ✦；Mega 周本做捕获（步骤 7）+ I–V + ✦。
- Mega 周本支持「填入并前往」，走 Raid 首页的传说超级团体战原生选队器。
- 扩展不联网取 `mega_week`，按客户端本地轮换公式推算开放状态，并在界面中给出提示/说明。

## 客户端机制与数据

### 数据来源

`dev/extract-battle-data.cjs` 从本地官方客户端提取以下内容到 `battle-data.js`：

- `legendZones.MEGA_ZONES`：客户端 `LegendZones.MEGA_ZONES`（8 只，含 `mega`、`id`、`base`、`zone`、`region`、`hp`、`power`、`burst`、`tips` 等）。
- `legendZones.MEGA_RAID`：
  - `ON`、`REWARDS`：来自 `CONFIG.MEGA_RAID`（v0.6.247：`1 gem, 2 gem, 3 frame, 4 gem, 5 gem`）；
  - `BOSSES`：来自 `MegaRaid.BOSSES` 的 8 只顺序；
  - `WEEKDAY`、`TIME_ZONE`、`ANCHOR`：来自 `MegaRaid` 的本地轮换公式（当前为周二、`Europe/Paris`、`2026-12-01`）。
- `legendZones.ELITE.CHROMA_CONFIG`：来自 `CONFIG.ELITE.CHROMA`（当前 `{ ON: true, CATCH: 0.01 }`）；保留现有 `ELITE.CHROMA` 作为倍率表，避免重命名生成字段。
- `ELITE.ADJ` 已经包含 Mega 区域的 `[hp, power]` 倍率；`ELITE.CHROMA` 没有 Mega 区域条目，客户端按 `[1, 1]` 处理。

### Mega 周本轮换

客户端本地规则：

- 以 `Europe/Paris` 的日历日期为准；周二 00:00 至周三 00:00 为 24 小时开放窗口。
- `weekKey` 是当前巴黎日期所在周期的周二日期（周二到周日取本周二，周一取上周二）。
- Boss 序号：`round((Date.parse(weekKey) - Date.parse(ANCHOR)) / (7 * 86400000))`，对 `BOSSES.length` 取非负模。
- 当前顺序：`71501, 73801, 73821, 77191, 71502, 73841, 73811, 73831`。
- 2026-12-15（周二）的 Boss 是 `73821`（原始盖欧卡）。

目标模型输出：

- 当前是否周二（巴黎）以及当前周期的 Boss；
- 每只 Boss 的下一次开放时间戳；
- 每只 Boss 的 `capDone` 与进度步骤：
  - `capDone = Boolean(record?.mc?.caught || record?.got?.[1] === "capture")`；
  - `!capDone` → 下一步 `nextTier = 7`（捕获本体）；
  - `capDone` 且 `maxCleared < 5` → `nextTier = maxCleared + 1`；
  - `capDone` 且 `maxCleared >= 5` 且未 `cx.caught` → `nextTier = 6`（✦ 异色捕获）；
  - `complete = capDone && maxCleared >= 5 && Boolean(cx?.caught)`。
- 对每只 Boss 的 `open` / `reason`：
  - `locked`：未解锁或功能关闭；
  - `done`：已捕获异色；
  - `missing-base`：未拥有本体；
  - `not-tuesday`：当前不是巴黎周二；
  - `not-this-week`：是周二但不是本周轮换 Boss；
  - `null`：现在可以挑战。
- `open` 为真必须同时满足：已解锁、功能开启、巴黎周二、本周 Boss 匹配、已拥有本体、未完成。

### 异色阶段

客户端 `LegendZones.chromaStage(zone)`：

- 普通区域：
  - `cx.caught` → 3（已捕获）；
  - `cx.won` → 2（已击败，待捕获）；
  - `eliteBest >= 5` → 1（可挑战异色）；
  - 否则 0。
- Mega 区域：
  - `cx.caught` → 3；
  - `eliteBest >= 5` → 2；
  - 否则 0。
- 当 `CONFIG.ELITE.CHROMA.ON` 为假时，普通区域不进入异色阶段；当前客户端配置为真。

进入第 6 档：

- `Adventure.startZone(zone, 6)` 要求 `chromaStage` 为 1 或 2；内部把阶数改为 5 并带上 `chroma: 1|2`。
- 战斗节点为 100 级、闪光 Boss，普通区域使用 `ELITE.CHROMA` 倍率；Mega 区域无额外倍率。
- 普通区域 `chromaStage = 1` 胜利后变为 2；`chromaStage = 2` 胜利后客户端会按 `ELITE.CHROMA.CATCH`（1%）尝试捕获，成功写入 `cx.caught`。
- Mega 区域直接是 `chromaStage = 2`，每次胜利都进行 1% 捕获尝试。
- 任何情况下只有 `cx.caught` 才算异色捕获完成；仅仅赢下战斗不等于完成。

进入第 7 档（仅 Mega）：

- `Adventure.startZone(zone, 7)` 要求 `!capDone`，内部把 `elite` 设为 1 并带上 `mcap: true`。
- 战斗数值同 Elite I，胜利后客户端按 `ELITE.CHROMA.CATCH`（1%）尝试捕获；成功写入 `save.elite[zone].mc.caught`，失败累计 `mc.tries`。
- `capDone` 之后才允许步骤 1–6；旧存档的 `got[1] === "capture"` 也视为已捕获。

### 队伍与存档

- Mega 周本队伍键：`eventTeams["zone:<Mega形态ID>"]`；读取时客户端会按区域连接规则过滤，再走 `eliteTeam`：最多 1 只传说/幻兽、最多 1 只 Mega、同种/形态去重和互斥规则。
- 普通区域异色阶段与普通精英阶段使用同一区域队伍和同一队规则。
- 队伍不包含额外自动替换；没有登记队伍时仍回退到冒险队伍，并报告归一化后的变化原因。

## 设计

### 1. 数据提取

修改 `dev/extract-battle-data.cjs`，从当前客户端提取并写入：

```text
legendZones.MEGA_ZONES: Array<{ mega, id, base, zone, region, hp, power, burst, tips, ... }>
legendZones.MEGA_RAID: {
  ON, REWARDS, // v0.6.247: { 1: "gem", 2: "gem", 3: "frame", 4: "gem", 5: "gem" }
  BOSSES, WEEKDAY, TIME_ZONE, ANCHOR,
}
legendZones.ELITE.CHROMA_CONFIG: { ON, CATCH }
```

- `MEGA_ZONES` 用 `LegendZones` 导出名找到对应变量并求值，不手写常量。
- 现有 `legendName` 辅助只匹配 `\w+`，而当前客户端的 `MEGA_ZONES` 变量名以 `$` 开头（`$e`）；提取时应使用支持 `$` 的标识符模式，并对 `MEGA_RAID` 的 `BOSSES` 数组按完整数组表达式求值。
- `MEGA_RAID` 的配置从 `CONFIG.MEGA_RAID` 提取，`REWARDS` 必须使用客户端值，不手写覆盖；`MegaRaid` 模块中的 `BOSSES` 数组通过导出字段 `BOSSES:<var>` 找到实际变量名再求值（v0.6.247 已从 `A` 改为 `N`，不能硬编码变量名）；顺序、星期、时区、锚点同样从模块提取，避免硬编码。
- 重新运行 `dev/README.md` 中的生成命令，不手编辑 `battle-data.js`。
- 在 `tests/battle-data.test.js` 锁定 8 只 Mega、奖励映射、轮换顺序/锚点和 `CHROMA_CONFIG`。

### 2. `legend-model.js`

#### 2.1 区域解析与辅助

- 将 `MEGA_ZONES` 加入 `zones` Map，使 `eligible`、`currentTeam`、`zoneAllowed`、`gemOf`、`scoreCandidates` 可以按 Mega ID 查找到区域；实际区域的 `region` 仍为 `kalos`，用于连接存档队伍归属判断。
- 新增/复用：
  - `regionDone(save, "kalos")`：`save.adv.unlocked > kalos.chapter || badges.includes(kalos.badge)`；
  - `megaUnlocked(save)`：`MEGA_RAID.ON` 且（`regionDone(kalos)` 或 `save.megaRaid.ignoreLock`）；
  - `chromaOn()`：普通区域按 `ELITE.CHROMA_CONFIG.ON`，Mega 按 `MEGA_RAID.ON`；
  - `megaRotation(asOf)`：按客户端规则返回当前周期、当前 Boss、每个 Boss 的下次开放时间；
  - `matchesLegendRegion(target, region)`：
    - `region === "all"` → `target.region !== "mega"`；
    - `region === "mega"` → `target.region === "mega"`；
    - 其他 → `target.region === region`。
  - 导出 `matchesLegendRegion`（或等价 helper）供 controller 和 content 共用，避免三处筛选规则漂移。

#### 2.2 `targets(save, asOf)`

**普通传说区域**（保持现有排除：`wb`、`noElite`、`mega`、`roam`、`mch`）：

```text
maxCleared = min(clearedTier(save, zone.id), 5)
chromaOn   = ELITE.CHROMA_CONFIG.ON
stage      = chromaStage(save, zone.id, maxCleared)  // 0..3
complete   = chromaOn ? Boolean(cx?.caught) : maxCleared >= 5
finalTier  = chromaOn ? 6 : 5
nextTier   = complete ? finalTier : Math.min(maxCleared + 1, finalTier)
```

- `maxCleared >= 5` 且 `!cx.caught` 时 `nextTier = 6`，`complete = false`。
- `cx.won` 但未捕获时不标记完成。
- `cx.caught` 后 `complete = true`，`nextTier = 6`（用于查看/复算 ✦），`gem` 仍按原有奖励规则计算；6 阶没有宝石图标。
- `chromaOn` 为假时保持旧的 `maxCleared >= 5` 即完成，`nextTier = 5`。
- 行上增加 `chromaStage`（供界面展示「✦ 未击败 / ✦ 待捕获 / ✦ 已捕获」）与统一的 `reward` 字段（1–5 来自 `ELITE.REWARDS`，6 为 `"shiny"`）。

**Mega 周本**（当 `megaUnlocked(save)` 为真时，按 `MEGA_RAID.BOSSES` 顺序输出 8 行）：

```text
zone        = MEGA_ZONES 中的条目（id 为 Mega 形态 ID）
region      = "mega"                 // 独立筛选分组，不占用普通 kalos 组
kind        = "mega"
boss        = zone.id
name        = dex[boss].name
zoneName    = zone.zone              // 例如 Caverne Azurée
base        = zone.base
baseName    = dex[base].name
ownsBase    = ownedIds.has(base)
maxCleared  = min(clearedTier(save, zone.id), 5)
capDone     = Boolean(record?.mc?.caught || record?.got?.[1] === "capture")
stage       = chromaStage(save, zone.id, maxCleared) // 0 / 2 / 3
complete    = capDone && maxCleared >= 5 && Boolean(cx?.caught)
nextTier    = !capDone ? 7 : complete ? 6 : Math.min(maxCleared + 1, 6)
reward      = !capDone ? "capture" : nextTier === 6 ? "shiny" : MEGA_RAID.REWARDS[nextTier] ?? null
```

- 所有 8 只都输出；即使本周未轮换或未拥有本体也保留。
- `gem`：当 `reward === "gem"` 时，使用 `gemFor(boss, nextTier, 4)`（至尊宝石，属性规则与客户端一致）；其他奖励无宝石。
- 目标行额外带 `capDone`；界面用 `reward === "capture"` 显示捕获步骤，`nextTier = 7` 时阶选择器显示「捕获」。
- 轮换信息：
  - 每个目标带 `rotation: { active, nextOpenAt }`；
  - `open` / `reason` 按前述 `open/reason` 规则；
  - 即使未拥有本体或已完成，也保留 `nextOpenAt`，界面可继续显示下次轮换日期。
- `megaUnlocked` 为假时 `targets` 不返回 Mega 行；在「Mega 周本」筛选下由界面显示空状态说明「通关卡洛斯联盟后开放」。

#### 2.3 候选评分

- `scoreCandidates` 对第 7 档使用 `effectiveTier = 1`（Elite I 数值），对第 6 档使用 `effectiveTier = 5`；用 `effectiveTier` 计算阶数抗性与 `ELITE.HP/POWER`。
- 第 6 档应用 `ELITE.CHROMA` 倍率（`ELITE.CHROMA[boss] ?? ELITE.CHROMA[zone.id] ?? [1, 1]`），与客户端 `eliteKnobs(zone, boss, 5, true)` 一致；Mega 无条目，等价于 `[1, 1]`。
- 实际批量扫描仍使用客户端 Optimiser 生成候选，再由模拟器跑真实战斗；模型评分只服务单区候选测试/兜底。
- 队伍约束继续使用 `teamRulesOf.keyOf`（所有 Mega 共享一个 `"mega"` key，最多 1 只 Mega）和 `ELITE.LEGENDS`（最多 1 只传说/幻兽）。

#### 2.4 当前队与填入校验

- `currentTeam` 对 Mega ID 使用 `eventTeams["zone:<id>"]`，回退冒险队伍；沿用 `teamRules` 与 `ELITE.LEGENDS`。
- `legendFillBlock`：
  - 普通区域：仅允许 `tier === target.nextTier` 且 `!target.complete`；因此 `nextTier = 6` 时允许填入 ✦，`cx.caught` 后拒绝。
  - Mega 区域：`!capDone` 时只能填入 `tier === 7`（捕获步骤）；捕获后才允许 I–V/✦；除上述外，如果 `target.open === false`，按 `reason` 返回明确原因：
    - `not-tuesday`：今日不是周二，团体战未开放；
    - `not-this-week`：本周不是该 Boss，无法前往；
    - `missing-base`：尚未拥有 `<baseName>`，无法挑战；
    - `locked`：通关卡洛斯联盟后开放；
    - `done`：已捕获异色。
  - 队伍规则不变：最多 6 只、去重、互斥、最多 1 只传说/幻兽、最多 1 只 Mega。
- 继续导出 `legendFillBlock(save, zone, tier, order)` 兼容现有调用。

### 3. `legend-controller.js` 与设置

- `REGIONS` 增加 `"mega"`。
- `background.js` 的 `LEGEND_REGIONS` 增加 `"mega"`，存储设置允许并回读该值。
- 扫描与展示统一使用 `matchesLegendRegion`：
  - `region === "all"`：只扫描六个普通地区，不扫描 Mega 周本；
  - `region === "mega"`：只扫描 Mega 周本；
  - 具体地区：只扫描该地区普通传说区。
- `legend-controller.snapshot()` 继续保留全量 `targets` 供单区查找与缓存校验；展示层和 `computeLegendScan` 通过统一 helper 过滤。
- `snapshot()` 里用于判断过期的 `scanTiers` 也使用同一 helper：选「全部地区」时不要把 Mega 周本算进本次扫描；选「Mega 周本」时只算 Mega。
- `computeLegendScan` 对 Mega 目标的 `nextTier = 6/7` 也发起 `{ zone, tier: nextTier, generate: "client" }` 请求。
- `legendFillDetails` 的标题/阶标签支持 6 → `✦`、7 → `捕获`；Mega 标题使用「Mega 周本 · 名称 · ✦/捕获/阶」。
- 缓存键继续按 `zone / tier / order / seeds` 和现有 `simulationSignature`：
  - Mega 周本不把周轮换加入模拟签名（同一 Mega 的战斗不随周变化，天气/树果等已由 `asOf` 进入签名）；
  - 旧 `legendCacheV1` 保持兼容，新 6 阶结果按新 key 保存。

### 4. `underground-predictor/legend-sim.mjs`

#### 4.1 阶数与校验

- `validateLegendZone` 允许 1–5；第 6 档在 `entry.entry.mega || CONFIG.ELITE.CHROMA?.ON` 时允许（模拟器位于 localhost，客户端 `chromaOn` 为真）；第 7 档仅允许 Mega 区域。
- 请求对象新增/沿用 `zone/tier/teams` 结构；结果中的 `tier` 保留请求值（6/7），不把请求阶数改写成内部战斗阶。

#### 4.2 沙箱准备

- `prepareZone`：
  - 普通区域第 1–5 档：`record.t = tier - 1`；第 6 档：`record.t = 5`、`record.r.t = 5`，并删除沙箱中的 `record.cx`（`chromaStage = 1`）。
  - Mega 第 7 档（捕获）：`record.t = 0`、`record.r.t = 0`（如有 `r`），删除 `record.cx`、`record.mc` 和等于 `"capture"` 的 `record.got[1]`，使 `capDone = false`；进入 `Adventure.startZone(zone, 7)`（`elite = 1, mcap = true`）。
  - Mega 第 1–5 档：设置 `record.mc = { caught: 1 }`（`capDone = true`）并重写 `record.t/r.t = tier - 1`；第 6 档：设置 `record.mc = { caught: 1 }`、`record.t/r.t = 5`，删除 `record.cx`（`chromaStage = 2`）。
  - Mega 区域：在沙箱里设置 `save.megaRaid.ignoreLock = true`，并确保本体物种在 `save.mons` 中；同时在每场战斗期间把 `MegaRaid.open` / `MegaRaid.isBoss` 临时替换为对 Mega 区域返回真，并在 `finally` 恢复。这只绕过周轮换、解锁和本体门槛，不改变 `eliteKnobs`、`ELITE_CHROMA`、`elite`、`mcap`、`shiny` 等战斗规则。
  - 普通区域第 6 档继续沿用现有 `prepareZone` 的补徽章、删 `when/moon`、确保区域状态为 done 的逻辑。
- `enterZone` 保持调用 `Adventure.startZone(zone.id, tier)`；客户端内部负责把 6 转成 5 + `chroma`、把 7 转成 1 + `mcap`。
- 战斗循环、`STEP_LIMIT`、确定性种子和 HP 汇总不变。

#### 4.3 客户端候选生成

- `clientTeams` 的 `boss` 对象对第 6 档使用 `elite: 5`、第 7 档使用 `elite: 1`（实际战斗阶），`id` 仍为 `LegendZones.eliteFoe(entry)`；`Adventure.counterParts` 保持现有行为。
- `entry.opponent` 包含 Mega 区域 ID、Boss ID 与请求阶数，保证候选/战斗缓存键不混淆 V 与 ✦。
- Mega 队伍生成后仍由客户端 `Game.eliteTeam` 归一化（1 传说 + 1 Mega + 同种/形态去重）。

### 5. 界面 `components.js`

- 地区下拉框新增 `["mega", "Mega 周本"]`；与「全部地区」互斥。建议放在「全部地区」之后、六个地区之前，便于找到。
- `regionNames` 增加 `mega: "Mega 周本"`；分组标题、排序模式下的地区标签、扫描范围文案（如「扫描 Mega 周本」）均使用此名称。
- Mega 行：
  - 显示 Boss 名称与 `zoneName`；
  - 显示进度状态：`待捕获`（`!capDone`）/ `下一阶 ...` / `✦ 待捕获` / `已捕获 ✦`；同时显示轮换徽标 `今日开放` / `下次开放 MM-DD`、缺本体提示 `需拥有<本体>`；
  - 阶选择器为 I–V + `✦` + `捕获`（最多到 `nextTier`），默认 `nextTier`；`nextTier = 7` 时选项 7 标为 `捕获`；
  - 奖励展示：宝石奖励继续用现有 `legend-gem` 图标（至尊宝石 title）；捕获/边框/✦ 用简洁文本或复用现有小徽标，不引入新视觉体系；
  - 控制按钮保留「计算推荐」「计算当前队」，Mega 行的导航按钮文案为「前往团体战」。
- 普通传说行：
  - `nextTier = 6` 时显示「下一阶 ✦」或「✦ 待捕获」；已捕获后显示「已全通」并可选 ✦ 复算；
  - 现有「已全通」「当前时段无法挑战」「游戏内未开放」等徽标保留。
- 阶标签 helper：`1..5` 映射 `I..V`，`6` 映射 `✦`，`7` 映射 `捕获`；所有 `LEGEND_RANKS[value - 1]` 调用点（行状态、阶选择器、填入确认）统一替换。
- 进度条文案保持「已模拟 X / Y 区」；空状态在 `region === "mega"` 且未解锁时显示「通关卡洛斯联盟后开放」，否则保持「暂无传说区域」。

### 6. 填入与导航 `content.js`

- `legendFillDetails(zone, tier, teamKey)`：
  - 从全量 `targets` 查找目标；`tier === 6` 显示 `✦`，`tier === 7` 显示 `捕获`；
  - 使用扩展后的 `legendRegionNames`（含 `mega: "Mega 周本"`）解析地区名，避免回退到英文 `mega`；
  - 标题：普通区域为「<地区> · <Boss> · 阶/✦」；Mega 为「Mega 周本 · <Boss> · 阶/✦」。
- `registeredFillSpec("zone:")`：
  - 读取目标是否为 Mega；Mega 时 `label` 用「Mega 周本」或「团体战」，其余保持「区域」。
  - `block` 继续调用 `legendModel.legendFillBlock`，因此 Mega 的开放/本体/阶数校验在填入前和打开面板后都会执行。
- 新增 Mega 团体战导航：
  - `openMegaTeamDetails(zone, tier)`：切到 Raid 页并回到首页；点击 `[data-raid-drawer="mega"]` 打开传说超级团体战抽屉；等待 `[data-mr-team="<id>"][data-mr-tier="<tier>"]` 按钮可用。
  - `zoneTeamButton(zone, tier)` / `openTeamPicker` 对 Mega 走上述路径，不再走冒险地图的 `openZoneTeamDetails`。
  - `goToRegisteredMap("zone:<megaId>")` 同样走 Raid 首页团体战入口；按钮文案对 Mega 显示「前往团体战」。
- `runTeamFill` 不变：仍由 `findZonePickerCell` 在 `#evt-pick` 中选择成员，按顺序填入，关闭后校验 `eventTeams["zone:<id>"]`；Mega 的原生面板使用同一个 `#evt-pick`。
- 填入前置检查必须能处理：
  - 当前不是周二 / 本周不是该 Boss / 未拥有本体 / 已捕获异色 → 直接提示原因，不打开错误的页面；
  - 面板尚未加载或已被游戏关闭 → 沿用现有错误提示与 `openingRegisteredMap`/`fillStatus` 防重入。

### 7. 缓存、排序与刷新

- `legendController` 的排序、推荐队数、种子数、地区设置、任务中心进度、取消逻辑继续复用。
- Mega 周本扫描使用与普通区相同的批量请求和 6 路 worker 池；进度按区计数，8 只 Mega 各占 1 区。
- 缓存键增加阶数 6/7 的区分；旧缓存普通 I–V 不迁移、不丢失。
- 切换地区不触发自动扫描；打开页面仍只读存档并展示缓存。
- 轮换状态（今日开放/下次日期）随 `asOf` 重新计算，但不使已有 Mega 战斗结果失效。

### 8. 版本、文档与数据更新

- 这是用户可见功能：`manifest.json` 次版本号 `0.46.0 → 0.47.0`，同步更新 `README.md` 当前版本段落（`tests/wiring.test.js` 校验）。
- 开始版本升级前按仓库约定运行 `.agents/skills/update-pokecatch-client/SKILL.md` 的客户端版本检查；如本地客户端不一致，先更新 `dev/local/` 并重新生成数据，再升级版本。
- 更新 `README.md` 的「传说」说明：Mega 周本独立地区、8 只轮换、普通区和 Mega 都支持 ✦ 异色阶段、填入走 Raid 首页团体战面板。
- 不改旧设计文档的历史结论；本文件记录新的行为。

### 9. 测试

- `tests/battle-data.test.js`：Mega 8 只、`MEGA_RAID` 配置/顺序/锚点、`ELITE.CHROMA_CONFIG`。
- `tests/legend-model.test.js`：
  - 普通区域 V 后未捕获异色时 `complete=false`、`nextTier=6`；`cx.caught` 后完成；`cx.won` 不等于完成；
  - Mega 目标全部列出（解锁后）、地区为 `mega`、轮换状态（周二/非周二、巴黎日界线、锚点循环）、本体持有标记；
  - Mega 规则：未捕获时 `nextTier=7`、`capDone=true` 后按 `maxCleared` 进入 I–V/✦；V 后 `nextTier=6`，`cx.caught` 后才完成；Mega 宝石奖励为至尊宝石且类型正确；
  - `matchesLegendRegion` 互斥行为；
  - 6 阶候选评分/队伍归一化（1 传说 + 1 Mega）。
- `tests/legend-controller.test.js`：
  - `region = "all"` 不扫描 Mega；`region = "mega"` 只扫描 Mega；设置持久化；
  - 6 阶缓存按区/阶保存和失效隔离。
- `tests/legend-sim.test.js`：
  - 普通区域 tier 6 可通过客户端真实战斗模拟并应用 `ELITE_CHROMA`；
  - Mega 8 只中至少覆盖典型 Boss（含不同 `hp/power` 和天气）的 tier 7/1/5/6 模拟；批量 `generate: "client"` 能在不切时间的情况下模拟非当前周 Boss；
  - 非 Mega 区在客户端禁止 6 阶时不接受 6 阶；模拟前后请求与沙箱存档不变。
- `tests/legend-components.test.js` / `tests/legend-fill.test.js`：
  - 地区下拉包含 Mega 周本且互斥；
  - Mega 行状态、捕获/✦ 阶选择、填入按钮与不可用原因；
  - 普通区域的 ✦ 行和填入标题；
  - `legendFillBlock` 对 Mega 的本体/轮换/完成校验。
- 最终运行：`TZ=Asia/Shanghai node --test tests/*.test.js`。

## 留给实现者的判断

- 具体提取 `MegaRaid` 轮换常量的 AST/正则写法，以当前 `dev/extract-battle-data.cjs` 的风格为准。
- Mega 行的状态徽标和奖励提示可以复用现有 `legend-*` / `rec-*` 样式，只加必要的小样式；不扩展现有对话框体系。
- Mega 行默认按 `MEGA_RAID.BOSSES` 顺序展示；排序下拉选胜率排序时与普通目标一起排序。
- Mega 目标在「Mega 周本」筛选下未解锁时的空状态文案，沿用中文界面语气。
