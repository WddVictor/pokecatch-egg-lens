const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const workerSource = fs.readFileSync(path.join(root, "recommend-worker.js"), "utf8");

// Minimal worker global: importScripts loads the real content-script modules.
function loadWorker() {
  const messages = [];
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Promise,
    Object,
    Array,
    Number,
    String,
    RegExp,
    Error,
    setTimeout,
    clearTimeout,
    structuredClone: (value) => JSON.parse(JSON.stringify(value)),
  };
  sandbox.self = sandbox;
  sandbox.postMessage = (payload) => messages.push(payload);
  sandbox.importScripts = (...files) => {
    for (const file of files) {
      const code = fs.readFileSync(path.join(root, file), "utf8");
      vm.runInContext(code, context, { filename: file });
    }
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(workerSource, context, { filename: "recommend-worker.js" });
  return { sandbox, messages };
}

function bayContext(bay, key) {
  const data = require("../battle-data.js");
  return {
    bay,
    theme: data.underground.THEMES.find((row) => row.key === key),
    themeKey: key,
    start: 1,
    actionable: true,
    active: false,
  };
}

test("worker：manifest 暴露了 worker 及其依赖", () => {
  const resources = (manifest.web_accessible_resources || []).flatMap((row) => row.resources);
  for (const file of ["recommend-worker.js", "battle-engine.js", "underground.js", "dex-source-data.js"]) {
    assert.ok(resources.includes(file), `${file} 应在 web_accessible_resources`);
  }
});

test("worker：返回各栏位结果并汇报 done/total 进度", async () => {
  const { sandbox, messages } = loadWorker();
  const save = {
    mons: [
      { uid: "a", id: 382, level: 100 },
      { uid: "b", id: 289, level: 100 },
      { uid: "c", id: 49303, level: 100 },
      { uid: "d", id: 643, level: 100 },
      { uid: "e", id: 250, level: 100 },
    ],
    adv: { unlocked: 83, badges: ["Foudre", "Plaine", "Dynamo", "Pavé", "Volt"] },
    under: { day: "2026-12-07", used: {}, slots: [] },
  };
  const context = {
    candy: { blockedReason: "no-day" },
    bloc: { blockedReason: "no-day" },
    under: { actionable: true, bays: [bayContext(0, "volcanic"), bayContext(1, "flooded")] },
  };
  sandbox.onmessage({ data: { id: 7, save, context } });
  await new Promise((resolve) => setTimeout(resolve, 0));

  const progress = messages.filter((row) => row.type === "progress");
  const result = messages.find((row) => row.type === "result");
  assert.ok(progress.length >= 1, "应至少上报一次进度");
  assert.ok(result, "应返回结果");
  assert.equal(result.id, 7);
  assert.equal(result.result.under.ok, true);
  assert.equal(result.result.under.bays.length, 2);
  const total = progress[progress.length - 1].total;
  assert.ok(total > 0, "总步数应大于 0");
  assert.equal(progress[progress.length - 1].done, total, "完成时应等于总数");
});

test("worker：没有可行动栏位时直接返回 no-day", async () => {
  const { sandbox, messages } = loadWorker();
  sandbox.onmessage({
    data: {
      id: 3,
      save: { mons: [], under: { used: {}, slots: [] } },
      context: {
        candy: { blockedReason: "no-day" },
        bloc: { blockedReason: "no-day" },
        under: { actionable: false, blockedReason: "no-day", bays: [] },
      },
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const result = messages.find((row) => row.type === "result");
  assert.equal(result.result.under.ok, false);
});
