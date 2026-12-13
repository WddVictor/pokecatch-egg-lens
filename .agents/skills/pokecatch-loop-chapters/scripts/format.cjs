#!/usr/bin/env node

const path = require("node:path");

const data = require(path.resolve(__dirname, "../../../../dex-source-data.js"));
const chapters = data.chapters;

function fail(messages) {
  console.error(messages.join("\n"));
  process.exit(1);
}

const args = process.argv.slice(2);
if (!args.length) {
  fail(["Usage: node .agents/skills/pokecatch-loop-chapters/scripts/format.cjs 83 84|虫虫徽章"]);
}

const indices = [];
const errors = [];

for (const raw of args) {
  const value = String(raw).trim();
  const piped = value.match(/^(\d+)\s*\|\s*(.+)$/);
  if (piped) {
    const index = Number(piped[1]);
    const name = piped[2].trim();
    const chapter = chapters[index];
    if (!chapter) {
      errors.push(`Index ${index} does not exist (0-${chapters.length - 1})`);
    } else if (chapter.name !== name) {
      errors.push(`Index ${index} is "${chapter.name}", not "${name}"`);
    } else {
      indices.push(index);
    }
    continue;
  }

  if (/^\d+$/.test(value)) {
    const index = Number(value);
    if (!chapters[index]) errors.push(`Index ${index} does not exist (0-${chapters.length - 1})`);
    else indices.push(index);
    continue;
  }

  const matches = chapters
    .map((chapter, index) => ({ chapter, index }))
    .filter(({ chapter }) => chapter.name === value);
  if (matches.length === 1) {
    indices.push(matches[0].index);
  } else if (matches.length === 0) {
    errors.push(`Chapter name not found: ${value}`);
  } else {
    errors.push(`Chapter name "${value}" is ambiguous; use one of these indices: ${matches.map(({ index }) => index).join(", ")}`);
  }
}

if (errors.length) fail(errors);

const seen = new Set();
for (const index of indices) {
  if (seen.has(index)) continue;
  seen.add(index);
  console.log(`${index}|${chapters[index].name}`);
}
