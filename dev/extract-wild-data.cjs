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

// Config values are often followed by more comma-separated properties, which
// makes parseExpressionAt run past the literal into a sequence expression.
// Scan the balanced bracket instead and evaluate the data-only literal.
function balanced(marker) {
  const start = client.indexOf(marker);
  if (start < 0) throw new Error(`Missing ${marker}`);
  let index = start;
  while (index < client.length && client[index] !== "{" && client[index] !== "[") index++;
  const open = client[index];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let quote = null;
  let escape = false;
  const from = index;
  for (; index < client.length; index++) {
    const char = client[index];
    if (quote) {
      if (escape) escape = false;
      else if (char === "\\") escape = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") { quote = char; continue; }
    if (char === open) depth++;
    else if (char === close && --depth === 0) { index++; break; }
  }
  return Function(`return (${client.slice(from, index)})`)();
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
const evolutions = optional(() => extract("a.EVOLUTIONS="), {});
const tierMin = optional(() => balanced("TIER_MIN:{"), {});
const tierNames = optional(() => balanced("TIERS:[{key:"), []);
const buffBerries = optional(() => balanced("BUFF_BERRIES:{"), {});

// Port of the client's tierIndex(): the static tier of each species.
const dexById = new Map(pokemon.map((entry) => [entry.id, entry]));
const previous = {};
for (const [from, list] of Object.entries(evolutions)) {
  for (const entry of list || []) if (previous[entry.to] == null) previous[entry.to] = { from: +from, ...entry };
}
const tierCache = new Map();
function tierIndex(id) {
  if (tierCache.has(id)) return tierCache.get(id);
  const entry = dexById.get(id);
  if (!entry) return 0;
  let tier;
  if (entry.unique) tier = 4;
  else if (entry.legendary || entry.mythical) tier = 3;
  else {
    tier = entry.captureRate <= 45 ? 2 : entry.captureRate <= 120 ? 1 : 0;
    if (!entry.baby) {
      const pre = previous[id]?.from != null && dexById.get(previous[id].from) && !dexById.get(previous[id].from).baby
        ? previous[id].from : null;
      const evolves = (evolutions[id] || []).some((next) => dexById.get(next.to) && !dexById.get(next.to).legendary && !dexById.get(next.to).mythical);
      let stages = 0;
      for (let current = pre; current != null; current = previous[current]?.from != null && dexById.get(previous[current].from) && !dexById.get(previous[current].from).baby ? previous[current].from : null) stages++;
      if (pre != null) tier = Math.max(tier, evolves ? 1 : stages >= 2 ? 2 : 1);
      if (pre != null || !evolves) {
        const total = Object.values(entry.stats || {}).reduce((sum, value) => sum + value, 0);
        tier = Math.max(tier, total >= 500 ? 2 : total >= 450 ? 1 : 0);
      }
      tier = Math.max(tier, tierMin[id] ?? 0);
      if (pre != null) tier = Math.max(tier, Math.min(2, tierIndex(pre)));
    }
  }
  tierCache.set(id, tier);
  return tier;
}
const tierIndexById = Object.fromEntries(pokemon.map((entry) => [entry.id, tierIndex(entry.id)]));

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
  tiers: tierNames,
  tierIndex: tierIndexById,
  buffBerries,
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
    tiers: ${JSON.stringify(tierNames)},
    tierIndex: ${JSON.stringify(tierIndexById)},
    buffBerries: ${JSON.stringify(buffBerries)},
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
