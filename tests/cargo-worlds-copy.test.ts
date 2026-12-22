/**
 * CC1.12 (issue #259): Canoe Cargo's Worlds 2 to 6 in 3D. Each world shows its 3D level cards
 * (hearts-based star goals with no bundle-count limit), the 3D goal line, the 3D Helper words, the 3D
 * result line, its own world note and its own harbor. The 48 level ids, the level and world names, the
 * tagline and the word games' word list stay as they are.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ArcadePlay } from '../src/arcade/plays';
import type { ArcadeLevel } from '../src/arcade/types';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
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
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

const { arcadePlays } = await import('../src/arcade/plays');
const { arcadeGames, cargoWorlds } = await import('../src/arcade/registry');
const { cargoLevel, cargoScoredSeed } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { LazyCargoBoard3D } = await import('../src/arcade/games/canoe-cargo/play/lazy');
const { cargoWorldNote } = await import('../src/arcade/games/canoe-cargo/play/notes');
const { CARGO_FREE_PLAY_HELPER, CARGO_HELPER, cargoGoal } = await import('../src/arcade/games/canoe-cargo/play/words');
const { cargoResult, createCargo3D } = await import('../src/arcade/games/canoe-cargo/cargo/engine');
const { decodeInputs, realEngine, replay } = await import('../src/arcade/games/canoe-cargo/cargo/bot');
const { cargoTarget, openingRows } = await import('../src/arcade/games/canoe-cargo/cargo/pace');
const { provedCargo } = await import('../src/arcade/games/canoe-cargo/cargo/proved');

type El = { type: unknown; props: Record<string, unknown> };
const play = arcadePlays['canoe-cargo'];
const LATER = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
const WORLDS = ['w1', ...LATER] as const;
const PHONE = { width: 390, height: 844, players: 1 as const };
const props = (level: unknown) => ({
  level, seed: 2718281828, helper: false, active: true, outfit: 'explorer', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 797, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Lino'] }, scores: [],
});
const helperOf = (p: ArcadePlay, learning: boolean, level?: ArcadeLevel | 'endless') =>
  typeof p.helperDetail === 'function' ? p.helperDetail(learning, level) : p.helperDetail;

/** True when a level's card, goal, Helper words, header and board are the 3D hold's, in its own world's harbor. */
function expect3D(level: ArcadeLevel) {
  const card = cargoLevel(level.id);
  expect(card, level.id).not.toBeNull();
  expect(play.level(level.id), level.id).toEqual(card);
  expect(play.levels.find(l => l.id === level.id), level.id).toEqual(card);
  for (const together of [false, true]) expect(play.goal!(card, together), level.id).toBe(cargoGoal(card));
  expect(helperOf(play, false, card), level.id).toBe(CARGO_HELPER);
  expect(play.headerMode!(card, PHONE), level.id).toBe('controls');
  const board = play.Board(props(card) as never) as unknown as El;
  expect(board.type, level.id).toBe(LazyCargoBoard3D);
  expect(board.props.level, level.id).toEqual(card);
  expect(board.props.scenery, level.id).toEqual([level.world]);
}

describe('Worlds 2 to 6', () => {
  const on = play;

  it('shows every later world\'s 3D level cards: hearts-based star goals with no bundle-count limit, and the 3D goal line', () => {
    for (const level of play.levels.filter(l => (LATER as readonly string[]).includes(l.world))) {
      expect3D(level);
      const card = on.level(level.id), target = cargoTarget(level.id)!;
      expect(card.goals, level.id).toEqual([`Send ${target} canoes`, 'Need one wave rescue at most', 'Need no wave rescue']);
      expect(card.goals.join(' '), level.id).not.toMatch(/loads|bundles|under|second|time/i);
      expect(on.goal!(card, false), level.id).toBe(`Pack full rows. Send ${target} canoes sailing.`);
    }
    // The canoe targets climb from World 2's 7 to World 6's 17, as the spec's world table has them.
    expect(LATER.map(w => [1, 8].map(n => cargoTarget(`${w}-${n}` as const)))).toEqual([[7, 9], [9, 11], [11, 13], [13, 15], [15, 17]]);
  });

  it('gives every later world and Free Play the 3D Helper words', () => {
    expect(CARGO_HELPER).toBe('Five hearts, slower falling, extra landing time and gentler tides. Same stars.');
    for (const w of LATER) for (const n of [1, 5, 8]) expect(helperOf(on, false, on.level(`${w}-${n}` as const)), `${w}-${n}`).toBe(CARGO_HELPER);
    expect(helperOf(on, false, 'endless')).toBe(CARGO_FREE_PLAY_HELPER);
  });

  it('serves only each level\'s proved seeds, through cargoScoredSeed, on every start and retry', () => {
    for (const level of on.levels.filter(l => l.world !== 'learn')) {
      const card = cargoLevel(level.id);
      expect(card.seeds, level.id).toBe(provedCargo.levels[level.id]);
      for (const e of [0, 1, 7, 2 ** 31, 2 ** 32 - 1, 987654321]) expect(card.seeds, `${level.id} ${e}`).toContain(cargoScoredSeed(card, e));
      expect(new Set(Array.from({ length: 8 }, (_, e) => cargoScoredSeed(card, e))).size, level.id).toBe(8);
    }
  });

  it('words the result line with canoes sailed and rescues, and crates freed only where opening or tide crates came in', () => {
    const proofs: { levels: Record<string, Record<string, { off: string }>> } = JSON.parse(readFileSync(new URL('./fixtures/cargo-proofs.json', import.meta.url), 'utf8'));
    for (const w of WORLDS) {
      for (const n of [1, 8]) {
        const id = `${w}-${n}` as const, seed = provedCargo.levels[id][0];
        const end = replay(realEngine, createCargo3D(id, seed, false), decodeInputs(proofs.levels[id][String(seed)].off));
        const result = cargoResult(end)!;
        expect(result.stars, id).toBe(3);
        const canoes = `${end.canoes} canoe${end.canoes === 1 ? '' : 's'} sailed`;
        if (openingRows(id) > 0) expect(result.detail, id).toBe(`${canoes} · 0 rescues · ${end.freed} crate${end.freed === 1 ? '' : 's'} freed`);
        else expect(result.detail, id).toBe(`${canoes} · 0 rescues`);
        expect(result.detail, id).not.toMatch(/loads|bundles|time|second/i);
      }
    }
    // Free Play: crates freed only once a tide has brought some in.
    const calm = { ...createCargo3D('endless', 5), phase: 'finished' as const, canoes: 6, lines: 6, rescues: 1 };
    expect(cargoResult(calm)!.detail).toBe('6 canoes sailed · 1 rescue');
    expect(cargoResult({ ...calm, tides: 2, freed: 9 })!.detail).toBe('6 canoes sailed · 1 rescue · 9 crates freed');
  });

  it('gives each later world its own 3D note, about its own idea, and keeps Picnic Harbor\'s', () => {
    const notes = new Set<string>();
    const ideas: Record<(typeof LATER)[number], RegExp> = { w2: /stuck crates/i, w3: /tides.*wide gap/i, w4: /narrow.*two columns/i, w5: /moves two columns/i, w6: /tallest.*alternating edges/i };
    for (const w of LATER) {
      const note = on.worldNote!(w)!;
      expect(note, w).toBe(cargoWorldNote(w));
      expect(note, w).not.toBe(cargoWorlds.find(x => x.id === w)!.detail);
      expect(note, w).toMatch(ideas[w]);
      expect(note, w).not.toMatch(/loads|bundles|second|time|button/i);
      expect(note.length, w).toBeLessThanOrEqual(64);
      notes.add(note);
    }
    expect(notes.size).toBe(LATER.length);
    // Picnic Harbor's note and Number Voyage's stay as the registry writes them (the map shows the registry's when none is given).
    expect(on.worldNote!('w1')).toBeUndefined();
    expect(on.worldNote!('learn')).toBeUndefined();
  });

  it('sails Free Play through all six harbors', () => {
    const board = on.Board(props('endless') as never) as unknown as El;
    expect(board.type).toBe(LazyCargoBoard3D);
    expect(board.props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(on.goal!('endless', false)).toBe(cargoGoal('endless'));
  });
});

describe('what stays the same', () => {
  /** A fingerprint of a value written as JSON, so a test can pin it without writing it out. */
  const print = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

  it('keeps all 48 level ids, level names and world names', () => {
    const arcade = play.levels.filter(l => l.world !== 'learn');
    expect(arcade).toHaveLength(48);
    // The ids, names and the registry's notes, as program/4.0 had them before this change.
    expect(cargoWorlds.map(w => w.id)).toEqual([...WORLDS, 'learn']);
    expect(print(cargoWorlds.map(w => [w.id, w.name, w.detail]))).toBe(WORLDS_PRINT);
    expect(print(play.levels.map(l => [l.id, l.name, l.world]))).toBe(LEVELS_PRINT);
  });

  it('keeps the tagline and hero, so "Dress Poko" stays', () => {
    const cargo = arcadeGames.find(g => g.id === 'canoe-cargo')!;
    expect(print([cargo.name, cargo.tagline, cargo.hero])).toBe(TAGLINE_PRINT);
    expect(cargo.hero).toBe('Poko the cargo captain');
  });

  it('adds no word to the word games\' list and takes none away', async () => {
    // What 4.0.0 (21) shipped. The list reads the registry's taglines, names and notes, never the 3D notes.
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/);
    const now = (await import('../src/wordgames/lexicon')).getWordLexicon();
    expect(before.filter(word => !now.has(word)), 'taken away').toEqual([]);
    expect([...now].filter(word => !before.includes(word)), 'added').toEqual([]);
    expect(readFileSync('src/wordgames/lexicon.ts', 'utf8')).not.toMatch(/canoe-cargo|worldNote/);
  });

  it('leaves the shared registry, screen and kit untouched by this game\'s worlds', () => {
    expect(readFileSync('src/arcade/registry.ts', 'utf8')).not.toMatch(/cargoWorldNote|canoe-cargo\/play/);
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/cargo/i);
  });
});

const WORLDS_PRINT = '9189d893e20b71fe';
const LEVELS_PRINT = 'f2a480170fe124c0';
const TAGLINE_PRINT = '986815eae514c019';
