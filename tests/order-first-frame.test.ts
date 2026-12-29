/**
 * order p1.24 (gate a2's re-check on build 41): Tall Order never shows a frame of sky alone.
 *
 * B1, the round opening on plain sky, and B2, the tower vanishing as the end view begins, share one cause in the game:
 * three asks the GL about a shader (did it link, where are its uniforms) the first time it draws with it, and on iOS
 * expo-gl sends its queue to the GL thread for each such question. When the GL thread is behind (the Simulator under
 * load), that send put the frame on screen as it stood: cleared to the sky, nothing drawn yet. The beach asked such
 * questions mid-frame when the end view began (the fruit without their window, Rio, the picnic, the veil) and when a
 * tall tower's column first drew. Now every shader is made ready in the first frame (StandWorld, `warmUp`), which the
 * round's cover hides, so no later frame asks anything (tests/helpers/gl-calls.ts writes down three's real GL calls).
 *
 * B1's other half: before the GL view's first picture reaches the screen it is see-through, and the board under it was
 * plain sky. The beach is now painted under it (play/Backdrop.tsx), on the 3D beach's own lines.
 */
import { describe, expect, it, vi } from 'vitest';
import { Vector3, WebGLRenderer } from 'three';
import { defaultLook } from '../src/islander/look';
import { createOrder, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, orderLevels, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { catchLine } from '../src/arcade/games/tall-order/order/camera';
import { KEPT_PIECES } from '../src/arcade/games/tall-order/order/tower';
import { FINISH_TEXT_MAX, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { endFit } from '../src/arcade/games/tall-order/play/endWords';
import { STEP_HEIGHT } from '../src/arcade/games/tall-order/order/tuning';
import { endSceneAt, endSeconds, PICNIC_SECONDS } from '../src/arcade/games/tall-order/three/endView';
import { SAND_FAR, SEA_FROM } from '../src/arcade/games/tall-order/three/pieces';
import { beachLines } from '../src/arcade/games/tall-order/three/view';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import type { Atmosphere } from '../src/home/atmosphere';
import { framingOf, roundAt, toScreen, towerOf, viewNamed } from './helpers/order-3d';
import { BLOCKING, blockingAfterClear, framesOf, recordingGL } from './helpers/gl-calls';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST ? 1_800_000 : 600_000;
const FRAME = 1 / 60;
const VIEWS = ['iPhone 14 upright', 'iPhone 15 upright', 'iPad mini upright'] as const;

/** A renderer drawing into a context that writes down every GL call. */
function stage(f: OrderFraming) {
  const gl = recordingGL(Math.round(f.width * 2), Math.round(f.height * 2));
  const canvas = { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, style: {}, clientWidth: gl.drawingBufferWidth, clientHeight: gl.drawingBufferHeight, addEventListener() {}, removeEventListener() {}, getContext: () => gl } as unknown as HTMLCanvasElement;
  const renderer = new WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
  gl.calls.length = 0;
  return { gl, renderer };
}
const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });

type Shot = { label: string; state: OrderState; end?: number; atmosphere?: Atmosphere; reduced?: boolean };
/** A round from its first frame: the start, the first fruit, Helper's tray, the weather and skies, a climbed camera. */
function playShots(): Shot[] {
  const start = createOrder(orderLevels[0], 7, false), fruitAt = { ...start, tick: 400, fruit: [falling(1, 'mango', 0.05, 0.9, 380)] };
  const shots: Shot[] = [{ label: 'start', state: start }, { label: 'start again', state: start }, { label: 'first fruit', state: fruitAt }, { label: "Helper's tray", state: { ...fruitAt, helper: true } }];
  for (const timeOfDay of ['day', 'sunset', 'night'] as const) for (const weather of ['clear', 'rain', 'snow', 'leaves', 'fireflies'] as const) shots.push({ label: `${timeOfDay} ${weather}`, state: fruitAt, atmosphere: { timeOfDay, weather } });
  const climbed = roundAt(-0.05, towerOf(12)), column = roundAt(0.05, towerOf(KEPT_PIECES + 9));
  shots.push({ label: 'climbed, shadow', state: { ...climbed, fruit: [falling(2, 'banana', 0.02, catchLine(12) + 0.4, climbed.tick - 20)] } });
  shots.push({ label: 'tall, column', state: column });
  return shots;
}
/** The end of a round `n` fruit tall with the tray at `tray` and a missed fruit in the air: its last play frame, then every end frame at 60 a second. */
function endShots(n: number, tray: number, rm = false): Shot[] {
  const base = roundAt(tray, towerOf(n)), last = { ...base, fruit: [falling(900, 'papaya', -0.2, catchLine(n) + 0.15, base.tick - 30)] };
  const ended: OrderState = { ...last, phase: 'over' as OrderState['phase'] };
  const total = endSeconds(n * STEP_HEIGHT, rm) + PICNIC_SECONDS;
  return [{ label: `${n} tall, last play frame`, state: last, reduced: rm }, ...Array.from({ length: Math.floor(total * 60) + 1 }, (_, i) => ({ label: `${n} tall, end t ${(i / 60).toFixed(3)}`, state: ended, end: i / 60, reduced: rm }))];
}

/** Draws the shots in order through one world, as frames, and returns each frame's GL calls. */
function drawShots(f: OrderFraming, shots: readonly Shot[]) {
  const world = new StandWorld(defaultLook), { gl, renderer } = stage(f), frames: { label: string; calls: ReturnType<typeof framesOf>[number] }[] = [];
  for (const shot of shots) {
    const s = shot.state, n = s.height, aim = endFit(f, s.tray.x, n * STEP_HEIGHT, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, 1, FINISH_TEXT_MAX, 0, 0);
    gl.calls.length = 0;
    world.update({ state: s, framing: f, reducedMotion: shot.reduced ?? false, dt: FRAME, atmosphere: shot.atmosphere, ...(shot.end !== undefined ? { end: endSceneAt(n * STEP_HEIGHT, shot.end, shot.reduced ?? false, undefined, aim.zoom, aim.shift, aim.lower).scene } : {}) });
    world.render(renderer);
    gl.endFrameEXP();
    frames.push({ label: shot.label, calls: framesOf(gl.calls)[0] });
  }
  world.dispose();
  return frames;
}

describe('B1 and B2: no frame asks the GL anything once the first is drawn', () => {
  it.each(VIEWS)('a round from its first frame to a climbed, tall tower, under every sky and weather: %s', v => {
    const frames = drawShots(framingOf(viewNamed(v), true), playShots());
    // The first frame asks every question before it clears.
    expect(blockingAfterClear(frames[0].calls), 'first frame').toEqual([]);
    expect(frames[0].calls.filter(c => c.name === 'linkProgram').length).toBeGreaterThan(0);
    for (const fr of frames.slice(1)) {
      expect(fr.calls.filter(c => BLOCKING.has(c.name)).map(c => c.name), fr.label).toEqual([]);
      expect(fr.calls.filter(c => c.name === 'linkProgram' || c.name === 'compileShader'), fr.label).toHaveLength(0);
    }
  }, SLOW);

  it.each(VIEWS)('the end view, at 18, 20 and 22 fruit with the tray at the right edge and a miss in the air, and at 600 and under Reduce Motion: %s', v => {
    const f = framingOf(viewNamed(v), true);
    for (const [n, rm] of [[18, false], [20, false], [22, false], [600, false], [20, true]] as const) {
      const frames = drawShots(f, [{ label: 'start', state: createOrder(orderLevels[0], 7, false) }, ...endShots(n, 0.12, rm)]);
      for (const fr of frames.slice(1)) {
        expect(fr.calls.filter(c => BLOCKING.has(c.name)).map(c => c.name), `${v}: ${fr.label}`).toEqual([]);
        expect(fr.calls.filter(c => c.name === 'linkProgram' || c.name === 'compileShader'), `${v}: ${fr.label}`).toHaveLength(0);
      }
    }
  }, SLOW);

  it('every end frame\'s start draws the tower, and the beach and Islander stay in the scene, at 18 to 22 fruit with the tray at the right', () => {
    for (const v of VIEWS) for (const n of [18, 20, 22]) {
      const f = framingOf(viewNamed(v), true), world = new StandWorld(defaultLook), { gl, renderer } = stage(f);
      for (const shot of [{ label: 'start', state: createOrder(orderLevels[0], 7, false) } as Shot, ...endShots(n, 0.12).slice(0, 31)]) {
        const s = shot.state, aim = endFit(f, s.tray.x, n * STEP_HEIGHT, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, 1, FINISH_TEXT_MAX, 0, 0);
        const drawnNow = new Set<string>();
        const watch = (name: string, o: { onAfterRender: unknown; traverse(fn: (c: { onAfterRender: unknown }) => void): void }) => o.traverse(c => { c.onAfterRender = () => drawnNow.add(name); });
        watch('sand', world.sand); watch('stand', world.stand); watch('tray', world.tray); watch('islander', world.islanderRoot);
        for (const kind of FRUIT_KINDS) watch('tower', world.fruit[kind].lit);
        gl.calls.length = 0;
        world.update({ state: s, framing: f, reducedMotion: false, dt: FRAME, ...(shot.end !== undefined ? { end: endSceneAt(n * STEP_HEIGHT, shot.end, false, undefined, aim.zoom, aim.shift, aim.lower).scene } : {}) });
        world.render(renderer);
        gl.endFrameEXP();
        if (shot.label === 'start') continue;
        const tag = `${v}, ${shot.label}`;
        // Drawn every frame: the tower's fruit and the beach. The tray and the Islander are drawn on every frame whose view
        // reaches the tray's line: the spec's end view starts at the tower's top and moves down to them (G1).
        const trayOnScreen = toScreen(world, f, world.tray.getWorldPosition(new Vector3())).y < f.height;
        // (The stand, standing further back, leaves the view's bottom edge first; it is in the scene throughout.)
        expect([...drawnNow].filter(d => d !== 'stand').sort(), tag).toEqual(trayOnScreen ? ['islander', 'sand', 'tower', 'tray'] : ['sand', 'tower']);
        expect(world.stand.visible, tag).toBe(true);
        expect(world.sand.visible && world.islanderRoot.visible && world.tray.visible, tag).toBe(true);
        expect(blockingAfterClear(framesOf(gl.calls)[0]), tag).toEqual([]);
      }
      world.dispose();
    }
  }, SLOW);
});

describe('B1: the painted beach under the GL view lies on the 3D beach\'s lines', () => {
  it.each(VIEWS)('the horizon and the foam within a point of where the 3D beach draws them: %s', v => {
    for (const free of [true, false]) {
      const f = framingOf(viewNamed(v), free), world = new StandWorld(defaultLook);
      world.update({ state: createOrder(orderLevels[0], 7, false), framing: f, reducedMotion: false, dt: FRAME });
      const g = world.sand.position.y, x = world.camera.position.x, lines = beachLines(f);
      expect(lines.horizon).toBeCloseTo(toScreen(world, f, new Vector3(x, g, SAND_FAR)).y, 0);
      expect(lines.foam).toBeCloseTo(toScreen(world, f, new Vector3(x, g, SEA_FROM)).y, 0);
      // The sand reaches the screen's bottom, and the sea lies on the screen.
      expect(lines.horizon).toBeGreaterThan(0);
      expect(lines.foam).toBeLessThan(f.line);
      world.dispose();
    }
  });
});
