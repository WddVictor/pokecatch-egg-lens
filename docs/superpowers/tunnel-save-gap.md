# 地下模拟的存档边界

## 结论

- 层数可以用模拟给出预测，但“实际”层数只能等游戏把 `under.slots[].res` 写回存档。
- 真实存档只保留每层结束时的 HP 百分比、营地、守卫、掉落和发送时间。
  每场开战时双方血量、命中、暴击、状态和随机抽签都不会落盘。
- 这让同一套输入的模拟可以精确对准一部分场次，却不能保证每个随机事件都复现。
  例如 volcanic 第 59 层：真实的水君掉了 1%，模拟结果没有掉血，之后的分配随之改变。

## 当前对照

用 `dev/local/live-current.json` 和 `dev/local/under-save.json` 实测：

| 存档 | 地下 | 实际 | 模拟 | 偏差 |
|---|---|---|---|---|
| live 06:02 CST | volcanic | 99 / 9 守卫 / 守卫战负 | 99 / 9 / 守卫战负 | 0 |
| under-save | galleries | 100 / 10 / 野生战负 | 100 / 10 / 野生战负 | 0 |
| under-save | crystal | 109 / 10 / 守卫战负 | 110 / 11 | +1 |
| under-save | dark | 99 / 9 / 守卫战负 | 99 / 9 / 守卫战负 | 0 |

用户的可接受线是 ±3 层，四种地下都已达标。这个 ±3 是按现存 4 份真实记录回放得到的，
不代表任意队伍都能稳定落在 ±3 内。

2026-12-08 06:02 CST 的存档清掉了合众联盟（`unlocked=84`、`Maître Unys` 徽章）。
`regionDone` 只认 `unlocked > last` 时，volcanic 的第 1 层对手就和真实不同；补上
联盟冠军徽章后，99 层对手逐项一致，galleries 也从 −1 变成 0。crystal 变成 +1 是
同一个池扩大后的真实战斗差异，仍在 ±3 内。

（旧池下 galleries 曾停在 99 层、差 1 层；补上合众徽章后的当前结果见上表。）

状态抗性现在按客户端的 `Rs(src, target)` 记在施法方、每个对手一条链；
在此之前是记在受击方，所以状态命中率和之后的随机序列都会偏。

### 仍然无法从存档复原的部分

galleries 在补徽章前曾差 1 个回合（旧池下第 100 层，真实和模拟都死在野怪战），但存档没有记录那一场的开战血量和抽签，
不能靠调参数补上；要确认只能从 25 层做一次短出发，观察前几层的 `res.hp`。

## 可以继续突破的方向

1. **层内采样**：扩展每 2 秒读取 `under.slots`，记录进行中的 `res.hp`
   （客户端每次刷新会重算并追加 `at`，不是只写最终值）。有了层内的中间血量，
   才能把命中、暴击和状态抽签逐场反推出来。
2. **一次短出发做标定**：从 25 层出发跑 5~10 层，保留完整存档，
   用真实 `res.hp` 对照第一个分歧点，再去查客户端的行动细节。
3. **调整输入**：如果只要大致层数，优先选择能稳定速通的队伍；
   3 只满级幻兽的随机越少，预测越稳。

### 可用会话

- 主 Chrome（CDP 9222，`/tmp/chrome-dbg2`）：正在玩主线；标签隐藏时整条冒险循环
  会挂起（`Go()` 里的 `document.hidden` 分支），存档只刷新 `updatedAt`。
- 9224（`/tmp/chrome-game`）：没有 `gachamon-save-v1`。
- 9225（`/tmp/chrome-oracle-2`，复制 profile）：只读副本，`updatedAt` 不前进。

9226（`/tmp/chrome-dbg3`）：复制 9222 的 profile 后启动，进程能起但 CDP 端口随后
被关闭；不要依赖这个副本，继续用 9222 或把主标签切到前台。
9227（`/tmp/chrome-dbg4`，headless）：同样启动后端口失联。复制 profile 也会被游戏
的 TabLock / Cloud 会话检查卡住，没有可用的后台“第二视图”。

06:42 又试了 9230（同一 profile 非 headless）：端口最初可达，随后同样失联；
`osascript` 切换活动标签到 index 1 后，9222 页面依旧 `hidden`。
结论：这台机器上唯一能推进游戏的仍是**用户手动操作**的那个可见窗口。

06:46 / 06:49 复查仍是同一状态：`updatedAt` 继续刷新到 `22:48:49Z`，
`adv.battle.turn` 一直是 1，`stats.battles` 停在 144734，地下也还是 1 个 `volcanic` 槽位。

06:52 与 06:02 快照逐字段比对：`mons`/`team`/`adv.battle` 完全一致，
只有 `pension`（蛋进度、培育屋 HP）和 `trainer.looks` 变化，`updatedAt` 递进。
所以这不是游戏整体冻结，而是冒险主循环被隐藏标签卡住，离线定时器仍在跑。

06:54 复核：`updatedAt` 到 `22:53:49Z`，`adv.battle.turn` 仍是 1，
`stats.battles` 仍 144734，地下还是 1 个 `volcanic` 槽位。

07:00 复核：`updatedAt` 到 `22:59:49Z`，`adv.battle.turn` 仍 1，
`stats.battles` 仍 144734，地下槽位没有增加。

07:18 复核：`updatedAt` 到 `23:14:49Z`，`adv.battle.turn` 仍 1，
`stats.battles` 仍 144734，地下槽位仍是 1 个。

07:26 复核：`updatedAt` 到 `23:24:49Z`，`adv.battle.turn` 仍 1，
`adv.paused=false`、`speed=4`（没有暂停、速度最快），但 `lastTick` 已 87 分钟没动，
说明是 `document.hidden` 断言卡在 `Go()` 里，离线补算也不会推进地下/主线。

07:29 复核：`updatedAt` 到 `23:28:49Z`，其余完全不变。标签没被用户切回前台之前，
这段记录不需要再逐分钟追加；下一次变化以新存档或 `visibilityState=visible` 为准。

07:44 复核：`updatedAt` 到 `23:43:49Z`，`lastTick` 仍停在 `22:00:07Z`，
`adv.battle.turn` 仍 1，地下没有新槽位。

08:24–08:50 复核：主标签已经回到前台（`adv.battle.turn` 归 0、`stats.battles`
继续增长），但地下仍是 48 号那一批：只有 1 个 `volcanic` 槽位（99 层 / 9 守卫 /
守卫战负 / 295 步），没有用户新出发的槽位。`under.day` 已滚到 `2026-12-08`，
`used` 清空、`sent=0`。

读取方式：`Page.bringToFront` 加上
`Emulation.setFocusEmulationEnabled {enabled:true}` 之后，9222 页面能稳定回到
`visible`；`live.js` 现在也先做这两步再读存档。

## 线上客户端已升级（08:35 抓包）

页面当前加载的是 `bundle/app.9b948e175f.js`，与本地对照用的
`live-app-19aec1c39b.js` 不是同一版：

- `UNDERGROUND.FLOORS` 由 500 变成 **1000**；新增 `DEEP2_FROM:250`、
  `DEEP2_OVER:0.003`、`FOE_RANKS:{FROM:100,EVERY:50,AFTER:0.01}`、
  `EXTRA_FIGHTS:{FROM:250,TO:400,MAX:2}`、`LOOT_MULT:1.2`；掉落表多了
  200+ 档位和 5 级晶洞。
- 每场对手节点带 rank（Sauvage 起始层级），200 层之后同一层还会追加
  额外野怪战；这两项都会改变 100 层以后的走向。
- `He()`、`O()` 与 `res` 字段的公式没变：仍然是
  `at[] / hp[] / steps / foes / gfoes / camps / loot / end / lost`。
- 新出发的槽位多一个 `lm`（掉落倍率），回收时如果 `lm` 与当前
  `LOOT_MULT` 不同，只按 1 倍结算；`at[]` 只在新出发时写一次，之后
  不再重算，所以 `lm` 不影响层数。
- 出发时如果 `Cloud.eggServer` 可用，会先请求 `Cloud.underSeed()`
  拿服务器分配的 `n` 和 32 字符 `s`，战斗与计划的种子变成
  `"<n>.<s>"`。我们离线重放只能复现 `trainer.since` 派生的种子，
  复现不了服务器种子；这是当前新槽位层数对不上的首要怀疑点。

也就是说，现有 4 份真实记录的 ±1 层结论来自旧版公式；旧数据的
`at[]` 与旧版 `FLOOR_EXTRA 0.83 + 墙速` 的累计值能对上。新版本里
`FOE_RANKS` / `EXTRA_FIGHTS` 只从 100 层起生效，低于 100 层的层数
预测不受它们影响。

客户端只在主标签存活时前进（`pokecatch-tab` / `TabLock` + `pokecatch.clock`），
关掉标签不会产生离线推进；地下槽位也不会随普通主线写回重算。

### 2026-12-08 06:02 CST 新存档

主 Chrome 在 06:00 / 06:02 两次写回了新存档（`updatedAt 22:00:07Z`、`22:02:47Z`），
快照存到 `dev/local/live-20261208-0602.json`：

- `adv.unlocked` 83 → 84，合众联盟已清（徽章 `Maître Unys`）。
- 新增 529（齿轮怪 Lv100）和 55001（野蛮鲈鱼 Lv98），新增 6 个训练师外观。
- 地下槽位仍是原来的 `volcanic` 99 层；`under.n` 还是 48，没有新出发。
- 这次新存档证明了 `regionDone` 必须把“联盟冠军徽章”算进去：只认 `unlocked`
  时第 1 层对手就和真实不一致，补上徽章后 99 层对手逐项一致。
- 它同时暴露一个未解决的间隙：存档写回时游戏正处在第 84 章的普通 trainer 战
  （`adv.battle` 有 3 只 Lv96/97 天秤偶），而 `under.slots[0]` 仍是旧记录。
  这说明地下槽位不会被每次写回重算，下次 parity 应以“新开的槽位”为准。

### 2026-12-08 06:25 CST 主线卡住

主 Chrome 从 06:14 起停在同一场 trainer 战（`暴走族 Yvon`，3 只 Lv96/97 天秤偶）：

- `updatedAt` 到 `22:24:49Z` 还在写回，说明存档本身在保存，但 `adv.battle.turn`
  一直是 1、`queue` 长度一直 3、队伍血量不变，`stats.battles` 也不增长。
- 页面 `visibilityState` 是 `hidden`，但 `document.hasFocus()` 为 `true`。
- 不是地下逻辑：这是主线的战斗循环，扩展开关不控制它。

页面结构里 `#screen-adventure.active` 仍在，`#adv-empty` 存在（用于空队伍提示），
但战斗数据没有变化，说明它没有走到 `noTeam` 或 `defeat` 这类终止分支。
建议在游戏里点一下「自动/加速」或刷新该标签；地下数据不受这场卡住影响。

06:30 查到了确切原因：主循环 `Go()` 第一句就是 `if(document.hidden) await
visibilitychange`，标签进入后台后整条战斗循环挂起。主 Chrome（9222）的页面是
`visibilityState=hidden`，即使 `Page.bringToFront` 和 `osascript activate` 都没能把它
切回可见；所以不是游戏 bug，也不影响地下数据。

06:40 又核对了一次：`osascript` 报告活动标签是 719648992（我通过 CDP 新建的那个），
9222 里唯一的游戏页仍是原来的 `60087ED1`，`visibilityState` 依旧 `hidden`。
新标签与旧标签共用同一个 `/tmp/chrome-dbg2` profile，但 CDP 列表里看不到新标签，
说明它被同一 profile 的进程复用掉、没有真正变成第二个可观察页面。

## 不能做的事

- 不要把 README 或面板上的“模拟 xxx”说成“已确定到达 xxx”。
- 不要在没有新存档证据时修改伤害或抽签规则去凑某一份存档。
- 不要用 AppleScript / CDP 在后台自动推进，或自动发地下队：主循环会在
  `document.hidden` 处挂起，且这属于替用户在游戏里操作。
2026-12-08 07:04
- 9222 仍 hidden；updatedAt 23:03:49Z，adv.battle.turn 仍 1，stats.battles 144734。
- 地下槽位仍 1 个 volcanic 99 层。

08:52–09:10 复核：前台持续（`stats.battles` 每次读数都在增长），`under.n` 仍是 48，
`under.slots` 仍只有 `mxdkzf3l1w7o2r`（volcanic / 484,245,646 / 99 层 / 295 步）。
`sent=0`、`used` 为空，说明今天这一批还没有真正“出发”。

09:20 再等满 6 分钟（每 250ms 采样，前后台都不切）：依旧 1 个槽位，
`under.n=48`、`sent=0`、`used` 为空。也就是说：

- 从存档看，“出发”没有发生，模拟面板只会显示旧的 `模拟 99 层`
  （以及旧槽位自己的 `实际 99 层`），不会出现新的实际层数。
- 如果游戏界面里已经点了“出发”，那它要么停在服务器 `underSeed`
  的返回上（新版本要求登录后向 `under_seed` 取种子），要么因为
  `under.n` 天数额度在别的标签页里被消耗而直接报错，没有写回本地存档。
