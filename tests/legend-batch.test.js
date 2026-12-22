const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const { endianness } = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { gunzipSync, gzipSync } = require("node:zlib");

const asOf = Date.parse("2026-12-10T23:00:00+08:00");
const team = [464, 369, 526, 248, 409, 377].map(id => ({ id, uid: `mon-${id}`, level: 100, rank: 5 }));
const save = { v: 2, mons: team, team: [] };
const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");
const emptyZones = [{ zone: 250, tier: 2, teams: [] }, { zone: 382, tier: 1, teams: [] }];

function emptyEngine(assertSnapshot = () => {}) {
  return {
    assertSnapshot,
    game: {
      CONFIG: { ELITE: { TIERS: [1, 2, 3, 4, 5] } },
      LegendZones: { get: zone => emptyZones.find(entry => entry.zone === zone) },
      Game: { stopSaving() {} },
    },
    runLegendTrial: () => assert.fail("空队不应执行战斗"),
  };
}

test("legend batch：一次加载跑多个区域并逐区返回", async () => {
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  let loads = 0;
  const snapshots = [];
  const request = { save, asOf, seeds: 10, zones: emptyZones };
  const batch = await simulateLegendBatch({
    load: async () => { loads += 1; return emptyEngine(snapshot => snapshots.push(snapshot)); },
  }, request);
  assert.deepEqual(batch.results, { 250: [], 382: [] });
  assert.equal(loads, 1);
  assert.deepEqual(snapshots, [request]);
});

test("legend batch：全为空队仍校验存档、时间、种子和阶数", async () => {
  const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const request = { save, asOf, seeds: 10, zones: emptyZones };
  const engine = emptyEngine();
  for (const [patch, error] of [
    [{ save: null }, /save/],
    [{ asOf: NaN }, /asOf/],
    [{ seeds: 0 }, /seeds/],
    [{ zones: [emptyZones[0], { ...emptyZones[1], tier: 6 }] }, /tier/],
  ]) {
    await assert.rejects(simulateLegendBatch(engine, { ...request, ...patch }), error);
  }
});

test("legend batch：同一快照的多区结果与单区一致，并按请求顺序逐队报告", { skip: !fs.existsSync(bundle) }, async () => {
  const { simulateLegend, simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const order = team.map(mon => mon.uid);
  const forward = { team, order };
  const reverse = { team: [...team].reverse(), order: [...order].reverse() };
  const request = { mode: "legend", save, asOf, seeds: 2, zones: [
    { zone: 382, tier: 1, teams: [forward, reverse] },
    { zone: 249, tier: 1, teams: [] },
    { zone: 250, tier: 6, teams: [forward] },
    { zone: 71501, tier: 7, teams: [forward] },
  ] };
  const progress = [];
  let loads = 0;
  const batch = await simulateLegendBatch({ load: input => {
    loads += 1;
    return loadEngine(source, input);
  } }, request, event => progress.push(event));
  assert.equal(loads, 1);
  for (const zone of request.zones) {
    const input = { ...request, ...zone };
    assert.deepEqual(batch.results[zone.zone], (await simulateLegend(loadEngine(source, input), input)).results);
  }
  assert.deepEqual(progress.map(({ stage, zone, tier, teamIndex, teamTotal, done, total }) =>
    [stage, zone, tier, teamIndex, teamTotal, done, total]), [
    ["legend", 382, 1, 0, 2, 1, 4],
    ["legend", 382, 1, 1, 2, 2, 4],
    ["legend", 250, 6, 0, 1, 3, 4],
    ["legend", 71501, 7, 0, 1, 4, 4],
  ]);
  assert.deepEqual(progress.map(event => event.result), [...batch.results[382], ...batch.results[250], ...batch.results[71501]]);
});

for (const cancellation of ["disconnect", "SIGTERM", "SIGKILL"]) {
  test(`native worker exits on host ${cancellation}`, { skip: !fs.existsSync(bundle) || process.platform !== "darwin", timeout: 8000 }, async t => {
    const host = spawn(process.execPath, [path.join(__dirname, "../underground-predictor/predict.mjs"), "--native", "--bundle", bundle]);
    const body = Buffer.from(JSON.stringify({ mode: "legend", save, asOf, seeds: 2000, progress: true, cancelOnDisconnect: true,
      zone: 250, tier: 2, teams: [{ team, order: team.map(mon => mon.uid) }] }));
    const header = Buffer.alloc(4);
    header[endianness() === "LE" ? "writeUInt32LE" : "writeUInt32BE"](body.length);
    let worker;
    t.after(() => {
      host.kill("SIGKILL");
      if (worker) { try { process.kill(worker, "SIGKILL"); } catch {} }
    });
    host.stdin.write(Buffer.concat([header, body]));
    await once(host.stdout, "data");
    worker = Number(spawnSync("pgrep", ["-P", String(host.pid)], { encoding: "utf8" }).stdout.trim());
    assert.ok(worker > 0, "worker started");
    if (cancellation === "disconnect") host.stdin.end();
    else host.kill(cancellation);
    for (let attempt = 0; attempt < 50; attempt++) {
      try { process.kill(worker, 0); } catch (error) {
        assert.equal(error.code, "ESRCH");
        worker = null;
        return;
      }
      await delay(20);
    }
    assert.fail(`worker survived ${cancellation}`);
  });
}

function leagueFixture() {
  const leagueTeam = [445, 448, 373, 376, 149, 94].map(id => ({ id, uid: `league-${id}`, level: 100, rank: 5 }));
  const order = leagueTeam.map(mon => mon.uid);
  return {
    save: {
      v: 2, trainer: { id: "league-test", since: 1700000000000 }, mons: leagueTeam, team: order,
      eventTeams: { "league:kanto": order }, eliteLeague: {}, items: {}, dex: {}, stats: {},
      under: { best: 200, slots: [] }, roam: { at: {}, caught: [] }, travel: { to: [] },
      adv: {
        layout: 6, chapter: 13, unlocked: 14, badges: ["Maître", "Forêt"],
        gifts: {}, kept: {}, paidLeaders: {}, deaths: {}, nodes: [], node: 0,
        battle: null, pending: null, loops: [],
      },
    },
    team: { team: leagueTeam, order },
  };
}

for (const mode of ["legend", "league"]) {
  for (const cancellation of ["disconnect", "SIGTERM", "SIGKILL"]) {
    test(`native worker exits on host ${cancellation} (${mode} single-zone array)`, { skip: !fs.existsSync(bundle) || process.platform !== "darwin", timeout: 8000 }, async t => {
      const host = spawn(process.execPath, [path.join(__dirname, "../underground-predictor/predict.mjs"), "--native", "--bundle", bundle]);
      const fixture = mode === "league" ? leagueFixture() : null;
      const request = mode === "league"
        ? { mode: "league", save: fixture.save, asOf, seeds: 2000, progress: true, cancelOnDisconnect: true,
          regions: [{ region: "kanto", tier: 1, teams: [fixture.team] }] }
        : { mode: "legend", save, asOf, seeds: 2000, progress: true, cancelOnDisconnect: true,
          zones: [{ zone: 250, tier: 2, teams: [{ team, order: team.map(mon => mon.uid) }] }] };
      const body = Buffer.from(JSON.stringify(request));
      const header = Buffer.alloc(4);
      header[endianness() === "LE" ? "writeUInt32LE" : "writeUInt32BE"](body.length);
      let worker;
      t.after(() => {
        host.kill("SIGKILL");
        if (worker) { try { process.kill(worker, "SIGKILL"); } catch {} }
      });
      host.stdin.write(Buffer.concat([header, body]));
      await once(host.stdout, "data");
      worker = Number(spawnSync("pgrep", ["-P", String(host.pid)], { encoding: "utf8" }).stdout.trim());
      assert.ok(worker > 0, "worker started");
      const poolThreads = () => {
        const out = spawnSync("ps", ["-M", "-p", String(worker)], { encoding: "utf8" });
        return out.status === 0 ? out.stdout.trim().split("\n").filter(Boolean).length : 0;
      };
      for (let attempt = 0; attempt < 100 && poolThreads() < 12; attempt++) await delay(50);
      assert.ok(poolThreads() >= 12, "pool workers started");
      if (cancellation === "disconnect") host.stdin.end();
      else host.kill(cancellation);
      for (let attempt = 0; attempt < 50; attempt++) {
        try { process.kill(worker, 0); } catch (error) {
          assert.equal(error.code, "ESRCH");
          worker = null;
          return;
        }
        await delay(20);
      }
      assert.fail(`worker survived ${cancellation}`);
    });
  }
}

test("legend batch：原生大结果压缩后完整返回", { skip: !fs.existsSync(bundle) || process.platform !== "darwin" }, () => {
  const oversized = [{ ...team[0], note: "x".repeat(550_000) }, ...team.slice(1)];
  const teams = [{ team: oversized, order: team.map(mon => mon.uid) }];
  const zones = [250, 382].map(zone => ({ zone, tier: 1, teams }));
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const body = Buffer.from(JSON.stringify({ mode: "legend", save, asOf, seeds: 1, zones, acceptCompressedResults: true }));
  const header = Buffer.alloc(4);
  const littleEndian = endianness() === "LE";
  header[littleEndian ? "writeUInt32LE" : "writeUInt32BE"](body.length);
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, String(child.error || child.stderr));
  const response = JSON.parse(child.stdout.subarray(4));
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.encoding, "gzip-base64");
  assert.ok(child.stdout.length < 1024 * 1024);
  const { results } = JSON.parse(gunzipSync(Buffer.from(response.result.data, "base64")));
  for (const { zone } of zones) {
    assert.deepEqual(results[zone][0].team, oversized);
    assert.equal(results[zone][0].runs.length, 1);
  }
});

test("legend batch：单区数组请求走原生并行池并返回完整结果", { skip: !fs.existsSync(bundle) || process.platform !== "darwin" }, () => {
  const zones = [{ zone: 250, tier: 1, teams: [{ team, order: team.map(mon => mon.uid) }] }];
  const body = Buffer.from(JSON.stringify({ mode: "legend", save, asOf, seeds: 2, zones }));
  const header = Buffer.alloc(4);
  header[endianness() === "LE" ? "writeUInt32LE" : "writeUInt32BE"](body.length);
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], { input: Buffer.concat([header, body]) });
  assert.equal(child.status, 0, String(child.error || child.stderr));
  const response = JSON.parse(child.stdout.subarray(4));
  assert.equal(response.ok, true, response.error);
  assert.equal(response.result.results[250].length, 1);
  assert.equal(response.result.results[250][0].runs.length, 2);
});

test("legend batch：Base64 压缩结果超过原生上限时同一请求分片返回", { skip: !fs.existsSync(bundle) || process.platform !== "darwin" }, () => {
  const limit = 1024 * 1024;
  const zones = [250, 382].map(zone => ({ zone, tier: 1, teams: [{
    team: [{ ...team[0], note: randomBytes(440_000).toString("base64") }, ...team.slice(1)],
    order: team.map(mon => mon.uid),
  }] }));
  assert.ok(gzipSync(JSON.stringify(zones)).toString("base64").length > limit);
  const host = path.join(__dirname, "..", "underground-predictor", "predict.mjs");
  const body = Buffer.from(JSON.stringify({ mode: "legend", save, asOf, seeds: 1, zones, progress: true, acceptCompressedResults: true }));
  const header = Buffer.alloc(4);
  const littleEndian = endianness() === "LE";
  header[littleEndian ? "writeUInt32LE" : "writeUInt32BE"](body.length);
  const child = spawnSync(process.execPath, [host, "--native", "--bundle", bundle], {
    input: Buffer.concat([header, body]), maxBuffer: 4 * limit,
  });
  assert.equal(child.status, 0, String(child.error || child.stderr));
  const frames = [];
  for (let offset = 0; offset < child.stdout.length;) {
    const length = child.stdout[littleEndian ? "readUInt32LE" : "readUInt32BE"](offset);
    assert.ok(length <= limit, `native frame length: ${length}`);
    const start = offset + 4;
    offset = start + length;
    frames.push(JSON.parse(child.stdout.subarray(start, offset)));
  }
  const final = frames.pop();
  assert.equal(final.ok, true, final.error);
  assert.equal(frames.filter(frame => frame.progress?.stage === "loading").length, 1);
  const chunks = frames.map(frame => frame.progress).filter(progress => progress?.stage === "legend-result-chunk");
  assert.ok(chunks.length > 1);
  assert.deepEqual(chunks.map(chunk => chunk.index), chunks.map((chunk, index) => index));
  assert.deepEqual(final.result, { encoding: "gzip-base64", chunkCount: chunks.length });
  const data = chunks.map(chunk => chunk.data).join("");
  assert.ok(data.length > limit);
  const { results } = JSON.parse(gunzipSync(Buffer.from(data, "base64")));
  for (const { zone, teams } of zones) {
    assert.deepEqual(results[zone][0].team, teams[0].team);
    assert.equal(results[zone][0].runs.length, 1);
  }
});
