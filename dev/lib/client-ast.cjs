const { runInNewContext } = require("node:vm");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

function namespaceOf(source) {
  const namespace = /([\w$]+)\.POKEDEX\s*=\s*\[/.exec(source)?.[1];
  if (!namespace) throw new Error("Missing client data namespace");
  return namespace;
}

// A bundle can assign modules through a proxy and read them through its registry.
function moduleBindings(source, modules) {
  const names = Object.keys(modules).join("|");
  const references = source.matchAll(new RegExp("([A-Za-z_$][\\w$]*)\\.(?:" + names + ")\\b", "g"));
  return Object.fromEntries(Array.from(references, match => [match[1], modules]));
}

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

function extractNode(source, marker) {
  const match = typeof marker === "string" ? null : marker.exec(source);
  const start = typeof marker === "string" ? source.indexOf(marker) : (match?.index ?? -1);
  if (start < 0) throw new Error(`Missing ${marker}`);
  const parsed = parseExpressionAt(source, start + (match?.[0] ?? marker).length, { ecmaVersion: "latest" });
  return parsed.expressions?.[0] ?? parsed;
}

function evaluateNode(node, source, bindings = Object.create(null)) {
  return runInNewContext(`(${source.slice(node.start, node.end)})`, bindings, { timeout: 2000 });
}

function extract(source, marker, { eval: evaluate = false } = {}) {
  const node = extractNode(source, marker);
  return evaluate ? evaluateNode(node, source) : literal(node, source);
}

function keyOf(node) {
  return node?.key?.name ?? node?.key?.value;
}

function property(node, key) {
  return node.properties?.find((item) => keyOf(item) === key)?.value;
}

function initializers(source, marker) {
  const statement = extractNode(source, marker).callee?.body?.body?.[0];
  if (statement?.type !== "VariableDeclaration") throw new Error(`Missing initializers for ${marker}`);
  return statement.declarations.map(({ init }) => init);
}

function number(source, marker) {
  const value = extract(source, marker);
  if (typeof value !== "number") throw new Error(`Missing numeric ${marker}`);
  return value;
}

module.exports = {
  namespaceOf,
  moduleBindings,
  literal,
  extractNode,
  evaluateNode,
  extract,
  keyOf,
  property,
  initializers,
  number,
};
