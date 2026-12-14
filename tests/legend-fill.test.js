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

test("legend fill：只允许下一阶，禁止填入已通关阶和更高阶", () => {
  const save = makeSave();
  assert.match(model.legendFillBlock(save, 250, 1, ["a", "b"]), /下一阶/);
  assert.match(model.legendFillBlock(save, 250, 3, ["a", "b"]), /下一阶/);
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

test("legend fill：全通时即使界面阶数封顶也无下一阶可填", () => {
  const save = makeSave();
  save.elite[250] = { t: 5 };
  assert.match(model.legendFillBlock(save, 250, 5, ["b"]), /下一阶/);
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
  entryAvailable = true, confirm = true, original = [], order = ["b", "a"],
  closeStuck = false, failAddition = false, replacePicker = false, replaceBeforeEdit = false,
  changeOnNavigation = false, badFinalOrder = false, unreadableAfterEdit = false, hiddenUid = null, virtualUid = null,
} = {}) {
  const save = makeSave();
  save.mons.push(
    { uid: "shiny", id: 6, shiny: true, level: 100 },
    { uid: "pikachu", id: 25, level: 100 },
    { uid: "blastoise", id: 9, level: 100 },
    { uid: "pidgeot", id: 18, level: 100 },
  );
  const key = "zone:250";
  save.team = ["a", "d"];
  save.eventTeams = { [key]: [...original], candy: ["c"] };
  const clicks = [];
  const edits = [];
  const messages = [];
  let screen = "raid";
  let region = "kanto";
  let detail = false;
  let picker = null;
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
  const switchPicker = () => {
    setPicker(null);
    setPicker("candy");
  };
  const edit = (action, uid) => ({ dataset: { uid }, classList: { contains: () => false }, click() {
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
    && (!query || query === String(data.pokemon[mon.id].num ?? mon.id)));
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
    if (selector === '.rg.open[data-rg="johto"]') return button("region", () => { region = "johto"; });
    if (selector === '.mp-row[data-ch="Z250"]' && region === "johto") return button("zone", () => {
      if (changeOnNavigation) save.eventTeams[key].push("d");
      detail = true;
    });
    if (selector.startsWith('[data-lz-team="250"]') && detail && entryAvailable) {
      const label = selector.includes("[data-lz-tier]") ? "elite team" : "base team";
      return button(label, () => setPicker(key));
    }
    return null;
  } };
  const document = { querySelector(selector) {
    if (selector === "#screen-adventure.active" && screen === "adventure") return {};
    if (selector === "#chapter-btn" && screen === "adventure") return button("map", () => { screen = "map"; });
    if (selector === "#screen-map.active" && screen === "map") return map;
    if (selector === "#evt-pick.open") return picker ? dialog : null;
    return picker ? dialog.querySelector(selector) : null;
  }, querySelectorAll: slots };
  const result = { tier: 2, teams: [{ order }] };
  const context = vm.createContext({
    self: { PokecatchBattleData: data, PokecatchTeamFill: require("../team-fill.js") },
    document, readSave: () => unreadable ? null : save, legendModel: model.create({ data }),
    legendController: { snapshot: () => ({ results: {}, resultsByTier: { 250: { 2: result } } }) },
    undergroundPlanStatus: "idle", fillStatus: null, renderLegendIfOpen() {},
    window: { confirm(message) { messages.push(message); return confirm; } },
    showRecommendToast: message => messages.push(message),
    openGameTab(name) { clicks.push(name); screen = name; },
    waitFor: async find => find(), delay: async () => {}, pointerActivate: node => node.click(), Event,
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
  return { save, clicks, edits, messages, active: () => picker, fill: () => context.fillLegendTeam(250, 2, "0") };
}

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
