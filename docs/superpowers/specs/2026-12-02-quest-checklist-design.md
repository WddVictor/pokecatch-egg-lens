# 任务宝可梦 · 只读任务清单

- 日期：2026-12-02
- 状态：待用户确认
- 范围：在助手面板新增「任务」页，只读展示任务宝可梦的进度、条件、下一步和地图跳转；不做任何自动化
- 后续：B（挂机代办）留到下一轮，在本次的状态模型上加按钮

## 1. 意图

游戏里有一组被条件锁住的「任务宝可梦」：洛托姆 5 个形态、花岩怪、牙牙巢、红色暴鲤龙、嘎啦嘎啦幽灵，以及两个任务蛋（燃烧虫、玛纳霏）。它们分散在固定遭遇、路线掉落和孵蛋里，条件各不相同（夜晚、雷雨、晴天、16 种幽灵、108 灵魂、10 个碎牙、20 颗蛋）。

现在扩展的「图鉴补全」只在来源里提一句，没有进度，也没有「下一步该做什么」。用户打开面板时真正想解决的是：**这个任务还差多少、缺什么前置、现在能不能做、该去哪、怎么过去。**

本次新增一个只读的「任务」页，把 12 个条目按可行动程度分组，显示进度、条件、下一步和地图跳转。它不点游戏里的循环、战斗、捕获，也不写存档，风险最低；状态模型之后可以直接给 B 复用。

## 2. 目标 / 非目标 / 反目标

**目标**

- 助手菜单新增「任务」入口，带一个「现在能做 N」的角标。
- 8 张卡片 / 12 个条目：洛托姆本体、洛托姆 5 形态（合成一张卡）、花岩怪、牙牙、红色暴鲤龙、嘎啦嘎啦的幽灵、燃烧虫蛋、玛纳霏蛋。
- 按「现在能做 / 等条件 / 前置未完成 / 已完成」四组展示，组本身可当筛选。
- 每张卡显示：图标、名字、编号、进度条、条件 chip、一句下一步、地图跳转；缺前置的卡列出缺哪几只，并能点到图鉴。
- 状态全部从存档计算：`adv.gifts`、`items`、`dex`、`adv.questFrom`、`stats.hatched`、`adv.unlocked`、`adv.badges`、`pension`。
- 天气只在能确定时显示「当前场景：雷雨」；不能确定时明确写「以游戏天气为准」，不冒充现在能做。
- 保留 2 秒轮询、滚动位置、展开状态。

**非目标**

- 不做挂机、循环、自动走图、自动战斗、自动捕获、自动领蛋。
- 不自动补前置（抓幽灵、进化、抓洛托姆）。
- 不新增非任务类固定遭遇（卡比兽、红色暴鲤龙以外的普通 static）。
- 不修改图鉴、蛋镜、游走、巡猎的行为；地图跳转复用图鉴现有实现。
- 不做搜索、地区筛选；8 张卡不需要。
- 不修改存档、不向游戏接口发请求。

**反目标**

- 一张几乎一样的文字长列表。
- 天气未知时把「等雷雨」标成「现在能做」。
- 用图鉴已有的「来源」冒充任务进度（例如花岩怪显示「灵魂 0/108」但不说 16 种幽灵没齐）。
- 为了跳转去点「出发」「重新开始」「新地区」或游戏循环。
- 每次 2 秒刷新丢掉展开状态或滚动位置。

## 3. 约束

- 零构建：UMD 脚本按 manifest 顺序加载，测试用 `TZ=Asia/Shanghai node --test tests/*.test.js`。
- 面板宽 `min(470px, 100vw - 36px)`，深色 + 金色基调，沿用 `--text`、`--muted`、`--dim`、`--gold`、`--green`。
- 生成的 HTML 不能带内联事件属性或内联样式（现有组件测试约定）；地图高亮是唯一例外，沿用现有跳转代码。
- 存档只读；不写 `localStorage["gachamon-save-v1"]`。
- 游戏 DOM 只用于地图跳转（`#tabs`、`.rg.open`、`.mp-row[data-ch]`、`.pg-info`）；找不到就安全失败，不猜。
- 天气从 `#arena.dataset.weather` 读取；只在当前章节就是任务地点所在章节时采信。
- 当前 worktree 有游走挂机相关改动；本次叠加，不回退、不重写游走/图鉴代码。

## 4. 方案

**A. 只读任务清单（采用）**

新开「任务」页，按卡片展示进度与条件，地图跳转复用图鉴。它回答「还差什么、现在能不能做、去哪」，不碰游戏状态；风险最低，也是 B 的数据和状态层。

**B. 清单 + 挂机代办（下一轮）**

在 A 的卡片上加「开始挂机」：导航到章节、只开目标原生循环、盯道具/礼物/图鉴、停止并恢复原循环。需要处理循环残留、天气等待、礼物/剧情阻塞和账号风控。A 的 `quest.js` 状态模型直接复用，B 只加 runner 和按钮。

**C. 地点优先索引（不做）**

按章节/路线组织任务。当前任务只有 8 张卡，按任务组织更直接；地点优先留到任务数量明显变多时再说。

选择 A 的理由：用户的原始问题是「这些任务宝可梦还差什么、怎么完成」，主语是任务；A 能先解决信息问题，且不引入自动化副作用。

## 5. 数据层

### 5.0 数据来源与版本

- 生成源：`dev/local/pokecatch-app.js` 与 `dev/local/pokecatch-lang-zh.js`。该目录已 gitignore；当前文件从 `~/Downloads` 的 2026-12-01 版本复制，和现有 `dex-source-data.js` 同源。
- 更新流程、原子命令和「不要提交存档快照」的约定写在 `dev/README.md`；根目录 `CLAUDE.md` 给后续会话留了同一条约定。
- `dev/extract-quests.cjs` 接收这两个路径作为 argv，输出 `quest-data.js`；生成文件提交进仓库，运行时和测试都不依赖本地 bundle。
- 换客户端版本时，重新生成 `dex-source-data.js` 和 `quest-data.js`，并跑任务测试确认章节索引（4/20/49/51/58/59/65/69/72）仍对齐。
- 拿不到 bundle 时，不手写任务数据；以已提交的 `quest-data.js` 为准，不阻塞本次实现。

### 5.1 新数据文件 `quest-data.js`

由新脚本 `dev/extract-quests.cjs` 从本地游戏 bundle + 中文语言包生成，不手写维护。读取方式与 `dev/extract-dex-sources.cjs` 相同（acorn 字面量解析，不执行游戏）。

抓取范围（白名单，不是全部 static）：

- 只提取这 12 个完成键；普通 static（卡比兽 #143、树才怪 #185、火箭队 #101 等）不进入任务数据：
  `rotom-tv`、`rotom-fan`、`rotom-wash`、`rotom-mow`、`rotom-frost`、`rotom-heat`、`spiritomb`、`axew-nest`、`red-gyarados`、`marowak-ghost`、`egg:636`、`egg:490`。
- 白名单放在提取器里；`quest-data.js` 只输出这些条目。新增任务时改白名单并重新生成，不改 `quest.js`。
- 所有 `kind:"static"` 步骤中命中白名单的条目，包括带 `spirit` 的嘎啦嘎啦幽灵和带 `reward` 的固定遭遇（现有图鉴提取器会跳过这两类）。
- 所有 `kind:"route"` 的 `loot` 中以 `egg:` 开头且命中白名单的条目；解析 `egg:490` 的 `const vr` 配置（`badge`、`eggs`、`text`）。
- 洛托姆形态 ID `47901`–`47905`（超出全国图鉴 1–649，现有图鉴数据不收录）。
- 每条记录带：`once`/完成键、`id`/`species`、章节索引、地点中文名、`night`/`day`、`weather`/`skies`、`chance`、`caught`、`needs`/`needN`、`after`、`badge`/`badgeKey`、`reward`、`text`。
- 中文地名与文本从语言包 `["zh-Hans"]` 取；缺失时退回法文原文，不阻塞构建。
- 形态名从语言包里的固定遭遇文本提取：旋转洛托姆、清洗洛托姆、切割洛托姆、结冰洛托姆、加热洛托姆；提取不到时用「洛托姆（47904）」兜底。

**已确认的原始字段（2026-12-01 客户端）**

| 条目 | 原始字段 |
| --- | --- |
| 洛托姆本体 | `kind:"static"`, `once:"rotom-tv"`, `id:479`, `night:true`, 章节 49 |
| 5 形态 | 五个独立 static：`rotom-fan` / `rotom-wash` / `rotom-mow` / `rotom-frost` / `rotom-heat`；`id` 47904 / 47902 / 47905 / 47903 / 47901；均 `caught:[479]`、`chance:0.25`；`skies` 分别为 `["storm"]`、`["rain","storm"]`、无（`day:true`）、`["blizzard"]`+`night:true`、`["ash","sun"]`；章节 49 / 52 / 52 / 55 / 65 |
| 花岩怪 | `kind:"static"`, `once:"spiritomb"`, `id:442`, `night:true`, `needs:"soul"`, `needN:108`, `caught:[92,93,94,200,429,302,353,354,355,356,477,292,425,426,478,479]`, 章节 51 |
| 牙牙 | `kind:"static"`, `once:"axew-nest"`, `id:610`, `needs:"axew-fang"`, `needN:10`, 章节 72 |
| 红色暴鲤龙 | `kind:"static"`, `once:"red-gyarados"`, `id:130`, `shiny:true`, `weather:"storm"`（不是 `skies`）, 章节 20 |
| 嘎啦嘎啦幽灵 | `kind:"static"`, `once:"marowak-ghost"`, `id:105`, `spirit:true`, `after:"silph-scope"`, `reward:{key:"cubone-fuji",choices:[104]}`, 章节 4 |
| 燃烧虫蛋 | route loot `egg:636`：`sure:true`, `badge:"Maître Unys"`, `skies:["sun"]`, 无 `eggs`, 章节 69 |
| 玛纳霏蛋 | route loot `egg:490` 引用 `const vr={p:1,badge:"Maître Sinnoh",eggs:20,text:...}`；章节 58/59/65 三处 |

提取器只做字段映射和翻译，不在这里重新判断任务归属；归属由白名单锁定。

生成的数据形状：

```js
{
  version: 1,
  quests: [{
    id: "axew-nest",
    card: "axew-nest",              // 同 card 的条目合成一张卡
    name: "牙牙",
    kind: "static",                 // static | egg
    chapter: 72,
    place: "吹寄洞穴",
    species: [610],
    art: 610,
    gift: "axew-nest",              // adv.gifts 里的完成键
    phase: null,                     // "night" | "day" | null
    weather: null,                   // 固定单一天气，如 "storm"
    skies: null,                     // 可选天气列表，如 ["rain","storm"]
    chance: null,                    // 每次建章的概率，如 0.25
    after: null,                     // 前置 gift 键
    badgeKey: null,                  // 前置徽章，如 "Maître Unys"
    requires: {
      dex: [],                       // 前置图鉴 id
      gift: null,                    // 前置 gift 键
      items: [{ key: "axew-fang", amount: 10 }],
    },
    text: "十颗碎牙通向洞底的巢穴……",
    order: 1,
  }],
}
```

多地点条目用 `locations` 代替 `chapter/place`：

```js
{
  id: "egg:490", card: "egg:490", name: "玛纳霏蛋", kind: "egg",
  species: [490], art: 490, gift: "egg:490",
  locations: [
    { chapter: 58, place: "220号水路" },
    { chapter: 59, place: "223号水路" },
    { chapter: 65, place: "226号水路" },
  ],
  requires: { badgeKey: "Maître Sinnoh", eggs: 20 },
  order: 6,
}
```

`quest-data.js` 放在 `dex-source-data.js` 之后、`quest.js` 之前加载；`manifest.json` 更新顺序。`dev/README.md` 记录生成命令；主 README 的「数据来源」同步改成 `dev/local/` 路径。

### 5.2 模型 `quest.js`

UMD 纯模块，不碰 DOM、不碰存档：

```js
const quest = PokecatchQuest.create({
  data: PokecatchEggData,          // 名字、图标
  chapters: PokecatchDexSourceData.chapters, // 章节名与 regionKey
  regions: PokecatchEggEngine.REGIONS,       // id -> 地区，用于缺前置跳图鉴
  questData: PokecatchQuestData,
});
const model = quest.build(save, now, {
  weather: { key: "storm", chapter: 20 } | null,
});
```

`build` 返回：

```js
{
  hasSave: true,
  now: { phase: "night", label: "21:14 · 夜晚" },
  weather: { key: "storm", label: "雷雨", chapter: 20, known: true },
  counts: { ready: 1, conditional: 4, blocked: 2, done: 1 },
  cards: [{
    id: "axew-nest", card: "axew-nest",
    name: "牙牙", number: "610", artId: 610, kind: "static", shiny: false,
    status: "ready", statusLabel: "现在能做", statusReason: "去刷碎牙",
    progress: [{ key: "axew-fang", label: "碎牙", current: 0, total: 10, done: false }],
    chips: [{ kind: "phase", label: "现在：夜晚", state: "active" }],
    next: "集满 10 个碎牙后进洞会遇到牙牙。",
    detail: "十颗碎牙通向洞底的巢穴……",
    locations: [{ chapter: 72, place: "吹寄洞穴", regionKey: "unova",
      regionName: "合众", chapterName: "喷射徽章",
      jump: { regionKey: "unova", chapter: 72 }, jumpBlocked: null }],
    missing: [],
    entries: [],                  // 只有形态卡使用
    doneCount: 0, totalCount: 1,
  }],
}
```

- `status` 只有 `ready` / `conditional` / `blocked` / `done` 四种。
- `counts` 按卡片计数，不按条目；洛托姆 5 形态算一张卡。
- `entries` 只在同 `card` 有多条时出现（当前只有洛托姆形态）。每个 entry 有独立的 `status`、`progress`、`chips`、`next`、`locations`、`missing`、`detail`。
- 卡片 `status` 是聚合：全部 done → done；任意 ready → ready；否则任意 conditional → conditional；否则 blocked。
- 不修改传入的 `save`。

### 5.3 状态规则

**硬前置（不满足 → blocked）**

- 章节未开：`(save.adv.unlocked ?? save.adv.chapter ?? 0) < chapter`（与 `dex-acquisition.js` / `dex-planner.js` 的兜底一致）。
- 前置 gift 未拿：`after` 或 `requires.gift` 对应 `save.adv.gifts[key]` 不为真。
- 前置图鉴未齐：`requires.dex` 里任意 id 不在 `save.dex`。
- 前置徽章未拿：`requires.badgeKey` 不在 `save.adv.badges`（任务蛋用）。
- 形态卡的基础洛托姆未捕获：`save.dex["479"]` 不存在。

道具不足不是硬前置：碎牙/灵魂是「可刷的进度」，状态仍是 ready。

**完成**

- `save.adv.gifts[gift]` 为真 → done。任务蛋的完成键是 `egg:636` / `egg:490`。
- 嘎啦嘎啦的完成键是 `marowak-ghost`（游戏在胜利时写入），不是奖励的 `cubone-fuji`。

**单条状态**

| 任务 | done | blocked | conditional | ready |
| --- | --- | --- | --- | --- |
| 洛托姆本体 | `rotom-tv` | 章节未开 | 当前不是夜晚 | 夜晚 |
| 旋转洛托姆 | `rotom-fan` | 章节未开 / 无基础洛托姆 | 当前天气不是雷雨或未知 / 概率 | 雷雨且已知 |
| 清洗洛托姆 | `rotom-wash` | 同上 | 当前天气不是雨天/雷雨或未知 | 雨天/雷雨且已知 |
| 切割洛托姆 | `rotom-mow` | 同上 | 当前是夜晚或未知 | 白天 |
| 结冰洛托姆 | `rotom-frost` | 同上 | 当前不是夜晚或天气不是暴风雪/未知 | 夜晚 + 暴风雪且已知 |
| 加热洛托姆 | `rotom-heat` | 同上 | 当前天气不是火山灰/晴天或未知 | 火山灰/晴天且已知 |
| 花岩怪 | `spiritomb` | 章节未开 / 缺任意幽灵 | 灵魂 ≥108 但不是夜晚 | 幽灵齐且灵魂 <108（可去刷）；或灵魂 ≥108 且夜晚 |
| 牙牙 | `axew-nest` | 章节未开 | — | 碎牙 0–10 都可做 |
| 红色暴鲤龙 | `red-gyarados` | 章节未开 | 当前天气不是雷雨或未知 | 雷雨且已知 |
| 嘎啦嘎啦的幽灵 | `marowak-ghost` | 章节未开 / 未拿西尔佛检视镜 | — | 前置已满足 |
| 燃烧虫蛋 | `egg:636` | 章节未开 / 未拿合众冠军 | 当前天气不是晴天或未知 | 晴天且已知 |
| 玛纳霏蛋 | `egg:490` | 章节未开 / 未拿神奥冠军 | 孵化数 <20 或未开始计数 | 孵化数 ≥20 |

说明：

- 花岩怪的「灵魂 <108」是可刷进度，所以幽灵齐了就进入 ready，不管现在是不是夜晚；夜晚只在灵魂够了、准备唤醒时成为条件。卡片同时显示「夜晚（集满后）」chip。
- 洛托姆形态的 25% 不是硬条件，只显示「25% 概率/次」chip；状态只看基础洛托姆、章节、天气/时段。
- 红色暴鲤龙是异色固定遭遇，卡片加「异色」chip；天气用 `weather:"storm"`（游戏字段），不是 `skies`。
- 嘎啦嘎啦的卡片显示遭遇「嘎啦嘎啦 #105」，完成后获得「卡拉卡拉 #104」；`species` 用 105，`rewardSpecies` 用 104。

**多地点条目（玛纳霏）**

- 卡片只在「没有任何地点章节已开」或徽章未拿时 blocked。
- 只要至少一个地点已开，按徽章 + 孵化数判断 ready/conditional；已锁地点仍列在展开里，地图按钮禁用，title「章节未开」。
- 主地图按钮指向第一个已开地点（58 → 59 → 65）；全部锁时指向第一个并禁用。
- 天气/时段按地点各自判断；玛纳霏没有天气/时段条件。

**天气采信规则**

- `content.js` 读 `#arena.dataset.weather` 和 `save.adv.chapter`，传 `{ key, chapter }` 给模型。
- 只有 `weather.chapter === location.chapter` 时才采信；否则视为未知。也就是说：用户站在目标章节时，卡片才可能从「等雷雨」变成「现在能做」。
- 未知时状态为 conditional，chip 文案「看游戏天气」，`state:"unknown"`；已确定但不匹配时 chip 显示「当前：晴天」，`state:"waiting"`；匹配时「当前：雷雨」，`state:"active"`。
- 天气名：`storm 雷雨`、`rain 雨天`、`sun 晴天`、`blizzard 暴风雪`、`ash 火山灰`、`snow 下雪`、`fog 雾`、`sand 沙暴`。
- 时段用本地时间：`hour < 8 || hour >= 20` 为夜晚；`day` 条件表示「不是夜晚」（早晨/白天都算）。

**任务蛋**

- `adv.questFrom[key]` 是开始计数时的 `stats.hatched` 基线；进度 `max(0, stats.hatched - baseline)`，上限 `eggs`。
- 基线不存在时 `started:false`，进度 0，卡片写「未开始计数 · 首次进入对应章节后开始」；不假装已经孵了。
- 进度 ≥ `eggs` → ready（去领）；否则 conditional。
- 孵化槽满（`pension.eggs.length >= pension.open.eggs`）时加 chip「孵化槽满，等空位」，不改变状态。
- 燃烧虫蛋没有 `eggs` 要求，只有合众冠军 + 晴天；`eggs` 只用于玛纳霏。

### 5.4 缺前置与图鉴跳转

`missing` 是 `requires.dex` 里不在 `save.dex` 的 id，附带：

```js
{ id: 477, name: "黑夜魔灵", regionKey: "sinnoh" }
```

`regionKey` 由 `regions`（全国图鉴区间）计算。点击缺失名字时：

1. 设置图鉴地区为 `regionKey`。
2. 切到 `dex` 屏并渲染。
3. 把搜索框设为该名字，调用 `filterDex()`。
4. 找不到时显示「图鉴里没有找到这只」toast，不报错。

这样花岩怪卡片上的「黑夜魔灵、脱壳忍者……」可以直接点到图鉴补缺。

### 5.5 卡片顺序与计数

- 卡片在组内按 `order` 排序：牙牙 1、洛托姆本体 2、红色暴鲤龙 3、洛托姆形态 4、燃烧虫蛋 5、玛纳霏蛋 6、花岩怪 7、嘎啦嘎啦 8。
- 形态卡内部：旋转、清洗、切割、结冰、加热。
- 玛纳霏地点按章节：58、59、65。
- `counts` 和角标按卡片计；形态卡「已完成 2/5」仍只算一张。
- 已完成组放最后。

## 6. 界面

### 6.1 结构

```text
┌ 任务 ─────────────────────────── ‹  …  ↻  ✕ ┐
│ 任务宝可梦      现在能做 1 · 等条件 4 · 前置 2 · 已完成 1 │
│ [全部] [现在能做] [等条件] [前置未完成] [已完成]          │
│                                                          │
│ 现在能做 · 1                                             │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ [图] #610 牙牙                           [现在能做]  │ │
│ │      碎牙 ███░░░░░░░ 0/10                            │ │
│ │      吹寄洞穴 · 集满 10 个碎牙后进洞会遇到牙牙        │ │
│ │      [现在：夜晚 ✓]                          [地图 ›] │ │
│ └──────────────────────────────────────────────────────┘ │
│                                                          │
│ 等条件 · 4                                               │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ [图] #130 红色暴鲤龙                       [等雷雨]  │ │
│ │      愤怒之湖 · 雷雨天才会出现                       │ │
│ │      [雷雨] [看游戏天气] [异色]             [地图 ›] │ │
│ └──────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ [图] #490 玛纳霏蛋                         [孵化中]  │ │
│ │      孵蛋 ███████░░░░ 13/20 · 还差 7 颗              │ │
│ │      220 / 223 / 226 号水路 · 够了之后去领    [地点 ▾] │ │
│ └──────────────────────────────────────────────────────┘ │
│                                                          │
│ 前置未完成 · 2                                           │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ [图] #442 花岩怪                           [缺前置]  │ │
│ │      幽灵 ██████░░░░░ 10/16                          │ │
│ │      缺：黑夜魔灵、脱壳忍者、飘飘球、随风球…          │ │
│ │      灵魂 0/108 · 集齐幽灵后才会掉                    │ │
│ └──────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ [图] 洛托姆（5 形态）                      [缺前置]  │ │
│ │      先抓基础洛托姆 #479；之后每个形态还要对应天气   │ │
│ │      5 个形态 ▾                                       │ │
│ └──────────────────────────────────────────────────────┘ │
│                                                          │
│ 已完成 · 1                                               │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ [图] 嘎啦嘎啦的幽灵                        [已完成]  │ │
│ └──────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

### 6.2 卡片

- 左侧 40px 图标：用 `assets/pokemon/art/still/{artId}.png`；形态用形态 id，404 时沿用现有首字徽章兜底。
- 第一行：编号、名字、状态 pill。
- 进度行：最多两条（花岩怪：幽灵、灵魂；牙牙：碎牙；玛纳霏：孵蛋），4px 进度条 + `x/y`；没有进度条的任务不显示这一行。
- chip：条件、天气、概率、异色、前置徽章、孵化槽满；最多显示 4 个，超出在展开/详情里看。
- 下一步：一句可执行的话，由 `next` 提供；例如「去吹寄洞穴刷碎牙」「等雷雨，去愤怒之湖」「还差 7 颗蛋」。
- 地图按钮：单地点一个「地图 ›」；多地点/形态卡在展开区逐条给「地图 ›」。
- 缺前置：列缺失名字，名字是按钮（`data-quest-dex="477"`），点击跳到图鉴并搜索；不额外放一个大的「看图鉴」按钮。
- 已完成：卡片降饱和，不显示进度和地图；可以保留条件 chip。

### 6.3 分组与筛选

- 四组：现在能做 / 等条件 / 前置未完成 / 已完成；组标题带数量。
- 状态 chip 是筛选按钮：全部 / 现在能做 / 等条件 / 前置未完成 / 已完成；`aria-pressed`，选中高亮。
- 筛选是 DOM 级隐藏，不重绘；切组或重绘后重新应用。
- 没有存档时显示「没有找到可读取的本地存档」。
- 全部为空不现实（12 个条目），但如果数据文件缺失，显示「任务数据读取失败」，不崩溃。

### 6.4 形态卡与多地点

- 形态卡默认收起，只显示聚合状态、基础洛托姆前置和「5 个形态 ▾」；展开后逐条：
  - 形态名、地点、章节、条件 chip、独立状态、地图按钮。
  - 已完成的形态标「已完成」并降饱和。
  - 基础洛托姆未捕获时，5 条都显示「先抓基础洛托姆」，地图按钮仍可点（去对应章节看看），但不标 ready。
- 玛纳霏卡默认收起地点；展开后 58/59/65 三个水路各一行，带地图按钮。
- 展开状态存在模块级 `Set<cardId>`，重绘后恢复；滚动位置保存恢复。

### 6.5 颜色与状态

- 状态 pill：`ready` 绿、`conditional` 金、`blocked` 灰红（沿用 `--red` 的低饱和版本或 `--dim`）、`done` 绿/灰。
- chip：`active` 绿点/绿字，`waiting` 金，`unknown` 灰，`met` 灰蓝；沿用图鉴的 chip 颜色语义。
- 进度条 4px，金色；完成时绿色。轨道用 `--line`。
- 不加动画、渐变或大面积高亮；只保留 hover 和现有的地图高亮。

### 6.6 刷新与状态保持

- 2 秒轮询；`tick` 在 `screen === "quest"` 时，存档变化或分钟变化就重算。
- 用 `lastQuestHtml` 比较；HTML 没变就不替换 DOM，只更新筛选/展开状态。
- 重绘前后保存 `.quest-view` 的 `scrollTop`；展开状态用 `openedQuests` 恢复。
- 页面隐藏时暂停（沿用现有行为），回到前台强制刷新一次。
- 天气变化可能不伴随存档变化；天气每小时变，分钟刷新足够。用户也可以点右上角 `↻`。

## 7. 地图跳转

- 复用 `content.js` 的 `openChapterOnMap(regionKey, chapter, label)` 和 `dexModel.jumpRefusal`。
- 任务卡的地图按钮使用与图鉴相同的 `data-dex-jump`、`data-region`、`data-ch`、`data-label` 属性；点击处理器已经是通用的，不需要复制跳转逻辑。
- 章节索引用全局索引；`regionKey` 从 `chapters[chapter].region` 取。
- 按钮禁用规则：
  - `chapter > (save.adv.unlocked ?? save.adv.chapter ?? 0)` → 禁用，title「章节未开」。
  - 章节已开但地图行不存在（后联盟/联盟章节）→ 仍可点，`openChapterOnMap` 会安全失败并 toast；不重复实现图鉴的 `regionDone` 规则。
- 游走挂机运行/重开中不跳转，沿用「先停止游走挂机再跳转」。
- 成功后收起面板并 toast「已定位：合众 · 喷射徽章」；失败不收起，只 toast。
- 只点地图 tab、地区卡、章节行；绝不点「出发」「重新开始」「新地区」或循环按钮。

## 8. 测试与验证

**单元测试 `tests/quest.test.js`**

- 真实 `quest-data.js` + 真实章节数据：8 张卡 / 12 个条目、四组计数；洛托姆形态合成一张卡。
- 用用户当前存档形状（`stats.hatched=90`、`questFrom["egg:490"]=77`、缺 6 只幽灵、`items` 无 soul/axew-fang、`adv.gifts` 有 `marowak-ghost`、全部徽章、`unlocked=83`）：
  - 白天：ready 1（牙牙）、conditional 4、blocked 2、done 1。
  - 夜晚：基础洛托姆进入 ready，计数相应变化。
  - 花岩怪：幽灵 10/16、灵魂 0/108、缺 6 个名字。
  - 洛托姆形态：基础洛托姆未捕获时 blocked；补上 `dex["479"]` 后按天气/时段变 conditional/ready。
  - 玛纳霏：13/20；基线缺失时 `started:false`、进度 0。
  - 牙牙：碎牙 0/10；加到 10 后仍 ready。
- 天气采信：`{key:"storm",chapter:20}` 让红暴 ready；`{key:"sun",chapter:20}` conditional；`{key:"storm",chapter:83}` 视为未知。
- 时段：夜晚/白天对洛托姆本体、切割、结冰的影响。
- 前置 gift：嘎啦嘎啦缺 `silph-scope` 时 blocked。
- 地图跳转：章节未开时 `jumpBlocked`；已开时 `jump`；多地点/形态各自有 jump。
- 章节门禁：`adv.unlocked` 缺失时退回 `adv.chapter`；`unlocked=58` 时玛纳霏只开 58 一个地点仍可做；`unlocked=57` 时三个地点全锁，blocked；主按钮指向第一个已开地点。
- 白名单：真实 `quest-data.js` 只包含 12 个完成键，卡比兽 #143 等普通 static 不出现在任务模型里。
- 输入 save 不被修改；缺数据文件/空 questData 不抛异常。

**组件测试 `tests/quest-components.test.js`**

- 四组标题与计数；筛选按钮。
- 卡片包含图标、编号、名字、状态 pill、进度条、chip、下一步、地图按钮。
- 缺前置名字是 `data-quest-dex` 按钮；形态卡收起/展开、`aria-expanded`。
- 多地点展开与逐条地图按钮。
- 转义；没有内联事件属性/内联样式。
- 空模型/无存档提示。

**接线测试 `tests/wiring.test.js`**

- manifest 含 `quest-data.js`、`quest.js`，且在 `content.js` 之前。
- content 有 `PokecatchQuest.create`、`show-quest`、`renderQuest`、`.quest-view`、`screen === "quest"`。
- styles 有 `.quest-view`、`.quest-card`、`.quest-progress`，且没有 `animation`/`transition`/`@keyframes`。

**开发预览 `dev/quest-harness.html`**

- 假存档 + 假模型，渲染任务页，覆盖四组、形态卡展开、多地点、缺前置链接。
- 可选假地图 DOM（`#tabs`、`#screen-map`、`.rg`、`.mp-row`、`.pg-info`），点地图能看到高亮且没有点出发/重开。
- 如果时间紧，真实游戏验证优先；harness 不是发布阻塞项。

**真实游戏**

- 打开助手 →「任务」，核对牙牙 0/10、花岩怪幽灵 10/16 / 灵魂 0/108、玛纳霏 13/20、嘎啦嘎啦已完成。
- 点牙牙卡「地图」，确认地图打开到合众第 72 章、玩家没有移动。
- 站到目标章节看天气 chip 是否从「看游戏天气」变成「当前：雷雨」。
- 等 2 秒轮询，确认展开/滚动不丢。
- 确认操作期间没有改动存档、没有开循环。

测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。

## 9. 风险与取舍

- **数据提取**：任务定义来自游戏 bundle；游戏更新后需重新生成。`quest-data.js` 是生成文件，测试里锁定 8 卡/12 条目，数据变化会显式失败。
- **天气不可知**：只有当前章节匹配时才采信 `#arena.dataset.weather`；否则显示「看游戏天气」，不把 conditional 冒充 ready。这是 A 的诚实边界。
- **任务蛋基线**：`questFrom` 不存在时显示「未开始计数」，不假设 0 或 20；避免误导。
- **形态命名/图标**：形态名来自语言包，图标用形态 id；404 时首字兜底。若游戏改名，数据重新生成即可。
- **地图跳转选择器**：只在跳转时用游戏 DOM；失败安全退出，不猜。后联盟/联盟章节由现有 `openChapterOnMap` 处理。
- **只读**：没有账号风控风险；不写存档、不点循环/战斗/捕获。
- **性能**：8 张卡 + 少量图标，2 秒轮询和分钟级天气刷新都很轻；HTML 不变时不重绘。
- **与 B 的关系**：`quest.js` 的 status/progress/locations 就是 B 的输入；B 只需加 runner，不需要重写卡片数据。

## 10. 留给实现者

- 具体类名、间距、图标尺寸与响应式细节。
- 形态卡默认收起还是展开；已完成组是否默认收起（当前 8 张卡，建议都默认展开，只有形态/多地点收起）。
- 缺前置名字的图鉴跳转失败文案。
- 是否把游戏原文 `text` 作为卡片详情的第二行；建议只在「形态/多地点」展开里显示，卡片主视图只保留 `next`。
- 卡片内「下一步」和「状态原因」的文案细节。
- 实现顺序：`quest-data` 提取器 → `quest.js` + 测试 → `components.js` / `styles.js` → `content.js` 接线 → harness → 真机验证。
- 当前 worktree 有游走挂机改动；本功能作为独立提交，不回退或重写游走/图鉴代码。
