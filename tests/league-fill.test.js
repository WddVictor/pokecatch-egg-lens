const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const { setImmediate } = require("node:timers/promises");
const data = require("../battle-data.js");
const leagueModel = require("../league-model.js").create({ data });
const components = require("../components.js").create({ formatClock: () => "" });
const content = readFileSync(join(__dirname, "..", "content.js"), "utf8");
const key = "league:kanto";

function makeSave(original = ["a"]) {
  return {
    adv: { unlocked: 83, badges: ["Forêt"] },
    eliteLeague: { unova: { t: 1 } },
    mons: [{ id: 445, uid: "a", level: 100, rank: 5 }, { id: 6, uid: "b", level: 100, rank: 5 }],
    team: ["a"],
    eventTeams: { [key]: [...original], "league:johto": ["a"] },
    dex: {},
  };
}

test("league fill accepts a legal partial team and blocks an active challenge in its region", () => {
  const save = makeSave();
  assert.equal(leagueModel.leagueFillBlock(save, "kanto", 1, ["b"]), null);
  save.adv.league = { reg: "kanto", team: ["a"] };
  assert.match(leagueModel.leagueFillBlock(save, "kanto", 1, ["b"]), /挑战进行中/);
  assert.equal(leagueModel.leagueFillBlock(save, "johto", 1, ["b"]), null);
});

test("已全通的联盟由游戏选队入口决定是否可以填入", () => {
  const save = makeSave();
  save.eliteLeague.kanto = { t: 5 };
  assert.equal(leagueModel.leagueFillBlock(save, "kanto", 5, ["b"]), null);
  const html = components.recommendPanel({ tab: "league", targets: leagueModel.targets(save),
    resultsByTier: { kanto: { 5: { teams: [{ team: [save.mons[1]], order: ["b"], clears: 3, seeds: 10, worstHp: 0 }] } } } });
  assert.match(html, /data-league-fill="kanto"/);
});

function nativeFill({
  original, previous = false, elite = false, activateOnNavigation = false, corrupt = false, dedupeOnOpen = false, hiddenUid = null,
} = {}) {
  const save = makeSave(original);
  if (original?.includes("a-duplicate")) save.mons.push({ ...save.mons[0], uid: "a-duplicate" });
  const clicks = [];
  const messages = [];
  const edits = [];
  let screen = "raid";
  let region = "johto";
  let detail = false;
  let picker = null;
  const button = (label, activate) => ({ click() { clicks.push(label); activate(); } });
  const input = { value: "", dispatchEvent() {} };
  const edit = (action, uid) => ({
    dataset: { uid }, classList: { contains: () => false },
    click() {
      edits.push([action, uid]);
      const team = save.eventTeams[key];
      if (action === "add") {
        picker.push(uid);
        team.push(corrupt ? "a" : uid);
      } else {
        picker.splice(picker.indexOf(uid), 1);
        team.splice(team.indexOf(uid), 1);
      }
    },
  });
  const slots = () => (picker || []).map(uid => edit("remove", uid));
  const grid = { querySelectorAll: () => save.mons
    .filter(mon => mon.uid !== hiddenUid && !picker.includes(mon.uid) && input.value === String(mon.id))
    .map(mon => edit("add", mon.uid)) };
  const dialog = {
    querySelector(selector) {
      if (selector === "[data-evt-close]" || selector === "#evt-pick [data-evt-close]") {
        return button("close picker", () => { picker = null; });
      }
      if (selector === "#evt-search") return input;
      if (selector === "#evt-pc") return grid;
      if (selector === "#evt-team .slot.filled[data-uid]") return slots()[0] ?? null;
      return null;
    },
    querySelectorAll: slots,
  };
  const map = { querySelector(selector) {
    if (selector === '.rg.open[data-rg="kanto"]') return button("kanto tab", () => { region = "kanto"; });
    if (selector === '.mp-row[data-ch="L"]') return button(`${region} league row`, () => {
      detail = true;
      if (activateOnNavigation) save.adv.league = { reg: "kanto", team: ["a"] };
    });
    if (selector === '[data-lg-view="elite"]:not(.on):not(:disabled)' && detail && !elite) {
      return button("elite view", () => { elite = true; });
    }
    if (selector === '[data-lg-team="kanto"]:not(:disabled):not([hidden], [hidden] *)'
      && detail && elite && region === "kanto") return button("league team", () => {
      const registration = save.eventTeams[key];
      if (dedupeOnOpen) registration.splice(registration.indexOf("a-duplicate"), 1);
      picker = [...registration];
    });
    return null;
  } };
  const document = { querySelector(selector) {
    if (selector === "#screen-adventure.active" && screen === "adventure") return {};
    if (selector === "#chapter-btn" && screen === "adventure") return button("map", () => { screen = "map"; });
    if (selector === "#screen-map.active" && screen === "map") return map;
    if (selector === "#evt-pick.open") return picker ? dialog : null;
    return picker ? dialog.querySelector(selector) : null;
  }, querySelectorAll: slots };
  const result = { tier: 1, [previous ? "previousTeams" : "teams"]: [{ order: ["b"], team: [save.mons[1]] }] };
  const text = {};
  const title = {};
  const confirmDialog = { hidden: true, querySelector: selector => ({
    "#team-fill-text": text, "#team-fill-title": title, "[data-team-fill-confirm]": { focus() {} },
  })[selector] };
  const context = vm.createContext({
    self: { PokecatchBattleData: data, PokecatchTeamFill: require("../team-fill.js") },
    document, readSave: () => save, leagueModel, dexRegions: { kanto: "关都" },
    shadow: { querySelector: () => confirmDialog }, teamFillPending: null,
    leagueController: { snapshot: () => ({ results: {}, resultsByTier: { kanto: { 1: result } }, targets: leagueModel.targets(save) }) },
    undergroundPlanStatus: "idle", fillStatus: null, leaguePanelOpen: () => true, legendPanelOpen: () => false,
    renderLeagueIfOpen() {}, showRecommendToast: message => messages.push(message),
    openGameTab(name) { clicks.push(name); screen = name; },
    waitFor: async find => find(), delay: async () => {}, pointerActivate: node => node.click(), Event,
    MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
    recommender: { keyOf: mon => mon.id },
  });
  const start = content.indexOf("  function pickerTeam(");
  const end = content.indexOf("  async function refreshRecommend(", start);
  vm.runInContext(content.slice(start, end), context);
  const clickStart = content.indexOf('const underFill = target.closest("[data-under-fill], [data-under-single-fill]")');
  const clickEnd = content.indexOf('const action = target.closest("[data-act]")', clickStart);
  vm.runInContext(`function click(target) { ${content.slice(clickStart, clickEnd)} }`, context);
  return {
    save, clicks, edits, messages, confirmDialog, text, title,
    click: (selector, dataset = {}) => context.click({
      dataset,
      closest: match => match.split(", ").includes(selector) ? { dataset } : null,
    }),
  };
}

test("league fill confirms replacement and uses the native map and elite picker without starting a battle", async () => {
  const fixture = nativeFill();
  fixture.click("[data-league-fill]", { leagueFill: "kanto", leagueTier: "1", leagueTeam: "0" });
  assert.equal(fixture.confirmDialog.hidden, false);
  assert.equal(fixture.title.textContent, "填入联盟队伍");
  assert.match(fixture.text.textContent, /清空.*关都.*联盟登记队伍.*不开始挑战/);
  assert.deepEqual(fixture.clicks, []);
  fixture.click("[data-team-fill-confirm]");
  await setImmediate();
  assert.equal(fixture.confirmDialog.hidden, true);
  assert.deepEqual(fixture.clicks, ["adventure", "map", "kanto tab", "kanto league row", "elite view", "league team", "close picker"]);
  assert.deepEqual(fixture.edits, [["remove", "a"], ["add", "b"]]);
  assert.deepEqual(fixture.save.eventTeams, { [key]: ["b"], "league:johto": ["a"] });
  assert.deepEqual(fixture.save.team, ["a"]);
  assert.equal(fixture.save.adv.league, undefined);
});

test("league fill confirms and rebuilds a matching registration", async () => {
  const fixture = nativeFill({ original: ["b"], elite: true });
  fixture.click("[data-league-fill]", { leagueFill: "kanto", leagueTier: "1", leagueTeam: "0" });
  assert.equal(fixture.confirmDialog.hidden, false);
  assert.deepEqual(fixture.clicks, []);
  fixture.click("[data-team-fill-confirm]");
  await setImmediate();
  assert.deepEqual(fixture.edits, [["remove", "b"], ["add", "b"]]);
  assert.deepEqual(fixture.save.eventTeams[key], ["b"]);
});

test("league map navigation leaves the registration alone", async () => {
  const fixture = nativeFill({ original: ["b"], elite: true });
  fixture.click("[data-registered-map]", { registeredMap: "league:kanto" });
  await setImmediate();
  assert.equal(fixture.confirmDialog.hidden, true);
  assert.deepEqual(fixture.save.eventTeams[key], ["b"]);
  assert.deepEqual(fixture.clicks, ["adventure", "map", "kanto tab", "kanto league row"]);
  assert.deepEqual(fixture.edits, []);
  assert.deepEqual(fixture.messages, []);
});

test("league fill revalidates a challenge that starts during map navigation", async () => {
  const fixture = nativeFill({ activateOnNavigation: true });
  fixture.click("[data-league-fill]", { leagueFill: "kanto", leagueTier: "1", leagueTeam: "0" });
  fixture.click("[data-team-fill-confirm]");
  await setImmediate();
  assert.match(fixture.messages.at(-1), /挑战进行中/);
  assert.ok(!fixture.clicks.includes("league team"));
  assert.deepEqual(fixture.edits, []);
  assert.deepEqual(fixture.save.eventTeams[key], ["a"]);
});

test("league fill reports a mismatched registration with league-specific recovery text", async () => {
  const fixture = nativeFill({ corrupt: true });
  fixture.click("[data-league-fill]", { leagueFill: "kanto", leagueTier: "1", leagueTeam: "0" });
  fixture.click("[data-team-fill-confirm]");
  await setImmediate();
  assert.match(fixture.messages.at(-1), /顺序不一致.*联盟登记队伍/);
});

test("league fill reports native cleanup when a missing picker member stops preflight", async () => {
  for (const dedupeOnOpen of [true, false]) {
    const fixture = nativeFill({ original: ["a", "a-duplicate"], dedupeOnOpen, hiddenUid: "b" });
    fixture.click("[data-league-fill]", { leagueFill: "kanto", leagueTier: "1", leagueTeam: "0" });
    fixture.click("[data-team-fill-confirm]");
    await setImmediate();
    const message = fixture.messages.at(-1);
    assert.deepEqual(fixture.edits, []);
    assert.equal(fixture.clicks.at(-1), "close picker");
    assert.match(message, /找不到 b/);
    if (dedupeOnOpen) {
      assert.deepEqual(fixture.save.eventTeams[key], ["a"]);
      assert.match(message, /打开选择器时.*更改.*联盟登记队伍/);
      assert.doesNotMatch(message, /未改动/);
    } else {
      assert.deepEqual(fixture.save.eventTeams[key], ["a", "a-duplicate"]);
      assert.match(message, /未改动队伍/);
    }
  }
});

test("league rendering keeps matching registrations fillable and disables fill during that region’s challenge", () => {
  const save = makeSave(["b"]);
  const fillButtons = new Set();
  const slot = {
    set innerHTML(html) {
      this.html = html;
      fillButtons.clear();
      for (const [, region] of html.matchAll(/<button[^>]*data-league-fill="([^"]+)"/g)) fillButtons.add(region);
    },
    querySelector: () => null,
  };
  const team = { team: [save.mons[1]], order: ["b"], clears: 9, seeds: 10, mostCommonFurthest: 5 };
  const resultsByTier = { kanto: { 1: { teams: [team] } }, johto: { 1: { teams: [team] } }, unova: { 1: { teams: [team] } } };
  const calls = [];
  const context = vm.createContext({
    screen: "recommend", recommendTab: "league", components, leagueModel, dexRegions: {},
    teamJobCenter: require("../team-job-center.js").create(),
    recommendPositions: new Map(), lastRecommendHtml: "",
    self: { PokecatchBattleData: data },
    shadow: { querySelector: () => slot },
    stopRecommendSpinner() {}, updateTeamActivity() {},
    leagueController: {
      updateSave(value) {
        calls.push(value);
        return { targets: leagueModel.targets(value), results: {}, resultsByTier, tiers: { unova: 1 } };
      },
    },
  });
  const start = content.indexOf("  function renderRecommend(");
  const end = content.indexOf("  function openGameTab(", start);
  vm.runInContext(content.slice(start, end), context);
  context.renderRecommend(save);
  assert.equal(fillButtons.has("kanto"), true);
  const [unovaMain, unova] = [...slot.html.matchAll(/<section class="league-row"[^>]*>([\s\S]*?)<\/section>/g)]
    .map(([, row]) => row).find(row => row.includes('data-league-tier="unova"'))
    .split('data-rec-disclosure="league-region-unova"');
  assert.equal([...unova.matchAll(/class="league-member[ "]/g)].length, 6);
  assert.match(unovaMain, /value="1" selected/);
  assert.match(unovaMain, /最常倒在第 5 位/);
  save.adv.league = { reg: "kanto", team: ["a"] };
  context.renderRecommend(save);
  assert.equal(fillButtons.has("kanto"), false);
  assert.equal(fillButtons.has("johto"), true);
  assert.match(slot.html, /data-registered-map="league:kanto"/);
  assert.match(slot.html, /class="rec-target-message"[^>]*>[^<]*挑战进行中/);
  delete save.adv.league;
  context.renderRecommend(save);
  assert.equal(fillButtons.has("kanto"), true);
  assert.doesNotMatch(slot.html, /挑战进行中/);
  assert.equal(calls.length, 3);
});

test("league controls update settings and only simulate on explicit per-region actions", () => {
  const calls = [];
  const context = vm.createContext({
    leaguePanelOpen: () => true, legendPanelOpen: () => false, renderLeagueIfOpen() {},
    teamJobCenter: require("../team-job-center.js").create(), renderTeamIfOpen() {},
    shadow: { querySelector: () => null },
    leagueStorage: null,
    self: {
      PokecatchBattleData: data,
      PokecatchLeagueModel: require("../league-model.js"),
      PokecatchLegendController: { create: () => {
        const snapshot = () => ({});
        return {
          snapshot,
          setRegion(value) { calls.push(["region", value]); return snapshot(); },
          setSeeds(value) { calls.push(["seeds", value]); return snapshot(); },
          setCandidates(value) { calls.push(["candidates", value]); return snapshot(); },
          setSort(value) { calls.push(["sort", value]); return snapshot(); },
          cancel() { calls.push(["cancel"]); return snapshot(); },
        };
      } },
    },
    refreshLeagueRegion: (...args) => calls.push(args),
  });
  const changeStart = content.indexOf("if (legendPanelOpen() && target.matches");
  const changeEnd = content.indexOf('if (target.matches("[data-under-bay]', changeStart);
  const clickStart = content.indexOf("const teamCancel = target.closest");
  const clickEnd = content.indexOf('const action = target.closest("[data-act]")', clickStart);
  vm.runInContext(`${content.slice(content.indexOf("  const leagueModel ="), content.indexOf("  const legendModel ="))}
    globalThis.snapshot = leagueController.snapshot;
    globalThis.leagueController = leagueController;
    function change(target) { ${content.slice(changeStart, changeEnd)} }
    function click(target) { ${content.slice(clickStart, clickEnd)} }`, context);
  for (const [leagueSetting, value] of [["region", "unova"], ["seeds", "20"], ["candidates", "2"], ["sort", "win-desc"]]) {
    context.change({ dataset: { leagueSetting }, value, matches: selector => selector.includes("[data-league-setting]") });
  }
  context.change({ dataset: { leagueTier: "unova" }, value: "2", matches: selector => selector.includes("select[data-league-tier]") });
  assert.deepEqual({ ...context.snapshot().tiers }, { unova: 2 });
  assert.deepEqual(calls, [["region", "unova"], ["seeds", "20"], ["candidates", 2], ["sort", "win-desc"]]);
  const job = context.teamJobCenter.start({
    tab: "league", label: "四天王", cancel: () => context.leagueController.cancel(),
  });
  for (const [attribute, dataset] of [
    ["data-league-evaluate", { leagueEvaluate: "unova" }],
    ["data-league-recommend", { leagueRecommend: "unova" }],
    ["data-league-cancel", {}],
  ]) {
    context.click({ closest: selector => selector.includes(`[${attribute}]`) ? {
      dataset, hasAttribute: name => attribute === "data-league-cancel" && name === "data-league-cancel",
      closest: selector => selector === "[data-rec-target]" ? { querySelector: () => ({ value: "2" }) } : null,
    } : null });
  }
  assert.deepEqual(calls.slice(4), [["unova", 2, true], ["unova", 2, false], ["cancel"]]);
  assert.equal(context.teamJobCenter.get(job.id).status, "cancelled");
});

test("旧版联盟阵容仍需确认并逐只核对登记顺序", async () => {
  const fixture = nativeFill({ previous: true });
  fixture.click("[data-league-fill]", { leagueFill: "kanto", leagueTier: "1", leagueTeam: "0" });
  assert.match(fixture.text.textContent, /旧版阵容/);
  assert.deepEqual(fixture.edits, []);
  fixture.click("[data-team-fill-confirm]");
  await setImmediate();
  assert.deepEqual(fixture.save.eventTeams[key], ["b"]);
});
