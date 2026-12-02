const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "styles.js"), "utf8");

test("wiring：hunt.js 在 content.js 之前加载", () => {
  const scripts = manifest.content_scripts[0].js;
  const huntIndex = scripts.indexOf("hunt.js");
  const contentIndex = scripts.indexOf("content.js");
  assert.ok(huntIndex >= 0, "manifest 应包含 hunt.js");
  assert.ok(contentIndex > huntIndex, "hunt.js 应在 content.js 之前");
});

test("wiring：content.js 有巡猎入口与渲染分支", () => {
  assert.match(content, /PokecatchHunt\.create/);
  assert.match(content, /show-hunt/);
  assert.match(content, /renderHunt/);
  assert.match(content, /\.hunt-view/);
  assert.match(content, /screen === "hunt"/);
});

test("wiring：styles.js 有巡猎样式且无动画", () => {
  assert.match(styles, /\.hunt-view/);
  assert.match(styles, /\.hunt-next/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});
