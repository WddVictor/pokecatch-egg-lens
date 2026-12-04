const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);

const wildWay = {
  kind: "wild", typeLabel: "野外捕捉", status: "ready", statusLabel: "现在可遇见",
  place: "常青森林", regionKey: "kanto", regionName: "关都", chapter: 0, chapterName: "灰色徽章",
  chips: [{ kind: "phase", label: "白天", state: "active" }], detail: "白天可遇见",
  alternative: null, jump: { regionKey: "kanto", chapter: 0 }, jumpBlocked: null,
};
const giftWay = {
  kind: "gift", typeLabel: "剧情赠送", status: "ready", statusLabel: "可领取",
  place: "大木博士的研究所", regionKey: "kanto", regionName: "关都", chapter: 0, chapterName: "灰色徽章",
  chips: [{ kind: "gift", label: "3 选 1", state: "met" }], detail: "一次性奖励",
  alternative: "共用 1 颗雷之石", jump: { regionKey: "kanto", chapter: 0 }, jumpBlocked: null,
};
const blockedWay = {
  kind: "wild", typeLabel: "野外捕捉", status: "blocked", statusLabel: "等条件",
  place: "白银山", regionKey: "johto", regionName: "城都", chapter: 30, chapterName: "白银山",
  chips: [{ kind: "chapter", label: "通关联盟后地图显示", state: "waiting" }], detail: "先通关联盟",
  alternative: null, jump: null, jumpBlocked: "通关联盟后地图显示",
};
const usedWay = {
  kind: "gift", typeLabel: "剧情赠送", status: "used", statusLabel: "已领取",
  place: "大木博士的研究所", regionKey: "kanto", regionName: "关都", chapter: 0, chapterName: "灰色徽章",
  chips: [], detail: "已领取", alternative: null, jump: null, jumpBlocked: null,
};

const model = {
  regionKey: "kanto",
  regionName: "关都",
  total: 151,
  registered: 87,
  missingCount: 64,
  counts: { ready: 23, blocked: 41, unknown: 34 },
  plannerAvailable: true,
  now: { phase: "day", label: "14:20 · 白天" },
  entries: [
    {
      id: 1, name: "妙蛙种子", number: "001", status: "ready", usedOnly: false, unknownReason: null,
      primary: wildWay, ways: [wildWay, giftWay], extra: 1,
      search: "001 1 妙蛙种子 常青森林 大木博士的研究所",
    },
    {
      id: 6, name: "喷火龙", number: "006", status: "blocked", usedOnly: false, unknownReason: null,
      primary: blockedWay, ways: [blockedWay], extra: 0, search: "006 6 喷火龙 白银山",
    },
    {
      id: 7, name: "<script>怪</script>", number: "007", status: "unknown", usedOnly: true, unknownReason: "used",
      primary: usedWay, ways: [usedWay], extra: 0, search: "007 7 <script>",
    },
    {
      id: 8, name: "无来源", number: "008", status: "unknown", usedOnly: false, unknownReason: "no-source",
      primary: null, ways: [], extra: 0, search: "008 8 无来源",
    },
  ],
};

test("dexChecklist：摘要、分组、卡片、跳转与 used 子组", () => {
  const html = comp.dexChecklist(model);
  assert.match(html, /<progress class="dex-progress" value="87" max="151">/);
  assert.match(html, /data-dex-filter="ready"[^>]*>现在能补 23/);
  assert.match(html, /data-dex-group="ready"/);
  assert.match(html, /data-dex-group="blocked"/);
  assert.match(html, /data-dex-group="unknown"/);
  assert.match(html, /class="dex-art" src="https:\/\/pokecatch-online\.app\/assets\/pokemon\/art\/still\/1\.png"/);
  assert.match(html, /class="dex-art" src="[^"]+" alt="妙蛙种子"/);
  assert.match(html, /class="dex-alternative">备选/);
  assert.match(html, /data-dex-jump data-region="kanto" data-ch="0"/);
  assert.match(html, /class="dex-jump" disabled title="通关联盟后地图显示"/);
  assert.match(html, /<h4 class="dex-subtitle">机会已用<\/h4>/);
  assert.match(html, /<h4 class="dex-subtitle">资料未收录<\/h4>/);
  assert.match(html, /全部 2 处来源/);
  assert.match(html, /data-id="1" data-status="ready"/);
  assert.match(html, /class="dex-no">#001/);
  assert.match(html, /class="dex-name">妙蛙种子/);
  assert.match(html, /class="dex-pill" data-status="ready">现在能补/);
  assert.match(html, /data-dex-toggle="1" aria-expanded="false"/);
  assert.match(html, /data-dex-ways="1" hidden/);
  assert.match(html, /class="dex-way" data-status="ready"/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /style=|onclick=/);
});

test("dexChecklist：全地图路线视图按地区与章节列出缺失", () => {
  const routeModel = {
    ...model,
    global: true,
    regionKey: "all",
    regionName: "全地图",
    total: 251,
    registered: 87,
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
  const html = comp.dexChecklist(routeModel, "route");
  assert.match(html, /全地图图鉴/);
  assert.match(html, /data-dex-view="route" aria-pressed="true"/);
  assert.match(html, /data-dex-view="species" aria-pressed="false"/);
  assert.match(html, /data-dex-route="kanto:0"/);
  assert.match(html, /dex-route-title">关都 · 灰色徽章/);
  assert.match(html, /dex-route-place-title">常青森林<span>1<\/span>/);
  assert.match(html, /data-dex-jump data-region="kanto" data-ch="0"/);
  assert.match(html, /class="dex-jump" disabled title="通关联盟后地图显示"/);
  assert.match(html, /class="dex-route-row" data-status="ready"/);
  assert.match(html, /class="dex-route-name">妙蛙种子/);
  assert.doesNotMatch(html, /data-dex-group=/);
});

test("dexChecklist：没有模型时显示无存档", () => {
  assert.match(comp.dexChecklist(null), /没有找到可读取的本地存档/);
});

test("dexChecklist：来源读取失败显示错误提示，不显示已补齐", () => {
  const html = comp.dexChecklist({
    ...model,
    entries: [],
    counts: { ready: 0, blocked: 0, unknown: 0 },
    missingError: true,
  });
  assert.match(html, /来源数据读取失败/);
  assert.doesNotMatch(html, /这个地区的图鉴已经补齐了/);
});
