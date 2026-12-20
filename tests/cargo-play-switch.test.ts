/**
 * CC1.06: Canoe Cargo's off switch (spec: "Off switch"). With CARGO_3D empty, every
 * world, Number Voyage and Free Play play today's 2D Canoe Cargo: today's levels, cards, goal lines,
 * Helper words, board and header, from today's own entry object. The tests switch worlds on by handing
 * withCargo3D a set of their own (this file empties the exported set as it loads): World 1 and Free Play then play the 3D
 * hold with their own cards, goal lines, header and served seeds, and every field decides level by
 * level, so a world left off keeps all of today's. CC1.17 ships the exported set holding every world, Number Voyage and
 * Endless (the gate build). The last tests load the app with the real switch, as it ships, and check every level.
 */
import { readFileSync } from 'node:fs';
import { Suspense } from 'react';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { arcadePlays, type ArcadePlay } from '../src/arcade/plays';
import type { ArcadeLevel, WorldId } from '../src/arcade/types';
import * as old from '../src/arcade/games/canoe-cargo/engine';
import { CargoBoard } from '../src/arcade/games/canoe-cargo/View';
import { CargoScene } from '../src/arcade/games/canoe-cargo/Art';
import { cargo3DLevel, cargoScoredSeed, playsCargo3D } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoLesson3D, withCargo3D } from '../src/arcade/games/canoe-cargo/play/entry';
import speechLines from '../scripts/arcade-speech.json';
import { CargoPauseExtra, LazyCargoBoard3D } from '../src/arcade/games/canoe-cargo/play/lazy';
import * as meter from '../src/arcade/games/canoe-cargo/play/meter';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { cargoTarget, VOYAGE_SUMS, voyageSkill } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { recordPracticeNote } from '../src/practice/notes';
import { applyWarmup } from '../src/state/warmupAction';
import { emptySave, type Save } from '../src/state/validation';
import {
  CARGO_FREE_PLAY_HELPER,
  CARGO_HELPER,
  CARGO_HELPER_2D,
  CARGO_TEACHING,
  cargoGoal,
  cargoHelperFor,
  VOYAGE_HELPER,
  VOYAGE_SPEECH,
  VOYAGE_START_SPEECH,
  VOYAGE_TEACHING,
} from '../src/arcade/games/canoe-cargo/play/words';
import { cargoShipped, restoreCargoSwitch } from './helpers/cargo-switch';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: function CargoBoard() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));
// Today's 2D entry is what these tests compare against, so the switch is emptied before the play entries are built. The
// worlds it shipped with are kept in `cargoShipped` for the test that pins them.
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
afterAll(restoreCargoSwitch);

type El = { type: unknown; props: Record<string, unknown> };
type On = ReadonlySet<WorldId | 'endless'>;
const today = arcadePlays['canoe-cargo'];
/** The gate build's set: all six worlds, Number Voyage and Endless. */
const GATE = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
const switched = (...on: (WorldId | 'endless')[]) => ({ on: new Set(on) as On, play: withCargo3D(today, new Set(on)) });

const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 3141592653, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 797, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Tavi', 'Moko'] },
  scores: [{ game: 'canoe-cargo', name: 'Tavi', score: 1250 }, { game: 'crab-crossing', name: 'Moko', score: 999 }], ...over,
});
/** Today's 2D board exactly as plays.tsx rendered it before the switch existed. */
function expectOldBoard(play: ArcadePlay, level: ArcadeLevel | 'endless', helper = false) {
  const p = props(level, { helper }), el = play.Board(p as never) as unknown as El;
  expect(el.type).toBe(CargoBoard);
  const initial = old.createCargo(level === 'endless' ? level : old.cargoLevel(level.id), p.seed, helper);
  expect(el.props).toEqual({ width: 390, height: 797, initial, active: true, helper, outfit: 'sunhat', onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, debug: false });
}
const TODAY_GOAL = 'Pack full rows. Send the cargo sailing.';
const TODAY_SUM = 'Pack a row that makes the sum.';
const VIEW = { width: 390, height: 844, players: 1 as const };
const ALL = [...old.cargoLevels, 'endless' as const];
/** Today's entry: exactly the 2D fields it had before the switch existed. */
const ENTRY_KEYS = ['Board', 'Scene', 'clearedTitle', 'goal', 'helperDetail', 'learningSkill', 'level', 'levels', 'speech', 'startSpeech'];
/** ArcadePlay fields Canoe Cargo has never set. */
const ABSENT = ['Teach', 'teachingDetail', 'ownLesson', 'familyMatch', 'worldNote', 'heroWithIslander', 'islanderAlone', 'PauseExtra', 'onMap', 'headerMode'] as const;
/**
 * The fields withCargo3D swaps when a world is on, each deciding by level, the two spoken intros included: the screen
 * passes them the level too (see the comment at `speech` in play/entry.tsx).
 */
const SWAPPED = [
  'Board', 'PauseExtra', 'Teach', 'goal', 'headerMode', 'helperDetail', 'heroWithIslander', 'level', 'levels', 'onMap', 'ownLesson', 'speech',
  'startSpeech', 'teachingDetail', 'worldNote',
];

/** Helper's words as the shared screen asks for them: Number Voyage or not, and the level. */
const helperOf = (play: ArcadePlay, learning: boolean, level?: ArcadeLevel | 'endless') =>
  typeof play.helperDetail === 'function' ? play.helperDetail(learning, level) : play.helperDetail;

/** One level (or Free Play) gets every one of today's fields from the switched entry. */
function expectToday(play: ArcadePlay, level: ArcadeLevel | 'endless') {
  const name = level === 'endless' ? level : level.id;
  if (level !== 'endless') {
    expect(play.level(level.id), name).toBe(old.cargoLevel(level.id));
    expect(play.levels.find((l) => l.id === level.id), name).toBe(old.cargoLevel(level.id));
  }
  expect(play.goal!(level, false), name).toBe(level !== 'endless' && level.world === 'learn' ? TODAY_SUM : TODAY_GOAL);
  expect(play.headerMode!(level, VIEW), name).toBeUndefined();
  expect(play.headerMode!(level, { width: 844, height: 390, players: 1 }), name).toBeUndefined();
  expect((play.PauseExtra as (p: { level: ArcadeLevel | 'endless' }) => unknown)({ level }), name).toBeNull();
  for (const learning of [false, true]) expect(helperOf(play, learning, level), name).toBe(CARGO_HELPER_2D);
  // "Show me" is the screen's built-in lesson, today's CargoTeaching, with no words of the game's own under it.
  expect(play.ownLesson!(level), name).toBe(false);
  for (const learning of [false, true]) expect(play.teachingDetail!(learning, false, level), name).toBe('');
  expectOldBoard(play, level);
  expectOldBoard(play, level, true);
}

describe('(a) with CARGO_3D empty (the off-switch test)', () => {
  it('ships with every world, Number Voyage and Endless switched on (the gate build)', () => {
    expect(cargoShipped.worlds).toEqual(GATE);
    // Every world the level list has, and Endless: nothing is left on the 2D board.
    expect(new Set(cargoShipped.worlds)).toEqual(new Set([...today.levels.map((l) => l.world), 'endless']));
    // The set lives in play/switch.ts (CC1.09 review) and choose.ts re-exports that same set.
    expect(readFileSync('src/arcade/games/canoe-cargo/play/switch.ts', 'utf8')).toMatch(/export const CARGO_3D: Cargo3DSwitch = new Set<WorldId \| 'endless'>\(\['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'\]\);/);
    expect(readFileSync('src/arcade/games/canoe-cargo/play/choose.ts', 'utf8')).toMatch(/export \{ CARGO_3D, type Cargo3DSwitch \};/);
  });

  it('keeps the switch in play/switch.ts, which loads nothing at run time, and audio reads it from there', () => {
    const source = readFileSync('src/arcade/games/canoe-cargo/play/switch.ts', 'utf8');
    const imports = source.split('\n').filter((line) => /^\s*(import|export)\b.*\bfrom\b|^\s*import\s*['"]|\brequire\(|\bimport\(/.test(line));
    // Its only import is the type of a world id, which the compiler drops.
    expect(imports).toEqual(["import type { WorldId } from '../../../types';"]);
    expect(readFileSync('src/arcade/audio.ts', 'utf8')).toMatch(/import \{ CARGO_3D \} from "\.\/games\/canoe-cargo\/play\/switch";/);
  });

  it('withCargo3D returns today\'s own entry object, unchanged', () => {
    const entry = { ...today };
    expect(withCargo3D(entry)).toBe(entry);
    expect(withCargo3D(entry, new Set())).toBe(entry);
    expect(withCargo3D(entry).helperDetail).toBe(today.helperDetail);
    for (const level of ALL) expect(helperOf(withCargo3D(entry), false, level)).toBe(CARGO_HELPER_2D);
    expect(entry).toEqual(today);
  });

  it('keeps today\'s whole entry: every ArcadePlay field, each one checked against today\'s', () => {
    expect(Object.keys(today).sort()).toEqual(ENTRY_KEYS);
    for (const key of ABSENT) expect(today[key], key).toBeUndefined();
    expect(today.clearedTitle).toBe('Cargo away, captain!');
    expect(today.helperDetail).toBe(CARGO_HELPER_2D);
    expect(today.levels).toBe(old.cargoLevels);
    expect(today.level).toBe(old.cargoLevel);
    expect([false, true].map((l) => today.speech(l))).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum']);
    expect([false, true].map((l) => today.speech(l, true))).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum']);
    expect([false, true].map((l) => today.startSpeech!(l))).toEqual(['arcade-cargo-goal', 'arcade-cargo-sum-goal']);
    for (const world of ['w1', 'w4', 'learn'] as const) {
      const el = (today.Scene as unknown as (p: { world: string }) => El)({ world });
      expect(el.type).toBe(CargoScene);
      expect(el.props).toEqual({ world });
    }
    for (const level of today.levels) {
      const sum = old.cargoLevel(level.id).targetSum ?? 10;
      expect(today.learningSkill(level), level.id).toEqual({ skill: `num.add-within-${sum <= 10 ? 10 : sum <= 20 ? 20 : 100}`, config: expect.anything() });
    }
    for (const level of ALL) {
      for (const together of [false, true]) expect(today.goal!(level, together)).toBe(level !== 'endless' && level.world === 'learn' ? TODAY_SUM : TODAY_GOAL);
    }
  });

  it('keeps every world\'s and Number Voyage\'s levels, names and cards, with their bundle-count goals', () => {
    expect(today.levels).toBe(old.cargoLevels);
    expect(today.level).toBe(old.cargoLevel);
    for (const level of today.levels) {
      expect(playsCargo3D(level), level.id).toBe(false);
      expect(level.goals[1], level.id).toMatch(/loads or fewer/);
      expect(today.goal!(level, false), level.id).toBe(level.world === 'learn' ? TODAY_SUM : TODAY_GOAL);
    }
    expect(today.goal!('endless', false)).toBe(TODAY_GOAL);
  });

  it('keeps today\'s Helper words, speech, header and Pause sheet', () => {
    expect(today.helperDetail).toBe(CARGO_HELPER_2D);
    expect(today.speech(false)).toBe('arcade-cargo-intro');
    expect(today.speech(true)).toBe('arcade-cargo-sum');
    expect(today.startSpeech!(false)).toBe('arcade-cargo-goal');
    expect(today.startSpeech!(true)).toBe('arcade-cargo-sum-goal');
    // No mode: the shared screen keeps today's non-overlaid header above the board.
    expect(today.headerMode).toBeUndefined();
    expect(today.PauseExtra).toBeUndefined();
    expect(today.onMap).toBeUndefined();
  });

  it('plays today\'s 2D board, engine and props on every world, Number Voyage and Free Play', () => {
    for (const level of ALL) {
      expectOldBoard(today, level);
      expectOldBoard(today, level, true);
    }
  });

  it('leaves the shared screen untouched: its header, seeds and Pause know nothing of Canoe Cargo', () => {
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    expect(screen).not.toMatch(/cargo/i);
    // start() still makes raw round entropy; the cargo board maps it to a proved seed itself.
    expect(screen).toContain('const nextSeed = Math.floor(Math.random() * 0x100000000);');
  });
});

describe('(b) mixed switch: every swapped field decides level by level', () => {
  it('swaps only the fields that decide per level, and passes every other field through as today\'s own', () => {
    for (const on of [['w1'], ['endless'], ['w1', 'endless']] as (WorldId | 'endless')[][]) {
      const { play } = switched(...on);
      const keys = [...new Set([...Object.keys(today), ...Object.keys(play)])].sort() as (keyof ArcadePlay)[];
      // Free Play in 3D also asks the shared screen to show its own Free Play Helper line (CC1.15).
      const swapped = on.includes('endless') ? [...SWAPPED, 'helperDetailInFreePlay'].sort() : SWAPPED;
      expect(keys.filter((k) => play[k] !== today[k])).toEqual(swapped);
      // speech, startSpeech, helperDetail, Scene, Teach, teachingDetail, learningSkill and the rest.
      for (const key of keys.filter((k) => !swapped.includes(k))) expect(play[key], key).toBe(today[key]);
      expect(play.helperDetailInFreePlay, on.join()).toBe(on.includes('endless') ? true : undefined);
    }
  });

  it('with only World 1 on, a World 1 level plays 3D while World 2, Number Voyage and Free Play keep all of today\'s', () => {
    const { on, play } = switched('w1');
    const w1 = play.level('w1-3');
    expect(playsCargo3D(w1, on)).toBe(true);
    expect(w1).toEqual(cargo3DLevel(old.cargoLevel('w1-3'), on));
    expect(play.headerMode!(w1, VIEW)).toBe('controls');
    expect((play.Board(props(w1) as never) as unknown as El).type).toBe(LazyCargoBoard3D);
    for (const level of [old.cargoLevel('w2-3'), old.cargoLevel('w6-8'), old.cargoLevel('learn-2'), 'endless' as const]) expectToday(play, level);
  });

  it('with only Free Play on, Free Play plays 3D while every world and Number Voyage keep all of today\'s', () => {
    const { play } = switched('endless');
    expect(play.headerMode!('endless', VIEW)).toBe('controls');
    expect(play.goal!('endless', false)).toBe(cargoGoal('endless'));
    expect((play.Board(props('endless') as never) as unknown as El).type).toBe(LazyCargoBoard3D);
    expect(play.levels).toEqual(old.cargoLevels);
    for (const level of old.cargoLevels) expectToday(play, level);
  });

  it('with World 1 and Free Play on, Worlds 2 to 6 and Number Voyage keep all of today\'s', () => {
    const { play } = switched('w1', 'endless');
    for (const level of old.cargoLevels.filter((l) => l.world !== 'w1')) expectToday(play, level);
  });

  it('gives a switched-on level the 3D Helper words, and every other level, Number Voyage and Free Play today\'s', () => {
    const { play } = switched('w1');
    for (const id of ['w1-1', 'w1-8'] as const) {
      expect(helperOf(play, false, play.level(id))).toBe('Five hearts, slower falling, extra landing time and gentler tides. Same stars.');
      expect(helperOf(play, false, play.level(id))).toBe(CARGO_HELPER);
    }
    for (const level of [play.level('w2-1'), play.level('w6-8'), play.level('learn-1'), 'endless' as const]) {
      expect(helperOf(play, level !== 'endless' && level.world === 'learn', level), level === 'endless' ? level : level.id).toBe(CARGO_HELPER_2D);
    }
    // Asked with no level (an older caller), the words are today's.
    expect(helperOf(play, false)).toBe(CARGO_HELPER_2D);
    // With Free Play on too, Free Play gets the 3D Helper's own Free Play words, which promise no stars (CC1.15).
    expect(helperOf(switched('w1', 'endless').play, false, 'endless')).toBe(CARGO_FREE_PLAY_HELPER);
    expect(CARGO_FREE_PLAY_HELPER).not.toMatch(/Same stars/);
    // The same choice, straight from the words module.
    const on = new Set<WorldId | 'endless'>(['w1', 'endless']);
    expect(cargoHelperFor(old.cargoLevel('w1-1'), on)).toBe(CARGO_HELPER);
    for (const id of ['w2-1', 'learn-1'] as const) expect(cargoHelperFor(old.cargoLevel(id), on)).toBe(CARGO_HELPER_2D);
    expect(cargoHelperFor(old.cargoLevel('w1-1'))).toBe(CARGO_HELPER_2D);
  });

  it('keeps a world off until its own name is in the set', () => {
    const { on, play } = switched('endless');
    expect(playsCargo3D('endless', on)).toBe(true);
    expect(playsCargo3D(old.cargoLevel('w1-1'), on)).toBe(false);
    expect(play.level('w1-1')).toBe(old.cargoLevel('w1-1'));
  });

  it('pictures the Islander with Poko (heroWithIslander) for exactly the worlds that play the 3D hold, decided world by world', () => {
    const worlds = [...new Set(today.levels.map((l) => l.world)), 'endless' as const];
    for (const on of [['w1'], ['endless'], ['learn'], ['w1', 'endless'], ['w3', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
      const { play } = switched(...on);
      for (const world of worlds) expect(play.heroWithIslander!(world), `${on.join('+')} ${world}`).toBe(on.includes(world));
    }
  });
});

describe('(b) Show me and the spoken intros, with a mixed switch (CC1.16)', () => {
  const teach = (play: ArcadePlay, level: ArcadeLevel | 'endless' | undefined, active = true) =>
    (play.Teach as unknown as (p: object) => El | null)({ learning: level !== undefined && level !== 'endless' && level.world === 'learn', together: false, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active, level });

  it('(b) plays the real 3D lesson under Show me only for a level that plays in 3D, and keeps the built-in lesson for every other level', () => {
    for (const on of [['w1'], ['learn'], ['endless'], ['w3', 'learn'], ['w1', 'w2', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
      const { on: set, play } = switched(...on);
      for (const level of [...play.levels, 'endless' as const]) {
        const name = `${on.join('+')} ${level === 'endless' ? level : level.id}`, voyage = level !== 'endless' && level.world === 'learn';
        const three = playsCargo3D(level, set);
        expect(three, name).toBe(level === 'endless' ? on.includes('endless') : on.includes(level.world));
        // ownLesson says which lesson the screen shows: the game's own inside the shared frame, or today's CargoTeaching.
        expect(play.ownLesson!(level), name).toBe(three);
        for (const together of [false, true]) {
          expect(play.teachingDetail!(voyage, together, level), name).toBe(three ? (voyage ? VOYAGE_TEACHING : CARGO_TEACHING) : '');
        }
        if (!three) {
          expect(teach(play, level), name).toBeNull();
          continue;
        }
        for (const active of [true, false]) {
          const el = teach(play, level, active)!;
          expect(el.type, name).toBe(Suspense);
          const lesson = el.props.children as El;
          expect(lesson.type, name).toBe(CargoLesson3D);
          expect(lesson.props, name).toEqual({ learning: voyage, sum: voyage ? VOYAGE_SUMS[(level as ArcadeLevel).index - 1] : undefined, outfit: 'sunhat', active, goal: 'Goal' });
        }
      }
      // With no level, the words are today's (none) and there is no lesson of the game's own.
      expect(play.teachingDetail!(false, false, undefined)).toBe('');
      expect(teach(play, undefined)).toBeNull();
    }
  });

  it('(b) speaks each level\'s own lines: the 3D lines for a level that plays in 3D, Number Voyage\'s for its 3D levels, and today\'s for every other level and for no level', () => {
    // The keys are written out here, so this file pins them by value, as tests/arcade-speech-keys.test.ts does for every other game.
    for (const on of [['w1'], ['w6'], ['endless'], ['learn'], ['w1', 'endless'], ['w1', 'learn'], ['w1', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
      const { play } = switched(...on), name = on.join('+');
      for (const level of [...play.levels, 'endless' as const]) {
        const three = on.includes(level === 'endless' ? 'endless' : level.world);
        const voyage = level !== 'endless' && level.world === 'learn', id = `${name} ${level === 'endless' ? level : level.id}`;
        // The screen passes the level as the third argument to both, as it does for the start line (#360).
        const start = play.startSpeech as (learning: boolean, together?: boolean, level?: ArcadeLevel | 'endless') => string;
        for (const learning of [false, true]) for (const together of [false, true]) {
          const at = `${id} ${learning},${together}`;
          expect(play.speech(learning, together, level), at).toBe(three ? (voyage ? 'arcade-cargo-sum-3d' : 'arcade-cargo-intro-3d') : learning ? 'arcade-cargo-sum' : 'arcade-cargo-intro');
          expect(start(learning, together, level), at).toBe(three ? (voyage ? 'arcade-cargo-sum-goal-3d' : 'arcade-cargo-goal-3d') : learning ? 'arcade-cargo-sum-goal' : 'arcade-cargo-goal');
        }
        expect(speechLines, id).toHaveProperty(play.speech(voyage, false, level));
        expect(speechLines, id).toHaveProperty(start(voyage, false, level));
      }
      // With no level, as an entry that asks with two arguments does, the lines are today's.
      for (const together of [false, true]) {
        expect([false, true].map((learning) => play.speech(learning, together)), name).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum']);
        expect([false, true].map((learning) => play.speech(learning, together, undefined)), name).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum']);
        expect([false, true].map((learning) => (play.startSpeech as (learning: boolean, together?: boolean, level?: ArcadeLevel | 'endless') => string)(learning, together, undefined)), name).toEqual(['arcade-cargo-goal', 'arcade-cargo-sum-goal']);
      }
      expect([false, true].map((learning) => play.startSpeech!(learning)), name).toEqual(['arcade-cargo-goal', 'arcade-cargo-sum-goal']);
    }
  });
});

describe('with World 1 and Free Play switched on in a test', () => {
  it('gives World 1 hearts-based cards with no bundle count and its own goal lines', () => {
    const { play } = switched('w1', 'endless');
    expect(play.levels.map((l) => l.id)).toEqual(old.cargoLevels.map((l) => l.id));
    for (const level of play.levels.filter((l) => l.world === 'w1')) {
      const target = (level as unknown as { target: number }).target;
      expect(level.name).toBe(old.cargoLevel(level.id).name);
      expect(level.goals).toEqual([`Send ${target} canoes`, 'Need one wave rescue at most', 'Need no wave rescue']);
      expect(level.goals.join(' ')).not.toMatch(/loads|bundles/);
      expect(play.level(level.id)).toEqual(level);
      expect(play.goal!(level, false)).toBe(`Pack full rows. Send ${target} canoes sailing.`);
    }
    expect(play.level('w1-1').goals[0]).toBe('Send 4 canoes');
    expect(play.level('w1-8').goals[0]).toBe('Send 7 canoes');
    expect(play.goal!('endless', false)).toBe('Pack full rows and keep your hearts. How far can you sail?');
  });

  it('uses the "controls" header for the 3D hold in portrait and landscape', () => {
    const { play } = switched('w1', 'endless');
    for (const level of [play.level('w1-1'), play.level('w1-8'), 'endless' as const]) {
      expect(play.headerMode!(level, VIEW)).toBe('controls');
      expect(play.headerMode!(level, { width: 844, height: 390, players: 1 })).toBe('controls');
    }
  });

  it('plays the 3D board on World 1 and Free Play, with the round entropy, the name\'s best, the bar\'s height and Pause', () => {
    const { on, play } = switched('w1', 'endless');
    const onPause = () => {};
    for (const level of [play.level('w1-1'), play.level('w1-8'), 'endless' as const]) {
      const p = props(level, { overlayTop: 48, atmosphere: { timeOfDay: 'sunset', weather: 'rain' }, onPause });
      const el = play.Board(p as never) as unknown as El;
      expect(el.type).toBe(LazyCargoBoard3D);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : cargo3DLevel(level, on), seed: p.seed, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'sunset', weather: 'rain' }, best: level === 'endless' ? 1250 : null,
        onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 797, onPause,
        // The harbors the round shows (CC1.12): World 1's own, or Free Play's cycle, which stays in Picnic Harbor with only World 1 on.
        scenery: ['w1'],
      });
    }
    // The chosen name has no saved Free Play score: nothing to pass.
    const fresh = play.Board(props('endless', { family: { mode: 'solo', strength: 'gentle', names: ['Moko'] } }) as never) as unknown as El;
    expect(fresh.props.best).toBeNull();
  });

  it('shows the test-build frame meter on the Pause sheet of a 3D round only, and resets it on the map', () => {
    const { on, play } = switched('w1', 'endless');
    const Extra = play.PauseExtra as (p: { level: ArcadeLevel | 'endless' }) => El | null;
    for (const level of [play.level('w1-4'), 'endless' as const]) {
      const el = Extra({ level })!;
      expect(el.type).toBe(CargoPauseExtra);
      expect(el.props).toEqual({ level, on });
    }
    expect(Extra({ level: play.level('w2-4') })).toBeNull();
    meter.cargoTally().frames = 5;
    play.onMap!();
    expect(meter.cargoTally()).toEqual(meter.emptyTally());
  });
});

describe('served seeds', () => {
  it('maps start and retry entropy into each World 1 level\'s proved pool, reaching all eight seeds, and leaves Free Play free', () => {
    const on = new Set(['w1', 'endless'] as const);
    for (let n = 1; n <= 8; n++) {
      const level = cargo3DLevel(old.cargoLevel(`w1-${n}` as const), on)!;
      const pool = provedCargo.levels[level.id];
      expect(level.seeds).toBe(pool);
      expect(pool).toHaveLength(8);
      for (const e of [0, 1, 7, 8, 15, 2 ** 31, 2 ** 32 - 1, 123456789, -1, 3.7, NaN, Infinity]) expect(pool, `${level.id} ${e}`).toContain(cargoScoredSeed(level, e));
      const seen = new Set<number>();
      for (let e = 0; e < 8; e++) seen.add(cargoScoredSeed(level, 4096 * 8 + e));
      expect(seen.size).toBe(8);
    }
    for (const e of [0, 99, 2 ** 32 - 1, 2 ** 32 + 5]) expect(cargoScoredSeed('endless', e)).toBe(e >>> 0);
  });

  it('never serves an unproved seed: a switched-on world with no proved pool or no canoe target keeps today\'s board', () => {
    const all = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const);
    for (const level of old.cargoLevels) expect(cargo3DLevel(level, all) === null, level.id).toBe(!(level.id in provedCargo.levels));
    // Number Voyage has its canoe targets since CC1.13: with no proved pool it keeps today's board, with one it serves only that pool.
    expect(cargoTarget('learn-1')).toBe(4);
    expect(cargo3DLevel(old.cargoLevel('learn-1'), all, { levels: {} })).toBeNull();
    expect(cargo3DLevel(old.cargoLevel('learn-1'), all, { levels: { 'learn-1': [1, 2, 3] } })).toMatchObject({ id: 'learn-1', world: 'learn', target: 4, seeds: [1, 2, 3] });
    // A target but no proved pool keeps today's board too.
    expect(cargoTarget('w2-1')).not.toBeNull();
    expect(cargo3DLevel(old.cargoLevel('w2-1'), all, { levels: {} })).toBeNull();
    // World 2 has its canoe target since CC1.07: with a proved pool it builds, and serves only that pool.
    const w2 = cargo3DLevel(old.cargoLevel('w2-1'), all, { levels: { 'w2-1': [1, 2, 3] } })!;
    expect(w2).toMatchObject({ id: 'w2-1', world: 'w2', target: cargoTarget('w2-1'), seeds: [1, 2, 3] });
    expect(w2.goals).toEqual([`Send ${cargoTarget('w2-1')} canoes`, 'Need one wave rescue at most', 'Need no wave rescue']);
    expect(new Set(Array.from({ length: 64 }, (_, e) => cargoScoredSeed(w2, e * 7919)))).toEqual(new Set([1, 2, 3]));
    // Whatever pool proved.ts holds is what is served, with no other change.
    const level = cargo3DLevel(old.cargoLevel('w1-2'), all, { levels: { 'w1-2': [11, 22, 33] } })!;
    expect([0, 1, 2, 3].map((e) => cargoScoredSeed(level, e))).toEqual([11, 22, 33, 11]);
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

// CC1.13: Number Voyage's learning credit moves to its new sums only behind the switch.
const VOYAGE_LEVELS = today.levels.filter((l) => l.world === 'learn');
/** What the shared screen writes for a cleared learning level: the warmup record and the practice note, exactly as ArcadeScreen does. */
function credit(save: Save, skill: string, config: Parameters<typeof applyWarmup>[2], round: string): Save {
  const after = applyWarmup(save, [{ skill, helped: false }], config, round);
  return { ...after, practiceNotes: recordPracticeNote(after.practiceNotes, skill, false) };
}

describe("Number Voyage's learning credit, behind the off switch", () => {
  it("ships the new credit: the app ships with Number Voyage on, so every one of its levels credits its new sum's skill", () => {
    // `cargoShipped` holds what the app ships; this file's own switch is emptied as it loads.
    expect(cargoShipped.worlds).not.toBeNull();
    expect(cargoShipped.worlds).toContain('learn');
    const ships = withCargo3D(today, new Set(cargoShipped.worlds as (WorldId | 'endless')[]));
    for (const l of VOYAGE_LEVELS) {
      expect(ships.learningSkill(ships.level(l.id))?.skill, l.id).toBe(voyageSkill(l.id));
      // Only the skill moves: the practice settings are today's.
      expect(ships.learningSkill(ships.level(l.id))?.config, l.id).toEqual(today.learningSkill(l)?.config);
    }
    // Every other world's level keeps today's credit.
    for (const l of today.levels.filter((l) => l.world !== 'learn')) expect(ships.learningSkill(ships.level(l.id)), l.id).toEqual(today.learningSkill(l));
    // Today's 2D sums are 9, 12, 15, 18, 12, 15, 18 and 21, so learn-2 credits adding within 20.
    expect(VOYAGE_LEVELS.map((l) => today.learningSkill(l)?.skill)).toEqual([
      "num.add-within-10",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-100",
    ]);
  });

  it('moves to the new sums only when "learn" is switched on: learn-2 then credits adding within 10', () => {
    const { play: on } = switched("learn");
    const levels = VOYAGE_LEVELS.map((l) => on.level(l.id));
    for (const level of levels) expect(playsCargo3D(level, new Set(["learn"]))).toBe(true);
    expect(levels.map((l) => on.learningSkill(l)?.skill)).toEqual(VOYAGE_LEVELS.map((l) => voyageSkill(l.id)));
    expect(on.learningSkill(on.level("learn-2"))?.skill).toBe("num.add-within-10");
    // Only the skill changes: the practice settings are today's.
    for (const l of VOYAGE_LEVELS) expect(on.learningSkill(on.level(l.id))?.config).toEqual(today.learningSkill(l)?.config);
    // The level object today's screen still holds (a 2D card) is read by its id, so it gets the same answer.
    expect(on.learningSkill(VOYAGE_LEVELS[1])?.skill).toBe("num.add-within-10");
  });

  it('with "learn" on beside World 1, swaps learningSkill too, and every non-Voyage level passes today\'s credit through', () => {
    const { on, play } = switched("w1", "learn");
    const keys = [...new Set([...Object.keys(today), ...Object.keys(play)])].sort() as (keyof ArcadePlay)[];
    expect(keys.filter((k) => play[k] !== today[k])).toEqual([...SWAPPED, "learningSkill"].sort());
    for (const key of keys.filter((k) => !SWAPPED.includes(k) && k !== "learningSkill")) expect(play[key], key).toBe(today[key]);
    for (const level of today.levels) {
      const credit = play.learningSkill(play.level(level.id));
      if (level.id.startsWith("learn-")) expect(credit?.skill, level.id).toBe(voyageSkill(level.id));
      else expect(credit, level.id).toEqual(today.learningSkill(level));
    }
    // A World 1 level plays 3D, and its credit is still today's.
    expect(playsCargo3D(play.level("w1-1"), on)).toBe(true);
    expect(play.learningSkill(play.level("w1-1"))).toEqual(today.learningSkill(today.level("w1-1")));
  });

  it("keeps today's credit for every Number Voyage level while any other world is switched on, and for every other world's level", () => {
    for (const worlds of [["w1"], ["w1", "endless"], ["w1", "w2", "w3", "w4", "w5", "w6", "endless"]] as (WorldId | "endless")[][]) {
      const { play } = switched(...worlds);
      for (const level of today.levels) expect(play.learningSkill(play.level(level.id)), `${worlds} ${level.id}`).toEqual(today.learningSkill(level));
    }
  });

  it("leaves a save's existing learn-2 credit under adding within 20 exactly as it was when a 3D learn-2 is cleared", () => {
    const { play: on } = switched("learn"),
      before2D = today.learningSkill(today.level("learn-2"))!,
      after3D = on.learningSkill(on.level("learn-2"))!;
    expect([before2D.skill, after3D.skill]).toEqual(["num.add-within-20", "num.add-within-10"]);
    // A save from today's build: learn-2 cleared twice, credited to adding within 20.
    let save = credit(emptySave(), before2D.skill, before2D.config, "round-a");
    save = credit(save, before2D.skill, before2D.config, "round-b");
    expect(save.practiceNotes?.["num.add-within-20"]).toEqual({ independent: 2, helped: 0 });
    const kept = JSON.stringify({ notes: save.practiceNotes?.["num.add-within-20"], learning: save.learning });
    // The new build clears the 3D learn-2: the new credit goes to adding within 10, and the old entry is untouched.
    const next = credit(save, after3D.skill, after3D.config, "round-c");
    expect(next.practiceNotes?.["num.add-within-10"]).toEqual({ independent: 1, helped: 0 });
    expect(JSON.stringify({ notes: next.practiceNotes?.["num.add-within-20"], learning: next.learning })).toBe(kept);
    expect(Object.keys(next.practiceNotes ?? {}).sort()).toEqual(["num.add-within-10", "num.add-within-20"]);
  });
});

// This block runs last in the file: it reloads the app's modules with the real switch, so it must not come before a test
// that reads the modules this file loaded at the top.
describe('as it ships, loaded with the real switch (CC1.17)', () => {
  it('plays every arcade level, every Number Voyage level and Endless in 3D, with their own cards, goals, seeds, lessons, headers, notes, intros and Pause sheet', async () => {
    vi.doUnmock('../src/arcade/games/canoe-cargo/play/switch');
    vi.resetModules();
    const sw = await import('../src/arcade/games/canoe-cargo/play/switch');
    expect([...sw.CARGO_3D]).toEqual(GATE);
    // Everything below comes from the same fresh load, so each part can be compared by identity.
    const shipped = (await import('../src/arcade/plays')).arcadePlays['canoe-cargo'];
    const lazy = await import('../src/arcade/games/canoe-cargo/play/lazy');
    const entry = await import('../src/arcade/games/canoe-cargo/play/entry');
    const choose = await import('../src/arcade/games/canoe-cargo/play/choose');
    const notes = await import('../src/arcade/games/canoe-cargo/play/notes');
    const { cargoWorlds } = await import('../src/arcade/registry');
    const pace = await import('../src/arcade/games/canoe-cargo/cargo/pace');
    expect(shipped).not.toBe(today);
    const extra = (level: ArcadeLevel | 'endless') => (shipped.PauseExtra as unknown as (p: object) => El | null)({ level });
    const teach = (level: ArcadeLevel | 'endless') => (shipped.Teach as unknown as (p: object) => El | null)({ learning: level !== 'endless' && level.world === 'learn', together: false, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active: true, level });
    const start = shipped.startSpeech as (learning: boolean, together?: boolean, level?: ArcadeLevel | 'endless') => string;
    const seen = { arcade: 0, voyage: [] as string[] };
    for (const level of [...shipped.levels, 'endless' as const]) {
      const id = level === 'endless' ? level : level.id, voyage = level !== 'endless' && level.world === 'learn';
      // The 3D board under the slim "controls" bar, with the Pause sheet's controls and meter, and the real-engine lesson.
      const board = shipped.Board(props(level) as never) as unknown as El;
      expect(board.type, id).toBe(lazy.LazyCargoBoard3D);
      expect(shipped.headerMode!(level, VIEW), id).toBe('controls');
      expect(shipped.headerMode!(level, { width: 844, height: 390, players: 1 }), id).toBe('controls');
      // CargoPauseExtra holds "Show buttons", "Drag feel" and the frame meter (play/pauseControls.tsx).
      expect(extra(level)!.type, id).toBe(lazy.CargoPauseExtra);
      expect(extra(level)!.props, id).toEqual({ level, on: sw.CARGO_3D });
      expect(shipped.ownLesson!(level), id).toBe(true);
      const lesson = teach(level)!.props.children as El;
      expect(lesson.type, id).toBe(entry.CargoLesson3D);
      expect(lesson.props.learning, id).toBe(voyage);
      // Number Voyage's lesson makes the level's own sum; the arcade's has none.
      expect(lesson.props.sum, id).toBe(voyage ? pace.voyageSum(id as never) : undefined);
      expect(shipped.teachingDetail!(voyage, false, level), id).toBe(voyage ? VOYAGE_TEACHING : CARGO_TEACHING);
      expect(shipped.speech(voyage, false, level), id).toBe(voyage ? VOYAGE_SPEECH : 'arcade-cargo-intro-3d');
      expect(start(voyage, false, level), id).toBe(voyage ? VOYAGE_START_SPEECH : 'arcade-cargo-goal-3d');
      expect(helperOf(shipped, voyage, level), id).toBe(level === 'endless' ? CARGO_FREE_PLAY_HELPER : voyage ? VOYAGE_HELPER : CARGO_HELPER);
      if (level === 'endless') {
        expect(shipped.goal!(level, false)).toBe(cargoGoal('endless'));
        // Free Play moves through all six worlds' harbors.
        expect(board.props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
        continue;
      }
      // The level's own card: today's id and name, its canoe target and its proved seeds, served from that pool.
      const own = choose.cargo3DLevel(level, sw.CARGO_3D)!;
      expect(level, id).toEqual(own);
      expect(level.name, id).toBe(old.cargoLevel(level.id).name);
      expect(shipped.level(level.id), id).toEqual(own);
      expect(board.props.level, id).toEqual(own);
      expect(board.props.scenery, id).toEqual([voyage ? 'w1' : level.world]);
      expect(own.seeds, id).toEqual(provedCargo.levels[id]);
      expect(own.seeds.length, id).toBeGreaterThan(0);
      expect(own.seeds, id).toContain(choose.cargoScoredSeed(own, 3141592653));
      expect(shipped.goal!(level, false), id).toBe(cargoGoal(own));
      if (voyage) {
        seen.voyage.push(id);
        // Number Voyage's goals never mention hearts.
        expect(level.goals, id).toEqual(choose.voyageGoals(cargoTarget(id as never)!, pace.voyageSum(id as never)));
      } else {
        seen.arcade++;
        // Stars come from hearts kept, so the card counts wave rescues and never bundles.
        expect(level.goals.slice(1), id).toEqual(['Need one wave rescue at most', 'Need no wave rescue']);
      }
    }
    expect(seen).toEqual({ arcade: 48, voyage: ['learn-1', 'learn-2', 'learn-3', 'learn-4', 'learn-5', 'learn-6', 'learn-7', 'learn-8'] });
    expect(shipped.helperDetailInFreePlay).toBe(true);
    for (const world of GATE as (WorldId | 'endless')[]) expect(shipped.heroWithIslander!(world), world).toBe(true);
    // With no level the screen hears today's intros (#360); each of them is recorded too.
    expect([shipped.speech(false), shipped.speech(true)]).toEqual(['arcade-cargo-intro', 'arcade-cargo-sum']);
    // World notes: each later world shows its 3D note; Picnic Harbor and Number Voyage keep the registry's own.
    for (const w of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
      const note = shipped.worldNote!(w);
      expect(note, w).toBe(notes.cargoWorldNote(w, new Set<WorldId | 'endless'>([w])));
      expect(note, w).toBeTruthy();
      expect(note, w).not.toBe(cargoWorlds.find((x) => x.id === w)!.detail);
    }
    for (const w of ['w1', 'learn'] as const) expect(shipped.worldNote!(w), w).toBeUndefined();
  });
});
