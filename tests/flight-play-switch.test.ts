/**
 * p2.04 (issue #188): Fruit Bat Flight's off switch (spec: "The off switch", "Two steps on"). With
 * FLIGHT_3D empty, a child sees exactly today's Fruit Bat Flight: today's levels, cards,
 * goals, world notes, finish title, Helper text, dares, intro and lesson keys, and the old 2D board.
 * Switched on in a test, Sunset Forest and Endless play the new flight with their own cards and
 * words, while Worlds 2 to 6 and Number Canopy keep everything as today. The app ships at that checkpoint
 * (p1.17): the first test pins it, and tests/flight-checkpoint.test.tsx loads the app with the real switch.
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
    // The table holds light stand-ins that load the board and the meter on first use (play/entry.tsx).
    FlightBoard3D: (await import('../src/arcade/games/fruit-bat-flight/play/entry')).FlightBoard3D,
    FlightPauseMeter: (await import('../src/arcade/games/fruit-bat-flight/play/entry')).FlightPauseMeter,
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
const TODAY_HELPER = 'Slower play. Five hearts. Same stars.';
/** The finish title the shared screen shows for a level (ArcadePlay.clearedTitle, a word or a function of the level). */
const title = (m: Loaded, level: Loaded['play']['levels'][number] | 'endless') =>
  typeof m.play.clearedTitle === 'string' ? m.play.clearedTitle : m.play.clearedTitle(level);
/** What the shared screen asks the entry for under Helper on the card and the Pause sheet (helperDetail, #310). */
const helper = (m: Loaded, learning: boolean, level: Loaded['play']['levels'][number] | 'endless') =>
  typeof m.play.helperDetail === 'function' ? m.play.helperDetail(learning, level) : m.play.helperDetail;
const everyMode = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const;
const flightDares = (m: Loaded) => m.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight').map((d) => [d.level, d.title, d.detail]);

describe('with the switch empty (the off-switch test)', () => {
  it('ships with Sunset Forest and Endless switched on, and nothing else (p1.17, the checkpoint)', async () => {
    const mod = await import('../src/arcade/games/fruit-bat-flight/play/choose');
    expect([...mod.FLIGHT_3D]).toEqual(['w1', 'endless']);
    // The set itself lives in play/switch.ts (it imports nothing, so shared tables can read it); choose.ts re-exports it.
    expect(readFileSync('src/arcade/games/fruit-bat-flight/play/switch.ts', 'utf8')).toMatch(/export const FLIGHT_3D: ReadonlySet<string> = new Set\(\['w1', 'endless'\]\);/);
    expect(mod.FLIGHT_3D).toBe((await import('../src/arcade/games/fruit-bat-flight/play/switch')).FLIGHT_3D);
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
    // Today's header above the board, inside the safe areas, everywhere.
    for (const level of [...m.play.levels, 'endless' as const]) {
      for (const view of [{ width: 390, height: 844, players: 1 as const }, { width: 844, height: 390, players: 1 as const }]) expect(m.play.headerMode!(level, view)).toBeUndefined();
      expect(m.play.edgeToEdge!(level)).toBe(false);
    }
  });

  it('keeps today\'s finish title, Helper text, intro keys, lesson and its words, and dares', async () => {
    const m = await withWorlds();
    for (const level of [...m.play.levels, 'endless' as const]) {
      const id = typeof level === 'string' ? level : level.id;
      expect(title(m, level), id).toBe('Golden wings!');
      // The screen's own default on program/4.0, word for word; Endless is today's Free Play line, now in Fruit Bat's entry.
      for (const learning of [false, true]) expect(helper(m, learning, level), id).toBe(level === 'endless' ? 'Slower flight. One heart in free play. No level stars.' : TODAY_HELPER);
    }
    expect(m.play.helperDetailInFreePlay).toBe(true);
    expect(m.play.speech(false)).toBe('arcade-flight-intro');
    expect(m.play.speech(true)).toBe('arcade-flight-math');
    expect(m.play.startSpeech).toBeUndefined();
    expect(m.play.teachingDetail!(false, false)).toBe(TODAY_TEACH);
    // Today's pictures: the bat alone on the map, card, Pause sheet and result, in every world.
    for (const world of everyMode) expect(m.play.heroWithIslander?.(world) ?? false, world).toBe(false);
    expect(m.play.islanderAlone).toBeUndefined();
    const teach = (m.play.Teach as (p: object) => El)({ learning: false, together: false, goal: 'Goal', onTone: () => {}, outfit: 'island', active: true });
    expect(teach.type).toBe(m.Rehearsal);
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
    // Its own meter, which draws nothing for a level the switch leaves off, without even loading.
    expect(m.play.PauseExtra).toBe(m.FlightPauseMeter);
    for (const level of [...m.play.levels, 'endless' as const]) expect(m.FlightPauseMeter({ level }), typeof level === 'string' ? level : level.id).toBeNull();
    expect(m.play.onMap).toBe(m.meter.resetFlightTally);
  });

  it('reaches the shared screen only through its own play entry: the screen imports nothing of the new flight', () => {
    const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
    expect(screen).not.toMatch(/fruit-bat-flight\/(play|flight|three)\//);
    for (const name of ['playsFlight3D', 'flightScreenWords', 'flightClearedTitle', 'flightHelperDetail', 'FLIGHT_3D']) expect(screen).not.toContain(name);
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
    // Edge to edge behind the header: see-through in portrait, only Back and Pause in landscape.
    for (const level of [m.play.level('w1-1'), m.play.level('w1-8'), 'endless' as const]) {
      expect(m.play.edgeToEdge!(level)).toBe(true);
      expect(m.play.headerMode!(level, { width: 390, height: 844, players: 1 })).toBe('overlay');
      expect(m.play.headerMode!(level, { width: 844, height: 390, players: 1 })).toBe('controls');
    }
    for (const id of ['w2-1', 'w6-8', 'learn-1'] as const) {
      expect(m.play.edgeToEdge!(m.play.level(id)), id).toBe(false);
      expect(m.play.headerMode!(m.play.level(id), { width: 844, height: 390, players: 1 }), id).toBeUndefined();
    }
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
        // The saved outfit opens its glider (#193); no name on the card has an Endless best here.
        outfit: 'sunhat', best: null,
      });
    }
    // Endless gets the best on the family board for the first name on the card, for Tavi's cheer.
    const scores = [{ game: 'fruit-bat-flight', name: 'Wren', score: 31 }, { game: 'fruit-bat-flight', name: 'Juniper', score: 50 }, { game: 'lagoon-run', name: 'Wren', score: 90 }];
    expect((m.play.Board(props('endless', { scores }) as never) as unknown as El).props.best).toBe(31);
    expect((m.play.Board(props(m.play.level('w1-2'), { scores }) as never) as unknown as El).props.best).toBeNull();
    for (const id of ['w2-1', 'w4-4', 'w6-8', 'learn-3'] as const) oldBoard(m, m.play.level(id));
  });

  it('switches the words of World 1 and Endless, and no other world\'s: Helper, finish title, dares', async () => {
    const m = await withWorlds('w1', 'endless');
    for (const learning of [false, true]) expect(helper(m, learning, m.play.level('w1-3'))).toBe(m.words.FLIGHT_HELPER);
    expect(title(m, m.play.level('w1-3'))).toBe('What a glide!');
    expect(title(m, 'endless')).toBe('What a glide!');
    expect(m.words.flightHelperDetail(false, 'endless')).not.toMatch(/one heart/i);
    expect(m.words.flightHelperDetail(false, 'endless')).toMatch(/Wider openings, a gentler fall/);
    expect(helper(m, false, 'endless')).toBe(m.words.FLIGHT_ENDLESS_HELPER);
    for (const id of ['w2-1', 'w4-4', 'learn-1'] as const) {
      expect(helper(m, false, m.play.level(id)), id).toBe(TODAY_HELPER);
      expect(title(m, m.play.level(id)), id).toBe('Golden wings!');
    }
    expect(flightDares(m)).toEqual([['w1-6', 'Collect 15 golden fruit', 'Fly through the golden fruit. Bumps are fine.'], TODAY_DARES[1]]);
    // Whole-game surfaces and the lesson and intro (later tickets) stay as today.
    expect(m.play.speech(false)).toBe('arcade-flight-intro');
    expect(m.play.speech(true)).toBe('arcade-flight-math');
    expect(m.play.teachingDetail!(false, false)).toBe(TODAY_TEACH);
    // The pictures on the map, card, Pause sheet and result follow the switch, world by world (#193).
    for (const world of everyMode) expect(m.play.heroWithIslander!(world), world).toBe(world === 'w1' || world === 'endless');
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
    expect(m.play.edgeToEdge!(m.play.level('w1-3'))).toBe(false);
    expect((m.play.Board(props('endless') as never) as unknown as El).type).toBe(m.FlightBoard3D);
    oldBoard(m, m.play.level('w1-1'));
  });

  it('keeps Worlds 2 to 6 on the old flight and their notes while the set leaves them out, and plays the new rules once listed', async () => {
    const worlds = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
    for (const on of [[], ['w1', 'endless']] as (WorldId | 'endless')[][]) {
      const m = await withWorlds(...on);
      for (const world of worlds) {
        const level = m.play.level(`${world}-5`);
        expect(m.choose.playsFlight3D(level), `${world} with [${on}]`).toBe(false);
        expect(level, world).toBe(m.old.flightLevel(`${world}-5`));
        expect(m.play.worldNote!(world), world).toBe(world === 'w3' ? 'Storm trails from level 5' : undefined);
        expect(m.play.edgeToEdge!(level), world).toBe(false);
      }
    }
    // The new rules describe every world now (#189), so listing one is what turns it on.
    const m = await withWorlds(...worlds);
    for (const world of worlds) {
      expect(m.rules.flightLevel(`${world}-1`), world).toBeDefined();
      expect(m.choose.playsFlight3D(m.play.level(`${world}-5`)), world).toBe(true);
    }
  });
});

describe('with every mode switched on in a test (p2.07, issue #191)', () => {
  const flying = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const;

  it("gives all six worlds the new game's cards, goals, finish title, Helper text and result words, with today's ids, names and tree counts", async () => {
    const m = await withWorlds(...m0Modes());
    const registry = await import('../src/arcade/registry');
    expect(m.play.levels.map((l) => [l.id, l.world, l.index, l.name])).toEqual(m.old.flightLevels.map((l) => [l.id, l.world, l.index, l.name]));
    for (const world of flying) {
      for (let i = 1; i <= 8; i += 1) {
        const id = `${world}-${i}` as const, level = m.play.level(id), own = m.rules.flightLevel(id)!;
        expect(m.choose.playsFlight3D(level), id).toBe(true);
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
      expect(m.play.worldNote!(world), world).toBeUndefined();
      expect(m.play.heroWithIslander!(world), world).toBe(true);
    }
    expect(registry.flightWorlds.map((w) => [w.id, w.name])).toEqual([
      ['w1', 'Sunset Forest'], ['w2', 'Moonlit Palms'], ['w3', 'Firefly Grove'], ['w4', 'Trade Wind Ridge'], ['w5', 'Rainforest Falls'], ['w6', 'Dawn Canopy'], ['learn', 'Number Canopy'],
    ]);
    for (const w of registry.flightWorlds) expect(w.detail, w.id).not.toMatch(/flap|wings|one heart/i);
    expect(m.play.goal!('endless', false)).toBe('Tap to lift. How far can you fly?');
    expect(title(m, 'endless')).toBe('What a glide!');
    expect(helper(m, false, 'endless')).toBe(m.words.FLIGHT_ENDLESS_HELPER);
    // Both dares in the new words; the whole game's tagline too.
    expect(flightDares(m)).toEqual([['w1-6', ...m.words.FLIGHT_DARE_WORDS['w1-6']], ['w4-4', ...m.words.FLIGHT_DARE_WORDS['w4-4']]]);
    expect(m.choose.flightWholeGame()).toBe(true);
  });

  it("gives every flying world the same result line, read from the engine: palms passed, golden fruit and hits", async () => {
    const m = await withWorlds(...m0Modes());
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

  it('turns Firefly Grove\'s storm note off only with Firefly Grove itself', async () => {
    for (const on of [[], ['w1', 'endless'], ['w1', 'w2', 'w4', 'w5', 'w6', 'learn', 'endless'], ['w3']] as (WorldId | 'endless')[][]) {
      const m = await withWorlds(...on);
      expect(m.play.worldNote!('w3'), `[${on}]`).toBe(on.includes('w3') ? undefined : 'Storm trails from level 5');
    }
  });
});

describe('playsFlight3D reads the switch alone, and gives the old rule\'s answer for every level (p1.17)', () => {
  it.each([['empty', []], ['as it ships', null], ['every mode on', m0Modes()]] as [string, (WorldId | 'endless')[] | null][])('with the switch %s', async (_, on) => {
    vi.resetModules();
    const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
    const served = choose.FLIGHT_3D as Set<WorldId | 'endless'>;
    if (on === null) expect([...served]).toEqual(['w1', 'endless']);
    else {
      served.clear();
      for (const w of on) served.add(w);
    }
    const { arcadePlays } = await import('../src/arcade/plays');
    const old = await import('../src/arcade/games/scrolling/content');
    type L = Parameters<typeof choose.playsFlight3D>[0];
    // The new answer first, from today's level list, so nothing has built a 3D level or read the proved data yet.
    const ids: L[] = [...old.flightLevels.map((l) => ({ id: l.id, world: l.world })), 'endless'];
    const cheap = ids.map((l) => choose.playsFlight3D(l));
    // Then the old rule, which builds each level: the answer playsFlight3D gave before it read the switch alone.
    const rule = (l: L) => (l === 'endless' ? choose.FLIGHT_3D.has('endless') : choose.flight3DLevel(l) !== null || choose.canopy3DLevel(l) !== null);
    expect(cheap).toEqual(ids.map(rule));
    // The same over the app's own list, as plays.tsx builds it, and Endless.
    const app: L[] = [...arcadePlays['fruit-bat-flight'].levels, 'endless'];
    expect(app.map((l) => (l === 'endless' ? l : l.id))).toEqual(ids.map((l) => (l === 'endless' ? l : l.id)));
    for (const l of app) expect(choose.playsFlight3D(l), l === 'endless' ? l : l.id).toBe(rule(l));
    // And it says yes exactly where the switch is on: none, World 1's 8 levels and Endless, or all 57.
    expect(cheap.filter(Boolean)).toHaveLength(on === null ? 9 : on.length ? 57 : 0);
  });
});

/** Every mode the switch can list: the six worlds, Number Canopy and Endless. */
function m0Modes(): (WorldId | 'endless')[] {
  return ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
}
