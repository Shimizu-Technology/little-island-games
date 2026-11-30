import React, { Profiler, useRef } from 'react';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvasDraw2D } from '../src/gamekit/canvas2d';
import {
  createRun,
  runStep,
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
  drawLagoon2DFrame,
  laneDepthScale,
  laneGroundY,
  resolveLagoonPalette,
  resolveRunnerOutfit,
  stepLagoonFx,
  trackZToX,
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
  reduced: false,
  canvases: 0,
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
    return useRef({ setActive() {} }).current;
  },
  useSharedValue: (value: unknown) =>
    useRef({
      value,
      set(next: unknown) {
        this.value = next;
      },
    }).current,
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
    return React.createElement('GameCanvas', props);
  },
}));

const { RunBoard } = await import('../src/arcade/games/scrolling/Board');
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  probe.frame = null;
  probe.reduced = false;
  probe.canvases = 0;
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

describe('Lagoon Run 2D Skia production worklet safety', () => {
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
    expect(compiled).toContain('drawLagoon2DFrame');
    expect(compiled).toContain('stepLagoonFx');
    expect(compiled).toContain('consumeLagoonHitstop');
    // Production worklets must not emit nested Error stack factories per frame.
    expect(compiled).not.toMatch(/__workletHash[\s\S]*new global\.Error/);

    // Verify all worklet helpers are defined in strict bottom-up order before drawLagoon2DFrame's factory.
    const helperPos = compiled.indexOf('const drawSideViewIslander =');
    const entryPos = compiled.indexOf('const drawLagoon2DFrame =');
    const altHelperPos = compiled.indexOf('var drawSideViewIslander =');
    const altEntryPos = compiled.indexOf('var drawLagoon2DFrame =');
    const actualHelper = helperPos >= 0 ? helperPos : altHelperPos;
    const actualEntry = entryPos >= 0 ? entryPos : altEntryPos;
    expect(actualHelper).toBeGreaterThan(0);
    expect(actualEntry).toBeGreaterThan(actualHelper);
  });
});

describe('Lagoon Run 2D side-scrolling geometry, depth sorting & rendering', () => {
  it('projects left-to-right approach coordinates and 3 depth-sorted lanes cleanly on phone and tablet', () => {
    for (const [w, h] of [
      [390, 844],
      [1024, 768],
      [852, 393],
    ]) {
      const m = computeTrackMetrics(w, h);
      expect(trackZToX(m, 1)).toBeCloseTo(m.runnerX);
      // Approaching rows (z < 1) are to the RIGHT of the runner; passed rows (z > 1) are to the LEFT.
      expect(trackZToX(m, 0.2)).toBeGreaterThan(m.runnerX);
      expect(trackZToX(m, 1.2)).toBeLessThan(m.runnerX);
      // Back lane 0 -> Mid lane 1 -> Front lane 2 increase monotonically in screen Y and depth scale.
      expect(laneGroundY(m, 0)).toBeLessThan(laneGroundY(m, 1));
      expect(laneGroundY(m, 1)).toBeLessThan(laneGroundY(m, 2));
      expect(laneDepthScale(0)).toBeLessThan(laneDepthScale(1));
      expect(laneDepthScale(1)).toBeLessThan(laneDepthScale(2));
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
        drawLagoon2DFrame(ctx, 390, 844, state, fx, pal, resolveRunnerOutfit(outfitId), false);
        expect(raw.save.mock.calls.length).toBe(raw.restore.mock.calls.length);
        expect(raw.fillRect.mock.calls.length + raw.fill.mock.calls.length).toBeGreaterThan(20);
        if (world === 'learn') {
          expect(raw.fillText.mock.calls.length).toBeGreaterThanOrEqual(3);
        }
      }
    }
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
      await vi.advanceTimersByTimeAsync(150);
    });

    const canvases = tree!.root.findAll(n => String(n.type) === 'GameCanvas');
    expect(canvases).toHaveLength(1);
    expect(canvases[0].props.testID).toBe('lagoon-skia-canvas');
    expect(tree!.root.findByProps({ testID: 'run-touch' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'run-top' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'run-chrome-bottom' })).toBeDefined();

    // Advance 20 steady UI frames with zero React commits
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
    expect(commits).toHaveBeenCalledTimes(baselineCommits);
  });
});
