/**
 * p1.08 (issue #217): "Show me", the words under it and the Helper line follow the level. A level
 * switched on in play/choose.ts gets the 3D lesson and the new words; a level still switched off,
 * and the call with no level, keep today's exactly (pinned here); Endless follows
 * `RAIL_3D.has("endless")`. Every other game's lesson and words are unchanged: the same whichever
 * Rail Parade worlds are on, with the sheet active and not.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeLevel, WorldId } from '../src/arcade/types';
import { lazyNames, lessonValue, type LazyNames } from './helpers/lesson-elements';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: function CrossingLesson() { return null; } }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: function GridTeaching() { return null; } }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

/** Puts back the worlds the set held before a test changed it. */
let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; vi.resetModules(); });

type Level = ArcadeLevel | 'endless';
type El = { type: { name?: string }; props: Record<string, unknown> };
/** The app's modules as they load when exactly these Rail Parade worlds play the 3D parade. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/rail-parade/play/choose');
  const served = choose.RAIL_3D as Set<WorldId | 'endless'>, prior = [...served];
  restore = () => { served.clear(); for (const w of prior) served.add(w); };
  served.clear();
  for (const w of on) served.add(w);
  const { arcadePlays } = await import('../src/arcade/plays');
  const { arcadeGames } = await import('../src/arcade/registry');
  // The lazily loaded drawings of this very load, named so lessons from two loads compare by what they draw.
  return { plays: arcadePlays, games: arcadeGames, play: arcadePlays['rail-parade'], names: await lazyNames() };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type Play = Loaded['play'];

// Today's words, as Rail Parade gives them before p1.08 (the Helper line is the screen's own).
const TODAY_TEACH = 'Mama walks on her own. Swipe or tap to turn. Avoid the edge, the parade, and the brown tree snake.';
const TODAY_LEARN = 'The world waits for your next swipe. Take all the time you need.';
const TODAY_HELPER = 'Slower play. Five hearts. Same stars.';
// The new words, for a switched-on level.
const WALK = 'Your parade keeps walking on its own. Swipe to turn toward a mango, and a new chick joins the line. Turn before you reach the fence or your own parade.';
const SNAKE = `${WALK} The brown tree snake slides along his row, so steer around him.`;
const NEW_HELPER = 'The parade walks slower, with a moment more to turn before a bump. Five hearts. Same stars.';

const learningOf = (level?: Level) => !!level && level !== 'endless' && level.world === 'learn';
const teach = (play: Play, level?: Level, outfit = 'sunhat', active = true) => {
  const el = (play.Teach as (p: object) => El)({ learning: learningOf(level), together: false, goal: 'Goal', onTone: () => {}, outfit, active, level });
  return { type: el.type.name, props: el.props };
};
const words = (play: Play, level?: Level, together = false) => play.teachingDetail!(learningOf(level), together, level);
const helper = (play: Play, level?: Level) => (play.helperDetail as (learning: boolean, level?: Level) => string)(learningOf(level), level);
const name = (level?: Level) => (level === undefined ? 'no level' : level === 'endless' ? level : level.id);

/** Everything the screen asks of one game's lesson, words and Helper line, for every level and none. */
function surfaceOf(play: Play, names: LazyNames) {
  const out: unknown[] = [];
  for (const level of [undefined, ...play.levels, 'endless' as const]) {
    for (const learning of [false, true]) for (const together of [false, true]) {
      // The lesson as the open sheet draws it, and as a closing or backgrounded sheet does.
      const lesson = [true, false].map(active => {
        const el = play.Teach ? (play.Teach as (p: object) => El)({ learning, together, goal: 'Goal', onTone: () => {}, outfit: 'sunhat', active, level }) : null;
        // Palm Patrol's switched-on lesson (PP1.11) wraps a lazily loaded drawing, a new object on each load, so the
        // lesson is read by the names of what it draws (tests/helpers/lesson-elements.ts).
        return el && lessonValue(el, names);
      });
      out.push([
        name(level), learning, together,
        ...lesson,
        play.teachingDetail?.(learning, together, level) ?? null,
        typeof play.helperDetail === 'function' ? play.helperDetail(learning, level) : play.helperDetail ?? null,
      ]);
    }
  }
  return out;
}
const others = (m: Loaded) => Object.fromEntries(m.games.filter(g => g.id !== 'rail-parade').map(g => [g.id, surfaceOf(m.plays[g.id], m.names)]));

describe('with the switch empty', () => {
  it("keeps today's lesson, words and Helper line for every level and for no level", async () => {
    const { play } = await withWorlds();
    for (const level of [undefined, ...play.levels, 'endless' as const]) {
      const learning = learningOf(level);
      expect(teach(play, level), name(level)).toEqual({ type: 'GridTeaching', props: { learning } });
      for (const together of [false, true]) expect(words(play, level, together), name(level)).toBe(learning ? TODAY_LEARN : TODAY_TEACH);
      expect(helper(play, level), name(level)).toBe(TODAY_HELPER);
    }
    // The short calls other code may still make.
    expect(play.teachingDetail!(false, false)).toBe(TODAY_TEACH);
    expect(play.teachingDetail!(true, false)).toBe(TODAY_LEARN);
    expect((play.helperDetail as (l: boolean) => string)(false)).toBe(TODAY_HELPER);
  });
});

describe('with World 1 and Endless switched on in a test', () => {
  it('gives World 1 the 3D lesson, with the outfit and active passed through and no sound hook', async () => {
    const { play } = await withWorlds('w1', 'endless');
    for (const id of ['w1-1', 'w1-4', 'w1-5', 'w1-8'] as const) {
      expect(teach(play, play.level(id)), id).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true } });
      expect(teach(play, play.level(id), 'starlight', false), id).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'starlight', active: false } });
    }
    expect(teach(play, 'endless')).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true } });
  });

  it('gives World 1 the new words: no snake until the fifth level, and the snake in Endless', async () => {
    const { play } = await withWorlds('w1', 'endless');
    for (const i of [1, 2, 3, 4]) expect(words(play, play.level(`w1-${i}` as never)), `w1-${i}`).toBe(WALK);
    for (const i of [5, 6, 7, 8]) expect(words(play, play.level(`w1-${i}` as never)), `w1-${i}`).toBe(SNAKE);
    expect(words(play, 'endless')).toBe(SNAKE);
    for (const level of [...play.levels.filter(l => l.world === 'w1'), 'endless' as const]) {
      expect(words(play, level, true), name(level)).toBe(words(play, level, false));
      expect(words(play, level), name(level)).not.toMatch(/Mama|step/i);
      expect(helper(play, level), name(level)).toBe(NEW_HELPER);
    }
  });

  it("keeps today's lesson, words and Helper line for Worlds 2 to 6, Clever Chicks and no level", async () => {
    const { play } = await withWorlds('w1', 'endless');
    for (const level of [undefined, ...play.levels.filter(l => l.world !== 'w1')]) {
      const learning = learningOf(level);
      expect(teach(play, level), name(level)).toEqual({ type: 'GridTeaching', props: { learning } });
      expect(words(play, level), name(level)).toBe(learning ? TODAY_LEARN : TODAY_TEACH);
      expect(helper(play, level), name(level)).toBe(TODAY_HELPER);
    }
  });

  it('lets Endless follow its own name in the set, as the board does', async () => {
    const w1Only = (await withWorlds('w1')).play;
    expect(teach(w1Only, 'endless').type).toBe('GridTeaching');
    expect(words(w1Only, 'endless')).toBe(TODAY_TEACH);
    expect(helper(w1Only, 'endless')).toBe(TODAY_HELPER);
    expect(teach(w1Only, w1Only.level('w1-1')).type).toBe('LazyParadeLesson');
    const endlessOnly = (await withWorlds('endless')).play;
    expect(teach(endlessOnly, 'endless').type).toBe('LazyParadeLesson');
    expect(words(endlessOnly, 'endless')).toBe(SNAKE);
    expect(helper(endlessOnly, 'endless')).toBe(NEW_HELPER);
    expect(teach(endlessOnly, endlessOnly.level('w1-1')).type).toBe('GridTeaching');
    expect(words(endlessOnly, endlessOnly.level('w1-1'))).toBe(TODAY_TEACH);
  });
});

describe('every other game', () => {
  it("keeps its lesson, words and Helper line whichever Rail Parade worlds are on", async () => {
    const empty = await withWorlds(), off = others(empty);
    const on = others(await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'));
    expect(Object.keys(off)).toHaveLength(empty.games.length - 1);
    expect(Object.keys(off)).toContain('crab-crossing');
    expect(on).toEqual(off);
  });
});

/**
 * p1.10 (issue #219): with `learn` switched on in a test, Clever Chicks gets its own lesson (one
 * untimed swipe onto the next tile), words, Helper line and card line, which say "answers" and
 * "wrong tiles"; its levels are the new ones with the new rules version. Switched off, the eight
 * levels keep today's board, words and rules version.
 */
describe('with Clever Chicks switched on in a test', () => {
  it('gives the learning levels the 3D lesson, its words, Helper line and card line', async () => {
    const { play } = await withWorlds('learn');
    const { LEARN_HELPER, LEARN_TEACHING, learnGoal } = await import('../src/arcade/games/rail-parade/play/words');
    for (const level of play.levels.filter(l => l.world === 'learn')) {
      expect(teach(play, level), level.id).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true, learning: true } });
      expect(words(play, level), level.id).toBe(LEARN_TEACHING);
      expect(helper(play, level), level.id).toBe(LEARN_HELPER);
      expect(play.goal!(level, false), level.id).toBe(learnGoal(level.index > 4 ? (level as unknown as { learn: { word: string } }).learn.word : null));
      expect(level, level.id).toMatchObject({ rulesVersion: 3, cols: 10, rows: 10 });
      expect(level.goals.slice(1), level.id).toEqual(['At most one wrong tile', 'No wrong tiles']);
    }
    expect(LEARN_TEACHING).toMatch(/answers/);
    expect(LEARN_HELPER).toMatch(/answer/);
    expect(LEARN_HELPER).toMatch(/wrong tiles/i);
    // The other worlds keep today's.
    expect(teach(play, play.level('w1-1'))).toEqual({ type: 'GridTeaching', props: { learning: false } });
  });

  it("keeps today's learning levels while learn is off", async () => {
    const { play } = await withWorlds('w1', 'endless');
    for (const level of play.levels.filter(l => l.world === 'learn')) {
      expect(teach(play, level), level.id).toEqual({ type: 'GridTeaching', props: { learning: true } });
      expect(words(play, level), level.id).toBe(TODAY_LEARN);
      expect((level as { rulesVersion?: number }).rulesVersion, level.id).toBe(2);
    }
  });
});
