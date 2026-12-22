const test = require("node:test");
const assert = require("node:assert/strict");
const resizer = require("../panel-resizer.js");

const VIEWPORT = { width: 1200, height: 800 };
const RECT = { left: 400, top: 200, width: 470, height: 300 };

function memoryStorage(initial) {
  const values = new Map(Object.entries(initial || {}));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
  };
}

function start(model) {
  assert.equal(model.startResize({ pointerId: 1, button: 0, clientX: 858, clientY: 488 }, RECT, VIEWPORT), true);
}

test("尺寸：默认跟随面板，拖拽固定左上角", () => {
  const model = resizer.create({ storage: memoryStorage() });
  assert.deepEqual(model.sizeFor("hunt", RECT, VIEWPORT), { width: 470, height: 300 });
  assert.equal(model.applySavedSize("hunt", RECT, VIEWPORT), null);
  assert.equal(model.hasSavedSize("hunt"), false);
  start(model);
  assert.deepEqual(model.resize({ pointerId: 1, clientX: 758, clientY: 438 }, VIEWPORT),
    { left: 400, top: 200, width: 370, height: 250 });
  assert.equal(model.resize({ pointerId: 2, clientX: 200, clientY: 200 }, VIEWPORT), null);
});

test("尺寸：限制最小值和视口可用空间", () => {
  const model = resizer.create({ storage: memoryStorage() });
  start(model);
  assert.deepEqual(model.resize({ pointerId: 1, clientX: 0, clientY: 0 }, VIEWPORT),
    { left: 400, top: 200, width: 280, height: 160 });
  assert.deepEqual(model.resize({ pointerId: 1, clientX: 4000, clientY: 4000 }, VIEWPORT),
    { left: 400, top: 200, width: 1184, height: 784 });
  assert.deepEqual(model.sizeFor("hunt", RECT, { width: 240, height: 120 }),
    { width: 224, height: 104 });
});

test("尺寸：各功能页保存和恢复，菜单不存尺寸", () => {
  const storage = memoryStorage();
  const model = resizer.create({ storage });
  start(model);
  const resized = model.resize({ pointerId: 1, clientX: 758, clientY: 438 }, VIEWPORT);
  assert.deepEqual(model.finishResize("hunt", resized, VIEWPORT), resized);
  assert.deepEqual(model.applySavedSize("hunt", RECT, VIEWPORT), resized);
  assert.equal(model.applySavedSize("dex", RECT, VIEWPORT), null);
  assert.equal(model.sizeFor("menu", RECT, VIEWPORT), null);
  assert.equal(model.keyboardResize("menu", RECT, "ArrowRight", false, VIEWPORT), null);
  model.clearSavedSize("hunt");
  assert.equal(model.applySavedSize("hunt", RECT, VIEWPORT), null);
});

test("尺寸：取消不保存，错误指针不能结束", () => {
  const storage = memoryStorage();
  const model = resizer.create({ storage });
  assert.equal(model.finishResize("hunt", RECT, VIEWPORT), null);
  start(model);
  model.resize({ pointerId: 1, clientX: 758, clientY: 438 }, VIEWPORT);
  assert.equal(model.cancelResize(2), false);
  assert.equal(model.cancelResize(1), true);
  assert.equal(model.applySavedSize("hunt", RECT, VIEWPORT), null);
  assert.equal(storage.getItem("pokecatch-egg-lens-panel-size"), null);
});

test("尺寸：键盘方向键调整并保存，Shift 加速", () => {
  const storage = memoryStorage();
  const model = resizer.create({ storage });
  assert.deepEqual(model.keyboardResize("hunt", RECT, "ArrowRight", false, VIEWPORT),
    { ...RECT, width: 486 });
  assert.deepEqual(model.keyboardResize("hunt", RECT, "ArrowUp", true, VIEWPORT),
    { ...RECT, height: 236 });
  assert.deepEqual(JSON.parse(storage.getItem("pokecatch-egg-lens-panel-size")).hunt,
    { width: 470, height: 236 });
  assert.equal(model.keyboardResize("hunt", RECT, "Enter", false, VIEWPORT), null);
});

test("队伍和循环分别记住大小，恢复默认不影响另一页", () => {
  const storage = memoryStorage();
  const model = resizer.create({ storage });
  for (const screen of ["recommend", "loop"]) {
    assert.deepEqual(model.keyboardResize(screen, RECT, "ArrowRight", false, VIEWPORT), { ...RECT, width: 486 });
  }
  const restored = resizer.create({ storage });
  assert.deepEqual(restored.applySavedSize("recommend", RECT, VIEWPORT), { ...RECT, width: 486 });
  restored.clearSavedSize("recommend");
  assert.equal(restored.applySavedSize("recommend", RECT, VIEWPORT), null);
  assert.deepEqual(restored.applySavedSize("loop", RECT, VIEWPORT), { ...RECT, width: 486 });
});

test("尺寸：非法和不可用存储回退默认", () => {
  const storage = memoryStorage({
    "pokecatch-egg-lens-panel-size": JSON.stringify({ hunt: { width: 99999, height: 500 }, unknown: { width: 500, height: 500 } }),
  });
  const model = resizer.create({ storage });
  assert.deepEqual(model.applySavedSize("hunt", RECT, VIEWPORT),
    { ...RECT, width: 1184, height: 500 });
  const negative = resizer.create({ storage: memoryStorage({
    "pokecatch-egg-lens-panel-size": JSON.stringify({ hunt: { width: 470, height: -5 } }),
  }) });
  assert.equal(negative.applySavedSize("hunt", RECT, VIEWPORT), null);
  assert.equal(model.applySavedSize("unknown", RECT, VIEWPORT), null);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.doesNotThrow(() => resizer.create({ storage: broken }).keyboardResize("hunt", RECT, "ArrowLeft", false, VIEWPORT));
});
