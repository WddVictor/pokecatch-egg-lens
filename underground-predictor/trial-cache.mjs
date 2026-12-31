import { hash } from "node:crypto";
import signatures from "../save-signature.js";

const VERSION = "trials-floor-v2";
const digest = value => hash("sha256", JSON.stringify(value));
const TEAM_FIELDS = ["uid", "id", "level", "xp", "shiny", "sb", "lent", "rank", "taste", "statMult", "hpMult", "mega", "form"].sort();
const stable = value => Array.isArray(value)
  ? value.map(stable)
  : value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]))
    : value;

function teamFingerprint(team) {
  return team.map(mon => {
    const fields = {};
    for (const key of TEAM_FIELDS) {
      const value = mon?.[key];
      if (value !== undefined) fields[key] = stable(value);
    }
    return fields;
  });
}

export function trialContext(request, { hash, game }) {
  const arceus = game?.Game?.isArceus && signatures.arceusRoster(request.save);
  return digest([VERSION, hash, ...(arceus?.some(group => group.length) ? [arceus] : [])]);
}

export function createTrialSimulation(context, entries, simulateBatch, persist) {
  const cache = new Map(entries);
  const stats = { reused: 0, simulated: 0 };
  return {
    stats,
    async simulateBatch(team, theme, start, seeds, tick) {
      if (!seeds.length) return [];
      const batch = digest([context, teamFingerprint(team), theme.key, start]);
      const runs = new Array(seeds.length);
      const missing = [];
      for (const [index, seed] of seeds.entries()) {
        const key = digest([batch, seed]);
        const run = cache.get(key);
        if (run === undefined) missing.push({ index, key });
        else {
          runs[index] = run;
          stats.reused++;
          tick();
        }
      }
      if (missing.length) {
        const fresh = await simulateBatch(team, theme, start, missing.map(({ index }) => seeds[index]), () => {
          stats.simulated++;
          tick();
        });
        persist(missing.map(({ index, key }, position) => {
          const run = fresh[position];
          runs[index] = run;
          cache.set(key, run);
          return [key, run];
        }));
      }
      return runs;
    },
  };
}
