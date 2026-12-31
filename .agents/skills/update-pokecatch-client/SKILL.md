---
name: update-pokecatch-client
description: Use when checking whether the PokeCatch game client has a newer build, reviewing client changelog changes for extension impact, updating the gitignored dev/local inputs, regenerating generated data, or starting an extension version bump.
---

# Update PokeCatch Client

The generated data in this repo is pinned to a specific PokeCatch client and
Chinese language pack. Before an extension version bump, check the live CDN
first. Never update the client blindly and never copy a file from Downloads.

## Pre-flight: check before doing anything else

Run from the repository root:

```sh
node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --json
```

Read the report:

- `status`:
  - `up-to-date`: local `dev/local` matches the live app SHA-256. Still read
    `changelog` below: if it has entries (for example, the client was already
    updated in the working tree but not committed yet), review them.
  - `update-available`: the live app differs. Run the update workflow below.
  - `missing-local`: `dev/local/` has no client yet. Run the update workflow.
- `anchor`: the client version aligned with the latest commit (`HEAD`). The
  script reads `git show HEAD:README.md` and cross-checks
  `HEAD:dev/README.md`; it does not use the working tree as the default anchor,
  so uncommitted client updates do not advance the anchor. Until the update is
  committed, re-running the check continues to show the same changelog range.
  Pass `--since vX.Y.Z` to override the anchor for an ad-hoc range.
- `changelog`: entries newer than the anchor, newest first, taken from the official
  release notes advertised in `boot.js` or the app bundle's `CHANGELOG` array. Use the source order (not numeric version sorting,
  because some release titles are malformed or lack versions). `entries`
  contains `date`, `version`, `titleEn`, `bodyEn`, and `titleZhHans` /
  `bodyZhHans` when the client provides Simplified Chinese. If `matched` is
  `false` or `warning` is present, report it explicitly; do not guess a range
  or silently skip the review.

The check reads `boot.js`, the live app bundle, the live Simplified Chinese
language pack, the official English and Simplified Chinese release notes when
available, and the repo README files. It does not read saves, login state, or
Downloads.

## Update workflow

1. Download the live inputs:

   ```sh
   node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --write
   ```

   The script writes `dev/local/pokecatch-app.js` and
   `dev/local/pokecatch-lang-zh.js` through temporary files and renames. It
   never writes generated data and never commits anything.

2. Regenerate every generated file, using temporary files and `mv` so a failed
   extractor cannot truncate a committed file:

   ```sh
   app=dev/local/pokecatch-app.js
   zh=dev/local/pokecatch-lang-zh.js
   node --expose-internals dev/extract-pokemon-data.cjs "$app" "$zh" > data.js.tmp && mv data.js.tmp data.js
   node --expose-internals dev/extract-dex-sources.cjs "$app" "$zh" > dex-source-data.js.tmp && mv dex-source-data.js.tmp dex-source-data.js
   node --expose-internals dev/extract-quests.cjs "$app" "$zh" > quest-data.js.tmp && mv quest-data.js.tmp quest-data.js
   node --expose-internals dev/extract-wild-data.cjs "$app" > dex-wild-data.js.tmp && mv dex-wild-data.js.tmp dex-wild-data.js
   node --expose-internals dev/extract-habitat-data.cjs "$app" > dex-habitat-data.js.tmp && mv dex-habitat-data.js.tmp dex-habitat-data.js
   node --expose-internals dev/extract-battle-data.cjs "$app" "$zh" > battle-data.js.tmp && mv battle-data.js.tmp battle-data.js
   ```

3. Update the pinned metadata to the new inputs:

   - `tests/battle-data.test.js`: the two `data.generated.sha256` assertions.
   - `dev/README.md`: the pinned client/version and both SHA-256 values.
   - `README.md`: the "游戏客户端适配至 `vX.Y.Z`" sentence.

   Search for the old hashes and version before editing, because
   generated-file headers and tests may pin them in more than one place:

   ```sh
   rg "<old-app-sha>|<old-language-sha>|<old-version>" README.md dev/README.md tests *.js
   ```

4. Run the full suite:

   ```sh
   TZ=Asia/Shanghai node --test tests/*.test.js
   ```

5. Inspect `git diff` for generated-data changes. If an extractor fails, keep
   the previous generated files (the `mv` pattern above does this) and report
   the new client hash plus the failing extractor. Do not hand-edit generated
   files.

## Changelog impact review

Run this after any client update and whenever pre-flight returns
`changelog.count > 0`, including when `status` is `up-to-date`.

For every changelog entry, evaluate whether it affects the extension:

- Extracted client data/config structures or extractors: new or renamed client
  variables/anchors, species, forms, moves, quests, habitats, battle or league
  data.
- Prediction and simulation assumptions: eggs, shiny odds, candy, tastes,
  growth, capture, raids, legendary/elite league, Mega Stones and drop rates,
  Underground floors, event rotations, and other formulas.
- Automation and UI integration: save reading, chapter restart, loop, hunt,
  roam, team fill, native protocol, DOM/UI flows, storage schema.
- New or changed client features the extension should support or surface.
- Client bug fixes that change behavior the extension models or automates.

If nothing affects the extension, say so after reviewing all entries.

If one or more entries require extension changes:

- Complete the client data refresh and tests first, but do not modify
  extension functional code in this run.
- Write a modification plan for each issue: the source changelog entry, why the
  extension is affected, affected features/files, proposed code changes,
  tests/verification, and whether it is required or optional.
- Stop and ask the user which plan items to implement. Wait for explicit
  approval before changing extension feature code.

## Reporting

Keep the report bilingual so both the user and the agent can read it:

- For every changelog entry, show the English source title/summary
  (`titleEn`/`bodyEn`) and a Chinese translation/summary. Use `titleZhHans` /
  `bodyZhHans` when present; otherwise translate or summarize faithfully. Keep
  file paths, commands, and code identifiers unchanged.
- Present the impact assessment and any modification plan in Chinese with
  English identifiers (or fully bilingual). Clearly state when no extension
  changes are needed.

Also report:

- the anchor version/source/commit and the local/live version and hashes;
- which generated files changed and the full-suite result;
- any extractor that failed;
- for pending changes, an explicit approval question.

Keep the client files out of the commit.

## Guardrails

- `dev/local/` stays gitignored. Never add it to git.
- Never copy from `~/Downloads` or a browser save. The check script is the
  source of truth for the current build.
- Do not save `pokecatch-local-storage.json`, login state, or save snapshots in
  the repo.
- Do not update generated data for a client build whose SHA does not match the
  build hash in `boot.js`; the script rejects that.
- Never silently skip the changelog review; if the anchor is missing from the
  client changelog, report it and use `--since vX.Y.Z` only when the user
  specifies the version.
- Do not change extension feature code based on the changelog without explicit
  user approval; propose the modification plan and ask first.
- A client update is not an extension feature by itself. Bump the extension
  version separately, following `AGENTS.md`.
