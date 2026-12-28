import { createHash } from "node:crypto";
// Acorn 8.18.0 dist/acorn.mjs from https://registry.npmjs.org/acorn/-/acorn-8.18.0.tgz
// SHA-256 953573b8fdab71599749ea5f2b33d3e760c2116178f9423ee7458dbe39d59453
// The adjacent acorn.LICENSE contains the upstream MIT license.
import { parse, tokenizer } from "./vendor/acorn.mjs";

export function clientBounds(source, endProperty) {
  const input = tokenizer(source, { ecmaVersion: "latest" });
  let token = input.getToken();
  while (token.type.label === ";") token = input.getToken();
  for (const opening of ["(", "function", "(", ")", "{"]) {
    if (token.type.label !== opening) return null;
    token = input.getToken();
  }
  let depth = 0;
  let clock, dex;
  const recent = [];
  for (; token.type.label !== "eof"; token = input.getToken()) {
    const label = token.type.label;
    if (label === "=" && depth === 0) {
      const [before, receiver, operator, key] = recent.slice(-4);
      const bracket = labelOf(operator) === "string" && labelOf(key) === "]" && labelOf(receiver) === "[";
      const owner = bracket ? before : receiver;
      const name = bracket ? operator.token.value : labelOf(operator) === "." ? key.token.value : null;
      const previous = bracket ? recent.at(-5) : before;
      if (owner?.depth === 0 && labelOf(owner) === "name" && ![".", "?."].includes(labelOf(previous))) {
        if (!clock && name === "TabLock") clock = owner.token;
        else if (clock?.value === owner.token.value) {
          if (!dex && name === "POKEDEX") dex = owner.token;
          else if (dex && name === endProperty) return { namespace: clock.value, clock: clock.start, dex: dex.start, end: owner.token.start };
        }
      }
    }
    if (label === "}" && depth === 0) return null;
    recent.push({ token, depth });
    if (recent.length > 5) recent.shift();
    if (["(", "[", "{", "${"].includes(label)) depth++;
    else if ([")", "]", "}"].includes(label)) depth--;
  }
  return null;
}

function labelOf(entry) {
  return entry?.token.type.label;
}

function eachChild(node, visit) {
  for (const key in node) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) if (child?.type) visit(child, key);
    } else if (value?.type) visit(value, key);
  }
}

function walk(node, visit, parent, key) {
  visit(node, parent, key);
  eachChild(node, (child, field) => walk(child, visit, node, field));
}

function bindPattern(node, declare) {
  switch (node.type) {
    case "Identifier": declare(node); break;
    case "AssignmentPattern": bindPattern(node.left, declare); break;
    case "RestElement": bindPattern(node.argument, declare); break;
    case "ArrayPattern": for (const item of node.elements) if (item) bindPattern(item, declare); break;
    case "ObjectPattern": for (const prop of node.properties) bindPattern(prop.value ?? prop, declare); break;
    default: throw new Error("Unrecognized binding pattern: " + node.type);
  }
}

function bindingIndex(root, index = () => {}) {
  const scopeFor = new WeakMap();
  const declarations = new WeakMap();
  const scope = (parent, ownVar = false) => {
    const next = { parent, depth: parent ? parent.depth + 1 : 0, bindings: new Map() };
    next.vars = ownVar ? next : parent.vars;
    return next;
  };
  function declare(target, id, definition) {
    const name = id.name;
    const previous = target.bindings.get(name);
    const binding = previous ?? { name, definition, depth: target.depth, ordinal: target.bindings.size, redeclarations: [] };
    if (previous) binding.redeclarations.push(definition);
    else target.bindings.set(name, binding);
    declarations.set(id, binding);
  }
  function visit(node, enclosing, owner) {
    if (node.type === "Literal") return;
    index(node, owner);
    switch (node.type) {
      case "Identifier": scopeFor.set(node, enclosing); return;
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression": {
        const names = node.type === "FunctionExpression" && node.id ? scope(enclosing) : enclosing;
        if (node.id) {
          declare(names, node.id, node);
          index(node.id, owner);
        }
        const params = scope(names, true);
        for (const param of node.params) {
          bindPattern(param, id => declare(params, id, param));
          visit(param, params, owner);
        }
        const body = scope(params, true);
        if (node.params.every(param => param.type === "Identifier")) {
          for (const [name, binding] of params.bindings) body.bindings.set(name, binding);
        }
        visit(node.body, body, node);
        return;
      }
      case "VariableDeclaration":
        for (const declarator of node.declarations) {
          bindPattern(declarator.id, id => declare(node.kind === "var" ? enclosing.vars : enclosing, id, declarator));
        }
        break;
      case "ClassDeclaration":
        if (node.id) declare(enclosing, node.id, node);
        break;
      case "ClassExpression":
        enclosing = scope(enclosing);
        if (node.id) declare(enclosing, node.id, node);
        break;
      case "CatchClause":
        enclosing = scope(enclosing);
        if (node.param) bindPattern(node.param, id => declare(enclosing, id, node.param));
        break;
      case "SwitchStatement": {
        visit(node.discriminant, enclosing, owner);
        const cases = scope(enclosing);
        for (const entry of node.cases) visit(entry, cases, owner);
        return;
      }
      case "StaticBlock": enclosing = scope(enclosing, true); break;
      case "BlockStatement":
      case "ForStatement":
      case "ForOfStatement":
      case "ForInStatement": enclosing = scope(enclosing); break;
      case "WithStatement": throw new Error("Dynamic scope is unsupported");
    }
    eachChild(node, child => visit(child, enclosing, owner));
  }
  visit(root, scope(null, true));
  return node => {
    const declaration = declarations.get(node);
    if (declaration) return declaration;
    for (let current = scopeFor.get(node); current; current = current.parent) {
      const binding = current.bindings.get(node.name);
      if (binding) return binding;
    }
    return null;
  };
}

function literalIdentifier(parent, key) {
  switch (parent?.type) {
    case "Property": case "PropertyDefinition": case "MethodDefinition": return key === "key" && !parent.computed;
    case "MemberExpression": return key === "property" && !parent.computed;
    case "LabeledStatement": case "BreakStatement": case "ContinueStatement": return key === "label";
    case "MetaProperty": return true;
    default: return false;
  }
}

function fingerprint(nodes, bindingOf, namespace, isCaptured, executionOrder) {
  const bindings = new Map();
  function normalize(node, parent, field) {
    if (Array.isArray(node)) return node.map(child => normalize(child, parent, field));
    if (!node?.type) return node;
    if (node.type === "Identifier" && !literalIdentifier(parent, field)) {
      const binding = bindingOf(node);
      if (!binding) return ["global", node.name];
      if (binding === namespace) return ["client"];
      if (!bindings.has(binding)) bindings.set(binding, bindings.size);
      return ["binding", bindings.get(binding)];
    }
    if (node.type === "Literal") {
      return ["literal", node.regex ?? node.bigint ?? (node.value === Infinity ? "Infinity" : node.value),
        typeof node.value];
    }
    const result = {};
    for (const key in node) {
      if (key !== "start" && key !== "end" && key !== "raw" && key !== "shorthand") {
        result[key] = normalize(node[key], node, key);
      }
    }
    return result;
  }
  const canonical = nodes.map(node => normalize(node));
  if (isCaptured) {
    // The declaration's slot distinguishes two top-level aliases with the same
    // initializer. The slot remains stable when their names or spacing change.
    const slots = [[namespace.depth, namespace.ordinal]];
    for (const [binding, id] of bindings) {
      if (isCaptured(binding.definition)) slots.push([id, binding.depth, binding.ordinal]);
    }
    canonical.push(slots, executionOrder);
  }
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export function fingerprintJavaScript(source) {
  const tree = parse(source, { ecmaVersion: "latest" });
  return fingerprint([tree], bindingIndex(tree));
}

function propertyName(node) {
  const key = node?.property ?? node?.key;
  if (!node?.computed && key?.type === "Identifier") return key.name;
  if (key?.type === "Literal" && ["number", "string"].includes(typeof key.value)) return String(key.value);
  return undefined;
}

function unique(nodes) {
  if (nodes.length !== 1) throw new Error("Expected a unique battle anchor");
  return nodes[0];
}

function exported(object, name) {
  return unique(object.properties.filter(prop => propertyName(prop) === name)).value;
}

function member(node, name) {
  return node?.type === "MemberExpression" && propertyName(node) === name;
}

function includeExternalBindings(roots, bindingOf, writes) {
  const contains = node => roots.some(root => root.start <= node.start && node.end <= root.end);
  // Follow aliases through their declared initializers and any reassignments.
  // A reference to a different captured binding cannot pass on its name alone.
  for (const root of roots) {
    walk(root, (node, parent, field) => {
      if (node.type !== "Identifier" || literalIdentifier(parent, field)) return;
      const binding = bindingOf(node);
      if (!binding) return;
      if (!contains(binding.definition)) roots.push(binding.definition);
      for (const definition of binding.redeclarations) {
        if (!contains(definition)) roots.push(definition);
      }
      for (const write of writes.get(binding) ?? []) {
        if (!contains(write)) roots.push(write);
      }
    });
  }
  return roots;
}

function assignmentTargets(target, visit, keys = []) {
  switch (target.type) {
    case "Identifier": case "MemberExpression": visit(target, keys); break;
    case "AssignmentPattern": assignmentTargets(target.left, visit, keys); break;
    case "RestElement": assignmentTargets(target.argument, visit, [...keys, null]); break;
    case "ObjectPattern":
      for (const prop of target.properties) {
        if (prop.type === "RestElement") assignmentTargets(prop, visit, keys);
        else assignmentTargets(prop.value, visit, [...keys, prop]);
      }
      break;
    case "ArrayPattern":
      target.elements.forEach((item, index) => { if (item) assignmentTargets(item, visit, [...keys, String(index)]); });
      break;
  }
}

const mutators = new Set(["assign", "defineProperty", "defineProperties", "set", "deleteProperty", "setPrototypeOf",
  "freeze", "seal", "preventExtensions", "__defineGetter__", "__defineSetter__"]);

function moduleReferences(bindingOf, assignments, writesTo, namespace, registry) {
  const initializers = new Map();
  const add = (binding, value, keys) => {
    if (!binding || !value) return;
    if (!initializers.has(binding)) initializers.set(binding, []);
    initializers.get(binding).push({ value, keys });
  };
  for (const { target, keys, value } of assignments) {
    if (target.type === "Identifier") add(bindingOf(target), value, keys);
  }
  const reassigned = new Set(writesTo.map(({ target }) => bindingOf(target)).filter(Boolean));

  function keyOf(member, seen = new Set()) {
    const known = propertyName(member);
    if (known !== undefined) return known;
    let expression = member.property ?? member.key;
    while (expression?.type === "Identifier") {
      const binding = bindingOf(expression);
      const values = initializers.get(binding);
      if (!values || values.length !== 1 || values[0].keys.length || reassigned.has(binding) || seen.has(binding)) return null;
      seen.add(binding);
      expression = values[0].value;
    }
    if (expression?.type === "TemplateLiteral" && expression.expressions.length === 0) return expression.quasis[0].value.cooked;
    return propertyName({ computed: true, key: expression }) ?? null;
  }

  function returnedValue(callee) {
    const definition = bindingOf(callee)?.definition;
    const fn = definition?.type === "VariableDeclarator" ? definition.init : definition ?? callee;
    if (fn?.type === "ArrowFunctionExpression" && fn.expression) return fn.body;
    if (fn?.body?.body?.length === 1 && fn.body.body[0].type === "ReturnStatement") return fn.body.body[0].argument;
    return null;
  }

  function mutates(callee, seen = new Set()) {
    if (callee.type === "MemberExpression") {
      const key = keyOf(callee);
      const owner = callee.object;
      const intrinsic = owner.type === "Identifier" && (owner.name === "Object" || owner.name === "Reflect") && !bindingOf(owner);
      return mutators.has(key) || (intrinsic && key === null);
    }
    if (callee.type !== "Identifier") return false;
    const binding = bindingOf(callee);
    if (seen.has(binding)) return false;
    seen.add(binding);
    const result = initializers.get(binding)?.some(({ value, keys }) => !keys.length && mutates(value, seen)) ?? false;
    seen.delete(binding);
    return result;
  }

  function reference(node, seen = new Set()) {
    switch (node?.type) {
      case "Identifier": {
        const binding = bindingOf(node);
        if (binding === namespace || binding === registry) return [[binding]];
        if (seen.has(binding) || !initializers.has(binding)) return [];
        seen.add(binding);
        const paths = initializers.get(binding).flatMap(({ value, keys }) =>
          reference(value, seen).map(path => path.concat(keys.map(key => key && typeof key === "object" ? keyOf(key) : key))));
        seen.delete(binding);
        return paths;
      }
      case "MemberExpression": return reference(node.object, seen).map(path => path.concat(keyOf(node)));
      case "CallExpression": {
        const result = returnedValue(node.callee);
        if (!result || seen.has(result)) return [];
        seen.add(result);
        const paths = reference(result, seen);
        seen.delete(result);
        return paths;
      }
      case "ChainExpression": return reference(node.expression, seen);
      case "AssignmentExpression": return reference(node.right, seen);
      case "SequenceExpression": return reference(node.expressions.at(-1), seen);
      case "ConditionalExpression": return [...reference(node.consequent, seen), ...reference(node.alternate, seen)];
      case "LogicalExpression": return [...reference(node.left, seen), ...reference(node.right, seen)];
      default: return [];
    }
  }
  return { reference, mutates };
}

// AST positions are in the VM source before edits. All sites must resolve to
// unique nodes before any part of the client is patched.
export function battleShape(prefix, source, namespaceName, ranked) {
  const program = parse(prefix + source + "\nglobalThis.game = " + namespaceName + ";})();", { ecmaVersion: "latest" });
  const wrapper = unique(program.body.filter(node => node.type !== "EmptyStatement")).expression.callee;
  const assignments = [];
  const writesTo = [];
  const calls = [];
  const containers = [];
  const returns = [];
  const names = new Set();
  const needed = ranked ? ["Game", "Adventure", "Mega", "CONFIG"]
    : ["Game", "Adventure", "Mega", "CONFIG", "WEATHER", "Underground", "STORY", "TASTES"];
  const bindingOf = bindingIndex(program, (node, owner) => {
    if (node.type === "Identifier") names.add(node.name);
    if (node.type === "CallExpression" || node.type === "NewExpression") calls.push(node);
    if (node.type === "ObjectExpression" || node.type === "ArrayExpression") containers.push(node);
    if (node.type === "ReturnStatement") returns.push(node);
    if (node.type === "VariableDeclarator") {
      assignmentTargets(node.id, (target, keys) => assignments.push({ target, keys, value: node.init }));
      return;
    }
    if (node.type === "AssignmentPattern") {
      assignmentTargets(node.left, (target, keys) => assignments.push({ target, keys, value: node.right }));
      return;
    }
    const target = node.type === "UpdateExpression" || (node.type === "UnaryExpression" && node.operator === "delete") ? node.argument
      : node.type === "AssignmentExpression" || node.type === "ForOfStatement" || node.type === "ForInStatement" ? node.left : null;
    if (target) {
      assignmentTargets(target, (target, keys) => {
        writesTo.push({ target, node, owner });
        if (node.type === "AssignmentExpression") assignments.push({ target, keys, value: node.right });
      });
    }
  });
  const tail = wrapper.body.body.at(-1).expression;
  const published = tail.expressions?.at(-1) ?? tail;
  const namespace = bindingOf(published.right);
  const proxy = namespace.definition.init;
  const proxyGetter = exported(proxy.arguments[1], "get");
  const registry = bindingOf(proxyGetter.body.body[0].consequent.argument.object);
  const registryCheck = bindingOf(proxyGetter.body.body[0].test.callee);
  const { reference: references, mutates } = moduleReferences(bindingOf, assignments, writesTo, namespace, registry);
  const watched = new Set([...needed, "POKEDEX"]);
  const modules = new Map();
  for (const { target, node, owner } of writesTo) {
    if (target.type !== "MemberExpression") continue;
    const properties = new Set(references(target)
      .filter(path => path.length === 2 && path[0] === namespace && watched.has(path[1])).map(path => path[1]));
    for (const property of properties) {
      if (modules.has(property) || node.operator !== "=" || node.left !== target) throw new Error("Ambiguous client module: " + property);
      modules.set(property, { node, owner });
    }
  }
  const assignment = name => {
    const node = modules.get(name);
    if (!node) throw new Error("Missing client module: " + name);
    return node;
  };
  const definitions = [namespace.definition, registry.definition, registryCheck.definition];
  const { node: game, owner: gameCode } = assignment("Game");
  const { node: adventure, owner: adventureCode } = assignment("Adventure");
  if (assignment("POKEDEX").node.start !== prefix.length) throw new Error("Unexpected battle source boundary");
  // Game and Adventure install their public exports inside separate closures.
  // Hash those full closures so helpers, callers, and captured values are covered.
  if (gameCode === wrapper || adventureCode === wrapper || !gameCode || !adventureCode) throw new Error("Missing client module closure");
  const moduleRoots = [gameCode, adventureCode, ...needed.slice(2).map(key => {
    const { node, owner } = assignment(key);
    return owner && owner !== wrapper ? owner : node;
  })];
  const roots = [...definitions, ...moduleRoots];
  const inside = node => roots.some(root => root.start <= node.start && node.end <= root.end);
  const topLevelUnits = [];
  function recordExpression(expression) {
    if (expression.type === "SequenceExpression") expression.expressions.forEach(recordExpression);
    else topLevelUnits.push(expression);
  }
  for (const statement of wrapper.body.body) {
    if (statement.type === "ExpressionStatement") recordExpression(statement.expression);
    else topLevelUnits.push(statement);
  }
  const outsideEffects = new Set();
  function reviewEffect(node) {
    if (node === published || inside(node)) return;
    const unit = topLevelUnits.find(unit => unit.start <= node.start && node.end <= unit.end);
    if (!unit) throw new Error("Unreviewed client module effect");
    outsideEffects.add(unit);
  }
  const protectedReference = (expression, moduleOnly = false) => references(expression).some(path => {
    const [, module, property] = path;
    if (path.length === 1) return true;
    if (module !== null && !watched.has(module)) return false;
    if (moduleOnly) return path.length === 2 || module === null;
    // Game.S is a getter for mutable save data. Writes below it are regular
    // gameplay, while replacing that export changes the patched module.
    return module !== "Game" || property !== "S" || path.length < 4;
  });
  // Module registration and writes in the selected closures are already in
  // the fingerprint. Include outside writes and calls that could mutate a
  // module through an alias. Unknown namespace keys may name any module.
  const dex = assignment("POKEDEX").node;
  for (const { target, node } of writesTo) {
    if (target.type === "MemberExpression" && node !== dex && !inside(node)
      && (protectedReference(target) || protectedReference(node.right, true))) reviewEffect(node);
  }
  for (const node of containers) {
    if (inside(node)) continue;
    const values = node.type === "ObjectExpression" ? node.properties.map(prop => prop.value ?? prop.argument) : node.elements;
    if (values.some(value => protectedReference(value, true))) reviewEffect(node);
  }
  for (const node of returns) {
    if (!inside(node) && protectedReference(node.argument, true)) reviewEffect(node);
  }
  for (const node of calls) {
    if (inside(node)) continue;
    const callee = node.callee;
    const mutation = mutates(callee);
    if ((mutation && protectedReference(callee.object, true)) || node.arguments.some((argument, index) => {
      const value = argument.type === "SpreadElement" ? argument.argument : argument;
      if (mutation && index === 0 && protectedReference(value)) {
        return !references(value).every(path => path[1] === "Game" && path[2] === "S");
      }
      return protectedReference(value, true);
    })) {
      reviewEffect(node);
    }
  }
  roots.push(...[...outsideEffects].sort((left, right) => left.start - right.start));
  const executionOrder = roots.map((root, index) => ({ start: root.start, index }))
    .sort((left, right) => left.start - right.start).map(({ index }) => index);
  const writes = new Map();
  for (const { target, node } of writesTo) {
    if (target.type !== "Identifier") continue;
    const binding = bindingOf(target);
    if (binding) {
      if (!writes.has(binding)) writes.set(binding, []);
      writes.get(binding).push(node);
    }
  }
  const isCaptured = definition => !moduleRoots.some(root => root.start <= definition.start && definition.end <= root.end);
  const hash = fingerprint(includeExternalBindings(roots, bindingOf, writes), bindingOf, namespace, isCaptured, executionOrder);
  const init = bindingOf(exported(adventure.right, "ensure"));
  const adventureGame = init.definition.body.body[0].expression.left.object.object;
  if (!member(init.definition.body.body[0].expression.left, "adv") || !member(init.definition.body.body[0].expression.left.object, "S")) {
    throw new Error("Unexpected adventure state anchor");
  }
  const candidates = { boot: [], roster: [], frame: [] };
  walk(adventureCode, node => {
    if (node.type === "FunctionDeclaration" && node.params.length === 0) {
      const [first, second] = node.body.body;
      const initCall = first?.declarations?.length === 1 && first.declarations[0].init;
      if (initCall?.type === "CallExpression" && bindingOf(initCall.callee) === init && initCall.arguments.length === 0
        && second?.type === "IfStatement" && second.test.type === "SequenceExpression") candidates.boot.push(node);
    }
    if (node.type !== "ReturnStatement" || node.argument?.type !== "ArrayExpression" || node.argument.elements.length < 2) return;
    const frame = node.argument.elements[0];
    if (frame?.type !== "ObjectExpression" || frame.properties.length !== 4) return;
    const [base, log, hp, maxHp] = frame.properties;
    if (base.type === "SpreadElement" && log.type === "SpreadElement" && propertyName(hp) === "hp" && propertyName(maxHp) === "maxHp"
      && member(hp.value?.callee, "curHp") && member(maxHp.value?.callee, "maxHp")) candidates.frame.push(frame);
  });
  walk(gameCode, node => {
    if (node.type !== "LogicalExpression" || node.operator !== "||") return;
    const { left, right } = node;
    if (left.type !== "CallExpression" || !member(left.callee, "find") || !member(left.callee.object, "mons")
      || right.type !== "ChainExpression" || !member(right.expression.callee, "allyMon")
      || !member(right.expression.callee.object, "Raids")) return;
    const raidsOwner = bindingOf(right.expression.callee.object.object);
    if (raidsOwner !== namespace && raidsOwner !== registry) return;
    candidates.roster.push(node);
  });
  const text = node => source.slice(node.start - prefix.length, node.end - prefix.length);
  const span = node => ({ start: node.start - prefix.length, end: node.end - prefix.length });
  const boot = unique(candidates.boot);
  const bootState = boot.body.body[0].declarations[0];
  // Newer clients already index the roster in their Game closure.
  const roster = candidates.roster.length ? unique(candidates.roster) : null;
  const frame = unique(candidates.frame);
  const hooks = {
    hash, names, registry: registry.name,
    keepProxy: !roster || bindingOf(roster.right.expression.callee.object.object) === registry,
    boot: { ...span(bootState.init), init: text(bootState.init), after: boot.body.body[0].end - prefix.length,
      state: bootState.id.name, game: adventureGame.name, before: boot.start - prefix.length },
    roster: roster && { ...span(roster.left), mons: text(roster.left.callee.object), uid: text(roster.right.expression.arguments[0]) },
    frame: { ...span(frame), base: text(frame.properties[0].argument), log: text(frame.properties[1].argument), fields: frame.properties.slice(2).map(text).join(",") },
  };
  if (!ranked) {
    const stats = bindingOf(exported(game.right, "statsOf"));
    const capped = bindingOf(exported(game.right, "capped")).definition.init;
    const cap = bindingOf(capped.body.right.callee).definition.init;
    const state = exported(game.right, "S").body.body[0].argument;
    hooks.stats = { before: game.start - prefix.length, name: stats.name, state: state.name };
    hooks.cap = { ...span(cap.body), original: text(cap.body), mon: cap.params[0].name, config: cap.body.arguments[1].consequent.right.object.name };
  }
  return hooks;
}
