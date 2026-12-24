/**
 * p2.04 (issue #188), as it is since the 2D flight was retired (p1.13, issue #197): Fruit Bat Flight plays only the 3D
 * flight. Every level keeps the 2D game's id, name, place and tree count, with the new game's own cards, goals, words,
 * board and Pause meter, and no flap, wings or one heart anywhere. The switch that chose between the two is gone;
 * tests/flight-ride-switch.test.ts pins the one that is left (RIDE_LOOK).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: function Scenery() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: function ScrollBoard() { return null; } }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

afterEach(() => vi.resetModules());

/** The app's modules as they load. */
async function load() {
  vi.resetModules();
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    play: arcadePlays['fruit-bat-flight'],
    old: await import('../src/arcade/games/scrolling/content'),
    rules: await import('../src/arcade/games/fruit-bat-flight/flight/levels'),
    canopy: await import('../src/arcade/games/fruit-bat-flight/flight/canopy'),
    words: await import('../src/arcade/games/fruit-bat-flight/play/words'),
    meter: await import('../src/arcade/games/fruit-bat-flight/play/meter'),
    dares: await import('../src/arcade/dares'),
    // The table holds light stand-ins that load the board and the meter on first use (play/entry.tsx).
    FlightBoard3D: (await import('../src/arcade/games/fruit-bat-flight/play/entry')).FlightBoard3D,
    CanopyBoard3D: (await import('../src/arcade/games/fruit-bat-flight/play/entry')).CanopyBoard3D,
    FlightPauseMeter: (await import('../src/arcade/games/fruit-bat-flight/play/entry')).FlightPauseMeter,
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;
type El = { type: unknown; props: Record<string, unknown> };

const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Wren', 'Juniper'] }, scores: [], ...over,
});
/** The finish title the shared screen shows for a level (ArcadePlay.clearedTitle, a word or a function of the level). */
const title = (m: Loaded, level: Loaded['play']['levels'][number] | 'endless') =>
  typeof m.play.clearedTitle === 'string' ? m.play.clearedTitle : m.play.clearedTitle(level);
/** What the shared screen asks the entry for under Helper on the card and the Pause sheet (helperDetail, #310). */
const helper = (m: Loaded, learning: boolean, level?: Loaded['play']['levels'][number] | 'endless') =>
  typeof m.play.helperDetail === 'function' ? m.play.helperDetail(learning, level) : m.play.helperDetail;
const flightDares = (m: Loaded) => m.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight').map((d) => [d.level, d.title, d.detail]);

describe('one game: the 3D flight', () => {
  it('builds every level from the new rules, with the 2D game\'s ids, names and places, Number Canopy\'s from its own', async () => {
    const m = await load();
    expect(m.play.levels.map((l) => [l.id, l.world, l.index, l.name])).toEqual(m.old.flightLevels.map((l) => [l.id, l.world, l.index, l.name]));
    expect(m.play.levels).toHaveLength(56);
    for (const level of m.play.levels) {
      expect(level, level.id).toBe(level.world === 'learn' ? m.canopy.canopyLevel(level.id) : m.rules.flightLevel(level.id));
      expect(m.play.level(level.id), level.id).toBe(level);
    }
    expect(m.play.goal!(m.play.level('learn-2'), false)).toBe('Fly through the answer.');
  });

  it('gives every level the new board, the flight reporting helped itself, and Number Canopy its rings', async () => {
    const m = await load();
    for (const level of [m.play.level('w1-1'), m.play.level('w3-5'), m.play.level('w6-8'), 'endless' as const]) {
      const p = props(level, { overlayTop: 92, overlayInsets: { left: 0, right: 0, bottom: 34 }, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      const el = m.play.Board(p as never) as unknown as El;
      expect(el.type).toBe(m.FlightBoard3D);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : m.rules.flightLevel(level.id), seed: 12345, helper: false, active: true,
        atmosphere: { timeOfDay: 'night', weather: 'rain' }, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 92,
        overlayInsets: { left: 0, right: 0, bottom: 34 }, width: 390, height: 700,
        // The saved outfit opens its saddle (#193); no name on the card has an Endless best here.
        outfit: 'sunhat', best: null,
      });
    }
    // Endless gets the best on the family board for the first name on the card, for Tavi's cheer.
    const scores = [{ game: 'fruit-bat-flight', name: 'Wren', score: 31 }, { game: 'fruit-bat-flight', name: 'Juniper', score: 50 }, { game: 'lagoon-run', name: 'Wren', score: 90 }];
    expect((m.play.Board(props('endless', { scores }) as never) as unknown as El).props.best).toBe(31);
    expect((m.play.Board(props(m.play.level('w1-2'), { scores }) as never) as unknown as El).props.best).toBeNull();
    for (const id of ['learn-1', 'learn-8'] as const) {
      const el = m.play.Board(props(m.play.level(id)) as never) as unknown as El;
      expect(el.type, id).toBe(m.CanopyBoard3D);
      expect(el.props.level, id).toBe(m.canopy.canopyLevel(id));
    }
  });

  it('draws every level edge to edge behind its header: see-through upright, only Back and Pause sideways', async () => {
    const m = await load();
    for (const level of [...m.play.levels, 'endless' as const]) {
      const id = level === 'endless' ? level : level.id;
      expect(m.play.edgeToEdge!(level), id).toBe(true);
      expect(m.play.headerMode!(level, { width: 390, height: 844, players: 1 }), id).toBe('overlay');
      expect(m.play.headerMode!(level, { width: 844, height: 390, players: 1 }), id).toBe('controls');
    }
  });

  it('keeps the Pause meter as a stand-in that loads on first use, and the map resets its tally', async () => {
    const m = await load();
    expect(m.play.PauseExtra).toBe(m.FlightPauseMeter);
    expect(m.play.onMap).toBe(m.meter.resetFlightTally);
  });

  it('gives the new words with no level too: the flight\'s Helper line, Number Canopy\'s when learning, and the ride\'s intro', async () => {
    const m = await load();
    expect(helper(m, false)).toBe(m.words.FLIGHT_HELPER);
    expect(helper(m, true)).toBe((await import('../src/arcade/games/fruit-bat-flight/play/canopyWords')).CANOPY_HELPER);
    expect(m.play.speech(false)).toBe('arcade-ride-intro');
    expect(m.play.speech(true)).toBe('arcade-ride-math');
    for (const learning of [false, true]) expect(m.play.teachingDetail!(learning, false)).not.toMatch(/flap|wings|one heart/i);
  });

  it('keeps a dare\'s meaning, and so its saved mark, apart from its words', async () => {
    const m = await load();
    for (const d of m.dares.arcadeDares.filter((x) => x.game === 'fruit-bat-flight')) {
      expect(m.dares.dareMeaning({ ...d, title: 'Another title', detail: 'Other words.' }), d.level).toBe(m.dares.dareMeaning(d));
    }
  });

  it('reaches the shared screen only through its own play entry: the screen imports nothing of the flight', () => {
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    expect(screen).not.toMatch(/fruit-bat-flight\/(play|flight|three)\//);
    for (const name of ['flightScreenWords', 'flightClearedTitle', 'flightHelperDetail']) expect(screen).not.toContain(name);
  });
});

describe('every world (p2.07, issue #191)', () => {
  const flying = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const;

  it("gives all six worlds the new game's cards, goals, finish title, Helper text and result words, with today's ids, names and tree counts", async () => {
    const m = await load();
    const registry = await import('../src/arcade/registry');
    expect(m.play.levels.map((l) => [l.id, l.world, l.index, l.name])).toEqual(m.old.flightLevels.map((l) => [l.id, l.world, l.index, l.name]));
    for (const world of flying) {
      for (let i = 1; i <= 8; i += 1) {
        const id = `${world}-${i}` as const, level = m.play.level(id), own = m.rules.flightLevel(id)!;
        expect(level, id).toBe(own);
        // The tree count is today's: a child's map and medals count the same palms.
        expect(own.target, id).toBe(m.old.flightLevel(id).target);
        expect(level.goals, id).toEqual([`Pass ${own.target} palms`, 'Clear with at most one hit', `No hits · collect ${own.fruitGoal} golden fruit`]);
        expect(level.goals.join(' '), id).not.toMatch(/\bfruit\b(?<!golden fruit)|flap|wings/i);
        expect(m.play.goal!(level, false), id).toBe('Tap to lift. Fly through the openings.');
        expect(title(m, level), id).toBe('What a glide!');
        for (const learning of [false, true]) expect(helper(m, learning, level), id).toBe(m.words.FLIGHT_HELPER);
      }
      // No world keeps a note about today's storm trails; the map keeps its world names and words.
      expect(m.play.worldNote?.(world), world).toBeUndefined();
      expect(m.play.heroWithIslander!(world), world).toBe(true);
    }
    expect(registry.flightWorlds.map((w) => [w.id, w.name])).toEqual([
      ['w1', 'Sunset Forest'], ['w2', 'Moonlit Palms'], ['w3', 'Firefly Grove'], ['w4', 'Trade Wind Ridge'], ['w5', 'Rainforest Falls'], ['w6', 'Dawn Canopy'], ['learn', 'Number Canopy'],
    ]);
    for (const w of registry.flightWorlds) expect(w.detail, w.id).not.toMatch(/flap|wings|one heart/i);
    expect(m.play.goal!('endless', false)).toBe('Tap to lift. How far can you fly?');
    expect(title(m, 'endless')).toBe('What a glide!');
    expect(helper(m, false, 'endless')).toBe(m.words.FLIGHT_ENDLESS_HELPER);
    // Both dares in the new words.
    expect(flightDares(m)).toEqual([['w1-6', ...m.words.FLIGHT_DARE_WORDS['w1-6']], ['w4-4', ...m.words.FLIGHT_DARE_WORDS['w4-4']]]);
  });

  it("gives every flying world the same result line, read from the engine: palms passed, golden fruit and hits", async () => {
    const m = await load();
    const engine = await import('../src/arcade/games/fruit-bat-flight/flight/engine');
    for (const world of flying) {
      const own = m.rules.flightLevel(`${world}-1`)!;
      // One tap after each hit only: the glider falls to the leaves until the hearts are gone, and the engine writes its result.
      let s = engine.createFlight(own, own.seeds[0]);
      for (let i = 0; i < 20000 && !engine.flightResult(s); i += 1) {
        s = s.phase === 'start' || s.phase === 'hover' ? engine.flightReduce(s, { type: 'tap' }) : engine.flightStep(s, { type: 'tick' }, 1 / 60);
      }
      const result = engine.flightResult(s)!;
      expect(result, world).not.toBeNull();
      expect(m.words.flightTerminal(result).detail, world).toMatch(/^\d+ palms passed · \d+ golden fruit · \d+ hits$/);
    }
  });

});
