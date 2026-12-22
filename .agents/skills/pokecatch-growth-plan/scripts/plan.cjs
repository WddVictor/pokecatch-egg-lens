#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "../../../..");
const SAVE_KEY = "gachamon-save-v1";
const { checkSources, summary: sourceSummary } = require("./check-sources.cjs");
const routeSource = require("./route-source.cjs");
const guideRoute = require("./guide-route.cjs");

function loadData() {
  const context = { self: {} };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "data.js"), "utf8"), context);
  return context.self.PokecatchEggData;
}

const DATA = loadData();
const BATTLE = require(path.join(ROOT, "battle-data.js"));
const engine = require(path.join(ROOT, "engine.js"));
const parser = engine.create(DATA);
let route = null;
let routeState = null;

function nameOf(id) {
  const numeric = Number(id);
  return DATA.pokemon[numeric]?.name
    || DATA.forms[numeric]?.name
    || BATTLE.pokemon[numeric]?.name
    || `#${id}`;
}

function asInt(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}

function parseSaveText(text) {
  const save = parser.readSave(text);
  if (!save || typeof save !== "object") throw new Error("存档解析失败");
  return save;
}

function readChromeSave() {
  if (process.platform !== "darwin") {
    throw new Error("自动读取当前存档只支持 macOS Chrome；请用 --save 或 --stdin 传入存档 JSON。");
  }
  const script = `
tell application "Google Chrome"
  repeat with w in windows
    repeat with t in tabs of w
      if URL of t contains "pokecatch-online.app" then
        return execute t javascript "localStorage.getItem('${SAVE_KEY}')"
      end if
    end repeat
  end repeat
  return "NOT_FOUND"
end tell
`;
  let value;
  try {
    value = execFileSync("osascript", ["-e", script], {
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
    }).trim();
  } catch (error) {
    throw new Error(`读取 Chrome 存档失败：${error.message}。请确认 Chrome 正在运行，或用 --save 传入存档 JSON。`);
  }
  if (!value || value === "NOT_FOUND") {
    throw new Error("没有找到 PokeCatch 标签页；请打开 pokecatch-online.app，或用 --save 传入存档 JSON。");
  }
  return value;
}

function collectOwned(save) {
  const entries = [];
  const add = (mon, source) => {
    if (mon && mon.id != null) entries.push({ ...mon, source });
  };

  for (const mon of save.mons || []) add(mon, "PC");
  for (const [index, slot] of (save.under?.slots || []).entries()) {
    for (const mon of slot.mons || []) add(mon, `地下槽 ${index + 1}`);
  }
  for (const entry of save.pension?.mons || []) add(entry.mon || entry, "培育屋");
  add(save.tradeOut?.mon, "交易中");
  add(save.tradeIn?.mon, "交易中");
  for (const entry of save.mktOut || []) add(entry.mon, "交易中");

  const byUid = new Map();
  for (const entry of entries) {
    const key = entry.uid || `${entry.id}:${entry.source}:${byUid.size}`;
    const previous = byUid.get(key);
    const rank = asInt(entry.rank);
    const level = asInt(entry.level);
    const previousRank = asInt(previous?.rank);
    const previousLevel = asInt(previous?.level);
    if (!previous || rank > previousRank || (rank === previousRank && level > previousLevel)) {
      byUid.set(key, {
        ...entry,
        rank,
        level,
        name: nameOf(entry.id),
      });
    }
  }
  return [...byUid.values()];
}

function groupById(owned) {
  const map = new Map();
  for (const mon of owned) {
    if (!map.has(mon.id)) map.set(mon.id, []);
    map.get(mon.id).push(mon);
  }
  for (const list of map.values()) {
    list.sort((a, b) => b.rank - a.rank || b.level - a.level);
  }
  return map;
}

function bestOf(map, id) {
  return map.get(id)?.[0] || null;
}

function tasteMax(mon) {
  const values = Object.values(mon?.taste?.up || {})
    .map(Number)
    .filter(Number.isFinite);
  return values.length ? Math.max(...values) : 0;
}

const TASTE_STAT_NAMES = {
  atk: "物攻",
  def: "物防",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};
const REGION_NAMES = {
  kanto: "关都",
  johto: "城都",
  hoenn: "丰缘",
  sinnoh: "神奥",
  unova: "合众",
  kalos: "卡洛斯",
};
const ROMAN_TIERS = ["", "I", "II", "III", "IV", "V"];
const STAT_BY_FLAVOR = {
  spicy: "atk",
  sour: "def",
  dry: "spa",
  bitter: "spd",
  sweet: "spe",
};

function tasteLiked(mon) {
  const entries = Object.entries(mon?.taste?.up || {})
    .map(([stat, value]) => [stat, Number(value)])
    .filter(([, value]) => Number.isFinite(value) && value > 0)
    .sort((left, right) => right[1] - left[1]);
  return entries[0]?.[0] || null;
}

function dexStatus(save, id) {
  const entry = save.dex?.[String(id)];
  if (entry?.caught) return "曾经拥有";
  if (save.seen?.[String(id)]) return "仅见过";
  return "未获得";
}

function upgradeDone(mon, upgrade) {
  if (!mon) return false;
  if (upgrade.kind === "level") return mon.level >= upgrade.target;
  if (upgrade.kind === "rank") return mon.rank >= upgrade.target;
  if (upgrade.kind === "taste-open") {
    if (!Object.keys(mon.taste?.up || {}).length) return false;
    if (upgrade.liked && !(Number(mon.taste?.up?.[upgrade.liked]) > 0)) return false;
    if (upgrade.disliked && mon.taste?.h !== upgrade.disliked) return false;
    return true;
  }
  if (upgrade.kind === "taste") {
    const stat = STAT_BY_FLAVOR[upgrade.flavor];
    if (stat) {
      return Number(mon.taste?.up?.[stat] || 0) >= upgrade.target
        && mon.taste?.h !== stat;
    }
    return tasteMax(mon) >= upgrade.target;
  }
  return false;
}

function chapterStatus(gates, blocker) {
  const known = gates.filter((gate) => gate.ok !== null);
  const passed = known.filter((gate) => gate.ok).length;
  const unknown = gates.length - known.length;
  let status = "not-started";
  if (blocker) status = "blocked";
  else if (gates.length && gates.every((gate) => gate.ok === true)) status = "done";
  else if (passed > 0 || unknown > 0) status = "partial";
  return { status, passed, known: known.length, unknown, gates, blocker: blocker || null };
}

function buildPlan(save, routeData = route) {
  if (!routeData) {
    throw new Error("路线产物未就绪；请联网运行一次以生成 tmp/growth-route.json。");
  }
  route = routeData;
  const owned = collectOwned(save);
  const byId = groupById(owned);
  const elite = save.elite || {};
  const league = save.eliteLeague || {};
  const items = save.items || {};

  const eliteTier = (id) => asInt(elite[String(id)]?.t);
  const eliteTierTotal = Object.values(elite).reduce((sum, entry) => sum + asInt(entry?.t), 0);
  const leagueRegions = route.eliteLeagueRegions || [];
  const leagueByRegion = Object.fromEntries(
    leagueRegions.map((region) => [region, asInt(league[region]?.t)]),
  );
  const leagueTiers = Object.values(leagueByRegion).reduce((sum, tier) => sum + tier, 0);
  const underBest = asInt(save.under?.best);
  const underSlots = Array.isArray(save.under?.slots) ? save.under.slots.length : 0;
  const towerTop = asInt(save.tower?.top);
  const candyBest = asInt(save.candy?.best);
  const blocBest = asInt(save.bloc?.best);
  const blocLastStep = asInt(save.bloc?.last?.step);
  const genesect = bestOf(byId, 649);
  const whiteKyurem = bestOf(byId, 64602);
  const whiteUnlock = whiteKyurem || (eliteTier(643) >= 1 ? { name: "焰白酋雷姆", level: null, rank: 1 } : null);
  const blackKyurem = bestOf(byId, 64601);
  const originGiratina = bestOf(byId, 48701);
  const giratina = bestOf(byId, 487);
  const palkia = bestOf(byId, 484);
  const escavalier = bestOf(byId, 589);
  const regularLv100 = route.core.regular.filter((id) => asInt(bestOf(byId, id)?.level) >= 100);

  const ch1Upgrades = route.ch1Upgrades.map((upgrade) => {
    const mon = bestOf(byId, upgrade.id);
    return {
      ...upgrade,
      name: nameOf(upgrade.id),
      done: upgradeDone(mon, upgrade),
      have: mon
        ? {
            level: mon.level,
            rank: mon.rank,
            taste: tasteMax(mon),
            liked: tasteLiked(mon),
            disliked: mon.taste?.h || null,
            source: mon.source,
          }
        : null,
    };
  });
  const ch1Done = ch1Upgrades.filter((upgrade) => upgrade.done).length;

  const chapters = [];
  chapters.push({
    n: 1,
    title: route.chapters[0].title,
    ...chapterStatus([
      {
        label: "焰白酋雷姆已解锁",
        ok: !!whiteUnlock,
        detail: whiteKyurem ? `持有 Lv${whiteKyurem.level} R${whiteKyurem.rank}` : whiteUnlock ? "已解锁，未持有" : "未解锁",
      },
      {
        label: "4 常规 Lv100",
        ok: regularLv100.length === route.core.regular.length,
        detail: `${regularLv100.length}/${route.core.regular.length}`,
      },
      {
        label: "第 1 章 11 项养成",
        ok: ch1Done === ch1Upgrades.length,
        detail: `${ch1Done}/${ch1Upgrades.length}`,
      },
      {
        label: "31 场首通",
        ok: null,
        detail: `存档可核对：${eliteTierTotal} 个精英阶 + ${leagueTiers} 个联盟阶（指南细分 31 场）`,
      },
    ]),
    upgrades: ch1Upgrades,
  });

  chapters.push({
    n: 2,
    title: route.chapters[1].title,
    ...chapterStatus([
      { label: "地下 150F", ok: underBest >= 150, detail: `${underBest}F` },
      {
        label: "暗黑酋雷姆",
        ok: !!blackKyurem,
        detail: blackKyurem ? `Lv${blackKyurem.level} R${blackKyurem.rank}` : "未持有",
      },
      {
        label: "起源骑拉帝纳",
        ok: !!originGiratina || (!!giratina && asInt(items["griseous-orb"]) > 0),
        detail: originGiratina
          ? "已持有"
          : giratina && asInt(items["griseous-orb"]) > 0
            ? "有骑拉帝纳 + 白金玉，可切换"
            : "未满足",
      },
      { label: "35 场首通", ok: null, detail: "存档只记精英阶/联盟阶，需按指南清单核对" },
    ]),
  });

  const fireUnlocked = eliteTier(route.cartridges.fire.id) >= route.cartridges.fire.tier;
  chapters.push({
    n: 3,
    title: route.chapters[2].title,
    ...chapterStatus(
      [
        { label: "第 4 地下槽", ok: underSlots >= 4, detail: `${underSlots} 槽` },
        { label: "地下 200F", ok: underBest >= 200, detail: `${underBest}F` },
        { label: "对战塔 80F", ok: towerTop >= 80, detail: `${towerTop}F` },
        {
          label: "火焰卡带",
          ok: fireUnlocked,
          detail: fireUnlocked
            ? "已解锁"
            : genesect
              ? `盖诺赛克特精英 ${route.cartridges.fire.tier} 未打`
              : "缺盖诺赛克特",
        },
      ],
      genesect ? null : "盖诺赛克特",
    ),
  });

  const waterUnlocked = eliteTier(route.cartridges.water.id) >= route.cartridges.water.tier;
  chapters.push({
    n: 4,
    title: route.chapters[3].title,
    ...chapterStatus([
      {
        label: "焰白酋雷姆 R5",
        ok: asInt(whiteKyurem?.rank) >= 5,
        detail: whiteKyurem ? `Lv${whiteKyurem.level} R${whiteKyurem.rank}` : "未持有",
      },
      {
        label: "水流卡带",
        ok: waterUnlocked,
        detail: waterUnlocked
          ? "已解锁"
          : genesect
            ? `盖诺赛克特精英 ${route.cartridges.water.tier} 未打`
            : "缺盖诺赛克特",
      },
    ]),
  });

  const whiteTaste = tasteMax(whiteKyurem);
  chapters.push({
    n: 5,
    title: route.chapters[4].title,
    ...chapterStatus([
      {
        label: `${route.bloc.count}/${route.bloc.total} 只方块 ${route.bloc.stage} 阶`,
        ok: null,
        detail: `存档 best=${blocBest}, last.step=${blocLastStep}；需游戏内逐只核对`,
      },
      {
        label: "焰白酋雷姆满味",
        ok: whiteTaste >= 20,
        detail: whiteTaste ? `+${whiteTaste.toFixed(1)}%` : "未开口味",
      },
    ]),
  });

  chapters.push({
    n: 6,
    title: route.chapters[5].title,
    ...chapterStatus([
      {
        label: "帕路奇亚 R5",
        ok: asInt(palkia?.rank) >= 5,
        detail: palkia ? `Lv${palkia.level} R${palkia.rank}` : "未持有",
      },
      {
        label: "精英联盟 25/25",
        ok: leagueTiers >= route.eliteLeagueTotal,
        detail: `${leagueTiers}/${route.eliteLeagueTotal}`,
      },
    ]),
  });

  const lightningUnlocked = eliteTier(route.cartridges.lightning.id) >= route.cartridges.lightning.tier;
  chapters.push({
    n: 7,
    title: route.chapters[6].title,
    ...chapterStatus([
      {
        label: "闪电卡带",
        ok: lightningUnlocked,
        detail: lightningUnlocked
          ? "已解锁"
          : genesect
            ? `盖诺赛克特精英 ${route.cartridges.lightning.tier} 未打`
            : "缺盖诺赛克特",
      },
      {
        label: "骑士蜗牛 R5",
        ok: asInt(escavalier?.rank) >= 5,
        detail: escavalier ? `Lv${escavalier.level} R${escavalier.rank}` : "未持有",
      },
    ]),
  });

  const present = [];
  const missing = [];
  for (const [key, label] of [
    ["regular", "常规"],
    ["legends", "传说/幻兽"],
    ["bench", "对战塔板凳"],
  ]) {
    for (const id of route.core[key]) {
      const mon = bestOf(byId, id);
      const entry = {
        id,
        name: nameOf(id),
        group: label,
        level: mon?.level ?? null,
        rank: mon?.rank ?? null,
        source: mon?.source ?? null,
      };
      if (mon) present.push(entry);
      else missing.push({ ...entry, dex: dexStatus(save, id) });
    }
  }

  const ranked = owned
    .filter((mon) => mon.rank > 0)
    .sort((a, b) => b.rank - a.rank || b.level - a.level);
  const rankEntry = (mon) => ({
    id: mon.id,
    name: mon.name,
    level: mon.level,
    rank: mon.rank,
    shiny: !!mon.shiny,
    source: mon.source,
    uid: mon.uid,
  });
  const r5 = ranked.filter((mon) => mon.rank >= 5).map(rankEntry);
  const r4 = ranked.filter((mon) => mon.rank === 4).map(rankEntry);
  const r3 = ranked.filter((mon) => mon.rank === 3).map(rankEntry);
  const r2 = ranked.filter((mon) => mon.rank === 2).map(rankEntry);
  const r1 = ranked.filter((mon) => mon.rank === 1).map(rankEntry);

  const nextSteps = [];
  if (!genesect) {
    nextSteps.push({
      priority: 1,
      title: "拿盖诺赛克特（#649）",
      detail: "它卡第 3/4/7 章的火焰、水流、闪电卡带。",
    });
  } else if (eliteTier(649) < 3) {
    nextSteps.push({
      priority: 1,
      title: "打盖诺赛克特精英 I–III",
      detail: `当前 ${eliteTier(649)}/3；对应火焰、水流、闪电卡带。`,
    });
  }
  if (leagueTiers < route.eliteLeagueTotal) {
    const firstTierMissing = leagueRegions.filter((region) => (leagueByRegion[region] || 0) < 1);
    if (firstTierMissing.length) {
      nextSteps.push({
        priority: 2,
        title: "开打精英联盟 I 阶",
        detail: `当前 ${leagueTiers}/${route.eliteLeagueTotal}；先打 ${firstTierMissing.length} 个未通 I 阶的地区，5 场首通 = 5 宝石 + 相框。`,
      });
    } else {
      const nextTargets = leagueRegions
        .map((region) => ({ region, next: (leagueByRegion[region] || 0) + 1 }))
        .filter((item) => item.next > 1 && item.next < ROMAN_TIERS.length)
        .sort((left, right) => left.next - right.next);
      nextSteps.push({
        priority: 2,
        title: "继续推进精英联盟",
        detail: nextTargets.length
          ? `当前 ${leagueTiers}/${route.eliteLeagueTotal}；I 阶已全通，下一阶：${nextTargets.map((item) => `${REGION_NAMES[item.region] || item.region} ${ROMAN_TIERS[item.next]}`).join("、")}。`
          : `当前 ${leagueTiers}/${route.eliteLeagueTotal}；I 阶已全通。`,
      });
    }
  }

  const keyCarryIds = new Set(route.keyCarries.map((carry) => carry.id));
  const leveling = owned
    .filter((mon) => mon.level < 100 && (mon.rank >= 4 || keyCarryIds.has(mon.id)))
    .sort((a, b) => b.rank - a.rank || b.level - a.level);
  const seenSpecies = new Set();
  for (const mon of leveling) {
    if (seenSpecies.has(mon.id)) continue;
    seenSpecies.add(mon.id);
    nextSteps.push({
      priority: 3,
      title: `把 ${mon.name} 练到 Lv100`,
      detail: `当前 R${mon.rank} Lv${mon.level}（${mon.source}）。`,
    });
  }

  if (underBest < 200) {
    nextSteps.push({
      priority: 4,
      title: "推地下 200F",
      detail: `当前 ${underBest}F；第 3 章剩余环境门槛。`,
    });
  }
  if (chapters[4].status !== "done") {
    nextSteps.push({
      priority: 5,
      title: "方块首领核对 5 阶 12/16",
      detail: `存档 best=${blocBest}, last.step=${blocLastStep}；需游戏内逐只核对。`,
    });
  }
  if (eliteTierTotal + leagueTiers < 31) {
    nextSteps.push({
      priority: 6,
      title: "补精英首通",
      detail: `当前 ${eliteTierTotal} 个精英阶 + ${leagueTiers} 个联盟阶；用指南“查看首通明细”筛较高胜率。`,
    });
  }
  if (missing.length) {
    nextSteps.push({
      priority: 7,
      title: "补核心 54",
      detail: `缺 ${missing.length} 只：${missing.map((entry) => entry.name).join("、")}。`,
    });
  }
  nextSteps.sort((a, b) => a.priority - b.priority);

  return {
    trainer: save.trainer || {},
    updatedAt: save.updatedAt || null,
    box: {
      owned: owned.length,
      species: new Set(owned.map((mon) => mon.id)).size,
      level100: owned.filter((mon) => mon.level >= 100).length,
      shiny: owned.filter((mon) => mon.shiny).length,
    },
    core: {
      total: present.length + missing.length,
      presentCount: present.length,
      present,
      missing,
    },
    ranks: { r5, r4, r3, r2, r1 },
    milestones: {
      eliteTierTotal,
      leagueTiers,
      eliteLeagueTotal: route.eliteLeagueTotal,
      underBest,
      underSlots,
      towerTop,
      candyBest,
      blocBest,
      blocLastStep,
      eventShard: asInt(items["event-shard"]),
      rareCandy: asInt(items["rare-candy"]),
      expCandyXl: asInt(items["exp-candy-xl"]),
      expCandyBig: asInt(items["exp-candy-big"]),
      griseousOrb: asInt(items["griseous-orb"]),
      dnaSplicers: asInt(items["dna-splicers"]),
    },
    chapters,
    nextSteps,
    route: routeState,
  };
}

function formatTime(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "未知";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(number));
}

const STATUS_LABEL = {
  done: "完成",
  partial: "部分完成",
  blocked: "卡住",
  "not-started": "未开始",
};

function guideLink() {
  return `${route.source}#${encodeURIComponent("养成路线")}`;
}

function stageInfo(plan) {
  const current = plan.chapters.find((chapter) => chapter.status !== "done") || plan.chapters.at(-1);
  const blocker = plan.chapters.find((chapter) => chapter.status === "blocked") || null;
  return { current, blocker };
}

function freshnessText(plan) {
  const sources = plan.sources;
  if (!sources) return "数据：未在线核对（--no-check）";
  if (!sources.ok) return `数据：无法在线核对（${sources.errors.join("；")}）`;
  const clientState = sources.client.changed === null
    ? "首次记录"
    : sources.client.changed
      ? "有更新"
      : "与上次一致";
  const guideState = sources.guide.changed === null
    ? "首次记录"
    : sources.guide.changed
      ? "有更新"
      : "与上次一致";
  const scorerState = sources.scorer?.changed === null
    ? "首次记录"
    : sources.scorer?.changed
      ? "有更新"
      : "与上次一致";
  const parts = [
    `客户端 v${sources.client.live.version || "?"} / SHA ${sources.client.live.appSha256.slice(0, 12)}（${clientState}）`,
    `攻略 SHA ${sources.guide.live.growthRouteDataSha256.slice(0, 12)}（${guideState}）`,
    sources.scorer?.live
      ? `评分站 SHA ${sources.scorer.live.tastePairsSha256.slice(0, 12)}（${scorerState}）`
      : "评分站 无法核对",
    `路线 SHA ${sources.reference ? sources.reference.sha256.slice(0, 12) : "?"}`,
  ];
  return `数据：${parts.join("；")}`;
}

function routeText(state) {
  if (!state) return "未核对最新攻略（--no-check）";
  const file = state.path ? path.relative(ROOT, state.path) : "?";
  if (state.latest == null) {
    return `使用已生成产物（${file}，未核对最新）`;
  }
  return state.regenerated
    ? `已按最新攻略与评分站重新生成（${file}）`
    : `最新（${file}）`;
}

function renderBrief(plan) {
  const { current, blocker } = stageInfo(plan);
  const lines = [];
  lines.push("# PokeCatch 养成报告");
  lines.push("");
  lines.push(`- **阶段**：第 ${current.n} 章（${STATUS_LABEL[current.status]}）`);
  if (blocker && blocker.n !== current.n) {
    const labels = blocker.gates
      .filter((gate) => gate.ok === false)
      .map((gate) => `${gate.label}${gate.detail ? `：${gate.detail}` : ""}`);
    lines.push(`- **卡点**：第 ${blocker.n} 章（${labels.join(" / ") || "关键门槛"}）`);
  }
  lines.push(`- **数据**：${freshnessText(plan).replace(/^数据：/, "")}`);
  lines.push(`- **路线**：${routeText(plan.route)}`);
  lines.push(`- **Box**：${plan.core.presentCount}/${plan.core.total} 核心；R5：${plan.ranks.r5.map((entry) => entry.name).join("、") || "暂无"}`);
  lines.push("");
  lines.push("**下一步**");
  for (const step of plan.nextSteps.slice(0, 5)) {
    lines.push(`- ${step.title}：${step.detail}`);
  }
  lines.push("");
  lines.push(`**攻略**：[养成路线 · 第 ${current.n} 章](${guideLink()})（页面内选择第 ${current.n} 章标签）`);
  if (
    plan.sources
    && (plan.sources.client.changed || plan.sources.guide.changed || plan.sources.scorer?.changed)
  ) {
    lines.push("");
    lines.push("> 客户端、攻略或评分站有更新；先复核 `references/growth-route.json`（或 `tmp/growth-route.json` 缓存）的章节目标与口味推荐。");
  } else if (plan.sources?.status === "first-run") {
    lines.push("");
    lines.push("> 已生成指纹缓存 `tmp/sources.json`；下次运行会对比是否有更新。");
  }
  return lines.join("\n");
}

function renderMarkdown(plan) {
  const lines = [];
  lines.push("# PokeCatch 养成计划");
  lines.push("");
  lines.push(`存档：${plan.trainer.name || "?"}${plan.trainer.tag ? ` #${plan.trainer.tag}` : ""} · ${formatTime(plan.updatedAt)}`);
  lines.push(`Box：${plan.box.owned} 个体 / ${plan.box.species} 种 / ${plan.box.level100} 只 Lv100 / ${plan.box.shiny} 只闪光`);
  lines.push(freshnessText(plan));
  lines.push(`路线：${routeText(plan.route)}`);
  lines.push("");
  lines.push("## 路线数据");
  if (!plan.route) {
    lines.push("- 未核对最新攻略（--no-check）");
  } else {
    lines.push(`- 状态：${routeText(plan.route)}`);
    if (plan.route.tasteSource) {
      lines.push(`- 口味来源：${plan.route.tasteSource}`);
    }
    if (plan.route.guideFingerprint) {
      lines.push(`- 路线指纹：\`${plan.route.guideFingerprint}\``);
    }
    if (plan.route.guideGeneratedAt) {
      lines.push(`- 攻略生成时间：${plan.route.guideGeneratedAt}`);
    }
    if (plan.route.warning) lines.push(`- 警告：${plan.route.warning}`);
  }
  lines.push("");
  lines.push("## 数据新鲜度");
  if (!plan.sources) {
    lines.push("- 未在线核对（--no-check）");
  } else if (!plan.sources.ok) {
    lines.push(`- 无法完整核对：${plan.sources.errors.join("；")}`);
  } else {
    const clientState = plan.sources.client.changed === null
      ? "首次记录"
      : plan.sources.client.changed
        ? "有更新"
        : "与上次一致";
    const guideState = plan.sources.guide.changed === null
      ? "首次记录"
      : plan.sources.guide.changed
        ? "有更新"
        : "与上次一致";
    const scorerState = plan.sources.scorer?.changed === null
      ? "首次记录"
      : plan.sources.scorer?.changed
        ? "有更新"
        : "与上次一致";
    lines.push(`- 客户端：SHA \`${plan.sources.client.live.appSha256}\` / ${clientState}`);
    lines.push(`- 攻略：SHA \`${plan.sources.guide.live.growthRouteDataSha256}\` / ${guideState}`);
    lines.push(
      plan.sources.scorer?.live
        ? `- 评分站：SHA \`${plan.sources.scorer.live.tastePairsSha256}\` / ${scorerState}`
        : "- 评分站：无法核对",
    );
    lines.push(
      plan.sources.reference
        ? `- 路线产物：SHA \`${plan.sources.reference.sha256}\` / checked ${plan.sources.reference.checked || "?"}`
        : "- 路线产物：未找到 `tmp/growth-route.json`。",
    );
    lines.push(`- 缓存：\`${plan.sources.cachePath}\`${plan.sources.usedCache ? "（使用缓存）" : "（已刷新）"}`);
    if (plan.sources.cacheError) lines.push(`- 缓存写入失败：${plan.sources.cacheError}`);
  }
  lines.push("");
  lines.push("## 核心 54");
  lines.push(`已拥有 **${plan.core.presentCount}/${plan.core.total}**。`);
  if (plan.core.missing.length) {
    lines.push("");
    lines.push(`缺 ${plan.core.missing.length} 只：`);
    for (const entry of plan.core.missing) {
      lines.push(`- ${entry.name}（#${entry.id}，${entry.group}，${entry.dex}）`);
    }
  }
  lines.push("");
  lines.push("## R 阶（按个体）");
  const ranks = [
    ...plan.ranks.r5.map((entry) => ({ ...entry, label: "V" })),
    ...plan.ranks.r4.map((entry) => ({ ...entry, label: "IV" })),
    ...plan.ranks.r3.map((entry) => ({ ...entry, label: "III" })),
    ...plan.ranks.r2.map((entry) => ({ ...entry, label: "II" })),
  ];
  if (ranks.length) {
    lines.push("| 宝可梦 | Lv | 等阶 | 位置 |");
    lines.push("|---|---:|---|---|");
    for (const entry of ranks) {
      lines.push(`| ${entry.name} | ${entry.level} | ${entry.label} | ${entry.source} |`);
    }
  } else {
    lines.push("当前 box 没有 R2+ 个体。");
  }
  lines.push("");
  lines.push("> 游戏 UI 显示 V = rank 5；攻略站写 R5。名字来自 `data.js`，不凭记忆。");
  lines.push("");
  lines.push("## 七章状态");
  lines.push("| 章 | 目标 | 状态 | 关键缺口 |");
  lines.push("|---|---|---|---|");
  for (const chapter of plan.chapters) {
    const gaps = chapter.gates
      .filter((gate) => gate.ok === false)
      .map((gate) => `${gate.label}（${gate.detail}）`)
      .join("；");
    const pending = chapter.gates
      .filter((gate) => gate.ok === null)
      .map((gate) => gate.label);
    const gapText = [gaps, pending.length ? `待核对：${pending.join("、")}` : ""]
      .filter(Boolean)
      .join("；");
    lines.push(`| ${chapter.n} | ${chapter.title} | ${STATUS_LABEL[chapter.status]} | ${gapText || "—"} |`);
  }
  const ch1 = plan.chapters[0];
  if (ch1?.upgrades) {
    lines.push("");
    lines.push("### 第 1 章 11 项养成");
    for (const upgrade of ch1.upgrades) {
      const have = upgrade.have
        ? `当前 Lv${upgrade.have.level} R${upgrade.have.rank}${
            upgrade.have.taste
              ? ` · 口味 +${upgrade.have.taste.toFixed(1)}%${
                  upgrade.have.liked
                    ? `（${TASTE_STAT_NAMES[upgrade.have.liked] || upgrade.have.liked}${
                        upgrade.have.disliked
                          ? `；讨厌${
                              TASTE_STAT_NAMES[upgrade.have.disliked] || upgrade.have.disliked
                            }`
                          : ""
                      }）`
                    : ""
                }`
              : ""
          }`
        : "未持有";
      lines.push(`- ${upgrade.done ? "✓" : "✗"} ${upgrade.label}（${have}）`);
    }
  }
  lines.push("");
  lines.push("## 下一步");
  for (const [index, step] of plan.nextSteps.entries()) {
    lines.push(`${index + 1}. **${step.title}**：${step.detail}`);
  }
  lines.push("");
  lines.push("> 只读：脚本不写入游戏存档，也不把存档快照放进仓库。");
  return lines.join("\n");
}

function usage() {
  return [
    "用法：",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --save /tmp/save.json",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --stdin",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --check",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --check --refresh",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --no-check",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --full",
    "  node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --json",
  ].join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(usage());
    return;
  }
  const resolved = args.includes("--no-check")
    ? await routeSource.ensureRoute()
    : await guideRoute.ensureLatestRoute();
  if (!resolved.route) throw new Error(resolved.error);
  route = resolved.route;
  routeState = guideRoute.routeStatus(resolved);
  if (args.includes("--check")) {
    const sources = await checkSources({ refresh: args.includes("--refresh") });
    if (args.includes("--json")) {
      console.log(JSON.stringify({ ...sources, route: routeState }, null, 2));
    } else {
      console.log(sourceSummary(sources));
      console.log(`路线：${routeText(routeState)}`);
    }
    return;
  }
  const saveIndex = args.indexOf("--save");
  let text;
  if (saveIndex >= 0) {
    const file = args[saveIndex + 1];
    if (!file) throw new Error("--save 需要文件路径");
    text = fs.readFileSync(file, "utf8");
  } else if (args.includes("--stdin")) {
    text = fs.readFileSync(0, "utf8");
  } else {
    text = readChromeSave();
  }
  const plan = buildPlan(parseSaveText(text));
  if (!args.includes("--no-check")) {
    try {
      plan.sources = await checkSources({ refresh: args.includes("--refresh") });
    } catch (error) {
      plan.sources = {
        ok: false,
        latest: false,
        client: null,
        guide: null,
        errors: [error.message],
      };
    }
  } else {
    plan.sources = null;
  }
  if (args.includes("--json")) console.log(JSON.stringify(plan, null, 2));
  else if (args.includes("--full")) console.log(renderMarkdown(plan));
  else console.log(renderBrief(plan));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {
  nameOf,
  parseSaveText,
  readChromeSave,
  collectOwned,
  buildPlan,
  renderMarkdown,
  renderBrief,
};
