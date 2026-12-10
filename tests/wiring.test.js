const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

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
  assert.match(styles, /\.hunt-node-cell\[data-shiny="true"\]/);
  assert.match(styles, /\.hunt-node-cell\[data-type="trainer"\]/);
  assert.match(styles, /\.hunt-node-cell\[data-status="unseen"\]/);
  assert.match(styles, /\.hunt-node-cell\[data-open="true"\]/);
  assert.match(styles, /\.hunt-node-detail/);
  assert.match(styles, /\.hunt-rate-opt\[data-active="true"\]/);
  assert.match(styles, /\.hunt-next-advice/);
  assert.match(styles, /\.hunt-next-rec/);
  assert.match(content, /huntExpandedKey/);
  assert.match(content, /nextShinyAdvice/);
  assert.match(content, /\.hunt-node-cell/);
  assert.match(styles, /\.hunt-tag/);
  assert.match(styles, /\.hunt-tag\[data-kind="current"\]/);
  assert.match(styles, /\.hunt-tag\[data-kind="next"\]/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});

test("wiring：巡猎卡片用整圈状态边框，进度轮廓不覆盖闪光", () => {
  for (const [status, color] of Object.entries({
    unseen: "#8fb3ff",
    seen: "#ffb37a",
    caught: "#6f9a7a",
    shiny: "#ffc24a",
  })) {
    const selector = new RegExp(`\\.hunt-node-cell\\[data-status="${status}"\\]\\{([^}]*)\\}`);
    const rule = styles.match(selector);
    assert.ok(rule, `缺少 ${status} 状态边框`);
    assert.match(rule[1], new RegExp(`border-color:${color}(?:;|$)`));
    assert.doesNotMatch(rule[1], /border-(?:top|right|bottom|left)-color/);
  }
  assert.match(styles, /\.hunt-node-cell\[data-shiny="true"\]\{[^}]*border-color:#ffc24a/);
  assert.match(styles, /\.hunt-node-cell\[data-past="true"\]\{[^}]*background:/);
  assert.match(styles, /\.hunt-node-cell\[data-current="true"\]\{[^}]*outline:/);
  assert.match(styles, /\.hunt-node-cell\[data-next="true"\]\{[^}]*outline:/);
  assert.doesNotMatch(styles, /\.hunt-node-cell\[data-current="true"\][^{]*\{[^}]*border-(?:top|right|bottom|left|)-?color/);
  assert.doesNotMatch(styles, /\.hunt-node-cell\[data-next="true"\][^{]*\{[^}]*border-(?:top|right|bottom|left|)-?color/);
  assert.match(styles, /\.hunt-tag\[data-kind="past"\]/);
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
  assert.match(content, /dexStatus === "forms"/);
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
  assert.match(content, /requestModel\.pageBuild\(Array\.from\(document\.scripts/);
  assert.match(content, /sendBgMessage\(\{ type: "underground:predict", request:/);
  assert.match(content, /target\.closest\("\[data-under-predict\]"\)/);
  assert.match(content, /self\.PokecatchBattleData\.pokemon\[id\]\?\.name \|\| engine\.nameOf\(id\)/);
  assert.match(content, /const expedition = expeditionAt\(save, bay\)/);
});
