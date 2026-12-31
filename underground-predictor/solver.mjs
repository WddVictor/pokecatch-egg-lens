import progress from "../underground-progress.js";
import teamRules from "../team-rules.js";
import { candidateRosterKey } from "./team-cache.mjs";

const SCOUT_LIMIT = 48;
const CANDIDATE_LIMIT = 24;
const FINALISTS = 5;
const BATCH_SCOUT_LIMIT = 24;
const BATCH_FINALISTS = 3;
const BATCH_TRIALS = 10;
const PREVIEW_SCOUT_LIMIT = 8;
const PREVIEW_SCOUT_TRIALS = 2;
const PREVIEW_FINALISTS = 2;
const PREVIEW_TRIALS = 5;
const DAILY_LOANS_PER_FRIEND = 3;

export function normalizeRequest(input, wire, { snapshot, expeditionAt }) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("输入必须是 JSON 对象");
  const includeFriends = input.includeFriends === true;
  const save = snapshot(wire.unpack(input.save), { includeFriends });
  const { theme, bay, build, currentTeam, mode, starts } = input;
  if (mode !== undefined && mode !== "remaining" && mode !== "current") throw new Error("无效的模拟模式");
  if (mode === "remaining" && [theme, bay, input.start, currentTeam].some(value => value !== undefined)) {
    throw new Error("剩余槽位模式请用 starts 设置各槽起始层");
  }
  if (starts !== undefined && (mode !== "remaining" || !starts || typeof starts !== "object" || Array.isArray(starts) ||
      Object.entries(starts).some(([key, value]) => !/^[0-3]$/.test(key) || !Number.isInteger(value) || value < 1))) {
    throw new Error("starts 必须为槽位到正整数起始层的映射");
  }
  if (bay !== undefined && (!Number.isInteger(bay) || bay < 0 || bay > 3)) throw new Error("bay 必须在 0–3 之间");
  const expedition = expeditionAt(save, bay);
  if (!Array.isArray(save.mons)) throw new Error("输入需要宝可梦存档");
  if (!mode && theme === undefined && bay === undefined) throw new Error("请指定 theme 或 bay");
  if (build !== undefined && (typeof build !== "string" || !/^(?:[a-f0-9]{10}|[a-f0-9]{64})$/.test(build))) {
    throw new Error("build 必须是游戏脚本指纹");
  }
  const start = expedition ? (expedition.from ?? 1) : (input.start ?? 1);
  const preview = input.preview === true || mode === "current";
  const seeds = input.seeds ?? (mode === "remaining" ? 24 : 40);
  const asOf = input.asOf ?? save.updatedAt ?? Date.parse(`${save.under.day || "2026-01-01"}T12:00:00Z`);
  let timeZone;
  try {
    const options = { timeZone: input.timeZone };
    timeZone = new Intl.DateTimeFormat("en", options).resolvedOptions().timeZone;
  } catch {
    throw new Error("timeZone 必须是有效的 IANA 时区名称");
  }
  if (/^[+-]/.test(timeZone)) throw new Error("timeZone 必须是有效的 IANA 时区名称");
  if (!Number.isInteger(start) || start < 1) throw new Error("起始层必须是正整数");
  if ((!preview || seeds !== PREVIEW_TRIALS) && (!Number.isInteger(seeds) || seeds < 10 || seeds > 60)) {
    throw new Error("采样次数必须在 10–60 之间");
  }
  if (!Number.isSafeInteger(asOf) || asOf <= 0 || !Number.isFinite(new Date(asOf).getTime())) throw new Error("asOf 必须是有效的毫秒时间戳");
  if (currentTeam !== undefined && (!Array.isArray(currentTeam) || currentTeam.length !== 3 ||
      new Set(currentTeam).size !== 3 || currentTeam.some(uid => typeof uid !== "string" || !uid))) {
    throw new Error("currentTeam 必须包含 3 个不同的宝可梦 UID");
  }
  if (mode === "current" && (bay === undefined || !currentTeam || expedition)) {
    throw new Error("自动预估需要未出发的三人队伍和槽位");
  }
  const hasBorrowed = currentTeam?.some(uid => save.fl?.copies?.[uid]);
  if (!mode && !expedition && !includeFriends && save.mons.length + Number(Boolean(hasBorrowed)) < 3) {
    throw new Error("输入需要至少 3 只宝可梦的存档");
  }
  return { save, theme, bay, build, start, seeds: preview ? PREVIEW_TRIALS : seeds, asOf, timeZone,
    currentTeam, expedition, mode, starts, expeditionAt, includeFriends, respectDrafts: input.respectDrafts === true,
    ...(preview ? { preview } : {}) };
}

export function orderedTeam(team) {
  return [...team].sort((left, right) => left.uid < right.uid ? -1 : left.uid > right.uid ? 1 : 0);
}

function summary(floors) {
  const sorted = [...floors].sort((left, right) => left - right);
  const middle = (sorted.length - 1) / 2;
  return {
    floors,
    median: (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2,
    p10: sorted[Math.ceil(sorted.length * 0.1) - 1],
    p90: sorted[Math.ceil(sorted.length * 0.9) - 1],
    max: sorted.at(-1),
    average: floors.reduce((total, floor) => total + floor, 0) / sorted.length,
  };
}

function compare(left, right) {
  return right.median - left.median || right.p10 - left.p10 || right.average - left.average;
}

function describe(mon) {
  return { uid: mon.uid, id: mon.id, level: mon.level, shiny: Boolean(mon.shiny), rank: mon.rank ?? 0,
    ...(mon.lent && { lent: true }), ...(mon.approximate && { approximate: true }) };
}

export function rate(mon, theme, game) {
  const { Game, TYPE_CHART } = game;
  const alternates = Game.isArceus?.(mon.id) ? Game.godFaces?.(mon) ?? [] : [];
  const faces = [mon, ...alternates.filter(face => face.uid !== mon.uid)];
  const scored = faces.map(face => ({ face, stats: Game.statsOf(face), types: Game.DEX[face.id].types }));
  return theme.types.map(type => Math.max(...scored.map(({ face, stats, types }) => {
    const move = Game.bestMoveAgainst(face, [type]);
    if (!move?.type) return 0;
    const attack = move.cat === "phys" ? stats.atk : stats.spa;
    const effectiveness = TYPE_CHART?.[move.type]?.[type] ?? 1;
    const damageTaken = types.reduce((value, own) => value * (TYPE_CHART?.[type]?.[own] ?? 1), 1);
    return (move.power || 1) * (move.acc ?? 100) * attack * effectiveness * (types.includes(move.type) ? 1.5 : 1)
      * Math.pow(stats.hp * (stats.def + stats.spd) / Math.max(0.25, damageTaken), 0.35);
  })));
}

function canJoin(Game, team, mon) {
  return !(mon.lent && team.some(member => member.lent)) &&
    !Game.holdsOne?.(team.map(member => member.uid), mon);
}

function* legalTriples(rows, Game, firstLimit = rows.length - 2) {
  for (let firstIndex = 0; firstIndex < Math.min(firstLimit, rows.length - 2); firstIndex++) {
    const first = rows[firstIndex];
    if (!canJoin(Game, [], first.mon)) continue;
    for (let secondIndex = firstIndex + 1; secondIndex < rows.length - 1; secondIndex++) {
      const second = rows[secondIndex];
      if (!canJoin(Game, [first.mon], second.mon)) continue;
      for (let thirdIndex = secondIndex + 1; thirdIndex < rows.length; thirdIndex++) {
        const third = rows[thirdIndex];
        if (canJoin(Game, [first.mon, second.mon], third.mon)) yield [first, second, third];
      }
    }
  }
}

export function selectTeams(eligible, theme, game, ratings, scoutLimit, required, requireFriend = false) {
  if (requireFriend && (!eligible.some(mon => mon.lent) || eligible.filter(mon => !mon.lent).length < 2)) return [];
  const ranked = eligible.map(mon => {
    if (!ratings.has(mon)) {
      const scores = rate(mon, theme, game);
      ratings.set(mon, { mon, scores, total: scores.reduce((sum, value) => sum + value, 0) });
    }
    return ratings.get(mon);
  });
  ranked.sort((left, right) => right.total - left.total);
  const pool = new Set();
  theme.types.forEach((type, index) => {
    for (const row of [...ranked].sort((left, right) => right.scores[index] - left.scores[index]).slice(0, 4)) pool.add(row);
  });
  for (const row of ranked) {
    if (pool.size >= CANDIDATE_LIMIT) break;
    pool.add(row);
  }
  if (requireFriend) {
    for (const row of ranked.filter(row => row.mon.lent).slice(0, 8)) pool.add(row);
    for (const row of ranked.filter(row => !row.mon.lent).slice(0, 8)) pool.add(row);
  }
  const requiredRow = required && ratings.get(required);
  function triples(rows) {
    if (requireFriend) {
      const friends = rows.filter(row => row.mon.lent);
      const owned = rows.filter(row => !row.mon.lent);
      return legalTriples([...friends, ...owned], game.Game, friends.length);
    }
    return requiredRow ? legalTriples([requiredRow, ...rows.filter(row => row !== requiredRow)], game.Game, 1)
      : legalTriples(rows, game.Game);
  }
  const teams = [];
  for (const rows of triples([...pool])) {
    const [first, second, third] = rows;
    const score = first.scores.reduce((sum, value, index) => {
      const secondScore = second.scores[index];
      const thirdScore = third.scores[index];
      return sum + Math.max(value, secondScore, thirdScore) + 0.15 * (0 + value + secondScore + thirdScore);
    }, 0);
    teams.push({ rows, score });
  }
  teams.sort((left, right) => right.score - left.score);
  const ordered = rows => orderedTeam(rows.map(row => row.mon));
  if (teams.length) return teams.slice(0, scoutLimit).map(({ rows }) => ordered(rows));
  const fallback = triples(ranked).next().value;
  return fallback ? [ordered(fallback)] : [];
}

export function clientTeam(roster, theme, game) {
  const { Adventure, Game, Underground } = game;
  if (typeof Adventure?.counterParts !== "function" || typeof Adventure?.counterTeam !== "function") return null;
  const guards = Underground?.guardsOf?.(theme.key);
  if (!Array.isArray(guards) || !guards.length) return null;
  const byUid = new Map(roster.map(mon => [mon.uid, mon]));
  const bySpecies = new Map();
  for (const mon of roster) {
    const value = guards.reduce((sum, id) => {
      const parts = Adventure.counterParts(mon, { id, level: 100, boss: false });
      return sum + (Number.isFinite(parts?.value) ? parts.value : 0);
    }, 0) / guards.length;
    const key = Game.speciesOf?.(mon) ?? Game.beingOf?.(mon) ?? mon.id;
    const entry = { ...mon, uid: mon.uid, value, dot: 0, para: 0, legend: !!Game.isLegend?.(mon.id) };
    if (!bySpecies.has(key) || entry.value > bySpecies.get(key).value) bySpecies.set(key, entry);
  }
  let pool = [...bySpecies.values()].sort((left, right) => right.value - left.value);
  for (let attempt = 0; attempt < 4 && pool.length >= 3; attempt++) {
    const team = Adventure.counterTeam(pool, 3).map(uid => byUid.get(uid)).filter(Boolean);
    const valid = team.length === 3 && team.every((mon, index) =>
      canJoin(Game, team.slice(0, index), mon) &&
      !team.slice(0, index).some(other => Game.teamApart?.(mon, other)));
    if (valid) return team;
    const drop = team.find(Boolean) ?? pool.at(-1);
    if (!drop) break;
    pool = pool.filter(row => row.uid !== drop.uid);
  }
  return null;
}

function undergroundDay(Underground, asOf) {
  return Underground.dayKey?.(asOf) ?? new Date(asOf).toISOString().slice(0, 10);
}

export function availableMons(request, { Game, Underground }) {
  const day = undergroundDay(Underground, request.asOf);
  const under = Game.S.under || {};
  const occupied = new Set([
    ...request.save.under.slots.flatMap(slot => [...(slot.team || []), ...slot.mons.map(mon => mon?.uid)]),
    ...request.save.candy.run.mons.map(mon => mon.src),
    ...Object.entries(request.save.eventTeams).flatMap(([key, team]) =>
      request.bay !== undefined && key !== `under:${request.bay}` ? team : []),
  ]);
  const copies = Game.S.fl?.copies || {};
  const loans = request.includeFriends ? Object.values(copies)
    : (request.currentTeam || []).map(uid => copies[uid]);
  return new Map([...Game.S.mons, ...loans].filter(mon => mon && typeof mon.uid === "string" && mon.uid &&
    Game.DEX[mon.id] && Number.isInteger(mon.level) && mon.level > 0 && mon.level <= 100 &&
    !occupied.has(mon.uid) && !(under.day === day && under.used?.[mon.uid]) && !Underground.why(mon))
    .map(mon => [mon.uid, mon]));
}

function candidateRoster(available, includeFriends) {
  return orderedTeam([...available.values()].filter(mon => mon.level === 100 && (includeFriends || !mon.lent)));
}

function teamSelectors({ game, teamCache, hash }, mode, requireFriend) {
  const ratingsByTypes = new Map();
  function select(kind, roster, theme, limit, compute) {
    if (!teamCache || !hash) return compute();
    const orders = teamCache.select([hash, "under", mode, kind, theme.key, limit, candidateRosterKey(game, roster),
      ...(requireFriend ? ["require-friend"] : [])],
      () => compute().map(team => team.map(mon => mon.uid)));
    const byUid = new Map(roster.map(mon => [mon.uid, mon]));
    return orders.map(order => order.map(uid => byUid.get(uid)));
  }
  return {
    client(roster, theme) {
      if (requireFriend) return undefined;
      const owned = roster.filter(mon => !mon.lent);
      return select("client", owned, theme, 1, () => {
        const team = clientTeam(owned, theme, game);
        return team ? [team] : [];
      })[0];
    },
    scout(roster, theme, limit = SCOUT_LIMIT) {
      return select("scout", roster, theme, limit, () => {
        const key = JSON.stringify(theme.types);
        if (!ratingsByTypes.has(key)) ratingsByTypes.set(key, new WeakMap());
        return selectTeams(roster, theme, game, ratingsByTypes.get(key), limit, undefined, requireFriend);
      });
    },
  };
}

export function teamKey(team) {
  return JSON.stringify(team.map(mon => mon.uid).sort());
}

export function singleSeeds(theme, start, kind, count) {
  return Array.from({ length: count }, (_, index) => `egg-lens-${theme}-${start}-${kind}-${index + 1}`);
}

function unavailableTeam(roster, requireFriend) {
  if (!requireFriend) return "team";
  return roster.some(mon => mon.lent) ? "friend-team" : "friend";
}

function summarizeRuns(runs) {
  return summary(runs.map(run => typeof run === "number" ? run : run.floors));
}

function peakMedian(slots, limit) {
  if (!slots.length) return null;
  let low = 0;
  let high = limit;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const cdf = slots.reduce((probability, slot) => probability * slot.cdf[middle], 1);
    if (cdf < 0.5) low = middle + 1;
    else high = middle;
  }
  return low;
}

function loanOwner(uid) {
  return uid.split(":", 2).join(":");
}

function usedFriendLoans(request, Underground) {
  const counts = new Map();
  const { fl } = request.save;
  if (request.includeFriends && fl?.day === undergroundDay(Underground, request.asOf)) {
    for (const [uid, used] of Object.entries(fl.used || {})) {
      if (!used) continue;
      const owner = loanOwner(uid);
      counts.set(owner, (counts.get(owner) ?? 0) + 1);
    }
  }
  return counts;
}

function bestPlan(groups, limit, friendUses, keyOf) {
  const assigned = [];
  const used = new Set();
  const uses = new Map(friendUses);
  let best = null;
  function score() {
    const peak = peakMedian(assigned, limit);
    const average = assigned.reduce((sum, slot) => sum + slot.median, 0) / assigned.length;
    const deepest = Math.max(...assigned.map(slot => slot.median));
    return [assigned.length, peak ?? 0, average, deepest];
  }
  function better(left, right) {
    for (let index = 0; index < left.length; index++) {
      if (left[index] !== right[index]) return left[index] > right[index];
    }
    return false;
  }
  function visit(index) {
    if (best && assigned.length + groups.length - index < best.score[0]) return;
    if (index === groups.length) {
      if (!assigned.length) return;
      const current = score();
      if (!best || better(current, best.score)) best = { score: current, slots: [...assigned] };
      return;
    }
    for (const slot of groups[index]) {
      if (slot.team.some(mon => used.has(keyOf(mon)))) continue;
      const loan = slot.team.find(mon => mon.lent);
      const owner = loan && loanOwner(loan.uid);
      const count = uses.get(owner) ?? 0;
      if (owner && count >= DAILY_LOANS_PER_FRIEND) continue;
      if (owner) uses.set(owner, count + 1);
      for (const mon of slot.team) used.add(keyOf(mon));
      assigned.push(slot);
      visit(index + 1);
      assigned.pop();
      for (const mon of slot.team) used.delete(keyOf(mon));
      if (owner) uses.set(owner, count);
    }
    visit(index + 1);
  }
  visit(0);
  if (!best) return { slots: [], peakMedian: null, averageMedian: null };
  return {
    slots: best.slots.map(({ cdf, runs, ...slot }) => slot),
    peakMedian: peakMedian(best.slots, limit),
    averageMedian: best.slots.reduce((sum, slot) => sum + slot.median, 0) / best.slots.length,
  };
}

function countRuns(report, stage, total) {
  if (!total) return () => {};
  let completed = 0;
  report({ stage, completed, total });
  return (bay) => report({ stage, completed: ++completed, total, bay });
}

async function mapSequential(items, transform) {
  const results = [];
  for (const item of items) results.push(await transform(item));
  return results;
}

async function solveRemaining(request, engine, report) {
  const { game, simulate, simulateBatch, hash, version } = engine;
  const { Underground, CONFIG } = game;
  const keyOf = typeof Underground.godRest === "function" ? teamRules.expeditionKey : mon => mon.uid;
  const { preview } = request;
  const samples = preview ? PREVIEW_TRIALS : request.seeds;
  const scoutLimit = preview ? PREVIEW_SCOUT_LIMIT : BATCH_SCOUT_LIMIT;
  const scoutTrials = preview ? PREVIEW_SCOUT_TRIALS : 3;
  const finalistLimit = preview ? PREVIEW_FINALISTS : BATCH_FINALISTS;
  const floorLimit = CONFIG.UNDERGROUND.FLOORS;
  const friendUses = usedFriendLoans(request, Underground);
  const record = Math.min(floorLimit, Math.max(0, Math.trunc(request.save.under.best || 0)));
  const available = [];
  const unavailable = [];
  for (let bay = 0; bay < Math.min(4, Underground.slotsMax()); bay++) {
    if (request.expeditionAt(request.save, bay)) continue;
    const themeKey = request.save.under.next?.[bay];
    const theme = themeKey && Underground.themeOf(themeKey);
    const start = request.starts?.[bay] ?? 1;
    const reason = !theme?.types?.length || theme.key !== themeKey ? "theme"
      : !Underground.starts().includes(start) ? "start" : null;
    if (reason) unavailable.push({ bay, reason });
    else available.push({ bay, theme, start });
  }
  let groups = [];
  if (available.length) {
    const map = simulateBatch ? (items, transform) => Promise.all(Array.from(items, transform)) : mapSequential;
    const runBatch = simulateBatch ?? ((team, theme, start, seeds, tick) => mapSequential(seeds, async seed => {
      const run = await simulate(team, theme, start, seed, true);
      tick();
      return run;
    }));
    const byUid = availableMons(request, game);
    const roster = candidateRoster(byUid, request.includeFriends);
    const drafts = Object.entries(request.save.eventTeams)
      .map(([key, team]) => [Number(key.slice(6)), team])
      .filter(([bay]) => !request.expeditionAt(request.save, bay));
    const rosters = new Map(available.map(({ bay }) => {
      const reservedMembers = new Set(drafts.flatMap(([other, team]) =>
        other !== bay ? team.filter(uid => request.respectDrafts || uid.startsWith("f:")) : []));
      return [bay, roster.filter(mon => !reservedMembers.has(mon.uid))];
    }));
    const selectors = teamSelectors(engine, "remaining", request.includeFriends);
    const limit = available.length;
    const fallback = new Map();
    const clientByBay = new Map();
    const reserved = new Set();
    const reservedFriendUses = new Map(friendUses);
    for (const { bay, theme } of available) {
      const availableRoster = rosters.get(bay).filter(mon => !reserved.has(keyOf(mon)) &&
        (!mon.lent || (reservedFriendUses.get(loanOwner(mon.uid)) ?? 0) < DAILY_LOANS_PER_FRIEND));
      const recommended = selectors.client(availableRoster, theme);
      const [team] = recommended ? [recommended] : selectors.scout(availableRoster, theme, 1);
      clientByBay.set(bay, recommended);
      if (!team) continue;
      fallback.set(bay, team);
      for (const mon of team) {
        reserved.add(keyOf(mon));
        if (mon.lent) {
          const owner = loanOwner(mon.uid);
          reservedFriendUses.set(owner, (reservedFriendUses.get(owner) ?? 0) + 1);
        }
      }
    }
    const shortlists = [];
    for (const { bay, theme, start } of available) {
      const roster = rosters.get(bay);
      const recommended = clientByBay.get(bay);
      const options = new Map();
      if (recommended) options.set(teamKey(recommended), recommended);
      for (const team of selectors.scout(roster, theme, scoutLimit)) {
        const key = teamKey(team);
        if (options.size >= scoutLimit && !options.has(key)) break;
        if (!options.has(key)) options.set(key, team);
      }
      const alternatives = new Map();
      for (let depth = 0, excluded = new Set(); depth < limit; depth++) {
        const [team] = depth ? selectors.scout(roster.filter(mon => !excluded.has(keyOf(mon))), theme, 1) : options.values();
        if (!team) break;
        for (const mon of team) excluded.add(keyOf(mon));
        if (depth) alternatives.set(teamKey(team), team);
      }
      if (fallback.has(bay)) alternatives.set(teamKey(fallback.get(bay)), fallback.get(bay));
      for (const [key, team] of alternatives) if (!options.has(key)) options.set(key, team);
      const seedsFor = (kind, count) => Array.from({ length: count }, (_, index) =>
        `egg-lens-bay-${bay}-${theme.key}-${start}-${kind}-${index + 1}`);
      const measure = async (team, seeds, tick, runs = []) => {
        return [...runs, ...await runBatch(team, theme, start, seeds.slice(runs.length), () => tick(bay))];
      };
      shortlists.push({ bay, theme, start, seedsFor, measure, options, alternatives });
    }
    const scout = countRuns(report, "scout", shortlists.reduce((sum, row) => sum + row.options.size * scoutTrials, 0));
    await map(shortlists, async row => {
      const { options, measure, seedsFor, alternatives } = row;
      const seeds = seedsFor("scout", scoutTrials);
      const scouted = await map(options, async ([key, team]) =>
        ({ key, team, ...summarizeRuns(await measure(team, seeds, scout)) }));
      const byRanked = [...scouted].sort(compare);
      const finalists = new Map(byRanked.slice(0, finalistLimit).map(row => [row.key, row.team]));
      for (const [key, team] of alternatives) finalists.set(key, team);
      Object.assign(row, { finalists, byRanked });
    });
    function candidate(slot, runs) {
      const measured = summarizeRuns(runs);
      const bins = Array(floorLimit + 1).fill(0);
      for (const floor of measured.floors) bins[floor]++;
      let count = 0;
      const cdf = bins.map(value => (count += value) / runs.length);
      return { ...slot, ...measured, cdf, runs };
    }
    const trials = Math.min(samples, BATCH_TRIALS);
    for (const { bay, theme, finalists, byRanked } of shortlists) {
      for (const other of shortlists) {
        if (other.bay === bay || limit < 2) continue;
        const best = other.byRanked[0];
        if (!best) continue;
        const avoid = new Set(best.team.map(keyOf));
        const alternative = byRanked.find(row => row.team.every(mon => !avoid.has(keyOf(mon))))?.team ??
          selectors.scout(rosters.get(bay).filter(mon => !avoid.has(keyOf(mon))), theme, 1)[0];
        if (alternative) finalists.set(teamKey(alternative), alternative);
      }
    }
    const sample = countRuns(report, "sample", shortlists.reduce((sum, row) => sum + row.finalists.size * trials, 0));
    const sampledGroups = await map(shortlists, ({ bay, theme, start, seedsFor, measure, finalists }) => {
      const seeds = seedsFor("final", trials);
      return map(finalists.values(), async team => {
        const runs = await measure(team, seeds, sample);
        return candidate({ bay, theme: theme.key, start, team: team.map(describe), ...(preview ? { seeds } : {}) }, runs);
      });
    });
    for (const [index, candidates] of sampledGroups.entries()) {
      if (candidates.length) groups.push(candidates);
      else {
        const { bay } = shortlists[index];
        unavailable.push({ bay, reason: unavailableTeam(rosters.get(bay), request.includeFriends) });
      }
    }
    if (trials < samples && groups.length) {
      const provisional = bestPlan(groups, floorLimit, friendUses, keyOf);
      const selected = new Map();
      for (const slot of provisional.slots) {
        if (!selected.has(slot.bay)) selected.set(slot.bay, new Set());
        selected.get(slot.bay).add(teamKey(slot.team));
      }
      if (selected.size) {
        const refine = countRuns(report, "refine", [...selected.values()].reduce((sum, teams) => sum + teams.size, 0) * (samples - trials));
        groups = await map(groups.filter(group => selected.has(group[0].bay)), group => {
          const { bay } = group[0];
          const { measure, seedsFor } = shortlists.find(row => row.bay === bay);
          const seeds = seedsFor("final", samples);
          return map(group.filter(slot => selected.get(bay).has(teamKey(slot.team))), async slot => {
            const runs = await measure(slot.team.map(mon => byUid.get(mon.uid)), seeds, refine, slot.runs);
            return candidate(slot, runs);
          });
        });
      }
    }
  }
  report({ stage: "combine" });
  const plan = bestPlan(groups, floorLimit, friendUses, keyOf);
  return { mode: "remaining", plan, available: available.map(row => row.bay), unavailable, record,
    samples, bundle: { hash, version }, timeZone: request.timeZone, ...(preview ? { preview } : {}) };
}

export async function solve(request, engine, report = () => {}) {
  if (request.mode === "remaining") return solveRemaining(request, engine, report);
  const { game, simulate, simulateBatch, setTime, hash, version } = engine;
  const { Game, Underground, CONFIG } = game;
  const { expedition, preview } = request;
  const currentOnly = request.mode === "current";
  const scoutLimit = preview ? PREVIEW_SCOUT_LIMIT : SCOUT_LIMIT;
  const finalistLimit = preview ? PREVIEW_FINALISTS : FINALISTS;
  const themeKey = expedition ? expedition.theme : (request.theme ?? request.save.under.next?.[request.bay]);
  if (!themeKey) throw new Error("该槽位的主题尚未生成，请指定 theme");
  const theme = Underground.themeOf(themeKey);
  if (!theme?.types?.length || theme.key !== themeKey) throw new Error("无效的洞窟主题");
  if (expedition ? request.start > CONFIG.UNDERGROUND.FLOORS : !Underground.starts().includes(request.start)) {
    throw new Error("该起始层不可用");
  }
  const legal = team => team.every((mon, index) => canJoin(Game, team.slice(0, index), mon));
  const selected = expedition ? expedition.mons : request.currentTeam?.map(uid => {
    const loan = request.save.fl?.copies?.[uid];
    return Game.S.mons.find(mon => mon.uid === uid) ?? loan;
  });
  const validRoster = selected?.length >= 3 && selected.every(mon => mon && typeof mon.uid === "string"
    && Game.DEX[mon.id] && Number.isInteger(mon.level) && mon.level > 0)
    && new Set(selected.map(mon => mon.uid)).size === selected.length;
  const compareCurrent = validRoster && (Boolean(expedition) || legal(selected));
  let eligible = 0;
  let teamOptions = [];
  let recommendationUnavailable;
  if (!currentOnly) {
    const rosterMons = candidateRoster(availableMons(request, game), request.includeFriends);
    eligible = rosterMons.length;
    const selectors = teamSelectors(engine, "single", request.includeFriends);
    const recommended = selectors.client(rosterMons, theme);
    const optionMap = new Map();
    for (const team of [recommended, ...selectors.scout(rosterMons, theme, scoutLimit)]) {
      if (!team) continue;
      const key = teamKey(team);
      if (!optionMap.has(key)) optionMap.set(key, team);
    }
    teamOptions = [...optionMap.values()].slice(0, scoutLimit);
    if (!teamOptions.length) {
      if (request.includeFriends) recommendationUnavailable = unavailableTeam(rosterMons, true);
      else if (!expedition && !compareCurrent) throw new Error("盒子里没有可派遣的 100 级三人队");
    }
  }
  if (expedition) setTime(expedition.start);

  const settings = { theme: theme.key, start: request.start };
  const scoutSeeds = singleSeeds(settings.theme, settings.start, "scout", preview ? PREVIEW_SCOUT_TRIALS : 3);
  const holdoutSeeds = singleSeeds(settings.theme, settings.start, "final", preview ? PREVIEW_TRIALS : request.seeds);
  const map = simulateBatch ? (items, transform) => Promise.all(Array.from(items, transform)) : mapSequential;
  const runBatch = simulateBatch ?? ((team, theme, start, seeds, tick) => mapSequential(seeds, async seed => {
    const floors = await simulate(team, theme, start, seed);
    tick();
    return floors;
  }));
  async function measure(team, seeds, tick) {
    return summarizeRuns(await runBatch(team, theme, request.start, seeds, () => tick(request.bay)));
  }
  const scout = countRuns(report, "scout", teamOptions.length * scoutSeeds.length);
  const screened = await map(teamOptions, async team => ({ team, ...await measure(team, scoutSeeds, scout) }));
  screened.sort(compare);
  const sample = countRuns(report, "sample", (Math.min(finalistLimit, screened.length) + Number(Boolean(compareCurrent))) * holdoutSeeds.length);
  const finalistTeams = screened.slice(0, finalistLimit).map(({ team }) => team);
  const measured = await map([...finalistTeams, ...(compareCurrent ? [selected] : [])], async team => {
    const result = await measure(team, holdoutSeeds, sample);
    return { team: team.map(describe), ...result };
  });
  const finalists = measured.slice(0, finalistTeams.length);
  finalists.sort(compare);
  const current = compareCurrent ? measured.at(-1) : null;
  report({ stage: "combine" });
  return {
    ...settings,
    bundle: { hash, version },
    timeZone: request.timeZone,
    floorLimit: CONFIG.UNDERGROUND.FLOORS,
    seeds: holdoutSeeds,
    eligible,
    teamsScreened: screened.length,
    recommended: finalists[0] ?? null,
    ...(recommendationUnavailable ? { recommendationUnavailable } : {}),
    current,
    currentUnavailable: Boolean(selected && !compareCurrent),
    ...(preview ? { preview } : {}),
    ...(expedition ? { actual: { floor: progress.finalFloor(expedition), recalled: Number.isFinite(expedition.recalled) } } : {}),
  };
}
