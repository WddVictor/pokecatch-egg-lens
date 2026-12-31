const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../bag-berries.js");
const { buffBerries: berries } = require("../dex-wild-data.js");

const HOUR = 60 * 60 * 1000;

function fixture() {
  const values = new Map();
  let writable = true;
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => {
      if (!writable) throw new Error("Storage full");
      values.set(key, value);
    },
  };
  let now = 10 * HOUR;
  return {
    open: () => create({ berries, storage, now: () => now }),
    elapse: ms => { now += ms; },
    blockWrites: () => { writable = false; },
  };
}

test("完成后恢复上次勾选，同一效果最多选一种树果", () => {
  const { open } = fixture();
  const bag = open();
  bag.edit();
  bag.toggle("razz-berry");
  bag.toggle("starf-berry");
  bag.toggle("golden-razz-berry");
  assert.deepEqual(open().snapshot().selected, []);

  bag.finish();
  const reopened = open();
  reopened.edit();
  assert.deepEqual(reopened.snapshot().selected, ["starf-berry", "golden-razz-berry"]);
  reopened.toggle("starf-berry");
  reopened.finish();
  assert.deepEqual(open().snapshot().selected, ["golden-razz-berry"]);
});

test("每小时对各选中树果发起一次使用，重开页面或错过数小时也只执行一轮", () => {
  const { open, elapse } = fixture();
  const bag = open();
  const used = [];
  const use = key => used.push(key);
  bag.edit();
  bag.toggle("starf-berry");
  bag.toggle("pinap-berry");
  bag.finish();

  const anotherTab = open();
  elapse(HOUR - 1);
  bag.run(use);
  assert.deepEqual(used, []);
  elapse(1);
  open().run(use);
  anotherTab.run(use);
  assert.deepEqual(used, ["starf-berry", "pinap-berry"]);

  elapse(3 * HOUR);
  open().run(use);
  open().run(use);
  assert.deepEqual(used, ["starf-berry", "pinap-berry", "starf-berry", "pinap-berry"]);
  elapse(HOUR - 1);
  open().run(use);
  assert.equal(used.length, 4);
});

test("修改时暂停自动使用，取消全部选择后关闭自动使用", () => {
  const { open, elapse } = fixture();
  const bag = open();
  const used = [];
  const use = key => used.push(key);
  bag.edit();
  bag.toggle("starf-berry");
  bag.finish();
  bag.edit();
  elapse(HOUR);
  bag.run(use);
  assert.deepEqual(used, []);

  bag.toggle("starf-berry");
  bag.finish();
  elapse(HOUR);
  open().run(use);
  assert.deepEqual(used, []);
  assert.equal(open().snapshot().nextAt, 0);
});

test("浏览器存储写满后，本页也只在到期时使用一次", () => {
  const { open, elapse, blockWrites } = fixture();
  const bag = open();
  bag.edit();
  bag.toggle("starf-berry");
  bag.finish();
  blockWrites();
  elapse(HOUR);
  const used = [];
  bag.run(key => used.push(key));
  bag.run(key => used.push(key));
  assert.deepEqual(used, ["starf-berry"]);
});
