const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");

const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("team-ui：传说与四天王共用面板、状态和任务结构", () => {
  const legend = components.recommendPanel({ tab: "legend", status: "idle", jobs: [], targets: [] });
  const league = components.recommendPanel({ tab: "league", status: "idle", jobs: [], targets: [] });

  for (const [panel, tab] of [[legend, "legend"], [league, "league"]]) {
    assert.match(panel, /class="team-view"/);
    assert.match(panel, new RegExp(`data-team-tab="${tab}"`));
    assert.match(panel, /data-team-primary/);
    assert.match(panel, /data-team-status/);
    assert.match(panel, /data-team-jobs/);
    assert.match(panel, /data-team-activity="candy"/);
    assert.match(panel, /data-team-activity="bloc"/);
  }
});

for (const [tab, attribute, metric] of [["legend", "data-legend-zone", "wins"], ["league", "data-league-region", "clears"]]) {
  test(`${tab}：按所选阶的最佳推荐胜率排序，零胜率仍排在未计算前`, () => {
    const regions = ["kanto", "johto", "unova", "sinnoh", "hoenn"];
    const zones = [150, 250, 644, 483, 382];
    const keys = tab === "league" ? regions : zones;
    const targets = regions.map((region, index) => ({ region, zone: zones[index], boss: zones[index], name: `目标 ${index + 1}`, nextTier: 2 }));
    const team = (successes, seeds) => ({ [metric]: successes, seeds });
    const settings = { candidates: 2 };
    const model = {
      tab, targets, settings,
      tiers: { [keys[0]]: 1 },
      resultsByTier: { [keys[0]]: { 1: { teams: [team(5, 10), team(15, 20)] } } },
      results: {
        [keys[0]]: { tier: 2, teams: [team(0, 10)] },
        [keys[1]]: { tier: 2, teams: [team(9, 20)] },
        [keys[2]]: { tier: 2, teams: [team(0, 10)] },
        [keys[3]]: { tier: 2, current: team(10, 10), teams: [] },
        [keys[4]]: { tier: 2, teams: [team(3, 4)] },
      },
    };
    const render = sort => components.recommendPanel({ ...model, settings: { ...settings, sort } });
    const rowKeys = html => [...html.matchAll(new RegExp(`${attribute}="([^"]+)"`, "g"))].map(([, value]) => value);
    const defaultOrder = render();
    assert.deepEqual(rowKeys(defaultOrder), keys.map(String));
    assert.match(defaultOrder, /value="region" selected>按地区/);
    const descending = render("win-desc");
    assert.deepEqual(rowKeys(descending), [0, 4, 1, 2, 3].map(index => String(keys[index])));
    assert.match(descending, /value="win-desc" selected>胜率从高到低/);
    const ascending = render("win-asc");
    assert.deepEqual(rowKeys(ascending), [2, 1, 0, 4, 3].map(index => String(keys[index])));
    assert.match(ascending, /value="win-asc" selected>胜率从低到高/);
  });
}

test("team-ui：任务条显示进度、完成与收起", () => {
  const panel = components.recommendPanel({
    tab: "legend",
    status: "computing",
    at: 1000,
    jobs: [
      { id: "1", tab: "legend", label: "传说", scope: "全部地区", status: "running", progress: { done: 3, total: 8 } },
      { id: "2", tab: "league", label: "四天王", scope: "合众", status: "succeeded", seen: false },
    ],
  });

  assert.match(panel, /data-team-job-view="1"/);
  assert.match(panel, /data-team-job-cancel="1"/);
  assert.match(panel, /data-team-job-dismiss="2"/);
  assert.match(panel, /传说<\/b> · 全部地区/);
  assert.match(panel, /四天王<\/b> · 合众/);
});

test("team-ui：状态行统一 tone、错误和取消入口", () => {
  const failed = components.recommendPanel({
    tab: "league",
    status: "error",
    error: "模拟器未安装",
  });
  const running = components.recommendPanel({
    tab: "league",
    status: "computing",
    jobs: [{ id: "job", tab: "league", label: "四天王", scope: "关都", status: "running", progress: { done: 1, total: 2 } }],
  });

  assert.match(failed, /data-team-status[^>]*data-tone="error"/);
  assert.match(failed, /模拟器未安装/);
  assert.match(running, /data-team-cancel="league"/);
});

test("team-ui：过期状态列出具体变化项", () => {
  const panel = components.recommendPanel({
    tab: "league",
    status: "ready",
    at: 1000,
    stale: true,
    staleParts: ["盒子", "推荐队数（1→2）"],
  });
  assert.match(panel, /模拟条件已变化：盒子、推荐队数（1→2），结果已过期/);
  const generic = components.recommendPanel({ tab: "league", status: "ready", at: 1000, stale: true });
  assert.match(generic, /模拟条件已变化，结果已过期/);
});

test("team-ui：五个标签推荐结果先于折叠详情", () => {
  const team = Array.from({ length: 6 }, (_, index) => ({
    uid: `mon-${index}`, id: 25, name: "皮卡丘", level: 100,
  }));
  const candyResult = {
    candy: { ok: true, team, score: 100, warnings: [] },
    bloc: { ok: true, team, warnings: [] },
  };
  const panels = [
    components.recommendPanel({
      tab: "candy", status: "ready", at: 1, result: candyResult,
      current: { candy: { ok: true, team, score: 80 } },
    }),
    components.recommendPanel({
      tab: "bloc", status: "ready", at: 1, result: candyResult,
      current: { bloc: { ok: true, team, prediction: { step: 1, pct: 10, allKo: false, items: {} } } },
    }),
    components.recommendPanel({
      tab: "under",
      jobs: [],
      squads: [],
      prediction: { bays: [], starts: [1], bay: 0, start: 1, status: "idle" },
      remaining: {
        empty: 1, status: "idle", message: "", setup: null,
        result: {
          available: [0], unavailable: [], remaining: 1, samples: 10,
          plan: { slots: [{ bay: 0, theme: "淹没洞窟", start: 1, median: 80, p10: 60, p90: 90,
            team: team.slice(0, 3) }] },
        },
      },
      nameOf: id => `#${id}`,
    }),
    components.recommendPanel({
      tab: "legend", status: "ready", at: 1,
      targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 1 }],
      results: { 250: { tier: 1, teams: [{ team, order: team.map(mon => mon.uid), wins: 10, seeds: 10 }] } },
    }),
    components.recommendPanel({
      tab: "league", status: "ready", at: 1,
      targets: [{ region: "kanto", nextTier: 1, open: true, members: [] }],
      results: { kanto: { tier: 1, teams: [{ team, order: team.map(mon => mon.uid), clears: 10, seeds: 10 }] } },
    }),
  ];
  for (const panel of panels) {
    const recommended = panel.indexOf('data-team-result="recommended"');
    const details = panel.indexOf('class="team-disclosure');
    assert.ok(recommended >= 0, panel.slice(0, 200));
    assert.ok(details === -1 || recommended < details, panel.slice(0, 400));
  }
});
