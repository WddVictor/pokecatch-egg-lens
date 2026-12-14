# 共用宝可梦提取模块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `data.js` 与 `battle-data.js` 共用同一套客户端解析和宝可梦命名，消除形态名漂移，并让成长报告解析 Mega 个体。

**Architecture:** 在 `dev/lib/` 新增客户端 AST 助手和共用宝可梦数据模块；两个提取器保留各自输出视图，只共享解析与名称。`data.js` 保持字节级不变，`battle-data.js` 的共享 ID 名称向 `data.js` 对齐。

**Tech Stack:** Node.js 22、`internal/deps/acorn`、`node:test`、`vm`。

**Spec:** `docs/superpowers/specs/2026-12-14-shared-pokemon-extraction-design.md`

## Global Constraints

- 输入固定为 `dev/local/pokecatch-app.js`（SHA-256 `5718a4349b4ceb6f57aa773ea5ad700f62535f0b44668933f931273a72c2a52b`）和 `dev/local/pokecatch-lang-zh.js`（SHA-256 `f7d3bb3baf5295831442abeb2d2574ec74031f30306bd42d97fc6ecfc8cb801d`）。
- 生成文件只能通过提取器重建，使用 `*.tmp && mv`，不手工编辑。
- 不提交 `dev/local/`、存档快照或登录态。
- 用户未要求提交，本计划不执行 `git commit`。
- 完成前运行 `TZ=Asia/Shanghai node --test tests/*.test.js`。

## Review Focus

- 洛托姆家电名必须是 `加热洛托姆 / 清洗洛托姆 / 结冰洛托姆 / 旋转洛托姆 / 切割洛托姆`，不能被通用形态名覆盖。
- Mega 名称必须保留现有模板结果，例如 `70061` → `超级喷火龙X`、`71301` → `超级暴鲤龙`。
- 战斗专属个体 `90025` / `90225` 必须保留现有名称回退逻辑，不能因为共用模块丢名字。
- `data.js` 的 JSON 顺序必须不变，重建后 `git diff data.js` 应为空。
- 没有中文标签的形态必须回退原始标签，不能产生 `undefined` 或 `（undefined）`。

---

### Task 1: 锁定两个生成文件的名称一致性

**Files:**
- Create: `tests/extraction-consistency.test.js`

**Interfaces:**
- Consumes: 生成的 `data.js`、`battle-data.js`。
- Produces: 跨文件一致性回归测试。

- [ ] **Step 1: 写失败测试**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const scope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
const data = scope.self.PokecatchEggData;
const battle = require("../battle-data.js");

test("battle-data 覆盖 data.js 的全部基础种且名称一致", () => {
  for (const [id, mon] of Object.entries(data.pokemon)) {
    const other = battle.pokemon[id];
    assert.ok(other, `battle-data 缺少基础种 ${id}`);
    for (const field of ["name", "key", "legendary", "mythical", "captureRate"]) {
      assert.deepEqual(other[field], mon[field], `${id} 的 ${field} 不一致`);
    }
  }
  assert.equal(Object.keys(battle.pokemon).length, 881);
});

test("battle-data 覆盖 data.js 的全部形态且名称一致", () => {
  for (const [id, form] of Object.entries(data.forms)) {
    assert.equal(battle.pokemon[id]?.name, form.name, `形态 ${id} 名称不一致`);
  }
  for (const mon of Object.values(battle.pokemon)) {
    assert.equal(typeof mon.name, "string");
    assert.ok(mon.name.length > 0);
    assert.doesNotMatch(mon.name, /undefined/);
  }
  assert.equal(Object.keys(battle.forms).length, 158);
});

test("共享命名保留洛托姆、Mega 和战斗专属个体", () => {
  assert.equal(battle.pokemon[47904].name, "旋转洛托姆");
  assert.equal(battle.pokemon[70061].name, "超级喷火龙X");
  assert.equal(battle.pokemon[71301].name, "超级暴鲤龙");
  assert.equal(battle.pokemon[90025].name, "Pika'Squette");
  assert.equal(battle.pokemon[90225].name, "插画家皮卡丘");
});
```

- [ ] **Step 2: 运行并确认失败**

Run: `node --test tests/extraction-consistency.test.js`
Expected: FAIL；82 个形态名称不一致，当前 `battle-data` 使用法语标签。

---

### Task 2: 锁定成长报告的 Mega 名称

**Files:**
- Modify: `tests/growth-plan.test.js`

**Interfaces:**
- Consumes: `plan.cjs` 导出的 `nameOf`。
- Produces: `71301` 的名称回归测试。

- [ ] **Step 1: 追加失败测试**

```js
test("growth plan resolves Mega individuals through battle-data fallback", () => {
  assert.equal(nameOf(71301), "超级暴鲤龙");
});
```

- [ ] **Step 2: 运行并确认失败**

Run: `node --test tests/growth-plan.test.js`
Expected: FAIL；实际值为 `#71301`。

---

### Task 3: 新增共用解析与 `data.js` 适配器

**Files:**
- Create: `dev/lib/client-ast.cjs`
- Create: `dev/lib/pokemon-data.cjs`
- Modify: `dev/extract-pokemon-data.cjs`
- Regenerate: `data.js`

**Interfaces:**
- `parse(clientSource, languageSource)` 返回：
  `{ zh, strings, pokemonList, dexForms, battleForms, specials, evolutions, questEggs, eggVariant, flipEvolutions }`
- `buildNames(parsed)` 返回 `Map<number, string>`。
- `client-ast.cjs` 导出 `literal / extractNode / evaluateNode / extract / property / initializers / number`。
- `dexForms` 每项为 `{ id, base, label, egg? }`；`battleForms` 为客户端求值后的数组；`specials` 为数组。

- [ ] **Step 1: 创建 `dev/lib/client-ast.cjs`**

把 `dev/extract-battle-data.cjs` 顶部的通用 AST 助手原样移入并按名称导出；保留 `internal/deps/acorn` 依赖。

- [ ] **Step 2: 创建 `dev/lib/pokemon-data.cjs`**

实现 `parse`：
- 解析 `zh`、`strings`、`pokemonList`、`evolutions` 及 `a.EVOLUTIONS[id]=` 追加项。
- `dexForms` 复刻 `extract-pokemon-data.cjs` 的 `formList + kalosForms`，每项只保留 `{ id, base, label, egg? }`。
- `battleForms` 复刻 `extract-battle-data.cjs` 的 `formsNode` 求值。
- `specials`、`questEggs`、`eggVariant`、`flipEvolutions` 复刻现有解析。

实现 `buildNames`，优先级从低到高：
1. 721 个基础种；
2. `battleForms` 非 Mega：`基础名（strings[form] || form）`；
3. `battleForms` Mega：现有 `超级 / 原始` 模板；
4. `dexForms`：`基础名（strings[label] || label）`；
5. 洛托姆家电：`加热洛托姆` 等；
6. `specials`：`special.name || strings[special.label] || special.label`。

- [ ] **Step 3: 重构 `dev/extract-pokemon-data.cjs`**

删除重复解析，改用 `parse` 和 `buildNames`。输出对象仍为
`{ pokemon, evolutions, forms, questEggs, eggVariant, flipEvolutions }`，字段和顺序不变。

- [ ] **Step 4: 重建 `data.js`**

```sh
node --expose-internals dev/extract-pokemon-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > data.js.tmp && mv data.js.tmp data.js
```

- [ ] **Step 5: 验证 `data.js` 未变化**

Run: `git diff --exit-code data.js`
Expected: 退出码 0，无输出。

- [ ] **Step 6: 跑 dex 相关测试**

Run: `node --test tests/dex-forms.test.js tests/engine.test.js tests/dex-paths.test.js`
Expected: PASS。

---

### Task 4: `battle-data.js` 使用共用名称

**Files:**
- Modify: `dev/extract-battle-data.cjs`
- Regenerate: `battle-data.js`

**Interfaces:**
- Consumes: `parse`、`buildNames`、`client-ast` 助手。
- Produces: `battle-data.pokemon` 的共享 ID 名称与 `data.js` 一致。

- [ ] **Step 1: 重构 `dev/extract-battle-data.cjs`**

删除重复的 `zh / strings / pokemonList / evolutions / forms / specials` 解析和本地 `formName`。
保留 `moves`、`typeChart`、`megaLearn`、`formLearn` 及战斗配置提取。
基础种、形态、特殊个体的 `name` 改为 `names.get(id)`。

- [ ] **Step 2: 重建 `battle-data.js`**

```sh
node --expose-internals dev/extract-battle-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > battle-data.js.tmp && mv battle-data.js.tmp battle-data.js
```

- [ ] **Step 3: 验证一致性测试通过**

Run: `node --test tests/extraction-consistency.test.js`
Expected: PASS。

- [ ] **Step 4: 跑战斗相关测试**

Run: `node --test tests/battle-data.test.js tests/battle-model.test.js tests/league-model.test.js tests/recommend.test.js`
Expected: PASS。

---

### Task 5: 成长报告回退到 `battle-data`

**Files:**
- Modify: `.agents/skills/pokecatch-growth-plan/scripts/plan.cjs`
- Modify: `.agents/skills/pokecatch-growth-plan/SKILL.md`

**Interfaces:**
- `nameOf(id)` 顺序：`data.js` 基础种 → `data.js` 形态 → `battle-data.pokemon` → `#id`。

- [ ] **Step 1: 修改 `plan.cjs`**

加载 `battle-data.js`，在 `nameOf` 中加入回退分支。

- [ ] **Step 2: 运行成长测试**

Run: `node --test tests/growth-plan.test.js`
Expected: PASS，`nameOf(71301) === "超级暴鲤龙"`。

- [ ] **Step 3: 更新技能名称规则**

把 `SKILL.md` 的 Name rule 改为“先 `data.js`，再 `battle-data.js` 的 Mega/形态回退”。

---

### Task 6: 文档与完整验证

**Files:**
- Modify: `dev/README.md`

**Interfaces:**
- 文档说明 `dev/lib/client-ast.cjs` 与 `dev/lib/pokemon-data.cjs` 的角色。

- [ ] **Step 1: 更新 `dev/README.md`**

在目录约定中加入两个共用模块，说明两个提取器都使用它。

- [ ] **Step 2: 检查生成差异**

Run: `git diff --stat data.js battle-data.js`
Expected: `data.js` 无变化；`battle-data.js` 只有生成时间和形态名称变化。

- [ ] **Step 3: 跑完整测试**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: 全部 PASS。

- [ ] **Step 4: 跑成长报告**

Run: `node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs`
Expected: R5 列表显示“超级暴鲤龙”，不再出现 `#71301`。
