const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const bundle = path.join(__dirname, "..", "dev", "local", "pokecatch-app.js");
const options = { skip: !fs.existsSync(bundle) };

function makeLeagueRequest(region, tier, ids) {
  const team = ids.map((id, index) => ({ id, uid: `u${index}`, level: 100, rank: 5 }));
  const order = team.map(mon => mon.uid);
  return {
    mode: "league", save: {
      v: 2,
      trainer: { id: "league-test", since: 1700000000000 },
      mons: team,
      team: order,
      eventTeams: { [`league:${region}`]: order },
      eliteLeague: {},
      items: {},
      dex: {},
      stats: {},
      under: { best: 200, slots: [] },
      roam: { at: {}, caught: [] },
      travel: { to: [] },
      adv: {
        layout: 6, chapter: 13, unlocked: 14, badges: ["Maître", "Forêt"],
        gifts: {}, kept: {}, paidLeaders: {}, deaths: {}, nodes: [], node: 0,
        battle: null, pending: null, loops: [],
      },
    },
    asOf: Date.parse("2026-12-12T12:00:00Z"),
    seeds: 1,
    regions: [{ region, tier, teams: [{ team, order }] }],
  };
}

test("engine：league 模式加载 startLeague 并隔离存档", options, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const request = makeLeagueRequest("kanto", 1, [445, 448, 373, 376, 149, 94]);
  const engine = loadEngine(fs.readFileSync(bundle, "utf8"), request);
  assert.equal(typeof engine.game.Adventure.startLeague, "function");
  assert.equal(engine.game.Game.S.adv.chapter, 13);
  assert.equal(typeof engine.runLegendTrial, "function");
  engine.assertSnapshot(request);
  const before = JSON.stringify([request.save, engine.game.Game.S]);
  engine.runLegendTrial("seed", () => { engine.game.Game.S.adv.chapter = 99; });
  assert.equal(JSON.stringify([request.save, engine.game.Game.S]), before);
  assert.throws(() => engine.assertSnapshot({ ...request, asOf: request.asOf + 1 }), /asOf/);
  assert.throws(() => engine.assertSnapshot({ ...request, save: {} }), /save/);
});
