const { test } = require("node:test");
const assert = require("node:assert/strict");
const pacing = require("../roam-pacing.js");

const NOW = new Date(2026, 11, 2, 12, 0, 0).getTime();

function memory(initial) {
  let text = initial == null ? null : JSON.stringify(initial);
  return {
    getItem: () => text,
    setItem: (_key, value) => { text = value; },
  };
}

test("load：缺失时创建人设并持久化，损坏时回退", () => {
  const store = memory();
  const state = pacing.load(store, NOW);
  assert.equal(state.version, 1);
  assert.equal(state.day.date, pacing.localDate(NOW));
  assert.ok(state.persona.paceMs >= 4000 && state.persona.paceMs <= 9000);
  assert.ok(state.persona.patience >= 6 && state.persona.patience <= 12);
  assert.ok(state.persona.breakiness >= 0.3 && state.persona.breakiness <= 0.7);
  assert.ok(state.persona.appetite >= 0.3 && state.persona.appetite <= 0.7);
  assert.equal(state.energy, 0.75);
  assert.equal(state.draws, 0);

  pacing.save(store, state);
  const again = pacing.load(store, NOW);
  assert.equal(again.seed, state.seed);
  assert.deepEqual(again.persona, state.persona);

  const broken = memory();
  broken.setItem(pacing.KEY, "not json");
  const fallback = pacing.load(broken, NOW);
  assert.equal(fallback.version, 1);
  assert.ok(Number.isFinite(fallback.seed));
});

test("stopAtMs：关闭/无效/已过点返回 null，未到返回当天时刻", () => {
  assert.equal(pacing.stopAtMs(NOW, { enabled: false, time: "23:30" }), null);
  assert.equal(pacing.stopAtMs(NOW, { enabled: true, time: "25:00" }), null);
  const evening = new Date(2026, 11, 2, 23, 30, 0, 0).getTime();
  assert.equal(pacing.stopAtMs(NOW, { enabled: true, time: "23:30" }), evening);
  const late = new Date(2026, 11, 2, 23, 45, 0, 0).getTime();
  assert.equal(pacing.stopAtMs(late, { enabled: true, time: "23:30" }), null);
});

test("sessionStopAt：当天已收工后手动再开始不自动收工", () => {
  const state = pacing.createState(5, NOW);
  const evening = new Date(2026, 11, 2, 23, 30, 0, 0).getTime();
  state.day.stopped = true;
  assert.equal(pacing.sessionStopAt(state, NOW, { enabled: true, time: "23:30" }), null);
  state.day.stopped = false;
  assert.equal(pacing.sessionStopAt(state, NOW, { enabled: true, time: "23:30" }), evening);
});

test("beginSession：重置连续失败、跨天重置当天状态，且不修改输入", () => {
  const old = pacing.createState(7, new Date(2026, 11, 1, 22, 0).getTime());
  old.streak = 9;
  old.day.restarts = 12;
  old.energy = 0.2;
  old.energyAt = new Date(2026, 11, 1, 23, 0).getTime();
  const at = new Date(2026, 11, 2, 9, 0).getTime();
  const next = pacing.beginSession(old, at);
  assert.equal(next.streak, 0);
  assert.equal(next.day.restarts, 0);
  assert.equal(next.day.date, pacing.localDate(at));
  assert.ok(next.energy > old.energy);
  assert.equal(old.streak, 9);
});

test("decide：固定状态可复现，且不原地修改输入", () => {
  const state = pacing.createState(1234, NOW);
  const ctx = { stopAtMs: null, remainingWild: 4 };
  const a = pacing.decide(state, ctx, NOW);
  const b = pacing.decide(state, ctx, NOW);
  assert.deepEqual(a, b);
  assert.notEqual(a.state, state);
  assert.equal(state.draws, 0);
});

test("decide：每场消耗精力，离线按分钟恢复并夹紧", () => {
  const state = pacing.createState(99, NOW);
  state.energy = 0.75;
  const low = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
  assert.ok(low.state.energy < 0.75 && low.state.energy >= 0.12);

  const tired = pacing.createState(99, NOW);
  tired.energy = 0.12;
  tired.energyAt = NOW - 60 * 60 * 1000;
  const recovered = pacing.decide(tired, { stopAtMs: null, remainingWild: 3 }, NOW);
  assert.ok(recovered.state.energy > 0.12 && recovered.state.energy <= 0.95);
});

test("decide：重开延迟在 2–190 秒，低精力总体更慢", () => {
  function delays(energy) {
    const values = [];
    for (let seed = 1; seed <= 200; seed++) {
      const state = pacing.createState(seed, NOW);
      state.energy = energy;
      const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
      if (action.action === "restart") values.push(action.delayMs);
    }
    return values;
  }
  const fast = delays(0.9);
  const slow = delays(0.2);
  assert.ok(fast.length > 0 && slow.length > 0);
  assert.ok(fast.every((ms) => ms >= 2000 && ms <= 190000));
  assert.ok(slow.every((ms) => ms >= 2000 && ms <= 190000));
  const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  assert.ok(median(slow) > median(fast));
});

test("decide：连续失败超过耐心后长休息明显增多", () => {
  function longBreaks(streak) {
    let count = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = pacing.createState(seed, NOW);
      state.streak = streak;
      const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
      if (action.action === "pause" && action.kind === "long") count += 1;
    }
    return count;
  }
  assert.ok(longBreaks(20) > longBreaks(0));
});

test("decide：收工只在窗口内可能，过点必收工，关闭永不收工", () => {
  const far = pacing.decide(pacing.createState(1, NOW), { stopAtMs: NOW + 3600000, remainingWild: 1 }, NOW);
  assert.notEqual(far.action.action, "end");

  for (let seed = 1; seed <= 20; seed++) {
    const passed = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: NOW - 1000, remainingWild: 1 }, NOW);
    assert.equal(passed.action.action, "end");
    assert.equal(passed.action.reason, "daily-stop");
  }

  let ends = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const near = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: NOW + 10 * 60000, remainingWild: 1 }, NOW);
    if (near.action.action === "end") ends += 1;
  }
  assert.ok(ends > 0 && ends < 100);

  for (let seed = 1; seed <= 100; seed++) {
    const open = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: null, remainingWild: 1 }, NOW);
    assert.notEqual(open.action.action, "end");
  }
});

test("decide：继续本关不超过剩余野外，剩余为 0 时不会 linger，停顿时长有界", () => {
  const lingers = [];
  const pauses = { short: [], long: [] };
  for (let seed = 1; seed <= 400; seed++) {
    const state = pacing.createState(seed, NOW);
    state.streak = seed % 15;
    const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 5 }, NOW);
    if (action.action === "linger") lingers.push(action);
    if (action.action === "pause") pauses[action.kind].push(action.pauseMs);
  }
  assert.ok(lingers.length > 0);
  assert.ok(lingers.every((a) => a.extraBattles >= 1 && a.extraBattles <= 5));
  assert.ok(lingers.every((a) => a.maxMs === 8 * 60000 && a.delayMs >= 2000));
  assert.ok(pauses.short.length > 0 && pauses.long.length > 0);
  assert.ok(pauses.short.every((ms) => ms >= 20000 && ms <= 80000));
  assert.ok(pauses.long.every((ms) => ms >= 120000 && ms <= 360000));

  for (let seed = 1; seed <= 200; seed++) {
    const { action } = pacing.decide(pacing.createState(seed, NOW), { stopAtMs: null, remainingWild: 0 }, NOW);
    assert.notEqual(action.action, "linger");
  }
});

test("decide：选择长休息后连续失败计数清零", () => {
  let found = null;
  for (let seed = 1; seed <= 300 && !found; seed++) {
    const state = pacing.createState(seed, NOW);
    state.streak = state.persona.patience + 5;
    const result = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
    if (result.action.action === "pause" && result.action.kind === "long") found = result;
  }
  assert.ok(found, "应至少抽到一次长休息");
  assert.equal(found.state.streak, 0);
});

test("decide：跨午夜的过期收工时间不会污染第二天的 stopped", () => {
  const late = new Date(2026, 11, 2, 23, 0).getTime();
  const now = new Date(2026, 11, 3, 0, 7).getTime();
  const stale = new Date(2026, 11, 2, 23, 30).getTime();
  const result = pacing.decide(pacing.createState(3, late), { stopAtMs: stale, remainingWild: 1 }, now);
  assert.equal(result.action.action, "end");
  assert.equal(result.state.day.date, pacing.localDate(now));
  assert.equal(result.state.day.stopped, false);
  assert.equal(
    pacing.sessionStopAt(result.state, now, { enabled: true, time: "23:30" }),
    new Date(2026, 11, 3, 23, 30).getTime(),
  );
});

test("stopReason：收工时间、时间上限与不限", () => {
  assert.equal(
    pacing.stopReason({ stopAtMs: NOW - 1, startedAt: NOW - 1000, minutes: 0 }, NOW),
    "daily-stop",
  );
  assert.equal(
    pacing.stopReason({ stopAtMs: null, startedAt: NOW - 61 * 60000, minutes: 60 }, NOW),
    "timeout",
  );
  assert.equal(
    pacing.stopReason({ stopAtMs: null, startedAt: NOW - 61 * 60000, minutes: 0 }, NOW),
    null,
  );
  assert.equal(
    pacing.stopReason({ stopAtMs: NOW + 1, startedAt: NOW, minutes: 0 }, NOW),
    null,
  );
});

test("draws：持久化后刷新继续递增，不回到同一串随机数", () => {
  const store = memory();
  const state = pacing.load(store, NOW);
  const first = pacing.decide(state, { stopAtMs: null, remainingWild: 2 }, NOW);
  assert.equal(first.state.draws, 1);
  pacing.save(store, first.state);
  const again = pacing.load(store, NOW);
  assert.equal(again.draws, 1);
  const second = pacing.decide(again, { stopAtMs: null, remainingWild: 2 }, NOW);
  assert.equal(second.state.draws, 2);
});

test("decide：跨天重置当天状态，但保留人设与 seed", () => {
  const late = new Date(2026, 11, 1, 22, 0).getTime();
  const at = new Date(2026, 11, 2, 9, 0).getTime();
  const state = pacing.createState(3, late);
  state.day.restarts = 9;
  const result = pacing.decide(state, { stopAtMs: null, remainingWild: 2 }, at);
  assert.equal(result.state.day.date, pacing.localDate(at));
  assert.equal(result.state.day.restarts, 1);
  assert.equal(result.state.streak, 1);
  assert.equal(result.state.seed, state.seed);
  assert.deepEqual(result.state.persona, state.persona);
});

test("decide：重开是主行为，长休息很少", () => {
  let restart = 0;
  let long = 0;
  let total = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const state = pacing.createState(seed, NOW);
    state.streak = seed % 30;
    state.energy = 0.15 + (seed % 10) * 0.08;
    const { action } = pacing.decide(state, { stopAtMs: null, remainingWild: 3 }, NOW);
    total += 1;
    if (action.action === "restart") restart += 1;
    if (action.action === "pause" && action.kind === "long") long += 1;
  }
  assert.ok(restart / total >= 0.6);
  assert.ok(long / total <= 0.1);
});

test("decide：90 秒战斗循环下约 20 次重开/小时", () => {
  const battleMs = 90000;
  let now = NOW;
  let state = pacing.beginSession(pacing.createState(7, now), now);
  let restarts = 0;
  const end = now + 4 * 3600 * 1000;
  while (now < end) {
    const result = pacing.decide(state, { stopAtMs: null, remainingWild: 4 }, now);
    state = result.state;
    const action = result.action;
    if (action.action === "end") break;
    if (action.action === "restart") {
      restarts += 1;
      now += action.delayMs + battleMs;
    } else if (action.action === "linger") {
      now += action.delayMs + action.extraBattles * battleMs;
    } else if (action.action === "pause") {
      now += action.pauseMs;
    }
  }
  const rate = restarts / ((now - NOW) / 3600000);
  assert.ok(rate >= 16 && rate <= 26, `rate=${rate}`);
});

test("targetRate：保护强度映射休息占比与频率", () => {
  assert.equal(Math.round(pacing.targetRate(75, 90000)), 21);
  assert.equal(Math.round(pacing.targetRate(0, 90000)), 36);
  assert.equal(Math.round(pacing.targetRate(100, 90000)), 16);
  assert.equal(Math.round(pacing.targetRate(75, 0)), 21);
  assert.equal(pacing.DEFAULT_CYCLE_MS, 90000);
});

test("cycleEstimate：中位数、空与非法值", () => {
  assert.equal(pacing.cycleEstimate([]), null);
  assert.equal(pacing.cycleEstimate([90000]), 90000);
  assert.equal(pacing.cycleEstimate([80000, 100000, 90000]), 90000);
  assert.equal(pacing.cycleEstimate([-1, 0, "x", 60000]), 60000);
});

test("recentRate：只统计最近 60 分钟", () => {
  const state = pacing.createState(1, NOW);
  state.recentRestarts = [NOW - 1000, NOW - 59 * 60000, NOW - 61 * 60000, NOW + 1000];
  assert.equal(pacing.recentRate(state, NOW), 2);
});

test("load：旧状态没有 recentRestarts 时补空数组并保留人设", () => {
  const old = pacing.createState(9, NOW);
  delete old.recentRestarts;
  const store = memory(old);
  const loaded = pacing.load(store, NOW);
  assert.deepEqual(loaded.recentRestarts, []);
  assert.equal(loaded.seed, old.seed);
  assert.deepEqual(loaded.persona, old.persona);
});

test("liveStopAt：运行中改收工时间的规则", () => {
  const now = new Date(2026, 11, 2, 10, 0, 0).getTime();
  const started = new Date(2026, 11, 2, 9, 0, 0).getTime();
  const later = new Date(2026, 11, 2, 23, 30, 0).getTime();
  assert.equal(pacing.liveStopAt(now, started, { enabled: false, time: "23:30" }), null);
  assert.equal(pacing.liveStopAt(now, started, { enabled: true, time: "23:30" }), later);
  assert.equal(pacing.liveStopAt(now, started, { enabled: true, time: "09:30" }), now);
  assert.equal(
    pacing.liveStopAt(now, new Date(2026, 11, 2, 10, 0, 0).getTime(), { enabled: true, time: "09:30" }),
    null,
  );
});

test("decide：实际频率高于目标时更愿意休息", () => {
  function pauses(busy) {
    let count = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = pacing.createState(seed, NOW);
      if (busy) {
        state.recentRestarts = Array.from({ length: 30 }, (_, i) => NOW - i * 60000);
      }
      const { action } = pacing.decide(
        state,
        { stopAtMs: null, remainingWild: 3, targetPerHour: 10 },
        NOW,
      );
      if (action.action === "pause") count += 1;
    }
    return count;
  }
  assert.ok(pauses(true) > pauses(false));
});

test("decide：记录重开时间并清理过期记录", () => {
  const state = pacing.createState(3, NOW);
  state.recentRestarts = [NOW - 61 * 60000];
  const result = pacing.decide(state, { stopAtMs: null, remainingWild: 3, targetPerHour: 60 }, NOW);
  assert.ok(result.state.recentRestarts.every((at) => NOW - at < 3600000));
  if (result.action.action === "restart") {
    assert.ok(result.state.recentRestarts.includes(NOW));
  }
});

test("decide：保护 75 时按 90 秒循环收敛到约 20 次/小时", () => {
  const cycleMs = 90000;
  const target = pacing.targetRate(75, cycleMs);
  let now = NOW;
  let state = pacing.beginSession(pacing.createState(7, now), now);
  let restarts = 0;
  const end = now + 4 * 3600 * 1000;
  while (now < end) {
    const result = pacing.decide(
      state,
      { stopAtMs: null, remainingWild: 4, targetPerHour: target },
      now,
    );
    state = result.state;
    const action = result.action;
    if (action.action === "end") break;
    if (action.action === "restart") {
      restarts += 1;
      now += action.delayMs + cycleMs;
    } else if (action.action === "linger") {
      now += action.delayMs + action.extraBattles * cycleMs;
    } else if (action.action === "pause") {
      now += action.pauseMs;
    }
  }
  const rate = restarts / ((now - NOW) / 3600000);
  assert.ok(rate >= 15 && rate <= 27, `rate=${rate}`);
});

test("sampleCleanCycle：只采干净、同章节、10 秒–10 分钟的周期", () => {
  const prev = { cleanCycle: true, lastRestartAt: NOW - 60000, lastRestartChapter: 15 };
  assert.equal(pacing.sampleCleanCycle([], prev, NOW, 15).sampled, true);
  assert.deepEqual(pacing.sampleCleanCycle([], prev, NOW, 15).samples, [60000]);
  assert.equal(pacing.sampleCleanCycle([], { ...prev, cleanCycle: false }, NOW, 15).sampled, false);
  assert.equal(pacing.sampleCleanCycle([], { ...prev, lastRestartChapter: 14 }, NOW, 15).sampled, false);
  assert.equal(pacing.sampleCleanCycle([], { ...prev, lastRestartAt: NOW - 5000 }, NOW, 15).sampled, false);
  assert.equal(pacing.sampleCleanCycle([], { ...prev, lastRestartAt: NOW - 11 * 60000 }, NOW, 15).sampled, false);
  assert.deepEqual(pacing.sampleCleanCycle([1, 2, 3, 4, 5], prev, NOW, 15).samples, [2, 3, 4, 5, 60000]);
});

test("decide：停顿/继续本章不记录重开", () => {
  let found = false;
  for (let seed = 1; seed <= 300; seed++) {
    const state = pacing.createState(seed, NOW);
    state.recentRestarts = Array.from({ length: 30 }, (_, i) => NOW - 1000 - i * 60000);
    const result = pacing.decide(state, { stopAtMs: null, remainingWild: 3, targetPerHour: 10 }, NOW);
    const action = result.action;
    if (action.action === "pause" || action.action === "linger") {
      found = true;
      assert.ok(!result.state.recentRestarts.includes(NOW));
    }
  }
  assert.ok(found);
});

test("beginSession：清理 60 分钟外并限制 200 条", () => {
  const state = pacing.createState(1, NOW);
  state.recentRestarts = [NOW - 61 * 60000, ...Array.from({ length: 250 }, (_, i) => NOW - i * 1000)];
  const next = pacing.beginSession(state, NOW);
  assert.ok(next.recentRestarts.length <= 200);
  assert.ok(next.recentRestarts.every((at) => NOW - at < 3600000));
  assert.ok(!next.recentRestarts.includes(NOW - 61 * 60000));
});
