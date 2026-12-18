/** Stable IDs shared with the later arcade slices. No UI or native imports in this API. */
export const arcadeIds = ["reef-builder", "shell-song", "rail-parade", "crab-crossing", "palm-patrol", "beach-ball", "fruit-bat-flight", "lagoon-run", "canoe-cargo"] as const;
export type ArcadeId = typeof arcadeIds[number];
export type WorldId = "w1" | "w2" | "w3" | "w4" | "w5" | "w6" | "learn";
export type LevelId = `${WorldId}-${number}`;
export type Stars = 1 | 2 | 3;
export type ArcadeLevel = { id: LevelId; world: WorldId; index: number; name: string; goals: readonly [string, string, string] };
export type ArcadeWorld = { id: WorldId; name: string; detail: string; stars: number; palette?: readonly [string, string, string]; learning?: boolean };
/**
 * A game's own closet, when its star unlocks are something other than outfits for its hero: the
 * title, the line under it, each unlock's name (by the outfit id it is saved as, so saves never change),
 * and the words for the chosen one and for choosing, on the button and for a screen reader. The
 * closet shows the game's pair picture for each (Art.tsx).
 */
export type ArcadeCloset = { title: string; intro: string; names: Readonly<Record<import("./progress").OutfitId, string>>; chosen: string; choose: string; chosenButton: string; chooseButton: string };
export type ArcadeGame = { id: ArcadeId; name: string; tagline: string; color: string; surface: string; subject: "math" | "reading"; twoPlayer: boolean; worlds: readonly ArcadeWorld[]; hero: string; closet?: ArcadeCloset };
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
