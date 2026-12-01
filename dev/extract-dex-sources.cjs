// Run with Node 22: node --expose-internals dev/extract-dex-sources.cjs app.js lang-zh.js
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
const habitats = extract(client, 'a.HABITATS=');
const encounters = extract(client, 'a.ENCOUNTERS=');
const pokemon = new Map(extract(client, 'a.POKEDEX=').map((entry) => [entry.id, entry]));
const itemNames = extract(client, 'a.ITEM_NAMES=');
const zh = extract(language, '["zh-Hans"]=');
const strings = extract(language, '(window.I18N=window.I18N||{})["zh-Hans"]=');
const translate = (text) => strings[text] || text;
const itemName = (key) => zh.items?.[key] || translate(itemNames[key]) || key;
const allowedId = (id) => id >= 1 && id <= 649;
const wildId = (id) => allowedId(id) && !pokemon.get(id)?.legendary && !pokemon.get(id)?.mythical && !pokemon.get(id)?.baby;

function habitatKey(step) {
  if (step.habitat) return step.habitat;
  if (step.areas?.length) return `${step.name}|${step.areas.join("+")}`;
  if (step.species?.length) return `${step.name}|species`;
  return null;
}

function habitatRows(step, maxId) {
  const habitat = habitats[habitatKey(step)];
  const rows = {};
  const include = (id) => id <= maxId && (wildId(id) || (allowedId(id) && habitat?.allow?.includes(id)));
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

const chapterData = [];
const wild = [];
const rewards = [];
const questLocations = {};
const storyItems = {};
const maxIds = { kanto: 151, johto: 251, hoenn: 386, sinnoh: 493, unova: 649 };

for (const [chapter, entry] of chapters.entries()) {
  const region = entry.reg || "kanto";
  chapterData.push({ name: translate(entry.name), region, day: entry.day, weather: entry.weather });
  for (const step of entry.steps) {
    const place = translate(step.name);
    const location = { chapter, place };
    const times = { phase: step.night ? "night" : step.day ? "day" : undefined, tide: step.tide };
    if (step.kind === "route" && step.wild && !entry.league) {
      const members = habitatRows(step, maxIds[region]);
      if (Object.keys(members).length) wild.push({ ...location, ...times, members });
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
          rewards.push({ ...common, ids: options.choices, starter: [byStarter.starter, choice] });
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
      } else if (allowedId(step.id) && !step.spirit) {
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
      if (key.startsWith("egg:") && loot.sure !== false) {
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
(function (root) {
  const data = {
    chapters: ${list(chapterData)},
    wild: ${list(wild)},
    rewards: ${list(rewards)},
    questLocations: ${JSON.stringify(questLocations)},
    storyItems: ${JSON.stringify(storyItems)},
    items: ${JSON.stringify(items)},
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchDexSourceData = data;
})(typeof self !== "undefined" ? self : this);`);
