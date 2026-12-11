---
name: update-pokecatch-client
description: Use when checking whether the PokeCatch game client has a newer build, updating the gitignored dev/local inputs, regenerating generated data, or starting an extension version bump.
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

Read `status`:

- `up-to-date`: local build matches the live app SHA-256. Record the hashes and
  continue with the version work.
- `update-available`: the live app differs. Run the update workflow below.
- `missing-local`: `dev/local/` has no client yet. Run the update workflow.

The check only reads `boot.js`, the live app bundle, and the live Simplified
Chinese language pack. It does not read saves, login state, or Downloads.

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

   Search for the old hashes before editing, because generated-file headers and
   tests may pin them in more than one place:

   ```sh
   rg "4a154728|7e87a6c3|0\\.6\\.22" README.md dev/README.md tests *.js
   ```

4. Run the full suite:

   ```sh
   TZ=Asia/Shanghai node --test tests/*.test.js
   ```

5. Inspect `git diff` for generated-data changes. If an extractor fails, keep
   the previous generated files (the `mv` pattern above does this) and report
   the new client hash plus the failing extractor. Do not hand-edit generated
   files.

## Guardrails

- `dev/local/` stays gitignored. Never add it to git.
- Never copy from `~/Downloads` or a browser save. The check script is the
  source of truth for the current build.
- Do not save `pokecatch-local-storage.json`, login state, or save snapshots in
  the repo.
- Do not update generated data for a client build whose SHA does not match the
  build hash in `boot.js`; the script rejects that.
- A client update is not an extension feature by itself. Bump the extension
  version separately, following `AGENTS.md`.

## Report

Report the local version/hash, live version/hash, which generated files changed,
the full-suite result, and any extractor that failed. Keep the client files out
of the commit.
