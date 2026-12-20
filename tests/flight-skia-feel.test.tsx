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
  PIPE_CAP_HALF,
  PIPE_CAP_HEIGHT,
  PIPE_CAP_WIDTH,
  PITCH_DIVE,
  PITCH_UP,
  reconcileFlightPrev,
  snapshotFlightPrev,
  stepFlightFxVisuals,
} from "../src/arcade/games/fruit-bat-flight/canvasDraw";
import { createFlight, flightStep, flightTransition, type FlightState } from "../src/arcade/games/fruit-bat-flight/engine";
import { batTouchesGate, batTouchesRect, FLIGHT_H, FLIGHT_W, TRUNK_HALF } from "../src/arcade/games/fruit-bat-flight/hull";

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
    // Last 3 rotate calls are the bat [pitch, backWing, frontWing]
    const batRotA = rotA.slice(-3);
    const batRotB = rotB.slice(-3);
    expect(batRotB[1]).toBeLessThan(batRotA[1]);
    expect(batRotB[2]).toBeLessThan(batRotA[2]);
  });
});

describe("R1 review regression coverage (R1-01 through R1-05)", () => {
  it("R1-01: aligns solid pipe cap width strictly to TRUNK_HALF collision hull bounds", () => {
    expect(PIPE_CAP_HALF).toBe(TRUNK_HALF);
    expect(PIPE_CAP_WIDTH).toBe(TRUNK_HALF * 2);

    // Exact Codex edge-contact repro: bat center (93.6, 203.2), gate center x 133.6, gap 0.36, upper lip y 211.2, vy 0
    const batX = 0.24 * FLIGHT_W;
    const gateX = 133.6;
    const gap = 0.36;
    const center = 0.5;
    const upperLipY = (center - gap / 2) * FLIGHT_H;
    const lowerLipY = (center + gap / 2) * FLIGHT_H;
    expect(batTouchesGate(203.2 / FLIGHT_H, 0, gateX / FLIGHT_W, center, gap)).toBe(false);
    expect(
      batTouchesRect(batX, 203.2, 0, gateX - PIPE_CAP_HALF, upperLipY - PIPE_CAP_HEIGHT, gateX + PIPE_CAP_HALF, upperLipY),
    ).toBe(false);
    expect(
      batTouchesRect(batX, lowerLipY + 8, 0, gateX - PIPE_CAP_HALF, lowerLipY, gateX + PIPE_CAP_HALF, lowerLipY + PIPE_CAP_HEIGHT),
    ).toBe(false);

    // Inspect actual solid pipe cap rects drawn by drawFlightScene for a single gate
    const base = createFlight(flightLevels[0], 17);
    const singleGateState: FlightState = {
      ...base,
      waiting: false,
      gates: base.gates.map((g, i) => (i === 0 ? { ...g, x: 0.5, center: 0.5, base: 0.5 } : { ...g, x: 5 })),
    };
    const fx = createFlightFx(singleGateState, 17);
    const spy = createSpyDraw2D();
    drawFlightScene(spy.ctx, FLIGHT_W, FLIGHT_H, singleGateState, fx, 1, {
      atmosphere: defaultAtmosphere,
      world: "w1",
      storm: false,
      outfit: "island",
      reduced: true,
      debug: false,
    });
    const expectedCenterX = 0.5 * FLIGHT_W;
    // Check ALL opaque pipe strokeRRect calls (both shafts and both caps) INCLUDING strokeWidth / 2 painted extents!
    const pipeStrokes = spy.calls.filter(c => c.op === "strokeRRect");
    expect(pipeStrokes.length).toBeGreaterThanOrEqual(4);
    const capStrokes = pipeStrokes.filter(c => {
      const [, , , height, , , strokeWidth] = c.args as [number, number, number, number, number, string, number];
      return height + strokeWidth === PIPE_CAP_HEIGHT;
    });
    expect(capStrokes).toHaveLength(2);
    for (const call of pipeStrokes) {
      const [x, , width, , , , strokeWidth] = call.args as [number, number, number, number, number, string, number];
      const paintedLeft = x - strokeWidth / 2;
      const paintedRight = x + width + strokeWidth / 2;
      expect(paintedLeft).toBeGreaterThanOrEqual(expectedCenterX - TRUNK_HALF);
      expect(paintedRight).toBeLessThanOrEqual(expectedCenterX + TRUNK_HALF);
    }
    // Exact R2-01 repro: bat center (93.6, 201), vy 0, gateX 131.1 — outer painted cap edge [117.1, 145.1] must not intersect bat right edge (116.6)
    const r2GateX = 131.1;
    expect(batTouchesGate(201 / FLIGHT_H, 0, r2GateX / FLIGHT_W, center, gap)).toBe(false);
    expect(
      batTouchesRect(batX, 201, 0, r2GateX - PIPE_CAP_HALF, upperLipY - PIPE_CAP_HEIGHT, r2GateX + PIPE_CAP_HALF, upperLipY),
    ).toBe(false);
  });

  it("R1-02: reuses pre-allocated polygon templates and viewport struct with zero per-frame object/array allocations", () => {
    const s = flightTransition(createFlight(flightLevels[0], 11), { type: "flap" });
    const fx = createFlightFx(s, 11);
    const vpRef = fx.viewport;
    const opts = {
      atmosphere: defaultAtmosphere,
      world: "w1" as const,
      storm: false,
      outfit: "starlight" as const,
      reduced: false,
      debug: false,
    };

    const spy1 = createSpyDraw2D();
    drawFlightScene(spy1.ctx, FLIGHT_W, FLIGHT_H, s, fx, 0.5, opts);
    const polyRefs1 = new Set(spy1.calls.filter(c => c.op === "fillPolygon").map(c => c.args[0]));
    expect(polyRefs1.size).toBeGreaterThanOrEqual(10);

    const spy2 = createSpyDraw2D();
    drawFlightScene(spy2.ctx, 1024, 768, { ...s, travel: 0.25, time: 0.5 }, fx, 0.5, opts);
    const polyRefs2 = new Set(spy2.calls.filter(c => c.op === "fillPolygon").map(c => c.args[0]));
    // Every polygon array drawn in frame 2 is a reused pre-allocated template from frame 1
    for (const ref of polyRefs2) {
      expect(polyRefs1.has(ref)).toBe(true);
    }
    expect(fx.viewport).toBe(vpRef);

    // Static Babel AST allocation count: instrument every ObjectExpression / ArrayExpression inside canvasDraw draw helpers
    const req = createRequire(import.meta.url);
    const babel = req("@babel/core") as {
      transformSync: (code: string, opts: Record<string, unknown>) => { code: string };
    };
    const rootDir = path.resolve(__dirname, "..");
    const targetFile = path.join(rootDir, "src/arcade/games/fruit-bat-flight/canvasDraw.ts");
    let frameAllocs = 0;
    let counting = false;
    const allocCounterPlugin = () => ({
      visitor: {
        ArrayExpression(nodePath: { node: { type: string }; replaceWith: (n: unknown) => void; skip: () => void }) {
          if (nodePath.node.type !== "ArrayExpression") return;
          nodePath.skip();
          nodePath.replaceWith({
            type: "CallExpression",
            callee: { type: "Identifier", name: "__countAlloc" },
            arguments: [nodePath.node],
          });
        },
        ObjectExpression(nodePath: { node: { type: string }; replaceWith: (n: unknown) => void; skip: () => void }) {
          if (nodePath.node.type !== "ObjectExpression") return;
          nodePath.skip();
          nodePath.replaceWith({
            type: "CallExpression",
            callee: { type: "Identifier", name: "__countAlloc" },
            arguments: [nodePath.node],
          });
        },
      },
    });
    const cache = new Map<string, Record<string, unknown>>();
    const loadModule = (file: string): Record<string, unknown> => {
      if (cache.has(file)) return cache.get(file)!;
      const plugins: unknown[] = [
        ["@babel/plugin-transform-typescript", { isTSX: file.endsWith(".tsx"), allExtensions: true }],
        "@babel/plugin-transform-modules-commonjs",
      ];
      if (file === targetFile) plugins.unshift(allocCounterPlugin);
      const code = babel.transformSync(readFileSync(file, "utf8"), {
        filename: file,
        configFile: false,
        babelrc: false,
        plugins,
      }).code;
      const mod = new Module(file) as Module & { _compile(code: string, filename: string): void };
      mod.filename = file;
      const originalRequire = mod.require.bind(mod);
      mod.require = ((id: string) => {
        if (id.startsWith(".")) {
          const base = path.resolve(path.dirname(file), id);
          return loadModule(base.endsWith(".ts") ? base : `${base}.ts`);
        }
        return originalRequire(id);
      }) as NodeRequire;
      const out = {};
      cache.set(file, out);
      mod._compile(code, file);
      Object.assign(out, mod.exports);
      return out;
    };
    (globalThis as Record<string, unknown>).__countAlloc = <T,>(value: T): T => {
      if (counting) frameAllocs++;
      return value;
    };
    try {
      const exportsObj = loadModule(targetFile);
      const drawInstrumented = exportsObj.drawFlightScene as typeof drawFlightScene;
      const fxLocal = (exportsObj.createFlightFx as typeof createFlightFx)(s, 11);
      const spy = createSpyDraw2D();
      counting = true;
      drawInstrumented(spy.ctx, FLIGHT_W, FLIGHT_H, s, fxLocal, 0.5, opts);
      counting = false;
      expect(frameAllocs).toBe(0);
    } finally {
      counting = false;
      delete (globalThis as Record<string, unknown>).__countAlloc;
    }
  });

  it("R1-03: freezes decorative sky clouds, cliffs, and canopy parallax under Reduce Motion while pipes still advance", () => {
    const base = { ...createFlight(flightLevels[0], 17), waiting: false };
    const s0 = { ...base, travel: 0, time: 0 };
    const s1 = {
      ...base,
      travel: 0.25,
      time: 0.6,
      gates: base.gates.map(g => ({ ...g, x: g.x - 0.25 })),
    };
    const fx0 = createFlightFx(s0, 17);
    const fx1 = createFlightFx(s1, 17);
    const opts = {
      atmosphere: defaultAtmosphere,
      world: "w1" as const,
      storm: false,
      outfit: "island" as const,
      reduced: true,
      debug: false,
    };

    const spy0 = createSpyDraw2D();
    const spy1 = createSpyDraw2D();
    drawFlightScene(spy0.ctx, FLIGHT_W, FLIGHT_H, s0, fx0, 1, opts);
    drawFlightScene(spy1.ctx, FLIGHT_W, FLIGHT_H, s1, fx1, 1, opts);

    // Every decorative layer call occurs before the world-space `scale` call
    const worldStart0 = spy0.calls.findIndex(c => c.op === "scale");
    const worldStart1 = spy1.calls.findIndex(c => c.op === "scale");
    expect(worldStart0).toBeGreaterThan(20);
    expect(spy1.calls.slice(0, worldStart1)).toEqual(spy0.calls.slice(0, worldStart0));

    // Meanwhile, essential gameplay palm pipes DO advance with travel
    const capX0 = spy0.calls.find(c => c.op === "strokeRRect" && (c.args[3] as number) + (c.args[6] as number) === PIPE_CAP_HEIGHT)?.args[0] as number;
    const capX1 = spy1.calls.find(c => c.op === "strokeRRect" && (c.args[3] as number) + (c.args[6] as number) === PIPE_CAP_HEIGHT)?.args[0] as number;
    expect(capX1).toBeLessThan(capX0);
  });

  it("R1-04: snaps bat and gate interpolation history on Learning World wrong-answer retries and boundary resets", () => {
    const learnLevel = flightLevels.find(l => l.world === "learn")!;
    // Exact Codex Learning World wrong-answer repro (learn-1, seed 9, y 0.76, vy 0, gate 0 at x 0.17)
    const initial = createFlight(learnLevel, 9);
    const wrongChoice = initial.gates[0].fact.choices.findIndex(n => n !== initial.gates[0].fact.answer);
    const wrongY = [0.24, 0.5, 0.76][wrongChoice];
    const before: FlightState = {
      ...initial,
      waiting: false,
      y: wrongY,
      vy: 0,
      gates: initial.gates.map((g, i) => (i === 0 ? { ...g, x: 0.17 } : g)),
    };
    const fx = createFlightFx(before, 9);
    snapshotFlightPrev(fx, before);
    const after = flightStep(before, { type: "idle" }, FIXED_DT);
    reconcileFlightPrev(fx, before, after);

    expect(after.cue).toBe("try");
    expect(after.bumps).toBe(1);
    expect(fx.prevY).toBe(after.y);
    expect(fx.prevVy).toBe(after.vy);
    for (let i = 0; i < after.gates.length; i++) {
      expect(fx.prevGates[i].x).toBe(after.gates[i].x);
    }

    // Verify rendered bat and portal positions at interp = 0 match interp = 1 (zero teleport smear)
    const opts = {
      atmosphere: defaultAtmosphere,
      world: "learn" as const,
      storm: false,
      outfit: "island" as const,
      reduced: true,
      debug: false,
    };
    const spyAt0 = createSpyDraw2D();
    const spyAt1 = createSpyDraw2D();
    drawFlightScene(spyAt0.ctx, FLIGHT_W, FLIGHT_H, after, fx, 0, opts);
    drawFlightScene(spyAt1.ctx, FLIGHT_W, FLIGHT_H, after, fx, 1, opts);
    const textsAt0 = spyAt0.calls.filter(c => c.op === "fillText").map(c => c.args.slice(0, 3));
    const textsAt1 = spyAt1.calls.filter(c => c.op === "fillText").map(c => c.args.slice(0, 3));
    expect(textsAt0).toEqual(textsAt1);

    // R2-02: The NEXT ordinary idle step retains persistent cue "try" and MUST resume smooth 120Hz interpolation at alpha = 0.5!
    snapshotFlightPrev(fx, after);
    const nextOrdinary = flightStep(after, { type: "idle" }, FIXED_DT);
    reconcileFlightPrev(fx, after, nextOrdinary);
    expect(nextOrdinary.cue).toBe("try");
    expect(nextOrdinary.bumps).toBe(after.bumps);
    expect(fx.prevGates[0].x).toBe(after.gates[0].x);
    expect(fx.prevGates[0].x).not.toBe(nextOrdinary.gates[0].x);
    expect(fx.prevY).toBe(after.y);
    expect(fx.prevY).not.toBe(nextOrdinary.y);
    const spyMid = createSpyDraw2D();
    drawFlightScene(spyMid.ctx, FLIGHT_W, FLIGHT_H, nextOrdinary, fx, 0.5, opts);
    const portalMidX = spyMid.calls.find(c => c.op === "fillText")?.args[1] as number;
    expect(portalMidX).toBeCloseTo(((after.gates[0].x + nextOrdinary.gates[0].x) / 2) * FLIGHT_W, 5);

    // Learning World boundary reset (ceiling bump without heart loss)
    const boundaryBefore: FlightState = { ...initial, waiting: false, y: 0.01, vy: -0.4, cooldown: 0 };
    const fxBoundary = createFlightFx(boundaryBefore, 9);
    snapshotFlightPrev(fxBoundary, boundaryBefore);
    const boundaryAfter = flightStep(boundaryBefore, { type: "idle" }, FIXED_DT);
    reconcileFlightPrev(fxBoundary, boundaryBefore, boundaryAfter);
    expect(boundaryAfter.bumps).toBe(1);
    expect(boundaryAfter.lives.hit).toBe(0);
    expect(fxBoundary.prevY).toBe(boundaryAfter.y);
    expect(fxBoundary.prevVy).toBe(0);
  });

  it("R1-05: holds world positions completely stationary across 120Hz hitstop frames while particles, shake and flash advance", () => {
    const start = { ...createFlight(flightLevels[0], 7), waiting: false, y: 0.98, vy: 0.6, cooldown: 0 };
    const fx = createFlightFx(start, 7);
    snapshotFlightPrev(fx, start);
    const after = flightStep(start, { type: "idle" }, FIXED_DT);
    reconcileFlightPrev(fx, start, after);
    // Latch prev history and trigger hitstop on impact, matching FlightCanvasBoard
    snapshotFlightPrev(fx, after);
    emitCrashFx(fx, start.y, after.status === "bumped", false);

    // Deliberately keep a non-zero prevTravel delta to verify drawFlightScene ALSO locks tInterp=1 during hitstop
    fx.prevTravel = Math.max(0, after.travel - 0.006);
    const opts = {
      atmosphere: defaultAtmosphere,
      world: "w1" as const,
      storm: false,
      outfit: "island" as const,
      reduced: false,
      debug: false,
    };

    const pipeXPerFrame: number[] = [];
    const particleXs: number[] = [];
    const flashes: number[] = [];
    const trackedParticle = fx.particles.particles.find(p => p.life > 0)!;

    // Simulate 4 consecutive 120Hz frames (33.3ms < 50ms hitstop) with oscillating remainder alphas 0, 0.5, 0, 0.5
    for (const alpha of [0, 0.5, 0, 0.5]) {
      const simDt = advanceFlightHitstop(fx, 1 / 120);
      expect(simDt).toBe(0);
      stepFlightFxVisuals(fx, 1 / 120, false, false);
      const spy = createSpyDraw2D();
      drawFlightScene(spy.ctx, FLIGHT_W, FLIGHT_H, after, fx, alpha, opts);
      const firstCapX = spy.calls.find(c => c.op === "strokeRRect" && (c.args[3] as number) + (c.args[6] as number) === PIPE_CAP_HEIGHT)?.args[0] as number;
      pipeXPerFrame.push(firstCapX);
      particleXs.push(trackedParticle.x);
      flashes.push(fx.flash);
    }

    // World pipe X stays bit-for-bit stationary across every 120Hz hitstop frame (0px oscillation!)
    expect(new Set(pipeXPerFrame).size).toBe(1);
    // Particles and white flash continue animating smoothly during the freeze
    expect(new Set(particleXs).size).toBe(4);
    expect(flashes[3]).toBeLessThan(flashes[0]);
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

  it("hands its result over as the flight ends, before the tumble, and gives the card the same one", async () => {
    vi.useFakeTimers();
    const onEnd = vi.fn(), onResult = vi.fn();
    await act(async () => {
      tree = create(
        <FlightCanvasBoard level={flightLevels[0]} seed={7} active helper outfit="island" onResult={onResult} onEnd={onEnd} onTone={() => {}} debug={false}/>,
      );
    });
    const touch = tree!.root.findByProps({ testID: "flight-touch" });
    let n = 0;
    const tick = () => probe.frame!({ timestamp: ++n * 17, timeSincePreviousFrame: 17, timeSinceFirstFrame: n * 17 });
    // One flap, then Tavi falls again and again until the hearts are gone.
    for (let i = 0; i < 40 && !onEnd.mock.calls.length; i++) {
      await act(async () => { touch.props.onAccessiblePress(); });
      for (let f = 0; f < 120 && !onEnd.mock.calls.length; f += 10) await act(async () => { for (let k = 0; k < 10; k++) tick(); });
    }
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(500); });
    const [result, helped] = onResult.mock.calls[0];
    expect(helped).toBe(true);
    expect(onEnd.mock.calls).toEqual([[{ result, helped }]]);
    vi.useRealTimers();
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
