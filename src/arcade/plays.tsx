import React from "react";
import type { PracticeSettings } from "../practice/types";
import type { ArcadeSceneProps } from "./PlayScene";
import type { ArcadeTeachProps } from "./PlayTeaching";
import type { ArcadeFamily } from "./FamilySetup";
import type { ArcadeTone } from "./audio";
import { Scenery } from "./games/scrolling/Art";
import { Rehearsal } from "./games/scrolling/Teaching";
import { ScrollBoard, type LagoonInsets } from "./games/scrolling/Board";
import { flightLevels, runLevel, runLevels } from "./games/scrolling/content";
import { allCrossingLevels, crossingLevel } from "./games/crab-crossing/crossing/levels";
import { allParadeLevels } from "./games/rail-parade/play/allLevels";
import { paradeLevel } from "./games/rail-parade/parade/levels";
import { ParadeBoard } from "./games/rail-parade/play/Board";
import { LazyParadeLesson, LazyRailPauseExtra } from "./games/rail-parade/play/lazy";
import { resetRailTally } from "./games/rail-parade/play/meter";
import { LEARN_HELPER, LEARN_TEACHING, learnGoal, PARADE_HELPER, paradeGoal, paradeTeaching } from "./games/rail-parade/play/words";
import { paradeBest } from "./games/rail-parade/play/cheers";
import { lockRailUpright } from "./games/rail-parade/play/upright";
import { CrossingBoard } from "./games/crab-crossing/play/Board";
import { flightLevel as flyingLevel } from "./games/fruit-bat-flight/flight/levels";
import { canopyLevel } from "./games/fruit-bat-flight/flight/canopy";
import { flightHeaderMode } from "./games/fruit-bat-flight/play/header";
import { flightEndlessBest } from "./games/fruit-bat-flight/play/cheers";
import { CanopyBoard3D, FlightBoard3D, FlightPauseMeter, resetFlightTally } from "./games/fruit-bat-flight/play/entry";
import { flightClearedTitle, flightGoal, flightHelperDetail } from "./games/fruit-bat-flight/play/words";
import { flightSpeech, flightTeaching } from "./games/fruit-bat-flight/play/lessonWords";
import { LazyFlightLesson } from "./games/fruit-bat-flight/play/lessonEntry";
import { endlessMarkRow } from "./games/crab-crossing/play/mark";
import { CrossingPauseExtra } from "./games/crab-crossing/play/PauseExtra";
import { CrossingLesson } from "./games/crab-crossing/play/ShowMe";
import { resetCrossingTally } from "./games/crab-crossing/play/meter";
import { GridBackdrop } from "./games/grid/Art";
import { palmPlay } from "./games/palm-patrol/play/entry";
import { beachLevel, beachLevels } from "./games/beach-ball/play/levels";
import { beachGoal, beachHelper, beachSpeech, beachTeaching, beachWorldNote } from "./games/beach-ball/play/cardWords";
import { beach3DBoard, beach3DLesson, BeachPauseExtra, resetBeachTally } from "./games/beach-ball/play/entry";
import { Scene as ActionScene } from "./action/Art";
import { wordEntry } from "../learn/kit/reading";
import type { ArcadeId, ArcadeLevel, ArcadeResult, LevelId, PlayableArcadeId } from "./types";
import type { ArcadeSave, OutfitId } from "./progress";
import { createReef, reefLevel, reefLevels, type ReefState } from "./games/reef-builder/engine";
import { ReefBoard } from "./games/reef-builder/View";
import type { Reef3DState } from "./games/reef-builder/play/state";
import { withReef3D } from "./games/reef-builder/play/entry";
import { reef3DParts } from "./games/reef-builder/play/Round3D";
import { createSong, songLevel, songLevels } from "./games/shell-song/engine";
import { SongBoard } from "./games/shell-song/View";
import { withSong3D } from "./games/shell-song/play/entry";
import { voyageSkill } from "./games/canoe-cargo/cargo/pace";
import { CargoScene } from "./games/canoe-cargo/play/Backdrop";
import { cargoPlay } from "./games/canoe-cargo/play/entry";
import { splashPlay } from "./games/fruit-splash/play/entry";
import { orderPlay } from "./games/tall-order/play/entry";

/** An unfinished reef as the screen hands it to a board and gets it back: today's 2D state or the 3D round's. */
export type ArcadeSavedReef = ReefState | Reef3DState;
/** A round's result as its board fixed it when play ended: what `onResult` will report, and the save the screen makes. */
export type ArcadeFixedResult = { result: ArcadeResult; helped: boolean; winner?: 0 | 1 | null };
/** Everything the shared game screen needs to start and frame one round of a game. */
export type ArcadeBoardProps = {
  atmosphere?: import("../home/atmosphere").Atmosphere;
  level: ArcadeLevel | "endless";
  seed: number;
  /**
   * The unfinished round a resumed reef opens with: today's v2 2D state, or for a level whose `savedRound.plays3D` is
   * true the device record's 3D state, or a v2 state the 3D board converts itself with `fromSavedReef`.
   */
  savedReef?: ArcadeSavedReef;
  /**
   * The board sends each drop's state here, and its opening state too, as the 2D board does: a 2D level's goes into
   * the family save, a 3D level's into the device record. A 3D board also sends its updated state on every change of
   * its `helper` prop, on or off, with that state's own `helper` and `hearts`, so the record written after a Pause
   * Helper switch resumes with that Helper and those hearts.
   */
  onSaveReef?: (state: ArcadeSavedReef) => void;
  helper: boolean;
  active: boolean;
  outfit: OutfitId;
  onResult: (result: ArcadeResult, helped?: boolean, winner?: 0 | 1 | null) => void;
  /**
   * The engine says the round is over (won, cleared, out of hearts or finished). The board may still hold
   * its result for a short beat before `onResult`; the round's result, `helped` included, is fixed from here.
   * The board always passes that fixed result, so it is saved exactly once, even when the child leaves for the map
   * or the app goes to the background during the beat. TypeScript refuses a call that passes nothing;
   * it cannot notice a board that never calls this at all.
   */
  onEnd?: (fixed: ArcadeFixedResult) => void;
  /**
   * The shared screen's sound cue: call it with a key, as every board does. It also carries the optional `play`, `hush`
   * and `hold` capabilities (`ArcadeTone`); `hold` returns a handle whose `release()` fades the note out.
   */
  onTone: ArcadeTone;
  /** Speak a recorded line; true when it plays. The optional `stop` cuts off the line now playing. */
  onSay: ((key: string, automatic?: boolean) => boolean) & { stop?: () => void };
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
  /** The dare chosen for this round, when one applies (undefined with no dare, Free Play, two-player or young-child mode). */
  dare?: import("./dares").ArcadeDare;
  /**
   * Keeps the view the round started from (the start card, or the Show me sheet over it) on screen until the board's
   * first picture is drawn, so the round never opens on a frame of the board's controls over an empty scene. Call it
   * in a layout effect as the board mounts, and call what it returns once that picture is drawn, or as the board goes.
   * Called later, it does nothing. The screen waits `ARCADE_FIRST_FRAME_LIMIT` (ArcadeScreen) at most, and changes
   * only what is drawn on top: the round, its saves and its timers start exactly when they did. A board that never
   * calls it shows at once. Every GLStage inside a board already does this (kit3d/firstFrame.ts), with no change to
   * the board, so only a board that draws its first picture some other way needs it.
   */
  firstFrame?: import("./kit3d/firstFrame").FirstFrameHold;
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
  /**
   * Optional different key spoken when a round starts (e.g. the level goal). The screen passes it the same
   * arguments as `speech`, so a game may give a world its own start line.
   */
  startSpeech?: (learning: boolean, together?: boolean, level?: ArcadeLevel | "endless") => string;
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
   * Whether this level's own lesson (`Teach`, where `ownLesson` allows it) draws a GLStage. Then its box is covered,
   * and its intro waits, until its first picture is drawn (LessonFirstFrame, lessonGate.ts). Left out, the screen asks
   * the hub's own table (`LESSON_3D_BY_GAME`, lessonTables.ts), which tests/arcade-lesson-3d-guard.test.tsx holds to
   * what every game's lesson really draws. A lesson that is not 3D (Lagoon Run's 2D rehearsal) speaks its intro at once.
   */
  lesson3D?: (level: ArcadeLevel | "endless" | undefined) => boolean;
  /**
   * The colour a 3D `Teach` lesson's box is drawn on (its own backdrop), for the cover while its first picture is still
   * to come. Only the colour: whether the lesson is covered at all is `lesson3D`. Left out, the cover takes the hub's
   * table (`LESSON_BACKDROPS`, lessonTables.ts), and a calm sky (`LESSON_SKY`) for a game it does not list.
   */
  lessonBackdrop?: string;
  /** The corner radius of that lesson box, for the cover drawn over it. Left out: the hub's table (`LESSON_RADII`), else 20. */
  lessonRadius?: number;
  /**
   * Starts loading the code a level's round draws, without drawing it. The screen calls it when a level's start card or
   * its Show me sheet opens, and as each round starts, so a board made with kit3d's `preloadableLazy` is in by the time Start is pressed and never
   * suspends. Calling it again does nothing more. It may return the load's promise (`preload()` does): the screen ignores
   * a rejection (a draw never sees it, kit3d/preload.ts), and the next call tries again.
   */
  preloadBoard?: (level: ArcadeLevel | "endless") => void | Promise<unknown>;
  /** The same for the level's Show me lesson (`Teach`), called at the same moments. */
  preloadLesson?: (level: ArcadeLevel | "endless") => void | Promise<unknown>;
  /**
   * The words under the lesson. The screen also passes the current level, so a game may explain one world
   * differently from another; an entry that takes only the first two arguments gives the same words everywhere.
   */
  teachingDetail?: (learning: boolean, together: boolean, level?: ArcadeLevel | "endless") => string;
  goal?: (level: ArcadeLevel | "endless", together: boolean) => string;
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
  /**
   * The round. What a board gets as it mounts, and can rely on:
   * - It mounts once per round (`key` is the round), only once the arena has its measured size, so `width` and `height`
   *   are final at mount: a board starts at the size it plays at, and a later change of size is a real one (an iPad
   *   turned, the header's height changing). It never mounts at the screen's first guess at the arena.
   * - It may mount while the round is still held: under the start card's copy, or under the Show me sheet the round
   *   started from ("Show me & play", then "I'm ready"). Held, it is `active` (it plays from its first commit) but
   *   hidden: the cover or the sheet takes every touch and key, and its round is out of the accessibility tree, until
   *   its first picture is drawn (`firstFrame`) or `ARCADE_FIRST_FRAME_LIMIT` passes.
   * - `active` is false while it is paused, under any other sheet, in the background, or showing a finish problem.
   * - Its code may be in already (`preloadBoard`), so it may draw at once with no Suspense fallback.
   */
  Board: (props: ArcadeBoardProps) => React.ReactElement;
  /** Shown on the Pause sheet under Resume. */
  PauseExtra?: React.ComponentType<{ level: ArcadeLevel | "endless" }>;
  /** The player is back on the level map (or left the game). */
  onMap?: () => void;
  /**
   * The header this game shows while a round plays. Leaving it out, or returning undefined, keeps the
   * header above the board. The view is the window's size, the number of players in the round and, where the screen
   * gives them, the text size (`fontScale`, 1 when left out) and `topInset`: the safe area at the top of the window, in points.
   */
  headerMode?: (level: ArcadeLevel | "endless", view: { width: number; height: number; players: 1 | 2; fontScale?: number; topInset?: number }) => ArcadeHeaderMode | undefined;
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
  /**
   * Holds a phone sideways, either way round, while this game's screen is open (`lockSideways` in `hold.ts`). The
   * shared screen calls it and the function it returns exactly as it does `lockUpright`, with the same promises: phones
   * only, never iPad or the web, a refused lock or unlock ignored, and the app's default rotation given back when the
   * screen closes. An entry asks for at most one hold, upright or sideways, never both (tests/arcade-sideways-hold.test.tsx).
   */
  lockSideways?: () => (() => void) | undefined;
  /**
   * True for a level whose board draws its own weather. The shared 2D weather layer is then not drawn over that
   * level's board. Leaving it out, or returning false, keeps the layer, as every game today has it apart from Fruit
   * Bat Flight, which the screen leaves without it on its own.
   */
  ownWeather?: (level: ArcadeLevel | "endless") => boolean;
  /**
   * True for a level whose round plays with this game's music loop paused: while a round of this level plays, the
   * loop pauses, and it plays again on the map, the level card and the result. It never starts the loop: Sound and
   * the game's music switch still decide whether it plays at all. Leaving it out, or returning false, keeps today's
   * behaviour.
   */
  quietDuringPlay?: (level: ArcadeLevel | "endless") => boolean;
  /**
   * Set only by Reef Builder's own wrapper (`withReef3D`), for levels whose unfinished round is kept in a device record
   * outside the family save. `plays3D` answers that for a level, or for Free Play as "endless". When it is set, the
   * screen gates every Start of this game whenever some level or Free Play plays 3D, or this learner holds a device
   * record or had a record read or operation fail this session: a saved round is dropped first (`drop-round`), and the
   * round starts only once that is accepted. A round of a `plays3D` level sends no `save-round`: each drop's state, and
   * Helper switched on from Pause, write the device record instead. A resumed record's round reads its own Helper from
   * the record, never the learner's setting. Once the round's finish is credited, its record is removed, and on the
   * device only after that finish's family write has landed. Leaving it out keeps today's behaviour exactly.
   */
  savedRound?: { plays3D(level: ArcadeLevel | "endless"): boolean };
};

/** The 2D board resumes only today's v2 state: a 3D round never reaches it. */
const saved2D = (saved: ArcadeSavedReef | undefined): ReefState | undefined => saved?.version === 2 ? saved : undefined;
const practice = (subject: "math" | "reading", limit: 10 | 20 = 10): PracticeSettings => ({ enabled: true, subject, limit, operation: "mixed" });
/**
 * Fruit Bat's level for an id: Number Canopy's (flight/canopy.ts) or a flying level (flight/levels.ts). A flying
 * level carries its proved data, so the list is built on first read and the data stays off the app's start (#371).
 */
const flightPlayLevel = (id: LevelId): ArcadeLevel => (canopyLevel(id) ?? flyingLevel(id))!;
let flightLevels3D: readonly ArcadeLevel[] | undefined;
/**
 * One entry per playable game. Adding a game means adding an entry here; the shared
 * screen (ArcadeScreen) never branches on game ids. The compiler demands a row for every playable game;
 * a switched-off game may have one (its entry can land before it is turned on) or none.
 */
export const arcadePlays: Record<PlayableArcadeId, ArcadePlay> & Partial<Record<ArcadeId, ArcadePlay>> = {
  // Today's 2D reef plus `savedRound`; `REEF_3D` (play/choose.ts) switches worlds over to the 3D reef by level, which
  // plays the 3D board and its Pause sheet part (`reef3DParts`, play/Round3D.tsx).
  "reef-builder": withReef3D({
    helperDetail: "Show a fit points to a place that works. Same stars.",
    levels: reefLevels,
    level: reefLevel,
    speech: learning => (learning ? "arcade-reef-ten" : "arcade-reef-intro"),
    goal: level => level !== "endless" && level.world === "learn" ? "Make ten. Let the fish swim free." : "Fill a line. Let the fish swim free.",
    clearedTitle: "A happier little reef",
    learningSkill: () => ({ skill: "num.make-ten", config: practice("math") }),
    Board: p => <ReefBoard width={p.width} height={p.height} initial={saved2D(p.savedReef) ?? createReef(p.level === "endless" ? p.level : reefLevel(p.level.id), p.seed, p.helper)} onSave={p.onSaveReef} active={p.active} helper={p.helper} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} />,
  }, reef3DParts),
  "shell-song": withSong3D({
    levels: songLevels,
    level: songLevel,
    speech: learning => (learning ? "arcade-song-word" : "arcade-song-intro"),
    goal: level => level !== "endless" && level.world === "learn" ? "Hear the sounds. Find their picture." : "Watch the shells. Echo their song.",
    clearedTitle: "A song worth sharing",
    learningSkill: level => ({ skill: wordEntry(songLevel(level.id).word!)!.skill, config: practice("reading") }),
    Board: p => <SongBoard width={p.width} height={p.height} initial={createSong(p.level === "endless" ? p.level : songLevel(p.level.id), p.seed, p.helper)} active={p.active} helper={p.helper} outfit={p.outfit} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} onSay={p.onSay} debug={p.debug} />,
  }),
  "canoe-cargo": cargoPlay({
    Scene: p => <CargoScene world={p.world}/>,
    clearedTitle: "Cargo away, captain!",
    // A Number Voyage level credits its sum's skill; the other worlds keep crediting adding within 10.
    learningSkill: level => ({ skill: voyageSkill(level.id) ?? "num.add-within-10", config: practice("math") }),
  }),
  "fruit-bat-flight": {
    // The levels keep the 2D game's ids, names and order (scrolling/content.ts), each played by the 3D flight.
    get levels() { return (flightLevels3D ??= flightLevels.map(l => flightPlayLevel(l.id))); }, level: flightPlayLevel,
    // The intro, "Show me" and its words follow the level; with no level they are the ride's, Number Canopy's when learning.
    speech: (learning, _together, level) => flightSpeech(learning, level),
    clearedTitle: flightClearedTitle, helperDetail: flightHelperDetail, helperDetailInFreePlay: true,
    // The pictures show the child's Islander with Tavi in every world, so Tavi wears no hat anywhere.
    heroWithIslander: () => true,
    // The 3D flight draws behind the header to the screen's edges: in portrait under the see-through header, and in
    // landscape under only Back and Pause, so the highest openings are never covered at any text size. Upright on a
    // phone where the see-through header would leave the HUD no room, it too has only Back and Pause (play/header.ts).
    edgeToEdge: () => true,
    headerMode: flightHeaderMode,
    goal: level => level !== "endless" && level.world === "learn" ? "Fly through the answer." : flightGoal(level === "endless" ? level : flyingLevel(level.id)!),
    Scene: p => <Scenery game="fruit-bat-flight" world={p.world}/>,
    // The lesson shows the Islander riding Tavi in their outfit's saddle.
    // With no level, Number Canopy's lesson when learning, else the flying one.
    Teach: p => <LazyFlightLesson learning={p.level ? p.level !== "endless" && p.level.world === "learn" : p.learning} active={p.active} outfit={p.outfit}/>,
    teachingDetail: (learning, _together, level) => flightTeaching(learning, level),
    learningSkill: level => ({ skill: `num.${level.index >= 5 && level.index % 2 === 0 ? "subtract" : "add"}-within-${level.index < 5 ? 10 : 20}`, config: practice("math", level.index < 5 ? 10 : 20) }),
    PauseExtra: FlightPauseMeter, onMap: resetFlightTally,
    Board: p => {
      // Number Canopy chooses rings; it plays any seed and reports `helped` itself.
      const canopy = p.level === "endless" ? undefined : canopyLevel(p.level.id);
      if (canopy) return <CanopyBoard3D level={canopy} seed={p.seed} helper={p.helper} active={p.active} atmosphere={p.atmosphere} outfit={p.outfit} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} width={p.width} height={p.height}/>;
      // The flight reports `helped` itself: Helper was on at some point in the flight.
      const level = p.level === "endless" ? p.level : flyingLevel(p.level.id)!;
      // The Islander rides on the saddle the saved outfit opens; in Endless, Tavi cheers when the name on the card passes its own best.
      return <FlightBoard3D level={level} seed={p.seed} helper={p.helper} active={p.active} atmosphere={p.atmosphere} outfit={p.outfit} best={level === "endless" ? flightEndlessBest(p.scores, p.family.names[0] ?? "") : null} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} overlayTop={p.overlayTop} overlayInsets={p.overlayInsets} width={p.width} height={p.height}/>;
    },
  },
  "lagoon-run": {
    levels: runLevels,
    level: runLevel,
    speech: learning => learning ? "arcade-run-math" : "arcade-run-intro",
    // Lagoon draws no storm trails (LG-S3 decision): no note advertises them.
    clearedTitle: "What a run!",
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
    // Every world, Clever Chicks and Endless play the 3D parade (parade/ rules, three/ garden, play/ app join).
    levels: allParadeLevels, level: id => paradeLevel(id)!,
    speech: learning => `arcade-rail-${learning ? "learn" : "intro"}`,
    clearedTitle: "Parade party!",
    // The garden draws under the see-through header.
    headerMode: () => "overlay",
    goal: level => level !== "endless" && level.world === "learn" ? learnGoal(paradeLevel(level.id)?.learn?.word) : paradeGoal(level === "endless" ? level : paradeLevel(level.id)!),
    Scene: p => <GridBackdrop crab={false} {...p}/>,
    // "Show me" is a short round of the real game: the child's Islander leads Rilla and a chick (play/lesson.ts).
    Teach: p => <LazyParadeLesson outfit={p.outfit} active={p.active} {...((p.level ? p.level !== "endless" && p.level.world === "learn" : p.learning) ? { learning: true } : {})}/>,
    // With no level chosen, the words are Endless's, which name the snake.
    teachingDetail: (learning, _together, level) => learning ? LEARN_TEACHING : paradeTeaching(level ?? "endless"),
    helperDetail: learning => learning ? LEARN_HELPER : PARADE_HELPER,
    learningSkill: level => { const word = paradeLevel(level.id)?.learn?.word; return { skill: word ? wordEntry(word)!.skill : "num.count-on", config: practice(word ? "reading" : "math") }; },
    PauseExtra: LazyRailPauseExtra, onMap: resetRailTally,
    // The child's Islander leads Rilla and the chicks in every world, so the pictures around the round show them together.
    heroWithIslander: () => true,
    // A phone stays upright across the whole Rail Parade screen (play/upright.ts).
    lockUpright: lockRailUpright,
    Board: p => {
      // The parade reports `helped` itself: Helper was on at some point in the round, never a guess from the stars.
      const level = p.level === "endless" ? p.level : paradeLevel(p.level.id)!;
      return <ParadeBoard level={level} seed={p.seed} helper={p.helper} active={p.active} outfit={p.outfit} atmosphere={p.atmosphere} onResult={p.onResult} onEnd={p.onEnd} onTone={p.onTone} best={level === "endless" ? paradeBest(p.scores, p.family.names[0] ?? "") : null} overlayTop={p.overlayTop} width={p.width} height={p.height}/>;
    },
  },
  "crab-crossing": {
    // The six worlds, Number Lagoon and Endless all play the 3D crossing (crossing/ rules, three/ world, play/ app join).
    helperDetail: learning => learning ? "Highlights the next stone. Same stars." : "Slower play. Five hearts. Same stars.",
    levels: allCrossingLevels, level: id => crossingLevel(id)!,
    speech: learning => `arcade-crab-${learning ? "learn" : "intro"}`,
    // Number Lagoon is counting, not crossing the sea, so its levels get their own win title.
    clearedTitle: level => level !== "endless" && level.world === "learn" ? "You counted home!" : "Home by the sea!",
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
  // Every world, Number Grove and Endless play the 3D grove (patrol/ rules, three/ grove, play/ app join).
  "palm-patrol": palmPlay({
    clearedTitle: "Happy palms!",
    Scene: p => <ActionScene palm {...p}/>,
    learningSkill: level => ({ skill: level.index === 4 || level.index >= 7 ? "num.subtract-within-20" : "num.add-within-20", config: practice("math") }),
  }),
  "beach-ball": {
    // Each level has its own Helper line (play/cardWords.ts), and Free Play shows Beach Ball's own.
    helperDetail: beachHelper("A bigger paddle and a slower ball. Same stars."),
    helperDetailInFreePlay: true,
    levels: beachLevels, level: beachLevel,
    // Every level and Free Play hear the intros recorded for the Islander on the sand (play/cardWords.ts).
    speech: (learning, together) => beachSpeech(learning, !!together),
    clearedTitle: "What a splash!", familyMatch: true,
    // Player 2 may be a saved learner in every level and Free Play.
    familyLearners: () => true,
    // Solo play shows only Back and Pause (48 pt), and two players or a short landscape phone show no header,
    // the same short-landscape rule as the court's framing (`beachFraming`).
    headerMode: (_level, view) => view.players === 2 || (view.width > view.height && view.height <= 450) ? "hidden" : "controls",
    // Worlds 2 to 6 have their own note on the level map (play/cardWords.ts).
    worldNote: world => beachWorldNote(world),
    goal: (level, together) => beachGoal(level, together),
    Scene: p => <ActionScene palm={false} {...p}/>,
    // "Show me" plays the real 3D game (play/lesson.ts).
    Teach: p => beach3DLesson(p),
    teachingDetail: (_, together, level) => beachTeaching(level, together),
    // Every world is pictured with the child's Islander and their chosen paddle.
    heroWithIslander: () => true,
    // Shared counting is not evidence of an independently answered fact. The chest records actual practice.
    learningSkill: () => null,
    // A 3D level's Pause sheet shows Beach Ball's own frame meter in test builds, and the level map starts its tally again.
    PauseExtra: BeachPauseExtra,
    onMap: resetBeachTally,
    // Every level and Free Play draw the 3D board.
    Board: p => beach3DBoard(p),
  },
  // Switched off in arcadeOffIds; its own entry is play/entry.tsx.
  "fruit-splash": splashPlay(),
  // Its own entry is play/entry.tsx.
  "tall-order": orderPlay,
};
