// Run with Node 22: node --expose-internals dev/extract-dex-sources.cjs app.js lang-zh.js
// Reads literal client data without executing the game or accessing a server.
const { readFileSync } = require("node:fs");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const { namespaceOf } = require("./lib/client-ast.cjs");
const { createHash } = require("node:crypto");
const { parse } = require("internal/deps/acorn/acorn/dist/acorn");
const acornOptions = { ecmaVersion: "latest" };
const keyOf = (property) => property.key?.name ?? property.key?.value;
const propertyOf = (node, name) => node?.properties?.find((property) => keyOf(property) === name)?.value;

function expression(source, offset) {
  const node = parseExpressionAt(source, offset, acornOptions);
  return node.expressions?.[0] ?? node;
}

function extractNode(source, anchor, optional = false) {
  const start = source.indexOf(anchor);
  if (start < 0) {
    if (optional) return undefined;
    throw new Error(`Missing ${anchor}`);
  }
  return expression(source, start + anchor.length);
}

function children(node) {
  return Object.values(node).flat().filter((value) => value?.type);
}

// Only look in the lexical blocks that enclose the data. Minified aliases are
// resolved by their declaration and never evaluated as application code.
function bindingsAt(node, offset, bindings = new Map()) {
  for (const statement of Array.isArray(node.body) ? node.body : []) {
    if (statement.start >= offset) break;
    if (statement.type !== "VariableDeclaration") continue;
    for (const { id, init } of statement.declarations) {
      if (id.type === "Identifier" && init?.end <= offset) bindings.set(id.name, init);
    }
  }
  const child = children(node).find((entry) => entry.start <= offset && offset < entry.end);
  return child ? bindingsAt(child, offset, bindings) : bindings;
}

function readLiteral(source, bindings = new Map(), ignoredKeys = []) {
  function literal(node) {
    if (node.type === "Literal") return node.value;
    if (node.type === "ArrayExpression") return node.elements.flatMap((entry) =>
      entry.type === "SpreadElement" ? literal(entry.argument) : [literal(entry)]);
    if (node.type === "ObjectExpression") return Object.fromEntries(node.properties
      .filter((property) => !ignoredKeys.includes(keyOf(property)))
      .map((property) => [keyOf(property), literal(property.value)]));
    if (node.type === "UnaryExpression" && node.operator === "!") return !literal(node.argument);
    if (node.type === "UnaryExpression" && node.operator === "-") return -literal(node.argument);
    if (node.type === "Identifier" && bindings.has(node.name)) return literal(bindings.get(node.name));
    const key = source.slice(node.start, node.end);
    // Only the base ID belongs in the chapter species table. Letters use form IDs.
    if (/^[\w$]+\.UNOWN\.ids$/.test(key)) return [201];
    throw new Error(`Unrecognized data expression ${key.slice(0, 100)}`);
  }
  return literal;
}

function readInputs(clientPath, languagePath) {
  const client = readFileSync(clientPath, "utf8");
  const namespace = namespaceOf(client);
  const language = readFileSync(languagePath, "utf8");
  const chapterNode = extractNode(client, "CHAPTERS:");
  const bindings = bindingsAt(parse(client, acornOptions), chapterNode.start);
  // Route pool is used for trainers. The wild data comes from habitat, species, or areas.
  const chapters = readLiteral(client, bindings, ["pool"])(chapterNode);
  const literal = readLiteral(client);
  const zh = readLiteral(language)(extractNode(language, '["zh-Hans"]='));
  const strings = readLiteral(language)(extractNode(language, '(window.I18N=window.I18N||{})["zh-Hans"]='));
  const pokemon = new Map(literal(extractNode(client, namespace + ".POKEDEX=")).map((entry) => [entry.id, entry]));
  const provenance = `// Client SHA-256 ${sha256(client)}; zh-Hans SHA-256 ${sha256(language)}.`;
  return { client, namespace, chapters, literal, pokemon, zh, translate: (text) => strings[text] || text, provenance };
}

function sha256(source) {
  return createHash("sha256").update(source).digest("hex");
}

function encounterRegistry(bindings, namespace) {
  const proxy = bindings.get(namespace);
  if (proxy?.type !== "NewExpression" || proxy.callee.name !== "Proxy") return;
  const getter = propertyOf(proxy.arguments[1], "get");
  const key = getter?.params?.[1];
  if (key?.type !== "Identifier") return;

  // In proxy-based clients, the getter reads registered keys from the backing object.
  for (const statement of getter.body.body ?? []) {
    const branch = statement.type === "IfStatement" ? statement.consequent : statement;
    if (branch.type !== "ReturnStatement") continue;
    const value = branch.argument;
    if (value?.type !== "MemberExpression" || !value.computed ||
        value.property.type !== "Identifier" || value.property.name !== key.name ||
        value.object.type !== "Identifier") continue;
    const name = value.object.name;
    if (propertyOf(bindings.get(name), "ENCOUNTERS")) return name;
  }
}

function extractEncounters(client, namespace, literal) {
  const encounterNode = extractNode(client, namespace + ".ENCOUNTERS=");
  const encounters = literal(encounterNode);
  const ast = parse(client, acornOptions);
  const bindings = bindingsAt(ast, encounterNode.start);
  const registry = encounterRegistry(bindings, namespace);
  for (const match of client.matchAll(/Object\.assign\(\s*([\w$]+)\.ENCOUNTERS\s*,\s*/g)) {
    const target = match[1];
    if (target !== namespace && target !== registry) continue;
    if (bindingsAt(ast, match.index).get(target) !== bindings.get(target)) continue;
    Object.assign(encounters, literal(expression(client, match.index + match[0].length)));
  }
  return encounters;
}

function generate(clientPath, languagePath) {
  const { client, namespace, chapters, literal, pokemon, zh, translate, provenance } = readInputs(clientPath, languagePath);
  const habitats = literal(extractNode(client, namespace + ".HABITATS="));
  const encounters = extractEncounters(client, namespace, literal);
  const safariNode = extractNode(client, "SAFARI_DAYS:", true);
  const safariConfig = safariNode ? literal(safariNode) : null;
  const itemNames = literal(extractNode(client, namespace + ".ITEM_NAMES="));
  const itemName = (key) => zh.items?.[key] || translate(itemNames[key]) || key;
  const formList = propertyOf(extractNode(client, namespace + ".KALOS=", true), "forms");
  const forms = new Map((formList ? literal(formList) : []).map((form) => [form.id, form]));
  const allowedId = (id) => Number.isInteger(id) && id >= 1 && id <= 721;
  const baseId = (id) => forms.get(id)?.base ?? id;
  const wildId = (id) => {
    const species = pokemon.get(baseId(id));
    return !!species && !species.legendary && !species.mythical && !species.baby;
  };
  function habitatKey(step) {
    if (step.habitat) return step.habitat;
    if (step.areas?.length) return `${step.name}|${step.areas.join("+")}`;
    if (step.species?.length) return `${step.name}|species`;
    return null;
  }

  function habitatRows(step, maxId) {
    const habitat = habitats[habitatKey(step)];
    const rows = {};
    const include = (id) => {
      const base = baseId(id);
      return allowedId(base) && base <= maxId && (wildId(id) || habitat?.allow?.includes(id));
    };
    if (habitat) {
      for (const [condition, pool] of Object.entries(habitat)) {
        if (condition === "lv" || condition === "allow") continue;
        for (const [id, weight] of Object.entries(pool)) {
          if (!include(+id)) continue;
          if (!weight && !(habitat.base?.[id] > 0)) continue;
          (rows[id] ??= {})[condition] = weight > 0 ? 1 : 0;
        }
      }
      return rows;
    }
    for (const id of step.species || []) if (include(id)) rows[id] = { base: 1 };
    if (step.species) return rows;

    // The client uses its generic encounter table for routes without a habitat.
    for (const area of step.areas || []) {
      const entries = encounters[area] || [];
      const staticOnly = entries.every((entry) => /static/.test(entry[4]));
      for (const [id, , max, weight, method, time] of entries) {
        if (!weight || max >= 100 || !include(id)) continue;
        if (/gift|static|npc-trade|pokeflute|squirt-bottle|roaming|honey-tree|pokemon-ranger|feebas-tile/.test(method) &&
            !/walk|surf|rod/.test(method) && !(staticOnly && /static/.test(method))) continue;
        if (time) {
          for (const [index, phase] of ["morning", "day", "night"].entries()) {
            if (time[index] > 0) (rows[id] ??= {})[phase] = 1;
          }
        } else {
          (rows[id] ??= {}).base = 1;
        }
      }
    }
    return rows;
  }

  const safariDays = (() => {
    if (!safariConfig || !Array.isArray(safariConfig.types)) return null;
    const safariStep = chapters.flatMap(({ steps }) => steps)
      .find((step) => step.name === safariConfig.zone && step.areas?.length);
    const rows = safariStep ? habitatRows(safariStep, 721) : {};
    const members = {};
    for (const key of Object.keys(rows)) {
      const id = +key;
      const types = pokemon.get(id)?.types || pokemon.get(baseId(id))?.types || [];
      if (types.length) members[id] = types;
    }
    return { zone: safariConfig.zone, types: safariConfig.types, members };
  })();

  const chapterData = [];
  const wild = [];
  const rewards = [];
  const questLocations = {};
  const storyItems = {};
  const maxIds = { kanto: 151, johto: 251, hoenn: 386, sinnoh: 493, unova: 649, kalos: 721 };

  for (const [chapter, entry] of chapters.entries()) {
    const region = entry.reg || "kanto";
    chapterData.push({ name: translate(entry.name), region, day: entry.day, weather: entry.weather });
    for (const step of entry.steps) {
      const place = translate(step.name);
      const location = { chapter, place };
      const times = { phase: step.night ? "night" : step.day ? "day" : undefined, tide: step.tide };
      if (step.kind === "route" && step.wild && !entry.league) {
        const members = habitatRows(step, maxIds[region]);
        if (Object.keys(members).length) {
          wild.push({
            ...location, ...times, members,
            ...(safariDays && step.name === safariDays.zone ? { safari: true } : {}),
          });
        }
      }
      if (step.kind === "unlock" && step.once) {
        const name = step.once === "silph-scope" ? "西尔佛检视镜" : itemName(step.once);
        questLocations[step.once] = { ...location, name };
      }
      if (step.kind === "find" && step.item) storyItems[step.item] = { ...location, key: step.once };
      if (step.kind === "gift") {
        const { gift, byStarter } = step;
        for (const item of gift.items || []) storyItems[item] = { ...location, key: gift.key };
        const common = { ...location, kind: "gift", key: gift.key, badge: step.badge && translate(step.badge), badgeKey: step.badge };
        if (byStarter) {
          const starter = chapters.flatMap(({ steps }) => steps).find(({ gift }) => gift?.key === byStarter.starter);
          for (const choice of starter.gift.choices) {
            const options = byStarter[choice]?.gift || gift;
            if (options.choices) rewards.push({ ...common, ids: options.choices, starter: [byStarter.starter, choice] });
          }
        } else if (gift.choices) {
          rewards.push({ ...common, ids: gift.choices });
        }
      }
      if (step.kind === "static") {
        const conditions = {
          ...location, ...times, after: step.after, skies: step.skies, caught: step.caught,
          item: step.needs, amount: step.needN, chance: step.chance,
        };
        if (step.reward?.choices) {
          rewards.push({ ...conditions, kind: "gift", key: step.reward.key, ids: step.reward.choices, fight: step.id });
        } else if (allowedId(baseId(step.id)) && !step.spirit && !step.nocatch) {
          rewards.push({ ...conditions, kind: "static", key: step.once, ids: [step.id] });
        }
      }
      if (step.kind === "egg") {
        rewards.push({ ...location, kind: "egg", key: step.once, ids: [].concat(step.id) });
      }
      if (step.kind === "trade") {
        for (const [item, id] of step.offers) rewards.push({ ...location, kind: "fossil", item, ids: [id] });
      }
      for (const [key, loot] of Object.entries(step.loot || {})) {
        if (key.startsWith("egg:") && allowedId(+key.slice(4)) && loot.sure !== false) {
          rewards.push({ ...location, ...times, kind: "egg", key, ids: [+key.slice(4)],
            badge: loot.badge && translate(loot.badge), badgeKey: loot.badge, eggs: loot.eggs, skies: loot.skies });
        }
      }
    }
  }

  const requiredItems = new Set(rewards.map(({ item }) => item).filter(Boolean));
  const items = Object.fromEntries([...requiredItems].map((key) => [key, itemName(key)]));

  // One record per line makes client data updates reviewable.
  const list = (rows) => `[\n${rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n")}\n  ]`;
  console.log(`// Generated from the local PokeCatch client by dev/extract-dex-sources.cjs.
${provenance}
(function (root) {
  const data = {
    chapters: ${list(chapterData)},
    wild: ${list(wild)},
    rewards: ${list(rewards)},
    questLocations: ${JSON.stringify(questLocations)},
    storyItems: ${JSON.stringify(storyItems)},
    items: ${JSON.stringify(items)},
    safariDays: ${JSON.stringify(safariDays)},
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchDexSourceData = data;
})(typeof self !== "undefined" ? self : this);`);
}

if (require.main === module) generate(...process.argv.slice(2));
module.exports = { readInputs };
