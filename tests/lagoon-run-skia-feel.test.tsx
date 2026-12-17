import React, { Profiler, useRef } from 'react';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvasDraw2D } from '../src/gamekit/canvas2d';
import type { Draw2D, Point2D } from '../src/gamekit/draw2d';
import {
  createRun,
  JUMP_SECONDS,
  rowSafe,
  runStep,
  runSupport,
  runTransition,
  SLIDE_SECONDS,
  validRun,
  type RunState,
} from '../src/arcade/games/lagoon-run/engine';
import { runLevels } from '../src/arcade/games/scrolling/content';
import {
  computeTrackMetrics,
  consumeLagoonHitstop,
  createLagoonFxState,
  drawLagoon3DFrame,
  project3D,
  NEAR_PLANE_Z,
  laneGroundY,
  resolveLagoonPalette,
  resolveRunnerOutfit,
  stepLagoonFx,
  emitLagoonFxEvents,
  stepLagoonVisualFx,
  interpolatedRowZ,
  interpolatedTravel,
  tallObstacleTopY,
  verticalLiftPx,
  type LagoonFxState,
} from '../src/arcade/games/lagoon-run/skiaTrackDraw';
import { runAudioCues, runSounds } from '../src/arcade/games/lagoon-run/feedback';
import { teachingCueIndex } from '../src/arcade/games/lagoon-run/Art';
import { HAZARDS, type HazardKind } from '../src/arcade/games/lagoon-run/course';
import { outfitIds } from '../src/arcade/progress';
import type { WorldId } from '../src/arcade/types';

type Frame = (info: {
  timestamp: number;
  timeSincePreviousFrame: number;
  timeSinceFirstFrame: number;
}) => void;

const probe = vi.hoisted(() => ({
  frame: null as Frame | null,
  frameActive: vi.fn(),
  reduced: false,
  canvases: 0,
  state: null as { value: RunState; set(next: RunState): void } | null,
  fx: null as { value: LagoonFxState } | null,
  lastCanvasProps: null as Record<string, unknown> | null,
}));

vi.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  Image: 'Image',
  StyleSheet: { absoluteFill: {} },
  Platform: { OS: 'ios' },
  AccessibilityInfo: {
    isScreenReaderEnabled: async () => false,
    addEventListener: () => ({ remove() {} }),
  },
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Path: 'Path',
  Rect: 'Rect',
  Text: 'SvgText',
  Circle: 'Circle',
  G: 'G',
  Ellipse: 'Ellipse',
}));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  runOnUI: (f: unknown) => f,
  runOnJS:
    (f: (...args: unknown[]) => void) =>
    (...args: unknown[]) =>
      f(...args),
  useFrameCallback: (f: Frame) => {
    probe.frame = f;
    return useRef({ setActive: probe.frameActive }).current;
  },
  useSharedValue: (value: unknown) => {
    const shared = useRef({
      value,
      set(next: unknown) {
        this.value = next;
      },
    }).current;
    if (value && typeof value === 'object' && 'rows' in value) {
      probe.state = shared as { value: RunState; set(next: RunState): void };
    }
    if (value && typeof value === 'object' && 'particles' in value) {
      probe.fx = shared as { value: LagoonFxState };
    }
    return shared;
  },
  useAnimatedStyle: (style: () => unknown) => style(),
  useAnimatedReaction: () => {},
  cancelAnimation: vi.fn(),
  Easing: { linear: vi.fn() },
  ReduceMotion: { Never: 'never' },
  withTiming: (target: number) => target,
}));
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => ({ skinTone: 'honey', hairStyle: 'ponytail', hairColor: 'espresso', outfit: 'island', hat: 'none', accessory: 'none' }) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: {} } }));
vi.mock('expo-router', () => ({ useLocalSearchParams: () => ({}) }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button' }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => probe.reduced }));
vi.mock('../src/arcade/Input', () => ({ UiPlayTarget: 'UiPlayTarget' }));
vi.mock('../src/arcade/Sprite', () => ({ ArcadeSprite: () => null }));
vi.mock('../src/arcade/LivesHud', () => ({
  HeartsHud: () => null,
  HitReaction: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('../src/arcade/games/lagoon-run/swipe', () => ({
  runSwipe: () => ({ enabled: () => ({}) }),
}));
vi.mock('../src/arcade/games/lagoon-run/useRunMeter', () => ({
  useRunMeter: () => '',
  runEventTags: () => [],
}));
vi.mock('../src/arcade/games/lagoon-run/World', () => ({
  HarborPlanks: () => null,
  HarborEnvironment: () => null,
  RunCamera: ({ children }: { children: React.ReactNode }) => children,
  SpeedLines: () => null,
}));
vi.mock('../src/arcade/games/lagoon-run/Backdrop', () => ({
  DeckBase: () => null,
  DeckHaze: () => null,
  DeckLight: () => null,
  RunAmbient: () => null,
  RunBackdrop: () => null,
  RunForeground: () => null,
}));
vi.mock('../src/arcade/games/lagoon-run/DepthSprite', () => ({
  DepthSprite: () => null,
}));
vi.mock('../src/arcade/games/lagoon-run/Baked', () => ({
  BakedDeck: () => null,
  BakedCanoe: () => null,
  BakedHazard: () => null,
  BakedPower: () => null,
  BakedShell: () => null,
}));
vi.mock('../src/arcade/games/fruit-bat-flight/Art', () => ({
  FlightPalm: () => null,
  FlightForest: () => null,
  FlightShore: () => null,
  FlightWideSky: () => null,
  Fruit: () => null,
}));
vi.mock('../src/arcade/games/scrolling/FeelArt', () => ({
  BatRig: () => null,
}));
vi.mock('../src/gamekit/GameCanvas', () => ({
  GameCanvas: (props: Record<string, unknown>) => {
    probe.canvases++;
    probe.lastCanvasProps = props;
    return React.createElement('GameCanvas', props);
  },
}));

// The 2D Skia board stays under test until the 3D run (docs/LAGOON_RUN_3D.md) is accepted and it retires.
const { LegacyRunBoard: RunBoard } = await import('../src/arcade/games/scrolling/Board');
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  probe.frame = null;
  probe.frameActive.mockClear();
  probe.reduced = false;
  probe.canvases = 0;
  probe.state = null;
  probe.fx = null;
  probe.lastCanvasProps = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

function mockCanvas2D() {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
}

describe('Lagoon Run 3D Skia production worklet safety', () => {
  it('compiles skiaTrackDraw.ts under NODE_ENV=production with every captured callable tagged as a worklet', () => {
    const req = createRequire(import.meta.url);
    const babel = req('@babel/core') as {
      transformSync: (code: string, opts: Record<string, unknown>) => { code: string };
    };
    const file = fileURLToPath(
      new URL('../src/arcade/games/lagoon-run/skiaTrackDraw.ts', import.meta.url),
    );
    const source = readFileSync(file, 'utf8');
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    let compiled = '';
    try {
      compiled = babel.transformSync(source, {
        filename: file,
        configFile: false,
        babelrc: false,
        plugins: [
          'react-native-worklets/plugin',
          ['@babel/plugin-transform-typescript', { isTSX: false, allExtensions: true }],
          '@babel/plugin-transform-modules-commonjs',
        ],
      }).code;
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
    expect(compiled).toContain('drawLagoon3DFrame');
    expect(compiled).toContain('stepLagoonFx');
    expect(compiled).toContain('consumeLagoonHitstop');
    // Production worklets must not emit nested Error stack factories per frame.
    expect(compiled).not.toMatch(/__workletHash[\s\S]*new global\.Error/);

    // Verify all worklet helpers are defined in strict bottom-up order before drawLagoon3DFrame's factory.
    const helperPos = compiled.indexOf('const drawRearIslander =');
    const entryPos = compiled.indexOf('const drawLagoon3DFrame =');
    const altHelperPos = compiled.indexOf('var drawRearIslander =');
    const altEntryPos = compiled.indexOf('var drawLagoon3DFrame =');
    const actualHelper = helperPos >= 0 ? helperPos : altHelperPos;
    const actualEntry = entryPos >= 0 ? entryPos : altEntryPos;
    expect(actualHelper).toBeGreaterThan(0);
    expect(actualEntry).toBeGreaterThan(actualHelper);
  });
});

describe('Lagoon Run 3D perspective geometry, depth sorting & rendering', () => {
  it('projects three horizontal parallel lanes toward one vanishing point on phone and tablet', () => {
    for (const [w, h] of [[390, 844], [1024, 768], [852, 393]]) {
      const m = computeTrackMetrics(w, h);
      const p = { x: 0, y: 0, scale: 0 };
      expect(m.horizonY / h).toBeCloseTo(.34);
      project3D(m, 0, 0, 1, p);
      expect(p.x).toBeCloseTo(w / 2);
      expect(p.y).toBeCloseTo(m.trackBottom);
      const nearY = p.y, nearScale = p.scale;
      project3D(m, -1.05, 0, 1, p); const left = p.x;
      project3D(m, 1.05, 0, 1, p); const right = p.x;
      expect(left).toBeLessThan(w / 2); expect(right).toBeGreaterThan(w / 2);
      expect(laneGroundY(m, 0)).toBe(laneGroundY(m, 2));
      project3D(m, 1.05, 0, -3, p);
      expect(p.x).toBeLessThan(right); expect(p.y).toBeLessThan(nearY);
      expect(p.y).toBeGreaterThan(m.horizonY); expect(p.scale).toBeLessThan(nearScale);
      project3D(m, 1.05, 0, -10000, p);
      expect(p.x).toBeCloseTo(w / 2, 1); expect(p.y).toBeCloseTo(m.horizonY, 1);
      m.cameraX = .36; project3D(m, 0, 0, 1, p);
      expect(p.x).toBeLessThan(w / 2);
      m.cameraLift = .2; project3D(m, 0, 0, 1, p);
      expect(p.y).toBeGreaterThan(nearY);
    }
  });

  it('draws every hazard kind, elevated surface, power, outfit, atmosphere and learning gate with balanced save/restore', () => {
    const worlds: WorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn'];
    const allKinds = Object.keys(HAZARDS) as HazardKind[];

    for (const world of worlds) {
      const level = runLevels.find(l => l.world === world) ?? runLevels[0];
      const base = createRun(level, 42, false);
      const fx = createLagoonFxState(42);
      const pal = resolveLagoonPalette(world, {
        timeOfDay: world === 'w2' ? 'night' : world === 'w3' ? 'sunset' : 'day',
        weather: world === 'w5' ? 'rain' : 'clear',
      });

      for (const outfitId of outfitIds) {
        const raw = mockCanvas2D();
        const ctx = createCanvasDraw2D(raw as unknown as CanvasRenderingContext2D);
        const state: RunState = {
          ...base,
          kite: world === 'w3' ? 3 : 0,
          magnet: world === 'w4' ? 4 : 0,
          sandals: world === 'w6' ? 5 : 0,
          shield: world === 'w1',
          duck: outfitId === 'sunhat' ? 0.35 : 0,
          rows: base.rows.map((r, i) => ({
            ...r,
            z: 0.25 + i * 0.22,
            kind: allKinds[(i * 2) % allKinds.length],
            secondKind: allKinds[(i * 2 + 1) % allKinds.length],
            surface: i === 0 ? 'ramp' : i === 1 ? 'boardwalk' : i === 2 ? 'canoe-roof' : i === 3 ? 'gap' : 'sand',
            power: i === 0 ? 'kite' : i === 1 ? 'magnet' : i === 2 ? 'sandals' : i === 3 ? 'shield' : 'none',
          })),
        };
        drawLagoon3DFrame(ctx, 390, 844, state, fx, pal, resolveRunnerOutfit(outfitId), false);
        expect(raw.save.mock.calls.length).toBe(raw.restore.mock.calls.length);
        expect(raw.fillRect.mock.calls.length + raw.fill.mock.calls.length).toBeGreaterThan(20);
        if (world === 'learn') {
          expect(raw.fillText.mock.calls.length).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});

describe('Perspective draw safety and painter order', () => {
  it('draws finite non-negative geometry and logical text with balanced transforms for every actor', () => {
    const base = createRun(runLevels[0], 771, false);
    for (const [w, h] of [[390, 844], [1024, 768], [852, 393]]) {
      for (const kind of Object.keys(HAZARDS) as HazardKind[]) {
        for (const z of [-4, .5, 1, 1.27, 1.55]) {
          let balance = 0;
          const check = (...values: number[]) => values.forEach(v => expect(Number.isFinite(v)).toBe(true));
          const rect = (x: number, y: number, rw: number, rh: number) => { check(x, y, rw, rh); expect(rw).toBeGreaterThanOrEqual(0); expect(rh).toBeGreaterThanOrEqual(0); };
          const ctx: Draw2D = {
            save() { balance++; }, restore() { expect(balance--).toBeGreaterThan(0); },
            translate: check, rotate: check, scale: check, alpha(a) { check(a); expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThanOrEqual(1); }, clipRect: rect,
            fillRect: rect, fillRRect: rect, strokeRRect: rect, fillLinearRect: rect,
            fillCircle(x, y, r) { check(x, y, r); expect(r).toBeGreaterThanOrEqual(0); },
            strokeCircle(x, y, r) { check(x, y, r); expect(r).toBeGreaterThanOrEqual(0); },
            fillOval: rect, strokeLine(x0, y0, x1, y1, _color, width) { check(x0, y0, x1, y1, width); expect(width).toBeGreaterThanOrEqual(0); }, drawImage() {}, fillPill: rect,
            fillPolygon(points) { points.forEach(p => check(p.x, p.y)); },
            fillText(_text, x, y, size) { check(x, y, size); expect(size).toBeGreaterThanOrEqual(8); },
          };
          const s = { ...base, rows: base.rows.map(r => ({ ...r, z, kind, secondKind: kind, surface: 'ramp' as const })) };
          drawLagoon3DFrame(ctx, w, h, s, createLagoonFxState(), resolveLagoonPalette('w1'), resolveRunnerOutfit('island'), false);
          expect(balance).toBe(0);
        }
      }
    }
  });

  it('sorts all actors and the runner by world depth without replacing queue storage', () => {
    const s = createRun(runLevels[0], 771, false), fx = createLagoonFxState();
    const storage = new Set(fx.queue);
    const ctx = createCanvasDraw2D(mockCanvas2D() as unknown as CanvasRenderingContext2D);
    for (let i = 0; i < 12; i++) {
      drawLagoon3DFrame(ctx, 390, 844, { ...s, travel: i * .13 }, fx, resolveLagoonPalette('w1'), resolveRunnerOutfit('island'), false);
      const active = fx.queue.slice(0, fx.queueCount);
      expect(active.some(item => item.type === 5 && item.z === 1)).toBe(true);
      expect(new Set(fx.queue).size).toBe(fx.queue.length);
      expect(fx.queue.every(item => storage.has(item))).toBe(true);
      for (let j = 1; j < active.length; j++) expect(active[j].z).toBeGreaterThanOrEqual(active[j - 1].z);
    }
  });
});

describe('R2 review: complete solids, lateral occlusion, background coverage and text fit', () => {
  const pal = resolveLagoonPalette('w1'), outfit = resolveRunnerOutfit('island');
  function oneRow(z: number, kind: HazardKind = 'canoe') {
    const s = createRun(runLevels[1], 771, false);
    s.rows = [{ ...s.rows[0], z, kind, lane: 1, second: -1, third: false, surface: 'sand', shellTaken: 7, power: 'none' }];
    return s;
  }
  function context() { return createCanvasDraw2D(mockCanvas2D() as unknown as CanvasRenderingContext2D); }

  it('keeps every elevated surface throughout engine support, including the W1-2 deck at z=1.60', () => {
    for (const surface of ['ramp', 'boardwalk', 'gap', 'canoe-roof'] as const) {
      const s = oneRow(1.60); s.rows[0].surface = surface; s.rows[0].shellLane = 1; s.rows[0].length = .72;
      for (const z of [1.56, 1.60, 1.70, 1.734]) {
        s.rows[0].z = z;
        expect(runSupport(s)).toBeCloseTo(.85);
        const fx = createLagoonFxState();
        drawLagoon3DFrame(context(), 390, 844, s, fx, pal, outfit, false);
        expect(fx.queue.slice(0, fx.queueCount).some(item => item.type === 1 && item.row === 0), `${surface} support z=${z}`).toBe(true);
      }
      s.rows[0].z = NEAR_PLANE_Z + .72 + .015 + .001;
      const fx = createLagoonFxState();
      drawLagoon3DFrame(context(), 390, 844, s, fx, pal, outfit, false);
      expect(fx.queue.slice(0, fx.queueCount).some(item => item.type === 1)).toBe(false);
    }
  });

  it('keeps long hulls at z=1.32, clips roofs at the near plane, and removes fully passed hulls', () => {
    for (const kind of ['canoe', 'moving-canoe'] as const) for (const [w, h] of [[390, 844], [1024, 768], [852, 393]]) {
      const s = oneRow(1.32, kind), fx = createLagoonFxState(17, w, h), ctx = context();
      let roofs = 0, fronts = 0;
      const points: Point2D[][] = [];
      ctx.fillPolygon = (poly, color) => {
        if (color === '#F9D894') { roofs++; points.push(poly.map(p => ({ ...p }))); }
        if (color === '#269D99' || color === '#E45E49') fronts++;
      };
      drawLagoon3DFrame(ctx, w, h, s, fx, pal, outfit, false);
      expect(fx.queue.slice(0, fx.queueCount).some(item => item.type === 2)).toBe(true);
      expect(roofs).toBe(1);
      // Once the front crosses the plane, preserve the roof's far end and clip
      // its near vertices in world space instead of flattening the whole roof.
      s.rows[0].z = NEAR_PLANE_Z + .10; roofs = 0; fronts = 0; points.length = 0;
      drawLagoon3DFrame(ctx, w, h, s, fx, pal, outfit, false);
      expect(roofs).toBe(1); expect(fronts).toBe(0); expect(points[0]).toHaveLength(4);
      const p = { x: 0, y: 0, scale: 0 };
      project3D(fx.metrics, -.47, 1.55, NEAR_PLANE_Z, p);
      expect(points[0].some(v => Math.abs(v.x - p.x) < 1e-6 && Math.abs(v.y - p.y) < 1e-6)).toBe(true);
      // The ground-level roof is below the viewport before its stern is culled.
      expect(p.y).toBeGreaterThan(h);
      expect(points[0].every(v => Number.isFinite(v.x) && Number.isFinite(v.y))).toBe(true);
      s.rows[0].z = NEAR_PLANE_Z + .24 + .001;
      drawLagoon3DFrame(ctx, w, h, s, fx, pal, outfit, false);
      expect(fx.queue.slice(0, fx.queueCount).some(item => item.type === 2)).toBe(false);
    }
  });

  it('finishes immutable trailing geometry after real engine recycling without extending engine support', () => {
    for (const kind of ['canoe', 'moving-canoe', 'wall'] as const) {
      const before = createRun(runLevels[1], 771, false), deck = kind === 'wall';
      before.travel = 4; before.lane = before.poseLane = before.laneFrom = deck ? 1 : 0;
      before.elevation = deck ? .85 : 0;
      before.rows = before.rows.map((r, i) => i === 0 ? { ...r, z: deck ? 1.758 : 1.489, passed: true, kind, second: -1, third: false, shellLane: 1, length: .72, surface: deck ? 'boardwalk' : 'sand', shellTaken: 7, power: 'none' } : { ...r, surface: 'sand' });
      Object.freeze(before.rows[0]);
      const after = runStep(before, { type: 'idle' }, 1 / 60), fx = createLagoonFxState(), ctx = context();
      expect(after.rows[0].serial).not.toBe(before.rows[0].serial);
      emitLagoonFxEvents(fx, before, after, fx.metrics, false);
      expect(fx.trailing[0].row).toBe(before.rows[0]);
      drawLagoon3DFrame(ctx, 390, 844, after, fx, pal, outfit, false, before, .5);
      const retired = fx.queue.slice(0, fx.queueCount).find(item => item.row === -1 && item.type === (deck ? 1 : 2));
      expect(retired).toBeDefined();
      expect(retired!.actorZ).toBeCloseTo(before.rows[0].z + (after.travel - before.travel) * .5 * (kind === 'moving-canoe' ? 1.12 : 1));
      if (deck) expect(runSupport(after)).toBe(0); // presentation never grants stale support
      fx.hitstop.remaining = .05;
      drawLagoon3DFrame(ctx, 390, 844, after, fx, pal, outfit, false, before, .1);
      const frozen = fx.queue.slice(0, fx.queueCount).find(item => item.row === -1)!.actorZ;
      drawLagoon3DFrame(ctx, 390, 844, after, fx, pal, outfit, false, before, .9);
      expect(fx.queue.slice(0, fx.queueCount).find(item => item.row === -1)!.actorZ).toBe(frozen);
      const cleared = { ...after, travel: before.travel + (NEAR_PLANE_Z + fx.trailing[0].extent - before.rows[0].z) / fx.trailing[0].rate + .01 };
      drawLagoon3DFrame(ctx, 390, 844, cleared, fx, pal, outfit, false);
      expect(fx.trailing[0].row).toBeNull();
      expect(fx.trailing).toHaveLength(10);
      // Replay/reset must discard any retained geometry from the previous course.
      emitLagoonFxEvents(fx, before, after, fx.metrics, false);
      const reset = createRun(runLevels[1], 771, false);
      emitLagoonFxEvents(fx, reset, runStep(reset, { type: 'idle' }, 1 / 60), fx.metrics, false);
      expect(fx.trailing.every(slot => slot.row === null)).toBe(true);
    }
  });

  it('reuses clipping storage across the exact near boundary and passing foreground frames', () => {
    const s = oneRow(NEAR_PLANE_Z + .10), fx = createLagoonFxState(), ctx = context();
    const polygons = new Set<readonly Point2D[]>(), points = new Set<Point2D>();
    let warmup = true;
    ctx.fillPolygon = poly => {
      if (warmup) { polygons.add(poly); poly.forEach(p => points.add(p)); }
      else { expect(polygons.has(poly)).toBe(true); poly.forEach(p => expect(points.has(p)).toBe(true)); }
    };
    drawLagoon3DFrame(ctx, 390, 844, s, fx, pal, outfit, false);
    const clipBuffer = fx.clip5, slots = [...fx.clip5]; warmup = false;
    for (const z of [1.28, 1.32, NEAR_PLANE_Z, NEAR_PLANE_Z + .0001, NEAR_PLANE_Z + .10, NEAR_PLANE_Z + .24]) {
      s.rows[0].z = z;
      drawLagoon3DFrame(ctx, 390, 844, s, fx, pal, outfit, false);
      expect(fx.clipCount).toBeLessThanOrEqual(5);
      expect(fx.clip5).toBe(clipBuffer); expect(fx.clip5.every((p, i) => p === slots[i])).toBe(true);
    }
  });

  it('paints same-depth neighboring solids outer-to-inner from either side of the camera', () => {
    for (const pair of [[1, 2], [0, 1]]) for (const cameraX of [-.378, 0, .378]) {
      const s = oneRow(1); s.lane = s.poseLane = s.laneFrom = 0;
      s.rows[0].lane = pair[0]; s.rows[0].second = pair[1]; s.rows[0].secondKind = 'moving-canoe';
      const fx = createLagoonFxState(); fx.camX.value = cameraX;
      drawLagoon3DFrame(context(), 390, 844, s, fx, pal, outfit, false);
      const solids = fx.queue.slice(0, fx.queueCount).filter(item => item.type === 2);
      expect(solids).toHaveLength(2);
      expect(Math.abs((solids[0].lane - 1) * 1.05 - cameraX)).toBeGreaterThanOrEqual(Math.abs((solids[1].lane - 1) * 1.05 - cameraX));
      expect(solids.every(item => item.z === 1)).toBe(true); // sorting never perturbs physical z
      if (pair[0] === 1) expect(solids.map(item => item.lane)).toEqual([2, 1]);
    }
  });

  it('covers every viewport edge with sky/sea at .94 zoom and maximum shake in all directions', () => {
    for (const [w, h] of [[390, 844], [1024, 768], [852, 393]]) for (const dx of [-7.5, 7.5]) for (const dy of [-7.5, 7.5]) {
      const fx = createLagoonFxState(17, w, h), ctx = context();
      fx.camZoom.value = .94; fx.shake.x = dx; fx.shake.y = dy;
      const rects: { sky: boolean; top: number; bottom: number }[] = [];
      ctx.fillLinearRect = (x, y, rw, rh, _x0, y0, _x1, y1, colors) => {
        if (colors !== pal.skyGrad && colors !== pal.seaGrad) return;
        const left = w / 2 + dx + .94 * (x - w / 2), right = w / 2 + dx + .94 * (x + rw - w / 2);
        expect(left).toBeLessThanOrEqual(0); expect(right).toBeGreaterThanOrEqual(w);
        const hz = fx.metrics.horizonY;
        rects.push({ sky: colors === pal.skyGrad, top: hz + dy + .94 * (y - hz), bottom: hz + dy + .94 * (y + rh - hz) });
        expect(y0).toBe(colors === pal.skyGrad ? 0 : hz);
        expect(y1).toBe(colors === pal.skyGrad ? hz + 8 : h); // gradient stops unchanged
      };
      drawLagoon3DFrame(ctx, w, h, oneRow(0), fx, pal, outfit, false);
      expect(rects).toHaveLength(2);
      const sky = rects.find(r => r.sky)!, sea = rects.find(r => !r.sky)!;
      expect(sky.top).toBeLessThanOrEqual(0); expect(sea.bottom).toBeGreaterThanOrEqual(h);
      expect(sky.bottom).toBeGreaterThanOrEqual(sea.top);
    }
  });

  it('hides narrow trolley bumper labels and unreadably distant learning-gate numbers', () => {
    const s = oneRow(-1), ctx = context(), labels: string[] = [];
    ctx.fillText = text => { labels.push(text); };
    drawLagoon3DFrame(ctx, 390, 844, s, createLagoonFxState(), pal, outfit, false);
    expect(labels).not.toContain('Håfa Adai');
    s.rows[0].z = .9;
    drawLagoon3DFrame(ctx, 390, 844, s, createLagoonFxState(), pal, outfit, false);
    expect(labels).toContain('Håfa Adai');
    const learn = createRun(runLevels.find(l => l.world === 'learn')!, 771, false);
    learn.rows = [{ ...learn.rows[0], z: -5 }]; labels.length = 0;
    drawLagoon3DFrame(ctx, 390, 844, learn, createLagoonFxState(), resolveLagoonPalette('learn'), outfit, false);
    expect(labels).toHaveLength(0);
    learn.rows[0].z = .9;
    drawLagoon3DFrame(ctx, 390, 844, learn, createLagoonFxState(), resolveLagoonPalette('learn'), outfit, false);
    expect(labels).toHaveLength(3);
  });
});

describe('Lagoon Run feel: touchdown-synced fast-drop, hitstop, shake, GPU particles & audio cues', () => {
  it('holds roll duration during mid-air fast-drop and triggers landing squash + full roll at touchdown', () => {
    const start = createRun(runLevels[0], 771, false);
    const clear: RunState = {
      ...start,
      rows: start.rows.map(r => ({ ...r, z: -4, passed: true, surface: 'sand', power: 'none' })),
    };
    const jumped = runTransition(clear, { type: 'jump' });
    // Rise to mid-air apex
    let midAir = jumped;
    for (let i = 0; i < 14; i++) midAir = runStep(midAir, { type: 'idle' }, 1 / 60);
    expect(midAir.jump).toBeGreaterThan(0);

    // Swipe down mid-air -> enters fastDrop
    let s = runTransition(midAir, { type: 'duck' });
    expect(s.fastDrop).toBe(true);
    expect(s.duck).toBe(SLIDE_SECONDS);

    // While falling, duck duration stays preserved until touchdown!
    s = runStep(s, { type: 'idle' }, 1 / 60);
    expect(s.fastDrop).toBe(true);
    expect(s.duck).toBe(SLIDE_SECONDS);

    // Advance until touchdown
    let landedAt = -1;
    for (let i = 0; i < 30; i++) {
      const prev = s;
      s = runStep(s, { type: 'idle' }, 1 / 60);
      if (prev.fastDrop && !s.fastDrop) {
        landedAt = i;
        expect(s.landing).toBeCloseTo(0.13);
        expect(s.duck).toBe(SLIDE_SECONDS);
        expect(runSounds(prev, s)).toEqual([]); // No duplicate roll audio on touchdown
        expect(runAudioCues(prev, s)).toContainEqual({ key: 'lagoon-land' });
        break;
      }
    }
    expect(landedAt).toBeGreaterThanOrEqual(0);
    expect(validRun(s)).toBe(true);

    // After touchdown, the full roll counts down cleanly on the ground
    const next = runStep(s, { type: 'idle' }, 1 / 60);
    expect(next.duck).toBeLessThan(SLIDE_SECONDS);
  });

  it('triggers 50ms hitstop, damped shake (suppressed under reduced motion), GPU particle bursts, and canoe splash cues', () => {
    const m = computeTrackMetrics(390, 844);
    const base = createRun(runLevels[0], 771, false);
    const fx = createLagoonFxState(11);

    // Shell pickup spawns sparkle particles + popup
    const shellAfter: RunState = { ...base, shells: 2, score: 20 };
    stepLagoonFx(fx, base, shellAfter, 1 / 60, m, false);
    expect(fx.particles.particles.some(p => p.life > 0 && p.kind === 'sparkle')).toBe(true);
    expect(fx.popups.some(p => p.life > 0 && p.text === '+20')).toBe(true);

    // Bump triggers 50ms hitstop + screen shake + debris particles
    const canoeRow = { ...base.rows[0], z: 1.04, kind: 'moving-canoe' as const, lane: 1 };
    const bumped: RunState = {
      ...base,
      rows: [canoeRow, ...base.rows.slice(1)],
      lives: { ...base.lives, hit: 1, hearts: 2, invulnerable: 1.2 },
      bumps: 1,
      cooldown: 0.3,
    };
    stepLagoonFx(fx, base, bumped, 1 / 60, m, false);
    expect(fx.hitstop.remaining).toBeCloseTo(0.05);
    expect(fx.shake.remaining).toBeGreaterThan(0);
    expect(Math.abs(fx.shake.x) + Math.abs(fx.shake.y)).toBeGreaterThan(0);
    expect(fx.particles.particles.some(p => p.life > 0 && p.kind === 'debris')).toBe(true);
    expect(fx.particles.particles.some(p => p.life > 0 && p.kind === 'splash')).toBe(true);
    expect(runAudioCues(base, bumped)).toEqual([
      { key: 'lagoon-thump' },
      { key: 'lagoon-splash' },
    ]);

    // Consume hitstop: first 30ms stays frozen (0 sim dt), next 30ms yields 10ms sim dt
    expect(consumeLagoonHitstop(fx, 0.03)).toBe(0);
    expect(consumeLagoonHitstop(fx, 0.03)).toBeCloseTo(0.01);

    // Reduced motion suppresses camera shake cleanly
    const reducedFx = createLagoonFxState(11);
    stepLagoonFx(reducedFx, base, bumped, 1 / 60, m, true);
    expect(reducedFx.shake.x).toBe(0);
    expect(reducedFx.shake.y).toBe(0);
  });

  it('freezes a moving lateral/vertical camera on hitstop and snaps recycled rows and travel resets', () => {
    const s = createRun(runLevels[0], 771, false), fx = createLagoonFxState();
    fx.camX.value = .2; fx.camX.velocity = 1;
    fx.camY.value = .1; fx.camY.velocity = .5;
    fx.camZoom.value = .98; fx.camZoom.velocity = .1;
    fx.hitstop.remaining = .05;
    stepLagoonVisualFx(fx, { ...s, poseLane: 2, lane: 2, jump: .3 }, 1 / 120, fx.metrics, false);
    expect(fx.camX.value).toBe(.2); expect(fx.camY.value).toBe(.1); expect(fx.camZoom.value).toBe(.98);
    const next = runStep(s, { type: 'idle' }, 1 / 60);
    const mid = interpolatedRowZ(s, next, 0, .5);
    expect(mid).toBeGreaterThan(s.rows[0].z); expect(mid).toBeLessThan(next.rows[0].z);
    next.rows[0].serial++;
    expect(interpolatedRowZ(s, next, 0, 0)).toBe(next.rows[0].z);
    next.rows[0].serial = s.rows[0].serial; next.rows[0].z -= .6;
    expect(interpolatedRowZ(s, next, 0, .5)).toBe(next.rows[0].z);
    expect(interpolatedTravel({ ...s, travel: 4 }, next, .5)).toBe(next.travel);
  });

  it('derives teaching cue index directly from RunState without building pose arrays', () => {
    const s = createRun(runLevels[0], 1, false);
    const approaching: RunState = {
      ...s,
      learned: 0,
      rows: s.rows.map((r, i) => (i === 0 ? { ...r, z: 0.6, action: 'jump' } : r)),
    };
    expect(teachingCueIndex(approaching)).toBe(0);
    expect(teachingCueIndex({ ...approaching, learned: 1 })).toBe(-1);
    const learnState = createRun(runLevels.find(l => l.world === 'learn')!, 1, false);
    expect(teachingCueIndex(learnState)).toBe(-1);
  });
});

describe('RunBoard mounts ONE GPU GameCanvas with zero per-frame React re-renders', () => {
  it('mounts exactly one GameCanvas, preserves HUD/controls/touch layer, and skips React commits on steady frames', async () => {
    vi.useFakeTimers();
    const commits = vi.fn();
    const onTone = Object.assign(vi.fn(), { play: vi.fn() });

    await act(async () => {
      tree = create(
        <Profiler id="lagoon-skia" onRender={commits}>
          <RunBoard
            level={runLevels[0]}
            seed={771}
            active
            helper={false}
            outfit="explorer"
            onResult={() => {}}
            onTone={onTone}
            debug={false}
          />
        </Profiler>,
      );
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    const canvases = tree!.root.findAll(n => String(n.type) === 'GameCanvas');
    expect(canvases).toHaveLength(1);
    expect(canvases[0].props.testID).toBe('lagoon-skia-canvas');
    expect(tree!.root.findByProps({ testID: 'run-touch' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'run-top' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'run-chrome-bottom' })).toBeDefined();

    // Advance 20 live steady UI frames with zero React commits
    const baselineCommits = commits.mock.calls.length;
    for (let i = 1; i <= 20; i++) {
      await act(async () => {
        probe.frame!({
          timestamp: i * 16.67,
          timeSincePreviousFrame: 16.67,
          timeSinceFirstFrame: i * 16.67,
        });
      });
    }
    expect(probe.state!.value.travel).toBeGreaterThan(0.1);
    expect(commits).toHaveBeenCalledTimes(baselineCommits);
  });
});

describe('R1 review regressions: clearance agreement, zero-alloc draw, terminal FX & 120 Hz interpolation', () => {
  it('R1-1: keeps tall obstacles visually above normal jump apex (1.0u) and below boosted clearance (> 1.65u) across all lanes & viewports', () => {
    const viewports: [number, number][] = [
      [390, 844],
      [1024, 768],
      [852, 393],
    ];
    const tallKinds: HazardKind[] = ['rock', 'wall', 'canoe', 'moving-canoe'];
    const pal = resolveLagoonPalette('w1');
    const outfit = resolveRunnerOutfit('island');

    for (const [w, h] of viewports) {
      const m = computeTrackMetrics(w, h);
      for (const lane of [0, 1, 2]) {
        for (const kind of tallKinds) {
          const base = createRun(runLevels[0], 771, false);
          const row = {
            ...base.rows[0],
            z: 1,
            lane,
            second: -1,
            third: false,
            shellLane: (lane + 1) % 3,
            kind,
            secondKind: kind,
            surface: 'sand' as const,
            power: 'none' as const,
            shellTaken: 7,
          };
          const apexState: RunState = {
            ...base,
            lane,
            poseLane: lane,
            laneFrom: lane,
            jump: JUMP_SECONDS / 2,
            jumpDuration: JUMP_SECONDS,
            elevation: 0,
            kite: 0,
            rows: [row],
          };
          const boostedState: RunState = {
            ...apexState,
            jump: 0,
            elevation: 1.66,
          };

          // Engine contract check
          expect(rowSafe(apexState, row, true), `${w}x${h} lane=${lane} ${kind} normal jump`).toBe(false);
          expect(rowSafe(boostedState, row, true), `${w}x${h} lane=${lane} ${kind} boosted`).toBe(true);

          // Probe the actual opaque front and cap vertices at the contact plane.
          let obstacleMinY = Infinity;
          const fx = createLagoonFxState(7, w, h);
          const probeCtx: Draw2D = {
            save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, alpha() {}, clipRect() {},
            fillRect() {}, fillRRect() {}, strokeRRect() {}, fillLinearRect() {},
            fillCircle() {}, strokeCircle() {}, fillOval() {}, strokeLine() {}, drawImage() {}, fillPill() {}, fillText() {},
            fillPolygon(pts, color) {
              if (['#7C838E', '#A56840', '#269D99', '#E45E49', '#4EA168', '#C98A54'].includes(color)) {
                for (const p of pts) obstacleMinY = Math.min(obstacleMinY, p.y);
              }
            },
          };

          drawLagoon3DFrame(probeCtx, w, h, apexState, fx, pal, outfit, true);
          const feetNormalY = laneGroundY(m, lane) - verticalLiftPx(m, 1.0, lane);
          const feetBoostedY = laneGroundY(m, lane) - verticalLiftPx(m, 1.66, lane);
          const blockingTopY = tallObstacleTopY(m, 0, lane);

          expect(obstacleMinY, `${w}x${h} lane=${lane} ${kind} drew obstacle`).toBeLessThan(Infinity);
          // Smaller Y is higher on screen: normal jump feet MUST stay visually BELOW obstacle top!
          expect(feetNormalY, `${w}x${h} lane=${lane} ${kind} normal jump blocked`).toBeGreaterThan(blockingTopY + 10);
          expect(feetNormalY, `${w}x${h} lane=${lane} ${kind} normal jump below drawn top`).toBeGreaterThan(obstacleMinY + 10);
          // Boosted clearance (> 1.65u) MUST visually clear the drawn obstacle top (including moss/finial crests)!
          expect(feetBoostedY, `${w}x${h} lane=${lane} ${kind} boosted clears drawn top`).toBeLessThan(obstacleMinY);
        }
      }
    }
  });

  it('R1-2: performs zero fresh polygon, point, gradient, or metrics allocations during steady frames', () => {
    const pal = resolveLagoonPalette('w1');
    const outfit = resolveRunnerOutfit('island');
    const state = createRun(runLevels[0], 771, false);

    for (const [w, h] of [
      [390, 844],
      [1024, 768],
      [852, 393],
    ]) {
      const fx = createLagoonFxState(17, w, h);
      const seenPolys = new Set<readonly Point2D[]>();
      const seenPoints = new Set<Point2D>();
      const seenGrads = new Set<readonly string[]>();
      let newPolys = 0;
      let newPoints = 0;
      let newGrads = 0;
      let recording = false;

      const auditCtx: Draw2D = {
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        alpha() {},
        clipRect() {},
        fillRect() {},
        fillRRect() {},
        strokeRRect() {},
        fillLinearRect(_x, _y, _w, _h, _x0, _y0, _x1, _y1, colors) {
          if (recording) {
            if (!seenGrads.has(colors)) newGrads++;
          } else {
            seenGrads.add(colors);
          }
        },
        fillCircle() {},
        strokeCircle() {},
        fillOval() {},
        fillPolygon(pts) {
          if (recording) {
            if (!seenPolys.has(pts)) newPolys++;
            for (let i = 0; i < pts.length; i++) {
              if (!seenPoints.has(pts[i])) newPoints++;
            }
          } else {
            seenPolys.add(pts);
            for (let i = 0; i < pts.length; i++) seenPoints.add(pts[i]);
          }
        },
        strokeLine() {},
        drawImage() {},
        fillPill() {},
        fillText() {},
      };

      // Warmup frame 1 records reused buffers
      const metricsRef = fx.metrics;
      drawLagoon3DFrame(auditCtx, w, h, state, fx, pal, outfit, false);
      expect(seenPolys.size).toBeGreaterThan(0);
      expect(seenGrads.size).toBeGreaterThan(0);

      // Steady frames 2 and 3 must allocate ZERO new buffers/points/gradients/metrics
      recording = true;
      const next = runStep(state, { type: 'idle' }, 1 / 60);
      drawLagoon3DFrame(auditCtx, w, h, next, fx, pal, outfit, false, state, 0.5);
      drawLagoon3DFrame(auditCtx, w, h, next, fx, pal, outfit, false, state, 1);

      expect(fx.metrics).toBe(metricsRef);
      expect(newPolys, `${w}x${h} fresh polygon arrays`).toBe(0);
      expect(newPoints, `${w}x${h} fresh point objects`).toBe(0);
      expect(newGrads, `${w}x${h} fresh gradient arrays`).toBe(0);
    }
  });

  it('keeps the complete draw call graph free of object/array construction and allocating collection methods', () => {
    const req = createRequire(import.meta.url);
    const parser = req('@babel/parser') as { parse(source: string, options: object): { program: { body: AstNode[] } } };
    type AstNode = { type: string; name?: string; id?: AstNode; declaration?: AstNode; callee?: AstNode; property?: AstNode; [key: string]: unknown };
    const functions = new Map<string, AstNode>();
    for (const name of ['skiaTrackDraw', 'engine', 'surface']) {
      const source = readFileSync(fileURLToPath(new URL(`../src/arcade/games/lagoon-run/${name}.ts`, import.meta.url)), 'utf8');
      for (const entry of parser.parse(source, { sourceType: 'module', plugins: ['typescript'] }).program.body) {
        const node = entry.type === 'ExportNamedDeclaration' ? entry.declaration : entry;
        if (node?.type === 'FunctionDeclaration' && node.id?.name) functions.set(node.id.name, node);
      }
    }
    const visited = new Set<string>();
    const visitFunction = (name: string) => {
      if (visited.has(name) || !functions.has(name)) return;
      visited.add(name);
      const walk = (node: AstNode) => {
        expect(['ObjectExpression', 'ArrayExpression', 'NewExpression'].includes(node.type), `${name}: ${node.type}`).toBe(false);
        if (node.type === 'CallExpression') {
          const callee = node.callee;
          if (callee?.type === 'Identifier' && callee.name) visitFunction(callee.name);
          if (callee?.type === 'MemberExpression') expect(['map', 'filter', 'slice', 'sort', 'concat', 'from'].includes(callee.property?.name ?? ''), `${name}: allocating method`).toBe(false);
        }
        for (const value of Object.values(node)) {
          if (Array.isArray(value)) for (const child of value) { if (child?.type) walk(child as AstNode); }
          else if (value && typeof value === 'object' && 'type' in value) walk(value as AstNode);
        }
      };
      walk(functions.get(name)!);
    };
    visitFunction('drawLagoon3DFrame');
    expect(visited.has('shellHeight')).toBe(true);
    expect(visited.has('worldQuad')).toBe(true);
    expect(visited.size).toBeGreaterThan(20);
  });

  it('R1-3: continues bounded crash particles, hitstop, shake & redraws during final-hit delay while onResult fires once', async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    await act(async () => {
      tree = create(
        <RunBoard
          level={runLevels[0]}
          seed={771}
          active
          helper={false}
          outfit="island"
          onResult={onResult}
          onTone={() => {}}
          debug={false}
        />,
      );
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    // Position a fatal last-heart collision with a rock at z = 0.999
    const current = probe.state!.value;
    const fatalState: RunState = {
      ...current,
      learned: 7,
      lane: 1,
      poseLane: 1,
      laneFrom: 1,
      lives: { ...current.lives, hearts: 1, invulnerable: 0 },
      rows: current.rows.map((r, i) =>
        i === 0
          ? { ...r, z: 0.999, kind: 'rock', lane: 1, second: -1, third: false, passed: false, surface: 'sand', power: 'none' }
          : { ...r, z: -4 },
      ),
    };
    probe.state!.set(fatalState);

    // Frame 1: triggers final collision -> status becomes 'stumbled', hitstop=0.05, shake>0, particles active
    await act(async () => {
      probe.frame!({ timestamp: 17, timeSincePreviousFrame: 17, timeSinceFirstFrame: 17 });
    });
    expect(probe.state!.value.status).toBe('stumbled');
    const fx = probe.fx!.value;
    const initialHitstop = fx.hitstop.remaining;
    const initialShake = fx.shake.remaining;
    const activeParticle = fx.particles.particles.find(p => p.life > 0)!;
    expect(activeParticle).toBeDefined();
    const initialLife = activeParticle.life;
    const initialX = activeParticle.x;
    const tickAfterCrash = (probe.lastCanvasProps!.frameTick as { value: number }).value;
    const frozenTravel = probe.state!.value.travel;

    // Subsequent 12 frames during the 320ms result delay: FX progress, simulation stays stopped!
    for (let i = 2; i <= 13; i++) {
      await act(async () => {
        probe.frame!({ timestamp: i * 17, timeSincePreviousFrame: 17, timeSinceFirstFrame: i * 17 });
      });
    }
    expect(fx.hitstop.remaining).toBeLessThan(initialHitstop);
    expect(fx.hitstop.remaining).toBe(0);
    expect(fx.shake.remaining).toBeLessThan(initialShake);
    expect(activeParticle.life).toBeLessThan(initialLife);
    expect(activeParticle.x).not.toBe(initialX);
    expect((probe.lastCanvasProps!.frameTick as { value: number }).value).toBeGreaterThan(tickAfterCrash + 6);
    expect(probe.state!.value.travel).toBe(frozenTravel);

    // Advance past 320ms delay -> onResult fires strictly ONCE
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(onResult).toHaveBeenCalledTimes(1);

    // Pausing shuts down the frame callback cleanly
    await act(async () => {
      tree!.update(
        <RunBoard
          level={runLevels[0]}
          seed={771}
          active={false}
          helper={false}
          outfit="island"
          onResult={onResult}
          onTone={() => {}}
          debug={false}
        />,
      );
    });
    expect(probe.frameActive).toHaveBeenLastCalledWith(false);
  });

  it('R1-4: interpolates obstacle & world positions smoothly at 120 Hz and freezes world motion during hitstop', async () => {
    vi.useFakeTimers();
    await act(async () => {
      tree = create(
        <RunBoard
          level={runLevels[0]}
          seed={771}
          active
          helper={false}
          outfit="island"
          onResult={() => {}}
          onTone={() => {}}
          debug={false}
        />,
      );
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    // Place a single rock approaching at z = 0.20 in lane 0 so we can measure its drawn X each 120 Hz frame
    const s0 = probe.state!.value;
    probe.state!.set({
      ...s0,
      rows: s0.rows.map((r, i) =>
        i === 0
          ? { ...r, z: 0.2, kind: 'rock', lane: 0, second: -1, third: false, surface: 'sand', power: 'none', shellTaken: 7 }
          : { ...r, z: -4 },
      ),
    });

    const drawFn = probe.lastCanvasProps!.draw as (ctx: Draw2D, w: number, h: number) => void;
    const captureRockX = () => {
      let rockX = NaN;
      const ctx: Draw2D = {
        save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, alpha() {}, clipRect() {},
        fillRect() {}, fillRRect() {}, strokeRRect() {}, fillLinearRect() {},
        fillCircle() {}, strokeCircle() {}, fillOval() {},
        fillPolygon(pts, color) {
          if (color === '#7C838E' && Number.isNaN(rockX)) rockX = pts[0].x;
        },
        strokeLine() {}, drawImage() {}, fillPill() {}, fillText() {},
      };
      drawFn(ctx, 390, 844);
      return rockX;
    };

    // Advance 8 frames at 120 Hz (8.333 ms per frame)
    const xs: number[] = [];
    for (let i = 1; i <= 8; i++) {
      await act(async () => {
        probe.frame!({
          timestamp: i * (1000 / 120),
          timeSincePreviousFrame: 1000 / 120,
          timeSinceFirstFrame: i * (1000 / 120),
        });
      });
      xs.push(captureRockX());
    }

    // Starting after the first 60 Hz step (index 1), every single 120 Hz frame MUST advance strictly monotonically!
    for (let i = 2; i < xs.length; i++) {
      expect(xs[i], `120Hz frame ${i} (${xs.map(v => v.toFixed(2)).join(', ')})`).toBeLessThan(xs[i - 1]);
    }

    // During 50ms hitstop, world obstacle X MUST stay completely stationary across consecutive 120 Hz frames!
    probe.fx!.value.hitstop.remaining = 0.05;
    const frozenXs: number[] = [];
    for (let i = 9; i <= 12; i++) {
      await act(async () => {
        probe.frame!({
          timestamp: i * (1000 / 120),
          timeSincePreviousFrame: 1000 / 120,
          timeSinceFirstFrame: i * (1000 / 120),
        });
      });
      frozenXs.push(captureRockX());
    }
    expect(frozenXs[1]).toBeCloseTo(frozenXs[0], 6);
    expect(frozenXs[2]).toBeCloseTo(frozenXs[0], 6);
  });
});
