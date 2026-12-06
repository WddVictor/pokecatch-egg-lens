const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create, pickConditions } = require("../dex-weather.js");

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

test("dex weather：丢弃其它章节的天气快照", () => {
  assert.deepEqual(pickConditions({ snapshot: { weather: "rain" }, snapshotChapter: 5, chapter: 7 }), {});
  assert.deepEqual(pickConditions({ snapshot: { weather: "rain" }, snapshotChapter: 7, chapter: 7 }), { weather: "rain" });
  assert.deepEqual(pickConditions({ snapshot: null, snapshotChapter: null, chapter: 7 }), {});
});
