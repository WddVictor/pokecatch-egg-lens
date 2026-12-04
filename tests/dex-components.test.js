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
  assert.match(html, /按路线只列直接来源/);
  assert.match(html, /data-dex-route="kanto:0"/);
  assert.match(html, /dex-route-title">关都 · 灰色徽章/);
  assert.match(html, /dex-route-place-title">常青森林<span>1<\/span>/);
  assert.match(html, /data-dex-jump data-region="kanto" data-ch="0"/);
  assert.match(html, /class="dex-jump" type="button" disabled title="通关联盟后地图显示"/);
  assert.match(html, /class="dex-route-row" data-status="ready"/);
  assert.match(html, /class="dex-route-name">妙蛙种子/);
  assert.doesNotMatch(html, /data-dex-filter=/);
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
                chapter: 0, chapterName: "灰色徽章", jump: { regionKey: "kanto", chapter: 0 } },
        paths: [{ steps: [{ kind: "source", status: "ready", label: "1号道路 抓妙蛙种子" },
                          { kind: "evolve", status: "blocked", label: "练到 Lv.16" }] }],
        forms: [],
      },
      search: "003 3 妙蛙花 1号道路",
    }, {
      key: "family:479", kind: "family", id: 479, number: "479", name: "洛托姆",
      familyProgress: { owned: 3, total: 5, unknown: 0 },
      action: {
        status: "conditional", group: "conditional",
        next: { label: "227号道路 等晴天", place: "227号道路" },
        paths: [], forms: [{ id: 47901, label: "加热洛托姆", status: "conditional", group: "conditional" }],
      },
      search: "479 洛托姆 加热洛托姆",
    }],
  });
  assert.match(html, /data-dex-filter="chain"/);
  assert.match(html, /data-dex-filter="waiting"[^>]*>等条件 5/);
  assert.doesNotMatch(html, /data-dex-filter="conditional"/);
  assert.doesNotMatch(html, /data-dex-filter="blocked"/);
  assert.match(html, /data-dex-filter="all"[^>]*>全部 16/);
  assert.match(html, /形态 1\/5/);
  assert.match(html, /形态 3\/5/);
  assert.match(html, /data-dex-group="chain"/);
  assert.match(html, /data-dex-action="species:3"/);
  assert.match(html, /class="dex-next"/);
  assert.match(html, /1号道路 抓妙蛙种子/);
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
  assert.match(html, /class="dex-letter dex-muted"[^>]*data-dex-letter="20101"[^>]*>\?<\/button>/);
  assert.match(html, /data-status="unknown"/);
  assert.match(html, /title="存档未记录该字母"/);
  assert.match(html, /未知图腾 &lt;B&gt;/);
  assert.doesNotMatch(html, /未知图腾 <B>/);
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
  assert.match(html, /传说\/幻兽 · 本地资料未收录获取方式/);
  assert.match(html, /本地资料暂无获取方式/);
  assert.match(html, /存档未记录该形态/);
  assert.match(html, /data-dex-form="41201" data-status="unknown"/);
});
