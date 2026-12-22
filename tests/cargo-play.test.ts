/**
 * CC1.18: Canoe Cargo is the 3D canoe hold only. Every world, Number Voyage and Free Play play it with their own
 * cards, goal lines, Helper words, header, lesson, spoken lines and served seeds, and the old 2D board, its off
 * switch and its code are gone. Kept from the switch test (CC1.06 to CC1.17): what the shipped game does with every
 * world on.
 */
import { existsSync, readFileSync } from 'node:fs';
import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { arcadePlays, type ArcadePlay } from '../src/arcade/plays';
import { cargoWorlds } from '../src/arcade/registry';
import { allLevelIds, type ArcadeLevel } from '../src/arcade/types';
import { CargoScene } from '../src/arcade/games/canoe-cargo/play/Backdrop';
import { cargo3DLevel, cargoLevel, cargoLevels, cargoScoredSeed, voyageGoals } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoLesson3D } from '../src/arcade/games/canoe-cargo/play/entry';
import speechLines from '../scripts/arcade-speech.json';
import { CargoPauseExtra, LazyCargoBoard3D } from '../src/arcade/games/canoe-cargo/play/lazy';
import * as meter from '../src/arcade/games/canoe-cargo/play/meter';
import { cargoWorldNote } from '../src/arcade/games/canoe-cargo/play/notes';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { cargoTarget, VOYAGE_SUMS, voyageSkill, voyageSum } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { recordPracticeNote } from '../src/practice/notes';
import { applyWarmup } from '../src/state/warmupAction';
import { emptySave, type Save } from '../src/state/validation';
import {
  CARGO_FREE_PLAY_HELPER,
  CARGO_HELPER,
  CARGO_SPEECH,
  CARGO_START_SPEECH,
  CARGO_TEACHING,
  cargoGoal,
  cargoHelperFor,
  VOYAGE_HELPER,
  VOYAGE_SPEECH,
  VOYAGE_START_SPEECH,
  VOYAGE_TEACHING,
} from '../src/arcade/games/canoe-cargo/play/words';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

type El = { type: unknown; props: Record<string, unknown> };
const play = arcadePlays['canoe-cargo'];
const CARGO = 'src/arcade/games/canoe-cargo';
const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 3141592653, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 797, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Tavi', 'Moko'] },
  scores: [{ game: 'canoe-cargo', name: 'Tavi', score: 1250 }, { game: 'crab-crossing', name: 'Moko', score: 999 }], ...over,
});
const VIEW = { width: 390, height: 844, players: 1 as const };
/** Each world's level names, as the 2D game named them and the game still does. */
const NAMES: Record<string, string> = { w1: 'Picnic packing', w2: 'Precious crates', w3: 'Moon tide', w4: 'Narrow passage', w5: 'Shifting stacks', w6: 'Star compass', learn: 'Number voyage' };
/** Helper's words as the shared screen asks for them: Number Voyage or not, and the level. */
const helperOf = (p: ArcadePlay, learning: boolean, level?: ArcadeLevel | 'endless') =>
  typeof p.helperDetail === 'function' ? p.helperDetail(learning, level) : p.helperDetail;
const teach = (level: ArcadeLevel | 'endless' | undefined, learning = level !== undefined && level !== 'endless' && level.world === 'learn', active = true) =>
  (play.Teach as unknown as (p: object) => El)({ learning, together: false, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active, level });
const start = play.startSpeech as (learning: boolean, together?: boolean, level?: ArcadeLevel | 'endless') => string;

describe('Canoe Cargo as it ships', () => {
  it('has no off switch and no old 2D board, art or lesson', () => {
    for (const gone of ['play/switch.ts', 'engine.ts', 'View.tsx', 'Art.tsx', 'Touch.tsx', 'Teaching.tsx', 'poses.ts', 'illustrated.ts', 'gestures.ts']) {
      expect(existsSync(`${CARGO}/${gone}`), gone).toBe(false);
    }
    expect(existsSync('assets/arcade/canoe-cargo'), 'assets/arcade/canoe-cargo').toBe(false);
    // The shelf card and the moon canoe sticker keep their own pictures.
    expect(existsSync('assets/art/arcade/canoe-cargo.webp')).toBe(true);
    expect(readFileSync('src/arcade/Art.tsx', 'utf8')).toContain('"moon-canoe"');
    // The level list comes from the proved seeds and the level rules only.
    expect(readFileSync(`${CARGO}/play/choose.ts`, 'utf8').match(/^import .*$/gm)).toEqual([
      "import { worldIds, worldRank, type ArcadeLevel, type LevelId } from '../../../types';",
      "import { cargoTarget, isVoyage, voyageSum } from '../cargo/pace';",
      "import { provedCargo } from '../cargo/proved';",
    ]);
  });

  it('leaves the shared screen untouched: its header, seeds and Pause know nothing of Canoe Cargo', () => {
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    expect(screen).not.toMatch(/cargo/i);
    // start() still makes raw round entropy; the cargo board maps it to a proved seed itself.
    expect(screen).toContain('const nextSeed = Math.floor(Math.random() * 0x100000000);');
  });

  it('lists all 56 levels in map order with their names, and gives the backdrop, finish title and the screen\'s other fields', () => {
    expect(play.levels).toBe(cargoLevels);
    expect(play.level).toBe(cargoLevel);
    expect(play.levels.map((l) => l.id)).toEqual(allLevelIds);
    for (const level of play.levels) expect(level.name, level.id).toBe(`${NAMES[level.world]} ${level.index}`);
    expect(play.clearedTitle).toBe('Cargo away, captain!');
    for (const world of ['w1', 'w4', 'learn'] as const) {
      const el = (play.Scene as unknown as (p: { world: string }) => El)({ world });
      expect(el.type).toBe(CargoScene);
      expect(el.props).toEqual({ world });
    }
    // The screen shows its own lesson frame around the game's lesson for every level.
    expect(play.ownLesson).toBeUndefined();
    expect(play.helperDetailInFreePlay).toBe(true);
    for (const world of [...new Set(play.levels.map((l) => l.world)), 'endless' as const]) expect(play.heroWithIslander!(world), world).toBe(true);
    expect(play.islanderAlone).toBeUndefined();
    expect(play.edgeToEdge).toBeUndefined();
  });

  it('plays every arcade level, every Number Voyage level and Endless in 3D, with their own cards, goals, seeds, lessons, headers, intros and Pause sheet', () => {
    const extra = (level: ArcadeLevel | 'endless') => (play.PauseExtra as unknown as (p: object) => El)({ level });
    const seen = { arcade: 0, voyage: [] as string[] };
    for (const level of [...play.levels, 'endless' as const]) {
      const id = level === 'endless' ? level : level.id, voyage = level !== 'endless' && level.world === 'learn';
      // The 3D board under the slim "controls" bar, with the Pause sheet's controls and meter, and the real-engine lesson.
      const board = play.Board(props(level) as never) as unknown as El;
      expect(board.type, id).toBe(LazyCargoBoard3D);
      expect(play.headerMode!(level, VIEW), id).toBe('controls');
      expect(play.headerMode!(level, { width: 844, height: 390, players: 1 }), id).toBe('controls');
      // CargoPauseExtra holds "Show buttons", "Drag feel" and the frame meter (play/pauseControls.tsx).
      expect(extra(level).type, id).toBe(CargoPauseExtra);
      expect(extra(level).props, id).toEqual({});
      for (const active of [true, false]) {
        const el = teach(level, voyage, active);
        expect(el.type, id).toBe(Suspense);
        const lesson = el.props.children as El;
        expect(lesson.type, id).toBe(CargoLesson3D);
        // Number Voyage's lesson makes the level's own sum; the arcade's has none.
        expect(lesson.props, id).toEqual({ learning: voyage, sum: voyage ? VOYAGE_SUMS[(level as ArcadeLevel).index - 1] : undefined, outfit: 'sunhat', active, goal: 'Goal' });
      }
      for (const learning of [false, true]) for (const together of [false, true]) {
        // The level decides, whatever learning flag the screen passes.
        const at = `${id} ${learning},${together}`;
        expect(play.teachingDetail!(learning, together, level), at).toBe(voyage ? VOYAGE_TEACHING : CARGO_TEACHING);
        expect(play.speech(learning, together, level), at).toBe(voyage ? VOYAGE_SPEECH : CARGO_SPEECH);
        expect(start(learning, together, level), at).toBe(voyage ? VOYAGE_START_SPEECH : CARGO_START_SPEECH);
        expect(helperOf(play, learning, level), at).toBe(level === 'endless' ? CARGO_FREE_PLAY_HELPER : voyage ? VOYAGE_HELPER : CARGO_HELPER);
      }
      expect(speechLines, id).toHaveProperty(play.speech(voyage, false, level));
      expect(speechLines, id).toHaveProperty(start(voyage, false, level));
      if (level === 'endless') {
        expect(play.goal!(level, false)).toBe('Pack full rows and keep your hearts. How far can you sail?');
        // Free Play moves through all six worlds' harbors.
        expect(board.props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
        continue;
      }
      // The level's own card: its id and name, its canoe target and its proved seeds, served from that pool.
      const own = cargo3DLevel(level)!;
      expect(level, id).toEqual(own);
      expect(play.level(level.id), id).toBe(level);
      expect(board.props.level, id).toBe(level);
      expect(board.props.scenery, id).toEqual([voyage ? 'w1' : level.world]);
      expect(own.target, id).toBe(cargoTarget(level.id));
      expect(own.seeds, id).toBe(provedCargo.levels[id]);
      expect(own.seeds, id).toHaveLength(8);
      expect(own.seeds, id).toContain(cargoScoredSeed(own, 3141592653));
      expect(play.goal!(level, false), id).toBe(cargoGoal(own));
      expect(play.goal!(level, true), id).toBe(cargoGoal(own));
      if (voyage) {
        seen.voyage.push(id);
        // Number Voyage's goals never mention hearts.
        expect(level.goals, id).toEqual(voyageGoals(own.target, voyageSum(level.id)));
        expect(play.goal!(level, false), id).toBe(`Pack rows that add up to ${voyageSum(level.id)}. Send ${own.target} canoes sailing.`);
      } else {
        seen.arcade++;
        // Stars come from hearts kept, so the card counts wave rescues and never bundles.
        expect(level.goals, id).toEqual([`Send ${own.target} canoes`, 'Need one wave rescue at most', 'Need no wave rescue']);
        expect(level.goals.join(' '), id).not.toMatch(/loads|bundles/);
        expect(play.goal!(level, false), id).toBe(`Pack full rows. Send ${own.target} canoes sailing.`);
      }
    }
    expect(seen).toEqual({ arcade: 48, voyage: ['learn-1', 'learn-2', 'learn-3', 'learn-4', 'learn-5', 'learn-6', 'learn-7', 'learn-8'] });
    expect(play.level('w1-1').goals[0]).toBe('Send 4 canoes');
    expect(play.level('w1-8').goals[0]).toBe('Send 7 canoes');
  });

  it('with no level, as while the lesson sheet fades out, follows the learning flag', () => {
    for (const learning of [false, true]) {
      for (const together of [false, true]) {
        expect(play.speech(learning, together), `${learning}`).toBe(learning ? VOYAGE_SPEECH : CARGO_SPEECH);
        expect(play.speech(learning, together, undefined), `${learning}`).toBe(learning ? VOYAGE_SPEECH : CARGO_SPEECH);
        expect(start(learning, together, undefined), `${learning}`).toBe(learning ? VOYAGE_START_SPEECH : CARGO_START_SPEECH);
        expect(play.teachingDetail!(learning, together, undefined), `${learning}`).toBe(learning ? VOYAGE_TEACHING : CARGO_TEACHING);
      }
      expect(play.startSpeech!(learning)).toBe(learning ? VOYAGE_START_SPEECH : CARGO_START_SPEECH);
      expect(helperOf(play, learning), `${learning}`).toBe(learning ? VOYAGE_HELPER : CARGO_HELPER);
      const lesson = teach(undefined, learning).props.children as El;
      expect(lesson.type).toBe(CargoLesson3D);
      expect(lesson.props).toEqual({ learning, sum: undefined, outfit: 'sunhat', active: true, goal: 'Goal' });
    }
  });

  it('plays the 3D board with the round entropy, the name\'s best, the bar\'s height and Pause', () => {
    const onPause = () => {};
    for (const level of [play.level('w1-1'), play.level('w4-8'), play.level('learn-3'), 'endless' as const]) {
      const p = props(level, { overlayTop: 48, atmosphere: { timeOfDay: 'sunset', weather: 'rain' }, onPause });
      const el = play.Board(p as never) as unknown as El;
      expect(el.type).toBe(LazyCargoBoard3D);
      expect(el.props).toEqual({
        level, seed: p.seed, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'sunset', weather: 'rain' }, best: level === 'endless' ? 1250 : null,
        onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 797, onPause,
        // The harbors the round shows (CC1.12): the level's own world (Picnic Harbor for Number Voyage), or Free Play's cycle.
        scenery: level === 'endless' ? ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] : [level.world === 'learn' ? 'w1' : level.world],
      });
    }
    // The chosen name has no saved Free Play score: nothing to pass.
    const fresh = play.Board(props('endless', { family: { mode: 'solo', strength: 'gentle', names: ['Moko'] } }) as never) as unknown as El;
    expect(fresh.props.best).toBeNull();
  });

  it('gives the Helper words by level, straight from the words module too, and Free Play\'s promise no stars', () => {
    expect(CARGO_HELPER).toBe('Five hearts, slower falling, extra landing time and gentler tides. Same stars.');
    expect(cargoHelperFor(cargoLevel('w1-1'))).toBe(CARGO_HELPER);
    expect(cargoHelperFor(cargoLevel('w6-8'))).toBe(CARGO_HELPER);
    expect(cargoHelperFor(cargoLevel('learn-1'))).toBe(VOYAGE_HELPER);
    expect(cargoHelperFor('endless')).toBe(CARGO_FREE_PLAY_HELPER);
    expect(CARGO_FREE_PLAY_HELPER).not.toMatch(/Same stars/);
  });

  it('shows each later world\'s own note on the level map, and keeps the registry\'s for Picnic Harbor and Number Voyage', () => {
    for (const w of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
      const note = play.worldNote!(w);
      expect(note, w).toBe(cargoWorldNote(w));
      expect(note, w).toBeTruthy();
      expect(note, w).not.toBe(cargoWorlds.find((x) => x.id === w)!.detail);
    }
    for (const w of ['w1', 'learn'] as const) expect(play.worldNote!(w), w).toBeUndefined();
  });

  it('resets the test-build frame meter on the map', () => {
    meter.cargoTally().frames = 5;
    play.onMap!();
    expect(meter.cargoTally()).toEqual(meter.emptyTally());
  });
});

describe('served seeds', () => {
  it('maps start and retry entropy into each level\'s proved pool, reaching all eight seeds, and leaves Free Play free', () => {
    for (const level of play.levels) {
      const own = level as ReturnType<typeof cargoLevel>, pool = provedCargo.levels[level.id];
      expect(own.seeds, level.id).toBe(pool);
      expect(pool, level.id).toHaveLength(8);
      for (const e of [0, 1, 7, 8, 15, 2 ** 31, 2 ** 32 - 1, 123456789, -1, 3.7, NaN, Infinity]) expect(pool, `${level.id} ${e}`).toContain(cargoScoredSeed(own, e));
      const seen = new Set<number>();
      for (let e = 0; e < 8; e++) seen.add(cargoScoredSeed(own, 4096 * 8 + e));
      expect(seen.size, level.id).toBe(8);
    }
    for (const e of [0, 99, 2 ** 32 - 1, 2 ** 32 + 5]) expect(cargoScoredSeed('endless', e)).toBe(e >>> 0);
  });

  it('never serves an unproved seed: a level with no proved pool builds no level, and one with a pool serves only it', () => {
    // Every level has its pool, so the list builds all 56.
    expect(Object.keys(provedCargo.levels)).toEqual(allLevelIds);
    for (const id of ['learn-1', 'w2-1'] as const) expect(cargo3DLevel(cargoLevel(id), { levels: {} }), id).toBeNull();
    expect(cargoTarget('learn-1')).toBe(4);
    expect(cargo3DLevel(cargoLevel('learn-1'), { levels: { 'learn-1': [1, 2, 3] } })).toMatchObject({ id: 'learn-1', world: 'learn', target: 4, seeds: [1, 2, 3] });
    const w2 = cargo3DLevel(cargoLevel('w2-1'), { levels: { 'w2-1': [1, 2, 3] } })!;
    expect(w2).toMatchObject({ id: 'w2-1', world: 'w2', target: cargoTarget('w2-1'), seeds: [1, 2, 3] });
    expect(w2.goals).toEqual([`Send ${cargoTarget('w2-1')} canoes`, 'Need one wave rescue at most', 'Need no wave rescue']);
    expect(new Set(Array.from({ length: 64 }, (_, e) => cargoScoredSeed(w2, e * 7919)))).toEqual(new Set([1, 2, 3]));
    // Whatever pool proved.ts holds is what is served, with no other change.
    const level = cargo3DLevel(cargoLevel('w1-2'), { levels: { 'w1-2': [11, 22, 33] } })!;
    expect([0, 1, 2, 3].map((e) => cargoScoredSeed(level, e))).toEqual([11, 22, 33, 11]);
    expect(() => cargoLevel('w9-1' as never)).toThrow('Unknown cargo level');
  });
});

describe('the Pause sheet frame meter', () => {
  it('adds up drawn frames across restarts, counts frames slower than 33 ms, and starts again on the map', () => {
    meter.resetCargoTally();
    // Two rounds, each with its own board clock (a restart), feed the one tally.
    for (const round of [0, 1]) {
      const clock = new meter.FrameClock();
      let now = round * 10_000;
      for (const gap of [0, 16, 16, 40, 16]) clock.frame((now += gap), true);
      // Pause and the background break the chain: the long gap after them is never counted.
      clock.frame(now + 5, false);
      clock.frame((now += 3000), true);
      clock.frame((now += 50), true);
    }
    expect(meter.SLOW_MS).toBe(33);
    expect(meter.cargoTally()).toEqual({ frames: 10, slow: 4, ms: 2 * (16 + 16 + 40 + 16 + 50) });
    expect(meter.describeTally(meter.cargoTally()).text).toBe('0 s measured · 40.0% of frames slower than 33 ms (JS timing)');
    meter.resetCargoTally();
    expect(meter.cargoTally()).toEqual(meter.emptyTally());
  });
});

const VOYAGE_LEVELS = play.levels.filter((l) => l.world === 'learn');
/** What the shared screen writes for a cleared learning level: the warmup record and the practice note, exactly as ArcadeScreen does. */
function credit(save: Save, skill: string, config: Parameters<typeof applyWarmup>[2], round: string): Save {
  const after = applyWarmup(save, [{ skill, helped: false }], config, round);
  return { ...after, practiceNotes: recordPracticeNote(after.practiceNotes, skill, false) };
}

describe("Number Voyage's learning credit (CC1.13)", () => {
  it("credits each Number Voyage level's sum's skill, and every other level adding within 10, with the arcade's math practice", () => {
    const config = play.learningSkill(play.level('w1-1'))!.config;
    expect(config).toBeTruthy();
    for (const l of VOYAGE_LEVELS) expect(play.learningSkill(l), l.id).toEqual({ skill: voyageSkill(l.id), config });
    for (const l of play.levels.filter((l) => l.world !== 'learn')) expect(play.learningSkill(l), l.id).toEqual({ skill: 'num.add-within-10', config });
    expect(play.learningSkill(play.level('learn-2'))?.skill).toBe('num.add-within-10');
    expect(VOYAGE_LEVELS.map((l) => play.learningSkill(l)?.skill)).toEqual(VOYAGE_LEVELS.map((l) => voyageSkill(l.id)));
  });

  it("leaves a save's existing learn-2 credit under adding within 20 exactly as it was when learn-2 is cleared", () => {
    const now = play.learningSkill(play.level('learn-2'))!;
    // A save from a build before CC1.13: learn-2 cleared twice, credited to adding within 20.
    let save = credit(emptySave(), 'num.add-within-20', now.config, 'round-a');
    save = credit(save, 'num.add-within-20', now.config, 'round-b');
    expect(save.practiceNotes?.['num.add-within-20']).toEqual({ independent: 2, helped: 0 });
    const kept = JSON.stringify({ notes: save.practiceNotes?.['num.add-within-20'], learning: save.learning });
    // This build clears learn-2: the new credit goes to adding within 10, and the old entry is untouched.
    expect(now.skill).toBe('num.add-within-10');
    const next = credit(save, now.skill, now.config, 'round-c');
    expect(next.practiceNotes?.['num.add-within-10']).toEqual({ independent: 1, helped: 0 });
    expect(JSON.stringify({ notes: next.practiceNotes?.['num.add-within-20'], learning: next.learning })).toBe(kept);
    expect(Object.keys(next.practiceNotes ?? {}).sort()).toEqual(['num.add-within-10', 'num.add-within-20']);
  });
});
