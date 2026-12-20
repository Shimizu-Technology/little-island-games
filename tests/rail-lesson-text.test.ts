/**
 * p1.08 (issue #217), p1.10 (issue #219), p1.13: "Show me", the words under it and the Helper line
 * follow the level. Every arcade world and Endless get the 3D lesson and the parade's words, with the
 * snake named only where he patrols; Clever Chicks gets its own lesson, words, Helper line and card
 * line. With no level, the lesson follows `learning` and the words are Endless's.
 */
import { describe, expect, it, vi } from 'vitest';
import type { ArcadeLevel } from '../src/arcade/types';
import { arcadePlays } from '../src/arcade/plays';
import { LEARN_HELPER, LEARN_TEACHING, learnGoal } from '../src/arcade/games/rail-parade/play/words';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: function CrossingLesson() { return null; } }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

type Level = ArcadeLevel | 'endless';
type El = { type: { name?: string }; props: Record<string, unknown> };
const play = arcadePlays['rail-parade'];

const WALK = 'Your parade keeps walking on its own. Swipe to turn toward a mango, and a new chick joins the line. Turn before you reach the fence or your own parade.';
const SNAKE = `${WALK} The brown tree snake slides along his row, so steer around him.`;
const NEW_HELPER = 'The parade walks slower, with a moment more to turn before a bump. Five hearts. Same stars.';

const learningOf = (level?: Level) => !!level && level !== 'endless' && level.world === 'learn';
const teach = (level?: Level, outfit = 'sunhat', active = true, learning = learningOf(level)) => {
  const el = (play.Teach as (p: object) => El)({ learning, together: false, goal: 'Goal', onTone: () => {}, outfit, active, level });
  return { type: el.type.name, props: el.props };
};
const words = (level?: Level, together = false, learning = learningOf(level)) => play.teachingDetail!(learning, together, level);
const helper = (level?: Level, learning = learningOf(level)) => (play.helperDetail as (learning: boolean, level?: Level) => string)(learning, level);
const name = (level?: Level) => (level === undefined ? 'no level' : level === 'endless' ? level : level.id);
const arcade = () => [...play.levels.filter(l => l.world !== 'learn'), 'endless' as const];

describe('the six worlds and Endless', () => {
  it('get the 3D lesson, with the outfit and active passed through and no sound hook', () => {
    for (const level of arcade()) {
      expect(teach(level), name(level)).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true } });
      expect(teach(level, 'starlight', false), name(level)).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'starlight', active: false } });
    }
  });

  it('get the new words: no snake until World 1\'s fifth level, and the snake from there on and in Endless', () => {
    for (const i of [1, 2, 3, 4]) expect(words(play.level(`w1-${i}` as never)), `w1-${i}`).toBe(WALK);
    for (const level of arcade().filter(l => l === 'endless' || l.world !== 'w1' || l.index >= 5)) expect(words(level), name(level)).toBe(SNAKE);
    for (const level of arcade()) {
      expect(words(level, true), name(level)).toBe(words(level, false));
      expect(words(level), name(level)).not.toMatch(/Mama|step/i);
      expect(helper(level), name(level)).toBe(NEW_HELPER);
    }
  });

  it('with no level, gives the lesson by `learning`, and Endless\'s words and Helper line', () => {
    expect(teach(undefined)).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true } });
    expect(teach(undefined, 'sunhat', true, true)).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true, learning: true } });
    expect(words(undefined)).toBe(SNAKE);
    expect(words(undefined, false, true)).toBe(LEARN_TEACHING);
    expect(helper(undefined)).toBe(NEW_HELPER);
    expect(helper(undefined, true)).toBe(LEARN_HELPER);
    // The short calls other code may still make.
    expect(play.teachingDetail!(false, false)).toBe(SNAKE);
    expect(play.teachingDetail!(true, false)).toBe(LEARN_TEACHING);
    expect((play.helperDetail as (l: boolean) => string)(false)).toBe(NEW_HELPER);
  });
});

describe('Clever Chicks', () => {
  it('gives the learning levels the 3D lesson, its words, Helper line and card line', () => {
    for (const level of play.levels.filter(l => l.world === 'learn')) {
      expect(teach(level), level.id).toEqual({ type: 'LazyParadeLesson', props: { outfit: 'sunhat', active: true, learning: true } });
      expect(words(level), level.id).toBe(LEARN_TEACHING);
      expect(helper(level), level.id).toBe(LEARN_HELPER);
      expect(play.goal!(level, false), level.id).toBe(learnGoal(level.index > 4 ? (level as unknown as { learn: { word: string } }).learn.word : null));
      expect(level, level.id).toMatchObject({ rulesVersion: 3, cols: 10, rows: 10 });
      expect(level.goals.slice(1), level.id).toEqual(['At most one wrong tile', 'No wrong tiles']);
    }
    expect(LEARN_TEACHING).toMatch(/answers/);
    expect(LEARN_HELPER).toMatch(/answer/);
    expect(LEARN_HELPER).toMatch(/wrong tiles/i);
  });
});
