const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

test("所有运行脚本语法有效", () => {
  const dir = join(__dirname, "..");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".js"))) {
    assert.doesNotThrow(() => new vm.Script(readFileSync(join(dir, file), "utf8"), { filename: file }), file);
  }
});

test("dev harnesses that load content.js also load dex-checklist.js and positioner.js", () => {
  const dir = join(__dirname, "..", "dev");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".html"))) {
    const html = readFileSync(join(dir, file), "utf8");
    if (!html.includes('src="../content.js"')) continue;
    for (const dependency of ["dex-checklist.js", "positioner.js"]) {
      assert.ok(
        html.indexOf(`src="../${dependency}"`) >= 0
          && html.indexOf(`src="../${dependency}"`) < html.indexOf('src="../content.js"'),
        `${file} must load ${dependency} before content.js`,
      );
    }
  }
});
