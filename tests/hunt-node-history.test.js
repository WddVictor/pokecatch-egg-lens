const test = require("node:test");
const assert = require("node:assert/strict");
const nodeHistory = require("../hunt-node-history.js");

const rawNodes = [
  { type: "wild", name: "草地", pool: [{ id: 19, min: 3, max: 3, w: 1 }] },
  { type: "trainer", name: "草地", lv: [4, 5] },
  { type: "wild", name: "水边", pool: [{ id: 21, min: 6, max: 6, w: 1 }] },
  { type: "item", name: "营地" },
];

function card(index, values = {}) {
  return {
    key: `4:${index}`, index, step: index + 1,
    type: rawNodes[index].type, place: rawNodes[index].name,
    main: "节点", sub: "", detail: [], status: null, statusText: "",
    shiny: false, n: null, targetProbability: "", tag: null,
    ...values,
  };
}

function merge(history, currentIndex, nodes, chapterIndex = 4, raw = rawNodes) {
  return history.merge({ chapterIndex, currentIndex, rawNodes: raw, nodes });
}

test("历史：战斗后保留最后一次可见内容并切走 tag", () => {
  const history = nodeHistory.create();
  merge(history, 0, [card(0, { main: "小拉达", speciesId: 19, sub: "Lv.3 · N 42", n: 42, tag: "current" })]);
  const inBattle = merge(history, 0, [card(0, { main: "闪光小拉达", speciesId: 19, sub: "Lv.4 · N 43", n: 43, shiny: true, tag: "current" })]);
  assert.equal(inBattle[0].main, "闪光小拉达");
  const merged = merge(history, 1, [card(0, { main: "" }), card(1, { main: "训练家", tag: "current" }), card(2, { tag: "next" })]);
  assert.equal(merged.length, 4);
  assert.equal(merged[0].main, "闪光小拉达");
  assert.equal(merged[0].speciesId, 19);
  assert.equal(merged[0].sub, "Lv.4 · N 43");
  assert.equal(merged[0].shiny, true);
  assert.equal(merged[0].past, true);
  assert.equal(merged[0].tag, null);
  assert.equal(merged[1].tag, "current");
  assert.equal(merged[2].tag, "next");
  assert.equal(merged[2].past, false);
  assert.equal(merged[3].main, "道具");
});

test("历史：同章回退保留快照且重新定位 tag", () => {
  const history = nodeHistory.create();
  merge(history, 1, [card(1, { main: "训练家", tag: "current" }), card(2, { tag: "next" })]);
  const merged = merge(history, 0, [card(0, { tag: "current" }), card(1, { main: "训练家" }), card(2, { tag: "next" })]);
  assert.equal(merged[0].past, false);
  assert.equal(merged[0].tag, "current");
  assert.equal(merged[1].main, "训练家");
  assert.equal(merged[1].past, false);
  assert.equal(merged[1].tag, null);
  assert.equal(merged[2].tag, "next");
});

test("历史：换章或节点重建不拼接旧卡片", () => {
  const history = nodeHistory.create();
  merge(history, 1, [card(1, { main: "训练家", tag: "current" })]);
  const rebuilt = merge(history, 1, [{ ...card(1, { main: "新训练家" }), key: "5:1" }], 5);
  assert.equal(rebuilt[0].main, "野生");
  assert.equal(rebuilt[0].sub, "");
  assert.equal(rebuilt[0].past, true);
  const changedRaw = rawNodes.map((node) => ({ ...node }));
  changedRaw[0] = { ...changedRaw[0], name: "新地点" };
  const changed = merge(history, 1, [card(1, { main: "训练家" })], 4, changedRaw);
  assert.equal(changed[0].place, "新地点");
  assert.equal(changed[0].main, "野生");
  const truncated = merge(history, 1, [card(1, { main: "训练家" })], 4, rawNodes.slice(0, 3));
  assert.equal(truncated.length, 3);
});

test("历史：当前输入暂时缺少未来节点时保留最后一次可见快照", () => {
  const history = nodeHistory.create();
  merge(history, 0, [card(0, { tag: "current" }), card(1, { main: "训练家", sub: "Lv.4–5" })]);
  const merged = merge(history, 1, [card(1, { main: "", tag: "current" })]);
  assert.equal(merged[1].main, "训练家");
  assert.equal(merged[1].sub, "Lv.4–5");
});

test("历史：当前 index 缺失时旧 tag 不冒充当前或下一只", () => {
  const history = nodeHistory.create();
  merge(history, 1, [card(1, { main: "训练家", tag: "current" }), card(2, { tag: "next" })]);
  const merged = merge(history, 1, []);
  assert.equal(merged[1].tag, null);
  assert.equal(merged[2].tag, null);
});

test("历史：当前或未来节点的新事实不会被旧闪光和展示字段覆盖", () => {
  const history = nodeHistory.create();
  merge(history, 0, [card(0, { main: "小拉达", sub: "Lv.3 · N 42", n: 42, shiny: true, status: "shiny", tag: "current" })]);
  const ordinary = merge(history, 0, [card(0, { main: "小拉达", sub: "Lv.4 · N 42", n: 42, status: "caught", tag: "current" })]);
  assert.equal(ordinary[0].shiny, false);
  assert.equal(ordinary[0].status, "caught");
  assert.equal(ordinary[0].sub, "Lv.4 · N 42");

  const previous = merge(history, 0, [card(0, { main: "旧小拉达", sub: "N 9", n: 9 })]);
  const fresh = merge(history, 0, [card(0, { main: "新小拉达", sub: "N 10", n: 10 })]);
  assert.equal(fresh[0].main, "新小拉达");
  assert.equal(fresh[0].n, 10);
  assert.equal(previous[0].n, 9);
});

test("历史：群聚估算标记随已过节点保留", () => {
  const history = nodeHistory.create();
  merge(history, 0, [card(0, { main: "阿利多斯", estimated: true, tag: "current" })]);
  const merged = merge(history, 1, [card(0, { main: "" }), card(1, { main: "训练家", tag: "current" })]);
  assert.equal(merged[0].estimated, true);
  assert.equal(merged[1].estimated, false);
});

test("历史：重置后不恢复先前快照", () => {
  const history = nodeHistory.create();
  merge(history, 0, [card(0, { main: "小拉达", sub: "Lv.3 · N 42" })]);
  history.reset();
  const merged = merge(history, 1, [card(1, { main: "训练家" })]);
  assert.equal(merged[0].main, "野生");
  assert.equal(merged[0].n, null);
});
