---
name: pokecatch-loop-chapters
description: Use when the user asks which PokeCatch chapters to loop or requests a copy-ready chapter list for the extension's 循环 panel; output exact globalIndex|chapterName lines.
---

# PokeCatch Loop Chapters

When a request is about choosing, recommending, or listing chapters for the
PokeCatch loop feature, always include a copy-ready block in the extension's
accepted format:

```text
83|巨人洞窟
84|虫虫徽章
85|密阿雷市
```

## Output Contract

- Put only chapter lines inside the copy block: one `globalIndex|chapterName`
  per line, no bullets, numbering, headers, comments, blank lines, or prose.
- Use the global chapter index, not the region-local `第N章` number. For
  example, `83` is the global index whose game map label is 合众第 18 章.
- Use the exact Chinese chapter name from `dex-source-data.chapters[index].name`.
- Keep explanations outside the copy block. If the user asks for alternatives,
  label each alternative outside its own separate block.
- Preserve the number of chapters the user asked for. Do not silently add or
  remove chapters.
- League chapters still use their own global index and name. The extension maps
  them to `L` or `L:<region>`; do not put `L` in the input block.
- If an index is missing, a name does not match, or a name is ambiguous, stop
  and report the mismatch instead of guessing.

## Validate and Format

Use the repository's local data, never memory, for indices and names:

```sh
node .agents/skills/pokecatch-loop-chapters/scripts/format.cjs 83 84 85
node .agents/skills/pokecatch-loop-chapters/scripts/format.cjs "巨人洞窟" "虫虫徽章"
```

The script prints only the block content. If a name is duplicated, it exits
with the candidate global indices; use those indices to disambiguate.
