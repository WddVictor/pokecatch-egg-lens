const test = require("node:test");
const assert = require("node:assert/strict");

const {
  anchorFromReadme,
  anchorFromDevReadme,
  chooseAnchor,
  normalizeVersion,
  parseChangelog,
  entryVersion,
  localizedNotes,
  changelogEntriesSince,
} = require("../.agents/skills/update-pokecatch-client/scripts/changelog.cjs");

test("update-client changelog: parses the client literal without executing code", () => {
  const source = [
    'const fake = "CHANGELOG=[1]";',
    "a.CHANGELOG=[{date:\"2026-12-16\",title:\"🐛 v0.6.252 · Correctifs\",md:`",
    "Ligne avec 'apostrophe' et \\u4e2d\\u6587",
    "`,en:{title:\"🐛 v0.6.252 · Bug fixes\",md:`English body`},\"zh-Hans\":{title:\"中文标题\",md:`中文正文`},},];",
    "const after = 1;",
  ].join("\n");
  const changelog = parseChangelog(source);
  assert.equal(changelog.length, 1);
  assert.equal(changelog[0].date, "2026-12-16");
  assert.equal(changelog[0].en.title, "🐛 v0.6.252 · Bug fixes");
  assert.equal(changelog[0].en.md, "English body");
  assert.equal(changelog[0]["zh-Hans"].title, "中文标题");
  assert.equal(changelog[0].md, "\nLigne avec 'apostrophe' et 中文\n");
});

test("update-client changelog joins localized notes by date and version", () => {
  const date = "2026-12-28";
  const note = (title, md) => ({ date, title, md });
  const english = [note("v0.6.353 · Bug fixes", "en353"), note("v0.6.352 · Bug fixes", "en352"),
    note("v0.6.351 · Bug fixes", "en351")];
  const chinese = [note("v0.6.352 · 问题修复", "zh352"), note("v0.6.353 · 问题修复", "zh353")];
  const report = changelogEntriesSince(localizedNotes(english, chinese), "0.6.351");
  assert.equal(report.matched, true);
  assert.deepEqual(report.entries.map(entry => [entry.bodyEn, entry.bodyZhHans]),
    [["en353", "zh353"], ["en352", "zh352"]]);
});

test("update-client changelog: rejects template expressions and missing assignments", () => {
  assert.throws(
    () => parseChangelog("CHANGELOG=[{date:\"x\",title:`v${1}`,md:\"x\"}];"),
    /template expression/i,
  );
  assert.throws(() => parseChangelog("const x = 1;"), /not found/i);
});

test("update-client changelog: reads anchor versions from README files", () => {
  assert.equal(
    anchorFromReadme("- 游戏客户端适配至 `v0.6.251`，生成数据已按该构建重新提取。"),
    "0.6.251",
  );
  assert.equal(anchorFromReadme("- 游戏客户端适配至 `0.6.252`"), "0.6.252");
  assert.equal(anchorFromReadme("no version here"), null);
  assert.equal(
    anchorFromDevReadme("当前生成数据的输入是官方 `v0.6.252` 客户端和同一加载器指定的简体中文包。"),
    "0.6.252",
  );
  assert.equal(normalizeVersion("v0.6.251"), "0.6.251");
  assert.equal(normalizeVersion("0.6.251"), "0.6.251");
  assert.equal(normalizeVersion("v0.6"), "0.6");
  assert.equal(normalizeVersion("not-a-version"), null);
});

test("update-client changelog: anchor prefers HEAD over uncommitted working tree", () => {
  assert.deepEqual(
    chooseAnchor({
      headReadme: "- 游戏客户端适配至 `v0.6.251`",
      headDevReadme: "当前生成数据的输入是官方 `v0.6.251` 客户端",
      workingReadme: "- 游戏客户端适配至 `v0.6.252`",
      workingDevReadme: "当前生成数据的输入是官方 `v0.6.252` 客户端",
      commit: "1fdb6c8",
    }),
    {
      version: "0.6.251",
      source: "HEAD:README.md",
      commit: "1fdb6c8",
      warning: null,
    },
  );
});

test("update-client changelog: anchor warns on mismatch and falls back deterministically", () => {
  const mismatch = chooseAnchor({
    headReadme: "- 游戏客户端适配至 `v0.6.251`",
    headDevReadme: "当前生成数据的输入是官方 `v0.6.250` 客户端",
    commit: "abc1234",
  });
  assert.equal(mismatch.version, "0.6.251");
  assert.match(mismatch.warning, /不一致/);

  const devFallback = chooseAnchor({
    headDevReadme: "当前生成数据的输入是官方 `v0.6.249` 客户端",
    workingReadme: "- 游戏客户端适配至 `v0.6.252`",
    commit: "abc1234",
  });
  assert.equal(devFallback.version, "0.6.249");
  assert.equal(devFallback.source, "HEAD:dev/README.md");

  const workingFallback = chooseAnchor({
    workingReadme: "- 游戏客户端适配至 `v0.6.252`",
    commit: null,
  });
  assert.equal(workingFallback.version, "0.6.252");
  assert.equal(workingFallback.source, "working-tree");
  assert.match(workingFallback.warning, /回退/);

  const missing = chooseAnchor({});
  assert.equal(missing.version, null);
  assert.equal(missing.source, null);
  assert.match(missing.warning, /无法/);
});

test("update-client changelog: range uses array order and excludes the anchor", () => {
  const changelog = [
    {
      date: "2026-12-16",
      title: "🐛 v0.6.252 · Correctifs",
      md: "fr252",
      en: { title: "🐛 v0.6.252 · Bug fixes", md: "en252" },
      "zh-Hans": { title: "🐛 v0.6.252 · 修复", md: "zh252" },
    },
    {
      date: "2026-12-15",
      title: "🐛 v0.6.25 · Correctifs",
      md: "fr250",
      en: { title: "🐛 v0.6.25 · Bug fixes", md: "en250" },
    },
    {
      date: "2026-12-15",
      title: "🐛 v0.6.249 · Correctifs",
      md: "fr249",
      en: { title: "🐛 v0.6.249 · Bug fixes", md: "en249" },
    },
    {
      date: "2026-12-15",
      title: "🐛 v0.6.248 · Correctifs",
      md: "fr248",
      en: { title: "🐛 v0.6.248 · Bug fixes", md: "en248" },
    },
  ];

  const before249 = changelogEntriesSince(changelog, "v0.6.249");
  assert.equal(before249.matched, true);
  assert.deepEqual(before249.entries.map((entry) => entry.version), ["0.6.252", "0.6.25"]);
  assert.deepEqual(before249.entries[0], {
    date: "2026-12-16",
    version: "0.6.252",
    titleEn: "🐛 v0.6.252 · Bug fixes",
    bodyEn: "en252",
    titleZhHans: "🐛 v0.6.252 · 修复",
    bodyZhHans: "zh252",
  });
  assert.equal(before249.entries[1].titleZhHans, null);
  assert.equal(before249.entries[1].bodyZhHans, null);

  assert.deepEqual(changelogEntriesSince(changelog, "0.6.252"), { matched: true, entries: [] });
  assert.deepEqual(changelogEntriesSince(changelog, "0.6.999"), { matched: false, entries: [] });
  assert.equal(entryVersion(changelog[1]), "0.6.25");
});
