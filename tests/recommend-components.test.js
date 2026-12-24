const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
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
    tab: "candy", status: "idle", context: null, result: null, at: null,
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

  for (const [output, tab, uid] of [[candy, "candy", "c0"], [bloc, "bloc", "b0"]]) {
    const split = output.indexOf("<details");
    const main = output.slice(0, split);
    const details = output.slice(split);
    assert.doesNotMatch(main, /<details|data-rec-current-refresh/);
    assert.match(main, new RegExp(`data-uid="${uid}"`));
    assert.match(details, /data-rec-current-refresh/);
  }

  const fill = components.recommendPanel({
    tab: "candy",
    status: "ready",
    context: { candy: { canRecommend: true }, bloc: { canRecommend: true } },
    result,
    current: null,
    at: 1000,
  });
  assert.match(fill, /data-rec-fill="candy"/);
  assert.doesNotMatch(fill, /data-rec-fill-confirm|rec-fill-confirm/);

  for (const blockedReason of ["no-day", "run-active"]) {
    const locked = components.recommendPanel({
      tab: "candy", status: "ready",
      context: { candy: { type: "fire", blockedReason, canRecommend: false } },
      result, current: { candy: { ...result.candy, score: 161 } },
    });
    assert.match(locked, /相对强度 161/);
    assert.doesNotMatch(locked, /data-rec-fill=/);
  }
});

function dailyPanel(tab, runs) {
  const day = "2026-12-24";
  const team = Array.from({ length: tab === "candy" ? 6 : 10 }, (_, index) =>
    ({ uid: String(index), id: index + 1, level: 100 }));
  const save = {
    candy: { played: day, runs, last: { day, type: "normal" } },
    bloc: { played: day, runs, last: { day, boss: 143, taste: "atk" } },
  };
  const result = { [tab]: { ok: true, team, order: team.map(mon => mon.uid) } };
  const storage = new Map();
  const confirms = [], filled = [];
  const content = fs.readFileSync(require.resolve("../content.js"), "utf8");
  const context = vm.createContext({
    localDayKey: () => day, document: { querySelector: () => null },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    readSave: () => save, recommendController: { snapshot: () => ({ result }) },
    openingRegisteredMap: false, undergroundPlanStatus: "idle", fillStatus: null,
    openTeamFillDialog: dialog => confirms.push(dialog),
    runTeamFill: async kind => { filled.push(kind); return { count: team.length }; },
    showRecommendToast() {}, renderRecommend() {}, refreshCurrent() {},
  });
  const slice = (from, to) => content.slice(content.indexOf("  function " + from), content.indexOf("  function " + to));
  vm.runInContext(slice("readBossDom(", "recommendSignature(")
    + content.slice(content.indexOf("  function dailyFillResult("), content.indexOf("  function openTeamFillDialog(")), context);
  const render = () => components.recommendPanel({
    tab, status: "ready", context: context.readRecommendContext(save), result,
  });
  return { render, confirms, filled, save, day, show: () => context.showRecommendedFillConfirm(tab) };
}

for (const tab of ["candy", "bloc"]) {
  test(`${tab} 同日挑战记录不限制继续配队，次数交给游戏决定`, () => {
    for (const runs of [undefined, 1, 2, 12]) {
      const fixture = dailyPanel(tab, runs);
      const html = fixture.render();
      assert.match(html, tab === "candy" ? /今日属性 普通/ : /首领 #143/);
      assert.doesNotMatch(html, /今日已完成/);
      assert.ok(html.includes(`data-rec-fill="${tab}"`));
      fixture.show();
      assert.equal(fixture.confirms.length, 1);
      assert.deepEqual(fixture.filled, []);
      fixture.confirms[0].confirm();
      assert.deepEqual(fixture.filled, [tab]);
    }
  });

  test(`${tab} 跨天时不沿用昨天的挑战条件`, () => {
    const fixture = dailyPanel(tab, 1);
    fixture.save[tab].last.day = "2026-12-23";
    assert.doesNotMatch(fixture.render(), /data-rec-fill=/);
    fixture.show();
    assert.deepEqual(fixture.confirms, []);
  });
}

test("糖果填入确认前开始挑战时不会覆盖出场队伍", () => {
  const fixture = dailyPanel("candy", 1);
  fixture.show();
  assert.equal(fixture.confirms.length, 1);
  fixture.save.candy.run = { day: fixture.day, type: "normal", floor: 1 };
  fixture.confirms[0].confirm();
  assert.deepEqual(fixture.filled, []);
  assert.doesNotMatch(fixture.render(), /data-rec-fill=/);
});

test("糖果与方块共用任务条、状态行和后台取消", () => {
  for (const tab of ["candy", "bloc"]) {
    const html = components.recommendPanel({
      tab,
      status: "computing",
      jobs: [{
        id: `${tab}-job`, tab, label: "计算推荐", scope: "今日糖果",
        status: "running", progress: { stage: "sample", completed: 3, total: 10 },
      }],
    });
    assert.match(html, /class="team-view"/);
    assert.match(html, /data-team-jobs/);
    assert.match(html, new RegExp(`data-team-job-view="${tab}-job"`));
    assert.match(html, new RegExp(`data-team-cancel="${tab}"`));
    assert.match(html, /3\/10/);
  }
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
  const roster = html.replace(/<\/?button\b[^>]*>/g, "");
  assert.match(roster, /<summary>水箭龟、皮卡丘等 4 只<\/summary>/);
  assert.match(roster, /水箭龟、皮卡丘、喷火龙、快龙/);
  assert.doesNotMatch(html, /data-rec-refresh|data-rec-fill|data-rec-section="candy"/);
});

test("地下通道共用任务条、状态行和槽位定位属性", () => {
  const html = components.recommendPanel({
    tab: "under",
    jobs: [{
      id: "under-job", tab: "under", label: "地下单槽", scope: "槽位 3",
      status: "running", progress: { stage: "sample", completed: 3, total: 10 },
    }],
    squads: [],
    prediction: {
      bays: [{ bay: 2, occupied: false, theme: "淹没洞窟" }], starts: [1, 50],
      bay: 2, start: 50, theme: "flooded", themes: null, status: "idle",
    },
    remaining: { empty: 1, status: "idle", result: {
      available: [2], unavailable: [], remaining: 1, samples: 10,
      plan: { slots: [{
        bay: 2, theme: "淹没洞窟", start: 50, median: 80, p10: 60, p90: 90,
        team: [{ uid: "a", id: 6 }, { uid: "b", id: 9 }, { uid: "c", id: 3 }],
      }] },
    }, message: "", setup: null },
    nameOf: id => `#${id}`,
  });
  assert.match(html, /class="team-view"/);
  assert.match(html, /data-team-jobs/);
  assert.match(html, /data-team-job-view="under-job"/);
  assert.match(html, /data-under-cancel/);
  assert.match(html, /data-under-slot="2"/);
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
        cache: { reused: 30, simulated: 10 },
      },
    },
  });
  assert.match(html, /计算推荐/);
  assert.match(html, /最终到达 110 层/);
  assert.match(html, /338 层.*321–351 层/);
  assert.match(html, /305 层/);
  assert.match(html, /40 局/);
  assert.match(html, /已复用 30 局 · 本次模拟 10 局/);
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

test("地下单槽推荐提供填入入口，已出发槽位仍显示对照成绩", () => {
  for (const occupied of [false, true]) {
    const html = components.recommendPanel({ tab: "under", squads: [], nameOf: id => String(id), prediction: {
      bay: 0, bays: [{ bay: 0, occupied }], start: 1, starts: [1], occupied,
      result: { theme: "幽暗洞窟", start: 1, seeds: [1, 2, 3, 4, 5], recommended: {
        median: 88, team: [6, 9, 25].map(id => ({ uid: String(id), id, level: 100 })),
      } },
    } });
    assert.match(html, /中位数 88 层/);
    assert.equal(html.includes('data-under-single-fill="0"'), !occupied);
  }
});

test("地下通道名单按深度显示主指标，折叠明细并逐槽填入", () => {
  const slot = { bay: 1, theme: "熔岩洞窟", start: 25, median: 110, p10: 99, p90: 120,
    team: [{ id: 72481, level: 100, rank: 2, shiny: true }, { id: 7, level: 100 }, { id: 6, level: 100 }] };
  const plan = { slots: [slot], peakMedian: 110, averageMedian: 110 };
  const result = { record: 100, remaining: 1, samples: 40, available: [0, 1], unavailable: [],
    cache: { reused: 518, simulated: 175 }, plan };
  const html = components.recommendPanel({ tab: "under", squads: [],
    nameOf: id => ({ 7: "<杰尼龟>", 6: "喷火龙", 72481: "超级班基拉斯" })[id],
    remaining: { empty: 2, setup: "missing", result } });
  assert.equal((html.match(/data-under-remaining/g) || []).length, 1);
  assert.match(html, /data-team-primary data-under-remaining[^>]*>计算推荐/);
  assert.match(html, /data-under-setup[^>]*>安装本地模拟器/);
  assert.doesNotMatch(html, /data-under-mode|总收益|碎片|金币/);
  assert.match(html, /<details[^>]*data-rec-disclosure="under-slot-1"[^>]*><summary[^>]*>.*槽位 2.*熔岩洞窟.*25 层起.*<strong>110 层<\/strong>.*<\/summary>.*99–120 层.*闪光超级班基拉斯 Lv\.100 R2.*<\/details>/);
  assert.match(html, /<details[^>]*data-rec-disclosure="under-plan"[^>]*>.*40 局采样.*已复用 518 局.*本次模拟 175 局.*最深一队中位数 110 层.*平均中位数 110 层/);
  assert.match(html, /<ol[^>]*class="under-team"[^>]*>.*\/shiny\/still\/72481\.png.*超级班基拉斯.*\/still\/7\.png.*&lt;杰尼龟&gt;.*\/still\/6\.png.*喷火龙.*<\/ol>/);
  assert.match(html, /data-under-fill="1"[^>]*>填入/);
  assert.doesNotMatch(html, /data-under-fill="0"/);
});

test("本地模拟器已就绪时隐藏安装入口，显示当前阶段的实际完成局数", () => {
  const options = { tab: "under", nameOf: id => `#${id}`, squads: [] };
  const remaining = { empty: 2, setup: "ready", status: "computing",
    progress: { stage: "scout", completed: 12, total: 30, cache: { reused: 9, simulated: 3 } } };
  const html = components.recommendPanel({ ...options, remaining });
  assert.doesNotMatch(html, /安装本地模拟器|data-under-setup/);
  assert.match(html, /初筛.*12\s*\/\s*30\s*局/);
  assert.match(html, /<\/progress><p[^>]*>已复用 9 局 · 本次模拟 3 局/);
  assert.match(html, /<progress[^>]*value="12"[^>]*max="30"/);
  const unprepared = components.recommendPanel({ ...options, remaining: { ...remaining, status: "idle", setup: "prepare" } });
  assert.match(unprepared, /准备当前游戏版本/);
  assert.doesNotMatch(unprepared, /安装本地模拟器|<progress/);
});

test("地下通道自动准备游戏脚本时显示当前阶段", () => {
  const html = components.recommendPanel({ tab: "under", nameOf: id => `#${id}`, squads: [],
    remaining: { empty: 2, setup: "prepare", status: "computing", progress: { stage: "prepare" } } });
  assert.match(html, /正在准备当前游戏版本/);
});

test("地下通道可自动准备游戏脚本时不显示手动入口", () => {
  const html = components.recommendPanel({ tab: "under", nameOf: id => `#${id}`, squads: [],
    remaining: { empty: 2, setup: "auto", status: "idle" } });
  assert.doesNotMatch(html, /data-under-setup|准备当前游戏版本|安装本地模拟器/);
});

test("已出发记录保留实际层数，并能打开对应槽位的单槽对比", () => {
  const model = { tab: "under", nameOf: () => "水箭龟", squads: [{ bay: 1, members: [9], floor: 99, result: 99, status: "finished" }],
    prediction: { bays: [{ bay: 1, theme: "岩石洞窟", occupied: true }], bay: 1, starts: [25], start: 25, occupied: true } };
  const html = components.recommendPanel(model);
  assert.match(html, /已出发.*槽位 2.*已结束.*最终到达 99 层.*data-under-compare="1"[^>]*aria-controls="under-single-compare"/);
  assert.match(html, /<details[^>]*id="under-single-compare"[^>]*data-rec-disclosure="under-compare"[^>]*><summary>单槽对比<\/summary>.*data-under-bay/);
  const busy = components.recommendPanel({ ...model, prediction: { ...model.prediction, status: "busy" } });
  assert.match(busy, /data-under-compare="1"[^>]* disabled/);
  const running = components.recommendPanel({ ...model,
    prediction: { ...model.prediction, status: "computing", progress: { stage: "sample", completed: 5, total: 40 } } });
  assert.match(running, /id="under-single-compare"[^>]* open><summary>单槽对比 · 计算中… 5\/40<\/summary>.*<progress[^>]*value="5"[^>]*max="40"/);
});
