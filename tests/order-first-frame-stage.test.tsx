/**
 * order p1.24, B1: the round's first GL picture, through the real board, beach, GL stage and three, into a context that
 * writes down every GL call (tests/helpers/gl-calls.ts). The screen's round cover (ArcadeScreen) stays up until the
 * stage's first frame is sent (kit3d/GLStage.tsx, FirstFrame). That frame must already draw the beach, sea, stand,
 * tray and Islander at their play places, ask the GL nothing after its clear, and no later frame may ask anything. Under
 * the GL view, until its first picture reaches the screen, the board shows the beach painted flat, not an empty sky.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Matrix4 } from 'three';
import { defaultLook } from '../src/islander/look';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { orderFraming } from '../src/arcade/games/tall-order/play/framing';
import { beachLines } from '../src/arcade/games/tall-order/three/view';
import type { StandWorld as World } from '../src/arcade/games/tall-order/three/StandWorld';
import { BLOCKING, blockingAfterClear, framesOf, recordingGL } from './helpers/gl-calls';

const rt = vi.hoisted(() => ({ create: null as null | ((gl: unknown) => void), world: null as null | World, released: [] as number[], sent: 0 }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'ios' }, PixelRatio: { getPixelSizeForLayoutSize: (n: number) => n * 2 } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('expo-gl', () => ({ GLView: (p: { onContextCreate: (gl: unknown) => void }) => { rt.create = p.onContextCreate; return null; } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/ui', () => ({ Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => defaultLook }));
// The beach the board builds, kept so the test can see what each frame draws.
vi.mock('../src/arcade/games/tall-order/three/StandWorld', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/three/StandWorld')>();
  return { ...actual, StandWorld: class extends actual.StandWorld { constructor(...a: ConstructorParameters<typeof actual.StandWorld>) { super(...a); rt.world = this; } } };
});

const W = 393, H = 852, insets = { top: 59, bottom: 34, left: 0, right: 0 };
let root: TestRenderer.ReactTestRenderer | undefined, raf: FrameRequestCallback[] = [], now = 1000;
beforeEach(() => {
  rt.create = null; rt.world = null; rt.released = []; rt.sent = 0; raf = []; now = 1000;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => raf.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

/** Runs `n` display frames: every loop and the stage's tick, as a device would. */
const frames = (n: number) => act(async () => { for (let i = 0; i < n; i++) { now += 1000 / 60; const run = raf.splice(0); for (const cb of run) cb(now); } });

async function mount(props: { level?: 'endless'; width?: number; height?: number; overlayTop?: number; insets?: typeof insets; atmosphere?: { timeOfDay: 'day' | 'sunset' | 'night'; weather: 'clear' | 'rain' | 'snow' | 'leaves' | 'fireflies' } } = {}) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const w0 = props.width ?? W, h0 = props.height ?? H;
  const { FirstFrame } = await import('../src/arcade/kit3d/firstFrame');
  // The screen's hold, as ArcadeScreen gives it: it notes the frames sent when the stage says its first picture is drawn.
  const hold = () => () => { rt.released.push(rt.sent); };
  await act(async () => { root = TestRenderer.create(<FirstFrame.Provider value={hold}><OrderBoard level={props.level ?? orderLevel('w1-1')!} seed={9} helper={false} active width={w0} height={h0} overlayTop={props.overlayTop} overlayInsets={props.insets ?? insets} atmosphere={props.atmosphere} onResult={() => {}} stage="beach"/></FirstFrame.Provider>); });
  const gl = recordingGL(w0 * 2, h0 * 2), end = gl.endFrameEXP.bind(gl);
  // Each frame sent: what the beach drew in it, read as it is sent.
  const drawnBy: { names: Set<string>; places: Record<string, number[]> }[] = [];
  let current = new Set<string>();
  const place = (o: { matrixWorld: Matrix4 }) => o.matrixWorld.elements.map(e => Math.round(e * 1e6) / 1e6);
  Object.assign(gl, { endFrameEXP: () => {
    end(); rt.sent++;
    const w = rt.world!;
    drawnBy.push({ names: current, places: { sand: place(w.sand), stand: place(w.stand), tray: place(w.tray), islander: place(w.islanderRoot) } });
    current = new Set();
  } });
  await act(async () => { rt.create!(gl); });
  const w = rt.world!;
  const watch = (name: string, o: { traverse(fn: (c: { onAfterRender: unknown }) => void): void }) => o.traverse(c => { c.onAfterRender = () => current.add(name); });
  watch('sand', w.sand); watch('stand', w.stand); watch('tray', w.tray); watch('islander', w.islanderRoot);
  return { gl, drawnBy };
}

describe('B1: the first GL picture holds the beach', () => {
  it('the frame that lets the round cover go draws the sand and sea, the stand, the tray and the Islander at their play places, and asks the GL nothing after its clear', async () => {
    const { gl, drawnBy } = await mount();
    await frames(12);
    const sent = framesOf(gl.calls);
    expect(rt.released, 'the cover lets go once, after the first frame is sent').toEqual([1]);
    expect([...drawnBy[0].names].sort()).toEqual(['islander', 'sand', 'stand', 'tray']);
    // At their play places: the first frame's places are those of every later frame while the round waits to begin.
    for (const later of drawnBy.slice(1)) expect(later.places).toEqual(drawnBy[0].places);
    expect(blockingAfterClear(sent[0])).toEqual([]);
    for (const [i, fr] of sent.slice(1).entries()) expect(fr.filter(c => BLOCKING.has(c.name)).map(c => c.name), `frame ${i + 2}`).toEqual([]);
  });

  it('under the GL view the board paints the beach on the 3D beach\'s lines, never an empty sky; and so does the board\'s place while its 3D code loads', async () => {
    await mount();
    const frame = orderFraming(W, H, insets, 1, false), lines = beachLines(frame);
    const byId = (id: string) => root!.root.findByProps({ testID: id });
    const stageView = byId('order-stage'), backdrop = byId('order-backdrop');
    // The painted beach is under the GL view: it comes before it among the board's own views.
    const kids = stageView.children as ReactTestInstance[], gl = root!.root.findByProps({ testID: 'order-gl' });
    expect(kids.indexOf(backdrop)).toBeLessThan(kids.findIndex(k => k === gl || k.findAll(n => n === gl).length > 0));
    expect(byId('order-backdrop-sea').props.style.top).toBeCloseTo(lines.horizon, 6);
    expect(byId('order-backdrop-sand').props.style.top).toBeCloseTo(lines.foam, 6);
    expect(byId('order-backdrop-sand').props.style.bottom).toBe(0);
    expect(backdrop.props.style.width).toBe(W);

    // The entry's Suspense fallback: the same beach, framed as the board frames it.
    const { OrderLoadingBeach } = await import('../src/arcade/games/tall-order/play/loadingBeach');
    let loading!: TestRenderer.ReactTestRenderer;
    await act(async () => { loading = TestRenderer.create(<OrderLoadingBeach level={orderLevel('w1-1')!} width={W} height={H} overlayInsets={insets}/>); });
    expect(loading.root.findByProps({ testID: 'order-backdrop-sea' }).props.style.top).toBeCloseTo(lines.horizon, 6);
    expect(loading.root.findByProps({ testID: 'order-backdrop-sand' }).props.style.top).toBeCloseTo(lines.foam, 6);
    await act(async () => { loading.unmount(); });
  });

  it('the entry puts the painted beach in the board\'s Suspense fallback', async () => {
    const { orderPlay } = await import('../src/arcade/games/tall-order/play/entry');
    const el = orderPlay.Board({ level: orderLevel('w1-1')!, seed: 1, helper: false, active: true, width: W, height: H, overlayInsets: insets, onResult() {} } as never) as React.ReactElement<{ fallback: React.ReactElement<{ children: React.ReactElement[] }> }>;
    const kinds = React.Children.toArray(el.props.fallback.props.children).map(c => ((c as React.ReactElement).type as { name?: string }).name);
    expect(kinds).toEqual(['OrderLoadingBeach', 'FirstFrameWait']);
  });
  it.each([['day', 'clear'], ['sunset', 'rain'], ['night', 'fireflies'], ['night', 'snow']] as const)('the painted beach takes the round\'s sky: %s, %s, on the board and while it loads', async (timeOfDay, weather) => {
    const { OrderBackdrop, BACKDROP_LOOKS } = await import('../src/arcade/games/tall-order/play/Backdrop');
    const { OrderLoadingBeach } = await import('../src/arcade/games/tall-order/play/loadingBeach');
    const { SKY_LOOKS } = await import('../src/arcade/games/tall-order/three/sky');
    const atmosphere = { timeOfDay, weather }, look = BACKDROP_LOOKS[timeOfDay];
    for (const el of [<OrderBackdrop key="b" frame={orderFraming(W, H, insets, 1, false)} atmosphere={atmosphere}/>, <OrderLoadingBeach key="l" level={orderLevel('w1-1')!} width={W} height={H} overlayInsets={insets} atmosphere={atmosphere}/>]) {
      let r!: TestRenderer.ReactTestRenderer;
      await act(async () => { r = TestRenderer.create(el); });
      const colour = (id: string) => r.root.findByProps({ testID: id }).props.style.backgroundColor;
      expect(colour('order-backdrop')).toBe(SKY_LOOKS[timeOfDay].beach);
      expect([colour('order-backdrop-sea'), colour('order-backdrop-sand'), colour('order-backdrop-foam')]).toEqual([look.sea, look.sand, look.foam]);
      await act(async () => { r.unmount(); });
    }
  });

  // Endless keeps two lines free for its card, which moves the beach only on a short screen: those cases are on an iPhone SE's.
  it.each([['endless', undefined, 320, 568], ['w1-1', 140, W, H], ['endless', 140, 320, 568]] as const)('while it loads, a %s round under a header %s points tall, on a %s by %s screen, paints the beach where that board will draw it', async (level, overlayTop, w, h) => {
    const { OrderLoadingBeach } = await import('../src/arcade/games/tall-order/play/loadingBeach');
    const ins = w === W ? insets : { top: 20, bottom: 0, left: 0, right: 0 }, endless = level === 'endless';
    const lines = beachLines(orderFraming(w, h, ins, 1, endless, overlayTop)), plain = beachLines(orderFraming(w, h, ins, 1, false));
    // Each case is worth its name only if that board's beach sits elsewhere than a plain level's.
    expect(Math.abs(lines.horizon - plain.horizon) + Math.abs(lines.foam - plain.foam)).toBeGreaterThan(1);
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => { r = TestRenderer.create(<OrderLoadingBeach level={endless ? 'endless' : orderLevel(level)!} width={w} height={h} overlayTop={overlayTop} overlayInsets={ins}/>); });
    expect(r.root.findByProps({ testID: 'order-backdrop-sea' }).props.style.top).toBeCloseTo(Math.max(0, lines.horizon), 6);
    expect(r.root.findByProps({ testID: 'order-backdrop-sand' }).props.style.top).toBeCloseTo(lines.foam, 6);
    await act(async () => { r.unmount(); });
  });
  // A header moves the beach on any screen, and then endless does not; endless alone moves it only on a short screen.
  it.each([
    ['endless, no header, at night in the snow', 'endless', undefined, 320, 568, { top: 20, bottom: 0, left: 0, right: 0 }, { timeOfDay: 'night', weather: 'snow' }],
    ['a level under a 140 pt header, at sunset in the rain', 'w1-1', 140, W, H, insets, { timeOfDay: 'sunset', weather: 'rain' }],
  ] as const)('the board and the entry hand the round\'s sky, kind and header to the painted beach: %s', async (_, level, top, w, h, ins, atmosphere) => {
    const { BACKDROP_LOOKS } = await import('../src/arcade/games/tall-order/play/Backdrop');
    const { SKY_LOOKS } = await import('../src/arcade/games/tall-order/three/sky');
    const endless = level === 'endless', lines = beachLines(orderFraming(w, h, ins, 1, endless, top)), plain = beachLines(orderFraming(w, h, ins, 1, false));
    // The case is worth its name only if a board that dropped the prop would paint the beach elsewhere.
    expect(Math.abs(plain.horizon - lines.horizon) + Math.abs(plain.foam - lines.foam)).toBeGreaterThan(1);
    await mount({ level: endless ? 'endless' : undefined, width: w, height: h, overlayTop: top, insets: ins, atmosphere });
    const byId = (id: string) => root!.root.findByProps({ testID: id }).props.style;
    expect(byId('order-backdrop').backgroundColor).toBe(SKY_LOOKS[atmosphere.timeOfDay].beach);
    expect([byId('order-backdrop-sea').backgroundColor, byId('order-backdrop-sand').backgroundColor, byId('order-backdrop-foam').backgroundColor]).toEqual([BACKDROP_LOOKS[atmosphere.timeOfDay].sea, BACKDROP_LOOKS[atmosphere.timeOfDay].sand, BACKDROP_LOOKS[atmosphere.timeOfDay].foam]);
    expect(byId('order-backdrop-sea').top).toBeCloseTo(Math.max(0, lines.horizon), 6);
    expect(byId('order-backdrop-sand').top).toBeCloseTo(lines.foam, 6);

    // The entry: its loading beach and its board get the same sky, round and header.
    const { orderPlay } = await import('../src/arcade/games/tall-order/play/entry');
    const el = orderPlay.Board({ level: endless ? 'endless' : orderLevel(level)!, seed: 1, helper: false, active: true, width: w, height: h, overlayTop: top, overlayInsets: ins, atmosphere, onResult() {} } as never) as React.ReactElement<{ fallback: React.ReactElement<{ children: React.ReactElement[] }>; children: React.ReactElement }>;
    const [loading] = React.Children.toArray(el.props.fallback.props.children) as React.ReactElement<Record<string, unknown>>[];
    const board = el.props.children as React.ReactElement<Record<string, unknown>>;
    for (const p of [loading.props, board.props]) {
      expect({ endless: p.level === 'endless', overlayTop: p.overlayTop, atmosphere: p.atmosphere, width: p.width, height: p.height, insets: p.overlayInsets }).toEqual({ endless, overlayTop: top, atmosphere, width: w, height: h, insets: ins });
    }
  });
});
