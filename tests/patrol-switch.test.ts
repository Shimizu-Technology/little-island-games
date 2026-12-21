/**
 * PP1.06: Palm Patrol's off switch (spec: "Off switch (`PALM_3D`) lifecycle", test 15). With PALM_3D empty,
 * every world, Number Grove and Endless play today's exact 2D Palm Patrol engine and board, with today's
 * cards, goals and header. A test passes its own set with World 1 and Endless: those two play the 3D grove
 * from the bot's proved seeds, with their own level cards and the slim header, while Worlds 2 to 6 and
 * Number Grove keep all of today's. PP1.16 ships the exported set holding every world, Number Grove and
 * Endless (the gate build); this file empties it as it loads, so the entry it reads is today's own, checks the
 * shipped worlds, and at the end reloads the app with the real switch to check every level as it ships.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import ts from 'typescript';
import React, { Suspense } from 'react';
import { act, create } from 'react-test-renderer';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

vi.mock('react-native', () => ({ View: 'View' }));
// Today's 2D entry is what these tests compare against, so this file empties Palm Patrol's switch before the play
// entries are built, and keeps the worlds it shipped with (PP1.16: every world, Number Grove and Endless) for the
// shipped-set test.
const palmShipped = vi.hoisted(() => ({ worlds: [] as string[] }));
vi.mock('../src/arcade/games/palm-patrol/play/switch', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/games/palm-patrol/play/switch')>();
  const served = real.PALM_3D as Set<string>;
  palmShipped.worlds = [...served]; served.clear();
  return real;
});
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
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
vi.mock('../src/arcade/action/Art', () => ({ Scene: function Scene() { return null; } }));
// Today's goal lines, as src/arcade/action/Teaching.tsx words them for Palm Patrol.
vi.mock('../src/arcade/action/Teaching', () => ({
  Demo: function Demo() { return null; },
  actionInstruction: (palm: boolean, learning: boolean) => (palm ? (learning ? 'Toss at the answer that matches.' : 'Slide to aim. Hold to toss beetles into nets!') : 'Beach'),
}));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: function BeachBoard() { return null; }, PalmBoard: function PalmBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/Board', () => ({ PatrolBoard: function PatrolBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/PauseMeter', () => ({ PalmPauseMeter: function PalmPauseMeter() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/GroveBoard', () => ({ NumberGroveBoard: function NumberGroveBoard() { return null; } }));

const { arcadePlays } = await import('../src/arcade/plays');
const choose = await import('../src/arcade/games/palm-patrol/play/choose');
// The worlds this file emptied go back once it is done.
afterAll(() => { const served = choose.PALM_3D as Set<string>; served.clear(); for (const w of palmShipped.worlds) served.add(w); });
const { withPalm3D, PatrolBoard3D, PalmPauseMeter3D, NumberGroveBoard3D, PalmLesson3D } = await import('../src/arcade/games/palm-patrol/play/entry');
const grove3D = await import('../src/arcade/games/palm-patrol/play/numberGrove');
const { groveLevel, groveLevels } = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
const { provedGrove } = await import('../src/arcade/games/palm-patrol/patrol/numberGroveProved');
const { NumberGroveBoard } = await import('../src/arcade/games/palm-patrol/play/GroveBoard');
const { palmHeaderMode } = await import('../src/arcade/games/palm-patrol/play/header');
const { provedPatrol } = await import('../src/arcade/games/palm-patrol/patrol/proved');
const { patrolLevel, patrolLevels } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { patrolServedSeed, provedPool } = await import('../src/arcade/games/palm-patrol/play/seeds');
const { certified } = await import('../src/arcade/games/palm-patrol/certified');
const old = await import('../src/arcade/games/palm-patrol/engine');
const { PalmBoard } = await import('../src/arcade/action/Playfield');
const { PatrolBoard } = await import('../src/arcade/games/palm-patrol/play/Board');
const { PalmPauseMeter } = await import('../src/arcade/games/palm-patrol/play/PauseMeter');
const { resetPalmTally } = await import('../src/arcade/games/palm-patrol/play/meter');
const { GROVE_SPEECH, GROVE_TEACHING, PATROL_FREE_PLAY_HELPER, PATROL_GOAL, PATROL_HELPER, PATROL_SPEECH, PATROL_TEACHING } = await import('../src/arcade/games/palm-patrol/play/words');
const { groveFraming } = await import('../src/arcade/games/palm-patrol/three/view');
const { patrolTones } = await import('../src/arcade/games/palm-patrol/play/reactions');
const { Scene: ActionScene } = await import('../src/arcade/action/Art');
const { Demo } = await import('../src/arcade/action/Teaching');

const todayGoal = (learning: boolean) => (learning ? 'Toss at the answer that matches.' : 'Slide to aim. Hold to toss beetles into nets!');
type El = { type: unknown; props: Record<string, unknown> };
/** The lazily loaded 3D component inside the Suspense boundary the entry wraps it in. */
function lazy3D(el: unknown, component: unknown) {
  const outer = el as El;
  expect(outer.type).toBe(Suspense);
  expect(outer.props.fallback).toBeNull();
  const inner = outer.props.children as El;
  expect(inner.type).toBe(component);
  return inner;
}
const today = arcadePlays['palm-patrol'];
const ON = new Set<WorldId | 'endless'>(['w1', 'endless']);
/** The gate build's set: all six worlds, Number Grove and Endless. */
const GATE = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Tavi', 'Bibi'] }, scores: [], ...over,
});
const PHONE = { width: 390, height: 844, players: 1 as const };
const SHORT = { width: 667, height: 375, players: 1 as const };
/** Every level today's game has, and Endless. */
const everyLevel = () => [...today.levels, 'endless' as const];

/** Today's 2D board as plays.tsx renders it. */
function todayBoard(entry: typeof today, level: unknown, over: Record<string, unknown> = {}) {
  const p = props(level, over), el = entry.Board(p as never) as unknown as El;
  expect(el.type).toBe(PalmBoard);
  const want = old.createPalm(level === 'endless' ? 'endless' : old.palmLevel((level as { id: never }).id), p.seed, p.helper);
  expect(el.props.initial).toEqual(want);
  return el;
}

/** Every field `ArcadePlay` declares, read from its type in plays.tsx. */
function arcadePlayFields() {
  const src = readFileSync('src/arcade/plays.tsx', 'utf8');
  const body = src.slice(src.indexOf('export type ArcadePlay = {'), src.indexOf('\n};', src.indexOf('export type ArcadePlay = {')));
  return new Set([...body.matchAll(/^ {2}([A-Za-z]+)\??:/gm)].map(m => m[1]));
}
/** The fields today's 2D entry sets: what plays.tsx wrote for Palm Patrol before the 3D board existed. */
const TODAY_FIELDS = ['Board', 'Scene', 'Teach', 'clearedTitle', 'goal', 'headerMode', 'learningSkill', 'level', 'levels', 'speech', 'teachingDetail'];
const TODAY_TEACHING = {
  play: 'Slide anywhere to move Coco. Tap to toss. Fronds bounce beetles back; each frond can take 3 bumps. Beetles fly away dizzy into nets.',
  learning: 'The matching number catches a husk. Other numbers bounce it back. Release, then press again for each new fact. Take as long as you like.',
};
const VIEWS = [PHONE, SHORT, { width: 450, height: 450, players: 2 as const }, { width: 375, height: 440, players: 1 as const }];
type Entry = typeof today;
const call = (c: unknown, p: Record<string, unknown>) => (c as (p: Record<string, unknown>) => El)(p);

/**
 * Today's Palm Patrol, field by field, written out here on its own and not read from the entry under test:
 * the same keys, cards, words, scenes, teaching, skills, header and board for `level`.
 */
function expectTodayFor(entry: Entry, level: (typeof today.levels)[number] | 'endless') {
  const tag = level === 'endless' ? level : level.id;
  for (const together of [false, true]) expect(entry.goal!(level, together), tag).toBe(todayGoal(level !== 'endless' && level.world === 'learn'));
  for (const view of VIEWS) expect(entry.headerMode?.(level, view), tag).toBeUndefined();
  expect(entry.PauseExtra ? call(entry.PauseExtra, { level }) : null, tag).toBeNull();
  if (level !== 'endless') {
    expect(entry.level(level.id), tag).toBe(old.palmLevel(level.id));
    expect(entry.levels.find(l => l.id === level.id), tag).toBe(old.palmLevel(level.id));
    expect(entry.learningSkill(level)?.skill, tag).toBe(level.index === 4 || level.index >= 7 ? 'num.subtract-within-20' : 'num.add-within-20');
  }
  todayBoard(entry, level === 'endless' ? level : entry.level(level.id));
}
/** True when a switched entry plays this level on a 3D board (its own level object differs from today's). */
const playsPalm3DFor = (entry: Entry, level: { id: string }) => entry.level(level.id as never) !== old.palmLevel(level.id as never);
/**
 * The fields that are the same for every level. A switched entry may add a world note that keeps today's note (none),
 * and speaks the 3D intros for what it switches on (see the mixed-switch tests).
 */
function expectTodayWords(entry: Entry, switched = false) {
  if (!switched) {
    expect(entry.speech(false)).toBe('arcade-palm-intro');
    expect(entry.speech(true)).toBe('arcade-palm-math');
    expect(entry.speech(false, true)).toBe('arcade-palm-intro');
  }
  expect(entry.clearedTitle).toBe('Happy palms!');
  for (const together of [false, true]) {
    expect(entry.teachingDetail!(false, together)).toBe(TODAY_TEACHING.play);
    expect(entry.teachingDetail!(true, together)).toBe(TODAY_TEACHING.learning);
  }
  const scene = call(entry.Scene, { game: 'palm-patrol', world: 'w2', active: true });
  expect(scene.type).toBe(ActionScene);
  expect(scene.props).toEqual({ palm: true, game: 'palm-patrol', world: 'w2', active: true });
  for (const learning of [false, true]) {
    const teach = call(entry.Teach, { learning });
    expect(teach.type).toBe(Demo);
    expect(teach.props).toEqual({ palm: true, learning });
  }
  for (const k of ['startSpeech', 'islanderAlone', 'familyMatch'] as const) expect(entry[k], k).toBeUndefined();
  // Today's entry leaves Helper's line to the shared screen; a switched entry asks each level (PP1.14), and every
  // level the switch leaves on the 2D board gets the shared screen's own line, word for word.
  if (!switched) expect(entry.helperDetail).toBeUndefined();
  else for (const level of entry.levels.filter(l => !playsPalm3DFor(entry, l))) expect((entry.helperDetail as (l: boolean, v?: unknown) => string)(level.world === 'learn', level)).toBe(grove3D.SCREEN_HELPER);
  if (!switched) expect(entry.worldNote).toBeUndefined();
  for (const world of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn'] as const) expect(entry.worldNote?.(world), world).toBeUndefined();
  // Today's entry has no pictures of the Islander; a switched entry asks each world (see the mixed-switch tests).
  if (!switched) expect(entry.heroWithIslander).toBeUndefined();
}

describe('as it ships for the gate build (PP1.16)', () => {
  it('ships with every world, Number Grove and Endless switched on', () => {
    expect(palmShipped.worlds).toEqual(GATE);
    // Every world the level list has, and Endless: nothing is left on the 2D board.
    expect(new Set(palmShipped.worlds)).toEqual(new Set([...today.levels.map(l => l.world), 'endless']));
    const src = readFileSync('src/arcade/games/palm-patrol/play/switch.ts', 'utf8');
    expect(src).toMatch(/export const PALM_3D: ReadonlySet<string> = new Set\(\['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'\]\);/);
  });
});

describe('with PALM_3D empty (the off-switch test)', () => {

  it('keeps the switch in play/switch.ts, which imports nothing, and choose.ts re-exports that very set', async () => {
    const file = 'src/arcade/games/palm-patrol/play/switch.ts';
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const loads: string[] = [];
    const visit = (n: ts.Node): void => {
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isImportEqualsDeclaration(n)) && !ts.isExportAssignment(n)) loads.push(n.getText());
      if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))) loads.push(n.getText());
      ts.forEachChild(n, visit);
    };
    visit(sf);
    expect(loads).toEqual([]);
    const { PALM_3D } = await import('../src/arcade/games/palm-patrol/play/switch');
    expect(choose.PALM_3D).toBe(PALM_3D);
    // Shared modules read the switch from switch.ts, never from choose.ts, which pulls in the levels and seeds.
    for (const shared of ['src/arcade/audio.ts', 'src/arcade/presentation.ts', 'src/arcade/shelfArt.tsx']) {
      const text = readFileSync(shared, 'utf8');
      expect(text, shared).toMatch(/from ["']\.\/games\/palm-patrol\/play\/switch["']/);
      expect(text, shared).not.toMatch(/palm-patrol\/play\/choose/);
    }
  });

  it('keeps the entry itself, every level, name, card, goal and the old engine', () => {
    // The switch applied to today's entry gives today's entry back, untouched.
    expect(withPalm3D(today)).toBe(today);
    expect(withPalm3D(today, choose.PALM_3D)).toBe(today);
    expect(today.levels).toBe(old.palmLevels);
    for (const level of everyLevel()) {
      expect(choose.playsPalm3D(level), level === 'endless' ? level : level.id).toBe(false);
      if (level === 'endless') continue;
      expect(choose.palm3DLevel(level)).toBeNull();
      expect(today.level(level.id)).toBe(old.palmLevel(level.id));
      expect(today.goal!(level, false)).toBe(todayGoal(level.world === 'learn'));
    }
    // Today's World 1 card still prints its time limit.
    expect(today.level('w1-1').goals[2]).toMatch(/under \d+s$/);
    expect(today.goal!('endless', false)).toBe(todayGoal(false));
    expect(today.PauseExtra).toBeUndefined();
    expect(today.onMap).toBeUndefined();
    expect(today.teachingDetail!(false, false)).toMatch(/move Coco/);
  });

  it('keeps every ArcadePlay field of today\'s entry, checked against today\'s own words and not the entry itself', () => {
    expect(withPalm3D(today)).toBe(today);
    expect(Object.keys(today).sort()).toEqual(TODAY_FIELDS);
    expectTodayWords(today);
    for (const level of everyLevel()) expectTodayFor(today, level);
    expect(today.levels).toBe(old.palmLevels);
    // plays.tsx wraps today's entry in the switch.
    expect(readFileSync('src/arcade/plays.tsx', 'utf8')).toMatch(/"palm-patrol": withPalm3D\(\{/);
  });

  it('plays today\'s 2D board and engine for every world, Number Grove and Endless', () => {
    for (const level of everyLevel()) todayBoard(today, level === 'endless' ? level : today.level(level.id));
  });

  it('keeps today\'s header above the board for every level and every screen', () => {
    for (const level of everyLevel()) for (const view of [PHONE, SHORT]) {
      expect(today.headerMode!(level, view)).toBeUndefined();
      expect(palmHeaderMode(level, view)).toBeUndefined();
    }
  });
});

describe('with a test\'s own set of World 1 and Endless (the set this file emptied stays empty)', () => {
  const on = withPalm3D(today, ON);

  it('leaves the exported set empty', () => {
    expect(choose.PALM_3D.size).toBe(0);
    expect(on).not.toBe(today);
    // With Endless in 3D, Free Play shows the entry's own Helper line; today's entry never asks for that.
    expect(on.helperDetailInFreePlay).toBe(true);
    expect(today.helperDetailInFreePlay).toBeUndefined();
  });

  it('gives World 1 its 3D card with no printed time limit, and keeps Worlds 2 to 6 and Number Grove as today', () => {
    expect(on.levels.map(l => l.id)).toEqual(today.levels.map(l => l.id));
    for (const level of on.levels) {
      if (level.world === 'w1') {
        expect(level, level.id).toBe(patrolLevel(level.id));
        expect(on.level(level.id)).toBe(patrolLevel(level.id));
        expect(level.name).toBe(old.palmLevel(level.id).name);
        expect(level.goals.join(' '), level.id).not.toMatch(/under|\ds\b|second/);
        expect(level.goals[2]).toBe('No hearts lost · 55% aim');
        expect(on.goal!(level, false)).toBe(PATROL_GOAL);
      } else {
        expect(level, level.id).toBe(old.palmLevel(level.id));
        expect(on.level(level.id)).toBe(old.palmLevel(level.id));
        expect(on.goal!(level, false)).toBe(todayGoal(level.world === 'learn'));
      }
    }
    // Today's dare levels keep their cards: W3-4 is untouched, and the dares' own catalogue is not read here.
    expect(on.level('w3-4')).toBe(old.palmLevel('w3-4'));
    expect(on.goal!('endless', false)).toBe(PATROL_GOAL);
  });

  it('plays World 1 and Endless on the 3D board from proved seeds, and every other level on today\'s', () => {
    for (const level of [on.level('w1-1'), on.level('w1-5'), on.level('w1-8'), 'endless' as const]) {
      const p = props(level, { atmosphere: { timeOfDay: 'night', weather: 'rain' } }), el = lazy3D(on.Board(p as never), PatrolBoard3D);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : patrolLevel(level.id), seed: 12345, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'night', weather: 'rain' }, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 700, best: null,
        // Only World 1 of the arcade worlds is on, so Endless stays in Coconut Cove (PP1.12 cycles the worlds that are on).
        scenery: ['w1'],
      });
    }
    for (const id of ['w2-1', 'w3-4', 'w6-8', 'learn-1', 'learn-8'] as const) todayBoard(on, on.level(id));
  });

  it('serves only the bot\'s proved seeds, never today\'s certified pools', () => {
    for (const level of patrolLevels) {
      const pool = provedPatrol.levels[level.id];
      expect(pool?.length, level.id).toBeGreaterThan(0);
      expect(provedPool(level)).toBe(pool);
      for (let entropy = 0; entropy < 40; entropy += 3) expect(pool).toContain(patrolServedSeed(level, entropy * 7919));
    }
    for (let entropy = 0; entropy < 20; entropy++) expect(provedPatrol.endless.seeds).toContain(patrolServedSeed('endless', entropy));
    // A level with no proved seeds in the arcade pool is never played on the arcade board: Number Grove has its own pool.
    expect(provedPool({ id: 'learn-1' })).toEqual([]);
    expect(() => patrolServedSeed({ id: 'learn-1' }, 1)).toThrow(/no proved seeds/);
    // W2-1 has proved seeds now (PP1.07), and it serves only those.
    const w21 = provedPatrol.levels['w2-1'];
    expect(w21.length).toBeGreaterThan(0);
    expect(provedPool({ id: 'w2-1' })).toBe(w21);
    for (let entropy = 0; entropy < 40; entropy++) expect(w21).toContain(patrolServedSeed({ id: 'w2-1' }, entropy * 104729));
    // Nothing in the 3D board reads today's certified pools.
    for (const f of readdirSync('src/arcade/games/palm-patrol/play')) expect(readFileSync(`src/arcade/games/palm-patrol/play/${f}`, 'utf8'), f).not.toMatch(/certified/);
    expect(Object.keys(certified.levels).length).toBeGreaterThan(0);
  });

  it('cheers for the chosen player name\'s own saved Endless best, and for no best when that name has none', () => {
    const scores = [{ game: 'palm-patrol', name: 'Tavi', score: 480 }, { game: 'crab-crossing', name: 'Mele', score: 900 }];
    const el = (name: string) => lazy3D(on.Board(props('endless', { scores, family: { mode: 'solo', strength: 'gentle', names: [name, 'Bibi'] } }) as never), PatrolBoard3D);
    expect(el('Tavi').props.best).toBe(480);
    expect(el('Mele').props.best).toBeNull();
    expect(el('Nobody').props.best).toBeNull();
  });

  it('draws World 1 and Endless under the slim controls bar, in the side margins on a short landscape phone, and leaves every other header as today', () => {
    for (const level of [on.level('w1-2'), 'endless' as const]) {
      expect(on.headerMode!(level, PHONE)).toBe('controls');
      expect(on.headerMode!(level, { width: 1180, height: 820, players: 1 })).toBe('controls');
      expect(on.headerMode!(level, SHORT)).toBe('side');
      expect(on.headerMode!(level, { width: 932, height: 430, players: 1 })).toBe('side');
      expect(on.headerMode!(level, { width: 844, height: 450, players: 1 })).toBe('side');
      expect(on.headerMode!(level, { width: 844, height: 451, players: 1 })).toBe('controls');
      // A short window that is square or portrait keeps the bar, as the grove's own framing does.
      for (const view of [{ width: 450, height: 450 }, { width: 400, height: 450 }, { width: 375, height: 440 }, { width: 300, height: 300 }]) {
        expect(on.headerMode!(level, { ...view, players: 1 }), `${view.width}x${view.height}`).toBe('controls');
        expect(groveFraming(view.width, view.height).sideHud).toBe(false);
      }
      for (const view of [SHORT, { width: 451, height: 450, players: 1 as const }]) expect(groveFraming(view.width, view.height).sideHud).toBe(true);
    }
    for (const id of ['w2-2', 'w6-1', 'learn-1'] as const) for (const view of [PHONE, SHORT]) expect(on.headerMode!(on.level(id), view)).toBeUndefined();
    // The shared screen is not changed for Palm Patrol: the header comes from the entry's own choice.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/palm-patrol|playsPalm3D|PALM_3D/);
  });

  it('puts the frame meter on the Pause sheet and resets it on the level map', () => {
    const extra = lazy3D(call(on.PauseExtra, { level: on.level('w1-1') }), PalmPauseMeter3D);
    expect(extra.props).toEqual({ level: on.level('w1-1'), on: ON });
    expect(call(on.PauseExtra, { level: on.level('w2-1') })).toBeNull();
    expect(call(on.PauseExtra, { level: on.level('learn-1') })).toBeNull();
    expect(on.onMap).toBe(resetPalmTally);
  });

  it('loads the 3D board and its Pause meter only when a 3D round first shows them', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const [el, component] of [[on.Board(props(on.level('w1-1')) as never), PatrolBoard], [call(on.PauseExtra, { level: 'endless' }), PalmPauseMeter]] as const) {
      let tree: ReturnType<typeof create> | undefined;
      await act(async () => { tree = create(el as React.ReactElement); });
      expect(tree!.root.findAllByType(component as never)).toHaveLength(1);
      await act(async () => tree!.unmount());
    }
    vi.unstubAllGlobals();
  });

  it('pictures the Islander with Coco\'s launcher, and teaches with the Islander, for World 1 and Endless', () => {
    for (const world of ['w1', 'endless'] as const) expect(on.heroWithIslander!(world), world).toBe(true);
    for (const world of ['w2', 'w6', 'learn'] as const) expect(on.heroWithIslander!(world), world).toBe(false);
    expect(on.teachingDetail!(false, false, on.level('w1-1'))).toBe(PATROL_TEACHING);
    expect(on.teachingDetail!(false, false, 'endless')).toBe(PATROL_TEACHING);
    expect(on.teachingDetail!(false, false, on.level('w2-1'))).toBe(TODAY_TEACHING.play);
    expect(on.teachingDetail!(true, false, on.level('learn-1'))).toBe(TODAY_TEACHING.learning);
    // Nothing a 3D level shows says "move Coco": Coco is the launcher, and the Islander is the one moving.
    for (const level of [on.level('w1-1'), 'endless' as const]) {
      for (const words of [on.goal!(level, false), on.teachingDetail!(false, false, level)]) expect(words).not.toMatch(/Coco/);
    }
  });

  it('keeps a world off until its own name is in the set', () => {
    const endlessOnly = withPalm3D(today, new Set<WorldId | 'endless'>(['endless']));
    expect(endlessOnly.level('w1-3')).toBe(old.palmLevel('w1-3'));
    lazy3D(endlessOnly.Board(props('endless') as never), PatrolBoard3D);
    todayBoard(endlessOnly, endlessOnly.level('w1-1'));
    const worldOnly = withPalm3D(today, new Set<WorldId | 'endless'>(['w1']));
    todayBoard(worldOnly, 'endless');
    expect(worldOnly.headerMode!('endless', PHONE)).toBeUndefined();
    // Number Grove alone switches Number Grove alone: every world and Endless keep today's board.
    const grove = withPalm3D(today, new Set<WorldId | 'endless'>(['learn']));
    for (const id of ['learn-1', 'learn-4', 'learn-8'] as const) {
      expect(grove.level(id)).toBe(groveLevel(id));
      lazy3D(grove.Board(props(grove.level(id)) as never), NumberGroveBoard3D);
    }
    for (const level of [grove.level('w1-1'), grove.level('w6-8'), 'endless' as const]) todayBoard(grove, level);
    expect(worldOnly.level('learn-2')).toBe(old.palmLevel('learn-2'));
    todayBoard(worldOnly, worldOnly.level('learn-2'));
  });
});

describe('with one world on (World 1 alone): every swapped field decides per level', () => {
  const W1_ONLY = new Set<WorldId | 'endless'>(['w1']);
  const mixed = withPalm3D(today, W1_ONLY);
  // PP1.14 adds Helper's own line for the 3D grove, so a switched entry carries `helperDetail` too, and PP1.15 the
  // real lesson under Show me (`Teach`) and the 3D spoken intros (`speech`).
  const SWAPPED = ['Board', 'PauseExtra', 'Teach', 'goal', 'headerMode', 'helperDetail', 'heroWithIslander', 'level', 'levels', 'onMap', 'speech', 'teachingDetail', 'worldNote'];

  it('passes every other field through as today\'s own, and adds only fields ArcadePlay already has', () => {
    const fields = arcadePlayFields();
    for (const k of [...TODAY_FIELDS, 'startSpeech', 'helperDetail', 'heroWithIslander', 'islanderAlone', 'worldNote', 'PauseExtra', 'onMap']) expect(fields.has(k), k).toBe(true);
    for (const k of Object.keys(mixed)) expect(fields.has(k), k).toBe(true);
    const changed = Object.keys(mixed).filter(k => mixed[k as keyof Entry] !== today[k as keyof Entry]).sort();
    expect(changed).toEqual(SWAPPED);
    for (const k of fields) if (!SWAPPED.includes(k)) expect(mixed[k as keyof Entry], k).toBe(today[k as keyof Entry]);
    // World 1 keeps today's world note in 3D, so with World 1 alone every world shows today's note.
    expectTodayWords(mixed, true);
  });

  it('plays World 1 in 3D with its own card, goal, header, board and Pause meter', () => {
    for (const id of ['w1-1', 'w1-8'] as const) {
      const level = mixed.level(id);
      expect(level).toBe(patrolLevel(id));
      expect(mixed.levels.find(l => l.id === id)).toBe(patrolLevel(id));
      for (const together of [false, true]) expect(mixed.goal!(level, together)).toBe(PATROL_GOAL);
      expect(mixed.headerMode!(level, PHONE)).toBe('controls');
      expect(mixed.headerMode!(level, SHORT)).toBe('side');
      lazy3D(mixed.Board(props(level) as never), PatrolBoard3D);
      lazy3D(call(mixed.PauseExtra, { level }), PalmPauseMeter3D);
      // Helper's line on the card and the Pause sheet tells what Helper does in the 3D grove (PP1.14).
      expect((mixed.helperDetail as (l: boolean, v?: unknown) => string)(false, level)).toBe(PATROL_HELPER);
      // Text is the game's, not the level's: today's words stay.
      expect(mixed.learningSkill(level)?.skill).toBe(level.index === 4 || level.index >= 7 ? 'num.subtract-within-20' : 'num.add-within-20');
    }
  });

  it('keeps today\'s card, goal, header, board and Pause sheet for every other world, Number Grove and Free Play', () => {
    for (const level of [...today.levels.filter(l => l.world !== 'w1'), 'endless' as const]) expectTodayFor(mixed, level);
  });

  it('pictures the Islander with Coco\'s launcher, and says "move your Islander" under Show me, only for World 1', () => {
    expect(mixed.heroWithIslander!('w1')).toBe(true);
    for (const world of ['w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const) expect(mixed.heroWithIslander!(world), world).toBe(false);
    for (const level of [...today.levels, 'endless' as const]) for (const learning of [false, true]) for (const together of [false, true]) {
      const tag = level === 'endless' ? level : level.id;
      const want = level !== 'endless' && level.world === 'w1' ? PATROL_TEACHING : learning ? TODAY_TEACHING.learning : TODAY_TEACHING.play;
      expect(mixed.teachingDetail!(learning, together, level), tag).toBe(want);
    }
    // PP1.15's final words: the thumb on the sand below the Islander, hold to toss, the leaf shields and the gentle net.
    expect(PATROL_TEACHING).toMatch(/thumb on the sand below your Islander and slide/);
    expect(PATROL_TEACHING).toMatch(/Hold to keep tossing/);
    expect(PATROL_TEACHING).toMatch(/Leaf shields bounce diving beetles/);
    expect(PATROL_TEACHING).toMatch(/wrapped gently/);
    expect(PATROL_TEACHING).not.toMatch(/Coco|Tap to toss/);
    // The words under Show me never contradict the goal line above them.
    expect(PATROL_GOAL).toMatch(/Hold to toss/);
  });

  it('(b) plays the real 3D lesson under Show me only for World 1, and today\'s lesson for every other level and with no level', () => {
    for (const level of [...today.levels, 'endless' as const]) for (const learning of [false, true]) {
      const tag = level === 'endless' ? level : level.id, el = call(mixed.Teach, { learning, together: false, goal: '', onTone: () => {}, outfit: 'starlight', active: false, level });
      if (level !== 'endless' && level.world === 'w1') expect(lazy3D(el, PalmLesson3D).props, tag).toEqual({ learning: false, outfit: 'starlight', active: false });
      else {
        expect(el.type, tag).toBe(Demo);
        expect(el.props, tag).toEqual({ palm: true, learning });
      }
    }
    // The shared screen always passes the level; with none, today's lesson stays.
    expect(call(mixed.Teach, { learning: false }).type).toBe(Demo);
  });
});

describe('the spoken intros under a mixed switch (PP1.15 review round 1)', () => {
  const sets: [string, (WorldId | 'endless')[], string, string][] = [
    ['World 1 alone', ['w1'], PATROL_SPEECH, 'arcade-palm-math'],
    ['World 6 alone', ['w6'], PATROL_SPEECH, 'arcade-palm-math'],
    ['Endless alone', ['endless'], PATROL_SPEECH, 'arcade-palm-math'],
    ['Number Grove alone', ['learn'], 'arcade-palm-intro', GROVE_SPEECH],
    ['World 1, Number Grove and Endless', ['w1', 'learn', 'endless'], PATROL_SPEECH, GROVE_SPEECH],
  ];

  it('(a) keeps today\'s own intros, on today\'s own entry, with the switch empty', () => {
    const off = withPalm3D(today, new Set());
    expect(off).toBe(today);
    expect(off.speech).toBe(today.speech);
    expect([off.speech(false), off.speech(true), off.speech(false, true)]).toEqual(['arcade-palm-intro', 'arcade-palm-math', 'arcade-palm-intro']);
  });

  it('(c) with the level the screen passes, a level the switch plays in 3D hears the 3D intro and a level still off hears today\'s', () => {
    for (const [tag, worlds] of sets) {
      const entry = withPalm3D(today, new Set(worlds));
      for (const level of [...today.levels, 'endless' as const]) for (const together of [false, true]) {
        const at = `${tag}: ${level === 'endless' ? level : level.id}`, learning = level !== 'endless' && level.world === 'learn';
        const own = level === 'endless' ? level : entry.level(level.id);
        const want = choose.playsPalm3D(level, new Set(worlds)) ? (learning ? GROVE_SPEECH : PATROL_SPEECH) : learning ? 'arcade-palm-math' : 'arcade-palm-intro';
        expect(entry.speech(learning, together, own), at).toBe(want);
      }
    }
    // World 6 alone: World 1 is off and hears today's intro, World 6 is on and hears the 3D one.
    const w6 = withPalm3D(today, new Set<WorldId | 'endless'>(['w6']));
    expect(w6.speech(false, false, w6.level('w1-1'))).toBe('arcade-palm-intro');
    expect(w6.speech(false, false, 'endless')).toBe('arcade-palm-intro');
    expect(w6.speech(false, false, w6.level('w6-1'))).toBe(PATROL_SPEECH);
    expect(w6.speech(true, false, w6.level('learn-1'))).toBe('arcade-palm-math');
  });

  it('(b) speaks the arcade\'s 3D intro while any arcade world or Endless is on, and Number Grove\'s only while Number Grove is', () => {
    expect([PATROL_SPEECH, GROVE_SPEECH]).toEqual(['arcade-palm-intro-3d', 'arcade-palm-math-3d']);
    for (const [tag, worlds, intro, math] of sets) {
      const entry = withPalm3D(today, new Set(worlds));
      expect(entry.speech(false), tag).toBe(intro);
      expect(entry.speech(false, true), tag).toBe(intro);
      expect(entry.speech(true), tag).toBe(math);
      expect(entry.speech(true, true), tag).toBe(math);
    }
  });
});

describe('with a test\'s own set holding Number Grove (PP1.13; the set this file emptied stays empty)', () => {
  const LEARN = new Set<WorldId | 'endless'>(['learn']);
  const on = withPalm3D(today, LEARN);
  const learnLevels = () => today.levels.filter(l => l.world === 'learn');

  it('leaves Number Grove off in the exported set: today\'s 2D board, card, goal and Helper line', () => {
    expect(choose.PALM_3D.has('learn')).toBe(false);
    for (const level of learnLevels()) {
      expect(today.level(level.id)).toBe(old.palmLevel(level.id));
      expect(today.goal!(level, false)).toBe(todayGoal(true));
      todayBoard(today, level);
    }
    expect(today.helperDetail).toBeUndefined();
  });

  it('gives Number Grove its 3D card, goal and Helper line, and keeps each level\'s id, name, facts, goals and skill', () => {
    for (const level of learnLevels()) {
      const own = on.level(level.id);
      expect(own).toBe(groveLevel(level.id));
      expect(own).not.toBe(old.palmLevel(level.id));
      expect(on.levels.find(l => l.id === level.id)).toBe(own);
      expect([own.id, own.name, own.goals]).toEqual([level.id, old.palmLevel(level.id).name, old.palmLevel(level.id).goals]);
      expect((own as unknown as { facts: number }).facts).toBe(old.palmLevel(level.id).facts);
      for (const together of [false, true]) expect(on.goal!(own, together)).toBe(grove3D.GROVE_GOAL);
      const helper = on.helperDetail as (learning: boolean, level?: unknown) => string;
      expect(helper(true, own)).toBe(grove3D.GROVE_HELPER);
      expect(helper(true, own)).not.toMatch(/heart|dive|time|second/i);
      expect(on.learningSkill(own)?.skill).toBe(level.index === 4 || level.index >= 7 ? 'num.subtract-within-20' : 'num.add-within-20');
      expect(on.headerMode!(own, PHONE)).toBe('controls');
      expect(on.headerMode!(own, SHORT)).toBe('side');
      lazy3D(call(on.PauseExtra, { level: own }), PalmPauseMeter3D);
    }
    expect(grove3D.GROVE_GOAL).not.toMatch(/heart|dive|under \d|second/i);
  });

  it('keeps today\'s Helper line, word for word the shared screen\'s own, for every other level and Free Play', () => {
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    expect(screen).toContain(`play.helperDetail ?? "${grove3D.SCREEN_HELPER}"`);
    const helper = on.helperDetail as (learning: boolean, level?: unknown) => string;
    for (const level of [...today.levels.filter(l => l.world !== 'learn'), 'endless' as const, undefined]) expect(helper(false, level)).toBe(grove3D.SCREEN_HELPER);
  });

  it('plays Number Grove on its own 3D board, from its own proved seeds only', () => {
    for (const level of learnLevels()) {
      const own = on.level(level.id), p = props(own);
      const el = lazy3D(on.Board(p as never), NumberGroveBoard3D);
      expect(el.props).toEqual({ level: own, seed: 12345, helper: false, active: true, outfit: 'sunhat', atmosphere: undefined, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 700 });
      const pool = provedGrove.levels[level.id];
      expect(pool.length).toBe(8);
      expect(grove3D.groveProvedPool(own)).toBe(pool);
      for (let entropy = 0; entropy < 40; entropy++) expect(pool).toContain(grove3D.groveServedSeed(own, entropy * 7919));
    }
    // A Number Grove level with no proved seeds would stay on today's board, whatever the switch says.
    expect(grove3D.numberGrove3D({ id: 'w1-1', world: 'w1' })).toBeNull();
    expect(() => grove3D.groveServedSeed({ id: 'w1-1' }, 1)).toThrow(/no proved seeds/);
    expect(groveLevels.every(l => grove3D.numberGrove3D(l) === l)).toBe(true);
  });

  it('writes the 3D result line: facts matched and retries, never hearts, dives or a time limit', () => {
    const r = { cleared: true, outcome: 'cleared' as const, stars: 2 as const, score: 400, detail: 'x', facts: { aim: 0 }, helped: true };
    expect(grove3D.groveTerminal(r, 4, 1)).toEqual({ cleared: true, outcome: 'cleared', stars: 2, score: 400, detail: 'Facts matched 4 · 1 retry', facts: { aim: 0 } });
    expect(grove3D.groveDetail(3, 0)).toBe('Facts matched 3 · 0 retries');
    expect(grove3D.groveDetail(5, 2)).toBe('Facts matched 5 · 2 retries');
    expect(grove3D.groveDetail(5, 2)).not.toMatch(/heart|dive|\ds\b|second|aim/i);
  });

  it('(b) keeps every world and Endless on today\'s card, goal, header, board, Pause sheet and Helper line', () => {
    for (const level of [...today.levels.filter(l => l.world !== 'learn'), 'endless' as const]) expectTodayFor(on, level);
  });

  it('(d) swaps only ArcadePlay\'s own fields: today\'s eight, plus the Helper line', () => {
    const fields = arcadePlayFields();
    for (const k of Object.keys(on)) expect(fields.has(k), k).toBe(true);
    const changed = Object.keys(on).filter(k => on[k as keyof Entry] !== today[k as keyof Entry]).sort();
    // PP1.13's Number Grove fields, and PP1.10's pictures and Show me words, which every switched entry carries.
    expect(changed).toEqual(['Board', 'PauseExtra', 'Teach', 'goal', 'headerMode', 'helperDetail', 'heroWithIslander', 'level', 'levels', 'onMap', 'speech', 'teachingDetail', 'worldNote']);
    // Number Grove's pictures show the Islander with Coco's launcher, and its Show me plays the direct-tap lesson
    // with PP1.15's words under it.
    expect(on.heroWithIslander!('learn')).toBe(true);
    for (const world of ['w1', 'w6', 'endless'] as const) expect(on.heroWithIslander!(world), world).toBe(false);
    for (const learning of [false, true]) expect(on.teachingDetail!(learning, false, on.level('learn-3'))).toBe(GROVE_TEACHING);
    expect(lazy3D(call(on.Teach, { learning: true, outfit: 'island', active: true, level: on.level('learn-3') }), PalmLesson3D).props).toEqual({ learning: true, outfit: 'island', active: true });
    for (const level of [on.level('w1-1'), 'endless' as const]) expect(call(on.Teach, { learning: false, level }).type).toBe(Demo);
    expect(GROVE_TEACHING).toMatch(/Tap the beetle wearing the answer/);
    expect(GROVE_TEACHING).not.toMatch(/\bCoco\b|dive|second/i);
    // Number Grove's world note on the level map stays today's, word for word.
    for (const world of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn'] as const) expect(on.worldNote?.(world), world).toBe(today.worldNote?.(world));
    for (const k of fields) if (!changed.includes(k)) expect(on[k as keyof Entry], k).toBe(today[k as keyof Entry]);
    // With every world but Number Grove on, the 3D worlds and Endless have the 3D grove's Helper line (PP1.14), and
    // Number Grove keeps the shared screen's own, word for word.
    const allButLearn = withPalm3D(today, new Set<WorldId | 'endless'>(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless']));
    const helperOf = (e: Entry) => e.helperDetail as (l: boolean, v?: unknown) => string;
    for (const id of ['w1-1', 'w3-4', 'w6-8'] as const) expect(helperOf(allButLearn)(false, allButLearn.level(id))).toBe(PATROL_HELPER);
    // Endless awards no level stars, so its line says so, and Free Play asks the entry for it only while Endless is
    // 3D: a switch without Endless leaves Free Play on the shared screen's own line.
    for (const learning of [false, true]) expect(helperOf(allButLearn)(learning, 'endless')).toBe(PATROL_FREE_PLAY_HELPER);
    expect(PATROL_FREE_PLAY_HELPER).not.toMatch(/same stars/i);
    expect(allButLearn.helperDetailInFreePlay).toBe(true);
    for (const set of [['w1'], ['learn'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn']] as const) {
      const noEndless = withPalm3D(today, new Set<WorldId | 'endless'>(set));
      expect('helperDetailInFreePlay' in noEndless, set.join(' ')).toBe(false);
      expect(helperOf(noEndless)(false, 'endless'), set.join(' ')).toBe(grove3D.SCREEN_HELPER);
    }
    expect(helperOf(allButLearn)(true, allButLearn.level('learn-3'))).toBe(grove3D.SCREEN_HELPER);
    expect(helperOf(allButLearn)(false)).toBe(grove3D.SCREEN_HELPER);
    const everything = withPalm3D(today, new Set<WorldId | 'endless'>(['w1', 'learn', 'endless']));
    expect((everything.helperDetail as (l: boolean, v?: unknown) => string)(false, everything.level('w1-1'))).toBe(PATROL_HELPER);
    expect((everything.helperDetail as (l: boolean, v?: unknown) => string)(false, everything.level('w2-1'))).toBe(grove3D.SCREEN_HELPER);
    expect((everything.helperDetail as (l: boolean, v?: unknown) => string)(true, everything.level('learn-3'))).toBe(grove3D.GROVE_HELPER);
    lazy3D(everything.Board(props(everything.level('w1-1')) as never), PatrolBoard3D);
    lazy3D(everything.Board(props(everything.level('learn-3')) as never), NumberGroveBoard3D);
  });

  it('loads the 3D Number Grove board only when a 3D Number Grove round first shows it', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let tree: ReturnType<typeof create> | undefined;
    await act(async () => { tree = create(on.Board(props(on.level('learn-2')) as never) as React.ReactElement); });
    expect(tree!.root.findAllByType(NumberGroveBoard as never)).toHaveLength(1);
    await act(async () => tree!.unmount());
    vi.unstubAllGlobals();
  });
});

describe('importing the entry starts nothing', () => {
  /**
   * Every module the files in `starts` load at run time (type-only imports excluded), resolved inside the
   * repo, never walking into `skip`; with `lazy`, also what a start's own `import()` loads later, when a 3D
   * round first shows its board.
   */
  function graph(starts: string[], skip: string[] = [], lazy = false) {
    const roots = starts.map(f => resolve(f)), skipped = new Set(skip.map(f => resolve(f)));
    const seen = new Map<string, ts.SourceFile>(), todo = [...roots];
    while (todo.length) {
      const f = todo.pop()!;
      if (seen.has(f) || skipped.has(f)) continue;
      const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      seen.set(f, sf);
      for (const st of sf.statements) {
        if (!(ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) || !st.moduleSpecifier || !ts.isStringLiteral(st.moduleSpecifier)) continue;
        if ((ts.isImportDeclaration(st) && st.importClause?.isTypeOnly) || (ts.isExportDeclaration(st) && st.isTypeOnly)) continue;
        const spec = st.moduleSpecifier.text;
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(f), spec);
        const file = [`${base}.tsx`, `${base}.ts`, base, `${base}/index.ts`].find(c => /\.tsx?$/.test(c) && existsSync(c));
        if (file) todo.push(file);
      }
      // Only the entry's own `import()` (the 3D board): other screens' lazy modules load as they do today.
      if (lazy && roots.includes(f)) {
        const later = (n: ts.Node): void => {
          if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(n.arguments[0])) {
            const base = resolve(dirname(f), n.arguments[0].text);
            const file = [`${base}.tsx`, `${base}.ts`].find(c => existsSync(c));
            if (file) todo.push(file);
          }
          ts.forEachChild(n, later);
        };
        later(sf);
      }
    }
    return seen;
  }
  const PLAYS = 'src/arcade/plays.tsx';
  /** Run-time imports of `file`, resolved: package names as they are, repo files relative to the repo. */
  const importsOf = (file: string, sf: ts.SourceFile) => sf.statements
    .filter((st): st is ts.ImportDeclaration => ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && !st.importClause?.isTypeOnly)
    .map(st => (st.moduleSpecifier as ts.StringLiteral).text)
    .map(spec => (spec.startsWith('.') ? relative(process.cwd(), resolve(dirname(file), spec)) : spec));
  // Every way plays.tsx reaches into the 3D Palm Patrol folder (the switched entry and the header choice) is
  // walked as Palm Patrol's own, so nothing Palm Patrol loads with the arcade hides in today's graph.
  const ROOTS = importsOf(PLAYS, graph([PLAYS]).get(resolve(PLAYS))!)
    .filter(f => f.startsWith('src/arcade/games/palm-patrol/play/'))
    .map(f => [`${f}.tsx`, `${f}.ts`].find(c => existsSync(c))!);
  const before = graph([PLAYS], ROOTS);
  const eager = [...graph(ROOTS).entries()].filter(([f]) => !before.has(f));
  const withArcade = eager.map(([f]) => relative(process.cwd(), f));
  const mine = graph(ROOTS, [], true);
  // The platform variants of the touch surface load in place of Surface.tsx in the app.
  for (const f of ['Surface.native.tsx', 'Surface.web.tsx']) mine.set(resolve(`src/arcade/games/palm-patrol/play/${f}`), ts.createSourceFile(f, readFileSync(`src/arcade/games/palm-patrol/play/${f}`, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  const added = [...mine.entries()].filter(([f]) => !before.has(f));
  /** Values a module may build as it loads: empty collections, scratch maths and plain constants. */
  // `React.lazy` makes a component that loads its module the first time it renders, not before.
  // `Array.from` builds plain data, such as patrol/levels.ts's list of the 48 level descriptors.
  const PURE = /^(Set|Map|WeakMap|WeakSet|Vector3|Quaternion|Euler|Matrix4|Color|Math\.\w+|Object\.freeze|Array\.from|ticksOf|emptyTally|memo|React\.lazy|.+\.(map|flatMap|filter))$/;

  it('loads none of the 3D board, three or the GL surface with the arcade: only the switch, header, levels, words and tallies', () => {
    expect(ROOTS.sort()).toEqual(['src/arcade/games/palm-patrol/play/entry.tsx', 'src/arcade/games/palm-patrol/play/header.ts']);
    for (const f of ['play/entry.tsx', 'play/header.ts', 'play/choose.ts', 'play/seeds.ts', 'play/numberGrove.ts', 'three/view.ts', 'patrol/levels.ts', 'patrol/tuning.ts', 'patrol/proved.ts', 'patrol/numberGrove.ts', 'patrol/numberGroveProved.ts']) {
      expect(withArcade).toContain(`src/arcade/games/palm-patrol/${f}`);
    }
    for (const [file, sf] of eager) {
      const f = relative(process.cwd(), file);
      expect(f).toMatch(/^src\/arcade\/games\/palm-patrol\//);
      expect(f).not.toMatch(/\/(Board|PauseMeter|scene|Surface|controller|GroveWorld|pieces|batches)\.tsx?$/);
      // A type-only `three` import (the grove's camera type in three/view.ts) loads nothing and is allowed.
      for (const spec of importsOf(file, sf)) expect(spec, f).not.toMatch(/^(three|expo-gl|expo-constants)(\/|$)|\/(GLStage|Board|PauseMeter|scene|Surface|controller|GroveWorld)$/);
    }
  });

  it('adds only Palm Patrol\'s own modules to the app when a 3D round loads its board', () => {
    expect(added.length).toBeGreaterThan(10);
    expect(added.map(([f]) => relative(process.cwd(), f))).toContain('src/arcade/games/palm-patrol/play/Board.tsx');
    expect(added.map(([f]) => relative(process.cwd(), f))).toContain('src/arcade/games/palm-patrol/play/GroveBoard.tsx');
    // The planning bot and its proofs are the script's and the tests', never the app's.
    expect(added.map(([f]) => relative(process.cwd(), f))).not.toContain('src/arcade/games/palm-patrol/patrol/numberGroveBot.ts');
    for (const [f] of added) expect(relative(process.cwd(), f)).toMatch(/^src\/arcade\/games\/palm-patrol\//);
  });

  it('loads no sound or asset and starts no engine when the module loads, whatever the switch says', () => {
    // Everything Palm Patrol loads with the arcade is checked here too, not only what the 3D board loads.
    for (const f of withArcade) expect(added.map(([a]) => relative(process.cwd(), a))).toContain(f);
    const packages = new Set<string>();
    for (const [f, sf] of added) {
      const name = relative(process.cwd(), f);
      for (const st of sf.statements) {
        if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
          // A bare import runs a module only for what it does on load.
          expect(st.importClause, `${name} imports ${st.moduleSpecifier.text} for its side effects`).toBeDefined();
          if (!st.importClause!.isTypeOnly && !st.moduleSpecifier.text.startsWith('.')) packages.add(st.moduleSpecifier.text);
          expect(st.moduleSpecifier.text, name).not.toMatch(/(^|\/)audio$|\.(wav|mp3|png|jpg|glb|json)$/);
        }
        // Nothing runs at the top of a module: no call, no start-up, no timer.
        expect(ts.isExpressionStatement(st), `${name}: ${st.getText().slice(0, 60)}`).toBe(false);
        if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
          const visit = (n: ts.Node): void => {
            if (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isClassExpression(n)) return;
            if (ts.isCallExpression(n) || ts.isNewExpression(n)) expect(n.expression.getText(), name).toMatch(PURE);
            ts.forEachChild(n, visit);
          };
          if (d.initializer) visit(d.initializer);
        }
      }
      // No asset is pulled in at run time either, and only the entry loads a module later (the 3D board).
      expect(sf.getText(), name).not.toMatch(/\brequire\(/);
      if (!name.endsWith('play/entry.tsx')) expect(sf.getText(), name).not.toMatch(/\bimport\(/);
    }
    // Packages: React and React Native, the build's constants, the gesture handler and its worklets (which
    // Rail Parade's surface already loads), and three, which draws nothing until a board makes a renderer.
    for (const pkg of packages) expect(pkg).toMatch(/^(react|react-native|expo-constants|react-native-gesture-handler|react-native-worklets|three)$/);
  });

  // PP1.09: the 3D grove's own sounds wait on the switch inside the arcade's audio, never in Palm Patrol's modules.
  it('plays its own palm- sounds, each a kit tone the arcade loads only while PALM_3D has a world, or the shared clear tone', () => {
    const audio = readFileSync('src/arcade/audio.ts', 'utf8');
    const tones = patrolTones();
    expect(tones.length).toBeGreaterThan(10);
    for (const t of tones) {
      if (t.tone === 'clear') { expect(audio).toMatch(/\bclear: require\("\.\.\/\.\.\/assets\/arcade\/clear\.wav"\)/); continue; }
      expect(t.tone).toMatch(/^palm-[a-z0-9-]+$/);
      expect(audio, t.tone).toContain(`"${t.tone}": () => require("../../assets/arcade/kit/${t.tone}.wav")`);
    }
    // The table loads only for Palm Patrol, and only while the switch has a world: no audio waits at module level.
    // Canoe Cargo's gated branch (CC1.09) follows Palm's, so the line no longer ends the chain.
    expect(audio).toMatch(/game === 'palm-patrol' && PALM_3D\.size > 0 \? palm3DTones(?: : \{\})?\n/);
  });
});

describe('modules', () => {
  it('keeps effects, scenery, launchers, Number Grove and the 3D cards and copy in their own modules behind the switch', () => {
    const files = readdirSync('src/arcade/games/palm-patrol/play');
    for (const f of ['effects.ts', 'scenery.ts', 'launchers.ts', 'numberGrove.ts', 'words.ts', 'choose.ts', 'header.ts', 'entry.tsx']) expect(files).toContain(f);
    // Only the switch's own module and the entry decide what plays; the boards never ask.
    expect(readFileSync('src/arcade/games/palm-patrol/play/Board.tsx', 'utf8')).not.toMatch(/PALM_3D/);
    expect(readFileSync('src/arcade/games/palm-patrol/play/GroveBoard.tsx', 'utf8')).not.toMatch(/PALM_3D|playsPalm3D/);
  });

  it('runs no orientation lock', () => {
    const dir = 'src/arcade/games/palm-patrol/play';
    for (const f of readdirSync(dir)) expect(readFileSync(`${dir}/${f}`, 'utf8'), f).not.toMatch(/screen-orientation|ScreenOrientation|lockAsync/);
  });
});

// This block runs last in the file: it reloads the app's modules with the real switch, so it must not come before
// a test that reads the modules this file loaded at the top.
describe('as it ships, loaded with the real switch (PP1.16)', () => {
  it('plays every arcade level, every Number Grove level and Endless in 3D, with their own cards, goals, lessons, headers, notes and meter', async () => {
    vi.doUnmock('../src/arcade/games/palm-patrol/play/switch');
    vi.resetModules();
    const sw = await import('../src/arcade/games/palm-patrol/play/switch');
    expect([...sw.PALM_3D]).toEqual(GATE);
    const shipped = (await import('../src/arcade/plays')).arcadePlays['palm-patrol'];
    const entry = await import('../src/arcade/games/palm-patrol/play/entry');
    const patrol = await import('../src/arcade/games/palm-patrol/patrol/levels');
    const grove = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
    const groveCopy = await import('../src/arcade/games/palm-patrol/play/numberGrove');
    const notes = await import('../src/arcade/games/palm-patrol/play/notes');
    const { palmWorlds } = await import('../src/arcade/registry');
    const words = await import('../src/arcade/games/palm-patrol/play/words');
    expect(shipped).not.toBe(today);
    let arcade = 0, learn = 0;
    for (const level of shipped.levels) {
      const lesson = lazy3D(call(shipped.Teach, { learning: false, together: false, goal: '', onTone: () => {}, outfit: 'sunhat', active: true, level }), entry.PalmLesson3D);
      expect(lazy3D(call(shipped.PauseExtra, { level }), entry.PalmPauseMeter3D).props.level, level.id).toBe(level);
      for (const view of [PHONE, SHORT]) expect(shipped.headerMode!(level, view), level.id).toBe(view === PHONE ? 'controls' : 'side');
      expect(level.goals.join(' '), level.id).not.toMatch(/under \d+ ?s\b|second/);
      expect(shipped.heroWithIslander!(level.world), level.id).toBe(true);
      if (level.world === 'learn') {
        learn++;
        expect(level, level.id).toBe(grove.groveLevel(level.id));
        expect(shipped.goal!(level, false), level.id).toBe(groveCopy.GROVE_GOAL);
        lazy3D(shipped.Board(props(level) as never), entry.NumberGroveBoard3D);
        expect(lesson.props.learning, level.id).toBe(true);
        expect(shipped.teachingDetail!(true, false, level), level.id).toBe(words.GROVE_TEACHING);
        expect((shipped.helperDetail as (l: boolean, v?: unknown) => string)(true, level), level.id).toBe(groveCopy.GROVE_HELPER);
        expect(shipped.speech(true, false, level), level.id).toBe(words.GROVE_SPEECH);
      } else {
        arcade++;
        expect(level, level.id).toBe(patrol.patrolLevel(level.id));
        expect(shipped.goal!(level, false), level.id).toBe(words.PATROL_GOAL);
        const board = lazy3D(shipped.Board(props(level) as never), entry.PatrolBoard3D);
        expect(board.props.level, level.id).toBe(level);
        expect(board.props.scenery, level.id).toEqual([level.world]);
        expect(lesson.props.learning, level.id).toBe(false);
        expect(shipped.teachingDetail!(false, false, level), level.id).toBe(words.PATROL_TEACHING);
        expect((shipped.helperDetail as (l: boolean, v?: unknown) => string)(false, level), level.id).toBe(words.PATROL_HELPER);
        expect(shipped.speech(false, false, level), level.id).toBe(words.PATROL_SPEECH);
      }
    }
    expect([arcade, learn]).toEqual([48, grove.groveLevels.length]);
    expect(learn).toBeGreaterThan(0);
    // Endless: the 3D board moving through all six worlds' scenery, its goal, meter, lesson, header and Free Play line.
    const endless = lazy3D(shipped.Board(props('endless') as never), entry.PatrolBoard3D);
    expect(endless.props.level).toBe('endless');
    expect(endless.props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(shipped.goal!('endless', false)).toBe(words.PATROL_GOAL);
    lazy3D(call(shipped.PauseExtra, { level: 'endless' }), entry.PalmPauseMeter3D);
    lazy3D(call(shipped.Teach, { learning: false, level: 'endless', outfit: 'sunhat', active: true }), entry.PalmLesson3D);
    for (const view of [PHONE, SHORT]) expect(shipped.headerMode!('endless', view)).toBe(view === PHONE ? 'controls' : 'side');
    expect(shipped.helperDetailInFreePlay).toBe(true);
    expect((shipped.helperDetail as (l: boolean, v?: unknown) => string)(false, 'endless')).toBe(words.PATROL_FREE_PLAY_HELPER);
    expect(shipped.heroWithIslander!('endless')).toBe(true);
    expect(shipped.speech(false, false, 'endless')).toBe(words.PATROL_SPEECH);
    // With no level, the 3D intros too.
    expect([shipped.speech(false), shipped.speech(true)]).toEqual([words.PATROL_SPEECH, words.GROVE_SPEECH]);
    // World notes: each later world shows its 3D note; Coconut Cove and Number Grove keep the registry's own.
    for (const w of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
      const note = shipped.worldNote!(w);
      expect(note, w).toBe(notes.palmWorldNote(w, new Set<WorldId | 'endless'>([w])));
      expect(note, w).toBeTruthy();
      expect(note, w).not.toBe(palmWorlds.find(x => x.id === w)!.detail);
    }
    for (const w of ['w1', 'learn'] as const) expect(shipped.worldNote!(w), w).toBeUndefined();
  });
});
