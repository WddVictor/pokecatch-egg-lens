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

// ---------- tooltip ----------

const ratedRow = {
  ...row,
  windowStart: BASE,
  natural: sim(false, false, 1 / 512),
  berry: sim(true, false, 1 / 256),
  effective: sim(false, false, 1 / 512),
};

test("tooltip：闪光图、孵化时间、亲本、两种概率、喂果窗口与第 k 颗", () => {
  const html = comp.tooltip(ratedRow);
  assert.match(html, /class="tip"/);
  assert.match(html, /shiny\/still\/133\.png/);
  assert.match(html, /伊布/);
  assert.match(html, /周三 05:14 孵化/);
  assert.doesNotMatch(html, /产出|4 小时|\+4h/);
  assert.match(html, /亲本/);
  assert.match(html, /伊布（普通）/);
  assert.match(html, /data-mon-detail="133"[^>]*><img class="tip-mon"/);
  assert.match(html, /data-mon-detail="133"[^>]*>伊布/);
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

test("legend：闪光百变怪倍率更新所有概率", () => {
  const html = comp.legend({ dittoMultiplier: 1.25 });
  assert.match(html, /0\.24%/);
  assert.match(html, /0\.49%/);
  assert.match(html, /7\.81%/);
  assert.match(html, /15\.63%/);
});

test("双蛋提示实际需要的待用果数量，孵化槽显示双蛋", () => {
  assert.match(comp.tooltip({ ...ratedRow, berryNeeded: 2 }), /喂 2 个靛莓果/);
  assert.match(comp.laidStrip([{ speciesId: 133, speciesName: "伊布", two: { k: 2 }, hatchAt: BASE }], BASE), /双蛋/);
});

test("自动喂果显示预计状态", () => {
  const html = comp.tooltip({ ...ratedRow, appliedByPending: true, appliedByAuto: true });
  assert.match(html, /预计由自动喂果覆盖/);
});

// ---------- 全局约束 ----------

test("所有构建器都不输出内联事件或内联样式", () => {
  const outputs = [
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
