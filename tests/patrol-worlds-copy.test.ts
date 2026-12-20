/**
 * PP1.12 (issue #236): what changes around the game when a test's own PALM_3D set plays Worlds 2 to 6 in
 * 3D. Each world turned on shows its 3D level cards (three star goals, no time limit), the 3D goal line, the
 * 3D result words, its own world note and its own scenery, decided level by level; every world left off
 * keeps today's. The 48 level ids, level and world names and wave counts, the tagline and the word games'
 * word list stay as they are. PP1.16 ships the exported set holding every world, Number Grove and Endless (the
 * gate build); this file empties it as it loads, so the entry it reads is today's own.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Suspense } from 'react';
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

const { arcadePlays } = await import('../src/arcade/plays');
const { arcadeGames, palmWorlds } = await import('../src/arcade/registry');
const choose = await import('../src/arcade/games/palm-patrol/play/choose');
// The worlds this file emptied go back once it is done.
afterAll(() => { const served = choose.PALM_3D as Set<string>; served.clear(); for (const w of palmShipped.worlds) served.add(w); });
const { withPalm3D, PatrolBoard3D, PalmPauseMeter3D } = await import('../src/arcade/games/palm-patrol/play/entry');
const { palmWorldNote } = await import('../src/arcade/games/palm-patrol/play/notes');
const { sceneryCycle } = await import('../src/arcade/games/palm-patrol/play/scenery');
const { patrolLevel, patrolLevels } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { PATROL_GOAL, patrolDetail, patrolTerminal } = await import('../src/arcade/games/palm-patrol/play/words');
const old = await import('../src/arcade/games/palm-patrol/engine');
const { PalmBoard } = await import('../src/arcade/action/Playfield');

type El = { type: unknown; props: Record<string, unknown> };
const today = arcadePlays['palm-patrol'];
type Level = (typeof today.levels)[number];
const LATER = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
const WORLDS = ['w1', ...LATER] as const;
const set = (...ids: (WorldId | 'endless')[]) => new Set<WorldId | 'endless'>(ids);
const ALL_ON = set('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless');
const todayGoal = (learning: boolean) => (learning ? 'Toss at the answer that matches.' : 'Slide to aim. Hold to toss beetles into nets!');
const PHONE = { width: 390, height: 844, players: 1 as const };
const props = (level: unknown) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Pela'] }, scores: [],
});
/** The 3D board inside the Suspense boundary the entry wraps it in. */
function board3D(entry: typeof today, level: Level | 'endless') {
  const outer = entry.Board(props(level) as never) as unknown as El;
  expect(outer.type).toBe(Suspense);
  const inner = outer.props.children as El;
  expect(inner.type).toBe(PatrolBoard3D);
  return inner;
}
const call = (c: unknown, p: Record<string, unknown>) => (c as (p: Record<string, unknown>) => El | null)(p);
/** True when a level's card, goal, header, board and Pause sheet are today's 2D ones. */
function expectToday(entry: typeof today, level: Level) {
  expect(entry.level(level.id), level.id).toBe(old.palmLevel(level.id));
  expect(entry.levels.find(l => l.id === level.id), level.id).toBe(old.palmLevel(level.id));
  for (const together of [false, true]) expect(entry.goal!(level, together), level.id).toBe(todayGoal(level.world === 'learn'));
  expect(entry.headerMode!(level, PHONE), level.id).toBeUndefined();
  expect(call(entry.PauseExtra, { level }), level.id).toBeNull();
  expect((entry.Board(props(level) as never) as unknown as El).type, level.id).toBe(PalmBoard);
}
/** True when a level's card, goal, header, board and Pause sheet are the 3D grove's. */
function expect3D(entry: typeof today, level: Level, on: Set<WorldId | 'endless'>) {
  const card = patrolLevel(level.id)!;
  expect(entry.level(level.id), level.id).toBe(card);
  expect(entry.levels.find(l => l.id === level.id), level.id).toBe(card);
  for (const together of [false, true]) expect(entry.goal!(card, together), level.id).toBe(PATROL_GOAL);
  expect(entry.headerMode!(card, PHONE), level.id).toBe('controls');
  const extra = call(entry.PauseExtra, { level: card }) as El;
  expect((extra.props.children as El).type, level.id).toBe(PalmPauseMeter3D);
  const b = board3D(entry, card);
  expect(b.props.level, level.id).toBe(card);
  expect(b.props.scenery, level.id).toEqual([level.world]);
  expect(sceneryCycle(card, on), level.id).toEqual([level.world]);
}

describe('Worlds 2 to 6 turned on by a test\'s own set', () => {
  const on = withPalm3D(today, ALL_ON);

  it('leaves the set this file emptied at load empty, and the gate build shipped every world, Number Grove and Endless', () => {
    expect(choose.PALM_3D.size).toBe(0);
    expect(palmShipped.worlds).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });

  it('shows every later world\'s 3D level cards: three star goals, none with a time limit, and the 3D goal line', () => {
    for (const level of today.levels.filter(l => l.world !== 'learn')) {
      expect3D(on, level, ALL_ON);
      const card = on.level(level.id);
      expect(card.goals, level.id).toHaveLength(3);
      expect(card.goals.join(' '), level.id).not.toMatch(/under|\ds\b|second|time/i);
    }
    // Number Grove is not in this test's set, so it keeps today's cards.
    for (const level of today.levels.filter(l => l.world === 'learn')) expectToday(on, level);
  });

  it('words the result line with beetles netted, aim and hearts lost, and no time', () => {
    expect(patrolDetail(12, 64, 1)).toBe('Beetles netted 12 · 64% aim · 1 heart lost');
    expect(patrolDetail(30, 100, 0)).toBe('Beetles netted 30 · 100% aim · 0 hearts lost');
    const r = patrolTerminal({ cleared: true, outcome: 'cleared', stars: 3, score: 900 } as never, 20, 70, 2);
    expect(r.detail).toBe('Beetles netted 20 · 70% aim · 2 hearts lost');
    expect(r.detail).not.toMatch(/time|second|\ds\b/i);
  });

  it('gives each later world its own 3D note, with no time limit, boss or 2D-only idea, and keeps Coconut Cove\'s', () => {
    const notes = new Set<string>();
    for (const w of LATER) {
      const note = on.worldNote!(w)!;
      expect(note, w).toBe(palmWorldNote(w, ALL_ON));
      expect(note, w).not.toBe(palmWorlds.find(x => x.id === w)!.detail);
      expect(note, w).not.toMatch(/second|time|boss|fast|hidden/i);
      expect(note.length, w).toBeLessThanOrEqual(64);
      notes.add(note);
    }
    expect(notes.size).toBe(LATER.length);
    // Coconut Cove's note and Number Grove's stay as the registry writes them (the map shows the registry's when none is given).
    expect(on.worldNote!('w1')).toBe(today.worldNote?.('w1'));
    expect(on.worldNote!('learn')).toBe(today.worldNote?.('learn'));
  });

  it('cycles Endless through all six worlds\' scenery', () => {
    expect(board3D(on, 'endless').props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(on.goal!('endless', false)).toBe(PATROL_GOAL);
  });
});

describe('with a mixed set (Worlds 1, 3 and 5 and Endless): every swapped field decides per level', () => {
  const MIXED = set('w1', 'w3', 'w5', 'endless');
  const mixed = withPalm3D(today, MIXED);

  it('plays Worlds 1, 3 and 5 in 3D with their own cards, goals, notes, headers, boards and scenery', () => {
    for (const level of today.levels.filter(l => l.world === 'w1' || l.world === 'w3' || l.world === 'w5')) expect3D(mixed, level, MIXED);
    expect(mixed.worldNote!('w3')).toBe(palmWorldNote('w3', ALL_ON));
    expect(mixed.worldNote!('w5')).toBe(palmWorldNote('w5', ALL_ON));
  });

  it('keeps today\'s card, goal, note, header, board and Pause sheet for Worlds 2, 4 and 6 and Number Grove', () => {
    for (const level of today.levels.filter(l => l.world === 'w2' || l.world === 'w4' || l.world === 'w6' || l.world === 'learn')) expectToday(mixed, level);
    for (const w of ['w2', 'w4', 'w6', 'learn'] as const) expect(mixed.worldNote!(w), w).toBe(today.worldNote?.(w));
  });

  it('cycles Endless through only the worlds that are on, Coconut Cove first', () => {
    expect(board3D(mixed, 'endless').props.scenery).toEqual(['w1', 'w3', 'w5']);
    expect(sceneryCycle('endless', MIXED)).toEqual(['w1', 'w3', 'w5']);
  });

  it('shows no 3D note and keeps Endless in Coconut Cove with the checkpoint build\'s set (World 1 and Endless)', () => {
    const checkpoint = set('w1', 'endless');
    for (const w of [...WORLDS, 'learn'] as const) expect(palmWorldNote(w, checkpoint), w).toBeUndefined();
    expect(sceneryCycle('endless', checkpoint)).toEqual(['w1']);
    expect(board3D(withPalm3D(today, checkpoint), 'endless').props.scenery).toEqual(['w1']);
  });

  it('shows every later world\'s 3D note and moves Endless through all six worlds as it ships for the gate build', () => {
    const shipped = new Set(palmShipped.worlds as (WorldId | 'endless')[]);
    const entry = withPalm3D(today, shipped);
    for (const w of LATER) {
      expect(palmWorldNote(w, shipped), w).toBe(palmWorldNote(w, ALL_ON));
      expect(entry.worldNote!(w), w).toBe(palmWorldNote(w, ALL_ON));
    }
    // Coconut Cove's note and Number Grove's stay as the registry writes them.
    for (const w of ['w1', 'learn'] as const) expect(palmWorldNote(w, shipped), w).toBeUndefined();
    expect(sceneryCycle('endless', shipped)).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(board3D(entry, 'endless').props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
  });

  it('shows no 3D note and keeps Endless in Coconut Cove with the switch empty', () => {
    for (const w of [...WORLDS, 'learn'] as const) expect(palmWorldNote(w), w).toBeUndefined();
    expect(sceneryCycle('endless')).toEqual(['w1']);
    expect(withPalm3D(today)).toBe(today);
    expect(today.worldNote).toBeUndefined();
  });
});

describe('what stays the same', () => {
  /** A fingerprint of a value written as JSON, so a test can pin it without writing it out. */
  const print = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

  it('keeps all 48 level ids, level names, world names and wave counts', () => {
    const arcade = today.levels.filter(l => l.world !== 'learn');
    expect(patrolLevels.map(l => l.id)).toEqual(arcade.map(l => l.id));
    expect(patrolLevels).toHaveLength(48);
    for (const level of patrolLevels) {
      const was = old.palmLevel(level.id);
      expect(level.name, level.id).toBe(was.name);
      expect(level.world, level.id).toBe(was.world);
      expect(level.index, level.id).toBe(was.index);
      expect(level.waves, level.id).toBe(was.waves);
    }
    // The six worlds' ids, names and the registry's notes, as program/4.0 has them before this change.
    expect(palmWorlds.map(w => w.id)).toEqual([...WORLDS, 'learn']);
    expect(print(palmWorlds.map(w => [w.id, w.name, w.detail]))).toBe(WORLDS_PRINT);
    expect(print(today.levels.map(l => [l.id, l.name, l.world]))).toBe(LEVELS_PRINT);
  });

  it('keeps the tagline, which promises nothing the 3D grove changes', () => {
    const palm = arcadeGames.find(g => g.id === 'palm-patrol')!;
    expect(print([palm.name, palm.tagline, palm.hero])).toBe(TAGLINE_PRINT);
    expect(palm.tagline).not.toMatch(/move|slide|second|time|hurry|fast/i);
  });

  it('adds no word to the word games\' list and takes none away', async () => {
    // What 4.0.0 (21) shipped. The list reads the registry's taglines, names and notes, never the 3D notes.
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/);
    const now = (await import('../src/wordgames/lexicon')).getWordLexicon();
    expect(before.filter(word => !now.has(word)), 'taken away').toEqual([]);
    expect([...now].filter(word => !before.includes(word)), 'added').toEqual([]);
    expect(readFileSync('src/wordgames/lexicon.ts', 'utf8')).not.toMatch(/palm-patrol|worldNote/);
  });
});

const WORLDS_PRINT = 'e6321e7d9c488490';
const LEVELS_PRINT = 'f63b26c5dcee02b9';
const TAGLINE_PRINT = 'b074bb03771c0eef';
