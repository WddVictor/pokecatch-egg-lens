// Run with Node 22: node --expose-internals dev/extract-habitat-data.cjs app.js > dex-habitat-data.js
// Reads literal client data without executing the game or accessing a server.
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const { namespaceOf } = require("./lib/client-ast.cjs");
const client = readFileSync(process.argv[2], "utf8");
const namespace = namespaceOf(client);

function literal(node, source) {
  if (node.type === "Literal") return node.value;
  if (node.type === "ArrayExpression") return node.elements.flatMap((entry) =>
    entry.type === "SpreadElement" ? literal(entry.argument, source) : [literal(entry, source)]);
  if (node.type === "ObjectExpression") return Object.fromEntries(node.properties.map(({ key, value }) =>
    [key.name ?? key.value, literal(value, source)]));
  if (node.type === "UnaryExpression" && node.operator === "!") return !literal(node.argument, source);
  if (node.type === "UnaryExpression" && node.operator === "-") return -literal(node.argument, source);
  const key = source.slice(node.start, node.end);
  throw new Error(`Unrecognized data expression ${key.slice(0, 100)}`);
}

function extract(source, anchor) {
  const start = source.indexOf(anchor);
  if (start < 0) throw new Error(`Missing ${anchor}`);
  const node = parseExpressionAt(source, start + anchor.length, { ecmaVersion: "latest" });
  const object = node.type === "SequenceExpression" ? node.expressions[0] : node;
  if (object.type !== "ObjectExpression") throw new Error(`Expected object after ${anchor}`);
  return literal(object, source);
}

const habitats = extract(client, namespace + ".HABITATS=");
const encounters = extract(client, namespace + ".ENCOUNTERS=");

// The client keys habitats by "step|areas"; most consumers only need the areas part.
const areasKeyOf = (key) => (key.includes("|") ? key.split("|").slice(1).join("|") : key);
const nameOf = (key) => (key.includes("|") ? key.slice(0, key.indexOf("|")) : key);

// Some distinct habitats share the same areas; keep the historical last-wins map,
// but also expose every original key and every variant so none are lost.
const keyed = Object.fromEntries(Object.entries(habitats).map(([key, value]) => [areasKeyOf(key), value]));
const grouped = {};
for (const [key, value] of Object.entries(habitats)) {
  (grouped[areasKeyOf(key)] ??= []).push({ name: nameOf(key), key, value });
}
const habitatVariants = Object.fromEntries(Object.entries(grouped).filter(([, list]) => list.length > 1));

// One record per line makes client data updates reviewable.
const block = (object) => {
  const rows = Object.entries(object).map(([key, value]) =>
    `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return rows.length ? `{\n${rows.join(",\n")}\n  }` : "{}";
};
const variantsBlock = () => {
  const rows = Object.entries(habitatVariants).map(([areasKey, list]) =>
    `    ${JSON.stringify(areasKey)}: [\n${list.map((variant) => `      ${JSON.stringify(variant)}`).join(",\n")}\n    ]`);
  return rows.length ? `{\n${rows.join(",\n")}\n  }` : "{}";
};

const sha = createHash("sha256").update(client).digest("hex");
console.log(`// Generated from the local PokeCatch client by dev/extract-habitat-data.cjs.
// Client SHA-256: ${sha}
(function (root) {
  const data = {
    habitats: ${block(keyed)},
    habitatVariants: ${variantsBlock()},
    habitatsByKey: ${block(habitats)},
    encounters: ${block(encounters)},
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.PokecatchHabitatData = data;
})(typeof self !== "undefined" ? self : this);`);
