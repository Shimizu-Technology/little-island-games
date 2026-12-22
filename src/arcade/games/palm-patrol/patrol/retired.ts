/**
 * The old 2D Palm Patrol's numbers, written out as its engine computed them when PP1.17 deleted it. Nothing plays
 * from this file. The spec measures the 3D grove against the old game ("Beetles fly slower than today in every world
 * and Endless wave"; levels keep their names, waves, beetles, armor and nets; the printed time limit is retired), so
 * the proofs (`prove.ts`) and their tests read these numbers instead of the deleted engine.
 *
 * Per arcade level: its name; the old march speed (u/s) and dive speed (u/s); its waves; the old printed time limit
 * (`par`, seconds); and the workload: beetles to net (crowns included), the extra nets armor needs, and every net
 * the level needs (armor and crowns included).
 */
export type RetiredLevel = {
  readonly name: string;
  readonly speed: number;
  readonly diveSpeed: number;
  readonly waves: number;
  readonly par: number;
  readonly beetles: number;
  readonly armorHits: number;
  readonly nets: number;
};

export const RETIRED_LEVELS: Readonly<Record<string, RetiredLevel>> = {
  "w1-1": { name: "Marching visitors", speed: 40, diveSpeed: 117, waves: 1, par: 8, beetles: 5, armorHits: 0, nets: 5 },
  "w1-2": { name: "Husk toss", speed: 41.1, diveSpeed: 119, waves: 1, par: 8, beetles: 5, armorHits: 0, nets: 5 },
  "w1-3": { name: "Leafy shelter", speed: 42.2, diveSpeed: 121, waves: 1, par: 8, beetles: 5, armorHits: 0, nets: 5 },
  "w1-4": { name: "Quick nets", speed: 43.3, diveSpeed: 123, waves: 1, par: 12, beetles: 8, armorHits: 0, nets: 8 },
  "w1-5": { name: "Grove keepers", speed: 44.4, diveSpeed: 125, waves: 1, par: 14, beetles: 10, armorHits: 0, nets: 10 },
  "w1-6": { name: "Swoop & scoop", speed: 45.5, diveSpeed: 127, waves: 1, par: 18, beetles: 12, armorHits: 0, nets: 12 },
  "w1-7": { name: "Palm party", speed: 46.6, diveSpeed: 129, waves: 1, par: 20, beetles: 14, armorHits: 0, nets: 14 },
  "w1-8": { name: "The crowned visitor", speed: 47.7, diveSpeed: 131, waves: 2, par: 31, beetles: 15, armorHits: 0, nets: 19 },
  "w2-1": { name: "Marching visitors", speed: 46, diveSpeed: 137, waves: 2, par: 31, beetles: 20, armorHits: 0, nets: 20 },
  "w2-2": { name: "Husk toss", speed: 47.1, diveSpeed: 139, waves: 2, par: 31, beetles: 20, armorHits: 0, nets: 20 },
  "w2-3": { name: "Leafy shelter", speed: 48.2, diveSpeed: 141, waves: 2, par: 32, beetles: 20, armorHits: 0, nets: 20 },
  "w2-4": { name: "Quick nets", speed: 49.3, diveSpeed: 143, waves: 2, par: 31, beetles: 20, armorHits: 0, nets: 20 },
  "w2-5": { name: "Grove keepers", speed: 50.4, diveSpeed: 145, waves: 2, par: 34, beetles: 20, armorHits: 0, nets: 20 },
  "w2-6": { name: "Swoop & scoop", speed: 51.5, diveSpeed: 147, waves: 2, par: 34, beetles: 20, armorHits: 0, nets: 20 },
  "w2-7": { name: "Palm party", speed: 52.6, diveSpeed: 149, waves: 2, par: 32, beetles: 20, armorHits: 0, nets: 20 },
  "w2-8": { name: "The crowned visitor", speed: 53.7, diveSpeed: 151, waves: 3, par: 45, beetles: 21, armorHits: 0, nets: 25 },
  "w3-1": { name: "Marching visitors", speed: 52, diveSpeed: 157, waves: 3, par: 53, beetles: 27, armorHits: 6, nets: 33 },
  "w3-2": { name: "Husk toss", speed: 53.1, diveSpeed: 159, waves: 3, par: 53, beetles: 27, armorHits: 6, nets: 33 },
  "w3-3": { name: "Leafy shelter", speed: 54.2, diveSpeed: 161, waves: 3, par: 54, beetles: 27, armorHits: 6, nets: 33 },
  "w3-4": { name: "Quick nets", speed: 55.3, diveSpeed: 163, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w3-5": { name: "Grove keepers", speed: 56.4, diveSpeed: 165, waves: 3, par: 54, beetles: 27, armorHits: 6, nets: 33 },
  "w3-6": { name: "Swoop & scoop", speed: 57.5, diveSpeed: 167, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w3-7": { name: "Palm party", speed: 58.6, diveSpeed: 169, waves: 3, par: 54, beetles: 27, armorHits: 6, nets: 33 },
  "w3-8": { name: "The crowned visitor", speed: 59.7, diveSpeed: 171, waves: 4, par: 68, beetles: 28, armorHits: 6, nets: 38 },
  "w4-1": { name: "Marching visitors", speed: 58, diveSpeed: 177, waves: 3, par: 60, beetles: 27, armorHits: 6, nets: 33 },
  "w4-2": { name: "Husk toss", speed: 59.1, diveSpeed: 179, waves: 3, par: 54, beetles: 27, armorHits: 6, nets: 33 },
  "w4-3": { name: "Leafy shelter", speed: 60.2, diveSpeed: 181, waves: 3, par: 54, beetles: 27, armorHits: 6, nets: 33 },
  "w4-4": { name: "Quick nets", speed: 61.3, diveSpeed: 183, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w4-5": { name: "Grove keepers", speed: 62.4, diveSpeed: 185, waves: 3, par: 58, beetles: 27, armorHits: 6, nets: 33 },
  "w4-6": { name: "Swoop & scoop", speed: 63.5, diveSpeed: 187, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w4-7": { name: "Palm party", speed: 64.6, diveSpeed: 189, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w4-8": { name: "The crowned visitor", speed: 65.7, diveSpeed: 191, waves: 4, par: 67, beetles: 28, armorHits: 6, nets: 38 },
  "w5-1": { name: "Marching visitors", speed: 64, diveSpeed: 197, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w5-2": { name: "Husk toss", speed: 65.1, diveSpeed: 199, waves: 3, par: 53, beetles: 27, armorHits: 6, nets: 33 },
  "w5-3": { name: "Leafy shelter", speed: 66.2, diveSpeed: 201, waves: 3, par: 53, beetles: 27, armorHits: 6, nets: 33 },
  "w5-4": { name: "Quick nets", speed: 67.3, diveSpeed: 203, waves: 3, par: 56, beetles: 27, armorHits: 6, nets: 33 },
  "w5-5": { name: "Grove keepers", speed: 68.4, diveSpeed: 205, waves: 3, par: 57, beetles: 27, armorHits: 6, nets: 33 },
  "w5-6": { name: "Swoop & scoop", speed: 69.5, diveSpeed: 207, waves: 3, par: 57, beetles: 27, armorHits: 6, nets: 33 },
  "w5-7": { name: "Palm party", speed: 70.6, diveSpeed: 209, waves: 3, par: 55, beetles: 27, armorHits: 6, nets: 33 },
  "w5-8": { name: "The crowned visitor", speed: 71.7, diveSpeed: 211, waves: 4, par: 71, beetles: 28, armorHits: 6, nets: 38 },
  "w6-1": { name: "Marching visitors", speed: 70, diveSpeed: 217, waves: 4, par: 77, beetles: 36, armorHits: 8, nets: 44 },
  "w6-2": { name: "Husk toss", speed: 71.1, diveSpeed: 219, waves: 4, par: 77, beetles: 36, armorHits: 8, nets: 44 },
  "w6-3": { name: "Leafy shelter", speed: 72.2, diveSpeed: 221, waves: 4, par: 76, beetles: 36, armorHits: 8, nets: 44 },
  "w6-4": { name: "Quick nets", speed: 73.3, diveSpeed: 223, waves: 4, par: 81, beetles: 36, armorHits: 8, nets: 44 },
  "w6-5": { name: "Grove keepers", speed: 74.4, diveSpeed: 225, waves: 4, par: 81, beetles: 36, armorHits: 8, nets: 44 },
  "w6-6": { name: "Swoop & scoop", speed: 75.5, diveSpeed: 227, waves: 4, par: 76, beetles: 36, armorHits: 8, nets: 44 },
  "w6-7": { name: "Palm party", speed: 76.6, diveSpeed: 229, waves: 4, par: 78, beetles: 36, armorHits: 8, nets: 44 },
  "w6-8": { name: "The crowned visitor", speed: 77.7, diveSpeed: 231, waves: 4, par: 81, beetles: 36, armorHits: 8, nets: 48 },
};

/** The old game's level, by id: W1-1 to W6-8. */
export function retiredLevel(id: string): RetiredLevel {
  const level = RETIRED_LEVELS[id];
  if (!level) throw new Error(`the old game had no arcade level ${id}`);
  return level;
}

/** The old Endless's march and dive speeds, three waves at a time (Waves 1-3, 4-6, ... 16 and on). */
const RETIRED_ENDLESS: readonly { readonly speed: number; readonly diveSpeed: number }[] = [{ speed: 47.7, diveSpeed: 131 }, { speed: 53.7, diveSpeed: 151 }, { speed: 59.7, diveSpeed: 171 }, { speed: 65.7, diveSpeed: 191 }, { speed: 71.7, diveSpeed: 211 }, { speed: 77.7, diveSpeed: 231 }];

/** The old Endless's march and dive speeds on this wave. */
export const retiredEndless = (wave: number) => RETIRED_ENDLESS[Math.min(5, Math.floor((wave - 1) / 3))];
