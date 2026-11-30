import React, { Profiler, useRef } from "react";
import { readFileSync } from "node:fs";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { CrabVehicle } from "../src/arcade/games/crab-crossing/CrabArt";
import { CrabBoard } from "../src/arcade/games/crab-crossing/View";
import { GameCanvas } from "../src/gamekit/GameCanvas";
import { crabShape, type CrabRuntime } from "../src/arcade/games/crab-crossing/presentation";
import type { Draw2D } from "../src/gamekit/draw2d";
import { crabLanes, crabLevel, createCrab, supported, type CrabState } from "../src/arcade/games/crab-crossing/engine";
import { crabActorFrame, illustrated } from "../src/arcade/games/crab-crossing/illustrated";

type Mutable = { value: unknown; set(next: unknown): void; modify(fn: (value: unknown) => unknown): void };
const probe = vi.hoisted(() => ({
  runtime: undefined as { value: CrabRuntime } | undefined,
  frame: undefined as ((info: { timestamp: number; timeSincePreviousFrame: number }) => void) | undefined,
  reduced: vi.fn(() => false),
}));

vi.mock("react-native", () => ({ View: "View", Image: "Image", Platform: { OS: "android" } }));
vi.mock("react-native-svg", () => ({ default: "Svg", Circle: "Circle", Ellipse: "Ellipse", G: "G", Path: "Path", Rect: "Rect" }));
vi.mock("react-native-reanimated", () => ({
  useSharedValue: (value: unknown) => {
    const shared = useRef<Mutable>({ value, set(next) { this.value = next; }, modify(fn) { this.value = fn(this.value); } }).current;
    if (value && typeof value === "object" && "particles" in value) probe.runtime = shared as { value: CrabRuntime };
    return shared;
  },
  useFrameCallback: (fn: typeof probe.frame) => { probe.frame = fn; return undefined; },
  runOnUI: (fn: unknown) => fn,
  runOnJS: (fn: unknown) => fn,
}));
vi.mock("expo-router", () => ({ useFocusEffect: () => {} }));
vi.mock("../src/components/motion", () => ({ useReducedMotion: probe.reduced }));
vi.mock("../src/components/Text", () => ({ Text: "Text" }));
vi.mock("../src/components/ui", () => ({ Button: "Button", Copy: "Copy", PressableScale: "PressableScale" }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridObject: () => null }));
vi.mock("../src/arcade/games/grid/Controls", () => ({
  GridBudget: () => null, Shake: ({ children }: { children: React.ReactNode }) => children, useGridInput: () => ({}),
}));

let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  probe.runtime = undefined;
  probe.frame = undefined;
  probe.reduced.mockReset().mockReturnValue(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function styles(node: ReactTestInstance) {
  return Object.assign({}, ...[node.props.style].flat().map(style => typeof style === "function" ? style() : style));
}

const expectedInk = {
  crab: [12, 32, 232, 191], log: [12, 42, 360, 171], turtle: [12, 29, 360, 197], canoe: [12, 45, 360, 166],
  island: [24, 12, 336, 232], bike: [25, 12, 333, 232], car: [31, 12, 322, 232], bus: [12, 15, 360, 226],
} as const;

it("resolves the eight shipped WebPs and fits their measured ink uniformly on the contact line in either direction", () => {
  for (const name of Object.keys(expectedInk) as (keyof typeof expectedInk)[]) {
    const art = illustrated[name], path = `assets/arcade/crab-crossing/${name}.webp`;
    expect(art.source()).toBe(path);
    const webp = readFileSync(path);
    expect(webp.toString("ascii", 8, 16)).toBe("WEBPVP8X");
    const pixels = [webp.readUIntLE(24, 3) + 1, webp.readUIntLE(27, 3) + 1];
    expect(pixels).toEqual(name === "crab" ? [256, 256] : [384, 256]);
    expect(art.pixels).toEqual(pixels);
    expect(art.ink).toEqual(expectedInk[name]);

    for (const [width, height] of [[45, 100], [205, 65]]) {
      for (const left of [false, true]) {
        const contact = height * 0.9;
        const frame = crabActorFrame(art, width, height, contact, left);
        const scale = frame.width / pixels[0];
        expect(frame.height / pixels[1]).toBeCloseTo(scale);
        expect(frame.transform).toEqual([{ scaleX: left ? -1 : 1 }]);
        const [x, y, inkWidth, inkHeight] = art.ink;
        const inkLeft = frame.left + scale * (left ? pixels[0] - x - inkWidth : x);
        const inkTop = frame.top + y * scale;
        expect(inkLeft).toBeGreaterThanOrEqual(-1e-8);
        expect(inkLeft + inkWidth * scale).toBeLessThanOrEqual(width + 1e-8);
        expect(inkLeft + inkWidth * scale / 2).toBeCloseTo(width / 2);
        expect(inkTop).toBeGreaterThanOrEqual(-1e-8);
        expect(inkTop + inkHeight * scale).toBeCloseTo(contact);
      }
    }
  }
});

it("mounts illustrated traffic for every engine actor and grounds floating decks across their full usable span", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const lanes = (["w5-1", "w6-1"] as const).flatMap(level => crabLanes(createCrab(crabLevel(level), 120)));
  await act(async () => {
    tree = create(<>{lanes.map((lane, i) => <CrabVehicle key={i} kind={lane.kind} width={lane.span * 48} height={56.64} left={lane.speed < 0}/>)}</>);
  });
  const images = tree!.root.findAll(node => String(node.type) === "Image");
  expect(images).toHaveLength(lanes.length);
  expect(new Set(images.map(image => image.props.source)).size).toBe(7);
  for (const [i, lane] of lanes.entries()) {
    const image = images[i], art = illustrated[lane.kind === "pickup" ? "car" : lane.kind], width = lane.span * 48;
    expect(image.props.source).toBe(art.source());
    expect(image.props.resizeMode).toBe("contain");
    expect(styles(image).transform).toEqual([{ scaleX: lane.speed < 0 ? -1 : 1 }]);
    if (["log", "turtle", "canoe", "island"].includes(lane.kind)) {
      const deck = image.parent!.children[1] as ReactTestInstance;
      expect(styles(deck).width).toBe(width);
      expect(styles(deck).left).toBe(0);
    }
  }
});

const viewport = { size: 393, height: 700, wide: false };
async function start(initial: CrabState, reduced = false) {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  probe.reduced.mockReturnValue(reduced);
  let now = 0;
  const frames = async (count: number) => act(async () => {
    for (let i = 0; i < count; i++) {
      now += 1000 / 60;
      probe.frame?.({ timestamp: now, timeSincePreviousFrame: 1000 / 60 });
    }
  });
  const commits = vi.fn(), onTone = vi.fn(), onResult = vi.fn();
  await act(async () => {
    tree = create(<Profiler id="crab" onRender={commits}>
      <CrabBoard initial={initial} active helper={initial.helper} outfit="sunhat" debug={false} onTone={onTone} onResult={onResult} {...viewport}/>
    </Profiler>);
  });
  await frames(1);
  return { frames, commits, onTone, onResult };
}

function press(label: string, held = false) {
  tree!.root.find(node => String(node.type) === "PressableScale" && node.props.accessibilityLabel === label).props.onPressIn();
  if (!held) tree!.root.find(node => String(node.type) === "PressableScale" && node.props.accessibilityLabel === label).props.onPressOut();
}

type DrawCall = { name: string; args: unknown[]; x: number; y: number; sx: number; sy: number; opacity: number };
function canvasFrame() {
  const calls: DrawCall[] = [];
  let transform = { x: 0, y: 0, sx: 1, sy: 1, opacity: 1 };
  const stack: typeof transform[] = [];
  const ctx = new Proxy({}, { get: (_, key) => (...args: unknown[]) => {
    const name = String(key);
    if (name === "save") stack.push({ ...transform });
    else if (name === "restore") transform = stack.pop()!;
    else if (name === "translate") { transform.x += Number(args[0]) * transform.sx; transform.y += Number(args[1]) * transform.sy; }
    else if (name === "scale") { transform.sx *= Number(args[0]); transform.sy *= Number(args[1]); }
    else if (name === "alpha") transform.opacity *= Number(args[0]);
    else calls.push({ name, args, ...transform });
  } }) as Draw2D;
  tree!.root.findByType(GameCanvas).props.draw(ctx, viewport.size, viewport.height);
  expect(stack).toHaveLength(0);
  return calls;
}
const shadow = (calls: DrawCall[]) => calls.find(c => c.name === "fillOval" && c.args[4] === "#234D51")!;

it("animates accepted and buffered hops, grounded shadow and landing recoil without per-frame React commits", async () => {
  const initial = createCrab(crabLevel("w2-2"), 7);
  const { frames, commits, onTone } = await start(initial);
  const idle = shadow(canvasFrame());
  expect(tree!.root.findAllByType(GameCanvas)).toHaveLength(1);
  const draw = tree!.root.findByType(GameCanvas).props.draw;
  const forward = tree!.root.find(node => typeof node.type === "string" && typeof node.props.onAccessibilityTap === "function");
  expect(forward.props.accessibilityRole).toBe("button");
  expect(forward.props.accessibilityLabel).toContain("Tap to hop forward");
  for (const label of ["Move forward", "Move left", "Move back", "Move right"]) {
    const arrow = tree!.root.find(n => String(n.type) === "PressableScale" && n.props.accessibilityLabel === label);
    expect(arrow.props.accessibilityRole).toBe("button");
    expect(arrow.props.style).toMatchObject({ width: 44, height: 44 });
    expect(arrow.props.onPressIn).toBeTypeOf("function");
    expect(arrow.props.onPress).toBeUndefined();
  }
  await act(async () => {
    forward.props.onAccessibilityTap();
    press("Move left"); press("Move right"); press("Move right"); // Still only two buffer slots.
  });
  const count = commits.mock.calls.length; // Input ownership may publish; animation frames must not.
  expect(probe.runtime!.value.state.queue).toEqual(["left", "right"]);
  expect(onTone.mock.calls).toEqual([["crab-hop", true]]);
  expect(crabShape(probe.runtime!.value).y).toBeGreaterThan(1); // Launch stretch follows crouch.
  await frames(4);
  const airborne = shadow(canvasFrame());
  expect(Number(airborne.args[2])).toBeLessThan(Number(idle.args[2]));
  expect(airborne.opacity).toBeLessThan(idle.opacity);
  expect(crabShape(probe.runtime!.value).y).toBeLessThan(1); // Mid-air tuck.
  expect(commits).toHaveBeenCalledTimes(count);
  await frames(4);
  expect(probe.runtime!.value.landing).toBeLessThan(0.1);
  expect(probe.runtime!.value.facing).toBe("left");
  expect(probe.runtime!.value.ripples.every(r => r.age === 1)).toBe(true);
  await frames(64);
  expect(onTone.mock.calls).toEqual(Array.from({ length: 3 }, () => ["crab-hop", true]));
  expect(tree!.root.findAll(node => typeof node.type === "string" && node.props.testID === "crab-hint")).toHaveLength(0);
  // The only publication removes the introductory HUD hint after the third accepted hop.
  expect(commits).toHaveBeenCalledTimes(count + 1);
  expect(tree!.root.findByType(GameCanvas).props.draw).toBe(draw);
});

it("keeps the full upright hero and outfit inside the single Android canvas through hop and facing extrema", async () => {
  const initial = createCrab(crabLevel("w6-1"), 120);
  const { frames } = await start(initial);
  expect(tree!.root.findAllByType(GameCanvas)).toHaveLength(1);
  expect(tree!.root.findByType(GameCanvas).props).toMatchObject({ width: viewport.size, height: viewport.height, testID: "crab-canvas" });
  expect(crabLanes(initial).find(l => l.row === 9)?.kind).toBe("bike");
  // Canvas actors have no per-sprite View crop. Check the actual transformed ink at each pose.
  for (const direction of ["Move left", "Move right"]) {
    await act(async () => press(direction));
    for (let i = 0; i < 8; i++) {
      const calls = canvasFrame();
      expect(calls.some(c => c.name === "clipRect")).toBe(false);
      const body = calls.filter(c => c.name === "fillCircle" && ["#8F563E", "#E7AE69", "#FFDA78"].includes(String(c.args[3])));
      expect(body).toHaveLength(3); // Shell, shell highlight, sunhat outfit accent.
      for (const c of body) {
        const x = c.x + Number(c.args[0]) * c.sx, y = c.y + Number(c.args[1]) * c.sy;
        const rx = Number(c.args[2]) * Math.abs(c.sx), ry = Number(c.args[2]) * Math.abs(c.sy);
        expect(x - rx).toBeGreaterThan(0); expect(x + rx).toBeLessThan(viewport.size);
        expect(y - ry).toBeGreaterThan(0); expect(y + ry).toBeLessThan(viewport.height);
      }
      await frames(1);
    }
  }
});

it("draws bus signs below their windows with unscaled logical-pixel fonts", async () => {
  await start(createCrab(crabLevel("w2-2"), 120));
  let windowBottom = -Infinity, signs = 0;
  for (const c of canvasFrame()) {
    if (c.name === "fillOval" && c.args[4] === "#233F4840") windowBottom = -Infinity;
    if (c.name === "fillRRect" && c.args[5] === "#395D68") windowBottom = Math.max(windowBottom, c.y + (Number(c.args[1]) + Number(c.args[3])) * c.sy);
    if (c.name === "fillText") {
      expect(Number(c.args[3])).toBeGreaterThanOrEqual(8);
      expect(c.sx).toBeCloseTo(1); expect(c.sy).toBeCloseTo(1);
      if (c.args[0] === "HÅFA ADAI") { signs++; expect(c.y - Number(c.args[3])).toBeGreaterThan(windowBottom); }
    }
  }
  expect(signs).toBeGreaterThan(0);
});

it("shows water landing and splash feedback on the corresponding actual rule outcomes", async () => {
  const level = crabLevel("w1-1"), initial = createCrab(level, 120);
  const log = crabLanes(initial).find(lane => lane.row === 4)!;
  const safe = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(x => supported(log, x, 0) && supported(log, x, 0.2))!;
  const { frames, onTone } = await start({ ...initial, x: safe, y: 5 });
  await act(async () => press("Move forward")); await frames(8);
  expect(probe.runtime!.value.state.bumps).toBe(0);
  expect(probe.runtime!.value.ripples.some(r => r.age < 1 && !r.splash && r.y === 4)).toBe(true);
  expect(onTone.mock.calls).toEqual([["crab-hop", true]]);
  expect(canvasFrame().some(c => c.name === "strokeCircle" && c.args[3] === "#E4FFF2")).toBe(true);

  await act(async () => tree!.unmount()); tree = undefined;
  const gap = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(x => !supported(log, x, 0) && !supported(log, x, 0.2))!;
  const splash = await start({ ...initial, x: gap, y: 5 });
  await act(async () => press("Move forward")); await splash.frames(8);
  expect(splash.onTone.mock.calls).toEqual([["crab-hop", true], ["crab-splash", true]]);
  expect(probe.runtime!.value.crash.splash).toBe(true);
  expect(probe.runtime!.value.ripples.some(r => r.age < 1 && r.splash)).toBe(true);
  expect(probe.runtime!.value.particles.particles.filter(p => p.life > 0 && p.kind === "splash")).toHaveLength(24);
});

it.each([false, true])("scores the goal and waits for finger-up with Reduce Motion %s", async reduced => {
  const level = crabLevel("w1-1"), state = createCrab(level, 120), crossed = level.target - 1;
  const { frames, onTone, onResult } = await start({ ...state, y: 1, furthest: 1, crossed, score: crossed * 100, hops: crossed * 10 }, reduced);
  await act(async () => { press("Move forward", true); });
  await frames(4);
  expect(crabShape(probe.runtime!.value, reduced).y === 1).toBe(reduced);
  const airborneShadow = shadow(canvasFrame());
  expect(airborneShadow.opacity < .28).toBe(!reduced);
  await frames(4);
  expect(onTone.mock.calls).toEqual([["crab-hop", true], ["crab-goal", true]]);
  expect(probe.runtime!.value.state.phase).toBe("cleared");
  expect(probe.runtime!.value.homes).toContain(4);
  expect(canvasFrame().filter(c => c.name === "fillText" && c.args[0] === "HOME")).toHaveLength(3);
  if (reduced) {
    expect(crabShape(probe.runtime!.value, true)).toEqual({ x: 1, y: 1 });
    expect(probe.runtime!.value.shake.x).toBe(0);
    expect(probe.runtime!.value.particles.particles.every(p => p.life === 0)).toBe(true);
  }
  await act(async () => { await vi.advanceTimersByTimeAsync(310); }); expect(onResult).not.toHaveBeenCalled();
  await act(async () => tree!.root.find(node => String(node.type) === "PressableScale" && node.props.accessibilityLabel === "Move forward").props.onPressOut());
  await act(async () => { await vi.advanceTimersByTimeAsync(310); });
  expect(onResult).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cleared: true }));
  await frames(10); await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(onResult).toHaveBeenCalledTimes(1);
});

it("ships three compact 22050 Hz, 16-bit mono PCM cues", () => {
  let total = 0;
  for (const cue of ["hop", "splash", "goal"]) {
    const wav = readFileSync(`assets/arcade/crab-sfx/${cue}.wav`);
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 16)).toBe("WAVEfmt ");
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(22_050);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    total += wav.length;
  }
  expect(total).toBeGreaterThan(25_000);
  expect(total).toBeLessThan(45_000);
});
