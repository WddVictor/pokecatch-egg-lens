import { towerSource } from "./tower-fast.mjs";
import {
  battleSource, REVIEWED_CLIENT, REVIEWED_CLIENT_292, REVIEWED_CLIENT_311, REVIEWED_CLIENT_312,
  REVIEWED_CLIENT_313, CURRENT_REVIEWED_CLIENT, REVIEWED_CLIENT_354, REVIEWED_CLIENT_40, REVIEWED_CLIENT_401,
} from "./battle-fast.mjs";
import { clientBounds } from "./battle-shape.mjs";
import { createHash } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { createContext, runInContext, Script } from "node:vm";

const ENVIRONMENT = `
  class Node {}
  class URLSearchParams {
    get() { return null; }
  }
  class CustomEvent {
    constructor(type, options) { this.type = type; this.detail = options?.detail; }
  }
  const data = new Map();
  const callbacks = new Map();
  let timerId = 0;
  const noop = () => {};
  const drain = () => {
    for (const [id, callback] of [...callbacks]) {
      if (callbacks.delete(id)) callback();
    }
  };
  Object.assign(globalThis, {
    window: globalThis,
    self: globalThis,
    Node,
    CustomEvent,
    document: { readyState: "loading", hidden: false, documentElement: {}, addEventListener: noop },
    location: { origin: "http://localhost", hostname: "localhost", pathname: "/", search: "", hash: "" },
    navigator: { language: "fr", languages: ["fr"] },
    LANG_PICK: { pref: "fr", lang: "fr", LANGS: ["fr"] },
    performance: { now: () => Date.now() },
    addEventListener: noop,
    dispatchEvent: noop,
    requestAnimationFrame: noop,
    setTimeout(callback, delay, ...args) {
      callbacks.set(++timerId, () => callback(...args));
      return timerId;
    },
    clearTimeout(id) { callbacks.delete(id); },
    setInterval: noop,
    clearInterval: noop,
    localStorage: {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, String(value)),
      removeItem: key => data.delete(key)
    }
  });
`;

const reviewedClients = new Map([
  [REVIEWED_CLIENT, "a"],
  [REVIEWED_CLIENT_292, "a"],
  [REVIEWED_CLIENT_311, "a"],
  [REVIEWED_CLIENT_312, "a"],
  [REVIEWED_CLIENT_313, "a"],
  [CURRENT_REVIEWED_CLIENT, "t"],
  [REVIEWED_CLIENT_354, "Rs"],
  [REVIEWED_CLIENT_40, "hs"],
  [REVIEWED_CLIENT_401, "ds"],
]);
let lastBounds;
function entries(source, hash, endProperty) {
  if (lastBounds?.hash === hash && lastBounds.endProperty === endProperty) return lastBounds.bounds;
  let bounds;
  const namespace = reviewedClients.get(hash);
  if (namespace) {
    const clock = source.indexOf(namespace + ".TabLock=function");
    const dex = source.indexOf(namespace + ".POKEDEX=", clock);
    const end = source.indexOf(namespace + "." + endProperty + "=function", dex);
    if (clock >= 0 && dex > clock && end > dex) bounds = { namespace, clock, dex, end };
  } else {
    try {
      bounds = clientBounds(source, endProperty);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  lastBounds = { hash, endProperty, bounds };
  return bounds;
}

function matchesBuild(hash, build) {
  if (typeof build !== "string" || !/^(?:[a-f0-9]{10}|[a-f0-9]{64})$/.test(build)) return false;
  if (build.length === 64) return hash === build;
  const known = [...reviewedClients.keys()].find(reviewed => reviewed.startsWith(build));
  return known ? hash === known : hash.startsWith(build);
}

export function loadEngine(source, request, { accelerate = true } = {}) {
  const hash = createHash("sha256").update(source).digest("hex");
  if (request.build !== undefined && !matchesBuild(hash, request.build)) throw new Error("游戏版本不匹配，请更新模拟器的本地游戏脚本");
  const tower = request.mode === "tower";
  const simulation = tower || request.mode === "legend" || request.mode === "league";
  const bounds = entries(source, hash, simulation ? "MegaChapters" : "Events");
  if (!bounds) {
    throw new Error("不支持此游戏脚本结构，请使用匹配版本的官方 app.js");
  }
  const { namespace, clock, dex, end } = bounds;
  const context = createContext({}, { codeGeneration: { strings: false, wasm: false } });
  const run = script => runInContext(script, context, { timeout: 5000 });
  context.inputText = JSON.stringify(request.save);
  context.requestTime = request.asOf;
  run(ENVIRONMENT + "Date.now = () => requestTime;");
  const prefix = source.slice(0, clock) + namespace + ".Clock={now:()=>requestTime};";
  const client = source.slice(dex, end);
  const prepared = !accelerate ? client : tower ? towerSource(client, hash) : battleSource(client, hash, simulation, { prefix, namespace });
  const compile = body => new Script(prefix + body + "\nglobalThis.game = " + namespace + ";})();");
  let script;
  try {
    script = compile(prepared);
  } catch (error) {
    if (prepared === client || !(error instanceof SyntaxError)) throw error;
    script = compile(client);
  }
  script.runInContext(context, { timeout: 5000 });
  const { Game, Underground, CONFIG } = context.game;
  if (simulation) {
    for (const [module, method] of [
      ["Game", "sandbox"], ["Game", "setDice"], ["Game", "awayDice"], ["Game", "stopSaving"],
      ...(tower ? [["Tower", "run"], ["Tower", "levelOf"], ["Tower", "left"]] : []),
      ["Adventure", tower ? "startTower" : request.mode === "league" ? "startLeague" : "startZone"],
      ["Adventure", "step"], ["LegendZones", "get"], ["Roaming", "weatherAt"],
    ]) {
      if (typeof context.game[module]?.[method] !== "function") {
        throw new Error(`游戏脚本缺少 ${module}.${method}`);
      }
    }
  }
  if (typeof Underground?.simulate !== "function" || !CONFIG?.UNDERGROUND || !Game?.DEX) {
    throw new Error("游戏脚本缺少地下通道模拟入口");
  }
  run(`
    const state = JSON.parse(inputText);
    state.trainer ${simulation ? "??=" : "="} { id: "10000", since: 1700000000000 };
    localStorage.setItem(game.CONFIG.SAVE_KEY, JSON.stringify(state));
    game.Game.setClock(requestTime);
    game.Game.load();
    game.Game.stopSaving();
    if (!game.FriendLend && (state.fl?.copies || state.under?.slots?.some(slot => slot.mons?.some(mon => mon?.lent)))) {
      const { Game, FORMS, Underground } = game;
      const regionOf = mon => Game.regionOfDex(FORMS?.isMega?.(mon.id) ? FORMS.baseOf(mon.id) : mon.id);
      const ownerOf = uid => uid.split(":", 2).join(":") + ":";
      const usedToday = mon => {
        const { fl } = Game.S;
        if (fl?.day !== Underground.dayKey(Game.time())) return false;
        const used = fl.used || {};
        return used[mon.uid] || Object.keys(used).filter(uid => used[uid] && uid.startsWith(ownerOf(mon.uid))).length >= 3;
      };
      game.FriendLend = {
        isCopy: uid => typeof uid === "string" && uid.startsWith("f:"),
        // The client's expedition sandbox clones every participant into its own roster.
        mon: uid => Game.S.mons.find(mon => mon.uid === uid) ?? Game.S.fl?.copies?.[uid],
        lock: mon => Game.isLegend?.(mon.id) || !Game.regionDone(regionOf(mon)) ? "借用队员的地区尚未通关"
          : usedToday(mon) ? "队员今天已被借用" : null,
        hereLock: region => Game.regionDone(region) ? null : "当前地区尚未通关，无法借用队员",
        step: () => false,
      };
    }
    localStorage.removeItem(game.CONFIG.SAVE_KEY);
    delete globalThis.inputText;
    callbacks.clear();
  `);
  const version = /\.\s*CHANGELOG\s*=\s*\[\s*\{[^}]{0,300}?title\s*:\s*["'][^"'\r\n]*?v(\d+(?:\.\d+)+)/.exec(source)?.[1] ?? null;

  async function simulate(team, theme, start, seed, withLoot = false) {
    let settled = false;
    let output;
    let failure;
    Underground.simulate(team, theme, start, seed).then(result => {
      output = result;
      settled = true;
    }, error => {
      failure = error;
      settled = true;
    });
    while (!settled) {
      await setImmediate();
      if (!settled) run("drain()");
    }
    if (failure) throw failure;
    if (!Number.isInteger(output?.floors) || output.floors < 0 || output.floors > CONFIG.UNDERGROUND.FLOORS) {
      throw new Error("游戏模拟器未返回有效层数");
    }
    if (!withLoot) return output.floors;
    if (typeof Underground.lootSum !== "function" || !output.loot) throw new Error("游戏脚本未返回地下通道战利品");
    return { floors: output.floors, loot: Underground.lootSum({ res: output }, output.floors) };
  }

  function setTime(time) {
    context.requestTime = time;
    Game.setClock(time);
  }

  const engine = { game: context.game, simulate, setTime, hash, version };
  if (simulation) {
    const { asOf } = request;
    const weatherSlotMs = CONFIG.WEATHER.SLOT_MS;
    const roamingSeedTime = Math.floor(asOf / weatherSlotMs) * weatherSlotMs;
    const save = structuredClone(request.save);
    const clientMath = run("Math");
    engine.assertSnapshot = input => {
      if (input.asOf !== asOf || context.requestTime !== asOf) throw new Error("asOf 与引擎快照不符，请重新加载引擎");
      if (!isDeepStrictEqual(input.save, save)) throw new Error("save 与引擎快照不符，请重新加载引擎");
    };
    engine.runLegendTrial = (seed, fight) => Game.sandbox(structuredClone(Game.S), () => {
      const originalRandom = clientMath.random;
      Game.setDice(Game.awayDice(seed));
      try {
        clientMath.random = Game.awayDice(`legend|roaming|${roamingSeedTime}`);
        return fight();
      } finally {
        clientMath.random = originalRandom;
        Game.setDice(null);
      }
    });
  }
  return engine;
}
