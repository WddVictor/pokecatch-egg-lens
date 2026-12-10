# Underground Remaining Slots Implementation Plan

**Goal:** Calculate both remaining-slot plans in one request and fill one selected native draft at a time.

**Architecture:** The existing isolated CLI worker measures candidate teams and selects non-overlapping combinations. The extension reads the current save, renders both plans, and uses the native picker for a single slot.

**Tech Stack:** Chrome MV3, Node.js, `node:test`, the matching local game bundle.

**Spec:** `docs/superpowers/specs/2026-12-10-underground-remaining-slots-design.md`.

- [x] Add synthetic CLI tests for occupied slots, daily limits, UID conflicts, separate objectives, and reward aggregation. Implement the batch request and native loot support in `underground-predictor/solver.mjs` and `underground-predictor/engine.mjs`; retain the single-slot response.
- [x] Test the remaining-slot panel and fill preflight. Connect `content.js`, `components.js`, and `underground-request.js` to the shared batch result; keep isolated calculations separate from native picker actions. Verify one slot changes, with no dispatch.
- [x] Update CLI and extension usage and the manifest version. Run the full Shanghai-time suite and a matching-bundle smoke test with synthetic inputs; validate native picker interaction in an isolated browser if available.

Verification: 433 passed, 2 skipped. The official v0.6.22 bundle filled both four-slot plans from a synthetic save with 24 samples per returned team in 81 seconds. An isolated Chrome fixture verified that filling slot 2 leaves slot 1 unchanged, never dispatches, and blocks a conflicting draft before replacing any team.
