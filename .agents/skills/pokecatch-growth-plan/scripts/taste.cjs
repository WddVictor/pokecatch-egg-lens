#!/usr/bin/env node
const fs = require("node:fs");
const {
  collectOwned,
  nameOf,
  parseSaveText,
  readChromeSave,
} = require("./plan.cjs");
const routeSource = require("./route-source.cjs");
const guideRoute = require("./guide-route.cjs");
const taste = require("./taste-model.cjs");
const { SCORER_PAGE } = require("./taste-source.cjs");

function usage() {
  return [
    "用法：",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --id 382",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --uid mx8uh158unto2l",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --want 特攻,物攻",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --id 382 --want spa,atk --json",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --save /tmp/save.json",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --stdin",
    "  node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --no-check",
  ].join("\n");
}

function parseArgs(argv) {
  const values = ["save", "id", "name", "uid", "want", "max-draws"];
  const flags = ["json", "no-check", "stdin", "help"];
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h") {
      args.help = true;
      continue;
    }
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      if (values.includes(key)) {
        const value = argv[index + 1];
        if (value == null || value.startsWith("--")) {
          throw new Error(`--${key} 需要一个值`);
        }
        args[key] = value;
        index += 1;
        continue;
      }
      if (flags.includes(key)) {
        args[key] = true;
        continue;
      }
    }
    throw new Error(`未知参数 ${arg}`);
  }
  return args;
}

function readSaveText(args) {
  if (args.save) return fs.readFileSync(args.save, "utf8");
  if (args.stdin) return fs.readFileSync(0, "utf8");
  return readChromeSave();
}

function recommendedPair(route, id) {
  const pair = route?.tastePairs?.[String(id)];
  if (Array.isArray(pair) && pair.length === 2) {
    return { liked: pair[0], disliked: pair[1] };
  }
  const upgrade = route?.ch1Upgrades?.find(
    (entry) => entry.id === Number(id) && entry.kind === "taste-open" && entry.liked,
  );
  if (upgrade?.liked && upgrade.disliked) {
    return { liked: upgrade.liked, disliked: upgrade.disliked };
  }
  return null;
}

function drawText(draw) {
  return `第 ${draw.ordinal} 个彩虹（td=${draw.td}）→ `
    + `喜欢${taste.STAT_NAMES[draw.liked]} / 讨厌${taste.STAT_NAMES[draw.disliked]}`;
}

function targetLabel(pair) {
  return taste.pairLabel(pair);
}

function planRows(save, mon, target, maxDraws) {
  const plan = taste.planTaste({
    trainer: save.trainer,
    mon,
    target,
    maxDraws,
  });
  return {
    target,
    targetLabel: targetLabel(target),
    firstPerfect: plan.firstPerfect ? drawText(plan.firstPerfect) : null,
    firstOnlyDisliked: plan.firstOnlyDisliked ? drawText(plan.firstOnlyDisliked) : null,
    firstOnlyLiked: plan.firstOnlyLiked ? drawText(plan.firstOnlyLiked) : null,
    practical: plan.practical?.reached
      ? {
          ...plan.practical,
          likedLabel: taste.STAT_NAMES[plan.practical.liked],
          dislikedLabel: taste.STAT_NAMES[plan.practical.disliked],
          feedFlavor: taste.FLAVORS[target.liked],
          feedFlavorLabel: taste.FLAVOR_NAMES[taste.FLAVORS[target.liked]],
          final: taste.tasteLabel(plan.practical.finalTaste),
        }
      : plan.practical,
    nextDraws: plan.nextDraws.slice(0, 3).map((draw) => ({
      ordinal: draw.ordinal,
      td: draw.td,
      liked: draw.liked,
      disliked: draw.disliked,
      likedLabel: taste.STAT_NAMES[draw.liked],
      dislikedLabel: taste.STAT_NAMES[draw.disliked],
    })),
  };
}

function renderMon(save, route, mon, args) {
  const custom = args.want ? taste.parsePair(args.want) : null;
  const recommended = recommendedPair(route, mon.id);
  const targets = [];
  if (custom) targets.push({ label: "你的目标", pair: custom });
  if (recommended && (!custom || recommended.liked !== custom.liked || recommended.disliked !== custom.disliked)) {
    targets.push({ label: "评分站推荐", pair: recommended });
  }
  if (!targets.length) {
    throw new Error(`评分站没有 ${nameOf(mon.id)} 的口味推荐；请用 --want 指定`);
  }
  const maxDraws = Math.max(1, Math.min(5000, Number(args["max-draws"]) || 500));
  const td = Math.max(0, Math.floor(Number(mon.td) || 0));
  const lines = [];
  lines.push(
    `${nameOf(mon.id)} ${mon.uid} Lv${mon.level} R${mon.rank || 0}（${mon.source}）`,
  );
  lines.push(
    `当前：${taste.tasteLabel(mon.taste)}${mon.taste ? `（已开口味 ${td} 次）` : ""}`,
  );
  const results = [];
  for (const target of targets) {
    const row = planRows(save, mon, target.pair, maxDraws);
    results.push({
      label: target.label,
      target: target.pair,
      ...row,
    });
    lines.push(`${target.label}：${targetLabel(target.pair)}`);
    lines.push(
      `  完美抽签：${row.firstPerfect || `前 ${maxDraws} 抽内未出现`}`,
    );
    if (row.firstOnlyDisliked) {
      lines.push(`  只中−：${row.firstOnlyDisliked}`);
      if (row.practical?.reached) {
        lines.push(
          `    之后喂${taste.FLAVOR_NAMES[row.practical.feedFlavor]}方块 `
          + `${row.practical.feedCount} 个 → ${row.practical.final}`,
        );
      } else if (row.practical?.blocked) {
        lines.push(`    之后无法通过喂${taste.STAT_NAMES[target.liked]}方块补正`);
      }
    } else {
      lines.push(`  只中−：前 ${maxDraws} 抽内未出现`);
    }
    lines.push(`  只中+：${row.firstOnlyLiked || `前 ${maxDraws} 抽内未出现`}`);
    lines.push(
      `  下一抽：${row.nextDraws.map((draw) => `第${draw.ordinal}个 td=${draw.td} `
        + `→ 喜欢${taste.STAT_NAMES[draw.liked]} / 讨厌${taste.STAT_NAMES[draw.disliked]}`).join("；")}`,
    );
  }
  return {
    lines,
    result: {
      id: mon.id,
      name: nameOf(mon.id),
      uid: mon.uid,
      level: mon.level,
      rank: mon.rank || 0,
      source: mon.source,
      td,
      tasteSource: route.tasteSource || SCORER_PAGE,
      current: mon.taste || null,
      currentLabel: mon.taste ? taste.tasteLabel(mon.taste) : "未开口味",
      targets: results,
    },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return;
  }
  if (!args.uid && !args.id && !args.name) {
    throw new Error(`请用 --name、--id 或 --uid 指定宝可梦\n${usage()}`);
  }
  const resolved = args["no-check"]
    ? await routeSource.ensureRoute()
    : await guideRoute.ensureLatestRoute();
  if (!resolved.route) throw new Error(resolved.error || "路线产物未就绪");
  const route = resolved.route;
  const save = parseSaveText(readSaveText(args));
  const seen = new Set();
  const owned = collectOwned(save).filter((mon) => {
    if (!mon?.uid || seen.has(mon.uid)) return false;
    seen.add(mon.uid);
    return true;
  });
  const matches = owned.filter((mon) => {
    if (args.uid) return mon.uid === args.uid;
    if (args.id) return String(mon.id) === String(args.id);
    const name = nameOf(mon.id);
    return name === args.name || name.includes(args.name);
  });
  if (!matches.length) {
    throw new Error(`存档里没有找到符合条件的宝可梦：${args.uid || args.id || args.name}`);
  }
  matches.sort((left, right) => (right.rank || 0) - (left.rank || 0)
    || (right.level || 0) - (left.level || 0)
    || left.uid.localeCompare(right.uid));
  const output = matches.map((mon) => renderMon(save, route, mon, args));
  if (args.json) {
    console.log(JSON.stringify({
      route: {
        path: resolved.path,
        latest: resolved.latest ?? null,
        regenerated: resolved.regenerated ?? null,
        tasteSource: route.tasteSource || SCORER_PAGE,
      },
      results: output.map((entry) => entry.result),
    }, null, 2));
    return;
  }
  console.log(output.map((entry) => entry.lines.join("\n")).join("\n\n"));
  console.log("");
  console.log(`> 口味推荐来源：${route.tasteSource || SCORER_PAGE}`);
  console.log("> 抽签按账号 + 个体 UID + 已开口味次数固定；刷新不改结果。"
    + "彩色方块只改喜欢项，彩虹方块才会重抽喜欢和讨厌。");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = {
  guidePair: recommendedPair,
  recommendedPair,
  planRows,
  renderMon,
};
