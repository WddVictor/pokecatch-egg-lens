const { test } = require("node:test");
const assert = require("node:assert/strict");
const background = require("../background.js");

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
