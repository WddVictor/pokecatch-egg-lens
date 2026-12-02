// Run with Node 22: node --expose-internals dev/extract-quests.cjs app.js lang-zh.js
// Reads literal client data without executing the game or accessing a server.
const { readFileSync } = require("node:fs");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const [clientPath, languagePath] = process.argv.slice(2);
const client = readFileSync(clientPath, "utf8");
const language = readFileSync(languagePath, "utf8");
const bindings = { "a.UNOWN.ids": [201] };

function literal(node, source) {
  if (node.type === "Literal") return node.value;
  if (node.type === "ArrayExpression") return node.elements.flatMap((entry) =>
    entry.type === "SpreadElement" ? literal(entry.argument, source) : [literal(entry, source)]);
  if (node.type === "ObjectExpression") return Object.fromEntries(node.properties.map(({ key, value }) =>
    [key.name ?? key.value, literal(value, source)]));
  if (node.type === "UnaryExpression" && node.operator === "!") return !literal(node.argument, source);
  if (node.type === "UnaryExpression" && node.operator === "-") return -literal(node.argument, source);
  const key = source.slice(node.start, node.end);
  if (Object.hasOwn(bindings, key)) return bindings[key];
  throw new Error(`Unrecognized data expression ${key.slice(0, 100)}`);
}

function extract(source, anchor) {
  const start = source.indexOf(anchor);
  if (start < 0) throw new Error(`Missing ${anchor}`);
  const node = parseExpressionAt(source, start + anchor.length, { ecmaVersion: "latest" });
  return literal(node.expressions?.[0] ?? node, source);
}

bindings.vr = extract(client, 'const vr=');
const chapters = extract(client, 'CHAPTERS:');
const pokemon = new Map(extract(client, 'a.POKEDEX=').map((entry) => [entry.id, entry]));
const zh = extract(language, '["zh-Hans"]=');
const strings = extract(language, '(window.I18N=window.I18N||{})["zh-Hans"]=');
const translate = (text) => (text && strings[text]) || text;
const pokemonName = (id) => zh.pokemon?.[id]?.[0] || pokemon.get(id)?.name || String(id);

const IDS = [
  "rotom-tv", "rotom-fan", "rotom-wash", "rotom-mow", "rotom-frost", "rotom-heat",
  "spiritomb", "axew-nest", "red-gyarados", "marowak-ghost", "egg:636", "egg:490",
];
const ORDERS = {
  "axew-nest": 1, "rotom-tv": 2, "red-gyarados": 3, "rotom-fan": 4.1,
  "rotom-wash": 4.2, "rotom-mow": 4.3, "rotom-frost": 4.4, "rotom-heat": 4.5,
  "egg:636": 5, "egg:490": 6, "spiritomb": 7, "marowak-ghost": 8,
};
const FORM_NAMES = {
  "rotom-fan": "旋转洛托姆", "rotom-wash": "清洗洛托姆", "rotom-mow": "切割洛托姆",
  "rotom-frost": "结冰洛托姆", "rotom-heat": "加热洛托姆",
};
const DISPLAY_NAMES = {
  "rotom-tv": "洛托姆", "red-gyarados": "红色暴鲤龙",
  "marowak-ghost": "嘎啦嘎啦的幽灵", "egg:636": "燃烧虫蛋", "egg:490": "玛纳霏蛋",
};

function staticQuest(step, chapter) {
  const isForm = step.once.startsWith("rotom-") && step.once !== "rotom-tv";
  const requires = {};
  if (step.caught) requires.dex = step.caught;
  if (step.after) requires.gift = step.after;
  if (step.needs) requires.items = [{ key: step.needs, amount: step.needN }];
  const quest = {
    id: step.once,
    card: isForm ? "rotom-forms" : step.once,
    name: DISPLAY_NAMES[step.once] || FORM_NAMES[step.once] || pokemonName(step.id),
    kind: "static",
    chapter,
    place: translate(step.name),
    species: isForm ? [479] : [step.id],
    art: step.id,
    gift: step.once,
    phase: step.night ? "night" : step.day ? "day" : null,
    weather: step.weather || null,
    skies: step.skies || null,
    chance: step.chance || null,
    after: step.after || null,
    badgeKey: step.badge || null,
    requires,
    text: translate(step.text),
    order: ORDERS[step.once],
  };
  if (step.spirit) quest.spirit = true;
  if (step.shiny) quest.shiny = true;
  if (step.reward) quest.reward = step.reward;
  return quest;
}

function eggQuest(key, sightings) {
  const first = sightings[0].loot;
  const species = +key.slice(4);
  const requires = {};
  if (first.badge) requires.badgeKey = first.badge;
  if (first.eggs != null) requires.eggs = first.eggs;
  return {
    id: key,
    card: key,
    name: DISPLAY_NAMES[key] || pokemonName(species),
    kind: "egg",
    locations: sightings.map(({ chapter, place }) => ({ chapter, place })),
    species: [species],
    art: species,
    gift: key,
    phase: null,
    weather: null,
    skies: first.skies || null,
    chance: null,
    after: null,
    badgeKey: first.badge || null,
    requires,
    text: translate(first.text),
    order: ORDERS[key],
  };
}

const quests = [];
const eggSightings = new Map();
for (const [chapter, entry] of chapters.entries()) {
  for (const step of entry.steps) {
    if (step.kind === "static" && IDS.includes(step.once)) {
      quests.push(staticQuest(step, chapter));
    }
    for (const [key, loot] of Object.entries(step.loot || {})) {
      if (!IDS.includes(key)) continue;
      const sightings = eggSightings.get(key) || [];
      sightings.push({ chapter, place: translate(step.name), loot });
      eggSightings.set(key, sightings);
    }
  }
}
for (const [key, sightings] of eggSightings) quests.push(eggQuest(key, sightings));
quests.sort((a, b) => a.order - b.order);

// One record per line makes client data updates reviewable.
const list = (rows) => `[\n${rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]`;
console.log(`// Generated from the local PokeCatch client by dev/extract-quests.cjs.
(function (root) {
  const data = {
    version: 1,
    quests: ${list(quests)},
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchQuestData = data;
})(typeof self !== "undefined" ? self : this);`);
