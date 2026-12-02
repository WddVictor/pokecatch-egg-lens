const { test } = require("node:test");
const assert = require("node:assert/strict");
const roamModule = require("../roam.js");

const NAMES = {
  243: "雷公", 244: "炎帝", 245: "水君",
  380: "拉帝亚斯", 381: "拉帝欧斯", 481: "艾姆利多",
  641: "龙卷云", 642: "雷电云",
};
const pokemon = Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, { name }]));
const chapters = Array.from({ length: 90 }, (_, index) => ({
  name: `第${index}章`,
  region: index < 14 ? "kanto" : index < 31 ? "johto" : index < 48 ? "hoenn" : index < 66 ? "sinnoh" : "unova",
}));
const roam = roamModule.create({ pokemon, chapters });
const NOW = Date.UTC(2026, 11, 2, 12, 0);

function baseSave() {
  return {
    adv: { chapter: 15, unlocked: 83, badges: ["Maître Johto"], battle: null },
    roam: {
      at: {
        243: { ch: 15, until: NOW + 60e3 },
        244: { ch: 20, until: NOW + 120e3 },
        245: { ch: 14, until: NOW - 1 },
      },
      caught: [],
    },
    dex: {},
    legTries: {},
    mons: [],
  };
}

function saveWith(patch = {}) {
  const base = baseSave();
  return {
    ...base,
    ...patch,
    adv: { ...base.adv, ...(patch.adv || {}) },
    roam: { ...base.roam, ...(patch.roam || {}) },
  };
}

test("analyze：按徽章解锁、当前章节、换章与到期", () => {
  const info = roam.analyze(baseSave(), NOW);
  assert.equal(info.unlocked.length, 3);
  const byId = info.byId;

  const raikou = byId.get(243);
  assert.equal(raikou.name, "雷公");
  assert.equal(raikou.status, "here");
  assert.equal(raikou.remainMs, 60e3);
  assert.equal(raikou.chapterLabel, "城都 · 第2章");

  const entei = byId.get(244);
  assert.equal(entei.status, "away");
  assert.equal(entei.chapterLabel, "城都 · 第7章");

  assert.equal(byId.get(245).status, "expired");
  assert.equal(byId.get(380).status, "locked");
  assert.equal(byId.get(380).unlock, "Maître Hoenn");
  assert.equal(byId.get(243).weatherName, "雷雨");
});

test("analyze：dex 或 roam.caught 都算已捕获", () => {
  assert.equal(roam.analyze(saveWith({ roam: { caught: [243] } }), NOW).byId.get(243).status, "caught");
  assert.equal(roam.analyze(saveWith({ dex: { 243: 1 } }), NOW).byId.get(243).status, "caught");
});

test("analyze：章号按地区重新编号", () => {
  const info = roam.analyze(baseSave(), NOW);
  assert.equal(roam.chapterInfo(83).label, "合众 · 第18章");
  assert.equal(info.byId.get(243).chapterNo, 2);
});

test("captureRate：基础 4%，蔓莓果 5%，金色蔓莓果 6%", () => {
  assert.equal(roam.captureRate(baseSave(), NOW).rate, 0.04);
  assert.equal(roam.captureRate(saveWith({ buffs: { capture: { key: "razz-berry", until: NOW + 1000 } } }), NOW).rate, 0.05);
  const golden = roam.captureRate(
    saveWith({ buffs: { capture: { key: "golden-razz-berry", until: NOW + 1000 } } }),
    NOW,
  );
  assert.equal(golden.rate, 0.06);
  assert.equal(golden.berry, "金色蔓莓果");
  assert.equal(roam.captureRate(
    saveWith({ buffs: { capture: { key: "golden-razz-berry", until: NOW - 1 } } }),
    NOW,
  ).rate, 0.04);
});

test("snapshot：battle.roam 与敌方 id 都能识别，并读取尝试次数", () => {
  const battle = saveWith({ adv: { battle: { kind: "wild", roam: 243, enemies: [{ id: 243 }] } } });
  assert.equal(roam.snapshot(battle, 243).battleRoam, true);
  assert.equal(roam.snapshot(battle, 244).battleRoam, false);

  const enemyOnly = saveWith({ adv: { battle: { kind: "wild", enemies: [{ id: 243 }] } } });
  assert.equal(roam.snapshot(enemyOnly, 243).battleRoam, true);

  const pending = saveWith({ legTries: { 243: 4 } });
  assert.equal(roam.snapshot(pending, 243).pendingTries, 4);

  const caught = saveWith({ mons: [{ id: 243, tries: 9 }], roam: { caught: [243] } });
  assert.equal(roam.snapshot(caught, 243).monTries, 9);
  assert.equal(roam.tries(caught, 243).total, 9);

  const packed = saveWith({ mz: { m: [["u", 243, 100, 0, 0, 0, 0, { tries: 6 }]] } });
  assert.equal(roam.snapshot(packed, 243).monTries, 6);
});

test("next：等待、遭遇，确认一次后重开", () => {
  const save = baseSave();
  const waiting = roam.next(save, 243, { startedAt: NOW }, NOW);
  assert.equal(waiting.action, "wait");
  assert.equal(waiting.phase, "hunting");

  const battleSave = saveWith({ adv: { battle: { kind: "wild", roam: 243, enemies: [{ id: 243 }] } } });
  const battle = roam.next(battleSave, 243, { startedAt: NOW }, NOW);
  assert.equal(battle.action, "battle");
  assert.equal(battle.prev.sawBattle, true);

  const restart = roam.next(save, 243, battle.prev, NOW);
  assert.equal(restart.action, "restart");
  assert.equal(restart.prev.attempts, 1);
  assert.equal(restart.prev.sawBattle, false);
});

test("next：战斗结束后目标换章/到期，不再计一次重开", () => {
  const afterBattle = { startedAt: NOW, sawBattle: true, gonePolls: 1 };
  const moved = roam.next(
    saveWith({ roam: { at: { 243: { ch: 20, until: NOW + 60e3 } } } }),
    243,
    afterBattle,
    NOW,
  );
  assert.equal(moved.action, "navigate");
  assert.equal(moved.chapter, 20);
  assert.equal(moved.prev.attempts, 0);

  const expired = roam.next(
    saveWith({ roam: { at: { 243: { ch: 15, until: NOW - 1 } } } }),
    243,
    afterBattle,
    NOW,
  );
  assert.equal(expired.action, "stop");
  assert.equal(expired.reason, "expired");
  assert.equal(expired.prev.attempts, 0);
});

test("next：抓到、换章、到期、无位置、未解锁", () => {
  assert.equal(roam.next(saveWith({ roam: { caught: [243] } }), 243, {}, NOW).action, "caught");
  const moved = roam.next(
    saveWith({ roam: { at: { 243: { ch: 20, until: NOW + 60e3 } } } }),
    243,
    {},
    NOW,
  );
  assert.equal(moved.action, "navigate");
  assert.equal(moved.chapter, 20);
  assert.equal(roam.next(saveWith({ roam: { at: { 243: { ch: 15, until: NOW - 1 } } } }), 243, {}, NOW).reason, "expired");
  assert.equal(roam.next(saveWith({ roam: { at: {} } }), 243, {}, NOW).reason, "no-target");
  assert.equal(roam.next(saveWith({ adv: { badges: [] } }), 243, {}, NOW).reason, "locked");
});

test("canStart：换章可自动前往，到期/锁定/捕获不可", () => {
  assert.equal(roam.canStart(baseSave(), 243, NOW).ok, true);
  assert.equal(roam.canStart(
    saveWith({ adv: { battle: { kind: "wild", roam: 243, enemies: [{ id: 243 }] } } }),
    243,
    NOW,
  ).ok, true);

  const away = roam.canStart(
    saveWith({ roam: { at: { 243: { ch: 20, until: NOW + 60e3 } } } }),
    243,
    NOW,
  );
  assert.equal(away.ok, true);
  assert.equal(away.navigate, true);

  assert.equal(roam.canStart(
    saveWith({ roam: { at: { 243: { ch: 20, until: NOW - 1 } } } }),
    243,
    NOW,
  ).ok, false);
  assert.equal(roam.canStart(saveWith({ adv: { badges: [] } }), 243, NOW).ok, false);
  assert.equal(roam.canStart(saveWith({ roam: { caught: [243] } }), 243, NOW).ok, false);
});

test("next：尝试上限、时间上限与确认轮数", () => {
  const battlePrev = { startedAt: NOW, sawBattle: true, gonePolls: 1, attempts: 2 };
  const maxed = roam.next(baseSave(), 243, battlePrev, NOW, { maxAttempts: 3 });
  assert.equal(maxed.action, "stop");
  assert.equal(maxed.reason, "max-attempts");
  assert.equal(maxed.prev.attempts, 3);

  const timed = roam.next(baseSave(), 243, { startedAt: NOW - 1000 }, NOW, { maxMs: 500 });
  assert.equal(timed.action, "stop");
  assert.equal(timed.reason, "timeout");

  const p1 = roam.next(baseSave(), 243, { startedAt: NOW, sawBattle: true, gonePolls: 0 }, NOW, { confirmPolls: 3 });
  assert.equal(p1.action, "wait");
  const p2 = roam.next(baseSave(), 243, p1.prev, NOW, { confirmPolls: 3 });
  assert.equal(p2.action, "wait");
  const p3 = roam.next(baseSave(), 243, p2.prev, NOW, { confirmPolls: 3 });
  assert.equal(p3.action, "restart");
});

test("state：把存档状态归成 UI 需要的几类", () => {
  assert.equal(roam.state(baseSave(), 243, NOW).kind, "here");
  assert.equal(roam.state(baseSave(), 244, NOW).kind, "away");
  assert.equal(roam.state(baseSave(), 245, NOW).kind, "expired");
  assert.equal(roam.state(baseSave(), 380, NOW).kind, "locked");
  assert.equal(roam.state(saveWith({ roam: { caught: [243] } }), 243, NOW).kind, "caught");
  assert.equal(roam.state(
    saveWith({ adv: { battle: { kind: "wild", roam: 243, enemies: [{ id: 243 }] } } }),
    243,
    NOW,
  ).kind, "battle");
});

test("formatDuration：分秒、小时与到期", () => {
  assert.equal(roam.formatDuration(90e3), "1:30");
  assert.equal(roam.formatDuration(3_600_000), "1:00:00");
  assert.equal(roam.formatDuration(0), "已到期");
  assert.equal(roam.formatDuration(null), "—");
});

test("wildCount：wildN 优先、缺失回退 stats.battles、0 有效", () => {
  assert.equal(roam.wildCount({ wildN: 42, stats: { battles: 7 } }), 42);
  assert.equal(roam.wildCount({ stats: { battles: 7 } }), 7);
  assert.equal(roam.wildCount({ wildN: 0, stats: { battles: 7 } }), 0);
  assert.equal(roam.wildCount(null), 0);
});

test("remainingWildNodes：只数当前节点之后的野外节点", () => {
  const nodes = [
    { type: "wild" }, { type: "roamer" }, { type: "wild" },
    { type: "gym" }, { type: "wild" },
  ];
  assert.equal(roam.remainingWildNodes({ adv: { node: 1, nodes } }), 2);
  assert.equal(roam.remainingWildNodes({ adv: { node: 4, nodes } }), 0);
  assert.equal(roam.remainingWildNodes({}), 0);
});

test("hasBattle：普通野外战与游走战都算战斗", () => {
  assert.equal(roam.hasBattle({ adv: { battle: { kind: "wild" } } }), true);
  assert.equal(roam.hasBattle({ adv: { battle: { kind: "wild", roam: 243 } } }), true);
  assert.equal(roam.hasBattle({ adv: { battle: null } }), false);
  assert.equal(roam.hasBattle({}), false);
  assert.equal(roam.hasBattle(null), false);
});

test("lingerDone：场数、超时、换章、节点走完都结束 linger", () => {
  const linger = {
    startWild: 10, extraBattles: 3, startedAt: 1000, maxMs: 60000, chapter: 15,
  };
  const base = { adv: { chapter: 15, node: 2, nodes: [{}, {}, {}, {}, {}] }, wildN: 11 };
  assert.equal(roam.lingerDone(linger, base, 2000), false);
  assert.equal(roam.lingerDone(linger, { ...base, wildN: 13 }, 2000), true);
  assert.equal(roam.lingerDone(linger, base, 61000), true);
  assert.equal(roam.lingerDone(linger, { ...base, adv: { ...base.adv, chapter: 16 } }, 2000), true);
  assert.equal(roam.lingerDone(linger, { ...base, adv: { ...base.adv, node: 4 } }, 2000), true);
});

test("awayTarget：窗口内换章返回目标，其余返回 null", () => {
  const moved = saveWith({ roam: { at: { 243: { ch: 20, until: NOW + 60e3 } } } });
  const target = roam.awayTarget(moved, 243, NOW);
  assert.ok(target);
  assert.equal(target.chapter, 20);
  assert.equal(target.chapterLabel, "城都 · 第7章");

  assert.equal(roam.awayTarget(baseSave(), 243, NOW), null);
  assert.equal(roam.awayTarget(
    saveWith({ roam: { at: { 243: { ch: 20, until: NOW - 1 } } } }),
    243,
    NOW,
  ), null);
  assert.equal(roam.awayTarget(saveWith({ roam: { caught: [243] } }), 243, NOW), null);
  assert.equal(roam.awayTarget(null, 243, NOW), null);
});
