// Run with Node 22: node --expose-internals dev/extract-wild-data.cjs app.js > dex-wild-data.js
// Read declarative client expressions without running the bundle.
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const { namespaceOf, moduleBindings } = require("./lib/client-ast.cjs");
const client = readFileSync(process.argv[2], "utf8");
const namespace = namespaceOf(client);
const bindings = {};
const first = (node) => node.type === "SequenceExpression" ? node.expressions[0] : node;
const expressionAt = (offset) => parseExpressionAt(client, offset, { ecmaVersion: "latest" });
function after(anchor) {
  const start = client.indexOf(anchor);
  if (start < 0) throw new Error(`Missing ${anchor}`);
  return first(expressionAt(start + anchor.length));
}
function member(node, key, optional = false) {
  const prop = node.properties?.find((entry) => (entry.key?.name ?? entry.key?.value) === key);
  if (!prop && optional) return undefined;
  if (!prop) throw new Error(`Missing declarative property ${key}`);
  return prop.value;
}
function bind(pattern, value, scope) {
  if (pattern.type === "Identifier") {
    scope[pattern.name] = value;
  } else if (pattern.type === "ArrayPattern") {
    pattern.elements.forEach((item, index) => bind(item, value[index], scope));
  } else {
    throw new Error(`Unsupported data binding ${pattern.type}`);
  }
}

// This allowlist covers the arrays and small row projections used by the data
// declarations. Calls cannot invoke a game function or a host API.
function literal(node, scope = bindings) {
  const read = (entry) => literal(entry, scope);
  switch (node.type) {
    case "Literal": return node.value;
    case "Identifier":
      if (Object.hasOwn(scope, node.name)) return scope[node.name];
      break;
    case "ArrayExpression":
      return node.elements.flatMap((entry) =>
        entry.type === "SpreadElement" ? [...read(entry.argument)] : [read(entry)]);
    case "ObjectExpression":
      return Object.fromEntries(node.properties.map(({ key, value, computed, kind }) => {
        if (computed || kind !== "init") throw new Error("Unsupported declarative property");
        return [key.name ?? key.value, read(value)];
      }));
    case "UnaryExpression":
      if (node.operator === "!") return !read(node.argument);
      if (node.operator === "-") return -read(node.argument);
      break;
    case "BinaryExpression":
      if (node.operator === "+") return read(node.left) + read(node.right);
      if (node.operator === "/") return read(node.left) / read(node.right);
      break;
    case "ConditionalExpression":
      return read(node.test) ? read(node.consequent) : read(node.alternate);
    case "LogicalExpression":
      if (node.operator === "||") return read(node.left) || read(node.right);
      break;
    case "TemplateLiteral":
      return node.quasis.map((part, index) =>
        part.value.cooked + (index < node.expressions.length ? read(node.expressions[index]) : "")).join("");
    case "ChainExpression": return read(node.expression);
    case "MemberExpression":
      if (!node.computed) {
        const object = read(node.object);
        if (node.optional && object == null) return undefined;
        if (object != null && Object.hasOwn(object, node.property.name)) return object[node.property.name];
      }
      break;
    case "CallExpression": {
      const { callee, arguments: args } = node;
      if (callee.type !== "MemberExpression" || callee.computed || args.length !== 1) break;
      const method = callee.property.name;
      if (method === "entries" && callee.object.name === "Object") return Object.entries(read(args[0]));
      const fn = args[0];
      if (!["map", "flatMap"].includes(method) || fn.type !== "ArrowFunctionExpression" || !fn.expression) break;
      const rows = read(callee.object);
      if (!Array.isArray(rows)) break;
      return rows[method]((value, index) => {
        const locals = { ...scope };
        fn.params.forEach((pattern, i) => bind(pattern, [value, index][i], locals));
        return literal(fn.body, locals);
      });
    }
  }
  throw new Error(`Unsupported data expression ${client.slice(node.start, node.end).slice(0, 120)}`);
}

const config = after(namespace + ".CONFIG=");
const storyStart = client.indexOf(namespace + ".STORY=");
const story = after(namespace + ".STORY=");
const pokemon = literal(after(namespace + ".POKEDEX="));
const evolutions = literal(after(namespace + ".EVOLUTIONS="));
const habitats = literal(after(namespace + ".HABITATS="));
const kalos = after(namespace + ".KALOS=");
const readConfig = (key) => literal(member(config, key));
const readStory = (key) => literal(member(story, key));
const unownCall = after(namespace + ".UNOWN=");
const [letters, ids] = unownCall.callee.body.body[0].declarations;
const unownIds = literal(ids.init, { [letters.id.name]: literal(letters.init) });
const pensionBerries = literal(member(member(config, "PENSION"), "BERRIES"));
bindings[namespace] = { UNOWN: { ids: unownIds }, KALOS: { forms: literal(member(kalos, "forms")) }, CONFIG: { PENSION: { BERRIES: pensionBerries } } };

// The literal Chapter table references the local data declarations just before
// STORY. Resolve their bindings structurally, since the minifier renames them.
const localStart = client.lastIndexOf("}();", storyStart) + 4;
const localSource = client.slice(localStart, storyStart);
for (const match of localSource.matchAll(/(?:^|;)const /g)) {
  const localData = expressionAt(localStart + match.index + match[0].length);
  for (const { left, right, operator } of localData.expressions ?? [localData]) {
    if (left?.type !== "Identifier" || operator !== "=") throw new Error("Unexpected Story data declaration");
    if (right.type !== "ArrowFunctionExpression") bindings[left.name] = literal(right);
  }
}

const formDeclarations = after(namespace + ".FORMS=").callee.body.body[0].declarations;
const formList = formDeclarations.find(({ init }) => init.type === "ArrayExpression").init;
Object.assign(bindings, moduleBindings(client.slice(formList.start, formList.end), bindings[namespace]));
const forms = formList.elements.flatMap((entry) => {
  if (entry.type !== "SpreadElement") return [literal(entry)];
  // Mega forms belong to a separate encounter mode. The normal form list
  // also spreads them from KALOS, through a filter over the entire Pokédex.
  if (/^\([\w$]+\.KALOS\?\.megas\|\|\[\]\)\.filter\(/.test(client.slice(entry.argument.start, entry.argument.end))) return [];
  return literal(entry.argument);
});
const formBase = Object.fromEntries(forms.map(({ id, base }) => [id, base]));
const formEvolutions = Object.fromEntries(forms.filter(({ evo }) => evo).map(({ id, evo }) => [id, evo]));
const formTypes = Object.fromEntries(forms.map(({ id, types }) => [id, types]));
const formNames = Object.fromEntries(forms.map(({ id, base, form, slug, types, weather, season }) =>
  [id, { base, form, slug, types, weather: weather || null, season: season || null }]));
const itemTable = readStory("ITEM_TABLE").map(([weight, row]) =>
  [row.item ?? (row.money ? "money" : row.stone ? "stone" : null), weight]);
if (itemTable.some(([key]) => key === null)) throw new Error("Unrecognized chapter item table row");

const dexById = new Map(pokemon.map((entry) => [entry.id, entry]));
for (const form of forms) dexById.set(form.id, { ...dexById.get(form.base), ...form });
const previous = new Map();
const children = new Map();
for (const [from, rows] of Object.entries({ ...evolutions, ...formEvolutions })) {
  for (const { to } of rows) if (!previous.has(to)) previous.set(to, +from);
}
function predecessor(id) {
  const from = previous.get(id);
  return dexById.get(from) && !dexById.get(from).baby ? from : undefined;
}
for (const id of previous.keys()) {
  const from = predecessor(id);
  if (from === undefined || !dexById.has(id)) continue;
  if (!children.has(from)) children.set(from, []);
  if (!dexById.get(id).legendary && !dexById.get(id).mythical) children.get(from).push(id);
}

// The client's rarity depends on the largest share in any static habitat
// subset, and on the strongest non-Mega member of the evolution family.
const largestShare = new Map();
for (const { base = {}, lv, ...subsets } of Object.values(habitats)) {
  const pools = [base, ...Object.entries(subsets).filter(([key]) => !key.startsWith("quest:"))
    .map(([, subset]) => ({ ...base, ...subset }))];
  for (const pool of pools) {
    const total = Object.values(pool).reduce((sum, weight) => sum + weight, 0);
    for (const [id, weight] of Object.entries(pool)) {
      if (!(weight > 0 && total > 0)) continue;
      const baseId = formBase[id] ?? +id;
      largestShare.set(baseId, Math.max(largestShare.get(baseId) || 0, 100 * weight / total));
    }
  }
}
const statsOverride = member(config, "BASE_STATS", true);
const baseStats = statsOverride ? literal(statsOverride) : {};
const hasSupremeArceus = Boolean(member(config, "ARCEUS_FORM_STAT", true));
const statTotal = (id) => Object.values({ ...dexById.get(id)?.stats, ...baseStats[id] })
  .reduce((sum, stat) => sum + stat, 0);
function familyMax(id) {
  return Math.max(statTotal(id), ...(children.get(id) || []).map(familyMax));
}
const tierMin = readConfig("TIER_MIN");
const tierCache = new Map();
function tierIndex(id) {
  if (tierCache.has(id)) return tierCache.get(id);
  const entry = dexById.get(id);
  let tier;
  if (entry.unique) tier = 4;
  else if (id === 493 && hasSupremeArceus) tier = 5;
  else if (entry.legendary || entry.mythical) tier = 3;
  else if (entry.baby) tier = entry.captureRate <= 45 ? 2 : entry.captureRate <= 120 ? 1 : 0;
  else {
    let root = id;
    let share = largestShare.get(id) || 0;
    for (let from; (from = predecessor(root)) !== undefined; root = from) {
      share = Math.max(share, largestShare.get(from) || 0);
    }
    const shareRank = share >= 15 ? 0 : share >= 5 ? 1 : 2;
    const score = Math.max(statTotal(id), familyMax(root) - 100);
    const statsRank = score >= 500 ? 2 : score >= 400 ? 1 : 0;
    tier = shareRank + statsRank >= 3 ? 2 : shareRank + statsRank === 2 ? 1 : 0;
    const from = predecessor(id);
    if (from !== undefined) tier = Math.max(tier, 1, Math.min(2, tierIndex(from)));
    tier = Math.max(tier, tierMin[id] ?? 0);
  }
  tierCache.set(id, tier);
  return tier;
}

const data = {
  weather: readConfig("WEATHER"),
  conditionalWild: readConfig("CONDITIONAL_WILD"),
  timeWeights: readConfig("TIME_WEIGHTS"),
  forms, formBase, formTypes, formEvolutions, formNames,
  types: Object.fromEntries(pokemon.map(({ id, types }) => [id, types])),
  baby: pokemon.filter(({ baby }) => baby).map(({ id }) => id),
  legendary: pokemon.filter(({ legendary }) => legendary).map(({ id }) => id),
  mythical: pokemon.filter(({ mythical }) => mythical).map(({ id }) => id),
  unown: { ids: unownIds, letters: literal(letters.init) },
  chapters: readStory("CHAPTERS"),
  regions: readStory("REGIONS"),
  rareWild: readStory("RARE_WILD"),
  rareShare: readStory("RARE_SHARE"),
  dailySpots: readConfig("DAILY_SPOTS"),
  zoneExtras: readConfig("ZONE_EXTRAS"),
  phenomena: readConfig("PHENOMENA"),
  timeEvolutions: readConfig("TIME_EVOLUTIONS"),
  wildEvolvedLevels: readConfig("WILD_EVOLVED_LEVELS"),
  stageOdds: readConfig("STAGE_ODDS"),
  maxLevel: readConfig("MAX_LEVEL"),
  trainerItemEvoLevel: readConfig("TRAINER_ITEM_EVO_LEVEL"),
  tiers: readConfig("TIERS"),
  tierIndex: Object.fromEntries(pokemon.map(({ id }) => [id, tierIndex(id)])),
  buffBerries: readConfig("BUFF_BERRIES"),
  berryBadges: readConfig("BERRY_BADGES"),
  buffMinutes: readConfig("BUFF_MIN"),
  horde: readConfig("HORDE"),
  itemTable,
  phases: [
    { key: "morning", from: 8, name: "Matin", icon: "🌅" },
    { key: "day", from: 10, name: "Jour", icon: "☀️" },
    { key: "night", from: 20, name: "Nuit", icon: "🌙" },
  ],
  seasons: [
    { key: "spring", name: "Printemps", icon: "🌸" },
    { key: "summer", name: "Été", icon: "☀️" },
    { key: "autumn", name: "Automne", icon: "🍂" },
    { key: "winter", name: "Hiver", icon: "❄️" },
  ],
};

const rows = Object.entries(data).map(([key, value]) => {
  if (key === "chapters") return `    chapters: [\n${value.map((row) => `      ${JSON.stringify(row)}`).join(",\n")}\n    ]`;
  return `    ${key}: ${JSON.stringify(value)}`;
});
const sha = createHash("sha256").update(client).digest("hex");
console.log(`// Generated from the local PokeCatch client by dev/extract-wild-data.cjs.
// Client SHA-256: ${sha}
(function (root) {
  const data = {
${rows.join(",\n")}
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchWildData = data;
})(typeof self !== "undefined" ? self : this);`);
