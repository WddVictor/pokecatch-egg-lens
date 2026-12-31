const { test } = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");

const bundle = "dev/local/pokecatch-app.js";
const asOf = Date.parse("2026-12-16T12:00:00+08:00");
const save = { v: 2, trainer: { id: "shape", tag: "1234", since: 1700000000000 }, mons: [] };

function acceleration(engine) {
  return !Object.hasOwn(engine.game.Game.moveAcc, "prototype");
}

function editBeforeUnderground(source, code) {
  const namespace = /([\w$]+)\.POKEDEX=/.exec(source)[1];
  const anchor = namespace + ".Underground=function";
  return replaceOnce(source, anchor, code.replace(/\ba\b/g, namespace) + anchor);
}

function replaceOnce(source, anchor, replacement) {
  const matches = typeof anchor === "string" ? source.split(anchor).length - 1 : [...source.matchAll(anchor)].length;
  assert.equal(matches, 1, String(anchor));
  return source.replace(anchor, replacement);
}

test("变量改名保留词法绑定、属性键和调用关系", async () => {
  const { fingerprintJavaScript: shape } = await import("../underground-predictor/battle-shape.mjs");
  const reference = "const rate = 3; function hit(mon, dmg) {"
    + "const apply = (dmg) => Math.min(dmg * rate, mon.hp);"
    + "return { dmg, now: apply(dmg + 1) }; }";
  assert.equal(shape(reference), shape("const factor = 0x3; function attack(member, value) {"
    + "const scale = (amount) => /* preserve capture */ Math.min(amount * factor, member.hp);"
    + "return { dmg: value, now: scale(value + 1) }; }"));
  for (const [before, after] of [
    ["dmg * rate", "dmg * dmg"], ["mon.hp", "mon.maxHp"], ["dmg + 1", "dmg + 2"],
    ["dmg + 1", "dmg - 1"], ["apply(dmg + 1)", "hit(dmg + 1)"], ["Math.min", "Date.min"],
    ["{ dmg, now:", "{ value: dmg, now:"], ["dmg * rate", "rate * dmg"],
  ]) assert.notEqual(shape(reference), shape(reference.replace(before, after)), after);
});

test("外部写入 Game 方法会保留客户端的逐次调用语义", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const counter = "(()=>{let n=0;return ()=>++n})()";
  const changed = editBeforeUnderground(source, 'a["Game"].movePower=' + counter + ",");
  for (const mode of ["legend", "league", "under"]) {
    const request = { mode, save, asOf };
    const run = engine => [engine.game.Game.movePower("tackle"), engine.game.Game.movePower("tackle")];
    const stock = loadEngine(changed, request, { accelerate: false });
    const loaded = loadEngine(changed, request);
    assert.deepEqual(run(stock), [1, 2], mode);
    assert.deepEqual(run(loaded), [1, 2], mode);
    assert.equal(acceleration(loaded), false, mode);
  }
});

test("计算属性、模块别名和外部模块写入会触发回退", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const request = { mode: "legend", save, asOf };
  for (const edit of [
    'a["Game"]=a.Game,',
    '(()=>{const client=a,key="Game",game=client[key];game["movePower"]=()=>12})(),',
    '(()=>{const {Game:game}=a;Object.defineProperty(game,"movePower",{value:()=>12})})(),',
    '(()=>{let game;game=a.Game;game.movePower=()=>12})(),',
    '(()=>{const client=a;client["Game"]=client.Game})(),',
    '(()=>{const get=()=>a.Game;get().movePower=()=>12})(),',
    '(()=>{const box={game:a.Game};box.game.movePower=()=>12})(),',
    '(()=>{const key=["Game"].join("");a[key].movePower=()=>12})(),',
    '(()=>{const {game=a.Game}={};game.movePower=()=>12})(),',
    '(()=>{const assign=Object.assign;assign(a.CONFIG.WEATHER,{SLOT_MS:3600000})})(),',
  ]) {
    const changed = editBeforeUnderground(source, edit);
    assert.equal(acceleration(loadEngine(changed, request)), false, edit);
  }
});

test("客户端入口仅匹配外层实际赋值", async () => {
  const { clientBounds } = await import("../underground-predictor/battle-shape.mjs");
  const source = ';( /* wrapper */ function(){'
    + 'const examples = ["client.TabLock=function", /client.POKEDEX=/, `client.Events=function`];'
    + '(() => { const client={}; client.TabLock=function(){}; })();'
    + 'client /* clock */ ["TabLock"] = function(){};'
    + '/* client.POKEDEX= */ client . POKEDEX = [];'
    + 'scope.client.Events = function(){}; client["Events"] = function(){};'
    + '})();';
  assert.deepEqual(clientBounds(source, "Events"), {
    namespace: "client",
    clock: source.indexOf("client /* clock */"),
    dex: source.indexOf("client . POKEDEX"),
    end: source.indexOf('client["Events"]'),
  });
});

test("外部天气模块写入只回退地下加速", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const changed = editBeforeUnderground(source,
    '(()=>{const weather=a["WEATHER"];Reflect.set(weather,"damageMult",()=>2)})(),');
  for (const mode of ["legend", "league", "under"]) {
    const loaded = loadEngine(changed, { mode, save, asOf });
    assert.equal(acceleration(loaded), mode !== "under", mode);
    assert.equal(loaded.game.WEATHER.damageMult({}, "rock"), 2, mode);
  }
});

test("重打包与绑定改名保留加速，完整 SHA 继续区分构建", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const clock = source.search(/[\w$]+\.TabLock=function/);
  const [, namespace] = source.match(/([\w$]+)\.POKEDEX=/);
  const proxy = new RegExp("(?<![\\w$])" + namespace.replaceAll("$", "\\$") + "(?![\\w$])", "g");
  const bindings = source.includes(namespace + "=new Proxy(") ? source.replaceAll(proxy, "__shape_proxy")
    : source.slice(0, clock).replaceAll(/(?<![$\p{ID_Continue}])(?:kl|xl|rl)(?![$\p{ID_Continue}])/gu,
      name => "__shape_" + name) + source.slice(clock);
  const renamed = bindings
    .replace(/([\w$]+)\.POKEDEX=/, "$1 . POKEDEX /* packaged */ = ")
    .replace(/([\w$]+)\.TabLock=function/, "$1 . TabLock = function ")
    .replace(/([\w$]+)\.MegaChapters=function/, "$1 . MegaChapters = function ");
  for (const mode of ["legend", "under"]) {
    const request = { mode, save, asOf };
    const original = loadEngine(source, request);
    const repacked = loadEngine(renamed, request);
    assert.notEqual(original.hash, repacked.hash);
    assert.ok(acceleration(original));
    assert.ok(acceleration(repacked));
    assert.equal(repacked.game.Game.movePower("tackle"), original.game.Game.movePower("tackle"));
    assert.throws(() => loadEngine(renamed, { ...request, build: original.hash }), /游戏版本不匹配/);
  }
});

test("动态威力配置改动时保留原始战斗逻辑", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const changed = replaceOnce(source, /POWER_HP_MEAN:[.\d]+(?=,MULTI_HIT_ODDS)/g, "POWER_HP_MEAN:.42");
  for (const mode of ["legend", "league", "under"]) {
    const engine = loadEngine(changed, { mode, save, asOf });
    assert.equal(engine.game.CONFIG.POWER_HP_MEAN, 0.42);
    assert.equal(acceleration(engine), false, mode);
  }
});

test("加速依赖变化时，只回退受影响的模式", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const underground = replaceOnce(source, /(?<=<)400(?=&&!\w+;\w+\+\+\))/g, "401");
  assert.equal(acceleration(loadEngine(underground, { mode: "under", save, asOf })), false);
  assert.equal(acceleration(loadEngine(underground, { mode: "league", save, asOf })), true);
  const common = replaceOnce(source, /"2-5"(?=\?\w+\*\w+\.MULTI_HIT_ODDS\.reduce)/g, '"2-6"');
  for (const mode of ["legend", "league", "under"]) {
    const request = { mode, save, asOf };
    const changed = loadEngine(common, request);
    const original = loadEngine(common, request, { accelerate: false });
    assert.equal(acceleration(changed), false, mode);
    assert.equal(changed.game.Game.movePower.toString(), original.game.Game.movePower.toString(), mode);
  }
});

test("顶层别名指向变化或重复加速锚点时回退", { skip: !existsSync(bundle) }, async () => {
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const request = { mode: "legend", save, asOf };
  const globalAlias = /([\w$]+)=globalThis(?=,[\w$]+=new WeakMap)/g;
  const newAlias = replaceOnce(source, globalAlias, "$1=window");
  const [, alias] = source.matchAll(globalAlias).next().value;
  const aliasUse = new RegExp("(?<![\\w$])" + alias.replaceAll("$", "\\$") + "(?![\\w$])", "g");
  const differentBinding = replaceOnce(source.replaceAll(aliasUse, "alternateGlobal"),
    "alternateGlobal=globalThis", alias + "=globalThis,alternateGlobal=globalThis");
  const duplicate = editBeforeUnderground(source, "a.Game=a.Game,");
  assert.equal(acceleration(loadEngine(newAlias, request)), false);
  assert.equal(acceleration(loadEngine(differentBinding, request)), false);
  assert.equal(acceleration(loadEngine(duplicate, request)), false);
});

test("构建标识只支持 10 位 CDN 标识或完整小写 SHA", { skip: !existsSync(bundle) }, async () => {
  const { createHash } = require("node:crypto");
  const { loadEngine } = await import("../underground-predictor/engine.mjs");
  const source = readFileSync(bundle, "utf8");
  const hash = createHash("sha256").update(source).digest("hex");
  const request = { mode: "legend", save, asOf };
  for (const build of [hash, hash.slice(0, 10)]) assert.equal(loadEngine(source, { ...request, build }).hash, hash);
  for (const build of [null, "", hash.slice(0, 1), hash.slice(0, 9), hash.slice(0, 11), hash.slice(0, 63), hash.toUpperCase()]) {
    assert.throws(() => loadEngine(source, { ...request, build }), /游戏版本不匹配/);
  }
  assert.throws(() => loadEngine(source + " ", { ...request, build: hash.slice(0, 10) }), /游戏版本不匹配/);
});
