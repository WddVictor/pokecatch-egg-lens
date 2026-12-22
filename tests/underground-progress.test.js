const { test } = require("node:test");
const assert = require("node:assert/strict");
const { read } = require("../underground-progress.js");
const view = require("../view-model.js");
const components = require("../components.js").create(view);

const start = 100000;
const step = 2800;
const slot = {
  bay: 1,
  start,
  end: start + 9 * step,
  mons: [{ id: 9 }, { id: 25 }],
  res: { at: [1, 3, 6], floors: 3 },
};
const save = { under: { next: { 0: "volcanic" }, slots: [{ bay: 0, mons: [{ id: 1 }] }, slot] } };

test("只读取已出发的队伍，进行中按存档写入的过层时间计数", () => {
  assert.deepEqual(read(save, start + 3 * step - 1), [
    { bay: 1, members: [9, 25], floor: 1, result: 3, status: "running" },
  ]);
  assert.equal(read(save, start + 3 * step)[0].floor, 2);
});

test("进行中直接读取存档里的本次结果", () => {
  const row = read(save, start + step)[0];
  assert.equal(row.result, 3);
  assert.equal(row.floor, 1);
});

test("等待结算期间保持进度，结束后读取最终层数", () => {
  const finished = { ...slot, res: { at: [1, 3], floors: 3 } };
  const save = { under: { slots: [finished] } };
  assert.equal(read(save, finished.end - 1)[0].floor, 2);
  assert.deepEqual(read(save, finished.end)[0], {
    bay: 1, members: [9, 25], floor: 3, result: 3, status: "finished",
  });
});

test("撤回后即使超过原定结束时间也只显示撤回时的层数", () => {
  const recalled = { ...slot, recalled: start + 2 * step };
  assert.deepEqual(read({ under: { slots: [recalled] } }, slot.end + 1)[0], {
    bay: 1, members: [9, 25], floor: 1, result: null, status: "recalled",
  });
});

test("缺少进行中记录时不提前读取结算层数", () => {
  const pending = { ...slot, res: { floors: 3 } };
  assert.equal(read({ under: { slots: [pending] } }, start)[0].floor, null);
  assert.deepEqual(read({}), []);
});

test("地下通道面板按队伍显示层数和状态", () => {
  const html = components.undergroundProgressPanel(read(save, start + step), (id) => id === 9 ? "水箭龟" : "皮卡丘");
  assert.match(html, /槽位 2/);
  assert.match(html.replace(/<[^>]*>/g, ""), /水箭龟、皮卡丘/);
  assert.match(html, /最终到达 3 层/);
  assert.doesNotMatch(html, /当前已推进|已通过 1 层/);
  assert.match(html, /探索中/);
  assert.doesNotMatch(html, /推荐|预计|模拟|填入|槽位 1/);
  const recalled = components.undergroundProgressPanel(
    read({ under: { slots: [{ ...slot, recalled: start + 2 * step }] } }, slot.end + 1),
    () => "",
  );
  assert.match(recalled, /最终到达 1 层/);
  assert.doesNotMatch(recalled, /本次到达|当前已推进|已通过 1 层/);
  assert.match(components.undergroundProgressPanel([], () => ""), /暂无已出发队伍/);
});
