const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");

function createFakeGroup(handler) {
  const groups = [];
  function createGroup(config) {
    const slots = [];
    const group = {
      slots,
      closed: false,
      failure: null,
      start(count = 1) {
        while (!group.closed && slots.length < count) {
          const slot = {
            index: slots.length,
            terminated: false,
            worker: {
              postMessage(message) {
                const context = {
                  message,
                  slot,
                  group,
                  emit(child) {
                    if (!group.closed) config.onMessage?.(child, slot, group.fail);
                  },
                };
                const outcome = handler(context);
                if (!outcome) return;
                const deliver = () => {
                  if (group.closed) return;
                  for (const child of outcome.before || []) context.emit(child);
                  if (outcome.error) {
                    config.onMessage?.({ type: "error", id: message.id, error: outcome.error }, slot, group.fail);
                  } else if (outcome.reply) {
                    config.onMessage?.({ ...outcome.reply, id: message.id }, slot, group.fail);
                  }
                  outcome.after?.();
                };
                if (outcome.delay) setTimeout(deliver, outcome.delay);
                else setImmediate(deliver);
              },
              terminate() { slot.terminated = true; },
            },
          };
          slots.push(slot);
        }
      },
      async close() {
        group.closed = true;
        for (const slot of slots) slot.worker.terminate();
      },
      fail(error) {
        if (group.closed || group.failure) return;
        group.failure = error;
        config.onFailure?.(error);
      },
    };
    groups.push(group);
    return group;
  }
  return { createGroup, groups };
}

const teamA = { team: [{ id: 25, uid: "a", level: 100 }], order: ["a"] };
const teamB = { team: [{ id: 6, uid: "b", level: 100 }], order: ["b"] };

for (const mode of ["legend", "league"]) {
  test(
    `${mode} pool only launches workers for missing ranked trials`,
    { skip: !fs.existsSync(bundle) },
    async () => {
      const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
      const { createWorkerGroup } = await import("../underground-predictor/worker-group.mjs");
      const { createHash } = require("node:crypto");
      const build = createHash("sha256").update(fs.readFileSync(bundle)).digest("hex");
      const mons = [464, 369, 526, 248, 409, 377, 445, 448, 373, 376, 149, 94]
        .map(id => ({ id, uid: `mon-${id}`, level: 100, rank: 5 }));
      const request = {
        mode, timeZone: "Asia/Shanghai",
        save: { v: 2, mons, team: [], trainer: { id: "10000", since: 1700000000000, name: "Old" },
          adv: { layout: 6, chapter: 21, unlocked: 29, badges: ["Forêt", "Maître Johto"],
            gifts: {}, kept: {}, nodes: [{ type: "wild", ch: 21 }], node: 0 } },
        asOf: Date.parse("2026-12-10T23:00:00+08:00"), generate: "client", candidates: 1,
        ...(mode === "legend"
          ? { zones: [{ zone: 250, tier: 1, teams: [] }, { zone: 71501, tier: 7, teams: [] }] }
          : { regions: ["kanto", "unova"].map(region => ({ region, tier: 1, teams: [] })) }),
      };
      const cacheEntries = { candidates: [], battles: [] };
      async function run(seeds, asOf = request.asOf, save = request.save) {
        const counts = { workers: 0, plan: 0, simulate: 0 };
        const progress = [];
        const result = await simulateLegendPool({
          bundle, request: { ...request, seeds, asOf, save }, cacheEntries,
          persist: (type, entries) => cacheEntries[type].push(...entries),
          onProgress: event => progress.push(event),
          createGroup(options) {
            const group = createWorkerGroup(options);
            const start = group.start;
            group.start = count => {
              assert.equal(options.workerData.request.build, build);
              const previous = group.slots.length;
              const slots = start(count);
              for (const { worker } of slots.slice(previous)) {
                counts.workers++;
                const send = worker.postMessage.bind(worker);
                worker.postMessage = message => {
                  counts[message.type]++;
                  send(message);
                };
              }
              return slots;
            };
            return group;
          },
        });
        assert.deepEqual(progress.map(({ done, total }) => [done, total]), [[1, 2], [2, 2]]);
        for (const event of progress) {
          assert.deepEqual(event.result, result.results[event.zone ?? event.region][0]);
        }
        return { ...result, counts };
      }
      const cold = await run(5);
      const warm = await run(5, request.asOf + 10 * 60_000);
      assert.deepEqual(warm.results, cold.results);
      assert.deepEqual(warm.cache, { candidatesReused: 2, candidatesComputed: 0, battlesReused: 10, battlesSimulated: 0 });
      assert.deepEqual(warm.counts, { workers: 0, plan: 0, simulate: 0 });

      const partial = await run(6);
      assert.deepEqual(partial.cache, { candidatesReused: 2, candidatesComputed: 0, battlesReused: 10, battlesSimulated: 2 });
      assert.deepEqual(partial.counts, { workers: 2, plan: 0, simulate: 2 });
      for (const key of Object.keys(cold.results)) {
        assert.deepEqual(partial.results[key][0].runs.slice(0, 5), cold.results[key][0].runs);
      }
      assert.equal(cacheEntries.candidates.length, 2);
      assert.equal(cacheEntries.battles.length, 12);

      const laterSave = { ...request.save, trainer: { ...request.save.trainer, name: "New" },
        adv: { ...request.save.adv, chapter: 22 }, dex: { 25: { caught: 1 } },
        mons: [...mons, { id: 25, uid: "caught", level: 5 }],
        roam: { caught: [], at: { 243: { ch: 22, until: request.asOf + 7_200_000 } } } };
      const shifted = await run(1, request.asOf + 60 * 60_000, laterSave);
      assert.equal(shifted.cache.battlesReused, 2);
      assert.equal(shifted.cache.battlesSimulated, 0);
      assert.deepEqual(shifted.counts, { workers: 0, plan: 0, simulate: 0 });

      const daytime = await run(1, request.asOf + 11 * 60 * 60_000);
      assert.equal(daytime.cache.battlesReused, 0);
      assert.equal(daytime.cache.battlesSimulated, 2);
    },
  );
}

test("legend pool：单区 1 队多种子并行调度并按种子顺序汇总", async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const request = {
    mode: "legend", save: {}, asOf: 1, seeds: 6,
    zones: [{ zone: 250, tier: 2, teams: [] }],
  };
  let active = 0;
  let maxActive = 0;
  const simulated = [];
  const { createGroup, groups } = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { zone: 250, tier: 2, teams: [teamA] } } };
    }
    if (message.type === "simulate") {
      const { seedIndex } = message.task;
      active += 1;
      maxActive = Math.max(maxActive, active);
      simulated.push(seedIndex);
      return {
        delay: 5,
        reply: {
          type: "simulate",
          run: { win: seedIndex % 2 === 0, hp: (seedIndex + 1) / 10, turns: seedIndex + 1 },
        },
        after: () => { active -= 1; },
      };
    }
    return { error: `unexpected ${message.type}` };
  });
  const progress = [];
  const result = await simulateLegendPool({
    bundle: "/unused", request, size: 6, onProgress: event => progress.push(event), createGroup,
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].slots.length, 6);
  assert.equal(maxActive, 6);
  assert.deepEqual(simulated.sort((left, right) => left - right), [0, 1, 2, 3, 4, 5]);
  const row = result.results[250][0];
  assert.deepEqual(row.runs.map(run => run.turns), [1, 2, 3, 4, 5, 6]);
  assert.equal(row.wins, 3);
  assert.equal(row.worstHp, 0.1);
  assert.equal(row.avgHp, (0.1 + 0.2 + 0.3 + 0.4 + 0.5 + 0.6) / 6);
  assert.equal(progress.length, 1);
  assert.equal(progress[0].stage, "legend");
  assert.equal(progress[0].zone, 250);
  assert.equal(progress[0].tier, 2);
  assert.equal(progress[0].teamIndex, 0);
  assert.equal(progress[0].teamTotal, 1);
  assert.equal(progress[0].done, 1);
  assert.equal(progress[0].total, 1);
  assert.deepEqual(progress[0].result, row);
});

test("legend pool：乱序完成的种子仍按 seedIndex 复原且 done 连续", async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const request = {
    mode: "legend", save: {}, asOf: 1, seeds: 2,
    zones: [{ zone: 250, tier: 1, teams: [] }],
  };
  const { createGroup } = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { zone: 250, tier: 1, teams: [teamA, teamB] } } };
    }
    if (message.type === "simulate") {
      const { order, seedIndex } = message.task;
      const base = order[0] === "a" ? 10 : 20;
      return {
        delay: seedIndex === 0 ? 15 : 0,
        reply: { type: "simulate", run: { win: true, hp: 1, turns: base + seedIndex } },
      };
    }
    return { error: `unexpected ${message.type}` };
  });
  const progress = [];
  const result = await simulateLegendPool({
    bundle: "/unused", request, onProgress: event => progress.push(event), createGroup,
  });
  assert.deepEqual(result.results[250][0].runs.map(run => run.turns), [10, 11]);
  assert.deepEqual(result.results[250][1].runs.map(run => run.turns), [20, 21]);
  assert.equal(result.results[250][0].order[0], "a");
  assert.equal(result.results[250][1].order[0], "b");
  assert.deepEqual(progress.map(event => event.teamIndex).sort((left, right) => left - right), [0, 1]);
  assert.deepEqual(progress.map(event => event.done).sort((left, right) => left - right), [1, 2]);
  assert.ok(progress.every(event => event.total === 2 && event.teamTotal === 2));
});

test("legend pool：空队伍条目不生成进度，多条目与四天王结果正确汇总", async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const legend = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      const zone = message.entry.zone;
      return { reply: { type: "plan", plan: { zone, tier: 1, teams: zone === 249 ? [teamA] : [] } } };
    }
    return { reply: { type: "simulate", run: { win: true, hp: 1, turns: 1 } } };
  });
  const legendProgress = [];
  const legendResult = await simulateLegendPool({
    bundle: "/unused",
    request: {
      mode: "legend", save: {}, asOf: 1, seeds: 1,
      zones: [{ zone: 250, tier: 1, teams: [] }, { zone: 249, tier: 1, teams: [] }],
    },
    onProgress: event => legendProgress.push(event),
    createGroup: legend.createGroup,
  });
  assert.deepEqual(legendResult.results[250], []);
  assert.equal(legendResult.results[249].length, 1);
  assert.equal(legendProgress.length, 1);
  assert.equal(legendProgress[0].zone, 249);
  assert.equal(legendProgress[0].done, 1);
  assert.equal(legendProgress[0].total, 1);

  const low = { team: [{ id: 1, uid: "low", level: 100 }], order: ["low"] };
  const high = { team: [{ id: 1, uid: "high", level: 100 }], order: ["high"] };
  const league = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { region: "unova", tier: 1, memberCount: 5, teams: [low, high] } } };
    }
    const wins = message.task.order[0] === "high";
    return {
      reply: {
        type: "simulate",
        run: wins
          ? { cleared: true, battlesWon: 6, furthest: 6, worstHp: 0.8, avgHp: 0.9, turns: 12 }
          : { cleared: false, battlesWon: 2, furthest: 3, worstHp: 0.2, avgHp: 0.3, turns: 10 },
      },
    };
  });
  const leagueProgress = [];
  const leagueResult = await simulateLegendPool({
    bundle: "/unused",
    request: { mode: "league", save: {}, asOf: 1, seeds: 1, regions: [{ region: "unova", tier: 1, teams: [] }] },
    onProgress: event => leagueProgress.push(event),
    createGroup: league.createGroup,
  });
  assert.equal(leagueResult.results.unova.length, 2);
  assert.equal(leagueResult.results.unova[0].order[0], "high");
  assert.equal(leagueResult.results.unova[0].mostCommonFurthest, 5);
  assert.equal(leagueResult.results.unova[1].order[0], "low");
  assert.equal(leagueProgress.length, 2);
  assert.ok(leagueProgress.every(event => event.stage === "league" && event.total === 2 && event.teamTotal === 2));
  assert.deepEqual(leagueProgress.map(event => event.teamIndex).sort((left, right) => left - right), [0, 1]);
  assert.deepEqual(leagueProgress.map(event => event.done).sort((left, right) => left - right), [1, 2]);
});

test("legend pool：单种子只启动一个 worker，非法请求在开池前拒绝", async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const single = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { zone: 250, tier: 1, teams: [teamA] } } };
    }
    return { reply: { type: "simulate", run: { win: true, hp: 1, turns: 1 } } };
  });
  const request = { mode: "legend", save: {}, asOf: 1, seeds: 1, zones: [{ zone: 250, tier: 1, teams: [] }] };
  const result = await simulateLegendPool({ bundle: "/unused", request, size: 6, createGroup: single.createGroup });
  assert.equal(result.results[250].length, 1);
  assert.equal(single.groups[0].slots.length, 1);

  const invalid = createFakeGroup(() => assert.fail("invalid request should not create workers"));
  await assert.rejects(
    simulateLegendPool({ bundle: "/unused", request: { ...request, seeds: 0 }, createGroup: invalid.createGroup }),
    /seeds/,
  );
  assert.equal(invalid.groups.length, 0);
  const empty = await simulateLegendPool({
    bundle: "/unused", request: { ...request, zones: [] }, createGroup: invalid.createGroup,
  });
  assert.deepEqual(empty, { results: {} });
  assert.equal(invalid.groups.length, 0);
});

test("legend pool：缓存统计覆盖并行种子，persist 分批且结束时 flush", { skip: !fs.existsSync(bundle) }, async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const request = {
    mode: "legend", save: { v: 2, mons: teamA.team, team: [] },
    asOf: Date.parse("2026-12-10T23:00:00+08:00"), seeds: 65,
    zones: [{ zone: 250, tier: 1, teams: [], generate: "client" }],
  };
  const cacheEntries = { candidates: [], battles: [] };
  const { createGroup } = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { zone: 250, tier: 1, teams: [teamA] } } };
    }
    return { reply: { type: "simulate", run: { win: true, hp: 1, turns: 1 } } };
  });
  const batches = [];
  const result = await simulateLegendPool({
    bundle, request, cacheEntries, createGroup,
    persist: (type, runs) => batches.push({ type, count: runs.length }),
  });
  assert.equal(result.results[250][0].runs.length, 65);
  assert.ok(batches.every(batch => batch.count <= 60));
  assert.equal(batches.filter(batch => batch.type === "battles").reduce((sum, batch) => sum + batch.count, 0), 65);
  assert.equal(batches.filter(batch => batch.type === "candidates").reduce((sum, batch) => sum + batch.count, 0), 1);
  assert.deepEqual(result.cache, { candidatesReused: 0, candidatesComputed: 1, battlesReused: 0, battlesSimulated: 65 });
});

test("legend pool：worker 报错时拒绝并终止全部 worker，不再派发新任务", async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const request = { mode: "legend", save: {}, asOf: 1, seeds: 20, zones: [{ zone: 250, tier: 1, teams: [] }] };
  let simulateCount = 0;
  const { createGroup, groups } = createFakeGroup(({ message, slot }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { zone: 250, tier: 1, teams: [teamA] } } };
    }
    simulateCount += 1;
    if (slot.index === 1) return { error: "boom" };
    return { delay: 50, reply: { type: "simulate", run: { win: true, hp: 1, turns: 1 } } };
  });
  await assert.rejects(
    simulateLegendPool({ bundle: "/unused", request, size: 6, createGroup }),
    /boom/,
  );
  assert.ok(groups[0].closed);
  assert.ok(groups[0].slots.every(slot => slot.terminated));
  assert.ok(simulateCount <= 6);
});

test("legend pool：真实客户端单区请求与单线程 batch 一致", { skip: !fs.existsSync(bundle) }, async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const team = [464, 369, 526, 248, 409, 377].map(id => ({ id, uid: `mon-${id}`, level: 100, rank: 5 }));
  const order = team.map(mon => mon.uid);
  const request = {
    mode: "legend",
    save: { v: 2, mons: team, team: [] },
    asOf: Date.parse("2026-12-10T23:00:00+08:00"),
    seeds: 2,
    zones: [{ zone: 250, tier: 1, teams: [{ team, order }] }],
  };
  const expected = await simulateLegendBatch(loadEngine(fs.readFileSync(bundle, "utf8"), request), request);
  const actual = await simulateLegendPool({ bundle, request, size: 6 });
  assert.deepEqual(actual.results, expected.results);
});

test("legend pool：重复队伍顺序只模拟一次并分发给所有队伍记录", async () => {
  const { simulateLegendPool } = await import("../underground-predictor/legend-pool.mjs");
  const request = { mode: "legend", save: {}, asOf: 1, seeds: 2, zones: [{ zone: 250, tier: 1, teams: [] }] };
  const duplicate = { team: [{ id: 25, uid: "a", level: 100 }], order: ["a"], source: "client" };
  let simulateCount = 0;
  const { createGroup } = createFakeGroup(({ message }) => {
    if (message.type === "plan") {
      return { reply: { type: "plan", plan: { zone: 250, tier: 1, teams: [duplicate, duplicate] } } };
    }
    simulateCount += 1;
    return { reply: { type: "simulate", run: { win: true, hp: 1, turns: 1 } } };
  });
  const progress = [];
  const result = await simulateLegendPool({
    bundle: "/unused", request, size: 6, onProgress: event => progress.push(event), createGroup,
  });
  assert.equal(simulateCount, 2);
  assert.equal(result.results[250].length, 2);
  assert.deepEqual(result.results[250].map(row => row.runs.length), [2, 2]);
  assert.equal(progress.length, 2);
  assert.deepEqual(progress.map(event => event.teamIndex).sort((left, right) => left - right), [0, 1]);
});

test("worker group：未关闭时 0 退出码也报告失败", async () => {
  const { createWorkerGroup } = await import("../underground-predictor/worker-group.mjs");
  let group;
  try {
    const failure = await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("timeout waiting for worker failure"));
      }, 1000);
      group = createWorkerGroup({
        url: new URL("data:text/javascript,process.exit(0)"),
        size: 1,
        onMessage: () => {},
        onFailure: error => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(error);
        },
      });
      group.start(1);
    });
    assert.match(failure.message, /退出/);
  } finally {
    await group?.close();
  }
});

test("legend pool：宿主进程消失时触发退出回调", async () => {
  const { startHostWatch } = await import("../underground-predictor/legend-pool.mjs");
  const exits = [];
  let ppid = 42;
  const stop = startHostWatch({
    hostPid: 42,
    ppid: () => ppid,
    exit: code => exits.push(code),
    interval: 5,
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 15));
    assert.deepEqual(exits, []);
    ppid = 1;
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(exits, [1]);
  } finally {
    stop();
  }
});
