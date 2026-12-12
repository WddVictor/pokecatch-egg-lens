// Run with Node 22: node --expose-internals dev/extract-battle-data.cjs app.js lang-zh.js
// Reads literal client data without executing the game bundle or accessing a server.
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { parseExpressionAt } = require("internal/deps/acorn/acorn/dist/acorn");

const [clientPath, languagePath] = process.argv.slice(2);
if (!clientPath || !languagePath) {
  throw new Error("usage: extract-battle-data.cjs app.js lang-zh.js");
}
const client = readFileSync(clientPath, "utf8");
const language = readFileSync(languagePath, "utf8");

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

function property(node, key) {
  return node.properties?.find((item) => (item.key?.name ?? item.key?.value) === key)?.value;
}

function initializers(marker) {
  const statement = extractNode(client, marker).callee?.body?.body?.[0];
  if (statement?.type !== "VariableDeclaration") throw new Error(`Missing initializers for ${marker}`);
  return statement.declarations.map(({ init }) => init);
}

function number(source, marker) {
  const value = extract(source, marker);
  if (typeof value !== "number") throw new Error(`Missing numeric ${marker}`);
  return value;
}

const zh = extract(language, '["zh-Hans"]=');
const strings = extract(language, '(window.I18N=window.I18N||{})["zh-Hans"]=');
const pokemonList = extract(client, "a.POKEDEX=");
const moves = extract(client, "a.MOVES=");
const typeChart = extract(client, "a.TYPE_CHART=");
const evolutions = extract(client, "a.EVOLUTIONS=");
const kalos = extractNode(client, "a.KALOS=");
const formInitializers = initializers("a.FORMS=");
const megaLearnNode = formInitializers[0];
const formLearnNode = formInitializers.length >= 3 ? formInitializers[1] : null;
const formsNode = formInitializers.at(-1);
const megaLearn = literal(megaLearnNode, client);
const formLearn = formLearnNode ? literal(formLearnNode, client) : {};
const forms = evaluateNode(formsNode, client, {
  a: {
    POKEDEX: pokemonList,
    KALOS: {
      forms: literal(property(kalos, "forms"), client),
      megas: literal(property(kalos, "megas"), client),
    },
  },
});
const [specialsNode] = initializers("a.SPECIALS=");
const specials = literal(specialsNode, client);
for (const [, id, marker] of client.matchAll(/a\.EVOLUTIONS\[(\d+)\]=(\[\.\.\.a\.EVOLUTIONS\[\1\]\|\|\[\],)/g)) {
  const extra = literal(extractNode(client, `a.EVOLUTIONS[${id}]=${marker}`), client);
  (evolutions[id] ??= []).push(extra);
}

const story = extractNode(client, "a.STORY=");
const regions = literal(property(story, "REGIONS"), client).filter((region) => region.dex);
const chapters = property(story, "CHAPTERS").elements.map((chapter, index) => {
  const read = (node, key) => {
    const value = property(node, key);
    return value && literal(value, client);
  };
  const gym = property(chapter, "steps").elements.find((step) => read(step, "kind") === "gym");
  const readGym = (key) => gym && read(gym, key);
  return {
    index,
    region: read(chapter, "reg") || "kanto",
    league: read(chapter, "league"),
    gym: gym && {
      leader: readGym("leader"),
      sprite: readGym("sprite"),
      type: readGym("type"),
      champion: !!readGym("champion"),
      team: readGym("team")?.map(([id]) => id),
      badge: readGym("badge"),
    },
    badge: property(chapter, "steps").elements
      .map((step) => read(step, "champion") && read(step, "badge"))
      .find(Boolean),
  };
});
const leagueRegions = Object.fromEntries(regions.flatMap(({ key }) => {
  const local = chapters.filter((chapter) => chapter.region === key && chapter.league);
  if (!local.length) return [];
  const champion = local.find((chapter) => chapter.gym?.champion)?.gym;
  return [[key, {
    lastChapter: local.at(-1).index,
    championBadge: champion.badge,
    championLeader: champion.leader,
    members: local.map(({ gym: { leader, sprite, type, champion, team } }) =>
      ({ leader, sprite, type, champion, team })),
  }]];
}));
const dailyRegions = regions.map(({ key, dex }) => {
  const local = chapters.filter((chapter) => chapter.region === key);
  const finale = local.findLast((chapter) => chapter.league) || local.at(-1);
  return { key, dex, chapter: finale.index, badge: finale.badge };
});
const shinyDex = extract(client, "SHINY_DEX:");
const shinyDexExcluded = literal(property(extractNode(client, "ONLINE_TRADE:"), "QUEST"), client);
const candyRun = extract(client, "CANDY_RUN:", { eval: true });
const blocBoss = extract(client, "BLOC_BOSS:", { eval: true });
const clientConfig = extractNode(client, "a.CONFIG=");
const eliteConfig = property(clientConfig, "ELITE");
const legendZoneConfig = property(clientConfig, "LEGEND_ZONE");
const cellsConfig = property(clientConfig, "CELLS");
const legendExport = client.indexOf("a.LegendZones={");
const legendStart = client.lastIndexOf("function(){const t=()=>a.Game,", legendExport);
if (legendExport < 0 || legendStart < 0) throw new Error("Missing LegendZones data module");
const legendSource = client.slice(legendStart, legendExport);
const legendExportSource = client.slice(legendExport, legendExport + 2400);
const legendName = (key) => new RegExp(`${key}:(\\w+)`).exec(legendExportSource)?.[1];
const zonesName = legendName("ZONES");
const roamName = legendName("ROAM_ZONES");
const adjName = legendName("ELITE_ADJ");
const chromaName = legendName("ELITE_CHROMA");
if (!zonesName || !roamName || !adjName || !chromaName) {
  throw new Error("Missing LegendZones export members");
}
const doorHelperMatch = /(?:[,;]|const )([A-Za-z_$][\w$]*)=([A-Za-z_$][\w$]*)=>(?=\(?\{\s*cond:\{\s*kind:"door"\s*,\s*key:\2\s*\})/
  .exec(legendSource);
if (!doorHelperMatch) throw new Error("Missing door condition helper");
const doorHelperName = doorHelperMatch[1];
const doorHelper = evaluateNode(
  extractNode(legendSource, new RegExp(`(?:[,;]|const )${doorHelperName}=(?=[A-Za-z_$][\\w$]*=>)`)),
  legendSource);
const conditionBindings = Object.fromEntries(
  [...legendSource.matchAll(/(?:[,;]|const |let |var )([A-Za-z_$][\w$]*)=(?=\{kind:"(?:owns|eggs)")/g)]
    .map((match) => [match[1], extract(legendSource,
      new RegExp(`(?:[,;]|const |let |var )${match[1]}=(?=\\{kind:"(?:owns|eggs)")`))]));
const legendBindings = {
  a: { CONFIG: { CELLS: literal(cellsConfig, client) } },
  ...conditionBindings,
  [doorHelperName]: doorHelper,
};
const legendZones = {
  ZONES: evaluateNode(extractNode(legendSource, new RegExp(`(?:[,;]|const )${zonesName}=(?=\\[\\{id:)`)),
    legendSource, legendBindings),
  ROAM_ZONES: evaluateNode(extractNode(legendSource, new RegExp(`(?:[,;]|const )${roamName}=(?=\\[\\{roam:)`)),
    legendSource, legendBindings),
  ELITE: {
    ...Object.fromEntries(["TIERS", "REWARDS", "HURT", "RESIST", "OVER", "BASE", "HP", "POWER", "LEGENDS", "ITEMS", "LEAGUE"]
      .map((key) => [key, literal(property(eliteConfig, key), client)])),
    ADJ: extract(legendSource, new RegExp(`(?:[,;]|const )${adjName}=(?=\\{\\d+:\\[\\[)`)),
    CHROMA: extract(legendSource, new RegExp(`(?:[,;]|const )${chromaName}=(?=\\{\\d+:\\[)`)),
  },
};
const legendZone = Object.fromEntries(["RAGE", "BURST", "COUNTER", "HP", "POWER"]
  .map((key) => [key, literal(property(legendZoneConfig, key), client)]));
const tastes = extract(client, /TASTES:(?=\{MAX:)/);
const teamApart = extract(client, "TEAM_APART:");
const accCurve = extract(client, "ACC_CURVE:");
const multiHit = extract(client, "MULTI_HIT:");
const multiHitOdds = extract(client, "MULTI_HIT_ODDS:");
const moveBlacklist = extract(client, "MOVE_BLACKLIST:");
const movePowerOverrides = extract(client, "MOVE_POWER_OVERRIDES:");
const signaturePower = extract(client, "SIGNATURE_POWER:");
const moveLevels = extract(client, "MOVE_LEVELS:", { eval: true });
const moveStep = extract(client, "MOVE_STEP:");
const moveRecharge = extract(client, "MOVE_RECHARGE:");
const rankStatMatch = /RANK_STAT:([0-9.]+)/.exec(client);
const rankMaxMatch = /RANK_MAX:([0-9.]+)/.exec(client);
if (!rankStatMatch || !rankMaxMatch) throw new Error("Missing RANK_STAT or RANK_MAX");

const config = {
  maxLevel: number(client, "MAX_LEVEL:"),
  enemyHpPerAlly: literal(property(clientConfig, "ENEMY_HP_PER_ALLY"), client),
  shinyStatBonus: number(client, "SHINY_STAT_BONUS:"),
  hpLevelScale: number(client, "HP_LEVEL_SCALE:"),
  hpLevelMax: number(client, "HP_LEVEL_MAX:"),
  hpBoost: number(client, "HP_BOOST:"),
  accCurve,
  multiHit,
  multiHitOdds,
  moveBlacklist,
  movePowerOverrides,
  signaturePower,
  moveLevels,
  moveFloorFrom: number(client, "MOVE_FLOOR_FROM:"),
  moveStep,
  moveGapMax: number(client, "MOVE_GAP_MAX:"),
  moveRecharge,
  rankStat: Number(rankStatMatch[1]),
  rankMax: Number(rankMaxMatch[1]),
  teamApart,
  tastes,
};

const byBase = new Map(pokemonList.map((entry) => [entry.id, entry]));
const singleBases = new Set(forms.filter((form) => form.single).map((form) => form.base));
const pokemon = new Map();

function copyMove(key, type) {
  const move = moves[key];
  if (!move) return null;
  return { ...move, type: type || move.type };
}

function formName(form, base) {
  const name = zh.pokemon?.[base.id]?.[0] || base.name;
  if (form.mega) {
    const template = form.tag === "P" ? "Primo-{name}" : form.tag.length > 1 ? "Méga-{name} {xy}" : "Méga-{name}";
    return (strings[template] || template).replace("{name}", name).replace("{xy}", form.tag[1]);
  }
  if (!form.kalos) return `${name} (${form.form})`;
  const label = strings[form.form] || form.form;
  return form.full ? label : `${name} (${label})`;
}

for (const entry of pokemonList) {
  pokemon.set(entry.id, {
    ...entry,
    base: entry.id,
    name: zh.pokemon?.[entry.id]?.[0] || entry.name,
    learn: entry.learn || [],
  });
}

for (const form of forms) {
  const base = byBase.get(form.base);
  if (!base) continue;
  const entry = {
    ...base,
    id: form.id,
    base: form.base,
    num: form.base,
    name: formName(form, base),
    types: form.types || base.types,
    stats: form.stats || base.stats,
    single: singleBases.has(form.base) || undefined,
    mega: form.mega || undefined,
    learn: (base.learn || []).map(([level, key]) => [level, key]),
  };
  if (formLearn[form.id]) entry.learn = formLearn[form.id].filter(([, key]) => moves[key]);
  if (form.plate && moves.judgment) {
    const key = `judgment-${form.plate}`;
    moves[key] = copyMove("judgment", form.plate);
    entry.learn = entry.learn.map(([level, move]) => [level, move === "judgment" ? key : move]);
  }
  if (form.techno && moves["techno-blast"]) {
    const key = `techno-blast-${form.techno}`;
    moves[key] = copyMove("techno-blast", form.techno);
    entry.learn = entry.learn.map(([level, move]) => [level, move === "techno-blast" ? key : move]);
  }
  const extra = [form.move, ...(form.moves || [])].filter((key) => key && moves[key]);
  if (extra.length) entry.learn.push(...extra.map((key) => [50, key]));
  if (form.mega) entry.learn.push(...(megaLearn[form.id] || []).filter(([, key]) => moves[key]));
  if (form.evo) evolutions[form.id] = form.evo;
  pokemon.set(form.id, entry);
}

for (const special of specials) {
  const base = byBase.get(special.base);
  if (!base) continue;
  pokemon.set(special.id, {
    ...base,
    ...special,
    base: special.base,
    num: special.base,
    name: special.name || strings[special.label] || special.label,
    types: special.types || base.types,
    stats: special.stats || base.stats,
    learn: special.learn ? special.learn.filter(([, key]) => moves[key]) : base.learn,
    unique: true,
  });
}

function movePower(key, mon) {
  if (config.signaturePower[key] != null && !mon?.learn) return config.signaturePower[key];
  if (config.movePowerOverrides[key] != null) return config.movePowerOverrides[key];
  const power = moves[key]?.power || 0;
  const multi = config.multiHit[key];
  if (multi == null) return power;
  if (Array.isArray(multi)) return multi.reduce((sum, value) => sum + value, 0);
  if (multi === "2-5") {
    return power * config.multiHitOdds.reduce((sum, value, index) => sum + value * (index + 2), 0);
  }
  return power * multi;
}

const learnPower = (key) => config.movePowerOverrides[key] ?? movePower(key, { learn: true });
const usableMove = (key) =>
  learnPower(key) > 0 && config.movePowerOverrides[key] == null && !config.moveBlacklist.includes(key);

const prevo = {};
for (const [from, entries] of Object.entries(evolutions)) {
  for (const entry of entries) prevo[entry.to] ??= { from: Number(from), ...entry };
}
for (const [from, entries] of Object.entries({ 137: [233], 233: [474] })) {
  for (const to of entries) prevo[to] ??= { from: Number(from), family: true };
}

function firstLevel(id) {
  const entry = prevo[id];
  if (!entry) return 0;
  return entry.level > 1 ? entry.level : Math.max(20, firstLevel(entry.from) + 10);
}

function baseOf(id) {
  return pokemon.get(id)?.base ?? id;
}

function moveLevel(key) {
  const power = learnPower(key);
  return power >= config.moveFloorFrom
    ? config.moveLevels.find(([limit]) => power <= limit)[1]
    : 0;
}

const moveUsers = {};
for (const entry of pokemon.values()) {
  for (const [, key] of entry.learn || []) {
    (moveUsers[key] ??= new Set()).add(baseOf(entry.id));
  }
}

for (const entry of pokemon.values()) {
  const weight = (key) => learnPower(key) * ((moves[key]?.cat === "phys") ? entry.stats.atk : entry.stats.spa);
  const learned = (entry.learn || [])
    .filter(([, key]) => !({ 475: ["feint", "fury-cutter", "false-swipe"] })[entry.id]?.includes(key))
    .map(([level, key]) => [level, key, entry.id]);
  const seen = new Set((entry.learn || []).map(([, key]) => key));
  for (let id = entry.mega ? entry.base : entry.id, parent; (parent = prevo[id]) && pokemon.has(parent.from); id = parent.from) {
    for (const [level, key] of pokemon.get(parent.from).learn || []) {
      if (!seen.has(key) && entry.id !== 475) {
        seen.add(key);
        learned.push([level, key, parent.from]);
      }
    }
  }
  const originalLevel = new Map(learned.map((row) => [row, row[0]]));
  for (let index = learned.length - 1; index >= 0; index--) {
    if (config.moveRecharge.includes(learned[index][1])) learned.splice(index, 1);
  }
  for (const row of learned) {
    if (row[0] > 0) row[0] = Math.max(row[0], moveLevel(row[1]));
  }

  const byType = {};
  const excluded = new Set();
  for (const row of learned) {
    if (!usableMove(row[1])) continue;
    (byType[moves[row[1]].type] ??= []).push(row);
  }
  const special = { 379: ["iron-head"], 480: ["mystical-power"], 481: ["mystical-power"], 482: ["mystical-power"] };
  for (const rows of Object.values(byType)) {
    const kept = [];
    let previous = 0;
    for (const row of rows.filter((item) => item[0] > 0).sort((a, b) =>
      a[0] - b[0] || weight(a[1]) - weight(b[1]))) {
      if (weight(row[1]) > previous) {
        previous = weight(row[1]);
        kept.push(row);
      } else if (moveUsers[row[1]]?.size > 1 && !special[entry.id]?.includes(row[1])) {
        excluded.add(row);
      } else {
        const index = kept.findIndex((item) => weight(item[1]) > weight(row[1]));
        const group = [...kept.slice(index < 0 ? kept.length : index), row];
        const levels = group.map((item) => item[0]).sort((a, b) => a - b);
        const sorted = [...group].sort((a, b) => weight(a[1]) - weight(b[1])).map((item) => [item[1], item[2]]);
        group.forEach((item, position) => {
          item[0] = levels[position];
          [item[1], item[2]] = sorted[position];
        });
        kept.push(row);
      }
    }
    for (const row of rows.filter((item) => item[0] === 0).sort((a, b) => weight(a[1]) - weight(b[1]))) {
      const value = weight(row[1]);
      const index = kept.findIndex((item) => weight(item[1]) > value);
      const previousRow = kept[(index < 0 ? kept.length : index) - 1];
      const nextRow = index < 0 ? null : kept[index];
      row[0] = previousRow && nextRow
        ? Math.round((previousRow[0] + nextRow[0]) / 2)
        : previousRow
          ? Math.min(100, previousRow[0] + 5)
          : nextRow
            ? Math.max(1, nextRow[0] - 5)
            : firstLevel(row[2]);
      kept.splice(index < 0 ? kept.length : index, 0, row);
    }
  }
  for (const row of learned) if (row[0] === 0) row[0] = firstLevel(row[2]);
  for (const row of learned) row[0] = Math.max(row[0], moveLevel(row[1]));

  const allowed = learned.filter((row) => !excluded.has(row));
  const damaging = allowed.filter((row) => learnPower(row[1]) > 0);
  let previous = 0;
  for (const row of [...damaging].sort((a, b) =>
    a[0] - b[0] || originalLevel.get(a) - originalLevel.get(b) || weight(a[1]) - weight(b[1]))) {
    if (previous) row[0] = Math.min(row[0], previous + config.moveGapMax);
    previous = row[0];
  }
  for (const type of new Set(damaging.map((row) => moves[row[1]].type))) {
    const rows = damaging.filter((row) => moves[row[1]].type === type && usableMove(row[1]));
    const levels = rows.map((row) => row[0]).sort((a, b) => a - b);
    [...rows].sort((a, b) => weight(a[1]) - weight(b[1]) || a[0] - b[0])
      .forEach((row, index) => { row[0] = levels[index]; });
  }
  const ordered = allowed
    .sort((a, b) => a[0] - b[0] || (learnPower(b[1]) > 0) - (learnPower(a[1]) > 0) ||
      weight(a[1]) - weight(b[1]));
  const [step, extra] = config.moveStep;
  const seeded = (index) => step + (Math.imul(entry.id * 64 + index, 2654435761) >>> 16) % (extra - step + 1);
  const seedLevels = (next) => {
    let previous = -Infinity;
    return ordered.map((row, index) => {
      const base = Number.isFinite(row[0]) ? row[0] : 0;
      previous = Math.max(base, previous + next(index));
      return previous;
    });
  };
  let levels = [];
  for (const next of [seeded, ...Array.from({ length: step }, (_, index) => () => step - index)]) {
    levels = seedLevels(next);
    if (Math.max(0, ...levels) <= 100) break;
  }
  ordered.forEach((row, index) => {
    row[0] = Number.isFinite(levels[index]) ? levels[index] : (Number.isFinite(row[0]) ? row[0] : 0);
  });
  let previousLevel = 0;
  ordered.forEach((row, index) => {
    if (learnPower(row[1]) > 0 && previousLevel && row[0] > previousLevel + config.moveGapMax) {
      row[0] = Math.max(index ? ordered[index - 1][0] + Math.min(step, row[0] - ordered[index - 1][0]) : 0,
        previousLevel + config.moveGapMax);
    }
    previousLevel = row[0];
  });
  entry.learnAll = ordered.sort((a, b) => a[0] - b[0]);
}

const output = {
  generated: { source: clientPath, language: languagePath, sha256: {
    client: createHash("sha256").update(client).digest("hex"),
    language: createHash("sha256").update(language).digest("hex"),
  } },
  pokemon: Object.fromEntries([...pokemon].map(([id, entry]) => [id, entry])),
  moves,
  typeChart,
  forms: Object.fromEntries(forms.map((form) => [form.id, {
    base: form.base, single: !!form.single, mega: form.mega || undefined, region: form.region,
  }])),
  config,
  candyRun,
  blocBoss,
  legendZones,
  legendZone,
  league: { regions: leagueRegions },
  dailyRegions,
  shinyDex: { ...shinyDex, excluded: shinyDexExcluded },
  evolutions,
};

const wrapper = `(function (root, value) {
  if (typeof module === "object" && module.exports) module.exports = value;
  else root.PokecatchBattleData = value;
})(typeof self !== "undefined" ? self : this, ${JSON.stringify(output)});
`;

process.stdout.write(`// Generated by dev/extract-battle-data.cjs on ${new Date().toISOString()}\n`);
process.stdout.write(`// client sha256 ${output.generated.sha256.client}\n`);
process.stdout.write(`// language sha256 ${output.generated.sha256.language}\n`);
process.stdout.write(wrapper);
