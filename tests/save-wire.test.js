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
    dex: { 25: [2, 10000, 1, null, 1] },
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
