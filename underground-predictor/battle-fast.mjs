import { battleShape } from "./battle-shape.mjs";

export const REVIEWED_CLIENT = "a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca";
export const CURRENT_REVIEWED_CLIENT = "9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b";
export const REVIEWED_CLIENT_401 = "95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336";
export const REVIEWED_CLIENT_40 = "279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b";
export const REVIEWED_CLIENT_354 = "a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f";
export const REVIEWED_CLIENT_313 = "ed54d3cde596c9e0a5de48061fb86935bd22705a10fcb1f356622d1901241d35";
export const REVIEWED_CLIENT_312 = "9c5cbb99cb575349c4c6c9294379e8af7a5bbe4e07877c6b74f3731ffe9d7a83";
export const REVIEWED_CLIENT_311 = "6a18c941ea91839108b61f8265e666a5a07daf7dd65d783c345e4c0da5f42d57";
export const REVIEWED_CLIENT_292 = "34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919";
const REVIEWED_CLIENT_027 = "2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8";
const nativeCombatShapes = new Set([
  "0181c122891eb7a5cfec80a35d8ccbd6f224412e180de8e53688d6bab7a3f507", // v0.6.401 ranked
  "00113a87b9c3a081684f861494dbc33466a3b33eafc06854ac8f6e50dbd70a2e", // v0.6.401 underground
  "a005bbdcd4a385097b4b994b403b1c6e75a1faea7a21d6e839275ff738af3507", // v0.6.40 ranked
  "cfa80fa9c1b3b5729b44f26531578db14c09de4d6974506090c7d13af94cdd27", // v0.6.40 underground
]);

const rankedShapes = new Set([
  "a9c95687fb66be6b0d00796395623c78e5301a2aa5fc4063e1897282670b60e3", // v0.6.354
  "c8a0edc4e83338f063be13d6243ae13f434755a83e683398f2ddaf69c1e55f3e", // v0.6.35
  "1a5451f8bb410a480b567d24d8c16cae6c54f670884d327aa05dfb23ac74162e", // v0.6.342
  "38bc1d08d7997ab37245e2ed07273f5b3dbbc2315678b1eac7b88f66819040fd", // v0.6.313
  "93276780819b1529fa913665dbaac18a4cbf14eafa4e71deb96e68e4d6f52760", // v0.6.311
  "2138bfc0a82a3b0fb76c7a603781c69af87915e32a33934f8334c20201c10691", // v0.6.292
  "2d68af8853a5db2d589741ff6f65c1faa69f233f1afe416e8e7c6b09e819799a", // v0.6.27
  "25cc3f70550e104a64962374236b74d71e9b4004a0d26660e1e124ed2e0c0295", // v0.6.26
]);
const undergroundShapes = new Set([
  "688ac24ba907f9e07ec479265d5b8452ad6826b1db5510813f0b0a2e18228a73", // v0.6.354
  "2cf792b573153bba5be70fcc4db3c1856ac0bb84e7d4d9ee6cb92d3110519a4a", // v0.6.35
  "5efbfaf587bd4696ee5802cc78f86618e5f5a712e621267edaffe77a9ff51118", // v0.6.342
  "b6e695b33f000bdc18f9d85517eea785fe28ccf912a0d5347aa47e111e639875", // v0.6.313
  "5ba586732ca10205557ed5fb11c5ee7658fc379826151917576d7fcf2e37bb4a", // v0.6.311
  "dbc03fa0d3c0f47615abce17e4b72edf054eb1ec18f58615d0031e035c568629", // v0.6.292
  "ef2d70aebc7708663bbc2c6469fab77165e2e4e3e7baab7516109d296d84f55b", // v0.6.27
  "8236a5d40ad6e8ea5e4a953b55a3293e2aadf7a48bd4784a99a16616308e5599", // v0.6.26
]);

export function memoStats(stats, active, shared) {
  const memo = new WeakMap();
  return (member, raw) => {
    if (raw || !active()) return stats(member, raw);
    let entry = memo.get(member);
    if (
      !entry ||
      entry.id !== member.id ||
      entry.level !== member.level ||
      entry.rank !== member.rank ||
      entry.shiny !== member.shiny ||
      entry.sb !== member.sb ||
      entry.taste !== member.taste ||
      entry.mult !== member.statMult
    ) {
      entry = {
        id: member.id,
        level: member.level,
        rank: member.rank,
        shiny: member.shiny,
        sb: member.sb,
        taste: member.taste,
        mult: member.statMult,
        value: stats(member, raw),
      };
      memo.set(member, entry);
    }
    return shared ? entry.value : { ...entry.value };
  };
}

export function cacheBattleMoves({ Game, WEATHER }, towerOnly) {
  const learn = Game.learnOf;
  const moves = new WeakMap();
  Game.learnOf = mon => {
    let entry = moves.get(mon);
    if (!entry || entry.id !== mon.id || entry.level !== mon.level || entry.ban !== mon.ban) {
      entry = { id: mon.id, level: mon.level, ban: mon.ban, value: learn(mon) };
      moves.set(mon, entry);
    }
    return entry.value;
  };
  const damage = WEATHER.damageMult;
  const modifiers = new WeakMap();
  WEATHER.damageMult = (node, type) => {
    if (!node || (towerOnly && !node.tower)) return damage(node, type);
    let values = modifiers.get(node);
    if (!values) modifiers.set(node, values = Object.create(null));
    return values[type] ??= damage(node, type);
  };
}

function cacheMoveValues({ Game, CONFIG }, dynamicPower) {
  const hpPower = dynamicPower && CONFIG.POWER_HP;
  const conditionalPower = dynamicPower && CONFIG.POWER_IF;
  for (const prop of ["movePower", "moveAcc", "minPower"]) {
    const calculate = Game[prop];
    const normal = Object.create(null);
    const custom = Object.create(null);
    Game[prop] = (id, mon) => hpPower?.[id] || conditionalPower?.[id]
      ? calculate(id, mon)
      : (mon?.learn ? custom : normal)[id] ??= calculate(id, mon);
  }
}

function indexRoster() {
  let roster, positions;
  return (mons, uid) => {
    if (mons.length < 12) return mons.find(member => member.uid === uid);
    if (mons !== roster) {
      roster = mons;
      positions = new Map();
      for (let index = mons.length - 1; index >= 0; index--) positions.set(mons[index].uid, index);
    }
    const member = mons[positions.get(uid)];
    if (member && member.uid === uid) return member;
    const index = mons.findIndex(mon => mon.uid === uid);
    if (index < 0) return undefined;
    positions.set(uid, index);
    return mons[index];
  };
}

export function commonBattleSource(source) {
  return source.replace("a.POKEDEX=", "a=Object.create(a,Object.getOwnPropertyDescriptors(yl));a.POKEDEX=")
    .replace("{...lt,...It,hp:o.curHp(_e),maxHp:o.maxHp(_e)}", "Object.assign(lt,It,{hp:o.curHp(_e),maxHp:o.maxHp(_e)})")
    .replace("{...ct,...It,hp:o.curHp(_e),maxHp:o.maxHp(_e)}", "Object.assign(ct,It,{hp:o.curHp(_e),maxHp:o.maxHp(_e)})")
    + "(" + cacheMoveValues + ")(a);";
}

// These anchors are for exact SHA-256 builds, which load in several
// workers. Repacked clients always use the scoped AST and its source positions.
const reviewedBindings = new Map([
  [REVIEWED_CLIENT_401, {
    game: "S", capBinding: "Mn",
    step: "Zo", init: "nt()", adv: "R", state: "E", uid: "n",
    frame: "Ea", log: "kn", foe: "ot", stats: "zt", config: "s",
    cap: "Math.min(La(n),ka?(ka[n.uid]??=n.level)+s.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_40, {
    game: "S", capBinding: "Dn",
    step: "Qo", init: "Qe()", adv: "R", state: "E", uid: "M",
    frame: "Ea", log: "vn", foe: "nt", stats: "Bt", config: "n",
    cap: "Math.min(Ca(M),La?(La[M.uid]??=M.level)+n.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_354, {
    game: "n", capBinding: "Ke",
    step: "Yn", init: "U()", adv: "u", state: "l", uid: "o",
    frame: "ka", log: "as", foe: "Je", stats: "Xe", config: "a",
    cap: "Math.min(ia(o),Yt?(Yt[o.uid]??=o.level)+a.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [CURRENT_REVIEWED_CLIENT, {
    registry: "xl", game: "o", capBinding: "at",
    step: "io", init: "Rt()", adv: "c", state: "p", find: "xe", uid: "m",
    frame: "wa", log: "Wa", foe: "Ve", stats: "ga", config: "a",
    cap: "Math.min(wr(m),Vo?(Vo[m.uid]??=m.level)+a.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_313, {
    registry: "kl", game: "n", capBinding: "So",
    step: "Bn", init: "La()", adv: "l", state: "k", find: "Ee", uid: "g",
    frame: "kt", log: "Qt", foe: "ea", stats: "Ze", config: "t",
    cap: "Math.min(zo(g),mo?(mo[g.uid]??=g.level)+t.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_312, {
    registry: "kl", game: "n", capBinding: "xo",
    step: "Ln", init: "Da()", adv: "l", state: "b", find: "Pe", uid: "g",
    frame: "kt", log: "Vt", foe: "We", stats: "Je", config: "t",
    cap: "Math.min(Oo(g),io?(io[g.uid]??=g.level)+t.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_311, {
    registry: "kl", game: "n", capBinding: "Mo",
    step: "Ln", init: "Da()", adv: "l", state: "k", find: "Pe", uid: "g",
    frame: "kt", log: "Vt", foe: "Ke", stats: "Ze", config: "t",
    cap: "Math.min(Ao(g),io?(io[g.uid]??=g.level)+t.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_292, {
    step: "yn", init: "Ea()", adv: "c", state: "d", find: "Me", uid: "h",
    frame: "lt", log: "Nt", foe: "We", stats: "Na", config: "s",
    cap: "Math.min(Vs(h),Gs?(Gs[h.uid]??=h.level)+s.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT_027, {
    step: "Ss", init: "Sa()", adv: "u", state: "p", find: "Se", uid: "g",
    frame: "ct", log: "It", foe: "_e", stats: "Fa", config: "t",
    cap: "Math.min(Ys(g),zs?(zs[g.uid]??=g.level)+t.OFFLINE_MAX_LEVELS:1/0)",
  }],
  [REVIEWED_CLIENT, {
    step: "Ms", init: "Pa()", adv: "u", state: "p", find: "Se", uid: "g",
    frame: "lt", log: "It", foe: "_e", stats: "Ba", config: "t",
    cap: "Math.min(Xs(g),Fs?(Fs[g.uid]??=g.level)+t.OFFLINE_MAX_LEVELS:1/0)",
  }],
]);

function reviewedHooks(source, bindings, namespace, ranked) {
  const { step, init, adv, state, find: member, uid, frame: base, log, foe, stats, config, cap: capText,
    registry = "yl", game = "o", capBinding = "Hs" } = bindings;
  const one = anchor => {
    const start = source.indexOf(anchor);
    if (start < 0 || start !== source.lastIndexOf(anchor)) throw new Error("Missing or ambiguous battle anchor");
    return start;
  };
  const bootHead = `function ${step}(){const ${adv}=${init};`;
  const before = one(bootHead);
  const start = before + bootHead.indexOf(init);
  let roster = null;
  if (member) {
    const mons = `${state}.mons`;
    const find = `${mons}.find(${member}=>${member}.uid===${uid})`;
    const start = one(find + `||${namespace}.Raids?.allyMon(${uid})`);
    roster = { start, end: start + find.length, mons, uid };
  }
  const fields = `hp:${game}.curHp(${foe}),maxHp:${game}.maxHp(${foe})`;
  const frameText = `{...${base},...${log},${fields}}`;
  const frame = one(frameText);
  const hooks = {
    registry,
    boot: { start, end: start + init.length, before, init, after: before + bootHead.length, state: adv, game },
    roster,
    keepProxy: !roster,
    frame: { start: frame, end: frame + frameText.length, base, log, fields },
  };
  if (!ranked) {
    const capHead = `${capBinding}=${uid}=>`;
    const cap = one(capHead + capText) + capHead.length;
    hooks.cap = { start: cap, end: cap + capText.length, original: capText, mon: uid, config };
    hooks.stats = { before: one(namespace + ".Game={"), name: stats, state };
  }
  return hooks;
}

function applyBattleHooks(source, hooks, prefix, namespace, ranked, nativeCombatCaches) {
  const { boot, roster, frame, registry, keepProxy, cap, stats } = hooks;
  const fresh = stem => {
    let name = stem;
    while (hooks.names?.has(name) || prefix.includes(name) || source.includes(name)) name += "$";
    return name;
  };
  const lookup = fresh("__simLookupRoster");
  const ready = fresh("__simReadyNodes");
  const assign = fresh("__simAssign");
  const memo = fresh("__simMemoStats");
  const adv = boot.game + ".S.adv";
  const match = ranked ? adv + "?.battle&&" + adv + ".nodes?.length" : adv + "?.nodes?.length&&" + adv + ".nodes===" + ready;
  const edits = [
    [boot.start, boot.end, "(" + match + "?" + adv + ":" + boot.init + ")"],
    [frame.start, frame.end, assign + "(" + frame.base + "," + frame.log + ",{ " + frame.fields + "})"],
  ];
  if (roster) edits.push([roster.start, roster.end, lookup + "(" + roster.mons + "," + roster.uid + ")"]);
  if (!ranked) {
    const limit = cap.config + ".MAX_LEVEL";
    edits.push(
      [boot.before, boot.before, "let " + ready + ";"],
      [boot.after, boot.after, ";" + ready + "=" + boot.state + ".nodes;"],
      [cap.start, cap.end, cap.mon + ".level>=" + limit + "?" + limit + ":" + cap.original],
    );
    if (!nativeCombatCaches) {
      edits.push([stats.before, stats.before, stats.name + "=" + memo + "(" + stats.name + ",()=>" + stats.state + ".adv?.battle,true);"]);
    }
  }
  let last = source.length;
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0])) {
    if (start < 0 || end < start || end > last) throw new Error("Overlapping or incomplete battle anchors");
    source = source.slice(0, start) + text + source.slice(end);
    last = start;
  }
  return "{const {Math,Object,Date,Array,Set,Map,String,Number}=globalThis;"
    + (keepProxy ? "" : namespace + "=Object.create(" + namespace + ",Object.getOwnPropertyDescriptors(" + registry + "));")
    + "const " + assign + "=Object.assign;"
    + (roster ? "const " + lookup + "=(" + indexRoster + ")();" : "")
    + (ranked || nativeCombatCaches ? "" : "const " + memo + "=" + memoStats + ";") + source + "\nvoid 0;"
    + "(" + cacheMoveValues + ")(" + namespace + "," + nativeCombatCaches + ");"
    + (ranked || nativeCombatCaches ? "" : "(" + cacheBattleMoves + ")(" + namespace + ",false);") + "}";
}

let cachedPatch;
export function battleSource(source, hash, ranked, { prefix = "", namespace = "a" } = {}) {
  const bindings = reviewedBindings.get(hash);
  if (!bindings && !prefix) return source;
  if (cachedPatch?.hash === hash && cachedPatch.ranked === ranked && cachedPatch.source === source && cachedPatch.prefix === prefix) {
    return cachedPatch.prepared;
  }
  let prepared = source;
  try {
    const hooks = bindings ? reviewedHooks(source, bindings, namespace, ranked) : battleShape(prefix, source, namespace, ranked);
    // The client now caches attacks and weather itself. Keep the native
    // stat calculation for owned Arceus forms and shiny collection bonuses.
    const nativeCombatCaches = hash === REVIEWED_CLIENT_40 || hash === REVIEWED_CLIENT_401
      || nativeCombatShapes.has(hooks.hash);
    if (nativeCombatCaches || bindings || (ranked ? rankedShapes : undergroundShapes).has(hooks.hash)) {
      prepared = applyBattleHooks(source, hooks, prefix, namespace, ranked, nativeCombatCaches);
    }
  } catch {
    // Unreviewed logic and incomplete anchors both keep the stock client.
  }
  cachedPatch = { hash, ranked, source, prefix, prepared };
  return prepared;
}
