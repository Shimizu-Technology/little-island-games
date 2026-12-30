/**
 * RB1.16 (issue #590), review 2 on #673: Free Play's Finish and Show a fit by keys on the web, drawn by the real
 * react-native-web the web build ships (not a stand-in for React Native's View), so the band's buttons are the
 * `<button>` elements react-native-web renders, with the click handler it wires to them.
 *
 * What a browser does with Enter or Space on a focused `<button>` is played here in its two steps: the keydown reaches
 * the page first (the board must leave it alone, because the key's target is that button), then, unprevented, the
 * button clicks itself with no pointer behind the click (`detail` 0). The key's target is the node of the rendered
 * button itself, and its `closest()` answers from that element's own tag and role.
 *
 * The repo has no browser DOM test lane (no jsdom or happy-dom); a checked-in browser run waits on shared
 * infrastructure. The review's own Chromium run (Tab, Enter and Space on the real buttons, two ten-drop rounds
 * finished) is recorded in the PR.
 */
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import { createReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import { CORALS } from "../src/arcade/games/reef-builder/play/corals";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import type { Reef3DState } from "../src/arcade/games/reef-builder/play/state";
import { craft, polyp } from "./helpers/reef-3d-fx";

const hoisted = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  landing: [] as number[],
}));
// The web build's React Native: react-native-web itself.
vi.mock("react-native", async () => await vi.importActual("react-native-web"));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("expo-haptics", () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/arcade/games/reef-builder/play/Surface", async () => await vi.importActual("../src/arcade/games/reef-builder/play/Surface.web"));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { hoisted.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class { update(f: { landing: number[] }) { hoisted.landing = [...f.landing]; } render() {} dispose() {} },
}));

const W = 393, H = 852 - 59 - 34;
let root: TestRenderer.ReactTestRenderer | undefined;
const saves: Reef3DState[] = [];
const ends: unknown[] = [];
/** The page: the board's key listeners, as the browser keeps them. */
const listeners = new Set<(e: unknown) => void>();
const page = {
  addEventListener: (type: string, f: (e: unknown) => void) => { if (type === "keydown") listeners.add(f); },
  removeEventListener: (type: string, f: (e: unknown) => void) => { if (type === "keydown") listeners.delete(f); },
};

/**
 * Each rendered element's node, made from the element itself: its tag, and a `closest()` that answers for the element's
 * own tag, role and href (the band's buttons are the key's target themselves, so no ancestor is needed).
 */
type Node = { tagName: string; testID?: string; closest(selector: string): Node | null };
const nodes = new Map<string, Node>();
function nodeOf(el: React.ReactElement): Node {
  const type = String(el.type), p = el.props as Record<string, unknown>;
  const matches = (one: string) => {
    const m = /^([a-z]*)((?:\[[^\]]+\])*)$/.exec(one.trim());
    if (!m) return false;
    if (m[1] && m[1] !== type) return false;
    for (const [, key, value] of m[2].matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
      const have = p[key!];
      if (have === undefined || (value !== undefined && String(have) !== value)) return false;
    }
    return true;
  };
  const node: Node = { tagName: type.toUpperCase(), testID: p["data-testid"] as string | undefined, closest: (sel) => (sel.split(",").some(matches) ? node : null) };
  if (node.testID) nodes.set(node.testID, node);
  return node;
}

async function mount(p: Partial<ReefBoard3DProps> = {}) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const { reef3DLevel } = await import("../src/arcade/games/reef-builder/play/levels3d");
  const props = {
    level: reef3DLevel("w1-1")!, seed: 9, helper: false, active: true, width: W, height: H, outfit: "island", haptics: false,
    onResult: () => {}, onEnd: (e: unknown) => { ends.push(e); }, onSaveReef: (s: unknown) => { saves.push(s as Reef3DState); },
    onTone: (() => {}) as never, onSay: (() => false) as never, debug: false, family: { mode: "solo", strength: "gentle", names: ["Tester"] }, scores: [],
    onPause: () => {},
    ...p,
  } as ReefBoard3DProps;
  await act(async () => { root = TestRenderer.create(<ReefBoard3D {...props}/>, { createNodeMock: nodeOf }); });
  await frames(12);
}
async function frames(n: number) { await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, hoisted.gl!.active ? 1 / 60 : 0); }); }
const last = () => {
  const saved = saves.at(-1);
  if (saved) return saved;
  const p = root!.root.findAll(n => typeof n.props.seed === "number" && typeof n.props.onSaveReef === "function")[0].props as ReefBoard3DProps;
  return createReef3D(p.level === "endless" ? "endless" : p.level.id, p.seed, p.helper);
};
/** The rendered element with this test ID (react-native-web writes it as `data-testid`). */
const hostOf = (id: string): ReactTestInstance | undefined => root!.root.findAll(n => typeof n.type === "string" && n.props["data-testid"] === id)[0];

type Key = { key: string; code: string; target?: unknown; repeat?: boolean };
const CODES: Record<string, string> = { 1: "Digit1", 2: "Digit2", 3: "Digit3", Enter: "Enter", " ": "Space", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", Escape: "Escape" };
function keyEvent(k: Key) {
  const e = { key: k.key, code: k.code, repeat: !!k.repeat, ctrlKey: false, metaKey: false, altKey: false, target: k.target ?? null, prevented: false, preventDefault() { e.prevented = true; } };
  return e;
}
async function press(key: string, target?: unknown) {
  const e = keyEvent({ key, code: CODES[key]!, target });
  await act(async () => { for (const f of [...listeners]) f(e); });
  await frames(1);
  return e.prevented;
}
const cover = (shape: number, row: number, col: number) => CORALS[shape]!.cells.map(([r, c]) => (row + r) * 8 + col + c).sort((a, b) => a - b);
const lit = () => [...hoisted.landing].sort((a, b) => a - b);

/** One drop by keys: the coral's number, the arrows from where its light starts to (row, col), then Enter. */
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
async function tenDrops() {
  for (let drops = 0; drops < 10 && !ends.length; drops++) {
    const m = showReef3DFit(last())!, before = saves.length;
    await keyDrop(m);
    for (let tries = 0; saves.length === before && tries < 12; tries++) { await frames(20); await press("Escape"); await keyDrop(m); }
    expect(saves.length, `drop ${drops}`).toBeGreaterThan(before);
    await frames(40);
  }
}
/**
 * Enter or Space on the focused band button, as the browser runs it: the keydown with that button as its target, left
 * to the page, then the button's own click with no pointer behind it, through the handler react-native-web put on it.
 */
async function keyOnButton(id: string, key: "Enter" | " ") {
  const button = hostOf(id)!;
  expect(button.type, `${id} is drawn as a real button`).toBe("button");
  expect(button.props.type).toBe("button");
  const target = nodes.get(id);
  expect(target?.tagName, `${id}'s node`).toBe("BUTTON");
  expect(await press(key, target), `${key} on ${id} left to the button`).toBe(false);
  await act(async () => { button.props.onClick({ detail: 0, type: "click", nativeEvent: { detail: 0 }, preventDefault() {}, stopPropagation() {}, isDefaultPrevented: () => false, isPropagationStopped: () => false, persist() {} }); });
  await frames(2);
}

beforeEach(() => {
  hoisted.gl = null; hoisted.landing = [];
  saves.length = 0; ends.length = 0; listeners.clear(); nodes.clear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", page);
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

describe("RB1.16 Free Play's band buttons by keys, on react-native-web's own <button> (review 2 on #673)", () => {
  for (const key of ["Enter", " "] as const) {
    it(`plays ten drops by keys and finishes with ${key === " " ? "Space" : "Enter"} on the focused Finish, once`, async () => {
      await mount({ level: "endless" as never, seed: 4242 });
      expect(listeners.size).toBe(1);
      await tenDrops();
      expect(last().status).toBe("playing");
      expect(last().moves).toBeGreaterThanOrEqual(10);
      expect(ends).toHaveLength(0);
      await keyOnButton("reef3d-finish", key);
      expect(last().status).toBe("stopped");
      expect(ends).toHaveLength(1);
      // Finish is gone with the round in play, so a second key has no button to press.
      expect(hostOf("reef3d-finish")).toBeUndefined();
    });
  }

  for (const key of ["Enter", " "] as const) {
    it(`lights Show a fit's plan with ${key === " " ? "Space" : "Enter"} on the focused button, and places nothing`, async () => {
      // A fresh board for each key, so one key's light can never stand in for the other's (review 3 on #673).
      const reef = craft("endless", [0], [polyp(), polyp(1), polyp(3)], { moves: 1, score: 10 });
      await mount({ level: "endless" as never, helper: true, savedReef: { ...reef, helper: true, helped: true, hearts: reef.rules.helperHearts } as never });
      expect(lit(), `${key}: nothing lit before the key`).toEqual([]);
      await keyOnButton("reef3d-show-fit", key);
      const fit = showReef3DFit(last())!;
      expect(lit(), `${key}: Show a fit's light`).toEqual(cover(last().pieces[fit.slot]!.shape, fit.row, fit.col));
      expect(saves).toHaveLength(1);
      expect(ends).toHaveLength(0);
    });
  }

  it("leaves the same keys on the reef to the board: Enter there places, and is taken", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    await press("1");
    // The play surface is the key's target: not a button, so the board takes Enter and places the coral.
    const reef = hostOf("reef-touch")!, target = nodeOf({ type: reef.type, props: reef.props } as React.ReactElement);
    expect(target.tagName).toBe("DIV");
    expect(target.closest("button, [role=\"button\"]")).toBeNull();
    expect(await press("Enter", target)).toBe(true);
    expect(saves).toHaveLength(2);
  });
});
