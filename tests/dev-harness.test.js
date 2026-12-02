const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");

test("dev harnesses that load content.js also load dex-checklist.js", () => {
  const dir = join(__dirname, "..", "dev");
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".html"))) {
    const html = readFileSync(join(dir, file), "utf8");
    if (!html.includes('src="../content.js"')) continue;
    assert.match(
      html,
      /<script src="\.\.\/dex-checklist\.js"><\/script>/,
      `${file} must load dex-checklist.js before content.js`,
    );
  }
});
