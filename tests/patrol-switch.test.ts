/**
 * PP1.06: Palm Patrol's off switch (spec: "Off switch (`PALM_3D`) lifecycle", test 15). With PALM_3D empty,
 * as it ships, every world, Number Grove and Endless play today's exact 2D Palm Patrol engine and board,
 * with today's cards, goals and header. A test passes its own set with World 1 and Endless: those two play
 * the 3D grove from the bot's proved seeds, with their own level cards and the slim header, while Worlds 2
 * to 6 and Number Grove keep all of today's. The exported set stays empty throughout.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: function Scene() { return null; } }));
// Today's goal lines, as src/arcade/action/Teaching.tsx words them for Palm Patrol.
vi.mock('../src/arcade/action/Teaching', () => ({
  Demo: function Demo() { return null; },
  actionInstruction: (palm: boolean, learning: boolean) => (palm ? (learning ? 'Toss at the answer that matches.' : 'Slide to aim. Hold to toss beetles into nets!') : 'Beach'),
}));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: function BeachBoard() { return null; }, PalmBoard: function PalmBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/Board', () => ({ PatrolBoard: function PatrolBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/PauseMeter', () => ({ PalmPauseMeter: function PalmPauseMeter() { return null; } }));

const { arcadePlays } = await import('../src/arcade/plays');
const choose = await import('../src/arcade/games/palm-patrol/play/choose');
const { withPalm3D } = await import('../src/arcade/games/palm-patrol/play/entry');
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
const { PATROL_GOAL } = await import('../src/arcade/games/palm-patrol/play/words');

const todayGoal = (learning: boolean) => (learning ? 'Toss at the answer that matches.' : 'Slide to aim. Hold to toss beetles into nets!');
type El = { type: unknown; props: Record<string, unknown> };
const today = arcadePlays['palm-patrol'];
const ON = new Set<WorldId | 'endless'>(['w1', 'endless']);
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

describe('with PALM_3D empty, as it ships', () => {
  it('ships with no world switched on', () => {
    expect([...choose.PALM_3D]).toEqual([]);
    const src = readFileSync('src/arcade/games/palm-patrol/play/choose.ts', 'utf8');
    expect(src).toMatch(/export const PALM_3D: PalmSwitch = new Set<WorldId \| 'endless'>\(\);/);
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

describe('with a test\'s own set of World 1 and Endless (the exported set stays empty)', () => {
  const on = withPalm3D(today, ON);

  it('leaves the exported set empty', () => {
    expect(choose.PALM_3D.size).toBe(0);
    expect(on).not.toBe(today);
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
      const p = props(level, { atmosphere: { timeOfDay: 'night', weather: 'rain' } }), el = on.Board(p as never) as unknown as El;
      expect(el.type).toBe(PatrolBoard);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : patrolLevel(level.id), seed: 12345, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'night', weather: 'rain' }, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 700, best: null,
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
    // A level with no proved seeds is never played in 3D, whatever the switch says.
    expect(provedPool({ id: 'w2-1' })).toEqual([]);
    expect(() => patrolServedSeed({ id: 'w2-1' }, 1)).toThrow(/no proved seeds/);
    expect(choose.playsPalm3D(today.level('w2-1'), new Set<WorldId | 'endless'>(['w2']))).toBe(false);
    // Nothing in the 3D board reads today's certified pools.
    for (const f of readdirSync('src/arcade/games/palm-patrol/play')) expect(readFileSync(`src/arcade/games/palm-patrol/play/${f}`, 'utf8'), f).not.toMatch(/certified/);
    expect(Object.keys(certified.levels).length).toBeGreaterThan(0);
  });

  it('cheers for the chosen player name\'s own saved Endless best, and for no best when that name has none', () => {
    const scores = [{ game: 'palm-patrol', name: 'Tavi', score: 480 }, { game: 'crab-crossing', name: 'Mele', score: 900 }];
    const el = (name: string) => on.Board(props('endless', { scores, family: { mode: 'solo', strength: 'gentle', names: [name, 'Bibi'] } }) as never) as unknown as El;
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
    }
    for (const id of ['w2-2', 'w6-1', 'learn-1'] as const) for (const view of [PHONE, SHORT]) expect(on.headerMode!(on.level(id), view)).toBeUndefined();
    // The shared screen is not changed for Palm Patrol: the header comes from the entry's own choice.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/palm-patrol|playsPalm3D|PALM_3D/);
  });

  it('puts the frame meter on the Pause sheet and resets it on the level map', () => {
    const extra = (on.PauseExtra as (p: { level: unknown }) => El)({ level: on.level('w1-1') });
    expect(extra.type).toBe(PalmPauseMeter);
    expect(extra.props).toEqual({ level: on.level('w1-1'), on: ON });
    expect(on.onMap).toBe(resetPalmTally);
  });

  it('keeps a world off until its own name is in the set', () => {
    const endlessOnly = withPalm3D(today, new Set<WorldId | 'endless'>(['endless']));
    expect(endlessOnly.level('w1-3')).toBe(old.palmLevel('w1-3'));
    expect((endlessOnly.Board(props('endless') as never) as unknown as El).type).toBe(PatrolBoard);
    todayBoard(endlessOnly, endlessOnly.level('w1-1'));
    const worldOnly = withPalm3D(today, new Set<WorldId | 'endless'>(['w1']));
    todayBoard(worldOnly, 'endless');
    expect(worldOnly.headerMode!('endless', PHONE)).toBeUndefined();
    // Number Grove has no 3D levels yet: switching it on changes nothing.
    const grove = withPalm3D(today, new Set<WorldId | 'endless'>(['learn']));
    for (const id of ['learn-1', 'learn-4', 'learn-8'] as const) {
      expect(grove.level(id)).toBe(old.palmLevel(id));
      todayBoard(grove, grove.level(id));
    }
  });
});

describe('modules', () => {
  it('keeps effects, scenery, launchers, Number Grove and the 3D cards and copy in their own modules behind the switch', () => {
    const files = readdirSync('src/arcade/games/palm-patrol/play');
    for (const f of ['effects.ts', 'scenery.ts', 'launchers.ts', 'numberGrove.ts', 'words.ts', 'choose.ts', 'header.ts', 'entry.tsx']) expect(files).toContain(f);
    // Only the switch's own module and the entry decide what plays; the board never asks.
    expect(readFileSync('src/arcade/games/palm-patrol/play/Board.tsx', 'utf8')).not.toMatch(/PALM_3D/);
  });

  it('runs no orientation lock', () => {
    const dir = 'src/arcade/games/palm-patrol/play';
    for (const f of readdirSync(dir)) expect(readFileSync(`${dir}/${f}`, 'utf8'), f).not.toMatch(/screen-orientation|ScreenOrientation|lockAsync/);
  });
});
