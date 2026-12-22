const { test } = require("node:test");
const assert = require("node:assert/strict");
const background = require("../background.js");
const { create: createLegendController } = require("../legend-controller.js");
const { gzipSync } = require("node:zlib");
const { create: createSimulationClient } = require("../simulation-client.js");

const SITE = "https://pokecatch-online.app/";

function makeChrome({ attachError = null } = {}) {
  const calls = {
    attach: [],
    detach: [],
    commands: [],
    messages: [],
    detachListeners: [],
    eventListeners: [],
    removedListeners: [],
    updatedListeners: [],
  };
  const attachedTabs = new Set();
  const chromeApi = {
    debugger: {
      attach: async (target, version) => {
        calls.attach.push({ target, version });
        if (attachError) throw new Error(attachError);
        attachedTabs.add(target.tabId);
      },
      detach: async (target) => {
        if (!attachedTabs.has(target.tabId)) {
          throw new Error(`Debugger is not attached to the tab with id: ${target.tabId}.`);
        }
        calls.detach.push(target);
        attachedTabs.delete(target.tabId);
      },
      sendCommand: async (target, method, params) => {
        if (!attachedTabs.has(target.tabId)) {
          throw new Error(`Debugger is not attached to the tab with id: ${target.tabId}.`);
        }
        calls.commands.push({ target, method, params });
      },
      onDetach: { addListener: (fn) => calls.detachListeners.push(fn) },
      onEvent: { addListener: (fn) => calls.eventListeners.push(fn) },
    },
    tabs: {
      get: async (tabId) => ({ id: tabId, url: SITE }),
      sendMessage: async (tabId, message) => {
        calls.messages.push({ tabId, message });
      },
      onRemoved: { addListener: (fn) => calls.removedListeners.push(fn) },
      onUpdated: { addListener: (fn) => calls.updatedListeners.push(fn) },
    },
    runtime: { onMessage: { addListener: () => {} } },
  };
  return { chromeApi, calls, dropAttachment: (tabId) => attachedTabs.delete(tabId) };
}

const sender = { tab: { id: 7, url: SITE } };

test("地下通道模拟只从游戏顶层页面发给本地程序", async () => {
  const { chromeApi } = makeChrome();
  const calls = [];
  chromeApi.runtime.sendNativeMessage = async (host, request) => {
    calls.push({ host, request });
    return { ok: true, result: { start: 25 } };
  };
  const manager = background.create(chromeApi);
  const request = { bay: 0, start: 25 };
  const message = { type: "underground:predict", request };
  assert.equal((await manager.handleMessage(message, { tab: { id: 3, url: "https://example.com/" } })).ok, false);
  assert.equal((await manager.handleMessage(message, { ...sender, frameId: 2 })).ok, false);
  assert.deepEqual(await manager.handleMessage(message, sender), { ok: true, result: { start: 25 } });
  assert.deepEqual(calls, [{ host: "com.pokecatch_egg_lens.underground", request }]);
});

test("地下通道模拟在未注册本地程序时返回安装提示", async () => {
  const { chromeApi } = makeChrome();
  chromeApi.runtime.sendNativeMessage = async () => { throw new Error("Specified native messaging host not found."); };
  const response = await background.create(chromeApi).handleMessage({ type: "underground:predict", request: {} }, sender);
  assert.equal(response.ok, false);
  assert.equal(response.code, "setup-required");
  assert.match(response.error, /安装.*模拟器/);
});

test("当前游戏脚本缺失时自动准备并重试一次", async () => {
  const { chromeApi, calls } = makeChrome();
  const sent = [];
  let predictions = 0;
  chromeApi.runtime.sendNativeMessage = async (host, request) => {
    sent.push(request);
    if (request.action === "prepare") return { ok: true, ready: true, managed: true, progress: true };
    predictions += 1;
    return predictions === 1
      ? { ok: false, code: "bundle-required", error: "请打开本地模拟器安装页，检测并准备当前游戏版本" }
      : { ok: true, result: { samples: 12 } };
  };
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  const build = "4a1547283b";
  const response = await background.create(chromeApi).handleMessage({
    type: "underground:predict", runId, request: { mode: "legend", build },
  }, sender);
  assert.deepEqual(response, { ok: true, result: { samples: 12 } });
  assert.deepEqual(sent, [
    { mode: "legend", build },
    { action: "prepare", build },
    { mode: "legend", build },
  ]);
  assert.deepEqual(calls.messages, [{ tabId: 7, message: {
    type: "underground:progress", runId, progress: { stage: "prepare" },
  } }]);
});

test("原生端口同样自动准备当前游戏脚本", async () => {
  const { chromeApi, calls } = makeChrome();
  const prepared = [];
  let ports = 0;
  chromeApi.runtime.connectNative = () => {
    ports += 1;
    const first = ports === 1;
    return {
      onMessage: { addListener(listener) {
        queueMicrotask(() => listener(first
          ? { ok: false, code: "bundle-required", error: "请打开本地模拟器安装页" }
          : { ok: true, result: { samples: 24 } }));
      } },
      onDisconnect: { addListener() {} },
      postMessage() {},
      disconnect() {},
    };
  };
  chromeApi.runtime.sendNativeMessage = async (host, request) => {
    prepared.push(request);
    return { ok: true, ready: true, managed: true, progress: true };
  };
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  const build = "4a1547283b";
  const response = await background.create(chromeApi).handleMessage({
    type: "underground:predict", runId, request: { mode: "remaining", build },
  }, sender);
  assert.deepEqual(response, { ok: true, result: { samples: 24 } });
  assert.equal(ports, 2);
  assert.deepEqual(prepared, [{ action: "prepare", build }]);
  assert.deepEqual(calls.messages, [{ tabId: 7, message: {
    type: "underground:progress", runId, progress: { stage: "prepare" },
  } }]);
});

test("联盟请求在准备脚本期间取消后不会重新打开原生端口", async () => {
  const { chromeApi } = makeChrome();
  const { promise: preparing, resolve: markPreparing } = Promise.withResolvers();
  const { promise: prepared, resolve: finishPreparation } = Promise.withResolvers();
  let ports = 0;
  let disconnected = 0;
  chromeApi.runtime.connectNative = () => {
    ports++;
    return {
      onMessage: { addListener(listener) {
        queueMicrotask(() => listener(ports === 1 ? { ok: false, code: "bundle-required" } : { ok: true }));
      } },
      onDisconnect: { addListener() {} },
      postMessage() {},
      disconnect() { disconnected++; },
    };
  };
  const build = "4a1547283b";
  chromeApi.runtime.sendNativeMessage = (_host, request) => {
    markPreparing(request);
    return prepared;
  };
  const manager = background.create(chromeApi);
  const run = { type: "underground:predict", runId: "3f62ca49-7121-444f-8ec0-4d1c77f72f04",
    request: { mode: "league", build } };
  const pending = manager.handleMessage(run, sender);
  assert.deepEqual(await preparing, { action: "prepare", build });
  assert.equal(disconnected, 1);
  const cancel = { ...run, cancel: true };
  const acknowledgement = await manager.handleMessage(cancel, sender);
  finishPreparation({ ok: true, ready: true });
  assert.deepEqual(await pending, { ok: false, code: "cancelled" });
  assert.deepEqual(acknowledgement, { ok: true, cancelled: true });
  assert.equal(ports, 1);
  assert.deepEqual(await manager.handleMessage(cancel, sender), { ok: true, cancelled: false });
});

test("自动准备失败时保留错误并提示手动准备", async () => {
  const { chromeApi } = makeChrome();
  const sent = [];
  let predictions = 0;
  chromeApi.runtime.sendNativeMessage = async (host, request) => {
    sent.push(request);
    if (request.action === "prepare") return { ok: false, error: "无法下载该版本的官方游戏脚本" };
    predictions += 1;
    return { ok: false, code: "bundle-required", error: "请打开本地模拟器安装页" };
  };
  const response = await background.create(chromeApi).handleMessage({
    type: "underground:predict", request: { mode: "legend", build: "4a1547283b" },
  }, sender);
  assert.equal(response.ok, false);
  assert.equal(response.code, "bundle-required");
  assert.match(response.error, /无法自动准备当前游戏版本/);
  assert.match(response.error, /地下通道/);
  assert.equal(predictions, 1);
  assert.deepEqual(sent, [
    { mode: "legend", build: "4a1547283b" },
    { action: "prepare", build: "4a1547283b" },
  ]);
});

test("缺少游戏版本指纹时不自动准备", async () => {
  const { chromeApi, calls } = makeChrome();
  const sent = [];
  chromeApi.runtime.sendNativeMessage = async (host, request) => {
    sent.push(request);
    return { ok: false, code: "bundle-required", error: "缺少版本指纹" };
  };
  const response = await background.create(chromeApi).handleMessage({
    type: "underground:predict", request: { mode: "legend" },
  }, sender);
  assert.deepEqual(response, { ok: false, code: "bundle-required", error: "缺少版本指纹" });
  assert.deepEqual(sent, [{ mode: "legend" }]);
  assert.deepEqual(calls.messages, []);
});

test("只有游戏顶层页面可打开扩展自己的模拟器安装页", async () => {
  const { chromeApi } = makeChrome();
  const opened = [];
  chromeApi.runtime.getURL = path => `chrome-extension://test-id/${path}`;
  chromeApi.tabs.create = async ({ url }) => { opened.push(url); };
  const manager = background.create(chromeApi);
  const message = { type: "underground:setup", build: "4a1547283b" };
  assert.equal((await manager.handleMessage(message, { ...sender, frameId: 2 })).ok, false);
  assert.equal((await manager.handleMessage({ ...message, build: "https://example.org/other.js" }, sender)).ok, false);
  assert.deepEqual(await manager.handleMessage(message, sender), { ok: true });
  const url = new URL(opened[0]);
  assert.equal(url.origin, "null");
  assert.equal(url.hostname, "test-id");
  assert.equal(url.pathname, "/underground-install.html");
  assert.equal(url.searchParams.get("build"), message.build);
  assert.deepEqual([...url.searchParams], [["build", message.build]]);
  assert.equal(opened.length, 1);
});

test("安装状态只给原生程序发送版本指纹，不发送存档", async () => {
  const { chromeApi } = makeChrome();
  const sent = [];
  chromeApi.runtime.sendNativeMessage = async (host, request) => {
    sent.push(request);
    return { ok: true, ready: true, managed: true, progress: true };
  };
  const manager = background.create(chromeApi);
  const build = "4a1547283b";
  assert.deepEqual(await manager.handleMessage({ type: "underground:status", build, save: {} }, sender),
    { ok: true, installed: true, ready: true, progress: true });
  assert.deepEqual(sent, [{ action: "status", build }]);
});

test("原生进度只回传给发起计算的顶层标签页，最终结果走原响应", async () => {
  const { chromeApi, calls } = makeChrome();
  const draft = { stage: "scout", completed: 4, total: 12 };
  const result = { ok: true, result: { samples: 24 } };
  let onMessage;
  let onDisconnect;
  let closed = false;
  chromeApi.runtime.connectNative = () => ({
    onMessage: { addListener(listener) { onMessage = listener; } },
    onDisconnect: { addListener(listener) { onDisconnect = listener; } },
    postMessage(request) {
      assert.deepEqual(request, { mode: "remaining", progress: true });
      onMessage({ type: "progress", progress: draft });
      onMessage(result);
    },
    disconnect() { closed = true; onDisconnect(); },
  });
  const manager = background.create(chromeApi);
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  assert.deepEqual(await manager.handleMessage({ type: "underground:predict", runId, request: { mode: "remaining" } }, sender), result);
  assert.deepEqual(calls.messages, [{ tabId: 7, message: { type: "underground:progress", runId, progress: draft } }]);
  assert.equal(closed, true);
});

test("原生传说队伍进度经同一通道转发，保留 runId", async () => {
  const { chromeApi, calls } = makeChrome();
  const progress = { stage: "legend", zone: 250, tier: 2, completed: 1, total: 3 };
  const result = { ok: true, result: { results: [] } };
  let receive;
  chromeApi.runtime.connectNative = () => ({
    onMessage: { addListener(listener) { receive = listener; } },
    onDisconnect: { addListener() {} },
    postMessage(request) {
      assert.deepEqual(request, { mode: "legend", progress: true, cancelOnDisconnect: true });
      receive({ type: "progress", progress });
      receive(result);
    },
    disconnect() {},
  });
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  const response = await background.create(chromeApi).handleMessage({ type: "underground:predict", runId, request: { mode: "legend" } }, sender);
  assert.deepEqual(response, result);
  assert.deepEqual(calls.messages, [{ tabId: 7, message: { type: "underground:progress", runId, progress } }]);
});

test("联盟进度经 background 转发至模拟客户端，保留顶层标签与 run id", async () => {
  const { chromeApi, calls } = makeChrome();
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  const progress = { stage: "league", region: "unova", tier: 3,
    teamIndex: 0, teamTotal: 1, done: 1, total: 1, result: { order: ["starter"], clears: 10 } };
  const received = [];
  let posted;
  let receive;
  chromeApi.tabs.sendMessage = async (tabId, message, options) => {
    calls.messages.push({ tabId, message, options });
    client.handleMessage(message);
  };
  chromeApi.runtime.connectNative = () => ({
    onMessage: { addListener(listener) { receive = listener; } },
    onDisconnect: { addListener() {} },
    postMessage(request) {
      posted = request;
      receive({ type: "progress", progress });
      receive({ ok: true, result: { results: { unova: [progress.result] } } });
    },
    disconnect() {},
  });
  const manager = background.create(chromeApi);
  const client = createSimulationClient({
    send: message => manager.handleMessage(message, sender),
    randomUUID: () => runId,
  });
  const response = await client.request({
    request: { mode: "league", regions: [{ region: "unova", tier: 3, teams: [], generate: "client", candidates: 1 }] },
    signal: new AbortController().signal,
    onProgress: update => received.push(update),
  });
  assert.deepEqual(received, [progress]);
  assert.deepEqual(calls.messages, [{
    tabId: 7, message: { type: "underground:progress", runId, progress }, options: { frameId: 0 },
  }]);
  assert.equal(posted.cancelOnDisconnect, true);
  assert.deepEqual(response.result, { results: { unova: [progress.result] } });
});

for (const mode of ["legend", "league"]) {
  test(`原生 ${mode} 结果分片合并后可由客户端解压，缺片时返回错误`, async () => {
    const { chromeApi, calls } = makeChrome();
    const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
    const result = { results: { [mode === "league" ? "unova" : 250]: [{ order: ["starter"], seeds: 10 }] } };
    const data = gzipSync(JSON.stringify(result)).toString("base64");
    const split = Math.floor(data.length / 2);
    let receive;
    let ports = 0;
    let chunkCount = 2;
    chromeApi.runtime.connectNative = () => {
      ports += 1;
      return {
        onMessage: { addListener(listener) { receive = listener; } },
        onDisconnect: { addListener() {} },
        postMessage() {
          receive({ type: "progress", progress: { stage: "legend-result-chunk", index: 0, data: data.slice(0, split) } });
          receive({ type: "progress", progress: { stage: "legend-result-chunk", index: 1, data: data.slice(split) } });
          receive({ ok: true, result: { encoding: "gzip-base64", chunkCount } });
        },
        disconnect() {},
      };
    };
    const manager = background.create(chromeApi);
    const message = { type: "underground:predict", runId, request: { mode, acceptCompressedResults: true } };
    assert.deepEqual(await manager.handleMessage(message, sender), { ok: true, result: { encoding: "gzip-base64", data } });
    assert.equal(ports, 1);
    assert.deepEqual(calls.messages, []);
    const client = createSimulationClient({
      send: request => manager.handleMessage(request, sender), randomUUID: () => runId,
    });
    const response = await client.request({ request: message.request, signal: new AbortController().signal });
    assert.deepEqual(response.result, result);
    chunkCount = 3;
    const failure = await manager.handleMessage(message, sender);
    assert.equal(failure.ok, false);
    assert.match(failure.error, /分片/);
  });

  test(`原生 ${mode} 取消仅断开发起标签页的对应 run id`, async (testContext) => {
    testContext.mock.timers.enable({ apis: ["setTimeout"] });
    const { chromeApi, calls } = makeChrome();
    const { promise: posted, resolve: markPosted } = Promise.withResolvers();
    let receive;
    let closed = 0;
    chromeApi.runtime.connectNative = () => {
      assert.equal(receive, undefined, "取消请求不应开启第二条 native 连接");
      return {
        onMessage: { addListener(listener) { receive = listener; } },
        onDisconnect: { addListener() {} },
        postMessage: markPosted,
        disconnect() { closed++; },
      };
    };
    const manager = background.create(chromeApi);
    const run = { type: "underground:predict", runId: "3f62ca49-7121-444f-8ec0-4d1c77f72f04", request: { mode } };
    const pending = manager.handleMessage(run, sender);
    await posted;
    const cancel = { ...run, cancel: true };
    const otherTab = { ...sender, tab: { ...sender.tab, id: 8 } };
    assert.deepEqual(await manager.handleMessage(cancel, otherTab), { ok: true, cancelled: false });
    assert.deepEqual(await manager.handleMessage({ ...cancel, runId: "invalid" }, sender), { ok: true, cancelled: false });
    assert.equal(closed, 0);
    assert.deepEqual(await manager.handleMessage(cancel, sender), { ok: true, cancelled: true });
    assert.equal(closed, 1);
    receive({ type: "progress", progress: { stage: mode } });
    assert.deepEqual(calls.messages, []);
    assert.deepEqual(await pending, { ok: false, code: "cancelled" });
  });

  test(`未启用 debugger 时，关闭和重载只断开原标签页的 ${mode} 请求`, async (testContext) => {
    testContext.mock.timers.enable({ apis: ["setTimeout"] });
    const { chromeApi, calls } = makeChrome();
    const ports = [];
    chromeApi.runtime.connectNative = () => {
      const state = { disconnected: false };
      ports.push(state);
      return {
        onMessage: { addListener(listener) { state.receive = listener; } },
        onDisconnect: { addListener() {} },
        postMessage() {},
        disconnect() { state.disconnected = true; },
      };
    };
    const manager = background.create(chromeApi);
    const start = (tabId, suffix, requestMode = mode) => manager.handleMessage({
      type: "underground:predict", runId: `3f62ca49-7121-444f-8ec0-4d1c77f72f0${suffix}`, request: { mode: requestMode },
    }, { tab: { id: tabId, url: SITE } });
    const removed = start(7, 1);
    const alsoRemoved = start(7, 2);
    const reloaded = start(8, 3);
    const underground = start(8, 4, "remaining");
    const other = start(9, 5);
    await new Promise(setImmediate);
    calls.removedListeners[0](7);
    assert.deepEqual(ports.map(port => port.disconnected), [true, true, false, false, false]);
    calls.eventListeners[0]({ tabId: 8 }, "Page.frameNavigated", { frame: { parentId: "main", url: SITE } });
    assert.equal(ports[2].disconnected, false);
    calls.updatedListeners[0](8, { status: "loading" }, { id: 8, url: SITE });
    assert.deepEqual(ports.map(port => port.disconnected), [true, true, true, false, false]);
    for (const pending of [removed, alsoRemoved, reloaded]) assert.deepEqual(await pending, { ok: false, code: "cancelled" });
    const result = { ok: true, result: {} };
    for (const port of ports.slice(3)) port.receive(result);
    assert.deepEqual(await underground, result);
    assert.deepEqual(await other, result);
  });
}

test("两个标签页同时写设置，background 串行合并各自的字段", async () => {
  const { chromeApi } = makeChrome();
  let persisted = { legendSettings: { seeds: 10, candidates: 3 } };
  const { promise: written, resolve: markWritten } = Promise.withResolvers();
  let writes = 0;
  chromeApi.storage = { local: {
    get: async () => structuredClone(persisted),
    set: async (value) => {
      await new Promise(setImmediate);
      persisted = structuredClone(value);
      if (++writes === 2) markWritten();
    },
  } };
  const manager = background.create(chromeApi);
  const replies = [];
  const controller = tabId => createLegendController({ storage: {
    get: (key) => chromeApi.storage.local.get(key),
    update: (field, value) => {
      const reply = manager.handleMessage({ type: "legend:setting", field, value }, { tab: { id: tabId, url: SITE } });
      replies.push(reply);
      return reply;
    },
  } });
  const first = controller(7);
  const second = controller(8);
  await new Promise(setImmediate);
  first.setSeeds(60);
  second.setCandidates(5);
  await new Promise(setImmediate);
  assert.deepEqual(await Promise.all(replies), [{ ok: true }, { ok: true }]);
  await written;
  assert.deepEqual(persisted, { legendSettings: { seeds: 60, candidates: 5 } });
});

test("background：传说地区和排序只接受已知设置值", async () => {
  const { chromeApi } = makeChrome();
  let persisted = { legendSettings: { seeds: 10, candidates: 1, region: "all" } };
  chromeApi.storage = { local: {
    get: async () => structuredClone(persisted),
    set: async (value) => { persisted = structuredClone(value); },
  } };
  const manager = background.create(chromeApi);
  const sender = { tab: { id: 7, url: SITE } };
  assert.deepEqual(await manager.handleMessage({ type: "legend:setting", field: "region", value: "johto" }, sender), { ok: true });
  assert.equal(persisted.legendSettings.region, "johto");
  assert.deepEqual(await manager.handleMessage({ type: "legend:setting", field: "region", value: "mega" }, sender), { ok: true });
  assert.equal(persisted.legendSettings.region, "mega");
  assert.deepEqual(await manager.handleMessage({ type: "legend:setting", field: "region", value: "bad" }, sender), { ok: false });
  assert.equal(persisted.legendSettings.region, "mega");
  assert.deepEqual(await manager.handleMessage({ type: "legend:setting", field: "sort", value: "win-asc" }, sender), { ok: true });
  assert.deepEqual(await manager.handleMessage({ type: "legend:setting", field: "sort", value: "bad" }, sender), { ok: false });
  assert.equal(persisted.legendSettings.sort, "win-asc");
});

test("持续有进度的模拟可超过原来的总时限，停止报告进度后才断开", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { chromeApi, calls } = makeChrome();
  const { promise: posted, resolve: markPosted } = Promise.withResolvers();
  let receive;
  let closed = 0;
  chromeApi.runtime.connectNative = () => ({
    onMessage: { addListener(listener) { receive = listener; } },
    onDisconnect: { addListener() {} },
    postMessage: markPosted,
    disconnect() { closed++; },
  });
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  const reply = background.create(chromeApi).handleMessage({ type: "underground:predict", runId, request: { mode: "remaining" } }, sender);
  await posted;
  t.mock.timers.tick(90000);
  receive({ type: "progress", progress: { stage: "scout", completed: 33, total: 100 } });
  t.mock.timers.tick(90000);
  assert.equal(closed, 0);
  t.mock.timers.tick(35000);
  assert.equal(closed, 1);
  assert.match((await reply).error, /超时.*进度/);
  assert.equal(calls.messages.length, 1);
});

test("开启：attach 1.3 并启用 focus emulation，重复开启不重复连接", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);

  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender), {
    active: true,
  });
  assert.deepEqual(calls.attach, [{ target: { tabId: 7 }, version: "1.3" }]);
  assert.deepEqual(calls.commands, [
    {
      target: { tabId: 7 },
      method: "Emulation.setFocusEmulationEnabled",
      params: { enabled: true },
    },
    {
      target: { tabId: 7 },
      method: "Page.enable",
      params: {},
    },
  ]);

  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: true });
  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);
  assert.equal(calls.attach.length, 1);
});

test("关闭：先禁用 focus emulation 再 detach，并通知页面", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);
  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);

  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:set", enabled: false }, sender), {
    active: false,
  });
  assert.deepEqual(calls.commands.at(-1).params, { enabled: false });
  assert.deepEqual(calls.detach, [{ tabId: 7 }]);
  assert.deepEqual(calls.messages.at(-1), {
    tabId: 7,
    message: { type: "bg-tab:state", active: false },
  });
  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });
});

test("非目标站点拒绝开启", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);

  const result = await manager.handleMessage(
    { type: "bg-tab:set", enabled: true },
    { tab: { id: 3, url: "https://example.com/" } },
  );
  assert.equal(result.active, false);
  assert.match(result.error, /pokecatch-online\.app/);
  assert.equal(calls.attach.length, 0);
});

test("Chrome 中断：会话复位并通知页面", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);
  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);

  await calls.detachListeners[0]({ tabId: 7 }, "canceled_by_user");

  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });
  assert.equal(calls.messages.at(-1).message.active, false);
  assert.ok(calls.messages.at(-1).message.error);
});

test("标签页关闭与离开站点都会清理会话", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);

  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);
  await calls.removedListeners[0](7);
  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });

  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);
  await calls.updatedListeners[0](7, { url: "https://example.com/" }, { id: 7, url: "https://example.com/" });
  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });
  assert.deepEqual(calls.detach, [{ tabId: 7 }]);
});

test("站内刷新后重新启用 focus emulation", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);
  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);

  await calls.updatedListeners[0](7, { status: "complete" }, { id: 7, url: SITE });
  assert.deepEqual(calls.commands.at(-1), {
    target: { tabId: 7 },
    method: "Emulation.setFocusEmulationEnabled",
    params: { enabled: true },
  });
  assert.equal(
    calls.commands.filter(({ method }) => method === "Emulation.setFocusEmulationEnabled").length,
    2,
  );
});

test("debugger 页面事件显示离开站点时结束会话", async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);
  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);

  await calls.eventListeners[0](
    { tabId: 7 },
    "Page.frameNavigated",
    { frame: { id: "main", url: "https://example.com/" } },
  );

  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });
  assert.deepEqual(calls.detach, [{ tabId: 7 }]);
});

test("查询状态会校正已静默断开的连接，并可重新开启", async () => {
  const { chromeApi, calls, dropAttachment } = makeChrome();
  const manager = background.create(chromeApi);
  await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);

  dropAttachment(7);
  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });

  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender), {
    active: true,
  });
  assert.equal(calls.attach.length, 2);
});

test("attach 失败：返回可读错误且保持关闭", async () => {
  const { chromeApi, calls } = makeChrome({
    attachError: "Another debugger is already attached to the tab with id: 7.",
  });
  const manager = background.create(chromeApi);

  const result = await manager.handleMessage({ type: "bg-tab:set", enabled: true }, sender);
  assert.equal(result.active, false);
  assert.match(result.error, /DevTools/);
  assert.deepEqual(await manager.handleMessage({ type: "bg-tab:get" }, sender), { active: false });
  assert.equal(calls.detach.length, 0);
});

for (const mode of ["tower", "training"]) test(`${mode} 转发部分统计，取消只关闭当前标签的模拟`, async () => {
  const { chromeApi, calls } = makeChrome();
  const manager = background.create(chromeApi);
  const runId = "3f62ca49-7121-444f-8ec0-4d1c77f72f04";
  const run = { type: "underground:predict", runId, request: { mode } };
  const progress = { stage: mode, done: 10, total: 160, result: { n: 10, max: 152 } };
  const posted = Promise.withResolvers();
  let closed = 0;
  chromeApi.runtime.connectNative = () => {
    let receive;
    return {
      onMessage: { addListener(fn) { receive = fn; } }, onDisconnect: { addListener() {} },
      postMessage(body) { receive({ type: "progress", progress }); posted.resolve(body); },
      disconnect() { closed++; },
    };
  };
  const result = manager.handleMessage(run, sender);
  assert.equal((await posted.promise).cancelOnDisconnect, true);
  assert.deepEqual(calls.messages, [{ tabId: 7, message: { type: "underground:progress", runId, progress } }]);
  await manager.handleMessage({ ...run, cancel:true },sender);
  assert.equal((await result).code, "cancelled");
  assert.equal(closed,1);
});

test("取消地下短算断开预览，不发第二份计算请求", async () => {
  const { chromeApi } = makeChrome();
  const posted = Promise.withResolvers();
  let connections = 0;
  chromeApi.runtime.connectNative = () => {
    connections++;
    return { onMessage:{ addListener() {} }, onDisconnect:{ addListener() {} },postMessage:posted.resolve,disconnect(){} };
  };
  const manager = background.create(chromeApi);
  const query = { type:"underground:predict",runId:"3f62ca49-7121-444f-8ec0-4d1c77f72f04",request:{preview:true} };
  const pending = manager.handleMessage(query,sender);
  assert.equal((await posted.promise).cancelOnDisconnect,true);
  await manager.handleMessage({ ...query, request:{},cancel:true },sender);
  assert.equal((await pending).code,"cancelled");
  assert.equal(connections,1);
});
