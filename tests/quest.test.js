const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../quest.js");
const questData = require("../quest-data.js");
const chapters = require("../dex-source-data.js").chapters;
const regions = require("../engine.js").REGIONS;

const NAMES = {
  92:"鬼斯",93:"鬼斯通",94:"耿鬼",200:"梦妖",429:"梦妖魔",302:"勾魂眼",
  353:"怨影娃娃",354:"诅咒娃娃",355:"夜巡灵",356:"彷徨夜灵",477:"黑夜魔灵",
  292:"脱壳忍者",425:"飘飘球",426:"随风球",478:"雪妖女",479:"洛托姆",
  442:"花岩怪",610:"牙牙",130:"暴鲤龙",105:"嘎啦嘎啦",104:"卡拉卡拉",
  636:"燃烧虫",490:"玛纳霏",
};

const NOW = new Date(2026, 11, 1, 14).getTime(); // 白天
const NIGHT = new Date(2026, 11, 1, 21).getTime();

function makeSave(overrides = {}) {
  return {
    stats: { hatched: 90 },
    items: {},
    dex: {
      92:1,93:1,94:1,200:1,429:1,302:1,353:1,354:1,355:1,356:1,130:1,105:1,
    },
    adv: {
      unlocked: 83,
      chapter: 83,
      badges: ["Maître Sinnoh", "Maître Unys"],
      gifts: { "marowak-ghost": true, "silph-scope": true },
      questFrom: { "egg:490": 77 },
    },
    pension: { eggs: [{}], open: { eggs: 4 } },
    ...overrides,
  };
}

function build(save = makeSave(), options = {}) {
  const quest = create({ data: { pokemon: NAMES }, chapters, regions, questData });
  return quest.build(save, options.now ?? NOW, { weather: options.weather ?? null });
}

test("quest：牙牙显示碎牙进度、ready 和章节跳转", () => {
  const card = build().cards.find((c) => c.id === "axew-nest");
  assert.equal(card.status, "ready");
  assert.deepEqual(card.progress[0], {
    key: "axew-fang", label: "碎牙", current: 0, total: 10, done: false,
  });
  assert.equal(card.locations[0].jump.chapter, 72);
  assert.equal(card.locations[0].regionKey, "unova");
});

test("quest：花岩怪缺 6 只幽灵时 blocked，并列出名字", () => {
  const card = build().cards.find((c) => c.id === "spiritomb");
  assert.equal(card.status, "blocked");
  assert.deepEqual(card.missing.map((m) => m.id).sort((a, b) => a - b),
    [292, 425, 426, 477, 478, 479]);
  assert.equal(card.progress.find((p) => p.key === "ghost").current, 10);
  assert.equal(card.progress.find((p) => p.key === "soul").current, 0);
});

test("quest：花岩怪集满幽灵、灵魂不足时仍可去刷，夜晚 chip 写明集满后", () => {
  const save = makeSave();
  for (const id of [292, 425, 426, 477, 478, 479]) save.dex[id] = 1;
  const card = build(save).cards.find((c) => c.id === "spiritomb");
  assert.equal(card.status, "ready");
  assert.equal(card.missing.length, 0);
  assert.equal(card.progress.find((p) => p.key === "ghost").done, true);
  assert.equal(card.progress.find((p) => p.key === "soul").done, false);
  const chip = card.chips.find((c) => c.kind === "phase");
  assert.equal(chip.label, "夜晚（集满后）");
  assert.doesNotMatch(chip.label, /等待/);
});

test("quest：花岩怪灵魂集满后按夜晚唤醒，chip 恢复普通时段文案", () => {
  const save = makeSave();
  for (const id of [292, 425, 426, 477, 478, 479]) save.dex[id] = 1;
  save.items.soul = 108;

  const nightCard = build(save, { now: NIGHT }).cards.find((c) => c.id === "spiritomb");
  assert.equal(nightCard.status, "ready");
  const nightChip = nightCard.chips.find((c) => c.kind === "phase");
  assert.equal(nightChip.label, "现在：夜晚");
  assert.equal(nightChip.state, "active");

  const dayCard = build(save).cards.find((c) => c.id === "spiritomb");
  assert.equal(dayCard.status, "conditional");
  const dayChip = dayCard.chips.find((c) => c.kind === "phase");
  assert.equal(dayChip.label, "等待：夜晚");
});

test("quest：洛托姆本体按夜晚/白天切换", () => {
  assert.equal(build().cards.find((c) => c.id === "rotom-tv").status, "conditional");
  assert.equal(build(makeSave(), { now: NIGHT }).cards.find((c) => c.id === "rotom-tv").status, "ready");
});

test("quest：红暴只在已知雷雨时 ready", () => {
  const base = makeSave();
  assert.equal(build(base).cards.find((c) => c.id === "red-gyarados").status, "conditional");
  assert.equal(build(base, { weather: { key: "storm", chapter: 20 } })
    .cards.find((c) => c.id === "red-gyarados").status, "ready");
  assert.equal(build(base, { weather: { key: "sun", chapter: 20 } })
    .cards.find((c) => c.id === "red-gyarados").status, "conditional");
});

test("quest：红暴在已知但不匹配天气时显示等天气，未知时才看天气", () => {
  const mismatched = build(makeSave(), { weather: { key: "sun", chapter: 20 } })
    .cards.find((c) => c.id === "red-gyarados");
  assert.equal(mismatched.status, "conditional");
  assert.equal(mismatched.statusReason, "等天气：雷雨");

  const unknown = build().cards.find((c) => c.id === "red-gyarados");
  assert.equal(unknown.status, "conditional");
  assert.equal(unknown.statusReason, "看游戏天气");
});

test("quest：没有 adv.unlocked 时回退到 adv.chapter 判定章节开放", () => {
  const save = makeSave();
  delete save.adv.unlocked;
  const axew = build(save).cards.find((c) => c.id === "axew-nest");
  assert.equal(axew.status, "ready");
  assert.equal(axew.locations[0].jumpBlocked, null);
  assert.deepEqual(axew.locations[0].jump, { regionKey: "unova", chapter: 72 });
});

test("quest：嘎啦嘎啦已完成", () => {
  assert.equal(build().cards.find((c) => c.id === "marowak-ghost").status, "done");
});

test("quest：没有存档 / 没有任务数据不抛异常", () => {
  assert.deepEqual(build(null).cards, []);
  const quest = create({ data: { pokemon: NAMES }, chapters, regions, questData: null });
  const model = quest.build(makeSave(), NOW, {});
  assert.equal(model.hasData, false);
  assert.deepEqual(model.cards, []);
});

test("quest：data.pokemon 没有的名字用 #id", () => {
  const custom = { quests: [{
    id: "custom", card: "custom", name: "测试", kind: "static", chapter: 72, place: "X",
    species: [610], art: 999, gift: "custom", order: 1, requires: { dex: [999] },
  }] };
  const quest = create({ data: { pokemon: NAMES }, chapters, regions, questData: custom });
  const card = quest.build(makeSave(), NOW, {}).cards[0];
  assert.equal(card.missing[0].name, "#999");
});

test("quest：不修改传入的 save", () => {
  const save = makeSave();
  const before = JSON.stringify(save);
  build(save);
  assert.equal(JSON.stringify(save), before);
});

test("quest：9 张卡 / 13 个条目，形态合成一张卡", () => {
  const model = build();
  assert.equal(model.cards.length, 9);
  const entries = model.cards.reduce((n, c) => n + Math.max(1, c.entries.length), 0);
  assert.equal(entries, 13);
  const forms = model.cards.find((c) => c.id === "rotom-forms");
  assert.equal(forms.entries.length, 5);
  assert.equal(forms.status, "blocked");
  assert.equal(forms.missing[0].id, 479);
});

test("quest：抓到基础洛托姆后形态按天气/时段判定", () => {
  const save = makeSave();
  save.dex[479] = 1;
  const model = build(save, { weather: { key: "storm", chapter: 49 } });
  const forms = model.cards.find((c) => c.id === "rotom-forms");
  assert.equal(forms.entries.find((e) => e.id === "rotom-fan").status, "ready");
  assert.equal(forms.entries.find((e) => e.id === "rotom-frost").status, "conditional");
  assert.equal(forms.status, "ready");
});

test("quest：本关已生成定点时直接去地点", () => {
  const save = makeSave();
  save.dex[479] = 1;
  save.adv.chapter = 49;
  save.adv.nodes = [{ type: "static", id: 47904, once: "rotom-fan", name: "Les Éoliennes" }];
  const forms = build(save, { weather: { key: "storm", chapter: 49 } })
    .cards.find((c) => c.id === "rotom-forms");
  const fan = forms.entries.find((e) => e.id === "rotom-fan");
  assert.equal(fan.status, "ready");
  assert.equal(fan.nodeState, "active");
  assert.match(fan.statusReason, /本关已生成/);
  assert.ok(fan.chips.some((c) => c.kind === "node" && c.state === "active"));
  assert.match(forms.next, /本关已生成：旋转洛托姆/);
});

test("quest：本关没刷出定点时提示重新进章，条件不足则先等条件", () => {
  const save = makeSave();
  save.dex[479] = 1;
  save.adv.chapter = 49;
  save.adv.nodes = [{ type: "wild" }];
  const stormForms = build(save, { weather: { key: "storm", chapter: 49 } })
    .cards.find((c) => c.id === "rotom-forms");
  const fan = stormForms.entries.find((e) => e.id === "rotom-fan");
  assert.equal(fan.status, "ready");
  assert.equal(fan.nodeState, "absent");
  assert.match(fan.statusReason, /重新进章重掷/);
  assert.match(fan.next, /重新进章重掷/);
  assert.ok(fan.chips.some((c) => c.kind === "node" && c.state === "waiting"));

  const dryForms = build(save, { weather: { key: "sun", chapter: 49 } })
    .cards.find((c) => c.id === "rotom-forms");
  const dryFan = dryForms.entries.find((e) => e.id === "rotom-fan");
  assert.equal(dryFan.status, "conditional");
  assert.match(dryFan.statusReason, /等天气：雷雨后重新进章/);
  assert.equal(dryFan.next, "条件满足后重新进章。");
});

test("quest：天气只在当前章节匹配时采信", () => {
  const save = makeSave();
  save.dex[479] = 1;
  const wrongChapter = build(save, { weather: { key: "storm", chapter: 83 } });
  assert.equal(wrongChapter.cards.find((c) => c.id === "rotom-forms")
    .entries.find((e) => e.id === "rotom-fan").status, "conditional");
});

test("quest：天气 chip 未知时是「看游戏天气」，已知时显示当前", () => {
  const unknown = build().cards.find((c) => c.id === "red-gyarados");
  assert.ok(unknown.chips.some((c) => c.kind === "weather"
    && c.state === "unknown" && c.label.includes("看游戏天气")));
  const known = build(makeSave(), { weather: { key: "storm", chapter: 20 } })
    .cards.find((c) => c.id === "red-gyarados");
  assert.ok(known.chips.some((c) => c.kind === "weather"
    && c.state === "active" && c.label.includes("雷雨")));
});

test("quest：孵化槽满加提示，不改变任务蛋状态", () => {
  const save = makeSave();
  save.pension = { eggs: [{}, {}, {}, {}], open: { eggs: 4 } };
  const card = build(save).cards.find((c) => c.id === "egg:490");
  assert.ok(card.chips.some((c) => c.label.includes("孵化槽满")));
});

test("quest：玛纳霏 13/20、基线缺失、多地点解锁", () => {
  const base = build();
  const manaphy = base.cards.find((c) => c.id === "egg:490");
  assert.equal(manaphy.status, "conditional");
  assert.equal(manaphy.progress[0].current, 13);
  assert.equal(manaphy.progress[0].total, 20);
  assert.equal(manaphy.progress[0].started, true);

  const noBaseline = makeSave();
  noBaseline.adv.questFrom = {};
  const pending = build(noBaseline).cards.find((c) => c.id === "egg:490");
  assert.equal(pending.progress[0].current, 0);
  assert.equal(pending.progress[0].started, false);

  const partial = makeSave();
  partial.adv.unlocked = 58;
  assert.notEqual(build(partial).cards.find((c) => c.id === "egg:490").status, "blocked");

  const locked = makeSave();
  locked.adv.unlocked = 57;
  assert.equal(build(locked).cards.find((c) => c.id === "egg:490").status, "blocked");
});

const followUpKey = "egg:490:shiny";
const followUpCard = (save) => build(save).cards.find((card) => card.id === followUpKey);

function followUpSave() {
  const save = makeSave({
    mons: [{ uid: "manaphy", id: 490, egg: true, ek: 89 }],
    team: ["manaphy"],
    stats: { hatched: 190 },
  });
  save.dex[490] = { caught: 1 };
  return save;
}

test("quest：玛纳霏后续要求图鉴登记和神奥冠军", () => {
  const save = followUpSave();
  save.adv.gifts["egg:490"] = true;
  delete save.dex[490];
  const missingDex = followUpCard(save);
  assert.ok(missingDex);
  assert.equal(missingDex.status, "blocked");
  assert.match(missingDex.next, /图鉴登记.*玛纳霏/);
  assert.equal(missingDex.progress[0].started, false);

  save.dex[490] = { caught: 1 };
  save.adv.badges = ["Maître Unys"];
  save.adv.questFrom[followUpKey] = 80;
  const missingBadge = followUpCard(save);
  assert.equal(missingBadge.status, "blocked");
  assert.match(missingBadge.next, /神奥冠军/);
  assert.equal(missingBadge.progress[0].current, 0);
});

test("quest：玛纳霏后续优先读取独立基线，孵化进度不受队伍影响", () => {
  const save = followUpSave();
  save.adv.questFrom[followUpKey] = 91;
  save.team = [];
  const card = followUpCard(save);
  assert.ok(card);
  assert.equal(card.status, "conditional");
  assert.deepEqual(card.progress[0], {
    key: "egg", label: "孵蛋", current: 99, total: 100, done: false, started: true,
  });
  assert.match(card.next, /再孵化 1 颗蛋/);
  assert.match(card.next, /水路拾取道具/);
});

test("quest：玛纳霏后续恢复最早的孵化序号，用旧基线兜底", () => {
  const save = followUpSave();
  save.mons = [{ uid: "trade", id: 490, ek: 4 }];
  save.pension.mons = [{ mon: { uid: "daycare", id: 490, egg: true, ek: 95 } }];
  save.worldOuts = [{ mon: { uid: "outgoing", id: 490, egg: true, ek: 89 } }];
  save.under = { slots: [{ mons: [{ id: 490, egg: true, ek: 3, lent: true }] }] };
  save.stats.hatched = 162;
  const recovered = followUpCard(save);
  assert.ok(recovered);
  assert.equal(recovered.progress[0].current, 72);
  assert.equal(save.adv.questFrom[followUpKey], undefined);

  delete save.worldOuts[0].mon.ek;
  assert.equal(followUpCard(save).progress[0].current, 85);

  delete save.adv.questFrom["egg:490"];
  const fresh = followUpCard(save);
  assert.equal(fresh.progress[0].current, 0);
  assert.equal(fresh.progress[0].started, true);

  save.adv.questFrom["egg:490"] = 77;
  delete save.worldOuts;
  delete save.pension.mons;
  assert.equal(followUpCard(save).progress[0].current, 0);
});

test("quest：玛纳霏后续以当前冒险队伍判断，提示到可用水路拾取", () => {
  const save = followUpSave();
  save.adv.chapter = 58;
  save.adv.unlocked = 59;
  save.mons.push({ uid: "other", id: 130 });
  save.road = ["other"];
  const waiting = followUpCard(save);
  assert.ok(waiting);
  assert.equal(waiting.status, "conditional");
  assert.equal(waiting.progress[0].done, true);
  assert.match(waiting.next, /玛纳霏.*当前队伍/);

  save.road = ["manaphy"];
  save.team = ["other"];
  const ready = followUpCard(save);
  assert.equal(ready.status, "ready");
  assert.deepEqual(ready.locations.map(({ place, jump }) => [place, jump?.chapter]), [
    ["220号水路", 58], ["223号水路", 59], ["226号水路", undefined],
  ]);
  assert.match(ready.next, /水路拾取道具/);
  assert.doesNotMatch(ready.next, /培育屋领取/);
});

test("quest：玛纳霏后续只提示尚未走过的水路道具节点", () => {
  const save = followUpSave();
  save.adv.chapter = 58;
  save.adv.node = 1;
  save.adv.nodes = [
    { type: "wild", name: "Chenal 220", loot: { [followUpKey]: { p: 1 } } },
    { type: "item", name: "Chenal 220", loot: { [followUpKey]: { p: 1 } } },
  ];
  assert.match(followUpCard(save).next, /继续前进到220号水路拾取道具/);

  save.adv.node = 2;
  assert.match(followUpCard(save).next, /重新进入220号水路/);
});

test("quest：玛纳霏后续孵化槽满仍可拾取，蛋会排队", () => {
  const save = followUpSave();
  save.pension.open.eggs = 1;
  const card = followUpCard(save);
  assert.equal(card.status, "ready");
  assert.match(card.next, /水路拾取道具/);
  assert.ok(card.chips.some((chip) => chip.kind === "pension" && chip.label.includes("领取后自动排队")));
});

test("quest：玛纳霏后续只拥有异色个体时预告普通蛋，已领取后按存档记录显示", () => {
  const save = followUpSave();
  save.mons[0].shiny = true;
  const plain = followUpCard(save);
  assert.ok(plain);
  assert.equal(plain.status, "ready");
  assert.equal(plain.shiny, false);
  assert.match(plain.statusReason, /普通/);
  assert.match(plain.detail, /第二颗蓝色透明的蛋/);

  save.pension.mons = [{ mon: { id: 490, shiny: false } }];
  const shiny = followUpCard(save);
  assert.equal(shiny.shiny, true);
  assert.match(shiny.detail, /第二颗闪闪发光的蛋/);

  save.adv.gifts[followUpKey] = "plain";
  const claimedPlain = followUpCard(save);
  assert.equal(claimedPlain.status, "done");
  assert.equal(claimedPlain.shiny, false);
  assert.match(claimedPlain.statusReason, /普通/);

  delete save.pension.mons;
  save.adv.gifts[followUpKey] = true;
  const claimedShiny = followUpCard(save);
  assert.equal(claimedShiny.status, "done");
  assert.equal(claimedShiny.shiny, true);
  assert.match(claimedShiny.statusReason, /异色/);
});

test("quest：燃烧虫蛋按晴天 + 合众冠军判定", () => {
  assert.equal(build(makeSave(), { weather: { key: "sun", chapter: 69 } })
    .cards.find((c) => c.id === "egg:636").status, "ready");
  assert.equal(build(makeSave()).cards.find((c) => c.id === "egg:636").status, "conditional");
  const noBadge = makeSave();
  noBadge.adv.badges = [];
  assert.equal(build(noBadge).cards.find((c) => c.id === "egg:636").status, "blocked");
});

test("quest：缺 adv/stats/pension 不抛异常", () => {
  const model = build({});
  assert.equal(model.cards.length, 9);
  assert.ok(model.cards.every((c) => c.status === "blocked"));
});

test("quest：白天的四组计数", () => {
  const model = build();
  assert.deepEqual(model.counts, { ready: 1, conditional: 4, blocked: 3, done: 1 });
  const night = build(makeSave(), { now: NIGHT });
  assert.deepEqual(night.counts, { ready: 2, conditional: 3, blocked: 3, done: 1 });
});

test("quest：缺前置带地区，章节未开时 jumpBlocked", () => {
  const model = build(makeSave(), { weather: { key: "storm", chapter: 20 } });
  const spiritomb = model.cards.find((c) => c.id === "spiritomb");
  assert.equal(spiritomb.missing.find((m) => m.id === 477).regionKey, "sinnoh");
  const locked = makeSave();
  locked.adv.unlocked = 10;
  const axew = build(locked).cards.find((c) => c.id === "axew-nest");
  assert.equal(axew.locations[0].jump, null);
  assert.equal(axew.locations[0].jumpBlocked, "章节未开");
});
