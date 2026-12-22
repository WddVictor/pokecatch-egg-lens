const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");

const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("六个玩法的切换栏独立于主操作，窄屏滚动时仍能切换", () => {
  const styles = require("../styles.js");
  for (const tab of ["candy", "bloc", "under", "legend", "league", "tower"]) {
    const html = components.recommendPanel({ tab });
    assert.match(html, /data-team-tab="\w+"><div class="rec-tabs"/);
    assert.equal((html.match(/data-team-primary/g) || []).length, 1);
  }
  assert.match(styles, /\.rec-tabs\{[^}]*position:sticky/);
});

test("地区和排序直接可选，次数与队数在可展开设置里", () => {
  for (const tab of ["legend", "league"]) {
    const html = components.recommendPanel({ tab, settings: { seeds: 20, candidates: 2 } });
    const [main, more] = html.split(`data-rec-disclosure="${tab}-settings"`);
    assert.match(main, new RegExp(`data-${tab}-setting="region"`));
    assert.match(main, new RegExp(`data-${tab}-setting="sort"`));
    assert.doesNotMatch(main, /setting="seeds"|setting="candidates"/);
    assert.match(more, /^><summary>.*20 次.*2 队.*<\/summary>/);
    assert.match(more, new RegExp(`data-${tab}-setting="seeds"`));
    assert.match(more, new RegExp(`data-${tab}-setting="candidates"`));
  }
});

test("当前任务只有一个取消入口，其他任务仍可单独查看", () => {
  const panel = components.recommendPanel({ tab: "legend", status: "computing", jobs: [
    { id: "here", tab: "legend", status: "running", label: "传说" },
    { id: "there", tab: "league", status: "running", label: "四天王" },
  ] });
  assert.equal((panel.match(/>取消<\/button>/g) || []).length, 2);
  assert.match(panel, /data-team-job-view="there"/);
  assert.match(panel, /data-team-job-view="here"/);
  assert.match(panel, /data-team-cancel="legend"/);
});

test("糖果与方块一同评估时，切页保留唯一的任务取消入口", () => {
  for (const tab of ["candy", "bloc"]) {
    const other = tab === "candy" ? "bloc" : "candy";
    const html = components.recommendPanel({ tab, status: "computing", jobs: [
      { id: "both", tab: other, status: "running", label: "计算推荐", scope: "糖果与方块" },
    ] });
    assert.equal((html.match(/>取消<\/button>/g) || []).length, 1);
    assert.match(html, /data-team-job-cancel="both"/);
  }
});

test("地下通道在计算按钮旁显示一次空闲槽位", () => {
  const html = components.recommendPanel({ tab: "under", remaining: { empty: 2 } });
  assert.match(html, /class="team-head".*空闲槽位 2 个.*data-under-remaining/);
  assert.equal(html.split("空闲槽位").length, 2);
});

test("传说和四天王按当前阶的推荐胜场与开放进度筛选，搜索支持地区、首领和训练家", () => {
  for (const tab of ["legend", "league"]) {
    const key = tab === "legend" ? 250 : "johto";
    const target = { zone: 250, boss: 250, name: "凤王", members: [{ leader: "阿桔" }], region: "johto", nextTier: 2, open: true };
    const panel = (tier, state = {}) => components.recommendPanel({
      tab, regionNames: { johto: "城都" }, targets: [{ ...target, ...state }], tiers: { [key]: tier },
      results: { [key]: { tier: 2, teams: [{ wins: 1, clears: 1, seeds: 10 }] } },
    });
    assert.match(panel(2), /data-target-query/);
    assert.match(panel(2), /data-target-filter/);
    assert.match(panel(2), tab === "legend" ? /data-target-name="[^"]*凤王/ : /class="league-members".*阿桔/);
    assert.match(panel(2), /data-target-name="[^"]*城都/);
    assert.match(panel(2), /data-target-open="1"/);
    assert.match(panel(2, { complete: true }), /data-target-open="0"/);
    assert.match(panel(2), /data-target-state="win"/);
    assert.match(panel(1), /data-target-state="new"/);
  }
});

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
