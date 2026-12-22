// Each modification is compared to the same seed on the untouched Box.
const FIRST = 10;
const BASE = 100;
const SHORTLIST = 3;
const PAIRED = 10;
const TIER_KEYS = new Set(["common", "uncommon", "rare", "legendary", "unique", "mega"]);

export function candidates(mons, { cap, min, maxRank, score, group = m => m.id, eligible = () => true }) {
  // Match the game's current roster when estimating displacement. Investment
  // targets are chosen separately, so a newly ranked Lv.5 copy can win.
  const groups = new Map();
  for (const [index, mon] of mons.entries()) {
    const key = group(mon);
    if (!groups.has(key)) groups.set(key, { highest: 0, entries: [] });
    const row = groups.get(key);
    const strength = score(mon);
    if (!row.leader || strength > row.leader.strength) row.leader = { index, strength, level: mon.level };
    row.highest = Math.max(row.highest, mon.rank || 0);
    row.entries.push({ mon, index });
  }
  const level = [],
    rank = [];
  for (const { leader, highest, entries } of groups.values()) {
    const before = leader.level < min ? 0 : leader.strength;
    const targets = entries.filter(({ mon }) => (mon.rank || 0) === highest && eligible(mon));
    const pick = (list, promote) => {
      let best;
      for (const { mon, index } of targets) {
        if (promote ? mon.under || highest >= maxRank : mon.level >= cap) continue;
        const full = { ...mon, level: cap };
        const after = score(promote ? { ...full, rank: highest + 1 } : full);
        if (after < leader.strength || (after === leader.strength && index > leader.index)) continue;
        const gain = after - (promote ? Math.max(before, score(full)) : before);
        if (!best || gain > best.gain || (gain === best.gain && mon.level > best.level)) {
          best = { src: mon.src, id: mon.id, level: mon.level, rank: highest, shiny: !!mon.shiny, gain };
        }
      }
      if (best) list.push(best);
    };
    pick(level, false);
    pick(rank, true);
  }
  const top = list => list.sort((a, b) => b.rank - a.rank || b.gain - a.gain).slice(0, SHORTLIST);
  return { level: top(level), rank: top(rank), counts: { level: level.length, rank: rank.length } };
}

// A rank-up only earns the difference over the *same* individual trained
// to the cap. Reuse its training trials whenever both shortlists include it.
function referenceKey(plan, index) {
  const mon = plan.rank[index];
  if (mon.level >= (plan.cap ?? 100)) return "base";
  const trained = plan.level.findIndex(row => row.src === mon.src);
  return trained < 0 ? "trained" + index : "level" + trained;
}

export function schedule(plan) {
  const tasks = [];
  const base = seed => tasks.push({ key: "base", seed });
  const pair = seed => {
    for (const kind of ["level", "rank"]) {
      plan[kind].forEach((mon, i) => {
        if (kind === "rank") {
          const key = referenceKey(plan, i);
          if (key.startsWith("trained")) tasks.push({ key, seed, kind: "level", mon });
        }
        tasks.push({ key: kind + i, seed, kind, mon });
      });
    }
  };
  for (let i = 1; i <= FIRST; i++) base(i);
  for (let i = 1; i <= 5; i++) pair(i);
  for (let i = FIRST + 1; i <= BASE; i++) base(i);
  for (let i = 6; i <= PAIRED; i++) pair(i);
  return tasks;
}

export function summarize(plan, trials, boxIndices) {
  const baseline = new Map(trials.filter(t => t.key === "base").map(t => [t.seed, t.floor]));
  const floors = [...baseline.values()].sort((a, b) => a - b);
  const n = floors.length;
  if (!n) return null;
  const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
  const distribution = {};
  for (const floor of floors) distribution[floor] = (distribution[floor] || 0) + 1;
  const ranking = kind =>
    plan[kind]
      .map(({ id, level, rank, shiny, src }, i) => {
        const key = kind === "rank" ? referenceKey(plan, i) : "base";
        const reference =
          key === "base" ? baseline : new Map(trials.filter(t => t.key === key).map(t => [t.seed, t.floor]));
        const paired = trials.filter(t => t.key === kind + i && reference.has(t.seed));
        const diffs = paired.map(t => t.floor - reference.get(t.seed));
        return {
          id,
          boxIndex: boxIndices?.get(src),
          level,
          rank,
          shiny,
          n: diffs.length,
          delta: diffs.length ? mean(diffs) : null,
          improved: diffs.filter(d => d > 0).length,
        };
      })
      .sort((a, b) => (b.delta ?? -Infinity) - (a.delta ?? -Infinity));
  return {
    week: plan.week,
    counts: plan.counts,
    n,
    average: mean(floors),
    median: (floors[Math.floor((n - 1) / 2)] + floors[Math.floor(n / 2)]) / 2,
    max: floors[n - 1],
    p90: floors[Math.ceil(n * 0.9) - 1],
    distribution,
    level: ranking("level"),
    rank: ranking("rank"),
  };
}

function start({ Game, Adventure, Tower }) {
  if (Game.S.adv) Game.S.adv.tower = null;
  Game.S.tower ??= {};
  Game.S.tower.run = null;
  if (!Adventure.startTower(true) || !Tower.run()) throw new Error("对战塔启动失败，请检查游戏版本");
}

export function prepareTower(engine, tiers = []) {
  const selectedTiers = new Set(tiers.filter(tier => TIER_KEYS.has(tier)));
  return engine.runLegendTrial(1, () => {
    const { Game, Tower, CONFIG } = engine.game;
    start(engine.game);
    const { week } = Tower.run();
    const cap = CONFIG.TOWER.LEVEL_MAX;
    const source = (mons, under) =>
      mons
        .filter(m => Game.groupOf(m.reg) !== "to")
        .map(m => ({
          src: m.uid,
          uid: "t:" + m.uid,
          id: m.id,
          level: Math.min(cap, m.level),
          rank: m.rank,
          shiny: !!m.shiny,
          taste: m.taste,
          under,
        }));
    const mons = [...source(Game.allMons(), false), ...source(Game.underMons(), true)];
    if (!mons.length) throw new Error("当前 Box 没有可用于对战塔的宝可梦");
    return {
      week,
      cap,
      ...candidates(mons, {
        cap,
        min: CONFIG.TOWER.MARGIN == null ? 0 : cap - CONFIG.TOWER.MARGIN,
        maxRank: CONFIG.UNDERGROUND.RANK_MAX,
        group: mon => Game.singleOf(mon.id) || mon.id,
        score: mon => Object.values(Game.statsOf(mon)).reduce((a, b) => a + b, 0),
        eligible: mon => !selectedTiers.size || selectedTiers.has(Game.tierOf(mon.id)?.key),
      }),
    };
  });
}

export function runTower(engine, { key, seed, kind, mon }, observe) {
  const { Game, Adventure, CONFIG } = engine.game;
  return engine.runLegendTrial(seed, () => {
    if (mon) {
      const target = [...Game.allMons(), ...Game.underMons()].find(m => m.uid === mon.src);
      if (!target || target.id !== mon.id) throw new Error("对战塔候选与 Box 不匹配");
      target.level = CONFIG.TOWER.LEVEL_MAX;
      if (kind === "rank") target.rank = mon.rank + 1;
    }
    start(engine.game);
    for (let step = 0; step < 50000; step++) {
      const events = Adventure.step();
      observe?.(events);
      const end = events.find(e => e.type === "towerEnd" && e.kind === "tower");
      if (end && Number.isSafeInteger(end.floor) && end.floor >= 0) return { key, seed, floor: end.floor };
      if (!Game.S.adv.tower) break;
    }
    throw new Error("未能读取完整对战塔成绩，请检查模拟器版本");
  });
}
