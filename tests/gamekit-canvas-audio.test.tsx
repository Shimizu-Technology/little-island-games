import React, { Profiler, useEffect, useRef } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import type { Settings } from '../src/state/validation';
import { createCanvasDraw2D } from '../src/gamekit/canvas2d';
import { clamp, lerp, rgba, type Draw2D } from '../src/gamekit/draw2d';
import { burst, createParticlePool, drawParticles, stepParticles } from '../src/gamekit/particles';
import { flappyPitch, stepHitstop, stepJump, stepShake, stepSpring, triggerHitstop, triggerShake } from '../src/gamekit/motion';
import { GameCanvas as NativeCanvas } from '../src/gamekit/GameCanvas.native';
import { GameCanvas as WebCanvas, resolveSpriteURI } from '../src/gamekit/GameCanvas.web';
import { createSkiaDraw2D } from '../src/gamekit/skiaDraw2D.native';
import { useArcadeAudio, comboIndex } from '../src/arcade/audio';
import { createVoicePool } from '../src/arcade/voicePool';
import { arcadeFeel, feel } from '../src/components/feel';
import { runAudioCues, runSounds } from '../src/arcade/games/lagoon-run/feedback';
import { createRun, runTransition, runLevels } from '../src/arcade/games/lagoon-run/engine';

// This file alone owns its WAV loader; no existing protected test helper is changed.
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const mock = vi.hoisted(() => ({
  players: [] as { source: unknown; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; seekTo: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; listeners: Set<(s: Record<string, unknown>) => void>; isLoaded: boolean; playing: boolean; paused: boolean; currentStatus: { didJustFinish: boolean } }[],
  impact: vi.fn(() => Promise.resolve()), notification: vi.fn(() => Promise.resolve()), selection: vi.fn(() => Promise.resolve()),
  speech: { play: vi.fn(), stop: vi.fn() }, loop: { play: vi.fn(), pause: vi.fn(), loop: false, volume: 0 },
  os: 'ios', reduced: false, sprite: null as null | { width(): number; height(): number },
  derived: undefined as undefined | (() => unknown), frame: undefined as undefined | ((s: { timestamp: number }) => void), frameActive: vi.fn(),
  canvas: { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), clipRect: vi.fn(), drawRect: vi.fn(), drawRRect: vi.fn(), drawCircle: vi.fn(), drawOval: vi.fn(), drawPath: vi.fn(), drawLine: vi.fn(), drawImageRect: vi.fn(), drawText: vi.fn() },
}));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = { source, isLoaded: true, playing: false, paused: true, currentStatus: { didJustFinish: false }, play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(), listeners: new Set<(s: Record<string, unknown>) => void>(),
      addListener(_event: string, fn: (s: Record<string, unknown>) => void) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
    };
    player.play.mockImplementation(() => { player.playing = true; player.paused = false; player.currentStatus.didJustFinish = false; });
    player.pause.mockImplementation(() => { player.playing = false; player.paused = true; });
    mock.players.push(player); return player;
  },
  useAudioPlayer: () => mock.loop,
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => mock.speech }));
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return mock.os; } }, StyleSheet: { flatten: (s: unknown) => s } }));
vi.mock('expo-asset', () => ({ Asset: { fromModule: (source: number) => ({ uri: `asset:${source}` }) } }));
vi.mock('expo-haptics', () => ({ impactAsync: mock.impact, notificationAsync: mock.notification, selectionAsync: mock.selection,
  ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));
vi.mock('react-native-reanimated', () => ({
  useReducedMotion: () => mock.reduced,
  useSharedValue: (initial: unknown) => {
    const shared = useRef({ value: initial, modify(fn: (v: unknown) => unknown) { this.value = fn(this.value); } });
    return shared.current;
  },
  useDerivedValue: (fn: () => unknown) => { mock.derived = fn; return { value: fn() }; },
  useFrameCallback: (fn: typeof mock.frame) => { mock.frame = fn; return React.useMemo(() => ({ setActive: mock.frameActive }), []); },
}));
vi.mock('@shopify/react-native-skia', () => ({
  Canvas: 'Canvas', Picture: 'Picture', useImage: () => mock.sprite,
  ClipOp: { Intersect: 1 }, PaintStyle: { Stroke: 1, Fill: 0 }, TileMode: { Clamp: 0 },
  Skia: {
    Paint: () => ({ setAntiAlias() {}, setShader() {}, setColor() {}, setAlphaf() {}, setStyle() {}, setStrokeWidth() {}, dispose: vi.fn() }),
    PathBuilder: { Make: () => ({ moveTo() {}, lineTo() {}, close() {}, detach: () => ({ dispose: vi.fn() }), dispose: vi.fn() }) },
    FontMgr: { System: vi.fn(() => ({ matchFamilyStyle: () => ({ family: 'System', dispose: vi.fn() }) })) },
    Font: (face: unknown) => { if (!face) throw new Error('Native Font needs a real typeface'); return { setSize() {}, measureText: () => ({ width: 24 }), dispose: vi.fn() }; },
    Color: () => [0, 0, 0, 1], XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
    RRectXY: (rect: unknown, rx: number, ry: number) => ({ rect, rx, ry }),
    Shader: { MakeLinearGradient: vi.fn(() => ({ dispose: vi.fn() })) },
    PictureRecorder: () => ({ beginRecording: () => mock.canvas, finishRecordingAsPicture: () => ({ picture: true }), dispose: vi.fn() }),
  },
}));

let tree: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); delete (globalThis as typeof globalThis & { __littleIslandDraw2DFont?: unknown }).__littleIslandDraw2DFont; mock.sprite = null; mock.players.length = 0; mock.os = 'ios'; mock.reduced = false; vi.clearAllMocks(); });
afterEach(async () => { if (tree) await act(async () => { tree!.unmount(); }); tree = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); });
const settings: Settings = { sound: true, help: true };
const finish = (p: typeof mock.players[number]) => { for (const fn of p.listeners) fn({ didJustFinish: true, isLoaded: true }); };
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

function scene(ctx: Draw2D) {
  'worklet';
  ctx.save(); ctx.translate(10, 20); ctx.rotate(Math.PI / 2); ctx.scale(2, 3); ctx.alpha(.5);
  ctx.clipRect(0, 0, 40, 50); ctx.fillRect(1, 2, 3, 4, '#123456');
  ctx.fillRRect(0, 1, 20, 10, 99, 'red'); ctx.strokeRRect(0, 1, 20, 10, 3, 'blue', 2);
  ctx.fillLinearRect(0, 0, 10, 20, 0, 0, 0, 20, ['red', 'blue']);
  ctx.fillCircle(2, 3, 4, 'red'); ctx.strokeCircle(2, 3, 4, 'blue', 2); ctx.fillOval(0, 1, 4, 8, 'red');
  ctx.fillPolygon([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 2, y: 4 }], 'red');
  ctx.strokeLine(0, 1, 2, 3, 'blue', 2); ctx.drawImage('bat', 1, 2, 3, 4, .5); ctx.drawImage('missing', 0, 0, 1, 1);
  ctx.fillPill(1, 2, 20, 6, 'red'); ctx.fillText('20', 30, 40, 12, 'blue', 'center'); ctx.restore();
}
function webContext() {
  return { fillStyle: '', textAlign: '', globalAlpha: 1, save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), roundRect: vi.fn(), rect: vi.fn(), clip: vi.fn(), fillRect: vi.fn(), fill: vi.fn(), stroke: vi.fn(), arc: vi.fn(), ellipse: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), drawImage: vi.fn(), fillText: vi.fn(), setTransform: vi.fn(), clearRect: vi.fn(), createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })) };
}

describe('shared GPU canvas contract', () => {
  it('compiles production worklets and rejects any untagged callable capture', () => {
    const output = execFileSync(process.execPath, ['scripts/check-gamekit-worklets.cjs'], { env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8' });
    expect(output).toContain('complete callable closures passed');
  });
  it('executes every Draw2D primitive on the HTML and Skia adapters with matching logical geometry', () => {
    const web = webContext(), image = { width: () => 20, height: () => 30 };
    scene(createCanvasDraw2D(web as unknown as CanvasRenderingContext2D, { bat: image as unknown as CanvasImageSource }));
    const native = createSkiaDraw2D(mock.canvas as never, { bat: image as never });
    try { scene(native); } finally { native.dispose(); }
    expect(web.rotate).toHaveBeenCalledWith(Math.PI / 2); expect(mock.canvas.rotate).toHaveBeenCalledWith(90, 0, 0);
    expect(web.roundRect).toHaveBeenCalledWith(0, 1, 20, 10, 5);
    expect(mock.canvas.drawRRect.mock.calls[0][0]).toEqual({ rect: { x: 0, y: 1, width: 20, height: 10 }, rx: 5, ry: 5 });
    expect(web.drawImage).toHaveBeenCalledTimes(1); expect(mock.canvas.drawImageRect).toHaveBeenCalledTimes(1);
    expect(mock.canvas.drawImageRect.mock.calls[0].slice(1, 3)).toEqual([{ x: 0, y: 0, width: 20, height: 30 }, { x: 1, y: 2, width: 3, height: 4 }]);
    expect(mock.canvas.drawText).toHaveBeenCalledWith('20', 18, 40, expect.anything(), expect.anything());
    expect(web.createLinearGradient).toHaveBeenCalledWith(0, 0, 0, 20);
    expect(web.fillRect).toHaveBeenCalledWith(1, 2, 3, 4);
    expect(web.ellipse).toHaveBeenCalledWith(2, 5, 2, 4, 0, 0, Math.PI * 2);
    expect(web.lineTo).toHaveBeenCalledWith(2, 4); expect(mock.canvas.drawPath).toHaveBeenCalledOnce();
    expect(mock.canvas.drawLine).toHaveBeenCalledWith(0, 1, 2, 3, expect.anything());
    expect(web.fillText).toHaveBeenCalledWith('20', 30, 40); expect(web.textAlign).toBe('center');
  });
  it('clamps alpha, treats missing images/degenerate polygons and gradients consistently', () => {
    const ctx = webContext(), draw = createCanvasDraw2D(ctx as unknown as CanvasRenderingContext2D);
    draw.alpha(2); draw.alpha(.3); expect(ctx.globalAlpha).toBe(.3);
    draw.fillPolygon([], 'red'); draw.drawImage('none', 0, 0, 1, 1); expect(ctx.drawImage).not.toHaveBeenCalled(); expect(ctx.fill).not.toHaveBeenCalled();
    draw.fillLinearRect(0, 0, 1, 1, 0, 0, 0, 0, ['red']); expect(ctx.fillStyle).toBe('red'); expect(ctx.createLinearGradient).not.toHaveBeenCalled();
    expect(clamp(20, 0, 10)).toBe(10); expect(lerp(10, 20, .5)).toBe(15); expect(rgba(300, -1, 2.2, 2)).toBe('rgba(255,0,2,1)');
  });
  it('guards negative oval/rounded geometry on both backends', () => {
    const web = webContext(), ctx = createCanvasDraw2D(web as unknown as CanvasRenderingContext2D);
    ctx.fillRRect(2, 3, -10, -20, 8, 'red'); ctx.fillOval(2, 3, -10, -20, 'red');
    expect(web.roundRect).toHaveBeenCalledWith(2, 3, 0, 0, 0);
    expect(web.ellipse).toHaveBeenCalledWith(2, 3, 0, 0, 0, 0, Math.PI * 2);
    const native = createSkiaDraw2D(mock.canvas as never, {});
    try { native.fillRRect(2, 3, -10, -20, 8, 'red'); native.fillOval(2, 3, -10, -20, 'red'); }
    finally { native.dispose(); }
    expect(mock.canvas.drawRRect).toHaveBeenCalledWith({ rect: { x: 2, y: 3, width: 0, height: 0 }, rx: 0, ry: 0 }, expect.anything());
    expect(mock.canvas.drawOval).toHaveBeenCalledWith({ x: 2, y: 3, width: 0, height: 0 }, expect.anything());
  });
  it('caches Web images by URI across pause, resize, inline maps, and alias keys', async () => {
    const ctx = webContext(), canvas = { width: 0, height: 0, getContext: () => ctx };
    const loads: { src: string; onload?: () => void }[] = [];
    vi.stubGlobal('Image', class { src = ''; onload?: () => void; constructor() { loads.push(this); } });
    vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 42));
    const draw = (c: Draw2D) => c.drawImage('bat', 0, 0, 48, 32);
    await act(async () => { tree = create(<WebCanvas width={100} height={100} draw={draw} sprites={{ bat: 7 }} active={false}/>, { createNodeMock: () => canvas }); });
    loads[0].onload!();
    await act(async () => { tree!.update(<WebCanvas width={200} height={120} draw={draw} sprites={{ bat: { uri: 'asset:7' }, alias: 'asset:7' }} active/>); });
    await act(async () => { tree!.update(<WebCanvas width={200} height={120} draw={draw} sprites={{ bat: 'asset:7' }} active={false}/>); });
    expect(loads).toHaveLength(1);
    expect(ctx.drawImage).toHaveBeenLastCalledWith(loads[0], 0, 0, 48, 32);
    await act(async () => { tree!.update(<WebCanvas width={200} height={120} draw={draw} sprites={{ bat: { uri: 'asset:new' } }} active={false}/>); });
    expect(loads).toHaveLength(2); const before = ctx.drawImage.mock.calls.length;
    loads[0].onload!(); expect(ctx.drawImage).toHaveBeenCalledTimes(before);
    loads[1].onload!(); expect(ctx.drawImage).toHaveBeenLastCalledWith(loads[1], 0, 0, 48, 32);
    expect(resolveSpriteURI(8)).toBe('asset:8'); expect(resolveSpriteURI({ uri: 'plain:uri' })).toBe('plain:uri');
  });
  it('uses a binary-free Node fallback and records 120 native frames with no React commits', async () => {
    const commits = vi.fn(), draw = vi.fn(scene);
    await act(async () => { tree = create(<Profiler id="canvas" onRender={commits}><NativeCanvas width={390} height={844} draw={draw} testID="gpu" /></Profiler>); });
    const initial = commits.mock.calls.length;
    for (let i = 0; i < 120; i++) { mock.frame!({ timestamp: i * 1000 / 120 }); mock.derived!(); }
    expect(commits).toHaveBeenCalledTimes(initial); expect(draw).toHaveBeenCalledTimes(121);
    expect(mock.frameActive).toHaveBeenCalledWith(true);
    const { GameCanvas } = await import('../src/gamekit/GameCanvas');
    await act(async () => { tree!.update(<GameCanvas width={10} height={20} draw={scene} testID="fallback" />); });
    expect(tree!.root.findAll(n => String(n.type) === 'View' && n.props.testID === 'fallback')[0].props.style[0]).toEqual({ width: 10, height: 20 });
    expect(mock.frameActive).toHaveBeenLastCalledWith(false);
  });
  it('preloads native and web sprite maps and ignores image completion after web unmount', async () => {
    mock.sprite = { width: () => 48, height: () => 32 };
    const draw = (ctx: Draw2D) => ctx.drawImage('bat', 10, 20, 48, 32);
    await act(async () => { tree = create(<NativeCanvas width={100} height={100} draw={draw} sprites={{ bat: 7 }}/>); });
    mock.derived!(); expect(mock.canvas.drawImageRect).toHaveBeenCalledWith(mock.sprite, expect.anything(), { x: 10, y: 20, width: 48, height: 32 }, expect.anything());
    await act(async () => { tree!.unmount(); }); tree = undefined;
    const ctx = webContext(), canvas = { width: 0, height: 0, getContext: () => ctx };
    const loads: { src: string; onload?: () => void }[] = [];
    vi.stubGlobal('Image', class { src = ''; onload?: () => void; constructor() { loads.push(this); } });
    vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('cancelAnimationFrame', vi.fn());
    await act(async () => { tree = create(<WebCanvas width={100} height={100} draw={draw} sprites={{ bat: 7 }} active={false}/>, { createNodeMock: () => canvas }); });
    expect(loads[0].src).toBe('asset:7'); expect(ctx.drawImage).not.toHaveBeenCalled();
    loads[0].onload!(); expect(ctx.drawImage).toHaveBeenCalledOnce();
    await act(async () => { tree!.unmount(); }); tree = undefined;
    loads[0].onload!(); expect(ctx.drawImage).toHaveBeenCalledOnce();
  });
  it('scales backing pixels by DPR, paints shared state via RAF, and cancels its owned frame', async () => {
    const ctx = webContext(), canvas = { width: 0, height: 0, getContext: () => ctx };
    let frame: FrameRequestCallback | undefined;
    const cancel = vi.fn(), draw = vi.fn(scene);
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    vi.stubGlobal('requestAnimationFrame', vi.fn(fn => { frame = fn; return 42; })); vi.stubGlobal('cancelAnimationFrame', cancel);
    await act(async () => { tree = create(<WebCanvas width={390} height={844} draw={draw}/>, { createNodeMock: () => canvas }); });
    expect([canvas.width, canvas.height]).toEqual([780, 1688]); expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    frame!(16); expect(draw).toHaveBeenCalledTimes(2);
    await act(async () => { tree!.unmount(); }); tree = undefined; expect(cancel).toHaveBeenCalledWith(42);
  });
});

describe('allocation-free particle and game-feel helpers', () => {
  it('reuses all 80 particle objects through overflow, every emitter, expiry and 120Hz updates', () => {
    const pool = createParticlePool(), buffer = pool.particles, slots = [...buffer];
    const ctx = createCanvasDraw2D(webContext() as unknown as CanvasRenderingContext2D);
    for (const kind of ['feather', 'juice', 'dust', 'splash', 'sparkle', 'debris'] as const) {
      burst(pool, kind, 20, 30, 96, 'gold');
      expect(pool.particles.filter(p => p.life > 0)).toHaveLength(80);
      for (let i = 0; i < 120; i++) { stepParticles(pool, 1 / 120); drawParticles(ctx, pool); }
      expect(pool.particles.every(p => p.life === 0)).toBe(true);
    }
    expect(pool.particles).toBe(buffer); slots.forEach((p, i) => expect(pool.particles[i]).toBe(p));
    const a = createParticlePool(64, 14), b = createParticlePool(64, 14);
    burst(a, 'splash', 0, 0); burst(b, 'splash', 0, 0); expect(a).toEqual(b); expect(a.particles.slice(0, 12).every(p => p.vy < 0)).toBe(true);
    expect(createParticlePool(1).particles).toHaveLength(64); expect(createParticlePool(999).particles).toHaveLength(96);
  });
  it('snaps, holds, then accelerates into a bounded nosedive', () => {
    expect(flappyPitch(0)).toBe(-.42); expect(flappyPitch(.1)).toBe(-.42);
    expect(flappyPitch(.3)).toBeGreaterThan(flappyPitch(.2));
    expect(flappyPitch(.5) - flappyPitch(.4)).toBeGreaterThan(flappyPitch(.3) - flappyPitch(.2));
    expect(flappyPitch(10)).toBeCloseTo(1.38);
  });
  it('uses faster falling gravity, stable 60/120Hz jumps, and damped springs', () => {
    const up = { y: -20, velocity: -10 }, down = { y: -20, velocity: 10 };
    stepJump(up, .01); stepJump(down, .01); expect(down.velocity - 10).toBeGreaterThan(up.velocity + 10);
    const at60 = { y: 0, velocity: -300 }, at120 = { ...at60 };
    for (let i = 0; i < 24; i++) stepJump(at60, 1 / 60);
    for (let i = 0; i < 48; i++) stepJump(at120, 1 / 120);
    expect(at60.y).toBeCloseTo(at120.y, 5);
    for (let i = 0; i < 120; i++) stepJump(at60, 1 / 120); expect(at60).toEqual({ y: 0, velocity: 0 });
    const spring = { value: 0, velocity: 0 };
    for (let i = 0; i < 240; i++) stepSpring(spring, 1, 1 / 120);
    expect(spring.value).toBeCloseTo(1, 5); expect(Math.abs(spring.velocity)).toBeLessThan(.001);
  });
  it('freezes exactly the requested interval and settles shake with reduced-motion support', () => {
    const timer = { remaining: 0 }; triggerHitstop(timer); expect(stepHitstop(timer, .03)).toBe(0); expect(stepHitstop(timer, .04)).toBeCloseTo(.02);
    const shake = { remaining: 0, duration: 1, strength: 0, x: 0, y: 0 }; triggerShake(shake); stepShake(shake, .01); expect(shake.x).not.toBe(0);
    stepShake(shake, .01, true); expect([shake.x, shake.y]).toEqual([0, 0]);
    stepShake(shake, 1); expect([shake.x, shake.y, shake.remaining]).toEqual([0, 0, 0]);
  });
});

let audio: ReturnType<typeof useArcadeAudio>;
function AudioHarness({ game = 'lagoon-run', preferences = settings, active = true, sheet = false, level }: { game?: Parameters<typeof useArcadeAudio>[0]; preferences?: Settings; active?: boolean; sheet?: boolean; level?: Parameters<typeof useArcadeAudio>[6] }) {
  const value = useArcadeAudio(game, preferences, true, active, sheet, false, level);
  useEffect(() => { audio = value; });
  return null;
}
const played = () => mock.players.filter(p => p.play.mock.calls.length);
describe('polyphonic arcade audio', () => {
  it('pins Reef at 11 players on the map and in 2D, and 28 in 3D', async () => {
    const { reefLevel } = await import('../src/arcade/games/reef-builder/engine');
    for (const [level, players] of [[null, 11], [reefLevel('w2-1'), 11], [reefLevel('learn-1'), 11], [reefLevel('w1-1'), 28], ['endless', 28]] as const) {
      await act(async () => { tree = create(<AudioHarness game="reef-builder" level={level}/>); });
      expect(mock.players.length + 1, typeof level === 'object' ? level?.id ?? 'map' : level).toBe(players);
      await act(async () => tree!.unmount());
      tree = undefined;
      mock.players.length = 0;
    }
  });
  it('pins Reef at 11 players in World 1 and Free Play with the switch empty', async () => {
    const { reefLevel } = await import('../src/arcade/games/reef-builder/engine');
    const { REEF_3D } = await import('../src/arcade/games/reef-builder/play/choose');
    const worlds = REEF_3D as Set<string>;
    const saved = [...worlds];
    worlds.clear();
    try {
      for (const level of [reefLevel('w1-1'), 'endless'] as const) {
        await act(async () => { tree = create(<AudioHarness game="reef-builder" level={level}/>); });
        expect(mock.players.length + 1).toBe(11);
        await act(async () => tree!.unmount());
        tree = undefined;
        mock.players.length = 0;
      }
    } finally {
      for (const world of saved) worlds.add(world);
    }
  });

  it('rotates four distinct voices and queues overflow until a finished voice has awaited rewind', async () => {
    // Fruit Bat's lift has four voices, as the 2D flap it replaced (p1.13).
    await act(async () => { tree = create(<AudioHarness game="fruit-bat-flight"/>); });
    for (let i = 0; i < 4; i++) audio.tone('flight3d-lift');
    const voices = played(); expect(voices).toHaveLength(4); voices.forEach(p => expect(p.seekTo).not.toHaveBeenCalled());
    audio.tone('flight3d-lift'); expect(played().reduce((n, p) => n + p.play.mock.calls.length, 0)).toBe(4);
    let ready!: () => void;
    voices[0].seekTo.mockImplementationOnce(() => new Promise<void>(resolve => { ready = resolve; }));
    finish(voices[0]); expect(voices[0].seekTo).toHaveBeenCalledWith(0); expect(voices[0].play).toHaveBeenCalledTimes(1);
    ready(); await flush(); expect(voices[0].play).toHaveBeenCalledTimes(2);
    voices.forEach(p => expect(p.pause).not.toHaveBeenCalled());
    finish(voices[1]); await flush(); audio.tone('flight3d-lift'); expect(voices[1].play).toHaveBeenCalledTimes(2);
  });
  // Fruit Bat loads the 3D forest's 15 sounds (the lift with four voices) and the 2D game's clear chime beside the shared
  // tones: 30. It was 47 while the 2D flap and fruit (four voices each), bump and eight combo chimes loaded too (p1.13).
  it.each([
    ['lagoon-run', 42], ['fruit-bat-flight', 30], ['crab-crossing', 35], ['rail-parade', 22], ['shell-song', 30],
  ] as const)('bounds eager players for %s (including its loop)', async (game, expected) => {
    await act(async () => { tree = create(<AudioHarness game={game}/>); });
    expect(mock.players.length + 1).toBe(expected);
    const combos = mock.players.filter(p => String(p.source).includes('/kit/combo-'));
    expect(combos).toHaveLength(['lagoon-run', 'crab-crossing'].includes(game) ? 8 : 0);
    // Star reveal/teaching still have their single-voice shell cues outside Shell Song.
    const shell = mock.players.filter(p => String(p.source).endsWith('/arcade/shell-3.wav'));
    expect(shell).toHaveLength(game === 'shell-song' ? 4 : 1);
  });
  // Rail Parade's garden sounds have one voice each: 11 of them over the shared 11 (was 40 at four swoosh voices each).
  it('gives each of rail-parade\'s garden sounds one voice', async () => {
    await act(async () => { tree = create(<AudioHarness game="rail-parade"/>); });
    expect(mock.players.length + 1).toBe(22);
    expect(mock.players.filter(p => String(p.source).includes('/rail-sfx/swoosh-up.wav'))).toHaveLength(1);
  });
  it('recovers short Web cues and rejected starts without ended/status events or active-tail stealing', async () => {
    mock.os = 'web'; vi.useFakeTimers(); vi.setSystemTime(1000);
    const { createAudioPlayer } = await import('expo-audio');
    const pool = createVoicePool(() => createAudioPlayer(1), 1), player = mock.players[0];
    pool.play(); expect(player.play).toHaveBeenCalledOnce();
    // SDK Web's playing flag can stay true when the underlying media is paused at its end.
    for (let n = 0; n < 12; n++) {
      vi.setSystemTime(1100 + n * 100); player.paused = true; player.playing = true;
      pool.play(); expect(player.play).toHaveBeenCalledTimes(n + 1);
      await flush(); expect(player.play).toHaveBeenCalledTimes(n + 2);
    }
    // A rejected autoplay start also leaves paused=true and must not lock the pool.
    player.paused = true; player.play.mockImplementationOnce(() => { player.paused = true; player.playing = true; });
    vi.setSystemTime(2400); pool.play(); await flush();
    vi.setSystemTime(2500); pool.play(); await flush(); expect(player.play).toHaveBeenCalledTimes(15);
    // A genuinely playing tail stays untouched even after the startup grace.
    vi.setSystemTime(2600); pool.play(); expect(player.play).toHaveBeenCalledTimes(15);
    expect(player.pause).not.toHaveBeenCalled(); pool.dispose();
  });
  it('recovers Web ended state without pause or status events while preserving active tails', async () => {
    mock.os = 'web'; vi.useFakeTimers(); vi.setSystemTime(1000);
    const { createAudioPlayer } = await import('expo-audio');
    const pool = createVoicePool(() => createAudioPlayer(1), 1), player = mock.players[0];
    pool.play();
    player.currentStatus.didJustFinish = true;
    // WebView state may retain both playing=true and paused=false after media.ended.
    expect(player.playing).toBe(true); expect(player.paused).toBe(false);
    vi.setSystemTime(1100); pool.play();
    expect(player.seekTo).toHaveBeenCalledWith(0); expect(player.play).toHaveBeenCalledOnce();
    await flush(); expect(player.play).toHaveBeenCalledTimes(2);
    vi.setSystemTime(1200); pool.play(); expect(player.play).toHaveBeenCalledTimes(2);
    expect(player.pause).not.toHaveBeenCalled(); pool.dispose();
  });
  it('protects Web starts during the grace period and cancels recovery on disposal', async () => {
    mock.os = 'web'; vi.useFakeTimers(); vi.setSystemTime(1000);
    const { createAudioPlayer } = await import('expo-audio');
    const pool = createVoicePool(() => createAudioPlayer(1), 1), player = mock.players[0];
    player.play.mockImplementation(() => { player.paused = true; });
    pool.play(); pool.play(); expect(player.seekTo).not.toHaveBeenCalled();
    vi.setSystemTime(1033); pool.play(); expect(player.seekTo).toHaveBeenCalledOnce();
    pool.dispose(); await flush(); expect(player.play).toHaveBeenCalledOnce();
  });
  it('selects eight bundled ascending PCM pitches and preserves both boolean and options callers', async () => {
    await act(async () => { tree = create(<AudioHarness/>); });
    for (let n = 0; n < 8; n++) audio.tone('lagoon-shell', { combo: n });
    expect(played().map(p => p.source)).toEqual(Array.from({ length: 8 }, (_, n) => expect.stringContaining(`combo-${n}.wav`)));
    const frequencies: number[] = [];
    for (const player of played()) {
      const wav = readFileSync(player.source as string);
      const samples = Array.from({ length: 2205 }, (_, i) => wav.readInt16LE(44 + i * 2));
      // Correlate the rendered fundamental against every pentatonic candidate.
      const candidates = [0, 2, 4, 7, 9, 12, 14, 16].map(n => 523.251 * 2 ** (n / 12));
      const energies = candidates.map(f => Math.abs(samples.reduce((sum, s, i) => sum + s * Math.sin(2 * Math.PI * f * i / 22050), 0)));
      frequencies.push(candidates[energies.indexOf(Math.max(...energies))]);
    }
    expect(frequencies.every((f, i) => i === 0 || f > frequencies[i - 1])).toBe(true);
    expect(comboIndex(-3)).toBe(0); expect(comboIndex(200)).toBe(7); expect(comboIndex(NaN)).toBe(0);
    audio.tone('lagoon-shell', false); expect(mock.impact).toHaveBeenCalledTimes(8);
    audio.playCombo(99); expect(played().some(p => String(p.source).includes('combo-7'))).toBe(true);
  });
  it('wires separate Lagoon jump, roll, lane, land, hit, power, near and splash sources', async () => {
    await act(async () => { tree = create(<AudioHarness/>); });
    for (const key of ['lagoon-jump', 'lagoon-roll', 'lagoon-lane', 'lagoon-land', 'lagoon-thump', 'lagoon-power', 'run-near', 'lagoon-splash']) audio.play(key);
    expect(new Set(played().map(p => p.source)).size).toBe(8);
    const initial = createRun(runLevels[3], 71, false);
    const jump = runTransition(initial, { type: 'jump' }), roll = runTransition(initial, { type: 'duck' }), lane = runTransition(initial, { type: 'left' });
    expect(runAudioCues(initial, jump)).toEqual([{ key: 'lagoon-jump' }]); expect(runAudioCues(initial, roll)).toEqual([{ key: 'lagoon-roll' }]); expect(runAudioCues(initial, lane)).toEqual([{ key: 'lagoon-lane' }]);
    expect(runSounds(initial, jump)).toEqual(['lagoon-snap']);
    expect(runAudioCues(initial, { ...initial, shells: 3 })).toEqual([0, 1, 2].map(combo => ({ key: 'lagoon-shell', combo })));
    expect(runAudioCues(jump, { ...jump, jump: 0, landing: .13 })).toContainEqual({ key: 'lagoon-land' });
  });
  it('respects mute, effects-off, pause, sheets and reduced motion; cancels queued attacks on mute and releases voices', async () => {
    await act(async () => { tree = create(<AudioHarness/>); });
    for (let i = 0; i < 5; i++) audio.play('lagoon-lane');
    const voices = played();
    await act(async () => { tree!.update(<AudioHarness preferences={{ ...settings, sound: false }}/>); });
    const calls = voices.reduce((n, p) => n + p.play.mock.calls.length, 0);
    audio.play('lagoon-lane'); await flush(); expect(voices.reduce((n, p) => n + p.play.mock.calls.length, 0)).toBe(calls);
    expect(mock.loop.pause).toHaveBeenCalled(); voices.forEach(p => expect(p.pause).toHaveBeenCalled());
    for (const props of [{ preferences: { ...settings, effects: false } }, { active: false }, { sheet: true }]) {
      await act(async () => { tree!.update(<AudioHarness {...props}/>); });
      audio.play('lagoon-lane'); expect(voices.reduce((n, p) => n + p.play.mock.calls.length, 0)).toBe(calls);
    }
    mock.reduced = true; mock.impact.mockClear();
    await act(async () => { tree!.update(<AudioHarness/>); }); audio.play('lagoon-jump'); expect(mock.impact).not.toHaveBeenCalled();
    expect(played().some(p => typeof p.source === 'string' && p.source.startsWith('data:audio/'))).toBe(true);
    await act(async () => { tree!.unmount(); }); tree = undefined;
    mock.players.forEach(p => { expect(p.remove).toHaveBeenCalledOnce(); expect(p.listeners.size).toBe(0); });
  });
  it('waits for initially loading voices and never replays after dispose or a failed rewind', async () => {
    const { createAudioPlayer } = await import('expo-audio');
    const pool = createVoicePool(() => createAudioPlayer(1), 1), p = mock.players[0];
    p.isLoaded = false; pool.play(); expect(p.play).not.toHaveBeenCalled();
    p.isLoaded = true; for (const fn of p.listeners) fn({ isLoaded: true }); expect(p.play).toHaveBeenCalledOnce();
    p.seekTo.mockRejectedValueOnce(new Error('seek failed')); finish(p); await flush(); pool.play(); expect(p.play).toHaveBeenCalledOnce();
    pool.dispose(); pool.play(); expect(p.remove).toHaveBeenCalledOnce();
  });
});

describe('differentiated optional haptics', () => {
  it('maps actions to Soft, Light, Medium, Heavy, Success and Warning while preserving old calls', () => {
    for (const [action, expected] of [['flight3d-lift', 'soft'], ['lagoon-lane', 'soft'], ['flight3d-golden', 'light'], ['crab-hop', 'light'], ['lagoon-jump', 'medium'], ['crossing-splash', 'medium'], ['lagoon-thump', 'heavy']]) {
      feel(arcadeFeel[action]); expect(mock.impact).toHaveBeenLastCalledWith(expected);
    }
    feel('success'); expect(mock.notification).toHaveBeenLastCalledWith('success'); feel(arcadeFeel['run-near']); expect(mock.notification).toHaveBeenLastCalledWith('warning');
    feel('select'); expect(mock.selection).toHaveBeenCalledOnce(); feel('tap'); expect(mock.impact).toHaveBeenLastCalledWith('light');
  });
  it('skips web, disabled and reduced-motion feedback and tolerates unsupported devices', async () => {
    mock.os = 'web'; feel('heavy'); mock.os = 'ios'; feel('heavy', { enabled: false }); feel('heavy', { reduceMotion: true }); expect(mock.impact).not.toHaveBeenCalled();
    mock.impact.mockRejectedValueOnce(new Error('unavailable')); feel('soft'); await flush();
    mock.impact.mockImplementationOnce(() => { throw new Error('unsupported'); }); expect(() => feel('tap')).not.toThrow();
  });
});
