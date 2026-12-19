/**
 * BB1.22 (issue #290), every screen and every turn: the mounted 3D Beach Ball board on each listed phone and iPad,
 * in all six worlds, Counting Coast and Free Play, one player and two. Each keeps the whole 360x600 court at one
 * scale, two players keep the right beach rail, and short landscape phones keep their HUD in the side margins. A
 * device turned mid-rally and turned back loses nothing: the match waits for a tap, counts 3, 2, 1, and then plays
 * on tick for tick as a match that was never turned. All names here are made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beachPlayStep, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { BEACH_DEVICES } from './helpers/beach-devices';
import { frame, framing, has, key, mount, place, rectOf, runtime, setUp, state, tearDown, turnTo, words, type Size } from './helpers/beach-mounted';
import { midRally, MODES, ROUNDS, type BeachRound } from './helpers/beach-rounds';

vi.mock('react-native', async () => (await import('./helpers/beach-mounted')).reactNative);
vi.mock('expo-constants', async () => (await import('./helpers/beach-mounted')).constants);
vi.mock('../src/components/motion', async () => (await import('./helpers/beach-mounted')).motion);
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', async () => (await import('./helpers/beach-mounted')).ui);
vi.mock('../src/components/readerFocus', async () => (await import('./helpers/beach-mounted')).focus);
vi.mock('../src/islander/active', async () => (await import('./helpers/beach-mounted')).islander);
vi.mock('../src/arcade/kit3d/GLStage', async () => (await import('./helpers/beach-mounted')).glStage);
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', async () => (await import('./helpers/beach-mounted')).beachWorld);
vi.mock('../src/arcade/games/beach-ball/play/scene', async original => (await import('./helpers/beach-mounted')).scene(await original()));
// This is the web build's own touch surface, in place of the one for type checking.
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => import('../src/arcade/games/beach-ball/play/Surface.web'));

const { courtToScreen, rectsOverlap } = await import('../src/arcade/games/beach-ball/play/framing');

beforeEach(setUp);
afterEach(tearDown);

const isShort = (w: number, h: number) => w > h && h <= 450;
/** Free Play stops to turn only after two points more, so its second tier's two balls are both in play. */
const rally = (round: BeachRound, mode: (typeof MODES)[number]) => midRally(round, mode, round.id === 'endless' && mode === 'solo' ? 9 : 3);

/** The last drawn frame shows the whole fair court at one scale, with this mode's HUD in its own place off the court. */
async function fairCourt(tag: string, mode: (typeof MODES)[number], { w, h }: Size) {
  const f = await framing(), { court, scale, hud } = f;
  expect([f.width, f.height, f.mode], tag).toEqual([w, h, mode]);
  expect(court.width / scale, tag).toBeCloseTo(360, 9);
  expect(court.height / scale, tag).toBeCloseTo(600, 9);
  // Both ends and both walls are on the screen, and the rules' corners land on the drawn court's corners.
  expect(court.x >= 0 && court.y >= 0 && court.x + court.width <= w && court.y + court.height <= h, tag).toBe(true);
  for (const [x, y] of [[0, 0], [360, 0], [0, 600], [360, 600], [180, 300]] as const) {
    const p = courtToScreen(f, x, y);
    expect(p.x, tag).toBeCloseTo(court.x + x * scale, 9);
    expect(p.y, tag).toBeCloseTo(court.y + y * scale, 9);
  }
  if (mode === 'together') {
    // The rail runs from the court's right side to the screen's edge, and on a phone that had to reserve it, it is the spec's 59.0 to
    // 60.3 pt. An iPad's larger ball needs a little more.
    expect(hud.rail, tag).not.toBeNull();
    const rail = w - (court.x + court.width);
    expect(rail, tag).toBeGreaterThanOrEqual(f.railNeeded - 1e-9);
    if (f.railReserved && w < 744) { expect(rail, tag).toBeGreaterThanOrEqual(59); expect(rail, tag).toBeLessThanOrEqual(60.3); }
    // Pause and both scores share its one 44 pt column, clear of the furthest a drawn ball reaches.
    expect(hud.rail!.width, tag).toBe(44);
    expect(hud.rail!.x - (court.x + court.width + f.overhang), tag).toBeGreaterThanOrEqual(4 - 1e-9);
  } else if (isShort(w, h)) {
    expect([f.layout, hud.topBar], tag).toEqual(['side-hud', null]);
    expect(hud.sideMargins, tag).not.toBeNull();
  } else expect([f.layout, hud.sideMargins, hud.rail], tag).toEqual(['top-bar', null, null]);
  // The board draws its own Pause exactly where the shared header is hidden, on the screen and off the court.
  expect(has('beach-pause'), tag).toBe(mode === 'together' || isShort(w, h));
  for (const id of ['beach-pause', 'beach-score-0', 'beach-score-1', 'beach-scores', 'beach-count-by', 'beach-finish'].filter(has)) {
    const r = rectOf(id);
    expect(r.x >= 0 && r.y >= 0 && r.x + r.width <= w && r.y + r.height <= h, `${tag} ${id} is on the screen`).toBe(true);
    expect(rectsOverlap(r, court), `${tag} ${id} is off the court`).toBe(false);
  }
  return f;
}

describe('the fair court and its HUD on every screen', () => {
  for (const round of ROUNDS) it(`${round.tag}, one player and two, on all nine screens`, async () => {
    const rails: number[] = [];
    for (const mode of MODES) for (const d of BEACH_DEVICES) {
      await mount(round, mode, { w: d.w, h: d.h });
      const f = await fairCourt(`${mode} ${d.label}`, mode, { w: d.w, h: d.h });
      if (f.railReserved) rails.push(f.width - f.court.x - f.court.width);
    }
    // Some of the listed screens really do reserve the dedicated rail.
    expect(rails.length).toBeGreaterThan(0);
  });
});

/** This keeps everything about a match but the hold, the count and the fingers, which a turn is meant to let go. */
function play(s: BeachPlayState) {
  const { hold: _hold, count: _count, paddles, ...rest } = structuredClone(s);
  return { ...rest, paddles: paddles.map(p => p.x) };
}
/** These are the parts of a match the rules have moved by this tick, for setting two matches side by side. */
const at = ({ tick, phase, points, score, balls, bibi, paddles, tideClock, tier, hits, ballRally, rng }: BeachPlayState) =>
  structuredClone({ tick, phase, points, score, balls, bibi, paddles: paddles.map(p => p.x), tideClock, tier, hits, ballRally, rng });

const TURNS: readonly Size[] = [{ w: 375, h: 667 }, { w: 390, h: 844 }, { w: 430, h: 932 }, { w: 744, h: 1133 }, { w: 820, h: 1180 }];

describe('a device turned mid-rally, and turned back', () => {
  for (const round of ROUNDS) for (const mode of MODES) it(`${round.tag}, ${mode === 'solo' ? 'one player' : 'two players'}: loses nothing on any phone or iPad`, async () => {
    for (const upright of TURNS) {
      const sideways = { w: upright.h, h: upright.w };
      await mount(round, mode, upright);
      place(rally(round, mode));
      await frame();
      for (const to of [sideways, upright]) {
        const tag = `${to.w}x${to.h}`;
        const before = structuredClone(state());
        expect([before.phase, before.hold], tag).toEqual(['play', 'none']);
        await turnTo(to);
        await frame();
        const { hold, paddles } = state();
        expect(hold, tag).toBe('tap');
        // Turning lifts every finger, and the scores, the balls, the rally and the clock are all as they were.
        expect(paddles.map(p => p.finger), tag).toEqual([null, null]);
        expect(play(state()), tag).toEqual(play(before));
        expect(words('beach-tap'), tag).toBe('Tap to continue');
        await fairCourt(tag, mode, to);
        // The balls and paddles are drawn on the new screen exactly where they were on the court.
        expect(runtime.frame!.balls.map(b => [b.x, b.y]), tag).toEqual(before.balls.map(b => [b.x, b.y]));
        expect(runtime.frame!.seats.map(s => s.x), tag).toEqual(before.paddles.map(p => p.x));
        await key('keydown', 'Space');
        for (let f = 0; f < 120 && state().hold !== 'none'; f++) await frame();
        // From here an unturned match with the same lifted fingers is played beside it, tick for tick.
        let control: BeachPlayState = { ...before, paddles: structuredClone(paddles) };
        for (let f = 0; f < 45; f++) {
          await frame();
          while (control.tick < state().tick) control = beachPlayStep(control, { type: 'tick' }, 1 / 500 + 1e-12);
          expect(at(state()), `${tag} frame ${f}`).toEqual(at(control));
        }
        expect(state().tick, tag).toBeGreaterThan(before.tick + 300);
        // A fresh rally starts the turn back, whatever the idle paddles let through.
        place(rally(round, mode));
        await frame();
      }
    }
  });
});
