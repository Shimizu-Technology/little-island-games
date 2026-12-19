import React from "react";
import { View } from "react-native";
import type { PracticeSettings } from "../practice/types";
import type { ArcadeSceneProps } from "./PlayScene";
import type { ArcadeTeachProps } from "./PlayTeaching";
import type { ArcadeFamily } from "./FamilySetup";
import { Scenery } from "./games/scrolling/Art";
import { Rehearsal } from "./games/scrolling/Teaching";
import { ScrollBoard, type LagoonInsets } from "./games/scrolling/Board";
import { flightLevel, flightLevels, runLevel, runLevels } from "./games/scrolling/content";
import { createRail, railLevel, railLevels, railScoredSeed } from "./games/rail-parade/engine";
import { RailBoard } from "./games/rail-parade/View";
import { allCrossingLevels, crossingLevel } from "./games/crab-crossing/crossing/levels";
import { RAIL_3D, rail3DLevel, playsRail3D } from "./games/rail-parade/play/choose";
import { ParadeBoard } from "./games/rail-parade/play/Board";
import { LazyRailPauseExtra } from "./games/rail-parade/play/lazy";
import { resetRailTally } from "./games/rail-parade/play/meter";
import { LEARN_HELPER, LEARN_TEACHING, learnGoal, PARADE_HELPER, paradeGoal, paradeTeaching } from "./games/rail-parade/play/words";
import { LazyParadeLesson } from "./games/rail-parade/play/lazy";
import { paradeBest } from "./games/rail-parade/play/cheers";
import { lockRailUpright } from "./games/rail-parade/play/upright";
import { CrossingBoard } from "./games/crab-crossing/play/Board";
import { canopy3DLevel, flight3DLevel, flightWholeGame, playsFlight3D } from "./games/fruit-bat-flight/play/choose";
import { flightEndlessBest } from "./games/fruit-bat-flight/play/cheers";
import { CanopyBoard3D, FlightBoard3D, FlightPauseMeter, resetFlightTally } from "./games/fruit-bat-flight/play/entry";
import { flightClearedTitle, flightGoal, flightHelperDetail } from "./games/fruit-bat-flight/play/words";
import { flightSpeech, flightTeaching, teachesFlight3D } from "./games/fruit-bat-flight/play/lessonWords";
import { LazyFlightLesson } from "./games/fruit-bat-flight/play/lessonEntry";
import { endlessMarkRow } from "./games/crab-crossing/play/mark";
import { CrossingPauseExtra } from "./games/crab-crossing/play/PauseExtra";
import { CrossingLesson } from "./games/crab-crossing/play/ShowMe";
import { resetCrossingTally } from "./games/crab-crossing/play/meter";
import { GridBackdrop } from "./games/grid/Art";
import { GridTeaching } from "./games/grid/Teaching";
import { createPalm, palmLevel, palmLevels } from "./games/palm-patrol/engine";
import { palmHeaderMode } from "./games/palm-patrol/play/header";
import { withPalm3D } from "./games/palm-patrol/play/entry";
import { beachLevel, beachLevels, createBeach } from "./games/beach-ball/engine";
import { BEACH_3D, playsBeach3D } from "./games/beach-ball/play/choose";
import { beachFreePlayHelper, beachGoal, beachHelper, beachSpeech, beachTeaching, beachWorldNote } from "./games/beach-ball/play/cardWords";
import { beach3DBoard, beach3DLesson, BeachPauseExtra, resetBeachTally } from "./games/beach-ball/play/entry";
import { Scene as ActionScene } from "./action/Art";
import { Demo, actionInstruction } from "./action/Teaching";
import { BeachBoard, PalmBoard } from "./action/Playfield";
import { wordEntry } from "../learn/kit/reading";
import type { ArcadeId, ArcadeLevel, ArcadeResult, LevelId } from "./types";
import type { ArcadeSave, OutfitId } from "./progress";
import { createReef, reefLevel, reefLevels, type ReefState } from "./games/reef-builder/engine";
import { ReefBoard } from "./games/reef-builder/View";
import { createSong, songLevel, songLevels } from "./games/shell-song/engine";
import { SongBoard } from "./games/shell-song/View";
import { createCargo, cargoLevel, cargoLevels } from "./games/canoe-cargo/engine";
import { CargoScene } from "./games/canoe-cargo/Art";
import { CargoBoard } from "./games/canoe-cargo/View";
import { withCargo3D } from "./games/canoe-cargo/play/entry";

/** A round's result as its board fixed it when play ended: what `onResult` will report, and the save the screen makes. */
export type ArcadeFixedResult = { result: ArcadeResult; helped: boolean; winner?: 0 | 1 | null };
/** Everything the shared game screen needs to start and frame one round of a game. */
export type ArcadeBoardProps = {
  atmosphere?: import("../home/atmosphere").Atmosphere;
  level: ArcadeLevel | "endless";
  seed: number;
  savedReef?: ReefState;
  onSaveReef?: (state: ReefState) => void;
  helper: boolean;
  active: boolean;
  outfit: OutfitId;
  onResult: (result: ArcadeResult, helped?: boolean, winner?: 0 | 1 | null) => void;
  /**
   * The engine says the round is over (won, cleared, out of hearts or finished). The board may still hold
   * its result for a short beat before `onResult`; the round's result, `helped` included, is fixed from here.
   * A board that passes that fixed result has it saved exactly once, even when the child leaves for the map or
   * the app goes to the background during the beat. A board that passes nothing is saved by `onResult` alone.
   */
  onEnd?: (fixed?: ArcadeFixedResult) => void;
  onTone: (tone: string, haptic?: boolean) => void;
  onSay: (key: string, automatic?: boolean) => boolean;
  debug: boolean;
  /** Measured space below the shared top bar, excluding native safe areas. */
  width: number;
  height: number;
  /**
   * Where the board's own framing starts below the top of the arena, set by the game's header mode
   * (`arcadeOverlayTop` in ArcadeScreen): the measured header height for "overlay", the top inset plus 48 pt
   * for "controls", and 0 for "side", "hidden" or no mode.
   */
  overlayTop?: number;
  overlayInsets?: LagoonInsets;
  family: ArcadeFamily;
  /** The family free-play board; a game may mark the chosen name's best. */
  scores: ArcadeSave["scores"];
  /**
   * Opens the Pause sheet, the same action as the header's Pause button. It does nothing outside a round, once
   * the round's result is credited, or while another sheet is open. A board whose header mode is "hidden" must
   * draw its own Pause button with a screen reader label and call this. With no header, the shared screen has
   * nothing to send VoiceOver or TalkBack to when a sheet closes, so that board moves the reader's focus itself
   * when play resumes (`active` turns true again), for example to its own Pause button.
   */
  onPause?: () => void;
  /** Crab Crossing's on-screen arrows (the app setting the Pause sheet switches); shown unless set off. */
  arrows?: boolean;
};
/**
 * How the shared header shows over a round. "overlay" is the see-through header over the board, with the
 * title, at its measured height. "controls" shows only Back and Pause in a bar exactly 48 pt below the top
 * safe area, and lets taps through its middle to the board. "side" moves the header into the side margins.
 * "hidden" shows no header, so the board must offer its own Pause (`onPause`) and move the screen reader's focus
 * itself when a sheet closes. When a sheet closes, the shared screen sends the reader to the header's title, or in
 * "controls" to its Pause button.
 */
export type ArcadeHeaderMode = "overlay" | "controls" | "side" | "hidden";
export type ArcadePlay = {
  levels: readonly ArcadeLevel[];
  level: (id: LevelId) => ArcadeLevel;
  /**
   * Speech key for the teaching sheet, "Hear how to play" and the level-start button. The screen also
   * passes the current level, or undefined when there is none, so a game may give a world its own intro;
   * an entry that takes only the first two arguments gives the same key everywhere.
   */
  speech: (learning: boolean, together?: boolean, level?: ArcadeLevel | "endless") => string;
  /** Optional different key spoken when a round starts (e.g. the level goal). */
  startSpeech?: (learning: boolean) => string;
  /** The finish card's title; a function gives each level its own, as a game switching worlds over may need. */
  clearedTitle: string | ((level: ArcadeLevel | "endless") => string);
  Scene?: React.ComponentType<ArcadeSceneProps>;
  Teach?: React.ComponentType<ArcadeTeachProps>;
  /**
   * Whether the "Show me" sheet shows this level's lesson as `Teach` inside the shared `PlayTeaching` frame. A game
   * answers false for a level that keeps the screen's built-in lesson, which draws its own heading, words and buttons,
   * so the frame is never drawn twice. When this is absent, every level of a game with `Teach` uses `PlayTeaching`.
   * When it is set, the screen asks it only about a level the child chose, with Free Play as "endless". With no
   * level, as on the level map or while the sheet fades out after the child goes back to it, the screen shows the
   * built-in lesson and does not ask.
   */
  ownLesson?: (level: ArcadeLevel | "endless") => boolean;
  /**
   * The words under the lesson. The screen also passes the current level, so a game may explain one world
   * differently from another; an entry that takes only the first two arguments gives the same words everywhere.
   */
  teachingDetail?: (learning: boolean, together: boolean, level?: ArcadeLevel | "endless") => string;
  goal?: (level: ArcadeLevel | "endless", together: boolean) => string;
  fullBleed?: boolean;
  /**
   * True for a level whose round draws out past the safe areas to the screen's edges, behind the header, as
   * Lagoon Run's route does. While it plays, the shared screen gives up the safe-area space the arcade route keeps,
   * keeps the header's Back and Pause inside it, and passes the insets to the board (`overlayInsets`) so the board
   * keeps its own HUD inside them. Leaving it out, or returning false, keeps the round inside the safe areas.
   */
  edgeToEdge?: (level: ArcadeLevel | "endless") => boolean;
  familyMatch?: boolean;
  worldNote?: (world: ArcadeLevel["world"]) => string | undefined;
  /**
   * True when this world's pictures (level card, map, pause and result) show the child's Islander
   * with the game's hero beside them, because the Islander plays it (Crab Crossing's 3D worlds).
   */
  heroWithIslander?: (world: ArcadeLevel["world"] | "endless") => boolean;
  /**
   * True when the child's Islander plays this world with no hero beside them (Crab Crossing's
   * counting levels): the level card, map and pause show the Islander alone, and the result adds
   * no picture beside the Islander already there.
   */
  islanderAlone?: (world: ArcadeLevel["world"] | "endless") => boolean;
  /**
   * What Helper does in this game, shown on the level-start card and in pause. The screen also passes the
   * current level, so a game may describe Helper differently from one world to another. Free Play keeps the
   * screen's own Helper line whatever this returns, unless the game sets `helperDetailInFreePlay`.
   */
  helperDetail?: string | ((learning: boolean, level?: ArcadeLevel | "endless") => string);
  /**
   * Set when this game gives its own Helper line for Free Play. Free Play asks `helperDetail(learning, "endless")`
   * only when this is set and `helperDetail` is a function; otherwise the screen shows its own Free Play line.
   */
  helperDetailInFreePlay?: true;
  /** Skill credited when a learning-world level is cleared. */
  learningSkill: (level: ArcadeLevel) => { skill: string; config: PracticeSettings } | null;
  Board: (props: ArcadeBoardProps) => React.ReactElement;
  /** Shown on the Pause sheet under Resume. */
  PauseExtra?: React.ComponentType<{ level: ArcadeLevel | "endless" }>;
  /** The player is back on the level map (or left the game). */
  onMap?: () => void;
  /**
   * The header this game shows while a round plays. Leaving it out, or returning undefined, keeps the
   * header above the board. The view is the window's size and the number of players in the round.
   */
  headerMode?: (level: ArcadeLevel | "endless", view: { width: number; height: number; players: 1 | 2 }) => ArcadeHeaderMode | undefined;
  /**
   * True when Player 2 in this level's family match can be a saved learner. Family Setup then shows the saved-learner
   * chips and takes a 24-character Player 2 name, and the round's `family.partner` carries Player 2's resolved learner
   * ID and look (`src/arcade/familyLearners.ts`). Leaving it out, or returning false, keeps today's Family Setup and
   * family exactly as before.
   */
  familyLearners?: (level: ArcadeLevel | "endless") => boolean;
  /**
   * Holds a phone upright while this game's screen is open. The shared screen calls it once when the screen opens
   * (the map, the cards, the sheets and every round) and calls the function it returns once when the screen closes,
   * however the player leaves. That function gives back the app's default rotation, never a lock of its own. The game
   * decides whether to lock (phones only, never iPad or the web) and ignores a refused lock or unlock, so a device
   * that cannot lock keeps rotating and shows nothing. Leaving it out, or returning nothing, leaves rotation as the
   * app has it, and the screen loads and calls no orientation code for that game.
   */
  lockUpright?: () => (() => void) | undefined;
};

const practice = (subject: "math" | "reading", limit: 10 | 20 = 10): PracticeSettings => ({ enabled: true, subject, limit, operation: "mixed" });
/** Preserve the grid screens' safe-area sizing without letting a scroll view swallow swipes. */
function gridSize(p: ArcadeBoardProps) {
  const wide = p.width > p.height;
  return { wide, size: Math.max(160, Math.min(p.width - (wide ? 275 : 20), p.height - (wide ? 53 : 208), 830)) };
}
const stormNote = (world: ArcadeLevel["world"]) => world === "w3" ? "Storm trails from level 5" : undefined;
/**
 * One entry per playable game. Adding a game means adding an entry here; the shared
 * screen (ArcadeScreen) never branches on game ids.
 */
export const arcadePlays: Record<ArcadeId, ArcadePlay> = {
  "reef-builder": {
    fullBleed: true,
    helperDetail: "Show a fit points to a place that works. Same stars.",
    levels: reefLevels,
    level: reefLevel,
    speech: learning => (learning ? "arcade-reef-ten" : "arcade-reef-intro"),
    goal: level => level !== "endless" && level.world === "learn" ? "Make ten. Let the fish swim free." : "Fill a line. Let the fish swim free.",
    clearedTitle: "A happier little reef",
    learningSkill: () => ({ skill: "num.make-ten", config: practice("math") }),
    Board: p => <ReefBoard width={p.width} height={p.height} initial={p.savedReef ?? createReef(p.level === "endless" ? p.level : reefLevel(p.level.id), p.seed, p.helper)} onSave={p.onSaveReef} active={p.active} helper={p.helper} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} />,
  },
  "shell-song": {
    fullBleed: true,
    levels: songLevels,
    level: songLevel,
    speech: learning => (learning ? "arcade-song-word" : "arcade-song-intro"),
    goal: level => level !== "endless" && level.world === "learn" ? "Hear the sounds. Find their picture." : "Watch the shells. Echo their song.",
    clearedTitle: "A song worth sharing",
    learningSkill: level => ({ skill: wordEntry(songLevel(level.id).word!)!.skill, config: practice("reading") }),
    Board: p => <SongBoard width={p.width} height={p.height} initial={createSong(p.level === "endless" ? p.level : songLevel(p.level.id), p.seed, p.helper)} active={p.active} helper={p.helper} outfit={p.outfit} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} onSay={p.onSay} debug={p.debug} />,
  },
  "canoe-cargo": withCargo3D({
    fullBleed: true,
    helperDetail: "Slower falling and fewer tide rows. Same stars.",
    Scene: p => <CargoScene world={p.world}/>,
    levels: cargoLevels,
    level: cargoLevel,
    speech: learning => (learning ? "arcade-cargo-sum" : "arcade-cargo-intro"),
    startSpeech: learning => (learning ? "arcade-cargo-sum-goal" : "arcade-cargo-goal"),
    goal: level => level !== "endless" && level.world === "learn" ? "Pack a row that makes the sum." : "Pack full rows. Send the cargo sailing.",
    clearedTitle: "Cargo away, captain!",
    learningSkill: level => {
      const sum = cargoLevel(level.id).targetSum ?? 10;
      return { skill: `num.add-within-${sum <= 10 ? 10 : sum <= 20 ? 20 : 100}`, config: practice("math") };
    },
    Board: p => <CargoBoard width={p.width} height={p.height} initial={createCargo(p.level === "endless" ? p.level : cargoLevel(p.level.id), p.seed, p.helper)} active={p.active} helper={p.helper} outfit={p.outfit} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} debug={p.debug} />,
  }),
  "fruit-bat-flight": {
    // A world switched on in play/choose.ts plays the 3D flight with its own cards, goals and words; every other keeps today's.
    levels: flightLevels.map(l => flight3DLevel(l) ?? canopy3DLevel(l) ?? l), level: id => { const l = flightLevel(id); return flight3DLevel(l) ?? canopy3DLevel(l) ?? l; },
    // The intro, "Show me" and its words follow the level: a switched-on level has the new ones; every other, and no level, keeps today's.
    speech: (learning, _together, level) => flightSpeech(learning, level),
    clearedTitle: flightClearedTitle, fullBleed: true, helperDetail: flightHelperDetail, helperDetailInFreePlay: true,
    worldNote: world => playsFlight3D({ id: `${world}-1`, world }) ? undefined : stormNote(world),
    // Where the new game plays, the pictures show the child's Islander on their glider with Tavi; the result, Tavi and the
    // glider beside the Islander already there. Once every mode plays it (step 2), every picture does, so Tavi wears no hat anywhere.
    heroWithIslander: world => flightWholeGame() || playsFlight3D(world === "endless" ? world : { id: `${world}-1`, world }),
    // The 3D flight draws behind the header to the screen's edges: in portrait under the see-through header, and in
    // landscape under only Back and Pause, so the highest openings are never covered at any text size.
    edgeToEdge: level => playsFlight3D(level),
    headerMode: (level, { width, height }) => playsFlight3D(level) ? (width > height ? "controls" : "overlay") : undefined,
    goal: level => level !== "endless" && level.world === "learn" ? "Fly through the answer." : playsFlight3D(level) ? flightGoal(level === "endless" ? level : flight3DLevel(level)!) : "Tap to flap. Follow the glowing fruit.",
    Scene: p => <Scenery game="fruit-bat-flight" world={p.world}/>,
    Teach: p => teachesFlight3D(p.level) ? <LazyFlightLesson learning={p.level !== "endless" && p.level?.world === "learn"} active={p.active}/> : <Rehearsal game="fruit-bat-flight" learning={p.learning} onTone={p.onTone}/>,
    teachingDetail: (learning, _together, level) => flightTeaching(learning, level),
    learningSkill: level => ({ skill: `num.${level.index >= 5 && level.index % 2 === 0 ? "subtract" : "add"}-within-${level.index < 5 ? 10 : 20}`, config: practice("math", level.index < 5 ? 10 : 20) }),
    PauseExtra: FlightPauseMeter, onMap: resetFlightTally,
    Board: p => {
      // Number Canopy switched on chooses rings; it plays any seed, as today, and reports `helped` itself.
      const canopy = p.level === "endless" ? null : canopy3DLevel(p.level);
      if (canopy) return <CanopyBoard3D level={canopy} seed={p.seed} helper={p.helper} active={p.active} atmosphere={p.atmosphere} outfit={p.outfit} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} width={p.width} height={p.height}/>;
      if (playsFlight3D(p.level)) {
        // The 3D flight reports `helped` itself: Helper was on at some point in the flight.
        const level = p.level === "endless" ? p.level : flight3DLevel(p.level)!;
        // The Islander flies the glider the saved outfit opens; in Endless, Tavi cheers when the name on the card passes its own best.
        return <FlightBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} atmosphere={p.atmosphere} outfit={p.outfit} best={level === "endless" ? flightEndlessBest(p.scores, p.family.names[0] ?? "") : null} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} width={p.width} height={p.height}/>;
      }
      // Once the whole new game is on, Tavi wears no hat anywhere, even on a board the new game doesn't play yet.
      return <ScrollBoard game="fruit-bat-flight" {...p} {...(flightWholeGame() ? { outfit: "island" as const } : {})} level={p.level === "endless" ? p.level : flightLevel(p.level.id)}/>;
    },
  },
  "lagoon-run": {
    levels: runLevels,
    level: runLevel,
    speech: learning => learning ? "arcade-run-math" : "arcade-run-intro",
    // Lagoon draws no storm trails (LG-S3 decision): no note advertises them.
    clearedTitle: "What a run!", fullBleed: true,
    // The run draws under the see-through header, and its HUD starts below the header's measured height.
    headerMode: () => "overlay",
    goal: level => level !== "endless" && level.world === "learn" ? "Run into the answer lane." : "Swipe to steer. Jump up. Duck down.",
    Scene: p => <Scenery game="lagoon-run" world={p.world}/>,
    Teach: p => <Rehearsal game="lagoon-run" learning={p.learning} onTone={p.onTone}/>,
    teachingDetail: learning => learning ? "The run slows down for numbers. A wrong lane just comes around again." : "Swipe left or right to change lanes, up to jump bamboo hurdles, down to roll under palm awnings. Climb the ramps and run along the tram roofs.",
    learningSkill: level => ({ skill: `num.${level.index >= 5 && level.index % 2 === 0 ? "subtract" : "add"}-within-${level.index < 5 ? 10 : 20}`, config: practice("math", level.index < 5 ? 10 : 20) }),
    Board: p => <ScrollBoard game="lagoon-run" {...p} level={p.level === "endless" ? p.level : runLevel(p.level.id)}/>,
  },
  "rail-parade": {
    // A world switched on in play/choose.ts plays the 3D parade with its own cards, goals and rules; every other keeps today's.
    levels: railLevels.map(l => rail3DLevel(l) ?? l), level: id => { const l = railLevel(id); return rail3DLevel(l) ?? l; },
    speech: learning => `arcade-rail-${learning ? "learn" : "intro"}`,
    clearedTitle: "Parade party!", fullBleed: true,
    // The 3D levels draw under the header; the old 2D levels keep the header above them.
    headerMode: level => playsRail3D(level) ? "overlay" : undefined,
    goal: level => level !== "endless" && level.world === "learn" ? playsRail3D(level) ? learnGoal(railLevel(level.id).word) : railLevel(level.id).word ? `Spell ${railLevel(level.id).word}. Find each letter.` : "Collect the numbers in order." : playsRail3D(level) ? paradeGoal(level === "endless" ? level : rail3DLevel(level)!) : "Lead the chicks home. Watch for the tree snake!",
    Scene: p => <GridBackdrop crab={false} {...p}/>,
    // "Show me", its words and the Helper line follow the level: a switched-on level shows the 3D lesson; every other, and no level, keeps today's.
    Teach: p => p.level && playsRail3D(p.level) ? <LazyParadeLesson outfit={p.outfit} active={p.active} {...(p.level !== "endless" && p.level.world === "learn" ? { learning: true } : {})}/> : <GridTeaching learning={p.learning}/>,
    teachingDetail: (learning, _together, level) => level && playsRail3D(level) ? learning ? LEARN_TEACHING : paradeTeaching(level) : learning ? "The world waits for your next swipe. Take all the time you need." : "Mama walks on her own. Swipe or tap to turn. Avoid the edge, the parade, and the brown tree snake.",
    helperDetail: (learning, level) => level && playsRail3D(level) ? learning ? LEARN_HELPER : PARADE_HELPER : "Slower play. Five hearts. Same stars.",
    learningSkill: level => { const word = railLevel(level.id).word; return { skill: word ? wordEntry(word)!.skill : "num.count-on", config: practice(word ? "reading" : "math") }; },
    PauseExtra: LazyRailPauseExtra, onMap: resetRailTally,
    // Where the child's Islander leads Rilla and the chicks, the pictures around the round show them together.
    heroWithIslander: world => RAIL_3D.has(world),
    // While any world plays the 3D parade, a phone stays upright across the whole screen, the old worlds included.
    lockUpright: lockRailUpright,
    Board: p => {
      if (playsRail3D(p.level)) {
        // The 3D parade reports `helped` itself: Helper was on at some point in the round, never a guess from the stars.
        const level = p.level === "endless" ? p.level : rail3DLevel(p.level)!;
        return <ParadeBoard level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} best={level === "endless" ? paradeBest(p.scores, p.family.names[0] ?? "") : null} overlayTop={p.overlayTop} width={p.width} height={p.height}/>;
      }
      // Scored levels play a certified garden from the level's pool (AR-03); Endless keeps free RNG.
      const level = p.level === "endless" ? p.level : railLevel(p.level.id); return <View style={{ flex: 1, paddingHorizontal: 7, paddingBottom: 8 }}><RailBoard initial={createRail(level, railScoredSeed(level, p.seed), p.helper)} {...p} {...gridSize(p)} onResult={result => p.onResult(result, result.stars < 3)}/></View>;
    },
  },
  "crab-crossing": {
    // The six worlds, Number Lagoon and Endless all play the 3D crossing (crossing/ rules, three/ world, play/ app join).
    helperDetail: learning => learning ? "Highlights the next stone. Same stars." : "Slower play. Five hearts. Same stars.",
    levels: allCrossingLevels, level: id => crossingLevel(id)!,
    speech: learning => `arcade-crab-${learning ? "learn" : "intro"}`,
    // Number Lagoon is counting, not crossing the sea, so its levels get their own win title.
    clearedTitle: level => level !== "endless" && level.world === "learn" ? "You counted home!" : "Home by the sea!", fullBleed: true,
    // Every crossing draws under the see-through header, and its HUD starts below the header's measured height.
    headerMode: () => "overlay",
    // The Islander hops the six worlds and Endless with Kiko beside them. Kiko stays away from the counting
    // levels (play/companion.ts), so Number Lagoon's pictures show the Islander alone, as the child then plays.
    heroWithIslander: world => world !== "learn",
    islanderAlone: world => world === "learn",
    goal: level => level !== "endless" && level.world === "learn" ? `${level.name}. Hop onto the next number.` : "Look, hop, ride. How far can you go?",
    Scene: p => <GridBackdrop crab {...p}/>,
    // "Show me" is a short round of the real game: the child's Islander, with Kiko, over a road and along a log (play/lesson.ts).
    Teach: p => <CrossingLesson learning={p.learning} outfit={p.outfit} active={p.active}/>,
    teachingDetail: learning => learning ? "Walk along the sand, then tap to hop onto the next number stone. A wrong stone bounces you back gently. No timer, no traffic, no lost hearts." : "Tap anywhere to hop forward. Swipe sideways or back. Wait on the sand, look for traffic gaps, and ride the wide logs. The small arrows work too.",
    learningSkill: () => ({ skill: "num.number-line", config: practice("math") }),
    PauseExtra: CrossingPauseExtra, onMap: resetCrossingTally,
    Board: p => {
      const level = p.level === "endless" ? p.level : crossingLevel(p.level.id)!;
      return <CrossingBoard level={level} seed={p.seed} helper={p.helper} active={p.active} bestRow={level === "endless" ? endlessMarkRow(p.scores, p.family.names[0] ?? "") : null} outfit={p.outfit} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} arrows={p.arrows}/>;
    },
  },
  "palm-patrol": withPalm3D({
    levels: palmLevels, level: palmLevel,
    speech: learning => learning ? "arcade-palm-math" : "arcade-palm-intro",
    clearedTitle: "Happy palms!", fullBleed: true,
    headerMode: (level, view) => palmHeaderMode(level, view),
    goal: level => actionInstruction(true, level !== "endless" && level.world === "learn"),
    Scene: p => <ActionScene palm {...p}/>,
    Teach: p => <Demo palm learning={p.learning}/>,
    teachingDetail: learning => learning ? "The matching number catches a husk. Other numbers bounce it back. Release, then press again for each new fact. Take as long as you like." : "Slide anywhere to move Coco. Tap to toss. Fronds bounce beetles back; each frond can take 3 bumps. Beetles fly away dizzy into nets.",
    learningSkill: level => ({ skill: level.index === 4 || level.index >= 7 ? "num.subtract-within-20" : "num.add-within-20", config: practice("math") }),
    Board: p => <PalmBoard initial={createPalm(p.level === "endless" ? p.level : palmLevel(p.level.id), p.seed, p.helper)} {...p}/>,
  }),
  "beach-ball": {
    // Read on each use, so both follow the switch: with BEACH_3D empty, today's line here and the screen's own in Free Play.
    get helperDetail() { return beachHelper("A bigger paddle and a slower ball. Same stars."); },
    get helperDetailInFreePlay() { return beachFreePlayHelper(); },
    levels: beachLevels, level: beachLevel,
    // While worlds play in 3D the intros are the 3D ones (play/cardWords.ts); with BEACH_3D empty they are today's.
    speech: (learning, together) => beachSpeech(learning, !!together) ?? (together ? "arcade-beach-together" : learning ? "arcade-beach-count" : "arcade-beach-intro"),
    clearedTitle: "What a splash!", fullBleed: true, familyMatch: true,
    // Saved learners as Player 2 come with the new Beach Ball only, so with BEACH_3D empty no level turns them on.
    familyLearners: level => playsBeach3D(level),
    // A 3D level shows only Back and Pause (48 pt) for solo play, and no header for two players or a short landscape phone,
    // the same short-landscape rule as the court's framing (`beachFraming`). Every 2D level keeps today's header.
    headerMode: (level, view) => !playsBeach3D(level) ? undefined : view.players === 2 || (view.width > view.height && view.height <= 450) ? "hidden" : "controls",
    // Worlds 1 to 6, Counting Coast and Free Play have their own words while they play in 3D; every other level keeps today's.
    worldNote: world => beachWorldNote(world),
    goal: (level, together) => beachGoal(level, together) ?? actionInstruction(false, level !== "endless" && level.world === "learn", together),
    Scene: p => <ActionScene palm={false} {...p}/>,
    // "Show me" plays the real 3D game for a level the switch plays in 3D (play/lesson.ts); every other level, and no level, keeps today's lesson.
    Teach: p => beach3DLesson(p) ?? <Demo palm={false} learning={p.learning}/>,
    teachingDetail: (_, together, level) => beachTeaching(level, together) ?? (together ? "Player 1 is ● at the bottom. Player 2 is ◆ at the top. Drag in your own half. First to the star goal wins!" : "You are ● at the bottom. Drag in your half to return the ball. Hit with the paddle’s edge to angle the ball."),
    // A world that plays in 3D is pictured with the child's Islander and their chosen paddle; every other keeps today's picture.
    heroWithIslander: world => BEACH_3D.has(world),
    // Shared counting is not evidence of an independently answered fact. The chest records actual practice.
    learningSkill: () => null,
    // A 3D level's Pause sheet shows Beach Ball's own frame meter in test builds, and the level map starts its tally again.
    PauseExtra: BeachPauseExtra,
    onMap: resetBeachTally,
    // A level the 3D switch plays draws the 3D board; every other level, as every level today, draws today's 2D board.
    Board: p => beach3DBoard(p) ?? <BeachBoard initial={createBeach(p.level === "endless" ? p.level : beachLevel(p.level.id), p.seed, p.helper, p.family.mode, p.family.strength)} {...p} names={p.family.names} onResult={(result, winner) => p.onResult(result, undefined, winner)}/>,
  },
};
