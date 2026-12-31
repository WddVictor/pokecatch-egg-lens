const { test } = require("node:test");
const assert = require("node:assert/strict");
const sim = () => import("../underground-predictor/tower-sim.mjs");

test("塔榜排序、进度和缓存复用仍指向评估时的那只同种个体，不持久化 UID", async () => {
  const { summarize } = await sim();
  const save = { mons: ["first", "chosen"].map(uid => ({ uid, id: 6, level: 79, rank: 2 })) };
  const plan = { level: [{ id: 9, src: "away" }, { ...save.mons[1], src: "chosen" }], rank: [], counts: { level: 2, rank: 0 } };
  const trials = Array.from({ length: 100 }, (_, seed) => ({ key: "base", seed, floor: 100 }));
  trials.push({ key: "level1", seed: 0, floor: 103 });
  const result = summarize(plan, trials, new Map([["first", 0], ["chosen", 1]]));
  assert.equal(result.level[0].boxIndex, 1);
  const { create } = require("../tower-controller.js");
  let stored;
  const options = {
    now: () => at, storage: { get: async () => stored, set: async data => { stored = data; } },
    run: (_options, work) => work(), request: async ({onProgress}) => {
      onProgress({ result });
      assert.equal(controller.snapshot().result.level[0].uid, "chosen");
      return { ok: true, result };
    },
  };
  const controller = create(options);
  await controller.ensure(save, "build", true);
  assert.doesNotMatch(JSON.stringify(stored), /chosen|first|away/);
  const cached = create(options);
  await cached.ensure(save, "build");
  assert.equal(cached.snapshot().cached, true);
  assert.equal(cached.snapshot().result.level[0].uid, "chosen");
  assert.equal(cached.snapshot().result.level[1].uid, undefined);
  const panel = require("../components.js").create(require("../view-model.js")).recommendPanel;
  assert.match(panel({ tab: "tower", ...cached.snapshot() }), /<button [^>]*data-mon-detail="6"[^>]*data-uid="chosen"/);
});

test("塔按配对种子计算实际收益，保留负数和未配对的进度", async () => {
  const { summarize } = await sim();
  const plan = { week: "2026-12-14", level: [{ id: 6 }, { id: 9 }], rank: [], counts: { level: 5, rank: 0 } };
  const trials = [
    { key: "base", seed: 2, floor: 153 },
    { key: "base", seed: 1, floor: 145 },
    { key: "level0", seed: 2, floor: 150 },
    { key: "level1", seed: 1, floor: 147 },
    { key: "level1", seed: 3, floor: 180 },
  ];
  const result = summarize(plan, trials);
  assert.equal(result.median, 149);
  assert.equal(result.max, 153);
  assert.equal(result.average, 149);
  assert.deepEqual(
    result.level.map(r => [r.id, r.delta, r.n]),
    [
      [9, 2, 1],
      [6, -3, 1],
    ],
  );
  assert.deepEqual(result.distribution, { 145: 1, 153: 1 });
  assert.deepEqual(result.rank, []);
  assert.equal(result.level[0].src, undefined);
});

test("塔优先比较最高阶可升阶个体，低于高层门槛的候选按练满后的参战能力筛选", async () => {
  const { candidates, schedule } = await sim();
  const mons = [
    { src: "a", id: 1, level: 99 },
    { src: "b", id: 2, level: 70 },
    { src: "c", id: 3, level: 100, rank: 4 },
    { src: "d", id: 4, level: 100, rank: 5 },
  ];
  const plan = candidates(mons, { cap: 100, min: 90, maxRank: 5, score: m => m.level * (1 + (m.rank || 0)) });
  assert.deepEqual(
    plan.level.map(m => m.src),
    ["b", "a"],
  );
  assert.deepEqual(
    plan.rank.map(m => m.src),
    ["c", "a", "b"],
  );
  const tasks = schedule(plan);
  assert.deepEqual(
    tasks.slice(0, 10).map(t => t.seed),
    Array.from({ length: 10 }, (_, i) => i + 1),
  );
  assert.equal(tasks.filter(t => t.key === "base").length, 100);
  assert.equal(new Set(tasks.map(t => t.key + ":" + t.seed)).size, tasks.length);
  assert.equal(tasks.filter(t => t.key === "rank0").length, 10);
  assert.equal(tasks[10].key, "level0");
  assert.equal(mons[1].level, 70);
});

test("塔视图显示层数与对照口径并转义名字", () => {
  const components = require("../components.js").create(require("../view-model.js"));
  const html = components.recommendPanel({
    tab: "tower",
    top: 133,
    nameOf: () => "<name>",
    result: {
      n: 10,
      max: 152,
      median: 146.5,
      average: 146.6,
      p90: 149,
      distribution: { 145: 5, 148: 4, 152: 1 },
      counts: { level: 50, rank: 25 },
      level: [{ id: 6, level: 79, n: 5, delta: 1.2 }],
      rank: [{ id: 7, rank: 2, level: 5, n: 5, delta: -1 }],
    },
  });
  for (const item of [
    'data-team-tab="tower"',
    "152",
    "146.5",
    "+1.2",
    "-1",
    "练回",
    "&lt;name&gt;",
    "培养",
    "升阶",
    "133",
  ])
    assert.ok(html.includes(item), item);
  assert.ok(html.includes("Lv.5 先练满"));
  assert.ok(!html.includes("<name>"));
});

test(
  "对战塔专用模式使用本地客户端，模拟结束后原始存档不变",
  {
    skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js"),
  },
  async () => {
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const { prepareTower, runTower } = await sim();
    const source = require("node:fs").readFileSync("dev/local/pokecatch-app.js", "utf8");
    const request = {
      mode: "tower",
      asOf: Date.UTC(2026, 11, 18),
      save: {
        mons: [
          { uid: "mon1", id: 6, level: 100 },
          { uid: "mon2", id: 9, level: 79 },
        ],
      },
    };
    const engine = loadEngine(source, request);
    const before = JSON.stringify(engine.game.Game.S);
    const plan = prepareTower(engine);
    assert.equal(plan.week, "2026-12-14");
    assert.equal(plan.rank[0].src, "mon1");
    const task = { key: "rank0", seed: 2, kind: "rank", mon: plan.rank[0] };
    const trace = [];
    const result = runTower(engine, task, events => trace.push(JSON.stringify(events)));
    const reference = loadEngine(source, request, { accelerate: false });
    const original = [];
    assert.deepEqual(
      runTower(reference, task, events => original.push(JSON.stringify(events))),
      result,
    );
    assert.deepEqual(trace, original);
    assert.equal(JSON.stringify(engine.game.Game.S), before);
  },
);

const towerSave = () => ({
  trainer: { id: "t" },
  mons: [{ uid: "x", id: 4, level: 75 }],
  under: { slots: [{ mons: [{ uid: "y", id: 5, level: 94 }] }] },
});
const at = Date.UTC(2026, 11, 20, 23, 59, 59);

test("塔缓存按 UTC 周一、版本、参战顺序、地下和未满级战斗数据区分", () => {
  const { signature } = require("../tower-controller.js");
  const save = towerSave();
  const original = signature(save, "v1", at);
  save.money = 500;
  save.mons[0].xp = 17;
  save.mons[0].hp = 1;
  save.tower = { top: 31 };
  assert.equal(signature(save, "v1", at), original);
  assert.notEqual(signature(save, "v1", at + 1000), original);
  assert.notEqual(signature(save, "v2", at), original);
  for (const change of [
    s => s.mons[0].level++,
    s => (s.mons[0].taste = { up: "atk" }),
    s => (s.under.slots[0].mons[0].rank = 2),
    s => (s.mons[0].ban = ["a"]),
    s => (s.mons[0].shiny = true),
    s => s.mons.push({ id: 1, level: 100 }),
  ]) {
    const next = structuredClone(save);
    change(next);
    assert.notEqual(signature(next, "v1", at), original);
  }
});

test("塔仅缓存完整结果，自动复用，强制重算可取消且忽略迟到响应", async () => {
  const { create } = require("../tower-controller.js");
  let stored = {},
    calls = 0,
    cancel;
  const started = [Promise.withResolvers(), Promise.withResolvers()];
  const pendingReplies = [Promise.withResolvers(), Promise.withResolvers()];
  const save = towerSave();
  const result = { n: 100, max: 150, level: [], rank: [], distribution: { 150: 100 } };
  const options = {
    now: () => at,
    storage: {
      get: async () => stored,
      set: async data => {
        stored = data;
      },
    },
    run: async (options, work) => {
      cancel = options.cancel;
      return work();
    },
    request: async ({ onProgress }) => {
      const index = calls++;
      onProgress({ stage: "tower", done: 1, total: 100, result: { ...result, n: 1 } });
      started[index].resolve();
      return pendingReplies[index].promise;
    },
  };
  const first = create(options);
  const task = first.ensure(save, "v1", true);
  await first.ensure(save, "v1");
  await started[0].promise;
  assert.equal(first.snapshot().result.n, 1);
  assert.deepEqual(stored, {});
  pendingReplies[0].resolve({ ok: true, result });
  await task;
  assert.equal(calls, 1);
  assert.equal(JSON.stringify(stored).includes('"uid"'), false);
  const second = create(options);
  await second.ensure(save, "v1");
  assert.equal(second.snapshot().cached, true);
  assert.equal(calls, 1);
  const pending = second.ensure(save, "v1", true);
  await started[1].promise;
  cancel();
  pendingReplies[1].resolve({ ok: true, result: { ...result, max: 999 } });
  await pending;
  assert.equal(second.snapshot().status, "cancelled");
  await second.ensure(save, "v1");
  assert.equal(calls, 2);
  assert.ok(!JSON.stringify(stored).includes("999"));
});

test("对战塔只在手动触发时评估，Box 和周次变化会标记旧结果", async () => {
  const { create } = require("../tower-controller.js");
  const save = towerSave();
  let count = 0;
  let now = at;
  const controller = create({
    now: () => now,
    run: (_opts, work) => work(),
    request: async () =>
      ++count === 1
        ? { ok: false, code: "setup-required", error: "未安装" }
        : { ok: true, result: { n: 100, max: 123 } },
  });
  await controller.ensure(save, "v1");
  assert.equal(count, 0);
  assert.equal(controller.snapshot().status, "idle");
  await controller.ensure(save, "v1", true);
  assert.equal(controller.snapshot().setup, true);
  await controller.ensure(save, "v1");
  assert.equal(count, 1);
  await controller.ensure(save, "v1", true);
  assert.equal(controller.snapshot().result.max, 123);
  save.mons[0].level++;
  await controller.ensure(save, "v1");
  assert.equal(controller.snapshot().result.max, 123);
  assert.equal(controller.snapshot().stale, true);
  save.mons[0].level--;
  await controller.ensure(save, "v1");
  assert.equal(controller.snapshot().stale, false);
  now += 1000;
  await controller.ensure(save, "v1");
  assert.equal(controller.snapshot().stale, true);
  await controller.ensure(save, "v2");
  assert.equal(count, 2);
  await controller.ensure(save, "v2", true);
  assert.equal(count, 3);
  assert.ok(!controller.snapshot().stale);
});

const towerBundleDir = require("node:path").join(require("node:os").homedir(),
  "Library", "Application Support", "PokeCatch Egg Lens", "Simulator", "bundles");
const towerBundle292 = require("node:path").join(towerBundleDir, "app.34dfb8a4eb.js");
const reviewedTowerBundles = [
  ["v0.6.292", towerBundle292],
  ["v0.6.26", require("node:path").join(towerBundleDir, "app.a81aa0cb63.js")],
];

for (const [build, path] of reviewedTowerBundles) {
  test(build + " 塔加速与同一脚本的原始模拟逐局一致", {
    skip: !require("node:fs").existsSync(path),
  }, async () => {
    const { createHash } = require("node:crypto");
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const { towerSource } = await import("../underground-predictor/tower-fast.mjs");
    const { runTower } = await sim();
    const source = require("node:fs").readFileSync(path, "utf8");
    const body = source.slice(source.indexOf("a.POKEDEX="), source.indexOf("a.MegaChapters=function"));
    const frames = [...body.matchAll(/return\[\{\.\.\.([\w$]+),\.\.\.([\w$]+),(hp:([\w$]+)\.curHp\(([\w$]+)\),maxHp:\4\.maxHp\(\5\))\}/g)];
    assert.equal(frames.length, 1);
    const [frame, event, damage, hp] = frames[0];
    const prepared = towerSource(body, createHash("sha256").update(source).digest("hex"));
    assert.ok(!prepared.includes(frame));
    assert.ok(prepared.includes(`return[Object.assign(${event},${damage},{${hp}})`));
    const request = { mode: "tower", asOf: at, save: {
      mons: [6, 132, 94, 9, 149, 248, 25, 143].map((id, index) => ({
        id, uid: "ally" + index, level: index === 0 ? 50 : 100, rank: 2, shiny: true,
        ban: index === 0 ? ["flamethrower"] : [],
      })),
    } };
    const engine = loadEngine(source, request);
    const fallback = loadEngine(source, request, { accelerate: false });
    assert.notEqual(engine.game.Game.learnOf.toString(), fallback.game.Game.learnOf.toString());
    assert.notEqual(engine.game.Tower.team.toString(), fallback.game.Tower.team.toString());
    assert.equal(engine.game.Tower.floorOf(1), engine.game.Tower.floorOf(1));
    assert.notEqual(fallback.game.Tower.floorOf(1), fallback.game.Tower.floorOf(1));
    function trace(client, task) {
      const digest = createHash("sha256");
      const result = runTower(client, task, events => digest.update(JSON.stringify(events)));
      return [result, digest.digest("hex")];
    }
    const mon = { id: 6, rank: 2, src: "ally0" };
    for (const task of [{ key: "base", seed: 1 }, { key: "level0", seed: 2, kind: "level", mon },
      { key: "rank0", seed: 2, kind: "rank", mon }, { key: "base", seed: 1 }]) {
      assert.deepEqual(trace(engine, task), trace(fallback, task));
    }
  });
}

test("当前客户端按原生塔规则保留超等级后备，并完成逐局模拟", {
  skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js"),
}, async () => {
  const { createHash } = require("node:crypto");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { runTower } = await sim();
  const source = require("node:fs").readFileSync("dev/local/pokecatch-app.js", "utf8");

  const task = { key: "base", seed: 1 };
  function trace(engine) {
    const digest = createHash("sha256");
    let firstTeam, firstAllies;
    const result = runTower(engine, task, events => {
      digest.update(JSON.stringify(events));
      const start = !firstTeam && events.find(event => event.type === "battleStart");
      if (start) {
        firstTeam = Array.from(engine.game.Tower.team());
        firstAllies = Array.from(start.allies);
      }
    });
    return { result, firstTeam, firstAllies, events: digest.digest("hex") };
  }

  for (const levels of [[100, 50, 50, 50, 50, 50, 50, 50], [100, 99, 98, 97, 96, 95, 94, 93]]) {
    const request = { mode: "tower", asOf: at, save: { mons: [149, 6, 9, 94, 143, 248, 25, 132]
      .map((id, index) => ({ id, uid: "ally" + index, level: levels[index], rank: 2 })) } };
    const engine = loadEngine(source, request);
    const stock = loadEngine(source, request, { accelerate: false });
    assert.equal(engine.game.Tower.team.toString(), stock.game.Tower.team.toString());
    assert.equal(engine.game.Tower.left.toString(), stock.game.Tower.left.toString());
    const actual = trace(engine);
    assert.deepEqual(actual, trace(stock));
    assert.ok(actual.result.floor > 0);
    assert.equal(actual.firstTeam.length, 6);
    assert.ok(actual.firstAllies.length > 0);
    assert.ok(actual.firstAllies.every(uid => actual.firstTeam.includes(uid)));
    assert.ok(!actual.firstTeam.includes("t:ally0"));
    if (levels[1] === 99) {
      assert.deepEqual(actual.firstTeam, ["t:ally7", "t:ally6", "t:ally5", "t:ally4", "t:ally3", "t:ally2"]);
    }
  }
});

test("高层塔加速保留异色对手、阿尔宙斯换属性和动态威力", {
  skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js"),
}, async () => {
  const { createHash } = require("node:crypto");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { runTower } = await sim();
  const source = require("node:fs").readFileSync("dev/local/pokecatch-app.js", "utf8");
  const towerRequest = {
    mode: "tower",
    asOf: Date.parse("2026-12-16T12:00:00+08:00"),
    save: {
      mons: [493, 49301, 49302, 49316, 157, 321, 143, 149, 445, 376, 94, 248].map((id, i) => ({
        id, uid: "party" + i, level: 100, rank: 5, shiny: i % 2 === 0,
      })),
      pension: { mons: [
        { mon: { id: 49305, uid: "held-r5", level: 75, rank: 5 } },
        { mon: { id: 49310, uid: "held-r4", level: 75, rank: 4 } },
      ], eggs: [] },
      under: { slots: [{ mons: [{ id: 49303, uid: "under-r5", level: 80, rank: 5 }] }] },
    },
  };

  function trace(engine, floor, seed) {
    const { CONFIG, Game, Tower } = engine.game;
    const digest = createHash("sha256");
    const dynamic = new Set();
    let firstBattle, godBonus, plates = 0, finalState;
    const resume = Tower.resume;
    Tower.resume = () => {
      const run = resume();
      run.floor = floor;
      return run;
    };
    try {
      const result = runTower(engine, { key: "base", seed }, events => {
        digest.update(JSON.stringify(events));
        for (const event of events) {
          if (!firstBattle && event.type === "battleStart") {
            firstBattle = Array.from(event.enemies, mon => ({
              id: mon.id, shiny: mon.shiny, sb: mon.sb, hp: mon.hp, stats: { ...Game.statsOf(mon) },
              shinyBonus: Game.shinyStat?.(mon),
            }));
            const arceus = Tower.run().mons.find(mon => Game.isArceus?.(mon.id));
            godBonus = Game.godStat?.(arceus);
          }
          if (event.type === "plate") plates++;
          const move = event.move?.key;
          if (CONFIG.POWER_HP?.[move] || CONFIG.POWER_IF?.[move]) dynamic.add(move);
          if (event.type === "towerEnd") finalState = JSON.stringify(Game.S.tower);
        }
      });
      return { result, firstBattle, godBonus, plates, dynamic: [...dynamic], finalState, events: digest.digest("hex") };
    } finally {
      Tower.resume = resume;
    }
  }

  const fast = loadEngine(source, towerRequest);
  const stock = loadEngine(source, towerRequest, { accelerate: false });
  const original = JSON.stringify(fast.game.Game.S);
  const shinyFloors = stock.game.CONFIG.TOWER.SHINY;
  const current = ["0.6.40", "0.6.401"].includes(stock.version);
  if (current) {
    assert.deepEqual(Array.from(shinyFloors.FLOORS), [201, 211, 221]);
    assert.notEqual(fast.game.Tower.floorOf.toString(), stock.game.Tower.floorOf.toString());
    assert.equal(stock.game.Game.godForms(), 6);
  }
  let plates = 0;
  const dynamic = new Set();
  for (const [floor, count] of [[200, 0], [201, 1], [211, 2], [221, 3], [201, 1]]) {
    const specs = fast.game.Tower.floorOf(floor);
    assert.equal(JSON.stringify(specs), JSON.stringify(stock.game.Tower.floorOf(floor)));
    const shiny = shinyFloors ? count : 0;
    assert.deepEqual(Array.from(specs.team, row => row[3]), [0, 1, 2].map(i => i < shiny ? 15 : undefined));
    // The cached descriptor must have the same fresh arrays as the native one.
    specs.theme[0] = "changed";
    specs.team[0][0] = -1;
    assert.equal(JSON.stringify(fast.game.Tower.floorOf(floor)), JSON.stringify(stock.game.Tower.floorOf(floor)));

    const actual = trace(fast, floor, 1);
    assert.deepEqual(actual, trace(stock, floor, 1), String(floor));
    assert.deepEqual(actual.firstBattle.map(mon => mon.sb), [0, 1, 2].map(i => i < shiny ? 15 : undefined));
    assert.deepEqual(actual.firstBattle.map(mon => mon.shiny), [0, 1, 2].map(i => i < shiny));
    if (current) {
      assert.equal(actual.godBonus, 6 * stock.game.CONFIG.ARCEUS_FORM_STAT);
      assert.deepEqual(actual.firstBattle.map(mon => mon.shinyBonus), [0, 1, 2].map(i => i < shiny ? 0.15 : 0));
    }
    plates += actual.plates;
    actual.dynamic.forEach(move => dynamic.add(move));
  }
  if (current) {
    assert.ok(plates > 0);
    assert.ok(dynamic.has("eruption") || dynamic.has("water-spout"));
    const floor = JSON.stringify(fast.game.Tower.floorOf(201));
    fast.setTime(towerRequest.asOf + 7 * 86400000);
    stock.setTime(towerRequest.asOf + 7 * 86400000);
    assert.notEqual(JSON.stringify(fast.game.Tower.floorOf(201)), floor);
    assert.equal(JSON.stringify(fast.game.Tower.floorOf(201)), JSON.stringify(stock.game.Tower.floorOf(201)));

    const changed = source.replace("FLOORS:[201,211,221]", "FLOORS:[201,211,222]");
    assert.notEqual(changed, source);
    const fallback = loadEngine(changed, towerRequest);
    assert.equal(fallback.game.Tower.floorOf.toString(), stock.game.Tower.floorOf.toString());
    assert.equal(fallback.game.Tower.floorOf(221).team.filter(row => row[3] === 15).length, 2);
  }
  assert.equal(JSON.stringify(fast.game.Game.S), original);
});

test("塔模拟在缺少已验证的战斗结构时保留原始脚本", async () => {
  const { towerSource } = await import("../underground-predictor/tower-fast.mjs");
  assert.equal(towerSource("a.POKEDEX=[]"), "a.POKEDEX=[]");
});

test("对战塔进入标签只检查缓存，评估按钮显式请求重跑", () => {
  const manifest = require("../manifest.json");
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("tower-controller.js") > scripts.indexOf("simulation-client.js"));
  assert.ok(scripts.indexOf("tower-controller.js") < scripts.indexOf("content.js"));
  const content = require("node:fs").readFileSync("content.js", "utf8");
  assert.match(
    content,
    /if \(recommendTab === "tower"\) \{\s+const controller = towerAssessment\(\);\s+void controller.ensure/,
  );
  assert.match(content, /runTeamJob\("tower", options, work\)/);
  assert.match(content, /void controller\.ensure\(readSave\(\), gameBuild\(\), true\);/);
});

test(
  "并行塔完整报告与实时进度一致，包括无满级候选的情况",
  {
    skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js"),
  },
  async () => {
    const { simulateTowerPool } = await import("../underground-predictor/tower-pool.mjs");
    const progress = [];
    const result = await simulateTowerPool({
      bundle: require("node:path").resolve("dev/local/pokecatch-app.js"),
      request: { mode: "tower", asOf: at, save: { mons: [{ uid: "slow", id: 10, level: 40 }] } },
      size: 2,
      onProgress: value => progress.push(value),
    });
    assert.ok(progress.some(p => p.done < p.total && p.result?.n > 0));
    assert.equal(progress.at(-1).total, 120);
    assert.deepEqual(progress.at(-1).result, result);
    assert.equal(result.n, 100);
    assert.equal(result.rank[0].n, 10);
    assert.equal(result.level[0].n, 10);
    assert.equal(
      Object.values(result.distribution).reduce((a, b) => a + b),
      100,
    );
  },
);

test("练满替补后按替代原主力的净收益初筛，地下个体不占升阶名额", async () => {
  const { candidates } = await sim();
  const list = [
    { id: 6, src: "first", level: 100 },
    { id: 6, src: "shiny", level: 70, shiny: true },
    { id: 6, src: "duplicate", level: 85 },
    { id: 9, src: "under", level: 100, under: true },
  ];
  const plan = candidates(list, {
    cap: 100,
    min: 90,
    maxRank: 5,
    score: m => m.level * (m.shiny ? 1.2 : 1) * (1 + (m.rank || 0)),
  });
  assert.deepEqual(
    plan.level.map(m => [m.src, m.gain]),
    [["shiny", 20]],
  );
  assert.deepEqual(
    plan.rank.map(m => m.src),
    ["shiny"],
  );
});

test("零层也能继续测培养收益", { skip: !require("node:fs").existsSync("dev/local/pokecatch-app.js") }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const { prepareTower, runTower } = await sim();
  const engine = loadEngine(require("node:fs").readFileSync("dev/local/pokecatch-app.js", "utf8"), {
    mode: "tower",
    asOf: at,
    save: { mons: [{ id: 6, uid: "low", level: 39 }] },
  });
  const plan = prepareTower(engine);
  assert.equal(runTower(engine, { key: "base", seed: 1 }).floor, 0);
  assert.ok(runTower(engine, { key: "level0", kind: "level", mon: plan.level[0], seed: 1 }).floor > 0);
});

test("拥有的闪光图鉴变化后重新评估，普通图鉴变化不影响结果", () => {
  const { signature } = require("../tower-controller.js");
  const save = towerSave();
  save.mons[0].shiny = true;
  save.dex = { 4: { caught: true } };
  const id = signature(save, "v1", at);
  for (let i = 1; i <= 151; i++) save.dex[i] = { caught: true };
  assert.equal(signature(save, "v1", at), id);
  for (const e of Object.values(save.dex)) e.shiny = true;
  assert.notEqual(signature(save, "v1", at), id);
});

test("取消后即使 Box 同时变化也保持暂停，点重算恢复", async () => {
  const { create } = require("../tower-controller.js");
  const save = towerSave();
  let count = 0;
  const controller = create({
    now: () => at,
    run: async (options, work) => {
      count++;
      if (count === 1) options.cancel();
      else return work();
    },
    request: async () => ({ ok: true, result: { n: 100 } }),
  });
  await controller.ensure(save, "v1", true);
  save.mons[0].level++;
  await controller.ensure(save, "v1");
  assert.equal(count, 1);
  assert.equal(controller.snapshot().status, "cancelled");
  await controller.ensure(save, "v1", true);
  assert.equal(count, 2);
});

test("进度在第十个基础样本完成时立即发布", async () => {
  const { reportNow } = await import("../underground-predictor/tower-pool.mjs");
  assert.equal(reportNow(11, 160, 10, "base", 5), true);
  assert.equal(reportNow(10, 160, 9, "level0", 5), false);
});

test("相同顺序下调入地下也会改变升阶资格和缓存", () => {
  const { signature } = require("../tower-controller.js");
  const save = towerSave();
  const key = signature(save, "v1", at);
  save.mons.push(save.under.slots[0].mons.pop());
  assert.notEqual(signature(save, "v1", at), key);
});

test(
  "v0.6.292 游戏指纹或压缩变量名变化后仍可加速，选队逻辑变动则回退",
  {
    skip: !require("node:fs").existsSync(towerBundle292),
  },
  async () => {
    const { towerSource } = await import("../underground-predictor/tower-fast.mjs");
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const { runTower } = await sim();
    const raw = require("node:fs").readFileSync(towerBundle292, "utf8");
    const start = raw.indexOf("a.POKEDEX=");
    const end = raw.indexOf("a.MegaChapters=function");
    const body = raw.slice(start, end);
    assert.ok(towerSource(body).includes("speedUpSelection"));
    const spaced = body.replace("a.Game={", "a . Game = {").replace("a.Tower=function", "a . Tower = function");
    assert.ok(towerSource(spaced).includes("speedUpSelection"));
    const renamed = body.replace(/\b(Na|Ma)\b/g, name => "renamed" + name)
      .replace(/(\.map\()([\w$]+)=>\2\.uid(?=\),[\w$]+=\(\)=>[\w$]+\(\)\.filter)/, "$1towerMember=>towerMember.uid")
      .replace(/\.MARGIN==null\|\|/g, ".MARGIN == null || ");
    assert.ok(renamed.includes("towerMember=>towerMember.uid"));
    assert.ok(towerSource(renamed).includes("speedUpSelection"));
    const request = { mode: "tower", asOf: at, save: { mons: [{ uid: "ally", id: 6, level: 100 }] } };
    const repacked = loadEngine(raw.slice(0, start) + renamed + raw.slice(end), request);
    const reference = loadEngine(raw, request, { accelerate: false });
    assert.notEqual(repacked.game.Tower.team.toString(), reference.game.Tower.team.toString());
    assert.equal(repacked.game.Game.learnOf.toString(), reference.game.Game.learnOf.toString());
    const task = { key: "base", seed: 2 };
    const actualEvents = [];
    const expectedEvents = [];
    assert.deepEqual(runTower(repacked, task, events => actualEvents.push(JSON.stringify(events))),
      runTower(reference, task, events => expectedEvents.push(JSON.stringify(events))));
    assert.deepEqual(actualEvents, expectedEvents);
    const changed = renamed.replace(/(a\.Tower=function[\s\S]*?\.MARGIN == null \|\| \w+\.level)>=/, "$1>");
    assert.notEqual(changed.length, renamed.length);
    assert.equal(towerSource(changed) === changed, true);
    const rebound = body.replace(/\brunMon:(\w+),team:\w+,left:(\w+),fit:(\w+)/, "runMon:$1,team:$3,left:$2,fit:$3");
    assert.ok(rebound !== body);
    assert.ok(towerSource(rebound) === rebound);
    const changedHp = body.replace(/\.hp==null\?(\w+\(\w+\):Math.min\(\w+\.hp,\w+\(\w+\)\))/, ".hp==null?$1+1");
    assert.ok(changedHp !== body);
    assert.ok(towerSource(changedHp) === changedHp);
    const reboundLevel = body.replace(/\blevelOf:\w+,rankPtsOf:(\w+),/, "levelOf:$1,rankPtsOf:$1,");
    assert.ok(reboundLevel !== body);
    assert.ok(towerSource(reboundLevel) === reboundLevel);
    const duplicate = body.replace("a.Game={", "a.Game={get S(){return p}},a.Game={");
    assert.ok(towerSource(duplicate) === duplicate);
  },
);

test("同种优先最高阶，未满级的异色三阶喷火龙压过满级零阶，五阶不回退低阶", async () => {
  const { candidates, schedule, summarize } = await sim();
  const options = { cap: 100, min: 90, maxRank: 5, score: m => m.level * (1 + (m.rank || 0)) };
  const mons = [
    { src: "low", id: 6, shiny: true, level: 100, rank: 0 },
    { src: "best", id: 6, shiny: true, level: 5, rank: 3 },
  ];
  const plan = candidates(mons, options);
  assert.deepEqual(
    plan.rank.map(m => m.src),
    ["best"],
  );
  assert.deepEqual(
    plan.level.map(m => m.src),
    ["best"],
  );
  assert.equal(plan.rank[0].gain, 100);
  const batch = schedule(plan);
  assert.equal(batch.length, 120);
  const trials = [
    { key: "base", seed: 1, floor: 144 },
    { key: "rank0", seed: 1, floor: 151 },
  ];
  assert.equal(summarize(plan, trials).rank[0].n, 0);
  trials.push({ key: "level0", seed: 1, floor: 149 });
  const paired = summarize(plan, trials);
  assert.equal(paired.level[0].delta, 5);
  assert.equal(paired.rank[0].delta, 2);
  assert.equal(candidates([...mons, { src: "max", id: 6, level: 5, rank: 5 }], options).rank.length, 0);
});

test("未入培养榜的升阶候选单独补同种子满级对照，不会加入基准样本", async () => {
  const { schedule, summarize } = await sim();
  const plan = { level: [], rank: [{ id: 6, src: "best", level: 5, rank: 3 }], counts: { level: 0, rank: 1 } };
  const tasks = schedule(plan);
  const control = tasks.find(t => t.mon?.src === "best" && t.kind === "level");
  assert.ok(control);
  const result = summarize(plan, [
    { key: "base", seed: 1, floor: 144 },
    { key: "rank0", seed: 1, floor: 148 },
    { key: control.key, seed: 1, floor: 150 },
  ]);
  assert.equal(result.rank[0].delta, -2);
  assert.equal(result.max, 144);
});
