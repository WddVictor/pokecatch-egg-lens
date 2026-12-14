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

function readRows(file, now, normalize) {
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
        const run = normalize(result);
        if (!run) continue;
        latest.delete(key);
        latest.set(key, [at, key, run]);
      } catch {}
    }
  } catch {}
  return latest;
}

function openStore(directory, filename, now, normalize) {
  const file = join(directory, filename);
  return {
    entries: Array.from(readRows(file, now(), normalize).values(), ([, key, run]) => [key, run]),
    persist(batch) {
      if (!Array.isArray(batch) || batch.length > 60) return;
      const at = now();
      const rows = batch.flatMap(entry => {
        if (!Array.isArray(entry) || !/^[a-f0-9]{64}$/.test(entry[0])) return [];
        const run = normalize(entry[1]);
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
        const recent = readRows(file, at, normalize);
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

export function openTrialStore(directory, now = Date.now) {
  return openStore(directory, "trials-v1.jsonl", now, storedRun);
}

function storedCandidates(orders) {
  if (Array.isArray(orders) && orders.length <= 48 && orders.every(order =>
    Array.isArray(order) && order.length > 0 && order.length <= 10 && new Set(order).size === order.length &&
    order.every(uid => typeof uid === "string" && uid.length > 0 && uid.length <= 128))) return orders;
}

function storedBattle(run) {
  if (!run || !validCount(run.turns)) return;
  const fraction = value => Number.isFinite(value) && value >= 0 && value <= 1;
  const { turns, win, hp, cleared, battlesWon, furthest, worstHp, avgHp } = run;
  if (typeof win === "boolean" && fraction(hp)) return { win, hp, turns };
  if (typeof cleared === "boolean" && validCount(battlesWon) && validCount(furthest) && fraction(worstHp) && fraction(avgHp)) {
    return { cleared, battlesWon, furthest, worstHp, avgHp, turns };
  }
}

export function openTeamStores(directory, { ranked, now = Date.now } = {}) {
  return {
    candidates: openStore(directory, "candidates-v1.jsonl", now, storedCandidates),
    ...(ranked && { battles: openStore(directory, "battles-v1.jsonl", now, storedBattle) }),
  };
}
