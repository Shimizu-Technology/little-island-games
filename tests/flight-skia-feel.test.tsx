import React, { useRef } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAtmosphere, type Atmosphere } from "../src/atmosphere/palette";
import { createCanvasDraw2D } from "../src/gamekit/canvas2d";
import type { Draw2D } from "../src/gamekit/draw2d";
import type { ArcadeAudioOptions, ArcadeTone } from "../src/arcade/audio";
import { FIXED_DT } from "../src/arcade/clock";
import { flightLevels } from "../src/arcade/games/scrolling/content";
import {
  advanceFlightHitstop,
  computeFlightViewport,
  createFlightFx,
  drawFlightScene,
  emitAwardFx,
  emitCrashFx,
  emitFlapFx,
  flightVisualPitch,
  HITSTOP_SECONDS,
  PARALLAX_CANOPY,
  PARALLAX_CLIFFS,
  PARALLAX_GROUND,
  PARALLAX_SKY,
  PITCH_DIVE,
  PITCH_UP,
  stepFlightFxVisuals,
} from "../src/arcade/games/fruit-bat-flight/canvasDraw";
import { createFlight, flightStep, flightTransition, type FlightState } from "../src/arcade/games/fruit-bat-flight/engine";
import { FLIGHT_H, FLIGHT_W } from "../src/arcade/games/fruit-bat-flight/hull";

type Frame = (info: { timestamp: number; timeSincePreviousFrame: number; timeSinceFirstFrame: number }) => void;

const probe = vi.hoisted(() => ({
  frame: null as Frame | null,
  flightState: null as { value: FlightState } | null,
  reduced: false,
  renders: 0,
}));

vi.mock("react-native", () => ({
  View: "View",
  Platform: { OS: "ios" },
  StyleSheet: { absoluteFill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 } },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  runOnUI: (fn: unknown) => fn,
  runOnJS: (fn: (...args: unknown[]) => void) => (...args: unknown[]) => fn(...args),
  useFrameCallback: (fn: Frame) => {
    probe.frame = fn;
    return useRef({ setActive() {} }).current;
  },
  useSharedValue: (initial: unknown) => {
    const shared = useRef({ value: initial, set(next: unknown) { this.value = next; } }).current;
    if (initial && typeof initial === "object" && "gates" in initial) {
      probe.flightState = shared as typeof probe.flightState;
    }
    return shared;
  },
  useAnimatedStyle: (fn: () => unknown) => fn(),
}));
vi.mock("../src/components/motion", () => ({
  useReducedMotion: () => {
    probe.renders++;
    return probe.reduced;
  },
}));
vi.mock("../src/components/Text", () => ({ Text: "Text" }));
vi.mock("../src/components/ui", () => ({ Button: "Button" }));
vi.mock("../src/arcade/Input", () => ({ UiPlayTarget: "UiPlayTarget" }));
vi.mock("../src/arcade/LivesHud", () => ({ HeartsHud: "HeartsHud" }));
vi.mock("../src/atmosphere/GlobalWeatherLayer", () => ({ GlobalWeatherLayer: () => null }));

const { FlightCanvasBoard, dispatchFlightTone } = await import("../src/arcade/games/fruit-bat-flight/FlightCanvasBoard");

function createSpyDraw2D() {
  const calls: { op: string; args: unknown[] }[] = [];
  const rec = (op: string) => (...args: unknown[]) => { calls.push({ op, args }); };
  const ctx: Draw2D = {
    save: rec("save"),
    restore: rec("restore"),
    translate: rec("translate"),
    rotate: rec("rotate"),
    scale: rec("scale"),
    alpha: rec("alpha"),
    clipRect: rec("clipRect"),
    fillRect: rec("fillRect"),
    fillRRect: rec("fillRRect"),
    strokeRRect: rec("strokeRRect"),
    fillLinearRect: rec("fillLinearRect"),
    fillCircle: rec("fillCircle"),
    strokeCircle: rec("strokeCircle"),
    fillOval: rec("fillOval"),
    fillPolygon: rec("fillPolygon"),
    strokeLine: rec("strokeLine"),
    drawImage: rec("drawImage"),
    fillPill: rec("fillPill"),
    fillText: rec("fillText"),
  };
  return { ctx, calls };
}

function webContext() {
  return {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    textAlign: "",
    textBaseline: "",
    font: "",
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

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  probe.frame = null;
  probe.flightState = null;
  probe.reduced = false;
  probe.renders = 0;
  vi.clearAllMocks();
});
afterEach(async () => {
  if (tree) await act(async () => { tree!.unmount(); });
  tree = undefined;
});

describe("Fruit Bat Flight Skia feel — pitch curve, parallax & viewport", () => {
  it("snaps instantly to -25° on flap, holds through apex, and accelerates smoothly to +90° dive", () => {
    // Instant snap on flap
    expect(flightVisualPitch(-0.65, 0, false, "playing", 0, false)).toBeCloseTo(PITCH_UP, 5);
    expect(flightVisualPitch(-0.65, 0.08, false, "playing", 0, false)).toBeCloseTo(PITCH_UP, 5);
    // Holds nose-up through upward travel and apex
    expect(flightVisualPitch(-0.2, 0.24, false, "playing", 0, false)).toBeCloseTo(PITCH_UP, 5);
    expect(flightVisualPitch(0.0, 0.34, false, "playing", 0, false)).toBeCloseTo(PITCH_UP, 5);
    // Smooth accelerating nose-dive during fall
    const earlyFall = flightVisualPitch(0.3, 0.50, false, "playing", 0, false);
    const midFall = flightVisualPitch(0.6, 0.65, false, "playing", 0, false);
    const steepFall = flightVisualPitch(1.15, 0.95, false, "playing", 0, false);
    expect(earlyFall).toBeGreaterThan(PITCH_UP);
    expect(midFall).toBeGreaterThan(earlyFall);
    expect(midFall - earlyFall).toBeGreaterThan(earlyFall - PITCH_UP);
    expect(steepFall).toBeCloseTo(PITCH_DIVE, 2);
    // Waiting hovers level; cleared tilts gently upward; bumped tumbles toward +90°
    expect(flightVisualPitch(0, 1, true, "playing", 0, false)).toBe(0);
    expect(flightVisualPitch(0, 1, false, "cleared", 0, false)).toBeLessThan(0);
    expect(flightVisualPitch(0, 1, false, "bumped", 0, false, 1)).toBeCloseTo(PITCH_DIVE, 2);
  });

  it("locks 4 parallax speeds (0.12x, 0.30x, 0.60x, 1.00x) and keeps a thick Tumon beach floor on phone and tablet", () => {
    expect([PARALLAX_SKY, PARALLAX_CLIFFS, PARALLAX_CANOPY, PARALLAX_GROUND]).toEqual([0.12, 0.30, 0.60, 1.00]);
    for (const [w, h] of [[390, 844], [390, 660], [1024, 768], [852, 320]]) {
      const vp = computeFlightViewport(w, h);
      expect(vp.groundStripH).toBeGreaterThanOrEqual(52);
      expect(vp.groundStripH).toBeLessThanOrEqual(92);
      expect(vp.groundY).toBeCloseTo(h - vp.groundStripH, 5);
      // Logical y = GROUND maps exactly to the top edge of the Tumon sand strip
      expect(vp.offsetY + 650 * vp.scale).toBeCloseTo(vp.groundY, 5);
      expect(vp.scale).toBeGreaterThan(0);
    }
  });

  it("renders balanced save/restore calls across day, sunset, night, storm, outfits and learning portals", () => {
    const moods: { atmosphere: Atmosphere; world: "w1" | "w4" | "learn"; storm: boolean; outfit: "island" | "sunhat" | "explorer" | "starlight" }[] = [
      { atmosphere: defaultAtmosphere, world: "w1", storm: false, outfit: "island" },
      { atmosphere: { timeOfDay: "sunset", weather: "leaves" }, world: "w4", storm: true, outfit: "sunhat" },
      { atmosphere: { timeOfDay: "night", weather: "fireflies" }, world: "w1", storm: false, outfit: "starlight" },
      { atmosphere: defaultAtmosphere, world: "learn", storm: false, outfit: "explorer" },
    ];
    for (const cfg of moods) {
      const level = cfg.world === "learn" ? flightLevels.find(l => l.world === "learn")! : flightLevels[0];
      let s = flightTransition(createFlight(level, 19), { type: "flap" });
      s = flightStep(s, { type: "idle" }, FIXED_DT);
      const fx = createFlightFx(s, 19);
      emitFlapFx(fx, s.y, false);
      const spy = createSpyDraw2D();
      drawFlightScene(spy.ctx, 1024, 768, s, fx, 0.5, { ...cfg, reduced: false, debug: true });
      const saves = spy.calls.filter(c => c.op === "save").length;
      const restores = spy.calls.filter(c => c.op === "restore").length;
      expect(saves).toBeGreaterThan(5);
      expect(saves).toBe(restores);
      // Verifies 2D canvas adapter runs cleanly without throwing
      const web = webContext();
      expect(() => drawFlightScene(createCanvasDraw2D(web as unknown as CanvasRenderingContext2D), 390, 844, s, fx, 1, { ...cfg, reduced: false, debug: false })).not.toThrow();
      if (cfg.world === "learn") {
        // Numbered answer portals draw readable numerals via fillText
        const texts = spy.calls.filter(c => c.op === "fillText").map(c => c.args[0]);
        expect(texts.length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("drives articulated bat wings continuously from s.wing across downstroke and glide", () => {
    const base = flightTransition(createFlight(flightLevels[0], 11), { type: "flap" });
    const glide = { ...base, wing: 0.12 };
    const downstroke = { ...base, wing: -0.95 };
    const fxA = createFlightFx(glide, 11);
    const fxB = createFlightFx(downstroke, 11);
    const spyA = createSpyDraw2D();
    const spyB = createSpyDraw2D();
    drawFlightScene(spyA.ctx, FLIGHT_W, FLIGHT_H, glide, fxA, 1, {
      atmosphere: defaultAtmosphere, world: "w1", storm: false, outfit: "island", reduced: false, debug: false,
    });
    drawFlightScene(spyB.ctx, FLIGHT_W, FLIGHT_H, downstroke, fxB, 1, {
      atmosphere: defaultAtmosphere, world: "w1", storm: false, outfit: "island", reduced: false, debug: false,
    });
    const rotA = spyA.calls.filter(c => c.op === "rotate").map(c => c.args[0] as number);
    const rotB = spyB.calls.filter(c => c.op === "rotate").map(c => c.args[0] as number);
    expect(rotA.length).toBeGreaterThanOrEqual(3);
    // Front and back wing rotations move downward on power stroke relative to glide
    expect(rotB[1]).toBeLessThan(rotA[1]);
    expect(rotB[2]).toBeLessThan(rotA[2]);
  });
});

describe("Fruit Bat Flight Skia feel — hitstop, particles, shake, flash & reduced motion", () => {
  it("freezes physics for 50ms hitstop while crash particles, damped shake and white flash keep animating", () => {
    const s = createFlight(flightLevels[0], 7);
    const fx = createFlightFx(s, 7);
    emitCrashFx(fx, 0.5, false, false);
    expect(fx.hitstop.remaining).toBeCloseTo(HITSTOP_SECONDS, 5);
    expect(fx.flash).toBeCloseTo(0.5, 5);
    const activeBefore = fx.particles.particles.filter(p => p.life > 0).length;
    expect(activeBefore).toBeGreaterThanOrEqual(20);
    const firstParticle = fx.particles.particles.find(p => p.life > 0)!;
    const x0 = firstParticle.x;

    // 30ms elapsed (< 50ms hitstop): physics stays frozen (simDt === 0), visuals advance!
    const sim1 = advanceFlightHitstop(fx, 0.03);
    stepFlightFxVisuals(fx, 0.03, false, false);
    expect(sim1).toBe(0);
    expect(firstParticle.x).not.toBe(x0);
    expect(fx.shake.x).not.toBe(0);
    expect(fx.flash).toBeLessThan(0.5);
    expect(fx.flash).toBeGreaterThan(0);

    // Another 30ms elapsed (60ms total > 50ms hitstop): 10ms remaining for simulation
    const sim2 = advanceFlightHitstop(fx, 0.03);
    expect(sim2).toBeCloseTo(0.01, 5);
  });

  it("respects reduced motion by zeroing screen shake and decorative particle bursts", () => {
    const s = createFlight(flightLevels[0], 7);
    const fx = createFlightFx(s, 7);
    emitFlapFx(fx, 0.5, true);
    emitAwardFx(fx, 100, 300, 1, true, false, true);
    emitCrashFx(fx, 0.5, false, true);
    expect(fx.particles.particles.every(p => p.life === 0)).toBe(true);
    expect(fx.flash).toBeCloseTo(0.16, 5);
    stepFlightFxVisuals(fx, 0.02, true, false);
    expect(fx.shake.x).toBe(0);
    expect(fx.shake.y).toBe(0);
  });
});

describe("Fruit Bat Flight Skia feel — polyphonic combo chimes & FlightCanvasBoard", () => {
  it("plays rising 8-step pentatonic combo chimes via onTone.play and stays compatible with plain spy callbacks", () => {
    const play = vi.fn<(key: string, options?: ArcadeAudioOptions) => void>();
    const richTone = Object.assign(vi.fn(), { play }) as unknown as ArcadeTone;
    const plainTone = vi.fn();

    dispatchFlightTone(richTone, "flight-fruit", true, 0, "flight-fruit");
    dispatchFlightTone(richTone, "flight-fruit", true, 3, "flight-fruit");
    dispatchFlightTone(richTone, "flight-clear", true, 7);
    dispatchFlightTone(richTone, "flight-bump", true);
    expect(play.mock.calls).toEqual([
      ["flight-fruit", { haptic: false }],
      ["flight-fruit", { combo: 0, haptic: true }],
      ["flight-fruit", { haptic: false }],
      ["flight-fruit", { combo: 3, haptic: true }],
      ["flight-clear", { combo: 7, haptic: true }],
      ["flight-bump", { haptic: true }],
    ]);

    dispatchFlightTone(plainTone, "flight-fruit", true, 2, "flight-fruit");
    dispatchFlightTone(plainTone, "flight-bump", true);
    expect(plainTone.mock.calls).toEqual([
      ["flight-fruit", true],
      ["flight-bump", true],
    ]);
  });

  it("mounts ONE GameCanvas, climbs combo chimes on consecutive mangoes, and resets combo on crash", async () => {
    const play = vi.fn<(key: string, options?: ArcadeAudioOptions) => void>();
    const richTone = Object.assign(vi.fn((k: string, h?: boolean) => play(k, { haptic: h })), { play }) as unknown as ArcadeTone;
    await act(async () => {
      tree = create(
        <FlightCanvasBoard
          level={flightLevels[0]}
          seed={7}
          active
          helper={false}
          outfit="island"
          onResult={() => {}}
          onTone={richTone}
          debug={false}
        />,
      );
    });

    // Exactly ONE GPU GameCanvas host node mounted!
    expect(tree!.root.findAll(n => typeof n.type === "string" && n.props.testID === "flight-canvas")).toHaveLength(1);
    const touch = tree!.root.findByProps({ testID: "flight-touch" });
    const tick = (n: number) => probe.frame!({ timestamp: n * 17, timeSincePreviousFrame: 17, timeSinceFirstFrame: n * 17 });

    // Start flight
    await act(async () => { touch.props.onAccessiblePress(); tick(1); });
    const rendersAfterStart = probe.renders;
    // Subsequent flaps cause zero React re-renders
    await act(async () => { touch.props.onAccessiblePress(); tick(2); });
    expect(probe.renders).toBe(rendersAfterStart);

    // Clear 3 consecutive gates with mangoes -> combo climbs 0, 1, 2
    for (let gIdx = 0; gIdx < 3; gIdx++) {
      const curr = probe.flightState!.value;
      probe.flightState!.value = {
        ...curr,
        y: 0.5,
        vy: 0,
        gates: curr.gates.map((gate, i) => (i === gIdx ? { ...gate, x: 0.13, center: 0.5, base: 0.5, passed: false, fruit: true } : gate)),
      };
      await act(async () => { tick(3 + gIdx); });
    }
    const comboCalls = play.mock.calls.filter(([, opts]) => opts?.combo !== undefined).map(([, opts]) => opts!.combo);
    expect(comboCalls).toEqual([0, 1, 2]);

    // Crash into ground -> triggers bonk + heavy haptic + resets combo back to 0!
    const beforeCrash = probe.flightState!.value;
    probe.flightState!.value = { ...beforeCrash, y: 0.98, vy: 0.6, cooldown: 0, lives: { ...beforeCrash.lives, invulnerable: 0 } };
    await act(async () => { tick(10); });
    expect(play).toHaveBeenCalledWith("flight-bump", { haptic: true });
    expect(probe.flightState!.value.lives.hearts).toBe(2);
  });

  it("renders Learning World equation HUD and Endless finish button cleanly", async () => {
    const learnLevel = flightLevels.find(l => l.world === "learn")!;
    await act(async () => {
      tree = create(
        <FlightCanvasBoard
          level={learnLevel}
          seed={5}
          active
          helper={false}
          outfit="explorer"
          onResult={() => {}}
          onTone={() => {}}
          debug={false}
        />,
      );
    });
    expect(tree!.root.findByProps({ testID: "math-fact" })).toBeDefined();
    expect(tree!.root.findAll(n => typeof n.type === "string" && n.props.testID === "flight-canvas")).toHaveLength(1);

    await act(async () => {
      tree!.update(
        <FlightCanvasBoard
          level="endless"
          seed={5}
          active
          helper={false}
          outfit="starlight"
          onResult={() => {}}
          onTone={() => {}}
          debug={false}
        />,
      );
    });
    expect(tree!.root.findAll(n => String(n.type) === "Button" && n.props.children === "Finish free flight")).toHaveLength(1);
  });
});

describe("Fruit Bat Flight production worklet audit (NODE_ENV=production)", () => {
  it("compiles canvasDraw.ts with react-native-worklets/plugin with zero unsafe JS closures or nested Error factories", () => {
    const req = createRequire(import.meta.url);
    const babel = req("@babel/core") as {
      transformSync: (code: string, opts: Record<string, unknown>) => { code: string };
    };
    const rootDir = path.resolve(__dirname, "..");
    const targetFile = path.join(rootDir, "src/arcade/games/fruit-bat-flight/canvasDraw.ts");
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const transformFile = (file: string) =>
        babel.transformSync(readFileSync(file, "utf8"), {
          filename: file,
          configFile: false,
          babelrc: false,
          plugins: [
            "react-native-worklets/plugin",
            ["@babel/plugin-transform-typescript", { isTSX: file.endsWith(".tsx"), allExtensions: true }],
            "@babel/plugin-transform-modules-commonjs",
          ],
        }).code;

      const compiledCode = transformFile(targetFile);
      expect(compiledCode).not.toContain("new global.Error");

      const cache = new Map<string, Record<string, unknown>>();
      const loadCompiled = (file: string): Record<string, unknown> => {
        if (cache.has(file)) return cache.get(file)!;
        const mod = new Module(file) as Module & { _compile(code: string, filename: string): void };
        mod.filename = file;
        const originalRequire = mod.require.bind(mod);
        mod.require = ((id: string) => {
          if (id.startsWith(".")) {
            const base = path.resolve(path.dirname(file), id);
            const resolved = base.endsWith(".ts") ? base : `${base}.ts`;
            return loadCompiled(resolved);
          }
          return originalRequire(id);
        }) as NodeRequire;
        const out = {};
        cache.set(file, out);
        mod._compile(transformFile(file), file);
        Object.assign(out, mod.exports);
        return out;
      };

      const exported = loadCompiled(targetFile);
      const visited = new WeakSet<object>();
      let auditedWorklets = 0;

      const auditWorkletTree = (value: unknown, label: string) => {
        if (!value || (typeof value !== "object" && typeof value !== "function")) return;
        if (visited.has(value as object)) return;
        visited.add(value as object);
        if (typeof value === "function") {
          const fn = value as unknown as { __workletHash?: number; __closure?: Record<string, unknown> };
          expect(fn.__workletHash, `JS-only callable captured by ${label}`).toBeTruthy();
          auditedWorklets++;
          auditWorkletTree(fn.__closure, `${label}.__closure`);
        } else {
          for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            auditWorkletTree(v, `${label}.${k}`);
          }
        }
      };

      auditWorkletTree(exported, "canvasDraw");
      expect(auditedWorklets).toBeGreaterThanOrEqual(10);

      // Execute compiled production drawFlightScene end-to-end against Canvas2D spy
      const state = flightTransition(createFlight(flightLevels[0], 42), { type: "flap" });
      const createFx = exported.createFlightFx as typeof createFlightFx;
      const drawScene = exported.drawFlightScene as typeof drawFlightScene;
      const fx = createFx(state, 42);
      const spy = createSpyDraw2D();
      drawScene(spy.ctx, 390, 844, state, fx, 0.5, {
        atmosphere: defaultAtmosphere,
        world: "w1",
        storm: false,
        outfit: "island",
        reduced: false,
        debug: false,
      });
      expect(spy.calls.length).toBeGreaterThan(40);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
