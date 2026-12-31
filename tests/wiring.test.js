const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { gzipSync } = require("node:zlib");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "styles.js"), "utf8");

test("版本：manifest 与 README 一致且遵循 x.y.z", () => {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/, "manifest.version 必须是 x.y.z");
  assert.ok(
    readme.includes(`\`${manifest.version}\``),
    `README 应写明当前版本 ${manifest.version}`,
  );
  assert.match(readme, /后台任务中心/);
  assert.match(readme, /刷新或关闭游戏页面会结束运行中的任务/);
});

test("蛋镜根据页面构建预测缺少培育屋辅助标记的存档", () => {
  const { makeEngine, makeSave, NOW } = require("./fixtures.js");
  const engine = makeEngine();
  const save = makeSave();
  let build;
  const functions = vm.createContext({ gameBuild: () => build });
  vm.runInContext(content.slice(content.indexOf("  function eggClientOptions("), content.indexOf("  function renderEggs(")), functions);

  for (const [pageBuild, hatchMinutes] of [[null, 240], ["279cf4dacc", 270], ["95b6422fe0", 270]]) {
    build = pageBuild;
    const options = functions.eggClientOptions();
    const { layAt, hatchAt } = engine.analyze(save, NOW, { ...options, lookahead: 1 }).timeline[0];
    assert.equal((hatchAt - layAt) / 60000, hatchMinutes, pageBuild ?? "未识别构建");
  }
});

test("活动推荐只按满级候选判断过期，当前队评估会跟踪实际成员", () => {
  const data = require("../battle-data.js");
  const recommender = require("../recommend.js").create({ data, battle: require("../battle-model.js").create(data) });
  const signature = require("../save-signature.js").create({ data });
  let build = "build-one";
  const functions = vm.createContext({ recommender, saveSignatureOf: () => signature, gameBuild: () => build });
  vm.runInContext(content.slice(content.indexOf("  function recommendSignature("), content.indexOf("  function recommendModel(")), functions);
  const save = {
    mons: [{ uid: "maxed", id: 25, level: 100 }, { uid: "training", id: 6, level: 98 }],
    eventTeams: { bloc: ["training"] },
  };
  const before = { save };
  const recommendation = functions.recommendSignature(before);
  const original = functions.currentRecommendSignature(before);
  save.eventTeams.candy = ["maxed"];
  save.eventTeams.bloc = ["maxed", "training"];
  assert.equal(functions.recommendSignature(before), recommendation);
  assert.notEqual(functions.currentRecommendSignature(before), original);
  const current = functions.currentRecommendSignature(before);
  save.mons[1].level = 99;
  assert.equal(functions.recommendSignature(before), recommendation);
  assert.notEqual(functions.currentRecommendSignature(before), current);
  save.mons[1].level = 100;
  assert.notEqual(functions.recommendSignature(before), recommendation);
  const maxed = functions.recommendSignature(before);
  build = "build-two";
  assert.notEqual(functions.recommendSignature(before), maxed);
});

test("wiring：助手拖柄接入位置模型且保留按钮点击", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("positioner.js") >= 0);
  assert.ok(scripts.indexOf("positioner.js") < scripts.indexOf("content.js"));
  assert.match(content, /PokecatchEggPositioner\.create/);
  assert.match(content, /try \{\s*handle\.setPointerCapture/);
  assert.match(content, /lostpointercapture/);
  assert.match(content, /window\.addEventListener\("pointermove"/);
  assert.match(content, /window\.addEventListener\("pointerup"/);
  assert.match(content, /hasPointerCapture/);
  assert.match(content, /suppressLaunchClick/);
  assert.match(content, /actionButton && actionButton !== handle/);
  assert.match(styles, /\.bar\{[^}]*cursor:grab/);
  assert.match(styles, /\[data-dragging="true"\][^}]*cursor:grabbing/);
});

test("wiring：面板调整大小独立接线，不与标题栏拖动冲突", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("panel-resizer.js") > scripts.indexOf("positioner.js"));
  assert.ok(scripts.indexOf("panel-resizer.js") < scripts.indexOf("content.js"));
  assert.match(content, /PokecatchEggPanelResizer\.create/);
  assert.match(content, /class="panel-resize"/);
  assert.match(content, /aria-label="调整面板大小"/);
  assert.match(content, /tabindex="0"/);
  assert.match(content, /setupPanelResizing/);
  assert.match(content, /resizer\.cancelResize/);
  assert.match(content, /resizer\.keyboardResize/);
  assert.match(content, /if \(panelResize\) return/);
  assert.match(styles, /\.panel-resize/);
  assert.match(styles, /nwse-resize/);
});

test("wiring：hunt.js 在 content.js 之前加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const huntIndex = scripts.indexOf("hunt.js");
  const contentIndex = scripts.indexOf("content.js");
  assert.ok(huntIndex >= 0, "manifest 应包含 hunt.js");
  assert.ok(contentIndex > huntIndex, "hunt.js 应在 content.js 之前");
});

test("wiring：循环面板接入模型、地图定位和原生循环开关", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("loop-chapters.js") >= 0);
  assert.ok(scripts.indexOf("loop-chapters.js") < scripts.indexOf("content.js"));
  assert.match(content, /PokecatchLoopChapters\.create/);
  assert.match(content, /case "show-loop": showScreen\("loop"\)/);
  assert.match(content, /class="loop-view"/);
  assert.match(content, /data-loop-jump/);
  assert.match(content, /async function applyLoops/);
  assert.match(content, /openLeagueOnMap/);
  assert.match(content, /\.pg-loop/);
  assert.match(content, /aria-checked/);
  assert.match(content, /class="loop-copy"/);
  assert.match(content, /copyCurrentLoops/);
  assert.match(content, /loopModel\.copyText/);
  assert.match(content, /navigator\.clipboard/);
  assert.match(content, /execCommand\("copy"\)/);
  assert.match(content, /function renderLoop/);
  assert.match(content, /loopInput/);
  assert.match(styles, /\.loop-view/);
  assert.match(styles, /\.loop-row/);
  assert.match(styles, /\.loop-copy/);
});

test("wiring：节点历史在巡猎模型后加载并接入所有有效出口", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("hunt-node-history.js") > scripts.indexOf("hunt.js"));
  assert.ok(scripts.indexOf("hunt-node-history.js") < scripts.indexOf("content.js"));
  assert.match(content, /PokecatchHuntNodeHistory\.create/);
  assert.match(content, /nodeHistory\.merge/);
  assert.match(content, /nodeHistory\.reset/);
  const earlyReturn = content.indexOf("if (info.battleShiny)");
  const merge = content.indexOf("nodeHistory.merge");
  assert.ok(earlyReturn < 0 || earlyReturn > merge, "闪战不得提前跳过节点合并");
});

test("wiring：content.js 有巡猎入口与渲染分支", () => {
  assert.match(content, /PokecatchHunt\.create/);
  assert.match(content, /show-hunt/);
  assert.match(content, /renderHunt/);
  assert.match(content, /\.hunt-view/);
  assert.match(content, /screen === "hunt"/);
  assert.match(content, /MutationObserver/);
  assert.match(content, /HUNT_REFRESH_MS/);
});

test("wiring：重开本章复用章节重开流程", () => {
  const scripts = manifest.content_scripts[0].js;
  const restartIndex = scripts.indexOf("chapter-restart.js");
  assert.ok(restartIndex >= 0, "manifest 应包含 chapter-restart.js");
  assert.ok(restartIndex < scripts.indexOf("content.js"), "chapter-restart.js 应在 content.js 之前");
  assert.match(content, /PokecatchChapterRestart/);
  assert.match(content, /performChapterRestart/);
  assert.match(content, /restartCurrentChapter/);
  assert.match(content, /case "restart-chapter":/);
  assert.match(content, /data-act="restart-chapter"/);
  assert.match(content, /重开本章/);
  assert.match(content, /\.mp-restart\[data-restart=/);
  assert.match(content, /class="assistant-choice" data-act="restart-chapter"/);
  assert.match(content, /class="bar-bg" data-act="toggle-bg"/);
  assert.match(styles, /\.bar-bg/);
  assert.doesNotMatch(content, /assistant-switch/);
  assert.doesNotMatch(content, /id="assistant-bg-status"/);
});

test("wiring：巡猎 static 节点显示任务中文形态名", () => {
  assert.match(content, /type === "static"/);
  assert.match(content, /questEntryOf\(node\.once\)/);
  assert.match(content, /本关定点 · 已生成/);
});

test("wiring：styles.js 有巡猎样式且无动画", () => {
  assert.match(styles, /\.hunt-view/);
  assert.match(styles, /\.hunt-next/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});

test("wiring：styles.js 有巡猎目标与节点网格样式", () => {
  assert.match(styles, /\.hunt-target-bar/);
  assert.match(styles, /\.hunt-node-grid/);
  assert.match(styles, /\.hunt-node-row\{[^}]*grid-template-columns:repeat\(3,/);
  assert.match(styles, /\.hunt-node-art/);
  assert.match(styles, /\.hunt-node-cell\[aria-expanded="true"\]/);
  assert.match(styles, /\.hunt-node-detail/);
  assert.match(styles, /\.hunt-rate-opt\[data-active="true"\]/);
  assert.match(styles, /\.hunt-next-advice/);
  assert.match(styles, /\.hunt-next-rec/);
  assert.match(content, /huntExpandedKey/);
  assert.match(content, /nextShinyAdvice/);
  assert.match(content, /\.hunt-node-cell/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});

test("wiring：巡猎底色表达收集状态，闪光边框与进度轮廓可叠加", () => {
  for (const status of ["unseen", "seen", "caught"]) {
    const selector = new RegExp(`\\.hunt-nodes \\[data-status="${status}"\\]\\{([^}]*)\\}`);
    const rule = styles.match(selector);
    assert.ok(rule, `缺少 ${status} 状态底色`);
    assert.match(rule[1], /--hunt-node-fill:/);
    assert.doesNotMatch(rule[1], /border/);
  }
  const shiny = styles.match(/\.hunt-nodes \[data-shiny="true"\]\{([^}]*)\}/);
  assert.ok(shiny);
  assert.match(shiny[1], /border-color:/);
  assert.doesNotMatch(shiny[1], /background|--hunt-node-fill/);
  assert.match(styles, /\.hunt-node-cell\[data-past="true"\]\{[^}]*background:/);
  assert.match(styles, /\.hunt-node-cell\[data-current="true"\][^{]*\{[^}]*outline:/);
  assert.match(styles, /\.hunt-node-cell\[data-next="true"\][^{]*\{[^}]*outline:/);
  assert.doesNotMatch(styles, /\.hunt-node-cell\[data-current="true"\][^{]*\{[^}]*border-(?:top|right|bottom|left|)-?color/);
  assert.doesNotMatch(styles, /\.hunt-node-cell\[data-next="true"\][^{]*\{[^}]*border-(?:top|right|bottom|left|)-?color/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});

test("wiring：habitat 数据在 hunt.js 之前加载", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-habitat-data.js") >= 0);
  assert.ok(scripts.indexOf("dex-habitat-data.js") < scripts.indexOf("hunt.js"));
});

test("wiring：roam-pacing.js 在 roam.js 与 content.js 之间加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const roamIndex = scripts.indexOf("roam.js");
  const pacingIndex = scripts.indexOf("roam-pacing.js");
  const contentIndex = scripts.indexOf("content.js");
  assert.ok(pacingIndex > roamIndex && pacingIndex < contentIndex);
});

test("wiring：content.js 接入节奏决策、收工与继续本关", () => {
  assert.match(content, /PokecatchRoamPacing/);
  assert.match(content, /pacing\.load/);
  assert.match(content, /pacing\.beginSession/);
  assert.match(content, /pacing\.decide/);
  assert.match(content, /pacing\.sessionStopAt/);
  assert.match(content, /remainingWildNodes/);
  assert.match(content, /restUntil/);
  assert.match(content, /roamBot\.linger/);
  assert.match(content, /roam\.awayTarget/);
});

test("wiring：content.js 有休息与继续本关的状态文案", () => {
  assert.match(content, /case "resting"/);
  assert.match(content, /case "lingering"/);
  assert.match(content, /长休息中/);
  assert.match(content, /再打.*场后重开/);
  assert.match(content, /kind: "resting"/);
});

test("wiring：styles.js 有休息状态样式且无动画", () => {
  assert.match(styles, /\.roam-status\[data-kind="resting"\]/);
  assert.match(styles, /\.roam-check/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
});

test("wiring：content.js 接入保护强度、周期估算与捕捉预估", () => {
  assert.match(content, /targetRate/);
  assert.match(content, /cycleEstimate/);
  assert.match(content, /recentRate/);
  assert.match(content, /cycleSamples/);
  assert.match(content, /pacingInfo/);
  assert.match(content, /data-roam-actual/);
});

test("wiring：styles.js 有保护滑条与预估样式", () => {
  assert.match(styles, /\.roam-protect-input/);
  assert.match(styles, /\.roam-protect-hint\.warn/);
  assert.match(styles, /\.roam-rate/);
});

test("wiring：content.js 有保护滑条同步与运行中调整", () => {
  assert.match(content, /data-roam-protect/);
  assert.match(content, /syncRoamProtectionFromPanel/);
  assert.match(content, /parseProtection/);
  assert.match(content, /liveStopAt/);
  assert.match(content, /checkRoamLimits/);
  assert.match(content, /sampleCleanCycle/);
  assert.match(content, /renderRoam\(readSave\(\), true\)/);
});

test("wiring：content.js 接入 habitat、目标搜索与 pace", () => {
  assert.match(content, /PokecatchHabitatData/);
  assert.match(content, /hunt-target-query/);
  assert.match(content, /data-hunt-target/);
  assert.match(content, /HUNT_PACE_KEY/);
  assert.match(content, /paceTick/);
  assert.match(content, /huntTargetId/);
});

test("wiring：content.js 有巡猎空节点与天气未知提示", () => {
  assert.match(content, /等待游戏生成节点/);
  assert.match(content, /当前无法定位节点/);
  assert.match(content, /天气未知，按无天气估算/);
  assert.match(content, /基础形态确定（天气未知时按无天气估算）/);
});

test("wiring：content.js 接入 wild-model 与游戏条件", () => {
  assert.match(content, /PokecatchWildModel/);
  assert.match(content, /PokecatchWildData/);
  assert.match(content, /readGameConditions/);
  assert.match(content, /lastGameConditionsChapter/);
  assert.match(content, /pickConditions\(\{/);
  assert.match(content, /\[data-cond\]/);
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-wild-data.js") >= 0);
  assert.ok(scripts.indexOf("dex-wild-data.js") < scripts.indexOf("hunt.js"));
  assert.ok(scripts.indexOf("wild-model.js") >= 0);
  assert.ok(scripts.indexOf("wild-model.js") < scripts.indexOf("hunt.js"));
});

test("wiring：道馆节点不再误停", () => {
  assert.doesNotMatch(content, /需要手动开始道馆战/);
  assert.doesNotMatch(content, /adv\.nodes\[adv\.node\]\?\.type === "gym"/);
});

test("wiring：quest-data.js 和 quest.js 在 content.js 之前", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("quest-data.js") >= 0);
  assert.ok(scripts.indexOf("quest.js") > scripts.indexOf("quest-data.js"));
  assert.ok(scripts.indexOf("content.js") > scripts.indexOf("quest.js"));
});

test("wiring：content.js 有任务入口、渲染、天气读取和交互", () => {
  assert.match(content, /PokecatchQuest\.create/);
  assert.match(content, /show-quest/);
  assert.match(content, /renderQuest/);
  assert.match(content, /readSceneWeather/);
  assert.match(content, /\.quest-view/);
  assert.match(content, /screen === "quest"/);
  assert.match(content, /data-quest-filter/);
  assert.match(content, /data-quest-toggle/);
  assert.match(content, /data-quest-dex/);
  assert.match(content, /openDexFor/);
});

test("wiring：content 接入形态与路径模块，图鉴默认为行动视图", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-forms.js") >= 0);
  assert.ok(scripts.indexOf("dex-forms.js") < scripts.indexOf("dex-paths.js"));
  assert.ok(scripts.indexOf("dex-paths.js") < scripts.indexOf("dex-checklist.js"));
  assert.match(content, /PokecatchDexForms/);
  assert.match(content, /PokecatchDexPaths/);
  assert.match(content, /dexView = "action"/);
  assert.match(content, /readSceneWeather\(save\)/);
});

test("wiring：图鉴行动视图接线徽章、等条件筛选、路线重置与形态展开", () => {
  assert.match(content, /actionCounts\.direct/);
  assert.match(content, /actionCounts\.chain/);
  assert.match(content, /可做 \$\{/);
  assert.match(content, /dexStatus === "waiting"/);
  assert.match(content, /dexFormsOnly = target\.checked/);
  assert.match(content, /!dexFormsOnly \|\| item\.dataset\.forms === "1"/);
  assert.match(content, /status === "conditional" \|\| status === "blocked"/);
  assert.match(content, /item\.dataset\.forms/);
  assert.match(content, /if \(dexView === "route"\) dexStatus = "all";/);
  assert.match(content, /data-dex-form-ways/);
  assert.match(content, /form:\$\{/);
  assert.match(content, /const liveWeather = readSceneWeather\(save\);/);
  assert.match(content, /const weatherQuery = dexWeatherQuery\(save, now\.getTime\(\), liveWeather\);/);
  assert.match(content, /dexModel\.build\(save, now\.getTime\(\), region\.value \|\| undefined, \{ weather: liveWeather, weatherQuery \}\)/);
  assert.match(content, /self\.PokecatchDexWeather\.create/);
  assert.match(styles, /\.dex-form-ways\{[^}]*flex-basis:100%/);
  assert.match(styles, /\.dex-step-notes/);
});

test("wiring：图鉴有全地图选项与按路线视图", () => {
  assert.match(content, /<option value="all">全地图<\/option>/);
  assert.match(content, /data-dex-view/);
  assert.match(content, /dexView/);
  assert.match(styles, /\.dex-route-row/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
});

test("wiring：content.js 不自行生成 quest-view 容器", () => {
  assert.doesNotMatch(content, /class="quest-view"/);
});

test("wiring：styles.js 有任务样式且无动画", () => {
  assert.match(styles, /\.quest-view/);
  assert.match(styles, /\.quest-card/);
  assert.match(styles, /\.quest-progress/);
  assert.match(styles, /\.quest-badge/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});

test("wiring：面板显示扩展版本号", () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.match(content, /chrome\.runtime\.getManifest\(\)\.version/);
  assert.match(content, /class="version"/);
  assert.match(styles, /\.version\{/);
});

test("wiring：dex-weather.js 在 wild-model 之后、content 之前", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("dex-weather.js") > scripts.indexOf("wild-model.js"));
  assert.ok(scripts.indexOf("dex-weather.js") < scripts.indexOf("content.js"));
});

test("wiring：地图跳转后不自动收起面板", () => {
  const start = content.indexOf("async function openChapterOnMap");
  const end = content.indexOf("function startRoam", start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(content.slice(start, end), /showScreen\(null\)/);
});

test("wiring：save-wire.js 在 engine 和 dex-planner 之前加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const wire = scripts.indexOf("save-wire.js");
  assert.ok(wire >= 0, "manifest 应包含 save-wire.js");
  assert.ok(wire < scripts.indexOf("engine.js"));
  assert.ok(wire < scripts.indexOf("dex-planner.js"));
});

test("wiring：legend-model.js 在 battle-model.js 与 content.js 之间加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const legend = scripts.indexOf("legend-model.js");
  assert.ok(legend >= 0, "manifest 应包含 legend-model.js");
  assert.ok(scripts.indexOf("battle-model.js") < legend);
  assert.ok(legend < scripts.indexOf("content.js"));
});

test("wiring：联盟模型紧随传说模型加载，先于 content.js 初始化", () => {
  const scripts = manifest.content_scripts[0].js;
  const league = scripts.indexOf("league-model.js");
  assert.ok(league >= 0, "manifest 应包含 league-model.js");
  assert.equal(league, scripts.indexOf("legend-model.js") + 1);
  assert.ok(scripts.indexOf("team-rules.js") < league);
  assert.ok(scripts.indexOf("save-signature.js") < league);
  assert.ok(league < scripts.indexOf("content.js"));
});

test("wiring：四天王面板接收填队操作并识别联盟登记队伍", () => {
  assert.match(content, /leaguePanelOpen/);
  assert.match(content, /data-league-fill/);
  assert.match(content, /kind\.startsWith\("league:"\)/);
});

test("wiring：队伍面板按顺序渲染六个标签并选中四天王", () => {
  const components = require("../components.js").create({
    formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "",
  });
  const html = components.recommendPanel({ tab: "league" });
  const tabs = Array.from(html.matchAll(/data-rec-tab="([^"]+)"/g), match => match[1]);
  assert.deepEqual(tabs, ["candy", "bloc", "under", "legend", "league", "tower"]);
  assert.match(html, /data-rec-tab="league"[^>]*aria-pressed="true"/);
});

test("wiring：传说扫描走独立控制器与 native run id", () => {
  const scripts = manifest.content_scripts[0].js;
  const controller = scripts.indexOf("legend-controller.js");
  assert.ok(controller > scripts.indexOf("legend-model.js"));
  assert.ok(controller < scripts.indexOf("content.js"));
  assert.ok(manifest.permissions.includes("storage"));
  assert.match(content, /else if \(recommendTab === "legend"\)/);
  assert.match(content, /PokecatchLegendController\.create\(/);
  assert.match(content, /chrome\.storage\?\.local/);
  assert.match(content, /PokecatchSimulationClient\?\.create/);
  assert.match(content, /simulationClientOf\(\)\?\.handleMessage/);
  const start = content.indexOf("async function refreshLegend(");
  const end = content.indexOf("\n  }", start);
  const refresh = content.slice(start, end);
  assert.match(refresh, /legendController\.scan\(\)/);
  assert.doesNotMatch(refresh, /refreshRecommend|refreshCurrent|predictUnderground|openGameTab|openRaid/);
  assert.match(content, /if \(legendPanelOpen\(\)\) void refreshLegend\(\)/);
  const tick = content.slice(content.indexOf("function tick()"), content.indexOf('if (document.readyState === "loading")'));
  const tabClick = content.slice(content.indexOf('const recTab = target.closest("[data-rec-tab]")'), content.indexOf("const underCompare"));
  for (const code of [tick, tabClick]) assert.doesNotMatch(code, /refreshLegend|legendController\.scan\(/);
});

test("wiring：队伍标签各自恢复滚动位置与详情状态", () => {
  const save = { trainer: { id: "keep" } };
  const order = [];
  let html = "legend:idle";
  let details = { dataset: { recDisclosure: "legend" }, open: true };
  const slot = {
    get innerHTML() { return html; },
    set innerHTML(value) {
      html = value;
      details = { dataset: { recDisclosure: html.split(":")[0] }, open: false };
      this.scrollTop = 0;
    },
    scrollTop: 25,
    querySelector: () => ({ dataset: { recTab: slot.innerHTML.split(":")[0] } }),
    querySelectorAll: () => [details],
  };
  const context = vm.createContext({
    recommendTab: "legend", lastRecommendHtml: "", legendTiers: {}, recommendPositions: new Map(), dexRegions: {},
    teamJobCenter: require("../team-job-center.js").create(),
    shadow: { querySelector: () => slot },
    legendController: {
      updateSave(value) { assert.equal(value, save); order.push("save"); return this.snapshot(); },
      snapshot: () => { order.push("snapshot"); return { status: "ready", targets: [], results: {} }; },
    },
    recommendModel: () => ({ tab: "candy", status: "idle" }),
    components: { recommendPanel: model => `${model.tab}:${model.status}` },
    stopRecommendSpinner() {}, updateTeamActivity() {},
  });
  const start = content.indexOf("function renderRecommend(save,");
  const end = content.indexOf("function openGameTab(", start);
  vm.runInContext(content.slice(start, end), context);
  context.renderRecommend(save);
  assert.deepEqual(order, ["save", "snapshot"]);
  assert.equal(slot.innerHTML, "legend:ready");
  assert.equal(slot.scrollTop, 25);
  assert.equal(details.open, true);

  context.recommendTab = "candy";
  context.renderRecommend(save);
  assert.equal(slot.innerHTML, "candy:idle");
  details.open = true;
  slot.scrollTop = 42;
  context.recommendTab = "legend";
  context.renderRecommend(save);
  assert.equal(slot.innerHTML, "legend:ready");
  assert.equal(details.open, true);
  assert.equal(slot.scrollTop, 25);
  context.recommendTab = "candy";
  context.renderRecommend(save);
  assert.equal(details.open, true);
  assert.equal(slot.scrollTop, 42);
});

test("wiring：图鉴直达巡猎设置基础形态，返回图鉴保留位置和上游任务", () => {
  const view = { scrollTop: 84, querySelector: () => null };
  const context = vm.createContext({
    screen: "dex", questReturn: { questId: "missing" }, huntReturn: null, pokemonData: { 1: {} },
    shadow: { querySelector: () => view }, CSS: { escape: value => value },
    setHuntTarget(id) { context.id = id; },
    showScreen(next) { context.screen = next; view.scrollTop = 0; context.questReturn = null; },
  });
  vm.runInContext(content.slice(content.indexOf("function openDexFor("), content.indexOf("// ---- 游走挂机")), context);
  context.openHuntFromDex({ dataset: { dexHunt: "1" }, closest: () => ({ dataset: { dexAction: "species:3" } }) });
  assert.equal(context.id, 1);
  assert.equal(context.screen, "hunt");
  context.backFromAssistant();
  assert.equal(context.screen, "dex");
  assert.equal(view.scrollTop, 84);
  assert.equal(context.questReturn.questId, "missing");
});

test("wiring：首页直达六个玩法，未读任务优先定位，其他情况只打开对应页面", () => {
  const calls = [];
  const context = vm.createContext({
    teamJobCenter: { forTab: tab => tab === "league" ? { id: "result", seen: false } : null },
    focusTeamJob(id) { calls.push(id); }, showScreen(screen) { calls.push([screen, context.recommendTab]); },
    recommendTab: "candy",
  });
  const start = content.indexOf("function openTeamShortcut(");
  assert.ok(start > 0);
  vm.runInContext(content.slice(start, content.indexOf("\n  function ", start + 1)), context);
  for (const tab of ["candy", "bloc", "under", "legend", "league", "tower"]) {
    context.openTeamShortcut(tab);
    assert.deepEqual(calls.pop(), tab === "league" ? "result" : ["recommend", tab]);
  }
  assert.match(content, /data-team-shortcut=/);
});

test("wiring：从任务查看缺少的宝可梦后回到原任务与视口位置", () => {
  const screens = [];
  let focus = null;
  const link = { dataset: { questDex: "25" }, closest: () => original };
  const oldView = { scrollTop: 75, getBoundingClientRect: () => ({ top: 10 }) };
  const original = { dataset: { id: "second-quest" }, closest: () => oldView, getBoundingClientRect: () => ({ top: 54 }) };
  const shortcut = { closest: () => null, focus: () => { focus = "second-quest"; } };
  const card = { hidden: true, dataset: { status: "done" }, closest: () => null,
    getBoundingClientRect: () => ({ top: 170 }), querySelector: () => shortcut };
  const newView = { scrollTop: 0, getBoundingClientRect: () => ({ top: 20 }),
    querySelector: selector => selector === '.quest-card[data-id="second-quest"]' ? card : null };
  const context = vm.createContext({
    screen: "quest", questReturn: null,
    questStatus: "ready", filterQuest: () => { card.hidden = context.questStatus !== "done"; },
    CSS: { escape: value => value },
    shadow: { querySelector: selector => selector.startsWith("[data-dex-action=") ? null
      : selector === ".quest-view" ? newView : {} },
    showScreen(next) {
      screens.push(next);
      if (context.screen === "dex") context.questReturn = null;
      context.screen = next;
    },
    updateDexStatus() {}, filterDex() {}, showDexToast() {},
  });
  vm.runInContext(content.slice(content.indexOf("function openDexFor("), content.indexOf("// ---- 游走挂机")), context);
  context.openDexFor("kanto", 25, "皮卡丘", link);
  context.backFromAssistant();
  assert.deepEqual(screens, ["dex", "quest"]);
  assert.equal(newView.scrollTop, 106);
  assert.equal(focus, "second-quest");
  assert.equal(context.questStatus, "done");
  context.screen = "dex";
  context.backFromAssistant();
  assert.equal(screens.at(-1), "menu");
  assert.match(content, /if \(screen === "dex" && next !== "dex"\) questReturn = null/);
});

test("wiring：传说填入使用面板内确认并保留跳过确认的提交路径", () => {
  assert.match(content, /id="team-fill-dialog"[^>]*data-team-fill-dialog[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(content, /data-team-fill-confirm/);
  assert.match(content, /function showLegendFillConfirm\(/);
  assert.match(content, /skipConfirm: true/);
  assert.match(styles, /\.team-fill-dialog\{/);
  const branch = content.slice(content.indexOf('const legendFill = target.closest("[data-legend-fill]")'),
    content.indexOf('const legendAction = target.closest'));
  assert.match(branch, /showLegendFillConfirm\(/);
  assert.doesNotMatch(branch, /fillLegendTeam\(/);
});

test("wiring：传说结果使用 chrome.storage.local 持久化并按存档签名恢复", () => {
  assert.match(content, /legendCacheV1/);
  assert.match(content, /cache: legendStorage/);
  assert.match(content, /signature: \(save, asOf, rows\)/);
  assert.match(content, /legendModel\.simulationSignature\(save, asOf\)/);
  assert.match(content, /legendModel\.rotationKey\(rows\)/);
  assert.match(content, /legendStorage\.set\(\{ legendCacheV1: data \}\)/);
});

test("wiring：旧推荐缓存的空字段不会被当成已评估当前队", async () => {
  const recommendation = { current: null, teams: [] };
  const evaluated = { current: null, teams: [], warnings: [] };
  const stored = { entries: [{ result: recommendation }, { result: evaluated }] };
  let cache;
  const context = vm.createContext({
    chrome: { storage: { local: { get: async () => ({ legendCacheV1: stored }) } } },
    self: { PokecatchLegendController: { create: options => { cache = options.cache; } } },
    legendModel: {}, computeLegendScan() {}, computeLegendZone() {}, renderLegendIfOpen() {},
  });
  vm.runInContext(content.slice(content.indexOf("  const legendStorage"), content.indexOf("  const EGG_ART")), context);
  const restored = await cache.load();
  assert.equal(Object.hasOwn(restored.entries[0].result, "current"), false);
  assert.equal(restored.entries[1].result.current, null);
  assert.equal(recommendation.current, null);
});
test("wiring：关闭助手或切走四天王标签时，正在运行的扫描仍能完成", async () => {
  for (const action of ["close", "switch"]) {
    let finish;
    const { context, controller } = leagueControllerContext({}, {
      computeLeagueScan: (_save, _settings, _publish, { signal }) => new Promise((resolve, reject) => {
        finish = resolve;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
    });
    const element = {
      classList: { toggle() {} }, setAttribute() {}, focus() {},
    };
    Object.assign(context, {
      screen: "recommend", recommendTab: "league",
      leaguePanelOpen: () => context.screen === "recommend" && context.recommendTab === "league",
      undergroundPanelOpen: () => false, legendPanelOpen: () => false,
      shadow: { querySelector: () => element },
      recommendController: { cancel() {} }, rememberRecommendPosition() {},
      stopRecommendSpinner() {}, hideRecommendToast() {}, closeTeamFillDialog() {}, unpinAndHide() {},
      applyAssistantPosition() {}, renderRecommend() {}, readSave: () => ({}),
      updateTeamActivity() {},
    });
    const start = content.indexOf("function showScreen(");
    const end = content.indexOf("\n  function ", start + 1);
    vm.runInContext(content.slice(start, end), context);
    const switchStart = content.indexOf('const recTab = target.closest("[data-rec-tab]")');
    const switchEnd = content.indexOf("const underCompare", switchStart);
    vm.runInContext(`function clickOtherTab(target) { ${content.slice(switchStart, switchEnd)} }`, context);
    controller.updateSave({ adv: { unlocked: 1000, badges: ["Forêt"] } });
    const pending = controller.scan();
    await new Promise(setImmediate);
    assert.equal(typeof finish, "function");
    if (action === "close") context.showScreen(null);
    else context.clickOtherTab({ closest: () => ({ dataset: { recTab: "candy" } }) });
    const inFlight = controller.snapshot();
    finish({ kanto: { tier: 1, teams: [{ order: ["recommended"], seeds: 10 }] } });
    const completed = await pending;
    assert.equal(inFlight.status, "computing", action);
    assert.equal(completed.results.kanto.teams[0].order[0], "recommended", action);
  }
});

test("wiring：任务中心让传说与四天王任务在关闭面板后继续", async () => {
  const center = require("../team-job-center.js").create();
  let finish;
  const context = vm.createContext({
    screen: "recommend", recommendTab: "legend", teamJobCenter: center,
    renderTeamIfOpen() {}, readSave: () => ({}),
  });
  const start = content.indexOf("async function runTeamJob(");
  const end = content.indexOf("async function refreshLegend(", start);
  vm.runInContext(content.slice(start, end), context);
  const pending = context.runTeamJob("legend", {
    label: "传说", scope: "全部地区", focus: { kind: "legend", zone: 250 },
    progress: () => ({ done: 3, total: 8 }),
  }, () => new Promise(resolve => { finish = resolve; }));
  assert.equal(center.forTab("legend").status, "running");
  context.screen = null;
  context.recommendTab = "league";
  assert.equal(center.forTab("legend").status, "running");
  finish("ok");
  await pending;
  assert.equal(center.forTab("legend").status, "succeeded");
  assert.deepEqual(center.forTab("legend").progress, { done: 3, total: 8 });
});

test("wiring：控制器返回错误快照时任务标记失败", async () => {
  const center = require("../team-job-center.js").create();
  const context = vm.createContext({
    screen: null, recommendTab: "legend", teamJobCenter: center,
    renderTeamIfOpen() {},
  });
  vm.runInContext(content.slice(content.indexOf("async function runTeamJob("), content.indexOf("function applyTeamFocus(")), context);
  await context.runTeamJob("legend", { label: "传说" }, async () => ({
    status: "error", error: "模拟器未安装",
  }));
  const job = center.forTab("legend");
  assert.equal(job.status, "failed");
  assert.equal(job.error, "模拟器未安装");
});

test("wiring：任务查看回到对应地区并展开结果", async () => {
  const center = require("../team-job-center.js").create();
  const details = { open: false, dataset: { recDisclosure: "legend-zone-250" }, scrollIntoView() { this.scrolled = true; } };
  const slot = { querySelectorAll: () => [details] };
  const context = vm.createContext({
    screen: null, recommendTab: "candy", recommendFocus: null, teamJobCenter: center,
    shadow: { querySelector: selector => selector === ".recommend-slot" ? slot : null },
    showScreen: next => { context.screen = next; context.renderRecommend(); },
    renderRecommend: () => {}, readSave: () => ({}),
  });
  const start = content.indexOf("function applyTeamFocus(");
  const end = content.indexOf("async function refreshLegend(", start);
  vm.runInContext(content.slice(start, end), context);
  const job = center.start({ tab: "legend", label: "传说", focus: { kind: "legend", zone: 250 } });
  center.succeed(job.id);
  await context.focusTeamJob(job.id);
  assert.equal(context.recommendTab, "legend");
  assert.equal(context.recommendFocus.zone, 250);
  assert.equal(details.open, true);
  assert.equal(details.scrolled, true);
  assert.equal(center.get(job.id).seen, true);
});

test("wiring：返回助手首页时焦点回到刚才使用的功能", () => {
  let focused;
  const context = vm.createContext({
    shadow: { querySelector: selector => ({
      classList: { toggle() {} }, dataset: {}, setAttribute() {}, focus() { focused = selector; },
    }) },
    recommendTab: "candy", huntReturn: null, rememberRecommendPosition() {}, stopRecommendSpinner() {}, hideRecommendToast() {},
    closeTeamFillDialog() {}, unpinAndHide() {}, render() {}, undergroundPanelOpen: () => false,
    renderQuest() {}, readSave() {}, bgSupported: () => false, applyPanelSize() {}, applyAssistantPosition() {},
  });
  const start = content.indexOf("function showScreen(");
  vm.runInContext(content.slice(start, content.indexOf("\n  function ", start + 1)), context);
  for (const screen of ["recommend", "hunt", "quest", "loop", "dex", "roam", "eggs", null]) {
    context.screen = screen;
    context.showScreen("menu");
    assert.equal(focused, `[data-act="show-${screen || "eggs"}"]`);
  }
});

test("wiring：显式取消传说扫描与离开传说标签是独立操作", () => {
  const start = content.indexOf("function showScreen(");
  const end = content.indexOf("\n  function ", start + 1);
  const showScreen = content.slice(start, end);
  assert.doesNotMatch(showScreen, /recommendController\.cancel\(\)/);
  assert.doesNotMatch(showScreen, /legendController\.cancel\(\)/);
  const tabClick = content.slice(content.indexOf('const recTab = target.closest("[data-rec-tab]")'),
    content.indexOf("const underCompare"));
  assert.doesNotMatch(tabClick, /legendController\.cancel\(\)/);
  assert.match(content, /\[data-team-cancel\], \[data-legend-cancel\], \[data-league-cancel\]/);
  assert.match(content, /teamJobCenter\.cancel\(job\.id\)/);
});

test("wiring：糖果与方块计算关闭面板后继续", async () => {
  for (const tab of ["candy", "bloc"]) {
    const center = require("../team-job-center.js").create();
    let finish;
    let cancelled = 0;
    const context = vm.createContext({
      screen: "recommend", recommendTab: tab, recommendReading: false,
      teamJobCenter: center, renderTeamIfOpen() {}, renderRecommend() {},
      readSave: () => ({}),
      readRecommendContext: () => ({
        candy: { canRecommend: true, blockedReason: null },
        bloc: { canRecommend: true, blockedReason: null },
      }),
      recommendController: {
        updateContext() {},
        refresh() { return new Promise(resolve => { finish = resolve; }); },
        snapshot: () => ({ progress: { stage: "sample", completed: 2, total: 5 } }),
        cancel() { cancelled++; },
      },
      openRaidHomeForRecommend: async () => true,
      computeCurrent() {}, legendPanelOpen: () => false, leaguePanelOpen: () => false,
    });
    vm.runInContext(content.slice(content.indexOf("async function runTeamJob("), content.indexOf("function applyTeamFocus(")), context);
    vm.runInContext(content.slice(content.indexOf("async function refreshRecommend("), content.indexOf("function render(save")), context);
    const pending = context.refreshRecommend();
    await new Promise(setImmediate);
    context.screen = null;
    assert.equal(center.forTab(tab).status, "running");
    finish();
    await pending;
    assert.equal(center.forTab(tab).status, "succeeded");
    assert.equal(cancelled, 0);
  }
});

test("wiring：五种填入共用同一确认对话框", () => {
  const title = { textContent: "" };
  const text = { textContent: "" };
  const confirm = { focus() { this.focused = true; } };
  const dialog = {
    hidden: true,
    querySelector: selector => ({
      "#team-fill-title": title,
      "#team-fill-text": text,
      "[data-team-fill-confirm]": confirm,
    })[selector],
  };
  const context = vm.createContext({
    shadow: { querySelector: selector => selector === "#team-fill-dialog" ? dialog : null },
    teamFillPending: null, window: { confirm: () => false },
  });
  const start = content.indexOf("function openTeamFillDialog(");
  const end = content.indexOf("function legendFillDetails(", start);
  vm.runInContext(content.slice(start, end), context);
  for (const label of ["糖果工厂", "方块首领", "地下通道", "传说", "四天王"]) {
    let confirmed = 0;
    context.openTeamFillDialog({
      title: `填入${label}队伍`, label, target: "目标",
      text: `将填入${label}，不开始挑战。`, confirm: () => { confirmed++; },
    });
    assert.equal(dialog.hidden, false);
    assert.equal(title.textContent, `填入${label}队伍`);
    assert.match(text.textContent, /不开始挑战/);
    context.confirmTeamFillDialog();
    assert.equal(confirmed, 1);
    assert.equal(dialog.hidden, true);
  }
});

test("wiring：地下单槽计算后离开游戏地下通道仍能查看同一槽位的结果", () => {
  const team = ["first", "second", "third"];
  const starts = { options: [{ value: "1" }, { value: "50" }], value: "50" };
  const bay = {
    querySelector: () => starts,
    querySelectorAll: () => team.map(uid => ({ dataset: { uid } })),
  };
  let gameScreenOpen = true;
  const context = vm.createContext({
    document: { querySelector: selector => {
      if (!gameScreenOpen) return null;
      if (selector.includes("data-ug-from")) return starts;
      return bay;
    } },
    localStorage: { getItem: () => '{"0":50}' },
    self: { PokecatchUndergroundRequest: require("../underground-request.js") },
    undergroundBay: null, undergroundStart: null, undergroundTheme: "flooded",
    undergroundReports: new Map(), undergroundRunning: false, undergroundPlanStatus: "idle", undergroundProgress: null,
  });
  for (const [first, last] of [
    ["function undergroundPredictionModel(", "function undergroundPanelOpen("],
    ["function undergroundSlotStart(", "async function predictRemainingUnderground("],
    ["function readNativeFillTeam(", "async function findPickerCell("],
  ]) vm.runInContext(content.slice(content.indexOf(first), content.indexOf(last)), context);
  const save = { under: { best: 50, next: ["flooded"] }, eventTeams: { "under:0": team } };
  const started = context.undergroundPredictionModel(save, []);
  assert.equal(started.start, 50);
  context.undergroundReports.set(0, { key: started.key, result: { recommended: { median: 80 } } });
  gameScreenOpen = false;
  const restored = context.undergroundPredictionModel(save, []);
  assert.equal(restored.start, 50);
  assert.equal(restored.result?.recommended.median, 80);

  context.undergroundReports.get(0).source = { selection: started };
  context.undergroundReports.get(0).result.current = { team: team.map(uid => ({ uid })), median: 75 };
  save.eventTeams["under:0"] = [...team].reverse();
  const filled = context.undergroundPredictionModel(save, []);
  assert.equal(filled.result?.recommended.median, 80);
  assert.equal(filled.result?.current, null);
});

test("wiring：传说、四天王和地下通道在面板关闭时报告进度，完成后可直达结果", async () => {
  for (const [tab, title] of [["legend", "传说"], ["league", "四天王"], ["under", "地下通道"]]) {
    const launcher = { dataset: { teamActivity: "" }, hidden: true, textContent: "" };
    const badge = { dataset: { teamActivity: tab }, hidden: true, textContent: "" };
    let finish;
    let publish;
    let progress;
    const controller = {
      updateSave() {},
      scan() {
        progress = { done: 3, total: 8 };
        return new Promise(resolve => { finish = resolve; });
      },
      snapshot: () => ({ progress }),
    };
    const context = vm.createContext({
      screen: "recommend", recommendTab: tab,
      teamJobCenter: require("../team-job-center.js").create(),
      teamActivityNames: { candy: "糖果工厂", bloc: "方块首领", under: "地下通道", legend: "传说", league: "四天王" },
      shadow: { querySelectorAll: () => [launcher, badge] },
      renderRecommend: () => context.updateTeamActivity(),
      readSave: () => ({ under: { next: ["flooded"] } }),
      legendController: controller, leagueController: controller,
      gameBuild: () => "1234567890",
      undergroundRunning: false, undergroundPlanStatus: "idle", undergroundPlanMessage: "",
      undergroundPlans: null, undergroundProgress: null, undergroundSetupState: null,
      self: { PokecatchUndergroundRequest: require("../underground-request.js") },
      undergroundPredictionModel: () => ({ bays: [{ bay: 0, occupied: false }] }),
      undergroundSlotStart: () => 1,
      showScreen: next => { context.screen = next; },
      AbortController, AbortSignal,
      dexRegions: {},
      simulationClientOf: () => ({ request: ({ onProgress }) => {
        publish = onProgress;
        return new Promise(resolve => { finish = resolve; });
      } }),
    });
    for (const [first, last] of [
      ["function teamJobText(", "function gameBuild("],
      ["function teamScopeLabel(", "async function requestLeague("],
      ["async function refreshLeague(", "async function refreshUndergroundSetup("],
      ["function applyUndergroundResponse(", "async function predictUnderground("],
      ["async function predictRemainingUnderground(", "async function openUndergroundSetup("],
    ]) vm.runInContext(content.slice(content.indexOf(first), content.indexOf(last)), context);
    const pending = { legend: context.refreshLegend, league: context.refreshLeague,
      under: context.predictRemainingUnderground }[tab]();
    context.screen = null;
    if (tab === "under") publish({ stage: "sample", completed: 3, total: 8 });
    else context.renderTeamIfOpen(tab);
    assert.equal(launcher.textContent, `${title} 3/8`);
    assert.equal(badge.textContent, "3/8");
    assert.equal(badge.hidden, false);
    assert.equal(context.resumeTeamTab(), tab);
    finish(tab === "under" ? { ok: true, result: { mode: "remaining", plan: { slots: [] } } } : { status: "ready" });
    await pending;
    assert.equal(launcher.textContent, `${title} 已完成`);
    assert.equal(context.resumeTeamTab(), tab);
    context.screen = "recommend";
    context.renderTeamIfOpen(tab);
    assert.equal(launcher.hidden, true);
    assert.equal(badge.hidden, true);
    assert.equal(context.resumeTeamTab(), undefined);
    if (tab === "under") assert.equal(context.undergroundPlans.mode, "remaining");
  }
});

test("wiring：游戏内一键推荐跑完整模拟，显示进度并填入剩余槽位", async () => {
  const fixture = nativeUndergroundRecommendationContext();
  const pending = fixture.context.toggleNativeUndergroundRecommendation();
  const { request, onProgress } = fixture.simulation();
  assert.equal(request.mode, "remaining");
  assert.equal(request.preview, undefined);
  assert.equal(request.includeFriends, true);
  assert.equal(request.respectDrafts, true);
  assert.deepEqual({ ...request.starts }, { 0: 25, 2: 50 });
  onProgress({ stage: "sample", completed: 3, total: 8 });
  assert.match(fixture.context.nativeUndergroundButtonText(), /3[/]8.*取消/);
  fixture.finish();
  await pending;
  assert.deepEqual(fixture.filled, [0, 2]);
  assert.match(fixture.context.nativeUndergroundButtonText(), /已填入 2 个槽位/);
  assert.equal(fixture.context.undergroundPlans.plan.slots.length, 2);
});

test("wiring：再次点击游戏内一键推荐会取消，忽略晚到结果", async () => {
  const fixture = nativeUndergroundRecommendationContext();
  const pending = fixture.context.toggleNativeUndergroundRecommendation();
  await fixture.context.toggleNativeUndergroundRecommendation();
  assert.equal(fixture.simulation().signal.aborted, true);
  fixture.finish();
  await pending;
  assert.deepEqual(fixture.filled, []);
  assert.match(fixture.context.nativeUndergroundButtonText(), /已取消/);
  assert.equal(fixture.context.undergroundPlans, null);
});

test("wiring：游戏内一键推荐跳过模拟期间被改动的槽位", async () => {
  const fixture = nativeUndergroundRecommendationContext();
  const pending = fixture.context.toggleNativeUndergroundRecommendation();
  fixture.save.under.next = ["ancient", "crystal", "flooded"];
  fixture.finish();
  await pending;
  assert.deepEqual(fixture.filled, [2]);
  assert.match(fixture.context.nativeUndergroundButtonText(), /已填入 1 个槽位.*槽位 1.*已变化/);
});

test("wiring：填入期间取消会停止处理后续槽位", async () => {
  const fixture = nativeUndergroundRecommendationContext();
  let finishFill;
  fixture.context.applyUndergroundSlot = async (slot, validate) => {
    validate(fixture.save);
    await new Promise(resolve => { finishFill = resolve; });
    fixture.filled.push(slot.bay);
    return { ok: true };
  };
  const pending = fixture.context.toggleNativeUndergroundRecommendation();
  fixture.finish();
  await new Promise(setImmediate);
  assert.match(fixture.context.nativeUndergroundButtonText(), /填入队伍 0[/]2/);
  await fixture.context.toggleNativeUndergroundRecommendation();
  finishFill();
  await pending;
  assert.deepEqual(fixture.filled, [0]);
  assert.match(fixture.context.nativeUndergroundButtonText(), /已填入 1 个槽位.*已取消/);
});

function nativeUndergroundRecommendationContext() {
  const filled = [];
  const save = { under: { extra: 2, next: ["dark", "crystal", "flooded"] }, eventTeams: {} };
  const slots = [{ bay: 0, theme: "dark", start: 25 }, { bay: 2, theme: "flooded", start: 50 }];
  let simulation;
  let resolve;
  const context = vm.createContext({
    AbortController,
    self: { PokecatchUndergroundRequest: require("../underground-request.js") },
    teamJobCenter: require("../team-job-center.js").create(),
    undergroundRunning: false, undergroundPlanStatus: "idle", undergroundPlanMessage: "",
    undergroundPlans: null, undergroundProgress: null, nativeUndergroundRun: null, nativeUndergroundMessage: "",
    openingRegisteredMap: false, fillStatus: null,
    gameBuild: () => "1234567890", readSave: () => save,
    undergroundPredictionModel: () => ({ bays: [0, 1, 2].map(bay => ({ bay, occupied: bay === 1 })) }),
    undergroundSlotStart: (_, bay) => bay === 0 ? 25 : 50,
    prepareUndergroundSnapshot: save => ({ ...save, under: { ...save.under } }),
    simulationClientOf: () => ({ request: options => {
      simulation = options;
      return new Promise(done => { resolve = done; });
    } }),
    runTeamJob: (_tab, _options, work) => work(),
    applyUndergroundResponse() {}, renderRecommend() {}, renderTeamIfOpen() {}, scheduleNativeTeamEstimates() {},
    document: { querySelector: () => ({}) },
    sameTeamOrder: (a, b) => a.join() === b.join(),
    applyUndergroundSlot: async (slot, validate) => { validate(save); filled.push(slot.bay); return { ok: true }; },
  });
  for (const [first, last] of [
    ["async function predictRemainingUnderground(", "async function openUndergroundSetup("],
    ["function nativeUndergroundTabs(", "const nativeTeams ="],
  ]) {
    const start = content.indexOf(first);
    if (start >= 0) vm.runInContext(content.slice(start, content.indexOf(last, start)), context);
  }
  assert.equal(typeof context.toggleNativeUndergroundRecommendation, "function");
  return { context, filled, save, simulation: () => simulation, finish: () => resolve({
    ok: true, result: { mode: "remaining", plan: { slots } },
  }) };
}

test("wiring：地下单槽任务关闭面板后继续并在返回时定位槽位", async () => {
  const fixture = undergroundJobContext();
  const { context, center } = fixture;
  const pending = context.predictUnderground();
  await new Promise(setImmediate);
  const job = center.forTab("under");
  assert.equal(job.status, "running");
  context.screen = null;
  fixture.finish({ ok: true, result: { theme: "flooded", recommended: { median: 90 } } });
  await pending;
  assert.equal(context.undergroundReports.get(2).result.recommended.median, 90);
  assert.equal(center.get(job.id).status, "succeeded");

  await context.focusTeamJob(job.id);
  assert.equal(context.recommendTab, "under");
  assert.equal(context.undergroundBay, 2);
  assert.equal(fixture.compare.open, true);
  assert.equal(fixture.row.scrolled, true);
});

test("wiring：逐一评估地下当前队后保留两个槽位的成绩", async () => {
  const { context } = undergroundJobContext();
  let bay = 0;
  context.undergroundPredictionModel = () => ({ bay, key: "slot-" + bay, theme: "flooded", start: 50 });
  context.simulationClientOf = () => ({ request: async () => ({
    ok: true, result: { theme: "flooded", current: { median: 50 + bay }, seeds: [1, 2, 3, 4, 5] },
  }) });
  await context.predictUnderground(true);
  bay = 1;
  await context.predictUnderground(true);
  assert.equal(context.undergroundReports.get(0).result.current.median, 50);
  assert.equal(context.undergroundReports.get(1).result.current.median, 51);
});

test("wiring：取消地下任务后忽略晚到结果", async () => {
  const fixture = undergroundJobContext();
  const { context, center } = fixture;
  const pending = context.predictUnderground();
  await new Promise(setImmediate);
  const job = center.forTab("under");
  center.cancel(job.id);
  assert.equal(fixture.abortSignal().aborted, true);
  fixture.finish({ ok: true, result: { theme: "flooded", recommended: { median: 90 } } });
  await pending.catch(() => {});
  assert.equal(context.undergroundReports.get(2), undefined);
  assert.equal(center.get(job.id).status, "cancelled");
});

test("wiring：地下通道失败响应会把任务标记为失败", async () => {
  const fixture = undergroundJobContext();
  const { context, center } = fixture;
  const pending = context.predictUnderground();
  await new Promise(setImmediate);
  const job = center.forTab("under");
  fixture.finish({ ok: false, error: "模拟器返回失败" });
  await pending;
  assert.equal(center.get(job.id).status, "failed");
  assert.equal(center.get(job.id).error, "模拟器返回失败");
  assert.match(context.undergroundReports.get(2).error, /模拟器返回失败/);
});

test("wiring：切入计算中的传说标签停止旋转，重复渲染也不启动计时器", () => {
  const slot = { querySelector: () => null, querySelectorAll: () => [] };
  let starts = 0;
  let spinning = false;
  const context = vm.createContext({
    recommendTab: "candy", lastRecommendHtml: "", legendTiers: {}, recommendPositions: new Map(), dexRegions: {},
    teamJobCenter: require("../team-job-center.js").create(),
    shadow: { querySelector: () => slot },
    components: { recommendPanel: model => `${model.tab}:${model.status}` },
    recommendModel: () => ({ tab: "candy", status: "computing" }),
    legendController: { updateSave: () => ({ status: "computing" }) },
    startRecommendSpinner: () => { starts++; spinning = true; },
    stopRecommendSpinner: () => { spinning = false; },
    updateTeamActivity() {},
  });
  const start = content.indexOf("function renderRecommend(save,");
  const end = content.indexOf("function openGameTab(", start);
  vm.runInContext(content.slice(start, end), context);
  context.renderRecommend({});
  assert.equal(spinning, true);

  context.recommendTab = "legend";
  context.renderRecommend({});
  context.renderRecommend({});
  assert.equal(slot.innerHTML, "legend:computing");
  assert.equal(spinning, false);
  assert.equal(starts, 1);
});

test("wiring：传说模拟器未安装时提示前往地下通道", async () => {
  const start = content.indexOf("async function requestLegend(");
  const end = content.indexOf("async function computeLegendZone(", start);
  const context = vm.createContext({
    legendRunId: null,
    onLegendProgress: null,
    self: { PokecatchSimulationClient: require("../simulation-client.js") },
    simulationClientOf: () => require("../simulation-client.js").create({ send: message => context.sendBgMessage(message) }),
    crypto: { randomUUID: () => "native-run" },
    sendBgMessage: async () => ({ ok: false, code: "setup-required", error: "尚未安装本地模拟器，请点「安装本地模拟器」" }),
    applyUndergroundResponse: () => {},
  });
  vm.runInContext(content.slice(start, end), context);
  const options = { asOf: 1, signal: new AbortController().signal, build: "1234567890" };
  await assert.rejects(context.requestLegend({}, [{ zone: 250, tier: 2, teams: [] }], 10, options), /请到「地下通道」安装本地模拟器/);
});

test("wiring：传说自动准备失败会记录地下通道手动入口", async () => {
  const applied = [];
  const start = content.indexOf("async function requestLegend(");
  const end = content.indexOf("async function computeLegendZone(", start);
  const context = vm.createContext({
    legendRunId: null,
    onLegendProgress: null,
    self: { PokecatchSimulationClient: require("../simulation-client.js") },
    simulationClientOf: () => require("../simulation-client.js").create({ send: message => context.sendBgMessage(message) }),
    crypto: { randomUUID: () => "native-run" },
    sendBgMessage: async () => ({ ok: false, code: "bundle-required", error: "无法自动准备当前游戏版本" }),
    applyUndergroundResponse: response => applied.push(response),
  });
  vm.runInContext(content.slice(start, end), context);
  const options = { asOf: 1, signal: new AbortController().signal, build: "1234567890" };
  await assert.rejects(context.requestLegend({}, [{ zone: 250, tier: 2, teams: [] }], 10, options), /无法自动准备/);
  assert.deepEqual(applied.map(({ code }) => code), ["bundle-required"]);
});

test("wiring：自动准备游戏脚本的进度会传给传说控制器", async () => {
  const start = content.indexOf("async function runLegendPlans(");
  const end = content.indexOf("async function computeLegendScan(", start);
  const published = [];
  const context = vm.createContext({
    requestLegend: async (save, zones, seeds, options, onProgress) => {
      onProgress({ stage: "prepare" });
      return { 250: [] };
    },
  });
  vm.runInContext(content.slice(start, end), context);
  const plan = {
    request: { zone: 250, tier: 2, teams: [] },
    received: [],
    finished: new Set(),
    resultOf: rows => ({ tier: 2, teams: rows }),
  };
  const result = await context.runLegendPlans({}, [plan], 10, {}, update => published.push(update));
  assert.deepEqual(published.map(update => ({ ...update })), [{ stage: "prepare" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { 250: { tier: 2, teams: [] } });
});

test("wiring：传说预览以一个批次覆盖时间关闭和入口未解锁的区域，按队发布结果", async () => {
  const requests = [];
  const progress = [];
  const starter = { team: [{ uid: "starter" }], order: ["starter"] };
  const candidate = { team: [{ uid: "candidate" }], order: ["candidate"] };
  const save = { trainer: { id: "keep" } };
  const context = vm.createContext({
    legendRunId: null,
    onLegendProgress: null,
    document: { scripts: [{ src: "game" }] },
    self: {
      PokecatchUndergroundRequest: { pageBuild: () => "1234567890" },
      PokecatchSimulationClient: require("../simulation-client.js"),
    },
    simulationClientOf: () => require("../simulation-client.js").create({ send: message => context.sendBgMessage(message) }),
    crypto: { randomUUID: () => "native-run" },
    atob, Blob, DecompressionStream, Response,
    legendModel: {
      matchesRegion: (target, region) => !region || region === "all"
        ? target?.region !== "mega" : target?.region === region,
      targets: () => [
        { zone: 250, nextTier: 2, maxTier: 6, boss: 250, open: false, reason: "time-window" },
        { zone: 249, nextTier: 1, boss: 249, open: false, reason: "elite-locked" },
        { zone: 382, nextTier: 1, boss: 382, open: true },
        { zone: 386, nextTier: 1, boss: null, open: false, reason: "form-pending" },
        { zone: 150, nextTier: 5, boss: 150, open: true, complete: true },
      ],
      currentTeam: (_save, zone) => ({ team: zone === 382 ? [] : starter.team, source: "zone", warnings: [] }),
      candidates: (_save, zone) => zone === 382 ? [] : [starter, candidate],
    },
    sendBgMessage: async (message) => {
      requests.push(message);
      const rowsFor = (entry) => entry.teams.length ? entry.teams
        : entry.generate === "client" && entry.zone !== 382 ? [starter, candidate] : [];
      const total = message.request.zones.reduce((sum, entry) => sum + rowsFor(entry).length, 0);
      let done = 0;
      const results = Object.fromEntries(message.request.zones.map((entry) => {
        const { zone, tier } = entry;
        const teams = rowsFor(entry);
        return [zone, teams.map((team, teamIndex) => {
        const result = { ...team, wins: teamIndex + 8 };
        context.onLegendProgress({ stage: "legend", zone, tier, teamIndex, teamTotal: teams.length, done: ++done, total, result });
        return result;
        })];
      }));
      const result = message.request.zones.length === 1 ? { results } : {
        encoding: "gzip-base64", data: gzipSync(JSON.stringify({ results })).toString("base64"),
      };
      return { ok: true, result };
    },
    applyUndergroundResponse: () => {},
  });
  const start = content.indexOf("function gameBuild()");
  const end = content.indexOf("async function refreshLegend()", start);
  vm.runInContext(content.slice(start, end), context);
  const options = { asOf: 1, signal: new AbortController().signal };
  const settings = { seeds: 10, candidates: 1 };
  const results = await context.computeLegendScan(save, settings, (event, rows) => progress.push({ event, rows }), options);
  assert.equal(requests.length, 1);
  const [{ type, request, runId }] = requests;
  assert.deepEqual([type, request.mode, request.seeds, request.asOf], ["underground:predict", "legend", 10, 1]);
  assert.equal(typeof runId, "string");
  assert.equal(request.save, save);
  assert.equal(request.acceptCompressedResults, true);
  assert.deepEqual(Array.from(request.zones, ({ zone, tier, teams }) => [zone, tier, teams.length]), [[250, 2, 0], [249, 1, 0], [382, 1, 0]]);
  assert.ok(request.zones.every(zone => zone.generate === "client" && zone.candidates === 1));
  assert.equal(Object.hasOwn(results[250], "current"), false);
  assert.equal(results[250].teams[0].wins, 9);
  assert.equal(Object.hasOwn(results[382], "current"), false);
  assert.equal(Object.hasOwn(progress.find(({ rows }) => rows?.[250]).rows[250], "current"), false);
  assert.deepEqual(progress.flatMap(({ event }) => event.done == null ? [] : [event.done]), [0, 1, 2, 3]);
  await assert.rejects(context.computeLegendZone(save, 250, 7, settings, () => {}, { ...options, action: "evaluate" }), /当前不可用/);

  for (const action of ["evaluate", "recommend"]) {
    await context.computeLegendZone(save, 250, 6, settings, () => {}, { ...options, action });
  }
  assert.deepEqual(requests.slice(1).map(({ request }) => Array.from(request.zones, ({ zone, tier, teams }) => [zone, tier, teams.length])), [
    [[250, 6, 1]], [[250, 6, 0]],
  ]);
  assert.equal(requests[2].request.zones[0].generate, "client");
});

test("wiring：传说批次失败直接报错，取消后屏蔽晚到的结果与进度", async () => {
  const options = { asOf: 1 };
  const requests = [];
  let finish;
  const context = vm.createContext({
    legendRunId: null,
    onLegendProgress: null,
    document: { scripts: [] },
    self: {
      PokecatchUndergroundRequest: { pageBuild: () => "1234567890" },
      PokecatchSimulationClient: require("../simulation-client.js"),
    },
    simulationClientOf: () => require("../simulation-client.js").create({ send: message => context.sendBgMessage(message) }),
    crypto: { randomUUID: () => `native-run-${requests.length}` },
    legendModel: {
      matchesRegion: (target, region) => !region || region === "all"
        ? target?.region !== "mega" : target?.region === region,
      targets: () => [250, 249].map(zone => ({ zone, nextTier: 1, boss: zone })),
      currentTeam: () => ({ team: [{ uid: "starter" }], source: "zone", warnings: [] }),
      candidates: () => [],
    },
    sendBgMessage: message => {
      requests.push(message);
      return message.cancel ? Promise.resolve({ ok: true }) : new Promise(resolve => { finish = resolve; });
    },
    applyUndergroundResponse: () => {},
  });
  vm.runInContext(content.slice(content.indexOf("function gameBuild()"), content.indexOf("async function refreshLegend()")), context);
  const publish = (_event, rows) => assert.equal(rows, undefined);
  const settings = { seeds: 10, candidates: 1 };
  const failed = context.computeLegendScan({}, settings, publish, { ...options, signal: new AbortController().signal });
  finish({ ok: false, error: "批次模拟失败" });
  await assert.rejects(failed, /批次模拟失败/);
  assert.equal(requests.length, 1);
  assert.equal(context.legendRunId, null);

  const abort = new AbortController();
  const pending = context.computeLegendScan({}, settings, publish, { ...options, signal: abort.signal });
  const lateProgress = context.onLegendProgress;
  abort.abort();
  assert.equal(context.onLegendProgress, null);
  lateProgress({ stage: "legend", zone: 250, tier: 1, teamIndex: 0, teamTotal: 1, done: 1, total: 2, result: {} });
  finish({ ok: true, result: { results: { 250: [{}], 249: [{}] } } });
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(requests.length, 3);
  assert.equal(requests[2].cancel, true);
  assert.equal(requests[2].runId, requests[1].runId);
});

function legendScanContext(overrides) {
  const legendModel = {
    matchesRegion: (target, region) => !region || region === "all"
      ? target?.region !== "mega" : target?.region === region,
    ...(overrides.legendModel || {}),
  };
  const context = vm.createContext({
    legendRunId: null,
    onLegendProgress: null,
    document: { scripts: [] },
    self: {
      PokecatchUndergroundRequest: { pageBuild: () => "1234567890" },
      PokecatchSimulationClient: require("../simulation-client.js"),
    },
    simulationClientOf: () => require("../simulation-client.js").create({ send: message => context.sendBgMessage(message) }),
    crypto: { randomUUID: () => "native-run" },
    setTimeout,
    applyUndergroundResponse: () => {},
    ...overrides,
    legendModel,
  });
  vm.runInContext(content.slice(content.indexOf("function delay("), content.indexOf("async function waitFor("))
    + content.slice(content.indexOf("function gameBuild()"), content.indexOf("async function refreshLegend()")), context);
  return context;
}

test("wiring：传说扫描规划让出浏览器任务，期间取消不会发送原生请求", async () => {
  const abort = new AbortController();
  const zones = [250, 249, 382, 383, 377, 378, 379, 145, 144];
  const planned = [];
  const requests = [];
  const context = legendScanContext({
    legendModel: {
      targets: () => zones.map(zone => ({
        zone,
        boss: zone,
        get nextTier() {
          if (!planned.length) setTimeout(() => abort.abort(), 0);
          planned.push(zone);
          return 1;
        },
      })),
      currentTeam: () => ({ team: [{ uid: "starter" }], warnings: [] }),
    },
    sendBgMessage: async message => {
      requests.push(message);
      return { ok: false, error: "取消前已发送请求" };
    },
  });
  await assert.rejects(context.computeLegendScan({}, { seeds: 10, candidates: 1 }, () => {}, { asOf: 1, signal: abort.signal }),
    { name: "AbortError" });
  assert.ok(planned.length > 0 && planned.length < zones.length);
  assert.deepEqual(requests, []);
});

test("wiring：传说扫描全为空队时仍用一次原生请求校验所有区域", async () => {
  const zones = [250, 382];
  const requests = [];
  const context = legendScanContext({
    legendModel: {
      targets: () => zones.map(zone => ({ zone, nextTier: 1, boss: zone })),
      currentTeam: () => ({ team: [], warnings: [] }),
      candidates: () => [],
    },
    sendBgMessage: async message => {
      requests.push(message);
      return { ok: true, result: { results: { 250: [], 382: [] } } };
    },
  });
  const progress = [];
  const results = await context.computeLegendScan({}, { seeds: 10, candidates: 1 }, event => progress.push(event.done),
    { asOf: 1, signal: new AbortController().signal });
  assert.equal(requests.length, 1);
  assert.deepEqual(Array.from(requests[0].request.zones, ({ zone, tier, teams }) => [zone, tier, teams.length]), [[250, 1, 0], [382, 1, 0]]);
  assert.ok(requests[0].request.zones.every(zone => zone.generate === "client"));
  assert.deepEqual(Object.keys(results).map(Number), zones);
  assert.deepEqual(progress, [0, 1, 2]);
});

test("wiring：传说扫描按地区筛选目标", async () => {
  const requests = [];
  const context = legendScanContext({
    legendModel: {
      targets: () => [
        { zone: 250, nextTier: 1, boss: 250, region: "johto" },
        { zone: 382, nextTier: 1, boss: 382, region: "hoenn" },
      ],
    },
    sendBgMessage: async message => {
      requests.push(message);
      return { ok: true, result: { results: { 250: [] } } };
    },
  });
  await context.computeLegendScan({}, { seeds: 10, candidates: 1, region: "johto" }, () => {},
    { asOf: 1, signal: new AbortController().signal });
  assert.deepEqual(Array.from(requests[0].request.zones, ({ zone }) => zone), [250]);
});

test("wiring：传说扫描的 Mega 周本与其他地区互斥", async () => {
  const requests = [];
  const context = legendScanContext({
    legendModel: {
      targets: () => [
        { zone: 250, nextTier: 2, boss: 250, region: "johto" },
        { zone: 71501, nextTier: 1, boss: 71501, region: "mega" },
      ],
    },
    sendBgMessage: async (message) => {
      requests.push(message);
      const results = Object.fromEntries(message.request.zones.map(({ zone }) => [zone, []]));
      return { ok: true, result: { results } };
    },
  });
  for (const region of ["all", "mega"]) {
    await context.computeLegendScan({}, { seeds: 10, candidates: 1, region }, () => {},
      { asOf: 1, signal: new AbortController().signal });
  }
  assert.deepEqual(requests.map(({ request }) => Array.from(request.zones, ({ zone }) => zone)), [[250], [71501]]);
});

test("wiring：传说 controller 接收模型的地区过滤谓词", () => {
  const matchesRegion = require("../legend-model.js").matchesRegion;
  let options;
  const context = vm.createContext({
    self: { PokecatchLegendController: { create: value => { options = value; } } },
    legendModel: { matchesRegion }, computeLegendScan() {}, computeLegendZone() {}, renderLegendIfOpen() {},
  });
  vm.runInContext(content.slice(content.indexOf("  const legendStorage"), content.indexOf("  const EGG_ART")), context);
  assert.equal(options.matchesRegion, matchesRegion);
});

test("wiring：Mega 周本任务使用中文地区标签", () => {
  const context = vm.createContext({ dexRegions: { johto: "城都" } });
  vm.runInContext(content.slice(content.indexOf("  function teamScopeLabel("),
    content.indexOf("  async function runRankedTeamCalculation(")), context);
  assert.equal(context.teamScopeLabel({ region: "mega" }), "Mega 周本");
  assert.equal(context.teamScopeLabel({ region: "all" }), "全部地区");
  assert.equal(context.teamScopeLabel({ region: "johto" }), "城都");
});

test("wiring：Mega 周本读取 Raid 的当期和预告 Boss", () => {
  let active = true;
  let preview = null;
  const raid = { querySelector(selector) {
    if (selector === "[data-mr-tease]") return preview;
    if (selector === ".rh-hb.mr:not(.next) img.mr-boss") {
      return { getAttribute: () => "assets/pokemon/art/73801.gif" };
    }
    return null;
  } };
  const context = vm.createContext({
    document: { querySelector: selector => active && selector === "#screen-raid.active" ? raid : null },
    self: { PokecatchBattleData: require("../battle-data.js") },
  });
  vm.runInContext(content.slice(content.indexOf("function isMegaZone("), content.indexOf("async function openMegaRaidDetails(")), context);
  assert.deepEqual({ ...context.readMegaRaidAnnouncement() }, { zone: 73801, upcoming: false });
  preview = { dataset: { mrTease: "73821" } };
  assert.deepEqual({ ...context.readMegaRaidAnnouncement() }, { zone: 73821, upcoming: true });
  active = false;
  assert.equal(context.readMegaRaidAnnouncement(), null);
});

test("wiring：Mega 周本读取一组当期或预告 Boss，包括未解锁的成员", () => {
  let upcoming = false;
  const ids = [73821, 73831, 73841];
  const raid = {
    querySelectorAll(selector) {
      const matches = upcoming ? selector === ".rh-hb.mr.next [data-mr-band]"
        : selector === ".rh-hb.mr:not(.next) [data-mr-band]";
      return matches ? ids.map(id => ({ dataset: { mrBand: String(id) } })) : [];
    },
    querySelector() { return null; },
  };
  const context = vm.createContext({
    document: { querySelector: () => raid },
    self: { PokecatchBattleData: require("../battle-data.js") },
  });
  vm.runInContext(content.slice(content.indexOf("function isMegaZone("), content.indexOf("async function openMegaRaidDetails(")), context);
  for (const expected of [false, true]) {
    upcoming = expected;
    const announcement = context.readMegaRaidAnnouncement();
    assert.deepEqual(Array.from(announcement.zones), ids);
    assert.equal(announcement.upcoming, expected);
  }
});

test("wiring：传说渲染使用已过滤目标并显示 Mega 周本地区选项", () => {
  const targets = [{ zone: 71501, region: "mega" }];
  let model;
  const context = vm.createContext({
    shadow: { querySelector: () => ({ hidden: false }) },
    recommendTab: "legend",
    legendController: { updateSave: () => ({ targets, settings: { region: "mega" } }) },
    legendTiers: {}, dexRegions: { johto: "城都" }, readMegaRaidAnnouncement: () => null,
    teamJobCenter: { snapshot: () => ({ jobs: [] }) },
    components: { recommendPanel: value => { model = value; return ""; } },
    lastRecommendHtml: "", stopRecommendSpinner() {},
    undergroundRunning: false, undergroundPlanStatus: "idle",
    updateTeamActivity() {},
  });
  const start = content.indexOf("  function renderRecommend(");
  vm.runInContext(content.slice(start, content.indexOf("\n  function ", start + 1)), context);
  context.renderRecommend({});
  assert.equal(model.targets, targets);
  assert.equal(model.regionNames.mega, "Mega 周本");
  assert.equal(model.regionNames.johto, "城都");
});

test("wiring：只评估过当前队的传说区域仍会扫描并保留当前队", async () => {
  const targets = () => [{ zone: 250, boss: 250, nextTier: 1, maxTier: 6 }];
  const team = [{ uid: "starter" }];
  const requests = [];
  const context = legendScanContext({
    legendModel: { targets, currentTeam: () => ({ team, source: "adventure", warnings: [] }) },
    sendBgMessage: async ({ request }) => {
      const [zone] = request.zones;
      requests.push(zone.generate ?? "evaluate");
      return { ok: true, result: { results: { 250: [{ team, wins: zone.generate ? 9 : 7, seeds: 10 }] } } };
    },
  });
  const controller = require("../legend-controller.js").create({
    targets, signature: () => "same-save", computeZone: context.computeLegendZone, computeScan: context.computeLegendScan,
  });
  controller.updateSave({});
  await controller.evaluate(250, 1);
  const scan = await controller.scan();
  assert.equal(scan.results[250].current.wins, 7);
  assert.equal(scan.results[250].teams[0].wins, 9);
  assert.equal(scan.cached, undefined);
  assert.equal((await controller.scan()).cached, true);
  assert.deepEqual(requests, ["evaluate", "client"]);
});

test("wiring：模拟器准备阶段不会被统计成一个已完成区域", async () => {
  const context = legendScanContext({
    legendModel: { targets: () => [{ zone: 250, boss: 250, nextTier: 1 }] },
    sendBgMessage: async () => {
      context.onLegendProgress({ stage: "prepare" });
      context.onLegendProgress({ stage: "legend", zone: 250, teamIndex: 0, teamTotal: 1, result: { wins: 9 } });
      return { ok: true, result: { results: { 250: [{ wins: 9 }] } } };
    },
  });
  const events = [];
  await context.computeLegendScan({}, { seeds: 10, candidates: 1 }, event => events.push(event),
    { asOf: 1, signal: new AbortController().signal });
  assert.deepEqual(events.map(({ stage, done }) => [stage, done]), [["legend", 0], ["prepare", undefined], ["legend", 1]]);
});

test("wiring：已取消的传说请求晚结束不会清除新请求的进度", async () => {
  const requests = [];
  const updates = [];
  const context = vm.createContext({
    legendRunId: null, onLegendProgress: null,
    simulationClientOf: () => ({
      request(options) {
        options.onRun(`run-${requests.length + 1}`);
        return new Promise(resolve => requests.push({ ...options, resolve }));
      },
    }),
    applyUndergroundResponse: () => {},
  });
  const start = content.indexOf("async function requestLegend(");
  vm.runInContext(content.slice(start, content.indexOf("async function computeLegendZone(", start)), context);
  const previous = new AbortController();
  const latest = new AbortController();
  const first = context.requestLegend({}, [], 10, { signal: previous.signal, build: "1234567890" });
  previous.abort();
  const second = context.requestLegend({}, [], 10, { signal: latest.signal, build: "1234567890" }, update => updates.push(update));
  requests[0].resolve({ ok: true, result: { results: {} } });
  await first;
  assert.equal(context.legendRunId, "run-2");
  context.onLegendProgress({ stage: "prepare" });
  requests[1].resolve({ ok: true, result: { results: {} } });
  await second;
  assert.deepEqual(updates, [{ stage: "prepare" }]);
});

function leagueScanContext(overrides = {}) {
  const requests = [];
  const client = require("../simulation-client.js").create({
    send: message => {
      requests.push(message);
      return context.sendBgMessage(message);
    },
  });
  const context = vm.createContext({
    document: { scripts: [] },
    screen: null, recommendTab: "candy", shadow: null, renderRecommend() {}, readSave: () => ({}),
    teamJobCenter: require("../team-job-center.js").create(),
    teamActivityNames: { candy: "糖果工厂", bloc: "方块首领", under: "地下通道", legend: "传说", league: "四天王" },
    recommendFocus: null, dexRegions: {},
    leaguePanelOpen: () => context.screen === "recommend" && context.recommendTab === "league",
    self: { PokecatchUndergroundRequest: { pageBuild: () => "1234567890" } },
    simulationClientOf: () => client,
    applyUndergroundResponse: () => {},
    leagueModel: {
      targets: () => [
        { zone: "kanto", region: "kanto", nextTier: 1, maxTier: 5, members: Array(5).fill({}) },
        { zone: "unova", region: "unova", nextTier: 2, maxTier: 5, members: Array(6).fill({}) },
        { zone: "kalos", region: "kalos", nextTier: 5, maxTier: 5, complete: true, members: Array(5).fill({}) },
      ],
      currentTeam: () => ({ team: [{ uid: "starter" }], source: "active", warnings: ["removed"] }),
    },
    sendBgMessage: async ({ request }) => ({
      ok: true, result: { results: Object.fromEntries(request.regions.map(({ region }) => [region, []])) },
    }),
    setTimeout, atob, Blob, DecompressionStream, Response,
    ...overrides,
  });
  for (const [first, last] of [
    ["function teamJobText(", "function leaguePanelOpen("],
    ["async function runTeamJob(", "async function refreshLegend("],
    ["async function refreshLeague(", "async function refreshUndergroundSetup("],
  ]) vm.runInContext(content.slice(content.indexOf(first), content.indexOf(last)), context);
  const start = content.indexOf("async function requestLeague(");
  assert.ok(start >= 0, "league request path must exist");
  vm.runInContext(content.slice(content.indexOf("function delay("), content.indexOf("async function waitFor("))
    + content.slice(content.indexOf("function gameBuild()"), content.indexOf("async function requestLegend("))
    + content.slice(start, content.indexOf("async function refreshUndergroundSetup()", start)), context);
  return { context, requests, client };
}

const leagueOptions = () => ({ asOf: 1, signal: new AbortController().signal });

function undergroundJobContext() {
  const center = require("../team-job-center.js").create();
  let finish;
  let abortSignal;
  const compare = { open: false, dataset: { recDisclosure: "under-compare" }, scrollIntoView() { this.scrolled = true; } };
  const row = { dataset: { underSlot: "2" }, scrollIntoView() { this.scrolled = true; } };
  const slot = {
    querySelector: selector => selector === ".under-remaining" ? row : null,
    querySelectorAll: selector => selector.includes("details") ? [compare]
      : selector.includes("data-under-slot") ? [row] : [],
  };
  const context = vm.createContext({
    screen: "recommend", recommendTab: "under",
    teamJobCenter: center,
    teamActivityNames: { candy: "糖果工厂", bloc: "方块首领", under: "地下通道", legend: "传说", league: "四天王" },
    recommendFocus: null, undergroundBay: null,
    undergroundRunning: false, undergroundPlanStatus: "idle", undergroundPlanMessage: "",
    undergroundReports: new Map(), undergroundProgress: null, undergroundSetupState: null,
    shadow: {
      querySelector: selector => selector === ".recommend-slot" ? slot : null,
      querySelectorAll: () => [],
    },
    readSave: () => ({}), renderRecommend() {}, renderTeamIfOpen() {},
    showScreen: next => { context.screen = next; },
    AbortController, AbortSignal,
    gameBuild: () => "1234567890",
    undergroundPredictionModel: () => ({ bay: 2, key: "under-key", theme: "flooded", start: 50 }),
    simulationClientOf: () => ({
      request({ onProgress, signal }) {
        abortSignal = signal;
        onProgress?.({ stage: "sample", completed: 3, total: 10 });
        return new Promise(resolve => { finish = resolve; });
      },
    }),
    self: {
      PokecatchUndergroundRequest: { snapshot: save => save, themes: { flooded: "淹没洞窟" } },
      PokecatchUndergroundProgress: { read: () => [] },
      PokecatchBattleData: { pokemon: {} },
    },
  });
  for (const [first, last] of [
    ["function teamJobText(", "function gameBuild("],
    ["function applyUndergroundResponse(", "function undergroundSlotStart("],
  ]) vm.runInContext(content.slice(content.indexOf(first), content.indexOf(last)), context);
  return {
    context, center, compare, row, abortSignal: () => abortSignal,
    finish: value => finish(value),
  };
}
const leagueSettings = { seeds: 10, candidates: 1, region: "all" };

test("wiring：联盟扫描使用 client 生成队伍且不混入当前队", async () => {
  assert.match(content, /PokecatchLeagueModel/);
  assert.match(content, /leagueController/);
  assert.match(content, /async function requestLeague/);
  assert.match(content, /async function computeLeagueScan/);
  const { context, requests } = leagueScanContext();
  const save = { trainer: { id: "keep" } };
  const results = await context.computeLeagueScan(save, { ...leagueSettings, region: "kanto" }, () => {}, leagueOptions());
  assert.equal(requests.length, 1);
  const [{ request }] = requests;
  assert.equal(request.mode, "league");
  assert.deepEqual(Array.from(request.regions, ({ region, tier }) => [region, tier]), [["kanto", 1]]);
  assert.equal(request.regions[0].generate, "client");
  assert.equal(request.regions[0].candidates, 1);
  assert.equal(request.regions[0].teams.length, 0);
  assert.equal(request.seeds, 10);
  assert.equal(request.acceptCompressedResults, true);
  assert.equal(request.save, save);
  assert.equal(request.build, "1234567890");
  assert.equal(request.asOf, 1);
  assert.deepEqual(Object.keys(results), ["kanto"]);
  assert.equal(results.kanto.current, undefined);
});

test("wiring：联盟单区评估只发送当前队，推荐按 clears 和血量及回合排序", async () => {
  const teams = [
    { order: ["slow"], clears: 10, worstHp: 0.8, avgHp: 0.9, runs: [{ turns: 5 }] },
    { order: ["fast"], clears: 10, worstHp: 0.8, avgHp: 0.9, runs: [{ turns: 3 }] },
    { order: ["loser"], clears: 9, worstHp: 1, avgHp: 1, runs: [{ turns: 1 }] },
  ];
  const { context, requests } = leagueScanContext({
    sendBgMessage: async ({ request }) => ({ ok: true, result: { results: {
      kanto: request.regions[0].generate ? teams : [teams[1]],
    } } }),
  });
  const current = await context.computeLeagueRegion({}, "kanto", 1, leagueSettings, () => {},
    { ...leagueOptions(), action: "evaluate" });
  assert.equal(current.current.source, "active");
  assert.deepEqual(Array.from(current.warnings), ["removed"]);
  assert.deepEqual(Array.from(requests[0].request.regions[0].teams[0].order), ["starter"]);
  assert.equal(requests[0].request.regions[0].generate, undefined);
  assert.equal(requests[0].request.regions[0].teams.length, 1);
  const recommended = await context.computeLeagueRegion({}, "kanto", 1, leagueSettings, () => {},
    { ...leagueOptions(), action: "recommend" });
  assert.equal(recommended.teams.length, 1);
  assert.equal(recommended.teams[0].order[0], "fast");
  assert.equal(Object.hasOwn(recommended, "current"), false);
  await assert.rejects(context.computeLeagueRegion({}, "kanto", 6, leagueSettings, () => {},
    { ...leagueOptions(), action: "evaluate" }), /当前不可用/);
  await assert.rejects(context.computeLeagueRegion({}, "missing", 1, leagueSettings, () => {},
    { ...leagueOptions(), action: "recommend" }), /当前不可用/);
});

test("wiring：手动联盟扫描重算已有推荐的地区，按地区发布进度并支持压缩结果", async () => {
  const updates = [];
  const cached = { tier: 1, teams: [{ order: ["cached"], clears: 10 }] };
  let client;
  const fixture = leagueScanContext({
    sendBgMessage: async ({ request, runId }) => {
      client.handleMessage({ type: "underground:progress", runId, progress: { stage: "prepare" } });
      const result = { order: ["unova"], clears: 10, mostCommonFurthest: 6 };
      client.handleMessage({ type: "underground:progress", runId, progress: {
        stage: "league", region: "unova", tier: 2, teamIndex: 0, teamTotal: 1, result,
      } });
      assert.deepEqual(Array.from(request.regions, ({ region }) => region), ["kanto", "unova"]);
      return { ok: true, result: {
        encoding: "gzip-base64", data: gzipSync(JSON.stringify({ results: { kanto: [], unova: [result] } })).toString("base64"),
      } };
    },
  });
  client = fixture.client;
  const results = await fixture.context.computeLeagueScan({}, leagueSettings, (event, partial) => updates.push({ event, partial }),
    { ...leagueOptions(), force: true, cached: { kanto: cached, unova: { tier: 1, teams: [] } } });
  assert.equal(results.kanto.teams.length, 0);
  assert.equal(results.unova.teams[0].mostCommonFurthest, 6);
  assert.deepEqual(updates.flatMap(({ event }) => event.done == null ? [] : [event.done]), [0, 1, 2]);
  assert.ok(updates.some(({ event }) => event.stage === "prepare"));
  assert.equal(updates.find(({ partial }) => partial?.unova)?.partial.unova.teams[0].clears, 10);
  const count = fixture.requests.length;
  await fixture.context.computeLeagueScan({}, { ...leagueSettings, region: "kalos" }, () => {}, leagueOptions());
  assert.equal(fixture.requests.length, count);
});

test("wiring：联盟接受任一合法阶，已全通也可单独重测", async () => {
  const { context, requests } = leagueScanContext({
    sendBgMessage: async ({ request }) => ({ ok: true, result: { results: {
      [request.regions[0].region]: request.regions[0].generate ? [] : [{ order: ["starter"] }],
    } } }),
  });
  for (const action of ["evaluate", "recommend"]) {
    for (const [region, tier] of [["unova", 1], ["unova", 5], ["kalos", 4]]) {
      await context.computeLeagueRegion({}, region, tier, leagueSettings, () => {}, { ...leagueOptions(), action });
    }
  }
  assert.deepEqual(requests.map(({ request }) => request.regions[0].tier), [1, 5, 4, 1, 5, 4]);
});

test("wiring：联盟请求检查安装与结果格式，取消后忽略晚到结果与进度", async () => {
  const { context } = leagueScanContext();
  const region = [{ region: "kanto", tier: 1, teams: [{ order: ["starter"] }] }];
  context.sendBgMessage = async () => ({ ok: false, code: "setup-required" });
  await assert.rejects(context.requestLeague({}, region, 10, { ...leagueOptions(), build: "build" }), /地下通道/);
  for (const results of [null, [], {}, { kanto: [] }, { kanto: {} }]) {
    context.sendBgMessage = async () => ({ ok: true, result: { results } });
    await assert.rejects(context.requestLeague({}, region, 10, { ...leagueOptions(), build: "build" }), /联盟结果/);
  }
  let finish;
  let publishCount = 0;
  const pendingFixture = leagueScanContext({
    sendBgMessage: message => message.cancel ? Promise.resolve({ ok: true })
      : new Promise(resolve => { finish = resolve; }),
  });
  const abort = new AbortController();
  const pending = pendingFixture.context.computeLeagueScan({}, leagueSettings, () => publishCount++,
    { asOf: 1, signal: abort.signal });
  const before = publishCount;
  abort.abort();
  pendingFixture.client.handleMessage({ type: "underground:progress", runId: pendingFixture.requests[0].runId,
    progress: { stage: "league", region: "kanto", teamIndex: 0, teamTotal: 1, result: {} } });
  finish({ ok: true, result: { results: { kanto: [], unova: [] } } });
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(publishCount, before);
  assert.equal(pendingFixture.requests[1].cancel, true);
  assert.equal(pendingFixture.requests[1].request.mode, "league");
});

test("wiring：联盟自动准备失败会记录地下通道手动入口", async () => {
  const applied = [];
  const { context } = leagueScanContext({
    sendBgMessage: async () => ({ ok: false, code: "bundle-required", error: "无法自动准备当前游戏版本" }),
    applyUndergroundResponse: response => applied.push(response),
  });
  const region = [{ region: "kanto", tier: 1, teams: [{ order: ["starter"] }] }];
  await assert.rejects(
    context.requestLeague({}, region, 10, { ...leagueOptions(), build: "1234567890" }),
    /无法自动准备/,
  );
  assert.deepEqual(applied.map(({ code }) => code), ["bundle-required"]);
});

function leagueControllerContext(stored = {}, overrides = {}, existingContext) {
  const data = require("../battle-data.js");
  const context = Object.assign(existingContext ?? vm.createContext({}), {
    self: {
      ...existingContext?.self,
      PokecatchBattleData: data,
      PokecatchLeagueModel: require("../league-model.js"),
      PokecatchLegendController: require("../legend-controller.js"),
    },
    leagueStorage: {
      get: async key => ({ [key]: stored[key] }),
      set: async patch => Object.assign(stored, structuredClone(patch)),
    },
    gameBuild: () => "1234567890",
    computeLeagueScan: async () => ({}),
    computeLeagueRegion: async () => ({}),
    renderLeagueIfOpen: () => {},
    ...overrides,
  });
  const start = content.indexOf("const leagueModel =");
  assert.ok(start >= 0, "league controller instance must exist");
  vm.runInContext(content.slice(start, content.indexOf("const legendModel", start))
    + "\nglobalThis.controller = leagueController;", context);
  return { context, controller: context.controller };
}

test("wiring：四天王重复扫描复用当前阶，通关后只计算新的阶数", async () => {
  let save = { adv: { unlocked: 1000, badges: ["Forêt"] }, team: ["starter"],
    mons: [{ uid: "starter", id: 445, level: 100 }] };
  let generated = 0;
  const fixture = leagueScanContext({
    leaguePanelOpen: () => true,
    readSave: () => save,
    sendBgMessage: async ({ request, runId }) => {
      const [{ region, tier, generate }] = request.regions;
      const entry = { order: [generate ? `recommend-${++generated}` : "starter"], seeds: 10, clears: 10 };
      fixture.client.handleMessage({ type: "underground:progress", runId, progress: {
        stage: "league", region, tier, teamIndex: 0, teamTotal: 1, result: entry,
      } });
      return { ok: true, result: { results: { [region]: [entry] } } };
    },
  });
  const { context, requests } = fixture;
  const { controller } = leagueControllerContext({}, {
    computeLeagueScan: context.computeLeagueScan,
    computeLeagueRegion: context.computeLeagueRegion,
  }, context);
  controller.setRegion("unova");
  controller.updateSave(save);
  await context.refreshLeague();
  await controller.evaluate("unova", 1);
  await context.refreshLeague();
  assert.deepEqual(requests.map(({ request }) => Array.from(request.regions, ({ region, tier, generate }) =>
    [region, tier, generate])), [[["unova", 1, "client"]], [["unova", 1, undefined]]]);
  const refreshed = controller.snapshot().resultsByTier.unova[1];
  assert.equal(refreshed.teams[0].order[0], "recommend-1");
  assert.equal(refreshed.current.order[0], "starter");
  await controller.evaluate("unova", 1);
  assert.equal(requests.length, 2);
  save = { ...save, eliteLeague: { unova: { t: 1 } } };
  await context.refreshLeague();
  assert.equal(requests[2].request.regions[0].tier, 2);
  assert.equal(controller.snapshot().resultsByTier.unova[1].teams[0].order[0], "recommend-1");
});

test("wiring：联盟控制器隔离设置并限制种子和候选数", async () => {
  const stored = { leagueSettings: { seeds: 99, candidates: 6, region: "unova" }, legendSettings: { seeds: 20, candidates: 5 } };
  const { controller } = leagueControllerContext(stored);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual({ ...controller.snapshot().settings }, { seeds: 60, candidates: 3, region: "unova", sort: "region" });
  controller.setSeeds(1);
  controller.setCandidates(8);
  controller.setRegion("kanto");
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual({ ...controller.snapshot().settings }, { seeds: 10, candidates: 3, region: "kanto", sort: "region" });
  assert.deepEqual(stored.leagueSettings, { seeds: 10, candidates: 3, region: "kanto" });
  assert.deepEqual(stored.legendSettings, { seeds: 20, candidates: 5 });
  controller.setCandidates(-3);
  assert.equal(controller.snapshot().settings.candidates, 1);
  controller.setCandidates("invalid");
  assert.equal(controller.snapshot().settings.candidates, 1);
});

test("wiring：联盟缓存保留完整 runs，种子变化重算，模拟环境变化使缓存失效", async () => {
  const stored = {};
  const baseSave = { adv: { badges: ["Forêt", "Maître Unys"] } };
  let calls = 0;
  let evaluations = 0;
  const runs = Array.from({ length: 10 }, () => ({
    cleared: true, battlesWon: 6, furthest: 6, worstHp: 0.5, avgHp: 0.75, turns: 12,
  }));
  const result = { tier: 1, teams: [{ order: ["starter"], seeds: 10, clears: 10,
    worstHp: 0.5, avgHp: 0.75, mostCommonFurthest: 6, runs }] };
  const overrides = {
    computeLeagueScan: async (_save, settings, _publish, { cached }) => {
      if (Array.isArray(cached.unova?.teams)) return cached;
      calls++;
      return { unova: { ...cached.unova, ...result, teams: result.teams.map(team => ({
        ...team, seeds: settings.seeds, clears: settings.seeds,
        runs: Array.from({ length: settings.seeds }, () => runs[0]),
      })) } };
    },
    computeLeagueRegion: async () => {
      evaluations++;
      return { current: { ...result.teams[0], source: "active" } };
    },
  };
  const { controller } = leagueControllerContext(stored, overrides);
  await new Promise(resolve => setImmediate(resolve));
  controller.updateSave(baseSave);
  assert.equal(controller.snapshot().status, "idle");
  assert.equal(calls, 0);
  await controller.scan();
  assert.equal(Object.hasOwn(controller.snapshot().results.unova, "current"), false);
  await controller.evaluate("unova", 1);
  assert.equal(evaluations, 1);
  assert.equal(controller.snapshot().results.unova.current.source, "active");
  await controller.evaluate("unova", 1);
  assert.equal(evaluations, 1);
  assert.equal(controller.snapshot().results.unova.teams[0].worstHp, 0.5);
  assert.equal(controller.snapshot().resultsByTier.unova[1].teams[0].runs[0].furthest, 6);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stored.leagueCacheV1.entries.length, 1);
  assert.equal(stored.legendCacheV1, undefined);
  const restored = leagueControllerContext(stored, overrides).controller;
  restored.updateSave(baseSave);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(restored.snapshot().status, "ready");
  assert.deepEqual(restored.snapshot().results.unova.teams[0].runs, runs);
  assert.deepEqual(restored.snapshot().results.unova.current.runs, runs);
  assert.equal(restored.snapshot().results.unova.teams[0].avgHp, 0.75);
  await restored.scan();
  assert.equal(calls, 1);
  restored.setSeeds(11);
  await restored.scan();
  assert.equal(calls, 2);
  for (const save of [
    { eliteLeague: { unova: { t: 1 } } },
    { adv: { league: { reg: "unova", tier: 2, team: ["new"] } } },
    { adv: { badges: ["Forêt"] } },
    { travel: { to: ["johto"] } },
  ]) {
    assert.equal(restored.updateSave(baseSave).stale, false);
    assert.equal(restored.updateSave({ ...baseSave, ...save, adv: { ...baseSave.adv, ...save.adv } }).stale, true,
      JSON.stringify(save));
  }
  let contextOptions;
  leagueControllerContext({}, {
    self: {
      PokecatchBattleData: {},
      PokecatchLeagueModel: { create: () => ({
        targets: () => [], simulationSignature: (_save, asOf) => `environment:${asOf}`,
        signature: () => "unchanged",
      }) },
      PokecatchLegendController: { create: options => { contextOptions = options; return {}; } },
    },
  });
  assert.match(contextOptions.signature({}, 123).key, /1234567890:environment:123/);
  assert.notEqual(contextOptions.signature({}, 123).key, contextOptions.signature({}, 456).key);
  assert.equal(contextOptions.signature({}, 123).parts["游戏版本"], "1234567890");
});

test("wiring：联盟渲染实时队伍与警告且刷新隔离，不自动扫描或触发其他标签", async () => {
  let scans = 0;
  const models = [];
  const actions = [];
  const fixture = leagueScanContext({
    screen: "recommend", recommendTab: "candy", lastRecommendHtml: "", dexRegions: {},
    shadow: { querySelector: () => ({
      querySelector: () => null, querySelectorAll: () => [], innerHTML: "", scrollTop: 0,
    }) },
    leagueController: {
      updateSave() { return this.snapshot(); }, scan: async () => { scans++; return { status: "ready" }; },
      evaluate: async (region, tier) => { actions.push(["evaluate", region, tier]); return { status: "ready" }; },
      recommend: async (region, tier) => { actions.push(["recommend", region, tier]); return { status: "ready" }; },
      snapshot: () => ({ status: "computing", settings: { region: "unova" }, targets: [{ region: "kanto" }, { region: "unova" }] }),
    },
    readSave: () => ({ team: [] }),
    renderLeagueIfOpen: () => {},
    components: { recommendPanel: model => { models.push(model); return "league"; } },
    stopRecommendSpinner: () => {},
    startRecommendSpinner: () => assert.fail("league must not start candy spinner"),
  });
  await fixture.context.refreshLeague();
  await fixture.context.refreshLeagueRegion("kanto", 1, true);
  assert.equal(scans, 0);
  assert.deepEqual(actions, []);
  fixture.context.recommendTab = "league";
  fixture.context.recommendPositions = new Map();
  fixture.context.updateTeamActivity = () => {};
  vm.runInContext(content.slice(content.indexOf("function renderRecommend(save,"), content.indexOf("function openGameTab(")), fixture.context);
  const liveSave = { team: ["starter"] };
  fixture.context.leagueModel.currentTeam = (save, region) => {
    assert.equal(region, "unova");
    return { source: "league", team: save.team, warnings: save.team.length ? [] : ["removed"] };
  };
  fixture.context.renderRecommend(liveSave);
  assert.equal(scans, 0);
  assert.equal(models[0].tab, "league");
  assert.equal(models[0].targets.length, 1);
  assert.equal(models[0].targets[0].region, "unova");
  assert.deepEqual(models[0].currentTeams.unova, { source: "league", team: ["starter"], warnings: [] });
  fixture.context.renderRecommend({ team: [] });
  assert.deepEqual(models[1].currentTeams.unova, { source: "league", team: [], warnings: ["removed"] });
  await fixture.context.refreshLeague();
  assert.equal(scans, 1);
  await fixture.context.refreshLeagueRegion("unova", 2, true);
  await fixture.context.refreshLeagueRegion("kanto", 1, false);
  assert.deepEqual(actions, [["evaluate", "unova", 2], ["recommend", "kanto", 1]]);
  const tick = content.slice(content.indexOf("function tick()"), content.indexOf('if (document.readyState === "loading")'));
  const tabClick = content.slice(content.indexOf('const recTab = target.closest("[data-rec-tab]")'), content.indexOf("const underCompare"));
  for (const code of [tick, tabClick]) assert.doesNotMatch(code, /refreshLeague|leagueController\.scan\(/);
});

test("wiring：队伍推荐入口、手动刷新与加载顺序", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("battle-data.js") >= 0);
  assert.ok(scripts.indexOf("battle-data.js") < scripts.indexOf("battle-model.js"));
  assert.ok(scripts.indexOf("battle-model.js") < scripts.indexOf("recommend.js"));
  assert.ok(scripts.indexOf("recommend-controller.js") < scripts.indexOf("content.js"));
  assert.ok(scripts.indexOf("team-fill.js") > scripts.indexOf("recommend-controller.js"));
  assert.ok(scripts.indexOf("team-fill.js") < scripts.indexOf("content.js"));
  assert.match(content, /show-recommend/);
  assert.match(content, /screen === "recommend"/);
  assert.match(content, /data-rec-refresh/);
  assert.match(content, /recommendController\.refresh/);
  assert.match(content, /PokecatchRecommend\.create\(\{[\s\S]*?data:\s*self\.PokecatchBattleData/);
  assert.match(content, /renderRecommend\(changed \? parseSave\(text\) : lastSave\)/);
  assert.match(content, /#d9a8ff/);
  assert.match(content, /\.rh-hb\.candy/);
  assert.match(content, /\.rh-hb\.bloc/);
  assert.match(content, /pokecatch-egg-lens-recommend-context-v2/);
  assert.match(content, /\.bb-got img/);
  assert.match(content, /openRaidHomeForRecommend/);
  assert.match(content, /openGameTab\("raid"\)/);
  assert.match(content, /#tabs \[data-screen="\$\{name\}"\]/);
  assert.match(content, /data-rec-current-refresh/);
  assert.match(content, /recommender\.current/);
  assert.match(content, /refreshCurrent/);
  assert.match(content, /data-rec-tab/);
  assert.match(content, /data-rec-fill/);
  assert.match(content, /PokecatchTeamFill\.plan/);
  assert.match(content, /#evt-pick/);
  assert.match(content, /data-cr-team/);
  assert.match(content, /data-bb-team/);
  assert.match(content, /#recommend-toast/);
  assert.match(content, /showRecommendToast/);
  assert.match(styles, /\.recommend-slot\{[^}]*overflow-y:auto/);
  assert.match(styles, /\.rec-toast\{/);
  assert.doesNotMatch(content, /renderRecommend\([^)]*\)\s*\{[^}]*recommendController\.refresh/s);
});

test("wiring：队伍页在地下通道 tab 读取已出发队伍", () => {
  assert.match(content, /case "show-recommend": showScreen\("recommend"\)/);
  assert.doesNotMatch(content, /show-underground-progress|renderUndergroundProgress/);
  assert.match(content, /if \(recommendTab === "under"\) \{\s*const squads = self\.PokecatchUndergroundProgress\.read\(save\)/);
  assert.doesNotMatch(content, /fillUnderTeam|readUnderDomTeam|PokecatchBattleEngine/);
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.includes("underground-progress.js"));
  assert.ok(scripts.indexOf("underground-progress.js") < scripts.indexOf("content.js"));
  assert.ok(!scripts.includes("underground.js"));
  assert.ok(!scripts.includes("battle-engine.js"));
});

test("wiring：地下模拟从面板发给本机，并校验页面客户端版本", () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(manifest.permissions.includes("nativeMessaging"));
  assert.ok(scripts.includes("underground-request.js"));
  assert.ok(scripts.indexOf("underground-request.js") < scripts.indexOf("content.js"));
  assert.match(content, /function gameBuild\(\)/);
  assert.match(content, /PokecatchUndergroundRequest\.pageBuild\(Array\.from\(document\.scripts/);
  assert.match(content, /simulationClientOf\(\)/);
  assert.match(content, /client\.request\(\{/);
  assert.match(content, /target\.closest\("\[data-under-predict\]"\)/);
  assert.match(content, /target\.closest\("\[data-under-compare\]"\)/);
  assert.match(content, /self\.PokecatchBattleData\.pokemon\[id\]\?\.name \|\| engine\.nameOf\(id\)/);
  assert.match(content, /const expedition = expeditionAt\(save, bay\)/);
  const remaining = content.slice(content.indexOf("async function predictRemainingUnderground"),
    content.indexOf("async function openUndergroundSetup"));
  assert.match(remaining, /onProgress: progress =>/);
});

test("wiring：缺少当前游戏脚本时进入自动准备状态，失败后才保留手动入口", async () => {
  let build = "1234567890";
  let status = { ok: true, installed: true, progress: true, ready: false };
  const context = vm.createContext({
    undergroundPanelOpen: () => true,
    undergroundSetupChecking: false,
    undergroundSetupState: null,
    undergroundSetupFailedBuild: null,
    undergroundPlanMessage: "",
    undergroundReports: new Map(),
    gameBuild: () => build,
    sendBgMessage: async () => status,
    readSave: () => ({}),
    renderRecommend: () => {},
  });
  const start = content.indexOf("async function refreshUndergroundSetup(");
  const end = content.indexOf("async function predictUnderground(", start);
  vm.runInContext(content.slice(start, end), context);

  await context.refreshUndergroundSetup();
  assert.equal(context.undergroundSetupState, "auto");
  assert.equal(context.undergroundSetupFailedBuild, null);

  context.applyUndergroundResponse({
    ok: false, code: "bundle-required", error: "无法自动准备当前游戏版本",
  });
  assert.equal(context.undergroundSetupState, "prepare");
  assert.equal(context.undergroundSetupFailedBuild, build);

  await context.refreshUndergroundSetup();
  assert.equal(context.undergroundSetupState, "prepare");

  build = "abcdef1234";
  await context.refreshUndergroundSetup();
  assert.equal(context.undergroundSetupState, "auto");
  assert.equal(context.undergroundSetupFailedBuild, null);

  context.undergroundSetupState = "prepare";
  context.undergroundSetupFailedBuild = build;
  context.applyUndergroundResponse({ ok: false, code: "setup-required" });
  assert.equal(context.undergroundSetupState, "missing");
  assert.equal(context.undergroundSetupFailedBuild, null);

  context.undergroundSetupState = "prepare";
  context.undergroundSetupFailedBuild = build;
  status = { ok: true, installed: true, progress: true, ready: true };
  await context.refreshUndergroundSetup();
  assert.equal(context.undergroundSetupState, "ready");
  assert.equal(context.undergroundSetupFailedBuild, null);

  build = null;
  context.undergroundSetupState = "ready";
  status = { ok: true, installed: true, progress: true, ready: false };
  await context.refreshUndergroundSetup();
  assert.equal(context.undergroundSetupState, "check");
});

test("地下单槽快速预览保留相同输入的完整结果，换 Box 后重新发起短算", async () => {
  const { context } = undergroundJobContext();
  context.self.PokecatchUndergroundRequest = require("../underground-request.js");
  const save = { mons:[{ id:1, uid:"synthetic", level:100, rank:0 }] };
  context.readSave = () => save;
  const calls = [];
  context.simulationClientOf = () => ({ request:async ({ request }) => {
    calls.push(!!request.preview);
    return { ok:true, result:{ theme:"flooded", preview:!!request.preview, seeds:Array(request.preview ? 5 : 40) } };
  } });
  await context.predictUnderground();
  await context.predictUnderground(true);
  assert.equal(context.undergroundReports.get(2).result.seeds.length,40);
  save.mons[0].rank = 1;
  await context.predictUnderground(true);
  assert.deepEqual(calls,[false,true]);
  assert.equal(context.undergroundReports.get(2).result.seeds.length,5);
});
