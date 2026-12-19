/**
 * p1.03: Rail Parade's off switch (spec: Off switch). With RAIL_3D empty, Rail Parade plays exactly
 * as it does at 47f3405e: today's levels, names, goals with steps, speeds and 10×10 board, its intro
 * and teaching text, the old board with its arrow pad, `helped` guessed from the stars, and no
 * orientation code. p1.12 ships the set holding every world, Clever Chicks and Endless, switched on
 * together; a mixed set (the checkpoint's World 1 and Endless) plays each level by its own version's
 * rules. Each test sets the set it needs and puts the shipped worlds back afterwards.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeResult, WorldId } from '../src/arcade/types';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: function RailBoard() { return null; } }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: function ParadeBoard() { return null; } }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: function RailPauseMeter() { return null; } }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: function GridTeaching() { return null; } }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

/** The set a test changed and what it held before, put back after the test. */
let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; vi.resetModules(); });

/** The app's modules as they load when exactly these Rail Parade worlds play the 3D parade. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/rail-parade/play/choose');
  const served = choose.RAIL_3D as Set<WorldId | 'endless'>, prior = [...served];
  restore = () => { served.clear(); for (const w of prior) served.add(w); };
  served.clear();
  for (const w of on) served.add(w);
  return loaded(choose);
}
/** The app's modules as they load with the set exactly as it ships. */
async function asShipped() {
  vi.resetModules();
  return loaded(await import('../src/arcade/games/rail-parade/play/choose'));
}
async function loaded(choose: typeof import('../src/arcade/games/rail-parade/play/choose')) {
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    choose,
    play: arcadePlays['rail-parade'],
    old: await import('../src/arcade/games/rail-parade/engine'),
    parade: await import('../src/arcade/games/rail-parade/parade/levels'),
    words: await import('../src/arcade/games/rail-parade/play/words'),
    meter: await import('../src/arcade/games/rail-parade/play/meter'),
    RailBoard: (await import('../src/arcade/games/rail-parade/View')).RailBoard,
    RailPauseExtra: (await import('../src/arcade/games/rail-parade/play/lazy')).LazyRailPauseExtra,
    ParadeBoard: (await import('../src/arcade/games/rail-parade/play/Board')).ParadeBoard,
    GridTeaching: (await import('../src/arcade/games/grid/Teaching')).GridTeaching,
  };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type El = { type: unknown; props: Record<string, unknown> & { children?: El } };

const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Kai', 'Bibi'] }, scores: [], ...over,
});
/** The old board as plays.tsx renders it, unwrapped from its padding view. */
function oldBoard(m: Loaded, level: unknown, over: Record<string, unknown> = {}) {
  const p = props(level, over), outer = m.play.Board(p as never) as unknown as El;
  expect(outer.type).toBe('View');
  expect(outer.props.style).toEqual({ flex: 1, paddingHorizontal: 7, paddingBottom: 8 });
  const inner = outer.props.children!;
  expect(inner.type).toBe(m.RailBoard);
  return { p, board: inner };
}
const TODAY_GOAL = 'Lead the chicks home. Watch for the tree snake!';
const TODAY_TEACH = 'Mama walks on her own. Swipe or tap to turn. Avoid the edge, the parade, and the brown tree snake.';

/** Every mode of Rail Parade: the six worlds, Clever Chicks and Endless (p1.12 switches them on together). */
const EVERY_MODE = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
/** Words that make Mama or Rilla the player, or promise a step limit (spec: Everything around the game). */
const OLD_PLAYER = /\bMama\b|\bRilla (walks|leads|turns|steps|runs)\b|\bsteps? or fewer\b|\bsteps?\b.*\blimit|\bmoves?\b/i;

describe('as it ships, every world switched on', () => {
  it('ships with every world, Clever Chicks and Endless switched on together', async () => {
    const mod = await import('../src/arcade/games/rail-parade/play/choose');
    const own = await import('../src/arcade/games/rail-parade/play/switch');
    const { worldIds } = await import('../src/arcade/types');
    expect([...mod.RAIL_3D]).toEqual(EVERY_MODE);
    expect(EVERY_MODE).toEqual([...worldIds, 'endless']);
    // One Set: choose.ts hands on the switch file's own.
    expect(mod.RAIL_3D).toBe(own.RAIL_3D);
    expect(readFileSync('src/arcade/games/rail-parade/play/switch.ts', 'utf8')).toMatch(/new Set\(\['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'\]\)/);
    expect(mod.railWholeGame()).toBe(true);
    // The whole-game pictures wait for every mode: leaving out any one of them keeps today's.
    const set = mod.RAIL_3D as Set<string>, shipped = [...set];
    for (const mode of EVERY_MODE) {
      try {
        set.delete(mode);
        expect(mod.railWholeGame(), `without ${mode}`).toBe(false);
      } finally { set.clear(); for (const m of shipped) set.add(m); }
    }
    expect([...set]).toEqual(EVERY_MODE);
    // The switch file imports nothing; choose.ts reads only level data and the switch.
    expect(readFileSync('src/arcade/games/rail-parade/play/switch.ts', 'utf8')).not.toMatch(/^import /m);
    expect(readFileSync('src/arcade/games/rail-parade/play/choose.ts', 'utf8').match(/^import .*$/gm)).toEqual([
      "import type { ArcadeLevel, WorldId } from '../../../types';",
      "import { paradeLevel, type ParadeLevel } from '../parade/levels';",
      "import { RAIL_3D as SWITCH, railWholeGame } from './switch';",
    ]);
  });

  it('plays every level of every world, Clever Chicks and Endless in 3D, by the new rules', async () => {
    const m = await asShipped();
    expect(m.play.levels.map(l => l.id)).toEqual(m.old.railLevels.map(l => l.id));
    for (const level of m.play.levels) {
      expect(m.choose.playsRail3D(level), level.id).toBe(true);
      expect((level as unknown as { rulesVersion: number }).rulesVersion, level.id).toBe(3);
      expect(level, level.id).toBe(m.parade.paradeLevel(level.id));
      expect(m.play.level(level.id), level.id).toBe(m.parade.paradeLevel(level.id));
      expect((m.play.Board(props(level) as never) as unknown as El).type, level.id).toBe(m.ParadeBoard);
      expect(m.play.heroWithIslander!(level.world), level.id).toBe(true);
    }
    expect(m.choose.playsRail3D('endless')).toBe(true);
    expect((m.play.Board(props('endless') as never) as unknown as El).type).toBe(m.ParadeBoard);
    expect(m.play.heroWithIslander!('endless')).toBe(true);
    expect(m.play.level('w2-3').name).toBe('Follow the leader');
    expect(m.play.level('w1-3').name).toBe('Follow the leader');
    // One spoken intro serves every world, as before; new words wait in src/arcade/unrecorded.ts for recording.
    expect(m.play.speech(false)).toBe('arcade-rail-intro');
    expect(m.play.speech(true)).toBe('arcade-rail-learn');
  });

  it('never calls Mama or Rilla the player, and promises no step limit, in any line of Worlds 2 to 6', async () => {
    const m = await asShipped();
    const { railWorlds } = await import('../src/arcade/registry');
    const helper = m.play.helperDetail as (learning: boolean, level?: unknown) => string;
    let checked = 0;
    for (const level of m.play.levels.filter(l => /^w[2-6]$/.test(l.world))) {
      const world = railWorlds.find(w => w.id === level.world)!;
      const lines = [
        level.name, ...level.goals, m.play.goal!(level, false), m.play.teachingDetail!(false, false, level), helper(false, level),
        world.name, world.detail, m.words.paradeDetail(level.index * 2, 1), m.words.surfaceLabel(false),
      ];
      for (const line of lines) {
        expect(line, `${level.id}: ${line}`).not.toMatch(OLD_PLAYER);
        checked++;
      }
    }
    expect(checked).toBe(40 * 11);
    // Today's 2D lines, which do say them, are still there for a world switched off.
    expect(m.old.railLevel('w2-3').name).toMatch(OLD_PLAYER);
  });
});

describe('with the switch empty, set in each test', () => {

  it('keeps every level, name, goal, speed and board as today', async () => {
    const m = await withWorlds();
    expect(m.play.levels).toEqual(m.old.railLevels);
    for (const level of m.play.levels) {
      expect(m.choose.playsRail3D(level), level.id).toBe(false);
      expect(m.play.level(level.id)).toBe(m.old.railLevel(level.id));
      expect((level as unknown as { rulesVersion: number }).rulesVersion).toBe(2);
      if (level.world !== 'learn') {
        expect(level.goals[1], level.id).toMatch(/steps or fewer/);
        expect(m.play.goal!(level, false), level.id).toBe(TODAY_GOAL);
      }
    }
    expect(m.play.level('w1-3').name).toBe('Follow Mama');
    expect(m.play.goal!('endless', false)).toBe(TODAY_GOAL);
    // The shelf, Home and closet pictures wait for the whole game.
    expect(m.choose.railWholeGame()).toBe(false);
    expect(m.play.goal!(m.play.level('learn-5'), false)).toMatch(/^Spell /);
    expect(m.play.goal!(m.play.level('learn-2'), false)).toBe('Collect the numbers in order.');
    // Today's speeds: World 1 at 240 ms a square, the old curve to the end.
    expect(m.old.railLevel('w1-1').tick).toBe(0.24);
    expect(m.old.railLevel('w6-8').tick).toBe(0.113);
  });

  it('keeps today\'s intro and teaching words, lesson, and Helper text', async () => {
    const m = await withWorlds();
    expect(m.play.speech(false)).toBe('arcade-rail-intro');
    expect(m.play.speech(true)).toBe('arcade-rail-learn');
    expect(m.play.startSpeech).toBeUndefined();
    expect(m.play.teachingDetail!(false, false)).toBe(TODAY_TEACH);
    expect(m.play.teachingDetail!(true, false)).toBe('The world waits for your next swipe. Take all the time you need.');
    // Today Rail Parade gives no Helper line of its own, so the screen shows its own; p1.08 gives that same line for every level.
    const helper = m.play.helperDetail as (learning: boolean, level?: unknown) => string;
    for (const level of [undefined, ...m.play.levels, 'endless' as const]) {
      const learning = !!level && level !== 'endless' && level.world === 'learn';
      expect(helper(learning, level), level === undefined ? 'no level' : level === 'endless' ? level : level.id).toBe('Slower play. Five hearts. Same stars.');
    }
    // Every picture stays today's: no world shows the Islander leading Rilla.
    for (const w of [...m.play.levels.map(l => l.world), 'endless' as const]) expect(m.play.heroWithIslander?.(w) ?? false, w).toBe(false);
    expect(m.play.islanderAlone).toBeUndefined();
    const teach = (m.play.Teach as (p: object) => El)({ learning: false, together: false, goal: 'Goal', onTone: () => {}, outfit: 'island', active: true });
    expect(teach.type).toBe(m.GridTeaching);
    expect(teach.props).toEqual({ learning: false });
  });

  it('plays the old board, 10×10 with its arrow pad, at today\'s speeds, guessing helped from the stars', async () => {
    const m = await withWorlds();
    for (const id of ['w1-1', 'w1-3', 'w1-5', 'w2-4', 'w6-8', 'learn-1', 'learn-6'] as const) {
      const level = m.play.level(id), { board, p } = oldBoard(m, level);
      const want = m.old.createRail(m.old.railLevel(id), m.old.railScoredSeed(m.old.railLevel(id), p.seed), false);
      expect(board.props.initial, id).toEqual(want);
      expect((board.props.initial as { level: { tick: number } }).level.tick).toBe(m.old.railLevel(id).tick);
      expect(m.old.RAIL_COLS * m.old.RAIL_ROWS).toBe(100);
      expect(board.props.size).toBe(370);
      // The old board decides helped from the stars.
      (board.props.onResult as (r: ArcadeResult) => void)({ cleared: true, stars: 2, score: 80, detail: '' });
      (board.props.onResult as (r: ArcadeResult) => void)({ cleared: true, stars: 3, score: 80, detail: '' });
      expect(p.onResult.mock.calls).toEqual([[expect.objectContaining({ stars: 2 }), true], [expect.objectContaining({ stars: 3 }), false]]);
      expect(board.props.onEnd).toBe(p.onEnd);
    }
    const { board } = oldBoard(m, 'endless');
    expect((board.props.initial as { level: unknown }).level).toBe('endless');
  });

  it('adds nothing on the Pause sheet and draws no garden under the header', async () => {
    const m = await withWorlds();
    // Its own arrows switch and meter, loaded only when drawn and nothing for a level the switch leaves off (tests/rail-access-board.test.tsx).
    expect(m.play.PauseExtra).toBe(m.RailPauseExtra);
    // Rail Parade's entry draws a level under the header only when the switch plays it (issue #308), and the
    // shared screen reads only that choice.
    const view = { width: 390, height: 844, players: 1 as const };
    for (const level of [...m.play.levels, 'endless' as const]) expect(m.play.headerMode!(level, view)).toBeUndefined();
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toContain('playsRail3D');
    expect(m.choose.playsRail3D('endless')).toBe(false);
  });

  it('runs no orientation code', async () => {
    const m = await withWorlds();
    // The lock is the one file that names the orientation module, and it never reaches it with the set empty
    // (tests/rail-upright.test.tsx runs it on a phone, with the module standing in).
    const dir = 'src/arcade/games/rail-parade/play';
    const naming = readdirSync(dir).filter(f => /screen-orientation|ScreenOrientation|lockAsync/.test(readFileSync(`${dir}/${f}`, 'utf8')));
    expect(naming).toEqual(['upright.ts']);
    // This file's react-native stand-in has no Platform, so calling the lock here could not fail on its own;
    // tests/rail-upright.test.tsx calls it on an iPhone with the set empty and proves it loads and locks nothing.
    expect(m.play.lockUpright).toBeDefined();
  });
});

describe('with World 1 and Endless switched on in a test', () => {
  it('plays World 1 with its new names, goals and rules version, and leaves Worlds 2 to 6 and Clever Chicks as today', async () => {
    const m = await withWorlds('w1', 'endless');
    expect(m.play.levels.map((l) => l.id)).toEqual(m.old.railLevels.map((l) => l.id));
    for (const level of m.play.levels) {
      if (level.world === 'w1') {
        expect(level).toBe(m.parade.paradeLevel(level.id));
        expect((level as unknown as { rulesVersion: number }).rulesVersion).toBe(3);
        expect(level.goals.join(' '), level.id).not.toMatch(/steps?\b/);
        expect(m.play.goal!(level, false), level.id).toBe(m.words.paradeGoal(m.parade.paradeLevel(level.id)!));
        if (level.index <= 4) expect(m.play.goal!(level, false), level.id).not.toMatch(/snake/i);
      } else {
        expect(level, level.id).toEqual(m.old.railLevel(level.id));
        expect((level as unknown as { rulesVersion: number }).rulesVersion).toBe(2);
        if (level.world !== 'learn') expect(m.play.goal!(level, false)).toBe(TODAY_GOAL);
      }
    }
    expect(m.play.level('w1-3').name).toBe('Follow the leader');
    expect(m.play.level('w2-3').name).toBe('Follow Mama');
    expect(m.play.level('w1-1').goals).toEqual(['Bring 6 chicks to the nest', 'At most 1 bump', 'No bumps']);
    expect(m.choose.railWholeGame()).toBe(false);
  });

  it('gives each level the board of its own version, the 3D one reporting helped itself', async () => {
    const m = await withWorlds('w1', 'endless');
    for (const level of [m.play.level('w1-1'), m.play.level('w1-8'), 'endless' as const]) {
      const p = props(level, { overlayTop: 88, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      const el = m.play.Board(p as never) as unknown as El;
      expect(el.type).toBe(m.ParadeBoard);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : m.parade.paradeLevel(level.id), seed: 12345, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'night', weather: 'rain' }, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, best: null, overlayTop: 88, width: 390, height: 700,
      });
    }
    // Endless brings the chosen player's own saved best, for Rilla to cheer them past; a level never does.
    const scores = [{ game: 'rail-parade', name: 'Kai', score: 320 }, { game: 'crab-crossing', name: 'Bibi', score: 900 }];
    expect((m.play.Board(props('endless', { scores }) as never) as unknown as El).props.best).toBe(320);
    expect((m.play.Board(props('endless', { scores, family: { mode: 'solo', strength: 'gentle', names: ['Bibi', 'Kai'] } }) as never) as unknown as El).props.best).toBeNull();
    expect((m.play.Board(props(m.play.level('w1-1'), { scores }) as never) as unknown as El).props.best).toBeNull();
    for (const id of ['w2-1', 'w6-8', 'learn-3'] as const) oldBoard(m, m.play.level(id));
    expect(m.play.PauseExtra).toBe(m.RailPauseExtra);
    expect(m.play.onMap).toBe(m.meter.resetRailTally);
    for (const level of [m.play.level('w1-2'), 'endless' as const]) expect(m.choose.playsRail3D(level)).toBe(true);
    for (const id of ['w2-2', 'learn-1'] as const) expect(m.choose.playsRail3D(m.play.level(id))).toBe(false);
    // The 3D parade draws under the see-through header; the old levels keep the header above them.
    const view = { width: 390, height: 844, players: 1 as const };
    for (const level of [m.play.level('w1-2'), 'endless' as const]) expect(m.play.headerMode!(level, view)).toBe('overlay');
    for (const id of ['w2-2', 'learn-1'] as const) expect(m.play.headerMode!(m.play.level(id), view)).toBeUndefined();
  });

  it('keeps a world off until its own name is in the set', async () => {
    const m = await withWorlds('endless');
    expect(m.play.level('w1-3').name).toBe('Follow Mama');
    expect((m.play.Board(props('endless') as never) as unknown as El).type).toBe(m.ParadeBoard);
    oldBoard(m, m.play.level('w1-1'));
  });
});

describe('with Worlds 2 to 6 switched on in a test (p1.04)', () => {
  it('plays every world of the new game on its own proved seeds and rules version, and keeps Clever Chicks as today', async () => {
    const m = await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless');
    for (const level of m.play.levels) {
      if (level.world === 'learn') {
        expect(level, level.id).toBe(m.old.railLevel(level.id));
        continue;
      }
      const parade = m.parade.paradeLevel(level.id)!;
      expect(level).toBe(parade);
      expect(m.play.level(level.id)).toBe(parade);
      expect(parade.rulesVersion).toBe(3);
      expect(parade.seeds).toHaveLength(8);
      expect(m.play.goal!(level, false), level.id).toBe(m.words.paradeGoal(parade));
    }
    for (const id of ['w2-1', 'w4-3', 'w6-8'] as const) {
      const el = m.play.Board(props(m.play.level(id)) as never) as unknown as El;
      expect(el.type).toBe(m.ParadeBoard);
      expect(el.props.level).toBe(m.parade.paradeLevel(id));
    }
  });

  it('switches each world on only through its own name', async () => {
    const m = await withWorlds('w4');
    expect(m.play.level('w4-3')).toBe(m.parade.paradeLevel('w4-3'));
    for (const id of ['w3-8', 'w5-1', 'w1-1'] as const) {
      expect(m.play.level(id)).toBe(m.old.railLevel(id));
      oldBoard(m, m.play.level(id));
    }
  });
});
