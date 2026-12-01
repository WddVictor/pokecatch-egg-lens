const { test } = require("node:test");
const assert = require("node:assert/strict");
const view = require("../view-model.js");
const comp = require("../components.js").create(view);

const BASE = Date.UTC(2026, 11, 1, 13, 14); // Asia/Shanghai 2026-12-01 21:14（周二）
const sim = (shiny, parentShiny, rate) => ({
  shiny,
  ...(rate == null ? {} : { rate }),
  parent: { mon: { id: 133, shiny: parentShiny } },
});

const row = {
  k: 36,
  layAt: BASE + 4 * 3600e3, // 周三 01:14
  hatchAt: BASE + 8 * 3600e3, // 周三 05:14
  speciesId: 133,
  speciesName: "伊布",
  parentName: "伊布",
  natural: { shiny: false, parent: { mon: { shiny: false } } },
  berry: { shiny: true, parent: { mon: { shiny: false } } },
  effective: { shiny: false, parent: { mon: { shiny: false } } },
  appliedByPending: false,
};

const plainRow = {
  ...row,
  natural: sim(false, false),
  berry: sim(false, false),
  effective: sim(false, false),
};

// ---------- assetUrl ----------

test("assetUrl：默认 CDN 与四类资源", () => {
  assert.equal(comp.assetUrl("egg"), "https://pokecatch-online.app/assets/items/mystery-egg.png");
  assert.equal(comp.assetUrl("mon", 133), "https://pokecatch-online.app/assets/pokemon/art/still/133.png");
  assert.equal(comp.assetUrl("shiny", 133), "https://pokecatch-online.app/assets/pokemon/art/shiny/still/133.png");
  assert.equal(comp.assetUrl("berry"), "https://pokecatch-online.app/assets/items/belue-berry.png");
});

test("assetUrl：self.__eggLensAssetBase 覆盖并去掉尾斜杠", () => {
  globalThis.self = { __eggLensAssetBase: "https://cdn.example/base/" };
  try {
    assert.equal(comp.assetUrl("egg"), "https://cdn.example/base/assets/items/mystery-egg.png");
    assert.equal(comp.assetUrl("mon", 25), "https://cdn.example/base/assets/pokemon/art/still/25.png");
  } finally {
    delete globalThis.self;
  }
});

// ---------- eggCell ----------

test("eggCell：喂果机会 = 红 + 果标", () => {
  const html = comp.eggCell(row);
  assert.match(html, /class="cell/);
  assert.match(html, /g-red/);
  assert.match(html, /class="berry"/);
  assert.doesNotMatch(html, /class="chk"/);
});

test("eggCell：已生效 = 果标 + 绿勾", () => {
  const html = comp.eggCell({ ...row, appliedByPending: true, effective: { ...row.berry } });
  assert.match(html, /class="chk"/);
  assert.match(html, /class="berry"/);
});

test("eggCell：金色自然闪 = g-gold 且不显示果标", () => {
  const html = comp.eggCell({
    ...row,
    natural: sim(true, true),
    berry: sim(true, true),
    effective: sim(true, true),
  });
  assert.match(html, /class="cell g-gold"/);
  assert.doesNotMatch(html, /class="berry"/);
  assert.doesNotMatch(html, /class="chk"/);
});

test("eggCell：普通蛋无颜色无果标，带正常形态小图、产出时间与 data-k", () => {
  const html = comp.eggCell(plainRow);
  assert.doesNotMatch(html, /g-red|g-gold/);
  assert.doesNotMatch(html, /class="berry"/);
  assert.match(html, /class="mon" src="https:\/\/pokecatch-online\.app\/assets\/pokemon\/art\/still\/133\.png" alt="伊布"/);
  assert.doesNotMatch(html, /shiny\/still/);
  assert.match(html, /<span class="when">周三 01:14<\/span>/);
  assert.match(html, /data-k="36"/);
});

test("eggCell：转义名称，不使用内联事件或样式", () => {
  const html = comp.eggCell({ ...plainRow, speciesName: '伊<布>"&\'' });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /alt="伊&lt;布&gt;&quot;&amp;&#39;"/);
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  assert.doesNotMatch(html, /style=/);
});

// ---------- actionBar ----------

test("actionBar：没有存档 / 没有亲本", () => {
  assert.match(comp.actionBar({ kind: "no-save" }), /没有找到存档/);
  assert.match(
    comp.actionBar({ kind: "no-parents" }),
    /没有可产蛋的亲本组合 · 需要百变怪 \+ 1 只可产蛋宝可梦/,
  );
});

test("actionBar：蛋槽已满用最近孵化时间", () => {
  const html = comp.actionBar({ kind: "paused", firstHatchAt: BASE + 8 * 3600e3 });
  assert.match(html, /蛋槽已满 · 等 周三 05:14 后继续/);
});

test("actionBar：喂果文案带窗口", () => {
  const html = comp.actionBar({
    kind: "feed", k: 36, at: row.layAt, windowStart: BASE, windowEnd: row.layAt, stock: 3,
  });
  assert.match(html, /喂 1 个靛莓果/);
  assert.match(html, /21:14–01:14/);
  assert.match(html, /→ 01:14 这颗会闪/);
});

test("actionBar：待用果，仅在确会闪时追加时间", () => {
  const quiet = comp.actionBar({ kind: "pending", n: 2, max: 4, at: row.layAt, shiny: false });
  assert.match(quiet, /下一颗已吃靛莓果 · 待用 2\/4/);
  assert.doesNotMatch(quiet, /会闪/);

  const shiny = comp.actionBar({ kind: "pending", n: 2, max: 4, at: row.layAt, shiny: true });
  assert.match(shiny, /待用 2\/4/);
  assert.match(shiny, /→ 01:14 会闪/);
});

test("actionBar：库存为零与扫描无机会", () => {
  const empty = comp.actionBar({ kind: "no-berries", at: Date.UTC(2026, 11, 3, 6, 2) });
  assert.match(empty, /靛莓果用完 · 最近一次机会 12\/03 14:02（需要 1 个）/);

  const none = comp.actionBar({ kind: "no-opportunity", scanCount: 60, stock: 3 });
  assert.match(none, /未来 60 颗内没有喂果机会 · 靛莓果 3/);
});

// ---------- tooltip ----------

const ratedRow = {
  ...row,
  windowStart: BASE,
  natural: sim(false, false, 1 / 512),
  berry: sim(true, false, 1 / 256),
  effective: sim(false, false, 1 / 512),
};

test("tooltip：闪光用 shiny 图，含产出/孵化、亲本、两种概率、喂果窗口与第 k 颗", () => {
  const html = comp.tooltip(ratedRow);
  assert.match(html, /class="tip"/);
  assert.match(html, /shiny\/still\/133\.png/);
  assert.match(html, /伊布/);
  assert.match(html, /周三 01:14 产出 · 05:14 孵化/);
  assert.match(html, /亲本/);
  assert.match(html, /伊布（普通）/);
  assert.match(html, /自然 0\.195% · 喂果 0\.391%/);
  assert.match(html, /21:14–01:14 喂 1 个靛莓果/);
  assert.match(html, /第 36 颗/);
});

test("tooltip：待用果已覆盖的蛋显示已生效文案，不再提示喂果", () => {
  const html = comp.tooltip({
    ...ratedRow,
    appliedByPending: true,
    effective: { ...ratedRow.berry },
  });
  assert.match(html, /已由待用果覆盖，无需再喂/);
  assert.doesNotMatch(html, /喂 1 个靛莓果/);
});

test("tooltip：需要喂果且给出 windowStart 时显示窗口", () => {
  const html = comp.tooltip({ ...ratedRow, appliedByPending: false });
  assert.match(html, /21:14–01:14 喂 1 个靛莓果/);
  assert.doesNotMatch(html, /已由待用果覆盖，无需再喂/);
});

test("tooltip：普通蛋用正常图，无喂果窗口", () => {
  const html = comp.tooltip(plainRow);
  assert.match(html, /art\/still\/133\.png/);
  assert.doesNotMatch(html, /shiny\/still/);
  assert.doesNotMatch(html, /喂 1 个靛莓果/);
  assert.match(html, /伊布（普通）/);
});

test("tooltip：闪光亲本标注（闪光）并显示迷你闪光图", () => {
  const html = comp.tooltip({
    ...ratedRow,
    natural: { shiny: true, rate: 1 / 16, parent: { mon: { id: 183, shiny: true } } },
    berry: { shiny: true, rate: 1 / 8, parent: { mon: { id: 183, shiny: true } } },
    effective: { shiny: true, rate: 1 / 16, parent: { mon: { id: 183, shiny: true } } },
    parentName: "玛丽露",
  });
  assert.match(html, /玛丽露（闪光）/);
  assert.match(html, /shiny\/still\/183\.png/);
});

test("tooltip：转义物种与亲本名称", () => {
  const html = comp.tooltip({ ...plainRow, speciesName: "<b>伊布</b>", parentName: "<b>亲本</b>" });
  assert.doesNotMatch(html, /<b>伊布<\/b>/);
  assert.match(html, /&lt;b&gt;伊布&lt;\/b&gt;/);
  assert.match(html, /&lt;b&gt;亲本&lt;\/b&gt;（普通）/);
});

// ---------- laidStrip / legend ----------

test("laidStrip：蛋槽标题、每颗剩余时间、最多 4 个", () => {
  const now = BASE;
  const eggs = [
    { speciesId: 133, speciesName: "伊布", hatchAt: now + 2 * 3600e3 },
    { speciesId: 25, speciesName: "皮卡丘", remainingMs: 5 * 60e3 },
    { speciesId: 172, speciesName: "皮丘", remainingMs: 0 },
    { speciesId: 298, speciesName: "露力丽", remainingMs: -5 },
    { speciesId: 132, speciesName: "百变怪", remainingMs: 1 },
  ];
  const html = comp.laidStrip(eggs, now);
  assert.match(html, /蛋槽/);
  assert.match(html, /伊布/);
  assert.match(html, /2小时0分/);
  assert.match(html, /5分/);
  assert.match(html, /可孵化/);
  assert.match(html, /mystery-egg\.png/);
  assert.equal((html.match(/class="laid-chip"/g) || []).length, 4);
  assert.doesNotMatch(html, /百变怪/);
});

test("legend：两色 + 两种果标", () => {
  const html = comp.legend();
  assert.match(html, /普通亲本出闪/);
  assert.match(html, /闪光亲本出闪/);
  assert.match(html, /0\.20%/);
  assert.match(html, /6\.25%/);
  assert.match(html, /需喂 1 个靛莓果/);
  assert.match(html, /已生效/);
  assert.match(html, /belue-berry\.png/);
  assert.match(html, /class="chk"/);
});

test("图鉴补全显示实际可补数量、备选和需要的等级", () => {
  const html = comp.dexChecklist({
    region: "关都", readyCount: 1, itemCount: 0, levelCount: 1,
    ready: [
      { targetName: "雷丘", sourceName: "皮卡丘", sourceLevel: 20, detail: "使用 1 颗雷之石" },
      { targetName: "雷伊布", sourceName: "伊布", sourceLevel: 20, detail: "使用 1 颗雷之石", alternative: "共用 1 颗雷之石" },
    ],
    blocked: [{ targetName: "火恐龙", sourceName: "小火龙", sourceLevel: 14, detail: "还差 2 级" }],
  });
  assert.match(html, /现在最多补.*1.*格/);
  assert.match(html, /雷伊布.*备选/);
  assert.match(html, /共用 1 颗雷之石/);
  assert.match(html, /火恐龙.*小火龙 Lv\.14.*还差 2 级/);
});

test("图鉴补全区分没有存档和当前没有进化机会", () => {
  assert.match(comp.dexChecklist(null), /没有找到可读取的本地存档/);
  const html = comp.dexChecklist({ region: "关都", readyCount: 0, itemCount: 0, levelCount: 0, ready: [], blocked: [] });
  assert.match(html, /当前持有的宝可梦暂无可补全的进化目标/);
});

// ---------- 全局约束 ----------

test("所有构建器都不输出内联事件或内联样式", () => {
  const outputs = [
    comp.actionBar({ kind: "feed", at: row.layAt, windowStart: BASE, windowEnd: row.layAt }),
    comp.eggCell(row),
    comp.tooltip(ratedRow),
    comp.laidStrip([{ speciesName: "伊布", hatchAt: BASE + 60e3 }], BASE),
    comp.legend(),
  ];
  for (const html of outputs) {
    assert.doesNotMatch(html, /\son[a-z]+=/i);
    assert.doesNotMatch(html, /style=/);
  }
});
