const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const { pokemon: battlePokemon } = require("../battle-data.js");
const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("recommendPanel：两个 tab、单页双结果和紧凑队伍", () => {
  const idle = components.recommendPanel({
    tab: "candy", status: "idle", context: null, result: null, at: null,
  });
  assert.match(idle, /data-rec-tab="candy"/);
  assert.match(idle, /data-rec-tab="bloc"/);
  assert.match(idle, /data-rec-tab="under"/);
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

test("地下通道标签显示已出发队伍和层数", () => {
  const html = components.recommendPanel({
    tab: "under",
    status: "computing",
    squads: [{ bay: 0, members: [9, 25, 6, 149], floor: 1, result: 4, status: "running" }],
    nameOf: (id) => ({ 9: "水箭龟", 25: "皮卡丘", 6: "喷火龙", 149: "快龙" })[id],
  });
  assert.match(html, /data-rec-tab="under"[^>]*aria-pressed="true"/);
  assert.match(html, /最终到达 4 层/);
  assert.match(html, /<summary>水箭龟、皮卡丘等 4 只<\/summary>/);
  assert.match(html, /水箭龟、皮卡丘、喷火龙、快龙/);
  assert.doesNotMatch(html, /data-rec-refresh|data-rec-fill|data-rec-section="candy"/);
});

test("地下通道在已出发队伍旁展示模拟推荐和比较数据", () => {
  const html = components.recommendPanel({
    tab: "under",
    squads: [{ bay: 1, members: [9], floor: 40, result: 110, status: "running" }],
    nameOf: id => id === 9 ? "水箭龟" : "<皮卡丘>",
    prediction: {
      bays: [{ bay: 0, theme: "熔岩洞窟" }], bay: 0, starts: [1, 25], start: 25, status: "done",
      result: {
        theme: "熔岩洞窟", start: 25, seeds: Array(40).fill("seed"),
        recommended: { team: [{ id: 25, level: 100, rank: 2, shiny: true }], median: 338, p10: 321, p90: 351 },
        current: { team: [{ id: 9, level: 100 }], median: 305, p10: 290, p90: 310 },
      },
    },
  });
  assert.match(html, /计算推荐/);
  assert.match(html, /最终到达 110 层/);
  assert.match(html, /338 层.*321–351 层/);
  assert.match(html, /305 层/);
  assert.match(html, /40 局/);
  assert.match(html, /&lt;皮卡丘&gt;/);
});

test("占用中的地下槽位按记录设置对比游戏层数、原队模拟和推荐模拟", () => {
  const html = components.recommendPanel({
    tab: "under",
    squads: [{ bay: 0, members: [9], floor: 50, result: 110, status: "running" }],
    nameOf: id => battlePokemon[id]?.name || `#${id}`,
    prediction: {
      bays: [{ bay: 0, theme: "普通坑道", occupied: true }], bay: 0, starts: [25], start: 25, occupied: true,
      result: {
        theme: "普通坑道", start: 25, seeds: Array(40).fill("seed"), actual: { floor: 110, recalled: false },
        current: { team: [{ id: 9, level: 100 }], median: 105, p10: 90, p90: 115 },
        recommended: { team: [{ id: 72481, level: 100 }], median: 120, p10: 100, p90: 135 },
      },
    },
  });
  assert.match(html, /槽位 1 · 普通坑道 · 已出发/);
  assert.match(html, /data-under-start disabled/);
  assert.match(html, /游戏记录.*最终到达 110 层/);
  assert.match(html, /已出发队伍 · 模拟.*中位数 105 层/);
  assert.match(html, /推荐队 · 模拟.*中位数 120 层/);
  assert.match(html, /超级班基拉斯/);
  assert.doesNotMatch(html, /#72481|出发前估计/);
});

test("剩余槽位提供双目标和所选方案逐槽填入入口", () => {
  const rewards = { shards: 31.5, money: 8000, geodes: [1, 0, 0, 0, 0], fossils: 0, plates: 0, items: {} };
  const slot = { bay: 1, theme: "熔岩洞窟", start: 25, median: 110, p10: 99, p90: 120, rewards,
    team: [25, 7, 6].map(id => ({ id, level: 100 })) };
  const plan = { slots: [slot], peakMedian: 110, recordChance: 0.75, rewards };
  const html = components.recommendPanel({ tab: "under", nameOf: id => `#${id}`, squads: [],
    remaining: { empty: 2, mode: "loot", setup: "missing", result: { record: 100, remaining: 1, samples: 40,
      available: [0, 1], unavailable: [], cache: { reused: 518, simulated: 175 }, plans: { climb: plan, loot: plan } } } });
  assert.match(html, /计算剩余槽位/);
  assert.match(html, /data-under-setup[^>]*>安装本地模拟器/);
  assert.match(html, /aria-pressed="true"[^>]*>总收益|data-under-mode="loot"[^>]*aria-pressed="true"/);
  assert.match(html, /31\.5 碎片/);
  assert.match(html, /已复用 518 局.*本次模拟 175 局/);
  assert.match(html, /槽位 2.*data-under-fill="1"/);
  assert.doesNotMatch(html, /data-under-fill="0"/);
});

test("本地模拟器已就绪时隐藏安装入口，显示当前阶段的实际完成局数", () => {
  const options = { tab: "under", nameOf: id => `#${id}`, squads: [] };
  const remaining = { empty: 2, mode: "climb", setup: "ready", status: "computing",
    progress: { stage: "scout", completed: 12, total: 30, cache: { reused: 9, simulated: 3 } } };
  const html = components.recommendPanel({ ...options, remaining });
  assert.doesNotMatch(html, /安装本地模拟器|data-under-setup/);
  assert.match(html, /初筛.*12\s*\/\s*30\s*局/);
  assert.match(html, /已复用 9 局.*本次模拟 3 局/);
  assert.match(html, /<progress[^>]*value="12"[^>]*max="30"/);
  const unprepared = components.recommendPanel({ ...options, remaining: { ...remaining, status: "idle", setup: "prepare" } });
  assert.match(unprepared, /准备当前游戏版本/);
  assert.doesNotMatch(unprepared, /安装本地模拟器|<progress/);
});
