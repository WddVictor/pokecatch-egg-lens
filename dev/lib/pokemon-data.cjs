const {
  literal,
  extractNode,
  evaluateNode,
  extract,
  keyOf,
  property,
  initializers,
} = require("./client-ast.cjs");

const rotomNames = { heat: "加热", wash: "清洗", frost: "结冰", fan: "旋转", mow: "切割" };

function parse(client, language) {
  const zh = extract(language, '["zh-Hans"]=');
  const strings = extract(language, '(window.I18N=window.I18N||{})["zh-Hans"]=');
  const pokemonList = extract(client, "a.POKEDEX=");

  const evolutions = extract(client, "a.EVOLUTIONS=");
  for (const [marker, id] of client.matchAll(/a\.EVOLUTIONS\[(\d+)\]=\[\.\.\.a\.EVOLUTIONS\[\1\]\|\|\[\],/g)) {
    (evolutions[id] ??= []).push(extract(client, marker));
  }

  const formsFunction = extractNode(client, "a.FORMS=").callee;
  const formList = formsFunction.body.body
    .flatMap((statement) => statement.declarations || [])
    .map((declaration) => declaration.init)
    .find((node) => node?.type === "ArrayExpression" &&
      node.elements.some((entry) => entry.type === "ObjectExpression" && property(entry, "base")));
  if (!formList) throw new Error("Missing form definitions");

  const kalos = extractNode(client, "a.KALOS=");
  const kalosForms = property(kalos, "forms");
  const dexForms = [];
  for (const entry of [...formList.elements, ...kalosForms.elements]) {
    if (entry.type !== "ObjectExpression") continue;
    const id = literal(property(entry, "id"));
    const base = literal(property(entry, "base"));
    const labelNode = property(entry, "form");
    const eggNode = property(entry, "egg");
    dexForms.push({
      id,
      base,
      label: labelNode ? literal(labelNode) : "",
      ...(eggNode && { egg: literal(eggNode) }),
    });
  }

  const formInitializers = initializers(client, "a.FORMS=");
  const formsNode = formInitializers.at(-1);
  const battleForms = evaluateNode(formsNode, client, {
    a: {
      POKEDEX: pokemonList,
      KALOS: {
        forms: literal(property(kalos, "forms"), client),
        megas: literal(property(kalos, "megas"), client),
      },
    },
  });

  const [specialsNode] = initializers(client, "a.SPECIALS=");
  const specials = literal(specialsNode, client);

  const questEggs = {};
  const habitats = extractNode(client, "a.HABITATS=");
  for (const habitat of habitats.properties) {
    for (const entry of habitat.value.properties || []) {
      const key = keyOf(entry);
      if (!String(key).startsWith("quest:") || entry.value.type !== "ObjectExpression") continue;
      for (const species of entry.value.properties) questEggs[keyOf(species)] = key.slice(6);
    }
  }
  const eggVariant = extract(client, "SPIKY_PICHU:");
  const flipEvolutions = extract(client, "FLIP_EVOLUTIONS:");

  return {
    zh,
    strings,
    pokemonList,
    dexForms,
    battleForms,
    specials,
    evolutions,
    questEggs,
    eggVariant,
    flipEvolutions,
  };
}

function formName(form, baseName, strings) {
  if (form.mega) {
    const tag = form.tag || "";
    const template = tag === "P" ? "Primo-{name}" : tag.length > 1 ? "Méga-{name} {xy}" : "Méga-{name}";
    return (strings[template] || template).replace("{name}", baseName).replace("{xy}", tag[1] || "");
  }
  const label = strings[form.form] || form.form || "";
  return label ? `${baseName}（${label}）` : baseName;
}

function rotomNameOf(key) {
  const label = /^rotom-(.+)$/.exec(key)?.[1];
  return rotomNames[label] ? `${rotomNames[label]}洛托姆` : null;
}

function buildNames({ zh, strings, pokemonList, dexForms, battleForms, specials, questEggs }) {
  const names = new Map();
  for (const entry of pokemonList) {
    names.set(entry.id, zh.pokemon?.[entry.id]?.[0] || entry.name);
  }
  for (const form of battleForms) {
    const baseName = names.get(form.base);
    if (baseName != null) names.set(form.id, formName(form, baseName, strings));
  }
  for (const form of dexForms) {
    const baseName = names.get(form.base);
    if (baseName == null) continue;
    const label = strings[form.label] || form.label;
    names.set(form.id, label ? `${baseName}（${label}）` : baseName);
  }
  for (const [id, key] of Object.entries(questEggs || {})) {
    const name = rotomNameOf(key);
    if (name) names.set(Number(id), name);
  }
  for (const special of specials || []) {
    names.set(special.id, special.name || strings[special.label] || special.label || `#${special.id}`);
  }
  return names;
}

module.exports = { parse, buildNames, formName, rotomNameOf };
