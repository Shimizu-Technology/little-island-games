/**
 * Issue #196: each world's "Show me", its detail text and its intro follow that world's switch
 * (spec: "The off switch", "Two steps on"). With FLIGHT_3D empty, every world plays
 * today's lesson, words and intro word for word. At the checkpoint ('w1' and 'endless', as the app ships) Sunset Forest
 * and Endless get the new flying lesson and intro, while Worlds 2 to 6 keep today's and Number Canopy
 * keeps today's math lesson and intro. Only 'learn' in the set switches Number Canopy's. Lagoon Run's
 * lesson never changes. Where the screen has no level (the map), today's intro plays.
 *
 * The ride's switch (RIDE_LOOK) is emptied here, so each world's own lesson words are the glider's; since the look
 * checkpoint (#464) every switched-on world speaks the ride's intro, the glider's having been deleted.
 * tests/flight-ride-words.test.ts covers the ride's lesson and words in every state of both switches.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeLevel, WorldId } from '../src/arcade/types';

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
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: () => null, actionInstruction: () => 'Goal' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: () => null }));

afterEach(() => vi.resetModules());

/** The app's modules as they load when exactly these Fruit Bat worlds play the new flight. */
async function withWorlds(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
  const served = choose.FLIGHT_3D as Set<WorldId | 'endless'>;
  served.clear();
  for (const w of on) served.add(w);
  // A fresh switch module for each load, so emptying it here needs no restore.
  ((await import('../src/arcade/games/fruit-bat-flight/play/switch')).RIDE_LOOK as Set<string>).clear();
  const { arcadePlays } = await import('../src/arcade/plays');
  return {
    choose,
    play: arcadePlays['fruit-bat-flight'],
    run: arcadePlays['lagoon-run'],
    Rehearsal: (await import('../src/arcade/games/scrolling/Teaching')).Rehearsal,
    LazyFlightLesson: (await import('../src/arcade/games/fruit-bat-flight/play/lessonEntry')).LazyFlightLesson,
  };
}
type Loaded = Awaited<ReturnType<typeof withWorlds>>;
type El = { type: unknown; props: Record<string, unknown> };

// Today's words and keys, written out: the switch must leave them exactly so.
const TODAY_INTRO = 'arcade-flight-intro';
const TODAY_MATH = 'arcade-flight-math';
const TODAY_TEACH = 'Tap anywhere for a flap, then glide.';
const TODAY_MATH_TEACH = 'The flight slows down for numbers. A wrong gate just comes around again.';
// The ride's intros: the only new ones left (#464).
const NEW_INTRO = 'arcade-ride-intro';
const NEW_MATH = 'arcade-ride-math';
const NEW_TEACH = 'Tap anywhere to lift your glider. Let it glide down: the leaves are soft. Tap again to rise through each opening.';
const NEW_MATH_TEACH = 'Your glider waits by three rings. Tap the ring with the answer to fly through it. Take as long as you like.';

const teachProps = (level: ArcadeLevel | 'endless' | undefined) =>
  ({ learning: level !== undefined && level !== 'endless' && level.world === 'learn', together: false, goal: 'Goal', onTone: () => {}, outfit: 'island', active: true, level }) as const;
/** The element a game's lesson draws for a level (every entry here is a plain function component). */
const drawTeach = (Teach: unknown, level: ArcadeLevel | 'endless' | undefined) => (Teach as (p: unknown) => El)(teachProps(level));
/** What one level shows and says, as the screen asks for it (ArcadeScreen: teach, onHear, start). */
function lessonOf(m: Loaded, level: ArcadeLevel | 'endless') {
  const learning = level !== 'endless' && level.world === 'learn';
  const el = drawTeach(m.play.Teach, level);
  return {
    speech: m.play.speech(learning, false, level),
    together: m.play.speech(learning, true, level),
    detail: m.play.teachingDetail!(learning, false, level),
    lesson: el.type === m.LazyFlightLesson ? (el.props.learning ? 'canopy' : 'flight') : el.type === m.Rehearsal ? 'today' : 'other',
    el,
  };
}
const TODAY = (learning: boolean) => ({ speech: learning ? TODAY_MATH : TODAY_INTRO, together: learning ? TODAY_MATH : TODAY_INTRO, detail: learning ? TODAY_MATH_TEACH : TODAY_TEACH, lesson: 'today' });
const NEW_FLIGHT = { speech: NEW_INTRO, together: NEW_INTRO, detail: NEW_TEACH, lesson: 'flight' };
const NEW_CANOPY = { speech: NEW_MATH, together: NEW_MATH, detail: NEW_MATH_TEACH, lesson: 'canopy' };

/** Every Fruit Bat level and Endless, with what it shows. */
function all(m: Loaded) {
  return [...m.play.levels, 'endless' as const].map((level) => {
    const { el, ...rest } = lessonOf(m, level);
    return { id: level === 'endless' ? 'endless' : level.id, world: level === 'endless' ? 'endless' : level.world, el, ...rest };
  });
}

describe('the lesson, its words and the intro follow each world\'s switch', () => {
  it('switched off: every world plays today\'s lesson, words and intro', async () => {
    const m = await withWorlds();
    const seen = all(m);
    expect(seen).toHaveLength(57);
    for (const { id, world, el, ...got } of seen) {
      expect(got, id).toEqual(TODAY(world === 'learn'));
      // Today's lesson exactly as plays.tsx drew it before this ticket.
      expect(el.props, id).toEqual({ game: 'fruit-bat-flight', learning: world === 'learn', onTone: expect.any(Function) });
    }
  });

  it('at the checkpoint: Sunset Forest and Endless are new; Worlds 2 to 6 and Number Canopy keep today\'s', async () => {
    const m = await withWorlds('w1', 'endless');
    for (const { id, world, el: _el, ...got } of all(m)) {
      if (world === 'w1' || world === 'endless') expect(got, id).toEqual(NEW_FLIGHT);
      else expect(got, id).toEqual(TODAY(world === 'learn'));
    }
  });

  it('all on: every flying world and Endless teach flying; Number Canopy teaches choosing a ring', async () => {
    const m = await withWorlds('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless');
    for (const { id, world, el: _el, ...got } of all(m)) {
      // A world the new rules don't yet describe keeps the old game even when listed (play/choose.ts).
      const plays = m.choose.playsFlight3D(world === 'endless' ? 'endless' : { id: id as never, world: world as WorldId });
      if (world === 'learn') expect(got, id).toEqual(NEW_CANOPY);
      else if (plays) expect(got, id).toEqual(NEW_FLIGHT);
      else expect(got, id).toEqual(TODAY(false));
    }
  });

  it("only 'learn' in the set switches Number Canopy's lesson and intro", async () => {
    const m = await withWorlds('learn');
    for (const { id, world, el: _el, ...got } of all(m)) expect(got, id).toEqual(world === 'learn' ? NEW_CANOPY : TODAY(false));
  });

  it('with no level (the map, a sheet before a level is chosen) the intro and words are today\'s, in every state', async () => {
    for (const on of [[], ['w1', 'endless'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
      const m = await withWorlds(...on);
      for (const learning of [false, true]) {
        // The screen passes `level ?? undefined`; an entry called the old way gets the same.
        expect(m.play.speech(learning, false, undefined), on.join()).toBe(learning ? TODAY_MATH : TODAY_INTRO);
        expect(m.play.speech(learning, true, undefined)).toBe(learning ? TODAY_MATH : TODAY_INTRO);
        expect(m.play.speech(learning)).toBe(learning ? TODAY_MATH : TODAY_INTRO);
        expect(m.play.teachingDetail!(learning, false, undefined)).toBe(learning ? TODAY_MATH_TEACH : TODAY_TEACH);
        const el = drawTeach(m.play.Teach, undefined);
        expect(el.type).toBe(m.Rehearsal);
      }
    }
  });

  it("Lagoon Run's lesson, words and intro are unchanged, in every state", async () => {
    for (const on of [[], ['w1', 'endless'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']] as (WorldId | 'endless')[][]) {
      const m = await withWorlds(...on);
      for (const level of [...m.run.levels, 'endless' as const, undefined]) {
        const learning = level !== undefined && level !== 'endless' && level.world === 'learn';
        expect(m.run.speech(learning, false, level)).toBe(learning ? 'arcade-run-math' : 'arcade-run-intro');
        expect(m.run.teachingDetail!(learning, false, level)).toBe(learning
          ? 'The run slows down for numbers. A wrong lane just comes around again.'
          : 'Swipe left or right to change lanes, up to jump bamboo hurdles, down to roll under palm awnings. Climb the ramps and run along the tram roofs.');
        const el = drawTeach(m.run.Teach, level);
        expect(el.type).toBe(m.Rehearsal);
        expect(el.props).toEqual({ game: 'lagoon-run', learning, onTone: expect.any(Function) });
      }
    }
  });
});
