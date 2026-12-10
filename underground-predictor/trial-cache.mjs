import { createHash } from "node:crypto";

const VERSION = "trials-v1";
const AUDITED_BUNDLE = "4a1547283bb3a58ef66b3deec431658b12ce1e7b1dd2898da535ad437b848f29";
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function trialContext(request, { hash, game }) {
  const { save, asOf, timeZone } = request;
  if (hash !== AUDITED_BUNDLE) return digest([VERSION, hash, timeZone, asOf, save]);

  const shared = { ...save };
  for (const field of ["mons", "under", "eventTeams", "candy", "updatedAt"]) delete shared[field];
  const clock = [game.Underground.dayKey(asOf), game.DAYTIME.phase().key, game.DAYTIME.season().key, game.WEATHER.slot()];
  const plateTypes = Object.keys(game.CONFIG.UNDERGROUND.LOOT.PLATES);
  const owned = plateTypes.filter(type => game.Game.owns(game.FORMS.plateForm(type)));
  const reserved = [...new Set(save.under.slots.flatMap(slot => (slot.res?.loot || []).flat())
    .filter(drop => drop.k === "plate").map(drop => drop.type))].sort();
  return digest([VERSION, hash, timeZone, clock, shared, save.under.plates, owned, reserved]);
}

export function createTrialSimulation(context, entries, simulateBatch, persist) {
  const cache = new Map(entries);
  const stats = { reused: 0, simulated: 0 };
  return {
    stats,
    async simulateBatch(team, theme, start, seeds, tick) {
      const batch = digest([context, team, theme.key, start]);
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
