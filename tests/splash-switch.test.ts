/**
 * splash p1.08 (issue #476): Fruit Splash switched on in a test, as a local dev setup may. Its play entry is the game's
 * own (play/entry.tsx); its map shows World 1 and Free Play only; W1-8 has no next level; a round's stars and best
 * are saved under the arcade's usual level ids, and nothing of a round in progress is saved. With the switch off, as
 * it ships, see tests/splash-switch-off.test.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import { createSplash, splashResult } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { fixed, play, sweepScript } from './fixtures/splash';

vi.mock('../src/arcade/types', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/types')>();
  const off = ['tall-order'] as const;
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as never) && !(off as readonly string[]).includes(id as string);
  return {
    ...actual,
    arcadeOffIds: off,
    playableArcade,
    playableArcadeIds: actual.arcadeIds.filter(playableArcade),
    keptArcadeId: (id: unknown) => typeof id === 'string' && id.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && !playableArcade(id),
  };
});
// The play table loads without native renderers in Node, as tests/arcade-plays.test.ts does.
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null }));

const { arcadePlays } = await import('../src/arcade/plays');
const { arcadeGames } = await import('../src/arcade/registry');
const { nextLevelId, shownWorlds } = await import('../src/arcade/presentation');
const { arcadeTransition, gameProgress, arcadeLearner } = await import('../src/arcade/progress');

describe('Fruit Splash switched on', () => {
  const play = arcadePlays['fruit-splash']!;
  const game = arcadeGames.find(g => (g.id as string) === 'fruit-splash')!;

  it("plays from the game's own entry, with World 1's eight levels, and its map shows World 1 and Free Play only", () => {
    expect(play).toBeDefined();
    expect(game).toBeDefined();
    expect(play.levels.map(l => l.id)).toEqual(['w1-1', 'w1-2', 'w1-3', 'w1-4', 'w1-5', 'w1-6', 'w1-7', 'w1-8']);
    expect(shownWorlds(game, play.levels).map(w => w.id)).toEqual(['w1']);
    expect(nextLevelId(play.levels, 'w1-1')).toBe('w1-2');
    expect(nextLevelId(play.levels, 'w1-8')).toBeUndefined();
    for (const level of [...play.levels, 'endless' as const]) expect(play.goal?.(level, false)?.length).toBeGreaterThan(0);
    // The shared header stays above the board, and the round keeps inside the safe areas, until splash p1.13.
    expect(play.headerMode).toBeUndefined();
    expect(play.edgeToEdge).toBeUndefined();
    expect(play.learningSkill(play.levels[0])).toBeNull();
  });

  it('saves stars and best under the usual level id, and Free Play to the family board with no level stars', () => {
    const s0 = createSplash(splashLevel('w1-1'), 3, false);
    const r = splashResult(play_(s0))!;
    expect(r.stars).toBe(3);
    const after = arcadeTransition(undefined, 'tester', { type: 'finish', game: 'fruit-splash', level: 'w1-1', stars: r.stars, score: r.score, round: 'r1', name: 'Tester' });
    const progress = gameProgress(arcadeLearner(after, 'tester'), 'fruit-splash');
    expect(progress.stars).toEqual({ 'w1-1': 3 });
    expect(progress.best).toBe(r.score);
    const free = arcadeTransition(after, 'tester', { type: 'finish', game: 'fruit-splash', level: 'endless', stars: 0, score: 9, round: 'r2', name: 'Tester' });
    expect(free.scores).toEqual(expect.arrayContaining([expect.objectContaining({ game: 'fruit-splash', score: 9 })]));
    expect(gameProgress(arcadeLearner(free, 'tester'), 'fruit-splash').stars).toEqual({ 'w1-1': 3 });
    // No round in progress is saved: the only things a finish writes are the arcade's usual ones.
    expect(JSON.stringify(free)).not.toMatch(/hands|objects|carry/);
  });
});
const play_ = (s: ReturnType<typeof createSplash>) => play(s, sweepScript(s), fixed(1 / 60));
