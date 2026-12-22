const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);

const routeModel = {
  global: true,
  regionKey: "all",
  regionName: "全地图",
  total: 251,
  registered: 87,
  now: { label: "14:20 · 白天" },
  entries: [],
  routes: [
    {
      key: "kanto:0", regionKey: "kanto", regionName: "关都", chapter: 0,
      chapterName: "灰色徽章", jump: { regionKey: "kanto", chapter: 0 },
      jumpBlocked: null, count: 1,
      places: [{ place: "常青森林", entries: [{
        id: 1, name: "妙蛙种子", number: "001", status: "ready", statusLabel: "现在可遇见",
        detail: "白天可遇见", search: "001 1 妙蛙种子 关都 灰色徽章 常青森林 野外捕捉",
      }] }],
    },
    {
      key: "johto:30", regionKey: "johto", regionName: "城都", chapter: 30,
      chapterName: "白银山", jump: null, jumpBlocked: "通关联盟后地图显示", count: 1,
      places: [{ place: "白银山", entries: [{
        id: 6, name: "喷火龙", number: "006", status: "blocked", statusLabel: "等条件",
        detail: "先通关联盟", search: "006 6 喷火龙 城都 白银山",
      }] }],
    },
  ],
};

test("dexChecklist：路线视图只列直接来源并保留视图切换", () => {
  const html = comp.dexChecklist(routeModel);
  assert.match(html, /<progress class="dex-progress" value="87" max="251">/);
  assert.match(html, /全地图图鉴/);
  assert.match(html, /data-dex-view="action" aria-pressed="false"/);
  assert.match(html, /data-dex-view="route" aria-pressed="true"/);
  assert.match(html, /仅列直接来源/);
  assert.match(html, /data-dex-route="kanto:0"/);
  assert.match(html, /dex-route-title">关都 · 灰色徽章/);
  assert.match(html, /dex-route-place-title">常青森林<span>1<\/span>/);
  assert.match(html, /data-dex-jump data-region="kanto" data-ch="0"/);
  assert.match(html, /class="dex-jump" type="button" disabled title="通关联盟后地图显示"/);
  assert.match(html, /class="dex-route-row" data-status="ready"/);
  assert.match(html, /class="dex-route-name"><button [^>]*data-mon-detail="1"[^>]*>妙蛙种子/);
  assert.doesNotMatch(html, /dex-status-select|data-dex-filter-forms/);
  assert.doesNotMatch(html, /data-dex-group=/);
});

test("dexChecklist：没有模型时显示无存档", () => {
  assert.match(comp.dexChecklist(null), /没有找到可读取的本地存档/);
});

test("dexChecklist：来源读取失败显示错误提示，不显示已补齐", () => {
  const html = comp.dexChecklist({ ...routeModel, routes: [], missingError: true });
  assert.match(html, /来源数据读取失败/);
  assert.doesNotMatch(html, /图鉴已经补齐/);
});

test("dexActions：分组、下一步、形态 chip 与字母格", () => {
  const html = comp.dexActions({
    regionName: "关都", total: 151, registered: 87,
    actionCounts: { direct: 2, chain: 3, conditional: 1, blocked: 4, unknown: 5, used: 1 },
    formProgress: { owned: 1, total: 5 },
    now: { label: "14:20 · 白天" },
    entries: [{
      key: "species:3", kind: "species", id: 3, number: "003", name: "妙蛙花",
      action: {
        status: "chain-ready", group: "chain",
        next: { label: "1号道路 抓妙蛙种子", place: "1号道路", regionKey: "kanto",
                chapter: 0, chapterName: "灰色徽章", jump: { regionKey: "kanto", chapter: 0 },
                detail: "需要雨天，请看游戏天气",
                chips: [{ kind: "weather", label: "需要雨天，请看游戏天气", state: "unknown" }] },
        paths: [{
          steps: [
            { kind: "source", status: "ready", label: "1号道路 抓妙蛙种子", chips: [], detail: "" },
            { kind: "evolve", status: "blocked", label: "练到 Lv.16",
              chips: [{ kind: "level", label: "练到 Lv.16", state: "waiting" }],
              detail: "还差 11 级（需 Lv.16）" }],
        }, {
          steps: [{ kind: "source", status: "ready", label: "常青森林 抓妙蛙种子", chips: [], detail: "" }],
        }],
        forms: [],
      },
      search: "003 3 妙蛙花 1号道路",
    }, {
      key: "family:479", kind: "family", id: 479, number: "479", name: "洛托姆",
      familyProgress: { owned: 3, total: 5, unknown: 0 },
      action: {
        status: "conditional", group: "conditional",
        next: { label: "227号道路 等晴天", place: "227号道路",
                chips: [{ kind: "weather", label: "需要晴天", state: "waiting" }] },
        paths: [], forms: [{ id: 47901, label: "加热洛托姆", status: "conditional", group: "conditional" }],
      },
      search: "479 洛托姆 加热洛托姆",
    }],
  });
  assert.match(html, /<option value="chain">先抓再进化 3/);
  assert.match(html, /<option value="waiting">等条件 5/);
  assert.match(html, /type="checkbox" data-dex-filter-forms/);
  assert.doesNotMatch(html, /<option value="(?:conditional|blocked)"/);
  assert.match(html, /<option value="all">全部 16/);
  assert.match(html, /data-dex-ways="species:3" hidden>.*还差 11 级/);
  assert.match(html, /形态 1\/5/);
  assert.match(html, /形态 3\/5/);
  assert.match(html, /data-dex-group="chain"/);
  // 条件与阻塞合并成「等条件」章节，行仍保留自己的 data-status。
  assert.match(html, /data-dex-group="waiting"/);
  assert.match(html, /data-dex-action="family:479" data-status="conditional"/);
  assert.match(html, /data-dex-action="species:3"[^>]*data-forms="0"/);
  assert.match(html, /data-dex-action="family:479"[^>]*data-forms="1"/);
  assert.match(html, /class="dex-next"/);
  assert.match(html, /1号道路 抓妙蛙种子/);
  // 下一步条件与说明不再被隐藏。
  assert.match(html, /class="dex-next-extra"/);
  assert.match(html, /需要雨天，请看游戏天气/);
  assert.match(html, /需要晴天/);
  // 展开的每条路径逐步显示条件与说明。
  assert.match(html, /class="dex-step-notes"/);
  assert.match(html, /class="dex-step-note"/);
  assert.match(html, /还差 11 级（需 Lv.16）/);
  assert.match(html, /data-dex-form="47901"/);
  assert.match(html, /data-dex-form-ways="47901" hidden/);
  assert.match(html, /data-dex-toggle="family:479"/);
  assert.doesNotMatch(html, /style=|onclick=/);
});

test("dexActions：未知图腾字母格转义并标状态", () => {
  const html = comp.dexActions({
    regionName: "全地图", total: 649, registered: 300,
    actionCounts: {}, now: { label: "" },
    entries: [{
      key: "family:201", kind: "family", id: 201, number: "201", name: "未知图腾",
      familyProgress: { owned: 0, total: 28, unknown: 28 },
      action: { status: "unknown", group: "unknown", next: null, paths: [],
        forms: [
          { id: 20101, label: "未知图腾 A", owned: "unknown", status: "unknown", group: "unknown" },
          { id: 20102, label: "未知图腾 <B>", owned: "unknown", status: "unknown", group: "unknown" },
        ] },
      search: "201 未知图腾 A",
    }],
  });
  assert.match(html, /data-dex-letter="20101"/);
  assert.match(html, /未知图腾 A/);
  assert.match(html, /字母 \?\/28/);
  // 字母格不可点击，用 span 而不是 button。
  assert.match(html, /class="dex-letter dex-muted"[^>]*data-dex-letter="20101"[^>]*>\?<\/span>/);
  assert.doesNotMatch(html, /class="dex-letter[^"]*"[^>]*><\/button>/);
  assert.match(html, /data-status="pending"/);
  assert.match(html, /title="存档未记录该字母"/);
  assert.match(html, /未知图腾 &lt;B&gt;/);
  assert.doesNotMatch(html, /未知图腾 <B>/);
  // 归属未知家族显示待确认，不显示未收录或暂无获取方式。
  assert.match(html, /存档缺少形态记录/);
});

test("dexActions：无下一步说明与形态详情", () => {
  const html = comp.dexActions({
    regionName: "神奥", total: 107, registered: 80,
    actionCounts: { unknown: 2 }, now: { label: "" },
    entries: [{
      key: "species:483", kind: "species", id: 483, number: "483", name: "帝牙卢卡",
      action: { status: "unknown", group: "unknown", next: null, paths: [], forms: [],
        unknownReason: "legendary" },
      search: "483 帝牙卢卡",
    }, {
      key: "family:412", kind: "family", id: 412, number: "412", name: "结草儿",
      action: { status: "unknown", group: "unknown", next: null, paths: [],
        forms: [{ id: 41201, label: "结草儿 沙地", status: "unknown", group: "unknown",
          detail: "存档未记录该形态", owned: "unknown", collectible: true, candidate: false, paths: [] }] },
      search: "412 结草儿 沙地",
    }],
  });
  assert.match(html, /本地未收录获取方式/);
  assert.match(html, /存档缺少形态记录/);
  assert.match(html, /存档未记录该形态/);
  assert.match(html, /data-dex-form="41201" data-status="pending"/);
  // 归属未知的形态家族不能说「本地资料暂无获取方式」。
  assert.doesNotMatch(html, /本地资料暂无获取方式/);
});

test("dexActions：机会已用的行显示已用并暴露已用路径", () => {
  const html = comp.dexActions({
    regionName: "关都", total: 151, registered: 87,
    actionCounts: { used: 1 }, now: { label: "" },
    entries: [{
      key: "species:7", kind: "species", id: 7, number: "007", name: "杰尼龟",
      action: {
        status: "used", group: "used", next: null,
        paths: [{ status: "used", steps: [{
          kind: "source", status: "used", label: "大木博士的研究所 领取杰尼龟",
          chips: [{ kind: "gift", label: "已领取", state: "met" }], detail: "这份奖励已领取",
        }] }],
        forms: [],
      },
      search: "007 杰尼龟",
    }],
  });
  assert.match(html, /机会已用/);
  assert.match(html, /大木博士的研究所 领取杰尼龟/);
  assert.doesNotMatch(html, /本地资料暂无获取方式/);
});

// 用真实数据构建一次完整模型，防止 UI 层再出现「有数据但渲染不出来」。
function realActionModel(save) {
  const { readFileSync } = require("node:fs");
  const { runInNewContext } = require("node:vm");
  const scope = { self: {} };
  runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
  const data = scope.self.PokecatchEggData;
  const engine = require("../engine.js");
  const sourceData = require("../dex-source-data.js");
  const wildData = require("../dex-wild-data.js");
  const questData = require("../quest-data.js");
  const acquisition = require("../dex-acquisition.js").create(data.pokemon);
  const planner = require("../dex-planner.js").create(data);
  const roam = require("../roam.js").create({ pokemon: data.pokemon, chapters: sourceData.chapters });
  const forms = require("../dex-forms.js").create({ data, wildData, questData });
  const paths = require("../dex-paths.js").create({
    data, regions: engine.REGIONS, acquisition, forms, wildData,
    noEgg: engine.NO_EGG, lays: engine.LAYS,
  });
  const quest = require("../quest.js").create({
    data, chapters: sourceData.chapters, regions: engine.REGIONS, questData,
  });
  const checklist = require("../dex-checklist.js").create({
    data, regions: engine.REGIONS, planner, acquisition, roam, paths, forms, quest,
  });
  return checklist.build(save, new Date(2026, 11, 1, 13).getTime(), "all", { weather: null });
}

function actionRowOf(html, key) {
  const marker = `data-dex-action="${key}"`;
  const start = html.indexOf(marker);
  if (start < 0) return "";
  const next = html.indexOf('data-dex-action="', start + marker.length);
  return next < 0 ? html.slice(start) : html.slice(start, next);
}

test("dexActions 集成：真实模型渲染条件、特殊野外候选区域与待确认形态", () => {
  const save = {
    dex: { 412: true },
    adv: { chapter: 0, unlocked: 0, badges: [], gifts: {} },
    items: {}, pension: { mons: [], eggs: [] }, travel: { to: [] },
  };
  const model = realActionModel(save);
  const html = comp.dexActions(model);

  // 杰尼龟的雨天条件必须出现在行动行（下一步 chip/detail 或路径步骤里）。
  const squirtle = actionRowOf(html, "species:7");
  assert.match(squirtle, /需要雨天/);
  assert.match(squirtle, /class="dex-next-extra"/);

  // 丑丑鱼的每日特殊点必须带候选区域，而不是「暂无获取方式」。
  const feebas = actionRowOf(html, "species:349");
  assert.match(feebas, /每日特殊点/);
  assert.match(feebas, /Route 119/);
  assert.doesNotMatch(feebas, /本地资料暂无获取方式/);

  // 已登记的结草儿家族：形态归属未知，必须显示待确认。
  const burmy = actionRowOf(html, "family:412");
  assert.match(burmy, /待确认/);
  assert.match(burmy, /存档缺少形态记录/);
  assert.doesNotMatch(burmy, /未收录|本地资料暂无获取方式/);
});

test("dexActions 集成：下一步是孵蛋时仍给出可跳转的来源地图", () => {
  const save = {
    dex: {},
    adv: { chapter: 66, unlocked: 66, badges: [], gifts: { "starter-unova": 495 } },
    items: {}, travel: { to: ["unova"] },
  };
  const html = comp.dexActions(realActionModel(save));
  const tepig = actionRowOf(html, "species:498");
  // 推荐下一步是「先获得炒炒猪或炎武王」，但野外来源在合众第 69 章，应能点地图。
  assert.match(tepig, /先获得炒炒猪或炎武王/);
  assert.match(tepig, /data-dex-jump data-region="unova" data-ch="69"/);
});
