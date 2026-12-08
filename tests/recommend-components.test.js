const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("recommendPanel：两个 tab、单页双结果和紧凑队伍", () => {
  const idle = components.recommendPanel({
    tab: "candy", status: "idle", context: null, result: null, at: null,
  });
  assert.match(idle, /data-rec-tab="candy"/);
  assert.match(idle, /data-rec-tab="bloc"/);
  assert.doesNotMatch(idle, /data-rec-tab="under"/);
  assert.match(idle, /data-rec-section="candy"/);
  assert.doesNotMatch(idle, /data-rec-section="bloc"/);
  assert.match(idle, /data-rec-refresh/);
  const computing = components.recommendPanel({
    tab: "candy", status: "computing", context: null, result: null, at: null,
  });
  assert.match(computing, /data-rec-spinner/);
  const failed = components.recommendPanel({
    tab: "candy", status: "error", context: null, result: null, at: null, error: "计算失败",
  });
  assert.match(failed, /计算失败/);
  const unavailable = components.recommendPanel({
    tab: "candy", status: "idle", context: null, result: null, at: null, actionable: false,
  });
  assert.doesNotMatch(unavailable, /data-rec-refresh[^>]*disabled/);

  const result = {
    candy: { ok: true, score: 362, team: Array.from({ length: 6 }, (_, i) => ({ uid: `c${i}`, id: 25, name: "皮卡丘", level: 100, rank: 0 })), warnings: [] },
    bloc: { ok: true, team: Array.from({ length: 10 }, (_, i) => ({ uid: `b${i}`, id: 6, name: "喷火龙", level: 100, rank: 1 })), prediction: { step: 2, pct: 40, label: "阶I", allKo: false, items: { "taste-sour": 3, "mystery-candy": 1 } }, warnings: [] },
  };
  const candy = components.recommendPanel({
    tab: "candy",
    status: "ready",
    context: null,
    result,
    current: { candy: { ok: true, score: 161, team: result.candy.team }, bloc: null },
    at: 1000,
  });
  assert.match(candy, /data-rec-section="candy"/);
  assert.doesNotMatch(candy, /data-rec-section="bloc"/);
  assert.match(candy, /data-rec-current-refresh/);
  assert.equal((candy.match(/class="rec-mon"/g) || []).length, 12);
  assert.match(candy, /相对强度 161/);
  assert.match(candy, /相对强度 362/);

  const bloc = components.recommendPanel({
    tab: "bloc",
    status: "ready",
    context: null,
    result,
    current: {
      candy: null,
      bloc: { ok: true, team: result.bloc.team, prediction: { step: 1, pct: 60, label: "Lv.70", allKo: false, items: {} } },
    },
    at: 1000,
  });
  assert.match(bloc, /data-rec-section="bloc"/);
  assert.equal((bloc.match(/class="rec-mon"/g) || []).length, 20);
  assert.equal((bloc.match(/class="rec-prediction"/g) || []).length, 2);
  assert.equal((bloc.match(/class="rec-loot"/g) || []).length, 2);
  assert.match(bloc, /阶I/);

  const fill = components.recommendPanel({
    tab: "candy",
    status: "ready",
    context: { candy: { actionable: true }, bloc: { actionable: true } },
    result,
    current: null,
    fillConfirm: "candy",
    at: 1000,
  });
  assert.match(fill, /data-rec-fill="candy"/);
  assert.match(fill, /data-rec-fill-confirm="candy"/);
  assert.match(fill, /只填队，不开始挑战/);

  const finished = components.recommendPanel({
    tab: "candy",
    status: "ready",
    context: { candy: { type: "fire", blockedReason: "played", actionable: false } },
    result,
    current: { candy: { ...result.candy, score: 161 } },
    fillConfirm: "candy",
  });
  assert.match(finished, /今日已完成/);
  assert.match(finished, /相对强度 161/);
  assert.match(finished, /相对强度 362/);
  assert.doesNotMatch(finished, /data-rec-fill(?:-confirm)?=/);
});
