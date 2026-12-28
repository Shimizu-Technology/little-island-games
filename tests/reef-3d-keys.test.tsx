/**
 * RB1.16 (issue #590): Reef Builder 3D on the web with a keyboard and a mouse, on the real board (play/Board3D.tsx)
 * and its real web surface (play/Surface.web.tsx); the lagoon and the GL stage stood in, the page's `window` stood in
 * by one that keeps the board's key listener.
 *
 * - **Keys**: 1, 2 and 3 choose a coral and light its landing spot; the arrows move the light one space; Enter or
 *   Space places it; Escape puts it back; P pauses. Enter and Space on a button press the button, and nothing at all
 *   happens while the round isn't active, even a key landing as Pause opens.
 * - **The mouse**: a press lifts the coral at once, the landing light shows after 8 pt, a release drops it or floats it
 *   home in silence: exactly as a finger.
 * - **End to end**: World 1 level 1 by keys alone and by the mouse alone, and a Free Play round finished by the mouse
 *   (by keys, on react-native-web's own buttons: tests/reef-3d-band-web.test.tsx).
 */
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import type { ArcadeLevel } from "../src/arcade/types";
import { CORALS } from "../src/arcade/games/reef-builder/play/corals";
import { REEF3D_FOCUS_RING, REEF3D_FOCUS_RING_CSS, REEF3D_RING_ATTRIBUTE, REEF3D_SPOT_DASH, REEF3D_SPOT_DASH_WIDTH, REEF3D_SPOT_EDGE, REEF3D_SPOT_EDGE_WIDTH } from "../src/arcade/games/reef-builder/play/keys";
import { createReef3D, reduceReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import type { Reef3DState } from "../src/arcade/games/reef-builder/play/state";
import { boardFrameOf, dragCoral, fingerPath } from "./helpers/reef-3d-finger";
import { craft, polyp } from "./helpers/reef-3d-fx";

type Scene = { held: { left: number; top: number } | null; landing: number[]; tray: unknown[] };
const hoisted = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  scene: null as null | Scene,
  windowAction: null as null | (() => void),
}));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Platform: { OS: "web" }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("expo-haptics", () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
// The web build's surface, as the browser loads it.
vi.mock("../src/arcade/games/reef-builder/play/Surface", async () => await vi.importActual("../src/arcade/games/reef-builder/play/Surface.web"));
vi.mock("../src/arcade/kit3d/GLStage", async () => {
  const R = await import("react");
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      hoisted.gl = p;
      // A child's effects run before the board's own: a key run here lands after the board has marked itself inactive
      // and before its Pause effect has frozen the reef.
      R.useEffect(() => { if (!p.active && hoisted.windowAction) { const a = hoisted.windowAction; hoisted.windowAction = null; a(); } }, [p.active]);
      return null;
    },
  };
});
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class { update(f: Scene) { hoisted.scene = f; } render() {} dispose() {} },
}));

const W = 393, H = 852 - 59 - 34;
let root: TestRenderer.ReactTestRenderer | undefined;
const saves: Reef3DState[] = [];
const tones: string[] = [];
const ends: { result: { stars: number } }[] = [];
let pauses = 0;
/** The page: the board's key listeners, as the browser keeps them. */
const listeners = new Set<(e: unknown) => void>();
const page = {
  addEventListener: (type: string, f: (e: unknown) => void) => { if (type === "keydown") listeners.add(f); },
  removeEventListener: (type: string, f: (e: unknown) => void) => { if (type === "keydown") listeners.delete(f); },
};
async function element(p: Partial<ReefBoard3DProps>) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const props = {
    level: reef3DLevel("w1-1")! as ArcadeLevel, seed: 9, helper: false, active: true, width: W, height: H, outfit: "island", haptics: false,
    onResult: () => {}, onEnd: (e: never) => { ends.push(e); }, onSaveReef: (s: unknown) => { saves.push(s as Reef3DState); },
    onTone: ((key: string) => { tones.push(key); }) as never, onSay: (() => false) as never, debug: false, family: { mode: "solo", strength: "gentle", names: ["Tester"] }, scores: [],
    onPause: () => { pauses++; },
    ...p,
  } as ReefBoard3DProps;
  return <ReefBoard3D {...props}/>;
}
async function mount(p: Partial<ReefBoard3DProps> = {}) { const el = await element(p); await act(async () => { root = TestRenderer.create(el); }); await frames(12); }
async function rerender(p: Partial<ReefBoard3DProps>) { const el = await element(p); await act(async () => { root!.update(el); }); }
async function frames(n: number) { await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, hoisted.gl!.active ? 1 / 60 : 0); }); }
const last = () => saves[saves.length - 1]!;
const host = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === "string");

/** A keydown as the browser sends it. Returns whether the board took it (prevented the page's own use). */
type Key = { key: string; code?: string; repeat?: boolean; target?: unknown; ctrlKey?: boolean };
const keyEvent = (k: Key) => {
  const e = { key: k.key, code: k.code ?? "", repeat: !!k.repeat, ctrlKey: !!k.ctrlKey, metaKey: false, altKey: false, target: k.target ?? null, prevented: false, preventDefault() { e.prevented = true; } };
  return e;
};
async function press(k: Key | string) {
  const e = keyEvent(typeof k === "string" ? { key: k, code: CODES[k] } : k);
  await act(async () => { for (const f of [...listeners]) f(e); });
  await frames(1);
  return e.prevented;
}
const CODES: Record<string, string> = { 1: "Digit1", 2: "Digit2", 3: "Digit3", Enter: "Enter", " ": "Space", Escape: "Escape", p: "KeyP", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight" };

/** The mouse: pointer events on the real web surface, at the surface's own points (it sits at the page's top-left). */
function surface(): ReactTestInstance { return root!.root.find(n => n.type === "div" && n.props["data-testid"] === "reef-touch"); }
const target = { getBoundingClientRect: () => ({ left: 0, top: 0 }), setPointerCapture() {} };
const HANDLERS = { down: "onPointerDown", move: "onPointerMove", up: "onPointerUp", cancel: "onPointerCancel" } as const;
const pointer = (id: number, x: number, y: number) => ({ pointerId: id, pointerType: id === 1 ? "mouse" : "touch", button: 0, clientX: x, clientY: y, currentTarget: target, preventDefault() {} });
/** A pointer event with its own `pointerId` (`id`), so a second pointer is a different one (review 1 on #673). */
async function mouse(kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number) {
  await act(async () => { surface().props[HANDLERS[kind]](pointer(id, x, y)); });
}
/** The light's spaces as the lagoon was last asked to draw them. */
const lit = () => [...(hoisted.scene?.landing ?? [])].sort((a, b) => a - b);
/** The spaces the chosen coral covers with its top-left on (row, col). */
const cover = (shape: number, row: number, col: number) => CORALS[shape]!.cells.map(([r, c]) => (row + r) * 8 + col + c).sort((a, b) => a - b);

beforeEach(() => {
  hoisted.gl = null; hoisted.scene = null; hoisted.windowAction = null;
  saves.length = 0; tones.length = 0; ends.length = 0; pauses = 0; listeners.clear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", page);
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

describe("RB1.16 the web keyboard", () => {
  it("chooses with 1, 2 and 3, lights the fit nearest the middle, moves the light with the arrows, and places with Enter and Space", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    expect(listeners.size).toBe(1);
    expect(await press("2")).toBe(true);
    expect(host("reef3d-selected")).toHaveLength(1);
    // A Polyp on an empty reef: the middle's four spaces tie; the larger row, then the smaller column.
    expect(lit()).toEqual([4 * 8 + 3]);
    await press("ArrowRight");
    expect(lit()).toEqual([4 * 8 + 4]);
    await press("ArrowUp");
    await press({ key: "ArrowUp", code: "ArrowUp", repeat: true });
    expect(lit()).toEqual([2 * 8 + 4]);
    await press("ArrowLeft");
    expect(lit()).toEqual([2 * 8 + 3]);
    await press("ArrowDown");
    expect(lit()).toEqual([3 * 8 + 3]);
    expect(saves).toHaveLength(1);
    expect(await press("Enter")).toBe(true);
    expect(saves).toHaveLength(2);
    expect(last().board[3 * 8 + 3]).toBeGreaterThan(0);
    expect(last().pieces[1]).toBeNull();
    expect(lit()).toEqual([]);
    // Space places too, and a held Enter or Space places once.
    await press("1");
    await press("ArrowLeft");
    expect(await press(" ")).toBe(true);
    expect(saves).toHaveLength(3);
    await press("3");
    await press({ key: "Enter", code: "Enter", repeat: true });
    expect(saves).toHaveLength(3);
  });

  it("keeps the light on the reef at its edges, shows an outline where the coral can't land, and places nothing there", async () => {
    const block = { shape: 6, value: 1, color: 2, source: "converted" as const };
    await mount({ level: "endless" as never, savedReef: craft("endless", [0, 1, 8, 9], [block, polyp(1), polyp(3)], { moves: 1 }) as never });
    await press("1");
    for (let i = 0; i < 10; i++) await press("ArrowUp");
    for (let i = 0; i < 10; i++) await press("ArrowLeft");
    // On the coral in the top-left corner: no light, the dashed outline instead.
    expect(lit()).toEqual([]);
    const outline = host("reef3d-key-spot");
    expect(outline).toHaveLength(1);
    expect(outline[0]!.children).toHaveLength(4);
    // Each space: a dark outer edge with a light dash inside it (review 1 on #673), never a light dash alone.
    for (const cell of outline[0]!.children as ReactTestInstance[]) {
      expect(cell.props.style).toMatchObject({ borderWidth: REEF3D_SPOT_EDGE_WIDTH, borderColor: REEF3D_SPOT_EDGE });
      expect(cell.props.style.borderStyle ?? "solid").toBe("solid");
      const dash = cell.children as ReactTestInstance[];
      expect(dash).toHaveLength(1);
      expect(dash[0]!.props.style).toMatchObject({ borderWidth: REEF3D_SPOT_DASH_WIDTH, borderColor: REEF3D_SPOT_DASH, borderStyle: "dashed", left: 0, top: 0, right: 0, bottom: 0 });
    }
    await press("Enter");
    expect(saves).toHaveLength(1);
    for (let i = 0; i < 10; i++) await press("ArrowRight");
    // The Block's right column stops at the reef's edge: columns 6 and 7.
    expect(lit()).toEqual(cover(6, 0, 6));
    expect(host("reef3d-key-spot")).toHaveLength(0);
    // Back on the coral: the outline comes again; Escape takes it away with the choice (review 1 on #673).
    for (let i = 0; i < 10; i++) await press("ArrowLeft");
    expect(host("reef3d-key-spot")).toHaveLength(1);
    await press("Escape");
    expect(host("reef3d-key-spot")).toHaveLength(0);
    expect(lit()).toEqual([]);
  });

  it("takes its key listener away when the board goes, and the outline with it", async () => {
    const block = { shape: 6, value: 1, color: 2, source: "converted" as const };
    await mount({ level: "endless" as never, savedReef: craft("endless", [0, 1, 8, 9], [block, polyp(1), polyp(3)], { moves: 1 }) as never });
    await press("1");
    for (let i = 0; i < 10; i++) await press("ArrowUp");
    for (let i = 0; i < 10; i++) await press("ArrowLeft");
    expect(host("reef3d-key-spot")).toHaveLength(1);
    expect(listeners.size).toBe(1);
    const [gone] = [...listeners];
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(listeners.size).toBe(0);
    // A key the page still had on its way does nothing and isn't kept from the page.
    const e = keyEvent({ key: "Enter", code: "Enter" });
    await act(async () => { gone!(e); });
    expect(e.prevented).toBe(false);
    expect(saves).toHaveLength(1);
  });

  it("puts the coral back with Escape and pauses with P, once a press", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    await press("1");
    expect(host("reef3d-selected")).toHaveLength(1);
    expect(await press("Escape")).toBe(true);
    expect(host("reef3d-selected")).toHaveLength(0);
    expect(lit()).toEqual([]);
    await press("Enter");
    expect(saves).toHaveLength(1);
    expect(await press("p")).toBe(true);
    expect(pauses).toBe(1);
    await press({ key: "P", code: "KeyP" });
    expect(pauses).toBe(2);
    await press({ key: "p", code: "KeyP", repeat: true });
    expect(pauses).toBe(2);
  });

  it("leaves Enter and Space on a button, typing in a field and browser shortcuts to the page", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    await press("1");
    const button = { closest: (s: string) => s.includes("button") };
    expect(await press({ key: "Enter", code: "Enter", target: button })).toBe(false);
    expect(await press({ key: " ", code: "Space", target: button })).toBe(false);
    expect(saves).toHaveLength(1);
    const field = { closest: (s: string) => s.includes("input") };
    expect(await press({ key: "2", code: "Digit2", target: field })).toBe(false);
    expect(await press({ key: "p", code: "KeyP", ctrlKey: true })).toBe(false);
    expect(pauses).toBe(0);
    expect(await press("Enter")).toBe(true);
    expect(saves).toHaveLength(2);
  });

  it("does nothing while the round isn't active, even a key landing as Pause opens, and plays on once it is", async () => {
    const p = { level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never };
    await mount(p);
    await press("1");
    expect(lit()).toEqual([4 * 8 + 3]);
    // A key already on its way as Pause opens: the board's listener, called after the round turned inactive.
    const [queued] = [...listeners];
    const late = ["Enter", "ArrowRight", "2", "Escape", "p"].map(k => keyEvent({ key: k, code: CODES[k] }));
    hoisted.windowAction = () => { for (const e of late) queued!(e); };
    await rerender({ ...p, active: false });
    expect(hoisted.windowAction).toBeNull();
    await frames(5);
    expect(saves).toHaveLength(1);
    expect(pauses).toBe(0);
    // Not taken, and not kept from the page either: the Pause sheet's own buttons and the page's scroll still get them.
    expect(late.map(e => e.prevented)).toEqual([false, false, false, false, false]);
    // Under Pause the board listens to no key at all.
    expect(listeners.size).toBe(0);
    for (const k of ["Enter", "1", "ArrowRight", "Escape", "p"]) queued!(keyEvent({ key: k, code: CODES[k] }));
    await frames(5);
    expect(saves).toHaveLength(1);
    expect(pauses).toBe(0);
    await rerender({ ...p, active: true });
    expect(listeners.size).toBe(1);
    await press("Enter");
    expect(saves).toHaveLength(2);
  });
});

describe("RB1.16 the first-drop hint and the keyboard (review 1 on #673)", () => {
  it("keeps \"Drag a coral onto the reef\" off the reef while a coral is chosen and aimed by keys, and brings it back on Escape", async () => {
    await mount({ firstDropHint: true });
    expect(host("reef3d-first-drop")).toHaveLength(1);
    await press("1");
    expect(lit().length).toBeGreaterThan(0);
    expect(host("reef3d-first-drop"), "chosen and aimed").toHaveLength(0);
    await press("ArrowLeft");
    expect(host("reef3d-first-drop"), "moved").toHaveLength(0);
    await press("Escape");
    expect(host("reef3d-first-drop"), "put back").toHaveLength(1);
    // A drop by keys: the hint is gone in the commit that records it, and stays gone (review 2 on #673).
    await press("1");
    const before = saves.length;
    await act(async () => { for (const f of [...listeners]) f(keyEvent({ key: "Enter", code: "Enter" })); });
    expect(saves.length, "the drop is saved").toBeGreaterThan(before);
    expect(host("reef3d-first-drop"), "right after the drop").toHaveLength(0);
    for (let i = 0; i < 30; i++) { await frames(1); expect(host("reef3d-first-drop"), `${i + 1} frames after`).toHaveLength(0); }
  });
});

describe("RB1.16 the play surface's keyboard focus ring (reviews 1 and 2 on #673)", () => {
  /** The style rules the surface renders, as the browser reads them. */
  const rules = () => surface().findAll(n => n.type === "style").map(n => String(n.props.children));
  it("draws a two-tone ring (dark edge, light inside) from a live :focus-visible rule on the surface's own attribute", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    expect(REEF3D_FOCUS_RING).toBe(`inset 0 0 0 3px ${REEF3D_SPOT_EDGE}, inset 0 0 0 6px ${REEF3D_SPOT_DASH}`);
    expect(rules()).toEqual([REEF3D_FOCUS_RING_CSS]);
    expect(REEF3D_FOCUS_RING_CSS).toBe(`[${REEF3D_RING_ATTRIBUTE}]:focus-visible{box-shadow:${REEF3D_FOCUS_RING}}`);
    // The rule's selector is the surface's own attribute, and nothing else on the board carries it.
    expect(surface().props[REEF3D_RING_ATTRIBUTE]).toBe("");
    expect(root!.root.findAll(n => typeof n.type === "string" && n.props[REEF3D_RING_ATTRIBUTE] !== undefined)).toHaveLength(1);
    // The default outline stays off, and no inline shadow is ever set: one would hide the rule.
    expect(surface().props.style.outline).toBe("none");
    expect(surface().props.style.boxShadow).toBeUndefined();
  });

  it("leaves the ring to the browser when a reef focused by a pointer is then played by keys: no focus event is needed", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    // Nothing on the surface listens for focus to decide the ring, so a switch to keys with focus already on the reef
    // (a click, or Resume handing focus back) cannot miss it.
    expect(surface().props.onFocus).toBeUndefined();
    const round = last(), frame = boardFrameOf(W, H, round), { down } = fingerPath(frame, round, 0, 0, 0);
    await mouse("down", 1, down.x, down.y);
    await mouse("up", 1, down.x, down.y);
    await frames(1);
    expect(surface().props.style.boxShadow, "after the pointer").toBeUndefined();
    expect(rules(), "after the pointer").toEqual([REEF3D_FOCUS_RING_CSS]);
    expect(await press("2")).toBe(true);
    expect(await press("ArrowLeft")).toBe(true);
    expect(surface().props.style.boxShadow, "after the keys").toBeUndefined();
    expect(rules(), "after the keys").toEqual([REEF3D_FOCUS_RING_CSS]);
    await act(async () => { surface().props.onBlur({}); });
    expect(rules(), "after blur").toEqual([REEF3D_FOCUS_RING_CSS]);
  });
});

describe("RB1.16 the band's buttons on the web (review 1 on #673)", () => {
  // Enter and Space on the focused Finish and Show a fit, on react-native-web's own <button>, and Free Play's ten drops
  // by keys finished with each: tests/reef-3d-band-web.test.tsx (review 2 on #673).
  it("leaves a pointer's click to the press it ends: a mouse on Finish finishes once, and a click mid-press does nothing", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [0], [polyp(), polyp(1), polyp(3)], { moves: 1, score: 10 }) as never });
    const button = host("reef3d-finish")[0]!, at = { nativeEvent: { locationX: 20, locationY: 20, pageX: 200, pageY: 100 } };
    // A pointer's click (detail 1) on its own presses nothing: the responder's release does.
    await act(async () => { button.props.onClick({ detail: 1 }); });
    await frames(2);
    expect(ends).toHaveLength(0);
    // A keyboard click while a finger holds the button down leaves that press its own.
    await act(async () => { button.props.onResponderGrant(at); button.props.onClick({ detail: 0 }); });
    await frames(2);
    expect(ends).toHaveLength(0);
    await act(async () => { button.props.onResponderRelease(at); button.props.onClick({ detail: 1 }); });
    await frames(2);
    expect(ends).toHaveLength(1);
    expect(last().status).toBe("stopped");
  });

  it("presses nothing from a keyboard click while the round isn't active", async () => {
    const p = { level: "endless" as never, savedReef: craft("endless", [0], [polyp(), polyp(1), polyp(3)], { moves: 1, score: 10 }) as never };
    await mount(p);
    const click = host("reef3d-finish")[0]!.props.onClick;
    hoisted.windowAction = () => click({ detail: 0 });
    await rerender({ ...p, active: false });
    await frames(5);
    expect(ends).toHaveLength(0);
    expect(last().status).toBe("playing");
  });
});

describe("RB1.16 the mouse", () => {
  it("lifts the coral on the press, shows the landing light after 8 pt of drag, and drops it on release", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    const round = last(), frame = boardFrameOf(W, H, round), { down, at } = fingerPath(frame, round, 0, 2, 5);
    await mouse("down", 1, down.x, down.y);
    await frames(1);
    expect(hoisted.scene?.held, "lifted on the press").toBeTruthy();
    expect(tones).toEqual(["reef3d-pick"]);
    await mouse("move", 1, down.x + 5, down.y);
    await frames(1);
    expect(lit(), "under 8 pt: no light").toEqual([]);
    await mouse("move", 1, at.x, at.y);
    await frames(1);
    expect(lit()).toEqual([2 * 8 + 5]);
    await mouse("up", 1, at.x, at.y);
    await frames(1);
    expect(saves).toHaveLength(2);
    expect(last().board[2 * 8 + 5]).toBeGreaterThan(0);
  });

  it("floats a coral let go off the reef home in silence, placing nothing", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    const round = last(), frame = boardFrameOf(W, H, round), { down } = fingerPath(frame, round, 1, 0, 0);
    await mouse("down", 1, down.x, down.y);
    await mouse("move", 1, down.x, 4);
    await frames(1);
    expect(lit()).toEqual([]);
    await mouse("up", 1, down.x, 4);
    await frames(3);
    expect(saves).toHaveLength(1);
    // Floating home: drawn in the hand on its way back to slot 2.
    expect(hoisted.scene?.held).toBeTruthy();
    await frames(60);
    expect(hoisted.scene?.held).toBeNull();
    expect(tones).toEqual(["reef3d-pick"]);
  });

  it("lets only the pointer that lifted the coral move, drop or cancel it: another pointer's move, release and cancel do nothing", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    const round = last(), frame = boardFrameOf(W, H, round), { down, at } = fingerPath(frame, round, 0, 2, 5), far = fingerPath(frame, round, 0, 6, 1).at;
    await mouse("down", 1, down.x, down.y);
    await mouse("move", 1, at.x, at.y);
    await frames(1);
    const held = { ...hoisted.scene!.held! };
    expect(lit()).toEqual([2 * 8 + 5]);
    // A second pointer, on the reef elsewhere: its press, move, release and cancel are not the owner's.
    await mouse("down", 2, far.x, far.y);
    await mouse("move", 2, far.x, far.y);
    await frames(1);
    expect(hoisted.scene?.held, "held where the owner left it").toEqual(held);
    expect(lit()).toEqual([2 * 8 + 5]);
    await mouse("up", 2, far.x, far.y);
    await mouse("cancel", 2, 0, 0);
    await frames(1);
    expect(saves).toHaveLength(1);
    expect(hoisted.scene?.held).toEqual(held);
    expect(lit()).toEqual([2 * 8 + 5]);
    // The owner still drops it where its light shows.
    await mouse("up", 1, at.x, at.y);
    await frames(1);
    expect(saves).toHaveLength(2);
    expect(last().board[2 * 8 + 5]).toBeGreaterThan(0);
    expect(last().board[6 * 8 + 1]).toBe(0);
  });

  it("floats the coral home with nothing placed when its own pointer is cancelled", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    const round = last(), frame = boardFrameOf(W, H, round), { down, at } = fingerPath(frame, round, 0, 2, 5);
    await mouse("down", 1, down.x, down.y);
    await mouse("move", 1, at.x, at.y);
    await frames(1);
    expect(lit()).toEqual([2 * 8 + 5]);
    await mouse("cancel", 1, 0, 0);
    await frames(1);
    expect(lit()).toEqual([]);
    await mouse("up", 1, at.x, at.y);
    await frames(60);
    expect(saves).toHaveLength(1);
    expect(hoisted.scene?.held).toBeNull();
    expect(last().board[2 * 8 + 5]).toBe(0);
  });

  it("places nothing from the owner's release landing as Pause opens: the coral floats home", async () => {
    const p = { level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never };
    await mount(p);
    const round = last(), frame = boardFrameOf(W, H, round), { down, at } = fingerPath(frame, round, 0, 2, 5);
    await mouse("down", 1, down.x, down.y);
    await mouse("move", 1, at.x, at.y);
    await frames(1);
    expect(lit()).toEqual([2 * 8 + 5]);
    // The release was already on its way, through the surface's handler from before Pause.
    const up = surface().props.onPointerUp;
    hoisted.windowAction = () => up(pointer(1, at.x, at.y));
    await rerender({ ...p, active: false });
    expect(hoisted.windowAction).toBeNull();
    await frames(5);
    expect(saves).toHaveLength(1);
    await rerender({ ...p, active: true });
    await frames(60);
    expect(saves).toHaveLength(1);
    expect(hoisted.scene?.held).toBeNull();
    expect(last().board[2 * 8 + 5]).toBe(0);
  });
});

/** A seed the planning bot wins World 1 level 1 with, played out first on the pure engine. */
function winningSeed() {
  for (let seed = 1; seed < 60; seed++) {
    let s = createReef3D("w1-1" as never, seed, false);
    for (let i = 0; i < 300 && s.status === "playing"; i++) s = reduceReef3D(s, { type: "place", ...showReef3DFit(s)! });
    if (s.status === "cleared") return seed;
  }
  throw new Error("no seed");
}
/** One drop by keys: the coral's number, arrows from where its light starts to (row, col), then Enter. */
async function keyDrop(m: { slot: number; row: number; col: number }) {
  const shape = last().pieces[m.slot]!.shape, coral = CORALS[shape]!;
  await press(String(m.slot + 1));
  const first = lit()[0]!, [r0, c0] = coral.cells[0]!;
  let row = Math.floor(first / 8) - r0, col = (first % 8) - c0;
  while (row !== m.row) { await press(row < m.row ? "ArrowDown" : "ArrowUp"); row += row < m.row ? 1 : -1; }
  while (col !== m.col) { await press(col < m.col ? "ArrowRight" : "ArrowLeft"); col += col < m.col ? 1 : -1; }
  expect(lit(), `light for ${JSON.stringify(m)}`).toEqual(cover(shape, m.row, m.col));
  await press("Enter");
}
async function mouseDrop(m: { slot: number; row: number; col: number }) {
  const round = last();
  await dragCoral(mouse, boardFrameOf(W, H, round), round, m);
  await frames(1);
}
async function playOut(drop: (m: { slot: number; row: number; col: number }) => Promise<void>, until: () => boolean, most = 300) {
  let drops = 0;
  for (let i = 0; i < most && !until(); i++) {
    const m = showReef3DFit(last())!, before = saves.length;
    await drop(m);
    // Mid-clear or mid-tide the tray waits: let the moment pass and try again.
    for (let tries = 0; saves.length === before && tries < 12; tries++) { await frames(20); await press("Escape"); await drop(m); }
    expect(saves.length, `drop ${drops}`).toBeGreaterThan(before);
    drops++;
    await frames(40);
  }
  return drops;
}
async function tapFinish() {
  const button = host("reef3d-finish")[0]!, at = { nativeEvent: { locationX: 20, locationY: 20, pageX: 200, pageY: 100 } };
  await act(async () => { button.props.onResponderGrant(at); button.props.onResponderRelease(at); });
  await frames(2);
}

describe("RB1.16 World 1 and Free Play, end to end on the web", () => {
  for (const [how, drop] of [["keys", keyDrop], ["the mouse", mouseDrop]] as const) {
    it(`World 1 level 1 by ${how} alone, to its win`, async () => {
      await mount({ seed: winningSeed() });
      const drops = await playOut(drop, () => ends.length > 0);
      expect(drops).toBeGreaterThan(3);
      expect(last().status).toBe("cleared");
      expect(ends[0]!.result.stars).toBeGreaterThan(0);
    });

  }

  // By keys, Free Play's ten drops and Finish run on react-native-web's own <button>: tests/reef-3d-band-web.test.tsx.
  it("Free Play by the mouse, ten drops and Finish", async () => {
    await mount({ level: "endless" as never, seed: 4242 });
    await playOut(mouseDrop, () => saves.filter(s => s.moves > 0).length >= 10 || ends.length > 0, 10);
    expect(last().status).toBe("playing");
    expect(last().moves).toBeGreaterThanOrEqual(10);
    await tapFinish();
    expect(last().status).toBe("stopped");
    expect(ends).toHaveLength(1);
  });
});

describe("Make Ten on the web", () => {
  it("shows one equation and both totals when a nine passes ten in two directions", async () => {
    const level = reef3DLevel("learn-1")!;
    const opening = createReef3D(level.id, 9, false);
    const board = Array.from({ length: 64 }, (_, space) => space === 7 || space === 56 ? 9 : 0);
    const saved = { ...opening, board, appearance: board.map((value) => value ? 0 : -1),
      pieces: [{ ...polyp(), value: 9 }, { ...polyp(1), value: 6 }, { ...polyp(2), value: 1 }] };
    await mount({ level, savedReef: saved });
    const frame = boardFrameOf(W, H, last());
    const slot = frame.slots[0]!, space = frame.layout.space;
    await mouse("down", 1, slot.x + slot.width / 2, slot.y + slot.height / 2);
    await mouse("move", 1, frame.board.x + space * 7.5, frame.board.y + space * 8 + frame.layout.lift);
    expect(host("reef3d-past-ten-bubble").map((bubble) => bubble.children)).toEqual([["9 + 9 = 18"]]);
    expect(host("reef3d-row-total")[0]?.children).toEqual(["Row 8 · 18"]);
    expect(host("reef3d-col-total")[0]?.children).toEqual(["Column 8 · 18"]);
  });

  it("shows both equations, row first, when the row and the column pass ten with different sums", async () => {
    const level = reef3DLevel("learn-1")!;
    const opening = createReef3D(level.id, 9, false);
    const board = Array.from({ length: 64 }, (_, space) => space === 56 ? 4 : space === 7 ? 6 : 0);
    const saved = { ...opening, board, appearance: board.map((value) => value ? 0 : -1),
      pieces: [{ ...polyp(), value: 7 }, { ...polyp(1), value: 6 }, { ...polyp(2), value: 1 }] };
    await mount({ level, savedReef: saved });
    const frame = boardFrameOf(W, H, last());
    const slot = frame.slots[0]!, space = frame.layout.space;
    await mouse("down", 1, slot.x + slot.width / 2, slot.y + slot.height / 2);
    await mouse("move", 1, frame.board.x + space * 7.5, frame.board.y + space * 8 + frame.layout.lift);
    expect(host("reef3d-past-ten-bubble").map((bubble) => bubble.children)).toEqual([["4 + 7 = 11"], ["6 + 7 = 13"]]);
    expect(host("reef3d-row-total")[0]?.children).toEqual(["Row 8 · 11"]);
    expect(host("reef3d-col-total")[0]?.children).toEqual(["Column 8 · 13"]);
  });

  for (const [how, drop] of [["keys", keyDrop], ["mouse", mouseDrop]] as const) {
    it(`refuses past ten and finishes for three stars by ${how}`, async () => {
      const level = reef3DLevel("learn-1")!;
      const opening = createReef3D(level.id, 9, false);
      const saved = { ...opening, pieces: [{ ...polyp(), value: 6 }, { ...polyp(1), value: 7 }, { ...polyp(2), value: 1 }] };
      const result = vi.fn();
      await mount({ level, savedReef: saved, onResult: result });
      const pastTen = { slot: 1, row: 7, col: 1 };
      if (how === "keys") {
        await press("2");
        for (const key of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowLeft"]) await press(key);
        expect(lit()).toEqual([]);
        expect(host("reef3d-key-spot")).toHaveLength(1);
        await press("Enter");
        expect(host("reef3d-past-ten-bubble")[0]?.children).toEqual(["4 + 7 = 11"]);
        expect(last().pastTen).toBe(0);
        await press("Enter");
      } else {
        await mouseDrop(pastTen);
      }
      expect(last()).toMatchObject({ pastTen: 1, moves: 0, helped: false });
      const tonesBefore = tones.length;
      await mouseDrop(pastTen);
      expect(last().pastTen).toBe(1);
      expect(tones.slice(tonesBefore)).toEqual(["reef3d-pick"]);
      // Repeat as two pointer taps in the same round. The pair is already counted.
      const frame = boardFrameOf(W, H, last());
      const slot = frame.slots[1], board = frame.board, cell = frame.layout.space;
      const tap = async (x: number, y: number) => { await mouse("down", 1, x, y); await mouse("up", 1, x, y); };
      await tap(slot.x + slot.width / 2, slot.y + slot.height / 2);
      await tap(board.x + cell * 1.5, board.y + cell * 7.5);
      expect(host("reef3d-past-ten-bubble")).toHaveLength(1);
      await tap(board.x + cell * 1.5, board.y + cell * 7.5);
      expect(host("reef3d-pip-total")).toHaveLength(1);
      expect(last().pastTen).toBe(1);
      await press("1");
      await press("ArrowUp");
      expect(host("reef3d-row-total")).toHaveLength(1);
      expect(host("reef3d-pip-total")).toHaveLength(0);
      await playOut(drop, () => last().status === "cleared", 12);
      await frames(75);
      expect(result).toHaveBeenCalledWith(expect.objectContaining({ stars: 3 }), true);
    });
  }
});
