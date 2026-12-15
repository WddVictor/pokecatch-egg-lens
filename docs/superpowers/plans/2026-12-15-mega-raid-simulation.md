# Mega 周本与异色阶段 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在「队伍 → 传说」中增加独立的 Mega 周本地区（8 只全部列出、可提前模拟、支持原生填入），并把普通传说区和 Mega 周本都扩展到 V 阶后的 ✦ 异色阶段。

**Architecture:** 先扩展客户端数据提取（`MEGA_ZONES`、`MEGA_RAID` 轮换/奖励、`ELITE.CHROMA_CONFIG`），再让 `legend-model.js` 生成统一的普通/Mega 目标与 `matchesRegion` 过滤；`legend-sim.mjs` 在沙箱里只绕过 Mega 周轮换/本体门槛，并用客户端真实战斗执行捕获（7）、I–V 和 ✦（6）；`legend-controller.js`、`components.js` 和 `content.js` 接入互斥地区筛选、捕获/✦ 阶和 Raid 首页的原生选队器填入。

**Tech Stack:** Chrome 扩展 content script（UMD，无构建）、Node 22 `node:test`、本地 macOS `sandbox-exec` 模拟器、客户端数据提取脚本。

**Spec:** `docs/superpowers/specs/2026-12-15-mega-raid-simulation-design.md`

## Global Constraints

- 「全部地区」只包含六个普通地区；「Mega 周本」是独立、互斥的地区选项，选它才展示/扫描 8 只 Mega 周本。
- 当前客户端 v0.6.247 的 Mega 周本流程：先捕获本体（步骤 7，`mcap`，`capDone = elite.mc.caught || got[1] === "capture"`），捕获后才开放 I–V；V 后是 ✦（步骤 6）。普通区域在 `ELITE.CHROMA_CONFIG.ON` 为真时，只有 `save.elite[zone].cx.caught` 才算完成；Mega 需 `capDone && maxCleared >= 5 && cx.caught`。
- `dev/extract-battle-data.cjs` 生成 `battle-data.js`；不得手改生成文件；`dev/local/` 永不提交。
- `MEGA_RAID.REWARDS` 必须使用客户端值（v0.6.247：`{ 1: "gem", 2: "gem", 3: "frame", 4: "gem", 5: "gem" }`），不能为匹配旧计划而手写覆盖。
- 模拟器只绕过周轮换、解锁和本体门槛，不改变 `asOf`、天气、树果、游走、`elite`、`chroma` 或真实战斗数值。
- 填入必须走游戏原生选队器 `#evt-pick`，通过 `eventTeams["zone:<Mega形态ID>"]` 校验；不直接写存档。
- Mega 周本的轮换按客户端本地公式（`Europe/Paris` 周二、8 周循环、锚点 `2026-12-01`）推算；扩展不联网取 `mega_week`。
- `manifest.json` 是版本唯一来源；本功能从 `0.46.0` 升到 `0.47.0`，同步 `README.md`。升版本前先运行 `update-pokecatch-client` 的客户端检查。
- 不自动 `git commit` 或创建新分支；只有用户明确要求时才提交。
- 最终验证命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。

## Review Focus

1. **Europe/Paris 周二边界**：周一 23:30 UTC 已是巴黎周二 00:30，应判为开放日；周二 23:30 UTC 已是巴黎周三，应判为关闭并给出下一个周二日期。Task 2 的轮换测试和 Task 5 的状态展示必须同时覆盖。
2. **捕获前置与异色完成判定**：Mega 未捕获时 `nextTier = 7`，捕获后才是 I–V/✦；`cx.won` 但未捕获不能算完成，`cx.caught` 才算；V 阶已过但没有 `cx` 的普通区域必须是 `nextTier = 6`。Task 2 的模型测试和 Task 6 的填入测试要钉住这些状态。
3. **Mega 沙箱绕过不改真实环境**：非周二、非本周 Boss、未拥有本体时仍能进入真实 6v1 战斗（捕获步骤 7 为 `mcap`、Elite 为 1；I–V 为 `capDone` 后正常阶；✦ 为 `chroma:2`），且 `asOf`、天气、`ELITE_CHROMA` 与 `MegaRaid` 方法在调用后恢复。Task 3 必须验证战斗节点和恢复。
4. **地区互斥**：`region === "all"` 不能展示或扫描 Mega；`region === "mega"` 不能展示或扫描普通地区。Task 2 的 `matchesRegion` 与 Task 4 的 controller 测试都要覆盖。
5. **Mega 填入路径与门槛**：未满足开放/本体/当前阶时不得打开任何面板；满足时必须从 Raid 首页 `[data-raid-drawer="mega"]` 进入 `[data-mr-team][data-mr-tier]` 再到 `#evt-pick`，不能走冒险地图。Task 6 测试要断言点击序列和 `eventTeams` 结果。

---

### Task 1: 提取 Mega 周本与异色配置数据

**Files:**
- Modify: `dev/extract-battle-data.cjs`
- Regenerate: `battle-data.js`
- Modify: `tests/battle-data.test.js`
- Conditional (only when the pre-flight updates the client): the other generated `data.js` / `dex-*-data.js` / `quest-data.js` files, `tests/extraction-consistency.test.js`, `dev/README.md`, `README.md`, `manifest.json` client/version pins

**Interfaces:**
- Produces `data.legendZones.MEGA_ZONES: Array<{ mega: true, id, base, zone, region, hp, power, burst, tips, ... }>`（8 项）。
- Produces `data.legendZones.MEGA_RAID: { ON, REWARDS, BOSSES, WEEKDAY, TIME_ZONE, ANCHOR }`。
- Produces `data.legendZones.ELITE.CHROMA_CONFIG: { ON, CATCH }`；保留现有 `ELITE.CHROMA` 倍率表不变。

- [ ] **Pre-flight: Check the client before extracting**

Run: `node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --json`

- `up-to-date`（当前已更新到 v0.6.247）：记录本地/线上版本和两个 SHA-256，继续。
- `update-available` 或 `missing-local`：先按 `.agents/skills/update-pokecatch-client/SKILL.md` 下载新输入、重新生成全部生成文件并更新固定哈希/文档，再继续 Task 1。不要手改生成文件。

- [ ] **Step 1: Write the failing data test**

Append to `tests/battle-data.test.js`:

```js
test("battle-data：Mega 周本、轮换与异色配置完整", () => {
  const mega = data.legendZones.MEGA_ZONES || [];
  assert.deepEqual(
    mega.map(({ id }) => id).sort((left, right) => left - right),
    [71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191],
  );
  const mewtwo = mega.find((zone) => zone.id === 71501);
  assert.equal(mewtwo.mega, true);
  assert.equal(mewtwo.base, 150);
  assert.equal(mewtwo.zone, "Caverne Azurée");
  assert.equal(mewtwo.region, "kalos");
  assert.equal(mewtwo.level, 100);
  assert.equal(mewtwo.burst, "psystrike");
  assert.deepEqual(data.legendZones.MEGA_RAID.BOSSES, [71501, 73801, 73821, 77191, 71502, 73841, 73811, 73831]);
  assert.deepEqual(data.legendZones.MEGA_RAID.REWARDS, { 1: "gem", 2: "gem", 3: "frame", 4: "gem", 5: "gem" });
  assert.equal(data.legendZones.MEGA_RAID.ON, true);
  assert.equal(data.legendZones.MEGA_RAID.WEEKDAY, 2);
  assert.equal(data.legendZones.MEGA_RAID.TIME_ZONE, "Europe/Paris");
  assert.equal(data.legendZones.MEGA_RAID.ANCHOR, "2026-12-01");
  assert.deepEqual(data.legendZones.ELITE.CHROMA_CONFIG, { ON: true, CATCH: 0.01 });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: FAIL because `MEGA_ZONES`, `MEGA_RAID`, and `ELITE.CHROMA_CONFIG` are undefined.

- [ ] **Step 3: Implement extraction in `dev/extract-battle-data.cjs`**

1. Widen the export-name matcher so `$` identifiers work:

```js
const legendName = (key) => new RegExp(`${key}:([A-Za-z_$][\\w$]*)`).exec(legendExportSource)?.[1];
```

2. Extract `MEGA_ZONES` from `legendSource` using the matched variable name (escape `$` in the RegExp) and `MEGA_RAID` from `clientConfig`:

```js
const megaZonesName = legendName("MEGA_ZONES");
if (!megaZonesName) throw new Error("Missing LegendZones export MEGA_ZONES");
const escapedMegaZonesName = megaZonesName.replace(/\$/g, "\\$");
const megaZones = evaluateNode(
  extractNode(legendSource, new RegExp(`(?:[,;]|const )${escapedMegaZonesName}=(?=\\[\\{mega:!0)`)),
  legendSource,
  legendBindings,
);
const megaRaidConfig = literal(property(clientConfig, "MEGA_RAID"), client);
const eliteChromaConfig = literal(property(eliteConfig, "CHROMA"), client);
```

3. Extract rotation constants from the `MegaRaid` module (`a.MegaRaid=function` to `a.Noel=function`):

```js
const megaRaidStart = client.indexOf("a.MegaRaid=function");
const megaRaidEnd = client.indexOf("a.Noel=function", megaRaidStart);
if (megaRaidStart < 0 || megaRaidEnd < 0) throw new Error("Missing MegaRaid data module");
const megaRaidSource = client.slice(megaRaidStart, megaRaidEnd);
const megaBossesName = /BOSSES:([A-Za-z_$][\w$]*)/.exec(megaRaidSource)?.[1];
if (!megaBossesName) throw new Error("Missing MegaRaid.BOSSES export");
const escapedBossesName = megaBossesName.replace(/\$/g, "\\$");
const megaRaidBosses = literal(
  extractNode(megaRaidSource, new RegExp(`,${escapedBossesName}=`)),
  megaRaidSource,
);
const megaRaidWeekdayMatch = /,([A-Za-z_$][\w$]*)=(\d+),([A-Za-z_$][\w$]*)=new Intl\.DateTimeFormat\("en-CA",\{timeZone:"([^"]+)"/.exec(megaRaidSource);
const megaRaidAnchorMatch = /Date\.parse\("(\d{4}-\d{2}-\d{2})"\)/.exec(megaRaidSource);
if (!Array.isArray(megaRaidBosses) || megaRaidBosses.length !== megaZones.length
  || !megaRaidWeekdayMatch || !megaRaidAnchorMatch) {
  throw new Error("Missing MegaRaid rotation constants");
}
const megaRaid = {
  ...megaRaidConfig,
  REWARDS: megaRaidConfig.REWARDS,
  BOSSES: megaRaidBosses,
  WEEKDAY: Number(megaRaidWeekdayMatch[2]),
  TIME_ZONE: megaRaidWeekdayMatch[4],
  ANCHOR: megaRaidAnchorMatch[1],
};
```

4. Add `MEGA_ZONES: megaZones` and `MEGA_RAID: megaRaid` to the `legendZones` output object, and `CHROMA_CONFIG: eliteChromaConfig` inside `ELITE`.

- [ ] **Step 4: Regenerate `battle-data.js`**

Run:

```bash
node --expose-internals dev/extract-battle-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > battle-data.js.tmp && mv battle-data.js.tmp battle-data.js
```

- [ ] **Step 5: Run the data test**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: PASS.

- [ ] **Step 6: Check checkpoint**

Inspect `git diff --stat battle-data.js`; keep `dev/local/` out of git. Do not commit unless asked.

---

### Task 2: 目标模型：Mega 周本、轮换、✦ 与地区互斥

**Files:**
- Modify: `legend-model.js`
- Modify: `tests/legend-model.test.js`
- Modify: `tests/legend-fill.test.js`

**Interfaces:**
- Module/instance export `matchesRegion(target, region) -> boolean`：
  - `region === "all"` → `target?.region !== "mega"`；
  - `region === "mega"` → `target?.region === "mega"`；
  - 其他 → `target?.region === region`。
- `model.targets(save, asOf) -> Target[]`：
  - 普通目标新增 `reward`、`chromaStage`；`nextTier` 可为 6，完成仅由 `cx.caught`（或异色关闭时的 `maxCleared >= 5`）决定。
  - Mega 目标形状：`{ zone, boss, name, zoneName, region: "mega", base, baseName, ownsBase, capDone, maxCleared, nextTier, complete, gem, reward, chromaStage, rotation: { active, nextOpenAt, nextOpenDate }, open, reason }`；`!capDone` 时 `nextTier = 7`。
- `model.legendFillBlock(save, zone, tier, order, target?) -> string | null`：支持 6 阶（✦）和 Mega 7 阶（捕获本体）；Mega 未开放/缺本体返回明确原因。
- `model.candidates(save, zone, tier, count, asOf)` 支持 Mega 区域、第 6/7 档；第 6 档按有效 5 阶并应用 `ELITE.CHROMA` 倍率，第 7 档按有效 1 阶。

- [ ] **Step 1: Update existing ordinary-zone expectations and add failing model tests**

In `tests/legend-model.test.js`:

1. Update the exact Ho-Oh assertion in `"legend targets：只列已完成、只到下一阶、时间关闭仍保留"` to include:

```js
reward: "gem", chromaStage: 0,
```

2. Update `"legend targets：maxCleared >= 5 显示全通，不生成 VI"`:

```js
const hooh = model.targets({ ...save, elite: { 250: { t: 6 } } }, day).find((row) => row.zone === 250);
assert.equal(hooh.maxCleared, 5);
assert.equal(hooh.nextTier, 6);
assert.equal(hooh.complete, false);
assert.equal(hooh.reward, "shiny");
const caught = model.targets({ ...save, elite: { 250: { t: 6, cx: { caught: 1 } } } }, day).find((row) => row.zone === 250);
assert.equal(caught.complete, true);
assert.equal(caught.nextTier, 6);
```

3. Replace the caught/won loop with explicit assertions:

```js
const caught = model.targets({ ...save, elite: { 250: { t: 5, r: { t: 2 }, cx: { caught: 1 } } } }, day).find((row) => row.zone === 250);
assert.equal(caught.complete, true);
assert.equal(caught.nextTier, 6);
const won = model.targets({ ...save, elite: { 250: { t: 5, r: { t: 2 }, cx: { won: 1 } } } }, day).find((row) => row.zone === 250);
assert.equal(won.complete, false);
assert.equal(won.nextTier, 3);
```

4. Add new tests:

```js
function megaSave(extra = {}) {
  return {
    mons: [{ uid: "team", id: 250, level: 100 }, { uid: "kyogre", id: 382, level: 100 }],
    dex: { 250: {}, 382: {} }, elite: {}, eventTeams: {},
    adv: { badges: ["Forêt", "Maître Kalos"] },
    ...extra,
  };
}

test("legend targets：Mega 周本 8 只全列、轮换、本体与 ✦ 进度", () => {
  const tuesday = Date.parse("2026-12-15T10:00:00+08:00");
  const rows = model.targets(megaSave({
    elite: {
      71501: { r: { t: 5 }, mc: { caught: 1 } },
      71502: { r: { t: 5 }, mc: { caught: 1 }, cx: { caught: 1 } },
    },
  }), tuesday);
  const mega = rows.filter((row) => row.region === "mega");
  assert.deepEqual(mega.map((row) => row.zone), [71501, 73801, 73821, 77191, 71502, 73841, 73811, 73831]);
  const kyogre = mega.find((row) => row.zone === 73821);
  assert.equal(kyogre.region, "mega");
  assert.equal(kyogre.zoneName, "Grotte Origine");
  assert.equal(kyogre.base, 382);
  assert.equal(kyogre.ownsBase, true);
  assert.equal(kyogre.capDone, false);
  assert.equal(kyogre.maxCleared, 0);
  assert.equal(kyogre.nextTier, 7);
  assert.equal(kyogre.chromaStage, 0);
  assert.equal(kyogre.reward, "capture");
  assert.equal(kyogre.complete, false);
  assert.equal(kyogre.rotation.active, true);
  assert.equal(kyogre.open, true);
  assert.equal(kyogre.reason, null);
  const mewtwo = mega.find((row) => row.zone === 71501);
  assert.equal(mewtwo.ownsBase, false);
  assert.equal(mewtwo.rotation.active, false);
  assert.equal(mewtwo.rotation.nextOpenDate, "2027-01-26");
  assert.equal(mewtwo.reason, "missing-base");
  assert.equal(mewtwo.capDone, true);
  assert.equal(mewtwo.maxCleared, 5);
  assert.equal(mewtwo.nextTier, 6);
  assert.equal(mewtwo.chromaStage, 2);
  assert.equal(mewtwo.complete, false);
  assert.equal(mewtwo.reward, "shiny");
  const caught = mega.find((row) => row.zone === 71502);
  assert.equal(caught.capDone, true);
  assert.equal(caught.complete, true);
  assert.equal(caught.nextTier, 6);
  const awaitingElite = model.targets(megaSave({
    elite: { 73821: { r: { t: 0 }, mc: { caught: 1 } } },
  }), tuesday).find((row) => row.zone === 73821);
  assert.equal(awaitingElite.nextTier, 1);
  assert.equal(awaitingElite.reward, "gem");
  assert.deepEqual(awaitingElite.gem, { type: "water", rarity: 4 });
  assert.equal(rows.some((row) => row.region === "kalos" && row.zone === 71501), false);
  assert.deepEqual(model.targets(megaSave({ adv: { badges: ["Forêt"] } }), tuesday).filter((row) => row.region === "mega"), []);
});

test("legend targets：Mega 周本按 Europe/Paris 周二边界轮换", () => {
  const beforeMidnightParis = Date.parse("2026-12-14T23:30:00Z"); // Tue 00:30 Paris
  const afterMidnightParis = Date.parse("2026-12-15T23:30:00Z");  // Wed 00:30 Paris
  const allBases = [150, 380, 381, 382, 383, 384, 719];
  const owned = megaSave({
    mons: allBases.map((id) => ({ uid: `base-${id}`, id, level: 100 })),
    dex: Object.fromEntries(allBases.map((id) => [id, {}])),
  });
  const openRows = model.targets(owned, beforeMidnightParis).filter((row) => row.region === "mega");
  assert.equal(openRows.find((row) => row.zone === 73821).rotation.active, true);
  assert.equal(openRows.find((row) => row.zone === 73821).open, true);
  const closedRows = model.targets(owned, afterMidnightParis).filter((row) => row.region === "mega");
  assert.ok(closedRows.every((row) => row.open === false));
  assert.ok(closedRows.every((row) => row.reason === "not-tuesday"));
  assert.equal(closedRows.find((row) => row.zone === 77191).rotation.nextOpenDate, "2026-12-22");
});

test("legend targets：Mega 宝石奖励与普通区 ✦ 奖励", () => {
  const tuesday = Date.parse("2026-12-15T10:00:00+08:00");
  const rows = model.targets(megaSave({
    elite: { 71501: { r: { t: 4 }, mc: { caught: 1 } }, 250: { r: { t: 5 } } },
  }), tuesday);
  const mewtwo = rows.find((row) => row.zone === 71501);
  assert.deepEqual(mewtwo.gem, { type: "fighting", rarity: 4 });
  assert.equal(mewtwo.reward, "gem");
  const hooh = rows.find((row) => row.zone === 250);
  assert.equal(hooh.nextTier, 6);
  assert.equal(hooh.gem, null);
  assert.equal(hooh.reward, "shiny");
});

test("legend matchesRegion：all 与 mega 互斥", () => {
  assert.equal(model.matchesRegion({ region: "johto" }, "all"), true);
  assert.equal(model.matchesRegion({ region: "mega" }, "all"), false);
  assert.equal(model.matchesRegion({ region: "mega" }, "mega"), true);
  assert.equal(model.matchesRegion({ region: "johto" }, "mega"), false);
  assert.equal(model.matchesRegion({ region: "johto" }, "johto"), true);
});

test("legend candidates：Mega 目标和第 6/7 档使用有效战斗阶与队伍限制", () => {
  const mons = [
    { uid: "a", id: 71501, level: 100, rank: 5 },
    { uid: "b", id: 70061, level: 100, rank: 5 },
    { uid: "c", id: 382, level: 100, rank: 5 },
    { uid: "d", id: 6, level: 100, rank: 5 },
  ];
  const megaTeams = model.candidates({ mons }, 71501, 1, 1);
  assert.ok(megaTeams.length > 0);
  assert.ok(megaTeams[0].team.filter((mon) => [71501, 70061].includes(mon.id)).length <= 1);
  const captureTeams = model.candidates({ mons }, 71501, 7, 1);
  assert.ok(captureTeams.length > 0);
  assert.ok(captureTeams[0].team.filter((mon) => [71501, 70061].includes(mon.id)).length <= 1);
  const chromaTeams = model.candidates({ mons }, 250, 6, 1);
  assert.ok(chromaTeams.length > 0);
  assert.ok(chromaTeams[0].team.filter((mon) => [71501, 70061].includes(mon.id)).length <= 1);
});
```

5. Add Mega fill tests to `tests/legend-fill.test.js`:

```js
function makeMegaFillSave(extra = {}) {
  return {
    mons: [{ uid: "team", id: 250, level: 100 }, { uid: "kyogre", id: 382, level: 100 }],
    dex: { 250: {}, 382: {} }, elite: {}, eventTeams: {},
    adv: { badges: ["Forêt", "Maître Kalos"] },
    ...extra,
  };
}

test("legend fill：Mega 周本需周二、当前 Boss、本体和下一阶", (context) => {
  const tuesday = Date.parse("2026-12-15T10:00:00+08:00");
  const wednesday = Date.parse("2026-12-16T10:00:00+08:00");
  let now = tuesday;
  context.mock.method(Date, "now", () => now);
  const save = makeMegaFillSave({ elite: { 73821: { r: { t: 0 } } } });
  assert.match(model.legendFillBlock(save, 73821, 1, ["team"]), /下一阶/);
  assert.equal(model.legendFillBlock(save, 73821, 7, ["team"]), null);
  const captured = {
    ...save, elite: { 73821: { r: { t: 0 }, mc: { caught: 1 } } },
  };
  assert.equal(model.legendFillBlock(captured, 73821, 1, ["team"]), null);
  assert.match(model.legendFillBlock(captured, 73821, 7, ["team"]), /下一阶/);
  const cleared = {
    ...save, elite: { 73821: { r: { t: 5 }, mc: { caught: 1 } } },
  };
  assert.equal(model.legendFillBlock(cleared, 73821, 6, ["team"]), null);
  const caught = {
    ...save, elite: { 73821: { r: { t: 5 }, mc: { caught: 1 }, cx: { caught: 1 } } },
  };
  assert.match(model.legendFillBlock(caught, 73821, 6, ["team"]), /下一阶/);
  now = wednesday;
  assert.match(model.legendFillBlock(save, 73821, 7, ["team"]), /周二/);
  now = tuesday;
  const noBase = { ...save, mons: [{ uid: "team", id: 250, level: 100 }] };
  assert.match(model.legendFillBlock(noBase, 73821, 7, ["team"]), /拥有/);
  const wrongBoss = { ...save, mons: [...save.mons, { uid: "mewtwo", id: 150, level: 100 }] };
  assert.match(model.legendFillBlock(wrongBoss, 71501, 7, ["team"]), /本周/);
});
```

- [ ] **Step 2: Run the model and fill tests to verify failure**

Run: `TZ=Asia/Shanghai node --test tests/legend-model.test.js tests/legend-fill.test.js`
Expected: FAIL on the new fields/Go Mega targets/reason helpers.

- [ ] **Step 3: Implement `legend-model.js`**

1. Add top-level `function matchesRegion(target, region)` with the exact behavior above; include it in the `create` return and module return `{ create, legendFillBlock, matchesRegion }`.
2. In `create`, destructure `MEGA_ZONES = []` and `MEGA_RAID`; build `megaById = new Map(MEGA_ZONES.map((zone) => [zone.id, zone]))`; include `MEGA_ZONES` in the `zones` map so `eligible`, `currentTeam`, `zoneAllowed`, `gemOf`, and `scoreCandidates` resolve Mega IDs.
3. Add Paris-rotation helpers using `MEGA_RAID.TIME_ZONE`/`WEEKDAY`/`ANCHOR`/`BOSSES`:
   - `parisDate(ms)` via `Intl.DateTimeFormat("en-CA", { timeZone, year, month, day })`;
   - `parisDay(ms)` from `Date.parse(parisDate(ms) + "T12:00:00Z").getUTCDay()`;
   - `weekKey(ms)` = most recent Tuesday `YYYY-MM-DD` in Paris;
   - `parisMidnightFor(dateString)` binary-search the first ms whose `parisDate` equals `dateString`;
   - `bossForDate(dateString)` = `BOSSES[((Math.round((Date.parse(dateString) - Date.parse(ANCHOR)) / WEEK_MS) % length) + length) % length]`;
   - `nextOpenFor(zoneId, asOf)`: start from the first Tuesday strictly after `asOf` in Paris, step 0..7 weeks until `bossForDate(candidate) === zoneId`; return `{ nextOpenDate: candidate, nextOpenAt: parisMidnightFor(candidate) }`.
4. In `targets` regular loop, add `chromaOn = Boolean(ELITE.CHROMA_CONFIG?.ON)` and `cx = save.elite?.[zone.id]?.cx`:
   - `chromaStage = chromaOn ? (cx?.caught ? 3 : cx?.won ? 2 : maxCleared >= 5 ? 1 : 0) : 0`;
   - `complete = Boolean(cx?.caught) || (!chromaOn && maxCleared >= MAX_TIER)`;
   - `finalTier = chromaOn ? 6 : MAX_TIER`;
   - `nextTier = complete ? finalTier : Math.min(maxCleared + 1, finalTier)`;
   - `reward = ELITE.REWARDS[nextTier] ?? (nextTier === 6 ? "shiny" : null)`;
   - keep `gem` calculation using `ELITE.REWARDS[nextTier] === "gem"` (tier 6 gives `null`).
5. Add Mega target generation when `MEGA_RAID?.ON && megaById.size && regionDone(save, "kalos")` (or `save.megaRaid?.ignoreLock`), iterating `MEGA_RAID.BOSSES` in order. Compute `record = save.elite?.[zone.id]`, `maxCleared`, `cx`, `capDone = Boolean(record?.mc?.caught || record?.got?.[1] === "capture")`, `complete = capDone && maxCleared >= 5 && Boolean(cx?.caught)`, `nextTier = !capDone ? 7 : complete ? 6 : Math.min(maxCleared + 1, 6)`, `chromaStage = cx?.caught ? 3 : maxCleared >= 5 ? 2 : 0`, `reward = !capDone ? "capture" : nextTier === 6 ? "shiny" : MEGA_RAID.REWARDS[nextTier] ?? null`, `gem = reward === "gem" ? gemFor(boss, nextTier, 4) : null`, `ownsBase = ownedIds(save).has(zone.base)`, rotation fields, and `open`/`reason` with this precedence: `complete ? "done"`; `!ownsBase ? "missing-base"`; `!isOpenDay ? "not-tuesday"`; `activeBoss !== zone.id ? "not-this-week"`; else `null`.
6. Apply `ELITE.CHROMA` in `scoreCandidates` for tier 6 using `effectiveTier = Math.min(tier, 5)`; use `effectiveTier = 1` for Mega tier 7; allow tier 6 in `candidates` when `entry.mega || chromaOn` and tier 7 when `entry.mega`; use `effectiveTier` for enemy rank/context and `ELITE.CHROMA[boss] ?? ELITE.CHROMA[zone.id] ?? [1,1]` for HP/power.
7. Update `legendFillBlock`: keep `complete || tier !== target.nextTier` → `只能填入当前下一阶`; for Mega, `!capDone` therefore only allows `tier === 7`, and after capture allows I–V/✦; when Mega `!target.open`, return the reason strings; keep existing team checks last.

- [ ] **Step 4: Run targeted tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-model.test.js tests/legend-fill.test.js`
Expected: PASS.

---

### Task 3: 模拟器支持第 6 档与 Mega 周本沙箱

**Files:**
- Modify: `underground-predictor/legend-sim.mjs`
- Modify: `tests/legend-sim.test.js`
- Modify: `tests/legend-batch.test.js`

**Interfaces:**
- `simulateLegendBatch(engine, request, onProgress)` / `simulateLegend(engine, request, onProgress)` accept `tier: 6` when `entry.entry.mega || CONFIG.ELITE.CHROMA?.ON`; accept `tier: 7` only for Mega zones.
- For Mega zones, `prepareZone`/`fight` bypass only `MegaRaid.open`, `MegaRaid.isBoss`, and (when present in v0.6.247) `MegaRaid.gone` while entering and stepping; original functions are restored in `finally`.
- Mega `prepareZone` sets `capDone` according to the requested step: tier 7 clears `mc`/legacy capture and sets `r.t = 0`; tiers 1–6 set `mc = { caught: 1 }` and rewind elite progress; tier 6 also deletes sandbox `cx`.
- Ordinary tier 6 sets `record.t/r.t = 5`, deletes sandbox `cx`, and runs the chroma path.
- `clientTeams` uses effective `elite` `tier === 7 ? 1 : Math.min(zone.tier, 5)` for the boss object.

- [ ] **Step 1: Write failing simulator tests**

Append to `tests/legend-sim.test.js`:

```js
test("第 6 档进入客户端异色战并对普通区域应用 ELITE_CHROMA", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const capture = async (tier) => {
    const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
    request.tier = tier;
    request.seeds = 1;
    request.save.elite = { 250: { r: { t: 5 } } };
    const engine = loadEngine(source, request);
    const { Adventure, Game } = engine.game;
    const step = Adventure.step;
    let observed = null;
    Adventure.step = () => {
      const events = step();
      if (events.some((event) => event.type === "battleStart")) {
        const enemy = Game.S.adv.battle.enemies[0];
        observed = {
          zone: structuredClone(Game.S.adv.zone),
          enemyHp: enemy.hp,
          enemyShiny: enemy.shiny,
        };
      }
      return events;
    };
    const { results: [row] } = await simulateLegend(engine, request);
    assert.equal(row.runs.length, 1);
    return observed;
  };
  const five = await capture(5);
  const six = await capture(6);
  assert.equal(six.zone.elite, 5);
  assert.equal(six.zone.chroma, 1);
  assert.equal(six.enemyShiny, true);
  assert.notEqual(six.enemyHp, five.enemyHp);
});

test("Mega 周本非周二/非当前 Boss/未拥有本体仍进入真实战斗并恢复门槛", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(71501, [464, 369, 526, 248, 409, 377]);
  request.asOf = Date.parse("2026-12-16T12:00:00+08:00");
  request.seeds = 1;
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  const { Adventure, Game, MegaRaid } = engine.game;
  const originalOpen = MegaRaid.open;
  const originalIsBoss = MegaRaid.isBoss;
  const originalGone = MegaRaid.gone;
  const snapshot = JSON.stringify([request, Game.S]);
  const step = Adventure.step;
  const seen = [];
  Adventure.step = () => {
    const events = step();
    if (events.some((event) => event.type === "battleStart")) {
      seen.push({
        zone: structuredClone(Game.S.adv.zone),
        enemy: {
          id: Game.S.adv.battle.enemies[0].id,
          level: Game.S.adv.battle.enemies[0].level,
          shiny: Game.S.adv.battle.enemies[0].shiny,
        },
      });
    }
    return events;
  };
  const capture = await simulateLegend(engine, { ...request, tier: 7 });
  const chroma = await simulateLegend(engine, { ...request, tier: 6 });
  assert.equal(seen.length, 2);
  assert.equal(seen[0].zone.id, 71501);
  assert.equal(seen[0].zone.mcap, true);
  assert.equal(seen[0].zone.elite, 1);
  assert.equal(seen[0].enemy.id, 71501);
  assert.equal(seen[0].enemy.level, 100);
  assert.equal(seen[0].enemy.shiny, false);
  assert.equal(seen[1].zone.chroma, 2);
  assert.equal(seen[1].zone.elite, 5);
  assert.equal(seen[1].enemy.shiny, true);
  assert.equal(MegaRaid.open, originalOpen);
  assert.equal(MegaRaid.isBoss, originalIsBoss);
  assert.equal(MegaRaid.gone, originalGone);
  assert.equal(JSON.stringify([request, Game.S]), snapshot);
  assert.equal(capture.results[0].runs.length, 1);
  assert.equal(chroma.results[0].runs.length, 1);
});

test("非法阶数与关闭异色配置时拒绝第 6/7 档", options, async () => {
  const { simulateLegend } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeRequest(250, [464, 369, 526, 248, 409, 377]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  engine.game.Game.sandbox = () => assert.fail("invalid tier reached the sandbox");
  await assert.rejects(simulateLegend(engine, { ...request, tier: 8 }), /tier/);
  await assert.rejects(simulateLegend(engine, { ...request, tier: 7 }), /tier/);
  engine.game.CONFIG.ELITE.CHROMA.ON = false;
  await assert.rejects(simulateLegend(engine, { ...request, tier: 6 }), /tier/);
});
```

Also replace the existing test `"第 VI 阶异色战及更高阶数在修改沙箱进度前被拒绝"` (it must no longer expect tier 6 to be rejected when chroma is on).

- [ ] **Step 2: Run the simulator tests to verify failure**

Run: `TZ=Asia/Shanghai node --test tests/legend-sim.test.js tests/legend-batch.test.js`
Expected: FAIL on tier 6/Mega support and recovery assertions.

- [ ] **Step 3: Implement `underground-predictor/legend-sim.mjs`**

1. `validateLegendZone`: allow `1..5`; allow `6` only when `entry.mega || CONFIG.ELITE.CHROMA?.ON`; allow `7` only when `entry.mega`; error message must still match `/tier/` and mention the accepted range.
2. `prepareZone`:
   - Ordinary tier 1–5: `record.t = tier - 1`; ordinary tier 6: `record.t = 5`, `record.r.t = 5` if present, delete `record.cx`.
   - Mega tier 7: `record.t = 0`, `record.r.t = 0` if present, delete `record.cx`, `record.mc`, and `record.got[1]` when it equals `"capture"`; this makes `capDone = false` and `eliteBest = 0`.
   - Mega tier 1–5: set `record.mc = { caught: 1 }`, `record.t = tier - 1`, `record.r.t = record.t` if present.
   - Mega tier 6: set `record.mc = { caught: 1 }`, `record.t = 5`, `record.r.t = 5` if present, delete `record.cx`.
   - For Mega zones set `save.megaRaid ??= {}; save.megaRaid.ignoreLock = true` and add the base species to `save.mons` if not owned.
3. Add a small `withMegaGate(game, entry, fn)` helper: if `!entry.mega` call `fn()`; otherwise require `game.MegaRaid`, save `open`/`isBoss`/`gone` (when present), set `open` and `isBoss` to `() => true` and `gone` to `() => false`, run `fn()`, and restore in `finally`. Wrap `enterZone` and the step loop in `fight`. `capDone` is controlled by the sandbox save mutations above, not by patching `MegaRaid`.
4. In `simulateLegendBatch`, compute `effectiveTier = zone.tier === 7 ? 1 : Math.min(zone.tier, 5)` for the `boss` passed to `clientTeams`; keep `entry.opponent` using the requested tier; ensure `validateLegendZone` receives the entry with `.mega`.
5. Do not change `STEP_LIMIT`, seed derivation, HP accounting, or `/share` result shape.

- [ ] **Step 4: Run targeted tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-sim.test.js tests/legend-batch.test.js`
Expected: PASS (skips allowed when `dev/local` is absent).

---

### Task 4: 地区设置、互斥过滤与后台校验

**Files:**
- Modify: `legend-controller.js`
- Modify: `background.js`
- Modify: `content.js`（仅 `renderRecommend`、`computeLegendScan`、`teamScopeLabel`、controller 依赖）
- Modify: `tests/legend-controller.test.js`
- Modify: `tests/background.test.js`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- `legend-controller.create({ ..., matchesRegion })`：默认 `matchesRegion(target, region)` 与 `legend-model.matchesRegion` 同义；`REGIONS` 增加 `"mega"`。
- `legend-controller.snapshot().targets` 返回按当前 `settings.region` 过滤后的目标；`scanTiers` 使用同一过滤。
- `background.js` 的 `LEGEND_REGIONS` 接受 `"mega"`。
- `content.js` 的 `legendController` 创建时传入 `matchesRegion: legendModel.matchesRegion`；`computeLegendScan` 用 `legendModel.matchesRegion` 过滤扫描目标。

- [ ] **Step 1: Write failing controller/background tests**

Add to `tests/legend-controller.test.js`:

```js
test("legend-controller：Mega 周本地区与全部地区互斥", async () => {
  const controller = makeController({
    targets: () => [
      { zone: 250, name: "凤王", region: "johto", nextTier: 2 },
      { zone: 71501, name: "超级超梦X", region: "mega", nextTier: 1 },
    ],
  });
  controller.updateSave(firstSave);
  assert.deepEqual(controller.snapshot().targets.map((row) => row.zone), [250]);
  controller.setRegion("mega");
  assert.equal(controller.snapshot().settings.region, "mega");
  assert.deepEqual(controller.snapshot().targets.map((row) => row.zone), [71501]);
  assert.equal(controller.setRegion("bad").settings.region, "mega");
  controller.setRegion("all");
  assert.deepEqual(controller.snapshot().targets.map((row) => row.zone), [250]);
});

test("legend-controller：切换到 Mega 周本后扫描使用 mega 设置并保留结果", async () => {
  const seen = [];
  const controller = makeController({
    targets: () => [{ zone: 71501, region: "mega", nextTier: 1 }],
    computeScan: async (_save, settings) => {
      seen.push(settings.region);
      return { 71501: { tier: 1, teams: [] } };
    },
  });
  controller.updateSave(firstSave);
  controller.setRegion("mega");
  const result = await controller.scan();
  assert.deepEqual(seen, ["mega"]);
  assert.equal(result.results[71501].tier, 1);
});
```

Add to `tests/background.test.js` in `"background：传说地区和排序只接受已知设置值"`:

```js
assert.deepEqual(await manager.handleMessage({ type: "legend:setting", field: "region", value: "mega" }, sender), { ok: true });
assert.equal(persisted.legendSettings.region, "mega");
```

Update `tests/wiring.test.js`:

1. In `legendScanContext(overrides)`, merge a default `matchesRegion` into `legendModel` so existing scan tests keep their synthetic mocks:

```js
const legendModel = {
  matchesRegion: (target, region) => !region || region === "all"
    ? target?.region !== "mega" : target?.region === region,
  ...(overrides.legendModel || {}),
};
```

Pass `legendModel` after `...overrides`. Add the same `matchesRegion` field to the two manual `legendModel` mocks used by the scan tests around `computeLegendScan`.

2. Add a wiring test:

```js
test("wiring：传说扫描的 Mega 周本与其他地区互斥", async () => {
  const requests = [];
  const context = legendScanContext({
    legendModel: {
      targets: () => [
        { zone: 250, nextTier: 2, boss: 250, region: "johto" },
        { zone: 71501, nextTier: 1, boss: 71501, region: "mega" },
      ],
    },
    sendBgMessage: async (message) => {
      requests.push(message);
      const results = Object.fromEntries(message.request.zones.map(({ zone }) => [zone, []]));
      return { ok: true, result: { results } };
    },
  });
  for (const region of ["all", "mega"]) {
    await context.computeLegendScan({}, { seeds: 10, candidates: 1, region }, () => {},
      { asOf: 1, signal: new AbortController().signal });
  }
  assert.deepEqual(requests.map(({ request }) => request.zones.map(({ zone }) => zone)), [[250], [71501]]);
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `TZ=Asia/Shanghai node --test tests/legend-controller.test.js tests/background.test.js`
Expected: FAIL because `"mega"` is rejected and targets are not filtered.

- [ ] **Step 3: Implement controller/background/content filtering**

1. `legend-controller.js`: add `"mega"` to `REGIONS`; add optional `matchesRegion` dependency; in `snapshot()` compute `const targets = targetRows.filter(row => matchesRegion(row, settings.region));` and use `targets` for the returned `targets` and `scanTiers` (instead of `settings.region === "all" || ...`).
2. `background.js`: add `"mega"` to `LEGEND_REGIONS`.
3. `content.js`:
   - pass `matchesRegion: legendModel.matchesRegion` when creating `legendController`;
   - in `computeLegendScan` filter with `legendModel.matchesRegion(target, settings.region)` (keep `target.boss != null && !target.complete`);
   - in `renderRecommend` for legend set `targets: snapshot.targets` (already filtered) and `regionNames: { ...dexRegions, mega: "Mega 周本" }`;
   - in `teamScopeLabel` return `"Mega 周本"` for `region === "mega"`.

- [ ] **Step 4: Run tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-controller.test.js tests/background.test.js tests/legend-focus.test.js`
Expected: PASS.

---

### Task 5: 界面：Mega 周本行、轮换状态与捕获/✦ 阶

**Files:**
- Modify: `components.js`
- Modify: `tests/legend-components.test.js`

**Interfaces:**
- `legendPanel(model)` 的地区选择增加 `["mega", "Mega 周本"]`（放在「全部地区」之后）。
- 阶标签：1–5 仍为 `I..V`，6 为 `✦`，7 为 `捕获`；`legendPanel` 内新增 rank 文本 helper，不改 `leaguePanel` 的 I–V 逻辑。
- `registeredMapButton(kind, label = "前往地图")`；Mega 行使用 `"前往团体战"`。
- Mega 行同时显示进度状态、缺本体提示和轮换徽标：进度状态 `待捕获`（`!capDone`）/ `已捕获 ✦` / `✦ 待捕获`；缺本体显示 `需拥有<本体>`；轮换显示 `今日开放` 或 `下次开放 MM-DD`。普通行保留原状态徽标并支持 `下一阶 ✦`/`✦ 待捕获`（`chromaStage === 2`）/`✦ 异色`。

- [ ] **Step 1: Write failing component tests**

Append to `tests/legend-components.test.js`:

```js
test("legend panel：Mega 周本地区、状态、捕获/✦ 阶与前往团体战", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", settings: { region: "mega", seeds: 10 },
    regionNames: { mega: "Mega 周本" },
    targets: [
      {
        zone: 71501, boss: 71501, name: "超级超梦X", zoneName: "Caverne Azurée",
        region: "mega", base: 150, baseName: "超梦", ownsBase: false,
        capDone: false, maxCleared: 0, nextTier: 7, complete: false, chromaStage: 0,
        reward: "capture", gem: null, rotation: { active: false, nextOpenDate: "2027-01-26" },
        open: false, reason: "missing-base",
      },
      {
        zone: 73821, boss: 73821, name: "原始盖欧卡", zoneName: "Grotte Origine",
        region: "mega", base: 382, baseName: "盖欧卡", ownsBase: true,
        capDone: true, maxCleared: 5, nextTier: 6, complete: false, chromaStage: 2,
        reward: "shiny", gem: null, rotation: { active: true, nextOpenDate: "2027-02-09" },
        open: true, reason: null,
      },
    ],
    results: { 73821: { teams: [{ order: ["team"], team: [{ uid: "team", id: 250, level: 100 }], wins: 9, seeds: 10, worstHp: 0.3 }] } },
  });
  assert.match(html, /value="mega" selected>Mega 周本/);
  assert.match(html, /data-rec-refresh[^>]*>扫描Mega 周本<\/button>/);
  assert.match(html, /超级超梦X[\s\S]*Caverne Azurée[\s\S]*待捕获[\s\S]*捕获[\s\S]*需拥有超梦[\s\S]*下次开放 01-26/);
  assert.match(html, /原始盖欧卡[\s\S]*✦ 待捕获[\s\S]*今日开放/);
  assert.match(html, /data-legend-rank="71501"[^>]*>[\s\S]*<option value="7" selected>捕获<\/option>/);
  assert.match(html, /data-legend-rank="73821"[^>]*>[\s\S]*<option value="6" selected>✦<\/option>/);
  assert.match(html, /data-registered-map="zone:73821"[^>]*>前往团体战/);
  assert.match(html, /data-legend-fill="73821"/);
});

test("legend panel：普通区域第 6 阶显示 ✦ 且不再显示宝石", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", settings: { seeds: 10 },
    targets: [{
      zone: 250, boss: 250, name: "凤王", region: "johto", maxCleared: 5,
      nextTier: 6, complete: false, chromaStage: 1, reward: "shiny", gem: null, open: true,
    }],
  });
  assert.match(html, /✦ 异色/);
  assert.match(html, /<option value="6" selected>✦<\/option>/);
  assert.doesNotMatch(html, /items\/gem-fire\.png/);
});

test("legend panel：选择 Mega 周本但未解锁时给出空状态", () => {
  const html = components.legendPanel({ tab: "legend", status: "idle", settings: { region: "mega" } });
  assert.match(html, /通关卡洛斯联盟后开放/);
});
```

- [ ] **Step 2: Run components tests to verify failure**

Run: `TZ=Asia/Shanghai node --test tests/legend-components.test.js`
Expected: FAIL on missing Mega option/states/✦ option.

- [ ] **Step 3: Implement `components.js`**

1. Add `["mega", "Mega 周本"]` to `regionChoices` in `legendPanel` after `all`.
2. Add helpers `legendRankLabel(tier)` (`6 → "✦"`, `7 → "捕获"`, otherwise `LEGEND_RANKS[tier - 1]`), `legendRewardLabel(gem)` (`rarity === 4 ? "至尊" : ""` prefix), and a status function for Mega rows.
3. Build `tierChoices = Array.from({ length: nextTier }, (_, index) => index + 1)`; option labels: `value === 6 ? "✦" : value === 7 ? "捕获" : \`阶 ${LEGEND_RANKS[value - 1]}\``.
4. Extend row title badges:
   - Mega 行按以下顺序渲染：Boss 名称、`zoneName`、进度状态、宝石图标、非宝石奖励文字（`capture` → `捕获`，`frame` → `边框`）、缺本体提示、轮换徽标。
   - 进度状态：`complete` → `已捕获 ✦`；否则 `!capDone` → `待捕获`；否则 `tier !== nextTier` → `下一阶 ${legendRankLabel(nextTier)}`；否则 `nextTier === 6` → `"✦ 待捕获"`；否则空。
   - 缺本体提示：`!complete && !ownsBase` → `需拥有${baseName}`。
   - 轮换徽标：`complete` 不显示；`rotation?.active` → `今日开放`；否则 `rotation?.nextOpenDate` → `下次开放 ${nextOpenDate.slice(5)}`；否则 `未开放`。
   - Regular: keep existing open/reason badges; if `!complete && nextTier === 6` show `下一阶 ✦` when `tier !== nextTier`, or `✦ 待捕获` when `chromaStage === 2`, else `✦ 异色`.
5. `registeredMapButton(kind, label = "前往地图")`; Mega rows pass `"前往团体战"`.
6. Empty state: when `settings.region === "mega"` and not busy/error, render `通关卡洛斯联盟后开放`.
7. Keep `leaguePanel` using `LEGEND_RANKS` unchanged.

- [ ] **Step 4: Run components tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-components.test.js`
Expected: PASS.

---

### Task 6: Mega 周本填入与 Raid 首页导航

**Files:**
- Modify: `content.js`
- Modify: `tests/legend-fill.test.js`
- Modify: `tests/wiring.test.js`（如新增导航 helper 需要锁定）

**Interfaces:**
- `isMegaZone(zone) -> boolean`（查 `self.PokecatchBattleData.legendZones.MEGA_ZONES`）。
- `openMegaRaidDetails(zone) -> Promise<Element>`：切到 Raid 页、回到首页、点击 `[data-raid-drawer="mega"]`，等待 `[data-mr-team="<zone>"]`。
- `megaTeamButton(zone, tier) -> Promise<Element>`：等待 `[data-mr-team="<zone>"][data-mr-tier="<tier>"]`。
- `openTeamPicker(kind, beforeRegisteredOpen, tier)` 与 `runTeamFill(kind, result, validate, { tier, ... })`；`fillRegisteredTeam` 传入 `tier`。
- `legendFillDetails`：Mega 标题使用「Mega 周本」，第 6 阶显示 `✦`、第 7 阶显示 `捕获`；`registeredFillSpec` 的 Mega label 为 `"Mega 周本"`。

- [ ] **Step 1: Extend the fill fixture and add failing Mega fill tests**

Extend `nativeFill` in `tests/legend-fill.test.js` to accept `mega = false`, `fixedNow`, and a Raid screen mock:

- `screen` starts at `"adventure"` when `mega` (so the test verifies it navigates to `"raid"`).
- `document.querySelector("#screen-raid.active")` returns `{}` when `screen === "raid"`.
- `[data-raid-drawer="mega"]` exists on the Raid home; clicking it records `"mega banner"` and sets `megaOpen = true`.
- `[data-mr-team="71501"][data-mr-tier="7"]` exists once `megaOpen`（新 Mega 先进入捕获步骤 7）；点击它记录 `"mega team"` 并把 picker 设为 `"zone:71501"`。
- Mega fixture 使用互不重复、非传说的队伍成员 `m1`(id 6)、`m2`(id 9)、`m3`(id 3)，并额外拥有本体 `mewtwo`(id 150)；`legendController.snapshot()` 返回 `targets: [megaTarget]` 和 `resultsByTier: { 71501: { 7: result } }`。
- 选择 `2026-12-01T10:00:00+08:00`（巴黎周二，轮换 Boss 为 `71501`）作为开放日；关闭日用 `2026-12-02T10:00:00+08:00`。

Add tests:

```js
test("legend fill：Mega 周本经 Raid 首页团体战面板打开原生选队器", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-01T10:00:00+08:00"));
  const fixture = nativeFill({
    mega: true, order: ["m1", "m2", "m3"],
  });
  await fixture.fillMega();
  assert.ok(fixture.clicks.includes("raid"));
  assert.ok(fixture.clicks.includes("mega banner"));
  assert.ok(fixture.clicks.includes("mega team"));
  assert.equal(fixture.clicks.includes("map"), false);
  assert.deepEqual(fixture.save.eventTeams["zone:71501"], ["m1", "m2", "m3"]);
  assert.match(fixture.messages.at(-1), /已填入Mega 周本队伍 3 只/);
});

test("legend fill：Mega 周本未满足门槛时不打开任何面板", async (context) => {
  let now = Date.parse("2026-12-01T10:00:00+08:00");
  context.mock.method(Date, "now", () => now);
  const missingBase = nativeFill({
    mega: true, megaBase: false,
  });
  await missingBase.fillMega();
  assert.deepEqual(missingBase.clicks, []);
  assert.match(missingBase.messages.at(-1), /拥有/);

  now = Date.parse("2026-12-02T10:00:00+08:00");
  const closedDay = nativeFill({
    mega: true,
  });
  await closedDay.fillMega();
  assert.deepEqual(closedDay.clicks, []);
  assert.match(closedDay.messages.at(-1), /周二/);
});
```

（fixture 需要为 Mega 保留 `adv: { badges: ["Forêt", "Maître Kalos"] }`、`elite: { 71501: { r: { t: 0 } } }`（未捕获）、上述 4 只宝可梦，并让 `fillMega()` 调用 `context.fillLegendTeam(71501, 7, "0")`。）

- [ ] **Step 2: Run fill tests to verify failure**

Run: `TZ=Asia/Shanghai node --test tests/legend-fill.test.js`
Expected: FAIL because Mega navigation and labels do not exist.

- [ ] **Step 3: Implement navigation and labels in `content.js`**

1. Add `isMegaZone`, `openMegaRaidDetails`, `megaTeamButton` near `zoneTeamButton` (inside the `pickerTeam`…`refreshRecommend` slice).
2. `openMegaRaidDetails`: if `#screen-raid.active` is absent, call `openGameTab("raid")` and wait for it; if `#screen-raid [data-raid-drawer="mega"]` is absent and `#screen-raid .rh-back[data-raid-page="home"]` exists, click it and retry; click the drawer; wait for `[data-mr-team="<zone>"]`; throw a clear Chinese error if any step is missing.
3. `megaTeamButton`: after `openMegaRaidDetails`, wait for `[data-mr-team="<zone>"][data-mr-tier="<tier>"]:not(:disabled):not([hidden], [hidden] *)`; throw `该团体战的选队入口当前不可用` if missing.
4. `zoneTeamButton(zone, tier)`: if `isMegaZone(zone)` return `megaTeamButton(zone, tier)`; otherwise keep the existing map path.
5. `goToRegisteredMap(kind)`: for `zone:` with `isMegaZone` call `openMegaRaidDetails` instead of `openZoneTeamDetails`.
6. `openTeamPicker(kind, beforeRegisteredOpen, tier)`: pass `tier` into `zoneTeamButton`; use `isMega` in error messages (`该团体战的选队入口当前不可用` / `无法确认打开的是该团体战的队伍选择器`).
7. `runTeamFill` options accept `tier`, pass it to `openTeamPicker`; `fillRegisteredTeam` passes `tier` in its `runTeamFill` options.
8. `legendFillDetails`: replace region lookup with `target?.region === "mega" ? "Mega 周本" : (dexRegions[target?.region] || target?.region || "")`; replace rank label with `tier === 6 ? "✦" : tier === 7 ? "捕获" : (["I", "II", "III", "IV", "V"][tier - 1] || tier)`; title for Mega: `Mega 周本 · ${target?.name || "Mega 周本"} · ${tier === 6 ? "✦" : tier === 7 ? "捕获" : `阶 ${rank}`}`.
9. `registeredFillSpec("zone:")`: detect Mega via `isMegaZone(zone)` and return `label: mega ? "Mega 周本" : "区域"`; keep `block` calling `legendModel.legendFillBlock`.

- [ ] **Step 4: Run fill and wiring tests**

Run: `TZ=Asia/Shanghai node --test tests/legend-fill.test.js tests/wiring.test.js`
Expected: PASS.

---

### Task 7: 客户端版本检查、README 与全量验证

**Files:**
- Modify: `manifest.json`
- Modify: `README.md`
- Conditional: `dev/README.md`, `tests/battle-data.test.js`, generated data（仅当 `update-pokecatch-client` 报 `update-available`/`missing-local`）

**Interfaces:**
- 版本：`manifest.json` 与 README 当前版本均为 `0.47.0`。
- README「传说」说明覆盖 Mega 周本独立地区、8 只轮换、Mega 先捕获本体再 I–V/✦、普通区的 ✦ 阶段、Raid 首页团体战填入。

- [ ] **Step 1: Run the client pre-flight check**

Run:

```bash
node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --json
```

- If `status` is `up-to-date`: record local/live hashes and continue.
- Task 1 已完成 v0.6.247 的客户端更新；此处若仍是 `up-to-date`，继续。若发现新的 `update-available`/`missing-local`，按 `.agents/skills/update-pokecatch-client/SKILL.md` 更新输入、重新生成全部文件、更新固定哈希/README，并重跑 Task 1 的提取测试后再继续。Never edit generated data by hand and never commit `dev/local/`.

- [ ] **Step 2: Update README and bump version**

1. Ensure `manifest.json` `"version"` is `"0.47.0"` (Task 1 的客户端更新可能已经完成该升级).
2. Ensure `README.md` 当前版本为 `0.47.0`，并保留客户端更新后的 `v0.6.247` 适配说明。
3. Update the **传说** bullet to state: 普通地区与 Mega 周本互斥；Mega 周本单列 8 只、按周二轮换、可提前模拟；Mega 按当前客户端先捕获本体（步骤 7），再打 I–V，最后是 ✦；普通区支持 I–V + ✦；Mega 周本通过 Raid 首页传说超级团体战面板填入。
4. If the client check updated the pinned build, update the README/`dev/README.md` client version/hash and `tests/battle-data.test.js` pinned hashes per the update skill.

- [ ] **Step 3: Run the full test suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: all tests pass; existing skips allowed.

- [ ] **Step 4: Final diff review**

Run `git status --short` and `git diff --stat`. Confirm no `dev/local/` or save snapshots are staged/tracked. Do not commit unless the user explicitly asks.
