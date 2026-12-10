# Underground Parallel Simulation

**Goal:** Run remaining-slot simulations with four isolated Node workers without changing the candidate search, seeds or joint allocation. A progressing request must not fail solely because its wall time exceeds two minutes.

- [x] Pin serial/parallel result parity and native progress delivery in `tests/underground-predictor.test.js`. Add browser fake-clock coverage for both progress extending the deadline and a stalled host disconnecting.
- [x] Add a four-worker pool to the existing offline subprocess. Parallelize remaining-slot candidate evaluation within each stage; preserve seed and candidate order when computing rankings and combined plans. Keep single-slot simulation unchanged.
- [x] Make the native and browser timeouts inactivity limits. Preserve real completed-run counts and single-message native compatibility. Update documentation and extension version.
- [x] Run the full suite and compare the previous four-slot official-bundle benchmark with the production entry point using only synthetic data.

Verification: 442 tests passed and 2 skipped. The production entry point reproduced the previous serial report and all 673 runs with v0.6.22 in 26.2 seconds. An accelerated native watchdog allowed that progressing run to finish and cancelled a separate deliberately stalled simulation. The registered launcher reported four workers and the existing cache ready.
