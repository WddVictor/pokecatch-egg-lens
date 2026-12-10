# Underground Trial Cache

- [x] Pin cached/uncached report parity, partial hits, invalidation, and progress display with synthetic tests.
- [x] Reuse individual trials without changing candidate search, seeds, eligibility, or joint allocation. Key by full bundle hash, effective simulation context, ordered team, theme, floor, and seed. Use exact conservative inputs for unaudited bundles.
- [x] Persist completed batches in a bounded local cache outside the read-only simulator; treat missed or damaged data as a cache miss. Surface reused and simulated counts without changing standalone JSON reports.
- [x] Verify the entire suite and the managed native path using the official bundle with synthetic snapshots at different request times and with one changed slot.

Verification: 444 tests passed and 2 skipped. With the official v0.6.22 bundle and synthetic data, results and trial counts matched uncached execution in all three cases: two-minute-later repeat (673/673 reused; median 0.789 s), one changed starting floor (518/693 reused; 9.857 s), and one departed slot (325/479 reused; 9.123 s). The departed slot and its used Pokémon were excluded. The installed launcher points to the checkout and did not require re-registration.
