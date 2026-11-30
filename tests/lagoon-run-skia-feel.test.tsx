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
  tallObstacleTopY,
  trackZToX,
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

const { RunBoard } = await import('../src/arcade/games/scrolling/Board');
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
            rows: [row, ...base.rows.slice(1).map(r => ({ ...r, z: -4 }))],
          };
          const boostedState: RunState = {
            ...apexState,
            jump: 0,
            elevation: 1.66,
          };

          // Engine contract check
          expect(rowSafe(apexState, row, true), `${w}x${h} lane=${lane} ${kind} normal jump`).toBe(false);
          expect(rowSafe(boostedState, row, true), `${w}x${h} lane=${lane} ${kind} boosted`).toBe(true);

          // Probe actual Draw2D obstacle top Y emitted near runnerX at z=1
          let obstacleMinY = Infinity;
          let inObstacleRegion = false;
          const fx = createLagoonFxState(7, w, h);
          const runnerX = m.runnerX;
          const recordY = (x: number, y: number) => {
            if (x >= runnerX - 35 && x <= runnerX + 120 && y < m.trackBottom && y > m.horizonY - 60) {
              if (inObstacleRegion) obstacleMinY = Math.min(obstacleMinY, y);
            }
          };
          const probeCtx: Draw2D = {
            save() {},
            restore() {},
            translate() {},
            rotate() {},
            scale() {},
            alpha() {},
            clipRect() {},
            fillRect(x, y, rw, _rh, color) {
              if (color === '#A56840' || color === '#E85E47') {
                inObstacleRegion = true;
                recordY(x + rw / 2, y);
                inObstacleRegion = false;
              }
            },
            fillRRect(x, y, rw, _rh, _r, color) {
              if (color === '#A56840' || color === '#C98A54') {
                inObstacleRegion = true;
                recordY(x + rw / 2, y);
                inObstacleRegion = false;
              }
            },
            strokeRRect() {},
            fillLinearRect() {},
            fillCircle() {},
            strokeCircle() {},
            fillOval(x, y, ow, _oh, color) {
              if (color === '#4EA168') {
                inObstacleRegion = true;
                recordY(x + ow / 2, y);
                inObstacleRegion = false;
              }
            },
            fillPolygon(pts: readonly Point2D[], color: string) {
              if (color === '#7C838E' || color === '#FFF3D4' || color === '#F4DFB0') {
                inObstacleRegion = true;
                for (const p of pts) recordY(p.x, p.y);
                inObstacleRegion = false;
              }
            },
            strokeLine() {},
            drawImage() {},
            fillPill() {},
            fillText() {},
          };

          drawLagoon2DFrame(probeCtx, w, h, apexState, fx, pal, outfit, true);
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
      drawLagoon2DFrame(auditCtx, w, h, state, fx, pal, outfit, false);
      expect(seenPolys.size).toBeGreaterThan(0);
      expect(seenGrads.size).toBeGreaterThan(0);

      // Steady frames 2 and 3 must allocate ZERO new buffers/points/gradients/metrics
      recording = true;
      const next = runStep(state, { type: 'idle' }, 1 / 60);
      drawLagoon2DFrame(auditCtx, w, h, next, fx, pal, outfit, false, state, 0.5);
      drawLagoon2DFrame(auditCtx, w, h, next, fx, pal, outfit, false, state, 1);

      expect(fx.metrics).toBe(metricsRef);
      expect(newPolys, `${w}x${h} fresh polygon arrays`).toBe(0);
      expect(newPoints, `${w}x${h} fresh point objects`).toBe(0);
      expect(newGrads, `${w}x${h} fresh gradient arrays`).toBe(0);
    }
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
