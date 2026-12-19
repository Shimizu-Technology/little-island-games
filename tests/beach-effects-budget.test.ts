/**
 * BB1.15 (issue #283): the 3D beach's draw-call and triangle budget at its busiest moment (spec-beach-ball:
 * "Performance": at most 120 draw calls and 120,000 triangles). The busiest moment puts together, in one
 * frame drawn by the real beach, two Islanders with their paddles, two balls with flick trails, the moving
 * tide-pool ring and turtle, a wall flare with its sparks, a ring ripple, Free Play's gust streaks and swaying
 * palms, and a full match-end celebration of water-star confetti with a cheer and a clap, under every weather
 * the beach can show. A second pass fills every effect pool to capacity on top. The counts are pinned here and
 * printed for the PR.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Mesh } from 'three';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { beachPlayStep, createBeachPlay, type BeachEvent, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { ballAt } from '../src/arcade/games/beach-ball/play/shape';
import { BeachEffects, CONFETTI } from '../src/arcade/games/beach-ball/play/effects';
import { beachScene } from '../src/arcade/games/beach-ball/play/scene';
import { BeachWorld } from '../src/arcade/games/beach-ball/three/BeachWorld';
import type { BeachEffectKind, BeachEffectPiece } from '../src/arcade/games/beach-ball/three/frame';
import { weatherKinds } from '../src/home/atmosphere';
import { BEACH_DEVICES } from './helpers/beach-devices';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
/** Every weather the beach can show, each at a time of day it suits. */
const weathers = weatherKinds.map(weather => ({ timeOfDay: weather === 'fireflies' ? 'night' : weather === 'leaves' ? 'sunset' : 'day', weather }) as const);
const triangles = (look: IslanderLook) => {
  const world = new BeachWorld(look, null);
  let t = 0;
  world.rig(0)!.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; });
  world.dispose();
  return t;
};
/** The Islander with the most triangles, picking the heaviest of each wardrobe choice in turn. */
function heaviestLook(): IslanderLook {
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { const t = triangles({ ...look, [key]: option }); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('outfit', outfits);
  pick('accessory', accessories);
  return look;
}

/** Plays frames into one effects tracker and returns its last frame, as the board does. */
function play(start: BeachPlayState, seconds: number, fx = new BeachEffects(), reducedMotion = false) {
  let s = start, clock = 0;
  const heard: BeachEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += FRAME) {
    heard.length = 0;
    s = beachPlayStep(s, { type: 'tick' }, FRAME, heard);
    clock += FRAME;
    fx.step(s, heard, clock);
  }
  return { s, fx: fx.frame(s, reducedMotion) };
}

/** Two players at Free Play's top tier: both balls flicked back, one off a wall, with the gusts and the moving ring. */
function busyRally(reducedMotion: boolean) {
  const s = { ...createBeachPlay('endless', 11, true, 'together', 'gentle', 0), tier: 5, points: [10, 10] as [number, number], tick: 300 };
  s.balls = [ballAt(60, 495, -120, 380, 0, 334, 0, null), ballAt(250, 105, 0, -380, 0, 334, 0, null)];
  s.paddles = [{ x: 60, pvx: 520, finger: { id: 1, x: 60 }, glide: false }, { x: 250, pvx: -520, finger: { id: 2, x: 250 }, glide: false }];
  return play(s, 0.12, new BeachEffects(), reducedMotion);
}
/** A wall bounce and a float ring bounce close together, at the first frame that shows both at once. */
function bounces(reducedMotion: boolean) {
  let s: BeachPlayState = { ...createBeachPlay('endless', 11, true, 'solo', 'gentle', 0), tier: 2, points: [8, 0] as [number, number] };
  s.balls = [ballAt(30, 300, -300, 160, 0, 260, 0, null), ballAt(180, 180, 0, 300, 0, 260, 0, null)];
  const fx = new BeachEffects(), heard: BeachEvent[] = [];
  for (let clock = FRAME; clock < 0.6; clock += FRAME) {
    heard.length = 0;
    s = beachPlayStep(s, { type: 'tick' }, FRAME, heard);
    fx.step(s, heard, clock);
    const shown = fx.frame(s, reducedMotion).pieces;
    if (shown.some(p => p.kind === 'wall-flare') && shown.some(p => p.kind === 'ring-ripple')) return shown.filter(p => p.kind !== 'drop-ring');
  }
  throw new Error('The wall flare and the ring ripple never showed together.');
}
/** The confetti and the cheer and clap of a two-player win, a little into the celebration. */
function party(reducedMotion: boolean) {
  const s = createBeachPlay('w1-1', 11, false, 'together', 'gentle', 0);
  s.points = [4, 2];
  s.balls = [ballAt(180, -13.9, 0, -300, 0, 240, 0, null)];
  return play(s, 0.3, new BeachEffects(), reducedMotion);
}

describe('the busiest moment', () => {
  it('stays within 120 draw calls and 120,000 triangles: two balls with trails, a full celebration, gusts and the ring, on every screen', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    const peak = { drawCalls: 0, triangles: 0, filled: { drawCalls: 0, triangles: 0 } };
    for (const reducedMotion of [false, true]) {
      const rally = busyRally(reducedMotion), cheer = party(reducedMotion), bounced = bounces(reducedMotion);
      if (!reducedMotion) {
        // Everything the busiest moment asks for is really there.
        expect(rally.fx.balls.every(b => b.trail && b.trail.length > 3)).toBe(true);
        expect(rally.fx.pieces.some(p => p.kind === 'wind-streak')).toBe(true);
        expect(rally.fx.ring).not.toBeNull();
        expect(cheer.fx.pieces.filter(p => p.kind === 'confetti')).toHaveLength(CONFETTI);
      }
      // The busiest frame draws the celebration's confetti and both bounces' highlights together.
      const extra = [...cheer.fx.pieces, ...bounced];
      expect(extra.some(p => p.kind === 'wall-flare') && extra.some(p => p.kind === 'ring-ripple')).toBe(true);
      if (!reducedMotion) expect(extra.some(p => p.kind === 'spark')).toBe(true);
      for (const atmosphere of weathers) {
        const world = new BeachWorld(look, look, { atmosphere, designs: ['starlight', 'starlight'] });
        for (const d of [BEACH_DEVICES[1], BEACH_DEVICES[3], BEACH_DEVICES[8]]) {
          const frame = beachScene(rally.s, {
            width: d.w, height: d.h, insets: { top: d.top, bottom: d.bottom }, clock: 6, reducedMotion, atmosphere, design: 'starlight',
            fx: rally.fx, effects: extra, celebrate: [{ kind: 'cheer', t: 0.6 }, { kind: 'clap', t: 0.6 }],
          });
          const seats = frame.seats.map(seat => ({ ...seat, helper: true, design: 'starlight' as const })) as unknown as typeof frame.seats;
          world.update({ ...frame, seats });
          const busiest = world.measureFrameStats();
          expect(busiest.drawCalls, `${d.label} draw calls`).toBeLessThanOrEqual(120);
          expect(busiest.triangles, `${d.label} triangles`).toBeLessThanOrEqual(120_000);
          // The worst draw calls and the worst triangles are each kept, whichever screen and weather they come from.
          peak.drawCalls = Math.max(peak.drawCalls, busiest.drawCalls);
          peak.triangles = Math.max(peak.triangles, busiest.triangles);
          // Every effect pool filled to capacity on top still fits.
          const full: BeachEffectPiece[] = (Object.entries(world.effectPools) as [BeachEffectKind, { capacity: number }][])
            .flatMap(([kind, pool]) => Array.from({ length: pool.capacity }, (_, i) => ({ kind, x: 20 + (i * 37) % 320, y: 40 + (i * 53) % 520, opacity: 0.5 })));
          world.update({ ...frame, seats, effects: full });
          const filled = world.measureFrameStats();
          expect(filled.drawCalls).toBeLessThanOrEqual(120);
          expect(filled.triangles).toBeLessThanOrEqual(120_000);
          peak.filled = { drawCalls: Math.max(peak.filled.drawCalls, filled.drawCalls), triangles: Math.max(peak.filled.triangles, filled.triangles) };
        }
        world.dispose();
      }
    }
    console.info(`beach busiest moment: ${JSON.stringify(peak)}`);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
