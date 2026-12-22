const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const components = require("../components.js").create(require("../view-model.js"));
const content = fs.readFileSync(require.resolve("../content.js"), "utf8");

const member = { uid: 'chosen"<&', id: 25, level: 100, name: "皮卡丘" };
const team = [member, { ...member, uid: "second" }];
const detailTags = html => [...html.matchAll(/<button [^>]*data-mon-detail="25"[^>]*>/g)].map(([tag]) => tag);

test("推荐队、当前队、地下名单和展开明细的每只成员都按个体跳转", () => {
  const daily = { ok: true, team };
  const slot = { team, bay: 0, start: 1, median: 10, p10: 9, p90: 11 };
  for (const model of [
    { tab: "candy", result: { candy: daily }, current: { candy: daily } },
    { tab: "bloc", result: { bloc: daily }, current: { bloc: daily } },
    { tab: "under", remaining: { empty: 1, result: { plan: { slots: [slot] }, available: [0], unavailable: [] } } },
    { tab: "under", prediction: { bays: [{ bay: 0 }], starts: [1], result: { current: slot, recommended: slot, seeds: [1] } } },
  ]) {
    const tags = detailTags(components.recommendPanel({ ...model, nameOf: () => member.name }));
    assert.equal(tags.length, 4, model.tab);
    assert.deepEqual(tags.map(tag => tag.match(/data-uid="([^"]+)"/)[1]),
      ["chosen&quot;&lt;&amp;", "second", "chosen&quot;&lt;&amp;", "second"]);
  }
});

test("四天王和传说的对手打开图鉴，我方同种队员保留独立 UID", () => {
  const entry = { team, wins: 1, clears: 1, seeds: 1 };
  for (const model of [
    { tab: "legend", targets: [{ zone: 25, name: member.name, boss: 25, nextTier: 1 }], results: { 25: { teams: [entry] } } },
    { tab: "league", targets: [{ region: "kanto", nextTier: 1, members: [{ team: [25] }] }], results: { kanto: { teams: [entry] } } },
  ]) {
    const tags = detailTags(components.recommendPanel(model));
    assert.equal(tags.filter(tag => tag.includes("data-uid")).length, 2);
    assert.ok(tags.some(tag => !tag.includes("data-uid") && tag.includes("图鉴")));
  }
});

test("图鉴、任务、巡猎目标和已出发队员使用物种编号，不把物种当 UID", () => {
  const row = { id: 25, name: member.name, number: "025", artId: 25, status: "ready" };
  for (const html of [
    components.dexChecklist({ mode: "route", routes: [{ places: [{ entries: [row] }] }] }),
    components.questChecklist({ hasSave: true, hasData: true, cards: [row] }),
    components.huntPanel({ ok: true, target: row }),
    components.huntPanel({ ok: true, nodes: [{ type: "wild", speciesId: 25, main: row.name }] }),
    components.undergroundProgressPanel([{ bay: 1, members: [25], status: "running" }], () => row.name),
  ]) {
    const tags = detailTags(html);
    assert.ok(tags.length, html.slice(0, 150));
    assert.ok(tags.every(tag => !tag.includes("data-uid")));
  }
});

// Simulate the game's two delegated lists and asynchronous modal queue. The
// extension must not use an event team picker or navigate away to find a row.
function game({ save = { mons: team }, busy = false, respond = true } = {}) {
  const opened = [], messages = [], children = new Set();
  let onClose;
  const root = {
    classList: { contains: key => key === "open" && (busy || !!root.modal) },
    querySelector: selector => root.modal && selector.includes(root.modal) ? root.modal : null,
  };
  function list(kind) {
    return {
      querySelectorAll: () => [],
      append(node) { children.add(node); node.kind = kind; },
    };
  }
  const nodes = { "#modal-root": root, "#pc-grid": list("pc"), "#dex-last": list("dex") };
  const document = {
    querySelector: selector => nodes[selector] ?? null,
    createElement: () => ({
      dataset: {}, remove() { children.delete(this); },
      click() {
        if (!children.has(this)) return;
        const key = this.kind === "pc" && this.className === "pc-cell" ? this.dataset.uid : this.dataset.id;
        opened.push([this.kind, key]);
        if (respond && key) queueMicrotask(() => { root.modal = this.kind === "pc" ? ".mon-modal" : ".dexcard-modal"; });
      },
    }),
  };
  const host = { style: {} };
  const frames = [];
  const env = vm.createContext({
    document, host, readSave: () => save, showDexToast: text => messages.push(text),
    self: { PokecatchBattleData: require("../battle-data.js") }, pokemonData: { 25: { name: member.name } },
    waitFor: async find => { await Promise.resolve(); return find(); },
    MutationObserver: class { constructor(cb) { onClose = cb; } observe() {} disconnect() { onClose = null; } },
    requestAnimationFrame: callback => frames.push(callback),
    openingRegisteredMap: false, fillStatus: null, undergroundPlanStatus: "idle", teamFillPending: null,
  });
  const start = content.indexOf("  let openingPokemonDetail");
  vm.runInContext(content.slice(start, content.indexOf("  async function openMapRow(", start)), env);
  const open = uid => env.openPokemonDetail({ dataset: { uid, monDetail: "25" } });
  function close(replace = false) {
    root.modal = null;
    onClose?.();
    if (replace) {
      root.modal = ".mon-modal";
      onClose?.();
    }
    for (const callback of frames.splice(0)) callback();
  }
  return { open, opened, messages, children, host, close };
}

test("游戏切换上一只或下一只时保留详情，直到最后一张卡关闭才恢复助手", async () => {
  const ui = game();
  await ui.open("second");
  ui.close(true);
  assert.equal(ui.host.style.visibility, "hidden");
  ui.close();
  assert.equal(ui.host.style.visibility, "");
});

test("原生盒子未渲染时精确打开指定 UID，防连点并在关闭详情后恢复助手", async () => {
  const ui = game();
  await Promise.all([ui.open(member.uid), ui.open("second")]);
  assert.deepEqual(ui.opened, [["pc", member.uid]]);
  assert.equal(ui.children.size, 0);
  assert.equal(ui.host.style.visibility, "hidden");
  ui.close();
  assert.equal(ui.host.style.visibility, "");
  await ui.open();
  assert.deepEqual(ui.opened.at(-1), ["dex", "25"]);
  assert.equal(ui.children.size, 0);
});

test("成员已不在盒子、已变形或有游戏弹窗时不点同名成员", async () => {
  for (const options of [{ busy: true }, { save: { mons: [member] } }, { save: { mons: [member, { uid: "second", id: 26 }] } }]) {
    const ui = game(options);
    await ui.open("second");
    assert.deepEqual(ui.opened, []);
    assert.equal(ui.messages.length, 1);
  }
});

test("已派出成员的模拟记录也打开物种图鉴，保留盒子里的同种个体", async () => {
  const ui = game({ save: { mons: [member], under: { slots: [null, { mons: [team[1]] }] } } });
  await ui.open("second");
  assert.deepEqual(ui.opened, [["dex", "25"]]);
});

test("客户端未响应时清掉临时节点，给出提示且助手仍可用", async () => {
  const ui = game({ respond: false });
  await ui.open("second");
  assert.equal(ui.messages.length, 1);
  assert.equal(ui.children.size, 0);
  assert.notEqual(ui.host.style.visibility, "hidden");
});
