/**
 * p2.10 (issue #194): Number Canopy's place behind Fruit Bat's off switch (spec: "The off switch", "Two
 * steps on"). With FLIGHT_3D empty, as it ships, and at the checkpoint (Sunset Forest and Endless on),
 * Number Canopy is today's: its levels, card, Helper text, finish title, board, math lesson and intro.
 * With its own id ('learn') in the set, in a test, it chooses rings with its own card and words, and
 * keeps today's names, number of questions, skill and credit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: function Scenery() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: function ScrollBoard() { return null; } }));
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

async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
  const served = choose.FLIGHT_3D as Set<WorldId | 'endless'>;
  served.clear();
  for (const w of on) served.add(w);
  const { arcadePlays } = await import('../src/arcade/plays');
  const entry = await import('../src/arcade/games/fruit-bat-flight/play/entry');
  return {
    choose,
    play: arcadePlays['fruit-bat-flight'],
    old: await import('../src/arcade/games/scrolling/content'),
    canopy: await import('../src/arcade/games/fruit-bat-flight/flight/canopy'),
    words: await import('../src/arcade/games/fruit-bat-flight/play/canopyWords'),
    ScrollBoard: (await import('../src/arcade/games/scrolling/Board')).ScrollBoard,
    CanopyBoard3D: entry.CanopyBoard3D,
    FlightBoard3D: entry.FlightBoard3D,
  };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type El = { type: unknown; props: Record<string, unknown> };
const LEARN = Array.from({ length: 8 }, (_, i) => `learn-${i + 1}` as const);
const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Wren', 'Juniper'] }, scores: [], ...over,
});
const helper = (m: Loaded, level: Loaded['play']['levels'][number]) => (typeof m.play.helperDetail === 'function' ? m.play.helperDetail(true, level) : m.play.helperDetail);
const title = (m: Loaded, level: Loaded['play']['levels'][number]) => (typeof m.play.clearedTitle === 'string' ? m.play.clearedTitle : m.play.clearedTitle(level));
const TODAY_HELPER = 'Slower play. Five hearts. Same stars.';
const TODAY_MATH_LESSON = 'The flight slows down for numbers. A wrong gate just comes around again.';

describe.each([[[] as (WorldId | 'endless')[]], [['w1', 'endless'] as (WorldId | 'endless')[]]])('with %j switched on', (on) => {
  it('keeps Number Canopy exactly as today: levels, card, Helper text, finish title, header, board, lesson and intro', async () => {
    const m = await withWorlds(...on);
    for (const id of LEARN) {
      const level = m.play.level(id);
      expect(level, id).toBe(m.old.flightLevel(id));
      expect(m.play.levels.find((l) => l.id === id), id).toBe(m.old.flightLevel(id));
      expect(level.goals, id).toEqual(m.old.flightLevel(id).goals);
      expect(m.choose.playsFlight3D(level), id).toBe(false);
      expect(m.choose.canopy3DLevel(level), id).toBeNull();
      expect(helper(m, level), id).toBe(TODAY_HELPER);
      expect(title(m, level), id).toBe('Golden wings!');
      expect(m.play.goal!(level, false), id).toBe('Fly through the answer.');
      expect(m.play.edgeToEdge!(level), id).toBe(false);
      expect(m.play.headerMode!(level, { width: 844, height: 390, players: 1 }), id).toBeUndefined();
      const p = props(level), el = m.play.Board(p as never) as unknown as El;
      expect(el.type, id).toBe(m.ScrollBoard);
      expect(el.props, id).toEqual({ game: 'fruit-bat-flight', ...p, level: m.old.flightLevel(id) });
    }
    expect(m.play.speech(true)).toBe('arcade-flight-math');
    expect(m.play.teachingDetail!(true, false)).toBe(TODAY_MATH_LESSON);
  });
});

describe('with Number Canopy\'s own id switched on in a test', () => {
  it('gives it its own levels and card: today\'s names and number of questions, wrong rings in place of hits and fruit', async () => {
    const m = await withWorlds('learn');
    for (const id of LEARN) {
      const level = m.play.level(id), old = m.old.flightLevel(id);
      expect(level, id).toBe(m.canopy.canopyLevel(id));
      expect(m.play.levels.find((l) => l.id === id), id).toBe(level);
      expect([level.name, level.index, level.world, (level as unknown as { target: number }).target], id).toEqual([old.name, old.index, old.world, old.target]);
      expect(level.goals, id).toEqual([`Find ${old.target} answers`, 'Clear with at most one wrong ring', 'No wrong rings']);
      expect(level.goals.join(' '), id).not.toMatch(/hit|fruit|heart/i);
      expect(helper(m, level), id).toBe(m.words.CANOPY_HELPER);
      expect(title(m, level), id).toBe('What a glide!');
      expect(m.play.edgeToEdge!(level), id).toBe(true);
      expect(m.play.headerMode!(level, { width: 390, height: 844, players: 1 })).toBe('overlay');
      expect(m.play.headerMode!(level, { width: 844, height: 390, players: 1 })).toBe('controls');
    }
    expect(m.words.CANOPY_HELPER).not.toMatch(/hit|fruit|heart/i);
    // Every flying world and Endless stay as today.
    for (const level of m.play.levels.filter((l) => l.world !== 'learn')) expect(level, level.id).toBe(m.old.flightLevel(level.id));
    expect(m.choose.playsFlight3D('endless')).toBe(false);
  });

  it('credits the same skill, with the same settings, as today', async () => {
    const off = await withWorlds();
    const today = LEARN.map((id) => off.play.learningSkill(off.play.level(id)));
    const on = await withWorlds('learn');
    expect(LEARN.map((id) => on.play.learningSkill(on.play.level(id)))).toEqual(today);
    expect(today.map((c) => c!.skill)).toEqual(['num.add-within-10', 'num.add-within-10', 'num.add-within-10', 'num.add-within-10', 'num.add-within-20', 'num.subtract-within-20', 'num.add-within-20', 'num.subtract-within-20']);
  });

  it('plays the ring board with any seed, reporting helped itself; the flying worlds keep their board', async () => {
    const m = await withWorlds('learn');
    for (const id of ['learn-1', 'learn-8'] as const) {
      const p = props(m.play.level(id), { overlayTop: 92, overlayInsets: { left: 0, right: 0, bottom: 34 }, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      const el = m.play.Board(p as never) as unknown as El;
      expect(el.type).toBe(m.CanopyBoard3D);
      expect(el.props).toEqual({
        level: m.canopy.canopyLevel(id), seed: 12345, helper: false, active: true, atmosphere: { timeOfDay: 'night', weather: 'rain' },
        // The saved outfit opens the glider the Islander flies (#193).
        outfit: 'sunhat', onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 92, overlayInsets: { left: 0, right: 0, bottom: 34 }, width: 390, height: 700,
      });
    }
    for (const id of ['w1-1', 'w3-2'] as const) expect((m.play.Board(props(m.play.level(id)) as never) as unknown as El).type).toBe(m.ScrollBoard);
    expect((m.play.Board(props('endless') as never) as unknown as El).type).toBe(m.ScrollBoard);
  });

  it('keeps today\'s math lesson and intro until their own ticket', async () => {
    const m = await withWorlds('learn');
    expect(m.play.speech(true)).toBe('arcade-flight-math');
    expect(m.play.teachingDetail!(true, false)).toBe(TODAY_MATH_LESSON);
  });
});
