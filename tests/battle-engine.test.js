const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });

const save = { trainer: { since: 1234, id: 5678 } };

test("battle-engine：awayDice 与 fixedRoll 和客户端一致", () => {
  const rng = engine.awayDice(save, "under|0|plan");
  assert.deepEqual(
    Array.from({ length: 4 }, () => Number(rng().toFixed(12))),
    [0.325987056829, 0.822535808664, 0.609807419358, 0.231161731761],
  );
  assert.equal(Number(engine.fixedRoll(save, "away", "under|0|plan", 0).toFixed(12)), 0.837318876325);
});

test("battle-engine：伤害公式、最低 1、连击段数与最低威力", () => {
  const raw = ((2 * 100 / 5 + 2) * 80 * 300 / 200 / 50 + 2);
  assert.equal(
    engine.damage({ level: 100, power: 80, attack: 300, defense: 200, stab: 1.5, effectiveness: 2 }),
    Math.floor(raw * 1.5 * 2),
  );
  assert.equal(engine.damage({ level: 1, power: 1, attack: 1, defense: 9999, variation: 0 }), 1);
  assert.deepEqual(engine.hitPowers("double-kick", () => 0), [30, 30]);
  assert.deepEqual(engine.hitPowers("fury-attack", () => 0), [15, 15]);
  assert.equal(engine.hitPowers("tackle", () => 0), null);
  assert.equal(engine.minPower("fury-attack"), 30);
});

const team = [{ uid: "a", id: 6, level: 100 }, { uid: "b", id: 9, level: 100 }, { uid: "c", id: 65, level: 100 }];
const wild = { type: "wild", id: 1, level: 1, statMult: 1, floor: 1 };
const heal = { type: "heal", floor: 1 };
const wildStrong = { type: "wild", id: 445, level: 100, statMult: 50, floor: 1 };
const guard = { type: "guard", id: 445, level: 100, statMult: 50, floor: 1 };

test("battle-engine：野生胜利后推进到第 1 层", () => {
  const result = engine.simulateAdventure({
    save, team: [team[0]], nodes: [wild], floorAt: [1], camps: [], run: 0,
    rng: () => 0.5,
  });
  assert.equal(result.floors, 1);
  assert.equal(result.guards, 0);
  assert.equal(result.lost, null);
  assert.deepEqual(result.camps, []);
});

test("battle-engine：输给守卫时停在前一层，lost 为 guard", () => {
  const result = engine.simulateAdventure({
    save, team: [team[0]], nodes: [wild, heal, guard], floorAt: [1, 1, 1], camps: [], run: 0,
    rng: () => 0.5,
  });
  assert.equal(result.floors, 0);
  assert.equal(result.guards, 0);
  assert.equal(result.lost, "guard");
});

test("battle-engine：输给野怪时 lost 为 wild", () => {
  const result = engine.simulateAdventure({
    save, team: [{ uid: "weak", id: 129, level: 100 }], nodes: [wildStrong], floorAt: [1], camps: [], run: 0,
    rng: () => 0.5,
  });
  assert.equal(result.floors, 0);
  assert.equal(result.lost, "wild");
});

test("battle-engine：连击逐段暴击浮动与敌方倍率逐段应用", () => {
  const rng = () => 0.5;
  const result = engine.attack({
    attacker: { uid: "a", id: 106, level: 100 },
    defender: { uid: "b", id: 25, level: 100 },
    moveKey: "double-kick",
    rng,
    enemyMultiplier: 0.9,
  });
  assert.equal(result.hits.length, 2);
  const base = engine.damage({ level: 100, power: 30, attack: battle.statsOf({ id: 106, level: 100 }).atk, defense: battle.statsOf({ id: 25, level: 100 }).def, stab: 1.5, effectiveness: 1, levelGap: 1, critical: 1, variation: 0.925 });
  assert.equal(result.hits[0].d, Math.max(1, Math.round(base * 0.9)));
  assert.equal(result.damage, result.hits[0].d + result.hits[1].d);
});

test("battle-engine：夜间 Ghost/Dark 伤害 ×1.1", () => {
  const attacker = { uid: "a", id: 94, level: 100 };
  const defender = { uid: "b", id: 1, level: 100 };
  const day = engine.attack({ attacker, defender, moveKey: "shadow-ball", rng: () => 0.5 });
  const night = engine.attack({ attacker, defender, moveKey: "shadow-ball", rng: () => 0.5, night: true });
  assert.ok(night.damage > day.damage);
});

test("battle-engine：Ditto 用目标种族选招", () => {
  const move = engine.chooseMove(
    { uid: "d", id: 132, level: 100 },
    { uid: "p", id: 25, level: 100 },
    { side: "player", rng: () => 0.5 },
  );
  assert.ok(data.pokemon[25].learnAll.some(([, key]) => key === move.moveKey));
  assert.notEqual(move.moveKey, "transform");
});

test("battle-engine：状态招 30% 概率", () => {
  const statusMove = engine.chooseMove(
    { uid: "v", id: 3, level: 100 },
    { uid: "p", id: 25, level: 100 },
    { side: "player", rng: () => 0.29 },
  );
  assert.equal(statusMove.kind, "status");
});

test("battle-engine：状态招取最后一个可学的（Ps 覆盖写）", () => {
  // Pikachu learns Thunder Wave before Sweet Kiss; the client's Ps() keeps
  // overwriting its candidate, so the status roll resolves to Sweet Kiss.
  const mon = engine.chooseMove(
    { uid: "pika", id: 25, level: 100 },
    { uid: "foe", id: 15, level: 100 },
    { side: "player", rng: () => 0.29 },
  );
  assert.equal(mon.kind, "status");
  assert.equal(mon.moveKey, "sweet-kiss");
});

test("battle-engine：普通野生/守卫不优先斩杀，直接取最高评分", () => {
  // The client's tunnel battles take `An()/hn()` (highest score) for ordinary
  // foes. The theoretical-KO pick would choose Wing Attack here, while the
  // client keeps Ice Fang. Preferring the KO shifted every later random draw,
  // which is what left galleries/dark 7~10 floors off.
  const ally = { uid: "aerodactyl", id: 142, level: 100 };
  const foe = { uid: "garchomp", id: 445, level: 70 };
  const kill = engine.killMove(ally, foe, "player", false, new Map(), true);
  const pick = engine.chooseMove(ally, foe, { side: "player", rng: () => 0.99, night: false });
  assert.equal(kill.key, "wing-attack");
  assert.equal(pick.moveKey, "ice-fang");
});

test("battle-engine：击杀检查只优先高命中，不按伤害排序", () => {
  // The client's kill lookup keeps the first move that reaches the target's
  // HP and only replaces it for a higher accuracy. A 100% hit that is barely
  // lethal therefore beats a stronger low-accuracy move, and the chosen move
  // must come from that lookup rather than the highest score.
  const ally = { uid: "giratina", id: 487, level: 100 };
  const foe = { uid: "spiritomb", id: 442, level: 60 };
  const kill = engine.killMove(ally, foe, "player", false, new Map(), true);
  const pick = engine.chooseMove(ally, foe, { side: "player", rng: () => 0.99, night: false });
  assert.equal(kill.key, "shadow-sneak");
  assert.notEqual(pick.moveKey, "earth-power");
});

test("battle-engine：按对局选上场，不按队伍顺序", () => {
  const active = engine.chooseActive(
    [{ uid: "fire", id: 4, level: 100 }, { uid: "grass", id: 1, level: 100 }, { uid: "water", id: 7, level: 100 }],
    { uid: "e", id: 6, level: 100 },
  );
  assert.equal(active.uid, "water");
});

test("battle-engine：选上场只看对战快照，与当前 HP 无关（Jt 缓存键）", () => {
  // The client's Jt memo keys on uid|id|level|rank|foe and scores max HP, so a
  // damaged ally and a full one must rank identically.
  const team = [
    { uid: "a", id: 369, level: 100, hp: 726 },
    { uid: "b", id: 383, level: 100 },
    { uid: "c", id: 208, level: 100, hp: 1 },
  ];
  const foe = { uid: "e", id: 22, level: 56, statMult: 1 };
  const full = engine.chooseActive(team, foe);
  const hurt = engine.chooseActive(team.map((mon) => ({ ...mon, hp: 1 })), foe);
  assert.equal(full.uid, hurt.uid);
});

test("battle-engine：survival 不读当前 HP（Jt 只看 maxHp）", () => {
  // The client scores a Jt leg from a copy whose HP is irrelevant, so the move
  // picked for a nearly-fainted ally must equal the move picked at full HP.
  const foe = { uid: "e", id: 94, level: 63, statMult: 1 };
  const ally = { uid: "a", id: 248, level: 100 };
  const healthy = engine.survival(ally, foe, 500, false);
  const fainted = engine.survival({ ...ally, hp: 1 }, foe, 500, false);
  assert.ok(Math.abs(healthy - fainted) < 1e-9, `${healthy} vs ${fainted}`);
});

test("battle-engine：地下道野怪使用 ENEMY_DAMAGE.wild", () => {
  // Guards / wild foes hit at 0.85 in the tunnel; only trainers use 0.9.
  const team = [{ uid: "tank", id: 208, level: 100 }];
  const node = { type: "wild", id: 445, level: 100, statMult: 3, floor: 1 };
  const result = engine.simulateAdventure({
    save, team, nodes: [node], floorAt: [1], camps: [], run: 0, rng: () => 0.5,
  });
  assert.equal(result.lost, "wild");
});

test("battle-engine：状态命中上限与签名招", () => {
  assert.deepEqual(engine.statusEffect("flamethrower", () => 0.5), { status: "burn", chance: 10 });
  assert.deepEqual(engine.statusEffect("inferno", () => 0.5), { status: "burn", chance: 75 });
  assert.deepEqual(engine.statusEffect("sleep-powder", () => 0.5), { status: "sleep", chance: 75 });
  assert.equal(engine.statusEffect("tackle", () => 0.5), null);
});

test("battle-engine：状态免疫", () => {
  assert.equal(engine.canApplyStatus({ id: 6, level: 100 }, "burn"), false);
  assert.equal(engine.canApplyStatus({ id: 1, level: 100 }, "burn"), true);
  assert.equal(engine.canApplyStatus({ id: 16, level: 100 }, "poison"), true);
  assert.equal(engine.canApplyStatus({ id: 3, level: 100 }, "poison"), false);
  assert.equal(engine.canApplyStatus({ id: 87, level: 100 }, "freeze"), false);
});

test("battle-engine：状态抗性 per-target 首次 1，成功后才增长", () => {
  assert.equal(engine.statusResistFactor(0, "sleep"), 1);
  assert.equal(engine.statusResistFactor(1, "sleep"), 0.6);
  assert.equal(engine.statusResistFactor(10, "sleep"), 0.25);
  assert.equal(engine.statusResistFactor(10, "burn"), 1);
});

test("battle-engine：睡眠/冰冻/麻痹/混乱的回合处理", () => {
  const base = { mon: { id: 1, level: 100 }, hp: 100, status: "sleep", sleep: 1, bit: 0, confused: 0 };
  assert.deepEqual(engine.beforeAction(base, () => 0), { skip: true, selfHit: 0 });
  assert.equal(base.sleep, 0);
  assert.deepEqual(engine.beforeAction(base, () => 0), { skip: false, selfHit: 0 });
  assert.equal(base.status, null);

  const frozen = { ...base, status: "freeze", sleep: 0 };
  assert.equal(engine.beforeAction(frozen, () => 0.1).skip, false);
  assert.equal(frozen.status, null);
  const frozen2 = { ...base, status: "freeze", sleep: 0 };
  assert.equal(engine.beforeAction(frozen2, () => 0.9).skip, true);

  const para = { ...base, status: "paralysis", sleep: 0, bit: 0 };
  assert.equal(engine.beforeAction(para, () => 0.1).skip, true);
  assert.equal(para.bit, 1);

  const conf = { ...base, status: null, sleep: 0, confused: 3 };
  const hit = engine.beforeAction(conf, () => 0.1);
  assert.equal(hit.skip, true);
  assert.ok(hit.selfHit > 0);
  assert.equal(conf.confused, 2);
});

test("battle-engine：灼烧/中毒 DoT 与麻痹解除", () => {
  const state = { mon: { id: 1, level: 100 }, hp: 100, status: "burn", bit: 0, sleep: 0, confused: 0 };
  const tick = engine.tickStatus(state);
  assert.equal(tick.damage, Math.max(1, Math.floor(battle.maxHp(state.mon) / 8)));
  assert.equal(state.bit, 1);
  state.bit = 4;
  const last = engine.tickStatus(state);
  assert.equal(last.cleared, true);
  assert.equal(state.status, null);

  const para = { mon: { id: 1, level: 100 }, hp: 100, status: "paralysis", bit: 3, sleep: 0, confused: 0 };
  assert.equal(engine.tickStatus(para).cleared, true);
});

test("battle-engine：状态施加写入睡眠/混乱回合", () => {
  const state = { mon: { id: 1, level: 100 }, hp: 100, status: null, sleep: 0, bit: 9, confused: 0 };
  engine.inflictStatus(state, "sleep", () => 0);
  assert.equal(state.status, "sleep");
  assert.equal(state.sleep, 1);
  assert.equal(state.bit, 0);
  engine.inflictStatus(state, "confusion", () => 0.5);
  assert.equal(state.confused, 4);
});

test("battle-engine：地下道对手伤害用 ENEMY_DAMAGE.wild（0.85）", () => {
  // The live opponent hit is `Es(...) * ENEMY_DAMAGE[kind]`; the tunnel's
  // wild/guard nodes are kind "wild", so a battle that just barely kills the
  // ally at 0.85 would leave it alive at the old trainer 0.9 scale.
  const team = [{ uid: "x", id: 208, level: 100 }];
  const foe = { type: "wild", id: 143, level: 100, statMult: 2.2, floor: 1 };
  const fight = (mult) => {
    const saved = data.config.enemyDamage;
    data.config.enemyDamage = { wild: mult, trainer: mult };
    try {
      return engine.simulateAdventure({
        save, team, nodes: [foe], floorAt: [1], camps: [], run: 1, rng: () => 0.5,
      });
    } finally {
      data.config.enemyDamage = saved;
    }
  };
  const soft = fight(0.85);
  const hard = fight(1.2);
  // The heavier multiplier can never let the ally survive *longer*.
  assert.ok(hard.steps <= soft.steps, `${hard.steps} > ${soft.steps}`);
});

test("battle-engine：守卫战失败时层数停在守卫层之前、守卫数不增加", () => {
  // The tunnel only advances dn.node past a guard once it is won, so a loss
  // reports the floor of the previous node (the heal at 9) and keeps guards at
  // 0. The tail stays at floor 11 to keep maxFloor out of contention.
  const nodes = [
    { type: "wild", id: 10, level: 5, floor: 9 },
    { type: "guard", id: 143, level: 100, statMult: 50, floor: 10 },
    { type: "wild", id: 10, level: 5, floor: 11 },
  ];
  const result = engine.simulateAdventure({
    save, team: [{ uid: "t", id: 3, level: 100 }], nodes, floorAt: [9, 10, 11],
    camps: [], run: 1, rng: () => 0.5,
  });
  assert.equal(result.lost, "guard");
  assert.equal(result.floors, 9);
  assert.equal(result.guards, 0);
});

test("battle-engine：守卫是首个节点时失败，层数为 0", () => {
  const nodes = [
    { type: "guard", id: 143, level: 100, statMult: 50, floor: 10 },
    { type: "wild", id: 10, level: 5, floor: 11 },
  ];
  const result = engine.simulateAdventure({
    save, team: [{ uid: "t", id: 3, level: 100 }], nodes, floorAt: [10, 11],
    camps: [], run: 1, rng: () => 0.5,
  });
  assert.equal(result.lost, "guard");
  assert.equal(result.floors, 0);
  assert.equal(result.guards, 0);
});

test("battle-engine：状态抗性记在施法方，每个对手一条链", () => {
  // Rs(target, src, status) reads src.sr[target.uid]; Ns(src, target) bumps it.
  // The first attempt averages Gs() across EDGE_LANDS, later ones use the
  // source's counter. Two different foes must not share one counter.
  const attacker = { uid: "a", id: 25, level: 100 };
  const foeOne = { uid: "f1", id: 15, level: 100 };
  const foeTwo = { uid: "f2", id: 15, level: 100 };
  const state = { mon: attacker, sr: Object.create(null) };
  const gs = [1, 0.6, 0.36, 0.25, 0.25, 0.25].reduce((sum, value) => sum + value, 0) / 6;
  assert.equal(engine.statusResist(state, { mon: foeOne }, "paralysis"), gs);
  engine.recordStatusResist(state, { mon: foeOne }, "paralysis");
  assert.equal(engine.statusResist(state, { mon: foeOne }, "paralysis"), 0.6);
  assert.equal(engine.statusResist(state, { mon: foeTwo }, "paralysis"), gs);
  engine.recordStatusResist(state, { mon: foeOne }, "burn");
  assert.equal(engine.statusResist(state, { mon: foeOne }, "burn"), 1);
});
