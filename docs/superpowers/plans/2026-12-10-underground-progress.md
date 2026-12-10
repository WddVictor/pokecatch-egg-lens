# Underground Setup Status and Simulation Progress

- [x] Make a read-only native readiness check when opening the Underground tab or returning to the game. Hide installation when connected; show a distinct action for script preparation or an older host.
- [x] Stream stage and real completed-run counts from the isolated worker over Native Messaging to the requesting tab. Keep CLI and old hosts compatible and do not invent an overall percentage.
- [x] Test readiness, native progress frames, request isolation, UI and offline result parity. Build the updated package so packaged installations can gain progress.

Verification: 439 tests passed and 2 skipped. Isolated Chromium loaded the extracted 0.27.0 arm64 package, prepared the official v0.6.22 script, hid the installer once ready, and displayed increasing completed-run counts for scout, sampling and refinement before showing both plans. The main Chrome profile was not modified.
