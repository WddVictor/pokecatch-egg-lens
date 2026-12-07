# Underground Full Battle Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the approximate underground simulation with a faithful, deterministic port of the client's Adventure battle subset, matching the saved `under.slots[].res` for 100-level teams.

**Architecture:** New `battle-engine.js` owns RNG, damage/hit/status/queue/battle/step logic; `underground.js` owns theme pools, plan/nodes and recommendation; `content.js` wires them. Data constants are extracted from the client into `battle-data.js`. Validation uses the three current 100-level slots in the gitignored `dev/local/under-save.json`.

**Tech Stack:** Node 22 test runner, vanilla ES2020 content scripts, UMD modules, no build step.

**Spec:** `docs/superpowers/specs/2026-12-07-underground-battle-engine-design.md`

## Global Constraints

- Zero build; add `battle-engine.js` to `manifest.json` after `battle-model.js` and before `underground.js`.
- Runtime is read-only: no network, no save writes, no game API calls.
- `dev/local/` and `dev/local/under-save.json` are gitignored and must never be committed.
- v1 is 100-level only: no XP/level-up path, no level curves; `underground.eligible` returns only level 100.
- Acceptance is `floors`, `guards`, `camps`, `lost` for the three current slots; `loot/at/hp/xp` are out of scope.
- Tests run with `TZ=Asia/Shanghai node --test tests/*.test.js`.
- Extension version is `0.14.0`.
- Do not add `Co-Authored-By` trailers to commits (user global instruction).

## Review Focus

1. **Night Ghost/Dark multiplier** — a slot sent after 20:00 gets ×1.1 on Ghost/Dark damage and on `tn` move scoring. A daytime-only fixture will not catch a missing multiplier; Task 4 pins `engine.attack({night:true})` and Task 5 uses it in the battle loop.
2. **Guard loss** — losing to a guard must leave `floors` at the previous value, set `lost:"guard"`, and not count the guard. A wild-only test will not catch it; Task 3 pins a wild→heal→guard loss sequence.
3. **Status move 30% and per-target `sr`** — status moves are chosen with `STATUS_MOVE_CHANCE`, and sleep/freeze/paralysis resistance uses `sr[uid]` starting at 1, incrementing only on success. A damage-only test will not catch it; Task 5 pins the pure helpers and Task 8 exercises it.
4. **Start floor** — a slot with `slot.from > 1` must not consume plan RNG below the start and must map the first node to that floor. A start=1 fixture will not catch it; Task 6 pins a start=50 plan.
5. **Non-combat RNG draws** — `makeMon` uid, target selection, and the trainer-victory casino draw each consume one fight RNG value. If any is missed, every later battle desyncs. Task 4 pins `chooseActive` and Task 8 pins all three slots; do not remove a draw to make a test pass.

---

### Task 1: Extract battle constants, status metadata, night and casino data

**Files:**
- Modify: `dev/extract-battle-data.cjs`
- Regenerate: `battle-data.js`
- Modify: `tests/battle-data.test.js`

**Interfaces:**
- Produces:
  - `data.config.critChance: number`, `critMult: number`, `levelGap: number`
  - `data.config.enemyDamage: { wild: number, trainer: number, static: number }`
  - `data.config.statusFx: { STAT: Record<string,[string,number]>, DOT_TURNS: number, PARA_TURNS: number }`
  - `data.config.statusResist: { STEP: number, FLOOR: number, ON: string[] }`
  - `data.config.fullParaChance`, `thawChance`, `confusionSelfHit`, `statusMoveChance`, `maxRounds`, `stallRounds`
  - `data.config.coinsTrainerChance: number`
  - `data.statusMeta: { caps: { status: 75, damaging: 30, signature: 75 }, signature: string[], immunities: Record<string,string[]> }`
  - `data.nightDamage: { ghost: 1.1, dark: 1.1 }`
  - `data.casinos: Array<{ regions: string[], after: string }>`

- [ ] **Step 1: Write the failing data test**

Append to `tests/battle-data.test.js`:

```js
test("battle-data：战斗引擎常量、状态与夜间/赌场数据", () => {
  assert.equal(data.config.critChance, 1 / 24);
  assert.equal(data.config.critMult, 1.5);
  assert.equal(data.config.levelGap, 1.06);
  assert.equal(data.config.enemyDamage.trainer, 0.9);
  assert.equal(data.config.fullParaChance, 0.25);
  assert.equal(data.config.thawChance, 0.2);
  assert.equal(data.config.confusionSelfHit, 0.33);
  assert.equal(data.config.statusMoveChance, 0.3);
  assert.equal(data.config.maxRounds, 200);
  assert.equal(data.config.stallRounds, 8);
  assert.deepEqual(data.config.statusResist.ON, ["sleep", "freeze", "paralysis"]);
  assert.equal(data.config.statusFx.DOT_TURNS, 5);
  assert.deepEqual(data.statusMeta.caps, { status: 75, damaging: 30, signature: 75 });
  assert.ok(data.statusMeta.signature.includes("inferno"));
  assert.deepEqual(data.statusMeta.immunities.burn, ["fire"]);
  assert.deepEqual(data.nightDamage, { ghost: 1.1, dark: 1.1 });
  assert.equal(data.config.coinsTrainerChance, 0);
  assert.ok(data.casinos.some((row) => row.regions.includes("unova") && row.after === "Volt"));
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: FAIL with `undefined` / missing keys.

- [ ] **Step 3: Extend the extractor**

In `dev/extract-battle-data.cjs`, add literal/eval extracts near the existing config constants:

```js
const critChance = extract(client, "CRIT_CHANCE:", { offset: "CRIT_CHANCE:".length, eval: true });
const enemyDamage = extract(client, "ENEMY_DAMAGE:", { offset: "ENEMY_DAMAGE:".length, eval: true });
const statusFx = extract(client, "STATUS_FX:", { offset: "STATUS_FX:".length, eval: true });
const statusResist = extract(client, "STATUS_RESIST:", { offset: "STATUS_RESIST:".length, eval: true });
const nightDamage = extract(client, "NIGHT_DAMAGE:", { offset: "NIGHT_DAMAGE:".length, eval: true });
const statusCaps = extract(client, "na={status:75", { offset: "na=".length, eval: true });
const statusSignature = extract(client, 'K=new Set(["spore"', { offset: "K=new Set(".length });
const statusImmunities = extract(client, 'h={burn:["fire"]', { offset: "h=".length });
const casinos = extract(client, "CASINOS:[", { offset: "CASINOS:".length, eval: true })
  .map(({ regions, after }) => ({ regions, after }));
```

Add to the `config` object:

```js
critChance,
critMult: number(client, "CRIT_MULT:"),
levelGap: number(client, "LEVEL_GAP:"),
enemyDamage,
statusFx,
statusResist,
fullParaChance: number(client, "FULL_PARA_CHANCE:"),
thawChance: number(client, "THAW_CHANCE:"),
confusionSelfHit: number(client, "CONFUSION_SELF_HIT:"),
statusMoveChance: number(client, "STATUS_MOVE_CHANCE:"),
maxRounds: number(client, "MAX_ROUNDS:"),
stallRounds: number(client, "STALL_ROUNDS:"),
coinsTrainerChance: extract(client, "COINS:{trainerChance:", { offset: "COINS:{trainerChance:".length }),
```

Add to the output object:

```js
statusMeta: { caps: statusCaps, signature: statusSignature, immunities: statusImmunities },
nightDamage,
casinos,
```

Note: `number()` only handles numeric literals; if `CRIT_CHANCE` is `1/24`, use the `extract(..., { eval: true })` value and assert it in the test.

- [ ] **Step 4: Regenerate `battle-data.js`**

```bash
node --expose-internals dev/extract-battle-data.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > battle-data.js.tmp
mv battle-data.js.tmp battle-data.js
```

- [ ] **Step 5: Run the data test**

Run: `TZ=Asia/Shanghai node --test tests/battle-data.test.js`
Expected: PASS. If `statusCaps`/`statusSignature` markers are ambiguous, inspect the `a.STATUS` function around `na={status:75` and adjust the marker; do not hardcode values.

- [ ] **Step 6: Commit**

```bash
git add dev/extract-battle-data.cjs battle-data.js tests/battle-data.test.js
git commit -m "feat: extract battle engine constants and status metadata"
```

---

### Task 2: Add `battle-engine.js` RNG and pure damage helpers

**Files:**
- Create: `battle-engine.js`
- Create: `tests/battle-engine.test.js`

**Interfaces:**
- `create({ data, battle }) -> Engine`
- `engine.awayDice(save, key) -> () => number`
- `engine.fixedRoll(save, kind, key, index = 0) -> number`
- `engine.damage({ level, power, attack, defense, stab = 1, effectiveness = 1, levelGap = 1, critical = 1, variation = 1 }) -> number`
- `engine.hitPowers(key, rng) -> number[] | null`
- `engine.minPower(key) -> number`

- [ ] **Step 1: Write the failing helper tests**

Create `tests/battle-engine.test.js`:

```js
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: FAIL with `Cannot find module '../battle-engine.js'`.

- [ ] **Step 3: Create `battle-engine.js` with the helpers**

Use the same UMD wrapper as the other modules:

```js
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchBattleEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function create({ data, battle }) {
    // mlen, fixedRoll, awayDice copied from the client formula
    // damage, hitPowers, minPower
    return { awayDice, fixedRoll, damage, hitPowers, minPower };
  }
  return { create };
});
```

Implement exactly:

- `mlen` and `fixedRoll`: copy the implementation already in `underground.js` (`hash`/`mlen` + trainer seed; `fixedRoll = mlen(seed|kind|key|index)`).
- `awayDice`: copy the four-word xorshift implementation from `underground.js`.
- `damage`: `Math.max(1, Math.floor(((2*level/5+2) * power * attack / Math.max(1, defense) / 50 + 2) * stab * effectiveness * levelGap * critical * variation))`.
- `hitPowers(key, rng)`: `multiHit` null → null; array → copy; `"2-5"` → count from `multiHitOdds` with one `rng()` draw, `Array(count).fill(move.power)`; number → `Array(number).fill(move.power)`.
- `minPower(key)`: `multiHit[key] === "2-5" ? 2 * move.power : battle.movePower(key)`.

- [ ] **Step 4: Run the helper tests**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add battle-engine.js tests/battle-engine.test.js
git commit -m "feat: add battle engine rng and damage helpers"
```

---

### Task 3: Add the Adventure node/battle loop

**Files:**
- Modify: `battle-engine.js`
- Modify: `tests/battle-engine.test.js`

**Interfaces:**
- `engine.simulateAdventure({ save, team, nodes, floorAt, camps, run, night = false, casinoUnlocked = false, rng }) -> { floors, guards, camps, lost, steps }`
- `team`: `mon[]`, slot order; engine copies and starts each at `battle.maxHp(mon)`.
- `nodes`: `Array<{ type: "wild"|"guard"|"heal", id?, level?, statMult?, floor }>`
- `floorAt`: `number[]`, parallel to `nodes`.
- `camps`: `number[]`, random camp floors.
- `rng`: optional `() => number`; default `awayDice(save, 'under|' + run + '|fight')`.

- [ ] **Step 1: Write the failing loop tests**

Append:

```js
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
    rng: () => 0.99,
  });
  assert.equal(result.floors, 0);
  assert.equal(result.guards, 0);
  assert.equal(result.lost, "guard");
});

test("battle-engine：输给野怪时 lost 为 wild", () => {
  const result = engine.simulateAdventure({
    save, team: [{ uid: "weak", id: 129, level: 100 }], nodes: [wildStrong], floorAt: [1], camps: [], run: 0,
    rng: () => 0.99,
  });
  assert.equal(result.floors, 0);
  assert.equal(result.lost, "wild");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: FAIL with `engine.simulateAdventure is not a function`.

- [ ] **Step 3: Implement the node/battle skeleton**

In `battle-engine.js`:

- Copy team states: `{ mon, hp: battle.maxHp(mon), status: null, sleep: 0, bit: 0, confused: 0 }`; do not mutate input.
- `shuffle(states, rng)` with Fisher–Yates (2 draws for 3).
- `makeEnemy(node)`:
  - Consume one `rng()` for the `makeMon` uid draw.
  - Return `{ mon: { uid: "e" + counter, id: node.id, level: node.level, statMult: node.statMult || 1 }, hp: battle.maxHp(enemyMon) }`; use `battle.maxHp`.
- Loop `node = 0; floors = 0; guards = 0; lost = null; steps = 0`:
  - Shuffle team before each node (the client does this when no battle).
  - `heal`: set every state HP to `battle.maxHp`, clear status fields; `node++`; update `floors`.
  - `wild`/`guard`: `makeEnemy`; run a simple battle loop:
    - Active = first alive team state (Task 4 replaces with matchup selection).
    - Queue = `[active, enemy]` ordered by speed (paralysis 0.25); tie → one `rng()`.
    - On each action: choose `battle.bestMoveAgainst(attacker, defender types)`; call `engine.damage` with STAB/eff/level gap/crit/variation; apply enemy multiplier `data.config.enemyDamage.trainer` for enemy attacks; subtract; check KO.
    - Victory: if guard, `guards++`; `node++`; `floors = node < floorAt.length ? floorAt[node] - 1 : floorAt[floorAt.length - 1]`; break.
    - Defeat: `lost = current.type === "guard" ? "guard" : "wild"`; break outer.
  - `steps++` per node/action.
- At the end: `camps = camps.filter((floor) => floor <= floors + 1)`.

- [ ] **Step 4: Run the loop tests**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: PASS. If the weak Magikarp test wins, adjust only the test's team/enemy; do not change damage.

- [ ] **Step 5: Commit**

```bash
git add battle-engine.js tests/battle-engine.test.js
git commit -m "feat: add adventure node and battle loop"
```

---

### Task 4: Port exact attack, move selection, queue, Ditto and non-combat draws

**Files:**
- Modify: `battle-engine.js`
- Modify: `tests/battle-engine.test.js`

**Interfaces:**
- `engine.attack({ attacker, defender, moveKey, rng, enemyMultiplier = 1, night = false }) -> { move, hits, damage, crit, eff, miss, nothing }`
- `engine.chooseMove(attacker, defender, { side = "player", rng, night = false }) -> { kind: "attack"|"status", moveKey }`
- `engine.chooseActive(team, enemy) -> mon`
- `engine.simulateAdventure` uses these; it must consume the target draw before `chooseMove`:
  - player: one `rng()` per enemy (1 in 1v1)
  - enemy: one `rng()` per action for the pick, even with one target
  - `makeEnemy`: one `rng()` for uid
  - trainer victory: if `casinoUnlocked`, one `rng()` for `na() < COINS.trainerChance`

- [ ] **Step 1: Write the failing attack/selection tests**

Append:

```js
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

test("battle-engine：按对局选上场，不按队伍顺序", () => {
  const active = engine.chooseActive(
    [{ uid: "fire", id: 4, level: 100 }, { uid: "grass", id: 1, level: 100 }, { uid: "water", id: 7, level: 100 }],
    { uid: "e", id: 6, level: 100 },
  );
  assert.equal(active.uid, "water");
});
```

Use the actual move key for a Ghost move available to Gengar (`shadow-ball`) and the actual stats from `battle.statsOf`; if the chosen move differs, adjust the fixture mon, not the assertions.

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: FAIL with `engine.attack is not a function` / selection missing.

- [ ] **Step 3: Implement the exact path**

Follow spec §8.3–8.4 and §8.7:

- `chooseMove`:
  - `Vn` kill check first: iterate `learnAll` ≤ level, not blacklist, power > 0, type eff ≠ 0; `bs = damage(..., minPower, eff, crit=false, variation=.85)`; if `(side==="player" ? bs : max(1, round(bs*enemyDamage))) < curHp(defender)` continue; choose highest acc, then power.
  - If none and a status move exists (`statusMoves[key]` and `move.power<=0` and `canApplyStatus` and type eff ≠ 0): keep the last eligible; if `rng() < statusMoveChance`, return `{kind:"status", moveKey}`.
  - Otherwise `tn` best score: use level stats with status stat multipliers, STAB, type eff clamped, acc, night multiplier; first tie wins.
  - Fallback `battle.bestMoveAgainst`; if no move, `struggle`.
- `attack`:
  - Accuracy draw unless the attacker's miss-protection flag is set; on miss set it, on the next attack skip the accuracy draw and clear it.
  - Type eff via `battle.typeMultiplier` clamped to `[typeEffMin, typeEffMax]`; 0 → no damage.
  - `hitPowers`; per hit crit draw (`< critChance`), variation draw (`.85 + .15*rng`), `engine.damage`; apply `enemyMultiplier` per hit with `max(1, round(...))`.
  - STAB 1.5, level gap `levelGap ** (attackerLevel - defenderLevel)`, night ×1.1 for ghost/dark.
- `chooseActive`: score each alive mon against the enemy with `Jt` (sanitize status; `tn` best move; `damage(..., crit=false, variation=.925) * acc/100`; if damage 0 → 1000; `log2` ratio); sort by score desc, then original team index.
- `simulateAdventure`:
  - Replace the Task 3 simple active/queue/attack with `chooseActive`, `chooseMove`, `attack`.
  - Consume the target draw before `chooseMove`: player `rng()`; enemy `rng()`.
  - Consume the uid draw in `makeEnemy`; consume the casino draw on trainer victory if `casinoUnlocked`.
  - Queue refill: `turn++`, `calm++`; if `calm > stallRounds || turn > maxRounds`, resolve per spec §8.2: player HP fraction > enemy → normal victory for normal enemies; otherwise trainer flee; both advance the node and never produce `defeat`. Reset `calm` on any damage.
  - Keep the plan's RNG order; do not add draws for immunity/miss/KO.

- [ ] **Step 4: Run the tests**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add battle-engine.js tests/battle-engine.test.js
git commit -m "feat: port exact move selection and attack resolution"
```

---

### Task 5: Port the status system

**Files:**
- Modify: `battle-engine.js`
- Modify: `tests/battle-engine.test.js`

**Interfaces:**
- `engine.statusEffect(moveKey, rng) -> { status: string, chance: number } | null`
- `engine.canApplyStatus(mon, status) -> boolean`
- `engine.statusResistFactor(sr, status) -> number`
- `simulateAdventure` handles sleep/freeze/paralysis/confusion/burn/poison, `sr`, DoT.

- [ ] **Step 1: Write the failing status tests**

Append:

```js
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: FAIL with missing functions.

- [ ] **Step 3: Implement the status system**

Follow spec §8.5:

- `statusEffect`: `data.statusMoves[key]`; cap `signature.includes(key) ? 75 : move.power > 0 ? 30 : 75`; chance `min(raw, cap)`; for `tri`, choose burn/paralysis/freeze with one `rng()` draw and keep the capped chance.
- `canApplyStatus`: immune map (`burn: fire`, `poison: poison|steel`, `freeze: ice`); no existing-status check.
- `statusResistFactor`: sleep/freeze/paralysis → `max(0.25, 0.6 ** sr)`; all others → 1.
- Battle loop:
  - Before action: sleep decrement/skip; freeze thaw draw; paralysis full-para draw and `bit++`; confusion decrement/self-hit draw (fixed power 40, raw atk/def, no STAB/eff/variation).
  - If skipped, still tick burn/poison and paralysis clear after the action.
  - After a damaging hit: fire thaws freeze; `statusEffect` draw × `statusResistFactor(sr)`; if `canApplyStatus`, `inflict` (sleep `1+rng*3`, confusion `2+rng*4`; status overwrites and resets bits) and `sr++`.
  - Status move: accuracy draw `rng()*100 >= chance * resistFactor`; on success inflict.
  - `gt`: burn/poison `max(1, floor(maxHp/8))`, `bit++`, clear at `DOT_TURNS=5`; paralysis clear at `PARA_TURNS=3`.
  - `sr` is per battle per target uid; reset each battle.
- Do not add an existing-status check; the client overwrites.

- [ ] **Step 4: Run the tests**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add battle-engine.js tests/battle-engine.test.js
git commit -m "feat: port battle status system"
```

---

### Task 6: Generate exact underground plans

**Files:**
- Modify: `underground.js`
- Create: `tests/underground-plan.test.js`

**Interfaces:**
- `create({ data, battle, engine, chapters })`
- `poolFor(theme, save) -> { wild: number[], guard: number[] }`
- `planFor(theme, run, start, save) -> { nodes, floorAt, foes, gfoes, camps }`
- `nightAt(timestamp) -> boolean`
- `casinoUnlocked(save) -> boolean`

- [ ] **Step 1: Write the failing plan tests**

Create `tests/underground-plan.test.js`:

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const underground = require("../underground.js").create({ data, battle, engine });
const chapters = require("../dex-source-data.js").chapters;

const fixture = path.join(__dirname, "..", "dev", "local", "under-save.json");
const save = fs.existsSync(fixture) ? JSON.parse(fs.readFileSync(fixture, "utf8")) : null;

test("underground：guard 池必须是最终进化", () => {
  const theme = data.underground.THEMES.find((row) => row.key === "ancient");
  assert.deepEqual(underground.poolFor(theme, save).guard, [445, 392, 448, 475, 454]);
});

test("underground：当前三个槽位的计划逐项一致", { skip: !save }, () => {
  const runs = [41, 42, 43];
  save.under.slots.forEach((slot, index) => {
    const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
    const plan = underground.planFor(theme, runs[index], slot.from, save);
    assert.deepEqual(plan.foes.slice(0, slot.res.foes.length), slot.res.foes, `slot ${index} foes`);
    assert.deepEqual(
      Object.fromEntries(Object.entries(plan.gfoes).filter(([floor]) => +floor <= slot.res.floors + 1)),
      slot.res.gfoes,
      `slot ${index} gfoes`,
    );
    assert.deepEqual(
      plan.camps.filter((floor) => floor <= slot.res.floors + 1),
      slot.res.camps,
      `slot ${index} camps`,
    );
  });
});

test("underground：start 以下不消耗计划随机数", { skip: !save }, () => {
  const theme = data.underground.THEMES.find((row) => row.key === "volcanic");
  const plan = underground.planFor(theme, 0, 50, save);
  assert.ok(plan.foes.slice(0, 49).every((id) => id === null));
  const pool = underground.poolFor(theme, save);
  const rng = engine.awayDice(save, "under|0|plan");
  assert.equal(plan.foes[49], pool.wild[Math.floor(rng() * pool.wild.length)]);
  assert.equal(plan.nodes[0].floor, 50);
});

test("underground：夜间", () => {
  assert.equal(underground.nightAt(Date.parse("2026-12-07T13:00:00Z")), true);
  assert.equal(underground.nightAt(Date.parse("2026-12-07T04:00:00Z")), false);
});

test("underground：赌场解锁", { skip: !save }, () => {
  const ug = underground.create({ data, battle, engine, chapters });
  assert.equal(ug.casinoUnlocked(save), true);
});
```

The guard-pool assertion is the concrete fix for the current bug; if the client data changes, update the expected list only after confirming with the client `ee` logic.

- [ ] **Step 2: Run it to verify it fails**

Run: `TZ=Asia/Shanghai node --test tests/underground-plan.test.js`
Expected: FAIL with missing `poolFor`/`planFor`/`nightAt`/`casinoUnlocked`.

- [ ] **Step 3: Implement pools and plans**

In `underground.js`:

- Remove the local `mlen`/`hash`/`rng`/`awayDice`/`fixedRoll`; use `engine.awayDice`/`engine.fixedRoll`.
- `poolFor(theme, save)`:
  - `maxDex = maxDex(save)`: if `save.dex` is available, for each region range `[1,151]`, `[152,251]`, `[252,386]`, `[387,493]`, `[494,649]`, take `range[1]` when every id in the range is truthy; use the largest completed range, at least 151. Fall back to the existing `adv.unlocked` thresholds when `save.dex` is unavailable.
  - wild: `ee(1, maxDex, theme.types)` with `!legendary && !mythical && !baby && !unique && isFinal(id, maxDex)`.
  - guard: `ee(387, 493, theme.types)` then sort by BST desc, tie by id ascending, slice `GUARD_POOL`.
  - cache by `${theme.key}|${theme.types.join(",")}|${maxDex}`.
- `planFor(theme, run, start, save)`:
  - `rng = engine.awayDice(save, 'under|' + run + '|plan')`.
  - For `floor = 1..FLOORS`: if `floor < start`, push `null` to `foes`, continue (no draws).
  - Draw wild, camp, guard exactly as spec §8.1; build `nodes`: wild, optional heal, optional heal+guard; `floorAt` parallel; `camps` only random camps.
  - Return `{ nodes, floorAt, foes, gfoes, camps }`.
- `nightAt(timestamp)`: `const hour = new Date(timestamp).getHours(); return hour >= 20 || hour < 8;`
- `casinoUnlocked(save)`: `region = chapters?.[save.adv?.chapter]?.region`; `return (data.casinos || []).some(row => row.regions.includes(region) && (save.adv?.badges || []).includes(row.after));`
- Update `create` to accept `engine` and `chapters`.

- [ ] **Step 4: Run the plan tests**

Run: `TZ=Asia/Shanghai node --test tests/underground-plan.test.js`
Expected: PASS for the three slots. If the slot test fails, compare `plan.foes` at the first mismatching index; do not change the seed or guard filter to force a match.

- [ ] **Step 5: Commit**

```bash
git add underground.js tests/underground-plan.test.js
git commit -m "feat: generate exact underground plans"
```

---

### Task 7: Wire the engine into simulation, recommendations and the extension

**Files:**
- Modify: `underground.js`
- Modify: `content.js`
- Modify: `manifest.json`
- Modify: `tests/underground.test.js`
- Modify: `tests/wiring.test.js`

**Interfaces:**
- `underground.simulate(team, context, save) -> { floor, guards, camps, allKo, lost, theme, start }`
- `context`: `{ theme, start, run?, sentAt?, bay? }`
- `underground.eligible(save, exclude)` returns only `mon.level >= 100`.
- `content.js` creates `battleEngine` and passes `engine` + `chapters`.

- [ ] **Step 1: Write the failing wiring/simulation tests**

In `tests/underground.test.js`, add:

```js
test("underground：推荐只包含 100 级个体", () => {
  const rows = underground.eligible({
    mons: [
      { uid: "max", id: 9, level: 100 },
      { uid: "low", id: 9, level: 99 },
    ],
  });
  assert.deepEqual(rows.map((mon) => mon.uid), ["max"]);
});

test("underground：simulate 输出 UI 需要的字段", () => {
  const result = underground.simulate([{ uid: "a", id: 6, level: 100 }], {
    ...context,
    run: 0,
    sentAt: Date.parse("2026-12-07T04:00:00Z"),
  }, save);
  assert.equal(typeof result.floor, "number");
  assert.equal(typeof result.guards, "number");
  assert.equal(typeof result.camps, "number");
  assert.equal(typeof result.allKo, "boolean");
});
```

In `tests/wiring.test.js`, add:

```js
assert.match(content, /PokecatchBattleEngine\.create/);
assert.match(content, /engine: battleEngine/);
assert.match(content, /slot\?\.from/);
const scripts = manifest.content_scripts[0].js;
assert.ok(scripts.indexOf("battle-engine.js") > scripts.indexOf("battle-model.js"));
assert.ok(scripts.indexOf("battle-engine.js") < scripts.indexOf("underground.js"));
assert.equal(manifest.version, "0.14.0");
```

At the top of `tests/underground.test.js`, create `const engine = require("../battle-engine.js").create({ data, battle });` and change the existing `underground` creation to `{ data, battle, engine }`. The new `simulate` test needs the engine; the plan/parity tests create it separately.

- [ ] **Step 2: Run them to verify they fail**

Run: `TZ=Asia/Shanghai node --test tests/underground.test.js tests/wiring.test.js`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the wiring**

- `underground.simulate`:
  - `const run = Number.isInteger(context.run) ? context.run : (save.under?.n ?? 0);`
  - `const plan = planFor(theme, run, start, save);`
  - `const night = nightAt(context.sentAt ?? Date.now());`
  - `const result = engine.simulateAdventure({ save, team, nodes: plan.nodes, floorAt: plan.floorAt, camps: plan.camps, run, night, casinoUnlocked: casinoUnlocked(save) });`
  - Return `{ floor: result.floors, guards: result.guards, camps: result.camps.length, allKo: !!result.lost, lost: result.lost, theme: theme.key, start }`.
- `current`: active slot uses `res`; unstarted calls `simulate` with `context`.
- `recommendAll`: pass `run: (save.under?.n ?? 0) + index` for each bay.
- `eligible`: add `Number(mon.level) >= 100`.
- `content.js`:
  - Before `undergroundModel`, create `const battleEngine = self.PokecatchBattleEngine.create({ data: self.PokecatchBattleData, battle: battleModel });`
  - Pass `engine: battleEngine`, `chapters: self.PokecatchDexSourceData?.chapters` to `undergroundModel`.
  - In `readUnderContext`, change `Number(slot?.start)` to `Number(slot?.from)` for `start`; keep `slot.start` only as a send timestamp if needed.
- `manifest.json`: add `"battle-engine.js"` after `"battle-model.js"`; bump `"version"` to `"0.14.0"`.

- [ ] **Step 4: Run the tests**

Run: `TZ=Asia/Shanghai node --test tests/underground.test.js tests/wiring.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add underground.js content.js manifest.json tests/underground.test.js tests/wiring.test.js
git commit -m "feat: wire battle engine into underground recommendations"
```

---

### Task 8: Validate against the three current saved slots

**Files:**
- Create: `tests/underground-parity.test.js`
- Modify: `battle-engine.js` / `underground.js` only when fixing a proven divergence.

**Interfaces:**
- Uses the gitignored `dev/local/under-save.json`.
- `underground.simulate(slot.mons, context, save)` with `context = { theme, start: slot.from, run, sentAt: slot.start, bay: slot.bay }`.

- [ ] **Step 1: Write the failing parity test**

Create `tests/underground-parity.test.js`:

```js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const engine = require("../battle-engine.js").create({ data, battle });
const underground = require("../underground.js").create({
  data, battle, engine, chapters: require("../dex-source-data.js").chapters,
});

const fixture = path.join(__dirname, "..", "dev", "local", "under-save.json");
const hasFixture = fs.existsSync(fixture);

test("underground parity：三个当前槽位逐项一致", { skip: !hasFixture }, () => {
  const save = JSON.parse(fs.readFileSync(fixture, "utf8"));
  const runs = [41, 42, 43];
  save.under.slots.forEach((slot, index) => {
    const theme = data.underground.THEMES.find((row) => row.key === slot.theme);
    const result = underground.simulate(slot.mons, {
      theme,
      themeKey: slot.theme,
      start: slot.from,
      run: runs[index],
      sentAt: slot.start,
      bay: slot.bay,
    }, save);
    assert.equal(result.floor, slot.res.floors, `slot ${index} floors`);
    assert.equal(result.guards, slot.res.guards, `slot ${index} guards`);
    assert.equal(result.camps, slot.res.camps.filter((floor) => floor <= slot.res.floors + 1).length, `slot ${index} camps`);
    assert.equal(result.lost, slot.res.lost, `slot ${index} lost`);
  });
});
```

- [ ] **Step 2: Run it and fix only proven divergences**

Run: `TZ=Asia/Shanghai node --test tests/underground-parity.test.js`
Expected: PASS for all three slots.

If it fails, debug in this order:
1. Compare `planFor` `foes/gfoes/camps` for the slot; a plan mismatch means the seed/pool, not the battle.
2. Build a one-node simulation with the first wild foe and inspect the first action’s RNG consumption and damage; do not change multipliers.
3. Check the draws from Review Focus: uid, target, casino, night, start.
4. Only then adjust the engine.

- [ ] **Step 3: Run the full engine and plan tests**

Run: `TZ=Asia/Shanghai node --test tests/battle-engine.test.js tests/underground-plan.test.js tests/underground-parity.test.js`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add tests/underground-parity.test.js battle-engine.js underground.js
git commit -m "test: validate underground simulation against saved slots"
```

---

### Task 9: Documentation, version and full suite

**Files:**
- Modify: `README.md`
- Modify: `dev/README.md`
- Modify: `manifest.json` (if not already `0.14.0`)

- [ ] **Step 1: Update README**

In the 地下通道 bullet, remove “完整战斗队列仍在移植” and state that the simulation now uses the client’s plan/battle queue for 100-level teams. In 数据来源, add `battle-engine.js` and update `underground.js` to “计划/推荐/结果适配”.

Update `dev/README.md` input hashes:

```text
pokecatch-app.js       a4eb46b02ef0a24f3179b67c6409abbbb70cdeaf6758990584404117937d91c7
pokecatch-lang-zh.js   21da7562624f3c890f8b0c79acbecd9b2e4c91d8002757880afb9ec83bc255d9
```

- [ ] **Step 2: Run the full suite**

Run: `TZ=Asia/Shanghai node --test tests/*.test.js`
Expected: all tests pass, including the local parity test when `dev/local/under-save.json` exists; if it is absent, the parity test is skipped.

- [ ] **Step 3: Commit**

```bash
git add README.md dev/README.md manifest.json
git commit -m "docs: document underground battle engine"
```

---

## Self-Review Checklist (run after writing, before handing over)

- Spec coverage: plan/pools (Task 6), RNG (Tasks 2/4), damage/attack (Task 4), status (Task 5), node/battle loop (Task 3), wiring (Task 7), parity (Task 8), docs (Task 9).
- No task changes `dev/local/` into a committed path; no `Co-Authored-By`.
- Every later task uses the signatures defined in earlier `Interfaces` blocks.
- The five Review Focus lines each have a task and a test.
