const { test } = require("node:test");
const assert = require("node:assert/strict");
const { shortlist, compare } = require("../training.js");

const mons = [
  { id: 1, uid: "a", level: 30, rank: 0 },
  { id: 1, uid: "b", level: 10, rank: 3, shiny: true },
  { id: 25, uid: "c", level: 100, rank: 5 },
  { id: 6, uid: "d", level: 100, rank: 2 },
  { id: 8, uid: "e", level: 91, rank: 5 },
];
const score = mon => mon.level * (mon.rank + 1);

test("培养和升阶独立初筛，按目标得分和个体区分同种，稀有度只筛候选", () => {
  const plan = shortlist(mons, { score });
  assert.deepEqual(plan.level.map(m => m.uid), ["e", "b"]);
  assert.deepEqual(plan.rank.map(m => m.uid), ["b", "d"]);
  assert.deepEqual(plan.counts, { level: 2, rank: 2 });
  const selected = shortlist(mons, { score, tiers: ["rare"], tierOf: mon => mon.id === 1 ? "rare" : "uncommon",
    eligible: mon => !mon.shiny && mon.level === 100 });
  assert.deepEqual(selected.level, [mons[0]]);
  assert.deepEqual(selected.rank, [mons[0]]);
});

test("升阶对照为同一个体原阶满级。共用练级模拟，增益按实际局数换算百分点", async () => {
  const original = structuredClone(mons);
  const seen = [], events = [];
  const result = await compare(shortlist(mons.slice(0, 2), { score }), { n: 10, scale: 10,
    onProgress: event => events.push(event),
    evaluate: async (mon, kind) => {
      seen.push([mon?.uid, kind, mon?.level]);
      return !mon ? 1 : mon.rank === 3 ? 6 : 8;
    },
  });
  assert.deepEqual(mons, original);
  assert.deepEqual(seen, [[undefined,"base",undefined],["b","level",100],["b","rank",100]]);
  assert.equal(result.level[0].delta, 50);
  assert.deepEqual(result.rank, [{ ...mons[1], n: 10, before: 6, after: 8, delta: 20 }]);
  assert.deepEqual(events.at(-1), { stage: "training", completed: 3, total: 3 });
});

test("没有基准队伍时不伪造通过率，空候选不运行模拟，取消立即停止", async () => {
  const none = shortlist([], { score });
  assert.deepEqual((await compare(none, { evaluate: () => assert.fail() })).rank, []);
  const plan = shortlist(mons, { score });
  const result = await compare(plan, { evaluate: m => m ? 2 : null });
  assert.equal(result.base, null);
  assert.deepEqual(result.level, []);
  const abort = new AbortController();
  let calls = 0;
  await assert.rejects(compare(plan, { signal: abort.signal, evaluate() {
    calls++;
    abort.abort();
    return 0;
  } }), { name: "AbortError" });
  assert.equal(calls, 1);
});

test("同一榜单最多三只，按实际提升排序，方块保留阶段及血量", async () => {
  const plan = shortlist(Array.from({length: 5}, (_, i) => ({ id:i+1, uid:"m"+i, level:100, rank:1 })), { score, limit:5 });
  const result = await compare(plan, { evaluate: m => ({ step:2, pct:90-(m?.id || 0), value:(m?.id || 0)/100 }) });
  assert.deepEqual(result.rank.map(row => row.id), [5,4,3]);
  assert.equal(result.rank[0].before.pct,90);
  assert.equal(result.rank[0].after.step,2);
  assert.equal(result.rank[0].delta,0.05);
});

test("日常稀有度包含形态和超级进化对本体的影响，与客户端逐只相同", {
  skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js"),
}, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { Game } = loadEngine(require("node:fs").readFileSync("dev/local/pokecatch-app.js","utf8"),
    { save:{ v:2, mons:[] }, asOf: Date.now() }, { accelerate:false }).game;
  const data = require("../battle-data.js");
  const tier = require("../training.js").tierResolver(require("../dex-wild-data.js"), data);
  const mismatch = Object.values(data.pokemon).filter(mon => tier(mon) !== Game.tierOf(mon.id)?.key);
  assert.deepEqual(mismatch.map(mon => mon.id), []);
});
