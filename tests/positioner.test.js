const test = require("node:test");
const assert = require("node:assert/strict");

const positionerModule = require("../positioner.js");

const VIEWPORT = { width: 1200, height: 800 };
const LAUNCH = { left: 1107, top: 670, width: 75, height: 44 };

function memoryStorage(initial) {
  const values = new Map(Object.entries(initial || {}));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("位置：默认右下角，保存后按视口比例恢复", () => {
  const storage = memoryStorage({
    "assistant-position": JSON.stringify({ x: 0.5, y: 0.25 }),
  });
  const model = positionerModule.create({ storage, key: "assistant-position" });
  assert.deepEqual(model.getPosition(LAUNCH, VIEWPORT), { left: 600, top: 200 });

  const empty = positionerModule.create({ storage: memoryStorage(), key: "assistant-position" });
  assert.deepEqual(empty.getPosition(LAUNCH, VIEWPORT), { left: 1107, top: 670 });
});

test("位置：超过阈值才拖动，保留按下点偏移并保存", () => {
  const storage = memoryStorage();
  const model = positionerModule.create({ storage, key: "assistant-position" });
  assert.equal(model.begin({ pointerId: 1, button: 0, clientX: 1120, clientY: 690 }, LAUNCH), true);
  assert.deepEqual(
    model.move({ pointerId: 1, clientX: 1123, clientY: 692 }, LAUNCH, VIEWPORT),
    { dragging: false },
  );
  assert.deepEqual(
    model.move({ pointerId: 1, clientX: 1020, clientY: 590 }, LAUNCH, VIEWPORT),
    { dragging: true, left: 1007, top: 570 },
  );
  assert.equal(model.isDragging(), true);
  assert.equal(model.end({ left: 1007, top: 570 }, LAUNCH, VIEWPORT), true);
  assert.equal(model.isDragging(), false);
  assert.deepEqual(JSON.parse(storage.getItem("assistant-position")), {
    x: 1007 / 1200,
    y: 570 / 800,
  });
});

test("位置：拖动与窗口缩放都限制在可视范围内", () => {
  const model = positionerModule.create({ storage: memoryStorage() });
  const panel = { width: 470, height: 500 };
  assert.deepEqual(model.clamp({ left: -50, top: 900 }, panel, VIEWPORT), { left: 8, top: 292 });
  assert.deepEqual(model.clamp({ left: 1100, top: -10 }, panel, VIEWPORT), { left: 722, top: 8 });
  assert.deepEqual(model.clamp({ left: 30, top: 30 }, panel, { width: 400, height: 300 }), { left: 0, top: 0 });
});

test("位置：取消拖动不保存，且不影响下一次操作", () => {
  const storage = memoryStorage();
  const model = positionerModule.create({ storage, key: "assistant-position" });
  model.begin({ pointerId: 2, button: 0, clientX: 1120, clientY: 690 }, LAUNCH);
  model.move({ pointerId: 2, clientX: 900, clientY: 500 }, LAUNCH, VIEWPORT);
  assert.equal(model.cancel(), true);
  assert.equal(storage.getItem("assistant-position"), null);
  assert.equal(model.isDragging(), false);
  assert.deepEqual(model.move({ pointerId: 2, clientX: 800, clientY: 400 }, LAUNCH, VIEWPORT), null);
});

test("位置：其他指针取消不会中断当前拖动", () => {
  const model = positionerModule.create({ storage: memoryStorage() });
  model.begin({ pointerId: 1, button: 0, clientX: 1120, clientY: 690 }, LAUNCH);
  assert.equal(model.cancel(2), false);
  assert.equal(model.begin({ pointerId: 1, button: 0, clientX: 1120, clientY: 690 }, LAUNCH), true);
  assert.deepEqual(model.move({ pointerId: 1, clientX: 1000, clientY: 600 }, LAUNCH, VIEWPORT), {
    dragging: true, left: 987, top: 580,
  });
});

test("位置：调整大小后直接保存经过约束的新位置", () => {
  const storage = memoryStorage();
  const model = positionerModule.create({ storage, key: "assistant-position" });
  assert.deepEqual(model.setPosition({ left: 1100, top: 700 }, { width: 500, height: 400 }, VIEWPORT),
    { left: 692, top: 392 });
  assert.deepEqual(JSON.parse(storage.getItem("assistant-position")), { x: 692 / 1200, y: 392 / 800 });
});

test("位置：非法或不可用存储回退默认位置", () => {
  const broken = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  const model = positionerModule.create({ storage: broken, key: "assistant-position" });
  assert.deepEqual(model.getPosition(LAUNCH, VIEWPORT), { left: 1107, top: 670 });

  const malformed = positionerModule.create({
    storage: memoryStorage({ "assistant-position": "{\"x\":99,\"y\":-1}" }),
    key: "assistant-position",
  });
  assert.deepEqual(malformed.getPosition(LAUNCH, VIEWPORT), { left: 1107, top: 670 });
  const nullCoordinates = positionerModule.create({
    storage: memoryStorage({ "assistant-position": '{"x":null,"y":null}' }),
    key: "assistant-position",
  });
  assert.deepEqual(nullCoordinates.getPosition(LAUNCH, VIEWPORT), { left: 1107, top: 670 });
});
