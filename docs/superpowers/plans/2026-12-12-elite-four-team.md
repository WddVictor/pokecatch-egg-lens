# 四天王整套队伍推荐 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在队伍推荐页新增「四天王」标签，用当前存档为每个地区精英联盟生成整套联盟战推荐，并支持填入 `league:<地区>`。

**Architecture:** 扩展 `battle-data.js` 提供联盟成员数据；新增 `league-model.js` 负责目标、当前队伍和填入校验；复用参数化后的 `legend-controller.js` 管刷新、缓存和过期；新增本地 `league-sim.mjs` 用客户端真实整套联盟战模拟候选队伍；最后由 `components.js`、`content.js` 接入第五个标签和原生填入。

**Tech Stack:** Chrome MV3 content script、UMD 纯函数模块、Node test runner、客户端沙箱、本地 native messaging 模拟器。

**Spec:** `docs/superpowers/specs/2026-12-12-elite-four-team-design.md`

## Global Constraints

- `manifest.json` 是版本唯一来源；新功能从 `0.37.0` 升到 `0.38.0`，并同步 README。
- 默认模拟 10 个种子、推荐 1 队；可选 10–60 个种子、1–3 队。
- 模拟成功信号是 `leagueEliteDone`；首次 `defeat` 立即结束，不能等 `chapterEnd`。
- 使用客户端实际联盟成员数：合众为 6 场，关都等其他地区为 5 场；不得把 5 写死。
- 打开标签、切标签和存档轮询都不得自动扫描；只有刷新图标触发扫描。
- 默认扫描只包含推荐队伍；当前队伍通过「计算当前队」单独模拟。
- 填入只写 `eventTeams["league:<地区>"]`，不开始挑战，不写真实存档。
- `dev/local/` 永不提交；`battle-data.js` 只能由提取器重新生成。
- 所有新增用户可见文案使用中文。
- 提交前运行 `TZ=Asia/Shanghai node --test tests/*.test.js`。

## Review Focus

- 正在进行的联盟挑战：当前队伍应取 `adv.league.team`，来源显示「挑战中」，填入必须禁用；测试放在 Task 2 和 Task 9。
- 登记队伍原始非空但归一化后为空：显示不可用并 warning，不能静默换冒险队；测试放在 Task 2。
- 第一次 `victory` 不是通关：必须等到 `leagueEliteDone`；测试放在 Task 5。
- 地区完成判定：必须接受 `adv.paidLeaders`，且 `lastChapter` 是冠军章；测试放在 Task 2。
- 默认扫描不含当前队伍：当前队单独评估，避免默认耗时翻倍；测试放在 Task 7。

---

## File Structure

- **Create** `league-model.js`：联盟目标、当前队伍、候选资格、签名和填入校验。
- **Create** `underground-predictor/league-sim.mjs`：整套联盟战沙箱、候选生成、结果汇总。
- **Modify** `legend-controller.js`：目标键支持字符串，保持数字键兼容。
- **Modify** `dev/extract-battle-data.cjs`、`battle-data.js`：生成联盟成员数据和联盟阶级常量。
- **Modify** `underground-predictor/engine.mjs`：加载 `mode:"league"` 并暴露 `Adventure.startLeague`。
- **Modify** `underground-predictor/worker.mjs`、`legend-pool.mjs`、`predict.mjs`：接入 league 请求和 worker。
- **Modify** `components.js`、`styles.js`：第五个标签、联盟面板和样式。
- **Modify** `content.js`：模型/控制器实例、扫描、渲染分支、填入导航。
- **Modify** `manifest.json`、`README.md`：加载顺序、版本、说明。
- **Tests** `tests/league-model.test.js`、`tests/league-sim.test.js`、`tests/league-components.test.js`、`tests/league-fill.test.js`、现有 `tests/battle-data.test.js`、`tests/legend-controller.test.js`、`tests/wiring.test.js`。

---

### Task 1: Generate League Data

**Files:**
- Modify: `dev/extract-battle-data.cjs`
- Regenerate: `battle-data.js`
- Test: `tests/battle-data.test.js`

**Interfaces:**
- Consumes: existing `STORY.CHAPTERS`, `property(node, key)`, `literal(node, source)`, `extractNode(source, marker)`.
- Produces: `data.league.regions[region] = { lastChapter, championBadge, championLeader, members }`; each member is `{ leader, sprite, type, champion, team }`.
- Produces: `data.legendZones.ELITE.LEAGUE = { POWER, FRAMES }`.

- [ ] **Step 1: Write the failing data test**

Add to `tests/battle-data.test.js`:

```js
test("battle-data：精英联盟成员、完成判定与阶级常量完整", () => {
  const regions = data.league?.regions || {};
  assert.deepEqual(Object.keys(regions).sort(), ["hoenn", "johto", "kalos", "kanto", "sinnoh", "unova"]);
  const kanto = regions.kanto;
  assert.equal(kanto.lastChapter, 13);
  assert.equal(kanto.championBadge, "Maître");
  assert.equal(kanto.championLeader, "Blue");
  assert.deepEqual(kanto.members.map(({ leader }) => leader), ["Olga", "Aldo", "Agatha", "Peter", "Blue"]);
  assert.deepEqual(kanto.members.map(({ champion }) => champion), [false, false, false, false, true]);
  assert.deepEqual(kanto.members[0].team, [87, 91, 73, 80, 124, 131]);
  assert.equal(regions.unova.members.length, 6);
  assert.deepEqual(data.legendZones.ELITE.LEAGUE.POWER, { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 });
  assert.deepEqual(data.legendZones.ELITE.LEAGUE.FRAMES, [5]);
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`

Expected: FAIL because `data.league` is undefined.

- [ ] **Step 3: Extend the extractor**

In `dev/extract-battle-data.cjs`, extend the existing chapter reader to retain the league gym step:

```js
const gym = property(chapter, "steps").elements
  .map(step => property(step, "kind") && literal(property(step, "kind"), client) === "gym" ? step : null)
  .find(Boolean);
const readGym = (key) => gym && literal(property(gym, key), client);
```

Build `leagueRegions` from chapters where `league` is truthy. For each region, use the last league chapter as `lastChapter`; find the champion gym step; copy `leader`, `sprite`, `type`, `champion`, and `team` into `members`; use the champion step's `badge` and `leader` for `championBadge` and `championLeader`. Add `LEAGUE` to the existing `ELITE` extraction list. Export `league: { regions: leagueRegions }` at the top level of the generated data.

- [ ] **Step 4: Regenerate the data**

Run:

```bash
app=dev/local/pokecatch-app.js
zh=dev/local/pokecatch-lang-zh.js
node --expose-internals dev/extract-battle-data.cjs "$app" "$zh" > battle-data.js.tmp && mv battle-data.js.tmp battle-data.js
```

- [ ] **Step 5: Run the data test**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add dev/extract-battle-data.cjs battle-data.js tests/battle-data.test.js
git commit -m "feat: extract elite league rosters"
```

---

### Task 2: League Model

**Files:**
- Create: `league-model.js`
- Test: `tests/league-model.test.js`

**Interfaces:**
- Consumes: `data`, `PokecatchTeamRules.create({ data })`, `PokecatchSaveSignature.create({ data })`.
- Produces: `create({ data }) -> model`.
- Produces: `model.targets(save, asOf = Date.now()) -> LeagueTarget[]`.
- Produces: `model.currentTeam(save, region) -> { team, source, warnings }`.
- Produces: `model.eligible(save, region) -> mon[]`.
- Produces: `model.signature(save, region, tier, order, seeds) -> string`.
- Produces: `model.simulationSignature(save, asOf) -> string`.
- Produces: `model.leagueFillBlock(save, region, tier, order) -> string | null`.

`LeagueTarget` is `{ zone: region, region, nextTier, maxCleared, complete, open, members }`; `zone` is the shared controller key and equals `region`.
`source` is `"active" | "league" | "adventure" | "none"`.

- [ ] **Step 1: Write failing model tests**

Create `tests/league-model.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const { create } = require("../league-model.js");

function mon(id, uid, extra = {}) {
  return { id, uid, level: 100, rank: 5, ...extra };
}

function save(extra = {}) {
  return {
    adv: { unlocked: 14, badges: ["Forêt"], paidLeaders: {} },
    eliteLeague: {},
    mons: [mon(445, "a"), mon(448, "b"), mon(373, "c"), mon(376, "d"), mon(149, "e"), mon(94, "f")],
    team: ["a", "b"],
    eventTeams: {},
    dex: {},
    ...extra,
  };
}

test("league targets：下一阶、完成、paidLeaders", () => {
  const model = create({ data });
  const rows = model.targets(save());
  assert.deepEqual(rows.map(row => [row.region, row.nextTier]), [["kanto", 1]]);
  assert.equal(rows[0].zone, "kanto");
  assert.equal(rows[0].members.length, 5);
  assert.equal(rows[0].complete, false);
  const paid = model.targets(save({ adv: { unlocked: 0, badges: ["Forêt"], paidLeaders: { "13:Blue": 1 } } }));
  assert.equal(paid.some(row => row.region === "kanto"), true);
  const done = model.targets(save({ eliteLeague: { kanto: { t: 5 } } }));
  assert.equal(done.find(row => row.region === "kanto").complete, true);
  assert.equal(model.targets(save({ adv: { unlocked: 14, badges: [], paidLeaders: {} } })).length, 0);
});

test("league current team：挑战中优先，非法登记不回退，空登记回退冒险队", () => {
  const model = create({ data });
  const active = model.currentTeam(save({ adv: { unlocked: 14, badges: ["Forêt"], league: { reg: "kanto", team: ["a"] } } }), "kanto");
  assert.deepEqual([active.source, active.team.map(mon => mon.uid)], ["active", ["a"]]);
  const invalid = model.currentTeam(save({ eventTeams: { "league:kanto": ["missing"] } }), "kanto");
  assert.deepEqual([invalid.source, invalid.team], ["league", []]);
  assert.match(invalid.warnings.join(" "), /不可用/);
  const adventure = model.currentTeam(save({ eventTeams: { "league:kanto": [] } }), "kanto");
  assert.deepEqual([adventure.source, adventure.team.map(mon => mon.uid)], ["adventure", ["a", "b"]]);
});

test("league fill：只允许当前下一阶、合法成员和最多一只传说", () => {
  const model = create({ data });
  const input = save();
  assert.equal(model.leagueFillBlock(input, "kanto", 1, ["a", "b"]), null);
  assert.match(model.leagueFillBlock({ ...input, adv: { ...input.adv, league: { reg: "kanto", team: ["a"] } } }, "kanto", 1, ["a"]), /进行中|挑战/);
  assert.match(model.leagueFillBlock(input, "kanto", 2, ["a", "b"]), /下一阶/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["a", "a"]), /重复/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["missing"]), /不可用/);
  assert.match(model.leagueFillBlock({ ...input, adv: { unlocked: 14, badges: [], paidLeaders: {} } }, "kanto", 1, ["a"]), /未开放/);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/league-model.test.js`

Expected: FAIL with `Cannot find module '../league-model.js'`.

- [ ] **Step 3: Implement `league-model.js`**

Implement the UMD module with the exact interfaces above. Use `stateOf`-style region completion:

```js
function regionDone(save, entry) {
  const leaderKey = `${entry.lastChapter}:${entry.championLeader}`;
  return (save.adv?.unlocked ?? 0) > entry.lastChapter
    || !!save.adv?.badges?.includes(entry.championBadge)
    || !!save.adv?.paidLeaders?.[leaderKey];
}
```

Use the same link-side and team normalization rules as `legend-model.js`. `currentTeam` priority is active challenge, non-empty registration, then adventure. A non-empty registration that normalizes to an empty team stays source `"league"` with warnings. `leagueFillBlock` must reject an active same-region challenge before checking the order.

- [ ] **Step 4: Run the model tests**

Run: `TZ=Asia/Shanghai node --test tests/league-model.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add league-model.js tests/league-model.test.js
git commit -m "feat: add elite league team model"
```

---

### Task 3: String Keys in the Shared Controller

**Files:**
- Modify: `legend-controller.js`
- Test: `tests/legend-controller.test.js`

**Interfaces:**
- Consumes: existing `create({ computeScan, computeZone, signature, targets, now, storage, cache, onChange })`.
- Produces: same controller, but `evaluate(key, tier)` and `recommend(key, tier)` preserve string keys; `resultTier` compares keys as strings.

- [ ] **Step 1: Write the failing string-key test**

Add to `tests/legend-controller.test.js`:

```js
test("legend controller：字符串目标键可扫描和单区计算", async () => {
  const calls = [];
  const controller = create({
    signature: () => "league-save",
    now: () => 1,
    targets: () => [{ zone: "kanto", nextTier: 1 }],
    computeScan: async () => ({ kanto: { tier: 1, teams: [{ order: ["a"], wins: 10 }] } }),
    computeZone: async (_save, region, tier, _settings, _publish, { action }) => {
      calls.push([region, tier, action]);
      return { current: { order: ["a"], wins: 8 } };
    },
  });
  controller.updateSave({});
  const scanned = await controller.scan();
  assert.equal(scanned.results.kanto.teams[0].wins, 10);
  const evaluated = await controller.evaluate("kanto", 1);
  assert.deepEqual(calls, [["kanto", 1, "evaluate"]]);
  assert.equal(evaluated.resultsByTier.kanto[1].current.wins, 8);
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/legend-controller.test.js`

Expected: FAIL because `"kanto"` becomes `NaN`.

- [ ] **Step 3: Remove numeric assumptions**

Change `evaluate` and `recommend` to pass the key unchanged. Change `resultTier` to compare `String(row.zone) === String(zone)`. Keep all existing numeric behavior by relying on exact key equality.

- [ ] **Step 4: Run the controller tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-controller.test.js`

Expected: PASS, including existing numeric tests.

- [ ] **Step 5: Commit**

```bash
git add legend-controller.js tests/legend-controller.test.js
git commit -m "refactor: allow string keys in legend controller"
```

---

### Task 4: Engine League Mode

**Files:**
- Modify: `underground-predictor/engine.mjs`
- Test: `tests/league-sim.test.js`

**Interfaces:**
- Consumes: request `{ mode:"league", save, asOf, build }`.
- Produces: `loadEngine(source, request)` returns `{ game, assertSnapshot, runLegendTrial, ... }` for league mode.

- [ ] **Step 1: Write the failing engine test**

Create `tests/league-sim.test.js` with the bundle skip pattern. Define the `makeLeagueRequest(region, tier, ids)` helper shown in Task 5 Step 1, then add:

```js
test("engine：league 模式加载 startLeague 并隔离存档", options, async () => {
  const fs = require("node:fs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  assert.equal(typeof engine.game.Adventure.startLeague, "function");
  assert.equal(engine.game.Game.S.adv.chapter, 13);
  assert.equal(typeof engine.runLegendTrial, "function");
});
```

Use `const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");` and `const options = { skip: !fs.existsSync(bundle) };`.

- [ ] **Step 2: Run it and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`

Expected: FAIL because league mode is not recognized and `runLegendTrial` is undefined.

- [ ] **Step 3: Generalize engine loading**

In `engine.mjs`, replace the single `legend` mode check with a `simulation` mode check for `"legend"` and `"league"`. Use the simulation source cut for both. Require `Adventure.startZone` for legend and `Adventure.startLeague` for league, while sharing the sandbox, dice, stop-saving and snapshot checks. Create `runLegendTrial` for both modes.

- [ ] **Step 4: Run the engine test**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add underground-predictor/engine.mjs tests/league-sim.test.js
git commit -m "feat: load league simulation mode"
```

---

### Task 5: League Simulator

**Files:**
- Create: `underground-predictor/league-sim.mjs`
- Test: `tests/league-sim.test.js`

**Interfaces:**
- Consumes: `engine.game` with `Game`, `Adventure`, `LegendZones`, `data.league.regions`.
- Produces: `simulateLeagueBatch(engine, request, onProgress) -> { results: { [region]: LeagueTeamResult[] } }`.
- Produces: `simulateLeague(engine, request, onProgress) -> { results: LeagueTeamResult[] }`.
- `LeagueTeamResult` is `{ team, order, source, seeds, clears, worstHp, avgHp, mostCommonFurthest, runs }`.
- `LeagueRun` is `{ cleared, battlesWon, furthest, worstHp, avgHp, turns }`.

- [ ] **Step 1: Write the failing simulator tests**

Add `const data = require("../battle-data.js");` at the top of `tests/league-sim.test.js`, then add:

```js
function makeLeagueRequest(region, tier, ids) {
  const team = ids.map((id, index) => ({ id, uid: `u${index}`, level: 100, rank: 5 }));
  const order = team.map(mon => mon.uid);
  return {
    mode: "league", save: {
      v: 2,
      trainer: { id: "league-test", since: 1700000000000 },
      mons: team,
      team: order,
      eventTeams: { [`league:${region}`]: order },
      eliteLeague: {},
      items: {},
      dex: {},
      stats: {},
      under: { best: 200, slots: [] },
      roam: { at: {}, caught: [] },
      travel: { to: [] },
      adv: {
        layout: 6, chapter: 13, unlocked: 14, badges: ["Maître", "Forêt"],
        gifts: {}, kept: {}, paidLeaders: {}, deaths: {}, nodes: [], node: 0,
        battle: null, pending: null, loops: [],
      },
    },
    asOf: Date.parse("2026-12-12T12:00:00Z"),
    seeds: 1,
    regions: [{ region, tier, teams: [{ team, order }] }],
  };
}

test("league sim：失败停在首次 defeat，记录倒在第几位", options, async () => {
  const { simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 248]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results: [row] } = await simulateLeague(engine, request);
  assert.equal(row.clears, 0);
  assert.equal(row.runs[0].cleared, false);
  assert.equal(row.runs[0].battlesWon, 4);
  assert.equal(row.runs[0].furthest, 5);
  assert.equal(row.mostCommonFurthest, 5);
});

test("league sim：leagueEliteDone 才算全通，不把第一次 victory 当结束", options, async () => {
  const { simulateLeague } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  for (const mon of request.save.mons) {
    mon.statMult = 100;
    mon.hpMult = 100;
  }
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results: [row] } = await simulateLeague(engine, request);
  assert.equal(row.clears, 1);
  assert.equal(row.runs[0].cleared, true);
  assert.equal(row.runs[0].battlesWon, 5);
  assert.equal(row.runs[0].furthest, 5);
});

test("league sim：客户端候选不超过 6 只且传说不超过 1 只", options, async () => {
  const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  request.regions = [{ region: "kanto", tier: 1, teams: [], generate: "client", candidates: 2 }];
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { results: rows } = await simulateLeagueBatch(engine, request);
  assert.ok(rows.kanto.length >= 1 && rows.kanto.length <= 2);
  for (const row of rows.kanto) {
    assert.equal(row.order.length, row.team.length);
    assert.ok(row.order.length <= 6);
    assert.ok(row.team.filter(mon => data.pokemon[mon.id]?.legendary || data.pokemon[mon.id]?.mythical).length <= 1);
    assert.equal(new Set(row.order).size, row.order.length);
  }
});
```

- [ ] **Step 2: Run them and verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`

Expected: FAIL with `Cannot find module '../underground-predictor/league-sim.mjs'`.

- [ ] **Step 3: Implement the simulator**

Implement these internal functions:

```js
function prepareLeague(game, region, tier, order)
function enterLeague(game, region, tier)
function fightLeague(game, region, tier, order, seed)
function leagueTeams(game, entry, tier, count)
function simulateLeagueRegion(engine, entry, seeds, onTeam)
export async function simulateLeagueBatch(engine, request, onProgress)
export async function simulateLeague(engine, request, onProgress)
```

`fightLeague` must step until `leagueEliteDone` or `defeat`, count `victory` events, and use `defeat.before` for the failing battle. `leagueTeams` must score each mon against each member's full team with `{ id, level: 100, boss: false }`, weight champion 2.0, call `Adventure.counterTeam(pool, 6, 1)`, then `Game.eliteTeam`. Sort results by `clears`, `worstHp`, `avgHp`, `turns`.

- [ ] **Step 4: Run the simulator tests**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`

Expected: PASS, including real-client tests when `dev/local/` exists.

- [ ] **Step 5: Commit**

```bash
git add underground-predictor/league-sim.mjs tests/league-sim.test.js
git commit -m "feat: simulate elite league runs"
```

---

### Task 6: Native Worker and Pool Wiring

**Files:**
- Modify: `underground-predictor/worker.mjs`
- Modify: `underground-predictor/legend-pool.mjs`
- Modify: `underground-predictor/predict.mjs`
- Test: `tests/league-sim.test.js`

**Interfaces:**
- Consumes: `mode:"league"` requests with `regions`, `seeds`, `build`, `timeZone`.
- Produces: native progress `{ stage:"league", region, teamIndex, teamTotal, done, total, result? }`.
- Produces: final `{ ok:true, result:{ results } }`.

- [ ] **Step 1: Write the failing native integration test**

Add to `tests/league-sim.test.js`:

```js
test("本地模拟器隔离进程接收 league 请求", { skip: options.skip || process.platform !== "darwin" }, () => {
  const { spawnSync } = require("node:child_process");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const body = Buffer.from(JSON.stringify(request));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, child.stderr.toString());
  const response = JSON.parse(child.stdout.subarray(4));
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.results.kanto.length, 1);
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`

Expected: FAIL because `league` is normalized as an underground request or the worker ignores it.

- [ ] **Step 3: Wire the native host**

In `predict.mjs`, treat both `"legend"` and `"league"` as simulation requests before `normalizeRequest`, add `league-sim.mjs` to the readable file list, and skip the underground trial store for both modes.

In `worker.mjs`, import `simulateLeagueBatch` and `simulateLeague`, branch on `request.mode === "league"`, and use the same batch/single-result emission path. Treat `progress.stage === "league"` like legend progress for frame limits and progress reporting.

In `legend-pool.mjs`, choose `simulateLeagueBatch` when `request.mode === "league"`, otherwise `simulateLegendBatch`; keep the existing worker grouping and progress forwarding.

- [ ] **Step 4: Run the native integration tests**

Run: `TZ=Asia/Shanghai node --test tests/league-sim.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add underground-predictor/worker.mjs underground-predictor/legend-pool.mjs underground-predictor/predict.mjs tests/league-sim.test.js
git commit -m "feat: route league simulation through native host"
```

---

### Task 7: Content Scan and Controller Plumbing

**Files:**
- Modify: `content.js`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `leagueModel.targets`, `leagueModel.currentTeam`, `leagueModel.signature`, `leagueModel.simulationSignature`.
- Produces: `leagueController.snapshot()` with `targets`, `results`, `resultsByTier`, `settings`, `status`, `progress`, `at`, `stale`, `error`.
- Produces: `requestLeague(save, regions, seeds, options, onProgress)`.
- Produces: `computeLeagueScan(save, settings, publish, options)`.
- Produces: `computeLeagueRegion(save, region, tier, settings, publish, options)`.

- [ ] **Step 1: Write the failing content wiring test**

Add a VM test to `tests/wiring.test.js` modeled on the legend scan test. It should assert:

```js
assert.equal(request.mode, "league");
assert.deepEqual(request.regions.map(({ region, tier }) => [region, tier]), [["kanto", 1]]);
assert.equal(request.regions[0].generate, "client");
assert.equal(request.regions[0].candidates, 1);
assert.equal(request.seeds, 10);
assert.equal(request.acceptCompressedResults, true);
```

Also assert the content source contains:

```js
assert.match(content, /PokecatchLeagueModel/);
assert.match(content, /leagueController/);
assert.match(content, /async function requestLeague/);
assert.match(content, /async function computeLeagueScan/);
```

- [ ] **Step 2: Run it and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`

Expected: FAIL because the league model/controller and request path do not exist.

- [ ] **Step 3: Add model/controller instances and scan functions**

In `content.js`:

- Instantiate `leagueModel` from `self.PokecatchLeagueModel.create`.
- Instantiate `leagueController` with `targets: leagueModel.targets`, `signature: save => `${gameBuild()}:${leagueModel.signature(save)}``, `computeScan: computeLeagueScan`, `computeZone: computeLeagueRegion`, `storage` using `leagueSettings`, and `cache` using `leagueCacheV1`. Settings are `{ seeds: 10, candidates: 1, region: "all" }`; seeds clamp to 10–60 and candidates clamp to 1–3.
- Add `requestLeague` that sends `{ mode:"league", save, regions, seeds, build, asOf, acceptCompressedResults:true }` and returns `response.result.results`.
- Add `planLeagueRegion` for `action === "evaluate"` and `"recommend"`. `scan`/`recommend` request `{ region, tier, teams: [], generate:"client", candidates }`; `evaluate` requests the current team only.
- Add `computeLeagueRegion`, `runLeaguePlans`, `computeLeagueScan`, `refreshLeague`, and `refreshLeagueRegion` with the same progress/cache pattern as the legend functions.
- Keep `refreshLeague` limited to the league tab.

- [ ] **Step 4: Run the wiring test**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content.js tests/wiring.test.js
git commit -m "feat: add elite league scan plumbing"
```

---

### Task 8: League Panel and Styles

**Files:**
- Modify: `components.js`
- Modify: `styles.js`
- Test: `tests/league-components.test.js`

**Interfaces:**
- Consumes: model `{ tab:"league", status, targets, results, resultsByTier, tiers, regionNames, settings, at, stale, error, progress }`.
- Produces: `components.leaguePanel(model) -> string`.
- Produces: `components.recommendPanel(model)` delegates when `model.tab === "league"`.
- Produces DOM hooks: `data-rec-tab="league"`, `data-league-setting`, `data-league-recommend`, `data-league-evaluate`, `data-league-fill`, `data-league-tier`, `data-league-team`, `data-league-cancel`.

- [ ] **Step 1: Write the failing component test**

Create `tests/league-components.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("league panel：第五个标签、成员、结果和填入", () => {
  const team = { order: ["a"], team: [{ uid: "a", id: 445, level: 100 }], clears: 9, seeds: 10, worstHp: 0.18, mostCommonFurthest: 5 };
  const html = components.leaguePanel({
    tab: "league", status: "ready", at: 1, stale: false,
    settings: { seeds: 10, candidates: 1, region: "all" },
    regionNames: { kanto: "关都" },
    targets: [{
      region: "kanto", nextTier: 1, complete: false, open: true,
      members: [
        { leader: "Olga", type: "ice", champion: false },
        { leader: "Aldo", type: "fighting", champion: false },
        { leader: "Agatha", type: "ghost", champion: false },
        { leader: "Peter", type: "dragon", champion: false },
        { leader: "Blue", type: "normal", champion: true },
      ],
    }],
    results: { kanto: { tier: 1, current: null, teams: [team] } },
    resultsByTier: { kanto: { 1: { tier: 1, current: null, teams: [team] } } },
  });
  assert.match(html, /data-rec-tab="league"[^>]*aria-pressed="true"/);
  assert.match(html, /关都/);
  assert.match(html, /精英 I/);
  assert.match(html, /Olga[\s\S]*Blue/);
  assert.match(html, /冠军/);
  assert.match(html, /全通 9\/10/);
  assert.match(html, /最常倒在冠军/);
  assert.match(html, /data-league-fill="kanto"/);
  assert.equal(components.recommendPanel({ ...{ tab: "league" } }), components.leaguePanel({ tab: "league" }));
});

test("league panel：已全通不提供扫描和填入", () => {
  const html = components.leaguePanel({ tab: "league", status: "ready", targets: [{ region: "kanto", nextTier: 5, complete: true, members: [] }] });
  assert.match(html, /已全通/);
  assert.doesNotMatch(html, /data-league-fill/);
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/league-components.test.js`

Expected: FAIL because `leaguePanel` is not a function.

- [ ] **Step 3: Implement the panel and styles**

Add `["league", "四天王"]` to `recommendTabs`. Implement `leaguePanel` with the model fields above. Reuse `recommendHeader`, `recommendStatus`, `recommendTeamGrid`, `trimPct` and `TYPE_NAMES`. Add `league-view`, `league-row`, `league-members`, `league-member`, `league-champion` CSS selectors to `styles.js`; do not add global animation or transition rules.

- [ ] **Step 4: Run the component tests**

Run: `TZ=Asia/Shanghai node --test tests/league-components.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components.js styles.js tests/league-components.test.js
git commit -m "feat: add elite league recommendation panel"
```

---

### Task 9: League Tab Rendering and Fill

**Files:**
- Modify: `content.js`
- Test: `tests/league-fill.test.js`

**Interfaces:**
- Consumes: `components.leaguePanel`, `leagueController.snapshot`, `leagueModel.leagueFillBlock`.
- Produces: `leaguePanelOpen()`, `renderRecommend` branch for `tab === "league"`.
- Produces: `openTeamPicker("league:<region>")`, `leagueTeamButton(region)`, `showLeagueFillConfirm`, `fillLeagueTeam`.
- Produces: `runTeamFill` accepts `kind` starting with `league:` and treats it like a registered team.

- [ ] **Step 1: Write the failing fill test**

Create `tests/league-fill.test.js` modeled on `tests/legend-fill.test.js`:

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../league-model.js");
const data = require("../battle-data.js");

test("league fill：合法下一阶可填，进行中的挑战不可填", () => {
  const model = create({ data });
  const save = {
    adv: { unlocked: 14, badges: ["Forêt"], league: { reg: "kanto", team: ["a"] } },
    eliteLeague: {},
    mons: [{ id: 445, uid: "a", level: 100, rank: 5 }],
    team: ["a"],
    eventTeams: {},
    dex: {},
  };
  assert.match(model.leagueFillBlock(save, "kanto", 1, ["a"]), /进行中|挑战/);
});
```

Add a DOM test like the legend fill test that asserts `openTeamPicker("league:kanto")` clicks the region tab, the `.mp-row[data-ch="L"]` league row, the elite view, and the `[data-lg-team="kanto"]` button in that order, then writes `eventTeams["league:kanto"]` without starting a battle.

- [ ] **Step 2: Run it and verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/league-fill.test.js`

Expected: FAIL because the active challenge block and league fill navigation are missing.

- [ ] **Step 3: Implement rendering and fill**

In `content.js`:

- Add `leaguePanelOpen()` and render branch when `recommendTab === "league"`.
- Add event listeners for league settings, rank/tier select, recommend/evaluate, cancel, fill and fill confirm.
- Extend `runTeamFill` with `const league = kind.startsWith("league:");` and use `league` wherever `zone` currently controls same-order checks and error text.
- Extend `openTeamPicker` with a `league:` branch using `leagueTeamButton(region)`.
- Implement `leagueTeamButton` by opening the adventure map, selecting the region, clicking `.mp-row[data-ch="L"]`, clicking `[data-lg-view="elite"]` when needed, and waiting for `[data-lg-team="<region>"]:not(:disabled):not([hidden], [hidden] *)`.
- Add `leagueFillDetails`, `showLeagueFillConfirm`, and `fillLeagueTeam` using `runTeamFill` with capacity 6, `allowPartial: true`, and `leagueModel.eligible`.
- Disable fill when `adv.league?.reg === region` and show the reason.

- [ ] **Step 4: Run the fill tests**

Run: `TZ=Asia/Shanghai node --test tests/league-fill.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content.js tests/league-fill.test.js
git commit -m "feat: render and fill elite league teams"
```

---

### Task 10: Wiring, Version, README, and Full Test

**Files:**
- Modify: `manifest.json`
- Modify: `README.md`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- Consumes: all previous tasks.
- Produces: version `0.38.0`; `league-model.js` loaded before `content.js`; README documents the fifth tab and local simulation.

- [ ] **Step 1: Update manifest and README**

Add `league-model.js` after `legend-model.js` in `manifest.json`. Bump `manifest.json` and the README current version to `0.38.0`. Add a team section paragraph describing:

```text
四天王标签按地区读取精英联盟下一阶，默认模拟 10 次、推荐 1 队；只填充 league:<地区> 登记队伍，不开始挑战。
```

- [ ] **Step 2: Add wiring assertions**

In `tests/wiring.test.js`, assert:

```js
assert.ok(scripts.indexOf("league-model.js") > scripts.indexOf("legend-model.js"));
assert.ok(scripts.indexOf("league-model.js") < scripts.indexOf("content.js"));
assert.match(content, /data-rec-tab="league"/);
assert.match(content, /leaguePanelOpen/);
assert.match(content, /data-league-fill/);
assert.match(content, /kind\.startsWith\("league:"\)/);
```

Replace the last assertion with the exact code string used by `content.js` if different; the point is that the fill key uses the `league:` prefix.

- [ ] **Step 3: Run targeted tests**

Run:

```bash
TZ=Asia/Shanghai node --test tests/battle-data.test.js tests/league-model.test.js tests/league-sim.test.js tests/league-components.test.js tests/league-fill.test.js tests/legend-controller.test.js tests/wiring.test.js
```

Expected: PASS.

- [ ] **Step 4: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`

Expected: PASS with no failures.

- [ ] **Step 5: Commit**

```bash
git add manifest.json README.md tests/wiring.test.js
git commit -m "feat: ship elite league team recommendations"
```

---

## Self-Review

**Spec coverage:** Data, model, shared controller, league simulator, native host, content scan, UI, fill, cache, tests and version are covered by Tasks 1–10. Active challenge, invalid registration, `leagueEliteDone`, `paidLeaders`, actual member count, and separate current-team evaluation are pinned in Review Focus and their owning tasks.

**Type consistency:** `LeagueTarget`, `LeagueTeamResult`, `LeagueRun`, `currentTeam.source`, `data-league-*` hooks, `league:<region>` and `leagueEliteDone` are used consistently across tasks.

**Proportion:** The plan specifies interfaces and test values; implementation bodies remain with the executor. The largest implementation task is the native simulator, which is isolated behind the `simulateLeagueBatch` interface.
