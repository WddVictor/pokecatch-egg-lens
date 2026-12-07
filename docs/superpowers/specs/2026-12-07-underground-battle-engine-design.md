# 地下通道完整战斗引擎移植 — 设计

日期：2026-12-07
状态：待用户批准

## 1. 背景

`underground.js` 目前用一套简化模拟估算地下通道能到达的层数：固定 `enemyMult`、按等级直接出手、单段伤害、简化状态。用户要求不再靠调系数，而是把游戏真实的战斗引擎移植过来，做到和存档里 `under.slots[].res` 的预测项逐项一致。

客户端源码（`dev/local/pokecatch-app.js`，不提交）显示：`a.Underground.simulate` 并不是独立的地下战斗公式。它把队伍放进 `Game.sandbox`，用 `under|<run>|plan` 生成节点计划、`under|<run>|fight` 作为战斗随机序列，然后反复调用 `Adventure.step()`。所以层数完全由这套确定性队列决定；要逐项一致，必须复刻这套队列，而不是继续校准系数。

当前工作区里的地下通道 tab、栏位读取、填入逻辑保留；本设计只替换模拟层。

## 2. 目标

- 新建 `battle-engine.js`，忠实移植 Adventure 中地下通道实际走到的战斗与节点推进子集。
- 对同一份存档、同一只已出发槽位，重算结果与 `under.slots[].res` 的 `floors`、`guards`、`camps`、`lost` 一致。v1 只针对 100 级队伍。
- 保留现有推荐搜索、主题评分、候选过滤、当前队伍读取和「填入」行为。
- 不修改存档；不发送游戏请求；不调用游戏内部 API。
- 生成文件与测试可复现：`TZ=Asia/Shanghai node --test tests/*.test.js`。

## 3. 非目标

- 不移植糖果工厂、宝可方块首领、战斗塔、传说区、联盟、Raid 的战斗。
- 不重做地下通道的 UI、推荐分数或候选规则；只把 `simulate` 接到新引擎。
- 不生成或校验 `res.loot`、`res.at`、`res.hp`、`res.xp` 的完整轨迹；验收先只看 `floors/guards/camps/lost`。`at/hp/xp` 可作为后续增强。
- 不移植低于 100 级的 XP/升级路径。100 级时客户端 `gainXp` 直接返回，所以 v1 不提取 XP 曲线/等级上限；低于 100 级的个体不进入地下推荐，也不承诺预测一致。
- 不兼容旧版本产生的计划结果。2026-12-01 的存档没有 `under.n`，其 `res` 与当前客户端的 `under|0|plan` / `under|1|plan` 都对不上；无法用当前种子复现，只能当结构样本，不能当验收基准。
- 不在运行时加载或执行游戏客户端代码（游戏对象未挂到 `window/globalThis/self`，整包在闭包里）。

## 4. 反目标

- 通过调整 `enemyMult`、`GUARD_MULT`、伤害倍率等系数让数字「看起来对」。
- 为了让推荐更快而用近似战斗决定最终排名。
- 把 `dev/local/` 的客户端、存档或账号数据提交进仓库。

## 5. 约束

- 零构建、content script 直接运行；新文件需要加入 `manifest.json` 的 `content_scripts.js`，顺序在 `battle-model.js` 之后、`underground.js` 之前。
- 运行时只读 `save`；`battle-engine.js` 不碰 DOM、不写 localStorage。
- 数据从 `dev/local/pokecatch-app.js` 提取到 `battle-data.js`；原始文件和存档快照留在 `dev/local/`（已 gitignore）。
- 测试使用脱敏 fixture；fixture 不得包含玩家名、tag、账号、云端数据。
- 扩展版本按大功能升第二位：`0.13.5` → `0.14.0`。

## 6. 方案与取舍

考虑过三条路：

**A. 新建 `battle-engine.js`，`underground.js` 只保留计划/推荐/适配（选定）**
- 战斗核心可单测，未来战斗塔/传说区可复用。
- 计划生成与推荐的耦合留在 `underground.js`，不污染引擎。
- 代价是要新增 manifest 接线和一批提取常量。

**B. 只改 `underground.js`，原地替换近似战斗**
- 文件少、接线少；但引擎与推荐耦合，无法单独测，文件会失控。

**C. 运行时调用游戏自己的代码**
- 已确认游戏对象没有全局导出，客户端是 3.4MB 闭包；不可行，也不符合只读边界。

选 A。

## 7. 架构

```
battle-data.js       提取的静态数据（新增战斗常量、状态元数据、夜间/赌场数据）
battle-model.js      已有：statsOf / maxHp / movePower / moveAcc / typeMultiplier / bestMoveAgainst
battle-engine.js     新：Adventure 战斗核心 + simulateAdventure
underground.js       主题池、节点计划、候选/推荐、结果适配
content.js           读取栏位、传入 run/start、展示
```

`battle-engine.js` 暴露：

- `create({ data, battle })` → engine 对象。
- `engine.awayDice(save, key)` / `engine.fixedRoll(save, kind, key, index)`：与客户端一致的 RNG；`underground.js` 的计划也用它，避免两份实现。
- `engine.damage({ level, power, attack, defense, stab, effectiveness, levelGap, critical, variation })`、`engine.hitPowers(key, rng)`、`engine.minPower(key)`：纯函数，供单测。
- `engine.simulateAdventure({ save, team, nodes, floorAt, camps, run, night, casinoUnlocked, rng })`
  - 输入：队伍（按槽位顺序的 mon 对象）、节点数组、节点→层映射、随机营地层数组、run 索引、夜间标记、当前地区赌场是否已解锁；`rng` 可选，测试可注入脚本随机序列。
  - 输出：`{ floors, guards, camps: number[], lost, steps }`。
  - `lost` 为 `"wild"` / `"guard"` / `null`；`camps` 按 `camps.filter(floor <= floors + 1)` 截取。
- `engine.plan?` 不放在引擎里；计划由 `underground.js` 生成。

`underground.js`：

- `poolFor(theme)` 按客户端 `Me` 规则生成 wild/guard 池。
- `planFor(theme, run, start, save)` 按 `under|<run>|plan` 生成节点、楼层映射、`foes/gfoes/camps`。`start` 是起始层（存档字段 `slot.from`，不是 `slot.start` 时间戳）；低于 `start` 的层不生成节点、不消耗计划随机数。
- `slot.start` 是发送时间戳，只用于夜间倍率和展示；`slot.from` 才是起始层。实现时要修正 `content.js` 里把 `slot.start` 当层数的读法。
- `simulate(team, context, save)` 调 `engine.simulateAdventure`，并把 `floors → floor`、`lost → allKo` 适配给现有 UI。
- `recommend` / `current` / `recommendAll` 保留，只替换模拟调用。
- `eligible` 只返回 100 级个体（v1 范围）；低于 100 级不进入推荐。

### run 索引

- 已出发槽位：直接使用存档里的 `res`，不重算。`res` 里没有 run，验收时用 `res.foes/gfoes/camps` 反推。
- 未出发栏位/推荐：使用 `save.under.n ?? 0` 作为下一次 `send` 的 run。游戏在 `send` 时用 `n` 作为种子，随后 `n += 1`；推荐展示的是「如果现在出发」的结果。
- `recommendAll` 同时推荐多个栏位时，按栏位顺序使用 `n + index` 作为假设的 run，并在 UI 文案里说明这是按顺序出发的估计；验收不依赖推荐结果。

## 8. 游戏机制映射

以下规则来自当前客户端；实现时按此逐条对照，不按结果反推。

### 8.1 计划与节点

`under|<run>|plan` 使用 `awayDice`（`fixedRoll("away", key, 0..3)` 初始化，xorshift 变体）。从 `start` 层开始，对 `start..500` 层依次：

1. 从 wild 池抽一只（每次一个随机数）。
2. 以 `CONFIG.UNDERGROUND.CAMP` 概率决定随机营地（每次一个随机数）。
3. 若层数是 `GUARD_EVERY` 的倍数，从 guard 池抽一只（每次一个随机数）。

低于 `start` 的层不生成节点、不消耗任何计划随机数；`foes` 对应位置为 `null`。`start` 来自 `slot.from`，不是发送时间 `slot.start`。

每层节点顺序：

- 野生训练家节点（1 只，等级 `levelAt(floor)`，`statMult = statMultAt(floor)`）。
- 若随机营地：治疗节点。
- 若守卫层：治疗节点，然后守卫训练家节点（1 只，`statMult *= GUARD_MULT`，`guard: true`）。

守卫层的治疗节点不计入 `camps`；`camps` 只记录随机营地层。最终结果的 `camps` 按客户端 `camps.filter(floor <= floors + 1)` 截取。

对手池：

- wild：所有已完成地区的最大图鉴范围内、属性匹配主题、最终进化、非传说/幻兽/幼年/特殊个体的宝可梦；最大图鉴取「已完成地区 dex[1] 的最大值，至少 151」。验收时如果当前存档的图鉴已经比发送时更全，用 `res.foes` 在 `{151,251,386,493,649}` 里反推发送时的最大图鉴。
- guard：神奥 387–493 中属性匹配、非传说/幻兽/幼年/特殊、且在当前范围内为最终进化的宝可梦，按种族值总和降序取前 `GUARD_POOL`（10）只。
- 主题来自存档 `under.slots[].theme` 或 `under.next[bay]`。

`floorAt` 按客户端 `_e` 的节点顺序生成。层数语义是「完整清过的层」：在第 f 层战斗中失败时，`floors` 停在 f-1；守卫失败也停在 f-1。

### 8.2 战斗状态与回合

每场战斗是一个 `battle` 对象：`kind:"trainer"`、`enemies`、`allies`、`foes`、`queue`、`slots:1`、`turn`、`calm`、`sr`（状态抗性计数）等。地下节点的训练家只有 1 只，所以是 1 对 1 的队列，但队伍有 3 只，倒下后换人。

- 每步开始时，若没有战斗，先用 fight 随机序列 Fisher–Yates 洗牌 `team`（3 个 uid）。
- 战斗开始：`Ts` 设置 `slots=1`，计算敌方 HP，`zn` 送出场，`pa` 排行动顺序。
- 上场选择不是「队伍第一只」：`zn` 用 `ys` 对存活队伍按对当前敌人的对局评分排序，取评分最高的；已经上场过的会加 0.1 惩罚。倒下后同理换下一只。
- 行动顺序 `pa`：按速度降序；麻痹速度乘 0.25；速度相同用一次随机数决定先后。每轮每只存活单位一个行动。
- 队列空时：`turn++`、`calm++`；若 `calm > STALL_ROUNDS(8)` 或 `turn > MAX_ROUNDS(200)`，按客户端原样结算：玩家总 HP 比例 > 敌方且非 elite 时，对每只敌人设 HP 0 后调用 `Qn`（普通敌人正常胜利并前进节点；只有 `bo` 为真的传说/veiled/spirit 才走 1 HP 逃跑）；否则 trainer 清战斗、前进节点并记 `fled`，wild/static 直接逃跑。所有这些分支都会前进节点，不会产生 `defeat`。造成伤害会重置 `calm`。

### 8.3 选招

玩家侧：

1. 先 `Vn`：在当前可学招里找「按最低威力、0.85 浮动也能打空目标当前 HP」的招；有则选命中最高、其次威力最高的一只。
2. 否则 `Kn` 不带招 → `tn`：遍历可学招，跳过黑名单、威力 0、类型免疫；用 `((2*lvl/5+2)*power*atk/def/50+2) * 命中率 * STAB * 天气 * 属性克制` 打分，取最高。
3. `tn` 的 `atk/def` 要乘状态修正（灼烧 atk×0.75、中毒 spa×0.75、睡眠 def×0.75、冰冻 spd×0.75）。
4. 30% 概率改用状态招（`STATUS_MOVE_CHANCE`）；Ditto 的 struggle 情况会强制。状态招取可学招里最后一只威力 0 且带状态效果的招。

敌方侧：同样先 `Vn`（`qa = ENEMY_DAMAGE[kind] * power`），否则 `Kn` 回落到 `tn` 的最优招。

Ditto（id 132）：攻击方是 Ditto 且目标不是 Ditto 时，用目标的种族 id 计算类型、种族值和招式；这是客户端 `Kn/tn/Vn` 的既有行为。

### 8.4 命中、连击与伤害

- 命中：`random()*100 > acc` 则 miss。攻击方对象维护一个「上次 miss」标记：上次 miss 后下一次必中（不消耗命中随机数），本次 miss 则设置标记。
- 属性克制 `xs`：按属性表连乘，再夹在 `[TYPE_EFF_MIN=0, TYPE_EFF_MAX=4]`；为 0 时直接无伤害。
- 连击 `hitPowers`：`MULTI_HIT` 为数组时逐段使用；为 "2-5" 时先按 `MULTI_HIT_ODDS` 抽段数；为数字时重复该段数。每段独立抽暴击和 0.85–1.0 浮动。
- 伤害 `Es`：
  `floor((2*lvl/5+2) * power * atk / max(1, def) / 50 + 2)`
  再乘 `STAB(1.5) × 天气 × 属性克制 × 1.06^(攻方等级-守方等级) × 暴击(1.5) × 浮动`，最后 `max(1, ...)`。中间不做额外 floor。
- 敌方伤害倍率：玩家攻击不乘；敌方攻击在每段伤害后乘 `ENEMY_DAMAGE[kind] * power`（地下训练家为 0.9），并 `max(1, round(...))`。多段命中逐段应用。
- 夜间：`DAYTIME.phase()` 为 `night` 时，Ghost/Dark 伤害乘 `NIGHT_DAMAGE`（1.1）。地下节点没有天气，但夜间倍率仍然生效；引擎接收固定的 `night`/`sentAt`，验收用槽位 `start` 发送时间（与存档生成环境同一时区），推荐用当前时间。
- 连击在目标剩余 HP 耗尽时截断，后续段不再扣血。

### 8.5 状态

- 可用状态：burn / poison / sleep / freeze / paralysis / confusion。
- 免疫：火免灼烧、毒/钢免中毒、冰免冰冻；睡眠/冰冻在 `lockCd>0` 时不可施加（地下普通战斗不触发）。
- 状态命中上限：伤害招 30%，状态招 75%，签名招（spore、sacred-fire、nuzzle、zap-cannon、inferno、dynamic-punch）75%；`tri-attack` 随机三选一。
- 抗性：sleep/freeze/paralysis 的命中率乘 `STATUS_RESIST` 衰减 `max(0.25, 0.6^n)`，按目标 `sr[uid]` 计数，首次为 1；只有成功施加后才 `sr[uid]++`。普通战斗双方都用这套 per-target 计数；平均值只用于 boss 预测，不在地下战斗里。
- 状态回合：
  - 睡眠：`sleep = 1..3`；每次行动先减 1，减到 0 的下一回合醒来并行动。
  - 冰冻：每次行动 20% 解冻，否则跳过；火属性招式命中时立即解冻。
  - 麻痹：每次行动先计数，25% 跳过；累计 3 次行动后解除。
  - 混乱：2–5 回合；每次行动先减 1，减到 0 则解除并行动；否则 33% 自伤（固定威力 40，用攻防种族值，无 STAB/克制/浮动）并跳过。
  - 灼烧/中毒：每次行动后扣 `maxHp/8`（至少 1），持续 5 次行动后解除。
- 状态会覆盖旧状态并重置计数；治疗节点会清空 HP 与状态。

### 8.6 胜负、经验与治疗

- 敌方全倒：v1 只处理 100 级队伍，`gainXp` 在等级上限处直接返回；不升级、不改属性/招式，然后节点前进。
- 己方全倒：返回 `defeat`，模拟结束，记录 `lost` 是 wild 还是 guard。
- 治疗节点：恢复全队 HP、清除状态；守卫层战斗前一定先经过治疗节点。
- 低于 100 级的槽位/个体不承诺逐项一致；推荐候选过滤到 100 级。

### 8.7 随机数顺序

必须按客户端消费顺序：

1. 计划：低于 `start` 不抽；`start..500` 每层 wild、camp、guard 各按 8.1 的规则抽。
2. 每步无战斗时：洗牌 `team`（Fisher–Yates，长度 3 消耗 2 个随机数）。
3. 创建敌人：每只 `Nt` → `makeMon` 都会调用 uid 生成器（`Date.now()` + 一个 `P()`），消耗 1 个战斗随机数。
4. 战斗回合：`pa` 速度平手时 comparator 的随机数（按原生 sort 的调用顺序）→ 选择目标（玩家 `An` 每个敌人 1 个随机数；敌方 `U(pick)` 每个行动 1 个，即使只有 1 个存活目标）→ `Yt` 的解冻/全麻/混乱 → 状态招选择/命中 → `Kn` 的命中、连击段数、逐段暴击/浮动 → 状态施加/睡眠/混乱回合。
5. 胜利：trainer 且当前地区赌场已解锁时，`an()` 为真，`na() < COINS.trainerChance` 会消耗 1 个随机数（即使 `trainerChance` 为 0）。
6. 任何提前返回（免疫、miss、目标已倒）都不能多消耗随机数。

### 8.8 数据与 RNG 辅助

- `awayDice` 与 `fixedRoll` 已在 `underground.js` 中实现，和客户端 `m` / `uo` 一致；抽到引擎/计划模块共用。
- `under|<run>|fight` 与 `under|<run>|plan` 是两个独立实例；计划生成不能消耗战斗随机序列。
- 客户端 `mlen` 的常量、`mlen` 的位运算顺序必须保持不变。

## 9. 数据提取

`dev/extract-battle-data.cjs` 追加：

- 战斗常量：`CRIT_CHANCE`、`CRIT_MULT`、`LEVEL_GAP`、`ENEMY_DAMAGE`、`STATUS_FX`、`STATUS_RESIST`、`FULL_PARA_CHANCE`、`THAW_CHANCE`、`CONFUSION_SELF_HIT`、`STATUS_MOVE_CHANCE`、`MAX_ROUNDS`、`STALL_ROUNDS`、`DRAIN`。
- 夜间/赌场：`NIGHT_DAMAGE`、`DAYTIME.PHASES`（8/10/20 点边界）、`COINS.trainerChance`、`CASINOS` 的 `regions`/`after`（或预计算 `casinoUnlocked(region, badges)`）。地下节点没有天气，但夜间 Ghost/Dark 倍率会生效。
- 状态元数据：`STATUS` 的 `NA` 上限（30/75/75）、签名招集合、免疫表。
- v1 不提取 XP/等级曲线：100 级时 `gainXp` 是 no-op。
- 以上都通过字面量提取，不执行游戏网络/UI 代码。

生成命令写入 `dev/README.md`：

```bash
node --expose-internals dev/extract-battle-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > battle-data.js.tmp
mv battle-data.js.tmp battle-data.js
```

## 10. 验收

### 10.1 基准槽位

需要一个由**当前客户端**（带 `under.n`）生成的已出发槽位。2026-12-01 的快照早于当前客户端且没有 `under.n`，其 `res` 无法用当前客户端的计划种子复现，不能作为逐项一致基准。

当前 `dev/local/pokecatch-app.js` 的 SHA-256 是 `a4eb46b02ef0a24f3179b67c6409abbbb70cdeaf6758990584404117937d91c7`，boot 里的 BUILD 是 `ad27572ea1`。fixture 要记录 `clientHash`，必须和实际移植的客户端一致；`dev/README.md` 里的旧 hash 也要一起更新。

当前 Chrome 存档（2026-12-07，`under.n=44`）已有三个 100 级槽位，发送时间 17:40 / 18:54 / 18:54（Asia/Shanghai，白天）。用本设计的计划算法已经能对上：run 分别为 41 / 42 / 43、maxDex 649，`foes/gfoes/camps` 完全一致。这里暴露了一个现有 `underground.js` 的 bug：guard 池没有走 `ee` 的最终进化过滤，把 444/391/443/453 这些未进化形态混了进去；新引擎必须用同一个 `ee`。

从游戏页导出（不含玩家名/tag/账号）：

```js
(() => {
  const s = JSON.parse(localStorage.getItem("gachamon-save-v1"));
  const out = {
    trainer: { since: s.trainer?.since, id: s.trainer?.id },
    adv: { unlocked: s.adv?.unlocked, chapter: s.adv?.chapter, badges: s.adv?.badges },
    link: s.link,
    dexIds: Object.keys(s.dex || {}).filter((id) => s.dex[id]),
    under: s.under,
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" }));
  a.download = "under-save.json";
  a.click();
})()
```

放到 `dev/local/under-save.json`（gitignore）。如果当前没有已出发槽位，先在游戏里出发一次，等它产生 `res`。

### 10.2 脱敏 fixture

从 `under-save.json` 取一只槽位，构造 `tests/fixtures/underground-slot.json`：

- `clientHash`：生成该槽位的客户端 SHA-256；必须等于移植所用 `dev/local/pokecatch-app.js`。
- `seed`：`{ since, id }`（必须保留，否则计划与战斗随机序列无法复现）。默认 fixture 留在 `dev/local/`（gitignore），逐项一致测试只在本地跑；提交的单元测试用合成数据。若之后确认可以提交这两个数字，再把 fixture 移进 `tests/fixtures/`。
- `run` 与 `maxDex`：槽位不直接记录 run，图鉴也可能在发送后继续增长。用 `res.foes/gfoes/camps` 在 `run = 0..under.n`、`maxDex ∈ {151,251,386,493,649}` 中搜索唯一匹配；fixture 记录这两个值。因此必须保留 `res.foes`、`res.gfoes`、`res.camps`，不能只留 `floors/guards/lost`。
- `team`：槽位 `team` 顺序的 3 个个体，保留 `id`、`level`、`shiny`、`rank`、`taste`、`statMult`、`hpMult`、`ban`；uid 可替换为 a/b/c，只要顺序一致。100 级时不需要 `xp`；没有 `link` 时不需要 `reg`。
- `theme`、`start`（取 `slot.from`，层数）、`sentAt`（取 `slot.start`，发送时间戳，用于夜间倍率）、`res` 的 `floors/guards/camps/lost` 以及上面的 `foes/gfoes/camps`。
- `adv`、`dexIds`（或 `maxDex`）、`link`（用于对手池、等级上限）。`adv` 按发送时状态记录；槽位最好是最近发送、章节/徽章没变的，否则赌场判定、等级上限或夜间倍率可能按当前 `adv` 计算而偏离。sandbox 不复制 `buddy`，fixture 不需要它。
- v1 只用 100 级队伍验收；不补低等级 fixture，也不做 XP/等级上限的逐项一致。

不提交玩家名、tag、账号、云端数据、完整存档。

### 10.3 测试

- `tests/battle-engine.test.js`
  - 计划：同一 seed/run/theme 生成的 `foes/gfoes/camps` 与 fixture 完全一致。
  - 完整模拟：`floors/guards/camps/lost` 与 fixture 一致。
  - 单元：伤害公式（等级差、暴击、克制、最低 1、夜间）、连击逐段、命中保护、状态上限/抗性/DoT、队列速度平手、Ditto、`makeMon`/目标选择/赌场等非战斗随机数的消费顺序、低于 `start` 不消耗计划随机数。
- `tests/underground.test.js`：推荐/当前队伍/资格测试保持；`simulate` 输出字段兼容。
- `tests/wiring.test.js`：`battle-engine.js` 加载顺序在 `battle-model.js` 之后、`underground.js` 之前。
- 全部：`TZ=Asia/Shanghai node --test tests/*.test.js`。

### 10.4 运行时自检（可选）

已出发槽位仍直接显示 `res`，不重算。可以加一个只在开发构建/调试开关下运行的检查：用槽位队伍和 run 重算，与 `res` 对比，不一致时在控制台打印差异；不进入正式 UI。

## 11. 性能

- 计划按 `(theme, run, start)` 缓存；推荐的所有候选共用同一计划。
- 模拟到当前最佳层数即可提前结束的候选，只对最终胜者跑到结束；保持排序不变。
- 现有候选上限（20 只、三选、最后对最佳队做 6 种顺序）先保留；实测刷新超过约 4 秒时，再减少候选或把模拟放进 Worker。不能为了速度用近似战斗决定最终排名。
- 每次模拟最多 500 层、200 回合/场，和客户端一致；不需要步数/时间轨迹。

## 12. 风险

- **基准可得性**：没有当前 `under.n` 槽位就无法做逐项一致验收；这是实现前的前置条件。还要确认槽位生成时的客户端 hash 与移植版本一致。
- **seed 脱敏**：`trainer.since/id` 是复现 `res` 的必要种子。默认 fixture 放 `dev/local/`，逐项一致测试只在本地跑；若确认可以提交这两个数字，再移入 `tests/fixtures/`。
- **发送时间/夜间**：Ghost/Dark 的 1.1 倍率取决于发送时的 `DAYTIME.phase()`；fixture 要保留 `slot.start` 时间戳，测试用同一时区（默认 `Asia/Shanghai`）计算，否则白天/夜晚会差伤害。
- **非战斗随机数**：`makeMon` 的 uid、目标选择、赌场判定都会消耗战斗随机数；漏一个就会从第一场战斗之后全部错位。单元测试必须覆盖这些消费点。
- **低于 100 级**：v1 不承诺逐项一致，推荐候选过滤到 100 级；当前存档的三个槽位都是 100 级，不影响验收。
- **推荐 run 索引**：多栏位同时推荐时，实际发送顺序由用户决定，种子只能按栏位顺序假设；这是推荐展示的固有限制，不影响已出发槽位的验收。
- **V8 sort**：`pa` 的随机平手依赖 JS 排序比较器调用顺序；Node 与 Chrome 同为 V8，测试与运行时一致。
- **旧存档**：2026-12-01 的 `res` 无法复现；已出发槽位继续显示存档值，不重算。

## 13. 实施顺序（供计划阶段参考）

0. 确认当前客户端 hash 与一份当前 `under-save.json`；用 `res.foes/gfoes/camps` 反推 run 与 maxDex，记录 `slot.from`（层）和 `slot.start`（时间）。
1. 提取常量与状态/夜间/赌场数据，补 `battle-data` 测试。
2. 实现 `battle-engine.js` 的计划无关部分（伤害、命中、状态、选招、队列、非战斗随机数；100 级时不做 XP）。
3. 实现 `simulateAdventure` 的节点推进、换人、治疗、层数语义。
4. `underground.js` 接引擎；`content.js`/manifest/样式只做最小接线，修正 `slot.start`/`slot.from` 的用法，并把推荐候选过滤到 100 级。
5. 用当前 `under-save.json` 生成 fixture，跑通逐项一致。
6. 全量测试、README/版本更新、实机验收。

## 14. 留给实现者决定

- `battle-engine.js` 内部的函数拆分、缓存数据结构、trace 形状。
- 低等级个体的兜底方式：入口过滤到 100 级，或在 UI 标注不承诺。
- 逐项一致测试的 fixture 文件组织与 uid 脱敏方式。
- 性能实测后是否需要 Worker；只要不改变最终排序。
