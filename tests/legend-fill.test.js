const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const data = require("../battle-data.js");
const model = require("../legend-model.js");
const content = readFileSync(join(__dirname, "..", "content.js"), "utf8");

function makeSave() {
  return {
    mons: [
      { uid: "a", id: 250, level: 100 },
      { uid: "b", id: 6, level: 100 },
      { uid: "c", id: 150, level: 100 },
      { uid: "d", id: 3, level: 100 },
      { uid: "mythical", id: 151, level: 100 },
    ],
    team: [], eventTeams: {}, dex: { 250: {} }, elite: { 250: { t: 1 } }, adv: {}, under: { best: 100 },
  };
}

test("legend fill：下一阶允许填入部分队伍", () => {
  assert.equal(model.legendFillBlock(makeSave(), 250, 2, ["a", "b"]), null);
});

test("legend fill：夜间区域在白天也可填入", () => {
  const save = makeSave();
  save.mons.push({ uid: "palkia", id: 484, level: 100 });
  save.dex[484] = {};
  save.adv = { chapter: 0, badges: ["Forêt"] };
  assert.equal(model.legendFillBlock(save, 484, 1, ["b"]), null);
});

test("legend fill：不限制填写阶段，历史阶和更高阶都可填入", () => {
  const save = makeSave();
  assert.equal(model.legendFillBlock(save, 250, 1, ["a", "b"]), null);
  assert.equal(model.legendFillBlock(save, 250, 3, ["a", "b"]), null);
});

test("legend fill：禁止填入尚未通关的区域", () => {
  const save = makeSave();
  save.dex = {};
  save.elite = {};
  assert.match(model.legendFillBlock(save, 250, 1, ["b"]), /通关/);
});

test("legend fill：传说和幻之宝可梦合计最多一只", () => {
  const save = makeSave();
  assert.match(model.legendFillBlock(save, 250, 2, ["a", "b", "c"]), /传说/);
  assert.match(model.legendFillBlock(save, 250, 2, ["a", "mythical"]), /传说/);
});

test("legend fill：拒绝缺失的 UID 和重复成员", () => {
  const save = makeSave();
  assert.match(model.legendFillBlock(save, 250, 2, ["missing"]), /不可用/);
  assert.match(model.legendFillBlock(save, 250, 2, ["b", "b"]), /重复/);
});

test("legend fill：普通区域第 V 阶后的 ✦ 及捕获后仍可填入", () => {
  const save = makeSave();
  save.elite[250] = { t: 5 };
  assert.equal(model.legendFillBlock(save, 250, 5, ["b"]), null);
  assert.equal(model.legendFillBlock(save, 250, 6, ["b"]), null);
  save.elite[250].cx = { caught: 1 };
  assert.equal(model.legendFillBlock(save, 250, 6, ["b"]), null);
});

test("legend fill：拒绝同物种的普通和异色个体、同组形态及互斥组合", () => {
  const save = makeSave();
  save.mons.push(
    { uid: "shiny", id: 6, shiny: true, level: 100 },
    { uid: "rotom", id: 479, level: 100 },
    { uid: "heat", id: 47901, level: 100 },
    { uid: "reshiram", id: 643, level: 100 },
    { uid: "black", id: 64602, level: 100 },
  );
  assert.match(model.legendFillBlock(save, 250, 2, ["b", "shiny"]), /物种/);
  assert.match(model.legendFillBlock(save, 250, 2, ["rotom", "heat"]), /形态/);
  assert.match(model.legendFillBlock(save, 250, 2, ["reshiram", "black"]), /互斥/);
});

test("legend fill：登记队伍有多余成员或顺序不符时允许覆盖填入", () => {
  const save = makeSave();
  save.eventTeams["zone:250"] = ["b"];
  assert.equal(model.legendFillBlock(save, 250, 2, ["b", "a"]), null);
  for (const original of [["b", "a", "d"], ["a", "b"]]) {
    save.eventTeams["zone:250"] = original;
    assert.equal(model.legendFillBlock(save, 250, 2, ["b", "a"]), null);
  }
});

function nativeFill({
  mega = false, megaBase = true, megaStartsOffHome = false, fixedNow, megaTier = 7,
  megaZone = 71501, presentedBoss = megaZone, raidHasDrawer = megaBase,
  entryAvailable = true, confirm = true, original = [], order = mega ? ["m1", "m2", "m3"] : ["b", "a"],
  closeStuck = false, failAddition = false, replacePicker = false, replaceBeforeEdit = false,
  changeOnNavigation = false, badFinalOrder = false, unreadableAfterEdit = false, hiddenUid = null, virtualUid = null,
  renamedMap = false, lockedUid = null, dedupeOnOpen = false, existingPicker = null,
  daily = null, megaHistory = false, searchBroken = false, megaChoices = [], lockedMegaChoices = [],
} = {}) {
  const save = makeSave();
  save.mons.push(
    { uid: "shiny", id: 6, shiny: true, level: 100 },
    { uid: "pikachu", id: 25, level: 100 },
    { uid: "blastoise", id: 9, level: 100 },
    { uid: "pidgeot", id: 18, level: 100 },
  );
  if (mega) {
    save.mons = [
      { uid: "m1", id: 6, level: 100 },
      { uid: "m2", id: 9, level: 100 },
      { uid: "m3", id: 3, level: 100 },
    ];
    if (megaBase) save.mons.push({ uid: "base", id: megaZone === 73801 ? 380 : 150, level: 100 });
    save.adv = { badges: ["Forêt", "Maître Kalos"] };
    save.elite = { [megaZone]: { r: { t: 0 } } };
  }
  if (original.includes("duplicate")) {
    const duplicate = save.mons.find(mon => mon.uid === (mega ? "m1" : "a"));
    save.mons.push({ ...duplicate, uid: "duplicate" });
  }
  const key = "zone:" + (mega ? megaZone : 250);
  save.team = ["a", "d"];
  save.eventTeams = { [key]: [...original], candy: ["c"] };
  const clicks = [];
  const edits = [];
  const messages = [];
  let screen = mega ? "adventure" : "raid";
  let raidHome = !megaStartsOffHome;
  let megaOpen = false;
  let region = "kanto";
  let detail = false;
  let picker = existingPicker;
  let activity = "other";
  let query = "";
  let unreadable = false;
  let additions = 0;
  const observers = new Set();
  const button = (label, activate) => ({ click() {
    clicks.push(label);
    activate();
  } });
  const setPicker = kind => {
    for (const observer of observers) observer.records.push({ oldValue: picker ? "evt-pick-back open" : "evt-pick-back" });
    picker = kind;
    query = "";
  };
  const openPicker = () => {
    if (dedupeOnOpen) save.eventTeams[key] = save.eventTeams[key].filter(uid => uid !== "duplicate");
    setPicker(key);
  };
  const switchPicker = () => {
    setPicker(null);
    setPicker("candy");
  };
  const edit = (action, uid) => ({ dataset: { uid }, classList: { contains: () => false },
    getAttribute: key => key === "aria-disabled" && uid === lockedUid ? "true" : null, click() {
    edits.push([picker, action, uid]);
    if (failAddition && action === "add" && ++additions === 2) return;
    const team = save.eventTeams[picker];
    if (action === "remove") team.splice(team.indexOf(uid), 1);
    else team.push(uid);
    if (replacePicker && edits.length === 1) switchPicker();
    if (unreadableAfterEdit) unreadable = true;
  } });
  const slots = () => (save.eventTeams[picker] ?? []).map(uid => edit("remove", uid));
  const matches = () => save.mons.filter(mon => mon.uid !== hiddenUid && !save.eventTeams[picker]?.includes(mon.uid)
    && (!query || (!searchBroken && query === String(data.pokemon[mon.id].num ?? mon.id))));
  const grid = {
    scrollTop: 0, clientHeight: 100, scrollHeight: virtualUid ? 400 : 100,
    querySelectorAll() { return matches().filter(mon => mon.uid !== virtualUid || this.scrollTop >= 300).map(mon => edit("add", mon.uid)); },
  };
  const input = { value: "", dispatchEvent() {
    query = this.value;
    if (replaceBeforeEdit && picker === key) switchPicker();
  } };
  const close = button("close picker", () => {
    if (closeStuck) return;
    if (badFinalOrder) save.eventTeams[key].reverse();
    setPicker(null);
  });
  const dialog = {
    querySelector(selector) {
      if (selector === "[data-evt-close]" || selector === "#evt-pick [data-evt-close]") return close;
      if (selector === "#evt-search") return input;
      if (selector === "#evt-pc") return grid;
      if (selector === "#evt-team .slot.filled[data-uid]") return slots()[0] ?? null;
      const uid = /data-uid="([^"]+)"/.exec(selector)?.[1];
      if (uid) return (selector.startsWith("#evt-pc") ? grid.querySelectorAll() : slots()).find(node => node.dataset.uid === uid) ?? null;
      return null;
    },
    querySelectorAll() { return slots(); },
  };
  const map = { querySelector(selector) {
    if (renamedMap && selector.startsWith(".")) return null;
    if (renamedMap && selector.includes('[data-ch="Z250"]') && region === "johto") {
      return button("zone", () => { detail = true; });
    }
    if (renamedMap && selector.includes('[data-rg="johto"]')) return button("region", () => { region = "johto"; });
    if (selector === '.rg.open[data-rg="johto"]') return button("region", () => { region = "johto"; });
    if (selector === '.mp-row[data-ch="Z250"]' && region === "johto") return button("zone", () => {
      if (changeOnNavigation) save.eventTeams[key].push("d");
      detail = true;
    });
    if (selector.startsWith('[data-lz-team="250"]') && detail && entryAvailable) {
      const label = selector.includes("[data-lz-tier]") ? "elite team" : "base team";
      return button(label, openPicker);
    }
    return null;
  } };
  const document = { querySelector(selector) {
    if (daily && screen === "raid") {
      if (selector === "#screen-raid.active") return {};
      if (selector === "#screen-raid [data-raid-close]" && activity === "other") {
        return button("close drawer", () => { activity = "home"; });
      }
      if (activity === "home" && selector.includes(`[data-raid-page="${daily}"]`)) {
        return button("daily", () => { activity = daily; });
      }
      if (activity === daily && selector.startsWith("#screen-raid ")
        && selector.includes(daily === "candy" ? "[data-cr-team]" : "[data-bb-team]")) {
        return button("daily team", () => { save.eventTeams[daily] ??= []; setPicker(daily); });
      }
    }
    if (mega && screen === "raid") {
      if (megaOpen && megaHistory && selector.includes('[data-mr-view="raid"]')) {
        return button("raid view", () => { megaHistory = false; });
      }
      if (selector === "#screen-raid.active") return {};
      if (selector === '#screen-raid .rh-back[data-raid-page="home"]' && !raidHome) {
        return button("raid back", () => { raidHome = true; });
      }
      if (selector === '#screen-raid [data-raid-drawer="mega"]' && raidHome && raidHasDrawer) {
        return button("mega banner", () => { raidHome = false; megaOpen = true; });
      }
      if (megaOpen && !megaHistory && selector === '#screen-raid [data-mr-moves]') {
        return { dataset: { mrMoves: String(presentedBoss) } };
      }
      const megaChoice = /data-mr-see="(\d+)"/.exec(selector);
      if (megaOpen && !megaHistory && megaChoice && megaChoices.includes(Number(megaChoice[1]))
        && !lockedMegaChoices.includes(Number(megaChoice[1]))) {
        return button("mega choice", () => { presentedBoss = Number(megaChoice[1]); });
      }
      const megaEntry = '#screen-raid [data-mr-team="' + presentedBoss + '"]';
      const megaButton = `${megaEntry}:not(:disabled):not([hidden], [hidden] *)`;
      if (megaOpen && selector === megaEntry) return {};
      if (megaOpen && !megaHistory && entryAvailable && selector === megaButton) {
        return button("mega team", openPicker);
      }
    }
    if (selector === "#screen-adventure.active" && screen === "adventure") return {};
    if (selector === "#chapter-btn" && screen === "adventure") return button("map", () => { screen = "map"; });
    if (selector === "#screen-map.active" && screen === "map") return map;
    if (selector === "#evt-pick.open") return picker ? dialog : null;
    return picker ? dialog.querySelector(selector) : null;
  }, querySelectorAll: slots };
  const result = { tier: mega ? megaTier : 2, teams: [{ order }] };
  const legendModel = model.create({ data });
  const megaTarget = mega && legendModel.targets(save, fixedNow).find(row => row.zone === megaZone);
  const context = vm.createContext({
    self: { PokecatchBattleData: data, PokecatchTeamFill: require("../team-fill.js") },
    document, readSave: () => unreadable ? null : save, legendModel,
    legendController: { snapshot: () => mega
      ? { results: {}, targets: [megaTarget], resultsByTier: { [megaZone]: { [megaTier]: result } } }
      : { results: {}, resultsByTier: { 250: { 2: result } } } },
    undergroundPlanStatus: "idle", fillStatus: null, renderLegendIfOpen() {},
    window: { confirm(message) { messages.push(message); return confirm; } },
    showRecommendToast: message => messages.push(message),
    openGameTab(name) { clicks.push(name); screen = name; },
    waitFor: async find => find(), delay: async () => {}, pointerActivate: node => node.click(), Date, Event,
    MutationObserver: class {
      records = [];
      observe() { observers.add(this); }
      disconnect() { observers.delete(this); }
      takeRecords() { return this.records.splice(0); }
    },
    recommender: { keyOf: mon => mon.id },
  });
  const start = content.indexOf("  function pickerTeam(");
  const end = content.indexOf("  async function refreshRecommend(", start);
  vm.runInContext(content.slice(start, end), context);
  return {
    save, clicks, edits, messages, active: () => picker,
    fillDaily: () => context.runTeamFill(daily, { order }, undefined, { capacity: order.length }),
    fill: () => context.fillLegendTeam(250, 2, "0"),
    fillMega: () => context.fillLegendTeam(megaZone, megaTier, "0"),
    navigateMega: () => context.goToRegisteredMap(key),
    megaTitle: () => context.legendFillDetails(megaZone, megaTier, "0").title,
  };
}

test("legend fill：Mega 周本经 Raid 首页团体战面板打开原生选队器", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-01T10:00:00+08:00"));
  const fixture = nativeFill({
    mega: true, order: ["m1", "m2", "m3"],
  });
  await fixture.fillMega();
  assert.ok(fixture.clicks.includes("raid"));
  assert.ok(fixture.clicks.includes("mega banner"));
  assert.ok(fixture.clicks.includes("mega team"));
  assert.equal(fixture.clicks.includes("map"), false);
  assert.deepEqual(fixture.save.eventTeams["zone:71501"], ["m1", "m2", "m3"]);
  assert.match(fixture.messages.at(-1), /已填入Mega 周本队伍 3 只/);
  assert.deepEqual(fixture.clicks, ["raid", "mega banner", "mega team", "close picker"]);
});

test("legend fill：Mega 周本选择历史阶时仍可填入当前游戏队伍", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-01T10:00:00+08:00"));
  const fixture = nativeFill({
    mega: true, megaTier: 5, order: ["m1", "m2", "m3"],
  });
  await fixture.fillMega();
  assert.deepEqual(fixture.save.eventTeams["zone:71501"], ["m1", "m2", "m3"]);
  assert.deepEqual(fixture.clicks, ["raid", "mega banner", "mega team", "close picker"]);
  assert.match(fixture.messages.at(-1), /已填入Mega 周本队伍 3 只/);
});

test("legend fill：12 月 22 日按游戏开放的超级拉帝亚斯填队", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-22T10:00:00+08:00"));
  const fixture = nativeFill({ mega: true, megaZone: 73801, megaTier: 5 });
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner", "mega team", "close picker"]);
  assert.deepEqual(fixture.save.eventTeams["zone:73801"], ["m1", "m2", "m3"]);
  assert.deepEqual(fixture.save.eventTeams.candy, ["c"]);
});

test("legend fill：周三可从 Raid 子页返回并填写游戏预告的下周 Boss", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-16T10:00:00+08:00"));
  const fixture = nativeFill({ mega: true, megaStartsOffHome: true });
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "raid back", "mega banner", "mega team", "close picker"]);
});

test("legend fill：Raid 展示另一只 Mega 时不打开选队器", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-01T10:00:00+08:00"));
  const fixture = nativeFill({ mega: true, presentedBoss: 73801, original: ["m3"] });
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner"]);
  assert.deepEqual(fixture.save.eventTeams["zone:71501"], ["m3"]);
  assert.match(fixture.messages.at(-1), /超级拉帝亚斯/);
});

test("legend fill：先在团体战面板选中目标 Boss 再修改该 Boss 的队伍", async () => {
  const fixture = nativeFill({ mega: true, megaZone: 71502, presentedBoss: 71501,
    megaChoices: [71501, 71502], original: ["m3"] });
  fixture.save.eventTeams["zone:71501"] = ["m2"];
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner", "mega choice", "mega team", "close picker"]);
  assert.deepEqual(fixture.save.eventTeams["zone:71502"], ["m1", "m2", "m3"]);
  assert.deepEqual(fixture.save.eventTeams["zone:71501"], ["m2"]);
});

test("legend fill：目标 Boss 选择入口禁用时保留登记队伍", async () => {
  const fixture = nativeFill({ mega: true, megaZone: 71502, presentedBoss: 71501,
    megaChoices: [71501, 71502], lockedMegaChoices: [71502], original: ["m3"] });
  await fixture.fillMega();
  assert.deepEqual(fixture.save.eventTeams["zone:71502"], ["m3"]);
  assert.deepEqual(fixture.edits, []);
  assert.deepEqual(fixture.clicks, ["raid", "mega banner"]);
});

test("legend fill：Raid 没有选队入口时仍可前往详情，登记队伍不变", async (context) => {
  context.mock.method(Date, "now", () => Date.parse("2026-12-22T10:00:00+08:00"));
  const fixture = nativeFill({ mega: true, megaZone: 73801, entryAvailable: false, original: ["m3"] });
  await fixture.navigateMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner"]);
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner"]);
  assert.deepEqual(fixture.edits, []);
  assert.deepEqual(fixture.save.eventTeams["zone:73801"], ["m3"]);
  assert.match(fixture.messages.at(-1), /选队入口当前不可用/);
});

test("legend fill：Raid 未提供 Mega 团体战入口时不改动队伍", async () => {
  const fixture = nativeFill({ mega: true, raidHasDrawer: false, original: ["m3"] });
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid"]);
  assert.deepEqual(fixture.edits, []);
  assert.match(fixture.messages.at(-1), /Raid 首页的 Mega 周本入口当前不可用/);
});

test("legend fill：空登记队伍经地图精英入口追加至六只，保留其他登记", async () => {
  const order = ["b", "a", "d", "pikachu", "blastoise", "pidgeot"];
  const fixture = nativeFill({ order });
  await fixture.fill();
  assert.deepEqual(fixture.clicks, ["adventure", "map", "region", "zone", "elite team", "close picker"]);
  assert.match(fixture.messages[0], /清空当前区域登记队伍.*不开始挑战/);
  assertRegistration(fixture, order);
  assert.deepEqual(fixture.edits, order.map(uid => ["zone:250", "add", uid]));
});

test("legend fill：已有正确前缀时也先清空再按推荐重填", async () => {
  const fixture = nativeFill({ original: ["b"], order: ["b", "a", "d"] });
  await fixture.fill();
  assertRegistration(fixture, ["b", "a", "d"]);
  assert.deepEqual(fixture.edits, [
    ["zone:250", "remove", "b"],
    ["zone:250", "add", "b"],
    ["zone:250", "add", "a"],
    ["zone:250", "add", "d"],
  ]);
});

test("legend fill：登记已经完全一致时也清空重填", async () => {
  const fixture = nativeFill({ original: ["b", "a"] });
  await fixture.fill();
  assertRegistration(fixture, ["b", "a"]);
  assert.deepEqual(fixture.clicks, ["adventure", "map", "region", "zone", "elite team", "close picker"]);
  assert.deepEqual(fixture.edits, [
    ["zone:250", "remove", "b"], ["zone:250", "remove", "a"],
    ["zone:250", "add", "b"], ["zone:250", "add", "a"],
  ]);
  assert.match(fixture.messages.at(-1), /已填入区域队伍 2 只/);
});

test("virtual picker mounts the exact UID only after scrolling the filtered grid", async () => {
  const fixture = nativeFill({ original: ["a"], order: ["a", "b"], virtualUid: "b" });
  await fixture.fill();
  assertRegistration(fixture, ["a", "b"]);
  assert.deepEqual(fixture.edits, [
    ["zone:250", "remove", "a"],
    ["zone:250", "add", "a"],
    ["zone:250", "add", "b"],
  ]);
});

test("legend fill：找不到精确 UID 时不会点选同物种的其他个体", async () => {
  const fixture = nativeFill({ original: ["a"], order: ["a", "b"], hiddenUid: "b" });
  await fixture.fill();
  assertRegistration(fixture, ["a"]);
  assert.deepEqual(fixture.edits, []);
  assert.match(fixture.messages.at(-1), /未改动队伍/);
});

for (const { mega, key, label, retained, hiddenUid } of [
  { mega: false, key: "zone:250", label: "区域", retained: "a", hiddenUid: "b" },
  { mega: true, key: "zone:71501", label: "Mega 周本", retained: "m1", hiddenUid: "m2" },
]) {
  test(`legend fill：${label}选择器去重后预检失败时说明登记变更`, async (context) => {
    context.mock.method(Date, "now", () => Date.parse("2026-12-01T10:00:00+08:00"));
    const original = [retained, "duplicate"];
    for (const dedupeOnOpen of [true, false]) {
      const fixture = nativeFill({ mega, original, order: [retained, hiddenUid], dedupeOnOpen, hiddenUid });
      await (mega ? fixture.fillMega() : fixture.fill());
      assert.deepEqual(fixture.edits, []);
      assert.equal(fixture.clicks.at(-1), "close picker");
      assert.deepEqual(fixture.save.eventTeams[key], dedupeOnOpen ? [retained] : original);
      const message = fixture.messages.at(-1);
      assert.ok(message.includes(`找不到 ${hiddenUid}`));
      if (dedupeOnOpen) {
        assert.ok(message.includes(`打开选择器时游戏已更改${label}登记队伍，请检查队伍`), message);
        assert.doesNotMatch(message, /未改动队伍/);
      } else {
        assert.match(message, /未改动队伍/);
      }
    }
  });
}

test("legend fill：取消确认不打开地图，队伍入口不可用时说明原因", async () => {
  const canceled = nativeFill({ confirm: false });
  await canceled.fill();
  assert.deepEqual(canceled.clicks, []);
  assertRegistration(canceled, []);

  const unavailable = nativeFill({ entryAvailable: false });
  await unavailable.fill();
  assert.match(unavailable.messages.at(-1), /选队入口.*不可用/);
  assertRegistration(unavailable, []);
});

test("legend fill：有额外成员或非前缀顺序时清空后按推荐重填", async () => {
  for (const original of [["b", "a", "d"], ["a", "b"], ["a", "c"]]) {
    const fixture = nativeFill({ original });
    await fixture.fill();
    assert.deepEqual(fixture.save.eventTeams["zone:250"], ["b", "a"]);
    assert.ok(fixture.edits.some(([, action]) => action === "remove"));
    assert.ok(fixture.edits.some(([, action]) => action === "add"));
    assert.match(fixture.messages.at(-1), /已填入区域队伍/);
  }
});

test("legend fill：覆盖失败时保留部分结果并提示不会自动恢复", async () => {
  const fixture = nativeFill({ original: ["a", "c"], order: ["b", "a", "d", "pikachu"], failAddition: true });
  await fixture.fill();
  assert.deepEqual(fixture.save.eventTeams["zone:250"], ["b"]);
  assert.match(fixture.messages.at(-1), /不会自动恢复/);
});

function assertRegistration(fixture, team) {
  assert.deepEqual(fixture.save.eventTeams, { "zone:250": team, candy: ["c"] });
  assert.deepEqual(fixture.save.team, ["a", "d"]);
  assert.ok(fixture.edits.every(([key]) => key === "zone:250"));
}

test("legend fill：清空后填入失败时保留部分结果", async () => {
  const fixture = nativeFill({ original: ["b"], order: ["b", "a", "d", "pikachu"], failAddition: true });
  await fixture.fill();
  assertRegistration(fixture, ["b"]);
  assert.match(fixture.messages.at(-1), /不会自动恢复/);
});

test("legend fill：导航途中登记变化时停止打开选择器", async () => {
  const fixture = nativeFill({ original: ["b"], changeOnNavigation: true });
  await fixture.fill();
  assertRegistration(fixture, ["b", "d"]);
  assert.ok(!fixture.clicks.includes("elite team"));
  assert.deepEqual(fixture.edits, []);
  assert.match(fixture.messages.at(-1), /登记队伍.*变化/);
});

test("legend fill：复用同一弹窗节点换队时，停止触碰新队伍", async () => {
  const before = nativeFill({ original: ["b"], replaceBeforeEdit: true });
  await before.fill();
  assertRegistration(before, ["b"]);
  assert.deepEqual(before.edits, []);
  assert.equal(before.active(), "candy");
  assert.match(before.messages.at(-1), /选择器.*切换/);

  const during = nativeFill({ original: ["b"], order: ["b", "a", "d"], replacePicker: true });
  await during.fill();
  assertRegistration(during, []);
  assert.equal(during.active(), "candy");
  assert.match(during.messages.at(-1), /选择器.*切换/);
});

test("legend fill：关闭超时不报告成功，已填入队伍保留", async () => {
  const fixture = nativeFill({ closeStuck: true });
  await fixture.fill();
  assertRegistration(fixture, ["b", "a"]);
  assert.equal(fixture.active(), "zone:250");
  assert.match(fixture.messages.at(-1), /已填入.*未关闭/);
});

test("legend fill：最终存档顺序不同则报告并停止", async () => {
  const fixture = nativeFill({ badFinalOrder: true });
  await fixture.fill();
  assertRegistration(fixture, ["a", "b"]);
  assert.deepEqual(fixture.edits, [["zone:250", "add", "b"], ["zone:250", "add", "a"]]);
  assert.match(fixture.messages.at(-1), /顺序不一致.*不会自动恢复/);
});

test("legend fill：存档不可读时保留部分结果并提示检查", async () => {
  const fixture = nativeFill({ original: [], unreadableAfterEdit: true });
  await fixture.fill();
  assertRegistration(fixture, ["b"]);
  assert.match(fixture.messages.at(-1), /不会自动恢复/);
});

function makeMegaFillSave(extra = {}) {
  return {
    mons: [{ uid: "team", id: 250, level: 100 }, { uid: "kyogre", id: 382, level: 100 }],
    dex: { 250: {}, 382: {} }, elite: {}, eventTeams: {},
    adv: { badges: ["Forêt", "Maître Kalos"] },
    ...extra,
  };
}

test("legend fill：Mega 可填队的校验只检查队伍，赛程和本体交给原生入口", (context) => {
  const tuesday = Date.parse("2026-12-15T10:00:00+08:00");
  const wednesday = Date.parse("2026-12-16T10:00:00+08:00");
  let now = tuesday;
  context.mock.method(Date, "now", () => now);
  const save = makeMegaFillSave({ elite: { 73821: { r: { t: 0 } } } });
  assert.equal(model.legendFillBlock(save, 73821, 1, ["team"]), null);
  assert.equal(model.legendFillBlock(save, 73821, 7, ["team"]), null);
  const captured = {
    ...save, elite: { 73821: { r: { t: 0 }, mc: { caught: 1 } } },
  };
  assert.equal(model.legendFillBlock(captured, 73821, 1, ["team"]), null);
  assert.equal(model.legendFillBlock(captured, 73821, 7, ["team"]), null);
  const cleared = {
    ...save, elite: { 73821: { r: { t: 5 }, mc: { caught: 1 } } },
  };
  assert.equal(model.legendFillBlock(cleared, 73821, 6, ["team"]), null);
  const caught = {
    ...save, elite: { 73821: { r: { t: 5 }, mc: { caught: 1 }, cx: { caught: 1 } } },
  };
  assert.equal(model.legendFillBlock(caught, 73821, 6, ["team"]), null);
  now = wednesday;
  assert.equal(model.legendFillBlock(save, 73821, 7, ["team"]), null);
  assert.equal(model.legendFillBlock(save, 73821, 1, ["team"]), null);
  now = tuesday;
  const noBase = { ...save, mons: [{ uid: "team", id: 250, level: 100 }] };
  assert.equal(model.legendFillBlock(noBase, 73821, 7, ["team"]), null);
  const wrongBoss = { ...save, mons: [...save.mons, { uid: "mewtwo", id: 150, level: 100 }] };
  assert.equal(model.legendFillBlock(wrongBoss, 71501, 7, ["team"]), null);
});

for (const daily of ["candy", "bloc"]) {
  test(`${daily} 从其他 Raid 弹层切入，按精确 UID 滚动选择未挂载个体`, async () => {
    const fixture = nativeFill({ daily, virtualUid: "b" });
    await fixture.fillDaily();
    assert.deepEqual(fixture.clicks, ["close drawer", "daily", "daily team", "close picker"]);
    assert.deepEqual(fixture.save.eventTeams[daily], ["b", "a"]);
  });
}

test("不关闭或修改用户已经打开的其他队伍选择器", async () => {
  const fixture = nativeFill({ existingPicker: "candy", daily: "bloc" });
  await fixture.fill();
  await assert.rejects(fixture.fillDaily(), /选择器/);
  assert.deepEqual(fixture.clicks, []);
  assert.equal(fixture.active(), "candy");
  assert.deepEqual(fixture.edits, []);
});

test("图鉴号搜索失配时清空搜索，按 UID 遍历原生列表", async () => {
  const fixture = nativeFill({ searchBroken: true, virtualUid: "b" });
  await fixture.fill();
  assertRegistration(fixture, ["b", "a"]);
});

test("Mega 历史页回到本期团体战后再打开选队器", async () => {
  const fixture = nativeFill({ mega: true, megaHistory: true });
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner", "raid view", "mega team", "close picker"]);
});

test("Mega 历史页切回团体战后选择同组目标 Boss", async () => {
  const fixture = nativeFill({ mega: true, megaZone: 71502, presentedBoss: 71501,
    megaChoices: [71501, 71502], megaHistory: true });
  await fixture.fillMega();
  assert.deepEqual(fixture.clicks, ["raid", "mega banner", "raid view", "mega choice", "mega team", "close picker"]);
  assert.deepEqual(fixture.save.eventTeams["zone:71502"], ["m1", "m2", "m3"]);
});

test("地图换样式后仍通过地区和章节标记进入对应传说区", async () => {
  const fixture = nativeFill({ renamedMap: true });
  await fixture.fill();
  assertRegistration(fixture, ["b", "a"]);
});

test("预检遇到不可选个体时保留原队", async () => {
  const fixture = nativeFill({ original: ["a"], lockedUid: "b" });
  await fixture.fill();
  assertRegistration(fixture, ["a"]);
  assert.deepEqual(fixture.edits, []);
  assert.match(fixture.messages.at(-1), /不可选.*未改动/);
});
