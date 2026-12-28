const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

function extractWild(t, setup, encounterPatches) {
  const dir = mkdtempSync(join(tmpdir(), "pokecatch-dex-extract-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const app = join(dir, "app.js");
  const lang = join(dir, "lang.js");
  writeFileSync(app, `
    ${setup}
    game.POKEDEX=[{id:580},{id:581}];
    game.ITEM_NAMES={};
    game.HABITATS={};
    game.ENCOUNTERS={};
    ${encounterPatches}
    game.STORY={CHAPTERS:[{name:"Unova test",reg:"unova",steps:[
      {kind:"route",name:"Driftveil Drawbridge",wild:4,areas:["bw:driftveil-drawbridge-area"]}
    ]}]};
  `);
  writeFileSync(lang, `
    (window.I18N_DATA=window.I18N_DATA||{})["zh-Hans"]={};
    (window.I18N=window.I18N||{})["zh-Hans"]={"Driftveil Drawbridge":"帆巴吊桥"};
  `);
  const extractor = require.resolve("../dev/extract-dex-sources.cjs");
  const output = execFileSync(process.execPath, ["--expose-internals", extractor, app, lang], { encoding: "utf8" });
  const module = { exports: {} };
  runInNewContext(output, { module });
  return structuredClone(module.exports.wild);
}

test("区域遭遇提取兼容直接写入客户端命名空间", (t) => {
  const wild = extractWild(t, "const game = {};", `
    Object.assign(game.ENCOUNTERS,{"bw:driftveil-drawbridge-area":[[580,22,25,20,"bridge-spots"]]});
  `);
  assert.deepEqual(wild, [{ chapter: 0, place: "帆巴吊桥", members: { 580: { base: 1 } } }]);
});

test("区域遭遇提取使用客户端代理背后的注册表", (t) => {
  const wild = extractWild(t, `
    const registry={ENCOUNTERS:void 0,POKEDEX:void 0};
    const owns=(key)=>Object.hasOwn(registry,key);
    const game=new Proxy(Object.create(null),{
      get:function(target,key){if(owns(key))return registry[key];return globalThis[key];},
      set:function(target,key,value){registry[key]=value;return true;}
    });
  `, `
    Object.assign(registry.ENCOUNTERS,{"bw:driftveil-drawbridge-area":[[580,22,25,20,"bridge-spots"]]});
    const t={ENCOUNTERS:{}};
    Object.assign(t.ENCOUNTERS,{"bw:driftveil-drawbridge-area":[[581,22,25,20,"bridge-spots"]]});
    {
      const registry={ENCOUNTERS:{}};
      Object.assign(registry.ENCOUNTERS,{"bw:driftveil-drawbridge-area":[[581,22,25,20,"bridge-spots"]]});
    }
  `);
  assert.deepEqual(wild, [{ chapter: 0, place: "帆巴吊桥", members: { 580: { base: 1 } } }]);
});
