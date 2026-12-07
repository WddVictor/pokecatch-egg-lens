# 队伍推荐实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在助手内新增只读的「队伍推荐」页，为糖果工厂选 6 只、为宝可方块首领选 10 只并排序，只有点击刷新图标时才计算。

**Architecture:** 先从客户端生成 `battle-data.js`，再由 `battle-model.js` 提供属性、招式、楼层生成和首领攻击模拟，`recommend.js` 做候选过滤与两队推荐，`recommend-controller.js` 管理手动刷新/缓存/过期状态，最后接入 `components.js` 与 `content.js`。

**Tech Stack:** 原生 JavaScript UMD、Node `node:test`、Node `vm` 数据表达式提取、Chrome content scripts。

**Spec:** `docs/superpowers/specs/2026-12-07-team-recommend-design.md`

## Global Constraints

- 只读：不改 `localStorage`、不写存档、不自动改 `eventTeams`、不开始挑战、不点游戏按钮。
- 不执行游戏客户端模块；只解析抽出的数据字面量/纯数据表达式。
- 不提交 `dev/local/`；生成文件 `battle-data.js` 才提交。
- 推荐只在有可行动状态时出现；已有 run、今天已完成、缺少当天状态时只显示状态。
- 推荐计算只能由刷新图标触发；页面打开、切换标签、存档轮询不得调用推荐模型。
- 结果只缓存在当前页面内，不写 `localStorage`。
- 不新增依赖，保持现有 UMD/无构建模式。
- 用户未要求提交，不要执行 `git commit` / `git push`。
- 版本按新功能升至 `0.10.0`。
- 全量测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。

## Review Focus

- 候选不足 6/10 时返回部分推荐并明确缺口，不放松资格规则。
- 已有糖果 run 或今天已完成后，不得生成新推荐或套用旧每日状态。
- 存档或当天状态在计算期间变化时，丢弃旧结果而不是显示错配队伍。
- 闪光/非闪光同种、`teamApart`、地区连接和运行时形态必须与游戏资格一致。
- 手动刷新必须总是重新计算，不能被缓存吞掉点击。

---

### Task 1: 生成完整战斗数据

**Files:**
- Create: `dev/extract-battle-data.cjs`
- Create: `battle-data.js`
- Test: `tests/battle-data.test.js`

**Interfaces:**
- Produces: `battle-data.js` 导出普通对象：
  - `pokemon: Record<number, { id, base, name, types, stats:{hp,atk,def,spa,spd,spe}, learn, learnAll, single? }>`
  - `moves: Record<string, { name, type, power, acc, cat }>`
  - `typeChart: Record<string, Record<string, number>>`
  - `forms: Record<number, { base, single }>`
  - `config: { maxLevel, shinyStatBonus, hpLevelScale, hpLevelMax, hpBoost, accCurve, multiHit, multiHitOdds, moveBlacklist, movePowerOverrides, signaturePower, rankStat, teamApart, tastes }`
  - `candyRun`、`blocBoss`：客户端对应配置。

- [ ] **Step 1: Write the failing data-shape test**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");

test("battle-data：基础、形态、招式与配置完整", () => {
  assert.deepEqual(data.pokemon[3].types, ["grass", "poison"]);
  assert.ok(data.pokemon[3].learnAll.length > 10);
  assert.ok(data.pokemon[25].learnAll.some(([, move]) => move));
  assert.equal(data.pokemon[38601].base, 386);
  assert.equal(data.pokemon[38601].stats.atk, 180);
  assert.equal(data.pokemon[38601].single, true);
  assert.ok(data.moves.judgment);
  assert.ok(data.moves["judgment-fire"]);
  assert.equal(data.typeChart.fire.grass, 2);
  assert.equal(data.config.rankStat, 1.15);
  assert.deepEqual(data.config.teamApart[0], [643, [646, 64602]]);
  assert.equal(data.config.tastes.CAP, 0.2);
  assert.equal(data.candyRun.TEAM, 6);
  assert.ok(Array.isArray(data.blocBoss.BOSSES));
  assert.ok(data.blocBoss.STEPS.length >= 5);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: FAIL，`Cannot find module '../battle-data.js'`。

- [ ] **Step 3: Implement `dev/extract-battle-data.cjs`**

复用 `dev/extract-dex-sources.cjs` 的 acorn 定位方式；对普通字面量使用现有 `literal`，对含 `.map` 的纯数据数组/对象使用空的 `vm` 上下文求值。只求值从已知锚点抽出的表达式，不加载客户端模块。

数据来源：

- `a.POKEDEX=`：基础 1–649 个体、属性、种族值、`learn`。
- `a.MOVES=`、`a.TYPE_CHART=`、`a.EVOLUTIONS=`。
- `a.FORMS=function(){const h=[...]`：形态列表；合并基础数据，补 `stats`/`types`/`learn`/`single`，并加入 `judgment-*`、`techno-blast-*` 招式变体。
- `a.SPECIALS=function(){const s=[...]`：特殊个体。
- `a.CONFIG`：`MAX_LEVEL`、`SHINY_STAT_BONUS`、`HP_LEVEL_SCALE`、`HP_LEVEL_MAX`、`HP_BOOST`、`ACC_CURVE`、`MULTI_HIT`、`MULTI_HIT_ODDS`、`MOVE_BLACKLIST`、`MOVE_POWER_OVERRIDES`、`SIGNATURE_POWER`、`UNDERGROUND.RANK_STAT`、`TEAM_APART`、`TASTES`、`CANDY_RUN`、`BLOC_BOSS`。
- 客户端在 `a.SaveWire` 之后的纯数据招式预处理块，用于生成每个个体的 `learnAll`；移植该块，不执行客户端。
- 中文名沿用语言包；形态名使用“基础中文名 + 形态标签”的可读形式。

生成文件头部记录输入文件名、生成日期和两个输入 sha256。命令：

```bash
node --expose-internals dev/extract-battle-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > battle-data.js.tmp
mv battle-data.js.tmp battle-data.js
```

- [ ] **Step 4: Run test to verify it passes**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: PASS。

- [ ] **Step 5: Run existing data tests**

Run: `TZ=Asia/Shanghai node --test tests/wild-data.test.js tests/habitat-data.test.js tests/quest-data.test.js`
Expected: PASS，确认没有改动现有生成文件。

---

### Task 2: 战斗计算核心

**Files:**
- Create: `battle-model.js`
- Test: `tests/battle-model.test.js`

**Interfaces:**
- `create(data) -> model`
- `model.statsOf(mon) -> {hp,atk,def,spa,spd,spe}`
- `model.maxHp(mon) -> number`、`model.curHp(mon) -> number`
- `model.movePower(key, mon?) -> number`、`model.moveAcc(key, mon?) -> number`
- `model.bestMoveAgainst(mon, targetTypes) -> { key, type, cat, power, acc }`
- `model.typeMultiplier(moveType, targetTypes) -> number`
- `model.candyPool(type, maxDex) -> number[]`
- `model.candyFloor(day, type, floor, maxDex) -> { floor, type, level, rank, statMult, team:[id] }`
- `model.blocBossPlan(team, boss, taste) -> { step, pct, dmg, got, rb, allKo, dur, items }`

- [ ] **Step 1: Write the failing core tests**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const battle = require("../battle-model.js").create(require("../battle-data.js"));

test("statsOf：等级、闪光、等阶和口味参与属性", () => {
  const base = battle.statsOf({ id: 25, level: 50 });
  const shiny = battle.statsOf({ id: 25, level: 50, shiny: true });
  const rank = battle.statsOf({ id: 25, level: 50, rank: 1 });
  assert.ok(shiny.atk > base.atk);
  assert.ok(rank.atk > base.atk);
  assert.ok(battle.maxHp({ id: 25, level: 50 }) > 0);
});

test("bestMoveAgainst：优先选择克制目标的招式", () => {
  const move = battle.bestMoveAgainst({ id: 25, level: 50 }, ["water"]);
  assert.equal(move.type, "electric");
  assert.ok(battle.typeMultiplier("electric", ["water"]) > 1);
});

test("candyFloor：同一天同层稳定生成，训练家随机消耗不偏移后续", () => {
  const a = battle.candyFloor("2026-12-07", "fire", 1, 649);
  const b = battle.candyFloor("2026-12-07", "fire", 1, 649);
  assert.deepEqual(a, b);
  assert.equal(a.team.length, 6);
  const later = battle.candyFloor("2026-12-07", "fire", 6, 649);
  assert.equal(later.team.length, 6);
});

test("blocBossPlan：结果确定且顺序会影响得分", () => {
  const team = [
    { uid: "a", id: 25, level: 100 },
    { uid: "b", id: 6, level: 100 },
  ];
  const boss = battle.blocBossPlan(team, 143, "spicy");
  assert.deepEqual(boss, battle.blocBossPlan(team, 143, "spicy"));
  const reversed = battle.blocBossPlan([...team].reverse(), 143, "spicy");
  assert.notDeepEqual(
    [boss.step, boss.pct, boss.dmg],
    [reversed.step, reversed.pct, reversed.dmg],
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-model.test.js`
Expected: FAIL，`Cannot find module '../battle-model.js'`。

- [ ] **Step 3: Implement `battle-model.js`**

采用 UMD。属性、HP、招式威力/命中、`bestMoveAgainst`、类型倍率按客户端纯公式实现，常量全部从 `data.config` 读取。

`candyFloor` 复刻：

- `FNV(day + "|" + floor)` 种子与 Park–Miller 序列；
- 先消耗训练家职业抽取的随机数，再生成 6 只敌人；
- 等级曲线、等阶、`statMult` 来自 `data.candyRun`；
- 返回的敌人顺序与客户端一致。

`blocBossPlan` 复刻 `BlocBoss.plan`：阶段表、口味加成、HP 倍率、攻击/特殊/首领出手时间、队伍顺序影响被击中时机；不写存档、不调用随机数。

- [ ] **Step 4: Run test to verify it passes**

Run: `TZ=Asia/Shanghai node --test tests/battle-model.test.js`
Expected: PASS。

---

### Task 3: 糖果工厂推荐

**Files:**
- Create: `recommend.js`
- Test: `tests/recommend.test.js`

**Interfaces:**
- `create({ data, battle, regions }) -> recommender`
- `recommender.eligible(save) -> mon[]`
- `recommender.candy(save, context) -> Promise<{ ok, reason?, team, order, warnings, candidates }>`
- `context = { day, type, floor }`

返回的 `team` 每项：`{ uid, id, name, level, rank, shiny, types, score, reason }`；`order` 是 uid 数组。

- [ ] **Step 1: Write the failing candy tests**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const recommend = require("../recommend.js").create({ data, battle, regions: { kanto: [1, 151] } });

const save = {
  mons: [
    { uid: "water", id: 7, level: 60, rank: 0 },
    { uid: "fire", id: 4, level: 60, rank: 0 },
    { uid: "grass", id: 1, level: 60, rank: 0 },
    { uid: "mouse", id: 25, level: 60, rank: 0 },
    { uid: "bird", id: 16, level: 60, rank: 0 },
    { uid: "rat", id: 19, level: 60, rank: 0 },
    { uid: "cat", id: 52, level: 60, rank: 0 },
  ],
  dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {},
};

test("candy：返回 6 只合法且不重复的推荐", async () => {
  const result = await recommend.candy(save, { day: "2026-12-07", type: "fire", floor: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 6);
  assert.equal(new Set(result.team.map((mon) => mon.uid)).size, 6);
  assert.equal(result.order.length, 6);
  for (const mon of result.team) assert.ok(save.mons.some((row) => row.uid === mon.uid));
});

test("candy：候选不足时返回部分队伍并警告", async () => {
  const thin = { ...save, mons: save.mons.slice(0, 3) };
  const result = await recommend.candy(thin, { day: "2026-12-07", type: "fire", floor: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 3);
  assert.ok(result.warnings.some((text) => /3/.test(text)));
});

test("candy：缺少当天状态时不推荐", async () => {
  const result = await recommend.candy(save, null);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no-day");
});

test("candy：已有进行中的 run 或今天已完成时不推荐", async () => {
  const running = await recommend.candy(
    { ...save, candy: { run: { day: "2026-12-07", type: "fire", floor: 3 } } },
    { day: "2026-12-07", type: "fire", floor: 3 },
  );
  assert.equal(running.ok, false);
  assert.equal(running.reason, "run-active");
  const played = await recommend.candy(
    { ...save, candy: { played: "2026-12-07" } },
    { day: "2026-12-07", type: "fire", floor: 1 },
  );
  assert.equal(played.ok, false);
  assert.equal(played.reason, "played");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/recommend.test.js`
Expected: FAIL，`Cannot find module '../recommend.js'`。

- [ ] **Step 3: Implement `recommend.js` candy path**

候选过滤：

- `save.mons` 非空、等级有效、不是蛋/无效个体。
- 按 `save.link` 过滤不能参赛的一侧。
- 同一 `beingOf` 只保留一个；闪光与非闪光同种可同时存在。
- 应用 `data.config.teamApart`。
- 形态与特殊个体按 `data.pokemon[id]` 完整数据评分。

糖果评分：

- 如果 `save.candy.run` 存在，返回 `reason: "run-active"`；如果 `save.candy.played === day` 且没有活动 run，返回 `reason: "played"`。
- 用 `battle.candyFloor(day, type, floor, maxDex)` 生成接下来 20 层或 5 个循环，遇到营地和糖果层按客户端规则处理。
- 对每个候选逐个敌人计算 `bestMoveAgainst`、类型倍率、等级差、等阶/口味后的属性优势与承伤。
- 越近楼层权重越高；候选按总分贪心入选，满足唯一/互斥限制。
- 首发顺序按首场战斗的克制和生存排序。
- 不返回楼层结果、概率或胜负。

- [ ] **Step 4: Run test to verify it passes**

Run: `TZ=Asia/Shanghai node --test tests/recommend.test.js`
Expected: PASS。

---

### Task 4: 宝可方块首领推荐

**Files:**
- Modify: `recommend.js`
- Test: `tests/recommend.test.js`

**Interfaces:**
- `recommender.bloc(save, context) -> Promise<{ ok, reason?, team, order, warnings, candidates }>`
- `context = { day, boss, taste }`

- [ ] **Step 1: Write the failing bloc tests**

```js
test("bloc：返回 10 只并给出顺序，同一输入结果一致", async () => {
  const mons = Array.from({ length: 12 }, (_, index) => ({
    uid: `m${index}`,
    id: [25, 6, 9, 65, 68, 94, 143, 149, 3, 12, 18, 59][index],
    level: 100,
    rank: 0,
  }));
  const save = { mons, dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {} };
  const a = await recommend.bloc(save, { day: "2026-12-07", boss: 143, taste: "spicy" });
  const b = await recommend.bloc(save, { day: "2026-12-07", boss: 143, taste: "spicy" });
  assert.equal(a.ok, true);
  assert.equal(a.team.length, 10);
  assert.deepEqual(a.order, b.order);
  assert.equal(new Set(a.order).size, 10);
});

test("bloc：候选不足时返回部分队伍并警告", async () => {
  const save = { mons: [{ uid: "a", id: 25, level: 100 }], dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {} };
  const result = await recommend.bloc(save, { day: "2026-12-07", boss: 143, taste: "spicy" });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 1);
  assert.ok(result.warnings.some((text) => /10/.test(text)));
});

test("bloc：缺少当天首领时不推荐", async () => {
  const save = { mons: [{ uid: "a", id: 25, level: 100 }], dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {} };
  const result = await recommend.bloc(save, null);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no-day");
});

test("bloc：今天已经攻击过时不推荐", async () => {
  const save = {
    mons: [{ uid: "a", id: 25, level: 100 }],
    dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {},
    bloc: { played: "2026-12-07" },
  };
  const result = await recommend.bloc(save, { day: "2026-12-07", boss: 143, taste: "spicy" });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "played");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/recommend.test.js`
Expected: FAIL，`recommender.bloc` 未定义。

- [ ] **Step 3: Implement bloc path**

- 如果 `save.bloc.played === day`，返回 `reason: "played"`。
- 用任务 3 的候选过滤。
- 以对首领的克制分预选最多 24 只。
- 贪心选 10 只，顺序用有限次交换搜索；每次用 `battle.blocBossPlan` 完整模拟。
- 评分按 `step`、`pct`、`dmg` 的字典序；并列时按 uid 稳定排序。
- 返回 `warnings`（候选不足、被过滤原因）和每个入选体的简短理由。
- 搜索过程中定期 `await new Promise((resolve) => setTimeout(resolve, 0))`，让 UI 能显示旋转进度。

- [ ] **Step 4: Run test to verify it passes**

Run: `TZ=Asia/Shanghai node --test tests/recommend.test.js`
Expected: PASS。

---

### Task 5: 手动刷新控制器

**Files:**
- Create: `recommend-controller.js`
- Test: `tests/recommend-controller.test.js`

**Interfaces:**
- `create({ compute, signature, now }) -> controller`
- `compute(context) -> Promise<result>`
- `controller.updateContext(context) -> snapshot`
- `controller.refresh() -> Promise<snapshot>`
- `controller.cancel() -> void`
- `controller.snapshot() -> { status, result, at, stale, error }`
- `context` 是 `{ tab, day, type/floor 或 boss/taste, save }`；`signature(context)` 返回缓存键。

- [ ] **Step 1: Write the failing controller tests**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../recommend-controller.js");

test("控制器：更新上下文和渲染不计算，刷新才计算", async () => {
  let calls = 0;
  const controller = create({
    compute: async () => { calls++; return { team: ["a"] }; },
    signature: (ctx) => `${ctx.tab}|${ctx.type}`,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  assert.equal(calls, 0);
  await controller.refresh();
  assert.equal(calls, 1);
  assert.equal(controller.snapshot().status, "ready");
});

test("控制器：上下文变化只标记过期，不自动重算", async () => {
  let calls = 0;
  const controller = create({
    compute: async () => { calls++; return { team: ["a"] }; },
    signature: (ctx) => `${ctx.tab}|${ctx.type}`,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  await controller.refresh();
  controller.updateContext({ tab: "candy", type: "water" });
  assert.equal(calls, 1);
  assert.equal(controller.snapshot().stale, true);
});

test("控制器：刷新总是重新计算，取消会丢弃旧结果", async () => {
  let calls = 0;
  let resolve;
  const controller = create({
    compute: () => { calls++; return new Promise((done) => { resolve = done; }); },
    signature: () => "same",
    now: () => 1000,
  });
  controller.refresh();
  controller.refresh();
  assert.equal(calls, 2);
  controller.cancel();
  resolve({ team: ["late"] });
  await new Promise((done) => setTimeout(done, 0));
  assert.notEqual(controller.snapshot().result?.team?.[0], "late");
});

test("控制器：计算期间上下文变化，旧结果不写入", async () => {
  let resolve;
  const controller = create({
    compute: () => new Promise((done) => { resolve = done; }),
    signature: (ctx) => ctx.type,
    now: () => 1000,
  });
  controller.updateContext({ tab: "candy", type: "fire" });
  const pending = controller.refresh();
  controller.updateContext({ tab: "candy", type: "water" });
  resolve({ team: ["fire"] });
  await pending;
  assert.equal(controller.snapshot().result, null);
  assert.equal(controller.snapshot().stale, true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/recommend-controller.test.js`
Expected: FAIL，`Cannot find module '../recommend-controller.js'`。

- [ ] **Step 3: Implement controller**

- `updateContext` 只保存上下文并比较签名；签名变化把状态标为 `stale`，递增请求序号使在途结果失效，已有 `result` 保留。
- `refresh` 总是把状态设为 `computing`，递增请求序号，调用 `compute(context)`；只有最新序号能写入结果。
- `cancel` 递增序号，旧 Promise 结果丢弃。
- `snapshot` 返回 `status`、`result`、`at`、`stale`、`error`。
- 不读写 DOM、不写 `localStorage`。

- [ ] **Step 4: Run test to verify it passes**

Run: `TZ=Asia/Shanghai node --test tests/recommend-controller.test.js`
Expected: PASS。

---

### Task 6: 推荐页 UI、当天状态与接线

**Files:**
- Modify: `components.js`
- Modify: `styles.js`
- Modify: `content.js`
- Modify: `manifest.json`
- Modify: `README.md`
- Test: `tests/recommend-components.test.js`
- Test: `tests/wiring.test.js`

**Interfaces:**
- `components.recommendPanel(model) -> string`
- `model = { tab, status, context, result, at, error, candidates }`
- DOM: `[data-rec-tab]`、`[data-rec-refresh]`、`[data-rec-view]`

- [ ] **Step 1: Write the failing component/wiring tests**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("recommendPanel：两个标签、单个刷新图标和转圈状态", () => {
  const idle = components.recommendPanel({
    tab: "candy", status: "idle", context: null, result: null, at: null,
  });
  assert.match(idle, /data-rec-tab="candy"/);
  assert.match(idle, /data-rec-tab="bloc"/);
  assert.match(idle, /data-rec-refresh/);
  assert.doesNotMatch(idle, />生成推荐</);
  const computing = components.recommendPanel({
    tab: "candy", status: "computing", context: null, result: null, at: null,
  });
  assert.match(computing, /data-rec-spinner/);
});
```

在 `tests/wiring.test.js` 添加：

```js
test("wiring：队伍推荐入口、手动刷新与加载顺序", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("battle-data.js") >= 0);
  assert.ok(scripts.indexOf("battle-data.js") < scripts.indexOf("battle-model.js"));
  assert.ok(scripts.indexOf("battle-model.js") < scripts.indexOf("recommend.js"));
  assert.ok(scripts.indexOf("recommend-controller.js") < scripts.indexOf("content.js"));
  assert.match(content, /show-recommend/);
  assert.match(content, /screen === "recommend"/);
  assert.match(content, /data-rec-refresh/);
  assert.match(content, /recommendController\.refresh/);
  assert.doesNotMatch(content, /renderRecommend\([^)]*\)\s*\{[^}]*recommendController\.refresh/s);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/recommend-components.test.js tests/wiring.test.js`
Expected: FAIL；缺少推荐组件、入口或加载顺序。

- [ ] **Step 3: Implement components and styles**

- 菜单增加「队伍推荐」按钮 `data-act="show-recommend"`。
- `showScreen` 支持 `recommend`，隐藏/显示 `.recommend-view`。
- `recommendPanel`：
  - 两个标签按钮，`aria-pressed` 反映当前标签。
  - 右上角一个刷新图标；计算中替换为 `data-rec-spinner` 的圆形旋转进度；过期时图标显示提示点。
  - 空状态、不可行动状态、错误状态、结果列表。
  - 结果每个成员显示头像、等级、等阶、顺序号、理由 chip。
- `styles.js` 加 `.recommend-*` 样式；不使用全局 animation/transition，图标旋转仅限 spinner。

- [ ] **Step 4: Implement content context and manual refresh**

- 新建 `battleModel`、`recommender`、`recommendController`。
- `readRecommendContext(save)`：
  - 糖果：活动 run 的 `day/type/floor`；否则页面 `.cr-type [data-type]` + `#candy-root` 日期。
  - 首领：`save.bloc.last` 日期匹配；否则 `.bb-boss img` 解析 boss id、HUD/`.bb-chip` 解析 taste。
  - 已有 run、今天已完成、缺少状态返回对应状态，不生成推荐。
- `recommendController` 的 `compute` 只调用 `recommender.candy/bloc`。
- 刷新按钮点击调用 `recommendController.refresh()`；计算期间按钮禁用并渲染 spinner。
- 页面打开、切换标签、存档轮询只调用 `updateContext` 和渲染，不调用 `refresh`。
- 离开推荐页调用 `recommendController.cancel()`。

- [ ] **Step 5: Docs and version**

- README 功能列表加入「队伍推荐」，说明只读、手动刷新、糖果启发式、首领确定性模拟及每日状态要求。
- 数据来源加入 `battle-data.js` / `battle-model.js` / `recommend.js` / `recommend-controller.js`。
- `manifest.json` 版本改为 `0.10.0`，脚本顺序为：
  `save-wire.js` → `data.js` → `battle-data.js` → `engine.js` → `battle-model.js` → `recommend.js` → `recommend-controller.js` → 现有模块 → `content.js`。

- [ ] **Step 6: Run component and wiring tests**

Run: `TZ=Asia/Shanghai node --test tests/recommend-components.test.js tests/wiring.test.js`
Expected: PASS。

---

### Task 7: 全量验收

**Files:**
- Test: `tests/*.test.js`

- [ ] **Step 1: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: PASS，0 失败；记录既有跳过项。

- [ ] **Step 2: Inspect the diff**

Run: `git diff --stat && git diff --check`
Expected: 只包含本计划涉及文件；无 `dev/local/`、存档或登录态快照；无空白错误。不要提交。
