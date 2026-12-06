# 图鉴行动清单天气自读与预测 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让图鉴行动清单自己给出目标章节的当前天气和 24 小时内最早的转天气时间，不再让玩家手动去对应章节看天气。

**Architecture:** 在 `wild-model.js` 增加按章节/时间取天气的纯查询，新建 `dex-weather.js` 合并「当前章节页面实测 + 其它章节模型推算 + 转天气扫描」，再通过 `dex-checklist.js` → `dex-paths.js` → `dex-acquisition.js` 把天气信息接入来源判定与 chip 文案。

**Tech Stack:** 原生 JavaScript、UMD 模块、Chrome MV3 content script、`node:test`。

**Spec:** `docs/superpowers/specs/2026-12-06-dex-weather-forecast-design.md`

## Global Constraints

- 零构建、无新依赖；脚本以 UMD 形式同时支持浏览器全局和 Node `require`。
- 只读：不改存档、不点游戏、不自动跳转或挂机。
- 界面文案用中文；天气未知时保留「请看游戏天气」，不把推算写成确定事实。
- 测试命令统一带 `TZ=Asia/Shanghai`。
- 版本从 `0.8.1` 升到 `0.9.0`。
- 提交信息用仓库现有风格；**不要添加 `Co-Authored-By` trailer**（用户全局规则）。

## Review Focus

- **实测快照来自别的章节**：`live.chapter` 与目标章节不同时不能采用实测，否则会把别处天气当成目标章节。→ Task 2 测试。
- **实测确认无天气**：`valid: true` 且 `key: null` 必须表示「确定没有天气」，不能退回模型。→ Task 2 测试。
- **模型缺章节数据**：`at` / `next` 返回 `undefined`，来源保持未知，不能显示「24 小时内没有」。→ Task 2、Task 3 测试。
- **章节未解锁时仍显示转天气时间**：不能显示「预计…」让人误以为现在可以去。→ Task 3 测试。
- **跨零点转换**：明天凌晨的整点要写「明天HH:00」。→ Task 3 测试。

---

### Task 1: `wild-model` 按章节与时间取天气

**Files:**
- Modify: `wild-model.js:125-185`
- Test: `tests/wild-model.test.js`

**Interfaces:**
- Consumes: 现有 `wild.chapters`、`W.CLIMATES`、`W.TRANSLATE`、`hash`、`phaseIndex`、`chapterClimate`。
- Produces: `model.weather.chapterAt(chapter: number, time: number) -> string | null | undefined`。

- [ ] **Step 1: 写失败测试**

在 `tests/wild-model.test.js` 末尾追加：

```js
test("wild model：按章节和时间取任意天气", () => {
  const model = makeModel(saveFor(0), null);
  const fixedSlot = Math.floor(NOW / 3600000) % 2;
  assert.equal(model.weather.chapterAt(40, NOW), ["storm", "sun"][fixedSlot]);
  assert.equal(model.weather.chapterAt(0, NOW), model.weather.current({ ch: 0, bg: "forest" }));
  assert.equal(model.weather.chapterAt(999, NOW), undefined);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/wild-model.test.js`
Expected: FAIL，`model.weather.chapterAt is not a function`

- [ ] **Step 3: 实现 `weather.chapterAt`**

在 `wild-model.js` 中把 `weatherAtSlot` 里的「掷连续槽 + 按权重选 + 翻译」抽成 `weatherFromClimate(key, climate, slot, night)`，`weatherAtSlot` 改为调用它；再新增：

```js
const chapterWeatherAt = (chapter, time) => {
  const entry = chapters[chapter];
  if (!entry) return undefined;
  const slot = slotOf(time);
  const fixed = entry.weather;
  if (fixed) return Array.isArray(fixed) ? fixed[slot % fixed.length] : fixed;
  const climate = chapterClimate(chapter);
  if (!climate) return null;
  return weatherFromClimate("ch" + chapter, climate, slot, phaseIndex(new Date(time)) === 2);
};
```

把 `chapterAt: chapterWeatherAt` 加进返回的 `WEATHER` 对象。`weatherCurrent`、`hunt` 的现有行为保持不变。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/wild-model.test.js tests/hunt.test.js`
Expected: 全部 PASS

- [ ] **Step 5: 提交**

```bash
git add wild-model.js tests/wild-model.test.js
git commit -m "feat: 天气模型支持按章节和时间查询"
```

---

### Task 2: 新建 `dex-weather.js` 查询层

**Files:**
- Create: `dex-weather.js`
- Create: `tests/dex-weather.test.js`
- Modify: `manifest.json:31`（`wild-model.js` 之后）
- Modify: `dev/harness.html:97`、`dev/dex-harness.html:88`、`dev/roam-harness.html:266`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: Task 1 的 `model.weather.chapterAt(chapter, time)`。
- Produces: `PokecatchDexWeather.create({ model, now, live }) -> { at(chapter), next(chapter, keys) }`
  - `live = { key: string | null | undefined, chapter: number | null, valid: boolean }`
  - `at(chapter) -> { key: string | null, source: "live" | "model" } | undefined`
  - `next(chapter, keys: string[]) -> { at: number, key: string } | null | undefined`

- [ ] **Step 1: 写失败测试**

新建 `tests/dex-weather.test.js`：

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../dex-weather.js");

const HOUR = 3600000;
const NOW = new Date(2026, 11, 6, 10, 30).getTime();

function model(map) {
  return {
    weather: {
      chapterAt(chapter, time) {
        const value = map[chapter];
        if (value === undefined) return undefined;
        return typeof value === "function" ? value(Math.floor(time / HOUR)) : value;
      },
    },
  };
}

test("dex weather：当前章节用实测，其它章节或实测无效时用模型", () => {
  const q = create({ model: model({ 0: "rain", 20: "sun" }), now: NOW, live: { key: "storm", chapter: 0, valid: true } });
  assert.deepEqual(q.at(0), { key: "storm", source: "live" });
  assert.deepEqual(q.at(20), { key: "sun", source: "model" });

  const invalid = create({ model: model({ 0: "rain" }), now: NOW, live: { key: undefined, chapter: 0, valid: false } });
  assert.deepEqual(invalid.at(0), { key: "rain", source: "model" });
});

test("dex weather：实测确认无天气时不退回模型", () => {
  const q = create({ model: model({ 0: "rain" }), now: NOW, live: { key: null, chapter: 0, valid: true } });
  assert.deepEqual(q.at(0), { key: null, source: "live" });
});

test("dex weather：找 24 小时内最早的匹配整点", () => {
  const start = Math.floor(NOW / HOUR) + 1;
  const q = create({ model: model({ 0: (slot) => (slot === start + 2 ? "rain" : "sun") }), now: NOW, live: null });
  assert.deepEqual(q.next(0, ["rain"]), { at: (start + 2) * HOUR, key: "rain" });
  assert.equal(q.next(0, ["storm"]), null);
});

test("dex weather：模型缺章节数据时仍是未知", () => {
  const q = create({ model: model({}), now: NOW, live: null });
  assert.equal(q.at(0), undefined);
  assert.equal(q.next(0, ["rain"]), undefined);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-weather.test.js`
Expected: FAIL，`Cannot find module '../dex-weather.js'`

- [ ] **Step 3: 实现 `dex-weather.js`**

UMD 包装，导出 `create`。`HOUR = 3600000`、`HORIZON_SLOTS = 24`。`create({ model, now = Date.now(), live = null } = {})`：

- `modelAt(chapter, time)`：`try` 调用 `model.weather.chapterAt`，任何异常返回 `undefined`。
- `at(chapter)`：若 `live && live.valid && chapter === live.chapter`，返回 `{ key: live.key == null ? null : live.key, source: "live" }`；否则 `modelAt(chapter, now)` 为 `undefined` 时返回 `undefined`，不然返回 `{ key, source: "model" }`。按 chapter 缓存。
- `next(chapter, keys)`：
  - 过滤 `keys` 为数组，空则返回 `null`。
  - 从 `Math.floor(now / HOUR) + 1` 开始扫 24 个整点。
  - 任一槽 `modelAt` 为 `undefined` 时立即返回 `undefined`（模型不可用）。
  - 遇到 `keys.includes(key)` 返回 `{ at: slot * HOUR, key }`；扫完没有返回 `null`。
  - 按 `chapter + "|" + keys.slice().sort().join(",")` 缓存。

- [ ] **Step 4: 加进 manifest 和 dev harness**

`manifest.json` 的 `content_scripts[0].js` 中，把 `"dex-weather.js"` 放在 `"wild-model.js"` 之后、`"hunt.js"` 之前。三个 harness 在 `wild-model.js` 之后加 `<script src="../dex-weather.js"></script>`。

- [ ] **Step 5: 写接线测试**

在 `tests/wiring.test.js` 追加：

```js
test("wiring：dex-weather.js 在 wild-model 之后、content 之前", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-weather.js") > scripts.indexOf("wild-model.js"));
  assert.ok(scripts.indexOf("dex-weather.js") < scripts.indexOf("content.js"));
  const harness = fs.readFileSync(path.join(root, "dev", "harness.html"), "utf8");
  assert.ok(harness.indexOf('src="../dex-weather.js"') > harness.indexOf('src="../wild-model.js"'));
});
```

- [ ] **Step 6: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-weather.test.js tests/wiring.test.js`
Expected: 全部 PASS

- [ ] **Step 7: 提交**

```bash
git add dex-weather.js tests/dex-weather.test.js manifest.json dev/harness.html dev/dex-harness.html dev/roam-harness.html tests/wiring.test.js
git commit -m "feat: 新增图鉴天气查询层"
```

---

### Task 3: `dex-acquisition` 接入天气查询与转天气文案

**Files:**
- Modify: `dex-acquisition.js:47`、`107-114`、`140-165`、`203-255`、`257`
- Test: `tests/dex-acquisition.test.js`

**Interfaces:**
- Consumes: `weatherQuery = { at(chapter), next(chapter, keys) }`（Task 2）。
- Produces:
  - `missing(save, region, now, weatherQuery?)`
  - `sourcesFor(id, save, now, weatherQuery?)`
  - 来源 chip 文案：`现在：雨天` / `推算：晴天 · 预计14:00转雨天` / `需要雨天 · 现在：晴天` / `现在：晴天 · 24小时内无雨天` / 未知时保留 `请看游戏天气`。

- [ ] **Step 1: 写失败测试**

在 `tests/dex-acquisition.test.js` 把 `dex` 辅助函数改成接受第四个参数：

```js
const dex = (save, region = "kanto", now = DAY, weather) =>
  acquisition.missing(save, region, now, weather);
```

追加：

```js
const weatherQuery = (key, source, next) => ({
  at: () => ({ key, source }),
  next: () => next,
});

test("天气查询：实测匹配、转天气时间与未知回退", () => {
  const save = { dex: {}, adv: { chapter: 1, unlocked: 1 } };
  const rainy = at(dex(save, "kanto", DAY, weatherQuery("rain", "live", undefined)), 7, "1号道路");
  assert.equal(rainy.status, "ready");
  assert.match(rainy.detail, /现在：雨天/);

  const changeAt = new Date(2026, 11, 1, 14, 0).getTime();
  const wrong = at(dex(save, "kanto", DAY, weatherQuery("sun", "model", { at: changeAt, key: "rain" })), 7, "1号道路");
  assert.equal(wrong.status, "blocked");
  assert.match(wrong.detail, /推算：晴天 · 预计14:00转雨天/);

  const none = at(dex(save, "kanto", DAY, weatherQuery("sun", "live", null)), 7, "1号道路");
  assert.match(none.detail, /现在：晴天 · 24小时内无雨天/);

  const unknown = at(dex(save, "kanto", DAY, { at: () => undefined, next: () => undefined }), 7, "1号道路");
  assert.equal(unknown.status, "conditional");
  assert.match(unknown.detail, /请看游戏天气/);
});

test("天气查询：未解锁章节不显示转天气时间，跨天与多天气文案正确", () => {
  const changeAt = new Date(2026, 11, 1, 14, 0).getTime();
  const locked = at(
    dex({ dex: {}, adv: { chapter: 0, unlocked: 0 } }, "kanto", DAY,
      weatherQuery("sun", "model", { at: changeAt, key: "rain" })),
    60, "5号道路",
  );
  assert.match(locked.detail, /推进/);
  assert.match(locked.detail, /需要雨天/);
  assert.doesNotMatch(locked.detail, /预计/);

  const tomorrow = new Date(2026, 11, 2, 3, 0).getTime();
  const overnight = at(dex({ dex: {}, adv: { chapter: 1, unlocked: 1 } }, "kanto", DAY,
    weatherQuery("sun", "model", { at: tomorrow, key: "rain" })), 7, "1号道路");
  assert.match(overnight.detail, /明天03:00转雨天/);

  const multi = at(dex({ dex: {}, adv: { chapter: 6, unlocked: 6 } }, "kanto", DAY,
    weatherQuery("sun", "model", { at: changeAt, key: "storm" })), 54, "6号道路");
  assert.match(multi.detail, /预计14:00转雨天或雷雨/);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js`
Expected: FAIL，新文案断言不匹配

- [ ] **Step 3: 实现天气解析与文案**

在 `dex-acquisition.js` 中：

1. 模块作用域新增：

```js
function formatChangeTime(at, now) {
  const date = new Date(at);
  const base = new Date(now);
  const sameDay = date.getFullYear() === base.getFullYear()
    && date.getMonth() === base.getMonth()
    && date.getDate() === base.getDate();
  return `${sameDay ? "" : "明天"}${String(date.getHours()).padStart(2, "0")}:00`;
}

function weatherNowText(info) {
  const prefix = info.source === "live" ? "现在" : info.source === "model" ? "推算" : "当前";
  const name = info.key ? (CONDITIONS[info.key] || info.key) : "无天气";
  return `${prefix}：${name}`;
}

function weatherWaitText(keys, info, next, now) {
  const need = labelFor(keys);
  const nowText = weatherNowText(info);
  if (next === undefined) return `需要${need} · ${nowText}`;
  if (!next) return `${nowText} · 24小时内无${need}`;
  return `${nowText} · 预计${formatChangeTime(next.at, now)}转${need}`;
}
```

2. `create(pokemon)` 内部新增：

```js
function weatherOf(chapterIndex, query, now) {
  if (query && typeof query.at === "function") {
    try {
      return query.at(chapterIndex);
    } catch (error) {
      return undefined;
    }
  }
  const key = localWeather(data.chapters[chapterIndex], now);
  return key === undefined ? undefined : { key, source: "fixed" };
}
```

3. `sourceStatus(route, save, now, weatherQuery)`：把 `const weather = localWeather(...)` 改成 `const current = weatherOf(route.chapter, weatherQuery, now);`。

4. 在 `route.phase` 之后、`route.skies` 之前加：

```js
const canForecast = reasons.length === 0;
const forecast = (keys) => (canForecast && weatherQuery && typeof weatherQuery.next === "function"
  ? weatherQuery.next(route.chapter, keys)
  : undefined);
```

5. `route.skies` 分支改为：`current` 为空时保持未知提示；匹配时 `note("weather", weatherNowText(current), "active")`；不匹配时 `need("weather", weatherWaitText(route.skies, current, forecast(route.skies), now), "waiting")`。

6. `wildConditions(table, gifts, phase, season, current, forecast)`：
   - 用 `current` 代替原 `weather` 参数。
   - 可遇见且只有天气时，message 用 `weatherNowText(current)`；其它 `only` 保持 `${labelFor(only)}可遇见`。
   - 当前天气未知时保持 `需要…，请看游戏天气`。
   - 当前天气不匹配时：
     ```js
     const unmetWeather = weatherKeys.filter((key) => !current || key !== current.key);
     if (unmetWeather.length && current) {
       const text = weatherWaitText(unmetWeather, current, forecast(unmetWeather), now);
       return { status: "blocked", message: allowedPhases.length ? `需要${labelFor(allowedPhases)} · ${text}` : text };
     }
     ```
   - 其余走原 `needed` 分支。

7. `sourcesFor` 与 `missing` 增加可选第四/第五参数并透传：

```js
function sourcesFor(id, save, now, weatherQuery) {
  return (byId.get(id) || []).map((route) => sourceStatus(route, save, now, weatherQuery));
}
function missing(save, region, now = Date.now(), weatherQuery) {
  // ...
  const candidates = sourcesFor(id, save, now, weatherQuery);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-acquisition.test.js`
Expected: 全部 PASS（含原有「夜间限定和天气限定按实际条件标记」）

- [ ] **Step 5: 提交**

```bash
git add dex-acquisition.js tests/dex-acquisition.test.js
git commit -m "feat: 图鉴来源按实测或推算天气判定"
```

---

### Task 4: 把天气查询透传到 `dex-paths` 与 `dex-checklist`

**Files:**
- Modify: `dex-paths.js:561-565`
- Modify: `dex-checklist.js:565-575`、`600-635`
- Test: `tests/dex-checklist.test.js`

**Interfaces:**
- Consumes: Task 3 的 `acquisition.missing(..., weatherQuery)` 与 `acquisition.sourcesFor(..., weatherQuery)`。
- Produces: `dexModel.build(save, now, regionKey, { weather: live, weatherQuery })`，其中 `ctx.weatherQuery` 供 `dex-paths.prepare` 使用。

- [ ] **Step 1: 写失败测试**

在 `tests/dex-checklist.test.js` 追加：

```js
test("build：天气查询传给来源与路径", () => {
  const query = { at() {}, next() {} };
  let sourceWeather = null;
  let pathWeather = null;
  const fakePaths = {
    prepare: (id, ctx) => {
      pathWeather = ctx.weatherQuery;
      return null;
    },
    allocate: () => new Set(),
    finalize: () => ({ status: "unknown", group: "unknown", next: null, paths: [], forms: [] }),
  };
  const checklist = make({
    planner: { analyze: () => emptyPlan() },
    acquisition: {
      missing: (save, region, now, weather) => {
        sourceWeather = weather;
        return [{ id: 1, name: "妙蛙种子", sources: [] }];
      },
    },
    paths: fakePaths,
  });
  checklist.build(makeSave(), NOW, "kanto", { weatherQuery: query });
  assert.equal(sourceWeather, query);
  assert.equal(pathWeather, query);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/dex-checklist.test.js`
Expected: FAIL，`sourceWeather` / `pathWeather` 为 `null`

- [ ] **Step 3: 透传查询**

`dex-checklist.js`：

- `quest.build(save, now, { weather: options.weather || null })` 保持不变。
- `missing = acquisition.missing(save, region, now, options.weatherQuery || null) || [];`
- `ctx` 中加 `weatherQuery: options.weatherQuery || null`。

`dex-paths.js`：

```js
const sourcesFor = (target) => (acquisition && typeof acquisition.sourcesFor === "function"
  ? acquisition.sourcesFor(target, ctx.save, now, ctx.weatherQuery) || []
  : []);
```

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/dex-checklist.test.js tests/dex-paths.test.js`
Expected: 全部 PASS

- [ ] **Step 5: 提交**

```bash
git add dex-checklist.js dex-paths.js tests/dex-checklist.test.js
git commit -m "feat: 图鉴清单与路径接入天气查询"
```

---

### Task 5: `content.js` 读实时天气并接线

**Files:**
- Modify: `content.js:582-595`、`680-695`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `PokecatchDexWeather.create`、`PokecatchWildModel.create`、Task 4 的 `build` 选项。
- Produces:
  - `readSceneWeather(save) -> { key: string | null | undefined, chapter: number | null, valid: boolean }`
  - `dexWeatherQuery(save, now, live) -> weatherQuery | null`

- [ ] **Step 1: 更新接线测试**

`tests/wiring.test.js`：

- 把 `assert.match(content, /readSceneWeather\(\)/);` 改为 `assert.match(content, /readSceneWeather\(save\)/);`
- 把行动视图测试里的精确 build 断言替换为：

```js
assert.match(content, /const liveWeather = readSceneWeather\(save\);/);
assert.match(content, /const weatherQuery = dexWeatherQuery\(save, now\.getTime\(\), liveWeather\);/);
assert.match(content, /dexModel\.build\(save, now\.getTime\(\), region\.value \|\| undefined, \{ weather: liveWeather, weatherQuery \}\)/);
assert.match(content, /self\.PokecatchDexWeather\.create/);
```

- [ ] **Step 2: 运行测试确认失败**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js`
Expected: FAIL，找不到 `dexWeatherQuery`

- [ ] **Step 3: 实现实时天气与查询构建**

`content.js`：

1. 把 `readSceneWeather` 改为接受 `save`，并合并 `readGameConditions()`、`#arena[data-weather]`：

```js
function readSceneWeather(save) {
  const chapter = save && save.adv ? save.adv.chapter : null;
  const conditions = readGameConditions() || {};
  const arena = document.querySelector("#arena");
  const arenaKey = arena && arena.dataset ? arena.dataset.weather : null;
  const zone = document.querySelector("#zone-panel");
  const seen = !!zone || !!arena
    || Object.keys(conditions).length > 0
    || !!(lastGameConditions && Object.keys(lastGameConditions).length);
  let key;
  if (Object.prototype.hasOwnProperty.call(conditions, "weather")) key = conditions.weather || null;
  else if (arenaKey) key = arenaKey;
  else if (seen) key = null;
  else key = undefined;
  return { key, chapter, valid: seen };
}
```

2. 新增：

```js
function dexWeatherQuery(save, now, live) {
  if (!save || !self.PokecatchDexWeather || typeof self.PokecatchDexWeather.create !== "function") return null;
  let model = null;
  try {
    model = self.PokecatchWildModel.create({
      wild: self.PokecatchWildData,
      habitat: self.PokecatchHabitatData,
      pokemon: pokemonData,
      evolutions: self.PokecatchEggData.evolutions,
      regions: self.PokecatchEggEngine.REGIONS,
      save,
      now,
    });
  } catch (error) {
    model = null;
  }
  try {
    return self.PokecatchDexWeather.create({ model, now, live });
  } catch (error) {
    return null;
  }
}
```

3. `renderDex` 改为：

```js
const liveWeather = readSceneWeather(save);
const weatherQuery = dexWeatherQuery(save, now.getTime(), liveWeather);
model = dexModel.build(save, now.getTime(), region.value || undefined, { weather: liveWeather, weatherQuery });
```

4. `renderQuest` 改为 `quest.build(save, now, { weather: readSceneWeather(save) })`。

- [ ] **Step 4: 运行测试确认通过**

Run: `TZ=Asia/Shanghai node --test tests/wiring.test.js tests/quest.test.js`
Expected: 全部 PASS

- [ ] **Step 5: 提交**

```bash
git add content.js tests/wiring.test.js
git commit -m "feat: 图鉴实时天气与预测接线"
```

---

### Task 6: 文档、版本与全量验证

**Files:**
- Modify: `manifest.json`（`version`）
- Modify: `README.md:10`、`README.md:88`、`README.md:96`

**Interfaces:**
- Consumes: 前五个任务的全部行为。
- Produces: 版本 `0.9.0` 与更新后的说明。

- [ ] **Step 1: 升版本**

`manifest.json` 的 `"version": "0.8.1"` 改为 `"version": "0.9.0"`。

- [ ] **Step 2: 更新 README**

- 第 10 行图鉴行动清单说明末尾补一句：天气限定路线直接显示当前实测/推算天气与 24 小时内最早的转天气时间。
- 第 88 行把「普通天气限定地点会提示所需天气，固定的章节天气可在本地判断」改为：当前章节用页面实测，其它章节用客户端复刻模型推算；两者都读不到时才提示看游戏天气。
- 第 96 行把「面板只能读取固定的章节天气」改为：当前章节优先用页面实测，其它章节与转天气时间为模型推算；模型不可用时按无天气估算并明确标注。

- [ ] **Step 3: 跑全量测试**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部通过，0 失败（巡猎预览的无关键如有跳过属正常）

- [ ] **Step 4: 实机冒烟（用户在游戏中执行）**

加载扩展后打开图鉴 → 行动清单：

- 站在目标章节：天气限定行显示「现在：…」。
- 看其它章节：显示「推算：…」。
- 当前不是所需天气：显示「预计HH:00转…」；24 小时内没有时显示「24小时内无…」。
- 章节未解锁：仍以「推进到…章节」为主，不显示「预计」。
- 页面和模型都读不到：仍显示「请看游戏天气」。

- [ ] **Step 5: 提交**

```bash
git add manifest.json README.md
git commit -m "docs: 更新图鉴天气自读说明并升版本"
```

---

## Self-Review

- 规格覆盖：实时天气（Task 5）、模型推算（Task 1/2）、转天气时间（Task 2/3）、图鉴清单展示（Task 3/4/5）、未知回退（Task 3）、版本与文档（Task 6）均有对应任务。
- 类型一致：`weatherQuery.at/next`、`live.key/chapter/valid`、`ctx.weatherQuery` 在所有任务中使用同一命名。
- 测试只覆盖关键行为：章节/时间查询、实测优先级、无天气、24 小时扫描、未知回退、未解锁不显示预计、跨天与多天气文案、接线顺序。
- 不含产品代码转写；每个实现步骤只给签名、文案格式和无法由测试推出的算法。
