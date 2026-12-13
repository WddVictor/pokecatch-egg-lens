const { test } = require("node:test");
const assert = require("node:assert/strict");

const chapters = [
  { name: "灰色徽章", region: "kanto" },
  { name: "四天王：科拿", region: "kanto" },
  { name: "联盟冠军", region: "kanto" },
  { name: "虫虫徽章", region: "unova" },
  { name: "四天王：婉龙", region: "unova" },
  { name: "联盟冠军", region: "unova" },
];
const wildChapters = [
  {},
  { league: true },
  { league: true },
  {},
  { league: true },
  { league: true },
];
const regionNames = { kanto: "关都", unova: "合众" };

function model() {
  return require("../loop-chapters.js").create({ chapters, wildChapters, regionNames });
}

function save(overrides = {}) {
  return { adv: { unlocked: 5, ...overrides } };
}

test("loopChapters：章节本地编号、联盟键和章节名", () => {
  const loops = model();
  const chapter = loops.chapterAt(3);
  assert.equal(chapter.name, "虫虫徽章");
  assert.equal(chapter.regionKey, "unova");
  assert.equal(chapter.regionName, "合众");
  assert.equal(chapter.localIndex, 1);
  assert.equal(chapter.league, false);
  assert.equal(loops.loopKeyOf(0), "0");
  assert.equal(loops.loopKeyOf(1), "L");
  assert.equal(loops.loopKeyOf(2), "L");
  assert.equal(loops.loopKeyOf(4), "L:unova");
  assert.equal(loops.loopKeyOf(5), "L:unova");
});

test("loopChapters：解析普通章节和联盟章节，并合并联盟输入", () => {
  const loops = model();
  const parsed = loops.parse("3|虫虫徽章\n4|四天王：婉龙\n5|联盟冠军", save());
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].key, "3");
  assert.equal(parsed.rows[0].detail, "合众 · 第1章");
  assert.equal(parsed.rows[1].key, "L:unova");
  assert.equal(parsed.rows[1].kind, "league");
  assert.equal(parsed.rows[1].name, "联盟循环");
  assert.deepEqual(parsed.rows[1].indices, [4, 5]);
  assert.equal(parsed.rows[1].detail, "合众 · 输入 4、5");
  assert.deepEqual(parsed.rows[1].jump, { kind: "league", regionKey: "unova", key: "L:unova" });
});

test("loopChapters：允许备用分隔符和注释，忽略空行", () => {
  const loops = model();
  const parsed = loops.parse("# 推荐\n\n0｜灰色徽章\n 3，虫虫徽章 \n", save());
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows.map(row => row.key), ["0", "3"]);
  assert.equal(parsed.rows[0].detail, "关都 · 第1章");
});

test("loopChapters：名字不匹配、越界和未解锁都阻止应用", () => {
  const loops = model();
  assert.match(loops.parse("3|错误名字", save()).errors[0], /是「虫虫徽章」/);
  assert.match(loops.parse("9|不存在", save()).errors[0], /不存在/);
  assert.match(loops.parse("4|四天王：婉龙", save({ unlocked: 3 })).errors[0], /尚未解锁/);
  assert.match(loops.parse("x|虫虫徽章", save()).errors[0], /无法解析/);
  assert.match(loops.parse("3|虫虫徽章", null).errors[0], /没有找到/);
});

test("loopChapters：当前循环显示普通章节、联盟和未知键", () => {
  const loops = model();
  const rows = loops.current({ adv: { loops: [3, "L:unova", "bogus"] } });
  assert.deepEqual(rows.map(row => row.key), ["3", "L:unova", "bogus"]);
  assert.equal(rows[0].name, "虫虫徽章");
  assert.equal(rows[0].detail, "合众 · 第1章");
  assert.equal(rows[2].kind, "unknown");
  assert.equal(rows[2].jump, null);
  assert.equal(rows[1].name, "联盟循环");
  assert.equal(rows[1].detail, "合众 · 整段联盟");
});

test("loopChapters：当前循环复制为可再次粘贴的全局索引列表", () => {
  const loops = model();
  assert.equal(
    loops.copyText({ adv: { loops: [3, "L:unova", "bogus"] } }),
    "3|虫虫徽章\n4|四天王：婉龙",
  );
  assert.equal(loops.copyText({ adv: { loops: [] } }), "");
  assert.equal(loops.copyText({ adv: { loops: ["bogus"] } }), "");
});

test("loopChapters：应用计划清空全部当前项并设置目标", () => {
  const loops = model();
  const current = loops.current({ adv: { loops: [3, "L:unova"] } });
  const target = loops.parse("4|四天王：婉龙", save()).rows;
  const plan = loops.plan(current, target);
  assert.deepEqual(plan.clear.map(row => row.key), ["3", "L:unova"]);
  assert.deepEqual(plan.set.map(row => row.key), ["L:unova"]);
  assert.deepEqual(plan.regions, ["unova"]);
  assert.deepEqual(plan.unknown, []);
});

test("loopChapters：未知当前循环单列，应用前由调用方阻止", () => {
  const loops = model();
  const current = loops.current({ adv: { loops: ["bogus", 3] } });
  const plan = loops.plan(current, loops.parse("4|四天王：婉龙", save()).rows);
  assert.deepEqual(plan.clear.map(row => row.key), ["3"]);
  assert.deepEqual(plan.unknown.map(row => row.key), ["bogus"]);
});
