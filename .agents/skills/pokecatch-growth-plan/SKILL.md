---
name: pokecatch-growth-plan
description: Use when the user asks where their PokeCatch box is on the growth route, what to do next, a growth plan from their current save, or which 开口味 draw matches a desired taste pair.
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

`--check` only reports the current client/guide/scorer fingerprints. The normal
report also fetches and compiles the latest route. `--no-check` reuses the
existing compiled artifact offline.

## Taste draws

Use the taste planner when the user asks how many Rainbow Pokéblocks are
needed for a desired liked/disliked pair, or which draw gives the
[PokeCatch Scorer](https://wddvictor.github.io/pokecatch-scorer) recommended
pair. It reads the same save sources as the plan:

```sh
node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡
node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --id 382
node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --uid mx8uh158unto2l
node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --want 特攻,物攻
node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --want spa,atk --json
node .agents/skills/pokecatch-growth-plan/scripts/taste.cjs --name 盖欧卡 --save /tmp/save.json
```

The defaults use PokeCatch Scorer's recommended liked/disliked pair per
species/form from `https://wddvictor.github.io/pokecatch-scorer/scores.js`
(`scores.pokemon[].taste.up/down`), mapped by the game's numeric form ID.
`--want` adds (or overrides with) the user's own pair; both targets are printed
when they differ. The report gives:

- the next few draws;
- the first draw whose **liked and disliked** stats both match;
- the first draw whose **disliked** stat matches; after that draw, feeding the
  desired liked flavor shifts the liked stat without changing the disliked
  stat, and the report prints the feed count and final taste;
- the first draw whose liked stat matches, when useful.

The seed is fixed by the trainer plus the individual's `uid` and taste-draw
count (`td`). Reloading does not reroll it. Colored Pokéblocks only change the
liked stat; only a Rainbow Pokéblock redraws liked and disliked.

The first Rainbow draw's liked stat is only the starting liked stat. When the
disliked stat already matches the target, do not tell the player to reroll:
report the feed path and the final taste after feeding the desired flavor.

## Data freshness

Runtime fingerprints live in `tmp/sources.json` (gitignored). The file is
created on first run and reused for five minutes; after that, or with
`--refresh`, the skill fetches the live sources again. It stores SHA-256
fingerprints for:

- the live client app and Simplified Chinese language pack;
- the guide HTML;
- a normalized fingerprint of the `GrowthRouteView` data extracted from the
  guide's app bundle;
- the normalized fingerprint of PokeCatch Scorer's recommended liked/disliked
  pairs from `scores.js`.

The report prints short hashes and one of `首次记录 / 与上次一致 / 有更新`.

There is no committed route reference. On every default run the skill fetches
the growth-route page's source data from
`EEEEEEEEdison/pokecatch-online-guide` (`docs/.vitepress/data/growth-route.json`
on `main`) plus taste recommendations from
`https://wddvictor.github.io/pokecatch-scorer/scores.js`, compiles the
seven-chapter reference and taste pairs, and writes them to
`tmp/growth-route.json`. The plan always uses the freshly compiled artifact. If
the guide or PokeCatch Scorer cannot be fetched or the data shape is
unsupported, the command fails with a clear error; it never falls back to stale
data. `--no-check` reuses the existing `tmp/growth-route.json` artifact without
network access, and fails if it has not been generated yet.

`tmp/` is gitignored and is the only place generated files are written.
Deleting it is safe; the next default run rebuilds it.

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
`data.js` (`nameOf` in the script), falling back to `battle-data.js` for Mega
and battle-only forms, or the page's `img[data-id]` / card name. Never infer a
species name from memory. This rule exists because the same numeric ID can be
mislabeled easily: `462` is 自爆磁怪, `376` is 巨金怪, `130` is 暴鲤龙,
`71301` is 超级暴鲤龙, and `286` is 斗笠菇.

Ranks are per individual, not per species. Two copies of the same species can
have different `rank` values. The game UI shows rank 5 as the Roman numeral
`V`; the guide writes it as `R5`.

The script counts only current owned containers (`mons`, `under.slots`,
`pension`, and trade containers). The PC grid may show rank chips from
historical raid or zone teams; those are not treated as owned R5 individuals.

## Term check before output

Before sending any reply, re-read the draft and verify the meaning of every
species name, stat, flavor, rank, and item term against the script output or
the exported maps (`nameOf`, `STAT_NAMES`, `FLAVOR_NAMES`). Never translate
internal keys or raw JSON fields by memory, and never summarize a raw-key
working script without mapping each key through those maps.

| key | stat | flavor |
|---|---|---|
| `atk` | 物攻 | 辣味 (`spicy`) |
| `def` | 物防 | 酸味 (`sour`) |
| `spa` | 特攻 | 涩味 (`dry`) |
| `spd` | 特防 | 苦味 (`bitter`) |
| `spe` | 速度 | 甜味 (`sweet`) |

`spd` is 特防, not 速度; `spe` is 速度. `dry` is 涩味 and raises 特攻.
`taste.cjs --json` includes `*Label` fields and `currentLabel`; copy those
labels or the text output instead of translating raw keys yourself.

## Output

The default is a short report:

1. Current growth chapter and the earliest hard blocker.
2. Route artifact status (`tmp/growth-route.json`, fresh or rebuilt).
3. Client/guide/scorer fingerprint status.
4. Core-54 count and actual R5 individuals.
5. Four highest-priority next actions.
6. Guide link with the chapter to select.

Use `--full` for the complete seven-chapter table, R2+ list, core-54 missing
list, and chapter 1 upgrade checklist. Use `--json` for structured output.
The taste planner prints the same numbers in text or `--json`, labels default
targets `评分站推荐`, and prints the PokeCatch Scorer source URL.

## Guardrails

- Confirm the trainer name/tag in the output matches the player's account.
  If it does not, the Chrome tab is the wrong account; ask for the correct tab
  or a save file.
- Do not write the save, click game buttons, or call game APIs.
- Do not commit save snapshots. Use `/tmp` for `--save` files.
- Never hand-edit `tmp/growth-route.json`; it is rebuilt from the latest guide
  and PokeCatch Scorer.
- If the guide or PokeCatch Scorer changes, do not patch data by hand. Re-run
  the default command so the artifact is recompiled, then run the tests below.
- Before reporting, apply the Term check before output section to every draft.
  If a draft contains a raw stat/flavor key or an untranslated abbreviation,
  replace it with the verified Chinese term or rerun the script.

## Verify

```sh
TZ=Asia/Shanghai node --test tests/growth-plan.test.js tests/growth-guide-route.test.js tests/taste-plan.test.js tests/taste-source.test.js
```

The test covers generic ID-to-name resolution through `data.js`,
per-individual R5 detection, the chapter 1 upgrade count, the Genesect
cartridge blocker, the brief report shape, and the guide-data fingerprint
normalization. The taste test covers the fixed draw sequence, perfect vs
only-disliked draws, Chinese/English pair parsing, and feeding the desired
flavor without changing the disliked stat. The source test covers parsing
PokeCatch Scorer's `scores.js`, mapping form IDs to taste pairs, normalized
fingerprints, metadata, and failure handling.
