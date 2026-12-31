const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const { create } = require("../team-job-center.js");
const components = require("../components.js").create(require("../view-model.js"));
const bundle = "dev/local/pokecatch-app.js";
const previousBundle = path.join(os.homedir(), "Library/Application Support/PokeCatch Egg Lens/Simulator/bundles/app.a81aa0cb63.js");

test("连续进度只刷新一次列表，任务结束立即更新", () => {
  const content = fs.readFileSync("content.js", "utf8");
  const teamJobCenter = create();
  const views = [];
  const context = vm.createContext({ teamJobCenter, screen: "recommend", recommendTab: "legend",
    readSave: () => ({}), renderRecommend: () => views.push("legend"), Date: { now: () => 100 } });
  vm.runInContext(content.slice(content.indexOf("function teamJobText("), content.indexOf("async function runTeamJob(")), context);
  const task = teamJobCenter.start({ tab: "legend", label: "传说", progress: () => ({ done: 1, total: 52 }) });
  context.renderLegendIfOpen();
  context.renderLegendIfOpen();
  assert.equal(views.length, 1);
  teamJobCenter.succeed(task.id);
  context.renderLegendIfOpen();
  assert.equal(views.length, 2);
});

test("五种评估分别显示最近成功任务的耗时，不串用其他标签或取消任务", () => {
  for (const tab of ["candy", "bloc", "under", "league", "legend"]) {
    let now = 500;
    const center = create({ now: () => now });
    const panel = () => components.recommendPanel({ tab, jobs: center.snapshot().jobs });
    const other = center.start({ tab: "tower", label: "对战塔" });
    now += 9900;
    center.succeed(other.id);
    center.markSeen(other.id);
    const job = center.start({ tab, label: "当前队伍", scope: "<目标>" });
    now += 1278;
    assert.doesNotMatch(panel(), /耗时/);
    center.succeed(job.id);
    center.markSeen(job.id);
    assert.match(panel(), /当前队伍 · &lt;目标&gt; · 耗时 1.28 秒/);
    assert.doesNotMatch(panel(), /9.90 秒/);
    center.cancel(center.start({ tab, label: "取消" }).id);
    assert.doesNotMatch(panel(), /耗时/);
  }
});

for (const [label, client, registry] of [["当前客户端", bundle, "rl"], ["v0.6.26", previousBundle, "yl"]]) {
  test(`${label} 优化前后，四天王、传说、Mega 与地下逐局成绩一致`, {
    skip: !fs.existsSync(client),
  }, async () => {
    const { loadEngine } = await import("../underground-predictor/engine.mjs");
    const { simulateLeagueBatch } = await import("../underground-predictor/league-sim.mjs");
    const { simulateLegendBatch } = await import("../underground-predictor/legend-sim.mjs");
    const source = fs.readFileSync(client, "utf8");
    const current = client === bundle && source.includes("ARCEUS_ALL_STAT:");
    const registryName = new RegExp("(?<![$\\p{ID_Continue}])" + registry + "(?![$\\p{ID_Continue}])", "gu");
    const clock = source.search(/[\w$]+\.TabLock=function/);
    const repacked = (source.slice(0, clock).replaceAll(registryName, "repackedAccessors") + source.slice(clock))
      .replace(/([\w$]+)\.TabLock=function/, "/* a.TabLock=function */ $1 . TabLock = function ")
      .replace(/([\w$]+)\.POKEDEX=/, "/* repack example: a.POKEDEX= */ $1 . POKEDEX = ")
      .replace(/([\w$]+)\.Events=function/, "/* a.Events=function */ $1 . Events = function ")
      .replace(/([\w$]+)\.MegaChapters=function/, "/* a.MegaChapters=function */ $1 . MegaChapters = function ");
    const team = [445, 448, 373, 376, 149, 94].map(id => ({ uid: "ally" + id, id, level: 100, rank: 5 }));
    const plateTeam = [493, 157, 321].map(id => ({ uid: "special" + id, id, level: 100, rank: 5 }));
    const plates = [49301, 49302, 49313].map(id => ({ uid: "plate" + id, id, level: 100, rank: 5 }));
    const order = team.map(member => member.uid);
    const save = { v: 2, trainer: { id: "test", tag: "1234", since: 1700000000000 },
      mons: [...Array.from({ length: 80 }, (_, index) => ({
        uid: "reserve" + index, id: index + 1, level: 75,
      })), ...(current ? [...plateTeam, ...plates] : []), ...team], team: order, eventTeams: {},
      ...(current ? { pension: { mons: [{ mon: { id: 49316, uid: "held-plate", level: 70, rank: 5 } }], eggs: [] } } : {}),
      adv: {
        layout: 6, chapter: 13, unlocked: 14, badges: ["Maître", "Forêt"], nodes: [], node: 0, loops: [],
      } };
    const teams = [{ team, order }];
    const legendTeams = client === bundle ? [...teams, { team: team.slice(0, 2), order: order.slice(0, 2) }] : teams;
    if (current) legendTeams.push({ team: plateTeam, order: plateTeam.map(mon => mon.uid) });
    for (const mode of ["league", "legend", "under"]) {
      const request = { mode, save, asOf: Date.parse("2026-12-16T12:00:00+08:00"), seeds: 2,
        regions: [{ region: "kanto", tier: 1, teams }],
        zones: [{ zone: 250, tier: 1, teams: legendTeams }, { zone: 71501, tier: 7, teams: legendTeams }] };
      const run = async engine => {
        if (mode === "league") return simulateLeagueBatch(engine, request);
        if (mode === "legend") {
          const { Adventure, Game } = engine.game;
          const step = Adventure.step;
          const firstRage = {};
          Adventure.step = () => {
            const zone = Game.S.adv.zone?.id;
            const count = Game.S.adv.battle?.brought ?? Game.S.road?.length;
            const events = step();
            const rage = events.find(event => event.type === "rage" && event.rage > 0);
            if (rage) firstRage[zone + ":" + count] ??= rage.rage;
            return events;
          };
          const chroma = { ...request, zones: [{ ...request.zones[0], tier: 6 }] };
          try {
            const results = [await simulateLegendBatch(engine, request), await simulateLegendBatch(engine, chroma)];
            if (client === bundle) {
              for (const zone of [250, 71501]) {
                assert.equal(firstRage[zone + ":6"], 1);
                assert.equal(firstRage[zone + ":2"], 3);
              }
            }
            return { results, firstRage };
          } finally {
            Adventure.step = step;
          }
        }
        const party = engine.game.Game.S.mons.slice(-3);
        const theme = engine.game.Underground.themeOf("volcanic");
        const mixed = [engine.game.Game.S.mons[0], ...party.slice(1)];
        const results = [await engine.simulate(party, theme, 1, 1, true), await engine.simulate(party, theme, 100, 2, true),
          await engine.simulate(mixed, engine.game.Underground.themeOf("dark"), 25, 3, true)];
        if (current) {
          const party = plateTeam.map(mon => engine.game.Game.getMon(mon.uid));
          results.push(await engine.simulate(party, theme, 1, 4, true));
        }
        return results;
      };
      async function runWithTrace(engine) {
        const { Adventure, Game, CONFIG } = engine.game;
        const step = Adventure.step;
        const digest = createHash("sha256");
        let steps = 0;
        let plates = 0;
        assert.equal(Game.godForms(), 5);
        assert.equal(Game.godStat(Game.getMon("special493")), 5 * CONFIG.ARCEUS_FORM_STAT);
        Adventure.step = () => {
          const events = step();
          digest.update(JSON.stringify(events));
          steps++;
          plates += events.filter(event => event.type === "plate").length;
          return events;
        };
        try {
          const result = await run(engine);
          assert.ok(steps > 0, mode);
          return { result, steps, plates, trace: digest.digest("hex") };
        } finally {
          Adventure.step = step;
        }
      }
      const before = JSON.stringify(request);
      const state = engine => JSON.stringify(engine.game.Game.S, (key, value) => key === "tag" ? undefined : value);
      for (const [variant, build] of [["官方脚本", source], ["重打包", repacked]]) {
        const fast = loadEngine(build, request);
        const stock = loadEngine(build, request, { accelerate: false });
        const label = mode + " " + variant;
        assert.equal(fast.hash, stock.hash, label);
        const compare = current ? runWithTrace : run;
        const expected = JSON.stringify(await compare(stock));
        assert.equal(JSON.stringify(await compare(fast)), expected, label);
        assert.equal(JSON.stringify(request), before, label);
        assert.equal(state(fast), state(stock), label);
        assert.notEqual(fast.game.Game.movePower.toString(), stock.game.Game.movePower.toString(), label);
      }
    }
  });
}

test("活动同一条件只重用成功的推荐，条件变化、失败和强制刷新不会复用", async () => {
  let calls = 0;
  const controller = require("../recommend-controller.js").create({
    signature: context => context.day,
    compute: () => {
      if (++calls === 2) throw new Error("failed");
      return { calls };
    },
  });
  controller.updateContext({ day: 1 });
  const refresh = () => controller.refresh({ reuse: true });
  assert.equal((await refresh()).result.calls, 1);
  assert.equal((await refresh()).cached, true);
  assert.equal(calls, 1);
  controller.updateContext({ day: 2 });
  assert.equal((await refresh()).status, "error");
  assert.equal((await refresh()).result.calls, 3);
  assert.equal((await controller.refresh()).result.calls, 4);
});

test("地下满级不再重复计算等级上限，未满级仍按客户端规则获得经验", {
  skip: !fs.existsSync(bundle),
}, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = fs.readFileSync(bundle, "utf8");
  const request = { asOf: Date.parse("2026-12-16T12:00:00+08:00"), save: { v: 2, mons: [] } };
  const { Game, STORY } = loadEngine(source, request).game;
  const stock = loadEngine(source, request, { accelerate: false }).game.Game;
  const cap = STORY.levelCap;
  let calls = 0;
  STORY.levelCap = function (...args) { calls++; return cap.apply(this, args); };
  for (const level of [100, 5]) {
    const mon = { id: 25, uid: "test", level, xp: 0 };
    const other = { ...mon };
    assert.equal(Game.capped(mon), stock.capped(other));
    assert.deepEqual({ ...Game.gainXp(mon, 1) }, { ...stock.gainXp(other, 1) });
    assert.deepEqual(mon, other);
    if (level === 100) assert.equal(calls, 0);
    else assert.ok(calls > 0);
  }
});

test("传说任务只报告完整复用，可直接读取进度而不重新生成全部队伍视图", async () => {
  const controller = require("../legend-controller.js").create({
    signature: () => "same",
    targets: () => [{ zone: 250, nextTier: 1, boss: 250 }],
    computeZone: async (save, zone, tier, settings, publish) => {
      publish({ done: 1 });
      assert.equal(controller.readProgress().done, 1);
      return { teams: [] };
    },
    computeScan: async (save, settings, publish, { markCached }) => {
      markCached();
      return {};
    },
  });
  controller.updateSave({});
  assert.equal((await controller.recommend(250, 1)).status, "ready");
  assert.equal((await controller.recommend(250, 1)).cached, true);
  assert.equal((await controller.scan()).cached, true);
  assert.equal(controller.readProgress(), null);
});

test("已复用报告与新计算分开展示，快速操作保留毫秒精度", () => {
  let now = 10;
  const center = create({ now: () => now });
  const job = center.start({ tab: "candy", label: "计算推荐" });
  now += 4;
  center.succeed(job.id, { cached: true });
  const html = components.recommendPanel({ tab: "candy", jobs: center.snapshot().jobs });
  assert.match(html, /已复用结果 · 耗时 4 毫秒/);
});
