// Run with Node 22: node --expose-internals dev/extract-wild-data.cjs app.js > dex-wild-data.js
// Reads literal client data without executing the game or accessing a server.
const { readFileSync } = require("node:fs");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const client = readFileSync(process.argv[2], "utf8");
const bindings = { "a.UNOWN.ids": unownIds() };

function unownIds() {
  // The Unown alphabetical form ids are the 201xx forms.
  return Array.from({ length: 28 }, (_, index) => 20101 + index);
}

function literal(node, source) {
  if (node.type === "Literal") return node.value;
  if (node.type === "SequenceExpression") return literal(node.expressions[0], source);
  if (node.type === "ArrayExpression") return node.elements.flatMap((entry) =>
    entry.type === "SpreadElement" ? literal(entry.argument, source) : [literal(entry, source)]);
  if (node.type === "ObjectExpression") return Object.fromEntries(node.properties.map(({ key, value }) =>
    [key.name ?? key.value, literal(value, source)]));
  if (node.type === "UnaryExpression" && node.operator === "!") return !literal(node.argument, source);
  if (node.type === "UnaryExpression" && node.operator === "-") return -literal(node.argument, source);
  const key = source.slice(node.start, node.end);
  if (Object.hasOwn(bindings, key)) return bindings[key];
  throw new Error(`Unrecognized data expression ${key.slice(0, 120)}`);
}

function extract(anchor) {
  const start = client.indexOf(anchor);
  if (start < 0) throw new Error(`Missing ${anchor}`);
  const node = parseExpressionAt(client, start + anchor.length, { ecmaVersion: "latest" });
  return literal(node.expressions?.[0] ?? node, client);
}

function extractAt(marker) {
  const start = client.indexOf(marker);
  if (start < 0) throw new Error(`Missing ${marker}`);
  const brace = client.indexOf("{", start);
  if (brace < 0) throw new Error(`Missing object for ${marker}`);
  const node = parseExpressionAt(client, brace, { ecmaVersion: "latest" });
  return literal(node.expressions?.[0] ?? node, client);
}

bindings.vr = extract("const vr=");
const weather = extractAt("WEATHER:{");
const conditionalWild = extractAt("CONDITIONAL_WILD:{");
const timeWeights = extractAt("TIME_WEIGHTS:{");
const pokemon = extract("a.POKEDEX=");
const chapters = extract("CHAPTERS:");
const regions = extract("REGIONS:");
const optional = (fn, fallback = null) => {
  try { return fn(); } catch (error) { return fallback; }
};
const rareWild = optional(() => extract("RARE_WILD:"), {});
const rareShare = optional(() => extract("RARE_SHARE:"), 0);
const dailySpots = optional(() => extract("DAILY_SPOTS:"), []);
const zoneExtras = optional(() => extract("ZONE_EXTRAS:"), {});
const phenomena = optional(() => extract("PHENOMENA:"), null);
const timeEvolutions = optional(() => extract("TIME_EVOLUTIONS:"), {});
const wildEvolvedLevels = optional(() => extract("WILD_EVOLVED_LEVELS:"), 2);
const stageOdds = optional(() => extract("STAGE_ODDS:"), [70, 25, 5]);
const maxLevel = optional(() => extract("MAX_LEVEL:"), 100);
const trainerItemEvoLevel = optional(() => extract("TRAINER_ITEM_EVO_LEVEL:"), 40);
const unown = optional(() => extract("a.UNOWN="), { ids: unownIds() });

const formsStart = client.indexOf("a.FORMS=function(){const h=");
if (formsStart < 0) throw new Error("Missing a.FORMS");
const formsArrayStart = client.indexOf("[", formsStart);
const formsNode = parseExpressionAt(client, formsArrayStart, { ecmaVersion: "latest" });
const forms = Function(`return (${client.slice(formsArrayStart, formsNode.end)})`)();

const pokedex = new Map(pokemon.map((entry) => [entry.id, entry]));
const types = {};
const baby = [];
const legendary = [];
const mythical = [];
for (const entry of pokemon) {
  if (entry.types) types[entry.id] = entry.types;
  if (entry.baby) baby.push(entry.id);
  if (entry.legendary) legendary.push(entry.id);
  if (entry.mythical) mythical.push(entry.id);
}
const formBase = {};
const formTypes = {};
const formEvolutions = {};
const formNames = {};
for (const form of forms) {
  formBase[form.id] = form.base;
  formTypes[form.id] = form.types;
  formNames[form.id] = { base: form.base, form: form.form, slug: form.slug, types: form.types, weather: form.weather || null, season: form.season || null };
  if (form.evo) formEvolutions[form.id] = form.evo;
}

const data = {
  weather,
  conditionalWild,
  timeWeights,
  forms,
  formBase,
  formTypes,
  formEvolutions,
  formNames,
  types,
  baby,
  legendary,
  mythical,
  unown,
  chapters,
  regions,
  rareWild,
  rareShare,
  dailySpots,
  zoneExtras,
  phenomena,
  timeEvolutions,
  wildEvolvedLevels,
  stageOdds,
  maxLevel,
  trainerItemEvoLevel,
};

const block = (object) => {
  const rows = Object.entries(object).map(([key, value]) =>
    `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return rows.length ? `{\n${rows.join(",\n")}\n  }` : "{}";
};

console.log(`// Generated from the local PokeCatch client by dev/extract-wild-data.cjs.
(function (root) {
  const data = {
    weather: ${JSON.stringify(weather)},
    conditionalWild: ${JSON.stringify(conditionalWild)},
    timeWeights: ${JSON.stringify(timeWeights)},
    forms: ${JSON.stringify(forms)},
    formBase: ${JSON.stringify(formBase)},
    formTypes: ${JSON.stringify(formTypes)},
    formEvolutions: ${JSON.stringify(formEvolutions)},
    formNames: ${JSON.stringify(formNames)},
    types: ${JSON.stringify(types)},
    baby: ${JSON.stringify(baby)},
    legendary: ${JSON.stringify(legendary)},
    mythical: ${JSON.stringify(mythical)},
    unown: ${JSON.stringify(unown)},
    chapters: ${JSON.stringify(chapters)},
    regions: ${JSON.stringify(regions)},
    rareWild: ${JSON.stringify(rareWild)},
    rareShare: ${JSON.stringify(rareShare)},
    dailySpots: ${JSON.stringify(dailySpots)},
    zoneExtras: ${JSON.stringify(zoneExtras)},
    phenomena: ${JSON.stringify(phenomena)},
    timeEvolutions: ${JSON.stringify(timeEvolutions)},
    wildEvolvedLevels: ${JSON.stringify(wildEvolvedLevels)},
    stageOdds: ${JSON.stringify(stageOdds)},
    maxLevel: ${JSON.stringify(maxLevel)},
    trainerItemEvoLevel: ${JSON.stringify(trainerItemEvoLevel)},
    phases: ${JSON.stringify([
      { key: "morning", from: 8, name: "Matin", icon: "🌅" },
      { key: "day", from: 10, name: "Jour", icon: "☀️" },
      { key: "night", from: 20, name: "Nuit", icon: "🌙" },
    ])},
    seasons: ${JSON.stringify([
      { key: "spring", name: "Printemps", icon: "🌸" },
      { key: "summer", name: "Été", icon: "☀️" },
      { key: "autumn", name: "Automne", icon: "🍂" },
      { key: "winter", name: "Hiver", icon: "❄️" },
    ])},
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchWildData = data;
})(typeof self !== "undefined" ? self : this);`);
