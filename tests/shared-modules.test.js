const { test } = require("node:test");
const assert = require("node:assert/strict");
const { gzipSync } = require("node:zlib");
const data = require("../battle-data.js");

test("team-rules：闪光区分与形态归并可配置", () => {
  const { create } = require("../team-rules.js");
  const shinyRules = create({ data, distinguishShiny: true });
  const plainRules = create({ data, distinguishShiny: false });
  assert.notEqual(shinyRules.keyOf({ id: 25 }), shinyRules.keyOf({ id: 25, shiny: true }));
  assert.equal(plainRules.keyOf({ id: 25 }), plainRules.keyOf({ id: 25, shiny: true }));
  assert.equal(plainRules.keyOf({ id: 479 }), plainRules.keyOf({ id: 47901 }));
});

test("save-signature：战斗中的易变字段不参与签名", () => {
  const { create } = require("../save-signature.js");
  const signature = create({ data });
  const base = {
    mons: [{ uid: "a", id: 6, level: 99, hp: 100, xp: 1, wins: 1 }],
    team: ["a"], eventTeams: { "zone:250": ["a"] }, dex: { 6: { caught: 1, shiny: true } },
  };
  const changed = structuredClone(base);
  Object.assign(changed.mons[0], { hp: 0, xp: 999, wins: 9 });
  assert.equal(signature.signature(changed), signature.signature(base));
  changed.mons[0].level = 100;
  assert.notEqual(signature.signature(changed), signature.signature(base));
});

test("simulation-client：进度按 runId 路由，取消时发送取消消息", async () => {
  const { create } = require("../simulation-client.js");
  let resolveRequest;
  const sent = [];
  const client = create({
    send: message => {
      sent.push(message);
      if (message.cancel) {
        resolveRequest({ ok: false, error: "cancelled" });
        return Promise.resolve({ ok: true });
      }
      return new Promise(resolve => { resolveRequest = resolve; });
    },
    now: () => 1,
    randomUUID: () => "run-1",
  });
  const progress = [];
  let runId;
  const controller = new AbortController();
  const pending = client.request({
    request: { mode: "legend" },
    signal: controller.signal,
    onRun: id => { runId = id; },
    onProgress: event => progress.push(event),
  });
  await new Promise(setImmediate);
  assert.equal(client.handleMessage({ type: "underground:progress", runId, progress: { stage: "legend" } }), true);
  assert.deepEqual(progress, [{ stage: "legend" }]);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(sent.at(-1).cancel, true);
});

test("simulation-client：gzip 结果自动解压", async () => {
  const { create } = require("../simulation-client.js");
  const payload = { results: { 250: [{ wins: 1 }] } };
  const client = create({
    send: async () => ({ ok: true, result: {
      encoding: "gzip-base64",
      data: gzipSync(JSON.stringify(payload)).toString("base64"),
    } }),
    randomUUID: () => "run-1",
  });
  const response = await client.request({ request: { mode: "legend" } });
  assert.deepEqual(response.result, payload);
});
