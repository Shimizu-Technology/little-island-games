import type { EasingNote } from "./boundaries";
import { SONG_3D } from "./games/shell-song/play/choose";
import type { WorldId } from "./types";
/**
 * Reviewed reasons for every easing in the generated boundary table (AR-00).
 * A rest beat eases one parameter while the world teaches something new. Every other
 * easing names the ledger row that owns its fix; that row deletes the note when it lands,
 * and a note with no matching easing fails the build.
 *
 * `upTo` is the largest easing reviewed for the note, as a percentage of the earlier level's
 * value, across the parameter's start and peak columns. A larger drop fails the build until
 * someone reviews it and writes a fresh reason.
 */
const beat = (game: EasingNote["game"], level: EasingNote["level"], metric: string, upTo: number, teaches: string, reason: string, beside?: string): EasingNote => ({ game, level, metric, upTo, restBeat: { teaches, reason, ...(beside ? { with: beside } : {}) } });
const owned = (game: EasingNote["game"], level: EasingNote["level"], metric: string, upTo: number, owner: string, reason: string): EasingNote => ({ game, level, metric, upTo, owner, reason });
type Boundary = "w2-1" | "w3-1" | "w4-1" | "w5-1" | "w6-1";
/** One reason at several world entries, each with its own reviewed bound. */
const each = (bounds: Partial<Record<Boundary, number>>, note: (level: Boundary, upTo: number) => EasingNote) => (Object.entries(bounds) as [Boundary, number][]).map(([level, upTo]) => note(level, upTo));

/** Whether both sides of a Shell Song world entry play this version (`SONG_3D`). */
const songEntry = (before: WorldId, after: WorldId, version: "2D" | "3D") => [before, after].every(w => SONG_3D.has(w) === (version === "3D"));

const runTarget = "World entry target drops by 2 while speed and chunk demands rise. Target continuity is AR-08's change, re-certified with the Lagoon witnesses.";

/**
 * Fruit Bat Flight's reasons (spec-fruit-bat: the difficulty table and AR-07 rows), rewritten from the 2D game's
 * five AR-07 notes, which went with it (p1.13). They guard flight/difficulty.ts's table. A new world's first level has
 * two trees fewer while it teaches its idea; its openings, spacing and height changes never ease, and the table fails
 * if they do. Number Canopy's answers to find never fall, so it needs none.
 */
const flightTrees = "A new world's first level has two trees fewer while it teaches its idea. Its openings, the time between trees and its height changes don't ease.";
export const flightWorldBeats: readonly EasingNote[] = [
  beat("fruit-bat-flight", "w2-1", "trees", 10, "openings that take turns, one high and one low", flightTrees),
  beat("fruit-bat-flight", "w3-1", "trees", 7.7, "openings that drift up and down", flightTrees),
  beat("fruit-bat-flight", "w4-1", "trees", 6.3, "gusts that push up or down", flightTrees),
  beat("fruit-bat-flight", "w5-1", "trees", 5.3, "openings that breathe wider and narrower", flightTrees),
  beat("fruit-bat-flight", "w6-1", "trees", 4.6, "a tailwind pulse", flightTrees),
];

export const restBeats: readonly EasingNote[] = [
  // Shell Song (AR-02): each world adds a shell or a new kind of song, so its first song is shorter. Song counts and
  // pace never fall at a world entry, except at W5-1 in the 3D game, where songs become a tune played twice and the
  // first levels have three songs, not four. Each world entry keeps the notes of the version both its sides play
  // (`SONG_3D`, shell-song/play/choose.ts): today's 2D notes where both play 2D, the 3D notes where both play 3D.
  ...(songEntry("w1", "w2", "2D") ? [beat("shell-song", "w2-1", "units", 14.3, "a fourth shell", "The new voice is easier to learn on a phrase one unit shorter.")] : []),
  ...(songEntry("w2", "w3", "2D") ? [beat("shell-song", "w3-1", "units", 12.5, "a fifth shell", "The new voice is easier to learn on a phrase one unit shorter.")] : []),
  ...(songEntry("w3", "w4", "2D") ? [beat("shell-song", "w4-1", "units", 22.3, "new phrases", "Each round is a new phrase instead of a growing song, so the longest starts two units shorter.")] : []),
  ...(songEntry("w4", "w5", "2D") ? [beat("shell-song", "w5-1", "units", 11.2, "paired echoes", "Each unit is now a pair of taps, so the longest phrase starts one unit shorter.")] : []),
  ...(songEntry("w4", "w5", "3D") ? [
    beat("shell-song", "w5-1", "units", 20.0, "songs that repeat", "Each song is a tune played twice, so the tune starts shorter: 4 units after World 4's 5."),
    beat("shell-song", "w5-1", "phrases", 25.0, "songs that repeat", "Three songs while the repeat is new.", "units"),
  ] : []),
  // Rail Parade (p1.04, p1.12): the parade's step time never slows at a world entry. Clever Chicks counts
  // five numbers at level 4 and spells three letters from level 5, so its rest beat stays.
  beat("rail-parade", "learn-5", "food", 40, "spelling words", "Learn levels 5–8 switch from counting to spelling three-sound words, so there are three stops instead of five."),
  // Crab Crossing (p1.05): distance and rest share never ease, and neither does each world's longest
  // hazard run. Rainy Coast's (World 5) average road speed is lower than World 4's (2.26 vs 2.58 sq/s)
  // because its idea is a wide mix of road speeds (roadSpeed [0.7, 2.1]); its fastest lane is still faster.
  // The table shows the fastest lane among a level's eight served seeds, so three levels dip a little
  // while the speed scale and the recipe's top speed still rise at every level.
  ...([["w2-5", 6.4], ["w4-1", 0.4], ["w6-2", 0.6]] as const).map(([level, upTo]) => owned("crab-crossing", level, "speed", upTo, "AR-04", "The fastest lane of eight served seeds happens to be slower than the level before's. The level's speed scale still rises.")),
  // Palm Patrol (PP1.07): sway, dive interval, dive speed and most divers at once never ease. Worlds 3 and 4 end
  // on a Crown in a wave of its own, and the next world opens on three plain formations, so the work drops (A3a
  // review P2-1). The lead reviewed these and kept the waves as they are.
  beat("palm-patrol", "w4-1", "workload", 13.2, "aimed dives", "The level after a crown has no crown wave: 27 beetles and 33 nets after W3-8's 28 and 38, while dives start aiming at the Islander."),
  beat("palm-patrol", "w5-1", "workload", 13.2, "shield gaps", "The level after a crown has no crown wave: 27 beetles and 33 nets after W4-8's 28 and 38, while a missing leaf shield opens a lane to defend."),
  // Fruit Bat Flight (its 3D table, above) and Lagoon Run.
  ...flightWorldBeats,
  ...each({ "w2-1": 9.6, "w3-1": 7.7, "w4-1": 6.5, "w5-1": 5.6, "w6-1": 4.9 }, (level, upTo) => owned("lagoon-run", level, "markers", upTo, "AR-08", runTarget)),
  // Canoe Cargo (CC1.07, CC1.13): canoe targets and Number Voyage's sums never fall, so the world-entry
  // target notes and the learn-5 sum note are retired. The tide rests one load at three world entries
  // while a harder tide pattern and another opening row arrive.
  beat("canoe-cargo", "w4-1", "tide", 11.2, "narrow tide gaps", "The tide row arrives one load later (9 to 10) while the narrow 2-column tide and a third opening row arrive."),
  beat("canoe-cargo", "w5-1", "tide", 12.5, "shifting tides", "The tide row arrives one load later (8 to 9) while the tide gap starts shifting and a fourth opening row arrives."),
  beat("canoe-cargo", "w6-1", "tide", 14.3, "the crowded hold", "The tide row arrives one load later (7 to 8) while the hold gets crowded and a fifth opening row arrives."),
];
