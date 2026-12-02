// Run with Node 22: node --expose-internals dev/extract-habitat-data.cjs app.js > dex-habitat-data.js
// Reads literal client data without executing the game or accessing a server.
const { readFileSync } = require("node:fs");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const client = readFileSync(process.argv[2], "utf8");
const bindings = {};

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

const habitats = extract(client, "a.HABITATS=");
const encounters = extract(client, "a.ENCOUNTERS=");

// The client keys habitats by "step|areas"; consumers only need the areas part.
const keyed = Object.fromEntries(Object.entries(habitats).map(([key, value]) => [
  key.includes("|") ? key.split("|").slice(1).join("|") : key,
  value,
]));

// One record per line makes client data updates reviewable.
const block = (entries) => `{\n${entries.map(([key, value]) =>
  `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n")}\n  }`;

console.log(`// Generated from the local PokeCatch client by dev/extract-habitat-data.cjs.
(function (root) {
  const data = {
    habitats: ${block(Object.entries(keyed))},
    encounters: ${block(Object.entries(encounters))},
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchHabitatData = data;
})(typeof self !== "undefined" ? self : this);`);
