const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const content = fs.readFileSync("content.js","utf8");

test("队伍面板启用预览和手动养成，公共模块先于使用方加载", () => {
  const scripts = require("../manifest.json").content_scripts[0].js;
  const training = scripts.indexOf("training.js");
  assert.ok(training >= 0 && training < scripts.indexOf("recommend.js"));
  assert.ok(scripts.indexOf("training-controller.js") > training);
  assert.ok(scripts.indexOf("training-controller.js") < scripts.indexOf("content.js"));
  assert.match(content, /target\.closest\("\[data-training\]"\)/);
  assert.match(content, /target\.closest\("\[data-team-preview\]"\)/);
});

function harness(tab) {
  const save = { mons:[{ id:94, uid:"ghost", level:80 }], under:{ next:["dark"] } };
  const requests = [];
  const teamJobCenter = require("../team-job-center.js").create();
  const training = require("../training-controller.js");
  const result = { base: 0, level:[], rank:[], n:10 };
  const self = {
    PokecatchTrainingController:training, PokecatchTraining:require("../training.js"),
    PokecatchWildData:require("../dex-wild-data.js"), PokecatchBattleData:require("../battle-data.js"),
    PokecatchUndergroundProgress:{ read:()=>[] }, PokecatchUndergroundRequest:require("../underground-request.js"),
  };
  const context = vm.createContext({
    self, teamJobCenter, recommendTab:tab, screen:"recommend", readSave:()=>save, localDayKey:()=>"today",
    gameBuild:()=>"2c1dc664ea", renderTeamIfOpen() {}, applyUndergroundResponse() {}, dexRegions:{ kanto:"关都" },
    legendModel:{ simulationSignature:()=>"leg", rotationKey:()=>"boss", targets:()=>[{zone:250,nextTier:2,maxTier:6,boss:250}] },
    leagueModel:{ simulationSignature:()=>"lea", targets:()=>[{region:"kanto",nextTier:2,maxTier:5,members:[1]}] },
    undergroundPredictionModel:()=>({ bay:0, theme:"dark", start:25, key:"under" }),
    readRecommendContext:()=>({ save, candy:{ canRecommend:true, day:"today", type:"water" }, bloc:{ canRecommend:true,day:"today",boss:1 } }),
    recommendSignature:()=>"today",
    simulationClientOf:()=>({ request:async ({ request })=>{requests.push(request); return {ok:true,result};} }),
    recommender:{ training:async (box, mode, context, options)=>{
      requests.push({ tab:mode, day:context.day, rarity:options.tierOf(box.mons[0]), tiers:options.tiers });
      return result;
    } },
  });
  const segment = (a,b) => content.slice(content.indexOf(a),content.indexOf(b,content.indexOf(a)));
  vm.runInContext(segment("async function runTeamJob(","function applyTeamFocus(") +
    segment("const trainingControllers =", "let towerController;"),context);
  return { context,save,requests,teamJobCenter };
}

for (const tab of ["legend","league","under","candy","bloc"]) {
  test(tab + " 按需分析仅触发一次，未满级个体变化后重算，训练结果不能填入", async () => {
    const { context,save,requests,teamJobCenter } = harness(tab);
    const target = tab === "legend" ? "250" : tab === "league" ? "kanto" : "";
    const run = () => context.refreshTraining(target,target ? 2 : 0);
    assert.equal(requests.length,0);
    await run();
    assert.equal(teamJobCenter.forTab(tab).status,"succeeded",teamJobCenter.forTab(tab).error);
    await run();
    assert.equal(requests.length,1);
    assert.equal(requests[0].tab,tab);
    if (target) {
      assert.equal(requests[0].mode,"training");
      assert.equal(requests[0].tier,2);
      assert.equal(requests[0].seeds,10);
      assert.equal(requests[0].zone ?? requests[0].region,tab==="legend" ? 250 : "kanto");
    } else if (tab === "under") {
      assert.equal(requests[0].theme,"dark");
      assert.equal(requests[0].start,25);
    } else {
      assert.equal(requests[0].day,"today");
      assert.ok(requests[0].rarity);
    }
    save.mons[0].level++;
    assert.equal(context.trainingView(tab,save).status,"stale");
    await run();
    assert.equal(requests.length,2);
    assert.equal(save.mons[0].level,81);
    assert.equal(context.trainingView(tab,save).result.team,undefined);
  });
}

test("传说与四天王的养成对比使用选定的更高阶", async () => {
  for (const [tab, target] of [["legend", "250"], ["league", "kanto"]]) {
    const { context, requests } = harness(tab);
    await context.refreshTraining(target, 5);
    assert.equal(requests[0]?.tier, 5);
  }
});

test("已出发的槽按下一次派遣设置养成，不借用本趟主题或起始层", async () => {
  const { context, save, requests } = harness("under");
  context.undergroundPredictionModel = () => ({ occupied:true, bay:0, theme:"dark", start:1, key:"active" });
  context.undergroundSlotStart = () => 25;
  save.under.next = ["crystal"];
  await context.refreshTraining("",0);
  assert.equal(requests[0].theme,"crystal");
  assert.equal(requests[0].start,25);
  assert.match(context.trainingView("under",save).dispatch,/结晶洞窟.*25 层/);
  save.under.next = ["dark"];
  assert.equal(context.trainingView("under",save).status,"stale");
});

test("本地只加载旧版队伍模块时，仍能浏览推荐页", () => {
  const context = vm.createContext({ self:{}, recommendTab:"candy", teamJobCenter:require("../team-job-center.js").create(),
    shadow:{ querySelector:()=>({}) }, recommendModel:()=>({ tab:"candy" }),
    components:{ recommendPanel:model=>{ assert.equal(model.training,undefined); return "old"; } },
    lastRecommendHtml:"old", stopRecommendSpinner(){}, updateTeamActivity(){} });
  const from = content.indexOf("const trainingControllers =");
  const render = content.indexOf("function renderRecommend(save,");
  vm.runInContext(content.slice(from,content.indexOf("let towerController;",from)) +
    content.slice(render,content.indexOf("function filterTeamTargets(",render)),context);
  context.renderRecommend({ mons:[] });
});
