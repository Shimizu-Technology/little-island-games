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
import { TRAY_DESIGNS, type TrayDesignId } from '../src/arcade/games/tall-order/three/trayLook';
import { framingOf, roundAt, toScreen, towerOf, viewNamed, type OrderView } from './helpers/order-3d';
import { BLOCKING, blockingAfterClear, framesOf, recordingGL } from './helpers/gl-calls';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST ? 1_800_000 : 600_000;
const FRAME = 1 / 60;
/** The upright views the family plays on, and the sideways ones (review SF-1): the iPad, a 1280 pt web window, a phone. */
const IPHONE_SIDEWAYS: OrderView = { label: 'iPhone 15 sideways', w: 852, h: 393, top: 0, bottom: 21, left: 59, right: 59 };
const viewOf = (v: string) => (v === IPHONE_SIDEWAYS.label ? IPHONE_SIDEWAYS : viewNamed(v));
const VIEWS = ['iPhone 14 upright', 'iPhone 15 upright', 'iPad mini upright', 'iPad mini sideways', 'web 1280', IPHONE_SIDEWAYS.label] as const;

/** A renderer drawing into a context that writes down every GL call. */
function stage(f: OrderFraming) {
  const gl = recordingGL(Math.round(f.width * 2), Math.round(f.height * 2)), listeners: Record<string, ((e: object) => void)[]> = {};
  const canvas = { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, style: {}, clientWidth: gl.drawingBufferWidth, clientHeight: gl.drawingBufferHeight,
    addEventListener: (type: string, fn: (e: object) => void) => { (listeners[type] ??= []).push(fn); }, removeEventListener() {}, getContext: () => gl } as unknown as HTMLCanvasElement;
  /** The canvas's own events: a lost and restored context, as the browser sends them. */
  const fire = (type: string) => { for (const fn of listeners[type] ?? []) fn({ type, preventDefault() {} }); };
  const renderer = new WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
  gl.calls.length = 0;
  return { gl, renderer, fire };
}
const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });

type Shot = { label: string; state: OrderState; end?: number; atmosphere?: Atmosphere; reduced?: boolean; framing?: OrderFraming };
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
function drawShots(f0: OrderFraming, shots: readonly Shot[], design: TrayDesignId = 'island', at?: ReturnType<typeof stage>) {
  const world = new StandWorld(defaultLook, design), { gl, renderer } = at ?? stage(f0), frames: { label: string; calls: ReturnType<typeof framesOf>[number] }[] = [];
  for (const shot of shots) {
    // A shot with its own framing turns the screen there, as a device does: the drawing buffer and the beach follow.
    const f = shot.framing ?? f0;
    if (shot.framing) renderer.setSize(Math.round(f.width * 2), Math.round(f.height * 2), false);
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

/** Every frame after the first asks the GL nothing and links nothing; the first asks only before its clear. */
function quietAfterFirst(frames: ReturnType<typeof drawShots>, tag: string) {
  expect(blockingAfterClear(frames[0].calls), `${tag}: first frame`).toEqual([]);
  for (const fr of frames.slice(1)) {
    expect(fr.calls.filter(c => BLOCKING.has(c.name)).map(c => c.name), `${tag}: ${fr.label}`).toEqual([]);
    expect(fr.calls.filter(c => c.name === 'linkProgram' || c.name === 'compileShader'), `${tag}: ${fr.label}`).toHaveLength(0);
  }
}

describe('B1 and B2: no frame asks the GL anything once the first is drawn', () => {
  it.each(VIEWS)('a round from its first frame to a climbed, tall tower, under every sky and weather: %s', v => {
    const frames = drawShots(framingOf(viewOf(v), true), playShots());
    // The first frame asks every question before it clears.
    expect(blockingAfterClear(frames[0].calls), 'first frame').toEqual([]);
    expect(frames[0].calls.filter(c => c.name === 'linkProgram').length).toBeGreaterThan(0);
    for (const fr of frames.slice(1)) {
      expect(fr.calls.filter(c => BLOCKING.has(c.name)).map(c => c.name), fr.label).toEqual([]);
      expect(fr.calls.filter(c => c.name === 'linkProgram' || c.name === 'compileShader'), fr.label).toHaveLength(0);
    }
  }, SLOW);

  it.each(VIEWS)('the end view, at 18, 20 and 22 fruit with the tray at the right edge and a miss in the air, and at 600 and under Reduce Motion: %s', v => {
    const f = framingOf(viewOf(v), true);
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
      const f = framingOf(viewOf(v), true), world = new StandWorld(defaultLook), { gl, renderer } = stage(f);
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

describe('the warm-up across starts, trays, turns, a restored context and rounds (review SF-1, SF-2)', () => {
  const f = framingOf(viewNamed('iPhone 15 upright'), true);

  it('a round that starts in the rain and clears, and one that starts clear and rains', () => {
    for (const [first, then] of [['rain', 'clear'], ['clear', 'rain'], ['snow', 'fireflies']] as const) {
      const start = createOrder(orderLevels[0], 7, false), fruitAt = { ...start, tick: 400, fruit: [falling(1, 'mango', 0.05, 0.9, 380)] };
      const sky = (weather: Atmosphere['weather']): Atmosphere => ({ timeOfDay: 'day', weather });
      const frames = drawShots(f, [{ label: `start, ${first}`, state: start, atmosphere: sky(first) }, { label: first, state: fruitAt, atmosphere: sky(first) },
        { label: then, state: fruitAt, atmosphere: sky(then) }, { label: `${first} again`, state: fruitAt, atmosphere: sky(first) }, ...endShots(20, 0.12).slice(0, 40).map(x => ({ ...x, atmosphere: sky(then) }))]);
      quietAfterFirst(frames, `${first} then ${then}`);
    }
  }, SLOW);

  it.each(Object.keys(TRAY_DESIGNS) as TrayDesignId[])('every tray design: the %s tray, through play, Helper and the end', design => {
    const frames = drawShots(f, [...playShots(), ...endShots(20, 0.12).slice(0, 60)], design);
    quietAfterFirst(frames, design);
  }, SLOW);

  it.each([['iPad mini upright', 'iPad mini sideways'], ['iPad mini sideways', 'iPad mini upright'], ['web 390', 'web 1280']] as const)('a turn mid-round, %s to %s, then the end: no frame after the first asks anything', (from, to) => {
    const a = framingOf(viewNamed(from), true), b = framingOf(viewNamed(to), true), shots = playShots();
    const frames = drawShots(a, [...shots.slice(0, 3), ...shots.slice(3).map(x => ({ ...x, framing: b })), ...endShots(20, 0.12).slice(0, 40).map(x => ({ ...x, framing: b }))]);
    quietAfterFirst(frames, `${from} to ${to}`);
  }, SLOW);

  it('a GL context lost and restored on the same renderer: the restored frame asks nothing after its clear, and no frame after it asks anything', () => {
    const at = stage(f), world = new StandWorld(defaultLook), start = createOrder(orderLevels[0], 7, false);
    const draw = (s: OrderState) => { at.gl.calls.length = 0; world.update({ state: s, framing: f, reducedMotion: false, dt: FRAME }); world.render(at.renderer); at.gl.endFrameEXP(); return framesOf(at.gl.calls)[0]; };
    draw(start); draw(start);
    at.fire('webglcontextlost'); at.fire('webglcontextrestored');
    const restored = draw(start);
    // The restored context starts with no shaders: they are made again, all before the clear.
    expect(restored.filter(c => c.name === 'linkProgram').length).toBeGreaterThan(0);
    expect(blockingAfterClear(restored)).toEqual([]);
    const later = [draw({ ...start, tick: 400, fruit: [falling(1, 'mango', 0.05, 0.9, 380)] }), draw(roundAt(0.05, towerOf(KEPT_PIECES + 9)))];
    const n = 20, base = roundAt(0.12, towerOf(n)), ended: OrderState = { ...base, phase: 'over' as OrderState['phase'] };
    for (const t of [0, FRAME, 0.5]) { at.gl.calls.length = 0; world.update({ state: ended, framing: f, reducedMotion: false, dt: FRAME, end: endSceneAt(n * STEP_HEIGHT, t).scene }); world.render(at.renderer); at.gl.endFrameEXP(); later.push(framesOf(at.gl.calls)[0]); }
    for (const [i, fr] of later.entries()) expect(fr.filter(c => BLOCKING.has(c.name)).map(c => c.name), `frame ${i + 4}`).toEqual([]);
    world.dispose();
  }, SLOW);

  it('the weather shows only when it falls: rain to clear hides it and draws nothing for it, through a restored context, and rain or snow after the restore shows and draws it, asking nothing', () => {
    const at = stage(f), world = new StandWorld(defaultLook), start = createOrder(orderLevels[0], 7, false);
    const fruitAt = { ...start, tick: 400, fruit: [falling(1, 'mango', 0.05, 0.9, 380)] };
    let drawn = 0;
    world.weather.onAfterRender = () => { drawn++; };
    const draw = (s: OrderState, weather: Atmosphere['weather']) => {
      at.gl.calls.length = 0; drawn = 0;
      world.update({ state: s, framing: f, reducedMotion: false, dt: FRAME, atmosphere: { timeOfDay: 'day', weather } });
      world.render(at.renderer); at.gl.endFrameEXP();
      return { frame: framesOf(at.gl.calls)[0], drawn, visible: world.weather.visible };
    };
    const asks = (fr: ReturnType<typeof framesOf>[number]) => fr.filter(c => BLOCKING.has(c.name)).map(c => c.name);
    const first = draw(start, 'rain');
    expect([first.visible, first.drawn], 'rain, first frame').toEqual([true, 1]);
    const rain = draw(fruitAt, 'rain');
    expect([rain.visible, rain.drawn, asks(rain.frame)], 'rain').toEqual([true, 1, []]);
    const clear = draw(fruitAt, 'clear');
    expect([clear.visible, clear.drawn, asks(clear.frame)], 'rain to clear').toEqual([false, 0, []]);
    at.fire('webglcontextlost'); at.fire('webglcontextrestored');
    const restored = draw(fruitAt, 'clear');
    expect([restored.visible, restored.drawn, blockingAfterClear(restored.frame)], 'clear, restored').toEqual([false, 0, []]);
    for (const weather of ['rain', 'snow', 'clear', 'fireflies'] as const) {
      const after = draw(fruitAt, weather);
      expect([after.visible, after.drawn, asks(after.frame)], `${weather} after the restore`).toEqual([weather !== 'clear', weather !== 'clear' ? 1 : 0, []]);
    }
    world.dispose();
  }, SLOW);

  it('every shader goes with its beach: none left on the renderer after each of four rounds, warm-up and end view included', () => {
    const at = stage(f);
    for (let round = 0; round < 4; round++) {
      drawShots(f, [...playShots().slice(0, 6), ...endShots(20, 0.12).slice(0, 20)], (Object.keys(TRAY_DESIGNS) as TrayDesignId[])[round % 4], at);
      expect(at.renderer.info.programs?.length, `after round ${round + 1}`).toBe(0);
    }
  }, SLOW);
});

describe('B1: the painted beach under the GL view lies on the 3D beach\'s lines', () => {
  it.each(VIEWS)('the horizon and the foam within a point of where the 3D beach draws them: %s', v => {
    for (const free of [true, false]) {
      const f = framingOf(viewOf(v), free), world = new StandWorld(defaultLook);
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

  it('after a turn mid-round the lines follow the new screen', () => {
    for (const [from, to] of [['iPad mini upright', 'iPad mini sideways'], ['iPad mini sideways', 'iPad mini upright'], ['web 390', 'web 1280']] as const) {
      const a = framingOf(viewNamed(from), true), b = framingOf(viewNamed(to), true), world = new StandWorld(defaultLook), start = createOrder(orderLevels[0], 7, false);
      world.update({ state: start, framing: a, reducedMotion: false, dt: FRAME });
      world.update({ state: start, framing: b, reducedMotion: false, dt: FRAME });
      const g = world.sand.position.y, x = world.camera.position.x, lines = beachLines(b), tag = `${from} to ${to}`;
      expect(lines.horizon, tag).toBeCloseTo(toScreen(world, b, new Vector3(x, g, SAND_FAR)).y, 0);
      expect(lines.foam, tag).toBeCloseTo(toScreen(world, b, new Vector3(x, g, SEA_FROM)).y, 0);
      world.dispose();
    }
  });
});
