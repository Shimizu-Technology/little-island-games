import { playableArcade, worldRank, type ArcadeGame, type ArcadeId, type ArcadeLevel, type ArcadeWorld } from "./types";
import { arcadeGames } from "./registry";
import { gameProgress, levelOpen, outfitNames, stickerIds, type ArcadeLearner, type ArcadeSave, type OutfitId } from "./progress";
import { KITES } from "./games/lagoon-run/kites";
import { LAUNCHER_DESIGNS } from "./games/palm-patrol/three/launcherLook";
import { FLIGHT_GLIDERS } from "./games/fruit-bat-flight/three/gliders";
import { PADDLE_DESIGNS } from "./games/beach-ball/three/paddleLook";
import { TRAY_DESIGNS } from "./games/tall-order/three/trayLook";
import { BASKET_DESIGNS } from "./games/fruit-splash/three/basketLook";
/**
 * The two "best" numbers count different things, so each says whose it is and which rounds it counts.
 * `bestLabel` is the playing learner's own best score in this game (`GameProgress.best`): every round they
 * finished, levels and free play, Helper on or off. No historical best is reclassified as a level-only or
 * free-play-only score. `freePlayRecord` is the top score on the family free-play board (`ArcadeSave.scores`):
 * free play only, from everyone who has played on this device. Side by side they can differ either way (a child
 * who has only played levels has a best but the board is empty; a brother's free-play score can top a sister's
 * own best), and the words make that plain instead of showing two "best" numbers that seem to disagree.
 */
export const bestLabel = "Your best";
/** Where the learner's own best comes from, for a screen where it sits beside the free-play record. */
export const bestScope = "levels and free play";
export const bestEverywhereLabel = `${bestLabel} in ${bestScope}`;
export const freePlayRecordLabel = "Family free-play record";
/** The board keeps only scores above 0, so 0 means no one has a free-play score yet. */
export const freePlayRecord = (best: number) => `${freePlayRecordLabel}: ${best > 0 ? best : "none yet"}`;
/** A count with its noun, singular for exactly one: "1 star", "0 stars", "3 stickers". */
export const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Back to" names only a playable game; a switched-off one is no game to go back to. */
export const returnLabel = (id: string) => playableArcade(id) ? "Back to" : "Continue";
export const freePlayBest = (save: ArcadeSave | undefined, game: ArcadeId) => Math.max(0, ...(save?.scores ?? []).filter(s => s.game === game).map(s => s.score));
export const stickerSections = (person: ArcadeLearner) => [
  { name: "Collected · latest first", stickers: [...person.stickers].reverse() },
  { name: "Still to find", stickers: stickerIds.filter(id => !person.stickers.includes(id)) },
].filter(section => section.stickers.length);
/**
 * The worlds a game shows: those with at least one level in its own level list, in the game's order. Today's games
 * list every level, so they show all seven worlds; a game that ships World 1 first shows World 1 alone.
 */
export const shownWorlds = (game: Pick<ArcadeGame, "worlds">, levels: readonly Pick<ArcadeLevel, "world">[]): ArcadeGame["worlds"] =>
  game.worlds.filter(world => levels.some(level => level.world === world.id));
/**
 * The level after this one in a game's own level list, or nothing after its last level. A level missing from the
 * list has no next level, never the list's first. For today's games, which list all 56 levels in order, this is the
 * next id in `allLevelIds` (tests/arcade-next-level.test.ts).
 */
export function nextLevelId(levels: readonly Pick<ArcadeLevel, "id">[], id: ArcadeLevel["id"]): ArcadeLevel["id"] | undefined {
  const index = levels.findIndex(level => level.id === id);
  return index >= 0 ? levels[index + 1]?.id : undefined;
}
/** A world's label on the map, numbered by the world's own number (`w3` is World 3), whichever worlds are shown. */
export const worldNumber = (world: ArcadeWorld) => worldRank(world.id) + 1;
export const currentLevel = (person: ArcadeLearner, game: ArcadeId, levels: readonly ArcadeLevel[]) => levels.find(l => levelOpen(gameProgress(person, game), l.id) && !gameProgress(person, game).stars[l.id]);

export function nextStarGoal(goals: readonly [string, string, string], earned: number): string {
  return earned >= 3 ? "All three stars are yours on this level." : `Next star goal · ${goals[Math.max(0, Math.min(2, earned))]}`;
}

/**
 * What a closet says: its heading (also the map's closet button), the line under the heading, each
 * unlock's name, the button on an open unlock and on the chosen one, what a screen reader hears for
 * those two, and whether each unlock is pictured with the child's Islander (`picture: "pair"`) or as the
 * hero by themselves (`picture: "alone"`), either drawn by the game's own companion picture in Art.tsx. The
 * `verb` says how the child takes up an unlock: "carry" is for a thing the Islander holds, such as a basket or a
 * tray, so its closet never says "wear".
 */
export type ClosetWords = {
  title: string;
  verb: "wear" | "fly" | "use" | "ride" | "carry";
  intro: string;
  name: (id: OutfitId) => string;
  choose: string;
  chosen: string;
  chooseLabel: string;
  chosenLabel: string;
  picture?: "pair" | "alone";
};

/**
 * A game's own closet words, one row a game; a game with no row, or whose row gives nothing, keeps the
 * outfit closet below. Lagoon Run's runner is the child's own Islander, so its unlocks are kites instead
 * of outfits for a stock hero. Palm Patrol's unlocks are Coco's launcher and basket designs, which the
 * child's Islander uses (spec decision Q1). Fruit Bat Flight's unlocks are saddles for Tavi, which the child's Islander
 * rides on (#466). Each saddle keeps its outfit's id.
 * A row is handed the game the closet is for, when there is one.
 * Canoe Cargo's closet keeps today's words ("Dress Poko", from the registry's hero)
 * and pictures Poko himself in each outfit in place of the canoe picture and its outfit badge. Rail Parade's closet keeps
 * the words "Dress Rilla" and pictures the child's Islander leading Rilla in each outfit, with her
 * chicks behind. Beach Ball's unlocks
 * are the paddle designs the child's Islander uses, each pictured by itself. Tall Order's are the woven tray designs
 * the child's Islander carries, in the Trays closet: its words say carry, and none names Rio.
 * Fruit Splash's are the woven basket designs the child's Islander carries, in the Baskets closet: its words say carry,
 * and none names Flip. Reef Builder's closet keeps today's words ("Dress Pip", from the registry's hero) and pictures
 * Pip alone in each outfit in place of the shelf picture in an outfit ring (R15).
 */
export const closetWords: Partial<Record<ArcadeId, (game?: { hero: string }) => ClosetWords | undefined>> = {
  "lagoon-run": () => ({
    title: "Kites", verb: "fly", intro: "Kites open with your stars. Your Islander flies one in Kite Glide.", name: id => KITES[id].name,
    choose: "Fly it", chosen: "Flying", chooseLabel: "choose kite", chosenLabel: "flying",
  }),
  "palm-patrol": () => ({
    title: "Launchers", verb: "use", intro: "Launchers open with your stars. Your Islander uses one to toss nets.", name: id => LAUNCHER_DESIGNS[id].name,
    choose: "Use it", chosen: "Using", chooseLabel: "choose launcher", chosenLabel: "using", picture: "pair",
  }),
  "fruit-bat-flight": () => ({
    title: "Saddles", verb: "ride", intro: "Saddles open with your stars. Your Islander rides Tavi on the one you choose.",
    name: id => FLIGHT_GLIDERS[id].saddle, choose: "Ride on it", chosen: "Riding", chooseLabel: "choose saddle", chosenLabel: "riding", picture: "pair",
  }),
  "canoe-cargo": game => ({ ...outfitWords(game ?? arcadeGames.find(g => g.id === "canoe-cargo")!), picture: "alone" }),
  "reef-builder": game => ({ ...outfitWords(game ?? arcadeGames.find(g => g.id === "reef-builder")!), picture: "alone" }),
  "shell-song": game => ({ ...outfitWords(game ?? arcadeGames.find(g => g.id === "shell-song")!), picture: "alone" }),
  "beach-ball": () => ({
    title: "Paddles", verb: "use", intro: "Paddles open with your stars. Your Islander uses the one you choose.", name: id => PADDLE_DESIGNS[id].name,
    choose: "Use it", chosen: "Using", chooseLabel: "choose paddle", chosenLabel: "using", picture: "alone",
  }),
  "rail-parade": game => ({ ...outfitWords(game ?? arcadeGames.find(g => g.id === "rail-parade")!), picture: "pair" }),
  "tall-order": () => ({
    title: "Trays", ...carryButtons, intro: "Trays open with your stars. Your Islander carries the one you choose.",
    name: id => TRAY_DESIGNS[id].name, chooseLabel: "choose tray", picture: "pair",
  }),
  "fruit-splash": () => ({
    title: "Baskets", ...carryButtons, intro: "Baskets open with your stars. Your Islander carries the one you choose.",
    name: id => BASKET_DESIGNS[id].name, chooseLabel: "choose basket", picture: "pair",
  }),
};

/** The buttons a `carry` closet shows, and what a screen reader hears on the chosen one. Tall Order's Trays closet and Fruit Splash's Baskets closet use them. */
export const carryButtons = { verb: "carry", choose: "Carry it", chosen: "Carrying", chosenLabel: "carrying" } as const satisfies Partial<ClosetWords>;

/** The outfit closet's words, for a game with no words of its own: its hero wears the unlocks. */
function outfitWords(game: { hero: string }): ClosetWords {
  return {
    title: `Dress ${game.hero.split(" the ")[0]}`, verb: "wear", intro: "Outfits open with your stars.", name: id => outfitNames[id],
    choose: "Wear it", chosen: "Wearing", chooseLabel: "choose outfit", chosenLabel: "wearing",
  };
}

/** The closet's words for a game: its own row's, or the outfit closet's. */
export function closetCopy(game: { id: string; hero: string }): ClosetWords {
  return closetWords[game.id as ArcadeId]?.(game) ?? outfitWords(game);
}

/** The closet button and heading. */
export function closetTitle(game: { id: string; hero: string }) {
  return closetCopy(game).title;
}
