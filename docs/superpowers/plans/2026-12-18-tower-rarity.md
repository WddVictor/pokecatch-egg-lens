# Tower rarity and latency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal** Filter recommendations independently of tower combat and measure full cold latency.

**Architecture** Send native tier keys with the assessment and select after full group comparison. Optimize only validated client paths.

**Tech Stack** Extension JS and Node VM workers

**Spec** [Tower rarity](../specs/2026-12-18-tower-rarity-design.md)

## Global Constraints
Keep 100 baseline seeds, ten paired trials, full Box, highest rank priority and cancellation.

## Review Focus
Empty filter, absent tier, duplicate forms, stale cache and client changes must preserve the original interpretation.

### Candidate selection
- [x] In tests/tower-rarity.test.js assert selected tiers populate both lists ahead of truncation and lower ranks never substitute. Verify red with node --test tests/tower-rarity.test.js.
- [x] Use prepareTower(engine, tiers) and Game.tierOf in underground-predictor/tower-sim.mjs. Verify green.

### Selection and cache
- [x] Cover empty, multi-selection and busy states in tests/tower-filter.test.js. Verify red.
- [x] Add controls in components.js, styles.js and content.js. Send tiers through tower-controller.js with canonical cache identity. Verify green.

### Engine and integration
- [x] In tests/tower.test.js verify changed client fallback and deterministic outcomes. Benchmark current full workload and inspect CPU profile.
- [x] In underground-predictor/tower-pool.mjs pass request.tiers. Verify unchanged trials against original; update tower-fast.mjs only for measured savings.
- [x] Update manifest.json, README.md and run TZ=Asia/Shanghai node --test tests/*.test.js before reporting timings.
