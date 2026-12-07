# 完整解包压缩存档 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把游戏 `fmt: 2` / `mz` 压缩存档完整、只读地还原为普通存档结构，并让引擎与图鉴共用。

**Architecture:** 新增 `save-wire.js` 作为唯一解包实现；`engine.readSave` 在统一入口调用；`dex-planner` 在分析与已拥有集合入口再防御性调用一次。输入对象不修改，非压缩存档原样返回。

**Tech Stack:** 原生 JavaScript UMD、Node `node:test` / `node:assert/strict`、Chrome content scripts。

**Spec:** `docs/superpowers/specs/2026-12-07-save-wire-unpack-design.md`

## Global Constraints

- 只读：不修改 `localStorage`、不写回游戏存档、不执行游戏客户端代码。
- 不新增依赖；沿用现有 UMD 写法。
- 不提交 `dev/local/` 下的任何文件。
- 测试命令：`TZ=Asia/Shanghai node --test tests/*.test.js`。
- 用户未要求提交，不要执行 `git commit` 或 `git push`；若之后提交，不加 AI 署名 trailer。
- 版本号按小修复升第三位：`0.9.2` → `0.9.3`。

## Review Focus

- 压缩个体行缺字段、`null` 或字符串表索引越界时，解包不抛错、不伪造地区/地点。
- 解包不得修改传入的 `save`、`mz.m`、压缩图鉴或已发现数组。
- `mz.o` 中无效索引应保留原值，不产生 `undefined` 的 uid。
- 非压缩存档重复调用 `unpack` 必须原样返回同一个对象。
- `dex-planner` 直接收到压缩存档时仍能分析，且图鉴登记判断使用解包后的对象。

---

### Task 1: 共享只读解包模块

**Files:**
- Create: `save-wire.js`
- Test: `tests/save-wire.test.js`

**Interfaces:**
- Produces: `unpack(save: unknown) -> unknown`。压缩存档返回新对象；非压缩存档返回原对象；不修改输入。

- [ ] **Step 1: Write the failing tests**

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { unpack } = require("../save-wire.js");

test("unpack：完整恢复 PC 个体字段与字符串表", () => {
  const save = {
    fmt: 2,
    mz: {
      m: [
        ["00000001", 25, 20, 1234, 0, 0, 500, { shiny: true, rank: 2, statMult: 1.2, hpMult: 0.9, tries: 4 }],
        ["00000002", 133, 16, 0, 9, 9],
        ["00000003", 1, 5, 0, null, null, null],
      ],
      r: ["kanto"],
      w: ["常青森林"],
    },
    dex: {},
    items: {},
  };
  const out = unpack(save);
  assert.equal(out.fmt, undefined);
  assert.equal(out.mz, undefined);
  assert.deepEqual(out.mons[0], {
    uid: "00000001", id: 25, level: 20, xp: 1234, reg: "kanto", where: "常青森林",
    caughtAt: 501, shiny: true, rank: 2, statMult: 1.2, hpMult: 0.9, tries: 4,
  });
  assert.deepEqual(out.mons[1], { uid: "00000002", id: 133, level: 16, xp: 0, shiny: false });
  assert.deepEqual(out.mons[2], { uid: "00000003", id: 1, level: 5, xp: 0, shiny: false });
});

test("unpack：恢复压缩图鉴、已发现与 PC 排序且不修改输入", () => {
  const save = {
    fmt: 2,
    mz: {
      m: [["a", 25, 20, 0, 0], ["b", 133, 16, 0, 0]],
      r: ["kanto"],
      dx: 1,
      s: [1, 4],
      o: [1, "missing"],
    },
    dex: { 25: [2, 10000, 2, null, 1] },
    items: {},
  };
  const before = JSON.stringify(save);
  const out = unpack(save);
  assert.deepEqual(out.dex[25], {
    caught: 2, firstAt: 10000, regs: { kanto: 1 }, n: 1,
  });
  assert.deepEqual(Object.keys(out.seen).sort(), ["1", "25", "4"]);
  assert.deepEqual(out.pcOrder, ["b", "missing"]);
  assert.equal(JSON.stringify(save), before);
});

test("unpack：非压缩存档原样返回", () => {
  const save = { mons: [{ uid: "a", id: 25 }] };
  assert.equal(unpack(save), save);
  assert.equal(unpack(null), null);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/save-wire.test.js`
Expected: FAIL，报 `Cannot find module '../save-wire.js'`。

- [ ] **Step 3: Implement `save-wire.js`**

采用与 `dex-forms.js` 相同的 UMD 包装，导出 `{ unpack }`。内部保留三个私有函数：个体解包、图鉴条目解包、字符串表取值。

关键行为：

- 只有 `save` 是普通对象、`save.fmt === 2`、`save.mz` 是普通对象且 `Array.isArray(save.mz.m)` 时才解包。
- 返回 `{ ...save }` 并删除返回对象上的 `fmt` / `mz`。
- 个体字段顺序：`uid`、`id`、`level`、`xp`、`reg`、`where`、`caughtAt`，默认 `shiny: false`，最后用第 8 项额外字段 `Object.assign` 覆盖。
- `reg` / `where` 只在索引是整数且在对应字符串表范围内时设置。
- `caughtAt` 只在第 7 项是安全整数、绝对值小于 `1e15`，且 `uid` 前 8 位可用于 base36 解析时设置。
- 压缩图鉴只在 `mz.dx === 1` 且 `save.dex` 是普通对象时还原：先 `{ ...save.dex }`，再逐个把允许的数组条目展开为 `{ caught, firstAt, regs, shiny, n }`；含其他键的条目保持原样。
- `regs` 位掩码按 `mz.r` 的索引映射；`mz.s` 存在时重建 `seen`，以解包后 `dex` 的键加 `mz.s` 为已发现。
- `mz.o` 存在时映射为 `pcOrder`：整数索引换成 `out.mons[index]?.uid`，无效索引或越界时保留原值。
- 全程只读，不解包 `mz.m` 以外的对象引用。

- [ ] **Step 4: Run tests to verify they pass**

Run: `TZ=Asia/Shanghai node --test tests/save-wire.test.js`
Expected: PASS，3 项通过。

---

### Task 2: 统一存档入口与加载顺序

**Files:**
- Modify: `engine.js:1-4`
- Modify: `engine.js:121-124`
- Modify: `manifest.json:12-20`
- Test: `tests/engine.test.js`
- Test: `tests/wiring.test.js`

**Interfaces:**
- Consumes: `unpack(save)` from Task 1。
- Produces: `engine.readSave(raw)` 现在返回完整解包后的存档；压缩存档上的 `mons` 可直接读取。

- [ ] **Step 1: Write the failing tests**

在 `tests/engine.test.js` 末尾添加：

```js
test("readSave：压缩存档完整解包 PC 个体", () => {
  const packed = {
    ...makeSave(),
    fmt: 2,
    mz: {
      m: [["00000001", 25, 20, 1234, 0, 0, 500, { rank: 1, tries: 4 }]],
      r: ["kanto"],
      w: ["常青森林"],
    },
  };
  const save = eng.readSave(JSON.stringify(packed));
  assert.equal(save.fmt, undefined);
  assert.equal(save.mz, undefined);
  assert.deepEqual(save.mons[0], {
    uid: "00000001", id: 25, level: 20, xp: 1234, reg: "kanto", where: "常青森林",
    caughtAt: 501, shiny: false, rank: 1, tries: 4,
  });
});
```

在 `tests/wiring.test.js` 添加：

```js
test("wiring：save-wire.js 在 engine 和 dex-planner 之前加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const wire = scripts.indexOf("save-wire.js");
  assert.ok(wire >= 0, "manifest 应包含 save-wire.js");
  assert.ok(wire < scripts.indexOf("engine.js"));
  assert.ok(wire < scripts.indexOf("dex-planner.js"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/engine.test.js tests/wiring.test.js`
Expected: FAIL；解包字段未恢复，且 manifest 找不到 `save-wire.js`。

- [ ] **Step 3: Implement the wiring**

- `engine.js` 的 UMD 工厂改为接收 `saveWire`：Node 分支 `require("./save-wire.js")`，浏览器分支 `root.PokecatchSaveWire`。
- `readSave(raw)` 先 `JSON.parse`，得到对象后调用 `saveWire.unpack(value)`；`saveWire` 缺失时保持原行为。
- `manifest.json` 的 content scripts 在 `data.js` 之前加入 `"save-wire.js"`，确保 `engine.js`、`dex-planner.js` 加载时全局已存在。

- [ ] **Step 4: Run tests to verify they pass**

Run: `TZ=Asia/Shanghai node --test tests/engine.test.js tests/wiring.test.js`
Expected: PASS。

---

### Task 3: 图鉴改用完整解包并收尾

**Files:**
- Modify: `dex-planner.js:1-7`
- Modify: `dex-planner.js:32-42`
- Modify: `dex-planner.js:44-58`
- Modify: `dex-planner.js:161-166`
- Modify: `tests/dex-planner.test.js:123-133`
- Modify: `README.md`（数据来源一节）
- Modify: `manifest.json:4`
- Test: `tests/dex-planner.test.js`
- Test: `tests/*.test.js`

**Interfaces:**
- Consumes: `unpack(save)` from Task 1。
- Produces: `planner.analyze` / `planner.ownedIds` 可直接接收压缩或普通存档，内部统一使用解包后的 `save.mons`。

- [ ] **Step 1: Write the failing tests**

把 `tests/dex-planner.test.js` 现有的「从压缩存档读取持有个体」测试改为：

```js
test("从压缩存档读取持有个体并按登记过的图鉴去重", () => {
  const save = {
    fmt: 2,
    mz: {
      m: [
        ["00000001", 25, 20, 1234, 0, 0, 500, { rank: 1 }],
        ["00000002", 133, 16, 0, 0, 0, 0],
      ],
      r: ["kanto"],
      w: ["常青森林"],
      dx: 1,
    },
    dex: { 2: [1] },
    items: { "thunder-stone": 1 },
  };
  const before = JSON.stringify(save);
  const result = planner.analyze(save);
  assert.equal(result.readyCount, 1);
  assert.deepEqual(result.ready.map(({ targetId }) => targetId), [26]);
  assert.equal(JSON.stringify(save), before);
});
```

再添加：

```js
test("ownedIds：直接读取完整解包的压缩 PC", () => {
  const save = {
    fmt: 2,
    mz: { m: [["00000001", 25, 20, 40, 0, 0, 0]], r: ["kanto"] },
    dex: {},
    items: {},
  };
  const before = JSON.stringify(save);
  assert.deepEqual([...planner.ownedIds(save)], [25]);
  assert.equal(JSON.stringify(save), before);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/dex-planner.test.js`
Expected: FAIL；`ownedIds` 读不到压缩 PC，或压缩图鉴未完整还原。

- [ ] **Step 3: Implement the planner integration**

- `dex-planner.js` 的 UMD 工厂改为接收 `regions, saveWire`：Node 分支额外 `require("./save-wire.js")`，浏览器分支 `root.PokecatchSaveWire`。
- 添加私有 `normalize(save)`：有 `saveWire.unpack` 时调用，否则原样返回。
- `analyze` 在检查 `save` / `save.dex` 前先 `save = normalize(save)`。
- `ownedIds` 开头先 `save = normalize(save)`。
- `pcMons` 删掉手写的 `mz.m` 部分，只返回 `Array.isArray(save?.mons) ? save.mons : null`。
- 保持 `analyze` 的其余行为不变：返回区域、分组、chips 与现有测试一致。

- [ ] **Step 4: Add docs and bump version**

- `README.md` 数据来源一节增加一行：`save-wire.js` 只读解包 `fmt:2` / `mz` 压缩存档，`engine.readSave` 与图鉴共用，不写回存档。
- `manifest.json` 版本从 `0.9.2` 改为 `0.9.3`。

- [ ] **Step 5: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: PASS，0 失败。若出现与本改动无关的既有跳过项，记录数量并在汇报中说明。

- [ ] **Step 6: Inspect the diff**

Run: `git diff --stat && git diff -- save-wire.js engine.js dex-planner.js manifest.json README.md tests/save-wire.test.js tests/engine.test.js tests/dex-planner.test.js tests/wiring.test.js`
Expected: 只出现本计划涉及的文件；无 `dev/local/`、存档或登录态文件。不要提交。
