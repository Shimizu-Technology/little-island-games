/**
 * p2.04 (issue #188): Fruit Bat Flight's off switch (spec: "The off switch", "Two steps on"). With
 * FLIGHT_3D empty, as it ships, a child sees exactly today's Fruit Bat Flight: today's levels, cards,
 * goals, world notes, finish title, Helper text, dares, intro and lesson keys, and the old 2D board.
 * Switched on in a test, Sunset Forest and Endless play the new flight with their own cards and
 * words, while Worlds 2 to 6 and Number Canopy keep everything as today.
 */
import { readFileSync } from 'node:fs';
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
vi.mock('../src/arcade/games/fruit-bat-flight/play/Board', () => ({ FlightBoard3D: function FlightBoard3D() { return null; } }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/PauseMeter', () => ({ FlightPauseMeter: function FlightPauseMeter() { return null; } }));
vi.mock('../src/arcade/games/rail-parade/View', () => ({ RailBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/View', () => ({ CrabBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/games/grid/Teaching', () => ({ GridTeaching: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null, PalmBoard: () => null }));

afterEach(() => vi.resetModules());

/** The app's modules as they load when exactly these Fruit Bat worlds play the new flight. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
  const served = choose.FLIGHT_3D as Set<WorldId | 'endless'>;
  served.clear();
  for (const w of on) served.add(w);
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    choose,
    play: arcadePlays['fruit-bat-flight'],
    old: await import('../src/arcade/games/scrolling/content'),
    rules: await import('../src/arcade/games/fruit-bat-flight/flight/levels'),
    words: await import('../src/arcade/games/fruit-bat-flight/play/words'),
    meter: await import('../src/arcade/games/fruit-bat-flight/play/meter'),
    dares: await import('../src/arcade/dares'),
    ScrollBoard: (await import('../src/arcade/games/scrolling/Board')).ScrollBoard,
    FlightBoard3D: (await import('../src/arcade/games/fruit-bat-flight/play/Board')).FlightBoard3D,
    FlightPauseMeter: (await import('../src/arcade/games/fruit-bat-flight/play/PauseMeter')).FlightPauseMeter,
    Rehearsal: (await import('../src/arcade/games/scrolling/Teaching')).Rehearsal,
  };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type El = { type: unknown; props: Record<string, unknown> };

const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: { mode: 'solo', strength: 'gentle', names: ['Wren', 'Juniper'] }, scores: [], ...over,
});
/** Today's board for a level, exactly as plays.tsx rendered it before this ticket. */
function oldBoard(m: Loaded, level: unknown) {
  const p = props(level), el = m.play.Board(p as never) as unknown as El;
  expect(el.type).toBe(m.ScrollBoard);
  expect(el.props).toEqual({ game: 'fruit-bat-flight', ...p, level: level === 'endless' ? 'endless' : m.old.flightLevel((level as { id: never }).id) });
  return el;
}
const TODAY_GOAL = 'Tap to flap. Follow the glowing fruit.';
const TODAY_TEACH = 'Tap anywhere for a flap, then glide.';
const TODAY_DARES = [
  ['w1-6', 'Collect 15 fruit', 'Fly through the fruit. Bumps are fine.'],
  ['w4-4', 'Collect 28 fruit', 'Fly through the fruit in the gusts. Bumps are fine.'],
];
const flightDares = (m: Loaded) => m.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight').map((d) => [d.level, d.title, d.detail]);

describe('with the switch empty, as it ships', () => {
  it('ships with no world switched on', async () => {
    const mod = await import('../src/arcade/games/fruit-bat-flight/play/choose');
    expect([...mod.FLIGHT_3D]).toEqual([]);
    expect(readFileSync('src/arcade/games/fruit-bat-flight/play/choose.ts', 'utf8')).toMatch(/new Set<WorldId \| 'endless'>\(\[\]\)/);
  });

  it('keeps every level, name, card goal, goal line and world note as today', async () => {
    const m = await withWorlds();
    expect(m.play.levels).toEqual(m.old.flightLevels);
    m.play.levels.forEach((level, i) => {
      expect(level, level.id).toBe(m.old.flightLevels[i]);
      expect(m.play.level(level.id)).toBe(m.old.flightLevel(level.id));
      expect(m.choose.playsFlight3D(level), level.id).toBe(false);
      if (level.world !== 'learn') expect(m.play.goal!(level, false), level.id).toBe(TODAY_GOAL);
    });
    expect(m.play.goal!('endless', false)).toBe(TODAY_GOAL);
    expect(m.play.goal!(m.play.level('learn-1'), false)).toBe('Fly through the answer.');
    expect(m.play.level('w1-1').goals.join(' ')).not.toMatch(/golden/);
    expect(m.play.worldNote!('w3')).toBe('Storm trails from level 5');
    expect(m.play.worldNote!('w1')).toBeUndefined();
    expect(m.choose.playsFlight3D('endless')).toBe(false);
  });

  it('keeps today\'s finish title, Helper text, intro keys, lesson and its words, and dares', async () => {
    const m = await withWorlds();
    expect(m.play.clearedTitle).toBe('Golden wings!');
    expect(m.play.helperDetail).toBeUndefined();
    expect(m.play.speech(false)).toBe('arcade-flight-intro');
    expect(m.play.speech(true)).toBe('arcade-flight-math');
    expect(m.play.startSpeech).toBeUndefined();
    expect(m.play.teachingDetail!(false, false)).toBe(TODAY_TEACH);
    expect(m.play.heroWithIslander).toBeUndefined();
    expect(m.play.islanderAlone).toBeUndefined();
    const teach = (m.play.Teach as (p: object) => El)({ learning: false, together: false, goal: 'Goal', onTone: () => {}, outfit: 'island', active: true });
    expect(teach.type).toBe(m.Rehearsal);
    for (const level of [...m.play.levels, 'endless' as const]) expect(m.words.flightScreenWords(level)).toBeNull();
    expect(flightDares(m)).toEqual(TODAY_DARES);
    // The recorded intros' new keys are only a place for now.
    expect(m.words.FLIGHT_INTRO_KEYS).toEqual({ flying: null, math: null });
  });

  it('plays the old board everywhere, with today\'s props', async () => {
    const m = await withWorlds();
    for (const id of ['w1-1', 'w1-6', 'w2-3', 'w6-8', 'learn-1'] as const) oldBoard(m, m.play.level(id));
    oldBoard(m, 'endless');
  });

  it('adds nothing on the Pause sheet and leaves the shared screen as today for every old level', async () => {
    const m = await withWorlds();
    // Its own meter, which draws nothing for a level the switch leaves off (tests/flight-play-board.test.tsx).
    expect(m.play.PauseExtra).toBe(m.FlightPauseMeter);
    expect(m.play.onMap).toBe(m.meter.resetFlightTally);
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    // The screen changes only for a level the switch plays: edge to edge, the slim landscape header, and the words.
    expect(screen).toContain('const flight3D = playing && game.id === "fruit-bat-flight" && !!level && playsFlight3D(level);');
    expect(screen).toContain('flightWords?.clearedTitle ?? play.clearedTitle');
    expect(screen.match(/flightWords\?\.helper \?\? \(level === "endless" \? \(game\.id === "fruit-bat-flight" \? "Slower flight\. One heart in free play\. No level stars\."/g)).toHaveLength(2);
  });
});

describe('with Sunset Forest and Endless switched on in a test', () => {
  it('gives World 1 its new cards, with golden fruit, and leaves Worlds 2 to 6 and Number Canopy as today', async () => {
    const m = await withWorlds('w1', 'endless');
    expect(m.play.levels.map((l) => l.id)).toEqual(m.old.flightLevels.map((l) => l.id));
    for (const level of m.play.levels) {
      if (level.world === 'w1') {
        const own = m.rules.flightLevel(level.id)!;
        expect(level).toBe(own);
        expect(level.name).toBe(m.old.flightLevel(level.id).name);
        expect(level.goals).toEqual([`Pass ${own.target} palms`, 'Clear with at most one hit', `No hits · collect ${own.fruitGoal} golden fruit`]);
        expect(m.play.goal!(level, false)).toBe('Tap to lift. Fly through the openings.');
      } else {
        expect(level, level.id).toBe(m.old.flightLevel(level.id));
        if (level.world !== 'learn') expect(m.play.goal!(level, false)).toBe(TODAY_GOAL);
      }
    }
    expect(m.play.goal!('endless', false)).toBe('Tap to lift. How far can you fly?');
    expect(m.play.goal!(m.play.level('learn-2'), false)).toBe('Fly through the answer.');
    // Firefly Grove's note stays until its world switches on.
    expect(m.play.worldNote!('w3')).toBe('Storm trails from level 5');
  });

  it('gives each level the board of its own version, the new one reporting helped itself', async () => {
    const m = await withWorlds('w1', 'endless');
    for (const level of [m.play.level('w1-1'), m.play.level('w1-8'), 'endless' as const]) {
      const p = props(level, { overlayTop: 92, overlayInsets: { left: 0, right: 0, bottom: 34 }, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      const el = m.play.Board(p as never) as unknown as El;
      expect(el.type).toBe(m.FlightBoard3D);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : m.rules.flightLevel(level.id), seed: 12345, helper: false, active: true,
        atmosphere: { timeOfDay: 'night', weather: 'rain' }, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 92,
        overlayInsets: { left: 0, right: 0, bottom: 34 }, width: 390, height: 700,
      });
    }
    for (const id of ['w2-1', 'w4-4', 'w6-8', 'learn-3'] as const) oldBoard(m, m.play.level(id));
  });

  it('switches the words of World 1 and Endless, and no other world\'s: Helper, finish title, dares', async () => {
    const m = await withWorlds('w1', 'endless');
    expect(m.words.flightScreenWords(m.play.level('w1-3'))).toEqual({ helper: m.words.FLIGHT_HELPER, clearedTitle: 'What a glide!' });
    expect(m.words.flightScreenWords('endless')!.helper).not.toMatch(/one heart/i);
    expect(m.words.flightScreenWords('endless')!.helper).toMatch(/Wider openings, a gentler fall/);
    for (const id of ['w2-1', 'w4-4', 'learn-1'] as const) expect(m.words.flightScreenWords(m.play.level(id)), id).toBeNull();
    expect(flightDares(m)).toEqual([['w1-6', 'Collect 15 golden fruit', 'Fly through the golden fruit. Bumps are fine.'], TODAY_DARES[1]]);
    // Whole-game surfaces and the lesson and intro (later tickets) stay as today.
    expect(m.play.clearedTitle).toBe('Golden wings!');
    expect(m.play.speech(false)).toBe('arcade-flight-intro');
    expect(m.play.speech(true)).toBe('arcade-flight-math');
    expect(m.play.teachingDetail!(false, false)).toBe(TODAY_TEACH);
    expect(m.play.heroWithIslander).toBeUndefined();
  });

  it('keeps a dare\'s meaning, and so its saved mark, whichever words it shows', async () => {
    const off = await withWorlds();
    const before = off.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight').map((d) => [d.slot, off.dares.dareRef(d)]);
    const on = await withWorlds('w1', 'w4', 'endless');
    const after = on.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight').map((d) => [d.slot, on.dares.dareRef(d)]);
    expect(after).toEqual(before);
  });

  it('keeps a world off until its own name is in the set', async () => {
    const m = await withWorlds('endless');
    expect(m.play.level('w1-3')).toBe(m.old.flightLevel('w1-3'));
    expect((m.play.Board(props('endless') as never) as unknown as El).type).toBe(m.FlightBoard3D);
    oldBoard(m, m.play.level('w1-1'));
  });
});
