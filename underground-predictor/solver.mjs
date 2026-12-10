import progress from "../underground-progress.js";

const SCOUT_LIMIT = 48;
const CANDIDATE_LIMIT = 24;
const FINALISTS = 5;
const BATCH_SCOUT_LIMIT = 24;
const BATCH_FINALISTS = 3;
const BATCH_TRIALS = 10;

export function normalizeRequest(input, wire, { snapshot, expeditionAt }) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("输入必须是 JSON 对象");
  const save = snapshot(wire.unpack(input.save));
  const { theme, bay, build, currentTeam, mode, starts } = input;
  if (mode !== undefined && mode !== "remaining") throw new Error("无效的模拟模式");
  if (mode === "remaining" && [theme, bay, input.start, currentTeam].some(value => value !== undefined)) {
    throw new Error("剩余槽位模式请用 starts 设置各槽起始层");
  }
  if (starts !== undefined && (mode !== "remaining" || !starts || typeof starts !== "object" || Array.isArray(starts) ||
      Object.entries(starts).some(([key, value]) => !/^[0-3]$/.test(key) || !Number.isInteger(value) || value < 1))) {
    throw new Error("starts 必须为槽位到正整数起始层的映射");
  }
  if (bay !== undefined && (!Number.isInteger(bay) || bay < 0 || bay > 3)) throw new Error("bay 必须在 0–3 之间");
  const expedition = expeditionAt(save, bay);
  if (!Array.isArray(save.mons) || (!mode && !expedition && save.mons.length < 3)) throw new Error("输入需要至少 3 只宝可梦的存档");
  if (!mode && theme === undefined && bay === undefined) throw new Error("请指定 theme 或 bay");
  if (build !== undefined && (typeof build !== "string" || !/^(?:[a-f0-9]{10}|[a-f0-9]{64})$/.test(build))) {
    throw new Error("build 必须是游戏脚本指纹");
  }
  const start = expedition ? (expedition.from ?? 1) : (input.start ?? 1);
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
  if (!Number.isInteger(seeds) || seeds < 10 || seeds > 60) throw new Error("采样次数必须在 10–60 之间");
  if (!Number.isSafeInteger(asOf) || asOf <= 0 || !Number.isFinite(new Date(asOf).getTime())) throw new Error("asOf 必须是有效的毫秒时间戳");
  if (currentTeam !== undefined && (!Array.isArray(currentTeam) || currentTeam.length !== 3 ||
      new Set(currentTeam).size !== 3 || currentTeam.some(uid => typeof uid !== "string" || !uid))) {
    throw new Error("currentTeam 必须包含 3 个不同的宝可梦 UID");
  }
  return { save, theme, bay, build, start, seeds, asOf, timeZone, currentTeam, expedition, mode, starts, expeditionAt };
}

function orderedTeam(team) {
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
  return { uid: mon.uid, id: mon.id, level: mon.level, shiny: Boolean(mon.shiny), rank: mon.rank ?? 0 };
}

function rate(mon, theme, game) {
  const { Game, TYPE_CHART } = game;
  const stats = Game.statsOf(mon);
  const types = Game.DEX[mon.id].types;
  return theme.types.map(type => {
    const move = Game.bestMoveAgainst(mon, [type]);
    if (!move?.type) return 0;
    const attack = move.cat === "phys" ? stats.atk : stats.spa;
    const effectiveness = TYPE_CHART?.[move.type]?.[type] ?? 1;
    const damageTaken = types.reduce((value, own) => value * (TYPE_CHART?.[type]?.[own] ?? 1), 1);
    return (move.power || 1) * (move.acc ?? 100) * attack * effectiveness * (types.includes(move.type) ? 1.5 : 1)
      * Math.pow(stats.hp * (stats.def + stats.spd) / Math.max(0.25, damageTaken), 0.35);
  });
}

function selectTeams(eligible, theme, game, legal, scoutLimit = SCOUT_LIMIT) {
  const ranked = eligible.map(mon => ({ mon, scores: rate(mon, theme, game) }));
  const total = scores => scores.reduce((sum, value) => sum + value, 0);
  ranked.sort((left, right) => total(right.scores) - total(left.scores));
  const pool = new Set();
  theme.types.forEach((type, index) => {
    for (const row of [...ranked].sort((left, right) => right.scores[index] - left.scores[index]).slice(0, 4)) pool.add(row);
  });
  for (const row of ranked) {
    if (pool.size >= CANDIDATE_LIMIT) break;
    pool.add(row);
  }
  const rows = [...pool];
  const teams = [];
  for (const [firstIndex, first] of rows.entries()) {
    for (const [offset, second] of rows.slice(firstIndex + 1).entries()) {
      if (!legal([first.mon, second.mon])) continue;
      for (const third of rows.slice(firstIndex + offset + 2)) {
        const team = [first.mon, second.mon, third.mon];
        if (!legal(team)) continue;
        const score = first.scores.reduce((sum, value, index) => {
          const alternatives = [value, second.scores[index], third.scores[index]];
          return sum + Math.max(...alternatives) + 0.15 * total(alternatives);
        }, 0);
        teams.push({ team: orderedTeam(team), score });
      }
    }
  }
  teams.sort((left, right) => right.score - left.score);
  if (teams.length) return teams.slice(0, scoutLimit).map(row => row.team);
  for (const [firstIndex, first] of ranked.entries()) {
    for (const [offset, second] of ranked.slice(firstIndex + 1).entries()) {
      if (!legal([first.mon, second.mon])) continue;
      const third = ranked.slice(firstIndex + offset + 2).find(row => legal([first.mon, second.mon, row.mon]));
      if (third) return [orderedTeam([first.mon, second.mon, third.mon])];
    }
  }
  return [];
}

function availableMons(request, { Game, Underground }) {
  const day = Underground.dayKey?.(request.asOf) ?? new Date(request.asOf).toISOString().slice(0, 10);
  const under = Game.S.under || {};
  const occupied = new Set([
    ...request.save.under.slots.flatMap(slot => [...(slot.team || []), ...slot.mons.map(mon => mon?.uid)]),
    ...request.save.candy.run.mons.map(mon => mon.src),
    ...Object.entries(request.save.eventTeams).flatMap(([key, team]) =>
      request.bay !== undefined && key !== `under:${request.bay}` ? team : []),
  ]);
  return new Map(Game.S.mons.filter(mon => mon && typeof mon.uid === "string" && mon.uid &&
    Game.DEX[mon.id] && Number.isInteger(mon.level) && mon.level > 0 && mon.level <= 100 &&
    !occupied.has(mon.uid) && !(under.day === day && under.used?.[mon.uid]) && !Underground.why(mon))
    .map(mon => [mon.uid, mon]));
}

function rewardsOf(loots, divisor = 1) {
  const totals = { shards: 0, money: 0, geodes: [0, 0, 0, 0, 0], items: Object.create(null), fossils: 0, plates: 0 };
  for (const loot of loots) {
    totals.shards += loot.shards || 0;
    totals.money += loot.money || 0;
    totals.fossils += Array.isArray(loot.fossils) ? loot.fossils.length : (loot.fossils || 0);
    totals.plates += Array.isArray(loot.plates) ? loot.plates.length : (loot.plates || 0);
    totals.geodes.forEach((_, index) => { totals.geodes[index] += loot.geodes?.[index] || 0; });
    for (const [id, count] of Object.entries(loot.items || {})) {
      if (Number.isFinite(count)) totals.items[id] = (totals.items[id] ?? 0) + count;
    }
  }
  for (const key of ["shards", "money", "fossils", "plates"]) totals[key] /= divisor;
  totals.geodes = totals.geodes.map(count => count / divisor);
  totals.items = Object.fromEntries(Object.entries(totals.items).map(([id, count]) => [id, count / divisor]));
  return totals;
}

function compareRewards(left, right) {
  const shards = right.shards - left.shards;
  return Math.abs(shards) > 1e-9 ? shards : right.money - left.money;
}

function teamKey(team) {
  return JSON.stringify(team.map(mon => mon.uid));
}

function summarizeRuns(runs) {
  return { ...summary(runs.map(run => run.floors)), rewards: rewardsOf(runs.map(run => run.loot), runs.length) };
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

function bestCombinations(groups, remaining, record, limit) {
  const assigned = [];
  const used = new Set();
  let climb;
  let loot;
  function visit(index, shards, money, misses) {
    if (climb && assigned.length + Math.min(remaining - assigned.length, groups.length - index) < climb.slots.length) return;
    if (index < groups.length && assigned.length < remaining) {
      for (const slot of groups[index]) {
        if (slot.team.some(mon => used.has(mon.uid))) continue;
        for (const mon of slot.team) used.add(mon.uid);
        assigned.push(slot);
        visit(index + 1, shards + slot.rewards.shards, money + slot.rewards.money, misses * slot.cdf[record]);
        assigned.pop();
        for (const mon of slot.team) used.delete(mon.uid);
      }
      visit(index + 1, shards, money, misses);
      return;
    }
    const count = assigned.length;
    const choice = { shards, money, recordChance: 1 - misses };
    const recordDelta = loot ? compareRewards(choice, loot) : 0;
    if (!loot || count > loot.slots.length || (count === loot.slots.length && recordDelta < -1e-9)) {
      loot = { ...choice, slots: [...assigned] };
    }
    const chanceDelta = choice.recordChance - (climb?.recordChance ?? 0);
    if (!climb || count > climb.slots.length || (count === climb.slots.length && chanceDelta >= -1e-9)) {
      const peak = peakMedian(assigned, limit);
      if (!climb || count > climb.slots.length || chanceDelta > 1e-9 || peak > climb.peak ||
          (peak === climb.peak && compareRewards(choice, climb) < -1e-9)) {
        climb = { ...choice, peak, slots: [...assigned] };
      }
    }
  }
  visit(0, 0, 0, 1);
  const output = plan => ({
    recordChance: plan.recordChance,
    peakMedian: plan.peak ?? peakMedian(plan.slots, limit),
    rewards: rewardsOf(plan.slots.map(slot => slot.rewards)),
    slots: plan.slots.map(({ cdf, runs, ...slot }) => slot),
  });
  return { climb: output(climb), loot: output(loot) };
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

async function solveRemaining(request, { game, simulate, simulateBatch, hash, version }, report) {
  const { Game, Underground, CONFIG } = game;
  const floorLimit = CONFIG.UNDERGROUND.FLOORS;
  const record = Math.min(floorLimit, Math.max(0, Math.trunc(request.save.under.best || 0)));
  const remaining = Underground.unlocked() ? Underground.left() : 0;
  const available = [];
  const unavailable = [];
  for (let bay = 0; bay < Math.min(4, Underground.slotsMax()); bay++) {
    if (request.expeditionAt(request.save, bay)) continue;
    const themeKey = request.save.under.next?.[bay];
    const theme = themeKey && Underground.themeOf(themeKey);
    const start = request.starts?.[bay] ?? 1;
    const reason = !Underground.unlocked() ? "locked" : remaining <= 0 ? "daily-limit"
      : !theme?.types?.length || theme.key !== themeKey ? "theme" : !Underground.starts().includes(start) ? "start" : null;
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
    const roster = orderedTeam(byUid.values());
    const legal = team => team.every((mon, index) => !Game.holdsOne(team.slice(0, index).map(member => member.uid), mon));
    const limit = Math.min(available.length, remaining);
    const fallback = new Map();
    const reserved = new Set();
    for (const { bay, theme } of available) {
      const [team] = selectTeams(roster.filter(mon => !reserved.has(mon.uid)), theme, game, legal, 1);
      if (!team) continue;
      fallback.set(bay, team);
      for (const mon of team) reserved.add(mon.uid);
      if (fallback.size >= limit) break;
    }
    const shortlists = [];
    for (const { bay, theme, start } of available) {
      const options = new Map(selectTeams(roster, theme, game, legal, BATCH_SCOUT_LIMIT).map(team => [teamKey(team), team]));
      const alternatives = new Map();
      for (let depth = 0, excluded = new Set(); depth < limit; depth++) {
        const [team] = depth ? selectTeams(roster.filter(mon => !excluded.has(mon.uid)), theme, game, legal, 1) : options.values();
        if (!team) break;
        for (const mon of team) excluded.add(mon.uid);
        if (depth) alternatives.set(teamKey(team), team);
      }
      if (fallback.has(bay)) alternatives.set(teamKey(fallback.get(bay)), fallback.get(bay));
      for (const [key, team] of alternatives) options.set(key, team);
      const measure = async (team, kind, count, tick, runs = []) => {
        const seeds = Array.from({ length: count - runs.length }, (_, index) =>
          `egg-lens-bay-${bay}-${theme.key}-${start}-${kind}-${runs.length + index + 1}`);
        return [...runs, ...await runBatch(team, theme, start, seeds, () => tick(bay))];
      };
      shortlists.push({ bay, theme, start, measure, options, alternatives });
    }
    const scout = countRuns(report, "scout", shortlists.reduce((sum, row) => sum + row.options.size * 3, 0));
    await map(shortlists, async row => {
      const { options, measure, alternatives } = row;
      const scouted = await map(options, async ([key, team]) =>
        ({ key, team, ...summarizeRuns(await measure(team, "scout", 3, scout)) }));
      const recordHits = row => row.floors.filter(floor => floor > record).length;
      const byClimb = [...scouted].sort((left, right) => recordHits(right) - recordHits(left) || compare(left, right));
      const byLoot = [...scouted].sort((left, right) => compareRewards(left.rewards, right.rewards) || compare(left, right));
      const finalists = new Map([...byClimb.slice(0, BATCH_FINALISTS), ...byLoot.slice(0, BATCH_FINALISTS)]
        .map(row => [row.key, row.team]));
      for (const [key, team] of alternatives) finalists.set(key, team);
      Object.assign(row, { finalists, byClimb, byLoot });
    });
    function candidate(slot, runs) {
      const measured = summarizeRuns(runs);
      const bins = Array(floorLimit + 1).fill(0);
      for (const floor of measured.floors) bins[floor]++;
      let count = 0;
      const cdf = bins.map(value => (count += value) / runs.length);
      return { bay: slot.bay, theme: slot.theme, start: slot.start, team: slot.team, ...measured, cdf, runs };
    }
    const trials = Math.min(request.seeds, BATCH_TRIALS);
    for (const { bay, theme, finalists, byClimb, byLoot } of shortlists) {
      for (const other of shortlists) {
        if (other.bay === bay || limit < 2) continue;
        for (const [ranked, best] of [[byClimb, other.byClimb[0]], [byLoot, other.byLoot[0]]]) {
          if (!best) continue;
          const avoid = new Set(best.team.map(mon => mon.uid));
          const alternative = ranked.find(row => row.team.every(mon => !avoid.has(mon.uid)))?.team ??
            selectTeams(roster.filter(mon => !avoid.has(mon.uid)), theme, game, legal, 1)[0];
          if (alternative) finalists.set(teamKey(alternative), alternative);
        }
      }
    }
    const sample = countRuns(report, "sample", shortlists.reduce((sum, row) => sum + row.finalists.size * trials, 0));
    const sampledGroups = await map(shortlists, ({ bay, theme, start, measure, finalists }) =>
      map(finalists.values(), async team => {
        const runs = await measure(team, "final", trials, sample);
        return candidate({ bay, theme: theme.key, start, team: team.map(describe) }, runs);
      }));
    for (const [index, candidates] of sampledGroups.entries()) {
      if (candidates.length) groups.push(candidates);
      else unavailable.push({ bay: shortlists[index].bay, reason: "team" });
    }
    if (trials < request.seeds && groups.length) {
      const provisional = bestCombinations(groups, remaining, record, floorLimit);
      const selected = new Map();
      for (const plan of Object.values(provisional)) {
        for (const slot of plan.slots) {
          if (!selected.has(slot.bay)) selected.set(slot.bay, new Set());
          selected.get(slot.bay).add(teamKey(slot.team));
        }
      }
      const refine = countRuns(report, "refine", [...selected.values()].reduce((sum, teams) => sum + teams.size, 0) * (request.seeds - trials));
      groups = await map(groups.filter(group => selected.has(group[0].bay)), group => {
        const { bay } = group[0];
        const { measure } = shortlists.find(row => row.bay === bay);
        return map(group.filter(slot => selected.get(bay).has(teamKey(slot.team))), async slot => {
          const runs = await measure(slot.team.map(mon => byUid.get(mon.uid)), "final", request.seeds, refine, slot.runs);
          return candidate(slot, runs);
        });
      });
    }
  }
  report({ stage: "combine" });
  const plans = bestCombinations(groups, remaining, record, floorLimit);
  return { mode: "remaining", plans, available: available.map(row => row.bay), unavailable, record, remaining,
    samples: request.seeds, bundle: { hash, version }, timeZone: request.timeZone };
}

export async function solve(request, engine, report = () => {}) {
  if (request.mode === "remaining") return solveRemaining(request, engine, report);
  const { game, simulate, setTime, hash, version } = engine;
  const { Game, Underground, CONFIG } = game;
  const { expedition } = request;
  const themeKey = expedition ? expedition.theme : (request.theme ?? request.save.under.next?.[request.bay]);
  if (!themeKey) throw new Error("该槽位的主题尚未生成，请指定 theme");
  const theme = Underground.themeOf(themeKey);
  if (!theme?.types?.length || theme.key !== themeKey) throw new Error("无效的洞窟主题");
  if (expedition ? request.start > CONFIG.UNDERGROUND.FLOORS : !Underground.starts().includes(request.start)) {
    throw new Error("该起始层不可用");
  }
  if (request.bay !== undefined && !expedition) {
    if (!Underground.unlocked()) throw new Error("地下通道尚未解锁");
    if (request.bay >= Underground.slotsMax()) throw new Error("该地下通道槽位尚未解锁");
    if (Underground.left() <= 0) throw new Error("今天的地下通道派遣次数已用完");
  }
  const roster = availableMons(request, game);
  const legal = team => team.every((mon, index) => !Game.holdsOne(team.slice(0, index).map(member => member.uid), mon));
  const teamOptions = selectTeams(orderedTeam(roster.values()), theme, game, legal);
  if (!teamOptions.length && !expedition) throw new Error("盒子里没有可派遣的合法三人队");
  if (request.bay !== undefined && !expedition) {
    const blocked = Underground.canSend(teamOptions[0].map(mon => mon.uid));
    if (blocked) throw new Error(`游戏当前无法派遣 · ${blocked}`);
  }
  if (expedition) setTime(expedition.start);

  const settings = { theme: theme.key, start: request.start };
  const seedsFor = (kind, count) => Array.from({ length: count }, (_, index) =>
    `egg-lens-${settings.theme}-${settings.start}-${kind}-${index + 1}`);
  const scoutSeeds = seedsFor("scout", 3);
  const holdoutSeeds = seedsFor("final", request.seeds);
  async function measure(team, seeds, tick) {
    const floors = [];
    for (const seed of seeds) {
      floors.push(await simulate(team, theme, request.start, seed));
      tick(request.bay);
    }
    return { team: team.map(describe), ...summary(floors) };
  }
  const screened = [];
  const scout = countRuns(report, "scout", teamOptions.length * scoutSeeds.length);
  for (const team of teamOptions) screened.push({ team, ...summary((await measure(team, scoutSeeds, scout)).floors) });
  screened.sort(compare);
  const selected = expedition ? expedition.mons : request.currentTeam?.map(uid => roster.get(uid));
  const compareCurrent = expedition
    ? selected.length >= 3 && selected.every(mon => mon && typeof mon.uid === "string" && Game.DEX[mon.id] &&
      Number.isInteger(mon.level) && mon.level > 0) && new Set(selected.map(mon => mon.uid)).size === selected.length
    : selected?.every(Boolean) && legal(selected);
  const sample = countRuns(report, "sample", (Math.min(FINALISTS, screened.length) + Number(Boolean(compareCurrent))) * holdoutSeeds.length);
  const finalists = [];
  for (const { team } of screened.slice(0, FINALISTS)) finalists.push(await measure(team, holdoutSeeds, sample));
  finalists.sort(compare);
  const current = compareCurrent ? await measure(selected, holdoutSeeds, sample) : null;
  report({ stage: "combine" });
  return {
    ...settings,
    bundle: { hash, version },
    timeZone: request.timeZone,
    floorLimit: CONFIG.UNDERGROUND.FLOORS,
    seeds: holdoutSeeds,
    eligible: roster.size,
    teamsScreened: screened.length,
    recommended: finalists[0] ?? null,
    current,
    currentUnavailable: Boolean(selected && !compareCurrent),
    ...(expedition ? { actual: { floor: progress.finalFloor(expedition), recalled: Number.isFinite(expedition.recalled) } } : {}),
  };
}
