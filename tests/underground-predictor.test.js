const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { tmpdir, endianness } = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHook } = require("node:async_hooks");
const { Worker } = require("node:worker_threads");
const requestShape = require("../underground-request.js");

const cli = path.join(__dirname, "../underground-predictor/predict.mjs");
const installer = path.join(__dirname, "../underground-predictor/install.mjs");
const bundle = `(function(){
const a = {};
a.TabLock=function(){throw Error("browser boot")};
a.POKEDEX=[1,4,7,25,150,151,152,153,154,155,156,157,158];
a.CONFIG={SAVE_KEY:"test-save",UNDERGROUND:{FLOORS:1000}};
a.Game={
  DEX:Object.fromEntries(a.POKEDEX.map(id=>[id,{types:["normal"]}])),
  load(){this.S=JSON.parse(localStorage.getItem("test-save"));},
  setClock(){},stopSaving(){},
  statsOf(mon){return {hp:100,atk:mon.id,spa:mon.id,def:100,spd:100};},
  bestMoveAgainst(){return {power:50,acc:100,cat:"phys",type:"normal"};},
  holdsOne(team,mon){return team.includes(mon.uid);}
};
a.Underground=function(){return {
  themeOf:key=>({key,types:["normal"]}), theme:()=>({key:"volcanic",types:["normal"]}),
  starts:()=>[1,25], why:()=>null, unlocked:()=>true, slotsMax:()=>a.Game.S.under.extra ? a.Game.S.under.extra+1 : 2,
  left:()=>Math.max(0, 8-(a.Game.S.under.sent||0)),
  lootSum:({res})=>res.loot,
  canSend:()=>a.Underground.left() ? null : "daily limit",
  async simulate(team,theme,start,seed){
    if(typeof fetch!=="undefined"||typeof process!=="undefined")throw Error("unexpected host capability");
    await new Promise(resolve=>setTimeout(resolve,0));
    if(a.Game.S.under.best===100){
      const containsAce=team.some(mon=>mon.id===1);
      const containsUsed=team.some(mon=>mon.id===150);
      const floors=containsUsed?900:containsAce?(theme.key==="volcanic"?120:95):90;
      const shards=containsAce&&theme.key==="crystal"?30:10;
      const money=theme.key==="crystal"?1200:1000;
      return {floors,loot:{shards,money,geodes:[1,0,0,0,0],items:{},fossils:[],plates:[]}};
    }
    return {floors:start+team.reduce((sum,mon)=>sum+mon.id+(mon.rank||0),0)+Number(seed.split("-").at(-1))+new Date(Date.now()).getHours(),
      loot:{shards:0,money:0,geodes:[0,0,0,0,0],items:{},fossils:[],plates:[]}};
  }
};}(),a.Events=function(){throw Error("online modules loaded")};
a.CHANGELOG=[{title:"v0.0.1"}];
})();`;

function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "egg-lens-predict-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, "case.json");
  const output = path.join(dir, "result.json");
  const app = path.join(dir, "app.js");
  const data = {
    save: {
      mons: [1, 4, 7, 25, 150].map(id => ({ id, uid: `mon-${id}`, level: 100, egg: id === 25 })),
      under: { day: "2026-12-10", used: { "mon-150": 1 } },
    },
    theme: "volcanic", start: 25, asOf: Date.parse("2026-12-10T12:00:00+08:00"), seeds: 10,
    currentTeam: ["mon-1", "mon-4", "mon-7"],
  };
  writeFileSync(input, JSON.stringify(data));
  writeFileSync(app, bundle);
  const invoke = (args, options) => spawnSync(process.execPath, [cli, "--bundle", app, ...args], {
    encoding: "utf8", timeout: 15000, ...options,
  });
  return { data, input, output, app, invoke };
}

test("地下通道单槽和剩余槽位只推荐 100 级个体，单槽仍可评估当前队", async (t) => {
  const { data } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  const wire = require("../save-wire.js");
  const { theme, start, currentTeam, ...input } = data;
  input.save.under = { best: 100, next: [theme] };
  input.save.mons = input.save.mons.map(mon => mon.id === 150 ? { ...mon, level: 99 } : mon);
  function run(options) {
    const request = normalizeRequest({ ...input, ...options }, wire, requestShape);
    return solve(request, loadEngine(bundle, request));
  }

  const single = await run({ theme, start, currentTeam: ["mon-150", ...currentTeam.slice(1)] });
  assert.deepEqual(single.recommended.team.map(mon => mon.level), [100, 100, 100]);
  assert.deepEqual(single.current?.team.map(mon => mon.uid), ["mon-150", "mon-4", "mon-7"]);
  const remaining = await run({ mode: "remaining" });
  assert.deepEqual(remaining.plan.slots[0].team.map(mon => mon.level), [100, 100, 100]);

  input.save.mons = input.save.mons.map(mon => mon.id === 25 || mon.id === 7 ? { ...mon, level: 99 } : mon);
  assert.deepEqual((await run({ mode: "remaining" })).plan.slots, []);
});

test("地下通道好友模式强制借用一只，即使自有队更强", async (t) => {
  const { data } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  const wire = require("../save-wire.js");
  const { theme, start, currentTeam, ...input } = data;
  const { save } = input;
  save.mons = [151, 152, 153, 154, 155, 156].map(id => ({ id, level: 100, uid: "mon-" + id }));
  save.under.next = [theme, theme];
  const loans = ["f:friend:one", "f:friend:two"].map((uid, index) => ({ uid, id: index ? 4 : 1, level: 100, lent: true }));
  save.fl = { day: save.under.day, copies: Object.fromEntries(loans.map(mon => [mon.uid, mon])) };
  const order = save.mons.slice(0, 3).map(mon => mon.uid);
  const run = options => {
    const request = normalizeRequest({ ...input, includeFriends: true, ...options }, wire, requestShape);
    return solve(request, loadEngine(bundle, request));
  };
  const friends = team => team.filter(mon => mon.lent).map(mon => mon.uid);

  const single = await run({ bay: 0, start, currentTeam: order, preview: true });
  assert.equal(friends(single.recommended.team).length, 1);
  assert.ok(single.current.median > single.recommended.median);

  const remaining = await run({ mode: "remaining" });
  assert.equal(remaining.plan.slots.length, 2);
  assert.deepEqual(remaining.plan.slots.flatMap(slot => friends(slot.team)).sort(), loans.map(mon => mon.uid));

  save.fl.used = { "f:friend:earlier-one": 1, "f:friend:earlier-two": 1 };
  const quota = await run({ mode: "remaining" });
  assert.equal(quota.plan.slots.length, 1);
  assert.equal(friends(quota.plan.slots[0].team).length, 1);
  delete save.fl.used;

  delete save.fl.copies[loans[1].uid];
  const limited = await run({ mode: "remaining", preview: true });
  assert.equal(limited.plan.slots.length, 1);
  assert.deepEqual(friends(limited.plan.slots[0].team), [loans[0].uid]);

  save.under.used[loans[0].uid] = 1;
  const unavailable = await run({ bay: 0, start, currentTeam: order });
  assert.equal(unavailable.recommended, null);
  assert.equal(unavailable.recommendationUnavailable, "friend");
  assert.deepEqual(unavailable.current.team.map(mon => mon.uid), order);
  const skipped = await run({ mode: "remaining" });
  assert.deepEqual(skipped.plan.slots, []);
  assert.deepEqual(skipped.unavailable, [{ bay: 0, reason: "friend" }, { bay: 1, reason: "friend" }]);
});

test("自动地下预估只模拟当前三只并沿用单槽快览种子", async (t) => {
  const { data } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  const input = { ...data, preview: true, bay: 0 };
  async function run(mode) {
    const request = normalizeRequest({ ...input, mode }, require("../save-wire.js"), requestShape);
    const engine = loadEngine(bundle, request);
    const stages = [];
    const result = await solve(request, engine, ({ stage }) => stages.push(stage));
    return { result, stages };
  }
  const automatic = await run("current");
  const manual = await run();
  input.save.under.sent = 8;
  input.save.under.used["mon-1"] = 1;
  const exhausted = await run("current");
  assert.deepEqual(exhausted.result.current, automatic.result.current);
  assert.deepEqual(automatic.result.current, manual.result.current);
  assert.equal(automatic.result.current.floors.length, 5);
  assert.equal(automatic.result.recommended, null);
  assert.equal(automatic.result.teamsScreened, 0);
  assert.ok(!automatic.stages.includes("scout"));
});

const liveBundle = path.join(__dirname, "../dev/local/pokecatch-app.js");
test("地下现有队伍按好友借用副本模拟，推荐仍从自己的盒子选队", {
  skip: !require("node:fs").existsSync(liveBundle) || process.platform !== "darwin",
}, (t) => {
  const { input } = fixture(t);
  const members = [6, 9, 130].map(id => ({ id, uid: "own-" + id, reg: "kanto", level: 100, rank: 3 }));
  const uid = "f:friend:member";
  const borrowed = { uid, id: 149, level: 100, shiny: true, rank: 5, xp: 0,
    taste: { h: "spa", up: { atk: 5 }, n: 0 }, lent: { from: "friend", name: "private-name", u: "member" } };
  const asOf = Date.parse("2026-12-23T12:00:00+08:00");
  const order = [members[0].uid, uid, members[1].uid];
  const save = {
    v: 2, mons: members, eventTeams: { "under:0": order }, travel: { to: ["johto", "hoenn", "sinnoh"] },
    adv: { chapter: 1, unlocked: 70, badges: ["Forêt", "Maître", "Maître Sinnoh"] },
    under: { best: 75, next: ["dark"], slots: [] },
    fl: { day: "2026-12-23", used: {}, fp: { friend: [2] }, copies: { [uid]: borrowed } },
  };
  function run(mode) {
    writeFileSync(input, JSON.stringify({ mode, save, bay: 0, start: 25, asOf, currentTeam: order, preview: true }));
    const result = spawnSync(process.execPath, [cli, "--bundle", liveBundle, "--input", input], {
      encoding: "utf8", timeout: 15000,
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  const report = run();
  assert.deepEqual(report.current?.team.map(mon => mon.uid), order);
  assert.equal(report.current.team[1].rank, 5);
  assert.equal(report.current.floors.length, 5);
  assert.ok(report.current.floors.every(floor => floor >= 25));
  assert.ok(report.recommended.team.every(mon => !mon.uid.startsWith("f:")));
  const automatic = run("current");
  assert.deepEqual(automatic.current, report.current);
  assert.equal(automatic.recommended, null);
  const snapshot = requestShape.snapshot(save);
  assert.equal(snapshot.fl.copies[uid].lent, true);
  assert.equal(snapshot.fl.fp, undefined);
  assert.deepEqual(requestShape.snapshot(snapshot), snapshot);

  save.fl.used[uid] = 1;
  assert.deepEqual(run().current, report.current);
  save.fl.used = {};
  save.mons = members.slice(0, 2);
  const withoutRecommendations = run();
  assert.deepEqual(withoutRecommendations.current?.floors, report.current.floors);
  assert.equal(withoutRecommendations.recommended, null);
});

function nativeCacheRun(cliDir, bundles, request) {
  const call = spawnSync(process.execPath, [cliDir, "--native", "--cache", bundles], {
    input: frame(request), encoding: "buffer", timeout: 15000,
  });
  assert.equal(call.status, 0, String(call.stderr));
  const messages = unframe(call.stdout);
  const output = messages.pop();
  assert.equal(output.ok, true, output.error);
  return { ...output, steps: messages.map(message => message.progress) };
}

function frame(data) {
  const payload = Buffer.from(JSON.stringify(data));
  const length = Buffer.alloc(4);
  if (endianness() === "LE") length.writeUInt32LE(payload.length);
  else length.writeUInt32BE(payload.length);
  return Buffer.concat([length, payload]);
}

function unframe(buffer) {
  const messages = [];
  for (let offset = 0; offset < buffer.length;) {
    const length = endianness() === "LE" ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
    offset += 4;
    messages.push(JSON.parse(buffer.subarray(offset, offset + length)));
    offset += length;
  }
  return messages;
}

test("模拟快照保留联动地区结构、孵育个体图鉴字段和形态迁移标记", () => {
  const save = {
    rotomForms: 1,
    trainer: { id: "private-id" },
    link: { from: "sinnoh", to: "kalos", side: "from", stash: { money: 800, team: ["other-team"] } },
    pension: { mons: [{ mon: { id: 25, uid: "pension-mon", shiny: true, reg: "sinnoh", ot: "trade", wins: 105 } }] },
  };
  assert.deepEqual(requestShape.snapshot(save).link, { from: "sinnoh", to: "kalos", side: "from", stash: {} });
  assert.deepEqual(requestShape.snapshot(save).pension.mons, [{ mon: { id: 25, uid: "pension-mon", shiny: true, reg: "sinnoh", ot: "trade" } }]);
  assert.equal(requestShape.snapshot(save).rotomForms, 1);
  assert.equal(requestShape.snapshot(save).trainer, undefined);
});

test("地下队伍允许填入主题已变的空闲槽，仍检查个体与草稿冲突", () => {
  const uids = ["a", "b", "c"];
  const slot = { bay: 1, theme: "volcanic", start: 25, team: uids.map(uid => ({ uid })) };
  const save = { mons: uids.map(uid => ({ uid })), under: { extra: 2, next: { 1: "volcanic" } },
    eventTeams: { "under:1": ["old"] } };
  const when = Date.parse("2026-12-10T01:00:00+08:00");
  const check = () => requestShape.fillBlock(save, slot);
  assert.match(check(), /须有 1 只好友宝可梦/);
  slot.team[2] = { uid: "f:friend:one", lent: true };
  assert.equal(check(), null);
  save.under.next[1] = "dark";
  assert.equal(check(), null);
  save.eventTeams["under:2"] = ["a"];
  assert.match(check(), /槽位 3/);
  delete save.eventTeams["under:2"];
  save.under.day = "2026-12-09";
  save.under.used = { b: 1 };
  assert.equal(check(), null);
  save.under.slots = [{ bay: 1, start: when }];
  assert.match(check(), /槽位 2 已出发/);
});

test("地下填入拒绝已出发的阿尔宙斯形态，普通与异色分开检查", () => {
  const arceus = { id: 493, uid: "arceus", rank: 5 };
  const friend = { id: 25, uid: "f:friend:one", lent: true };
  const ally = { id: 6, uid: "ally" };
  const away = { id: 49301, uid: "away" };
  const save = { mons: [arceus, ally], under: { extra: 1, slots: [{ bay: 0, start: 100, mons: [away] }] } };
  const slot = { bay: 1, team: [arceus, ally, friend] };
  assert.match(requestShape.fillBlock(save, slot), /阿尔宙斯已出发/);
  away.shiny = true;
  assert.equal(requestShape.fillBlock(save, slot), null);
  assert.equal(requestShape.snapshot({ pension: { mons: [{ mon: arceus }] } }).pension.mons[0].mon.rank, 5);
});

test("地下模拟 CLI 只用可派遣个体，重复运行产生同一份逐局结果", { skip: process.platform !== "darwin" }, (t) => {
  const { input, output, data, invoke } = fixture(t);
  const first = invoke(["--input", input, "--output", output]);
  assert.equal(first.status, 0, first.stderr);
  const result = JSON.parse(readFileSync(output, "utf8"));
  assert.deepEqual(result.recommended.team.map(mon => mon.id).sort((left, right) => left - right), [4, 7, 25]);
  assert.equal(result.recommended.floors.length, 10);
  assert.deepEqual(result.recommended.floors.map((floor, index) => floor - result.current.floors[index]), Array(10).fill(24));
  const second = invoke(["--input", input]);
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(JSON.parse(second.stdout), result);
  assert.deepEqual(JSON.parse(readFileSync(input, "utf8")), data);
});

test("Chrome Native Messaging 包装与 CLI 返回同一份报告", { skip: process.platform !== "darwin" }, (t) => {
  const { input, data, invoke } = fixture(t);
  const terminal = invoke(["--input", input]);
  assert.equal(terminal.status, 0, terminal.stderr);
  const native = invoke(["--native"], { input: frame(data), encoding: "buffer" });
  assert.equal(native.status, 0, native.stderr.toString());
  const message = JSON.parse(native.stdout.subarray(4).toString());
  assert.deepEqual(native.stdout, frame(message));
  assert.deepEqual(message, { ok: true, result: JSON.parse(terminal.stdout) });
});

test("单槽求解优先使用批量模拟", async (t) => {
  const { data } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  const wire = require("../save-wire.js");
  const normalized = normalizeRequest(data, wire, requestShape);
  const batches = [];
  const engine = loadEngine(bundle, normalized);
  engine.game.Adventure = {
    counterParts: (mon) => ({ value: mon.id === 7 ? 100 : mon.id, dot: 0, para: 0 }),
    counterTeam: pool => pool.slice(0, 3).map(mon => mon.uid),
  };
  engine.game.Underground.guardsOf = () => [1, 4, 7];
  const result = await solve(normalized, {
    ...engine,
    simulate: async () => { throw new Error("单槽求解不应逐局调用 simulate"); },
    simulateBatch: async (team, theme, start, seeds, tick) => {
      batches.push({ uids: team.map(mon => mon.uid), theme: theme.key, start, count: seeds.length });
      return seeds.map(() => {
        tick();
        return { floors: start, loot: { shards: 1, money: 0, geodes: [0, 0, 0, 0, 0], items: {}, fossils: [], plates: [] } };
      });
    },
  });
  assert.ok(batches.length > 0);
  assert.equal(batches[0].count, 3);
  assert.ok(batches.some(batch => batch.count === data.seeds));
  assert.ok(batches.some(batch => batch.uids.join(",") === "mon-7,mon-25,mon-4"));
  assert.equal(result.recommended.floors.length, data.seeds);
});

test("单槽筛选只检查一次同一个队伍前缀，仍筛选 48 支队伍", async (t) => {
  const { data } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  data.save.mons = Array.from({ length: 24 }, (_, index) => ({ id: 1, uid: "candidate-" + index, level: 100 }));
  delete data.currentTeam;
  const request = normalizeRequest(data, require("../save-wire.js"), requestShape);
  const engine = loadEngine(bundle, request);
  const holdsOne = engine.game.Game.holdsOne;
  let checks = 0;
  engine.game.Game.holdsOne = (...args) => {
    checks++;
    return holdsOne(...args);
  };
  const result = await solve(request, engine);
  assert.equal(result.teamsScreened, 48);
  assert.deepEqual(result.recommended.floors, Array.from({ length: 10 }, (_, index) =>
    29 + index + new Date(data.asOf).getHours()));
  assert.equal(checks, 2299);
});

test("剩余槽位共享相同属性的筛选评分，并细化完整的四槽方案", async (t) => {
  const { data } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  data.save.mons = [1, 4, 7, 25, 150, 151, 152, 153, 154, 155, 156, 157]
    .map(id => ({ id, uid: "candidate-" + id, level: 100 }));
  Object.assign(data.save.under, { best: 100, extra: 3, next: ["volcanic", "crystal", "dark", "flooded"] });
  const request = normalizeRequest({ mode: "remaining", save: data.save, asOf: data.asOf, seeds: 24 },
    require("../save-wire.js"), requestShape);
  const engine = loadEngine(bundle, request);
  const statsOf = engine.game.Game.statsOf;
  let ratings = 0;
  engine.game.Game.statsOf = mon => {
    ratings++;
    return statsOf(mon);
  };
  const result = await solve(request, engine);
  assert.equal(result.plan.slots.length, 4);
  assert.deepEqual(result.plan.slots.map(slot => slot.floors.length), [24, 24, 24, 24]);
  assert.equal(ratings, 12);
});

test("工作线程按顺序分批返回逐局层数，减少消息数量", { timeout: 5000 }, async (t) => {
  const { app, data } = fixture(t);
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const request = normalizeRequest(data, require("../save-wire.js"), requestShape);
  const seeds = Array.from({ length: 24 }, (_, index) => "trial-" + (index + 1)).reverse();
  const worker = new Worker(path.join(__dirname, "../underground-predictor/simulation-pool.mjs"), {
    workerData: { bundle: app, request: { save: request.save, asOf: request.asOf }, withLoot: false },
  });
  t.after(() => worker.terminate());
  const { messages, floors } = await new Promise((resolve, reject) => {
    let messages = 0;
    const floors = [];
    worker.on("error", reject);
    worker.on("message", message => {
      if (message.error) return reject(new Error(message.error));
      messages++;
      floors.push(...(message.runs ?? [message.run]));
      if (floors.length === seeds.length) resolve({ messages, floors });
    });
    worker.postMessage({ uids: data.currentTeam, theme: data.theme, start: data.start, seeds });
  });
  assert.deepEqual(floors, seeds.map(seed => 37 + new Date(data.asOf).getHours() + Number(seed.slice(6))));
  assert.ok(messages <= 12, "received " + messages + " messages for 24 trials");
});

test("地下长批次分发给多个线程并按输入顺序合并结果", async (t) => {
  const { app, data } = fixture(t);
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const { createSimulationPool } = await import("../underground-predictor/simulation-pool.mjs");
  const request = normalizeRequest(data, require("../save-wire.js"), requestShape);
  const pool = createSimulationPool(3, app, request);
  t.after(() => pool.close());
  const team = data.save.mons.filter(mon => data.currentTeam.includes(mon.uid));
  const seeds = Array.from({ length: 14 }, (_, index) => "trial-" + index);
  let workers = 0;
  let completed = 0;
  const hook = createHook({ init(_id, type) { if (type === "WORKER") workers++; } }).enable();
  try {
    const floors = await pool.simulateBatch(team, { key: data.theme }, data.start, seeds, () => { completed++; });
    assert.equal(workers, 3);
    assert.equal(completed, seeds.length);
    const base = data.start + team.reduce((sum, mon) => sum + mon.id, 0) + new Date(data.asOf).getHours();
    assert.deepEqual(floors, seeds.map((_, index) => base + index));
  } finally {
    hook.disable();
  }
});

test("工作线程出错前完成的局仍计入进度", async (t) => {
  const { app, data } = fixture(t);
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const { createSimulationPool } = await import("../underground-predictor/simulation-pool.mjs");
  const request = normalizeRequest(data, require("../save-wire.js"), requestShape);
  const pool = createSimulationPool(1, app, request);
  t.after(() => pool.close());
  const team = data.save.mons.filter(mon => data.currentTeam.includes(mon.uid));
  let completed = 0;
  await assert.rejects(pool.simulateBatch(team, { key: data.theme }, data.start, ["trial-1", "trial-invalid"],
    () => { completed++; }), /未返回有效层数/);
  assert.equal(completed, 1);
});

test("逐局缓存保留旧键和顺序，仅为缺失的局启动工作线程", async (t) => {
  const { app, data } = fixture(t);
  const { normalizeRequest } = await import("../underground-predictor/solver.mjs");
  const { createSimulationPool } = await import("../underground-predictor/simulation-pool.mjs");
  const { createTrialSimulation } = await import("../underground-predictor/trial-cache.mjs");
  const team = [{ uid: "first", id: 1, level: 100, statMult: { spa: 2, atk: 1 } }, { uid: "second", id: 4, level: 100 }];
  data.save.mons.push(...team);
  const request = normalizeRequest(data, require("../save-wire.js"), requestShape);
  const pool = createSimulationPool(6, app, request);
  t.after(() => pool.close());
  const persisted = [];
  const entries = [
    ["7676606f3bb50c6341f22208706bc32147700588f296b715b9dc2dbd25b9156d", 20],
    ["ac94864d65e034cd9ec4e94f83a1f0adb27f8c090149292b3837f297d15624d8", 22],
  ];
  const cached = createTrialSimulation("fixture", entries, pool.simulateBatch, rows => persisted.push(...rows));
  let workers = 0;
  const hook = createHook({ init(_id, type) { if (type === "WORKER") workers++; } }).enable();
  try {
    const theme = { key: "crystal" };
    let completed = 0;
    const tick = () => { completed++; };
    assert.deepEqual(await cached.simulateBatch(team, theme, 25, ["trial-3", "trial-1"], tick), [22, 20]);
    assert.equal(workers, 0);
    assert.deepEqual(cached.stats, { reused: 2, simulated: 0 });
    const floor = 32 + new Date(data.asOf).getHours();
    assert.deepEqual(await cached.simulateBatch(team, theme, 25, ["trial-1", "trial-2", "trial-3"], tick), [20, floor, 22]);
    assert.equal(workers, 1);
    assert.equal(completed, 5);
    assert.deepEqual(cached.stats, { reused: 4, simulated: 1 });
    assert.deepEqual(persisted, [["7687399e8aac5c7419f93b95ed76fdc189c3a75161e7350231a3545cdff0a794", floor]]);
  } finally {
    hook.disable();
  }
});

test("空的逐局缓存批次无需读取队伍或主题", async () => {
  const { createTrialSimulation } = await import("../underground-predictor/trial-cache.mjs");
  const cached = createTrialSimulation("fixture", [], assert.fail, assert.fail);
  assert.deepEqual(await cached.simulateBatch(null, null, 25, [], assert.fail), []);
  assert.deepEqual(cached.stats, { reused: 0, simulated: 0 });
});

test("单槽并行计算与串行结果一致", { skip: process.platform !== "darwin" }, async (t) => {
  const { data, invoke } = fixture(t);
  const original = [150, 7, 1].map(id => ({ id, uid: `sent-${id}`, level: 100, rank: 2 }));
  data.bay = 1;
  data.save.under.sent = 8;
  data.save.under.next = { 1: "volcanic" };
  data.save.under.slots = [
    { bay: 0, start: data.asOf, mons: [] },
    { bay: 1, theme: "dark", from: 1, start: data.asOf - 2 * 3600000,
      team: original.map(mon => mon.uid), mons: original, res: { floors: 165, at: [1, 2, 4] } },
  ];
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  const wire = require("../save-wire.js");
  const normalized = normalizeRequest(data, wire, requestShape);
  const serial = await solve(normalized, loadEngine(bundle, normalized));
  const native = invoke(["--native"], { input: frame({ ...data, progress: true }), encoding: "buffer" });
  assert.equal(native.status, 0, native.stderr.toString());
  const messages = unframe(native.stdout);
  const output = messages.pop();
  assert.deepEqual(output, { ok: true, result: JSON.parse(JSON.stringify(serial)) });
  const steps = messages.map(message => message.progress);
  assert.deepEqual([...new Set(steps.map(step => step.stage))], ["loading", "scout", "sample", "combine"]);
  const scout = steps.filter(step => step.stage === "scout");
  const sample = steps.filter(step => step.stage === "sample");
  assert.equal(scout.at(-1).completed, scout[0].total);
  assert.equal(sample.at(-1).completed, sample[0].total);
});

test("原生进度按真实模拟局数递增，带进度与 CLI 结果相同", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  const save = data.save;
  save.mons.push({ id: 151, uid: "mon-151", level: 100 }, { id: 152, uid: "mon-152", level: 100 });
  Object.assign(save.under, { best: 100, next: { 0: "volcanic", 1: "crystal" } });
  const request = { mode: "remaining", save, seeds: 16, asOf: data.asOf };
  writeFileSync(input, JSON.stringify(request));
  const regular = invoke(["--input", input]);
  assert.equal(regular.status, 0, regular.stderr);
  const native = invoke(["--native"], { input: frame({ ...request, progress: true }), encoding: "buffer" });
  assert.equal(native.status, 0, native.stderr.toString());
  const messages = unframe(native.stdout);
  assert.deepEqual(messages.pop(), { ok: true, result: JSON.parse(regular.stdout) });
  const steps = messages.map(message => message.progress);
  assert.deepEqual([...new Set(steps.map(step => step.stage))], ["loading", "scout", "sample", "refine", "combine"]);
  for (const stage of ["scout", "sample", "refine"]) {
    const samples = steps.filter(step => step.stage === stage);
    assert.equal(samples[0].completed, 0);
    assert.equal(samples.at(-1).completed, samples[0].total);
    assert.ok(samples.every((step, index) => step.total === samples[0].total && (!index || step.completed > samples[index - 1].completed)));
  }
});

test("四槽并行保留串行深度推荐、逐局层数和各阶段模拟局数", { skip: process.platform !== "darwin" }, async (t) => {
  const { data, invoke } = fixture(t);
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { normalizeRequest, solve } = await import("../underground-predictor/solver.mjs");
  const wire = require("../save-wire.js");
  data.save.mons = [1, 4, 7, 25, 150, 151, 152, 153, 154, 155, 156, 157, 158]
    .map(id => ({ id, level: 100, uid: `mon-${id}` }));
  Object.assign(data.save.under, { best: 100, extra: 3, next: ["volcanic", "crystal", "dark", "flooded"] });
  const request = { mode: "remaining", save: data.save, seeds: 24, asOf: data.asOf, progress: true };
  const normalized = normalizeRequest(request, wire, requestShape);
  const counts = {};
  const serial = await solve(normalized, loadEngine(bundle, normalized), step => { counts[step.stage] = step.total; });
  const native = invoke(["--native"], { input: frame(request), encoding: "buffer" });
  assert.equal(native.status, 0, native.stderr.toString());
  const messages = unframe(native.stdout);
  const result = messages.pop();
  assert.deepEqual(result, JSON.parse(JSON.stringify({ ok: true, result: serial })));
  assert.equal(result.result.plan.slots.length, 4);
  const steps = messages.map(message => message.progress);
  assert.deepEqual([...new Set(steps.map(step => step.stage))], ["loading", "scout", "sample", "refine", "combine"]);
  for (const stage of ["scout", "sample", "refine"]) {
    const stageSteps = steps.filter(step => step.stage === stage);
    assert.equal(stageSteps[0].completed, 0);
    assert.equal(stageSteps.at(-1).completed, counts[stage]);
  }
  const status = invoke(["--native"], { input: frame({ action: "status" }), encoding: "buffer" });
  assert.equal(unframe(status.stdout)[0].remainingWorkers, 6);
});

test("已登记模拟器跨进程复用逐局结果，变更起始层只重算需要的局", { skip: process.platform !== "darwin" }, (t) => {
  const { data, app, invoke } = fixture(t);
  const bundles = path.join(path.dirname(app), "bundles");
  const build = createHash("sha256").update(bundle).digest("hex").slice(0, 10);
  const journal = path.join(bundles, "trials-v1.jsonl");
  mkdirSync(bundles);
  writeFileSync(path.join(bundles, `app.${build}.js`), bundle);
  data.save.mons.push({ id: 151, uid: "mon-151", level: 100 }, { id: 152, uid: "mon-152", level: 100 });
  Object.assign(data.save.under, { best: 100, next: { 0: "volcanic", 1: "crystal" } });
  const input = { mode: "remaining", save: data.save, seeds: 16, asOf: data.asOf, build, progress: true };
  const run = (request, managed) => {
    const options = { input: frame(request), encoding: "buffer", timeout: 15000 };
    const call = managed ? spawnSync(process.execPath, [cli, "--native", "--cache", bundles], options) : invoke(["--native"], options);
    assert.equal(call.status, 0, String(call.stderr));
    const messages = unframe(call.stdout);
    const output = messages.pop();
    assert.equal(output.ok, true, output.error);
    return { ...output, steps: messages.map(message => message.progress) };
  };
  const cold = run(input, true);
  assert.equal(cold.cache?.reused, 0);
  assert.ok(cold.cache.simulated > 0);
  assert.ok(cold.candidateCache.computed > 0);
  const cachedText = readFileSync(journal, "utf8");
  assert.doesNotMatch(cachedText, /mon-150|"mons"|"save"/);
  const warm = run(input, true);
  assert.deepEqual(warm.result, cold.result);
  assert.deepEqual(warm.cache, { reused: cold.cache.simulated, simulated: 0 });
  assert.equal(warm.candidateCache.reused, cold.candidateCache.computed + cold.candidateCache.reused);
  assert.equal(warm.candidateCache.computed, 0);
  assert.deepEqual(warm.steps.at(-1).cache, warm.cache);
  const changed = { ...input, starts: { 1: 25 } };
  const partial = run(changed, true);
  assert.deepEqual(partial.result, run(changed, false).result);
  assert.ok(partial.cache.reused > 0 && partial.cache.simulated > 0);
  const later = run({ ...input, asOf: input.asOf + 1000 }, true);
  assert.deepEqual(later.result, cold.result);
  assert.deepEqual(later.cache, { reused: cold.cache.simulated, simulated: 0 });
  writeFileSync(journal, "{not valid}\n");
  const recovered = run(input, true);
  assert.deepEqual(recovered.result, cold.result);
  assert.equal(recovered.cache.reused, 0);
  rmSync(journal);
  mkdirSync(journal);
  const unavailable = run(input, true);
  assert.deepEqual(unavailable.result, cold.result);
  assert.equal(unavailable.cache.reused, 0);
});

test("单槽缓存按队伍命中，并忽略无关存档变化", { skip: process.platform !== "darwin" }, (t) => {
  const { data, app } = fixture(t);
  const bundles = path.join(path.dirname(app), "bundles");
  const build = createHash("sha256").update(bundle).digest("hex").slice(0, 10);
  mkdirSync(bundles);
  writeFileSync(path.join(bundles, `app.${build}.js`), bundle);
  Object.assign(data.save.under, { best: 100, next: { 0: "volcanic" } });
  const request = { ...data, build, progress: true };
  const cold = nativeCacheRun(cli, bundles, request);
  assert.equal(cold.cache?.reused, 0);
  assert.ok(cold.cache.simulated > 0);

  const changed = structuredClone(request);
  changed.asOf += 3 * 3600000;
  changed.save.adv = { chapter: 1, unlocked: 1, badges: [] };
  changed.save.travel = { to: ["johto"] };
  changed.save.under.plates = { grass: 1 };
  changed.save.updatedAt = changed.asOf;
  for (const mon of changed.save.mons) Object.assign(mon, { hp: 1, wins: 99, caughtAt: 1, where: "elsewhere" });
  const warm = nativeCacheRun(cli, bundles, changed);
  assert.deepEqual(warm.result, cold.result);
  assert.deepEqual(warm.cache, { reused: cold.cache.simulated, simulated: 0 });
  assert.deepEqual(warm.steps.at(-1).cache, warm.cache);
});

test("地下缓存忽略普通存档变化，阿尔宙斯的可用形态参与结果匹配", async () => {
  const { trialContext } = await import("../underground-predictor/trial-cache.mjs");
  const base = { asOf: 1000, timeZone: "Asia/Shanghai", save: { mons: [], under: { slots: [] } } };
  const engine = { hash: "a".repeat(64), game: {} };
  const changed = {
    mode: undefined, asOf: 2000, timeZone: "Europe/Paris",
    save: { mons: [{ uid: "different" }], adv: { chapter: 80 }, travel: { to: ["johto"] }, under: { plates: { grass: 1 } } },
  };
  assert.equal(trialContext(changed, engine), trialContext(base, engine));
  assert.equal(trialContext({ ...changed, mode: "remaining" }, engine), trialContext(base, engine));
  assert.notEqual(trialContext(base, { ...engine, hash: "b".repeat(64) }), trialContext(base, engine));
  const newer = { ...engine, game: { Game: { isArceus: id => id === 493 || id === 49301 } } };
  const withArceus = { ...base, save: { mons: [{ uid: "first", id: 493, rank: 5 }] } };
  const withForm = structuredClone(withArceus);
  withForm.save.mons.push({ uid: "water", id: 49301, rank: 4 });
  assert.notEqual(trialContext(withArceus, newer), trialContext(withForm, newer));
  withForm.save.mons[1].hp = 1;
  assert.equal(trialContext(withForm, newer), trialContext({ ...withForm, asOf: 2000 }, newer));
});

test("模拟器提示存档或游戏版本错误", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  writeFileSync(input, JSON.stringify({ ...data, build: "1111111111" }));
  const mismatch = invoke(["--input", input]);
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /版本不匹配/);
  writeFileSync(input, JSON.stringify({ ...data, save: {} }));
  const invalid = invoke(["--input", input]);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /宝可梦/);
});

test("槽位推荐保留草稿约束，派遣次数用完仍返回完整模拟", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  data.bay = 0;
  data.save.eventTeams = { "under:0": ["mon-4"], "under:1": ["mon-25"] };
  writeFileSync(input, JSON.stringify(data));
  const free = invoke(["--input", input]);
  assert.equal(free.status, 0, free.stderr);
  assert.deepEqual(JSON.parse(free.stdout).recommended.team.map(mon => mon.id), [1, 4, 7]);
  data.save.under.sent = 8;
  writeFileSync(input, JSON.stringify(data));
  const exhausted = invoke(["--input", input]);
  assert.equal(exhausted.status, 0, exhausted.stderr);
  assert.deepEqual(JSON.parse(exhausted.stdout), JSON.parse(free.stdout));
});

test("同一时刻按请求的本地时区计算昼夜", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  function floors(timeZone) {
    writeFileSync(input, JSON.stringify({ ...data, timeZone }));
    const output = invoke(["--input", input]);
    assert.equal(output.status, 0, output.stderr);
    return JSON.parse(output.stdout).recommended.floors;
  }
  const shanghai = floors("Asia/Shanghai");
  const paris = floors("Europe/Paris");
  assert.deepEqual(shanghai.map((floor, index) => floor - paris[index]), Array(10).fill(7));
});

test("满槽也能按已出发队伍的原始条件模拟，并返回游戏记录", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  const original = [150, 7, 1].map(id => ({ id, uid: `sent-${id}`, level: 100, rank: 2 }));
  data.bay = 1;
  data.timeZone = "Asia/Shanghai";
  data.save.under.sent = 8;
  data.save.under.next = { 1: "volcanic" };
  data.save.under.slots = [
    { bay: 0, start: data.asOf, mons: [] },
    { bay: 1, theme: "dark", from: 1, start: data.asOf - 2 * 3600000,
      team: original.map(mon => mon.uid), mons: original, res: { floors: 165, at: [1, 2, 4] } },
  ];
  writeFileSync(input, JSON.stringify(data));
  const replay = invoke(["--input", input]);
  assert.equal(replay.status, 0, replay.stderr);
  const result = JSON.parse(replay.stdout);
  assert.equal(result.theme, "dark");
  assert.equal(result.start, 1);
  assert.deepEqual(result.actual, { floor: 165, recalled: false });
  assert.deepEqual(result.current.team.map(mon => mon.uid), original.map(mon => mon.uid));
  assert.equal(result.current.floors[0], 1 + 158 + 6 + 1 + 10);
  assert.deepEqual(result.recommended.team.map(mon => mon.id).sort((left, right) => left - right), [4, 7, 25]);
  assert.equal(result.recommended.floors[0], 1 + 36 + 1 + 10);

  data.save.under.slots[1].recalled = data.save.under.slots[1].start + 3 * 2800;
  data.save.mons = [];
  writeFileSync(input, JSON.stringify(data));
  const recalled = invoke(["--input", input]);
  assert.equal(recalled.status, 0, recalled.stderr);
  const recalledResult = JSON.parse(recalled.stdout);
  assert.deepEqual(recalledResult.actual, { floor: 2, recalled: true });
  assert.equal(recalledResult.recommended, null);
  assert.equal(recalledResult.current.floors.length, 10);
});

test("联合深度推荐跳过已出发槽位，并把同一个体分给最需要的洞窟", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  data.save.mons.push({ id: 151, level: 100, uid: "mon-151" }, { id: 152, level: 100, uid: "mon-152" });
  Object.assign(data.save.under, { best: 100, sent: 6, extra: 2, next: { 0: "volcanic", 1: "flooded", 2: "crystal" },
    slots: [{ bay: 1, start: data.asOf, mons: [] }] });
  data.save.eventTeams = { "under:2": ["mon-1"] };
  const request = { ...data, mode: "remaining", starts: { 2: 25 }, seeds: 16 };
  delete request.theme;
  delete request.start;
  delete request.currentTeam;
  function calculate() {
    writeFileSync(input, JSON.stringify(request));
    const response = invoke(["--input", input]);
    assert.equal(response.status, 0, response.stderr);
    return JSON.parse(response.stdout);
  }
  const { plan } = calculate();
  assert.deepEqual(plan.slots.map(slot => slot.bay), [0, 2]);
  assert.equal(plan.slots[1].start, 25);
  assert.deepEqual(plan.slots.map(slot => slot.floors.length), [16, 16]);
  const uids = plan.slots.flatMap(slot => slot.team.map(mon => mon.uid));
  assert.equal(new Set(uids).size, 6);
  assert.ok(!uids.includes("mon-150"));
  assert.ok(plan.slots[0].team.some(mon => mon.uid === "mon-1"));
  assert.ok(plan.peakMedian > 0);
  data.save.under.sent = 7;
  const one = calculate();
  assert.deepEqual(one.plan, plan);
  data.save.under.sent = 8;
  const none = calculate();
  assert.deepEqual(none.plan, plan);
  assert.deepEqual(none.unavailable, []);

  request.respectDrafts = true;
  const fillable = calculate().plan.slots;
  assert.deepEqual(fillable.map(slot => slot.bay), [0, 2]);
  assert.ok(!fillable[0].team.some(mon => mon.uid === "mon-1"));
  assert.ok(fillable[1].team.some(mon => mon.uid === "mon-1"));
});

test("可用个体不足时不重复配队，所有槽位已出发则返回空方案", { skip: process.platform !== "darwin" }, (t) => {
  const { data, input, invoke } = fixture(t);
  const { save, asOf } = data;
  Object.assign(save.under, { best: 100, extra: 3, next: { 0: "volcanic", 1: "crystal", 2: "dark", 3: "flooded" } });
  const calculate = () => {
    writeFileSync(input, JSON.stringify({ save, asOf, mode: "remaining", seeds: 10 }));
    const response = invoke(["--input", input]);
    assert.equal(response.status, 0, response.stderr);
    return JSON.parse(response.stdout);
  };
  const limited = calculate();
  assert.deepEqual(limited.available, [0, 1, 2, 3]);
  assert.equal(limited.plan.slots.length, 1);
  save.under.slots = limited.available.map(bay => ({ bay, start: asOf, mons: [] }));
  const occupied = calculate();
  assert.deepEqual(occupied.available, []);
  assert.deepEqual(occupied.plan.slots, []);
});

test("单条命令推导解包扩展 ID，并使用已缓存的匹配游戏脚本", { skip: process.platform !== "darwin" }, (t) => {
  const { app, data } = fixture(t);
  const home = path.dirname(app);
  const extensionId = createHash("sha256").update(realpathSync(path.join(__dirname, ".."))).digest("hex").slice(0, 32)
    .replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + Number.parseInt(digit, 16)));
  const build = createHash("sha256").update(bundle).digest("hex").slice(0, 10);
  const cache = path.join(home, "Library/Application Support/PokeCatch Egg Lens/Simulator/bundles");
  const install = spawnSync(process.execPath, [installer], {
    env: { ...process.env, HOME: home }, encoding: "utf8",
  });
  assert.equal(install.status, 0, install.stderr);
  const manifest = JSON.parse(readFileSync(path.join(home, "Library/Application Support/Google/Chrome/NativeMessagingHosts/com.pokecatch_egg_lens.underground.json")));
  assert.deepEqual(manifest.allowed_origins, [`chrome-extension://${extensionId}/`]);
  const invoke = request => {
    const native = spawnSync(manifest.path, manifest.allowed_origins, { input: frame(request), timeout: 15000 });
    assert.equal(native.status, 0, native.stderr.toString());
    return unframe(native.stdout)[0];
  };
  assert.deepEqual(invoke({ action: "status", build }), { ok: true, ready: false, managed: true, progress: true, remainingWorkers: 6 });
  assert.equal(invoke({ ...data, build }).code, "bundle-required");
  mkdirSync(cache, { recursive: true });
  writeFileSync(path.join(cache, `app.${build}.js`), bundle);
  assert.deepEqual(invoke({ action: "prepare", build }), { ok: true, ready: true, managed: true, progress: true, remainingWorkers: 6 });
  data.save.under.best = 100;
  assert.equal(invoke({ ...data, build }).ok, true);
});

test("已安装模拟器只用匹配指纹的官方脚本，校验失败不会进缓存", async (t) => {
  const { prepareBundle } = await import("../underground-predictor/bundle-cache.mjs");
  const cache = mkdtempSync(path.join(tmpdir(), "egg-lens-bundle-cache-"));
  t.after(() => rmSync(cache, { recursive: true, force: true }));
  const build = createHash("sha256").update(bundle).digest("hex").slice(0, 10);
  const requests = [];
  const download = async (url, options) => {
    requests.push({ url, redirect: options.redirect });
    return new Response(bundle);
  };
  await assert.rejects(prepareBundle(cache, "../../app", download), /版本/);
  await assert.rejects(prepareBundle(cache, build, async () => new Response("not the official build")), /指纹/);
  const file = await prepareBundle(cache, build, download);
  assert.equal(readFileSync(file, "utf8"), bundle);
  assert.equal(await prepareBundle(cache, build, download), file);
  assert.deepEqual(requests, [{ url: `https://pokecatch-online.app/bundle/app.${build}.js`, redirect: "error" }]);
});

test("原生养成使用单独的内存副本，地下预览可给完整评估补局", {
  skip: process.platform !== "darwin",
}, (t) => {
  const { data, app } = fixture(t);
  const dir = path.dirname(app);
  const build = createHash("sha256").update(bundle).digest("hex").slice(0, 10);
  writeFileSync(path.join(dir, `app.${build}.js`), bundle);
  data.save.mons.push({ id: 151, uid: "mon-151", level: 50 });
  const request = { ...data, build, progress: true };
  const training = nativeCacheRun(cli, dir, { ...request, mode:"training", tab:"under", tiers:[] });
  assert.ok(training.steps.some(p => p.stage === "training"));
  assert.equal(training.result.level[0]?.uid,"mon-151");
  assert.equal(training.result.level[0]?.n,5);
  assert.deepEqual(require("node:fs").readdirSync(dir).filter(f => f.endsWith(".jsonl")),[]);
  const preview = nativeCacheRun(cli, dir, { ...request, preview:true });
  assert.equal(preview.result.preview,true);
  const full = nativeCacheRun(cli, dir, request);
  assert.ok(full.cache.reused > 0 && full.cache.simulated > 0);
  assert.equal(full.result.recommended.floors.length,10);
  assert.equal(full.result.recommended.team.some(m => m.uid==="mon-151"), false);
});
