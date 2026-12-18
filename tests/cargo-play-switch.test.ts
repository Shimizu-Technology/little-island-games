/**
 * CC1.06: Canoe Cargo's off switch (spec: "Off switch"). With CARGO_3D empty, as it ships, every
 * world, Number Voyage and Free Play play today's 2D Canoe Cargo: today's levels, cards, goal lines,
 * Helper words, board and header. Switched on in a test (the module's own set, refilled after the
 * modules reload, as Rail Parade's switch test does), World 1 and Free Play play the 3D hold with their
 * own cards, goal lines, Helper words, header and served seeds, while Worlds 2 to 6 and Number Voyage
 * keep all of today's.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: function CargoBoard() { return null; } }));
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
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

afterEach(() => vi.resetModules());

/** The app's modules as they load when exactly these Canoe Cargo worlds play the 3D hold. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/canoe-cargo/play/choose');
  const served = choose.CARGO_3D as Set<WorldId | 'endless'>;
  served.clear();
  for (const w of on) served.add(w);
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    choose,
    play: arcadePlays['canoe-cargo'],
    old: await import('../src/arcade/games/canoe-cargo/engine'),
    proved: (await import('../src/arcade/games/canoe-cargo/cargo/proved')).provedCargo,
    words: await import('../src/arcade/games/canoe-cargo/play/words'),
    meter: await import('../src/arcade/games/canoe-cargo/play/meter'),
    lazy: await import('../src/arcade/games/canoe-cargo/play/lazy'),
    CargoBoard: (await import('../src/arcade/games/canoe-cargo/View')).CargoBoard,
  };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type El = { type: unknown; props: Record<string, unknown> };

const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 3141592653, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 797, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Tavi', 'Moko'] },
  scores: [{ game: 'canoe-cargo', name: 'Tavi', score: 1250 }, { game: 'crab-crossing', name: 'Moko', score: 999 }], ...over,
});
/** Today's 2D board exactly as plays.tsx rendered it before the switch existed. */
function expectOldBoard(m: Loaded, level: Parameters<Loaded['play']['Board']>[0]['level'], helper = false) {
  const p = props(level, { helper }), el = m.play.Board(p as never) as unknown as El;
  expect(el.type).toBe(m.CargoBoard);
  const initial = m.old.createCargo(level === 'endless' ? level : m.old.cargoLevel(level.id), p.seed, helper);
  expect(el.props).toEqual({ width: 390, height: 797, initial, active: true, helper, outfit: 'sunhat', onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, debug: false });
}
const TODAY_GOAL = 'Pack full rows. Send the cargo sailing.';
const TODAY_SUM = 'Pack a row that makes the sum.';
const TODAY_HELPER = 'Slower falling and fewer tide rows. Same stars.';
const VIEW = { width: 390, height: 844, players: 1 as const };

describe('with CARGO_3D empty, as it ships', () => {
  it('ships with no world switched on', async () => {
    const mod = await import('../src/arcade/games/canoe-cargo/play/choose');
    expect([...mod.CARGO_3D]).toEqual([]);
    expect(readFileSync('src/arcade/games/canoe-cargo/play/choose.ts', 'utf8')).toMatch(/export const CARGO_3D: Cargo3DSwitch = new Set<WorldId \| 'endless'>\(\);/);
  });

  it('keeps every world\'s and Number Voyage\'s levels, names and cards, with their bundle-count goals', async () => {
    const m = await withWorlds();
    expect(m.play.levels).toEqual(m.old.cargoLevels);
    for (const level of m.play.levels) {
      expect(m.choose.playsCargo3D(level), level.id).toBe(false);
      expect(m.play.level(level.id)).toBe(m.old.cargoLevel(level.id));
      expect(level.goals[1], level.id).toMatch(/loads or fewer/);
      expect(m.play.goal!(level, false), level.id).toBe(level.world === 'learn' ? TODAY_SUM : TODAY_GOAL);
    }
    expect(m.play.goal!('endless', false)).toBe(TODAY_GOAL);
  });

  it('keeps today\'s Helper words, speech and header', async () => {
    const m = await withWorlds();
    for (const learning of [false, true]) expect(typeof m.play.helperDetail === 'function' ? m.play.helperDetail(learning) : m.play.helperDetail).toBe(TODAY_HELPER);
    expect(m.play.speech(false)).toBe('arcade-cargo-intro');
    expect(m.play.speech(true)).toBe('arcade-cargo-sum');
    expect(m.play.startSpeech!(false)).toBe('arcade-cargo-goal');
    expect(m.play.startSpeech!(true)).toBe('arcade-cargo-sum-goal');
    expect(m.play.fullBleed).toBe(true);
    // No mode: the shared screen keeps today's non-overlaid header above the board.
    for (const level of [...m.play.levels, 'endless' as const]) expect(m.play.headerMode!(level, VIEW)).toBeUndefined();
  });

  it('plays today\'s 2D board, engine and props on every world, Number Voyage and Free Play', async () => {
    const m = await withWorlds();
    for (const level of [...m.play.levels, 'endless' as const]) {
      expectOldBoard(m, level);
      expectOldBoard(m, level, true);
    }
  });

  it('shows nothing extra on the Pause sheet and loads none of the 3D game', async () => {
    const m = await withWorlds();
    expect(m.play.PauseExtra).toBe(m.lazy.CargoPauseExtra);
    for (const level of [...m.play.levels, 'endless' as const]) expect(m.lazy.CargoPauseExtra({ level })).toBeNull();
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    expect(plays).not.toMatch(/canoe-cargo\/play\/(Board|PauseMeter|Surface|scene)"/);
  });

  it('leaves the shared screen untouched: its header, seeds and Pause know nothing of Canoe Cargo', () => {
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    expect(screen).not.toMatch(/cargo/i);
    // start() still makes raw round entropy; the cargo entry maps it to a proved seed itself.
    expect(screen).toContain('const nextSeed = Math.floor(Math.random() * 0x100000000);');
  });
});

describe('with World 1 and Free Play switched on in a test', () => {
  it('gives World 1 hearts-based cards with no bundle count, and leaves Worlds 2 to 6 and Number Voyage as today', async () => {
    const m = await withWorlds('w1', 'endless');
    expect(m.play.levels.map((l) => l.id)).toEqual(m.old.cargoLevels.map((l) => l.id));
    for (const level of m.play.levels) {
      const old = m.old.cargoLevel(level.id);
      if (level.world === 'w1') {
        const target = (level as unknown as { target: number }).target;
        expect(level.name).toBe(old.name);
        expect(level.goals).toEqual([`Send ${target} canoes`, 'Need one wave rescue at most', 'Need no wave rescue']);
        expect(level.goals.join(' ')).not.toMatch(/loads|bundles/);
        expect(m.play.level(level.id)).toEqual(level);
        expect(m.play.goal!(level, false)).toBe(m.words.cargoGoal(level as never));
        expect(m.play.goal!(level, false)).toBe(`Pack full rows. Send ${target} canoes sailing.`);
      } else {
        expect(level, level.id).toBe(old);
        expect(m.play.goal!(level, false)).toBe(level.world === 'learn' ? TODAY_SUM : TODAY_GOAL);
      }
    }
    expect(m.play.level('w1-1').goals[0]).toBe('Send 4 canoes');
    expect(m.play.level('w1-8').goals[0]).toBe('Send 7 canoes');
    expect(m.play.goal!('endless', false)).toBe('Pack full rows and keep your hearts. How far can you sail?');
  });

  it('uses the "controls" header for the 3D hold and today\'s header elsewhere', async () => {
    const m = await withWorlds('w1', 'endless');
    for (const level of [...m.play.levels, 'endless' as const]) {
      const on = level === 'endless' || level.world === 'w1';
      expect(m.play.headerMode!(level, VIEW), level === 'endless' ? level : level.id).toBe(on ? 'controls' : undefined);
      expect(m.play.headerMode!(level, { width: 844, height: 390, players: 1 })).toBe(on ? 'controls' : undefined);
    }
  });

  it('gives the 3D Helper words for the timed worlds and Free Play, and keeps Number Voyage\'s', async () => {
    const m = await withWorlds('w1', 'endless');
    const helper = m.play.helperDetail as (learning: boolean) => string;
    expect(helper(false)).toBe('Five hearts, slower falling, extra landing time and gentler tides. Same stars.');
    expect(helper(true)).toBe(TODAY_HELPER);
  });

  it('plays the 3D board on World 1 and Free Play, with the round entropy, the name\'s best and the bar\'s height', async () => {
    const m = await withWorlds('w1', 'endless');
    for (const level of [m.play.level('w1-1'), m.play.level('w1-8'), 'endless' as const]) {
      const p = props(level, { overlayTop: 48, atmosphere: { timeOfDay: 'sunset', weather: 'rain' } });
      const el = m.play.Board(p as never) as unknown as El;
      expect(el.type).toBe(m.lazy.LazyCargoBoard3D);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : m.choose.cargo3DLevel(level), seed: p.seed, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'sunset', weather: 'rain' }, best: level === 'endless' ? 1250 : null,
        onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 797,
      });
    }
    // The chosen name has no saved Free Play score: nothing to pass.
    const fresh = m.play.Board(props('endless', { family: { mode: 'solo', strength: 'gentle', names: ['Moko'] } }) as never) as unknown as El;
    expect(fresh.props.best).toBeNull();
    for (const id of ['w2-1', 'w4-5', 'w6-8', 'learn-1', 'learn-8'] as const) expectOldBoard(m, m.play.level(id));
    expect(m.play.PauseExtra).toBe(m.lazy.CargoPauseExtra);
    expect(m.play.onMap).toBe(m.meter.resetCargoTally);
    expect(m.lazy.CargoPauseExtra({ level: m.play.level('w1-4') })).not.toBeNull();
    expect(m.lazy.CargoPauseExtra({ level: 'endless' })).not.toBeNull();
    expect(m.lazy.CargoPauseExtra({ level: m.play.level('w2-4') })).toBeNull();
  });

  it('keeps a world off until its own name is in the set', async () => {
    const m = await withWorlds('endless');
    expect(m.choose.playsCargo3D('endless')).toBe(true);
    expect(m.choose.playsCargo3D(m.play.level('w1-1'))).toBe(false);
    expect(m.play.level('w1-1')).toBe(m.old.cargoLevel('w1-1'));
  });
});

describe('served seeds', () => {
  it('maps start and retry entropy into each World 1 level\'s proved pool, reaching all eight seeds, and leaves Free Play free', async () => {
    const m = await withWorlds();
    const on = new Set(['w1', 'endless'] as const);
    for (let n = 1; n <= 8; n++) {
      const level = m.choose.cargo3DLevel(m.old.cargoLevel(`w1-${n}` as const), on)!;
      const pool = m.proved.levels[level.id];
      expect(level.seeds).toBe(pool);
      expect(pool).toHaveLength(8);
      const seen = new Set<number>();
      for (const e of [0, 1, 7, 8, 15, 2 ** 31, 2 ** 32 - 1, 123456789, -1, 3.7, NaN, Infinity]) {
        const s = m.choose.cargoScoredSeed(level, e);
        expect(pool, `${level.id} ${e}`).toContain(s);
      }
      for (let e = 0; e < 8; e++) seen.add(m.choose.cargoScoredSeed(level, 4096 * 8 + e));
      expect(seen.size).toBe(8);
    }
    for (const e of [0, 99, 2 ** 32 - 1, 2 ** 32 + 5]) expect(m.choose.cargoScoredSeed('endless', e)).toBe(e >>> 0);
  });

  it('never serves an unproved seed: a switched-on world with no proved pool or no canoe target keeps today\'s board', async () => {
    const m = await withWorlds();
    const all = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const);
    for (const level of m.old.cargoLevels) {
      const got = m.choose.cargo3DLevel(level, all);
      expect(got === null, level.id).toBe(!(level.id in m.proved.levels));
    }
    // A pool the bot proved for World 2 would still wait for World 2's canoe target (CC1.07).
    expect(m.choose.cargo3DLevel(m.old.cargoLevel('w2-1'), all, { levels: { 'w2-1': [1, 2, 3] } })).toBeNull();
    // Whatever pool proved.ts holds is what is served, with no other change.
    const pool = { levels: { 'w1-2': [11, 22, 33] } };
    const level = m.choose.cargo3DLevel(m.old.cargoLevel('w1-2'), all, pool)!;
    expect([0, 1, 2, 3].map((e) => m.choose.cargoScoredSeed(level, e))).toEqual([11, 22, 33, 11]);
  });
});

describe('the Pause sheet frame meter', () => {
  it('adds up drawn frames across restarts, counts frames slower than 33 ms, and starts again on the map', async () => {
    const meter = await import('../src/arcade/games/canoe-cargo/play/meter');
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
    expect(meter.describeTally(meter.cargoTally()).text).toBe('0 s measured · 40.0% of frames slower than 33 ms');
    meter.resetCargoTally();
    expect(meter.cargoTally()).toEqual(meter.emptyTally());
  });
});
