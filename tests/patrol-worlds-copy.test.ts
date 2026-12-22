/**
 * PP1.12 (issue #236): what changes around the game in Worlds 2 to 6, which play the 3D grove like every world
 * since PP1.17 retired the 2D game and its switch. Each world shows its 3D level cards (three star goals, no time
 * limit), the 3D goal line, the 3D result words, its own world note and its own scenery. The 48 level ids, level and
 * world names and wave counts, the tagline and the word games' word list stay as they are.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Suspense } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ View: 'View' }));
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
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Beach' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: function BeachBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/Board', () => ({ PatrolBoard: function PatrolBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/PauseMeter', () => ({ PalmPauseMeter: function PalmPauseMeter() { return null; } }));

const { arcadePlays } = await import('../src/arcade/plays');
const { arcadeGames, palmWorlds } = await import('../src/arcade/registry');
const { PatrolBoard3D, PalmPauseMeter3D } = await import('../src/arcade/games/palm-patrol/play/entry');
const { palmWorldNote } = await import('../src/arcade/games/palm-patrol/play/notes');
const { sceneryCycle } = await import('../src/arcade/games/palm-patrol/play/scenery');
const { patrolLevel, patrolLevels } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { retiredLevel } = await import('../src/arcade/games/palm-patrol/patrol/retired');
const { PATROL_GOAL, patrolDetail, patrolTerminal } = await import('../src/arcade/games/palm-patrol/play/words');

type El = { type: unknown; props: Record<string, unknown> };
const shipped = arcadePlays['palm-patrol'];
type Level = (typeof shipped.levels)[number];
const LATER = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
const WORLDS = ['w1', ...LATER] as const;
const PHONE = { width: 390, height: 844, players: 1 as const };
const props = (level: unknown) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Pela'] }, scores: [],
});
/** The 3D board inside the Suspense boundary the entry wraps it in. */
function board3D(level: Level | 'endless') {
  const outer = shipped.Board(props(level) as never) as unknown as El;
  expect(outer.type).toBe(Suspense);
  const inner = outer.props.children as El;
  expect(inner.type).toBe(PatrolBoard3D);
  return inner;
}
const call = (c: unknown, p: Record<string, unknown>) => (c as (p: Record<string, unknown>) => El | null)(p);
/** True when a level's card, goal, header, board and Pause sheet are the 3D grove's. */
function expect3D(level: Level) {
  const card = patrolLevel(level.id)!;
  expect(shipped.level(level.id), level.id).toBe(card);
  expect(shipped.levels.find(l => l.id === level.id), level.id).toBe(card);
  for (const together of [false, true]) expect(shipped.goal!(card, together), level.id).toBe(PATROL_GOAL);
  expect(shipped.headerMode!(card, PHONE), level.id).toBe('controls');
  const extra = call(shipped.PauseExtra, { level: card }) as El;
  expect((extra.props.children as El).type, level.id).toBe(PalmPauseMeter3D);
  const b = board3D(card);
  expect(b.props.level, level.id).toBe(card);
  expect(b.props.scenery, level.id).toEqual([level.world]);
  expect(sceneryCycle(card), level.id).toEqual([level.world]);
}

describe('Worlds 1 to 6 in the 3D grove', () => {
  it('shows every world\'s 3D level cards: three star goals, none with a time limit, and the 3D goal line', () => {
    for (const level of shipped.levels.filter(l => l.world !== 'learn')) {
      expect3D(level);
      const card = shipped.level(level.id);
      expect(card.goals, level.id).toHaveLength(3);
      expect(card.goals.join(' '), level.id).not.toMatch(/under|\ds\b|second|time/i);
    }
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
      const note = shipped.worldNote!(w)!;
      expect(note, w).toBe(palmWorldNote(w));
      expect(note, w).not.toBe(palmWorlds.find(x => x.id === w)!.detail);
      expect(note, w).not.toMatch(/second|time|boss|fast|hidden/i);
      expect(note.length, w).toBeLessThanOrEqual(64);
      notes.add(note);
    }
    expect(notes.size).toBe(LATER.length);
    // Coconut Cove's note and Number Grove's stay as the registry writes them (the map shows the registry's when none is given).
    for (const w of ['w1', 'learn'] as const) {
      expect(shipped.worldNote!(w), w).toBeUndefined();
      expect(palmWorldNote(w), w).toBeUndefined();
    }
  });

  it('cycles Endless through all six worlds\' scenery, Coconut Cove first', () => {
    expect(board3D('endless').props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(sceneryCycle('endless')).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(shipped.goal!('endless', false)).toBe(PATROL_GOAL);
  });
});

describe('what stays the same', () => {
  /** A fingerprint of a value written as JSON, so a test can pin it without writing it out. */
  const print = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

  it('keeps all 48 level ids, level names, world names and wave counts', () => {
    const arcade = shipped.levels.filter(l => l.world !== 'learn');
    expect(patrolLevels.map(l => l.id)).toEqual(arcade.map(l => l.id));
    expect(patrolLevels).toHaveLength(48);
    // The old 2D game's names and wave counts, frozen in patrol/retired.ts when PP1.17 retired it.
    for (const level of patrolLevels) {
      const was = retiredLevel(level.id);
      expect(level.name, level.id).toBe(was.name);
      expect(level.world, level.id).toBe(level.id.slice(0, 2));
      expect(level.index, level.id).toBe(Number(level.id.slice(3)));
      expect(level.waves, level.id).toBe(was.waves);
    }
    // The six worlds' ids, names and the registry's notes, as program/4.0 has them before this change.
    expect(palmWorlds.map(w => w.id)).toEqual([...WORLDS, 'learn']);
    expect(print(palmWorlds.map(w => [w.id, w.name, w.detail]))).toBe(WORLDS_PRINT);
    expect(print(shipped.levels.map(l => [l.id, l.name, l.world]))).toBe(LEVELS_PRINT);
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
