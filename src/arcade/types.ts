/** Stable IDs shared with the later arcade slices. No UI or native imports in this API. */
export const arcadeIds = ["reef-builder", "shell-song", "rail-parade", "crab-crossing", "palm-patrol", "beach-ball", "fruit-bat-flight", "lagoon-run", "canoe-cargo", "fruit-splash", "tall-order"] as const;
export type ArcadeId = typeof arcadeIds[number];
/**
 * The off switch, a build constant: a game listed here is known to the build but plays, lists and counts nowhere.
 * Turning a game on means deleting its id from this list. Fruit Splash is switched off: saves may name it, and its
 * data is kept exactly as an unknown game's is. Tall Order was switched on for the family build.
 */
export const arcadeOffIds = ["fruit-splash"] as const satisfies readonly ArcadeId[];
export type PlayableArcadeId = Exclude<ArcadeId, typeof arcadeOffIds[number]>;
/** Known to this build and switched on. Every action, list, route and badge count reads this. */
export const playableArcade = (id: unknown): id is PlayableArcadeId => arcadeIds.includes(id as ArcadeId) && !(arcadeOffIds as readonly string[]).includes(id as string);
export const playableArcadeIds: readonly PlayableArcadeId[] = arcadeIds.filter(playableArcade);
/**
 * An arcade game this build keeps but doesn't play: a short lowercase name of letters, digits and single hyphens,
 * at most 32 characters, that isn't playable here (unknown, or known and switched off). Saves keep its data
 * exactly, still checked for shape, and nothing shows or counts it.
 */
export const keptArcadeId = (id: unknown): id is string => typeof id === "string" && id.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && !playableArcade(id);
/** At most this many kept games per learner (and per family-wide or unassigned group), counted across their places. */
export const MAX_KEPT_ARCADE = 15;
export type WorldId = "w1" | "w2" | "w3" | "w4" | "w5" | "w6" | "learn";
export type LevelId = `${WorldId}-${number}`;
export type Stars = 1 | 2 | 3;
export type ArcadeLevel = { id: LevelId; world: WorldId; index: number; name: string; goals: readonly [string, string, string] };
export type ArcadeWorld = { id: WorldId; name: string; detail: string; stars: number; palette?: readonly [string, string, string]; learning?: boolean };
/** A game from the shelf list (`arcadeGames`) is playable-typed, so it indexes per-game tables with no missing-row check. */
export type ArcadeGame<I extends ArcadeId = PlayableArcadeId> = { id: I; name: string; tagline: string; color: string; surface: string; subject: "math" | "reading"; twoPlayer: boolean; worlds: readonly ArcadeWorld[]; hero: string };
/** `facts` is the engine's own count of things a dare can ask for (AR-10). It is published with the terminal result, never saved as a frame log. */
export type ArcadeFacts = Partial<Record<"fish" | "replays" | "streak" | "clean" | "aim" | "rally" | "fruit" | "shells" | "powers" | "rows", number>>;
export type ArcadeResult = { cleared: boolean; /** Omitted by legacy adapters; false then means game over. */ outcome?: "cleared" | "game-over" | "stopped"; stars: 0 | Stars; score: number; detail: string; facts?: ArcadeFacts };
/** Engines are deterministic. dt is seconds; a real-time game consumes exactly 1/60 per step. */
export type ArcadeEngine<State, Input, Level extends ArcadeLevel = ArcadeLevel> = {
  create: (level: Level | "endless", seed: number, helper: boolean) => State;
  step?: (state: State, input: Input, dt: number) => State;
  reduce: (state: State, input: Input) => State;
  result: (state: State) => ArcadeResult | null;
  validate: (state: unknown) => state is State;
};
export type ArcadeExpected = { epoch: number; learner: string };
export const worldIds: readonly WorldId[] = ["w1", "w2", "w3", "w4", "w5", "w6", "learn"];
export const validLevelId = (v: unknown): v is LevelId => typeof v === "string" && /^(w[1-6]|learn)-[1-8]$/.test(v);
export const worldOf = (id: LevelId): WorldId => id.split("-")[0] as WorldId;
export const levelNumber = (id: LevelId) => Number(id.split("-")[1]);
/** Small reproducible unsigned RNG; no hidden Math.random calls in game rules. */
export function nextRandom(seed: number): [number, number] {
  "worklet";
  const next = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  return [next, next / 0x100000000];
}
export function starCount(stars: Partial<Record<LevelId, Stars>>): number { return Object.values(stars).reduce<number>((sum, n) => sum + (n ?? 0), 0); }
export const allLevelIds = worldIds.flatMap(world => Array.from({ length: 8 }, (_, i) => `${world}-${i + 1}` as LevelId));

/** W4–W6 curves are safe placeholders; per-game feel workers own their twists/tuning. */
export const worldRank = (world: WorldId) => world === "learn" ? 0 : Number(world.slice(1)) - 1;
export const worldStars: Record<WorldId, number> = { w1: 0, w2: 12, w3: 30, w4: 50, w5: 75, w6: 100, learn: 0 };
