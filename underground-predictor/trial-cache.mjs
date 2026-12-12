import { createHash } from "node:crypto";

const VERSION = "trials-floor-v2";
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const TEAM_FIELDS = ["uid", "id", "level", "xp", "shiny", "rank", "taste", "statMult", "hpMult", "mega", "form"];
const stable = value => Array.isArray(value)
  ? value.map(stable)
  : value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]))
    : value;

function teamFingerprint(team) {
  return stable(team.map(mon => Object.fromEntries(TEAM_FIELDS
    .filter(key => mon?.[key] !== undefined)
    .map(key => [key, mon[key]]))));
}

export function trialContext(_request, { hash }) {
  return digest([VERSION, hash]);
}

export function createTrialSimulation(context, entries, simulateBatch, persist) {
  const cache = new Map(entries);
  const stats = { reused: 0, simulated: 0 };
  return {
    stats,
    async simulateBatch(team, theme, start, seeds, tick) {
      const batch = digest([context, teamFingerprint(team), theme.key, start]);
      const keys = seeds.map(seed => digest([batch, seed]));
      const runs = keys.map(key => cache.get(key));
      const missing = [];
      for (const [index, run] of runs.entries()) {
        if (run === undefined) missing.push(index);
        else {
          stats.reused++;
          tick();
        }
      }
      if (missing.length) {
        const fresh = await simulateBatch(team, theme, start, missing.map(index => seeds[index]), () => {
          stats.simulated++;
          tick();
        });
        persist(missing.map((index, position) => {
          const run = fresh[position];
          runs[index] = run;
          cache.set(keys[index], run);
          return [keys[index], run];
        }));
      }
      return runs;
    },
  };
}
