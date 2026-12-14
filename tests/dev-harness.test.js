const { test } = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const huntHarness = join(__dirname, "..", "dev", "hunt-harness.html");
const hasHuntHarness = existsSync(huntHarness);

test("所有运行脚本语法有效", () => {
  const dir = join(__dirname, "..");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".js"))) {
    assert.doesNotThrow(() => new vm.Script(readFileSync(join(dir, file), "utf8"), { filename: file }), file);
  }
});

test("巡猎预览使用隔离的合成存档键，不读玩家存档", () => {
  const content = readFileSync(join(__dirname, "..", "content.js"), "utf8");
  assert.match(content, /POKECATCH_EGG_LENS_TEST_SAVE_KEY/);
  assert.match(content, /SAVE_KEY = window\.POKECATCH_EGG_LENS_TEST_SAVE_KEY \|\| "gachamon-save-v1"/);
  if (!hasHuntHarness) return;
  const html = readFileSync(huntHarness, "utf8");
  assert.match(html, /window\.POKECATCH_EGG_LENS_TEST_SAVE_KEY = "pokecatch-egg-lens-test-hunt-save"/);
  assert.ok(html.indexOf("POKECATCH_EGG_LENS_TEST_SAVE_KEY") < html.indexOf('"content.js"'));
  assert.doesNotMatch(html, /localStorage\.(?:getItem|setItem)\(["']gachamon-save-v1/);
});

test("巡猎预览在脚本全部加载后再开场", { skip: !hasHuntHarness }, () => {
  const html = readFileSync(huntHarness, "utf8");
  assert.match(html, /window\.huntPreviewReady\.then\(openHunt\)/);
  assert.match(html, /if \(!host\) \{\s*return;\s*\}/);
});

test("巡猎预览刷新时不复用旧的脚本缓存", { skip: !hasHuntHarness }, () => {
  const html = readFileSync(huntHarness, "utf8");
  assert.match(html, /cache:\s*"no-store"/);
  assert.match(html, /for \(const file of files\)[\s\S]*?await response\.text\(\)/);
});

test("dev harnesses that load content.js also load dex-checklist.js and positioner.js", () => {
  const dir = join(__dirname, "..", "dev");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".html"))) {
    const html = readFileSync(join(dir, file), "utf8");
    if (!html.includes('src="../content.js"')) continue;
    for (const dependency of ["dex-checklist.js", "positioner.js", "panel-resizer.js", "chapter-restart.js"]) {
      assert.ok(
        html.indexOf(`src="../${dependency}"`) >= 0
          && html.indexOf(`src="../${dependency}"`) < html.indexOf('src="../content.js"'),
        `${file} must load ${dependency} before content.js`,
      );
    }
  }
});
