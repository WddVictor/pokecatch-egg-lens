// node --expose-internals dev/build-growth.cjs ../pokecatch-scorer
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2] || "../pokecatch-scorer");
const load = name => require(path.join(root, "lib", name + ".cjs"));
const local = name => fs.readFileSync(path.join(root, "dev/local", name + ".js"), "utf8");
const { createGameData } = load("game-data");
const { createRules, maxBuildCandidate, fullShinyBonus } = load("rules");
const { scoreBosses } = load("score-bosses");
const { scoreTower } = load("score-tower");
const { prepareBiomeContext, evaluateBiomeScoring } = load("score-underground");
const { scoreFromGrades } = load("normalize");
const game = createGameData({
  clientSource: local("bundle-app"),
  localeSources: Object.fromEntries(["en","zh-Hans","zh-Hant"].map(key => [key, local("lang-" + key)])),
});
const battle = require("../battle-data.js");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "docs/scores.js"), "utf8")
  .replace(/^window\.SCORES\s*=\s*/, "").trim().replace(/;$/, ""));
assert.equal(game.meta.clientSha, battle.generated.sha256.client);
assert.equal(game.meta.packs["zh-Hans"], battle.generated.sha256.language);
assert.equal(catalog.meta.clientSha, game.meta.clientSha);
assert.equal(catalog.meta.clientVersion, game.meta.clientVersion);
assert.deepEqual(catalog.meta.packs, game.meta.packs);
assert.equal(catalog.meta.version, require(path.join(root, "package.json")).version);

const rules = createRules(game);
const biomes = game.biomes.map(b => prepareBiomeContext(game, b, {}));
function evaluate(candidates, reference) {
  const options = { candidates, gradesOnly:true };
  const bosses = scoreBosses(game, rules, { ...options, referenceMedians:reference?.bosses.map(b => b.med) }).bosses;
  const caves = game.biomes.map((b,i) => evaluateBiomeScoring(game, rules, b,
    { ...options, referenceMedians:reference?.caves[i].med }, biomes[i]).normalized);
  const tower = scoreTower(game, rules, { ...options, floor:140, referenceMedians:reference?.tower.med });
  return { bosses, caves, tower, columns:[...bosses.map(b=>b.grades), ...caves, tower.grades] };
}
const reference = evaluate(game.pokemon.map(mon => maxBuildCandidate(mon)));
const targets = [
  ...game.bosses.map(b => ({ mode:0, id:b.pokemonId, region:b.region })),
  ...game.biomes.map(b => ({ mode:1, name:b.names["zh-Hans"] })),
  { mode:2, name:"对战塔" },
];
const forms = {};
const tastes = new Map(catalog.pokemon.map(({id,taste}) => [id,[taste.up,taste.down]]));
let rows = 0;
for (const mon of game.pokemon) {
  const start = rows;
  rows += mon.shinyEligible ? 12 : 6;
  assert(tastes.has(mon.id));
  forms[mon.id] = { start, shiny:mon.shinyEligible, taste:tastes.get(mon.id) };
}
const meta = { format:1, clientSha:game.meta.clientSha, version:game.meta.clientVersion,
  scorer:catalog.meta.version, shinyBonus:fullShinyBonus(game.constants), reference:"R5-neutral", targets, forms, rows };
const json = JSON.stringify(meta);
const size = Math.ceil(Buffer.byteLength(json) / 4) * 4;
const buffer = Buffer.alloc(4 + size + rows * targets.length * 4);
buffer.writeUInt32LE(size);
buffer.fill(32,4,4+size);
buffer.write(json,4);
for (let rank = 0; rank <= 5; rank++) {
  console.log("R" + rank);
  const candidates = game.pokemon.flatMap((mon,index) => (mon.shinyEligible ? [false,true] : [false])
    .map(shiny => ({ ...mon, index, rank, shiny, taste:null })));
  const result = evaluate(candidates, reference);
  candidates.forEach(({id,shiny,index},i) => {
    const form = forms[id];
    const row = form.start + (shiny ? 6 : 0) + rank;
    result.columns.forEach((grades,j) => {
      const score = scoreFromGrades(grades,i);
      assert(Number.isFinite(score) && score >= 0 && score <= 200);
      if (rank === 5 && shiny === form.shiny) {
        assert.equal(score,scoreFromGrades(reference.columns[j],index));
      }
      buffer.writeFloatLE(score,4 + size + 4 * (row * targets.length + j));
    });
  });
}
const out = path.join(__dirname,"../growth.bin");
fs.writeFileSync(out + ".tmp",buffer);
fs.renameSync(out + ".tmp",out);
console.log({rows, targets:targets.length, bytes:buffer.length});
