const test = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const { create } = require("../league-model.js");

function mon(id, uid, extra = {}) {
  return { id, uid, level: 100, rank: 5, ...extra };
}

function save(extra = {}) {
  return {
    adv: { unlocked: 14, badges: ["Forêt"], paidLeaders: {} },
    eliteLeague: {},
    mons: [mon(445, "a"), mon(448, "b"), mon(373, "c"), mon(376, "d"), mon(149, "e"), mon(94, "f")],
    team: ["a", "b"],
    eventTeams: {},
    dex: {},
    ...extra,
  };
}

test("targets require access and completion and retain completed regions", () => {
  const model = create({ data });
  const rows = model.targets(save());
  assert.deepEqual(rows.map((row) => [row.region, row.nextTier]), [["kanto", 1]]);
  assert.equal(rows[0].zone, "kanto");
  assert.equal(rows[0].members.length, 5);
  assert.equal(rows[0].complete, false);
  assert.equal(rows[0].open, true);
  const paid = model.targets(save({ adv: { unlocked: 0, badges: ["Forêt"], paidLeaders: { "13:Blue": 1 } } }));
  assert.deepEqual(paid, []);
  assert.deepEqual(model.targets(save({ adv: { unlocked: 13, badges: ["Forêt"] } })), []);
  assert.equal(model.targets(save({ adv: { badges: ["Forêt", "Maître"] } }))[0].region, "kanto");
  const done = model.targets(save({ eliteLeague: { kanto: { t: 5 } } }))[0];
  assert.equal(done.complete, true);
  assert.equal(done.nextTier, 5);
  assert.equal(done.open, false);
  assert.equal(model.targets(save({ eliteLeague: { kanto: { t: 6 } } }))[0].maxCleared, 6);
  assert.equal(model.targets(save({ adv: { unlocked: 14, badges: [], paidLeaders: {} } })).length, 0);
  const unova = model.targets(save({ adv: { unlocked: 1000, badges: ["Forêt"] } }))
    .find((row) => row.region === "unova");
  assert.equal(unova.members.length, 6);
});

test("active team wins; invalid registration remains registered; empty falls back", () => {
  const model = create({ data });
  const active = model.currentTeam(save({ adv: { unlocked: 14, badges: ["Forêt"], league: { reg: "kanto", team: ["a"] } }, eventTeams: { "league:kanto": ["b"] } }), "kanto");
  assert.deepEqual([active.source, active.team.map((entry) => entry.uid)], ["active", ["a"]]);
  const invalid = model.currentTeam(save({ eventTeams: { "league:kanto": ["missing"] } }), "kanto");
  assert.deepEqual([invalid.source, invalid.team], ["league", []]);
  assert.match(invalid.warnings.join(" "), /不可用/);
  const adventure = model.currentTeam(save({ eventTeams: { "league:kanto": [] } }), "kanto");
  assert.deepEqual([adventure.source, adventure.team.map((entry) => entry.uid)], ["adventure", ["a", "b"]]);
  assert.equal(model.currentTeam(save({ team: ["missing"] }), "kanto").source, "none");
});

test("link sides filter eligible members and select the appropriate adventure team", () => {
  const model = create({ data });
  const input = save({
    link: { to: "johto", side: "from", stash: { team: ["form"] } },
    mons: [mon(479, "base", { reg: "johto" }), mon(47901, "form", { reg: "kanto2" }),
      mon(6, "other", { reg: "kanto" }), mon(25, "zero", { reg: "johto", level: 0 })],
    team: ["other"],
    eventTeams: { "league:johto": ["missing", "other", "base", "form", "zero"] },
  });
  const snapshot = structuredClone(input);
  assert.deepEqual(model.eligible(input, "johto").map((entry) => entry.uid), ["base", "form"]);
  const current = model.currentTeam(input, "johto");
  assert.deepEqual(current.team.map((entry) => entry.uid), ["base"]);
  assert.match(current.warnings.join(" "), /不可用/);
  assert.match(current.warnings.join(" "), /重复/);
  assert.deepEqual(model.currentTeam({ ...input, eventTeams: {} }, "johto").team.map((entry) => entry.uid), ["form"]);
  assert.deepEqual(model.currentTeam({ ...input, eventTeams: {} }, "kanto").team.map((entry) => entry.uid), ["other"]);
  assert.deepEqual(input, snapshot);
});

test("fill rejects active challenges, invalid tiers and illegal rosters", () => {
  const model = create({ data });
  const input = save({ mons: [...save().mons, mon(250, "legend"), mon(150, "legend2"), mon(445, "duplicate")] });
  assert.equal(model.leagueFillBlock(input, "kanto", 1, ["a", "b"]), null);
  assert.match(model.leagueFillBlock({ ...input, adv: { ...input.adv, league: { reg: "kanto", team: ["a"] } } }, "kanto", 2, []), /进行中|挑战/);
  assert.match(model.leagueFillBlock(input, "kanto", 2, ["a", "b"]), /下一阶/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["a", "a"]), /重复/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["a", "duplicate"]), /重复/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["missing"]), /不可用/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["legend", "legend2"]), /传说/);
  assert.match(model.leagueFillBlock(input, "kanto", 1, ["a", "b", "c", "d", "e", "f", "legend"]), /最多/);
  assert.match(model.leagueFillBlock({ ...input, adv: { unlocked: 14, badges: [], paidLeaders: {} } }, "kanto", 1, ["a"]), /未开放/);
});

test("signatures track simulation inputs and remain stable across object key order", () => {
  const model = create({ data });
  const input = save();
  const base = model.signature(input, "kanto", 1, ["a", "b"], [1, 2]);
  assert.equal(typeof base, "string");
  assert.notEqual(base, model.signature(input, "kanto", 1, ["b", "a"], [1, 2]));
  assert.notEqual(base, model.signature(input, "kanto", 1, ["a", "b"], [2, 1]));
  assert.notEqual(base, model.signature(input, "johto", 1, ["a", "b"], [1, 2]));
  assert.notEqual(base, model.signature(input, "kanto", 2, ["a", "b"], [1, 2]));
  assert.notEqual(base, model.signature({ ...input, mons: [mon(445, "a", { level: 99 })] }, "kanto", 1, ["a", "b"], [1, 2]));
  const sim = model.simulationSignature(input, 10000);
  assert.equal(typeof sim, "string");
  assert.notEqual(sim, model.simulationSignature({ ...input, trainer: { level: 2 } }, 10000));
});

test("only the evaluation signature tracks the registered or fallback team", () => {
  const model = create({ data });
  const input = save();
  const unrelated = {
    ...input,
    eventTeams: {
      bloc: ["a"],
      candy: ["b"],
      "under:0": ["c"],
      "zone:250": ["d"],
    },
  };
  assert.equal(
    model.signature(unrelated, "kanto", 1, ["a"], [1]),
    model.signature(input, "kanto", 1, ["a"], [1]),
  );
  assert.equal(model.simulationSignature(unrelated, 10000), model.simulationSignature(input, 10000));
  const registered = { ...input, eventTeams: { "league:kanto": ["b"] } };
  assert.equal(
    model.signature(registered, "kanto", 1, ["a"], [1]),
    model.signature(input, "kanto", 1, ["a"], [1]),
  );
  assert.equal(model.simulationSignature(registered, 10000), model.simulationSignature(input, 10000));
  assert.notEqual(model.evaluationSignature(registered, "kanto"), model.evaluationSignature(input, "kanto"));
  assert.equal(model.simulationSignature({ ...input, team: ["b"] }, 10000), model.simulationSignature(input, 10000));
});

test("simulationParts labels simulation inputs that can invalidate a scan", () => {
  const model = create({ data });
  const input = save();
  const parts = model.simulationParts(input, 10000);
  assert.equal(typeof parts["盒子"], "string");
  assert.equal(parts["联盟登记"], undefined);
  assert.equal(typeof parts["四天王进度"], "string");
  const changed = model.simulationParts({
    ...input,
    mons: [mon(445, "a", { level: 99 }), ...input.mons.slice(1)],
  }, 10000);
  assert.notEqual(changed["盒子"], parts["盒子"]);
});

test("pension and underground changes do not invalidate league simulations", () => {
  const model = create({ data });
  const input = save({
    pension: { mons: [{ mon: { id: 1, uid: "pension", level: 10, hp: 1 } }] },
    under: { slots: [{ mons: [{ id: 2, uid: "under", level: 10, hp: 1 }] }] },
  });
  const leveled = save({
    mons: input.mons,
    team: input.team,
    pension: { mons: [{ mon: { id: 1, uid: "pension", level: 99, hp: 0 } }] },
    under: { slots: [{ mons: [{ id: 2, uid: "under", level: 99, hp: 0 }] }] },
  });
  assert.equal(
    model.signature(leveled, "kanto", 1, ["a"], [1]),
    model.signature(input, "kanto", 1, ["a"], [1]),
  );
  assert.equal(model.simulationSignature(leveled, 10000), model.simulationSignature(input, 10000));
  const parts = model.simulationParts(input, 10000);
  assert.equal(parts["培育屋"], undefined);
  assert.equal(parts["地下通道"], undefined);
});

test("box signatures track only level-100 mons", () => {
  const model = create({ data });
  const base = save({ mons: [mon(445, "a", { level: 100 }), mon(448, "b", { level: 90 })] });
  const low = save({ mons: [mon(445, "a", { level: 100 }), mon(448, "b", { level: 95 })] });
  assert.equal(model.signature(base, "kanto", 1, ["a"], [1]), model.signature(low, "kanto", 1, ["a"], [1]));
  assert.equal(model.simulationSignature(base, 10000), model.simulationSignature(low, 10000));
  const maxed = save({ mons: [mon(445, "a", { level: 100 }), mon(448, "b", { level: 100 })] });
  assert.notEqual(model.signature(base, "kanto", 1, ["a"], [1]), model.signature(maxed, "kanto", 1, ["a"], [1]));
  const changed = save({ mons: [mon(445, "a", { level: 100, rank: 4 }), mon(448, "b", { level: 90 })] });
  assert.notEqual(model.signature(base, "kanto", 1, ["a"], [1]), model.signature(changed, "kanto", 1, ["a"], [1]));
  const lowOnly = save({ mons: [mon(445, "a", { level: 90 })] });
  const lowChanged = save({ mons: [mon(445, "a", { level: 95 })] });
  assert.equal(model.signature(lowOnly, "kanto", 1, ["a"], [1]), model.signature(lowChanged, "kanto", 1, ["a"], [1]));
});

for (const [name, signature] of [
  ["signature", (model, input) => model.signature(input, "kanto", 1, ["a"], [1])],
  ["simulationSignature", (model, input) => model.simulationSignature(input, 10000)],
]) {
  test(`${name} changes with league progress, challenge and access`, () => {
    const model = create({ data });
    const input = save({ eliteLeague: { kanto: { t: 0 } } });
    const atZero = signature(model, input);
    const atOne = signature(model, { ...input, eliteLeague: { kanto: { t: 1 } } });
    const atFive = signature(model, { ...input, eliteLeague: { kanto: { t: 5 } } });
    assert.notEqual(atZero, atOne);
    assert.notEqual(atOne, atFive);
    const challenge = { ...input, adv: { ...input.adv, league: { reg: "kanto", team: ["a"] } } };
    assert.notEqual(atZero, signature(model, challenge));
    assert.notEqual(signature(model, challenge), signature(model, {
      ...challenge, adv: { ...challenge.adv, league: { reg: "kanto", team: ["b"] } },
    }));
    assert.notEqual(signature(model, challenge), signature(model, {
      ...challenge, adv: { ...challenge.adv, league: { reg: "johto", team: ["a"] } },
    }));
    for (const change of [
      { unlocked: 13 }, { badges: [] }, { paidLeaders: { "13:Blue": 1 } },
    ]) {
      assert.notEqual(atZero, signature(model, { ...input, adv: { ...input.adv, ...change } }));
    }
    const reordered = {
      ...challenge,
      adv: { league: { team: ["a"], reg: "kanto" }, paidLeaders: {}, badges: ["Forêt"], unlocked: 14 },
    };
    assert.equal(signature(model, challenge), signature(model, reordered));
  });
}
