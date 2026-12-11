const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { create } = require("../dex-acquisition.js");

const scope = { self: {} };
runInNewContext(readFileSync(require.resolve("../data.js"), "utf8"), scope);
const acquisition = create(scope.self.PokecatchEggData.pokemon);
const DAY = new Date(2026, 11, 1, 12).getTime();
const NIGHT = new Date(2026, 11, 1, 23).getTime();
const FIRE_DAY = new Date(2026, 11, 4, 12).getTime();
const BUG_DAY = new Date(2026, 11, 6, 12).getTime();
const dex = (save, region = "kanto", now = DAY, weather) =>
  acquisition.missing(save, region, now, weather);
const entry = (rows, id) => rows.find((row) => row.id === id);
const at = (rows, id, where, kind) => entry(rows, id).sources.find((source) =>
  source.place === where && (!kind || source.kind === kind));

test("当前缺失图鉴显示已开放路线、锁定章节与未知来源", () => {
  const save = { dex: { 19: { caught: 1 } }, adv: { chapter: 0, unlocked: 0 } };
  const rows = dex(save);
  assert.equal(rows.length, 150);
  assert.equal(entry(rows, 19), undefined);
  assert.equal(at(rows, 16, "1号道路").status, "ready");
  const eevee = at(rows, 133, "玉虹公寓");
  assert.equal(eevee.type, "剧情赠送");
  assert.equal(eevee.status, "blocked");
  assert.match(eevee.detail, /彩虹徽章/);
  assert.deepEqual(entry(rows, 151).sources, []);
});

test("初始伙伴三选一，已有选择时显示不能重复领取", () => {
  const save = { dex: {}, adv: { chapter: 0, unlocked: 0, gifts: {} } };
  assert.match(at(dex(save), 4, "大木博士的研究所", "gift").detail, /3 选 1/);
  save.adv.gifts.starter = 1;
  const gift = entry(dex(save), 4).sources.find(({ kind, index }) => kind === "gift" && index === 0);
  assert.equal(gift.status, "used");
  assert.match(gift.detail, /已选妙蛙种子/);
  assert.ok(gift.chips.some((chip) => chip.state === "met"));
});

test("夜间限定和天气限定按实际条件标记", () => {
  const save = { dex: {}, adv: { chapter: 1, unlocked: 1 } };
  const day = at(dex(save), 4, "3号道路");
  assert.equal(day.status, "blocked");
  assert.match(day.detail, /夜晚/);
  assert.equal(at(dex(save, "kanto", NIGHT), 4, "3号道路").status, "ready");
  const weather = at(dex(save), 7, "1号道路");
  assert.equal(weather.status, "conditional");
  assert.match(weather.detail, /雨天/);
});

test("剧情礼物读取徽章、奖励前置和已领取状态", () => {
  const save = { dex: {}, travel: { to: ["hoenn"] }, adv: { chapter: 39, unlocked: 39, badges: [], gifts: {} } };
  const gift = (save) => entry(dex(save, "hoenn"), 374).sources.find(({ type }) => type === "剧情赠送");
  assert.equal(gift(save).status, "blocked");
  assert.match(gift(save).detail, /丰缘/);
  save.adv.badges.push("Maître Hoenn");
  assert.equal(gift(save).status, "ready");
  save.adv.gifts.beldum = true;
  assert.equal(gift(save).status, "used");

  const cubone = at(dex({ dex: {}, adv: { chapter: 4, unlocked: 5, gifts: {} } }), 104, "宝可梦塔", "gift");
  assert.equal(cubone.status, "blocked");
  assert.match(cubone.detail, /西尔佛/);
});

test("未开放地区和依初始伙伴决定的赠品显示各自的条件", () => {
  const gift = (save) => entry(dex(save, "unova"), 515).sources.find(({ type }) => type === "剧情赠送");
  assert.match(gift({ dex: {}, adv: { chapter: 0, unlocked: 0 } }).detail, /解锁合众/);
  const save = { dex: {}, travel: { to: ["unova"] }, adv: { chapter: 66, unlocked: 66, gifts: { "starter-unova": 498 } } };
  assert.equal(gift(save).status, "used");
  save.adv.gifts["starter-unova"] = 495;
  assert.equal(gift(save).status, "ready");
});

test("来源带结构化 chips、regionKey 与 regionOpen", () => {
  const save = { dex: {}, adv: { chapter: 1, unlocked: 1 } };
  const route = at(dex(save), 4, "3号道路");
  assert.equal(route.regionKey, "kanto");
  assert.equal(route.regionOpen, true);
  assert.ok(route.chips.some((chip) => chip.kind === "phase" && chip.state === "waiting"));

  const weather = at(dex(save), 7, "1号道路");
  assert.equal(weather.status, "conditional");
  assert.ok(weather.chips.some((chip) => chip.kind === "weather" && chip.state === "unknown"));

  const gift = at(dex({ dex: {}, adv: { chapter: 0, unlocked: 0 } }), 4, "大木博士的研究所", "gift");
  assert.ok(gift.chips.some((chip) => /3 选 1/.test(chip.label) && chip.state === "met"));

  const locked = entry(dex({ dex: {}, adv: { chapter: 0, unlocked: 0 } }, "unova"), 515)
    .sources.find((source) => source.type === "剧情赠送");
  assert.equal(locked.regionOpen, false);
});

test("季节与潮汐来源带对应 chip", () => {
  const unova = at(dex({ dex: {}, adv: { chapter: 74, unlocked: 74 } }, "unova"), 585, "龙螺旋之塔");
  assert.ok(unova.chips.some((chip) => chip.kind === "season"));

  const hoenn = at(dex({ dex: {}, adv: { chapter: 39, unlocked: 39 } }, "hoenn"), 361, "冰之间");
  assert.ok(hoenn.chips.some((chip) => chip.kind === "tide"));
});

test("sourcesFor：返回单只宝可梦的全部已判定来源", () => {
  const save = { dex: {}, adv: { chapter: 0, unlocked: 0, gifts: {} } };
  const sources = acquisition.sourcesFor(4, save, DAY);
  assert.ok(sources.some((s) => s.kind === "gift" && s.status === "ready" && /3 选 1/.test(s.detail)));
  assert.deepEqual(acquisition.sourcesFor(151, save, DAY), []);
});

test("来源带资源键：三选一礼物共享同一个 gift 资源", () => {
  const save = { dex: {}, adv: { chapter: 0, unlocked: 0, gifts: {} } };
  const bulba = acquisition.sourcesFor(4, save, DAY).find((s) => s.kind === "gift");
  const char = acquisition.sourcesFor(1, save, DAY).find((s) => s.kind === "gift");
  assert.equal(bulba.resource, "gift:starter");
  assert.equal(char.resource, "gift:starter");
});

const weatherQuery = (key, source, next) => ({
  at: () => ({ key, source }),
  next: () => next,
});

test("天气查询：实测匹配、转天气时间与未知回退", () => {
  const save = { dex: {}, adv: { chapter: 1, unlocked: 1 } };
  const rainy = at(dex(save, "kanto", DAY, weatherQuery("rain", "live", undefined)), 7, "1号道路");
  assert.equal(rainy.status, "ready");
  assert.match(rainy.detail, /现在：雨天/);

  const changeAt = new Date(2026, 11, 1, 14, 0).getTime();
  const wrong = at(dex(save, "kanto", DAY, weatherQuery("sun", "model", { at: changeAt, key: "rain" })), 7, "1号道路");
  assert.equal(wrong.status, "blocked");
  assert.match(wrong.detail, /推算：晴天 · 预计14:00转雨天/);

  const none = at(dex(save, "kanto", DAY, weatherQuery("sun", "live", null)), 7, "1号道路");
  assert.match(none.detail, /现在：晴天 · 24小时内无雨天/);

  const unknown = at(dex(save, "kanto", DAY, { at: () => undefined, next: () => undefined }), 7, "1号道路");
  assert.equal(unknown.status, "conditional");
  assert.match(unknown.detail, /请看游戏天气/);
});

test("天气查询：未解锁章节不显示转天气时间，跨天与多天气文案正确", () => {
  const changeAt = new Date(2026, 11, 1, 14, 0).getTime();
  const locked = at(
    dex({ dex: {}, adv: { chapter: 0, unlocked: 0 } }, "kanto", DAY,
      weatherQuery("sun", "model", { at: changeAt, key: "rain" })),
    60, "5号道路",
  );
  assert.match(locked.detail, /推进/);
  assert.match(locked.detail, /需要雨天/);
  assert.doesNotMatch(locked.detail, /预计/);

  const tomorrow = new Date(2026, 11, 2, 3, 0).getTime();
  const overnight = at(dex({ dex: {}, adv: { chapter: 1, unlocked: 1 } }, "kanto", DAY,
    weatherQuery("sun", "model", { at: tomorrow, key: "rain" })), 7, "1号道路");
  assert.match(overnight.detail, /明天03:00转雨天/);

  const multi = at(dex({ dex: {}, adv: { chapter: 6, unlocked: 6 } }, "kanto", DAY,
    weatherQuery("sun", "model", { at: changeAt, key: "storm" })), 54, "6号道路");
  assert.match(multi.detail, /预计14:00转雨天或雷雨/);
});

test("天气查询：时段不满足时不给转天气时间", () => {
  const save = { dex: {}, adv: { chapter: 6, unlocked: 6 } };
  const changeAt = new Date(2026, 11, 1, 14, 0).getTime();
  const source = at(dex(save, "kanto", DAY, weatherQuery("sun", "model", { at: changeAt, key: "rain" })), 88, "8号道路");
  assert.equal(source.status, "blocked");
  assert.match(source.detail, /需要夜晚/);
  assert.doesNotMatch(source.detail, /预计/);
});

test("天气查询：后续条件未满足时不给转天气时间", () => {
  const save = { dex: {}, adv: { chapter: 0, unlocked: 0 }, items: {} };
  const changeAt = new Date(2026, 11, 1, 14, 0).getTime();
  const route = {
    kind: "egg", chapter: 0, place: "测试地点", key: "test-egg", ids: [636],
    skies: ["rain"], item: "fire-stone", amount: 1,
  };
  const source = acquisition.sourceStatus(
    route, save, DAY, weatherQuery("sun", "model", { at: changeAt, key: "rain" }),
  );
  assert.equal(source.status, "blocked");
  assert.match(source.detail, /缺 1 个fire-stone/);
  assert.doesNotMatch(source.detail, /预计/);
});

test("卡洛斯初始伙伴、道路、固定遇敌与后日谈来源使用游戏章节", () => {
  const before = { dex: {}, adv: { chapter: 83, unlocked: 83 } };
  const kalos = { dex: {}, adv: { chapter: 84, unlocked: 84 } };
  assert.equal(dex(kalos, "kalos").length, 72);
  assert.equal(at(dex(before, "kalos"), 650, "朝香镇", "gift").regionOpen, false);
  assert.equal(at(dex(kalos, "kalos"), 650, "朝香镇", "gift").status, "ready");
  const bunnelby = at(dex(kalos, "kalos"), 659, "2号道路", "wild");
  assert.equal(bunnelby.index, 84);
  assert.equal(bunnelby.region, "卡洛斯");
  assert.equal(bunnelby.status, "ready");
  assert.equal(at(dex(kalos, "kalos"), 696, "闪耀洞窟", "gift").index, 87);
  assert.equal(at(dex(kalos, "kalos"), 650, "朋友狩猎", "wild").status, "blocked");
  const snorlax = acquisition.sourcesFor(143, kalos, DAY).find((s) => s.regionKey === "kalos" && s.kind === "static");
  assert.equal(snorlax.index, 86);
});

test("朋友狩猎按 Paris 日期当天属性过滤", () => {
  const save = { dex: {}, adv: { chapter: 101, unlocked: 101 } };
  const steel = at(dex(save, "kalos", DAY), 668, "朋友狩猎", "wild");
  assert.equal(steel.status, "blocked");
  assert.match(steel.detail, /今天朋友狩猎：钢属性/);
  assert.match(steel.detail, /等火/);

  const fire = at(dex(save, "kalos", FIRE_DAY), 668, "朋友狩猎", "wild");
  assert.equal(fire.status, "ready");
  assert.match(fire.detail, /今天朋友狩猎：火属性/);
});

test("野外来源区分卡洛斯花色、南瓜尺寸与随客户端变化的花纹", () => {
  const save = { dex: {}, adv: { chapter: 101, unlocked: 101 } };
  const yellow = acquisition.sourcesFor(66901, save, DAY);
  assert.ok(yellow.some((source) => source.index === 85 && source.place === "4号道路" && source.status === "ready"));
  assert.ok(!yellow.some((source) => source.place === "7号道路"));
  const pumpkin = (now) => acquisition.sourcesFor(71001, save, now).find((source) =>
    source.place === "16号道路");
  assert.equal(pumpkin(DAY).status, "blocked");
  assert.equal(pumpkin(NIGHT).status, "ready");
  assert.equal(at(dex(save, "kalos", BUG_DAY), 666, "朋友狩猎").status, "conditional");
});
