import { fingerprintJavaScript } from "./battle-shape.mjs";
import { cacheBattleMoves, commonBattleSource, memoStats, REVIEWED_CLIENT_40, REVIEWED_CLIENT_401 } from "./battle-fast.mjs";

// The following helpers run INSIDE the isolated client VM. Never pass host
// functions to a client. Unknown logic keeps the unmodified client path.
function speedUpSelection({ Tower, CONFIG }) {
  // newRun has already sorted and deduplicated the roster. Eligibility
  // changes between floors, HP changes within the floor.
  // The v0.6.30 reserve rule also partitions by level and reorders reserves.
  // Keep that Tower structure on the native path.
  let last, floor, eligible;
  function roster() {
    const run = Tower.run();
    if (!run) return [];
    if (last !== run || floor !== run.floor) {
      last = run;
      floor = run.floor;
      const margin = CONFIG.TOWER.MARGIN;
      const min = margin == null ? 0 : Tower.levelOf(floor) - margin;
      eligible = run.mons.filter(m => m.level >= min);
    }
    return eligible;
  }
  Tower.team = () => {
    const ids = [];
    for (const m of roster()) {
      if (m.hp != null && m.hp <= 0) continue;
      ids.push(m.uid);
      if (ids.length >= CONFIG.TEAM_SIZE) break;
    }
    return ids;
  };
  Tower.left = () => {
    let n = 0;
    for (const m of roster()) if (m.hp == null || m.hp > 0) n++;
    return n;
  };
}

// Match each closure independently so one local can be renamed even when
// other scopes reuse its old name. Whole closures include the helpers and
// export bindings that the tower substitutions rely on.
const towerShapes = {
  game: new Set([
    "6578d73840caa0906f2ca71b3d39b100ee10202f075a97e43780f058f70dc3bc",
    "712a8b7346ba51f3bbea8e266983cac30c958d16367abe86c6892d342cbfcf14",
    "877ecfb26f3d06f5c1529a6dfb7dbeeb3e60406cecf0c08112a4afe33b4733f8", // v0.6.292
  ]),
  adventure: new Set([
    "235fb31ad955069f93e2fcfc354e708da3e42ce2bc1517a4a5001f6908c6bded",
    "cf44eb02074a51531a13222eaa1eafe29fd1db711f0be18079f515920983cd62",
    "bb94d2fe67704000a8a8cf2003cd660e29defd85885ab9ff8340883f4134dc1e", // v0.6.292
  ]),
  tower: new Set(["dd3a6d74dd8b708d29494a4dff24c9346e47728fff721741c856ebaf8c443612"]),
};

function unique(source, pattern) {
  const matches = source.matchAll(pattern);
  const first = matches.next().value;
  return matches.next().done ? first : undefined;
}

function closure(source, start, end) {
  const open = unique(source, start);
  const close = unique(source, end);
  if (!open || !close || open.index >= close.index) return null;
  return source.slice(open.index, close.index).replace(/,\s*$/, ";");
}

function hooks(source, reviewed) {
  const gameCode = closure(source,
    /\bfunction\s*\(\s*\)\s*\{\s*const\s+[\w$]+\s*=\s*a\s*\.\s*CONFIG\s*,\s*[\w$]+\s*=\s*\{\}\s*;\s*for\s*\(\s*const\s+[\w$]+\s+of\s+a\s*\.\s*POKEDEX\b/g,
    /a\s*\.\s*Mega\s*=\s*function\b/g);
  const adventureCode = closure(source,
    /\bfunction\s*\(\s*\)\s*\{\s*const\s+[\w$]+\s*=\s*a\s*\.\s*CONFIG\s*,\s*[\w$]+\s*=\s*a\s*\.\s*STORY\s*,\s*[\w$]+\s*=\s*a\s*\.\s*Game\s*,\s*\{\s*rand\s*:/g,
    /a\s*\.\s*Underground\s*=\s*function\b/g);
  const towerCode = closure(source, /a\s*\.\s*Tower\s*=\s*function\b/g, /a\s*\.\s*CandyRun\s*=\s*function\b/g);
  if (!gameCode || !adventureCode || !towerCode) return null;
  if (!reviewed) {
    try {
      if (!towerShapes.game.has(fingerprintJavaScript("void " + gameCode)) ||
          !towerShapes.adventure.has(fingerprintJavaScript("void " + adventureCode)) ||
          !towerShapes.tower.has(fingerprintJavaScript(towerCode))) return null;
    } catch {
      return null;
    }
  }

  const game = unique(source, /a\s*\.\s*Game\s*=\s*\{/g);
  const state = /a\s*\.\s*Game\s*=\s*\{\s*get\s+S\s*\(\s*\)\s*\{\s*return\s+([A-Za-z_$][\w$]*)\s*\}/.exec(gameCode)?.[1];
  const stats = unique(gameCode, /\bstatsOf\s*:\s*([A-Za-z_$][\w$]*)\s*,/g)?.[1];
  const init = unique(adventureCode, /a\s*\.\s*Adventure\s*=\s*\{\s*ensure\s*:\s*([A-Za-z_$][\w$]*)\s*,/g)?.[1];
  if (!game || !state || !stats || !init || !gameCode.includes(game[0])) return null;
  const boot = unique(adventureCode, new RegExp("\\bfunction\\s+" + init.replaceAll("$", "\\$") +
    "\\s*\\(\\s*\\)\\s*\\{\\s*([A-Za-z_$][\\w$]*)\\.S\\.adv\\s*\\|\\|", "g"));
  const replay = unique(towerCode, /\bfunction\s+[\w$]+\s*\(\s*([\w$]+)\s*,\s*([\w$]+)\s*\)\s*\{\s*const\s+[\w$]+\s*=\s*new\s+Set\(\s*\1\.log\.flatMap/g);
  if (!boot || !replay || [boot[0], replay[0]].some(anchor => source.indexOf(anchor) !== source.lastIndexOf(anchor))) return null;
  return { stats, state, game: game[0], boot: boot[0], adventureGame: boot[1], record: replay[0], floor: replay[2] };
}

function memoMatchups(score) {
  const allies = new WeakMap();
  const opponents = new WeakMap();
  const scores = new Map();
  return (ally, foe) => {
    let entry = allies.get(ally);
    if (!entry || entry.id !== ally.id || entry.level !== ally.level || entry.rank !== ally.rank) {
      const key = [ally.uid, ally.id, ally.level, ally.rank].join("|");
      if (!scores.has(key)) scores.set(key, new Map());
      entry = { id: ally.id, level: ally.level, rank: ally.rank, values: scores.get(key) };
      allies.set(ally, entry);
    }
    let enemy = opponents.get(foe);
    if (!enemy || enemy.id !== foe.id) {
      const key = [foe.id, foe.level, foe.rank, foe.shiny, foe.statMult, foe.hpMult].join("|");
      enemy = { id: foe.id, key };
      opponents.set(foe, enemy);
    }
    let value = entry.values.get(enemy.key);
    if (value == null) {
      value = score(ally, foe);
      entry.values.set(enemy.key, value);
    }
    return value;
  };
}

function memoWeek(weekAt, game) {
  let time, week;
  return (at = game().time()) => {
    if (at !== time) {
      time = at;
      week = weekAt(at);
    }
    return week;
  };
}

function memoFloors(makeFloor, weekOf, copyArrays) {
  const floors = new Map();
  return (floor, week = weekOf()) => {
    let entry = floors.get(floor);
    if (entry?.week !== week) {
      entry = { week, value: makeFloor(floor, week) };
      floors.set(floor, entry);
    }
    const value = entry.value;
    // The current client publishes the descriptor and uses these arrays
    // in battle nodes. Preserve fresh arrays, including shiny stat bonuses.
    return copyArrays ? { ...value, theme: [...value.theme], team: value.team.map(row => [...row]) } : value;
  };
}

// These wider caches depend on additional battle and floor generation logic.
// The full client hash selects the tower bindings independently of other modes.
const reviewedBindings = new Map([
  ["a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca", { // v0.6.26
    score: "qa", team: "Ta(u,v,_e=[])", week: "Pa", game: "l", floor: "Ee", floorArgs: "Ca,La=Pa()",
    event: "lt", damage: "It", target: "_e",
  }],
  ["2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8", { // v0.6.27
    score: "La", team: "Ta(u,v,_e=[])", week: "Sa", game: "i", floor: "Ee", floorArgs: "Pa,qa=Sa()",
    event: "ct", damage: "It", target: "_e",
  }],
  ["34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919", { // v0.6.292
    score: "Oa", team: "qa(c,w,We=[])", week: "Ea", game: "l", floor: "ve", floorArgs: "Ma,ja=Ea()",
    event: "lt", damage: "Nt", target: "We",
  }],
]);

function optimizeReviewedClient(source, bindings) {
  const { score, team, week, game, floor, floorArgs, event, damage, target } = bindings;
  const matchups = `function ${team}{`;
  const floors = `function ${floor}(${floorArgs}){`;
  const hp = `hp:o.curHp(${target}),maxHp:o.maxHp(${target})`;
  const frame = `{...${event},...${damage},${hp}}`;
  const anchors = ["a.POKEDEX=", matchups, floors, frame];
  if (anchors.some(anchor => !source.includes(anchor) || source.indexOf(anchor) !== source.lastIndexOf(anchor))) return null;
  const common = commonBattleSource(source);
  if (!common || common === source) return null;
  return common
    .replace(frame, `Object.assign(${event},${damage},{${hp}})`)
    .replace(matchups, match => score + "=(" + memoMatchups + ")(" + score + ");" + match)
    .replace(floors, match => `${week}=(${memoWeek})(${week},${game});${floor}=(${memoFloors})(${floor},${week});${match}`);
}

function prependToFunction(source, anchor, statement) {
  const pos = anchor.indexOf("{") + 1;
  return source.replace(anchor, () => anchor.slice(0, pos) + statement + anchor.slice(pos));
}

const nativeFloorBindings = new Map([
  [REVIEWED_CLIENT_40, { anchor: "function E(bt,pa=qt()){const ha=Qe(O(", week: "qt" }],
  [REVIEWED_CLIENT_401, { anchor: "function E(yt,pa=Ht()){const ha=nt(P(", week: "Ht" }],
]);

export function towerSource(source, hash) {
  const nativeFloor = nativeFloorBindings.get(hash);
  if (nativeFloor) {
    const { anchor, week } = nativeFloor;
    if (!source.includes(anchor) || source.indexOf(anchor) !== source.lastIndexOf(anchor)) return source;
    // Keep battle decisions, reserve selection and the complete replay native.
    return source.replace(anchor, match =>
      week + "=(" + memoWeek + ")(" + week + ",x);E=(" + memoFloors + ")(E," + week + ",true);" + match);
  }
  const bindings = reviewedBindings.get(hash);
  const names = hooks(source, !!bindings);
  if (!names) return source;
  const { stats, state, game, boot, adventureGame, record, floor } = names;
  let prepared = bindings ? optimizeReviewedClient(source, bindings) : source;
  if (prepared == null) return source;
  prepared = prepared.replace(game, () =>
    `${stats}=(${memoStats})(${stats},()=>${state}.adv?.tower,${!!bindings});${game}`);

  // Adventure boot repeats story migrations. An active tower trial can reuse
  // its existing adventure state, and never consumes leaderboard replays.
  const adv = adventureGame + ".S.adv";
  prepared = prependToFunction(prepared, boot,
    `if(${adv}?.tower&&!${adv}.tower.kind&&${adventureGame}.S.tower?.run&&${adv}.nodes?.length)return ${adv};`);
  prepared = prependToFunction(prepared, record, `return {f:${floor},ko:[],hp:[],dr:[]};`);
  return "{const {Math,Object,Date,Array,Set,Map,String,Number}=globalThis;" + prepared +
    `(${speedUpSelection})(a);${bindings ? `(${cacheBattleMoves})(a,true);` : ""}}`;
}
