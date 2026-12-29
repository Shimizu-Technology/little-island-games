/**
 * splash p1.20 (issue #622): Fruit Splash's trial polish, from its Phase 1 web check. No rule, seed, star, save or word
 * changes here; these are looks only.
 *
 * - **Night HUD.** The score pill and the board's own Pause keep a visible shape on every sky and weather: against every
 *   colour the lagoon can draw behind them (its sky, water, far islands and reef, Flip as each sky tints him, and the
 *   weather), the cream edge or the deep teal fill (laid over that colour) is at least 3:1 from it, the bar for a control
 *   a child must find (WCAG 1.4.11); the score's text keeps at least 4.5:1 on the fill over every one of them.
 * - **Flip tosses visibly.** Through the lagoon's real camera at 390 × 844, at each toss of a real W1-1 round, Flip's
 *   back and dorsal fin are above the water, his body at least `FLIP_SEEN_PT` long on screen and his fin at least
 *   `FIN_SEEN_PT` tall, and his back keeps `FLIP_CONTRAST` against the lagoon right behind it under every sky. Show me
 *   (at 390) shows his back, eye and fin above the water under the same bars, in its first frame (no toss yet) and in
 *   each lesson's Reduce Motion still. With Reduce Motion a round holds him still between tosses, and he still leaps,
 *   readably, with each toss.
 * - **Fruit read as fruit.** Every point of every fruit look and the puffer fish lies within radius 1, so the engine's
 *   circle, the stored proofs and the results are unchanged. Each look has a stalk, leaf or calyx standing proud of its
 *   skin, at least `PART_SEEN_PT` across on screen at a 390 pt window for the smallest fruit. The papaya's thick stalk
 *   (World 2's look review) stands at least `STALK_CLEAR_PT` clear of its shoulders there seen square on, and at least
 *   `STALK_TURNED_PT` with its top turned 0.3 toward or away from the camera: a stub, never a dot.
 * - **Sunset fireflies** glow warm yellow, never snow's white, and hover slowly up and down in place, far slower than
 *   snow falls and never sideways; under Reduce Motion they hold still.
 *
 * Planted faults (each fails a check here, run in this file): the HUD's fill matching the night sky with no edge (and the
 * 6c look, `rgba(23,61,74,.72)` with no edge); a fruit piece pushed past radius 1; Flip held under the water at a toss;
 * the papaya's stalk sunk to the base branch's height, its top 0.005 above the skin.
 * Replanted by hand for review: Flip's toss leaps suppressed under Reduce Motion fails the Reduce Motion check.
 */
import { Matrix4, Raycaster, Vector2, Vector3, type BufferGeometry, type Intersection, type Mesh } from 'three';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { lessonBox, WIDE_LESSON } from '../src/arcade/lessonBox';
import { LEAP_SECONDS, REST_Y } from '../src/arcade/games/fruit-splash/play/dolphin';
import { splashFrame, type SplashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { HUD_LOOK, HUD_SHAPE } from '../src/arcade/games/fruit-splash/play/hudLook';
import { FREE_PLAY_LESSON, SplashLessonRound, WORLD_1_LESSON } from '../src/arcade/games/fruit-splash/play/lesson';
import { splashLessonView } from '../src/arcade/games/fruit-splash/play/lessonLayout';
import type { SplashView } from '../src/arcade/games/fruit-splash/play/view';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FLIP_COLOURS, FRUIT_LOOKS, FRUIT_PARTS, fruitGeometry, PAPAYA_DIMPLE, pufferGeometry, skinAt, SKINS, FLIP_EYE } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES, WEATHER_LOOKS, weatherPieces, type SkyId, type WeatherId } from '../src/arcade/games/fruit-splash/three/sky';
import { createSplash } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { SIZE, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { apart, contrast, laid, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { toScreen } from './helpers/splash-3d';
import { fixed, runTo, tossesOf } from './fixtures/splash';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
// Show me's module, for its Reduce Motion still only: none of its drawing runs here.
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/arcade/loop', () => ({ useArcadeLoop: () => ({}) }));
vi.mock('../src/arcade/useLessonBox', () => ({ useLessonBox: () => ({ width: 0, height: 0 }) }));
vi.mock('../src/arcade/games/fruit-splash/play/LessonLagoon', () => ({ LessonLagoon: 'LessonLagoon' }));

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });

/** The bars. */
const SHAPE = 3, TEXT = 4.5, FLIP_CONTRAST = 1.8, FLIP_SEEN_PT = 60, FIN_SEEN_PT = 8, PART_SEEN_PT = 4, STALK_CLEAR_PT = 5, STALK_TURNED_PT = 3;
const WEATHERS = weatherKinds;
const AT_390 = devices.find(d => d.label === 'narrow web window')!;
const tinted = (c: string, tint: string): Rgb => { const a = rgb(c), b = rgb(tint); return [a[0] * b[0], a[1] * b[1], a[2] * b[2]]; };

// ---------------------------------------------------------------------------------------------------------------------
// Night HUD

type HudLook = { fill: string; fillOpacity: number; edge: string; edgeWidth: number; text: string };
/** Every colour the lagoon can draw behind the HUD under a sky and weather. */
function hudBackdrop(sky: SkyId, weather: WeatherId): { name: string; colour: Rgb }[] {
  const L = LAGOON_SKIES[sky], out: { name: string; colour: Rgb }[] = [];
  L.sky.forEach(([, c]) => out.push({ name: `sky ${c}`, colour: rgb(c) }));
  L.water.forEach(([, c]) => out.push({ name: `water ${c}`, colour: rgb(c) }));
  [...L.isle, L.reef].forEach(c => out.push({ name: `islands ${c}`, colour: rgb(c) }));
  Object.entries(FLIP_COLOURS).forEach(([part, c]) => out.push({ name: `Flip's ${part}`, colour: tinted(c, L.flip) }));
  if (weather !== 'clear') out.push({ name: weather, colour: rgb(WEATHER_LOOKS[weather].colour[sky]) });
  return out;
}
/**
 * The HUD's least figures under a sky and weather: its shape (the better of edge and fill against each backdrop colour,
 * the edge counting only when at least 1.5 pt wide) and its text on the fill over each.
 */
function hudFigures(look: HudLook, sky: SkyId, weather: WeatherId) {
  let shape = Infinity, shapeAt = '', text = Infinity;
  for (const b of hudBackdrop(sky, weather)) {
    const fill = laid(rgb(look.fill), b.colour, look.fillOpacity);
    const s = Math.max(look.edgeWidth >= 1.5 ? contrast(rgb(look.edge), b.colour) : 1, contrast(fill, b.colour));
    if (s < shape) { shape = s; shapeAt = b.name; }
    text = Math.min(text, contrast(rgb(look.text), fill));
  }
  return { shape, shapeAt, text };
}
const everySky = (look: HudLook) => timesOfDay.flatMap(sky => WEATHERS.map(weather => ({ where: `${sky} ${weather}`, sky, ...hudFigures(look, sky, weather) })));

describe('the night HUD', () => {
  it('keeps the score pill and Pause visible on every sky and weather, with legible text: figures per sky × weather', () => {
    const report: Record<string, string> = {};
    for (const f of everySky(HUD_LOOK)) {
      report[f.where] = `shape ${f.shape.toFixed(2)} (${f.shapeAt}), text ${f.text.toFixed(2)}`;
      expect(f.shape, `${f.where}: ${f.shapeAt}`).toBeGreaterThanOrEqual(SHAPE);
      expect(f.text, f.where).toBeGreaterThanOrEqual(TEXT);
    }
    console.log('HUD contrast by sky and weather:', report);
    console.log('HUD least by sky:', Object.fromEntries(timesOfDay.map(sky => [sky, Math.min(...everySky(HUD_LOOK).filter(f => f.sky === sky).map(f => f.shape)).toFixed(2)])));
  });

  it('draws that look: both controls carry the fill and edge, inside their places', async () => {
    const { SplashHud } = await import('../src/arcade/games/fruit-splash/play/Hud');
    const v = viewOf(devices[2]);
    let root!: ReturnType<typeof create>;
    act(() => { root = create(React.createElement(SplashHud, { view: v, score: 7, freePlay: false, active: true, over: false, onPause: () => {}, onFinish: () => {} })); });
    for (const id of ['splash-score', 'splash-pause']) {
      const node = root.root.find(n => n.props.testID === id), style = Object.assign({}, ...[node.props.style].flat());
      expect(style, id).toMatchObject(HUD_SHAPE);
      // Its text is the cream the contrast figures above measure.
      const text = node.find(n => String(n.type) === 'Text'), textStyle = Object.assign({}, ...[text.props.style].flat());
      expect(textStyle.color, `${id} text`).toBe(HUD_LOOK.text);
    }
    expect(HUD_SHAPE.backgroundColor).toBe(`rgba(17,50,62,${HUD_LOOK.fillOpacity})`);
    act(() => root.unmount());
  });

  it('planted faults: a fill matching the night sky with no edge, and the 6c look, both fail at night', () => {
    const nightSky = LAGOON_SKIES.night.sky[1][1];
    const matching = everySky({ ...HUD_LOOK, fill: nightSky, edgeWidth: 0 }).filter(f => f.sky === 'night');
    expect(Math.min(...matching.map(f => f.shape))).toBeLessThan(SHAPE);
    const before = everySky({ fill: '#173D4A', fillOpacity: 0.72, edge: '#173D4A', edgeWidth: 0, text: '#FFF8E8' }).filter(f => f.sky === 'night');
    expect(Math.min(...before.map(f => f.shape))).toBeLessThan(1.1);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Flip

/** The lagoon's own colour at a screen point, behind everything in the play: the far islands, the water or the sky. */
function lagoonAt(world: LagoonWorld, v: SplashView, x: number, y: number, ray = new Raycaster()): Rgb {
  ray.setFromCamera(new Vector2((x / v.width) * 2 - 1, 1 - (y / v.height) * 2), world.camera);
  const hit = ray.intersectObjects([world.horizon, world.water, world.sky], false)[0] as (Intersection & { barycoord?: Vector3 }) | undefined;
  if (!hit?.face) return [0, 0, 0];
  const col = (hit.object as Mesh).geometry.getAttribute('color'), { a, b, c } = hit.face, w = hit.barycoord ?? new Vector3(1, 0, 0);
  return [0, 1, 2].map(k => col.getComponent(a, k) * w.x + col.getComponent(b, k) * w.y + col.getComponent(c, k) * w.z) as unknown as Rgb;
}

type FlipSeen = { length: number; fin: number; back: number; backLeast: number; faces: number };
/**
 * Flip as the camera shows him: the faces facing it and wholly above the water (his material clips the rest), his
 * length on screen (the longer side of their box), his dorsal fin's height above the water on screen, and the contrast
 * between his back's and fin's faces and the lagoon right behind each: the figure nine in ten of those faces reach
 * (`back`; at the top of a leap a few faces stand against the far islands or the sky), and the least (`backLeast`).
 */
function flipSeen(world: LagoonWorld, v: SplashView): FlipSeen {
  world.scene.updateMatrixWorld(true);
  const g = world.flip.geometry, p = g.getAttribute('position'), col = g.getAttribute('color'), m = world.flip.matrixWorld;
  const tint = rgb(`#${world.flip.material.color.getHexString()}`), back = rgb(FLIP_COLOURS.back), eye = world.camera.getWorldPosition(new Vector3());
  const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }, fin = { y0: Infinity, y1: -Infinity }, ray = new Raycaster();
  const backs: number[] = [];
  let faces = 0;
  const A = new Vector3(), B = new Vector3(), C = new Vector3(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), local = new Vector3();
  for (let t = 0; t < p.count; t += 3) {
    [A, B, C].forEach((w, k) => w.fromBufferAttribute(p, t + k).applyMatrix4(m));
    if (Math.min(A.y, B.y, C.y) <= 0) continue;
    n.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A));
    if (n.dot(e1.subVectors(eye, A)) <= 0) continue;
    faces++;
    const s = [A, B, C].map(w => toScreen(world, v, w));
    for (const q of s) { box.x0 = Math.min(box.x0, q.x); box.x1 = Math.max(box.x1, q.x); box.y0 = Math.min(box.y0, q.y); box.y1 = Math.max(box.y1, q.y); }
    // The dorsal fin: every point of him more than 0.125 above his body's line (his body reaches 0.12).
    for (let k = 0; k < 3; k++) if (local.fromBufferAttribute(p, t + k).y > 0.125) { fin.y0 = Math.min(fin.y0, s[k].y); fin.y1 = Math.max(fin.y1, s[k].y); }
    const own: Rgb = [0, 1, 2].map(k => col.getComponent(t, k)) as unknown as Rgb;
    if (own.every((x, k) => Math.abs(x - back[k]) < 1e-4)) {
      const shown = own.map((x, k) => x * tint[k]) as unknown as Rgb;
      backs.push(contrast(shown, lagoonAt(world, v, (s[0].x + s[1].x + s[2].x) / 3, (s[0].y + s[1].y + s[2].y) / 3, ray)));
    }
  }
  // The fin's height above the water on screen: from its tip down to the water's surface under it.
  const waterline = (() => { const c = new Vector3(); world.flipRoot.getWorldPosition(c); c.y = 0; return toScreen(world, v, c).y; })();
  backs.sort((a, b) => a - b);
  return {
    length: faces ? Math.max(box.x1 - box.x0, box.y1 - box.y0) : 0, fin: Number.isFinite(fin.y0) ? Math.max(0, Math.min(waterline, fin.y1) - fin.y0) : 0,
    back: backs.length ? backs[Math.floor(backs.length * 0.1)] : 0, backLeast: backs[0] ?? 0, faces,
  };
}

/** Whether Flip reads at a frame: the bars above, his back measured on the faces the camera sees. */
const readable = (s: FlipSeen) => s.faces > 0 && s.length >= FLIP_SEEN_PT && s.fin >= FIN_SEEN_PT && s.back >= FLIP_CONTRAST;

/** The toss moments of a real W1-1 round at 390: each of its first tosses, a quarter, half and three quarters into Flip's leap. */
function tossFrames(v: SplashView, reduced = false): { tag: string; frame: SplashFrame }[] {
  const s0 = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), launches = [...new Set(tossesOf(s0).map(o => o.launch))].slice(0, 4);
  const out: { tag: string; frame: SplashFrame }[] = [];
  let s = s0;
  for (const launch of launches) for (const u of [0.2, 0.5, 0.8]) {
    s = runTo(s, launch + Math.round(u * LEAP_SECONDS * TICKS_PER_SECOND), fixed(1 / 60));
    out.push({ tag: `toss at ${(launch / TICKS_PER_SECOND).toFixed(2)} s, ${u} into the leap`, frame: splashFrame(s, v, s.tick / TICKS_PER_SECOND, reduced) });
  }
  return out;
}

describe('Flip tosses visibly at 390', () => {
  it('shows his back and fin at each toss of a real round, under every sky: geometry through the real camera', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(AT_390), report: Record<string, string> = {};
    for (const sky of timesOfDay) {
      let least = { length: Infinity, fin: Infinity, back: Infinity, backLeast: Infinity };
      for (const { tag, frame } of tossFrames(v)) {
        expect(frame.flip.pose, tag).toBe('flip');
        world.update({ ...frame, sky, weather: 'clear' });
        const seen = flipSeen(world, v);
        expect(readable(seen), `${sky}, ${tag}: ${JSON.stringify(seen)}`).toBe(true);
        least = { length: Math.min(least.length, seen.length), fin: Math.min(least.fin, seen.fin), back: Math.min(least.back, seen.back), backLeast: Math.min(least.backLeast, seen.backLeast) };
      }
      report[sky] = `length ${least.length.toFixed(0)} pt, fin ${least.fin.toFixed(1)} pt, back ${least.back.toFixed(2)}:1 on nine in ten faces (least face ${least.backLeast.toFixed(2)}:1)`;
    }
    console.log('Flip at each toss, 390 × 844, least by sky:', report);
    world.dispose();
  });

  it('Show me pictures him, back, eye and fin above the water: its first frame, and each Reduce Motion still, under every sky', async () => {
    const { stillShowing } = await import('../src/arcade/games/fruit-splash/play/ShowMe');
    const box = lessonBox({ width: AT_390.width, height: AT_390.height, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
    const v = splashLessonView(box.width, box.height, 1), first = new SplashLessonRound(WORLD_1_LESSON).state;
    expect(first.tick).toBe(0);
    // What Show me draws: its first frame moving, and under Reduce Motion the script's still (ShowMe.tsx `stillShowing`).
    const shown = [
      { tag: 'first frame', state: first, reduced: false },
      ...[WORLD_1_LESSON, FREE_PLAY_LESSON].map(script => ({ tag: `${script.name} still`, state: stillShowing(script).round.state, reduced: true })),
    ];
    expect(shown.slice(1).map(s => s.state.tick)).toEqual([WORLD_1_LESSON.still, FREE_PLAY_LESSON.still]);
    // The lesson's picture is smaller than a round's screen: his length bar scales with it.
    const scale = v.H / viewOf(AT_390).H, world = new LagoonWorld(defaultLook), report: Record<string, string> = {};
    for (const sky of timesOfDay) for (const { tag, state, reduced } of shown) {
      const f = splashFrame(state, v, state.tick / TICKS_PER_SECOND, reduced, [], { timeOfDay: sky, weather: 'clear' });
      if (tag === 'first frame') expect(f.flip.pose).toBe('rest');
      world.update(f);
      const seen = flipSeen(world, v);
      expect(seen.faces > 0 && seen.length >= FLIP_SEEN_PT * scale && seen.fin >= FIN_SEEN_PT * scale * 0.75 && seen.back >= FLIP_CONTRAST, `${sky} ${tag}: ${JSON.stringify(seen)}`).toBe(true);
      // His eye is above the water.
      const eye = new Vector3(FLIP_EYE.x, FLIP_EYE.y, 0.072).applyMatrix4(world.flip.matrixWorld); // on his skin (pieces.ts `FLIP_EYE`)
      expect(eye.y, `${sky} ${tag}: eye`).toBeGreaterThan(0);
      report[`${sky} ${tag}`] = `${f.flip.pose}, length ${seen.length.toFixed(0)} pt, fin ${seen.fin.toFixed(1)} pt, back ${seen.back.toFixed(2)}:1`;
    }
    console.log(`Flip in Show me, ${box.width.toFixed(0)}×${box.height.toFixed(0)} picture:`, report);
    world.dispose();
  });

  it('respects Reduce Motion: still between tosses, and still leaping with each toss', () => {
    const v = viewOf(AT_390), world = new LagoonWorld(defaultLook);
    // With Reduce Motion on, each toss is still a leap that reads, the same leap as with it off: as high, and pitched
    // as far. Since splash p1.26 its second half carries him across to his next rest spot (dolphin.ts), so until the
    // top he is where he is with it off, and after it he may be moving across (facing right, as with it off).
    const moving = tossFrames(v, false);
    tossFrames(v, true).forEach(({ tag, frame }, i) => {
      expect(frame.flip.pose, tag).toBe('flip');
      const { x, yaw, roll, pitch, ...rest } = frame.flip, was = moving[i].frame.flip;
      expect(rest, tag).toEqual({ y: was.y, z: was.z, pose: was.pose });
      // Under Reduce Motion he leaps from lying flat, not reared up (splash p1.26): early in the leap his pitch is still
      // blending into the leap's own (dolphin.ts `BLEND_SECONDS`), within 0.05 rad of it; from halfway on, the same.
      if (tag.endsWith('0.2 into the leap')) expect(Math.abs(pitch - was.pitch), tag).toBeLessThan(0.05);
      else expect(pitch, tag).toBe(was.pitch);
      // His rock is the same lean, turned with his heading.
      expect(Math.abs(roll), tag).toBeCloseTo(Math.abs(was.roll) * Math.abs(Math.cos(yaw ?? 0)), 9);
      if (tag.endsWith('0.2 into the leap') || tag.endsWith('0.5 into the leap')) expect({ x, yaw }, tag).toEqual({ x: was.x, yaw: was.yaw });
      world.update({ ...frame, sky: 'day', weather: 'clear' });
      expect(readable(flipSeen(world, v)), tag).toBe(true);
    });
    world.dispose();
    const s0 = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false);
    const still = [0, 0.9, 2.3].map(t => splashFrame(s0, v, t, true).flip);
    expect(new Set(still.map(d => JSON.stringify(d))).size).toBe(1);
    expect(still[0]).toMatchObject({ y: REST_Y, pitch: 0, roll: 0, pose: 'rest' });
  });

  it('planted fault: Flip held under the water at a toss fails', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(AT_390), { frame } = tossFrames(v)[1];
    world.update({ ...frame, flip: { ...frame.flip, y: -0.2 } });
    expect(readable(flipSeen(world, v))).toBe(false);
    world.update(frame);
    expect(readable(flipSeen(world, v))).toBe(true);
    world.dispose();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Fruit

/** The farthest any point of a piece lies from its centre. */
function reach(g: BufferGeometry): number {
  const p = g.getAttribute('position');
  let most = 0;
  for (let i = 0; i < p.count; i++) most = Math.max(most, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)));
  return most;
}
const PART_COLOURS = Object.values(FRUIT_PARTS).map(rgb);
const isPart = (c: Rgb) => PART_COLOURS.some(q => q.every((x, k) => Math.abs(x - c[k]) < 1e-4));

describe('the fruit read as fruit', () => {
  it('keeps every point of every fruit look and the puffer fish within radius 1', () => {
    const report: Record<string, string> = {};
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const g = fruitGeometry(k), r = reach(g);
      report[`fruit ${k}`] = r.toFixed(4);
      expect(r, `fruit ${k}`).toBeLessThanOrEqual(1 + 1e-6);
      g.dispose();
    }
    const puffer = pufferGeometry();
    expect(reach(puffer)).toBeLessThanOrEqual(1 + 1e-6);
    puffer.dispose();
    console.log('farthest point of each fruit look (radius 1 at most):', report);
  });

  it('gives every look a stalk, leaf or calyx proud of its skin, that shows at 390 on the smallest fruit', () => {
    const v = viewOf(AT_390), r = (SIZE[0] / 2) * v.H, tilt = new Matrix4().makeRotationX(0.3), report: Record<string, string> = {};
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const g = fruitGeometry(k), p = g.getAttribute('position'), col = g.getAttribute('color');
      let proud = 0, across = 0;
      const pts: Vector3[] = [];
      for (let i = 0; i < p.count; i++) {
        const c: Rgb = [col.getX(i), col.getY(i), col.getZ(i)];
        if (!isPart(c)) continue;
        const q = new Vector3().fromBufferAttribute(p, i), len = q.length();
        proud = Math.max(proud, len - skinAt(k, q));
        pts.push(q.applyMatrix4(tilt));
      }
      // Its size on screen as the fruit flies, top up and leaning toward the camera as the lagoon turns it.
      for (const a of pts) for (const b of pts) across = Math.max(across, Math.hypot(a.x - b.x, a.y - b.y) * r);
      // It differs from the skin it sits on.
      const skin = rgb(SKINS[k]);
      const own = PART_COLOURS.filter(q => Array.from({ length: col.count }, (_, i) => i).some(i => [col.getX(i), col.getY(i), col.getZ(i)].every((x, j) => Math.abs(x - q[j]) < 1e-4)));
      const unlike = Math.min(...own.map(c => apart(c, skin)));
      report[`fruit ${k}`] = `${pts.length} part points, ${across.toFixed(1)} pt across, ${proud.toFixed(3)} proud of the skin, ${unlike.toFixed(1)} CIEDE2000 from it`;
      expect(pts.length, `fruit ${k}`).toBeGreaterThan(0);
      expect(across, `fruit ${k}`).toBeGreaterThanOrEqual(PART_SEEN_PT);
      expect(proud, `fruit ${k}`).toBeGreaterThan(0.01);
      expect(unlike, `fruit ${k}`).toBeGreaterThan(15);
      g.dispose();
    }
    console.log(`fruit parts at 390 (smallest fruit, ${r.toFixed(1)} pt radius):`, report);
  });

  /** How far the papaya's stalk stands above its body's top, on screen at 390 on the smallest fruit: square on and tilted as the lagoon turns it. */
  const stalkClear = (sink = 0, turns = [0.3, -0.3]) => {
    const v = viewOf(AT_390), r = (SIZE[0] / 2) * v.H, g = fruitGeometry(0), p = g.getAttribute('position'), col = g.getAttribute('color'), stalk = rgb(FRUIT_PARTS.stalk);
    let least = Infinity;
    for (const turn of turns) {
      const tilt = new Matrix4().makeRotationX(turn);
      let top = -Infinity, body = -Infinity;
      for (let i = 0; i < p.count; i++) {
        const isStalk = [col.getX(i), col.getY(i), col.getZ(i)].every((x, k) => Math.abs(x - stalk[k]) < 1e-4);
        const q = new Vector3().fromBufferAttribute(p, i);
        if (isStalk) q.y -= sink;
        q.applyMatrix4(tilt);
        if (isStalk) top = Math.max(top, q.y); else body = Math.max(body, q.y);
      }
      least = Math.min(least, (top - body) * r);
    }
    g.dispose();
    return least;
  };

  it('stands the papaya\'s thick stalk clear of its shoulders at 390 on the smallest fruit, a stub and not a dot', () => {
    const square = stalkClear(0, [0]), turned = stalkClear();
    console.log(`the papaya's stalk at 390 (smallest fruit): ${square.toFixed(1)} pt clear of its shoulders square on, ${turned.toFixed(1)} pt turned`);
    expect(square).toBeGreaterThanOrEqual(STALK_CLEAR_PT);
    expect(turned).toBeGreaterThanOrEqual(STALK_TURNED_PT);
  });

  it('planted fault: the papaya\'s stalk sunk to the base branch\'s height (its top 0.005 above the skin) fails', () => {
    // The stalk lowered until its top is 0.005 above the papaya's top, as the base branch drew it.
    expect(stalkClear(0.99 - (0.975 * (1 - PAPAYA_DIMPLE) + 0.005), [0])).toBeLessThan(STALK_CLEAR_PT);
  });

  it('planted fault: a piece pushed past radius 1 fails', () => {
    const g = fruitGeometry(2);
    expect(reach(g.clone().scale(1.03, 1.03, 1.03))).toBeGreaterThan(1);
    // The star apple's calyx alone, lifted 0.04 further out, would stand past radius 1 too.
    const p = g.getAttribute('position'), col = g.getAttribute('color');
    for (let i = 0; i < p.count; i++) if (isPart([col.getX(i), col.getY(i), col.getZ(i)])) { const q = new Vector3().fromBufferAttribute(p, i); q.setLength(q.length() + 0.04); p.setXYZ(i, q.x, q.y, q.z); }
    expect(reach(g)).toBeGreaterThan(1);
    g.dispose();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Fireflies

describe('sunset fireflies read as fireflies', () => {
  const v = viewOf(devices[2]);
  it('glow warm yellow by day and at sunset, never snow\'s white', () => {
    for (const sky of ['day', 'sunset'] as const) {
      const c = rgb(WEATHER_LOOKS.fireflies.colour[sky]), snow = rgb(WEATHER_LOOKS.snow.colour[sky]);
      // Warm: red and green well above blue (yellow), and far from snow's colour.
      expect(Math.min(c[0], c[1]) / Math.max(1e-6, c[2]), sky).toBeGreaterThan(3);
      expect(apart(c, snow), sky).toBeGreaterThan(20);
      expect(luminance(c), sky).toBeGreaterThan(0.5);
    }
  });

  it('hover slowly up and down in place, far slower than snow falls, never sideways; still under Reduce Motion', () => {
    const frames = Array.from({ length: 241 }, (_, i) => weatherPieces('fireflies', i / 60, v.camera, false));
    let fastest = 0, moved = 0;
    for (let k = 0; k < frames[0].length; k++) {
      expect(new Set(frames.map(f => f[k].x)).size).toBe(1);
      expect(new Set(frames.map(f => f[k].z)).size).toBe(1);
      for (let i = 1; i < frames.length; i++) fastest = Math.max(fastest, Math.abs(frames[i][k].y - frames[i - 1][k].y) * 60);
      moved = Math.max(moved, Math.max(...frames.map(f => f[k].y)) - Math.min(...frames.map(f => f[k].y)));
    }
    console.log(`fireflies: fastest hover ${fastest.toFixed(4)} H/s (snow falls ${WEATHER_LOOKS.snow.fall} H/s), widest ${moved.toFixed(4)} H`);
    expect(moved).toBeGreaterThan(0.005);
    expect(fastest).toBeLessThan(WEATHER_LOOKS.snow.fall / 3);
    const still = [0, 1.7, 6.1].map(t => weatherPieces('fireflies', t, v.camera, true));
    expect(still[1]).toEqual(still[0]);
    expect(still[2]).toEqual(still[0]);
  });
});
