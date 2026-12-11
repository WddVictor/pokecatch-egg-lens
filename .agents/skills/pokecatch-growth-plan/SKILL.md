---
name: pokecatch-growth-plan
description: Use when the user asks where their PokeCatch box is on the growth route, what to do next, or for a growth plan based on their current save.
---

# PokeCatch Growth Plan

Read the player's current save, compare the actual box against the
seven-chapter growth route, and produce a prioritized plan. The script is
read-only: it never writes the game save and never stores a snapshot in the
repository.

## Quick start

From the repository root:

```sh
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs
```

The default reads `localStorage["gachamon-save-v1"]` from the open
`pokecatch-online.app` tab in macOS Chrome through AppleScript. If that is not
available, pass a save explicitly:

```sh
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --save /tmp/save.json
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --stdin < /tmp/save.json
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --no-check
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --full
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --check
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --check --refresh
node .agents/skills/pokecatch-growth-plan/scripts/plan.cjs --json
```

`--check` only reports the current client/guide fingerprints. The normal
report also checks by default; `--no-check` keeps it offline.

## Data freshness

Runtime fingerprints live in `tmp/sources.json` (gitignored). The file is
created on first run and reused for five minutes; after that, or with
`--refresh`, the skill fetches the live sources again. It stores SHA-256
fingerprints for:

- the live client app and Simplified Chinese language pack;
- the guide HTML;
- a normalized fingerprint of the `GrowthRouteView` data extracted from the
  guide's app bundle.

The report prints short hashes and one of `首次记录 / 与上次一致 / 有更新`.
`references/growth-route.json` remains the committed chapter reference; the
report also prints its file SHA-256 and `checked` date. If the client or guide
changed, treat the chapter targets as stale: review the guide, update the
reference, then re-run the test.

The skill never commits `tmp/` or `output/`; both are ignored by the skill's
`.gitignore`. Deleting them is safe; the next run regenerates them.

The guide is a single-page chapter-tab layout, not one URL per chapter. The
report links to the growth-route page with the `#养成路线` anchor and tells the
reader which chapter tab to select.

## What it checks

- Core 54: 4 regular, 45 legendary/mythical, 5 battle-tower bench.
- R ranks and flavors per individual, including PC, underground slots,
  pension, and trade containers.
- Chapter 1's 11 upgrades (levels, ranks, Kyogre/Ho-Oh, White Kyurem).
- Elite clears, elite-league tiers, underground best/slots, tower, candy
  factory, block bosses, and key items.
- Missing core species with `曾经拥有 / 仅见过 / 未获得` status.

## Name rule

The save stores numeric `id` values, not names. Always resolve names through
`data.js` (`nameOf` in the script) or the page's `img[data-id]` / card name.
Never infer a species name from memory. This rule exists because the same
numeric ID can be mislabeled easily: `462` is 自爆磁怪, `376` is 巨金怪,
`130` is 暴鲤龙, and `286` is 斗笠菇.

Ranks are per individual, not per species. Two copies of the same species can
have different `rank` values. The game UI shows rank 5 as the Roman numeral
`V`; the guide writes it as `R5`.

The script counts only current owned containers (`mons`, `under.slots`,
`pension`, and trade containers). The PC grid may show rank chips from
historical raid or zone teams; those are not treated as owned R5 individuals.

## Output

The default is a short report:

1. Current growth chapter and the earliest hard blocker.
2. Client/guide fingerprint status.
3. Core-54 count and actual R5 individuals.
4. Four highest-priority next actions.
5. Guide link with the chapter to select.

Use `--full` for the complete seven-chapter table, R2+ list, core-54 missing
list, and chapter 1 upgrade checklist. Use `--json` for structured output.

## Guardrails

- Confirm the trainer name/tag in the output matches the player's account.
  If it does not, the Chrome tab is the wrong account; ask for the correct tab
  or a save file.
- Do not write the save, click game buttons, or call game APIs.
- Do not commit save snapshots. Use `/tmp` for `--save` files.
- If the guide changes, update `references/growth-route.json` and re-run the
  test below.

## Verify

```sh
TZ=Asia/Shanghai node --test tests/growth-plan.test.js
```

The test covers generic ID-to-name resolution through `data.js`,
per-individual R5 detection, the chapter 1 upgrade count, the Genesect
cartridge blocker, the brief report shape, and the guide-data fingerprint
normalization.
