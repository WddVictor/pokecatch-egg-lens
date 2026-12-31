const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const { create: createLegendController } = require("../legend-controller.js");

const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("传说当前队在计算前就显示灰色登记位置，计算结果只数可出战成员", () => {
  const active = { uid: "starter", id: 6, level: 100 };
  const away = { mon: { uid: "away", id: 25, level: 100 }, position: 0, reason: "培育屋" };
  const model = {
    targets: [{ zone: 250, boss: 250, name: "凤王", nextTier: 1 }],
    currentTeamOf: () => ({ source: "zone", team: [active], away: [away], warnings: [] }),
  };
  const pending = components.legendPanel(model);
  assert.match(pending, /当前配队 · 区域登记<\/b><em>1\/6/);
  assert.match(pending, /data-mon-detail="25"[^>]*class="rec-mon rec-mon-away"[\s\S]*培育屋[\s\S]*data-uid="starter"/);
  const html = components.legendPanel({ ...model, results: {
    250: { tier: 1, current: { team: [active], source: "zone", order: [active.uid], wins: 8, seeds: 10, worstHp: 0.4 } },
  } });
  assert.match(html, /8\/10/);
  assert.doesNotMatch(html, /data-legend-team="current"/);
});

test("legend panel：推荐队与填入直接可见，当前队评估按需展开", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", at: 1, stale: false,
    settings: { seeds: 10 },
    progress: { done: 12, total: 12 },
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2, maxCleared: 1, complete: false, open: false, gem: { type: "fire", rarity: 3 } }],
    results: { 250: { current: null, teams: [{ order: ["ho-oh"], team: [{ uid: "ho-oh", id: 250, level: 100 }], wins: 10, seeds: 10, worstHp: 0.42 }] } },
  });
  assert.match(html, /data-rec-tab="legend"[^>]*aria-pressed="true"/);
  assert.match(html, /凤王/);
  assert.match(html, /阶 II/);
  assert.match(html, /art\/still\/250\.png/);
  assert.match(html, /items\/gem-fire\.png/);
  assert.match(html, /10\/10/);
  assert.match(html, /42%/);
  assert.match(html, /value="10" selected>模拟 10 次/);
  assert.match(html, /value="1" selected>推荐 1 队/);
  assert.match(html, /value="all" selected>全部地区/);
  const split = html.indexOf('data-rec-disclosure="legend-zone-250"');
  const main = html.slice(0, split);
  const details = html.slice(split);
  assert.match(main, /data-legend-recommend="250"/);
  assert.match(main, /data-legend-fill="250"/);
  assert.match(main, /data-uid="ho-oh"/);
  assert.doesNotMatch(main, /data-legend-evaluate|class="legend-boss"/);
  assert.match(details, /data-legend-evaluate="250"/);
  assert.match(html, /未开放/);
});

test("legend panel：批量计算按钮显示扫描范围", () => {
  const html = components.legendPanel({ tab: "legend", status: "ready" });
  assert.match(html, /data-rec-refresh[^>]*>扫描全部地区<\/button>/);
  const regional = components.legendPanel({ tab: "legend", settings: { region: "johto" } });
  assert.match(regional, /data-rec-refresh[^>]*>扫描城都<\/button>/);
});

test("legend panel：共享标签，按地区归组，当前队按出场顺序展示，推荐至多五队", () => {
  const first = { uid: "first", id: 25, level: 100 };
  const second = { uid: "second", id: 6, level: 99 };
  const result = { team: [second, first], order: ["first", "second"], wins: 8, seeds: 20, worstHp: 0.2 };
  const model = {
    tab: "legend", status: "ready", settings: { seeds: 20, candidates: 5 },
    regionNames: { johto: "城都", kanto: "关都" },
    targets: [
      { zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 },
      { zone: 150, boss: 150, name: "超梦", region: "kanto", nextTier: 5, complete: true },
      { zone: 249, boss: 249, name: "洛奇亚", region: "johto", nextTier: 1 },
    ],
    results: { 250: { tier: 2, current: { ...result, source: "zone" }, teams: Array(6).fill(result) } },
  };
  const html = components.recommendPanel(model);
  assert.equal(html, components.legendPanel(model));
  assert.deepEqual([...html.matchAll(/data-rec-tab="([^"]+)"/g)].map(match => match[1]), ["candy", "bloc", "under", "legend", "league", "tower"]);
  assert.match(html, /城都[\s\S]*凤王[\s\S]*洛奇亚[\s\S]*关都[\s\S]*超梦[\s\S]*已全通/);
  assert.match(html, /当前配队[\s\S]*区域登记[\s\S]*8\/20[\s\S]*20%[\s\S]*data-uid="first"[\s\S]*data-uid="second"/);
  assert.match(html, /data-legend-rank="250"[^>]*><option value="1">阶 I<\/option><option value="2" selected>阶 II<\/option>.*<option value="6">✦<\/option><\/select>/);
  assert.equal([...html.matchAll(/data-legend-fill="250"/g)].length, 5);
  assert.match(html, /value="20" selected>模拟 20 次/);
  assert.match(html, /value="5" selected>推荐 5 队/);
  const fewer = components.legendPanel({ ...model, settings: { seeds: 20, candidates: 2 } });
  assert.equal([...fewer.matchAll(/data-legend-fill="250"/g)].length, 2);
});

test("legend panel：登记队不重复提供填入，冒险队回退可登记", () => {
  const team = { team: [{ uid: "first", id: 25, level: 100 }], order: ["first"], wins: 10, seeds: 10, worstHp: 0.5 };
  const model = {
    tab: "legend", status: "ready",
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 }],
    results: { 250: { tier: 2, current: { ...team, source: "zone" }, teams: [team] } },
  };
  assert.doesNotMatch(components.legendPanel(model), /data-legend-team="current"/);
  const adventure = { ...model, results: { 250: { tier: 2, current: { ...team, source: "adventure" }, teams: [] } } };
  assert.match(components.legendPanel(adventure), /data-legend-team="current"/);
});

test("legend panel：过期评分、挑战时段和登记限制分别显示", () => {
  const team = { order: ["a"], team: [{ uid: "a", id: 25 }], wins: 10, seeds: 10 };
  const model = {
    targets: [{ zone: 250, boss: 250, name: "凤王", nextTier: 1, open: false, reason: "time-window" }],
    resultsByTier: { 250: { 1: { teams: [team] } } },
    staleTeamsByTier: { 250: { 1: true } },
  };
  const available = components.legendPanel(model);
  assert.match(available, /当前时段无法挑战/);
  assert.match(available, /评分已过期/);
  assert.match(available, /data-legend-fill="250"[^>]*>填入并前往/);
  assert.match(available, /data-registered-map="zone:250"[^>]*>前往地图/);
  const blocked = components.legendPanel({ ...model, fillState: () => ({ block: "推荐成员已离开盒子" }) });
  assert.match(blocked, /推荐成员已离开盒子/);
  assert.match(blocked, /data-registered-map="zone:250"/);
  assert.doesNotMatch(blocked, /data-legend-fill=/);
});

test("legend panel：已通关阶仅显示该阶结果且不提供填入", () => {
  const model = {
    tab: "legend", status: "ready", tiers: { 250: 1 },
    targets: [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 }],
    results: { 250: { tier: 1, current: { team: [{ uid: "first", id: 25 }], wins: 9, seeds: 10, worstHp: 0 } } },
  };
  const html = components.legendPanel(model);
  assert.match(html, /<option value="1" selected>阶 I/);
  assert.match(html, /9\/10 · 最差血量 0%/);
  assert.doesNotMatch(html, /data-legend-fill/);
  assert.doesNotMatch(components.legendPanel({ ...model, tiers: {} }), /9\/10/);
});

test("legend panel：扫描 II、评估 I、切回 II 后仍显示 II 的最佳结果和两类队伍", async () => {
  const team = { team: [{ uid: "first", id: 25, level: 100 }], seeds: 10, worstHp: 0.42 };
  const tierTwo = { tier: 2, current: { ...team, wins: 8 }, teams: [{ ...team, wins: 10 }] };
  const calls = [];
  const controller = createLegendController({
    signature: () => "same-save",
    now: () => 1,
    targets: () => [{ zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 2 }],
    computeScan: async () => { calls.push("scan II"); return { 250: tierTwo }; },
    computeZone: async (_save, zone, tier, _settings, _publish, { action }) => {
      calls.push([zone, tier, action]);
      return { current: { ...team, wins: 7 } };
    },
  });
  const render = tier => components.recommendPanel({ ...controller.snapshot(), tab: "legend", tiers: { 250: tier } });
  controller.updateSave({});
  await controller.scan();
  assert.match(render(2), /推荐队伍<\/b><span>10\/10/);

  await controller.evaluate(250, 1);
  const selectedOne = render(1);
  const selectedTwo = render(2);
  assert.match(selectedTwo, /value="2" selected>阶 II/);
  assert.match(selectedTwo, /当前配队<\/b><span>8\/10/);
  assert.match(selectedTwo, /推荐队伍<\/b><span>10\/10/);
  assert.doesNotMatch(selectedTwo, /7\/10/);
  assert.match(selectedOne, /当前配队<\/b><span>7\/10/);
  assert.doesNotMatch(selectedOne, /推荐队伍<\/b>/);
  assert.deepEqual(calls, ["scan II", [250, 1, "evaluate"]]);
});

test("legend panel：计算使用静态指示和确定型进度条", () => {
  const html = components.legendPanel({ status: "computing" });
  assert.doesNotMatch(html, /data-rec-spinner/);
  assert.match(html, /data-rec-refresh[^>]*disabled[^>]*>计算中<\/button>/);
  assert.match(html, /正在准备模拟/);
  assert.match(html, /<progress[^>]*value="0" max="1"/);
});

test("legend panel：自动准备游戏脚本时显示当前阶段", () => {
  const html = components.legendPanel({ status: "computing", progress: { stage: "prepare" } });
  assert.match(html, /正在准备当前游戏版本/);
  assert.match(html, /<progress[^>]*value="0" max="1"/);
});

test("legend panel：扫描进度、取消、过期和错误状态", () => {
  const computing = components.legendPanel({ status: "computing", progress: { done: 2, total: 6 }, stale: true });
  assert.match(computing, /2 \/ 6 区/);
  assert.match(computing, /<progress[^>]*value="2" max="6"/);
  assert.match(computing, /data-legend-cancel/);
  assert.match(computing, /data-rec-stale/);
  const failed = components.legendPanel({ status: "error", error: "模拟器<未安装>" });
  assert.match(failed, /class="rec-state"[^>]*>模拟器&lt;未安装&gt;/);
  assert.doesNotMatch(failed, /data-legend-cancel/);
  assert.match(components.legendPanel({ status: "idle" }), /class="rec-state"[^>]*>暂无传说区域/);
});

test("legend panel：Mega 周本地区、状态、捕获/✦ 阶与前往团体战", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", settings: { region: "mega", seeds: 10 },
    regionNames: { mega: "Mega 周本" },
    megaAnnouncement: { zone: 73821, upcoming: false },
    targets: [
      {
        zone: 71501, boss: 71501, name: "超级超梦X", zoneName: "Caverne Azurée",
        region: "mega", base: 150, baseName: "超梦", ownsBase: false,
        capDone: false, maxCleared: 0, nextTier: 7, complete: false, chromaStage: 0,
        reward: "capture", gem: null,
      },
      {
        zone: 73821, boss: 73821, name: "原始盖欧卡", zoneName: "Grotte Origine",
        region: "mega", base: 382, baseName: "盖欧卡", ownsBase: true,
        capDone: true, maxCleared: 5, nextTier: 6, complete: false, chromaStage: 2,
        reward: "shiny", gem: null,
      },
    ],
    results: { 73821: { teams: [{ order: ["team"], team: [{ uid: "team", id: 250, level: 100 }], wins: 9, seeds: 10, worstHp: 0.3 }] } },
  });
  assert.match(html, /value="mega" selected>Mega 周本/);
  assert.match(html, /data-rec-refresh[^>]*>扫描Mega 周本<\/button>/);
  assert.match(html, /超级超梦X[\s\S]*Caverne Azurée[\s\S]*待捕获[\s\S]*捕获[\s\S]*需拥有超梦/);
  assert.match(html, /原始盖欧卡[\s\S]*✦ 待捕获[\s\S]*今日开放/);
  assert.match(html, /data-legend-rank="71501"[^>]*>[\s\S]*<option value="7" selected>捕获<\/option>/);
  assert.match(html, /data-legend-rank="73821"[^>]*>[\s\S]*<option value="6" selected>✦<\/option>/);
  assert.match(html, /data-registered-map="zone:73821"[^>]*>前往团体战/);
  assert.match(html, /data-legend-fill="73821"/);
});

test("legend panel：普通区域第 6 阶显示 ✦ 且不再显示宝石", () => {
  const html = components.legendPanel({
    tab: "legend", status: "ready", settings: { seeds: 10 },
    targets: [{
      zone: 250, boss: 250, name: "凤王", region: "johto", maxCleared: 5,
      nextTier: 6, complete: false, chromaStage: 1, reward: "shiny", gem: null, open: true,
    }],
  });
  assert.match(html, /✦ 异色/);
  assert.match(html, /<option value="6" selected>✦<\/option>/);
  assert.doesNotMatch(html, /items\/gem-fire\.png/);
});

test("legend panel：历史阶和已完成目标仍可填入并前往", () => {
  const target = {
    zone: 73821, boss: 73821, name: "原始盖欧卡", zoneName: "Grotte Origine",
    region: "mega", base: 382, baseName: "盖欧卡", ownsBase: true,
    capDone: false, maxCleared: 0, nextTier: 7, complete: false, chromaStage: 0,
    reward: "capture", gem: null,
  };
  const result = {
    tier: 5,
    teams: [{ order: ["team"], team: [{ uid: "team", id: 250, level: 100 }], wins: 9, seeds: 10, worstHp: 0.3 }],
  };
  const historical = components.legendPanel({
    settings: { region: "mega" }, targets: [target], tiers: { 73821: 5 },
    resultsByTier: { 73821: { 5: result } },
  });
  assert.match(historical, /data-legend-fill="73821"/);
  const complete = components.legendPanel({
    settings: { region: "mega" },
    targets: [{ ...target, complete: true, capDone: true, nextTier: 6, chromaStage: 3 }],
    tiers: { 73821: 6 }, resultsByTier: { 73821: { 6: { ...result, tier: 6 } } },
  });
  assert.match(complete, /data-legend-fill="73821"/);
});

test("legend panel：已捕获的 Mega 可选择捕获阶，未满阶的普通区域可选择 ✦", () => {
  const team = { order: ["a"], team: [{ uid: "a", id: 25 }], wins: 10, seeds: 10 };
  for (const [target, tier, label] of [
    [{ zone: 73801, boss: 73801, region: "mega", capDone: true, ownsBase: true, nextTier: 1, maxTier: 7 }, 7, "捕获"],
    [{ zone: 250, boss: 250, region: "johto", nextTier: 1, maxTier: 6 }, 6, "✦"],
  ]) {
    const html = components.legendPanel({ targets: [target], tiers: { [target.zone]: tier },
      resultsByTier: { [target.zone]: { [tier]: { teams: [team] } } } });
    assert.ok(html.includes('<option value="' + tier + '" selected>' + label + '</option>'));
    assert.ok(html.includes('data-legend-fill="' + target.zone + '" data-legend-tier="' + tier + '"'));
  }
});

test("legend panel：选择 Mega 周本但未解锁时给出空状态", () => {
  const html = components.legendPanel({ tab: "legend", status: "idle", settings: { region: "mega" } });
  assert.match(html, /通关卡洛斯联盟后开放/);
});

test("legend panel：Mega 进度、奖励、本体与轮换徽标保持独立和顺序", () => {
  const target = {
    zone: 71501, boss: 71501, name: "超级超梦X", zoneName: "Caverne <Azurée>",
    region: "mega", baseName: "超梦", ownsBase: false, capDone: true,
    nextTier: 3, complete: false, reward: "frame", gem: { type: "psychic", rarity: 4 },
  };
  const render = (overrides = {}, tiers = {}) => components.legendPanel({
    settings: { region: "mega" }, targets: [{ ...target, ...overrides }], tiers,
    megaAnnouncement: { zone: 71501, upcoming: true },
  });
  const historical = render({}, { 71501: 1 });
  assert.match(historical, /超级超梦X<\/button><\/strong><span>Caverne &lt;Azurée&gt;<\/span><span>下一阶 III<\/span><img[^>]*alt="至尊超能宝石"[^>]*><span>边框<\/span>[\s\S]*需拥有超梦[\s\S]*下期预告/);
  assert.doesNotMatch(historical, /游戏内未开放|当前时段无法挑战/);
  assert.match(historical, /value="all">全部地区<\/option><option value="mega" selected>Mega 周本/);
  const current = render({ ownsBase: true, gem: null });
  assert.doesNotMatch(current, /下一阶|待捕获|需拥有/);
  assert.match(render({ nextTier: 6, ownsBase: true }, { 71501: 5 }), /下一阶 ✦/);
  assert.doesNotMatch(render({ gem: null }), /未开放/);
  const complete = render({ complete: true, nextTier: 6 });
  assert.match(complete, /已捕获 ✦/);
  assert.doesNotMatch(complete, /已全通|需拥有|今日开放|下期预告|未开放|class="legend-gem"/);
});

test("legend panel：普通 ✦ 阶区分历史阶、待捕获和已完成状态", () => {
  const target = {
    zone: 250, boss: 250, name: "凤王", region: "johto", nextTier: 6,
    complete: false, chromaStage: 2, open: false, reason: "time-window",
  };
  const render = (overrides = {}, tiers = {}) => components.legendPanel({ targets: [{ ...target, ...overrides }], tiers });
  const pending = render();
  assert.match(pending, /✦ 待捕获/);
  assert.match(pending, /当前时段无法挑战/);
  assert.match(pending, /data-registered-map="zone:250"[^>]*>前往地图/);
  const historical = render({}, { 250: 5 });
  assert.match(historical, /下一阶 ✦/);
  assert.doesNotMatch(historical, /✦ 待捕获|✦ 异色/);
  const complete = render({ complete: true });
  assert.match(complete, /已全通/);
  assert.doesNotMatch(complete, /下一阶|✦ 待捕获|✦ 异色/);
});

test("legend panel：Mega 空状态不覆盖计算中或错误提示", () => {
  const computing = components.legendPanel({ settings: { region: "mega" }, status: "computing" });
  assert.match(computing, /正在准备模拟/);
  assert.doesNotMatch(computing, /通关卡洛斯联盟后开放/);
  const failed = components.legendPanel({ settings: { region: "mega" }, status: "error", error: "模拟失败" });
  assert.match(failed, /模拟失败/);
  assert.doesNotMatch(failed, /通关卡洛斯联盟后开放/);
});

test("league panel：保留精英 I–V 阶和前往地图", () => {
  const html = components.leaguePanel({
    settings: { region: "all" }, tiers: { johto: 1 },
    targets: [{ region: "johto", nextTier: 5, complete: false, members: [] }],
  });
  assert.match(html, /下一阶 精英 V/);
  assert.match(html, /<option value="1" selected>精英 I<\/option>/);
  assert.match(html, /<option value="5">精英 V<\/option>/);
  assert.match(html, /data-registered-map="league:johto"[^>]*>前往地图/);
  assert.doesNotMatch(html, /✦|捕获|value="mega"|value="6"|value="7"/);
});

test("legend panel：只有 Raid 已公布的 Mega 显示当期或下期", () => {
  const target = { zone: 73801, boss: 73801, region: "mega", name: "超级拉帝亚斯", ownsBase: true, nextTier: 7 };
  const render = megaAnnouncement => components.legendPanel({
    settings: { region: "mega" }, targets: [target], megaAnnouncement,
  });
  assert.doesNotMatch(render(), /今日开放|下期预告|未开放/);
  assert.match(render({ zone: 73801, upcoming: false }), /今日开放/);
  assert.match(render({ zone: 73801, upcoming: true }), /下期预告/);
});

test("legend panel：同组所有 Mega 各自显示当期和预告状态", () => {
  const targets = [73821, 73831, 73841, 71501].map(zone => ({
    zone, boss: zone, region: "mega", name: String(zone), ownsBase: true, nextTier: 7,
  }));
  for (const [upcoming, label] of [[false, "今日开放"], [true, "下期预告"]]) {
    const html = components.legendPanel({ settings: { region: "mega" }, targets,
      megaAnnouncement: { zones: [73821, 73831, 73841], upcoming } });
    for (const zone of [73821, 73831, 73841]) {
      const row = html.split(`data-legend-zone="${zone}"`)[1].split("</section>")[0];
      assert.match(row, new RegExp(label));
      assert.match(row, new RegExp(`data-target-open="${upcoming ? 0 : 1}"`));
    }
    assert.doesNotMatch(html.split('data-legend-zone="71501"')[1].split("</section>")[0], new RegExp(label));
  }
});

test("旧版阵容可确认填入，但不展示旧评分或参与胜率筛选", () => {
  const team = [{ uid: "one", id: 6, level: 100 }];
  for (const [tab, zone] of [["legend", 250], ["league", "kanto"]]) {
    const html = components.recommendPanel({
      tab, targets: [{ zone, region: "kanto", boss: 250, nextTier: 2, open: true }],
      resultsByTier: { [zone]: { 2: { tier: 2, previousTeams: [{ team, order: ["one"] }] } } },
    });
    assert.match(html, /旧版阵容/);
    assert.match(html, new RegExp(`data-${tab}-fill="${zone}"`));
    assert.match(html, /data-target-state="new"/);
    assert.doesNotMatch(html, /NaN|undefined|最差血量|样本胜率|样本全通率/);
  }
});
