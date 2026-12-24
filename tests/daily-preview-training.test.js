const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../battle-data.js");
const battle = require("../battle-model.js").create(data);
const { create } = require("../recommend.js");

const bloc = { day: "2026-12-07", boss: 143, taste: "atk" };
const candy = { day: bloc.day, type: "fire", floor: 7 };

function trainingSave() {
  const mons = [25, 6, 9, 65, 68, 94, 143, 149, 3, 12].map(id => ({
    uid: "base-" + id, id, level: 100, rank: id === 25 ? 4 : 5, reg: "kanto",
  }));
  mons.push(
    { uid: "train", id: 150, level: 80, rank: 4, reg: "kanto" },
    { uid: "train-weaker", id: 150, level: 90, rank: 3, reg: "kanto" },
    { uid: "linked-away", id: 249, level: 80, rank: 4, reg: "johto" },
    { uid: "other-tier", id: 151, level: 75, rank: 4, reg: "kanto" },
    { id: 250, level: 80, rank: 4, reg: "kanto" },
  );
  return { mons, link: { to: "johto" } };
}

function improved(save, rank) {
  return { ...save, mons: save.mons.map(member => member.uid === "train"
    ? { ...member, level: 100, rank }
    : member) };
}

const legendaryOnly = {
  tiers: ["legendary"],
  tierOf: member => [150, 249, 250].includes(member.id) ? "legendary" : "common",
};

test("Bloc preview returns a legal team and today's prediction with a small simulation budget", async () => {
  const ids = [25, 6, 9, 65, 68, 94, 143, 149, 3, 12, 18, 59, 70061, 70062, 73831];
  const mons = Array.from({ length: 90 }, (_, index) => ({
    uid: "mon-" + index, id: ids[index % ids.length], level: 100, rank: index % 5,
  }));
  mons.push({ uid: "underleveled", id: 150, level: 99, rank: 5 });
  const save = { mons, eventTeams: { bloc: ["mon-12", "mon-13"] } };
  const before = structuredClone(save);
  let simulations = 0;
  const recommend = create({ data, battle: {
    ...battle,
    blocBossPlan(...args) {
      simulations++;
      return battle.blocBossPlan(...args);
    },
  } });

  const result = await recommend.bloc(save, bloc, { preview: true });
  assert.equal(result.ok, true);
  assert.equal(result.team.length, 10);
  assert.ok(!result.order.includes("underleveled"));
  assert.equal(new Set(result.team.map(recommend.keyOf)).size, 10);
  assert.ok(simulations > 0 && simulations <= 8, "preview ran " + simulations + " simulations");
  const previewTeam = { ...save, eventTeams: { bloc: result.order } };
  assert.deepEqual(result.prediction, recommend.current(previewTeam, { bloc }).bloc.prediction);
  assert.deepEqual(save, before);
});

test("Candy training measures the changed legal team and isolates rank from levelling", async () => {
  const recommend = create({ data, battle, gameBuild: () => "official" });
  const save = trainingSave();
  const before = structuredClone(save);
  const baseline = await recommend.candy(save, candy);
  const result = await recommend.training(save, "candy", candy, legendaryOnly);
  const trained = await recommend.candy(improved(save, 4), candy);
  const ranked = await recommend.candy(improved(save, 5), candy);

  assert.equal(baseline.team.length, 6);
  assert.equal(trained.team.length, 6);
  assert.ok(!baseline.order.includes("train"));
  assert.ok(trained.order.includes("train") && ranked.order.includes("train"));
  assert.deepEqual(result.counts, { level: 1, rank: 1 });
  assert.equal(result.n, 1);
  assert.equal(result.base, baseline.score);
  assert.deepEqual(result.level.map(row => [row.uid, row.before, row.after, row.delta]), [
    ["train", baseline.score, trained.score, trained.score - baseline.score],
  ]);
  assert.deepEqual(result.rank.map(row => [row.uid, row.before, row.after, row.delta]), [
    ["train", trained.score, ranked.score, ranked.score - trained.score],
  ]);
  assert.ok(result.level[0].delta > 0 && result.rank[0].delta > 0);
  assert.deepEqual(save, before);
  assert.deepEqual(await recommend.candy(save, candy), baseline);
});

test("Bloc training pairs draws when an identical replacement changes only the UID", async () => {
  const save = trainingSave();
  const original = save.mons.find(member => member.uid === "base-68");
  const replacement = { ...original, uid: "a-replacement", level: 99 };
  save.mons.push(replacement);
  const baseline = new Map();
  const hypothetical = new Map();
  const recommend = create({ data, battle: {
    ...battle,
    blocBossPlan(team, ...args) {
      const plan = battle.blocBossPlan(team, ...args);
      const replaced = team.some(member => member.uid === replacement.uid);
      const order = team.map(member => member.id).join(",");
      (replaced ? hypothetical : baseline).set(order, plan);
      return plan;
    },
  } });

  const result = await recommend.training(save, "bloc", bloc, {
    tiers: ["rare"], tierOf: member => member === replacement ? "rare" : "common",
  });
  assert.equal(result.level[0].uid, replacement.uid);
  assert.equal(result.level[0].delta, 0);
  assert.ok(baseline.size > 0);
  assert.deepEqual(hypothetical, baseline);
});

test("Bloc training compares each upgraded roster using the same preview search", async () => {
  const reference = create({ data, battle });
  const save = trainingSave();
  const before = structuredClone(save);
  const preview = { preview: true };
  const official = await reference.bloc(save, bloc, preview);

  let simulations = 0;
  const seeds = new Set();
  const recommend = create({ data, gameBuild: () => "official", battle: {
    ...battle,
    blocBossPlan(...args) {
      simulations++;
      seeds.add(args[5]);
      return battle.blocBossPlan(...args);
    },
  } });
  const progress = [];
  const result = await recommend.training(save, "bloc", bloc, {
    ...legendaryOnly, onProgress: update => progress.push(update),
  });
  assert.deepEqual(progress.at(-1), { stage: "training", completed: 3, total: 3 });
  assert.ok(simulations > 0 && simulations <= 18, "training ran " + simulations + " simulations");
  assert.equal(seeds.size, 1);
  const [seed] = seeds;
  assert.ok(seed);

  const pairedReference = create({ data, battle: {
    ...battle,
    blocBossPlan(team, boss, taste, day, shinyBonusOf) {
      return battle.blocBossPlan(team, boss, taste, day, shinyBonusOf, seed);
    },
  } });
  const baseline = await pairedReference.bloc(save, bloc, preview);
  const trained = await pairedReference.bloc(improved(save, 4), bloc, preview);
  const ranked = await pairedReference.bloc(improved(save, 5), bloc, preview);
  assert.equal(baseline.team.length, 10);
  assert.equal(trained.team.length, 10);
  assert.ok(!baseline.order.includes("train"));
  assert.ok(trained.order.includes("train") && ranked.order.includes("train"));
  assert.deepEqual(result.counts, { level: 1, rank: 1 });
  assert.equal(result.n, 1);
  assert.equal(result.level[0].uid, "train");
  assert.equal(result.rank[0].uid, "train");
  for (const [actual, expected] of [
    [result.level[0].before, baseline.prediction], [result.level[0].after, trained.prediction],
    [result.rank[0].before, trained.prediction], [result.rank[0].after, ranked.prediction],
  ]) {
    assert.deepEqual(
      { step: actual.step, pct: actual.pct, label: actual.label },
      { step: expected.step, pct: expected.pct, label: expected.label },
    );
  }
  assert.ok(result.level[0].delta > 0 && result.rank[0].delta > 0);
  const trainingSimulations = simulations;
  seeds.clear();
  assert.deepEqual(await recommend.bloc(save, bloc, preview), official);
  assert.deepEqual(seeds, new Set([undefined]));
  assert.ok(simulations > trainingSimulations, "training populated the official plan cache");
  const previewSimulations = simulations;
  assert.deepEqual(await recommend.bloc(save, bloc, preview), official);
  assert.equal(simulations, previewSimulations);
  assert.deepEqual(save, before);
});

test("Bloc lists the larger team improvement first even when its individual counter score is lower", async () => {
  const recommend = create({ data, battle });
  const save = trainingSave();
  const poliwrath = { uid: "poliwrath", id: 62, level: 80, rank: 4 };
  const rhydon = { uid: "rhydon", id: 112, level: 80, rank: 4 };
  save.mons.push(poliwrath, rhydon);
  const counterScores = [];
  for (const target of [poliwrath, rhydon]) {
    const roster = { ...save, mons: save.mons.map(member => member === target ? { ...member, level: 100 } : member) };
    const preview = await recommend.bloc(roster, bloc, { preview: true });
    counterScores.push(preview.team.find(member => member.uid === target.uid).score);
  }
  assert.ok(counterScores[1] > counterScores[0]);
  const result = await recommend.training(save, "bloc", bloc, {
    tiers: ["rare"], tierOf: member => [62, 112].includes(member.id) ? "rare" : "common",
  });
  assert.deepEqual(result.level.map(row => row.uid), ["poliwrath", "rhydon"]);
  assert.ok(result.level[0].delta > result.level[1].delta);
});

test("Daily training uses the supplied day and requires a context and a real baseline", async () => {
  const recommend = create({ data, battle });
  const save = trainingSave();
  const empty = { mons: [{ uid: "future", id: 150, level: 99, rank: 4 }] };
  for (const [tab, context] of [["candy", candy], ["bloc", bloc]]) {
    const missing = await recommend.training(save, tab, { ...context, day: null }, legendaryOnly);
    assert.equal(missing.reason, "no-day");
    assert.deepEqual(missing.level, []);
    const noBaseline = await recommend.training(empty, tab, context, legendaryOnly);
    assert.deepEqual(noBaseline.counts, { level: 1, rank: 1 });
    assert.equal(noBaseline.base, null);
    assert.deepEqual(noBaseline.level, []);
    assert.deepEqual(noBaseline.rank, []);
    const today = await recommend.training(save, tab, context, legendaryOnly);
    const tomorrow = await recommend.training(save, tab, { ...context, day: "2026-12-08" }, legendaryOnly);
    assert.notDeepEqual(today.base, tomorrow.base);
  }
  const running = await recommend.training({ ...save, candy: { run: candy } }, "candy", candy, legendaryOnly);
  assert.deepEqual(running, await recommend.training(save, "candy", candy, legendaryOnly));
});

test("Bloc training can be cancelled between the baseline and hypothetical battles", async () => {
  const recommend = create({ data, battle });
  const controller = new AbortController();
  const progress = [];
  const pending = recommend.training(trainingSave(), "bloc", bloc, {
    ...legendaryOnly,
    signal: controller.signal,
    onProgress(event) {
      progress.push(event.completed);
      if (event.completed === 1) controller.abort();
    },
  });
  await assert.rejects(pending, { name: "AbortError" });
  assert.deepEqual(progress, [0, 1]);
});
