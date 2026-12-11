# Project conventions

## Extension version

- `manifest.json` is the single source of truth for the extension version.
- A user-visible feature bumps the second number: `0.14.0 -> 0.15.0`.
- A fix-only change bumps the third number: `0.14.0 -> 0.14.1`.
- Bump the version in the same commit as the feature/fix, never in a later cleanup commit.
- `tests/wiring.test.js` asserts the manifest version matches the README paragraph, so update both together.
- Before starting an extension version bump, run the
  `.agents/skills/update-pokecatch-client` check. If the live client differs,
  update `dev/local` and regenerate the generated data before bumping.

## Data and tests

- The raw game client and Chinese language pack live in `dev/local/`; that folder is gitignored and must never be committed.
- `dex-source-data.js` and `quest-data.js` are generated files. Regenerate them with the commands in `dev/README.md`; never edit by hand.
- Do not put save snapshots (`pokecatch-local-storage.json`, `under-save.json`, login state) in the repo. Tests use synthetic fixtures.
- Before reporting work as done, run `TZ=Asia/Shanghai node --test tests/*.test.js`.
