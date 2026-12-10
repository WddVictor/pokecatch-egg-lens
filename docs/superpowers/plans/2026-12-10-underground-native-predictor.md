# Underground Native Predictor Implementation Plan

**Goal** — Recommend three eligible Pokémon from the player's box and estimate completed floors from sampled expeditions. Accept the same JSON case from the CLI and the game-page panel.

**Architecture** — Chrome Native Messaging launches a local helper. The CLI and helper both launch a network-denied subprocess that runs the underground simulator from a user-supplied, version-matched game bundle. The game tab reads a snapshot and renders a result. The subprocess receives its own in-memory copy of game state.

**Tech Stack** — Node.js 22+, macOS, Chrome Manifest V3, `node:test`.

**Approved scope** — Current-page one-click use after one-time setup, with a separately testable local CLI. A result includes recommendation, optional current-team comparison, per-seed floors, median and P10–P90. The active slot display continues reading recorded results. The bundle and save fixtures with real player data stay local.

## Tasks

- [x] Prove the local runner on a synthetic roster. Run the same seed twice and compare results. Verify the subprocess cannot open an internet socket and the input document remains unchanged.
- [x] Build the shared solver and CLI. Validate `save`, `theme`, `start`, `seeds`, and optional `currentTeam`. Search the eligible box independently, then compare finalists and the current team using shared holdout seeds. Return clear failures for bad input and unsupported bundles.
- [x] Add a framed Native Messaging entry and an installer for the chosen Chrome extension ID. Exercise the CLI and the native framing with the same fixture and verify that results match.
- [x] Add the recommendation action and results to the existing underground tab. Verify the unavailable-helper state, loading state, HTML escaping, and coexistence with recorded expeditions. Bump the feature version and document usage.
- [x] Run `TZ=Asia/Shanghai node --test tests/*.test.js` and a real-bundle CLI/native smoke test. Verify the panel in isolated Chrome where available.
