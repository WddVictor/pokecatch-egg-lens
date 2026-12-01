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

// ---------- speciesCard / searchBox / quickChips ----------

const plan = {
  ok: true, targetId: 133, targetName: "伊布", eggId: 133, eggName: "伊布", parentName: "伊布",
  naturalRate: 1 / 512, berryRate: 1 / 256, nextK: 36,
  firstNatural: { k: 2040, at: 1 },
  firstBerry: { k: 36, at: 2, windowStart: 0, windowEnd: 2 },
  shinyVariant: { naturalRate: 1 / 16, berryRate: 1 / 8, firstNatural: { k: 36, at: 2 } },
};

test("speciesCard：主数字、窗口、对比与不可产", () => {
  const html = comp.speciesCard(plan);
  assert.match(html, /伊布/);
  assert.match(html, /第 36 颗/);
  assert.match(html, /换成闪光亲本/);
  assert.match(html, /喂 1 个靛莓果/);
  assert.match(comp.speciesCard({ ok: false, error: "这只宝可梦不能产蛋" }), /不能产蛋/);
});

test("speciesCard：喂果更早时主行带窗口，并列出不喂果对比与两组概率", () => {
  const html = comp.speciesCard({
    ...plan,
    firstNatural: { k: 2040, at: BASE + 300 * 24 * 3600e3 },
    firstBerry: { k: 36, at: BASE + 4 * 3600e3, windowStart: BASE, windowEnd: BASE + 4 * 3600e3 },
    shinyVariant: { ...plan.shinyVariant, firstNatural: { k: 36, at: BASE + 4 * 3600e3 } },
  });
  assert.match(html, /class="res"/);
  assert.match(html, /<b>伊布<\/b>/);
  assert.match(html, /第 36 颗 · 12\/02 01:14/);
  assert.match(html, /21:14–01:14 喂 1 个靛莓果/);
  assert.match(html, /不喂果：第 2040 颗 · /);
  assert.match(html, /换成闪光亲本：第 36 颗 · 12\/02 01:14/);
  assert.match(html, /普通亲本：自然 0\.20% · 喂果 0\.39%/);
  assert.match(html, /闪光亲本：自然 6\.25% · 喂果 12\.5%/);
  assert.match(html, /class="res-note">假设现在替换亲本，k 从当前计数继续</);
});

test("speciesCard：自然闪更早时主行是自然，喂果仅作次要行且不显示窗口", () => {
  const html = comp.speciesCard({
    ...plan,
    firstNatural: { k: 89, at: BASE + 24 * 3600e3 },
    firstBerry: {
      k: 240,
      at: BASE + 8 * 24 * 3600e3,
      windowStart: BASE + 8 * 24 * 3600e3 - 4 * 3600e3,
      windowEnd: BASE + 8 * 24 * 3600e3,
    },
    shinyVariant: { ...plan.shinyVariant, firstNatural: null },
  });
  assert.match(html, /第 89 颗 · 12\/02 21:14/);
  assert.match(html, /喂果：第 240 颗 · /);
  assert.doesNotMatch(html, /喂 1 个靛莓果/);
  assert.doesNotMatch(html, /换成闪光亲本/);
});

test("speciesCard：两种结果都没有时显示扫描范围内没有", () => {
  const html = comp.speciesCard({
    ...plan,
    firstNatural: null,
    firstBerry: null,
    shinyVariant: { ...plan.shinyVariant, firstNatural: null },
  });
  assert.match(html, /扫描范围内没有/);
  assert.doesNotMatch(html, /换成闪光亲本/);
});

test("speciesCard：蛋槽已满时显示暂停文案而不是扫描范围内没有", () => {
  const html = comp.speciesCard({
    ...plan,
    paused: true,
    nextLayAt: null,
    firstNatural: null,
    firstBerry: null,
    shinyVariant: { ...plan.shinyVariant, firstNatural: null },
  });
  assert.match(html, /<b>伊布<\/b>/);
  assert.match(html, /蛋槽已满 · 孵出一颗后再查/);
  assert.doesNotMatch(html, /扫描范围内没有/);
});

test("speciesCard：产物物种与目标不同时显示蛋物种并转义", () => {
  const html = comp.speciesCard({
    ...plan,
    targetId: 490,
    targetName: "玛纳霏",
    eggId: 489,
    eggName: "霏<欧>纳",
  });
  assert.match(html, /蛋：霏&lt;欧&gt;纳 #489/);
  assert.doesNotMatch(html, /蛋：霏<欧>纳/);
});

test("speciesCard：不可产时只输出转义后的错误文案", () => {
  assert.equal(comp.speciesCard({ ok: false, error: "这只<宝可梦>不能产蛋" }), "这只&lt;宝可梦&gt;不能产蛋");
});

test("searchBox：输入框带固定 placeholder，并转义给定值", () => {
  const html = comp.searchBox('伊布 "x"');
  assert.match(html, /^<input/);
  assert.match(html, /placeholder="输入名字或图鉴号，如 伊布 \/ 133"/);
  assert.match(html, /value="伊布 &quot;x&quot;"/);
  assert.match(comp.searchBox(), /value=""/);
});

test("quickChips：每个已知 id 一个 chip，跳过未知 id 并转义名称", () => {
  const pokemon = { 25: { name: "皮卡丘" }, 133: { name: "伊布" } };
  assert.equal(
    comp.quickChips([133, 999, 25], pokemon),
    '<button class="chip">伊布</button><button class="chip">皮卡丘</button>',
  );
  assert.match(comp.quickChips([1], { 1: { name: "<b>" } }), /&lt;b&gt;/);
  assert.equal(comp.quickChips([], pokemon), "");
  assert.equal(comp.quickChips([1], null), "");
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

// ---------- 全局约束 ----------

test("所有构建器都不输出内联事件或内联样式", () => {
  const outputs = [
    comp.actionBar({ kind: "feed", at: row.layAt, windowStart: BASE, windowEnd: row.layAt }),
    comp.eggCell(row),
    comp.tooltip(ratedRow),
    comp.laidStrip([{ speciesName: "伊布", hatchAt: BASE + 60e3 }], BASE),
    comp.legend(),
    comp.speciesCard(plan),
    comp.searchBox("伊布"),
    comp.quickChips([133], { 133: { name: "伊布" } }),
  ];
  for (const html of outputs) {
    assert.doesNotMatch(html, /\son[a-z]+=/i);
    assert.doesNotMatch(html, /style=/);
  }
});
