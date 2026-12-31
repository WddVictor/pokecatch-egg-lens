(function () {
  if (window.__pokecatchEggLens) return;
  window.__pokecatchEggLens = true;

  const engine = self.PokecatchEggEngine.create(self.PokecatchEggData);
  const dex = self.PokecatchDexPlanner.create(self.PokecatchEggData);
  const acquisition = self.PokecatchDexAcquisition.create(self.PokecatchEggData.pokemon);
  const roam = self.PokecatchRoam.create({
    pokemon: self.PokecatchEggData.pokemon,
    chapters: self.PokecatchDexSourceData.chapters,
  });
  const pacing = self.PokecatchRoamPacing;
  let pacingState = pacing.load(localStorage, Date.now());
  const quest = self.PokecatchQuest.create({
    data: self.PokecatchEggData,
    chapters: self.PokecatchDexSourceData.chapters,
    regions: self.PokecatchEggEngine.REGIONS,
    questData: self.PokecatchQuestData,
    eggCapacity: (save, now) => engine.eggCapacity(save, { ...eggClientOptions(), now }),
  });
  const forms = self.PokecatchDexForms.create({
    data: self.PokecatchEggData,
    wildData: self.PokecatchWildData,
    questData: self.PokecatchQuestData,
  });
  const dexPaths = self.PokecatchDexPaths.create({
    data: self.PokecatchEggData,
    regions: self.PokecatchEggEngine.REGIONS,
    acquisition,
    forms,
    wildData: self.PokecatchWildData,
    noEgg: self.PokecatchEggEngine.NO_EGG,
    lays: self.PokecatchEggEngine.LAYS,
  });
  const dexModel = self.PokecatchDexChecklist.create({
    data: self.PokecatchEggData,
    regions: self.PokecatchEggEngine.REGIONS,
    planner: dex,
    acquisition,
    roam,
    paths: dexPaths,
    forms,
    quest,
  });
  const pokemonData = self.PokecatchEggData.pokemon;
  const hunt = self.PokecatchHunt.create({
    qs: self.PokecatchEggEngine.qs,
    regions: self.PokecatchEggEngine.REGIONS,
    chapters: self.PokecatchDexSourceData.chapters,
    habitats: self.PokecatchHabitatData,
    pokemon: pokemonData,
    evolutions: self.PokecatchEggData.evolutions,
    wildModel: self.PokecatchWildModel,
    wildData: self.PokecatchWildData,
  });
  const nodeHistory = self.PokecatchHuntNodeHistory.create();
  const dexRegions = self.PokecatchDexAcquisition.REGION_NAMES;
  const loopModel = self.PokecatchLoopChapters.create({
    chapters: self.PokecatchDexSourceData.chapters,
    wildChapters: self.PokecatchWildData.chapters,
    regionNames: dexRegions,
  });
  const chapterRestart = self.PokecatchChapterRestart;
  const view = self.PokecatchEggView;
  const components = self.PokecatchEggComponents.create(view);
  const battleModel = self.PokecatchBattleModel.create(self.PokecatchBattleData);
  let saveSignature;
  const saveSignatureOf = () => saveSignature
    ??= self.PokecatchSaveSignature?.create({ data: self.PokecatchBattleData }) ?? null;
  let simulationClient;
  const simulationClientOf = () => simulationClient
    ??= self.PokecatchSimulationClient?.create({ send: sendBgMessage }) ?? null;
  const recommender = self.PokecatchRecommend.create({
    data: self.PokecatchBattleData,
    battle: battleModel,
    regions: self.PokecatchEggEngine.REGIONS,
    gameBuild,
  });
  const recommendController = self.PokecatchRecommendController.create({
    compute: async (context, { preview = false } = {}) => {
      const { candy: candyContext, bloc: blocContext } = context;
      const [candy, bloc] = await Promise.all([
        candyContext.canRecommend
          ? recommender.candy(context.save, { ...candyContext, floor: 1 })
          : Promise.resolve({ ok: false, reason: candyContext.blockedReason || "no-day" }),
        blocContext.canRecommend
          ? recommender.bloc(context.save, blocContext, { preview })
          : Promise.resolve({ ok: false, reason: blocContext.blockedReason || "no-day" }),
      ]);
      return { candy, bloc };
    },
    signature: recommendSignature,
  });
  const leagueStorage = typeof chrome !== "undefined" && chrome.storage?.local;
  const leagueModel = self.PokecatchLeagueModel.create({ data: self.PokecatchBattleData });
  const leagueController = (() => {
    const tiers = {};
    const candidatesOf = value => {
      const number = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
      return Number.isFinite(number) ? Math.max(1, Math.min(3, Math.trunc(number))) : value;
    };
    const resultOf = (result, encode) => {
      const teamOf = entry => {
        if (!entry) return entry;
        const { runs, leagueRuns, ...rest } = entry;
        return encode
          ? { ...rest, ...(Array.isArray(runs) ? { leagueRuns: runs } : {}) }
          : { ...rest, ...(Array.isArray(leagueRuns) ? { runs: leagueRuns } : {}) };
      };
      return {
        ...result,
        ...(Array.isArray(result?.teams) ? { teams: result.teams.map(teamOf) } : {}),
        ...(Object.hasOwn(result, "current") ? { current: teamOf(result.current) } : {}),
      };
    };
    const resultsOf = (results, encode) => Object.fromEntries(Object.entries(results || {})
      .map(([region, result]) => [region, resultOf(result, encode)]));
    const publishTo = publish => (progress, partial) => publish(progress, partial && resultsOf(partial, true));
    const controller = self.PokecatchLegendController.create({
      targets: leagueModel.targets,
      evaluationSignature: leagueModel.evaluationSignature,
      retainHistory: true,
      signature: (save, asOf) => {
        const at = asOf ?? Date.now();
        const build = gameBuild();
        return {
          key: `${build}:${leagueModel.simulationSignature(save, at)}`,
          parts: { "游戏版本": build, ...(leagueModel.simulationParts?.(save, at) || {}) },
        };
      },
      computeScan: async (save, settings, publish, options) => resultsOf(await computeLeagueScan(save, settings,
        publishTo(publish), { ...options, cached: resultsOf(options.cached, false) }), true),
      computeZone: async (save, region, tier, settings, publish, options) => resultOf(
        await computeLeagueRegion(save, region, tier, settings, publishTo(publish), options), true),
      storage: leagueStorage ? {
        get: async () => {
          const stored = (await leagueStorage.get("leagueSettings"))?.leagueSettings;
          return { legendSettings: stored && { ...stored, candidates: candidatesOf(stored.candidates) } };
        },
        update: async (field, value) => {
          const stored = (await leagueStorage.get("leagueSettings"))?.leagueSettings;
          await leagueStorage.set({ leagueSettings: { ...stored, [field]: value } });
        },
      } : undefined,
      cache: leagueStorage ? {
        load: async () => (await leagueStorage.get("leagueCacheV1"))?.leagueCacheV1,
        save: data => leagueStorage.set({ leagueCacheV1: data }),
      } : undefined,
      onChange: renderLeagueIfOpen,
    });
    const snapshotOf = snapshot => ({
      ...snapshot,
      tiers: { ...tiers },
      results: resultsOf(snapshot.results, false),
      resultsByTier: Object.fromEntries(Object.entries(snapshot.resultsByTier || {})
        .map(([region, tiers]) => [region, resultsOf(tiers, false)])),
    });
    const methods = Object.fromEntries(Object.entries(controller).map(([name, method]) => [name, (...args) => {
      if (name === "setCandidates") args[0] = candidatesOf(args[0]);
      const result = method(...args);
      return result?.then ? result.then(snapshotOf) : snapshotOf(result);
    }]));
    return { ...methods, readProgress: controller.readProgress, setTier: (region, tier) => { tiers[region] = tier; } };
  })();
  const legendModel = self.PokecatchLegendModel.create({
    data: self.PokecatchBattleData,
    battle: battleModel,
  });
  const legendStorage = typeof chrome !== "undefined" && chrome.storage?.local;
  const legendController = self.PokecatchLegendController.create({
    targets: legendModel.targets,
    matchesRegion: legendModel.matchesRegion,
    evaluationSignature: legendModel.evaluationSignature,
    signature: (save, asOf, rows) => {
      const build = gameBuild();
      const rotation = legendModel.rotationKey(rows);
      return {
        key: `${build}:${legendModel.simulationSignature(save, asOf)}${rotation}`,
        parts: {
          "游戏版本": build,
          ...legendModel.simulationParts(save, asOf),
          ...(rotation ? { "首领轮换": rotation } : {}),
        },
      };
    },
    computeScan: computeLegendScan,
    computeZone: computeLegendZone,
    storage: legendStorage ? {
      get: key => legendStorage.get(key),
      update: (field, value) => sendBgMessage({ type: "legend:setting", field, value }),
    } : undefined,
    cache: legendStorage ? {
      load: async () => {
        const stored = (await legendStorage.get("legendCacheV1"))?.legendCacheV1;
        if (!Array.isArray(stored?.entries)) return stored;
        return { ...stored, entries: stored.entries.map(entry => {
          if (entry.result?.current !== null || !Array.isArray(entry.result.teams)
            || Object.hasOwn(entry.result, "warnings")) return entry;
          const { current, ...result } = entry.result;
          return { ...entry, result };
        }) };
      },
      save: data => legendStorage.set({ legendCacheV1: data }),
    } : undefined,
    onChange: renderLegendIfOpen,
  });

  const EGG_ART = components.assetUrl("egg").replace(/["\\]/g, "\\$&");
  const STYLES = (self.PokecatchEggStyles || "").replace("__EGG_LENS_EGG__", () => EGG_ART);
  const SAVE_KEY = window.POKECATCH_EGG_LENS_TEST_SAVE_KEY || "gachamon-save-v1";
  const POLL_MS = 2000;
  const ROAM_TARGET_KEY = "pokecatch-egg-lens-roam-target";
  const ROAM_POLL_MS = 5000;
  const ROAM_CONFIRM_POLLS = 1;
  const ROAM_RESTART_DELAY = 2500;
  const ROAM_CONFIG_KEY = "pokecatch-egg-lens-roam-config";
  const HUNT_TARGET_KEY = "pokecatch-egg-lens-hunt-target";
  const HUNT_PACE_KEY = "pokecatch-egg-lens-hunt-pace";
  const HUNT_PACE_MS = 10000;
  const HUNT_PACE_KEEP = 60;
  const HUNT_REFRESH_MS = 500;
  const HUNT_OBSERVE_DEBOUNCE_MS = 120;
  const HUNT_PHASE_NAMES = { morning: "早晨", day: "白天", night: "夜晚" };
  const HUNT_WEATHER_NAMES = {
    rain: "雨天", storm: "雷雨", snow: "下雪", blizzard: "暴风雪", sun: "晴天",
    ash: "火山灰", sand: "沙暴", fog: "雾天", wind: "起风", gale: "强风", breeze: "微风",
  };
  const HUNT_SEASON_NAMES = { spring: "春季", summer: "夏季", autumn: "秋季", winter: "冬季" };
  const HUNT_ITEM_NAMES = {
    "berry-oran": "橙橙果",
    "berry-pecha": "桃桃果",
    "berry-sitrus": "文柚果",
    "cheri-berry": "樱子果",
    "bluk-berry": "墨莓果",
    "pomeg-berry": "榴石果",
    "razz-berry": "蔓莓果",
    "golden-razz-berry": "金色蔓莓果",
    "nanab-berry": "蕉香果",
    "enigma-berry": "谜芝果",
    "pinap-berry": "凤梨果",
    "lansat-berry": "枝荔果",
    "starf-berry": "星桃果",
    "rowap-berry": "雾莲果",
    "belue-berry": "靛莓果",
    "rare-candy": "神奇糖果",
    money: "金钱",
    stone: "进化石",
    "adamant-orb": "金刚宝珠",
    "lustrous-orb": "白玉宝珠",
  };
  const huntItemName = (key) => HUNT_ITEM_NAMES[key] || String(key || "");
  const extensionVersion = (() => {
    try {
      return typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getManifest
        ? chrome.runtime.getManifest().version || ""
        : "";
    } catch (error) {
      return "";
    }
  })();
  const HUNT_CAVEAT = "基础形态确定；最终形态按阶段概率随机。";
  const HUNT_CAVEAT_WEATHER_UNKNOWN =
    "基础形态确定（天气未知时按无天气估算）；最终形态按阶段概率随机。";
  const HUNT_CAVEAT_ESTIMATE =
    "基础形态确定；最终形态按阶段概率随机。当前区域天气来自游戏，后续节点天气按模型推算。";
  const HUNT_CAVEAT_MODEL =
    "基础形态确定；最终形态按阶段概率随机。当前区域天气按模型推算，后续节点天气为估算。";
  const ROAM_DEFAULT_ATTEMPTS = 50;
  const ROAM_DEFAULT_STOP = "23:30";
  const parseLimit = (value, fallback = 0) => {
    if (String(value ?? "").trim() === "") return 0;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.min(99999, Math.floor(number)) : fallback;
  };
  const parseStopTime = (value, fallback) =>
    /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? "")) ? String(value) : fallback;
  const ROAM_DEFAULT_PROTECTION = 75;
  const parseProtection = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(100, Math.max(0, Math.floor(number))) : fallback;
  };
  const roamConfig = {
    minutes: 0,
    attempts: ROAM_DEFAULT_ATTEMPTS,
    stopAt: ROAM_DEFAULT_STOP,
    stopEnabled: true,
    protection: ROAM_DEFAULT_PROTECTION,
  };
  try {
    const stored = JSON.parse(localStorage.getItem(ROAM_CONFIG_KEY) || "null");
    if (stored && typeof stored === "object") {
      roamConfig.minutes = parseLimit(stored.minutes, 0);
      roamConfig.attempts = parseLimit(stored.attempts, ROAM_DEFAULT_ATTEMPTS);
      roamConfig.stopAt = parseStopTime(stored.stopAt, ROAM_DEFAULT_STOP);
      roamConfig.stopEnabled = stored.stopEnabled !== false;
      roamConfig.protection = parseProtection(stored.protection, ROAM_DEFAULT_PROTECTION);
    }
  } catch (error) {
    // 使用默认上限。
  }

  let host = null;
  let shadow = null;
  let screen = null;
  let recommendTab = "candy";
  let undergroundBay = null;
  let undergroundStart = null;
  let undergroundTheme = "flooded";
  let undergroundRunning = false;
  const undergroundReports = new Map();
  let undergroundPlanStatus = "idle";
  let undergroundPlanMessage = "";
  let undergroundPlans = null;
  let undergroundSetupState = null;
  let undergroundSetupChecking = false;
  let undergroundSetupFailedBuild = null;
  let undergroundProgress = null;
  let nativeUndergroundRun = null;
  let nativeUndergroundMessage = "";
  let legendRunId = null;
  let onLegendProgress = null;
  const teamJobCenter = self.PokecatchTeamJobCenter.create({
    onChange: () => updateTeamActivity(),
  });
  const teamActivityNames = {
    candy: "糖果工厂", bloc: "方块首领", under: "地下通道", legend: "传说", league: "四天王", tower: "对战塔",
  };
  const trainingControllers = new Map();
  let dailyTierOf;
  function trainingFor(tab) {
    if (!trainingControllers.has(tab)) {
      trainingControllers.set(tab, self.PokecatchTrainingController.create(() => renderTeamIfOpen(tab)));
    }
    return trainingControllers.get(tab);
  }

  function trainingDispatch(save, prediction) {
    const slot = prediction || undergroundPredictionModel(save, self.PokecatchUndergroundProgress.read(save));
    if (!slot.occupied) return slot;
    const queued = save.under?.next?.[slot.bay];
    return { ...slot, theme: queued || slot.theme, assumed: !queued, start: undergroundSlotStart(save, slot.bay) };
  }

  function trainingContext(tab, save, target, tier, model) {
    const asOf = Date.now();
    const build = gameBuild();
    let conditions, daily, selection, opponent;
    if (tab === "legend" || tab === "league") {
      const legend = tab === "legend";
      const ranked = legend ? legendModel : leagueModel;
      const row = (model?.targets || ranked.targets(save, asOf)).find(row =>
        legend ? row.zone === Number(target) : row.region === target);
      if ((legend ? row?.boss != null : row?.members?.length)
        && Number.isInteger(tier) && tier >= 1 && tier <= row.maxTier) {
        opponent = legend ? { zone: row.zone, tier } : { region: row.region, tier };
      }
      conditions = [ranked.simulationSignature(save, asOf), row?.boss, Boolean(opponent)];
    } else if (tab === "under") {
      selection = trainingDispatch(save, model?.prediction);
      const { under: { sent, ...under }, candy, adv, link, dex } = self.PokecatchUndergroundRequest.snapshot(save);
      conditions = [localDayKey(), selection.key, selection.start, selection.theme, under, candy, adv, link, dex,
        self.PokecatchSaveSignature?.arceusRoster?.(save)];
    } else {
      const context = model?.context || readRecommendContext(save);
      daily = context[tab];
      conditions = recommendSignature(context);
    }
    const key = tiers => self.PokecatchTrainingController.keyOf({ tab, save, build, tiers, target, tier, conditions });
    return { key, daily, selection, opponent, asOf, build };
  }

  function trainingView(tab, save, model) {
    const view = trainingFor(tab).snapshot((tiers, target, tier) =>
      save ? trainingContext(tab, save, target, tier, model).key(tiers) : null);
    if (tab === "under" && save) {
      const slot = trainingDispatch(save, model?.prediction);
      const theme = self.PokecatchUndergroundRequest.themes[slot.theme];
      if (theme) view.dispatch = (slot.assumed ? "沿用本趟主题预估 · " : "") + theme + " · " + slot.start + " 层起";
    }
    return view;
  }

  async function computeTraining(tab, save, context, { signal, tiers, onProgress }) {
    const { daily, selection, opponent, asOf, build } = context;
    if (daily) {
      if (!daily.canRecommend) throw new Error("未读到今日活动，请打开 Raid 首页后重试");
      dailyTierOf ??= self.PokecatchTraining.tierResolver(self.PokecatchWildData, self.PokecatchBattleData);
      return recommender.training(save, tab, daily, { signal, tiers, onProgress, tierOf: dailyTierOf });
    }
    if (!build) throw new Error("未识别到当前游戏版本，请刷新游戏页后重试");
    if (!opponent && selection?.bay == null) throw new Error("当前目标不可用，请重新选择");
    const client = simulationClientOf();
    if (!client) throw new Error("模拟请求模块未加载，请刷新游戏页后重试");
    const request = { mode:"training", tab, tiers, build, asOf, timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(selection ? { save:self.PokecatchUndergroundRequest.snapshot(save), bay:selection.bay,
        theme:selection.theme, start:selection.start } : { save, ...opponent, seeds:10 }) };
    const response = await client.request({ request, signal, onProgress });
    signal.throwIfAborted();
    applyUndergroundResponse(response);
    if (response.code === "setup-required") throw new Error("请到「地下通道」安装本地模拟器");
    if (!response.ok) throw new Error(response.error || "养成评估失败");
    return response.result;
  }

  async function refreshTraining(target, tier) {
    const tab = recommendTab;
    if (tab === "tower" || teamJobCenter.forTab(tab)?.status === "running") return;
    const controller = trainingFor(tab);
    let save = readSave();
    if (!save) return;
    let context = trainingContext(tab, save, target, tier);
    const focus = tab === "legend" ? { kind:tab, zone:Number(target) }
      : tab === "league" ? { kind:tab, region:target }
      : tab === "under" ? { kind:tab, bay:context.selection.bay } : null;
    const scope = tab === "legend" ? "区域 " + target : tab === "league" ? dexRegions[target] || target
      : tab === "under" ? "槽位 " + (context.selection.bay + 1) : "";
    let cancelled = false;
    await runTeamJob(tab, {
      label: "养成对比", scope, focus,
      progress: () => controller.snapshot().progress,
      cancel: () => { cancelled = true; controller.cancel(); },
    }, async () => {
      if (context.daily?.blockedReason === "no-day" && !save.candy?.run) {
        await openRaidHomeForRecommend();
        if (cancelled) return;
        save = readSave();
        context = trainingContext(tab, save, target, tier);
      }
      return controller.run({ target, tier, key:context.key, compute:options => computeTraining(tab, save, context, options) });
    });
  }

  let towerController;
  let towerDraftTiers = null;
  let towerFilterApplying = false;
  function towerAssessment() {
    return towerController ??= self.PokecatchTower.create({
      storage: typeof chrome !== "undefined" ? chrome.storage?.local : null,
      request: options => simulationClientOf().request(options),
      run: (options, work) => runTeamJob("tower", options, work),
      notify: () => renderTeamIfOpen("tower"),
    });
  }

  function changeTowerFilter(target) {
    if (target.matches(":disabled")) return;
    const controls = target.closest("[data-tower-filter]").querySelectorAll("[data-tower-tier]");
    const selected = Array.from(controls).filter(control => control.checked).map(control => control.value);
    const { tiers } = towerAssessment().snapshot();
    towerDraftTiers = components.towerTiersMatch(selected, tiers) ? null : selected;
    renderTeamIfOpen("tower");
  }

  function ensureTowerForView(save) {
    if (towerFilterApplying || towerDraftTiers) return;
    if (recommendTab === "tower") {
      const controller = towerAssessment();
      void controller.ensure(save, gameBuild());
    }
  }

  async function refreshTower() {
    if (towerFilterApplying) return;
    const controller = towerAssessment();
    const tiers = towerDraftTiers;
    if (!tiers) {
      void controller.ensure(readSave(), gameBuild(), true);
      renderTeamIfOpen("tower");
      return;
    }
    if (!tiers.length) return;
    towerFilterApplying = true;
    try {
      const evaluation = controller.ensure(readSave(), gameBuild(), false, tiers);
      renderTeamIfOpen("tower");
      await evaluation;
    } finally {
      towerFilterApplying = false;
      renderTeamIfOpen("tower");
    }
  }
  let recommendFocus = null;
  const legendTiers = {};
  const recommendPositions = new Map();
  let lastRecommendHtml = "";
  let recommendReading = false;
  let recommendSpinnerTimer = 0;
  let currentRecommend = null;
  let currentRecommendKey = "";
  let currentRecommendStatus = "idle";
  let fillStatus = null;
  let teamFillPending = null;
  let recommendToastTimer = 0;
  let lastSaveText = "";
  let lastSave = null;
  let lastSaveKey = "";
  let lastDexMinute = "";
  let lastDexHtml = "";
  let dexStatus = "all";
  let dexFormsOnly = false;
  let dexView = "action";
  const openedDex = new Set();
  let lastQuestHtml = "";
  let lastQuestMinute = "";
  let questStatus = "all";
  let questReturn = null;
  let huntReturn = null;
  const openedQuests = new Set();
  let lastHuntKey = "";
  let huntExpandedKey = null;
  let huntObserver = null;
  let huntRefreshTimer = 0;
  let renderRows = new Map();
  let incubatingEggs = [];
  let activeKey = null;
  let pinnedKey = null;
  let jumping = false;
  let restartBusy = false;
  let dexToastTimer = null;
  let loopInput = "";
  let loopBusy = false;
  let loopError = "";
  let loopCopyTimer = 0;
  let roamTargetId = 0;
  try {
    roamTargetId = Number(localStorage.getItem(ROAM_TARGET_KEY)) || 0;
  } catch (error) {
    roamTargetId = 0;
  }
  let huntTargetId = loadHuntTarget();
  let paceSamples = loadPaceSamples();
  const roamBot = {
    running: false,
    session: 0,
    phase: "idle",
    message: "",
    attempts: 0,
    startedAt: 0,
    sawBattle: false,
    gonePolls: 0,
    restarting: false,
    restUntil: 0,
    restKind: "",
    resumeDelayMs: 0,
    pendingRestartDelay: 0,
    linger: null,
    stopAtMs: null,
    protection: 75,
    cycleSamples: [],
    lastRestartAt: 0,
    lastRestartChapter: null,
    cleanCycle: false,
    log: [],
    timer: null,
    restartTimer: null,
    toastTimer: null,
    lastRenderKey: "",
  };
  let bgState = "off";
  let bgError = "";

  const TIP_GAP = 12;
  const TIP_MARGIN = 8;
  const positioner = self.PokecatchEggPositioner.create({ storage: localStorage });
  const resizer = self.PokecatchEggPanelResizer.create({ storage: localStorage });
  let positionDrag = null;
  let panelResize = null;
  let suppressLaunchClick = false;
  let suppressClickTimer = 0;

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));

  function readSaveText() {
    try {
      return localStorage.getItem(SAVE_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function parseSave(text) {
    lastSaveText = text;
    try {
      lastSave = text ? engine.readSave(text) : null;
    } catch (error) {
      lastSave = null;
    }
    return lastSave;
  }

  function readSave() {
    const text = readSaveText();
    return text === lastSaveText ? lastSave : parseSave(text);
  }

  // components 的行构建器期望扁平字段；timeline 行本身把数据挂在 natural 下。
  function timelineRows(analysis) {
    const plans = new Map();
    for (const plan of analysis.berryPlan || []) plans.set(plan.k, plan);
    return (analysis.timeline || []).map((row) => {
      const parentMon = row.natural.parent && row.natural.parent.mon;
      const parentId = parentMon ? parentMon.id : null;
      const flat = {
        ...row,
        speciesId: row.natural.speciesId,
        speciesName: row.natural.speciesName,
        parentId,
        parentName: parentId == null ? "" : engine.nameOf(parentId),
        parentShiny: !!(parentMon && parentMon.shiny),
      };
      const plan = plans.get(row.k);
      if (plan) {
        flat.windowStart = plan.windowStart;
        flat.windowEnd = plan.windowEnd;
      }
      return flat;
    });
  }

  function keyOfElement(el) {
    if (!el) return null;
    if (el.dataset.k != null) return `k:${el.dataset.k}`;
    if (el.dataset.laid != null) return `laid:${el.dataset.laid}`;
    return null;
  }

  function resolveAnchor(target) {
    if (!(target instanceof Element)) return null;
    const el = target.closest("[data-k],[data-laid]");
    return el && shadow && shadow.contains(el) ? el : null;
  }

  function anchorForKey(key) {
    if (!shadow || !key) return null;
    const sep = key.indexOf(":");
    const field = key.slice(0, sep);
    const value = key.slice(sep + 1);
    for (const node of shadow.querySelectorAll(`[data-${field}]`)) {
      if (node.dataset[field] === value && node.getClientRects().length) return node;
    }
    return null;
  }

  // egg.pa 的形态未固定：数字、id 对象或 { mon } 都接受。
  function eggParent(egg) {
    const pa = egg && egg.pa;
    if (pa == null) return null;
    let id = null;
    let shiny = false;
    let name = "";
    if (typeof pa === "number" || (typeof pa === "string" && pa.trim() !== "")) {
      id = Number(pa);
    } else if (typeof pa === "object") {
      const mon = pa.mon && typeof pa.mon === "object" ? pa.mon : pa;
      if (mon.id != null) id = Number(mon.id);
      else if (pa.speciesId != null) id = Number(pa.speciesId);
      shiny = !!mon.shiny;
      if (typeof pa.name === "string") name = pa.name;
    }
    if (!Number.isFinite(id)) id = null;
    if (!name && id != null) name = engine.nameOf(id);
    if (!name) return null;
    return { id, name, shiny };
  }

  function laidTooltip(egg, index) {
    const shiny = !!egg.shiny;
    const id = egg.speciesId != null ? egg.speciesId : egg.id;
    const dex = id == null ? "" : `#${String(id).padStart(3, "0")}`;
    const meta = [dex, shiny ? "闪光" : "普通"].filter(Boolean).join(" · ");
    const art = components.assetUrl(shiny ? "shiny" : "mon", id);
    const hatch = egg.hatchAt != null
      ? `${view.formatWeekdayTime(egg.hatchAt)} 孵化`
      : "孵化时间未知";
    const remain = egg.hatchAt != null
      ? `<span class="tip-remain">${esc(laidRemainText(egg, Date.now()))}</span>`
      : "";
    const parent = eggParent(egg);
    const mini = parent && parent.id != null
      ? `<img class="mini" src="${esc(components.assetUrl(parent.shiny ? "shiny" : "mon", parent.id))}" alt="">`
      : "";
    const parentRow = parent
      ? `<div class="tip-row"><span>亲本</span><b>${components.pokemonButton(parent, mini + esc(parent.name)
        + (parent.shiny ? "（闪光）" : "（普通）"))}</b></div>`
      : "";
    const name = egg.speciesName || (id == null ? "蛋" : engine.nameOf(id));
    return `<div class="tip">`
      + `<div class="tip-h">`
      + components.pokemonButton({ id }, `<img class="tip-mon" src="${esc(art)}" alt="${esc(name)}">`)
      + `<div class="tip-name"><b>${components.pokemonButton({ id }, esc(name))}</b>${meta ? `<em>${esc(meta)}</em>` : ""}</div>`
      + `${shiny ? `<span class="pill gold">闪光</span>` : ""}`
      + `</div>`
      + `<div class="tip-when">${esc(hatch)}${remain}</div>`
      + parentRow
      + `<div class="tip-foot">槽内第 ${esc(index + 1)} 颗 · 点击钉住</div>`
      + `</div>`;
  }

  function tipHtmlForKey(key) {
    if (!key) return "";
    if (key.startsWith("k:")) {
      const row = renderRows.get(key.slice(2));
      return row ? components.tooltip(row) : "";
    }
    if (key.startsWith("laid:")) {
      const index = Number(key.slice(5));
      const egg = incubatingEggs[index];
      return egg ? laidTooltip(egg, index) : "";
    }
    return "";
  }

  function positionTip(anchor) {
    const layer = shadow && shadow.querySelector("#tip-layer");
    const tip = layer && layer.firstElementChild;
    if (!layer || !tip || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    let top = rect.top - height - TIP_GAP;
    let below = false;
    if (top < TIP_MARGIN) {
      top = rect.bottom + TIP_GAP;
      below = true;
    }
    const maxTop = window.innerHeight - height - TIP_MARGIN;
    if (top > maxTop) top = Math.max(TIP_MARGIN, maxTop);
    let left = rect.left + rect.width / 2 - width / 2;
    const maxLeft = window.innerWidth - width - TIP_MARGIN;
    if (left < TIP_MARGIN) left = TIP_MARGIN;
    else if (left > maxLeft) left = Math.max(TIP_MARGIN, maxLeft);
    layer.style.left = `${Math.round(left)}px`;
    layer.style.top = `${Math.round(top)}px`;
    layer.classList.toggle("below", below);
  }

  function showTip(key, pinned) {
    if (!shadow || !key) return;
    const layer = shadow.querySelector("#tip-layer");
    const anchor = anchorForKey(key);
    if (!layer || !anchor) {
      hideTip();
      return;
    }
    const html = tipHtmlForKey(key);
    if (!html) {
      hideTip();
      return;
    }
    layer.innerHTML = html;
    layer.inert = !pinned;
    layer.setAttribute("aria-hidden", String(!pinned));
    const tip = layer.firstElementChild;
    if (pinned && tip) {
      const foot = tip.querySelector(".tip-foot");
      if (foot) foot.textContent = foot.textContent.replace("点击钉住", "已钉住 · Esc 取消");
    }
    layer.classList.add("on");
    positionTip(anchor);
    activeKey = key;
    if (pinned) pinnedKey = key;
  }

  function hideTip() {
    if (shadow) {
      const layer = shadow.querySelector("#tip-layer");
      if (layer) {
        layer.classList.remove("on");
        layer.innerHTML = "";
      }
    }
    activeKey = null;
  }

  function unpinAndHide() {
    pinnedKey = null;
    hideTip();
  }

  function refreshTipAfterRender() {
    const key = pinnedKey || activeKey;
    if (!key) return;
    const anchor = anchorForKey(key);
    if (!anchor) {
      unpinAndHide();
      return;
    }
    showTip(key, !!pinnedKey);
  }

  function bgSupported() {
    return typeof chrome !== "undefined" && !!(chrome.runtime && chrome.runtime.sendMessage);
  }

  function sendBgMessage(message) {
    return new Promise((resolve) => {
      if (!bgSupported()) {
        resolve({ active: false });
        return;
      }
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ active: false });
            return;
          }
          resolve(response || { active: false });
        });
      } catch (error) {
        resolve({ active: false });
      }
    });
  }

  function updateBgSwitch() {
    if (!shadow) return;
    const button = shadow.querySelector('[data-act="toggle-bg"]');
    if (!button) return;
    const on = bgState === "on";
    button.setAttribute("aria-checked", String(on));
    button.setAttribute("aria-busy", String(bgState === "pending"));
    button.dataset.state = bgState;
    const statusText = on
      ? "已开启 · 调试中"
      : bgState === "pending"
        ? "正在连接…"
        : bgState === "error"
          ? bgError || "连接失败，请重试"
          : "关闭";
    button.title = `后台继续运行 · ${statusText}`;
    button.setAttribute("aria-label", `后台继续运行 · ${statusText}`);
  }

  async function refreshBgState() {
    if (!bgSupported()) return;
    const response = await sendBgMessage({ type: "bg-tab:get" });
    bgState = response.active ? "on" : "off";
    bgError = "";
    updateBgSwitch();
  }

  async function toggleBg() {
    if (bgState === "pending") return;
    const enabled = bgState !== "on";
    bgState = "pending";
    bgError = "";
    updateBgSwitch();
    const response = await sendBgMessage({ type: "bg-tab:set", enabled });
    if (response.active) {
      bgState = "on";
    } else if (enabled) {
      bgState = "error";
      bgError = response.error || "";
    } else {
      bgState = "off";
    }
    updateBgSwitch();
    if (bgState === "error") showDexToast(bgError || "后台运行连接失败，请重试", 4000);
  }

  function gridView(rows, expanded) {
    if (!rows.length) return "";
    const cells = rows.map((row) => components.eggCell(row));
    const visible = cells.slice(0, 10).join("");
    const more = cells.slice(10).join("");
    return `<div class="egg-prediction-head"><b>未来 ${cells.length} 颗</b><span>产出时间</span></div>`
      + `<div class="grid">${visible}</div>`
      + (more ? `<details class="egg-more"${expanded ? " open" : ""}><summary>其余 ${cells.length - 10} 颗预测</summary><div class="grid">${more}</div></details>` : "");
  }

  function laidRemainText(egg, now) {
    const time = egg.hatchAt - now;
    return ` · ${time > 0 ? `剩余 ${view.formatRemain(time)}` : "可孵化"}`;
  }

  function updateLaidCountdowns() {
    const now = Date.now();
    for (const chip of shadow.querySelectorAll(".laid-chip")) {
      const egg = incubatingEggs[Number(chip.dataset.laid)];
      if (egg?.hatchAt == null) continue;
      const countdown = chip.querySelector(".laid-remain");
      const text = view.formatRemain(egg.hatchAt - now);
      if (countdown.textContent !== text) countdown.textContent = text;
    }
    const key = pinnedKey || activeKey;
    const tip = shadow.querySelector(".tip-remain");
    if (tip && key?.startsWith("laid:")) {
      const text = laidRemainText(incubatingEggs[Number(key.slice(5))], now);
      if (tip.textContent !== text) tip.textContent = text;
    }
  }

  function updateBar(analysis) {
    const stock = shadow.querySelector(".stock");
    if (!stock) return;
    if (!analysis) {
      stock.textContent = "";
      return;
    }
    const pending = analysis.pendingBx > 0
      ? ` · 待用 ${Math.min(4, analysis.pendingBx)}/4`
      : "";
    stock.textContent = `靛莓果 ${analysis.berryCount}${pending}`;
  }

  function eggClientOptions() {
    const build = gameBuild();
    const modernPension = build === "279cf4dacc" || build === "95b6422fe0";
    return modernPension ? { modernPension: true } : {};
  }

  function renderEggs(save) {
    const now = Date.now();
    const options = eggClientOptions();
    lastSaveKey = engine.saveSignature(save, options);
    let analysis = null;
    if (save) {
      try {
        analysis = engine.analyze(save, now, { ...options, lookahead: 60, scan: 3000 });
      } catch (error) {
        analysis = null;
      }
    }
    const rows = analysis ? timelineRows(analysis) : [];
    renderRows = new Map(rows.map((row) => [String(row.k), row]));
    incubatingEggs = analysis && Array.isArray(analysis.currentEggs) ? analysis.currentEggs : [];
    const laidEl = shadow.querySelector(".laid-slot");
    const viewEl = shadow.querySelector(".view");
    const legendEl = shadow.querySelector(".legend-slot");
    const scrollTop = viewEl?.scrollTop ?? 0;

    if (laidEl) laidEl.innerHTML = analysis ? components.laidStrip(analysis.currentEggs, now, analysis.capacity) : "";
    if (legendEl) legendEl.innerHTML = analysis ? components.legend(analysis) : "";
    shadow.querySelector(".egg-guide").hidden = !rows.length;
    if (viewEl) {
      viewEl.innerHTML = gridView(rows, !!viewEl.querySelector(".egg-more[open]"));
      viewEl.scrollTop = scrollTop;
    }
    updateBar(analysis);
    refreshTipAfterRender();
  }

  function updateDexStatus() {
    const status = shadow.querySelector(".dex-status-select");
    if (status) status.value = dexStatus;
    const forms = shadow.querySelector("[data-dex-filter-forms]");
    if (forms) forms.checked = dexFormsOnly;
    for (const tab of shadow.querySelectorAll("[data-dex-view]")) {
      tab.setAttribute("aria-pressed", String(tab.dataset.dexView === dexView));
    }
  }

  function updateAssistantBadge(badge, text, description) {
    badge.hidden = !description;
    badge.textContent = text;
    badge.title = description;
    badge.parentElement.setAttribute("aria-description", description);
  }

  function renderDex(save) {
    const now = new Date();
    lastDexMinute = `${now.getHours()}:${now.getMinutes()}`;
    let model = null;
    const region = shadow.querySelector(".dex-filter-region");
    const liveWeather = readSceneWeather(save);
    const weatherQuery = dexWeatherQuery(save, now.getTime(), liveWeather);
    try {
      model = dexModel.build(save, now.getTime(), region.value || undefined, { weather: liveWeather, weatherQuery });
    } catch (error) {
      // 保留入口，让存档恢复或升级格式后可以重新计算。
    }
    const badge = shadow.querySelector(".dex-badge");
    if (model) {
      const actionCounts = model.actionCounts;
      const ready = actionCounts
        ? (actionCounts.direct || 0) + (actionCounts.chain || 0)
        : model.counts.ready;
      updateAssistantBadge(badge, ready, `可做 ${ready}`);
    } else {
      updateAssistantBadge(badge, "", "");
    }

    if (screen !== "dex") return;
    const filters = shadow.querySelector(".dex-filters");
    filters.hidden = !model;
    const html = dexView === "route" ? components.dexChecklist(model) : components.dexActions(model);
    if (html === lastDexHtml) {
      updateDexStatus();
      filterDex();
      return;
    }
    const list = shadow.querySelector(".dex-view");
    const scrollTop = list.scrollTop;
    const results = list.querySelector(".dex-results");
    results.innerHTML = html;
    for (const ways of results.querySelectorAll("[data-dex-ways]")) {
      const open = openedDex.has(ways.dataset.dexWays);
      ways.hidden = !open;
      const toggle = results.querySelector(`[data-dex-toggle="${ways.dataset.dexWays}"]`);
      if (toggle) toggle.setAttribute("aria-expanded", String(open));
    }
    for (const ways of results.querySelectorAll("[data-dex-form-ways]")) {
      const key = `form:${ways.dataset.dexFormWays}`;
      const open = openedDex.has(key);
      ways.hidden = !open;
      const chip = results.querySelector(`[data-dex-form="${ways.dataset.dexFormWays}"]`);
      if (chip) chip.setAttribute("aria-expanded", String(open));
    }
    updateDexStatus();
    filterDex();
    list.scrollTop = scrollTop;
    lastDexHtml = html;
  }

  function filterDex() {
    const query = shadow.querySelector(".dex-filter-query").value.trim().replace(/^#/, "");
    if (dexView === "route") {
      const rows = shadow.querySelectorAll(".dex-route-row");
      let matches = 0;
      for (const row of rows) {
        const visible = !query || String(row.dataset.search || "").includes(query);
        row.hidden = !visible;
        if (visible) matches++;
      }
      for (const place of shadow.querySelectorAll(".dex-route-place")) {
        place.hidden = ![...place.querySelectorAll(".dex-route-row")].some((row) => !row.hidden);
      }
      for (const route of shadow.querySelectorAll("[data-dex-route]")) {
        route.hidden = ![...route.querySelectorAll(".dex-route-row")].some((row) => !row.hidden);
      }
      const empty = shadow.querySelector(".dex-no-matches");
      if (empty) empty.hidden = !query || !rows.length || matches > 0;
      return;
    }

    const statusMatches = (status) => {
      if (dexStatus === "all") return true;
      if (dexStatus === "waiting") return status === "conditional" || status === "blocked";
      return status === dexStatus;
    };
    const items = shadow.querySelectorAll(".dex-action");
    let matches = 0;
    for (const item of items) {
      const visible = statusMatches(item.dataset.status)
        && (!dexFormsOnly || item.dataset.forms === "1")
        && (!query || String(item.dataset.search || "").includes(query));
      item.hidden = !visible;
      if (visible) matches++;
    }
    for (const group of shadow.querySelectorAll("[data-dex-group]")) {
      group.hidden = ![...group.querySelectorAll(".dex-action")].some((card) => !card.hidden);
    }
    for (const subgroup of shadow.querySelectorAll("[data-dex-subgroup]")) {
      subgroup.hidden = ![...subgroup.querySelectorAll(".dex-action")].some((card) => !card.hidden);
    }
    const empty = shadow.querySelector(".dex-no-matches");
    if (empty) {
      empty.hidden = !(query || dexStatus !== "all") || !items.length || matches > 0;
    }
  }

  function readSceneWeather(save) {
    const chapter = save && save.adv ? save.adv.chapter : null;
    const conditions = readGameConditions() || {};
    const arena = document.querySelector("#arena");
    const arenaKey = arena && arena.dataset ? arena.dataset.weather : null;
    const zone = document.querySelector("#zone-panel");
    const seen = !!zone || !!arenaKey || Object.keys(conditions).length > 0;
    let key;
    if (Object.prototype.hasOwnProperty.call(conditions, "weather")) key = conditions.weather || null;
    else if (arenaKey) key = arenaKey;
    else if (seen) key = null;
    else key = undefined;
    return { key, chapter, valid: seen };
  }

  function dexWeatherQuery(save, now, live) {
    if (!save || !self.PokecatchDexWeather || typeof self.PokecatchDexWeather.create !== "function") return null;
    let model = null;
    try {
      model = self.PokecatchWildModel.create({
        wild: self.PokecatchWildData,
        habitat: self.PokecatchHabitatData,
        pokemon: pokemonData,
        evolutions: self.PokecatchEggData.evolutions,
        regions: self.PokecatchEggEngine.REGIONS,
        save,
        now,
      });
    } catch (error) {
      model = null;
    }
    try {
      return self.PokecatchDexWeather.create({ model, now, live });
    } catch (error) {
      return null;
    }
  }

  function renderQuest(save) {
    const now = Date.now();
    const date = new Date(now);
    lastQuestMinute = `${date.getHours()}:${date.getMinutes()}`;
    const model = quest.build(save, now, { weather: readSceneWeather(save) });
    const badge = shadow.querySelector(".quest-badge");
    const ready = model.hasSave && model.hasData ? model.counts.ready : null;
    updateAssistantBadge(badge, ready ?? "", ready == null ? "" : `可做 ${ready}`);

    if (screen !== "quest") return;
    const html = components.questChecklist(model);
    if (html === lastQuestHtml) {
      filterQuest();
      return;
    }
    // components.questChecklist 自带 .quest-view 滚动容器；直接替换它，避免再套一层。
    const current = shadow.querySelector(".quest-view");
    const scrollTop = current ? current.scrollTop : 0;
    const template = document.createElement("template");
    template.innerHTML = html;
    const next = template.content.firstElementChild;
    if (!next) return;
    if (current) current.replaceWith(next);
    else shadow.querySelector(".panel").appendChild(next);
    for (const entries of next.querySelectorAll("[data-quest-entries]")) {
      const id = entries.dataset.questEntries;
      const open = openedQuests.has(id);
      entries.hidden = !open;
      const toggle = next.querySelector(`[data-quest-toggle="${id}"]`);
      if (toggle) toggle.setAttribute("aria-expanded", String(open));
    }
    filterQuest();
    next.scrollTop = scrollTop;
    lastQuestHtml = html;
  }

  function filterQuest() {
    if (!shadow) return;
    for (const chip of shadow.querySelectorAll("[data-quest-filter]")) {
      chip.setAttribute("aria-pressed", String(chip.dataset.questFilter === questStatus));
    }
    const cards = shadow.querySelectorAll(".quest-card");
    let visible = 0;
    for (const card of cards) {
      const matches = questStatus === "all" || card.dataset.status === questStatus;
      card.hidden = !matches;
      if (matches) visible++;
    }
    for (const group of shadow.querySelectorAll("[data-quest-group]")) {
      group.hidden = questStatus !== "all" && group.dataset.questGroup !== questStatus;
    }
    const empty = shadow.querySelector(".quest-empty");
    if (empty && cards.length) empty.hidden = questStatus === "all" || visible > 0;
  }

  function openDexFor(region, id, name, link) {
    const quest = link?.closest(".quest-card");
    const view = quest?.closest(".quest-view");
    if (quest && view) {
      questReturn = {
        questId: quest.dataset.id, monId: link.dataset.questDex, scrollTop: view.scrollTop,
        offset: quest.getBoundingClientRect().top - view.getBoundingClientRect().top,
      };
    }
    const regionSelect = shadow.querySelector(".dex-filter-region");
    regionSelect.value = region || "";
    dexView = "action";
    showScreen("dex");
    dexStatus = "all";
    dexFormsOnly = false;
    updateDexStatus();
    shadow.querySelector(".dex-filter-query").value = name || `#${id}`;
    filterDex();
    const card = shadow.querySelector(`[data-dex-action="species:${id}"]`)
      || shadow.querySelector(`[data-dex-action="family:${id}"]`);
    if (card) card.scrollIntoView({ block: "center" });
    else showDexToast("图鉴里没有找到这只");
  }

  function openHuntFromDex(link) {
    const id = Number(link.dataset.dexHunt);
    if (!pokemonData[id]) return;
    const view = shadow.querySelector(".dex-view");
    huntReturn = { key: link.closest("[data-dex-action]").dataset.dexAction, scrollTop: view.scrollTop, questReturn };
    setHuntTarget(id);
    showScreen("hunt");
  }

  function backFromAssistant() {
    if (screen === "hunt" && huntReturn) {
      const origin = huntReturn;
      showScreen("dex");
      questReturn = origin.questReturn;
      const view = shadow.querySelector(".dex-view");
      view.scrollTop = origin.scrollTop;
      view.querySelector(`[data-dex-action="${CSS.escape(origin.key)}"] [data-dex-hunt]`)?.focus({ preventScroll: true });
      return;
    }
    const origin = screen === "dex" ? questReturn : null;
    showScreen(origin ? "quest" : "menu");
    if (!origin) return;
    const view = shadow.querySelector(".quest-view");
    if (!view) return;
    const quest = view.querySelector(`.quest-card[data-id="${CSS.escape(origin.questId)}"]`);
    if (quest?.hidden && quest.dataset.status) {
      questStatus = quest.dataset.status;
      filterQuest();
    }
    if (!quest || quest.closest("[hidden]")) {
      view.scrollTop = origin.scrollTop;
      return;
    }
    view.scrollTop += quest.getBoundingClientRect().top - view.getBoundingClientRect().top - origin.offset;
    const shortcut = quest.querySelector(`[data-quest-dex="${CSS.escape(origin.monId)}"]`);
    const focus = shortcut?.closest("[hidden]") ? null : shortcut;
    (focus || quest.querySelector("[data-quest-toggle]"))?.focus({ preventScroll: true });
  }

  // ---- 游走挂机 ---------------------------------------------------------

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitFor(find, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const value = find();
      if (value) return value;
      await delay(100);
    }
    return null;
  }

  function roamLog(text, level = "info") {
    roamBot.log.push({ at: Date.now(), text, level });
    if (roamBot.log.length > 40) roamBot.log.shift();
  }

  function roamRowStatus(row) {
    switch (row.status) {
      case "caught": return "已捕获";
      case "locked": return "未解锁";
      case "here": return "在本章";
      case "away": return "在别章";
      case "expired": return "待刷新";
      default: return "未知";
    }
  }

  function roamStatusText(st) {
    if (!st || st.kind === "no-save") return { text: "没有找到存档", kind: "stopped" };
    const row = st.row;
    const name = row ? row.name : "目标";
    if (roamBot.running) {
      switch (roamBot.phase) {
        case "battle":
          return { text: "战斗中", kind: "battle", live: row ? `${name} · ${row.chapterLabel}` : name };
        case "navigating":
          return { text: "正在前往", kind: "restarting", live: row ? row.chapterLabel : "" };
        case "restarting":
          return { text: "未捕获，正在重开本章", kind: "restarting" };
        case "battle-end":
          return { text: "确认战斗结果…", kind: "battle" };
        case "hidden":
          return { text: "页面隐藏，游戏暂停", kind: "hidden" };
        case "resting": {
          const minutes = Math.max(1, Math.ceil((roamBot.restUntil - Date.now()) / 60000));
          return {
            text: roamBot.restKind === "long" ? "长休息中" : "短暂停顿",
            kind: "resting",
            live: `约 ${minutes} 分钟后继续`,
          };
        }
        case "lingering": {
          const save = readSave();
          const left = save && roamBot.linger
            ? Math.max(0, roamBot.linger.extraBattles - (roam.wildCount(save) - roamBot.linger.startWild))
            : 0;
          return { text: "继续本章", kind: "here", live: `再打 ${left} 场后重开` };
        }
        default:
          return {
            text: `等待${name}`,
            kind: "here",
            live: row ? `${row.chapterLabel} · ${roam.formatDuration(row.remainMs)}` : "",
          };
      }
    }
    switch (st.kind) {
      case "caught": return { text: `${name} 已捕获`, kind: "caught" };
      case "locked": return { text: `${name} 未解锁`, kind: "stopped", live: row ? `需要 ${row.unlock}` : "" };
      case "away":
        return {
          text: `${name} 不在本章`,
          kind: "stopped",
          live: row ? `${row.chapterLabel} · ${roam.formatDuration(row.remainMs)}` : "",
        };
      case "expired": return { text: "本窗口已结束", kind: "stopped", live: "等游戏刷新位置" };
      case "battle":
        return { text: `正在与${name}战斗`, kind: "battle", live: row ? row.chapterLabel : "" };
      case "here":
        return {
          text: `${name} 在本章`,
          kind: "here",
          live: row ? `${row.chapterLabel} · ${roam.formatDuration(row.remainMs)}` : "",
        };
      default: return { text: "等待存档更新", kind: "idle" };
    }
  }

  function stopMessageFor(result) {
    const row = result && result.row;
    switch (result && result.reason) {
      case "no-save": return "没有找到存档";
      case "locked": return "目标尚未解锁";
      case "timeout": return "已到本次挂机时间上限";
      case "max-attempts": return `已重开 ${roamBot.attempts} 次，先停下`;
      case "no-target": return "存档里没有目标的游走位置，等游戏刷新后再试";
      case "moved": return row ? `${row.name} 已换到 ${row.chapterLabel}` : "目标已换章";
      case "navigate-failed": return "没能前往目标章节，已停止";
      case "expired": return "本窗口已结束，等游戏刷新位置";
      default: return "已停止";
    }
  }

  function startBlockedMessage(st) {
    if (!st) return "现在不能开始";
    const name = st.row ? st.row.name : "目标";
    switch (st.kind) {
      case "caught": return `${name} 已经捕获过了`;
      case "locked": return `${name} 尚未解锁`;
      case "away": return `先前往 ${st.row ? st.row.chapterLabel : "目标所在章节"}`;
      case "expired": return "本窗口已结束，等游戏刷新位置";
      case "unknown": return "存档里还没有目标的游走位置";
      default: return "现在不能开始";
    }
  }

  function roamModel(save) {
    const now = Date.now();
    const info = roam.analyze(save, now);
    if (!roamTargetId || !info.byId.has(roamTargetId)) {
      const preferred = info.targets.find((row) => row.id === 243)
        || info.targets[0]
        || info.rows.find((row) => row.id === 243)
        || info.rows[0];
      roamTargetId = preferred ? preferred.id : 243;
    }
    const st = roam.state(save, roamTargetId, now);
    const gate = roam.canStart(save, roamTargetId, now);
    const rate = roam.captureRate(save, now);
    const tries = roam.tries(save, roamTargetId);
    const rateText = `${(rate.rate * 100).toFixed(1)}%`;
    const cycleMs = pacing.cycleEstimate(roamBot.cycleSamples);
    const protection = roamBot.running ? roamBot.protection : roamConfig.protection;
    const targetPerHour = pacing.targetRate(protection, cycleMs || pacing.DEFAULT_CYCLE_MS);
    const actualRate = pacing.recentRate(pacingState, now);
    const captureRate = rate.rate;
    const estimateRate = Math.round(targetPerHour);
    const hoursPerCatch = targetPerHour > 0 && captureRate > 0
      ? 1 / (targetPerHour * captureRate)
      : null;
    const cycleText = cycleMs
      ? `游戏循环 ≈ ${Math.round(cycleMs / 1000)} 秒 · 估算上限 ≈ ${Math.floor(3600000 / cycleMs)} 次/时`
      : "游戏循环 估算中 · 暂按 90 秒估算";
    const estimateText = hoursPerCatch != null
      ? `预计 约 ${estimateRate} 次遭遇/时 · 约 ${hoursPerCatch.toFixed(1)} 小时/只（捕获率 ${rateText}）`
      : "预计 —";
    const actualText = `实际 ${actualRate} 次/时`;
    let hint = "建议 50–85";
    let warn = false;
    if (protection < 50) {
      hint = `⚠ 保护偏低：预计约 ${estimateRate} 次遭遇/时，长休息很少，节奏可能偏机械`;
      warn = true;
    } else if (protection > 85) {
      hint = `提示：保护很高，预计约 ${estimateRate} 次/时，效率较低`;
    }
    const status = roamStatusText(st);
    if (!roamBot.running && gate.ok && st.kind === "away" && status.live) {
      status.live += " · 开始后前往";
    }
    const options = info.unlocked.map((row) => ({
      id: row.id,
      name: row.name,
      label: `${row.chapterLabel}${row.caught ? " · 已捕获" : ""}`,
      selected: row.id === roamTargetId,
    }));
    const rows = info.rows.map((row) => ({
      ...row,
      remainText: roam.formatDuration(row.remainMs),
      statusText: roamRowStatus(row),
      selected: row.id === roamTargetId,
    }));
    const log = roamBot.log.slice(-8).reverse().map((entry) => ({
      time: view.formatClock(entry.at),
      text: entry.text,
      level: entry.level,
    }));
    const canStart = !roamBot.running && gate.ok;
    return {
      hasSave: !!save,
      running: roamBot.running,
      targetId: roamTargetId,
      options,
      rows,
      status,
      message: roamBot.message,
      canStart,
      attempts: roamBot.attempts,
      tries,
      rateText,
      rateNote: rate.berry || "无",
      protection,
      pacingInfo: { cycleText, estimateText, actualText, hint, warn },
      log,
      limits: {
        minutes: roamConfig.minutes,
        attempts: roamConfig.attempts,
        stopAt: roamConfig.stopAt,
        stopEnabled: roamConfig.stopEnabled,
      },
      note: "只点游戏自己的地图与“重新开始”按钮，不修改存档。失败后会按拟人节奏决定重开、继续本章、短暂停顿或长休息；收工时间可在面板里改，关闭后不收工。",
    };
  }

  function updateRoamLive() {
    if (screen !== "roam" || !shadow) return;
    const save = readSave();
    if (!save) return;
    const info = roam.analyze(save, Date.now());
    for (const el of shadow.querySelectorAll("[data-roam-remain]")) {
      const row = info.byId.get(Number(el.dataset.roamRemain));
      el.textContent = row ? roam.formatDuration(row.remainMs) : "—";
    }
    const target = info.byId.get(roamTargetId);
    const live = shadow.querySelector("[data-roam-live]");
    if (live && roamBot.running && roamBot.phase === "resting") {
      live.textContent = `约 ${Math.max(1, Math.ceil((roamBot.restUntil - Date.now()) / 60000))} 分钟后继续`;
    } else if (live && roamBot.running && roamBot.phase === "lingering" && roamBot.linger) {
      const left = save
        ? Math.max(0, roamBot.linger.extraBattles - (roam.wildCount(save) - roamBot.linger.startWild))
        : roamBot.linger.extraBattles;
      live.textContent = `再打 ${left} 场后重开`;
    } else if (live && target) {
      const suffix = !roamBot.running && target.status === "away" ? " · 开始后前往" : "";
      live.textContent = `${target.chapterLabel}${
        target.remainMs != null ? ` · ${roam.formatDuration(target.remainMs)}` : ""
      }${suffix}`;
    }
    const actual = shadow.querySelector("[data-roam-actual]");
    if (actual) actual.textContent = `实际 ${pacing.recentRate(pacingState, Date.now())} 次/时`;
  }

  function updateRoamBadges() {
    if (!shadow) return;
    const badge = shadow.querySelector(".roam-badge");
    if (badge) {
      if (roamBot.running) updateAssistantBadge(badge, "…", "挂机中");
      else if (roamBot.phase === "caught") updateAssistantBadge(badge, "✓", "已捕获");
      else updateAssistantBadge(badge, "", "");
    }
    const launch = shadow.querySelector(".launch");
    if (launch) launch.classList.toggle("roam-running", roamBot.running);
  }

  function renderRoam(save, force = false) {
    const model = roamModel(save);
    const editing = !force && shadow && shadow.activeElement
      && shadow.activeElement.matches?.(".roam-target, [data-roam-limit], [data-roam-stop], [data-roam-protect]");
    if (editing) {
      updateRoamLive();
      updateRoamBadges();
      return;
    }
    const logKey = model.log.map((entry) => `${entry.time}:${entry.text}`).join("|");
    const key = JSON.stringify([
      model.running,
      model.targetId,
      model.status.text,
      model.status.kind,
      model.message,
      model.canStart,
      model.attempts,
      model.tries.total,
      model.rateText,
      model.rateNote,
      model.limits.minutes,
      model.limits.attempts,
      model.limits.stopAt,
      model.limits.stopEnabled,
      model.protection,
      model.pacingInfo.cycleText,
      model.pacingInfo.estimateText,
      model.pacingInfo.hint,
      model.pacingInfo.warn,
      model.rows.map((row) => [
        row.id, row.status, row.statusText, row.chapterLabel, row.selected, row.weatherName,
      ]),
      logKey,
    ]);
    if (key === roamBot.lastRenderKey) {
      updateRoamLive();
      updateRoamBadges();
      return;
    }
    roamBot.lastRenderKey = key;
    const viewEl = shadow.querySelector(".roam-view");
    if (viewEl) {
      const top = viewEl.scrollTop;
      const open = new Set([...viewEl.querySelectorAll("details[open]")].map((details) => details.dataset.roamDisclosure));
      viewEl.innerHTML = components.roamPanel(model);
      for (const details of viewEl.querySelectorAll("details[data-roam-disclosure]")) {
        details.open = open.has(details.dataset.roamDisclosure);
      }
      viewEl.scrollTop = top;
    }
    updateRoamLive();
    updateRoamBadges();
  }

  // ---- 巡猎目标与 pace ---------------------------------------------------

  function loadHuntTarget() {
    try {
      const id = Number(localStorage.getItem(HUNT_TARGET_KEY));
      if (Number.isInteger(id) && id > 0 && pokemonData[id]) return id;
    } catch (error) {
      // localStorage 不可用时视为没有目标。
    }
    return null;
  }

  function setHuntTarget(id) {
    const numeric = Number(id);
    huntTargetId = Number.isInteger(numeric) && numeric > 0 && pokemonData[numeric] ? numeric : null;
    try {
      if (huntTargetId == null) localStorage.removeItem(HUNT_TARGET_KEY);
      else localStorage.setItem(HUNT_TARGET_KEY, String(huntTargetId));
    } catch (error) {
      // localStorage 不可用时只在本次页面内生效。
    }
    if (shadow) {
      const query = shadow.querySelector(".hunt-target-query");
      if (query) query.value = "";
    }
    lastHuntKey = "";
    renderHuntTarget();
    renderHunt(readSave());
  }

  function huntTargetMatches(query) {
    const raw = String(query || "").trim().replace(/^#/, "");
    const needle = raw.toLowerCase();
    if (!needle) return [];
    const numeric = /^\d+$/.test(needle) ? Number(needle) : null;
    const found = [];
    for (const [id, mon] of Object.entries(pokemonData)) {
      if (!mon) continue;
      const numericId = Number(id);
      const number = String(id).padStart(3, "0");
      const hit = (numeric != null && (numericId === numeric || number === String(numeric).padStart(3, "0")))
        || String(mon.name || "").toLowerCase().includes(needle)
        || String(mon.key || "").toLowerCase().includes(needle);
      if (!hit) continue;
      found.push({ id: numericId, name: String(mon.name || ""), number });
      if (found.length >= 8) break;
    }
    return found;
  }

  function renderHuntTargetResults() {
    if (!shadow) return;
    const input = shadow.querySelector(".hunt-target-query");
    const results = shadow.querySelector(".hunt-target-results");
    if (!input || !results) return;
    const matches = huntTargetMatches(input.value);
    results.innerHTML = matches.map((mon) =>
      `<button class="hunt-target-result" type="button" data-hunt-target="${esc(mon.id)}">`
      + `<span>${esc(mon.name)}</span><em>#${esc(mon.number)}</em></button>`
    ).join("");
    results.hidden = !matches.length;
  }

  function renderHuntTarget() {
    if (!shadow) return;
    const mon = huntTargetId != null ? pokemonData[huntTargetId] : null;
    const clear = shadow.querySelector(".hunt-target-clear");
    if (clear) {
      clear.hidden = !mon;
      if (mon) clear.textContent = `清除 ${mon.name}`;
    }
    renderHuntTargetResults();
  }

  function loadPaceSamples() {
    try {
      const stored = JSON.parse(localStorage.getItem(HUNT_PACE_KEY) || "null");
      if (!Array.isArray(stored)) return [];
      return stored
        .filter((sample) => sample && Number.isFinite(+sample.at) && Number.isFinite(+sample.wildN))
        .map((sample) => ({
          at: +sample.at,
          wildN: Math.max(0, Math.floor(+sample.wildN)),
          chapter: sample.chapter == null ? null : +sample.chapter,
          node: sample.node == null ? null : Math.max(0, Math.floor(+sample.node)),
          nodeCount: sample.nodeCount == null ? null : Math.max(0, Math.floor(+sample.nodeCount)),
        }))
        .slice(-HUNT_PACE_KEEP);
    } catch (error) {
      return [];
    }
  }

  function savePaceSamples() {
    try {
      localStorage.setItem(HUNT_PACE_KEY, JSON.stringify(paceSamples));
    } catch (error) {
      // localStorage 不可用时只在本次页面内生效。
    }
  }

  function recordPace(save) {
    if (!save) return;
    const adv = save.adv || {};
    paceSamples.push({
      at: Date.now(),
      wildN: hunt.readWildN(save).value,
      chapter: Number.isInteger(adv.chapter) ? adv.chapter : null,
      node: Number.isInteger(adv.node) ? adv.node : null,
      nodeCount: Array.isArray(adv.nodes) ? adv.nodes.length : null,
    });
    if (paceSamples.length > HUNT_PACE_KEEP) paceSamples = paceSamples.slice(-HUNT_PACE_KEEP);
    savePaceSamples();
  }

  function paceTick() {
    if (document.visibilityState !== "visible" && bgState !== "on") return;
    recordPace(readSave());
  }

  const huntName = (id) => {
    if (id == null) return "—";
    if (typeof hunt.nameOf === "function") return hunt.nameOf(id);
    return pokemonData[id] ? pokemonData[id].name : "—";
  };
  // 任务数据里有中文形态名；static 节点带的 once 可以直接对上。
  const questEntryOf = (once) => {
    const list = (self.PokecatchQuestData && self.PokecatchQuestData.quests) || [];
    return list.find((entry) => entry && (entry.gift === once || entry.id === once)) || null;
  };
  const huntBaseOf = (id) => (typeof hunt.baseOf === "function" ? hunt.baseOf(id) : +id);
  const huntStages = (stages) => (Array.isArray(stages) ? stages : [])
    .filter((stage) => stage && stage.id != null)
    .map((stage) => ({ id: stage.id, name: huntName(stage.id), p: stage.p }));
  const huntPct = (probability) => (typeof probability === "number" && Number.isFinite(probability)
    ? `${Math.round(probability * 100)}%`
    : null);
  const huntEta = (distance, pace) => (pace && pace.perMinute > 0
    ? hunt.formatEta((distance / pace.perMinute) * 60000)
    : "");
  // Unknown species (phenomenon / unresolved node) has no base or stages: the
  // target probability is unknown, not zero.
  const huntChainProbability = (entry, targetId) => {
    if (targetId == null || !entry || !entry.base
      || !Array.isArray(entry.stages) || !entry.stages.length) return null;
    let probability = 0;
    let matched = false;
    for (const stage of entry.stages) {
      if (!stage) continue;
      if (stage.id !== targetId && huntBaseOf(stage.id) !== targetId) continue;
      probability += +stage.p || 0;
      matched = true;
    }
    return matched ? probability : 0;
  };

  // The game's zone panel marks the current phase/weather with 现在; the
  // current weather can also appear in the forecast line ("下雨 持续到2:00").
  let lastGameConditions = null;
  let lastGameConditionsChapter = null;
  function parseGameConditions() {
    const active = new Set();
    for (const el of document.querySelectorAll("[data-cond]")) {
      const cond = el.getAttribute("data-cond");
      if (!cond) continue;
      if ((el.textContent || "").includes("现在")) active.add(cond);
    }
    const zone = document.querySelector("#zone-panel");
    const zoneText = zone ? zone.textContent || "" : "";
    const labels = {
      storm: /雷暴|雷雨/,
      rain: /下雨|雨天/,
      snow: /下雪/,
      blizzard: /暴风雪/,
      sun: /晴天/,
      sand: /沙暴/,
      ash: /火山灰/,
      fog: /起雾|雾天/,
      wind: /起风/,
      gale: /强风/,
    };
    if (!["rain", "storm", "snow", "blizzard", "sun", "sand", "ash", "fog", "wind", "gale"].some((key) => active.has(key))) {
      const clock = new Date();
      const nowMinute = clock.getHours() * 60 + clock.getMinutes();
      for (const [key, pattern] of Object.entries(labels)) {
        const match = new RegExp(`${pattern.source}[^。；\\n]{0,24}(现在|持续到\\s*(\\d{1,2}):(\\d{2}))`).exec(zoneText);
        if (!match) continue;
        if (match[1] === "现在") { active.add(key); break; }
        // "持续到13:00" is still the banner after that time has passed;
        // only treat it as current while the end time is ahead.
        const endMinute = +match[2] * 60 + +match[3];
        const overnight = nowMinute > 18 * 60 && endMinute < 6 * 60;
        if (endMinute > nowMinute || overnight) { active.add(key); break; }
      }
    }
    const phase = active.has("night") ? "night" : active.has("morning") ? "morning" : active.has("day") ? "day" : undefined;
    const weather = ["rain", "storm", "snow", "blizzard", "sun", "ash", "sand", "fog", "wind", "gale"]
      .find((key) => active.has(key));
    const season = ["spring", "summer", "autumn", "winter"].find((key) => active.has(key));
    const result = {};
    if (phase) result.phase = phase;
    if (weather) result.weather = weather;
    if (season) result.season = season;
    return result;
  }

  function readGameConditions() {
    const fresh = parseGameConditions();
    const save = readSave();
    const chapter = save && save.adv ? save.adv.chapter : null;
    if (Object.keys(fresh).length) {
      lastGameConditions = fresh;
      lastGameConditionsChapter = chapter;
    }
    // The zone panel is hidden during battle; keep the last known snapshot so
    // the current battle and its follow-ups do not fall back to the forecast.
    // Snapshots from another chapter are stale and must not be relabeled.
    const snapshot = self.PokecatchDexWeather && typeof self.PokecatchDexWeather.pickConditions === "function"
      ? self.PokecatchDexWeather.pickConditions({
        snapshot: lastGameConditions,
        snapshotChapter: lastGameConditionsChapter,
        chapter,
      })
      : (lastGameConditions || {});
    return Object.keys(fresh).length ? fresh : snapshot;
  }

  function huntModel(save) {
    let info;
    const gameConditions = readGameConditions();
    try {
      info = hunt.analyze(save, Date.now(), { targetId: huntTargetId, paceSamples, conditions: gameConditions });
    } catch (error) {
      nodeHistory.reset();
      return { ok: false, reason: "error", message: "存档格式暂时无法解析" };
    }
    if (!info.ok) {
      nodeHistory.reset();
      const messages = {
        "no-save": "没有找到存档",
        "no-adventure": "还没有冒险进度",
        "special": "巡猎只在普通章节有效",
        "scan-limit": "5 万场内没有算到闪光",
      };
      return {
        ok: false,
        reason: info.reason,
        message: messages[info.reason] || "暂时无法预测",
      };
    }

    const rate = info.rate;
    const plainRate = Math.min(1, rate.base * rate.regionBonus);
    const berryMult = (hunt.SHINY_BUFFS && hunt.SHINY_BUFFS["starf-berry"]) || 2;
    const berryRate = Math.min(1, plainRate * berryMult);
    const berryActive = rate.buffMult > 1;
    const rateText = `1/${Math.max(1, Math.round(1 / plainRate))}`;
    const rateOptions = [
      { key: "plain", label: "不喂果", text: rateText, active: !berryActive },
      { key: "berry", label: "喂星桃果", text: `1/${Math.max(1, Math.round(1 / berryRate))}`, active: berryActive },
    ];
    const rateNote = rate.regionBonus > 1 ? "图鉴集齐 ×2" : "";
    const regionName = info.regionKey ? (dexRegions[info.regionKey] || info.regionKey) : "";
    const chapterLabel = [regionName, info.chapterName].filter(Boolean).join(" · ") || "当前章节";

    const battle = save && save.adv && save.adv.battle;
    const battleHorde = info.battleHorde;
    const currentEnemy = battleHorde?.displayEnemy || (battle && battle.kind === "wild" && Array.isArray(battle.enemies)
      ? battle.enemies[0]
      : null);
    const currentNode = save && save.adv && Array.isArray(save.adv.nodes)
      ? save.adv.nodes[save.adv.node] || null
      : null;
    const current = currentEnemy && currentEnemy.id != null
      ? {
        n: battleHorde ? null : Math.max(0, hunt.readWildN(save).value - 1),
        place: currentNode && currentNode.name ? currentNode.name : "",
        name: huntName(currentEnemy.id),
        speciesId: currentEnemy.id,
        baseId: huntBaseOf(currentEnemy.id),
        level: currentEnemy.level != null ? currentEnemy.level : null,
        shiny: !!currentEnemy.shiny,
      }
      : null;


    // Legacy empty state: only unavailable node reasons render; the normal
    // in-chapter/next-shiny text is not duplicated here.
    const nodeInfo = info.node || {};
    const nodeText = !nodeInfo.available
      ? (nodeInfo.reason === "no-nodes" ? "等待游戏生成节点" : "当前无法定位节点")
      : "";

    const target = huntTargetId != null && pokemonData[huntTargetId]
      ? {
        id: huntTargetId,
        name: pokemonData[huntTargetId].name,
        number: String(huntTargetId).padStart(3, "0"),
      }
      : null;
    const pace = info.pace || null;
    const adv = save && save.adv ? save.adv : null;
    if (!adv || !Array.isArray(adv.nodes) || !Number.isInteger(adv.chapter)) {
      nodeHistory.reset();
      return { ok: false, reason: "no-adventure", message: "还没有冒险进度" };
    }
    const currentChapter = adv && Number.isInteger(adv.chapter) ? adv.chapter : null;
    let nodePace = typeof hunt.nodePaceOf === "function" ? hunt.nodePaceOf(paceSamples, Date.now()) : null;
    if (nodePace && nodePace.chapter != null && currentChapter != null && nodePace.chapter !== currentChapter) {
      nodePace = null;
    }
    const nodeIndex = adv && Number.isInteger(adv.node) ? adv.node : nodePace ? nodePace.node : null;
    const nodeTotal = adv && Array.isArray(adv.nodes) ? adv.nodes.length : nodePace ? nodePace.nodeCount : null;
    const remainingNodes = nodeIndex != null && nodeTotal != null ? Math.max(0, nodeTotal - nodeIndex) : null;
    const chapterEtaMs = nodePace && remainingNodes != null && nodePace.perMinute > 0
      ? (remainingNodes / nodePace.perMinute) * 60000
      : null;
    const chapterText = remainingNodes != null
      ? `本章节点 ${nodeIndex + 1}/${nodeTotal} · 剩 ${remainingNodes}${chapterEtaMs != null ? ` · ${hunt.formatEta(chapterEtaMs)}` : " · 观测中"}`
      : "";

    let targetShiny = null;
    const targetEntry = info.targetShiny;
    if (target && targetEntry) {
      const distance = Math.max(0, targetEntry.n - info.start);
      targetShiny = {
        n: targetEntry.n,
        distanceText: `还差 ${distance} 场`,
        etaText: huntEta(distance, pace),
        place: targetEntry.place || "",
        baseName: targetEntry.base ? huntName(targetEntry.base.id) : "—",
        baseId: targetEntry.base ? targetEntry.base.id : null,
        level: targetEntry.base && targetEntry.base.level != null ? targetEntry.base.level : null,
        probabilityText: huntPct(targetEntry.probability),
        certainty: !!targetEntry.certainty,
        stages: huntStages(targetEntry.stages),
      };
    }

    const runList = info.run && Array.isArray(info.run.nodes) ? info.run.nodes : [];
    const hordePossible = !!info.run?.hordePossible || !!battleHorde;
    const scanNextShiny = (rate) => {
      try {
        return typeof hunt.nextShiny === "function" ? hunt.nextShiny(save, Date.now(), { rate }) : null;
      } catch (error) {
        return null;
      }
    };
    const canCompareNextShiny = !info.battleShiny;
    const plainFound = canCompareNextShiny ? scanNextShiny(plainRate) : null;
    const plainN = plainFound && plainFound.n != null ? plainFound.n : null;
    let berryFound = null;
    if (canCompareNextShiny && pace && pace.perMinute > 0 && typeof hunt.nextShinyWithin === "function") {
      // 果子只持续 BUFF_MIN 分钟；超出这段时间的闪不算喂果收益。
      const windowN = pace.perMinute * (hunt.BUFF_MIN || 60);
      const within = hunt.nextShinyWithin(save, { rate: berryRate }, windowN);
      if (within) berryFound = { n: within.n, start: within.start };
      else if (plainN != null) berryFound = { n: plainN, start: plainFound.start ?? 0 };
    } else if (canCompareNextShiny) {
      berryFound = scanNextShiny(berryRate);
    }
    const optionOf = (key, label, found, active) => {
      const n = found && found.n != null ? found.n : null;
      const distance = n != null ? Math.max(0, n - (found.start ?? 0)) : null;
      const runNode = n != null ? (runList.find((node) => node.n === n) || null) : null;
      const runBase = runNode ? (runNode.base || runNode.estimateBase || null) : null;
      return {
        key,
        label,
        active,
        recommended: false,
        estimated: hordePossible,
        n,
        distanceText: distance != null ? `还差 ${distance} 场` : "5 万场内没有",
        etaText: distance != null ? huntEta(distance, pace) : "",
        inRun: !!runNode,
        place: runNode ? (runNode.place || "") : "",
        baseName: runBase ? huntName(runBase.id) : "",
        baseId: runBase?.id,
        level: runBase && runBase.level != null ? runBase.level : null,
      };
    };
    const plainNext = optionOf("plain", "不喂果", plainFound, !berryActive);
    const berryNext = optionOf("berry", "喂星桃果", berryFound, berryActive);
    const nextShinyOptions = canCompareNextShiny ? [plainNext, berryNext] : [];
    const berryGain = plainNext && berryNext && plainNext.n != null && berryNext.n != null
      ? plainNext.n - berryNext.n
      : null;
    let nextShinyAdvice = "";
    if (berryNext && berryNext.n != null && plainNext && plainNext.n == null) {
      berryNext.recommended = true;
      nextShinyAdvice = "不喂果 5 万场内没有，喂果才有";
    } else if (berryGain != null) {
      if (berryGain > 0) {
        berryNext.recommended = true;
        nextShinyAdvice = `喂星桃果可提前 ${berryGain} 场`;
      } else {
        plainNext.recommended = true;
        nextShinyAdvice = "下一只闪相同，喂果不会提前，建议先不喂";
      }
    }

    const advNodes = adv && Array.isArray(adv.nodes) ? adv.nodes : [];
    const runEntries = info.run && Array.isArray(info.run.nodes) ? info.run.nodes : [];
    const runByIndex = new Map(runEntries.map((entry) => [entry.nodeIndex, entry]));
    const startNode = adv && Number.isInteger(adv.node) ? adv.node : 0;
    const firstWildIndex = runEntries.length ? runEntries[0].nodeIndex : null;
    const itemProbabilities = typeof hunt.itemOdds === "function" ? hunt.itemOdds(info.chapterIndex) : [];
    const itemDetail = itemProbabilities
      .map((entry) => `${huntItemName(entry.key)} ${huntPct(entry.p)}`)
      .join(" · ");
    const levelRange = (node) => (Array.isArray(node && node.lv)
      ? (node.lv[0] === node.lv[1] ? `Lv.${node.lv[0]}` : `Lv.${node.lv[0]}–${node.lv[1]}`)
      : "");
    const hasKey = (map, id) => !!(map && id != null && Object.prototype.hasOwnProperty.call(map, id));
    const statusOf = (baseId) => {
      if (baseId == null) return null;
      if (hasKey(save && save.dex, baseId)) return "caught";
      if (hasKey(save && save.seen, baseId)) return "seen";
      return "unseen";
    };
    const STATUS_NAMES = { unseen: "未发现", seen: "已发现未收集", caught: "已收集" };
    const nodes = advNodes.map((node, index) => {
      if (!node) return null;
      if (index < startNode) {
        return {
          key: `${info.chapterIndex}:${index}`,
          index,
          step: index + 1,
          type: node.type || "unknown",
          place: node.name || "",
          main: "",
          sub: "",
          detail: [],
          status: null,
          statusText: "",
          shiny: false,
          n: null,
          targetProbability: "",
          tag: null,
        };
      }
      const step = index + 1;
      const type = node.type || "unknown";
      const run = runByIndex.get(index) || null;
      const isCurrent = index === startNode;
      const place = node.name || "";
      const detail = [];
      let main = "";
      let speciesId = null;
      let sub = "";
      let shiny = false;
      let n = null;
      let targetProbability = "";
      let status = null;
      let estimated = false;
      if (type === "wild") {
        let baseId = null;
        if (isCurrent && current) {
          main = current.name || "野生";
          speciesId = current.speciesId;
          n = current.n;
          shiny = !!current.shiny;
          baseId = current.baseId != null ? current.baseId : null;
          sub = current.level != null ? `Lv.${current.level}` : "";
          if (place) detail.push(`地点：${place}`);
          if (battleHorde) detail.push(`${battleHorde.size} 只群聚`);
        } else if (run) {
          const base = run.base || null;
          const estimate = base ? null : (run.estimateBase || null);
          const displayBase = base || estimate;
          estimated = !base && !!estimate;
          main = displayBase ? huntName(displayBase.id) : "野生";
          speciesId = displayBase?.id ?? null;
          n = run.n;
          shiny = !!run.shiny;
          baseId = displayBase ? huntBaseOf(displayBase.id) : null;
          sub = displayBase && displayBase.level != null ? `Lv.${displayBase.level}` : "";
          if (target && base) {
            const probability = huntChainProbability(run, target.id);
            if (probability != null && probability > 0) targetProbability = huntPct(probability);
          }
          if (place) detail.push(`地点：${place}`);
          if (run.predictionUnavailable === "horde-possible") {
            detail.push(estimated ? "按普通战估算，群聚可能替换" : "到达时生成，可能遇到群聚");
          } else if (run.predictionUnavailable && !base) {
            detail.push("到达时确认物种与等级");
          }
          const stages = estimated ? run.estimateStages : run.stages;
          if (Array.isArray(stages) && stages.length) {
            detail.push(`可能形态：${stages
              .map((stage) => `${huntName(stage.id)} ${huntPct(stage.p)}`)
              .join(" · ")}`);
          }
        } else if (node.roamer) {
          main = huntName(node.roamer);
          speciesId = node.roamer;
          baseId = huntBaseOf(node.roamer);
          if (place) detail.push(`地点：${place}`);
          detail.push("游走战不消耗 N");
        } else {
          main = "野生";
          if (place) detail.push(`地点：${place}`);
        }
        status = statusOf(baseId);
        if (n != null) detail.push(`N ${n}`);
        if (targetProbability) detail.push(`目标概率：${targetProbability}`);
      } else if (type === "trainer") {
        main = node.gymTrainer ? "道馆训练家" : "训练家";
        sub = levelRange(node);
        if (place) detail.push(`地点：${place}`);
        detail.push("队伍到达时随机生成");
      } else if (type === "gym") {
        main = "道馆";
        if (place) detail.push(`地点：${place}`);
        if (node.gym && node.gym.leader) detail.push(`馆主：${node.gym.leader}`);
      } else if (type === "item") {
        const find = node.find || null;
        if (find && find.item) {
          main = huntItemName(find.item);
          if (+find.n > 1) sub = `×${find.n}`;
          detail.push("已确定");
        } else if (find && find.money != null) {
          main = "金钱";
          sub = Array.isArray(find.money) ? `${find.money[0]}–${find.money[1]} ₽` : `${find.money} ₽`;
          detail.push("已确定");
        } else if (node.loot) {
          const lootList = Object.entries(node.loot)
            .filter(([key]) => !(adv && adv.gifts && adv.gifts[key]))
            .map(([key, value]) => {
              const probability = typeof value === "number" ? value : value && value.p;
              return `${huntItemName(key)} ${probability != null ? huntPct(probability) : ""}`.trim();
            });
          main = "道具";
          if (itemDetail) detail.push(`普通道具：${itemDetail}`);
          detail.push(`特殊掉落：${lootList.join(" · ") || "已获得"}`);
        } else {
          main = "道具";
          if (itemDetail) detail.push(`候选：${itemDetail}`);
          detail.push("到达时随机抽取");
        }
        if (place) detail.unshift(`地点：${place}`);
      } else if (type === "heal") {
        main = "回复";
        if (place) detail.push(`地点：${place}`);
      } else if (type === "npcTrade") {
        main = "交换";
        if (place) detail.push(`地点：${place}`);
      } else if (type === "gift") {
        main = "礼物";
        if (place) detail.push(`地点：${place}`);
      } else if (type === "riddle") {
        main = "谜题";
        if (place) detail.push(`地点：${place}`);
      } else if (type === "static") {
        const questEntry = node.once ? questEntryOf(node.once) : null;
        const named = questEntry?.name || (node.id != null ? huntName(node.id) : null);
        main = named && named !== "—" ? named : "定点";
        speciesId = questEntry?.art ?? node.id ?? null;
        if (place) detail.push(`地点：${place}`);
        detail.push(node.once ? "本关定点 · 已生成" : "定点遭遇");
      } else if (type === "event") {
        main = "活动";
        if (place) detail.push(`地点：${place}`);
      } else if (type === "way") {
        main = "秘道";
        if (place) detail.push(`地点：${place}`);
      } else {
        main = type === "unknown" ? "节点" : type;
        if (place) detail.push(`地点：${place}`);
      }
      return {
        key: `${info.chapterIndex}:${index}`,
        index,
        step,
        type,
        place,
        main,
        speciesId,
        sub,
        detail,
        status,
        statusText: status ? STATUS_NAMES[status] : "",
        shiny,
        estimated,
        n,
        targetProbability,
        tag: isCurrent ? "current" : (index === firstWildIndex ? "next" : null),
      };
    }).filter(Boolean);

    const conditions = info.conditions || {};
    const weatherKnown = conditions.weather != null;
    const weatherSource = conditions.weatherSource;
    const conditionsText = [
      HUNT_PHASE_NAMES[conditions.phase],
      conditions.indoor ? "室内" : (weatherKnown ? HUNT_WEATHER_NAMES[conditions.weather] : "天气未知，按无天气估算"),
      HUNT_SEASON_NAMES[conditions.season],
    ].filter(Boolean).join(" · ");

    const notes = ["点节点展开预测，点展开后的宝可梦名字查看游戏图鉴。"];
    if (hordePossible) notes.push("群聚可能改变下一只闪光，等战斗生成后查看实际结果。");
    if (nextShinyOptions.length && rate.buffMult > 1) notes.push("距离按当前星桃果估算；到期后会变长。");
    if (nextShinyOptions.length && info.node && info.node.available && !info.node.inChapter) {
      notes.push("下一只闪不在本章，距离按当前加成估算。");
    }

    return {
      ok: true,
      battleShiny: !!info.battleShiny,
      battleHorde,
      chapterLabel,
      chapterText,
      nodes: nodeHistory.merge({
        chapterIndex: info.chapterIndex,
        currentIndex: startNode,
        rawNodes: advNodes,
        nodes,
      }),
      current,
      target,
      targetShiny,
      nextShinyOptions,
      nextShinyAdvice,
      nextShinyEstimated: hordePossible,
      distanceText: "",
      nodeText,
      rateText,
      rateNote,
      rateOptions,
      sourceText: info.source === "battles" ? "存档没有 wildN，按战斗次数估算" : "",
      paceText: pace ? `最近约 ${pace.perMinute.toFixed(1)} 场/分` : "速度观测中",
      conditionsText,
      note: notes.join(" "),
      caveatText: hordePossible ? "" : conditions.indoor
        ? HUNT_CAVEAT
        : !weatherKnown
          ? HUNT_CAVEAT_WEATHER_UNKNOWN
          : weatherSource === "game" ? HUNT_CAVEAT_ESTIMATE : HUNT_CAVEAT_MODEL,
    };
  }

  function setHuntNodeExpanded(cell, expanded) {
    const detail = shadow.getElementById(cell.getAttribute("aria-controls"));
    cell.setAttribute("aria-expanded", String(expanded));
    detail.hidden = !expanded;
    return detail;
  }

  function renderHunt(save) {
    const model = huntModel(save);
    const key = JSON.stringify(model);
    if (key === lastHuntKey) return;
    lastHuntKey = key;
    const viewEl = shadow.querySelector(".hunt-view");
    const results = shadow.querySelector(".hunt-results");
    if (!viewEl || !results) return;
    const top = viewEl.scrollTop;
    const focusedKey = shadow.activeElement?.matches(".hunt-node-cell") ? shadow.activeElement.dataset.key : null;
    results.innerHTML = components.huntPanel(model);
    if (huntExpandedKey != null) {
      const open = results.querySelector(`.hunt-node-cell[data-key="${CSS.escape(huntExpandedKey)}"]`);
      if (open) setHuntNodeExpanded(open, true);
      else huntExpandedKey = null;
    }
    if (focusedKey != null) {
      results.querySelector(`.hunt-node-cell[data-key="${CSS.escape(focusedKey)}"]`)?.focus({ preventScroll: true });
    }
    viewEl.scrollTop = top;
  }

  // 战斗/节点变化时优先用游戏 DOM 的变化触发刷新；Save 文本变化也走 500ms 兜底。
  function huntFastTick() {
    if (screen !== "hunt" || document.visibilityState === "hidden") return;
    const text = readSaveText();
    if (text === lastSaveText) return;
    renderHunt(parseSave(text));
  }

  function scheduleHuntRefresh() {
    if (screen !== "hunt" || document.visibilityState === "hidden" || huntRefreshTimer) return;
    huntRefreshTimer = setTimeout(() => {
      huntRefreshTimer = 0;
      huntFastTick();
    }, HUNT_OBSERVE_DEBOUNCE_MS);
  }

  function watchHuntDom() {
    if (huntObserver || typeof MutationObserver !== "function") return;
    const target = document.querySelector("#timeline")
      || document.querySelector("#battle-log")
      || document.body
      || document.documentElement;
    if (!target) return;
    huntObserver = new MutationObserver(scheduleHuntRefresh);
    huntObserver.observe(target, { childList: true, subtree: true, characterData: true });
  }

  function setRoamTarget(id) {
    if (roamBot.running) return;
    const save = readSave();
    if (!save) return;
    const info = roam.analyze(save, Date.now());
    const row = info.byId.get(id);
    if (!row || !row.unlocked || row.caught) return;
    roamTargetId = id;
    try {
      localStorage.setItem(ROAM_TARGET_KEY, String(id));
    } catch (error) {
      // localStorage 不可用时只在本次页面内生效。
    }
    roamBot.message = "";
    roamBot.phase = "idle";
    roamBot.lastRenderKey = "";
    renderRoam(save);
  }

  function saveRoamConfig() {
    try {
      localStorage.setItem(ROAM_CONFIG_KEY, JSON.stringify({
        minutes: roamConfig.minutes,
        attempts: roamConfig.attempts,
        stopAt: roamConfig.stopAt,
        stopEnabled: roamConfig.stopEnabled,
        protection: roamConfig.protection,
      }));
    } catch (error) {
      // localStorage 不可用时只在本次页面内生效。
    }
  }

  function roamLimits() {
    return {
      maxAttempts: roamConfig.attempts > 0 ? roamConfig.attempts : Infinity,
      maxMs: roamConfig.minutes > 0 ? roamConfig.minutes * 60000 : Infinity,
      confirmPolls: ROAM_CONFIRM_POLLS,
    };
  }

  function syncRoamLimitsFromPanel() {
    if (!shadow) return;
    const minutes = shadow.querySelector('[data-roam-limit="minutes"]');
    const attempts = shadow.querySelector('[data-roam-limit="attempts"]');
    if (minutes) {
      roamConfig.minutes = parseLimit(minutes.value, roamConfig.minutes);
      minutes.value = String(roamConfig.minutes);
    }
    if (attempts) {
      roamConfig.attempts = parseLimit(attempts.value, roamConfig.attempts);
      attempts.value = String(roamConfig.attempts);
    }
    saveRoamConfig();
  }

  function syncRoamPacingFromPanel() {
    if (!shadow) return;
    const enabled = shadow.querySelector('[data-roam-stop="enabled"]');
    const time = shadow.querySelector('[data-roam-stop="time"]');
    if (enabled) roamConfig.stopEnabled = !!enabled.checked;
    if (time) roamConfig.stopAt = parseStopTime(time.value, roamConfig.stopAt);
    saveRoamConfig();
  }

  function syncRoamProtectionFromPanel() {
    if (!shadow) return;
    const input = shadow.querySelector('[data-roam-protect="level"]');
    if (input) {
      roamConfig.protection = parseProtection(input.value, roamConfig.protection);
      if (roamBot.running) roamBot.protection = roamConfig.protection;
    }
    const out = shadow.querySelector("[data-roam-protect-value]");
    if (out) out.textContent = String(roamConfig.protection);
    saveRoamConfig();
  }

  function refreshRoamStopAt() {
    const now = Date.now();
    const config = { enabled: roamConfig.stopEnabled, time: roamConfig.stopAt };
    roamBot.stopAtMs = roamBot.running
      ? pacing.liveStopAt(now, roamBot.startedAt, config)
      : pacing.sessionStopAt(pacingState, now, config);
  }

  function checkRoamLimits() {
    if (roamConfig.attempts > 0 && roamBot.attempts >= roamConfig.attempts) {
      stopRoam("max-attempts", `已重开 ${roamBot.attempts} 次，先停下`);
      return true;
    }
    const stop = pacing.stopReason({
      stopAtMs: roamBot.stopAtMs,
      startedAt: roamBot.startedAt,
      minutes: roamConfig.minutes,
    }, Date.now());
    if (stop === "daily-stop") {
      stopRoam("rest", "到收工时间，今天先到这");
      return true;
    }
    if (stop === "timeout") {
      stopRoam("timeout", "已到本次挂机时间上限");
      return true;
    }
    return false;
  }

  function showRoamToast(text) {
    if (!shadow) return;
    const el = shadow.querySelector("#roam-toast");
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    if (roamBot.toastTimer) clearTimeout(roamBot.toastTimer);
    roamBot.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 10000);
  }

  function showDexToast(text, durationMs = 2000) {
    if (!shadow) return;
    const el = shadow.querySelector("#dex-toast");
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    if (dexToastTimer) clearTimeout(dexToastTimer);
    dexToastTimer = setTimeout(() => {
      el.hidden = true;
    }, durationMs);
  }

  let openingPokemonDetail = false;
  async function openPokemonDetail(button) {
    if (openingPokemonDetail) return;
    const { monDetail } = button.dataset;
    let uid = button.dataset.uid;
    const id = Number(monDetail);
    if (!Number.isSafeInteger(id) || !(self.PokecatchBattleData.pokemon[id] || pokemonData[id])) {
      return showDexToast("暂时无法识别这只宝可梦");
    }
    if (teamFillPending || openingRegisteredMap || fillStatus?.status === "filling" || undergroundPlanStatus === "filling") {
      return showDexToast("请先完成当前队伍操作");
    }
    const root = document.querySelector("#modal-root");
    if (root?.classList.contains("open")) return showDexToast("请先关闭游戏中的弹窗");
    if (uid) {
      const save = readSave();
      const matches = mon => mon?.uid === uid && mon.id === id;
      // Dispatched members have no individual card in the native PC.
      if (save?.under?.slots?.some(slot => slot?.mons?.some(matches))) uid = null;
      else if (!save?.mons?.some(matches)) {
        return showDexToast("盒子里找不到这只宝可梦，请刷新助手后重试");
      }
    }
    const list = document.querySelector(uid ? "#pc-grid" : "#dex-last");
    if (!root || !list) return showDexToast("请等游戏加载完成后重试");

    openingPokemonDetail = true;
    try {
      // Both native lists delegate clicks. A filtered or virtualized member
      // may have no cell, so supply a transient target without changing filters.
      const cell = [...list.querySelectorAll(uid ? ".pc-cell[data-uid]:not([data-out])" : "[data-id]")]
        .find(node => uid ? node.dataset.uid === uid : node.dataset.id === monDetail);
      if (cell) cell.click();
      else {
        const target = document.createElement("div");
        target.hidden = true;
        if (uid) {
          target.className = "pc-cell";
          target.dataset.uid = uid;
        } else target.dataset.id = monDetail;
        list.append(target);
        try { target.click(); } finally { target.remove(); }
      }
      const modal = await waitFor(() => root.querySelector(uid ? ".mon-modal" : ".dexcard-modal"), 900);
      if (!modal) return showDexToast("游戏未打开详情，请刷新游戏后重试");
      // Leave the assistant mounted so the same disclosure and scroll position
      // are available when the native dialog closes, even on a narrow screen.
      const observer = new MutationObserver(() => {
        if (root.classList.contains("open")) return;
        // Previous/next clears the root, then queues a replacement dialog.
        requestAnimationFrame(() => {
          if (root.classList.contains("open")) return;
          observer.disconnect();
          host.style.visibility = "";
          if (button.isConnected) button.focus({ preventScroll: true });
        });
      });
      observer.observe(root, { childList: true });
      host.style.visibility = "hidden";
    } catch {
      showDexToast("打开宝可梦详情失败，请刷新游戏后重试");
    } finally {
      openingPokemonDetail = false;
    }
  }

  async function openMapRow(regionKey, selector, label) {
    jumping = true;
    try {
      const tab = document.querySelector('#tabs [data-screen="map"]');
      if (!tab || tab.classList.contains("locked")) {
        showDexToast("没找到游戏地图");
        return false;
      }
      tab.click();
      if (!await waitFor(() => document.querySelector("#screen-map.active"), 1500)) {
        showDexToast("没找到游戏地图");
        return false;
      }
      const region = await waitFor(() => document.querySelector(`.rg.open[data-rg="${regionKey}"]`), 1500);
      if (!region) {
        showDexToast("该地区尚未解锁");
        return false;
      }
      region.click();
      const row = await waitFor(() => document.querySelector(selector), 1500);
      if (!row) {
        showDexToast("地图上没有找到这一条");
        return false;
      }
      row.scrollIntoView({ block: "center" });
      row.click();
      await delay(120);
      const fresh = document.querySelector(selector);
      if (fresh) {
        fresh.scrollIntoView({ block: "center" });
        fresh.style.outline = "2px solid #e9b85f";
        fresh.style.outlineOffset = "2px";
        setTimeout(() => {
          fresh.style.outline = "";
          fresh.style.outlineOffset = "";
        }, 2500);
      }
      const detail = document.querySelector("#screen-map .pg-info");
      if (detail) {
        detail.style.outline = "2px solid #e9b85f";
        setTimeout(() => {
          detail.style.outline = "";
        }, 2500);
      }
      // 面板保持打开，方便对着地图继续看清单。
      showDexToast(`已定位：${label}`);
      return true;
    } finally {
      jumping = false;
    }
  }

  async function openChapterOnMap(regionKey, chapter, label) {
    const refusal = dexModel.jumpRefusal({
      jumping,
      roamRunning: roamBot.running,
      roamRestarting: roamBot.restarting,
      chapter,
    });
    if (refusal === "jumping") return false;
    if (refusal === "roam") {
      showDexToast("先停止游走挂机再跳转");
      return false;
    }
    if (refusal === "chapter") {
      showDexToast("这一章没有地图位置");
      return false;
    }
    return openMapRow(regionKey, `.mp-row[data-ch="${chapter}"]`, label);
  }

  async function openLeagueOnMap(regionKey, loopKey, label) {
    if (jumping) return false;
    if (roamBot.running || roamBot.restarting) {
      showDexToast("先停止游走挂机再跳转");
      return false;
    }
    if (!regionKey || !loopKey) {
      showDexToast("联盟循环缺少地图位置");
      return false;
    }
    return openMapRow(regionKey, '.mp-row[data-ch="L"]', label);
  }

  function renderLoop(save = readSave()) {
    if (!shadow) return;
    const current = loopModel.current(save);
    const currentEl = shadow.querySelector(".loop-current");
    if (currentEl) currentEl.innerHTML = components.loopCurrent(current, loopBusy);
    const count = shadow.querySelector(".loop-current-count");
    if (count) count.textContent = `${current.length} 个`;
    const copy = shadow.querySelector(".loop-copy");
    if (copy) copy.disabled = loopBusy || !loopModel.copyText(save);
    const input = shadow.querySelector(".loop-input");
    if (input && input.value !== loopInput) input.value = loopInput;
    renderLoopPreview(save);
  }

  function renderLoopPreview(save = readSave()) {
    if (!shadow) return;
    const parsed = loopModel.parse(loopInput, save);
    const preview = shadow.querySelector(".loop-preview");
    if (preview) preview.innerHTML = components.loopPreview(parsed.rows);
    const count = shadow.querySelector(".loop-preview-count");
    if (count) count.textContent = `${parsed.rows.length} 条`;
    const errors = shadow.querySelector(".loop-errors");
    const messages = loopError ? [...parsed.errors, loopError] : parsed.errors;
    if (errors) {
      errors.innerHTML = components.loopErrors(messages);
      errors.hidden = messages.length === 0;
    }
    const apply = shadow.querySelector(".loop-apply");
    if (apply) apply.disabled = loopBusy || parsed.errors.length > 0 || parsed.rows.length === 0;
  }

  async function writeClipboardText(text) {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      // 继续尝试兼容复制路径。
    }
    if (typeof document.createElement !== "function" || typeof document.execCommand !== "function") {
      return false;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    area.remove();
    return copied;
  }

  async function copyCurrentLoops() {
    if (loopBusy || !shadow) return;
    const text = loopModel.copyText(readSave());
    const button = shadow.querySelector(".loop-copy");
    if (!text || !button) return;
    const copied = await writeClipboardText(text);
    button.textContent = copied ? "已复制" : "复制失败";
    if (loopCopyTimer) clearTimeout(loopCopyTimer);
    loopCopyTimer = setTimeout(() => {
      const current = shadow?.querySelector(".loop-copy");
      if (current) current.textContent = "复制";
      loopCopyTimer = 0;
    }, 1200);
  }

  function loopKeyPresent(save, key) {
    return (save?.adv?.loops || []).some((value) => String(value) === String(key));
  }

  async function openLoopMap() {
    const tab = document.querySelector('#tabs [data-screen="map"]');
    if (!tab || tab.classList.contains("locked")) throw new Error("没找到游戏地图");
    if (!document.querySelector("#screen-map.active")) {
      tab.click();
      if (!await waitFor(() => document.querySelector("#screen-map.active"), 1500)) {
        throw new Error("没找到游戏地图");
      }
    }
  }

  async function ensureLoopRegion(regionKey) {
    const region = await waitFor(
      () => document.querySelector(`.rg.open[data-rg="${regionKey}"]`),
      1500,
    );
    if (!region) throw new Error(`地区 ${regionKey} 尚未解锁`);
    region.click();
  }

  function loopSwitchSelector(row) {
    if (row.kind === "league") {
      return `.mp-row[data-ch="L"] .pg-loop[data-loop="${row.key}"]`;
    }
    return `.mp-row[data-ch="${row.jump.chapter}"] .pg-loop[data-loop="${row.jump.chapter}"]`;
  }

  async function setLoopEnabled(row, enabled) {
    await ensureLoopRegion(row.regionKey);
    const selector = loopSwitchSelector(row);
    const control = await waitFor(() => document.querySelector(selector), 1800);
    if (!control) throw new Error(`找不到「${row.name}」的循环开关`);
    const current = readSave();
    const on = control.getAttribute("aria-checked") === "true" || loopKeyPresent(current, row.key);
    if (on === enabled) return;
    control.click();
    const changed = await waitFor(() => {
      const next = readSave();
      return loopKeyPresent(next, row.key) === enabled ? true : null;
    }, 2200);
    if (!changed) throw new Error(`「${row.name}」循环状态没有更新`);
  }

  async function applyLoops() {
    if (loopBusy) return;
    const save = readSave();
    const parsed = loopModel.parse(loopInput, save);
    if (parsed.errors.length || !parsed.rows.length) {
      loopError = "";
      renderLoopPreview(save);
      return;
    }
    const current = loopModel.current(save);
    const plan = loopModel.plan(current, parsed.rows);
    if (plan.unknown.length) {
      loopError = "当前循环里有无法识别的条目";
      renderLoopPreview(save);
      return;
    }
    loopBusy = true;
    loopError = "";
    renderLoop(save);
    try {
      await openLoopMap();
      for (const row of plan.clear) await setLoopEnabled(row, false);
      for (const row of plan.set) await setLoopEnabled(row, true);
      const final = readSave();
      const targetKeys = new Set(plan.set.map((row) => row.key));
      for (const row of plan.clear) {
        if (!targetKeys.has(row.key) && loopKeyPresent(final, row.key)) {
          throw new Error(`旧循环「${row.name}」没有关闭`);
        }
      }
      for (const row of plan.set) {
        if (!loopKeyPresent(final, row.key)) throw new Error(`新循环「${row.name}」没有打开`);
      }
    } catch (error) {
      loopError = error?.message || "应用循环失败";
    } finally {
      loopBusy = false;
      renderLoop(readSave());
    }
  }

  function startRoam() {
    if (roamBot.running) return;
    syncRoamLimitsFromPanel();
    syncRoamPacingFromPanel();
    syncRoamProtectionFromPanel();
    pacingState = pacing.beginSession(pacingState, Date.now());
    pacing.save(localStorage, pacingState);
    roamBot.restUntil = 0;
    roamBot.restKind = "";
    roamBot.resumeDelayMs = 0;
    roamBot.pendingRestartDelay = 0;
    roamBot.linger = null;
    roamBot.protection = roamConfig.protection;
    roamBot.cycleSamples = [];
    roamBot.lastRestartAt = 0;
    roamBot.lastRestartChapter = null;
    roamBot.cleanCycle = false;
    roamBot.stopAtMs = pacing.sessionStopAt(pacingState, Date.now(), {
      enabled: roamConfig.stopEnabled,
      time: roamConfig.stopAt,
    });
    const save = readSave();
    if (!save) return;
    const gate = roam.canStart(save, roamTargetId, Date.now());
    const st = gate.st;
    if (!gate.ok) {
      roamBot.message = startBlockedMessage(st);
      roamBot.phase = "blocked";
      roamBot.lastRenderKey = "";
      renderRoam(save);
      return;
    }
    if (roamBot.restartTimer) {
      clearTimeout(roamBot.restartTimer);
      roamBot.restartTimer = null;
    }
    roamBot.session += 1;
    roamBot.running = true;
    roamBot.attempts = 0;
    roamBot.startedAt = Date.now();
    roamBot.sawBattle = false;
    roamBot.gonePolls = 0;
    roamBot.restarting = false;
    roamBot.phase = st.kind === "battle" ? "battle" : "waiting";
    roamBot.message = "";
    roamBot.log = [];
    const limitText = `${roamConfig.minutes > 0 ? `${roamConfig.minutes} 分钟` : "不限时间"}`
      + ` / ${roamConfig.attempts > 0 ? `${roamConfig.attempts} 次` : "不限重开"}`;
    roamLog(`开始挂机：${st.row.name} · ${st.row.chapterLabel}（${limitText}）`);
    if (!roamBot.timer) roamBot.timer = setInterval(roamTick, ROAM_POLL_MS);
    roamBot.lastRenderKey = "";
    renderRoam(save);
    roamTick();
  }

  function stopRoam(reason, message) {
    roamBot.session += 1;
    roamBot.running = false;
    if (roamBot.timer) {
      clearInterval(roamBot.timer);
      roamBot.timer = null;
    }
    if (roamBot.restartTimer) {
      clearTimeout(roamBot.restartTimer);
      roamBot.restartTimer = null;
    }
    roamBot.restarting = false;
    roamBot.restUntil = 0;
    roamBot.restKind = "";
    roamBot.resumeDelayMs = 0;
    roamBot.pendingRestartDelay = 0;
    roamBot.linger = null;
    roamBot.cycleSamples = [];
    roamBot.lastRestartAt = 0;
    roamBot.lastRestartChapter = null;
    roamBot.cleanCycle = false;
    roamBot.phase = reason === "caught" ? "caught" : "stopped";
    roamBot.message = message || "";
    if (message) roamLog(message, reason === "caught" ? "caught" : "info");
    if (reason === "caught") {
      showRoamToast(message || "已捕获目标！");
    }
    roamBot.lastRenderKey = "";
    const save = readSave();
    if (screen === "roam") renderRoam(save);
    else updateRoamBadges();
  }

  function roamTick() {
    if (!roamBot.running) return;
    if (document.visibilityState === "hidden") {
      roamBot.cleanCycle = false;
      roamBot.phase = "hidden";
      if (screen === "roam") renderRoam(readSave());
      return;
    }
    if (checkRoamLimits()) return;
    const save = readSave();
    if (!save) {
      stopRoam("no-save", "没有找到存档");
      return;
    }
    const adv = save.adv || {};
    if (roamBot.restUntil) {
      if (Date.now() < roamBot.restUntil) {
        const away = roam.awayTarget(save, roamTargetId, Date.now());
        if (away) {
          roamBot.restUntil = 0;
          roamBot.restKind = "";
          roamBot.resumeDelayMs = 0;
          roamLog(`目标换到 ${away.chapterLabel}，提前结束休息`);
          startNavigate(away.chapter, away);
          return;
        }
        roamBot.phase = "resting";
        if (screen === "roam") renderRoam(save);
        else updateRoamBadges();
        return;
      }
      const restDelay = roamBot.resumeDelayMs;
      roamBot.restUntil = 0;
      roamBot.restKind = "";
      roamBot.resumeDelayMs = 0;
      resumePacing(restDelay);
      return;
    }
    if (roamBot.linger) {
      handleLinger();
      return;
    }
    if (roamBot.pendingRestartDelay) {
      if (adv.battle) {
        roamBot.phase = "battle";
        if (screen === "roam") renderRoam(save);
        else updateRoamBadges();
        return;
      }
      const pendingDelay = roamBot.pendingRestartDelay;
      roamBot.pendingRestartDelay = 0;
      resumePacing(pendingDelay);
      return;
    }
    // 刚打完目标战时，后面的礼物/剧情会被下一次重开重置，不在这里拦。
    if (!roamBot.sawBattle && !adv.battle && adv.pending
      && (adv.pending.type === "gift" || (adv.pending.type === "riddle" && adv.pending.waitAt))) {
      stopRoam("pending", "有礼物/剧情需要手动选择");
      return;
    }
    const beforeBattle = roamBot.sawBattle;
    const result = roam.next(save, roamTargetId, roamBot, Date.now(), roamLimits());
    roamBot.sawBattle = result.prev.sawBattle;
    roamBot.gonePolls = result.prev.gonePolls;
    roamBot.attempts = result.prev.attempts;

    switch (result.action) {
      case "caught": {
        const name = result.row ? result.row.name : "目标";
        stopRoam("caught", `已捕获${name}！`);
        return;
      }
      case "battle": {
        if (!beforeBattle) roamLog(`${result.row ? result.row.name : "目标"} 遭遇战开始`);
        roamBot.phase = "battle";
        break;
      }
      case "wait": {
        roamBot.phase = result.phase === "battle-end" ? "battle-end" : "waiting";
        break;
      }
      case "navigate": {
        startNavigate(result.chapter, result.row);
        return;
      }
      case "restart": {
        const battleLog = document.querySelector("#battle-log");
        const text = battleLog ? String(battleLog.textContent || "") : "";
        if (/PC|plein|满|complet/i.test(text)) {
          stopRoam("pc-full", "PC 已满，先腾出空间");
          return;
        }
        const cycleNow = Date.now();
        const chapter = save.adv && save.adv.chapter;
        const sampled = pacing.sampleCleanCycle(
          roamBot.cycleSamples,
          {
            cleanCycle: roamBot.cleanCycle,
            lastRestartAt: roamBot.lastRestartAt,
            lastRestartChapter: roamBot.lastRestartChapter,
          },
          cycleNow,
          chapter,
        );
        roamBot.cycleSamples = sampled.samples;
        roamBot.cleanCycle = false;
        applyPacing(decidePacing(save));
        break;
      }
      case "stop": {
        stopRoam(result.reason, stopMessageFor(result));
        return;
      }
      default:
        break;
    }
    if (screen === "roam") renderRoam(save);
    else updateRoamBadges();
  }

  function scheduleRestart(delayMs = ROAM_RESTART_DELAY) {
    if (roamBot.restarting) return;
    const session = roamBot.session;
    roamBot.restarting = true;
    roamBot.restartTimer = setTimeout(async () => {
      roamBot.restartTimer = null;
      const alive = () => roamBot.running && roamBot.session === session;
      try {
        if (!alive()) return;
        if (document.visibilityState === "hidden") {
          roamBot.pendingRestartDelay = delayMs || ROAM_RESTART_DELAY;
          return;
        }
        const save = readSave();
        const st = roam.state(save, roamTargetId, Date.now());
        if (!alive()) return;
        if (!save || st.kind === "no-save") {
          stopRoam("no-save", "没有找到存档");
          return;
        }
        if (st.kind === "caught") {
          stopRoam("caught", `已捕获${st.row.name}！`);
          return;
        }
        if (roam.hasBattle(save)) {
          roamBot.pendingRestartDelay = delayMs || ROAM_RESTART_DELAY;
          return;
        }
        if (st.kind === "away" && st.row) {
          roamBot.phase = "waiting";
          return;
        }
        if (st.kind !== "here") {
          stopRoam(st.kind, stopMessageFor({ reason: st.kind, row: st.row, snap: st.snap }));
          return;
        }
        const ok = await restartChapter(st.snap.chapter, session);
        if (!alive()) return;
        if (!ok) {
          stopRoam("restart-failed", "没找到“重新开始”按钮，已停止");
          return;
        }
        roamLog("已重开本章");
        roamBot.lastRestartAt = Date.now();
        roamBot.lastRestartChapter = st.snap.chapter;
        roamBot.cleanCycle = true;
        roamBot.phase = "waiting";
        if (screen === "roam") renderRoam(readSave());
        else updateRoamBadges();
      } catch (error) {
        if (!alive()) return;
        stopRoam("restart-error", "重开时出错，已停止");
      } finally {
        if (roamBot.session === session) roamBot.restarting = false;
      }
    }, delayMs);
  }

  function decidePacing(save) {
    const cycleMs = pacing.cycleEstimate(roamBot.cycleSamples) || pacing.DEFAULT_CYCLE_MS;
    const targetPerHour = pacing.targetRate(roamBot.protection, cycleMs);
    const decision = pacing.decide(
      pacingState,
      {
        stopAtMs: roamBot.stopAtMs,
        remainingWild: roam.remainingWildNodes(save),
        targetPerHour,
      },
      Date.now(),
    );
    pacingState = decision.state;
    pacing.save(localStorage, pacingState);
    return decision.action;
  }

  function applyPacing(action) {
    if (action.action === "end") {
      stopRoam("rest", action.reason === "daily-stop" ? "到收工时间，今天先到这" : "今天收工");
      return;
    }
    if (action.action === "pause") {
      const minutes = Math.max(1, Math.round(action.pauseMs / 60000));
      roamBot.cleanCycle = false;
      roamBot.phase = "resting";
      roamBot.restUntil = Date.now() + action.pauseMs;
      roamBot.restKind = action.kind;
      roamBot.resumeDelayMs = action.delayMs || 0;
      roamLog(action.kind === "long" ? `长休息约 ${minutes} 分钟` : `短暂停顿约 ${minutes} 分钟`);
      return;
    }
    if (action.action === "linger") {
      const save = readSave();
      roamBot.cleanCycle = false;
      roamBot.phase = "lingering";
      roamBot.linger = {
        startWild: roam.wildCount(save),
        extraBattles: action.extraBattles,
        startedAt: Date.now(),
        maxMs: action.maxMs,
        delayMs: action.delayMs,
        chapter: save && save.adv ? save.adv.chapter : null,
      };
      roamLog(`先在当前章节再打 ${action.extraBattles} 场，然后重开`);
      return;
    }
    roamBot.phase = "restarting";
    roamLog(`未捕获，准备重开（第 ${roamBot.attempts} 次）`);
    scheduleRestart(action.delayMs);
  }

  function resumePacing(delayMs = ROAM_RESTART_DELAY) {
    const save = readSave();
    if (!save) {
      stopRoam("no-save", "没有找到存档");
      return;
    }
    const st = roam.state(save, roamTargetId, Date.now());
    if (st.kind === "caught") {
      stopRoam("caught", `已捕获${st.row.name}！`);
      return;
    }
    if (roam.hasBattle(save)) {
      roamBot.pendingRestartDelay = delayMs || ROAM_RESTART_DELAY;
      roamBot.phase = "battle";
      if (screen === "roam") renderRoam(save);
      else updateRoamBadges();
      return;
    }
    const stop = pacing.stopReason({
      stopAtMs: roamBot.stopAtMs,
      startedAt: roamBot.startedAt,
      minutes: roamConfig.minutes,
    }, Date.now());
    if (stop === "daily-stop") {
      stopRoam("rest", "到收工时间，今天先到这");
      return;
    }
    if (stop === "timeout") {
      stopRoam("timeout", "已到本次挂机时间上限");
      return;
    }
    if (st.kind === "here") {
      roamBot.phase = "restarting";
      scheduleRestart(delayMs);
      return;
    }
    if (st.kind === "away" && st.row) {
      startNavigate(st.row.chapter, st.row);
      return;
    }
    stopRoam(st.kind, stopMessageFor({ reason: st.kind, row: st.row, snap: st.snap }));
  }

  function handleLinger() {
    const linger = roamBot.linger;
    if (!linger) return;
    const now = Date.now();
    const save = readSave();
    if (!save) {
      stopRoam("no-save", "没有找到存档");
      return;
    }
    const st = roam.state(save, roamTargetId, now);
    if (st.kind === "caught") {
      stopRoam("caught", `已捕获${st.row.name}！`);
      return;
    }
    if (roam.hasBattle(save)) {
      roamBot.phase = "battle";
      if (screen === "roam") renderRoam(save);
      else updateRoamBadges();
      return;
    }
    if (st.kind === "away" && st.row) {
      roamBot.linger = null;
      startNavigate(st.row.chapter, st.row);
      return;
    }
    if (st.kind !== "here") {
      roamBot.linger = null;
      stopRoam(st.kind, stopMessageFor({ reason: st.kind, row: st.row, snap: st.snap }));
      return;
    }
    if (roam.lingerDone(linger, save, now)) {
      const delay = linger.delayMs;
      roamBot.linger = null;
      resumePacing(delay);
      return;
    }
    roamBot.phase = "lingering";
    if (screen === "roam") renderRoam(save);
    else updateRoamBadges();
  }

  function startNavigate(chapter, row) {
    if (roamBot.restarting) return;
    roamBot.cleanCycle = false;
    roamBot.cycleSamples = [];
    if (roam.hasBattle(readSave())) {
      roamBot.pendingRestartDelay = ROAM_RESTART_DELAY;
      roamBot.phase = "battle";
      return;
    }
    const session = roamBot.session;
    const target = row || null;
    roamBot.restarting = true;
    roamBot.phase = "navigating";
    roamLog(`${target ? target.name : "目标"} 换到 ${
      target ? target.chapterLabel : "新章节"
    }，正在前往`);
    navigateChapter(chapter, session)
      .then((ok) => {
        if (!roamBot.running || roamBot.session !== session) return;
        if (!ok) {
          stopRoam("navigate-failed", "没能前往目标章节，已停止");
          return;
        }
        roamLog("已到达目标章节");
        roamBot.phase = "waiting";
        if (screen === "roam") renderRoam(readSave());
        else updateRoamBadges();
      })
      .catch(() => {
        if (roamBot.running && roamBot.session === session) {
          stopRoam("navigate-failed", "前往目标章节时出错，已停止");
        }
      })
      .finally(() => {
        if (roamBot.session === session) roamBot.restarting = false;
      });
  }

  async function navigateChapter(chapter, session) {
    const alive = () => roamBot.running && roamBot.session === session;
    if (!alive() || document.visibilityState === "hidden") return false;
    const region = roam.chapterInfo(chapter).region;
    if (!region) {
      roamLog("目标章节没有地区信息", "error");
      return false;
    }
    if (!document.querySelector("#screen-adventure.active")) {
      const tab = document.querySelector('#tabs [data-screen="adventure"]');
      if (tab) {
        tab.click();
        await delay(400);
      }
    }
    if (!alive()) return false;
    const chapterBtn = document.querySelector("#chapter-btn");
    if (!chapterBtn) {
      roamLog("找不到章节按钮", "error");
      return false;
    }
    chapterBtn.click();
    const map = await waitFor(() => {
      const el = document.querySelector("#screen-map");
      return el && el.classList.contains("active") ? el : null;
    }, 2000);
    if (!alive()) return false;
    if (!map) {
      roamLog("进度地图没有打开", "error");
      return false;
    }

    let row = document.querySelector(`.mp-row[data-ch="${chapter}"]`);
    if (!row) {
      const regionTab = document.querySelector(`.rg.open[data-rg="${region}"]`);
      if (!regionTab) {
        roamLog(`找不到地区标签 ${region}`, "error");
        return false;
      }
      regionTab.click();
      row = await waitFor(
        () => document.querySelector(`.mp-row[data-ch="${chapter}"]`),
        2000,
      );
    }
    if (!alive()) return false;
    if (!row) {
      roamLog(`找不到章节行 ${chapter}`, "error");
      return false;
    }
    row.click();
    const go = await waitFor(() => {
      const el = document.querySelector(`.mp-go[data-go="${chapter}"]`);
      return el && !el.disabled ? el : null;
    }, 2000);
    if (!alive()) return false;
    if (!go) {
      roamLog("找不到“前往章节”按钮", "error");
      return false;
    }
    go.click();
    const switched = await waitFor(() => {
      const save = readSave();
      return save && save.adv && save.adv.chapter === chapter ? save : null;
    }, 2500);
    if (!alive()) return false;
    if (!switched) {
      roamLog(`前往后章节未切换（${readSave()?.adv?.chapter ?? "?"}）`, "error");
      return false;
    }
    return true;
  }

  async function performChapterRestart(chapter, { alive = () => true, log = null } = {}) {
    const cancelled = { ok: false, cancelled: true };
    const fail = (message) => {
      if (log) log(message);
      return { ok: false, message };
    };
    if (!alive() || document.visibilityState === "hidden") return cancelled;
    if (!document.querySelector("#screen-adventure.active")) {
      const tab = document.querySelector('#tabs [data-screen="adventure"]');
      if (tab) {
        tab.click();
        await delay(400);
      }
    }
    if (!alive()) return cancelled;
    const chapterBtn = document.querySelector("#chapter-btn");
    if (!chapterBtn) return fail("找不到章节按钮");
    chapterBtn.click();
    const map = await waitFor(() => {
      const el = document.querySelector("#screen-map");
      return el && el.classList.contains("active") ? el : null;
    }, 2000);
    if (!alive()) return cancelled;
    if (!map) return fail("进度地图没有打开");
    const row = await waitFor(
      () => document.querySelector(`.mp-row[data-ch="${chapter}"]`),
      2000,
    );
    if (!alive()) return cancelled;
    if (!row) return fail(`找不到章节行 ${chapter}`);
    row.click();
    const restart = await waitFor(() => {
      const el = document.querySelector(`.mp-restart[data-restart="${chapter}"]`);
      return el && !el.disabled ? el : null;
    }, 2000);
    if (!alive()) return cancelled;
    if (!restart) return fail("找不到“重新开始”按钮");
    restart.click();
    await delay(800);
    return alive() ? { ok: true } : cancelled;
  }

  async function restartChapter(chapter, session) {
    const result = await performChapterRestart(chapter, {
      alive: () => roamBot.running && roamBot.session === session,
      log: (message) => roamLog(message, "error"),
    });
    return result.ok;
  }

  async function restartCurrentChapter() {
    if (restartBusy) return;
    if (!chapterRestart) {
      showDexToast("重开模块没有加载", 4000);
      return;
    }
    const save = readSave();
    const reason = chapterRestart.refusal(save, {
      roamRunning: roamBot.running,
      roamRestarting: roamBot.restarting,
    });
    if (reason) {
      showDexToast(reason, 4000);
      return;
    }
    restartBusy = true;
    try {
      const result = await performChapterRestart(save.adv.chapter);
      if (!result.ok && !result.cancelled) showDexToast(result.message, 4000);
    } catch (error) {
      showDexToast("重开时出错", 4000);
    } finally {
      restartBusy = false;
    }
  }

  function localDayKey() {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
      }).format(new Date());
    } catch (error) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function tasteFromDom(root, banner = null) {
    const multi = [...root.querySelectorAll("[style*='--tc'], [style*='--c']")]
      .some((el) => /#d9a8ff/i.test(el.getAttribute("style") || "")) ||
      /所有颜色|Toutes les couleurs|Week-end multicolore/.test(
        `${root.textContent || ""} ${banner?.textContent || ""}`) ||
      !!banner?.querySelector(".bb-chip img[src*='mystery-candy']");
    if (multi) return "all";
    const scoped = [
      ...root.querySelectorAll(".bb-got img"),
      ...root.querySelectorAll(".bb-chip img"),
      ...root.querySelectorAll(".mp-items img"),
    ];
    for (const img of scoped) {
      const found = /assets\/items\/(taste-(spicy|sour|dry|bitter|sweet))\.png/
        .exec(img.getAttribute("src") || "");
      if (found) return found[2];
    }
    for (const img of scoped) {
      if (/assets\/items\/mystery-candy\.png/.test(img.getAttribute("src") || "")) return "all";
    }
    const text = root.textContent || "";
    if (/辣味|Épicé/.test(text)) return "spicy";
    if (/酸味|Acide/.test(text)) return "sour";
    if (/涩味|Sec/.test(text)) return "dry";
    if (/苦味|Amer/.test(text)) return "bitter";
    if (/甜味|Sucré/.test(text)) return "sweet";
    return null;
  }

  function bossFromText(text) {
    let boss = null;
    let length = 0;
    for (const [id, mon] of Object.entries(self.PokecatchBattleData?.pokemon || {})) {
      const name = mon?.name;
      if (!name || name.length <= length || !text.includes(name)) continue;
      boss = Number(id);
      length = name.length;
    }
    return boss;
  }

  function readBossDom() {
    const root = document.querySelector("#bloc-root");
    if (!root) return { boss: null, taste: null };
    const image = root.querySelector(".bb-boss img");
    const src = image?.getAttribute("src") || "";
    const boss = Number((/assets\/pokemon\/(?:art\/still\/)?(\d+)\.png/.exec(src) || [])[1]) || null;
    const banner = document.querySelector(".rh-hb.bloc");
    return { boss, taste: tasteFromDom(root, banner) };
  }

  function readBossBanner() {
    const banner = document.querySelector('#screen-raid [data-raid-page="bloc"]')
      || document.querySelector("#screen-raid .rh-hb.bloc") || document.querySelector(".rh-hb.bloc");
    if (!banner) return { boss: null, taste: null };
    return {
      boss: bossFromText(banner.textContent || ""),
      taste: tasteFromDom(banner, banner),
    };
  }

  function readRecommendCache(day) {
    try {
      const stored = JSON.parse(localStorage.getItem("pokecatch-egg-lens-recommend-context-v2") || "null");
      return stored?.day === day ? stored : null;
    } catch (error) {
      return null;
    }
  }

  function writeRecommendCache(day, patch) {
    try {
      const current = readRecommendCache(day) || { day };
      localStorage.setItem("pokecatch-egg-lens-recommend-context-v2", JSON.stringify({
        ...current,
        ...patch,
        day,
      }));
    } catch (error) {
      // localStorage 不可用时只在本页生效。
    }
  }

  function readCandyContext(save) {
    const base = { canRecommend: false };
    if (!save) return { ...base, blockedReason: "no-day" };
    const run = save.candy?.run;
    if (run) return { day: run.day, type: run.type, floor: run.floor,
      canRecommend: Boolean(run.day && run.type), blockedReason: "run-active" };
    const pageRoot = document.querySelector("#candy-root");
    const banner = document.querySelector('#screen-raid [data-raid-page="candy"]')
      || document.querySelector("#screen-raid .rh-hb.candy") || document.querySelector(".rh-hb.candy");
    const root = pageRoot || banner;
    const typeEl = root?.querySelector(".cr-type [data-type]") || root?.querySelector("[data-type]");
    const day = pageRoot?.dataset?.day || localDayKey();
    const last = save.candy?.last;
    const lastType = last?.day === day ? last.type : null;
    const cached = readRecommendCache(day)?.candy;
    const type = lastType || typeEl?.getAttribute("data-type") || cached?.type;
    if (!type) return { ...base, day, blockedReason: "no-day" };
    // A played date records a run, not the remaining attempts. Let the game
    // decide whether its team picker is available for another run.
    if (cached?.type !== type) writeRecommendCache(day, { candy: { type } });
    return { day, type, floor: 1, canRecommend: true, blockedReason: null };
  }

  function readBlocContext(save) {
    const base = { canRecommend: false };
    if (!save) return { ...base, blockedReason: "no-day" };
    const day = localDayKey();
    const last = save.bloc?.last;
    const dom = last?.day === day ? { boss: last.boss, taste: last.taste } : readBossDom();
    if (!dom.boss || !dom.taste) {
      const banner = readBossBanner();
      dom.boss = dom.boss || banner.boss;
      dom.taste = dom.taste || banner.taste;
    }
    const cached = readRecommendCache(day)?.bloc;
    dom.boss = dom.boss || cached?.boss || null;
    dom.taste = dom.taste || cached?.taste || null;
    if (!dom.boss || !dom.taste) return { ...base, day, boss: dom.boss, taste: dom.taste, blockedReason: "no-day" };
    if (cached?.boss !== dom.boss || cached?.taste !== dom.taste) writeRecommendCache(day, { bloc: dom });
    return { day, ...dom, canRecommend: true, blockedReason: null };
  }

  function readRecommendContext(save) {
    return {
      save,
      candy: readCandyContext(save),
      bloc: readBlocContext(save),
    };
  }

  function recommendSignature(context, roster) {
    const signature = saveSignatureOf();
    const shinyDex = signature
      ? signature.shinyIds(context?.save?.dex)
      : Object.entries(context?.save?.dex || {})
        .filter(([, entry]) => entry?.shiny)
        .map(([id]) => id).join(",");
    const tracked = roster ?? recommender.candidateMons(context?.save).sort((left, right) =>
      String(left.uid ?? left.id).localeCompare(String(right.uid ?? right.id)));
    const mons = signature
      ? JSON.stringify(signature.mons(tracked))
      : tracked.map((mon) => JSON.stringify([
        mon.uid, mon.id, mon.level, mon.rank, mon.shiny ? 1 : 0,
        mon.statMult, mon.hpMult, mon.reg, mon.ban, mon.taste?.h, mon.taste?.up,
      ])).join("|");
    const arceus = signature?.arceusRoster?.(context?.save);
    // A draft change affects the current team score. Existing recommendations
    // still describe the same lineup under the same battle conditions.
    return [
      gameBuild(),
      context?.candy?.day, context?.candy?.type,
      ...(roster ? [context?.candy?.floor, context?.candy?.blockedReason === "run-active",
        JSON.stringify(roster.map(mon => mon.uid))] : []),
      context?.bloc?.day, context?.bloc?.boss, context?.bloc?.taste,
      context?.save?.adv?.unlocked, JSON.stringify(context?.save?.adv?.badges || []),
      context?.save?.link?.to, shinyDex, mons,
      ...(arceus?.some(group => group.length) ? [JSON.stringify(arceus)] : []),
    ].join(";");
  }

  function currentRecommendSignature(context) {
    return recommendSignature(context, [
      ...recommender.currentTeam(context?.save, "candy"),
      ...recommender.currentTeam(context?.save, "bloc"),
    ]);
  }

  function recommendModel(save) {
    const context = readRecommendContext(save);
    recommendController.updateContext(context);
    const snapshot = recommendController.snapshot();
    return {
      tab: recommendTab,
      status: recommendReading ? "computing" : snapshot.status,
      result: snapshot.result,
      preview: snapshot.preview,
      at: snapshot.at,
      error: snapshot.error,
      stale: snapshot.stale,
      context,
      current: currentRecommend,
      currentStatus: currentRecommendStatus,
      currentStale: !!currentRecommend && currentRecommendKey !== currentRecommendSignature(context),
      fillStatus,
      jobs: teamJobCenter.snapshot().jobs,
      job: teamJobCenter.forTab(recommendTab),
    };
  }

  function showRecommendToast(text, state = "info", duration = 8000) {
    const el = shadow?.querySelector("#recommend-toast");
    if (!el) return;
    el.dataset.state = state;
    el.innerHTML = `<span>${esc(text)}</span><button type="button" data-rec-toast-close aria-label="关闭">×</button>`;
    el.hidden = false;
    if (recommendToastTimer) clearTimeout(recommendToastTimer);
    recommendToastTimer = duration
      ? setTimeout(() => { el.hidden = true; }, duration)
      : 0;
  }

  function hideRecommendToast() {
    if (recommendToastTimer) {
      clearTimeout(recommendToastTimer);
      recommendToastTimer = 0;
    }
    const el = shadow?.querySelector("#recommend-toast");
    if (el) el.hidden = true;
  }

  function stopRecommendSpinner() {
    if (!recommendSpinnerTimer) return;
    clearInterval(recommendSpinnerTimer);
    recommendSpinnerTimer = 0;
  }

  function startRecommendSpinner() {
    if (recommendSpinnerTimer) return;
    let angle = 0;
    recommendSpinnerTimer = setInterval(() => {
      const icons = shadow ? [...shadow.querySelectorAll("[data-rec-spinner]")] : [];
      if (!icons.length) {
        stopRecommendSpinner();
        return;
      }
      angle = (angle + 30) % 360;
      for (const icon of icons) icon.style.transform = `rotate(${angle}deg)`;
    }, 80);
  }

  function undergroundPredictionModel(save, squads) {
    const { themes, expeditionAt, deepest } = self.PokecatchUndergroundRequest;
    const count = Math.min(4, 1 + Math.max(0, Math.floor(Number(save?.under?.extra) || 0)));
    const indices = new Set(Array.from({ length: count }, (_, bay) => bay));
    for (const { bay } of squads) if (bay < 4) indices.add(bay);
    const bays = save ? [...indices].sort((left, right) => left - right).map(bay => {
      const expedition = expeditionAt(save, bay);
      return { bay, occupied: Boolean(expedition), theme: themes[expedition?.theme ?? save.under?.next?.[bay]] || "" };
    }) : [];
    const bay = (bays.find(row => row.bay === undergroundBay) || bays.find(row => !row.occupied) || bays[0])?.bay;
    const expedition = expeditionAt(save, bay);
    const gameBay = bay == null || expedition ? null : document.querySelector(`#screen-underground [data-bay="${bay}"]`);
    const gameStart = gameBay?.querySelector("[data-ug-from]");
    const starts = expedition ? [expedition.from ?? 1] : gameStart?.options.length ? Array.from(gameStart.options, option => Number(option.value))
      .filter(value => Number.isInteger(value) && value > 0)
      : [1, ...[25, 50, 75, 100, 150].filter(floor => floor <= deepest(save))];
    const start = [undergroundStart, gameStart ? Number(gameStart.value) : undergroundSlotStart(save, bay)]
      .find(floor => starts.includes(floor)) ?? starts[0] ?? 1;
    const teamUids = !expedition && bay != null ? readNativeFillTeam(`under:${bay}`, save) : [];
    const currentTeam = Array.isArray(teamUids) && teamUids.length === 3 && new Set(teamUids).size === 3 ? teamUids : undefined;
    const generatedTheme = expedition?.theme ?? save?.under?.next?.[bay];
    const hasGameTheme = Object.hasOwn(themes, generatedTheme);
    const theme = hasGameTheme ? generatedTheme : undergroundTheme;
    const key = JSON.stringify([bay, start, theme, expedition?.start, expedition?.recalled]);
    const savedReport = undergroundReports.get(bay);
    const report = savedReport?.key === key ? savedReport : null;
    let result = report?.result;
    if (result && !expedition && !sameTeamOrder(currentTeam ?? [], report.source?.selection?.currentTeam ?? [])) {
      const recommended = result.recommended;
      const matches = currentTeam && sameTeamOrder(currentTeam, recommended?.team?.map(mon => mon.uid));
      const members = matches && report.source?.save && undergroundEstimateKey(save, currentTeam);
      const sameMembers = members && members === undergroundEstimateKey(report.source.save, currentTeam);
      result = { ...result, current: sameMembers ? recommended : null, currentUnavailable: false };
    }
    return { bays, bay, starts, start, theme, currentTeam, key, occupied: Boolean(expedition), themes: hasGameTheme || expedition ? null : themes,
      status: undergroundRunning ? "computing" : undergroundPlanStatus === "idle" ? "idle" : "busy", error: report?.error, result,
      progress: undergroundProgress };
  }

  function undergroundPanelOpen() {
    return screen === "recommend" && recommendTab === "under";
  }

  function legendPanelOpen() {
    return screen === "recommend" && recommendTab === "legend";
  }

  function teamJobText(job) {
    if (!job) return "";
    if (job.status === "succeeded") return "已完成";
    if (job.status === "failed") return "失败";
    if (job.status === "cancelled") return "已取消";
    const progress = job.progress;
    if (progress?.stage === "prepare") return "准备中";
    const total = progress?.total || progress?.teamTotal;
    const done = progress?.total ? (progress.done ?? progress.completed) : progress?.teamCompleted;
    return total > 0 && Number.isInteger(done) && done >= 0 && done <= total ? `${done}/${total}` : "计算中";
  }

  function resumeTeamTab() {
    return teamJobCenter.snapshot().summary?.job?.tab ?? undefined;
  }

  function updateTeamActivity() {
    if (!shadow) return;
    const snapshot = teamJobCenter.snapshot();
    const labels = Object.fromEntries(snapshot.jobs.flatMap(job => {
      if (!teamActivityNames[job.tab] || (job.status !== "running" && job.seen !== false)) return [];
      return [[job.tab, teamJobText(job)]];
    }));
    const summary = snapshot.summary;
    const summaryText = summary
      ? `${teamActivityNames[summary.job.tab] || summary.job.tab}${summary.activeCount > 1 ? ` · ${summary.activeCount} 个任务` : ""} ${teamJobText(summary.job)}`
      : "";
    for (const badge of shadow.querySelectorAll("[data-team-activity]")) {
      const tab = badge.dataset.teamActivity;
      const text = tab ? labels[tab] || "" : summaryText;
      if (badge.textContent !== text) badge.textContent = text;
      badge.hidden = !text;
    }
  }

  function renderTeamIfOpen(tab) {
    if (screen === "recommend" && recommendTab === tab) {
      const job = teamJobCenter.forTab(tab);
      if (job && job.status !== "running" && job.seen === false) teamJobCenter.markSeen(job.id);
      renderRecommend(readSave());
    } else updateTeamActivity();
  }

  const lastProgressRender = new Map();
  function renderRankedIfOpen(tab) {
    const job = teamJobCenter.forTab(tab);
    if (job?.status === "running" && job.progress) {
      const now = Date.now();
      const last = lastProgressRender.get(tab);
      if (last?.id === job.id && now - last.at < 100) return;
      lastProgressRender.set(tab, { id: job.id, at: now });
    }
    renderTeamIfOpen(tab);
  }

  function renderLegendIfOpen() { renderRankedIfOpen("legend"); }

  function leaguePanelOpen() {
    return screen === "recommend" && recommendTab === "league";
  }

  function renderLeagueIfOpen() { renderRankedIfOpen("league"); }

  async function runTeamJob(tab, {
    label, scope = "", focus = null, progress = () => null, cancel = () => {},
    resultStatus = result => result?.status === "error" ? (result.error || "计算失败") : null,
  }, work) {
    const job = teamJobCenter.start({ tab, label, scope, focus, progress, cancel });
    renderTeamIfOpen(tab);
    try {
      const result = await work();
      if (teamJobCenter.get(job.id)?.status === "running") {
        const failure = resultStatus?.(result);
        if (failure) teamJobCenter.fail(job.id, failure);
        else teamJobCenter.succeed(job.id, {
          cached: result?.cached === true || (result?.cache?.simulated === 0 && result.cache.reused > 0),
        });
        if (screen === "recommend" && recommendTab === tab) teamJobCenter.markSeen(job.id);
      }
      return result;
    } catch (error) {
      const current = teamJobCenter.get(job.id);
      if (current?.status === "running") {
        if (error?.name === "AbortError") teamJobCenter.cancel(job.id);
        else teamJobCenter.fail(job.id, error);
      }
      throw error;
    } finally {
      renderTeamIfOpen(tab);
    }
  }

  function applyTeamFocus(focus) {
    if (!focus || !shadow) return;
    if (focus.kind === "under") {
      const slot = shadow.querySelector(".recommend-slot");
      if (!slot) return;
      if (focus.bay == null) {
        slot.querySelector(".under-remaining")?.scrollIntoView?.({ block: "nearest" });
        return;
      }
      const details = [...slot.querySelectorAll("details[data-rec-disclosure]")]
        .find(node => node.dataset.recDisclosure === "under-compare");
      if (details) details.open = true;
      const target = [...slot.querySelectorAll("[data-under-slot]")]
        .find(node => Number(node.dataset.underSlot) === focus.bay);
      (target || details)?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    if (focus.kind === "legend" && focus.zone == null) return;
    if (focus.kind === "league" && focus.region == null) return;
    const key = focus.kind === "legend" ? `legend-zone-${focus.zone}`
      : focus.kind === "league" ? `league-region-${focus.region}` : null;
    if (!key) return;
    const slot = shadow.querySelector(".recommend-slot");
    const target = [...(slot?.querySelectorAll("details[data-rec-disclosure]") || [])]
      .find(details => details.dataset.recDisclosure === key);
    if (!target) return;
    if (target.closest?.("[data-rec-target]")?.hidden) filterTeamTargets(slot, true);
    target.open = true;
    target.scrollIntoView?.({ block: "nearest" });
  }

  async function focusTeamJob(id) {
    const job = teamJobCenter.get(id);
    if (!job) return;
    teamJobCenter.markSeen(id);
    recommendTab = job.tab;
    recommendFocus = job.focus;
    if (job.focus?.kind === "under" && job.focus.bay != null) undergroundBay = job.focus.bay;
    showScreen("recommend");
    if (job.focus) applyTeamFocus(job.focus);
    else shadow.querySelector?.(".team-body")?.scrollIntoView?.({ block: "start" });
  }

  function openTeamShortcut(tab) {
    const job = teamJobCenter.forTab(tab);
    if (job && (job.status === "running" || job.seen === false)) {
      void focusTeamJob(job.id);
      return;
    }
    recommendTab = tab;
    showScreen("recommend");
  }

  function gameBuild() {
    const preload = document.querySelectorAll?.('link[rel~="preload"][as="script"]') ?? [];
    return self.PokecatchUndergroundRequest.pageBuild(Array.from(document.scripts, script => script.src)
      .concat(Array.from(preload, link => link.href)));
  }

  async function requestLegend(save, zones, seeds, { asOf, signal, build, markCached }, onProgress) {
    signal.throwIfAborted();
    if (!build) throw new Error("未识别到当前游戏版本，请刷新游戏页后重试");
    const client = simulationClientOf();
    if (!client) throw new Error("模拟请求模块未加载，请刷新游戏页后重试");
    const request = {
      mode: "legend", save, zones, seeds, build, asOf, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      acceptCompressedResults: true,
    };
    let runId = null;
    const forward = progress => {
      if (!signal.aborted) onProgress?.(progress);
    };
    onLegendProgress = forward;
    const clear = () => {
      if (legendRunId === runId) legendRunId = null;
      if (onLegendProgress === forward) onLegendProgress = null;
    };
    signal.addEventListener("abort", clear, { once: true });
    try {
      const response = await client.request({
        request,
        signal,
        onRun: id => { runId = id; legendRunId = id; },
        onProgress: forward,
      });
      applyUndergroundResponse(response);
      if (response.code === "setup-required") throw new Error("请到「地下通道」安装本地模拟器");
      const results = response.result?.results;
      if (!response.ok || !results || Array.isArray(results) || zones.some(({ zone, teams, generate }) =>
        !Array.isArray(results[zone]) || (generate !== "client" && results[zone].length !== teams.length))) {
        throw new Error(response.error || "本地模拟器未返回传说结果，请检查安装和版本");
      }
      if (response.cache?.battlesSimulated === 0 && response.cache.battlesReused > 0) markCached?.();
      return results;
    } finally {
      signal.removeEventListener("abort", clear);
      clear();
    }
  }

  async function computeLegendZone(save, zone, tier, settings, publish, options) {
    const { action, asOf, signal, build = gameBuild() } = options;
    signal.throwIfAborted();
    const target = legendModel.targets(save, asOf).find(row => row.zone === zone);
    if (target?.boss == null || !Number.isInteger(tier) || tier < 1 || tier > target.maxTier) {
      throw new Error("此传说区域或精英阶当前不可用");
    }
    const plan = planLegendZone(save, zone, tier, settings, action, asOf);
    publish({ stage: "legend", zone, tier, teamCompleted: 0, teamTotal: plan.request.teams.length });
    const results = await runLegendPlans(save, [plan], settings.seeds, { asOf, signal, build, markCached: options.markCached }, publish);
    return results[zone];
  }

  function planLegendZone(save, zone, tier, settings, action, asOf) {
    const bestFirst = (left, right) => right.wins - left.wins || right.worstHp - left.worstHp || right.avgHp - left.avgHp;
    if (action === "scan" || action === "recommend") {
      return {
        request: { zone, tier, teams: [], generate: "client", candidates: settings.candidates },
        received: [],
        finished: new Set(),
        resultOf: rows => ({
          tier,
          teams: rows.filter(Boolean).sort(bestFirst).slice(0, settings.candidates),
        }),
      };
    }
    const current = legendModel.currentTeam(save, zone);
    const teams = current?.team.length
      ? [{ team: current.team, order: current.team.map(mon => mon.uid) }]
      : [];
    return {
      request: { zone, tier, teams },
      received: [],
      finished: new Set(),
      resultOf: rows => ({
        tier,
        current: current && rows[0] ? { ...rows[0], source: current.source } : null,
        ...(current ? { warnings: current.warnings } : {}),
      }),
    };
  }

  async function runLegendPlans(save, plans, seeds, options, publish) {
    const zones = plans.map(plan => plan.request);
    const byZone = new Map(plans.map(plan => [plan.request.zone, plan]));
    const rows = zones.length ? await requestLegend(save, zones, seeds, options, progress => {
      if (progress?.stage === "prepare") {
        publish({ stage: "prepare" });
        return;
      }
      const { zone, teamIndex, result } = progress;
      const plan = byZone.get(zone);
      if (!plan || !Number.isInteger(teamIndex) || teamIndex < 0) return;
      const teamTotal = Number.isInteger(progress.teamTotal) ? progress.teamTotal : plan.request.teams.length;
      if (teamIndex >= teamTotal) return;
      const { tier } = plan.request;
      plan.teamTotal = teamTotal;
      plan.finished.add(teamIndex);
      if (result) plan.received[teamIndex] = result;
      publish({ stage: "legend", zone, tier, teamCompleted: plan.finished.size, teamTotal },
        result ? { [zone]: plan.resultOf(plan.received) } : undefined);
    }) : {};
    return Object.fromEntries(plans.map(({ request: { zone }, resultOf }) => [zone, resultOf(rows[zone] ?? [])]));
  }

  async function computeLegendScan(save, settings, publish, { asOf, signal, cached = {}, markCached }) {
    signal.throwIfAborted();
    const targets = legendModel.targets(save, asOf).filter(target =>
      target.boss != null && !target.complete
      && legendModel.matchesRegion(target, settings.region));
    const reusable = {};
    const plans = [];
    for (const { zone, nextTier } of targets) {
      signal.throwIfAborted();
      const hit = cached[zone];
      const matching = (hit?.tier ?? nextTier) === nextTier ? hit : undefined;
      if (Array.isArray(matching?.teams)) {
        reusable[zone] = matching;
        continue;
      }
      const plan = planLegendZone(save, zone, nextTier, settings, "scan", asOf);
      const { resultOf } = plan;
      plans.push({ ...plan, resultOf: rows => ({ ...matching, ...resultOf(rows) }) });
      if (plans.length % 4 === 0) await delay(0);
    }
    publish({ stage: "legend", done: Object.keys(reusable).length, total: targets.length });
    signal.throwIfAborted();
    const completed = new Set(Object.keys(reusable));
    if (!plans.length && completed.size) markCached?.();
    const results = await runLegendPlans(save, plans, settings.seeds, { asOf, signal, build: gameBuild(), markCached }, (progress, partial) => {
      if (progress.zone != null && Number.isInteger(progress.teamCompleted)
        && progress.teamCompleted === progress.teamTotal && !completed.has(progress.zone)) {
        completed.add(progress.zone);
        progress.done = completed.size;
      }
      publish(progress, partial);
    });
    signal.throwIfAborted();
    for (const { request: { zone } } of plans) {
      if (completed.has(zone)) continue;
      completed.add(zone);
      publish({ stage: "legend", done: completed.size }, { [zone]: results[zone] });
    }
    return { ...reusable, ...results };
  }

  function teamScopeLabel(settings) {
    const region = settings?.region;
    if (region === "mega") return "Mega 周本";
    return !region || region === "all" ? "全部地区" : dexRegions[region] || region;
  }

  async function runRankedTeamCalculation(tab, controller, start, { label, scope, focus = null }) {
    if (teamJobCenter.forTab(tab)?.status === "running") return;
    controller.updateSave(readSave());
    await runTeamJob(tab, {
      label,
      scope,
      focus,
      progress: controller.readProgress || (() => controller.snapshot().progress),
      cancel: () => controller.cancel(),
    }, start);
  }

  async function previewRanked(tab) {
    const controller = tab === "legend" ? legendController : leagueController;
    await runRankedTeamCalculation(tab, controller, () => controller.scan({ preview: true }), {
      label: "快速预览",
      scope: teamScopeLabel(controller.snapshot().settings),
    });
  }

  async function refreshLegend() {
    const settings = legendController.snapshot().settings;
    await runRankedTeamCalculation("legend", legendController, () => legendController.scan(), {
      label: "传说",
      scope: teamScopeLabel(settings),
    });
  }

  async function refreshLegendTier(zone, tier, evaluate) {
    await runRankedTeamCalculation("legend", legendController,
      () => evaluate ? legendController.evaluate(zone, tier) : legendController.recommend(zone, tier), {
        label: evaluate ? "传说当前队" : "传说推荐",
        scope: `区域 ${zone}`,
        focus: { kind: "legend", zone },
      });
  }

  async function requestLeague(save, regions, seeds, { asOf, signal, build, markCached }, onProgress) {
    signal.throwIfAborted();
    if (!build) throw new Error("未识别到当前游戏版本，请刷新游戏页后重试");
    const client = simulationClientOf();
    if (!client) throw new Error("模拟请求模块未加载，请刷新游戏页后重试");
    const response = await client.request({
      request: { mode: "league", save, regions, seeds, asOf, build, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        acceptCompressedResults: true },
      signal,
      onProgress: progress => { if (!signal.aborted) onProgress?.(progress); },
    });
    signal.throwIfAborted();
    applyUndergroundResponse(response);
    if (response.code === "setup-required") throw new Error("请到「地下通道」安装本地模拟器");
    const results = response.result?.results;
    if (!response.ok || !results || Array.isArray(results) || regions.some(({ region, teams, generate }) =>
      !Array.isArray(results[region]) || (generate !== "client" && results[region].length !== teams.length))) {
      throw new Error(response.error || "本地模拟器未返回联盟结果，请检查安装和版本");
    }
    if (response.cache?.battlesSimulated === 0 && response.cache.battlesReused > 0) markCached?.();
    return results;
  }

  function planLeagueRegion(save, region, tier, settings, action) {
    if (action === "scan" || action === "recommend") {
      const turns = row => (row.runs || []).reduce((sum, run) => sum + run.turns, 0);
      const bestFirst = (left, right) => right.clears - left.clears || right.worstHp - left.worstHp
        || right.avgHp - left.avgHp || turns(left) - turns(right);
      return {
        request: { region, tier, teams: [], generate: "client", candidates: settings.candidates },
        received: [],
        finished: new Set(),
        resultOf: rows => ({ tier, teams: rows.filter(Boolean).sort(bestFirst).slice(0, settings.candidates) }),
      };
    }
    const current = leagueModel.currentTeam(save, region);
    const teams = current.team.length ? [{ team: current.team, order: current.team.map(mon => mon.uid) }] : [];
    return {
      request: { region, tier, teams },
      received: [],
      finished: new Set(),
      resultOf: rows => ({
        tier, current: rows[0] ? { ...rows[0], source: current.source } : null, warnings: current.warnings,
      }),
    };
  }

  async function computeLeagueRegion(save, region, tier, settings, publish, options) {
    const { action, asOf, signal, build = gameBuild() } = options;
    signal.throwIfAborted();
    const target = leagueModel.targets(save, asOf).find(row => row.region === region);
    if (!target?.members?.length || !Number.isInteger(tier) || tier < 1 || tier > target.maxTier) {
      throw new Error("此联盟地区或精英阶当前不可用");
    }
    const plan = planLeagueRegion(save, region, tier, settings, action);
    publish({ stage: "league", region, tier, teamCompleted: 0, teamTotal: plan.request.teams.length });
    const results = await runLeaguePlans(save, [plan], settings.seeds, { asOf, signal, build, markCached: options.markCached }, publish);
    return results[region];
  }

  async function runLeaguePlans(save, plans, seeds, options, publish) {
    const regions = plans.map(plan => plan.request);
    const byRegion = new Map(plans.map(plan => [plan.request.region, plan]));
    const rows = regions.length ? await requestLeague(save, regions, seeds, options, progress => {
      if (progress?.stage === "prepare") {
        publish({ stage: "prepare" });
        return;
      }
      const { region, teamIndex, result } = progress || {};
      const plan = byRegion.get(region);
      if (!plan || !Number.isInteger(teamIndex) || teamIndex < 0) return;
      const teamTotal = Number.isInteger(progress.teamTotal) ? progress.teamTotal : plan.request.teams.length;
      if (teamIndex >= teamTotal) return;
      plan.finished.add(teamIndex);
      if (result) plan.received[teamIndex] = result;
      publish({ stage: "league", region, tier: plan.request.tier, teamCompleted: plan.finished.size, teamTotal },
        result ? { [region]: plan.resultOf(plan.received) } : undefined);
    }) : {};
    return Object.fromEntries(plans.map(({ request: { region }, resultOf }) => [region, resultOf(rows[region] ?? [])]));
  }

  async function computeLeagueScan(save, settings, publish, { asOf, signal, cached = {}, force = false, markCached }) {
    signal.throwIfAborted();
    const targets = leagueModel.targets(save, asOf).filter(target => target.members?.length && !target.complete
      && (!settings.region || settings.region === "all" || target.region === settings.region));
    const reusable = {};
    const plans = [];
    for (const { region, nextTier } of targets) {
      signal.throwIfAborted();
      const hit = cached[region];
      const matching = (hit?.tier ?? nextTier) === nextTier ? hit : undefined;
      if (!force && Array.isArray(matching?.teams)) {
        reusable[region] = matching;
        continue;
      }
      const plan = planLeagueRegion(save, region, nextTier, settings, "scan");
      const { resultOf } = plan;
      plans.push({ ...plan, resultOf: rows => ({ ...matching, ...resultOf(rows) }) });
      if (plans.length % 4 === 0) await delay(0);
    }
    publish({ stage: "league", done: Object.keys(reusable).length, total: targets.length });
    signal.throwIfAborted();
    const completed = new Set(Object.keys(reusable));
    if (!plans.length && completed.size) markCached?.();
    const results = await runLeaguePlans(save, plans, settings.seeds, { asOf, signal, build: gameBuild(), markCached }, (progress, partial) => {
      if (progress.region != null && progress.teamCompleted === progress.teamTotal && !completed.has(progress.region)) {
        completed.add(progress.region);
        progress.done = completed.size;
      }
      publish(progress, partial);
    });
    signal.throwIfAborted();
    for (const { request: { region } } of plans) {
      if (completed.has(region)) continue;
      completed.add(region);
      publish({ done: completed.size }, { [region]: results[region] });
    }
    return { ...reusable, ...results };
  }

  async function refreshLeague() {
    if (!leaguePanelOpen()) return;
    const settings = leagueController.snapshot().settings;
    await runRankedTeamCalculation("league", leagueController, () => leagueController.scan(), {
      label: "四天王",
      scope: teamScopeLabel(settings),
    });
  }

  async function refreshLeagueRegion(region, tier, evaluate) {
    if (!leaguePanelOpen()) return;
    await runRankedTeamCalculation("league", leagueController,
      () => evaluate ? leagueController.evaluate(region, tier) : leagueController.recommend(region, tier), {
        label: evaluate ? "四天王当前队" : "四天王推荐",
        scope: dexRegions[region] || region,
        focus: { kind: "league", region },
      });
  }

  async function refreshUndergroundSetup() {
    if (!undergroundPanelOpen() || undergroundSetupChecking) return;
    const build = gameBuild();
    undergroundSetupChecking = true;
    const response = await sendBgMessage({ type: "underground:status", build });
    undergroundSetupChecking = false;
    let next = !response.ok ? "check"
      : !response.installed ? "missing"
        : !response.progress ? "update"
          : response.ready ? "ready"
            : build ? "auto" : "check";
    if (undergroundSetupFailedBuild && undergroundSetupFailedBuild !== build) undergroundSetupFailedBuild = null;
    if (next === "auto" && undergroundSetupFailedBuild === build) next = "prepare";
    if (next === "ready" || next === "missing" || next === "update" || next === "check") {
      undergroundSetupFailedBuild = null;
    }
    if (next === undergroundSetupState) return;
    if (next === "ready" && undergroundSetupState) {
      undergroundPlanMessage = "";
      for (const [bay, report] of undergroundReports) if (report.code) undergroundReports.delete(bay);
    }
    undergroundSetupState = next;
    if (undergroundPanelOpen()) renderRecommend(readSave());
  }

  function applyUndergroundResponse(response) {
    if (response.code === "setup-required") {
      undergroundSetupState = "missing";
      undergroundSetupFailedBuild = null;
    } else if (response.code === "bundle-required") {
      undergroundSetupState = "prepare";
      undergroundSetupFailedBuild = gameBuild();
    } else if (response.ok) {
      undergroundSetupState = "ready";
      undergroundSetupFailedBuild = null;
    }
  }

  function prepareUndergroundSnapshot(save, bays) {
    const request = self.PokecatchUndergroundRequest;
    const storage = globalThis.localStorage;
    const options = { includeFriends: true, storage };
    if (!globalThis.document?.body || !bays.length) return request.snapshot(save, options);
    const picker = activeTeamPicker();
    if (request.friendOffers(storage).length && !picker?.querySelector("#evt-pick-head .ug-leg")) {
      return request.snapshot(save, options);
    }
    return readUndergroundFriendOffers(picker, bays[0]).then(nativeOffers =>
      request.snapshot(readSave() ?? save, { ...options, nativeOffers }));
  }

  async function readUndergroundFriendOffers(picker, bay) {
    if (picker && !picker.querySelector("#evt-pick-head .ug-leg")) {
      throw new Error("请先关闭当前的游戏选队器，再读取地下通道好友名单");
    }
    const owner = picker ? ownZonePicker(picker) : await openTeamPicker("under:" + bay);
    const dialog = owner.dialog;
    const tab = dialog.querySelector('#evt-seg [data-tab="lend"]');
    const wasLend = tab?.classList.contains("on");
    const input = dialog.querySelector("#evt-search");
    const previousSearch = input?.value;
    const search = value => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    try {
      if (!tab) return [];
      if (!wasLend) tab.click();
      owner.check();
      if (input?.value) search("");
      owner.check();
      const grid = dialog.querySelector("#evt-lend:not([hidden])");
      if (!grid) throw new Error("游戏好友选队页尚未打开，请重试");
      const ranks = ["", "I", "II", "III", "IV", "V"];
      return [...grid.querySelectorAll(".pc-cell[data-uid]")].flatMap(cell => {
        const uid = cell.dataset.uid;
        const id = Number(cell.querySelector("img[data-id]")?.dataset.id);
        const level = cell.querySelector(".lvl:not(.evt-cd)");
        if (!uid.startsWith("f:") || pickerCellLocked(cell) || !self.PokecatchBattleData.pokemon[id] ||
            !/\b100\b/.test(level?.textContent ?? "")) return [];
        const rank = Math.max(0, ranks.indexOf(cell.querySelector(".rk-n")?.textContent.trim() ?? ""));
        const shiny = Boolean(level.querySelector(".shiny-mk"));
        return [{ uid, id, level: 100, xp: 0, rank, shiny, lent: true, approximate: true }];
      });
    } finally {
      try {
        if (owner.current()) {
          if (!picker) await closeTeamPicker(owner);
          else {
            if (input && input.value !== previousSearch) search(previousSearch);
            if (tab && !wasLend) dialog.querySelector('#evt-seg [data-tab="pc"]')?.click();
          }
        }
      } finally { owner.release(); }
    }
  }

  async function predictUnderground(preview = false) {
    if (teamJobCenter.forTab("under")?.status === "running" || undergroundRunning || undergroundPlanStatus !== "idle") return;
    const client = simulationClientOf();
    if (!client) return;
    const save = readSave();
    const selection = undergroundPredictionModel(save, self.PokecatchUndergroundProgress.read(save));
    const { bay } = selection;
    if (bay == null) return;
    const requestModel = self.PokecatchUndergroundRequest;
    const build = gameBuild();
    if (!build) {
      undergroundReports.set(bay, { key: selection.key, error: "未识别到当前游戏版本，请刷新游戏页后重试" });
      renderRecommend(save);
      return;
    }
    undergroundRunning = true;
    undergroundProgress = null;
    const abort = new AbortController();
    try {
      const prepared = prepareUndergroundSnapshot(save, selection.occupied ? [] : [bay]);
      if (prepared instanceof Promise) {
        undergroundProgress = { stage: "friends" };
        renderRecommend(save);
      }
      const snapshot = prepared instanceof Promise ? await prepared : prepared;
      const previewKey = requestModel.previewKey?.(snapshot, build, [selection.key, selection.currentTeam]);
      const previous = undergroundReports.get(bay);
      if (preview && previewKey && previous?.previewKey === previewKey && previous.result) {
        return await runTeamJob("under", { label: "地下单槽", scope: "槽位 " + (bay + 1),
          focus: { kind: "under", bay } }, () => ({ cached: true }));
      }
      undergroundReports.delete(bay);
      undergroundProgress = null;
      renderRecommend(save);
      const response = await runTeamJob("under", {
        label: "地下单槽",
        scope: `槽位 ${selection.bay + 1}${preview ? " · 快速预览" : ""}`,
        focus: { kind: "under", bay: selection.bay },
        progress: () => undergroundProgress,
        cancel: () => abort.abort(),
        resultStatus: response => response?.ok && response?.result ? null
          : response?.error || "地下通道计算失败",
      }, () => client.request({
        request: {
          ...(preview && { preview }), save: snapshot, bay: selection.bay, theme: selection.theme, start: selection.start,
          currentTeam: selection.currentTeam, includeFriends: true, build, asOf: Date.now(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        signal: abort.signal,
        onProgress: progress => {
          undergroundProgress = progress;
          renderTeamIfOpen("under");
        },
      }));
      abort.signal.throwIfAborted();
      applyUndergroundResponse(response);
      const result = response.ok ? response.result : null;
      undergroundReports.set(bay, { key: selection.key, previewKey, source: { save: { ...save, fl: snapshot.fl }, build, selection }, result: result && {
        ...result, theme: requestModel.themes[result.theme] || result.theme, cache: response.cache,
      }, code: response.code, error: result ? "" : response.error || "无法连接本地模拟器，请检查扩展和安装设置" });
    } catch (error) {
      if (error?.name !== "AbortError") {
        undergroundReports.set(bay, { key: selection.key, error: error?.message || "地下通道计算失败" });
      }
    } finally {
      undergroundRunning = false;
      undergroundProgress = null;
      renderTeamIfOpen("under");
    }
  }

  function undergroundSlotStart(save, bay) {
    const control = document.querySelector(`#screen-underground [data-bay="${bay}"] [data-ug-from]`);
    if (control) return Number(control.value);
    try {
      const remembered = Number(JSON.parse(localStorage.getItem("pc-ug-from"))?.[bay]);
      if ([25, 50, 75, 100, 150].includes(remembered) && remembered <= self.PokecatchUndergroundRequest.deepest(save)) return remembered;
    } catch (error) {}
    return 1;
  }

  async function predictRemainingUnderground(preview = false, { autoFill = false } = {}) {
    if (teamJobCenter.forTab("under")?.status === "running" || undergroundRunning || undergroundPlanStatus !== "idle") return;
    const client = simulationClientOf();
    const save = readSave();
    const requestModel = self.PokecatchUndergroundRequest;
    const build = gameBuild();
    if (!save || !build || !client) {
      undergroundPlanMessage = "未读到存档、游戏脚本或模拟器，请刷新游戏页后重试";
      if (autoFill) nativeUndergroundMessage = undergroundPlanMessage;
      renderRecommend(save);
      return;
    }
    const starts = Object.fromEntries(undergroundPredictionModel(save, []).bays.filter(row => !row.occupied)
      .map(({ bay }) => [bay, undergroundSlotStart(save, bay)]));
    const bays = Object.keys(starts).map(Number);
    if (!bays.length) {
      if (autoFill) nativeUndergroundMessage = "暂无空闲槽位";
      return;
    }
    undergroundPlanStatus = "computing";
    const abort = new AbortController();
    const { signal } = abort;
    if (autoFill) nativeUndergroundRun = { abort, filled: 0 };
    undergroundPlanMessage = "";
    const updateProgress = progress => {
      undergroundProgress = progress;
      renderTeamIfOpen("under");
      if (autoFill) scheduleNativeTeamEstimates();
    };
    try {
      updateProgress({ stage: "friends" });
      return await runTeamJob("under", {
        label: "地下剩余",
        scope: `${bays.length} 个槽位${preview ? " · 快速预览" : ""}`,
        focus: { kind: "under", bay: null },
        progress: () => undergroundProgress,
        cancel: () => abort.abort(),
      }, async () => {
        const prepared = prepareUndergroundSnapshot(save, bays);
        const snapshot = prepared instanceof Promise ? await prepared : prepared;
        signal.throwIfAborted();
        const previewKey = requestModel.previewKey(snapshot, build, starts);
        if (preview && undergroundPlans?.previewKey === previewKey) return { cached: true };
        undergroundPlans = null;
        updateProgress({ stage: "loading" });
        const response = await client.request({
          request: {
            mode: "remaining", includeFriends: true, respectDrafts: true, ...(preview && { preview }),
            save: snapshot, starts, build, asOf: Date.now(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
          signal,
          onProgress: progress => { if (!signal.aborted) updateProgress(progress); },
        });
        signal.throwIfAborted();
        applyUndergroundResponse(response);
        if (!response.ok || response.result?.mode !== "remaining") {
          if (autoFill && response.code === "setup-required") throw new Error("请到助手的「地下通道」安装本地模拟器");
          throw new Error(response.error || "无法连接或需要更新本地模拟器");
        }
        undergroundPlans = { ...response.result, previewKey, cache: response.cache, source: { save: { ...save, fl: snapshot.fl }, build } };
        if (autoFill) await applyNativeUndergroundPlan(undergroundPlans, snapshot.eventTeams, updateProgress, signal);
        return response;
      });
    } catch (error) {
      if (error?.name !== "AbortError") undergroundPlanMessage = error?.message || "地下通道计算失败";
      if (autoFill) {
        const filled = nativeUndergroundRun.filled;
        const summary = filled ? `已填入 ${filled} 个槽位 · ` : "";
        nativeUndergroundMessage = summary + (signal.aborted ? "已取消" : undergroundPlanMessage);
      }
    } finally {
      if (autoFill) {
        nativeUndergroundRun = null;
        scheduleNativeTeamEstimates();
      }
      undergroundPlanStatus = "idle";
      undergroundProgress = null;
      renderTeamIfOpen("under");
    }
  }

  async function openUndergroundSetup() {
    const build = gameBuild();
    const response = await sendBgMessage({ type: "underground:setup", build });
    if (!response.ok) {
      undergroundPlanMessage = response.error || "无法打开本地模拟器安装页";
      renderRecommend(readSave());
    }
  }

  function undergroundRemainingModel(save, prediction) {
    if (!save) return null;
    const themes = self.PokecatchUndergroundRequest.themes;
    const result = undergroundPlans && { ...undergroundPlans, plan: {
      ...undergroundPlans.plan,
      slots: undergroundPlans.plan.slots.map(slot => ({ ...slot, theme: themes[slot.theme] || slot.theme })),
    } };
    return { empty: prediction.bays.filter(row => !row.occupied).length, result,
      status: undergroundPlanStatus === "idle" && undergroundRunning ? "busy" : undergroundPlanStatus, message: undergroundPlanMessage,
      setup: undergroundSetupState, progress: undergroundProgress };
  }

  function renderRecommend(save, resume = false) {
    const slot = shadow?.querySelector(".recommend-slot");
    if (!slot || slot.hidden) return;
    if (shadow.activeElement?.dataset?.targetComposing === recommendTab) return;
    let model;
    if (recommendTab === "tower") {
      const controller = towerAssessment();
      if (!towerFilterApplying && towerDraftTiers && components.towerTiersMatch(towerDraftTiers, controller.snapshot().tiers)) {
        towerDraftTiers = null;
      }
      ensureTowerForView(save);
      model = { ...controller.snapshot(), tab: "tower", jobs: teamJobCenter.snapshot().jobs,
        draftTiers: towerDraftTiers, applyingFilter: towerFilterApplying,
        top: Math.max(save?.tower?.top || 0, save?.tower?.best?.floor || 0),
        nameOf: id => self.PokecatchBattleData.pokemon[id]?.name || engine.nameOf(id) };
    } else if (recommendTab === "under") {
      const squads = self.PokecatchUndergroundProgress.read(save);
      const nameOf = id => self.PokecatchBattleData.pokemon[id]?.name || engine.nameOf(id);
      const prediction = undergroundPredictionModel(save, squads);
      model = { tab: "under", squads, nameOf, prediction, remaining: undergroundRemainingModel(save, prediction),
        jobs: teamJobCenter.snapshot().jobs };
    } else if (recommendTab === "legend") {
      const snapshot = legendController.updateSave(save);
      model = { ...snapshot, tab: "legend", tiers: legendTiers, regionNames: { ...dexRegions, mega: "Mega 周本" },
        jobs: teamJobCenter.snapshot().jobs,
        megaAnnouncement: snapshot.settings?.region === "mega" ? readMegaRaidAnnouncement() : null,
        targets: snapshot.targets,
        currentTeamOf: (zone, tier) => legendModel.currentTeam(save, zone, tier),
        fillState: (target, tier, order) => ({ block: legendModel.legendFillBlock(save, target.zone, tier, order, target) }),
        nameOf: id => self.PokecatchBattleData.pokemon[id]?.name || engine.nameOf(id) };
    } else if (recommendTab === "league") {
      const snapshot = leagueController.updateSave(save);
      const region = snapshot.settings?.region || "all";
      const targets = region === "all" ? snapshot.targets : snapshot.targets.filter(target => target.region === region);
      const currentTeams = Object.fromEntries(targets.map(({ region }) => [region, leagueModel.currentTeam(save, region)]));
      const activeRegion = targets.find(row => !row.complete && row.region === save?.adv?.league?.reg)?.region;
      model = { ...snapshot, tab: "league", regionNames: dexRegions, jobs: teamJobCenter.snapshot().jobs, targets, currentTeams,
        activeRegion, activeMessage: activeRegion ? leagueModel.leagueFillBlock(save, activeRegion) : "",
        fillState: (target, tier, order) => ({ block: leagueModel.leagueFillBlock(save, target.region, tier, order, target) }),
        nameOf: id => self.PokecatchBattleData.pokemon[id]?.name || engine.nameOf(id) };
    } else {
      model = recommendModel(save);
    }
    if (recommendTab !== "tower" && typeof self !== "undefined" && self.PokecatchTrainingController) {
      model.training = trainingView(recommendTab, save, model);
      model.nameOf ??= id => self.PokecatchBattleData.pokemon[id]?.name || engine.nameOf(id);
    }
    const unread = model.jobs?.find(job => job.tab === recommendTab && job.seen === false && job.status !== "running");
    if (unread) teamJobCenter.markSeen(unread.id);
    const html = components.recommendPanel(model);
    if (recommendTab !== "legend" && recommendTab !== "league" && model.status === "computing") startRecommendSpinner();
    else stopRecommendSpinner();
    const league = recommendTab === "league";
    if (html === lastRecommendHtml) {
      if (resume) restoreRecommendPosition(slot, recommendTab);
      updateTeamActivity();
      return;
    }
    const previousTab = slot.querySelector('[data-rec-tab][aria-pressed="true"]')?.dataset.recTab;
    const sameTab = previousTab === recommendTab;
    const focused = sameTab && (recommendTab === "legend" || league || recommendTab === "tower") ? shadow.activeElement : null;
    let focusSelector;
    let selection;
    if (focused && slot.contains(focused)) {
      const cancelSelector = recommendTab === "tower" ? '[data-team-cancel="tower"]' : league ? "[data-league-cancel]" : "[data-legend-cancel]";
      const sortSelector = `[data-${recommendTab}-setting="sort"]`;
      if (focused.matches(cancelSelector)) focusSelector = cancelSelector;
      else if (focused.matches(sortSelector)) focusSelector = sortSelector;
      else if (focused.matches("[data-target-query]")) {
        focusSelector = "[data-target-query]";
        selection = [focused.selectionStart, focused.selectionEnd];
      } else if (focused.matches("[data-target-filter]")) focusSelector = "[data-target-filter]";
      else if (focused.matches("details[data-rec-disclosure] > summary")) {
        focusSelector = `[data-rec-disclosure="${CSS.escape(focused.parentElement.dataset.recDisclosure)}"] > summary`;
      } else if (recommendTab === "tower") {
        if (focused.matches("[data-tower-tier]")) focusSelector = `[data-tower-tier][value="${CSS.escape(focused.value)}"]`;
        else if (focused.matches('[data-rec-tab="tower"]')) focusSelector = '[data-rec-tab="tower"]';
        else if (focused.matches("[data-rec-refresh]")) focusSelector = "[data-rec-refresh]";
      }
    }
    if (!resume) rememberRecommendPosition(slot, previousTab);
    slot.innerHTML = html;
    lastRecommendHtml = html;
    updateTeamActivity();
    restoreRecommendPosition(slot, recommendTab);
    if (focusSelector) {
      const replacement = slot.querySelector(focusSelector);
      const focusTarget = recommendTab === "tower" && (!replacement || replacement.matches(":disabled"))
        ? slot.querySelector('[data-rec-tab="tower"]') : replacement;
      focusTarget?.focus({ preventScroll: true });
      if (selection) focusTarget?.setSelectionRange(...selection);
    }
  }

  function filterTeamTargets(slot, reset = false) {
    const tools = slot.querySelector("[data-target-tools]");
    const input = tools.querySelector("[data-target-query]");
    const select = tools.querySelector("[data-target-filter]");
    if (reset) {
      input.value = "";
      select.value = "all";
    }
    const terms = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const mode = select.value;
    const rows = slot.querySelectorAll("[data-rec-target]");
    let count = 0;
    for (const row of rows) {
      const { targetName, targetOpen, targetState } = row.dataset;
      const matches = mode === "all" || (mode === "open" ? targetOpen === "1" : targetState === mode);
      const members = row.dataset.leagueRegion && terms.length ? row.querySelector(".league-members")?.textContent : "";
      const name = (targetName + " " + (members || "")).toLowerCase();
      row.hidden = !matches || !terms.every(term => name.includes(term));
      if (!row.hidden) count++;
    }
    for (const group of slot.querySelectorAll(".legend-view .rec-section")) {
      group.hidden = !group.querySelector("[data-rec-target]:not([hidden])");
    }
    tools.querySelector("[data-target-summary]").hidden = !terms.length && mode === "all";
    tools.querySelector("[data-target-count]").textContent = `显示 ${count}/${rows.length} · 扫描范围不变`;
    slot.querySelector("[data-target-empty]").hidden = count !== 0;
  }

  function rememberRecommendPosition(slot, tab) {
    if (!slot || !tab) return;
    const open = recommendPositions.get(tab)?.open ?? new Map();
    for (const details of slot.querySelectorAll("details[data-rec-disclosure]")) {
      open.set(details.dataset.recDisclosure, details.open);
    }
    const query = slot.querySelector("[data-target-query]")?.value;
    const mode = slot.querySelector("[data-target-filter]")?.value;
    const filter = mode && (query || mode !== "all") ? { query, mode } : null;
    recommendPositions.set(tab, { open, scrollTop: slot.scrollTop, filter });
  }

  function restoreRecommendPosition(slot, tab) {
    const state = recommendPositions.get(tab);
    if (state) {
      const tools = state.filter && slot.querySelector("[data-target-tools]");
      if (tools) {
        tools.querySelector("[data-target-query]").value = state.filter.query;
        tools.querySelector("[data-target-filter]").value = state.filter.mode;
        filterTeamTargets(slot);
      }
      for (const details of slot.querySelectorAll("details[data-rec-disclosure]")) {
        const key = details.dataset.recDisclosure;
        if (state.open.has(key)) details.open = state.open.get(key);
      }
    }
    slot.scrollTop = state?.scrollTop ?? 0;
  }

  function openGameTab(name) {
    const tab = document.querySelector(`#tabs [data-screen="${name}"]`);
    if (!tab) return false;
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      tab.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, button: 0, isPrimary: true,
      }));
    }
    tab.click();
    return true;
  }

  async function openRaidHomeForRecommend() {
    if (!document.querySelector("#screen-raid.active") && !openGameTab("raid")) return false;
    const ready = !!(await waitFor(() => {
      if (!document.querySelector("#screen-raid.active")) return null;
      const { candy, bloc } = readRecommendContext(readSave());
      return candy.blockedReason !== "no-day" && bloc.blockedReason !== "no-day";
    }, 8000));
    if (ready) await delay(250);
    return ready;
  }

  function computeCurrent(save, context, key = currentRecommendSignature(context)) {
    currentRecommendStatus = "computing";
    renderRecommend(save);
    currentRecommend = recommender.current(save, context);
    currentRecommendKey = key;
    currentRecommendStatus = "ready";
    renderRecommend(save);
  }

  async function refreshCurrent(force = true) {
    const tab = recommendTab === "bloc" ? "bloc" : "candy";
    if (teamJobCenter.forTab(tab)?.status === "running") return;
    const save = readSave();
    const context = readRecommendContext(save);
    const key = currentRecommendSignature(context);
    if (!force && key === currentRecommendKey && currentRecommend) return;
    await runTeamJob(tab, {
      label: "当前队伍",
      scope: tab === "bloc" ? "今日首领" : "今日糖果",
    }, async () => {
      computeCurrent(save, context, key);
    });
  }

  let fillPointerId = 1;

  function pointerActivate(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const pointerId = fillPointerId++;
    const init = {
      bubbles: true, cancelable: true, button: 0, pointerId,
      isPrimary: true, pointerType: "mouse",
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
    el.dispatchEvent(new PointerEvent("pointerdown", init));
    document.dispatchEvent(new PointerEvent("pointerup", init));
    el.click();
    return true;
  }

  function pickerTeam(scope) {
    return pickerTeamSlots(scope).map(slot => slot.dataset.uid);
  }

  function pickerTeamSlots(scope) {
    return [...scope.querySelectorAll("#evt-team [data-uid]")];
  }

  async function clearPickerTeam(owner) {
    let left = pickerTeam(owner.dialog).length;
    while (left > 0) {
      owner.check();
      const slot = pickerTeamSlots(owner.dialog)[0];
      if (!slot) throw new Error("找不到要移除的队伍槽");
      pointerActivate(slot);
      owner.check();
      const next = await waitFor(() => {
        const count = pickerTeam(owner.dialog).length;
        return count < left ? { count } : null;
      }, 2500);
      if (!next) throw new Error("移除队伍成员失败");
      left = next.count;
    }
  }

  function activeTeamPicker() {
    return document.querySelector("#evt-pick.open");
  }

  function requireClosedTeamPicker() {
    if (activeTeamPicker()) throw new Error("队伍选择器已打开或切换，请先关闭当前选择器");
  }

  function ownZonePicker(dialog) {
    let changed = false;
    const observer = new MutationObserver((records) => { changed ||= records.length > 0; });
    observer.observe(dialog, { attributes: true, attributeFilter: ["class"] });
    const current = () => {
      changed ||= observer.takeRecords().length > 0;
      return !changed && activeTeamPicker() === dialog;
    };
    return {
      dialog, current,
      check() {
        if (!current()) throw new Error("队伍选择器已关闭或切换");
      },
      release: () => observer.disconnect(),
    };
  }

  async function closeTeamPicker(owner) {
    owner.check();
    const close = owner.dialog.querySelector("[data-evt-close]");
    if (close) close.click();
    const closed = await waitFor(() => {
      if (!activeTeamPicker()) return true;
      owner.check();
      return false;
    }, 1200);
    if (!closed) throw new Error("队伍选择器未关闭");
    if (activeTeamPicker()) throw new Error("队伍选择器已切换");
  }

  async function openTeamFillMap() {
    requireClosedTeamPicker();
    const activeMap = () => document.querySelector("#screen-map.active");
    if (!activeMap()) {
      const adventureOpen = () => document.querySelector("#screen-adventure.active");
      if (!adventureOpen()) openGameTab("adventure");
      const chapterButton = await waitFor(() => adventureOpen() && document.querySelector("#chapter-btn"), 2000);
      if (!chapterButton) throw new Error("冒险地图入口不可用");
      requireClosedTeamPicker();
      chapterButton.click();
    }
    const map = await waitFor(activeMap, 2000);
    if (!map) throw new Error("冒险地图未打开");
    return map;
  }

  function mapRegionTab(map, region) {
    return map.querySelector(`button[data-rg="${region}"]:not(:disabled):not([aria-disabled="true"])`)
      || map.querySelector(`.rg.open[data-rg="${region}"]`);
  }

  async function openZoneTeamDetails(zone) {
    const map = await openTeamFillMap();
    if (map.querySelector(`[data-lz-team="${zone}"]:not([hidden], [hidden] *)`)) return map;
    const findRow = () => map.querySelector(`button[data-ch="Z${zone}"]`)
      || map.querySelector(`.mp-row[data-zone="${zone}"]`)
      || map.querySelector(`.mp-row[data-ch="Z${zone}"]`);
    let row = findRow();
    if (!row) {
      const region = self.PokecatchBattleData.legendZones.ZONES.find((entry) => entry.id === zone)?.region;
      const tab = region && mapRegionTab(map, region);
      if (!tab) throw new Error("该传说区域所属地区的地图入口不可用");
      requireClosedTeamPicker();
      tab.click();
      row = await waitFor(findRow, 2000);
    }
    if (!row || row.disabled) throw new Error("该传说区域的地图入口不可用");
    requireClosedTeamPicker();
    row.click();
    const zoneTab = map.querySelector('[data-lz-view="zone"]:not(.on):not(:disabled)');
    if (zoneTab) {
      requireClosedTeamPicker();
      zoneTab.click();
    }
    return map;
  }

  function isMegaZone(zone) {
    return self.PokecatchBattleData?.legendZones?.MEGA_ZONES?.some((entry) => Number(entry.id) === Number(zone)) ?? false;
  }

  function readMegaRaidAnnouncement() {
    const raid = document.querySelector("#screen-raid.active");
    if (!raid) return null;
    for (const upcoming of [true, false]) {
      const selector = `.rh-hb.mr${upcoming ? ".next" : ":not(.next)"} [data-mr-band]`;
      const zones = [...(raid.querySelectorAll?.(selector) ?? [])]
        .map((node) => Number(node.dataset.mrBand)).filter(isMegaZone);
      if (zones.length) return { zones, upcoming };
    }
    const upcoming = Number(raid.querySelector("[data-mr-tease]")?.dataset.mrTease);
    if (isMegaZone(upcoming)) return { zone: upcoming, upcoming: true };
    const artwork = raid.querySelector(".rh-hb.mr:not(.next) img.mr-boss");
    const zone = Number(artwork?.getAttribute("src")?.match(/\/(\d+)\.(?:gif|png|webp)(?:[?#]|$)/)?.[1]);
    return isMegaZone(zone) ? { zone, upcoming: false } : null;
  }

  async function closeOtherRaidPage() {
    const close = document.querySelector("#screen-raid [data-raid-close]")
      || document.querySelector('#screen-raid .rh-back[data-raid-page="home"]');
    if (!close) return;
    requireClosedTeamPicker();
    pointerActivate(close);
    // The drawer animates out while its home-page banners are still mounted.
    if (!await waitFor(() => !close.isConnected, 2000)) throw new Error("Raid 子页未关闭");
  }

  async function openMegaRaidDetails(zone) {
    requireClosedTeamPicker();
    const activeRaid = () => document.querySelector("#screen-raid.active");
    if (!activeRaid()) openGameTab("raid");
    if (!await waitFor(activeRaid, 2000)) throw new Error("Raid 页面未打开");

    const findDetails = () => document.querySelector("#screen-raid [data-mr-moves]")
      || document.querySelector("#screen-raid [data-mr-team]");
    const raidTab = () => document.querySelector('#screen-raid [data-mr-view="raid"]:not(.on):not(:disabled)');
    if (!findDetails() && !raidTab()) {
      const findDrawer = () => document.querySelector('#screen-raid [data-raid-drawer="mega"]');
      await closeOtherRaidPage();
      const drawer = await waitFor(findDrawer, 5000);
      if (!drawer) throw new Error("Raid 首页的 Mega 周本入口当前不可用");
      requireClosedTeamPicker();
      pointerActivate(drawer);
      await waitFor(() => findDetails() || raidTab(), 3000);
    }
    // History has neither a boss ID nor a team button. Return to the raid
    // before validating the boss, even if the drawer reopened on history.
    const view = raidTab();
    if (view) {
      requireClosedTeamPicker();
      pointerActivate(view);
    }
    let details = view ? await waitFor(findDetails, 2000) : findDetails();
    if (!details) throw new Error("游戏未打开 Mega 周本详情");
    let displayedZone = Number(details.dataset.mrMoves ?? details.dataset.mrTeam);
    if (displayedZone !== zone) {
      const choice = document.querySelector(
        `#screen-raid [data-mr-see="${zone}"]:not(:disabled):not([hidden], [hidden] *)`,
      );
      if (choice) {
        requireClosedTeamPicker();
        pointerActivate(choice);
        details = await waitFor(() => {
          const current = findDetails();
          return Number(current?.dataset.mrMoves ?? current?.dataset.mrTeam) === zone ? current : null;
        }, 2000);
        if (!details) throw new Error("游戏未切换到所选团体战");
        displayedZone = Number(details.dataset.mrMoves ?? details.dataset.mrTeam);
      }
    }
    if (displayedZone !== zone) {
      const boss = self.PokecatchBattleData.pokemon[displayedZone]?.name || "其他 Boss";
      throw new Error(`Raid 当前展示的是${boss}，未开放所选团体战入口`);
    }
  }

  async function megaTeamButton(zone) {
    await openMegaRaidDetails(zone);
    const selector = `#screen-raid [data-mr-team="${zone}"]:not(:disabled):not([hidden], [hidden] *)`;
    const button = await waitFor(() => document.querySelector(selector), 2000);
    if (!button) throw new Error("该团体战的选队入口当前不可用");
    return button;
  }

  async function zoneTeamButton(zone) {
    if (isMegaZone(zone)) return megaTeamButton(zone);
    const map = await openZoneTeamDetails(zone);
    const entry = `[data-lz-team="${zone}"]`;
    const available = ":not(:disabled):not([hidden], [hidden] *)";
    return waitFor(() => map.querySelector(`${entry}[data-lz-tier]${available}`)
      || map.querySelector(`${entry}${available}`), 2000);
  }

  async function openLeagueTeamDetails(region) {
    const map = await openTeamFillMap();
    if (map.querySelector(`[data-lg-team="${region}"]:not([hidden], [hidden] *)`)) return map;
    const tab = mapRegionTab(map, region);
    if (!tab || tab.disabled) throw new Error("该联盟所属地区的地图入口不可用");
    requireClosedTeamPicker();
    tab.click();
    const row = await waitFor(() => map.querySelector('button[data-ch="L"]')
      || map.querySelector('.mp-row[data-ch="L"]'), 2000);
    if (!row || row.disabled) throw new Error("该联盟的地图入口不可用");
    requireClosedTeamPicker();
    row.click();
    const eliteTab = map.querySelector('[data-lg-view="elite"]:not(.on):not(:disabled)');
    if (eliteTab) {
      requireClosedTeamPicker();
      eliteTab.click();
    }
    return map;
  }

  async function leagueTeamButton(region) {
    const map = await openLeagueTeamDetails(region);
    return waitFor(() => map.querySelector(`[data-lg-team="${region}"]:not(:disabled):not([hidden], [hidden] *)`), 2000);
  }

  let openingRegisteredMap = false;

  async function goToRegisteredMap(kind) {
    if (openingRegisteredMap || undergroundPlanStatus === "filling" || fillStatus?.status === "filling") return;
    openingRegisteredMap = true;
    try {
      if (kind.startsWith("zone:")) {
        const zone = Number(kind.slice(5));
        if (!isMegaZone(zone)) {
          await openZoneTeamDetails(zone);
          return;
        }
        await openMegaRaidDetails(zone);
      } else if (kind.startsWith("league:")) await openLeagueTeamDetails(kind.slice(7));
    } catch (error) {
      showRecommendToast(error?.message || "无法前往地图", "error");
    } finally {
      openingRegisteredMap = false;
    }
  }

  async function openTeamPicker(kind, beforeRegisteredOpen) {
    const league = kind.startsWith("league:");
    if (kind.startsWith("zone:") || league) {
      const zone = league ? null : Number(kind.slice(5));
      const isMega = !league && isMegaZone(zone);
      const label = league ? "该联盟" : isMega ? "该团体战" : "该传说区域";
      const button = league ? await leagueTeamButton(kind.slice(7)) : await zoneTeamButton(zone);
      if (!button || button.isConnected === false) throw new Error(`${label}的选队入口当前不可用`);
      requireClosedTeamPicker();
      beforeRegisteredOpen?.();
      if (isMega) pointerActivate(button);
      else button.click();
      const dialog = activeTeamPicker();
      if (dialog) return ownZonePicker(dialog);
      const late = await waitFor(activeTeamPicker, 3000);
      if (late) {
        const pickerLabel = league || isMega ? label : "该区域";
        throw new Error(`无法确认打开的是${pickerLabel}的队伍选择器`);
      }
      throw new Error(`${label}的队伍选择器未打开`);
    }
    requireClosedTeamPicker();
    if (kind.startsWith("under:")) {
      const bay = Number(kind.split(":")[1]);
      const screenSelector = "#screen-underground.active";
      if (!document.querySelector(screenSelector)) openGameTab("underground");
      const screen = await waitFor(() => document.querySelector(screenSelector), 3500);
      if (!screen) throw new Error("请先打开游戏的地下通道探险页");
      const expeditionTab = screen.querySelector('[data-ug-tab="exp"]');
      if (expeditionTab && !expeditionTab.classList.contains("on")) pointerActivate(expeditionTab);
      const slot = await waitFor(() => screen.querySelector(
        `[data-bay="${bay}"] [data-ug-slot="${bay}.0"]:not(:disabled):not([hidden], [hidden] *)`), 2000);
      if (!slot) throw new Error(`找不到槽位 ${bay + 1} 的空闲选队入口`);
      return openActivityPicker(slot);
    }
    if (kind !== "candy" && kind !== "bloc") throw new Error("未知的活动队伍");
    const activeRaid = () => document.querySelector("#screen-raid.active");
    if (!activeRaid()) openGameTab("raid");
    if (!await waitFor(activeRaid, 3000)) throw new Error("Raid 页面未打开");
    const selector = kind === "candy" ? "[data-cr-team]" : "[data-bb-team]";
    const findButton = () => activeRaid() && document.querySelector(
      `#screen-raid ${selector}:not(:disabled):not([hidden], [hidden] *)`);
    let button = findButton();
    if (!button) {
      await closeOtherRaidPage();
      const banner = await waitFor(() => activeRaid() && (
        document.querySelector(`#screen-raid [data-raid-page="${kind}"]:not(:disabled)`)
        || document.querySelector(`#screen-raid .rh-hb.${kind}:not(:disabled)`)), 3000);
      if (!banner) throw new Error("找不到 Raid 首页里的对应入口");
      requireClosedTeamPicker();
      pointerActivate(banner);
      button = await waitFor(findButton, 5000);
    }
    if (!button) throw new Error("游戏当前未提供选队入口，请查看活动页的挑战状态");
    return openActivityPicker(button);
  }

  function openActivityPicker(button) {
    requireClosedTeamPicker();
    pointerActivate(button);
    const dialog = activeTeamPicker();
    if (!dialog) throw new Error("队伍选择器没有打开");
    return ownZonePicker(dialog);
  }

  function fillPlanMessage(plan) {
    if (!plan) return "推荐队伍不可用";
    if (plan.reason === "count") return `推荐只有 ${plan.actual} 只，需要 ${plan.expected} 只，未填入`;
    if (plan.reason === "missing") return `推荐里有 ${plan.missing.length} 只不在当前可选盒子，未填入`;
    if (plan.reason === "duplicate" || plan.reason === "duplicate-key") return "推荐里有重复个体，未填入";
    if (plan.reason === "conflict") return "推荐里有不能同队的个体，未填入";
    return "推荐队伍不可用";
  }

  function readNativeFillTeam(kind, save = readSave()) {
    if (kind.startsWith("under:")) {
      const bay = Number(kind.split(":")[1]);
      const stage = document.querySelector(`#screen-underground [data-bay="${bay}"]:has([data-ug-slot]) [data-p="team"]`)
        || document.querySelector(`#screen-underground .ug-bay.idle[data-bay="${bay}"] .ug-team`);
      const visible = stage && Array.from(stage.querySelectorAll("[data-uid]"), node => node.dataset.uid);
      if (visible?.length) return visible;
    }
    const order = save?.eventTeams?.[kind];
    return Array.isArray(order) ? order : [];
  }

  function sameTeamOrder(actual, expected) {
    return Array.isArray(actual) && Array.isArray(expected) && actual.length === expected.length
      && expected.every((uid, index) => actual[index] === uid);
  }

  async function findPickerCell(owner, uid, mon) {
    owner.check();
    const borrowed = uid.startsWith("f:");
    const gridSelector = borrowed ? "#evt-lend" : "#evt-pc";
    const tab = owner.dialog.querySelector(borrowed ? '#evt-seg [data-tab="lend"]' : '#evt-seg [data-tab="pc"]');
    if (tab && !tab.classList.contains("on")) tab.click();
    owner.check();
    const input = owner.dialog.querySelector("#evt-search");
    const number = self.PokecatchBattleData.pokemon[mon?.id]?.num ?? mon?.id;
    // Search narrows the virtual list. Only the exact UID identifies a member.
    const queries = !borrowed && input && number != null ? [String(number), ""] : [""];
    const findCell = () => {
      owner.check();
      const grid = owner.dialog.querySelector(gridSelector);
      if (!grid || grid.hidden) return null;
      return [...grid.querySelectorAll("[data-uid]")].find(cell => cell.dataset.uid === uid);
    };
    for (const query of queries) {
      owner.check();
      if (input) {
        input.value = query;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        owner.check();
      }
      const grid = owner.dialog.querySelector(gridSelector);
      if (!grid || grid.hidden) return null;
      grid.scrollTop = 0;
      await delay(100);
      for (let page = 0; page < 100; page++) {
        const cell = findCell();
        if (cell) return cell;
        const next = Math.min(grid.scrollTop + grid.clientHeight, grid.scrollHeight - grid.clientHeight);
        if (!(next > grid.scrollTop)) break;
        grid.scrollTop = next;
        await delay(40);
      }
    }
    return waitFor(findCell, 1500);
  }

  function pickerCellLocked(cell) {
    return cell.disabled || cell.classList?.contains("evt-lock") || cell.getAttribute?.("aria-disabled") === "true";
  }

  async function runTeamFill(kind, result, validate, {
    capacity, allowPartial = false, available, byUid, keyOf, beforeOpen,
  } = {}) {
    const target = Array.isArray(result.order) ? result.order : [];
    if (!target.length) throw new Error("推荐队伍不可用");
    const underground = kind.startsWith("under:");
    const zone = kind.startsWith("zone:");
    const league = kind.startsWith("league:");
    const registered = zone || league;
    const size = capacity ?? (underground ? 3 : kind === "bloc" ? 10 : 6);
    const save = readSave();
    const own = new Map(byUid || (save?.mons || []).map((mon) => [mon.uid, mon]));
    for (const mon of result.team || []) own.set(mon.uid, { ...own.get(mon.uid), ...mon });
    const monOf = (uid) => own.get(uid) || null;
    const availableSet = available ?? new Set((save?.mons || []).map(mon => mon.uid));
    const keyFor = keyOf === undefined && !underground && !registered ? (uid) => {
      const mon = monOf(uid);
      return mon ? recommender.keyOf(mon) : uid;
    } : keyOf;
    const currentBeforeOpen = [...readNativeFillTeam(kind, save)];
    let owner;
    let started = false;
    let registrationChangedOnOpen = false;
    const readPicker = () => pickerTeam(owner.dialog);
    const matches = (expected) => sameTeamOrder(readPicker(), expected)
      && (!registered || sameTeamOrder(readNativeFillTeam(kind), expected));
    const cellFor = async (uid, mon) => {
      owner.check();
      const cell = await findPickerCell(owner, uid, mon);
      owner.check();
      return cell;
    };
    try {
      owner = await openTeamPicker(kind, () => beforeOpen?.(currentBeforeOpen));
      const savedAfterOpen = registered ? readNativeFillTeam(kind) : null;
      registrationChangedOnOpen = registered && !sameTeamOrder(savedAfterOpen, currentBeforeOpen);
      const original = readPicker();
      if (registered && !sameTeamOrder(savedAfterOpen, original)) {
        throw new Error("选择器与游戏内队伍原始顺序不一致");
      }
      const plan = self.PokecatchTeamFill.plan({
        target,
        current: original,
        capacity: size,
        available: availableSet,
        keyOf: keyFor,
        allowPartial,
      });
      if (!plan.ok) throw new Error(fillPlanMessage(plan));
      const inTeam = new Set(original);
      const preflightSuffix = registrationChangedOnOpen ? "" : "，未改动队伍";
      for (const uid of target) {
        if (inTeam.has(uid)) continue;
        const mon = monOf(uid);
        if (!mon) throw new Error(`推荐成员 ${uid} 不在当前可选盒子${preflightSuffix}`);
        const cell = await cellFor(uid, mon);
        if (!cell) throw new Error(`选择器里找不到 ${mon?.name || uid}${preflightSuffix}`);
        if (pickerCellLocked(cell)) throw new Error(`${mon?.name || uid} 当前不可选${preflightSuffix}`);
      }
      owner.check();
      if (!matches(original)) throw new Error("预检期间队伍发生变化，请重试");
      validate?.(readSave());
      started = true;
      await clearPickerTeam(owner);
      if (!matches([])) throw new Error("清空游戏队伍失败");
      for (let index = 0; index < target.length; index++) {
        const uid = target[index];
        const mon = monOf(uid);
        const cell = await cellFor(uid, mon);
        if (!cell) throw new Error(`选择器里无法选取 ${mon?.name || uid}`);
        if (pickerCellLocked(cell)) throw new Error(`${mon?.name || uid} 当前不可选`);
        pointerActivate(cell);
        const expected = target.slice(0, index + 1);
        if (!await waitFor(() => matches(expected), 2500)) {
          throw new Error("填入成员失败或队伍顺序不一致");
        }
      }
      if (!matches(target)) throw new Error("选择器内的顺序与推荐顺序不一致");
      try {
        await closeTeamPicker(owner);
      } catch (error) {
        if (!sameTeamOrder(readNativeFillTeam(kind), target)) throw error;
        return { ok: true, count: target.length, warning: "队伍已填入，选择器未关闭" };
      }
      const verified = await waitFor(() => sameTeamOrder(readNativeFillTeam(kind), target), 4000);
      if (!verified) throw new Error("游戏队伍与推荐顺序不一致");
      return { ok: true, count: target.length };
    } catch (error) {
      const teamLabel = league ? "联盟登记队伍" : zone ? "区域登记队伍" : "游戏内队伍";
      if (!started && registrationChangedOnOpen) {
        const registrationLabel = zone && isMegaZone(Number(kind.slice(5))) ? "Mega 周本登记队伍" : teamLabel;
        throw new Error(`${error.message}。打开选择器时游戏已更改${registrationLabel}，请检查队伍`);
      }
      if (!started) throw error;
      throw new Error(`${error.message}；已清空或部分填入的成员不会自动恢复，请检查${teamLabel}`);
    } finally {
      if (owner?.current()) await closeTeamPicker(owner).catch(() => {});
      owner?.release();
    }
  }

  async function applyUndergroundSlot(slot, check) {
    const validate = (save = readSave()) => {
      check?.(save);
      const reason = self.PokecatchUndergroundRequest.fillBlock(save, slot);
      if (reason) throw new Error(reason);
    };
    const save = readSave();
    validate(save);
    const team = slot.team.map(mon => ({ ...mon, name: self.PokecatchBattleData.pokemon[mon.id]?.name || engine.nameOf(mon.id) }));
    const order = team.map(mon => mon.uid);
    const available = new Set([...(save.mons || []).map(mon => mon.uid),
      ...team.filter(mon => mon.lent).map(mon => mon.uid)]);
    return runTeamFill(`under:${slot.bay}`, { team, order }, validate, { available });
  }

  async function fillUndergroundSlot(bay, slot) {
    if (openingRegisteredMap || undergroundRunning || undergroundPlanStatus !== "idle" || fillStatus?.status === "filling") return;
    if (!slot) return;
    undergroundPlanStatus = "filling";
    undergroundPlanMessage = `正在填入槽位 ${bay + 1}…`;
    renderRecommend(readSave());
    try {
      const outcome = await applyUndergroundSlot(slot);
      undergroundPlanMessage = outcome.warning || `已填入槽位 ${bay + 1}，未出发`;
    } catch (error) {
      undergroundPlanMessage = error.message || "填入失败";
    } finally {
      undergroundPlanStatus = "idle";
      if (screen === "recommend" && recommendTab === "under") renderRecommend(readSave());
    }
  }

  function showUndergroundFillConfirm(bay, single = false) {
    const save = readSave();
    const requestModel = self.PokecatchUndergroundRequest;
    const report = single ? undergroundReports.get(bay) : null;
    const selection = report?.source?.selection;
    const slot = single
      ? selection?.bay === bay && report.result?.recommended
        && { bay, start: selection.start, theme: selection.theme, team: report.result.recommended.team }
      : undergroundPlans?.plan?.slots.find(row => row.bay === bay);
    if (!slot || requestModel.expeditionAt(save, bay) || (single && selection.occupied)) return;
    const changed = save && (save.under?.next?.[bay] !== slot.theme || undergroundSlotStart(save, bay) !== slot.start);
    openTeamFillDialog({
      title: `填入槽位 ${bay + 1}`,
      label: "地下通道",
      target: `槽位 ${bay + 1}`,
      text: (changed ? "洞窟主题或起始层已变，原模拟成绩可能过期。" : "")
        + `将填入槽位 ${bay + 1} 的推荐队伍，不开始派遣。确定填入 ${slot.team.length} 只吗？`,
      confirm: () => void fillUndergroundSlot(bay, slot),
    });
  }

  function dailyFillResult(kind) {
    const result = recommendController.snapshot().result?.[kind];
    const save = readSave();
    const context = readRecommendContext(save)[kind];
    const capacity = kind === "candy" ? 6 : 10;
    if (result?.ok && result.team.length === capacity && context.canRecommend
      && context.blockedReason !== "run-active") return result;
    const text = context.blockedReason === "run-active" ? "挑战进行中，队伍已锁定" : "当前推荐或当天活动信息不完整，未填入";
    fillStatus = { kind, status: "error", text };
    showRecommendToast(text, "error");
    renderRecommend(save);
    return null;
  }

  async function fillRecommendedTeam(kind) {
    if (openingRegisteredMap || undergroundPlanStatus === "filling" || fillStatus?.status === "filling") return;
    const result = dailyFillResult(kind);
    if (!result) return;
    fillStatus = { kind, status: "filling", text: "正在填入游戏原生队伍…" };
    showRecommendToast(fillStatus.text, "info", 0);
    renderRecommend(readSave());
    try {
      const outcome = await runTeamFill(kind, result);
      const text = outcome.warning || `已填入 ${outcome.count} 只，未开始挑战`;
      fillStatus = { kind, status: outcome.warning ? "error" : "done", text };
      showRecommendToast(text, outcome.warning ? "error" : "done");
      void refreshCurrent(true);
    } catch (error) {
      fillStatus = { kind, status: "error", text: error?.message || "填入失败" };
      showRecommendToast(fillStatus.text, "error");
      renderRecommend(readSave());
    }
  }

  function showRecommendedFillConfirm(kind) {
    const result = dailyFillResult(kind);
    if (!result) return;
    const label = kind === "candy" ? "糖果工厂" : "方块首领";
    const target = kind === "candy" ? "糖果队伍" : "首领队伍";
    openTeamFillDialog({
      title: `填入${label}队伍`,
      label,
      target,
      text: `将覆盖游戏内当前${target}，只填队，不开始挑战。确定填入 ${result.team.length} 只吗？`,
      confirm: () => void fillRecommendedTeam(kind),
    });
  }

  function openTeamFillDialog({ title = "填入队伍", label, target, text, confirm }) {
    teamFillPending = { title, label, target, text, confirm };
    const dialog = shadow?.querySelector("#team-fill-dialog");
    if (!dialog) {
      if (window.confirm(text)) confirm?.();
      return;
    }
    dialog.querySelector("#team-fill-title").textContent = title;
    dialog.querySelector("#team-fill-text").textContent = text;
    dialog.hidden = false;
    dialog.querySelector("[data-team-fill-confirm]")?.focus({ preventScroll: true });
  }

  function closeTeamFillDialog() {
    const dialog = shadow?.querySelector("#team-fill-dialog");
    if (dialog) dialog.hidden = true;
    teamFillPending = null;
  }

  function confirmTeamFillDialog() {
    const pending = teamFillPending;
    closeTeamFillDialog();
    pending?.confirm?.();
  }

  function legendFillDetails(zone, tier, teamKey) {
    const { results, resultsByTier, targets } = legendController.snapshot();
    const latest = results[zone];
    const latestTier = latest?.tier ?? targets?.find((row) => row.zone === zone)?.nextTier;
    const result = resultsByTier[zone]?.[tier] ?? (latestTier === tier ? latest : null);
    const entry = teamKey === "current" ? result?.current : (result?.teams ?? result?.previousTeams)?.[teamKey];
    const order = entry?.order ?? entry?.team?.map((mon) => mon.uid);
    if (!entry || !order?.length) return null;
    const target = targets?.find((row) => row.zone === zone);
    const mega = target?.region === "mega";
    const region = mega ? "Mega 周本" : ((typeof dexRegions !== "undefined" && dexRegions[target?.region]) || target?.region || "");
    const rank = tier === 6 ? "✦" : tier === 7 ? "捕获" : (["I", "II", "III", "IV", "V"][tier - 1] || tier);
    const tierLabel = tier === 6 || tier === 7 ? rank : `阶 ${rank}`;
    const label = teamKey === "current" ? "当前配队"
      : `${result.teams ? "推荐" : "旧版阵容"} ${Number(teamKey) + 1}`;
    return {
      entry, order, target, label,
      title: [region, target?.name || (mega ? "Mega 周本" : "区域"), tierLabel].filter(Boolean).join(" · "),
    };
  }

  function registeredFillSpec(kind) {
    if (kind.startsWith("zone:")) {
      const zone = Number(kind.slice(5));
      return {
        label: isMegaZone(zone) ? "Mega 周本" : "区域",
        details: (tier, teamKey) => legendFillDetails(zone, tier, teamKey),
        block: (save, tier, order) => legendModel.legendFillBlock(save, zone, tier, order),
        eligible: save => legendModel.eligible(save, zone),
        render: renderLegendIfOpen,
      };
    }
    const region = kind.slice(7);
    return {
      label: "联盟",
      details: (tier, teamKey) => leagueFillDetails(region, tier, teamKey),
      block: (save, tier, order) => leagueModel.leagueFillBlock(save, region, tier, order),
      eligible: save => leagueModel.eligible(save, region),
      render: renderLeagueIfOpen,
    };
  }

  function showRegisteredFill(kind, tier, teamKey) {
    if (openingRegisteredMap || undergroundPlanStatus === "filling" || fillStatus?.status === "filling") return;
    const spec = registeredFillSpec(kind);
    const details = spec.details(tier, teamKey);
    if (!details) {
      showRecommendToast("推荐队伍不可用", "error");
      return;
    }
    const save = readSave();
    const reason = spec.block(save, tier, details.order);
    if (reason) {
      showRecommendToast(reason, "error");
      spec.render();
      return;
    }
    showRegisteredFillConfirm(spec.label, details, () => void fillRegisteredTeam(kind, tier, teamKey, {
      skipConfirm: true, details,
    }));
  }

  function showLegendFillConfirm(zone, tier, teamKey) {
    return showRegisteredFill(`zone:${zone}`, tier, teamKey);
  }

  function showLeagueFillConfirm(region, tier, teamKey) {
    return showRegisteredFill(`league:${region}`, tier, teamKey);
  }

  function leagueFillDetails(region, tier, teamKey) {
    const { results, resultsByTier, targets } = leagueController.snapshot();
    const target = targets.find(row => row.region === region);
    const latest = results[region];
    const result = resultsByTier[region]?.[tier] ?? ((latest?.tier ?? target?.nextTier) === tier ? latest : null);
    const entry = teamKey === "current" ? result?.current : (result?.teams ?? result?.previousTeams)?.[teamKey];
    const order = entry?.order ?? entry?.team?.map(mon => mon.uid);
    if (!entry || !order?.length) return null;
    const rank = ["I", "II", "III", "IV", "V"][tier - 1] || tier;
    const label = teamKey === "current" ? "当前配队"
      : `${result.teams ? "推荐" : "旧版阵容"} ${Number(teamKey) + 1}`;
    return { entry, order, label, title: `${dexRegions[region] || region} · 精英 ${rank}` };
  }

  function fillLegendTeam(zone, tier, teamKey, options = {}) {
    return fillRegisteredTeam(`zone:${zone}`, tier, teamKey, options);
  }

  function fillLeagueTeam(region, tier, teamKey, options = {}) {
    return fillRegisteredTeam(`league:${region}`, tier, teamKey, options);
  }

  function registeredFillPrompt(label) {
    return `将清空当前${label}登记队伍，再按推荐顺序填入，不开始挑战。确定填入吗？`;
  }

  function showRegisteredFillConfirm(label, details, submit) {
    const registration = label === "联盟" ? "联盟登记队伍" : "登记队伍";
    const text = `将清空「${details.title}」当前${registration}，再按推荐顺序填入，不开始挑战。`
      + `确定填入${details.label}（${details.order.length} 只）吗？`;
    openTeamFillDialog({
      title: `填入${label}队伍`,
      label,
      target: details.title,
      text,
      confirm: submit,
    });
  }

  async function fillRegisteredTeam(kind, tier, teamKey, options = {}) {
    const spec = registeredFillSpec(kind);
    const details = options.details ?? spec.details(tier, teamKey);
    const { skipConfirm = false } = options;
    if (openingRegisteredMap || undergroundPlanStatus === "filling" || fillStatus?.status === "filling") return;
    const { entry, order } = details || {};
    if (!entry || !order?.length) {
      showRecommendToast("推荐队伍不可用", "error");
      return;
    }
    const validate = (save = readSave()) => {
      const reason = spec.block(save, tier, order);
      if (reason) throw new Error(reason);
    };
    try {
      validate();
      if (!skipConfirm && !window.confirm(registeredFillPrompt(spec.label))) return;
      fillStatus = { kind, status: "filling" };
      showRecommendToast(`正在填入${spec.label}队伍…`, "info", 0);
      const byUid = new Map(spec.eligible(readSave()).map(mon => [mon.uid, mon]));
      const outcome = await runTeamFill(kind, { ...entry, order }, validate, {
        capacity: 6,
        allowPartial: true,
        available: new Set(byUid.keys()),
        byUid,
        beforeOpen: (original) => {
          const latest = readSave();
          if (!sameTeamOrder(readNativeFillTeam(kind, latest), original)) {
            throw new Error(`导航期间${spec.label}登记队伍发生变化，请重试`);
          }
          validate(latest);
        },
      });
      const text = outcome.warning || `已填入${spec.label}队伍 ${outcome.count} 只，未开始挑战`;
      fillStatus = { kind, status: outcome.warning ? "error" : "done", text };
      showRecommendToast(text, outcome.warning ? "error" : "done");
    } catch (error) {
      const text = error?.message || `${spec.label}队伍填入失败`;
      fillStatus = { kind, status: "error", text };
      showRecommendToast(text, "error");
    } finally {
      spec.render();
    }
  }

  async function refreshRecommend(preview = false) {
    const tab = recommendTab === "bloc" ? "bloc" : "candy";
    if (["bloc", "candy"].some(key => teamJobCenter.forTab(key)?.status === "running")) return;
    await runTeamJob(tab, {
      label: preview ? "快速预览" : "计算推荐",
      scope: "糖果与方块",
      progress: () => recommendController.snapshot().progress,
      cancel: () => recommendController.cancel(),
    }, async () => {
      let save = readSave();
      let context = readRecommendContext(save);
      recommendController.updateContext(context);
      const busy = context.candy.blockedReason === "run-active";
      const needNavigation = !busy &&
        (context.candy.blockedReason === "no-day" || context.bloc.blockedReason === "no-day");
      if (needNavigation) {
        recommendReading = true;
        renderRecommend(save);
        await openRaidHomeForRecommend();
        recommendReading = false;
        save = readSave();
        context = readRecommendContext(save);
        recommendController.updateContext(context);
        renderRecommend(save);
      }
      if (teamJobCenter.forTab(tab)?.status !== "running") return;
      if (!context.candy.canRecommend && !context.bloc.canRecommend) {
        return { status: "error", error: "当前没有可计算的活动" };
      }
      const pending = recommendController.refresh({ reuse: true, preview });
      renderRecommend(save);
      const completed = await pending;
      if (teamJobCenter.forTab(tab)?.status !== "running") return;
      if (completed?.stale) return { status: "error", error: "活动条件已变化，请重新计算" };
      if (completed?.status === "error") return completed;
      if (screen === "recommend" && recommendTab !== "under" && !legendPanelOpen() && !leaguePanelOpen()) {
        const currentSave = readSave();
        computeCurrent(currentSave, readRecommendContext(currentSave));
      }
      return completed;
    });
  }

  let growthFile;
  function loadGrowthFile() {
    growthFile ??= fetch(chrome.runtime.getURL("growth.bin")).then(response => {
      if (!response.ok) throw new Error("评分表加载失败");
      return response.arrayBuffer();
    }).catch(error => {
      growthFile = null;
      throw error;
    });
    return growthFile;
  }

  let showGrowth;
  function renderGrowth() {
    showGrowth ??= self.PokecatchBoxGrowth.controller({
      data:self.PokecatchBattleData, rules:self.PokecatchTeamRules,
      view:shadow.querySelector(".growth-view"), active:() => screen === "growth",
      read:readSave, build:gameBuild, esc, pokemonButton:components.pokemonButton,
      load:loadGrowthFile,
    });
    void showGrowth();
  }

  function render(save = readSave()) {
    if (screen === "growth") return renderGrowth();
    if (screen === "eggs") renderEggs(save);
    else if (screen === "dex") renderDex(save);
    else if (screen === "roam") renderRoam(save);
    else if (screen === "hunt") renderHunt(save);
    else if (screen === "quest") renderQuest(save);
    else if (screen === "recommend") renderRecommend(save);
    else if (screen === "loop") renderLoop(save);
  }

  function viewportSize() {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  function applyPanelRect(rect) {
    const panel = shadow.querySelector(".panel");
    panel.dataset.short = String(rect.height < 250);
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    panel.style.width = `${rect.width}px`;
    panel.style.height = `${rect.height}px`;
    panel.style.maxHeight = "none";
  }

  function applyPanelSize() {
    if (!shadow || !screen) return;
    const panel = shadow.querySelector(".panel");
    panel.dataset.resizable = String(screen !== "menu");
    if (!resizer.hasSavedSize(screen)) {
      delete panel.dataset.short;
      panel.style.width = "";
      panel.style.height = "";
      panel.style.maxHeight = "";
      return;
    }
    const next = resizer.applySavedSize(screen, panel.getBoundingClientRect(), viewportSize());
    if (next) applyPanelRect(next);
  }

  function applyAssistantPosition() {
    if (panelResize) return;
    if (!shadow) return;
    const element = shadow.querySelector(screen ? ".panel" : ".launch");
    if (!element) return;
    const position = positioner.getPosition(element.getBoundingClientRect(), viewportSize());
    element.style.left = `${position.left}px`;
    element.style.top = `${position.top}px`;
    element.style.right = "auto";
    element.style.bottom = "auto";
  }

  function setPositionDragging(active) {
    if (!shadow) return;
    for (const handle of shadow.querySelectorAll(".launch,.bar")) {
      handle.dataset.dragging = String(active);
    }
  }

  function cancelPositionDrag(event) {
    if (!positionDrag || (event && event.pointerId !== positionDrag.pointerId)) return;
    positioner.cancel();
    positionDrag = null;
    setPositionDragging(false);
  }

  function setupPanelResizing() {
    const handle = shadow.querySelector(".panel-resize");
    const panel = shadow.querySelector(".panel");

    function finish(event) {
      if (!panelResize || event.pointerId !== panelResize.pointerId) return;
      const active = panelResize;
      panelResize = null;
      const next = resizer.finishResize(screen, active.rect, viewportSize());
      if (active.captured) handle.releasePointerCapture(event.pointerId);
      if (!next) return;
      const bounded = positioner.setPosition(next, next, viewportSize());
      applyPanelRect({ ...next, ...bounded });
      event.preventDefault();
    }

    function cancel(event) {
      if (!panelResize || event.pointerId !== panelResize.pointerId) return;
      resizer.cancelResize(event.pointerId);
      panelResize = null;
      applyPanelSize();
      applyAssistantPosition();
    }

    handle.addEventListener("pointerdown", (event) => {
      if (!screen || screen === "menu" || !event.isPrimary || event.button !== 0) return;
      cancelPositionDrag();
      resizer.cancelResize();
      if (!resizer.startResize(event, panel.getBoundingClientRect(), viewportSize())) return;
      panelResize = { pointerId: event.pointerId, rect: panel.getBoundingClientRect(), captured: false };
      try {
        handle.setPointerCapture(event.pointerId);
        panelResize.captured = handle.hasPointerCapture(event.pointerId);
      } catch (error) {
        // window 监听作为捕获不可用时的兜底。
      }
      event.preventDefault();
      event.stopPropagation();
    });
    handle.addEventListener("pointermove", (event) => {
      if (!panelResize || event.pointerId !== panelResize.pointerId) return;
      const next = resizer.resize(event, viewportSize());
      if (!next) return;
      panelResize.rect = next;
      applyPanelRect(next);
      event.preventDefault();
    });
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", cancel);
    handle.addEventListener("lostpointercapture", cancel);
    function resetSize() {
      if (!resizer.clearSavedSize(screen)) return;
      applyPanelSize();
      applyAssistantPosition();
    }
    handle.addEventListener("dblclick", resetSize);
    handle.addEventListener("keydown", (event) => {
      if (!screen || screen === "menu") return;
      if (event.key === "Home") {
        event.preventDefault();
        resetSize();
        return;
      }
      const next = resizer.keyboardResize(screen, panel.getBoundingClientRect(), event.key, event.shiftKey, viewportSize());
      if (!next) return;
      const bounded = positioner.setPosition(next, next, viewportSize());
      applyPanelRect({ ...next, ...bounded });
      event.preventDefault();
      event.stopPropagation();
    });
    window.addEventListener("pointermove", (event) => {
      if (!panelResize || event.pointerId !== panelResize.pointerId) return;
      const next = resizer.resize(event, viewportSize());
      if (!next) return;
      panelResize.rect = next;
      applyPanelRect(next);
      event.preventDefault();
    });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
  }

  function setupPositionDragging() {
    function move(event) {
      if (!positionDrag || event.pointerId !== positionDrag.pointerId) return;
      const next = positioner.move(event, positionDrag.element.getBoundingClientRect(), {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      if (!next || !next.dragging) return;
      positionDrag.position = next;
      positionDrag.element.style.left = `${next.left}px`;
      positionDrag.element.style.top = `${next.top}px`;
      positionDrag.element.style.right = "auto";
      positionDrag.element.style.bottom = "auto";
      setPositionDragging(true);
      event.preventDefault();
    }

    function finish(event) {
      if (!positionDrag || event.pointerId !== positionDrag.pointerId) return;
      const active = positionDrag;
      const position = active.position;
      positionDrag = null;
      setPositionDragging(false);
      if (active.captured) active.handle.releasePointerCapture(event.pointerId);
      if (!position) return;
      positioner.end(position, active.element.getBoundingClientRect(), {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      if (active.element.classList.contains("launch")) {
        suppressLaunchClick = true;
        clearTimeout(suppressClickTimer);
        suppressClickTimer = setTimeout(() => { suppressLaunchClick = false; }, 350);
      }
    }

    for (const handle of shadow.querySelectorAll(".launch,.bar")) {
      handle.addEventListener("dragstart", (event) => event.preventDefault());
      handle.addEventListener("pointerdown", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const actionButton = target && target.closest("button");
        if (!event.isPrimary || event.button !== 0 || (actionButton && actionButton !== handle)) return;
        if (positionDrag) cancelPositionDrag();
        const element = handle.classList.contains("launch") ? handle : shadow.querySelector(".panel");
        if (!positioner.begin(event, element.getBoundingClientRect())) return;
        positionDrag = { handle, element, pointerId: event.pointerId, position: null, captured: false };
        try {
          handle.setPointerCapture(event.pointerId);
          positionDrag.captured = handle.hasPointerCapture(event.pointerId);
        } catch (error) {
          // 活动指针不可用时由 window 级监听完成拖动。
        }
      });
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", finish);
      handle.addEventListener("pointercancel", cancelPositionDrag);
      handle.addEventListener("lostpointercapture", cancelPositionDrag);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancelPositionDrag);
    window.addEventListener("resize", () => {
      if (positionDrag) cancelPositionDrag();
      if (panelResize) {
        resizer.cancelResize();
        panelResize = null;
      }
      applyPanelSize();
      applyAssistantPosition();
    });
  }

  function showScreen(next) {
    const previous = screen;
    const resumeRecommendations = screen !== "recommend" && next === "recommend";
    if (screen === "dex" && next !== "dex") questReturn = null;
    if (screen === "hunt" && next !== "hunt") huntReturn = null;
    if (screen === "recommend" && next !== "recommend") {
      rememberRecommendPosition(shadow.querySelector(".recommend-slot"), recommendTab);
      stopRecommendSpinner();
      hideRecommendToast();
      closeTeamFillDialog();
    }
    unpinAndHide();
    screen = next;
    const panel = shadow.querySelector(".panel");
    const launch = shadow.querySelector(".launch");
    panel.classList.toggle("open", !!screen);
    launch.classList.toggle("open", !!screen);
    launch.setAttribute("aria-expanded", String(!!screen));
    if (!screen) {
      launch.focus({ preventScroll: true });
      applyAssistantPosition();
      return;
    }

    panel.dataset.screen = screen;
    const title = screen === "growth" ? "养成计划" : screen === "eggs"
      ? "蛋镜"
      : screen === "dex"
        ? "图鉴"
        : screen === "roam"
          ? "游走挂机"
          : screen === "hunt"
            ? "巡猎"
            : screen === "quest"
              ? "任务"
              : screen === "recommend"
                ? "队伍"
                : screen === "loop"
                  ? "循环"
                : "助手";
    shadow.querySelector(".brand").textContent = title;
    panel.setAttribute("aria-label", title);
    shadow.querySelector(".assistant-menu").hidden = screen !== "menu";
    shadow.querySelector(".egg-view").hidden = screen !== "eggs";
    shadow.querySelector(".dex-view").hidden = screen !== "dex";
    shadow.querySelector(".roam-view").hidden = screen !== "roam";
    shadow.querySelector(".hunt-view").hidden = screen !== "hunt";
    shadow.querySelector(".recommend-slot").hidden = screen !== "recommend";
    const growthView = shadow.querySelector(".growth-view");
    if (growthView) growthView.hidden = screen !== "growth";
    const loopView = shadow.querySelector(".loop-view");
    if (loopView) loopView.hidden = screen !== "loop";
    const questView = shadow.querySelector(".quest-view");
    if (questView) questView.hidden = screen !== "quest";
    shadow.querySelector(".stock").hidden = screen !== "eggs";
    const back = shadow.querySelector('[data-act="back"]');
    back.hidden = screen === "menu";
    shadow.querySelector('[data-act="refresh"]').hidden = screen === "menu" || screen === "recommend";
    if (resumeRecommendations) renderRecommend(readSave(), true);
    else render();
    if (undergroundPanelOpen()) void refreshUndergroundSetup();
    if (screen === "hunt") renderHuntTarget();
    if (screen === "menu") {
      renderQuest(readSave());
    }
    if (bgSupported()) void refreshBgState();
    const roamStart = shadow.querySelector('[data-act="roam-start"]:not([disabled])');
    const focus = screen === "menu"
      ? (previous && shadow.querySelector(`[data-act="show-${previous}"]`)) || shadow.querySelector('[data-act="show-eggs"]')
      : screen === "roam"
        ? (roamStart || back)
        : screen === "loop"
          ? (shadow.querySelector(".loop-input") || back)
        : back;
    focus.focus({ preventScroll: true });
    applyPanelSize();
    applyAssistantPosition();
  }

  function assistantIcon(shape) {
    return `<svg class="assistant-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${shape}</svg>`;
  }

  function mount() {
    if (host) return;
    host = document.createElement("div");
    host.id = "pokecatch-egg-lens-root";
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${STYLES}</style>
      <button class="launch" type="button" aria-expanded="false" aria-controls="assistant-panel">助手<span class="team-activity" data-team-activity hidden></span></button>
      <section class="panel" id="assistant-panel" aria-label="助手">
        <div class="bar">
          <button class="ghost" data-act="back" type="button" title="返回" aria-label="返回" hidden>‹</button>
          <span class="brand">助手</span>
          <span class="version" title="扩展版本"${extensionVersion ? "" : " hidden"}>v${esc(extensionVersion)}</span>
          <span class="push"></span>
          <span class="stock" hidden></span>
          <button class="bar-bg" data-act="toggle-bg" type="button" role="switch" aria-checked="false"
            aria-label="后台继续运行 · 关闭" title="后台继续运行 · 关闭">
            ${assistantIcon('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>')}
            <span class="bg-dot" aria-hidden="true"></span>
          </button>
          <button class="ghost" data-act="refresh" type="button" title="刷新" aria-label="刷新" hidden>↻</button>
          <button class="ghost" data-act="close" type="button" title="关闭" aria-label="关闭">✕</button>
        </div>
        <div class="assistant-menu">
          <button class="assistant-choice" data-act="show-eggs" type="button">
            ${assistantIcon('<path d="M19 14a7 7 0 0 1-14 0c0-4 3.1-10 7-10s7 6 7 10Z"/>')}
            <span>蛋镜</span>
          </button>
          <button class="assistant-choice" data-act="show-dex" type="button" title="图鉴行动清单" aria-label="图鉴行动清单">
            ${assistantIcon('<path d="M12 6c-2.6-2.1-5.9-2.6-9-1v13c3.1-1.6 6.4-1.1 9 1 2.6-2.1 5.9-2.6 9-1V5c-3.1-1.6-6.4-1.1-9 1Zm0 0v13"/>')}
            <span>图鉴</span><span class="dex-badge" aria-hidden="true" hidden></span>
          </button>
          <button class="assistant-choice" data-act="show-quest" type="button">
            ${assistantIcon('<path d="m3 6 2 2 4-4m3 3h9M3 12l2 2 4-4m3 3h9M3 18l2 2 4-4m3 3h9"/>')}
            <span>任务</span><span class="quest-badge" aria-hidden="true" hidden></span>
          </button>
          <button class="assistant-choice" data-act="show-roam" type="button">
            ${assistantIcon('<ellipse cx="7" cy="7.5" rx="2.5" ry="4.5" transform="rotate(-13 7 7.5)"/><ellipse cx="9" cy="15.5" rx="1.8" ry="2.3"/><ellipse cx="17" cy="11" rx="2.5" ry="4.5" transform="rotate(13 17 11)"/><ellipse cx="15" cy="19" rx="1.8" ry="2.3"/>')}
            <span>游走挂机</span><span class="roam-badge" aria-hidden="true" hidden></span>
          </button>
          <button class="assistant-choice" data-act="show-hunt" type="button">
            ${assistantIcon('<circle cx="12" cy="12" r="8"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>')}
            <span>巡猎</span>
          </button>
          <button class="assistant-choice" data-act="show-recommend" type="button">
            ${assistantIcon('<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-16a3 3 0 0 1 0 6m2 3.5a4 4 0 0 1 3 4V20"/>')}
            <span>队伍</span>
          </button>
          <button class="assistant-choice" data-act="show-loop" type="button">
            ${assistantIcon('<path d="M19.5 9A8 8 0 0 0 5.2 7.2"/><path d="M4.5 15a8 8 0 0 0 14.3 1.8"/><path d="M19.8 4.2V9h-4.8"/><path d="M4.2 19.8V15h4.8"/>')}
            <span>循环</span>
          </button>
          <button class="assistant-choice" data-act="restart-chapter" type="button" title="立即重新开始当前章节">
            ${assistantIcon('<path d="M20 11a8 8 0 1 0-2.4 5.7"/><path d="M20 4v7h-7"/>')}
            <span>重开本章</span>
          </button>
          <button class="assistant-choice growth-launch" data-act="show-growth" type="button">
            ${assistantIcon('<path d="M3 17 10 10l4 4 7-9m-6 0h6v6"/>')}
            <span>养成计划</span><small>查看下一步提分建议</small>
          </button>
          <div class="team-shortcuts" role="group" aria-label="队伍直达">
            <strong>队伍直达</strong>
            ${Object.entries(teamActivityNames).map(([tab, name]) =>
              `<button type="button" data-team-shortcut="${tab}">${name}<span class="team-activity" data-team-activity="${tab}" hidden></span></button>`
            ).join("")}
          </div>
        </div>
        <div class="growth-view" hidden></div>
        <div class="egg-view" hidden>
          <div class="laid-slot"></div>
          <div class="view"></div>
          <details class="egg-guide" hidden><summary>图标说明</summary><div class="legend-slot"></div></details>
        </div>
        <div class="dex-view" hidden>
          <div class="dex-filters" hidden>
            <select class="dex-filter-region" aria-label="图鉴地区">
              <option value="">当前地区</option>
              <option value="all">全地图</option>
              ${Object.entries(dexRegions).map(([key, name]) => `<option value="${key}">${esc(name)}</option>`).join("")}
            </select>
            <input class="dex-filter-query" type="search" aria-label="搜索缺失宝可梦" placeholder="名称 / 编号 / 地点">
          </div>
          <div class="dex-results"></div>
        </div>
        <div class="roam-view" hidden></div>
        <div class="hunt-view" hidden>
          <div class="hunt-target-bar">
            <label for="hunt-target-query">目标</label>
            <input id="hunt-target-query" class="hunt-target-query" type="search" placeholder="搜索宝可梦 / 编号" autocomplete="off">
            <button class="hunt-target-clear" type="button" data-act="hunt-clear" hidden>清除</button>
            <div class="hunt-target-results" hidden></div>
          </div>
          <div class="hunt-results"></div>
        </div>
        <div class="loop-view" hidden>
          <section class="loop-section loop-current-section">
            <div class="loop-head"><h2>当前循环</h2><span class="loop-head-actions"><span class="loop-count loop-current-count">0 个</span><button class="loop-copy" type="button" disabled>复制</button></span></div>
            <div class="loop-current"></div>
          </section>
          <section class="loop-section">
            <div class="loop-head"><h2>章节列表</h2></div>
            <textarea class="loop-input" rows="4" spellcheck="false" aria-label="章节列表" placeholder="83|巨人洞窟"></textarea>
            <div class="loop-preview-head"><h3>预览</h3><span class="loop-count loop-preview-count">0 条</span></div>
            <div class="loop-preview"></div>
            <div class="loop-errors" role="alert" hidden></div>
            <button class="loop-apply" type="button" disabled>清空旧循环并应用</button>
          </section>
        </div>
        <div class="recommend-slot" hidden></div>
        <div class="rec-toast" id="recommend-toast" hidden></div>
        <div class="team-fill-dialog" id="team-fill-dialog" data-team-fill-dialog role="dialog" aria-modal="true" aria-labelledby="team-fill-title" hidden>
          <div class="team-fill-card">
            <strong id="team-fill-title">填入队伍</strong>
            <p id="team-fill-text">将填入推荐队伍，不开始挑战。确定填入吗？</p>
            <div class="team-fill-actions">
              <button type="button" data-team-fill-cancel>取消</button>
              <button type="button" data-team-fill-confirm>确认填入</button>
            </div>
          </div>
        </div>
        <button class="panel-resize" type="button" tabindex="0" aria-label="调整面板大小" aria-description="拖动或按方向键调整大小，双击或按 Home 恢复默认" title="拖动或按方向键调整大小，双击或按 Home 恢复默认"></button>
      </section>
      <div class="roam-toast" id="roam-toast" hidden></div>
      <div class="dex-toast" id="dex-toast" hidden></div>
      <div id="tip-layer" aria-hidden="true"></div>`;

    shadow.querySelector(".launch").addEventListener("click", (event) => {
      if (suppressLaunchClick) {
        suppressLaunchClick = false;
        clearTimeout(suppressClickTimer);
        event.preventDefault();
        return;
      }
      const summary = teamJobCenter.snapshot().summary;
      if (summary?.job) void focusTeamJob(summary.job.id);
      else showScreen("menu");
    });
    setupPositionDragging();
    setupPanelResizing();
    const panelObserver = new ResizeObserver(() => {
      if (positionDrag || panelResize) return;
      applyAssistantPosition();
      if (!screen) return;
      const key = pinnedKey || activeKey;
      if (!key) return;
      const anchor = anchorForKey(key);
      if (anchor) positionTip(anchor);
      else unpinAndHide();
    });
    panelObserver.observe(shadow.querySelector(".panel"));
    panelObserver.observe(shadow.querySelector(".launch"));
    applyAssistantPosition();
    shadow.querySelector(".dex-filter-query").addEventListener("input", filterDex);
    shadow.querySelector(".dex-filter-region").addEventListener("change", () => render());
    shadow.addEventListener("compositionstart", ({ target }) => {
      if (target.matches?.("[data-target-query]")) target.dataset.targetComposing = recommendTab;
    });
    shadow.addEventListener("compositionend", ({ target }) => {
      if (target.dataset?.targetComposing) {
        delete target.dataset.targetComposing;
        if (screen === "recommend") renderRecommend(readSave());
      }
    });
    shadow.addEventListener("input", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.matches("[data-target-query], [data-target-filter]")) {
        filterTeamTargets(target.closest(".recommend-slot"));
        return;
      }
      const huntQuery = target.closest(".hunt-target-query");
      if (huntQuery) {
        renderHuntTargetResults();
        return;
      }
      const loopInputEl = target.closest(".loop-input");
      if (loopInputEl) {
        loopInput = loopInputEl.value;
        loopError = "";
        renderLoopPreview();
        return;
      }
      const protect = target.closest("[data-roam-protect]");
      if (protect) {
        roamConfig.protection = parseProtection(protect.value, roamConfig.protection);
        if (roamBot.running) roamBot.protection = roamConfig.protection;
        const out = shadow.querySelector("[data-roam-protect-value]");
        if (out) out.textContent = String(roamConfig.protection);
        return;
      }
      const input = target.closest("[data-roam-limit]");
      if (!input) return;
      const key = input.dataset.roamLimit;
      const value = parseLimit(
        input.value,
        key === "minutes" ? roamConfig.minutes : roamConfig.attempts,
      );
      if (key === "minutes") roamConfig.minutes = value;
      else if (key === "attempts") roamConfig.attempts = value;
      else return;
      saveRoamConfig();
    });
    shadow.addEventListener("change", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.matches("[data-training-rarity]")) {
        const checked = target.closest("[data-training-filter]").querySelectorAll("[data-training-rarity]:checked");
        trainingFor(recommendTab).select(Array.from(checked, option => option.value));
        renderTeamIfOpen(recommendTab);
        shadow.querySelector(`[data-training-rarity][value="${CSS.escape(target.value)}"]`)?.focus({ preventScroll: true });
        return;
      }
      if (recommendTab === "tower" && target.matches("[data-tower-tier]")) {
        changeTowerFilter(target);
        return;
      }
      if (legendPanelOpen() && target.matches("[data-legend-setting], [data-legend-rank]")) {
        const { legendSetting, legendRank } = target.dataset;
        if (legendSetting === "region") legendController.setRegion(target.value);
        else if (legendSetting === "seeds") legendController.setSeeds(target.value);
        else if (legendSetting === "candidates") legendController.setCandidates(target.value);
        else if (legendSetting === "sort") legendController.setSort(target.value);
        else if (legendRank !== undefined) legendTiers[Number(legendRank)] = Number(target.value);
        renderLegendIfOpen();
        const selector = legendSetting ? `[data-legend-setting="${legendSetting}"]` : `[data-legend-rank="${legendRank}"]`;
        shadow.querySelector(selector)?.focus({ preventScroll: true });
        return;
      }
      if (leaguePanelOpen() && target.matches("[data-league-setting], select[data-league-tier]")) {
        const { leagueSetting, leagueTier } = target.dataset;
        if (leagueSetting === "region") leagueController.setRegion(target.value);
        else if (leagueSetting === "seeds") leagueController.setSeeds(target.value);
        else if (leagueSetting === "candidates") leagueController.setCandidates(target.value);
        else if (leagueSetting === "sort") leagueController.setSort(target.value);
        else if (leagueTier !== undefined) leagueController.setTier(leagueTier, Number(target.value));
        renderLeagueIfOpen();
        const selector = leagueSetting ? `[data-league-setting="${leagueSetting}"]` : `select[data-league-tier="${leagueTier}"]`;
        shadow.querySelector(selector)?.focus({ preventScroll: true });
        return;
      }
      if (target.matches("[data-under-bay], [data-under-start], [data-under-theme]")) {
        if (target.hasAttribute("data-under-bay")) {
          undergroundBay = Number(target.value);
          undergroundStart = null;
        } else if (target.hasAttribute("data-under-theme")) {
          undergroundTheme = target.value;
        } else {
          undergroundStart = Number(target.value);
        }
        renderRecommend(readSave());
        const attribute = ["data-under-bay", "data-under-start", "data-under-theme"].find(key => target.hasAttribute(key));
        shadow.querySelector(`[${attribute}]`)?.focus();
        return;
      }
      if (target.matches(".dex-status-select")) {
        dexStatus = target.value;
        filterDex();
        return;
      }
      if (target.matches("[data-dex-filter-forms]")) {
        dexFormsOnly = target.checked;
        filterDex();
        return;
      }
      const select = target.closest(".roam-target");
      if (select) {
        if (!roamBot.running) setRoamTarget(Number(select.value));
        return;
      }
      const limit = target.closest("[data-roam-limit]");
      if (limit) {
        syncRoamLimitsFromPanel();
        roamBot.lastRenderKey = "";
        renderRoam(readSave(), true);
        return;
      }
      const stop = target.closest("[data-roam-stop]");
      if (stop) {
        syncRoamPacingFromPanel();
        refreshRoamStopAt();
        roamBot.lastRenderKey = "";
        renderRoam(readSave(), true);
        return;
      }
      const protect = target.closest("[data-roam-protect]");
      if (protect) {
        syncRoamProtectionFromPanel();
        roamBot.lastRenderKey = "";
        renderRoam(readSave(), true);
        return;
      }
    });
    shadow.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const pokemon = target.closest("[data-mon-detail]");
      if (pokemon) {
        event.preventDefault();
        event.stopPropagation();
        void openPokemonDetail(pokemon);
        return;
      }
      const nodeCell = target.closest(".hunt-node-cell");
      if (nodeCell) {
        const open = shadow.querySelector('.hunt-node-cell[aria-expanded="true"]');
        if (open) setHuntNodeExpanded(open, false);
        huntExpandedKey = open === nodeCell ? null : nodeCell.dataset.key;
        if (huntExpandedKey != null) {
          setHuntNodeExpanded(nodeCell, true).scrollIntoView({ block: "nearest" });
        }
        return;
      }
      const shortcut = target.closest("[data-team-shortcut]");
      if (shortcut) {
        openTeamShortcut(shortcut.dataset.teamShortcut);
        return;
      }
      const clearTargets = target.closest("[data-target-clear]");
      if (clearTargets) {
        const slot = clearTargets.closest(".recommend-slot");
        filterTeamTargets(slot, true);
        slot.querySelector("[data-target-query]").focus({ preventScroll: true });
        return;
      }
      const teamJobView = target.closest("[data-team-job-view]");
      if (teamJobView) {
        void focusTeamJob(teamJobView.dataset.teamJobView);
        return;
      }
      const teamJobCancel = target.closest("[data-team-job-cancel]");
      if (teamJobCancel) {
        const job = teamJobCenter.get(teamJobCancel.dataset.teamJobCancel);
        if (job) {
          teamJobCenter.cancel(job.id);
          renderTeamIfOpen(job.tab);
        }
        return;
      }
      const teamJobDismiss = target.closest("[data-team-job-dismiss]");
      if (teamJobDismiss) {
        teamJobCenter.remove(teamJobDismiss.dataset.teamJobDismiss);
        renderTeamIfOpen(recommendTab);
        return;
      }
      const teamCancel = target.closest("[data-team-cancel], [data-legend-cancel], [data-league-cancel], [data-under-cancel]");
      if (teamCancel) {
        const tab = teamCancel.dataset.teamCancel
          || (teamCancel.hasAttribute("data-legend-cancel") ? "legend"
            : teamCancel.hasAttribute("data-under-cancel") ? "under" : "league");
        const job = teamJobCenter.forTab(tab);
        if (job?.status === "running") {
          teamJobCenter.cancel(job.id);
          renderTeamIfOpen(tab);
        }
        return;
      }
      const recTab = target.closest("[data-rec-tab]");
      if (recTab) {
        closeTeamFillDialog();
        recommendTab = recTab.dataset.recTab;
        renderRecommend(readSave());
        if (undergroundPanelOpen()) void refreshUndergroundSetup();
        shadow.querySelector(`[data-rec-tab="${recommendTab}"]`)?.focus({ preventScroll: true });
        return;
      }
      const training = target.closest("[data-training]");
      if (training && !training.disabled) {
        void refreshTraining(training.dataset.training, Number(training.dataset.trainingTier || 0));
        return;
      }
      const preview = target.closest("[data-team-preview]");
      if (preview && !preview.disabled) {
        if (preview.dataset.teamPreview === "remaining") void predictRemainingUnderground(true);
        else if (preview.dataset.teamPreview === "under") void predictUnderground(true);
        else if (legendPanelOpen() || leaguePanelOpen()) void previewRanked(recommendTab);
        else void refreshRecommend(true);
        return;
      }
      const underCompare = target.closest("[data-under-compare]");
      if (underCompare) {
        const bay = underCompare.dataset.underCompare;
        const compare = shadow.querySelector("#under-single-compare");
        const select = compare?.querySelector("[data-under-bay]");
        if (!select || select.disabled || !Array.from(select.options).some(option => option.value === bay)) return;
        compare.open = true;
        if (select.value !== bay) {
          select.value = bay;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          undergroundBay = Number(bay);
          select.focus();
        }
        return;
      }
      if (target.closest("[data-under-predict]")) {
        void predictUnderground();
        return;
      }
      if (target.closest("[data-under-remaining]")) {
        void predictRemainingUnderground();
        return;
      }
      if (target.closest("[data-under-setup]")) {
        void openUndergroundSetup();
        return;
      }
      const underFill = target.closest("[data-under-fill], [data-under-single-fill]");
      if (underFill) {
        const single = underFill.dataset.underSingleFill;
        showUndergroundFillConfirm(Number(single ?? underFill.dataset.underFill), single !== undefined);
        return;
      }
      if (target.closest("[data-team-fill-cancel]")) {
        closeTeamFillDialog();
        return;
      }
      if (target.closest("[data-team-fill-confirm]")) {
        confirmTeamFillDialog();
        return;
      }
      if (target.id === "team-fill-dialog") {
        closeTeamFillDialog();
        return;
      }
      if (target.closest("[data-rec-toast-close]")) {
        hideRecommendToast();
        return;
      }
      const recFill = target.closest("[data-rec-fill]");
      if (recFill) {
        if (fillStatus?.status === "filling" || undergroundPlanStatus === "filling") return;
        fillStatus = null;
        showRecommendedFillConfirm(recFill.dataset.recFill === "bloc" ? "bloc" : "candy");
        return;
      }
      const recCurrent = target.closest("[data-rec-current-refresh]");
      if (recCurrent) {
        void refreshCurrent(true);
        return;
      }
      const recRefresh = target.closest("[data-rec-refresh]");
      if (recRefresh) {
        if (legendPanelOpen()) void refreshLegend();
        else if (leaguePanelOpen()) void refreshLeague();
        else if (recommendTab === "tower") {
          if (!recRefresh.disabled) void refreshTower();
        } else refreshRecommend();
        return;
      }
      const registeredMap = target.closest("[data-registered-map]");
      if (registeredMap && (legendPanelOpen() || leaguePanelOpen())) {
        void goToRegisteredMap(registeredMap.dataset.registeredMap);
        return;
      }
      const legendFill = target.closest("[data-legend-fill]");
      if (legendFill && legendPanelOpen()) {
        const { legendFill: zone, legendTier, legendTeam } = legendFill.dataset;
        showLegendFillConfirm(Number(zone), Number(legendTier), legendTeam);
        return;
      }
      const legendAction = target.closest("[data-legend-evaluate], [data-legend-recommend]");
      if (legendAction && legendPanelOpen()) {
        const { legendEvaluate, legendRecommend } = legendAction.dataset;
        const rank = legendAction.closest("[data-rec-target]")?.querySelector("[data-legend-rank]");
        if (rank) void refreshLegendTier(Number(legendEvaluate ?? legendRecommend), Number(rank.value), legendEvaluate !== undefined);
        return;
      }
      if (leaguePanelOpen()) {
        const leagueFill = target.closest("[data-league-fill]");
        if (leagueFill) {
          const { leagueFill: region, leagueTier, leagueTeam } = leagueFill.dataset;
          showLeagueFillConfirm(region, Number(leagueTier), leagueTeam);
          return;
        }
        const leagueAction = target.closest("[data-league-evaluate], [data-league-recommend]");
        if (leagueAction) {
          const { leagueEvaluate, leagueRecommend } = leagueAction.dataset;
          const tier = leagueAction.closest("[data-rec-target]")?.querySelector("select[data-league-tier]");
          if (tier) void refreshLeagueRegion(leagueEvaluate ?? leagueRecommend, Number(tier.value), leagueEvaluate !== undefined);
          return;
        }
      }
      const action = target.closest("[data-act]");
      if (action) {
        switch (action.dataset.act) {
          case "close": showScreen(null); break;
          case "back": backFromAssistant(); break;
          case "show-eggs": showScreen("eggs"); break;
          case "show-dex": showScreen("dex"); break;
          case "show-roam": showScreen("roam"); break;
          case "show-hunt": showScreen("hunt"); break;
          case "show-quest": showScreen("quest"); break;
          case "show-recommend": showScreen("recommend"); break;
          case "show-growth": showScreen("growth"); break;
          case "show-loop": showScreen("loop"); break;
          case "roam-start": startRoam(); break;
          case "roam-stop": stopRoam("manual", "已停止"); break;
          case "hunt-clear": setHuntTarget(null); break;
          case "restart-chapter": void restartCurrentChapter(); break;
          case "toggle-bg": toggleBg(); break;
          case "refresh":
            unpinAndHide();
            render();
            break;
        }
        return;
      }
      const loopJump = target.closest("[data-loop-jump]");
      if (loopJump) {
        if (loopJump.disabled) return;
        const region = loopJump.dataset.region;
        const label = loopJump.dataset.label || "";
        if (loopJump.dataset.loopJump === "league") {
          openLeagueOnMap(region, loopJump.dataset.loopKey, label)
            .catch(() => showDexToast("跳转失败"));
        } else {
          openChapterOnMap(region, Number(loopJump.dataset.ch), label)
            .catch(() => showDexToast("跳转失败"));
        }
        return;
      }
      if (target.closest(".loop-apply")) {
        void applyLoops();
        return;
      }
      if (target.closest(".loop-copy")) {
        void copyCurrentLoops();
        return;
      }
      const questFilter = target.closest("[data-quest-filter]");
      if (questFilter) {
        questStatus = questFilter.dataset.questFilter;
        filterQuest();
        return;
      }
      const questToggle = target.closest("[data-quest-toggle]");
      if (questToggle) {
        const id = questToggle.dataset.questToggle;
        const entries = shadow.querySelector(`[data-quest-entries="${id}"]`);
        if (!entries) return;
        const open = entries.hidden;
        entries.hidden = !open;
        questToggle.setAttribute("aria-expanded", String(open));
        if (open) openedQuests.add(id);
        else openedQuests.delete(id);
        return;
      }
      const questDex = target.closest("[data-quest-dex]");
      if (questDex) {
        openDexFor(questDex.dataset.region, Number(questDex.dataset.questDex), questDex.dataset.name, questDex);
        return;
      }
      const dexViewTab = target.closest("[data-dex-view]");
      if (dexViewTab) {
        dexView = dexViewTab.dataset.dexView === "route" ? "route" : "action";
        if (dexView === "route") dexStatus = "all";
        updateDexStatus();
        render();
        return;
      }
      const dexToggle = target.closest("[data-dex-toggle]");
      if (dexToggle) {
        const id = dexToggle.dataset.dexToggle;
        const ways = shadow.querySelector(`[data-dex-ways="${id}"]`);
        if (!ways) return;
        const open = ways.hidden;
        ways.hidden = !open;
        dexToggle.setAttribute("aria-expanded", String(open));
        if (open) openedDex.add(id);
        else openedDex.delete(id);
        return;
      }
      const dexForm = target.closest("[data-dex-form]");
      if (dexForm) {
        const id = dexForm.dataset.dexForm;
        const ways = shadow.querySelector(`[data-dex-form-ways="${id}"]`);
        if (!ways) return;
        const open = ways.hidden;
        ways.hidden = !open;
        dexForm.setAttribute("aria-expanded", String(open));
        const key = `form:${id}`;
        if (open) openedDex.add(key);
        else openedDex.delete(key);
        return;
      }
      const dexHunt = target.closest("[data-dex-hunt]");
      if (dexHunt) {
        openHuntFromDex(dexHunt);
        return;
      }
      const dexJump = target.closest("[data-dex-jump]");
      if (dexJump) {
        if (!dexJump.disabled) {
          openChapterOnMap(dexJump.dataset.region, Number(dexJump.dataset.ch), dexJump.dataset.label)
            .catch(() => showDexToast("跳转失败"));
        }
        return;
      }
      const roamRow = target.closest("[data-roam-target]");
      if (roamRow) {
        setRoamTarget(Number(roamRow.dataset.roamTarget));
        return;
      }
      const huntOption = target.closest("[data-hunt-target]");
      if (huntOption) {
        setHuntTarget(Number(huntOption.dataset.huntTarget));
        return;
      }
      const anchor = resolveAnchor(target);
      if (!anchor) {
        unpinAndHide();
        return;
      }
      const key = keyOfElement(anchor);
      if (!key) return;
      if (pinnedKey === key) unpinAndHide();
      else {
        pinnedKey = key;
        showTip(key, true);
      }
    });

    shadow.addEventListener("pointerover", (event) => {
      if (pinnedKey) return;
      const anchor = resolveAnchor(event.target);
      if (!anchor) return;
      const key = keyOfElement(anchor);
      if (!key || key === activeKey) return;
      showTip(key, false);
    });

    shadow.addEventListener("pointerout", (event) => {
      if (pinnedKey) return;
      const anchor = resolveAnchor(event.target);
      if (!anchor) return;
      if (event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget)) return;
      const key = keyOfElement(anchor);
      if (key === activeKey) hideTip();
    });

    const viewEl = shadow.querySelector(".view");
    if (viewEl) {
      viewEl.addEventListener("scroll", () => {
        if (pinnedKey) {
          const anchor = anchorForKey(pinnedKey);
          if (anchor) positionTip(anchor);
        } else {
          hideTip();
        }
      }, { passive: true });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && shadow?.querySelector("#team-fill-dialog:not([hidden])")) {
        closeTeamFillDialog();
        return;
      }
      if (event.key === "Escape" && (pinnedKey || activeKey)) unpinAndHide();
    });

    document.addEventListener("click", (event) => {
      if (!pinnedKey) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (path.includes(host)) return;
      unpinAndHide();
    });

    // 图片 404 兜底：捕获阶段接住 shadow 内所有 IMG 的 error，换成首字徽章。
    shadow.addEventListener("error", (event) => {
      const target = event.target;
      if (!target || target.tagName !== "IMG" || !shadow.contains(target)) return;
      const alt = (target.getAttribute("alt") || "").trim();
      const label = alt ? Array.from(alt)[0] : "?";
      const classes = target.getAttribute("class");
      const span = document.createElement("span");
      span.className = classes ? `img-fallback ${classes}` : "img-fallback";
      span.textContent = label;
      span.title = alt || "图片";
      if (target.parentNode) target.parentNode.replaceChild(span, target);
    }, true);

    if (bgSupported() && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message) => {
        if (message?.type === "underground:progress") {
          simulationClientOf()?.handleMessage(message);
          return;
        }
        if (!message || message.type !== "bg-tab:state") return;
        bgState = message.active ? "on" : (message.error ? "error" : "off");
        bgError = message.active ? "" : (message.error || "");
        updateBgSwitch();
      });
    }
  }

  function tick() {
    pollBagBerries();
    if (document.visibilityState === "hidden") return;
    tickAssistant();
    refreshTasteForecast();
    refreshNativeTeamEstimates();
  }

  function tickAssistant() {
    if (!screen) return;
    const text = readSaveText();
    const changed = text !== lastSaveText;
    if (screen === "eggs") {
      const save = changed ? parseSave(text) : lastSave;
      if (changed && engine.saveSignature(save, eggClientOptions()) !== lastSaveKey) renderEggs(save);
      else updateLaidCountdowns();
    } else if (screen === "dex") {
      const now = new Date();
      const minute = `${now.getHours()}:${now.getMinutes()}`;
      if (changed || minute !== lastDexMinute) {
        renderDex(changed ? parseSave(text) : lastSave);
      }
    } else if (screen === "roam") {
      if (changed) renderRoam(parseSave(text));
      else updateRoamLive();
    } else if (screen === "hunt") {
      renderHunt(changed ? parseSave(text) : lastSave);
    } else if (screen === "quest") {
      const now = new Date();
      const minute = `${now.getHours()}:${now.getMinutes()}`;
      if (changed || minute !== lastQuestMinute) {
        renderQuest(changed ? parseSave(text) : lastSave);
      }
    } else if (screen === "recommend") {
      renderRecommend(changed ? parseSave(text) : lastSave);
    } else if (screen === "growth" && changed) {
      renderGrowth();
    } else if (screen === "loop" && changed) {
      renderLoop(parseSave(text));
    }
  }

  function undergroundEstimateKey(save, order) {
    const signature = saveSignatureOf();
    const members = order.map(uid => {
      const loan = self.PokecatchUndergroundRequest.borrowedMember(save, uid);
      return loan ? self.PokecatchUndergroundRequest.loanDetails(loan) : save.mons?.find(mon => mon?.uid === uid);
    });
    if (members.some(mon => !mon)) return null;
    return JSON.stringify([save.trainer?.id, save.trainer?.since, signature.shinyIds(save.dex),
      signature.link(save.link), signature.evaluation({ team: members }, save)], signature.sortKeys);
  }

  function nativeUndergroundSettings(save, bay, order) {
    if (order.length !== 3 || new Set(order).size !== 3) return null;
    const memberKey = undergroundEstimateKey(save, order);
    return memberKey && { memberKey, build: gameBuild(), start: undergroundSlotStart(save, bay), theme: save.under?.next?.[bay] };
  }

  function nativeUndergroundEstimate(save, bay, order, current = nativeUndergroundSettings(save, bay, order)) {
    if (!current) return null;
    const { build, start, theme, memberKey } = current;
    const report = undergroundReports.get(bay);
    const result = report?.result;
    const single = report?.source;
    const plan = undergroundPlans?.plan?.slots.find(slot => slot.bay === bay);
    const candidates = [];
    if (single && !single.selection.occupied && result) {
      for (const entry of [result.current, result.recommended]) {
        candidates.push({ entry, settings: single.selection, source: single, samples: result.seeds.length });
      }
    }
    if (plan) candidates.push({ entry: plan, settings: plan, source: undergroundPlans.source, samples: undergroundPlans.samples });
    return candidates.filter(({ entry, settings, source }) => entry && source?.build === build
      && settings.theme === theme && settings.start === start
      && sameTeamOrder(order, entry.team.map(mon => mon.uid))
      && memberKey === undergroundEstimateKey(source.save, order))
      .sort((left, right) => right.samples - left.samples)[0];
  }

  const nativeDailyEstimates = new Map();
  function nativeDailyEstimate(save, kind, order) {
    const ctx = kind === "candy" ? readCandyContext(save) : readBlocContext(save);
    if (!ctx.canRecommend) return null;
    const roster = recommender.currentTeam(save, kind);
    if (!roster.length || (ctx.blockedReason !== "run-active" && !sameTeamOrder(order, roster.map(mon => mon.uid)))) return null;
    const key = recommendSignature({ save, [kind]: ctx }, roster);
    if (nativeDailyEstimates.get(kind)?.key !== key) {
      const result = kind === "candy" ? recommender.currentCandy(save, ctx) : recommender.currentBloc(save, ctx);
      nativeDailyEstimates.set(kind, { key, result });
    }
    return nativeDailyEstimates.get(kind).result;
  }

  function nativeUndergroundTabs() {
    return document.querySelector('#screen-underground.active .ug[data-tab="exp"] .ug-tabs');
  }

  async function toggleNativeUndergroundRecommendation() {
    if (nativeUndergroundRun) {
      const job = teamJobCenter.forTab("under");
      if (job?.status === "running") teamJobCenter.cancel(job.id);
      else nativeUndergroundRun.abort.abort();
      scheduleNativeTeamEstimates();
    } else if (nativeUndergroundTabs()) {
      nativeUndergroundMessage = "";
      await predictRemainingUnderground(false, { autoFill: true });
      scheduleNativeTeamEstimates();
    }
  }

  async function applyNativeUndergroundPlan({ plan, available, unavailable }, drafts, updateProgress, signal) {
    const { slots } = plan;
    const failures = [];
    const unavailableLabels = { theme: "未读到洞窟主题", start: "起始层不可用", team: "没有可用的 100 级三人队",
      friend: "暂无可借用的 100 级好友宝可梦", "friend-team": "无法组成含 1 只好友宝可梦的 100 级三人队" };
    for (const { bay, reason } of unavailable || []) failures.push(`槽位 ${bay + 1}：${unavailableLabels[reason] || "暂无推荐"}`);
    for (const bay of available || []) {
      if (!slots.some(slot => slot.bay === bay) && !unavailable?.some(slot => slot.bay === bay)) {
        failures.push(`槽位 ${bay + 1}：可用队伍不足`);
      }
    }
    for (const [index, slot] of slots.entries()) {
      signal.throwIfAborted();
      const { bay, start, theme } = slot;
      const key = `under:${bay}`;
      const validate = save => {
        signal.throwIfAborted();
        if (!nativeUndergroundTabs()) throw new Error("请在地下通道的探险页重试");
        if (save?.under?.next?.[bay] !== theme || undergroundSlotStart(save, bay) !== start
            || !sameTeamOrder(save?.eventTeams?.[key] ?? [], drafts?.[key] ?? [])) {
          throw new Error("槽位设置或队伍已变化，请重新推荐");
        }
      };
      undergroundPlanStatus = "filling";
      updateProgress({ stage: "fill", completed: index, total: slots.length });
      try {
        const outcome = await applyUndergroundSlot(slot, validate);
        nativeUndergroundRun.filled++;
        if (outcome.warning) failures.push(`槽位 ${bay + 1}：${outcome.warning}`);
      } catch (error) {
        signal.throwIfAborted();
        failures.push(`槽位 ${bay + 1}：${error.message || "填入失败"}`);
      }
    }
    signal.throwIfAborted();
    if (failures.length || !slots.length) throw new Error(failures.join(" · ") || "暂无可填入的队伍");
    nativeUndergroundMessage = `已填入 ${nativeUndergroundRun.filled} 个槽位 · 等待开始`;
  }

  function nativeUndergroundButtonText() {
    if (!nativeUndergroundRun) return nativeUndergroundMessage ? nativeUndergroundMessage + " · 再次推荐" : "一键推荐";
    if (nativeUndergroundRun.abort.signal.aborted) return "正在取消…";
    const { stage, completed, total } = undergroundProgress || {};
    const stages = { friends: "读取好友名单", prepare: "准备模拟器", scout: "初筛队伍", sample: "模拟候选队伍",
      refine: "复算入围队伍", combine: "整理结果", fill: "填入队伍" };
    return (stages[stage] || "启动模拟器") + (total > 0 ? ` ${completed}/${total}` : "…") + " · 点击取消";
  }

  let nativeUndergroundButton;
  function refreshNativeUndergroundRecommendation() {
    const tabs = nativeUndergroundTabs();
    if (!tabs) {
      nativeUndergroundButton?.remove();
      return;
    }
    if (!nativeUndergroundButton) {
      nativeUndergroundButton = document.createElement("button");
      nativeUndergroundButton.type = "button";
      nativeUndergroundButton.className = "btn small pel-under-recommend";
      nativeUndergroundButton.setAttribute("aria-live", "polite");
      nativeUndergroundButton.addEventListener("click", () => void toggleNativeUndergroundRecommendation());
    }
    const button = nativeUndergroundButton;
    const picker = nativeUndergroundRun && activeTeamPicker()?.querySelector(".evt-head:has(.ug-leg)");
    if (picker) {
      if (button.parentElement !== picker) picker.append(button);
    } else if (tabs.nextElementSibling !== button) {
      tabs.after(button);
    }
    const idleSlot = tabs.closest(".ug").querySelector("[data-ug-slot]:not(:disabled)");
    const busy = undergroundRunning || undergroundPlanStatus !== "idle" || teamJobCenter.forTab("under")?.status === "running";
    button.disabled = nativeUndergroundRun ? nativeUndergroundRun.abort.signal.aborted
      : !idleSlot || busy || openingRegisteredMap || fillStatus?.status === "filling";
    const label = !idleSlot && !nativeUndergroundRun ? "暂无空闲槽位" : nativeUndergroundButtonText();
    if (button.textContent !== label) button.textContent = label;
    button.title = nativeUndergroundRun ? label : "一键推荐 · 按当前洞窟与起始层模拟并填入";
    const { completed, total } = undergroundProgress || {};
    const progress = nativeUndergroundRun && total > 0 ? `${100 * completed / total}%` : "0%";
    button.style.setProperty("--pel-under-progress", progress);
  }

  const nativeTeams = self.PokecatchNativeTeamEstimates;
  const paintNativeTeams = nativeTeams.create(document);
  const autoNativeTeams = nativeTeams.createEstimator({
    async request(slot, signal) {
      const client = simulationClientOf();
      if (!client) throw new Error("模拟请求模块未加载，请刷新游戏页后重试");
      const { build, save, order, mode, bay, start, theme, target, tier, team, asOf } = slot;
      const context = { build, mode, asOf, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
      const teams = [{ team, order }];
      const request = mode === "current" ? {
        ...context, save: self.PokecatchUndergroundRequest.snapshot(save), currentTeam: order, bay, start, theme,
      } : {
        ...context, save, seeds: 10, ...(mode === "legend"
          ? { zones: [{ zone: target, tier, teams }] }
          : { regions: [{ region: target, tier, teams }] }),
      };
      const response = await client.request({ request, signal });
      if (!signal.aborted) applyUndergroundResponse(response);
      const result = response.ok && response.result;
      const entry = mode === "current" ? result?.current : result?.results?.[target]?.[0];
      if (entry) return { entry, samples: result.seeds?.length };
      return { error: response.error || (result?.currentUnavailable ? "当前队伍资料不完整或队员组合无效" : "没有收到模拟结果") };
    },
    refresh: () => scheduleNativeTeamEstimates(),
  });

  function rankedNativeSlot(spot, save, team, asOf, build) {
    const { kind, tier, boss } = spot;
    const mode = kind.startsWith("zone:") ? "legend" : "league";
    const id = kind.split(":")[1];
    const target = mode === "legend" ? Number(id) : id;
    const order = team.map(mon => mon.uid);
    const signature = saveSignatureOf();
    const conditions = signature.rankedParts({ ...save, mons: [] }, asOf);
    const rotation = tier === 0 ? localDayKey() : boss;
    const memberKey = signature.evaluation({ team }, save);
    const key = JSON.stringify([build, tier, rotation, conditions, memberKey,
      ...team.filter(mon => mon.lent).map(mon => [save.fl?.day, !!save.fl?.used?.[mon.uid]])]);
    return { id: kind, key, mode, target, tier, build, save, asOf, order, team };
  }

  function refreshNativeTeamEstimates() {
    refreshNativeUndergroundRecommendation();
    let save, legend, league, expeditions;
    const asOf = Date.now();
    const automaticSlots = [];
    function automaticMetrics(kind, slot) {
      automaticSlots.push(slot);
      const report = autoNativeTeams.result(slot);
      if (report?.error) return ["助手模拟", "暂无法预估", report.error];
      return nativeTeams.metrics(kind, report?.entry, report?.samples) ?? ["助手模拟", "预估中…"];
    }
    paintNativeTeams(spot => {
      const { anchor, kind, tier, bay, expedition } = spot;
      save ??= readSave();
      if (!save) return null;
      if (expedition) {
        expeditions ??= self.PokecatchUndergroundProgress.read(save, asOf);
        return nativeTeams.expeditionMetrics(expeditions.find(record => record.bay === bay));
      }
      const order = readNativeFillTeam(kind, save);
      if (bay !== undefined) {
        const settings = nativeUndergroundSettings(save, bay, order);
        if (!settings) return null;
        const estimate = nativeUndergroundEstimate(save, bay, order, settings);
        if (estimate) return nativeTeams.metrics(kind, estimate.entry, estimate.samples);
        const { build, start, theme, memberKey } = settings;
        if (!build) return ["助手模拟", "未识别到游戏版本，请刷新游戏页"];
        if (!theme) return ["助手模拟", "未读到洞窟主题"];
        const key = JSON.stringify([build, start, theme, memberKey, localDayKey(), save.travel?.to, save.adv?.badges]);
        return automaticMetrics(kind, { id: kind, mode: "current", save, bay, build, start, theme, order, key, asOf });
      }
      if (kind === "candy" || kind === "bloc") {
        if (!order.length && !(kind === "candy" && save.candy?.run)) return null;
        return nativeTeams.metrics(kind, nativeDailyEstimate(save, kind, order))
          ?? ["助手预估", "正在核对今日活动和队伍"];
      }
      const isLegend = kind.startsWith("zone:");
      const id = kind.split(":")[1];
      if (!Number.isInteger(tier) || tier < (isLegend ? 0 : 1) || tier > (isLegend ? 7 : 5)) {
        return ["助手模拟", "无法识别挑战阶数"];
      }
      // Use the game's effective roster, including its elite filters. Borrowed
      // members live outside the box and must not become recommendation candidates.
      const borrowed = order.map(uid => self.PokecatchUndergroundRequest.borrowedMember(save, uid)).filter(Boolean);
      const rosterSave = borrowed.length ? { ...save, mons: [...(save.mons || []), ...borrowed] } : save;
      const { team, source, away = [] } = isLegend ? legendModel.currentTeam(rosterSave, Number(id), tier)
        : leagueModel.currentTeam(rosterSave, id);
      const registeredOrder = order.filter(uid => !away.some(({ mon }) => mon.uid === uid));
      if (registeredOrder.length && (!team.length || source === "adventure" || new Set(registeredOrder).size !== registeredOrder.length)) {
        return ["助手模拟", "无法核对队员，请重新选队"];
      }
      if (!team.length) return null;
      const hasRegistration = registeredOrder.length || source === "zone" || source === "league";
      if (!nativeTeams.rosterMatches(anchor, hasRegistration ? team : [])) return ["助手模拟", "正在同步队伍"];
      const build = gameBuild();
      if (!build) return ["助手模拟", "未识别到游戏版本，请刷新游戏页"];
      const snapshot = isLegend ? (legend ??= legendController.updateSave(save)) : (league ??= leagueController.updateSave(save));
      const result = snapshot.resultsByTier[id]?.[tier];
      const teams = snapshot.staleTeamsByTier[id]?.[tier] ? [] : result?.teams ?? [];
      const current = snapshot.staleCurrentByTier[id]?.[tier] ? null : result?.current;
      const effectiveOrder = team.map(mon => mon.uid);
      const entry = [current, ...teams].find(row =>
        sameTeamOrder(effectiveOrder, row?.order ?? row?.team?.map(mon => mon.uid)));
      const lines = nativeTeams.metrics(kind, entry)
        ?? automaticMetrics(kind, rankedNativeSlot(spot, save, team, asOf, build));
      if (source === "adventure") lines[0] += " · 冒险队";
      if (source === "active") lines[0] += " · 挑战中";
      return lines;
    });
    const paused = Boolean(activeTeamPicker() || undergroundPlanStatus === "filling"
      || fillStatus?.status === "filling" || teamJobCenter.snapshot().jobs.some(job => job.status === "running"));
    autoNativeTeams.sync(automaticSlots, paused);
  }

  let nativeTeamFrame;
  function scheduleNativeTeamEstimates(event) {
    if (event && !event.target.closest?.("#tabs, #screen-map, #screen-raid, #screen-underground, #evt-pick")) return;
    if (nativeTeamFrame) return;
    nativeTeamFrame = requestAnimationFrame(() => {
      nativeTeamFrame = null;
      refreshNativeTeamEstimates();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
  document.addEventListener("visibilitychange", () => {
    if (roamBot.running && document.visibilityState === "hidden") {
      roamBot.cleanCycle = false;
      roamBot.phase = "hidden";
      if (screen === "roam") renderRoam(lastSave);
    }
    // 回到前台强制刷新一次，补上隐藏期间的时间与“剩余”显示。
    if (screen && document.visibilityState === "visible") {
      render();
      if (undergroundPanelOpen()) void refreshUndergroundSetup();
    }
  });
  window.addEventListener("focus", () => { if (undergroundPanelOpen()) void refreshUndergroundSetup(); });
  let tasteTable;
  const refreshTasteForecast = self.PokecatchTasteForecast.watch({
    document, readSave, roll: self.PokecatchEggEngine.qs,
    loadTarget: async id => {
      tasteTable ??= self.PokecatchBoxGrowth.decode(await loadGrowthFile());
      if (tasteTable.clientSha === self.PokecatchBattleData.generated.sha256.client) return tasteTable.forms[id]?.taste;
    },
  });
  refreshTasteForecast();
  const pollBagBerries = self.PokecatchBagBerries.watch({
    document, storage: localStorage, berries: self.PokecatchWildData.buffBerries, itemName: huntItemName, readSave,
  });
  nativeTeams.watch(document, scheduleNativeTeamEstimates);
  scheduleNativeTeamEstimates();
  document.addEventListener("click", scheduleNativeTeamEstimates, true);
  document.addEventListener("pointerup", scheduleNativeTeamEstimates, true);
  document.addEventListener("change", scheduleNativeTeamEstimates, true);
  watchHuntDom();
  setInterval(tick, POLL_MS);
  setInterval(huntFastTick, HUNT_REFRESH_MS);
  setInterval(paceTick, HUNT_PACE_MS);
})();
