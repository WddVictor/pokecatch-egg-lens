import { randomUUID } from "node:crypto";
import { appendFileSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_AGE = 7 * 86400000;
const validCount = value => Number.isSafeInteger(value) && value >= 0;
const count = value => Array.isArray(value) ? value.length : value;

function storedRun(run) {
  const floors = typeof run === "number" ? run : run?.floors;
  if (!validCount(floors) || floors > 1000) return;
  if (typeof run === "number" || !run.loot) return { floors };
  const { money, shards, geodes, items, fossils, plates } = run.loot;
  if (![money, shards, count(fossils), count(plates)].every(validCount) ||
      !Array.isArray(geodes) || geodes.length !== 5 || !geodes.every(validCount) ||
      !items || typeof items !== "object" || Array.isArray(items) || !Object.values(items).every(validCount)) return;
  return { floors, loot: { money, shards, geodes, items, fossils: count(fossils), plates: count(plates) } };
}

function readRows(file, now) {
  const latest = new Map();
  try {
    const info = lstatSync(file);
    if (!info.isFile() || info.size > MAX_BYTES) return latest;
    const contents = readFileSync(file, "utf8");
    if (Buffer.byteLength(contents) > MAX_BYTES) return latest;
    for (const line of contents.split("\n").filter(Boolean)) {
      try {
        const [at, key, result] = JSON.parse(line);
        if (!validCount(at) || at > now || now - at > MAX_AGE || !/^[a-f0-9]{64}$/.test(key)) continue;
        const run = storedRun(result);
        if (!run) continue;
        latest.delete(key);
        latest.set(key, [at, key, run]);
      } catch {}
    }
  } catch {}
  return latest;
}

export function openTrialStore(directory, now = Date.now) {
  const file = join(directory, "trials-v1.jsonl");
  return {
    entries: Array.from(readRows(file, now()).values(), ([, key, run]) => [key, run]),
    persist(batch) {
      if (!Array.isArray(batch) || batch.length > 60) return;
      const at = now();
      const rows = batch.flatMap(entry => {
        if (!Array.isArray(entry) || !/^[a-f0-9]{64}$/.test(entry[0])) return [];
        const run = storedRun(entry[1]);
        return run ? [[at, entry[0], run]] : [];
      });
      if (!rows.length) return;
      const text = "\n" + rows.map(row => JSON.stringify(row) + "\n").join("");
      if (Buffer.byteLength(text) > MAX_BYTES) return;
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        const info = lstatSync(file, { throwIfNoEntry: false });
        if (info && !info.isFile()) return;
        const size = info?.size ?? 0;
        if (size + Buffer.byteLength(text) <= MAX_BYTES) {
          appendFileSync(file, text, { mode: 0o600 });
          return;
        }
        const recent = readRows(file, at);
        for (const row of rows) {
          recent.delete(row[1]);
          recent.set(row[1], row);
        }
        const trimmed = [];
        let bytes = 0;
        for (const row of [...recent.values()].reverse()) {
          const line = JSON.stringify(row) + "\n";
          bytes += Buffer.byteLength(line);
          if (bytes > MAX_BYTES / 2) break;
          trimmed.push(line);
        }
        const temp = `${file}.${randomUUID()}.tmp`;
        try {
          writeFileSync(temp, trimmed.reverse().join(""), { mode: 0o600, flag: "wx" });
          renameSync(temp, file);
        } finally {
          rmSync(temp, { force: true });
        }
      } catch {}
    },
  };
}
