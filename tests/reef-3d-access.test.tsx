/**
 * RB1.16 (issue #590): Reef Builder 3D with VoiceOver and TalkBack, on the real board (play/Board3D.tsx; the lagoon
 * and the GL stage stood in, and React Native's AccessibilityInfo stood in by a recorder of what the board says and
 * where it sends the reader).
 *
 * - **The tray and the reef as buttons**: "Coral 2 of 3, Boot, four spaces, fits", and each of the 64 spaces "Row 3,
 *   column 5, empty", its coral, fish or light; none of them drawn while no screen reader runs.
 * - **A double tap**: iOS sends it to `onAccessibilityTap` alone (without one it touches the middle of the view), and
 *   Android sends "activate"; every coral and space answers both, once each.
 * - **Choosing, aiming and placing**: "fits here, clears one row" or "doesn't fit here", then a second double tap
 *   places; the custom actions move the spot one space and the reader follows it.
 * - **What the round says**: clears, fish freed, the streak in words ("streak 12" where the badge shows "×12"), Clean
 *   Reef, a tide with the hearts left (then the reader goes to the first tray coral), and both endings, each moment's
 *   lines joined into one announcement.
 * - **Inactive means inactive**: under Pause nothing chooses, places or speaks, even a double tap landing as Pause
 *   opens; lines wait, and once play is back they wait the lead before speaking, joined.
 * - **VoiceOver finishes World 1 level 1** by double taps alone.
 */
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import type { ArcadeLevel } from "../src/arcade/types";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import { ROCK_VALUE } from "../src/arcade/games/reef-builder/play/corals";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { createReef3D, reduceReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import type { Reef3DLevelId, Reef3DState, Reef3DTrayPiece } from "../src/arcade/games/reef-builder/play/state";
import { accessibleTestReef, craft, polyp, preTide, rowCells } from "./helpers/reef-3d-fx";

const hoisted = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  reader: true,
  /** What reached the reader, in order: "say: <words>" and "focus: <testID>". */
  heard: [] as string[],
  windowAction: null as null | (() => void),
  dims: { width: 393, height: 852, fontScale: 1 },
  /** The screen reader's "screenReaderChanged" listeners, as the app's hook keeps them. */
  readerListeners: new Set<(on: boolean) => void>(),
}));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Platform: { OS: "ios" },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(hoisted.reader),
    addEventListener: (kind: string, f: (on: boolean) => void) => {
      if (kind === "screenReaderChanged") hoisted.readerListeners.add(f);
      return { remove() { hoisted.readerListeners.delete(f); } };
    },
    announceForAccessibility: (words: string) => { hoisted.heard.push(`say: ${words}`); },
    sendAccessibilityEvent: (node: { testID?: string } | null, kind: string) => { hoisted.heard.push(`${kind}: ${node?.testID ?? "?"}`); },
  },
  useWindowDimensions: () => hoisted.dims,
}));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("expo-haptics", () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/arcade/kit3d/GLStage", async () => {
  const R = await import("react");
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      hoisted.gl = p;
      // A child's effects run before the board's own: a double tap run here lands after the board has marked itself
      // inactive and before its Pause effect has frozen the reef.
      R.useEffect(() => { if (!p.active && hoisted.windowAction) { const a = hoisted.windowAction; hoisted.windowAction = null; a(); } }, [p.active]);
      return null;
    },
  };
});
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));

/** A Boot, as a converted round carries it (Free Play deals it only later in a round). */
const BOOT: Reef3DTrayPiece = { shape: 12, value: 1, color: 3, source: "converted" };
let W = 393, H = 852 - 59 - 34;
let root: TestRenderer.ReactTestRenderer | undefined;
const saves: Reef3DState[] = [];
const ends: { result: { stars: number; reason?: string } }[] = [];
async function element(p: Partial<ReefBoard3DProps>) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const props = {
    level: reef3DLevel("w1-1")! as ArcadeLevel, seed: 9, helper: false, active: true, width: W, height: H, outfit: "island", haptics: false,
    onResult: () => {}, onEnd: (e: never) => { ends.push(e); }, onSaveReef: (s: unknown) => { saves.push(s as Reef3DState); },
    onTone: (() => {}) as never, onSay: (() => false) as never, debug: false, family: { mode: "solo", strength: "gentle", names: ["Tester"] }, scores: [],
    ...p,
  } as ReefBoard3DProps;
  return accessibleTestReef(p => <ReefBoard3D {...props} {...p}/>).Board(props);
}
/** Host views get a node carrying their testID, so the reader's focus moves can be read back. */
const nodes = { createNodeMock: (el: React.ReactElement) => ({ testID: (el.props as { testID?: string }).testID }) };
async function mount(p: Partial<ReefBoard3DProps> = {}) {
  const el = await element(p);
  await act(async () => { root = TestRenderer.create(el, nodes); });
  // The screen reader's answer arrives as a promise.
  await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
  await frames(12);
}
async function rerender(p: Partial<ReefBoard3DProps>) { const el = await element(p); await act(async () => { root!.update(el); }); }
async function frames(n: number) { await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, hoisted.gl!.active ? 1 / 60 : 0); }); }
const last = () => saves[saves.length - 1]!;
const host = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === "string");
const coral = (slot: number) => host(`reef3d-reader-coral-${slot}`)[0]!;
const space = (row: number, col: number) => host(`reef3d-reader-space-${row * 8 + col}`)[0]!;
const labelOf = (v: ReactTestInstance) => String(v.props.accessibilityLabel);
/** A VoiceOver double tap as iOS sends it: to the tap handler, or else (none there) as a touch in the view's middle. */
async function iosDoubleTap(view: ReactTestInstance): Promise<"reader tap" | "middle touch"> {
  if (!view.props.onAccessibilityTap) return "middle touch";
  await act(async () => { view.props.onAccessibilityTap(); });
  return "reader tap";
}
const androidActivate = (view: ReactTestInstance) => act(async () => { view.props.onAccessibilityAction({ nativeEvent: { actionName: "activate" } }); });
const action = (view: ReactTestInstance, name: string) => act(async () => { view.props.onAccessibilityAction({ nativeEvent: { actionName: name } }); });
/** What the reader heard since the last call. */
function heard() { const out = [...hoisted.heard]; hoisted.heard.length = 0; return out; }
/** Two double taps on a space: the first aims (and says if it fits), the second places. */
async function placeBy(slot: number, row: number, col: number) {
  await iosDoubleTap(coral(slot));
  await frames(1);
  await iosDoubleTap(space(row, col));
  await frames(1);
  await iosDoubleTap(space(row, col));
  await frames(1);
}

beforeEach(() => {
  hoisted.gl = null; hoisted.reader = true; hoisted.heard.length = 0; hoisted.windowAction = null; hoisted.readerListeners.clear();
  hoisted.dims = { width: 393, height: 852, fontScale: 1 };
  W = 393; H = 852 - 59 - 34;
  saves.length = 0; ends.length = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

describe("RB1.16 the tray and the reef, read as buttons", () => {
  it.each(["endless", "w1-1"] as const)("%s reads the tray and names placed corals by color", async id => {
    await mount({ level: id === "endless" ? id : reef3DLevel(id)!, savedReef: craft(id, [0, 9], [polyp(), BOOT, polyp(1)], { fish: [9] }) as never });
    expect([0, 1, 2].map(s => labelOf(coral(s)))).toEqual([
      "Coral 1 of 3, Polyp, one space, fits", "Coral 2 of 3, Boot, four spaces, fits", "Coral 3 of 3, Polyp, one space, fits",
    ]);
    for (const s of [0, 1, 2]) expect(coral(s).props).toMatchObject({ accessible: true, accessibilityRole: "button" });
    expect(labelOf(space(0, 0))).toBe("Row 1, column 1, pink coral");
    expect(labelOf(space(1, 1))).toBe("Row 2, column 2, orange coral with a fish");
    expect(labelOf(space(2, 4))).toBe("Row 3, column 5, empty");
    expect(host("reef3d-reader").length).toBe(1);
    const spaces = root!.root.findAll(n => typeof n.type === "string" && /^reef3d-reader-space-\d+$/.test(String(n.props.testID)));
    expect(spaces).toHaveLength(64);
    for (const s of spaces) expect(s.props).toMatchObject({ accessible: true, accessibilityRole: "button" });
    // No coral chosen: the spaces offer only the double tap.
    expect(space(2, 4).props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(["activate"]);
  });

  it("says a coral that fits nowhere doesn't fit, as the tray dims it", async () => {
    // Coral on every other space: only a Polyp fits anywhere.
    const cells = Array.from({ length: 64 }, (_, s) => s).filter(s => (Math.floor(s / 8) + (s % 8)) % 2 === 0);
    await mount({ level: "endless" as never, savedReef: craft("endless", cells, [polyp(), BOOT, null]) as never });
    expect(labelOf(coral(0))).toBe("Coral 1 of 3, Polyp, one space, fits");
    expect(labelOf(coral(1))).toBe("Coral 2 of 3, Boot, four spaces, doesn't fit");
    expect(host("reef3d-reader-coral-2")).toHaveLength(0);
  });

  it("draws none of them while no screen reader runs", async () => {
    hoisted.reader = false;
    await mount();
    expect(host("reef3d-reader")).toHaveLength(0);
    expect(root!.root.findAll(n => typeof n.type === "string" && n.props.onAccessibilityTap && /reader/.test(String(n.props.testID)))).toHaveLength(0);
  });
});

describe("RB1.16 the reader's tray and reef come and go with the screen reader (review 1 on #673)", () => {
  const readerTurns = (on: boolean) => act(async () => { hoisted.reader = on; for (const f of [...hoisted.readerListeners]) f(on); });
  const spaces = () => root!.root.findAll(n => typeof n.type === "string" && /^reef3d-reader-space-\d+$/.test(String(n.props.testID)));
  it.each(["endless", "w4-1"] as const)("%s drops a Move's waiting focus when the reader turns off under Pause (review 2 on #673)", async id => {
    const p = { level: (id === "endless" ? id : reef3DLevel(id)!) as ArcadeLevel | "endless", savedReef: craft(id, [], [polyp(), polyp(1), polyp(3)]) as never };
    const [row, col] = id === "endless" ? [3, 3] : [2, 1];
    const destination = row * 8 + col + 1;
    await mount(p);
    await iosDoubleTap(coral(0));
    await frames(1);
    await iosDoubleTap(space(row, col));
    await frames(1);
    heard();
    // The Move lands as Pause opens: its focus move waits in the queue.
    const el = await element({ ...p, active: false });
    await act(async () => { space(row, col).props.onAccessibilityAction({ nativeEvent: { actionName: "right" } }); root!.update(el); });
    await frames(10);
    expect(heard(), "under Pause").toEqual([]);
    // The reader turns off under Pause, play comes back for 30 frames, then the reader turns on again.
    await readerTurns(false);
    await rerender({ ...p, active: true });
    await frames(30);
    expect(heard(), "reader off").toEqual([]);
    await readerTurns(true);
    for (let i = 0; i < 40; i++) await frames(1);
    const fresh = heard();
    expect(fresh, "the new reader session").not.toContain(`focus: reef3d-reader-space-${destination}`);
    expect(fresh).toEqual([]);
    // A reader that stays on still hears what it does now, after the lead.
    await iosDoubleTap(coral(1));
    await frames(1);
    expect(heard()).toEqual(["say: Polyp chosen"]);
  });

  it("draws them when VoiceOver turns on mid-round, takes them away when it turns off, and stops listening once the board goes", async () => {
    hoisted.reader = false;
    await mount({ level: "endless" as never, savedReef: craft("endless", [9], [polyp(), BOOT, polyp(1)]) as never });
    expect(host("reef3d-reader")).toHaveLength(0);
    expect(hoisted.readerListeners.size).toBe(1);
    await readerTurns(true);
    await frames(2);
    expect(host("reef3d-reader")).toHaveLength(1);
    expect(spaces()).toHaveLength(64);
    expect(labelOf(space(1, 1))).toBe("Row 2, column 2, orange coral");
    expect(labelOf(coral(1))).toBe("Coral 2 of 3, Boot, four spaces, fits");
    // A choice while it runs is said; once it is off, the buttons go and nothing more is said.
    heard();
    await iosDoubleTap(coral(0));
    await frames(1);
    expect(heard()).toEqual(["say: Polyp chosen"]);
    await readerTurns(false);
    await frames(2);
    expect(host("reef3d-reader")).toHaveLength(0);
    expect(spaces()).toHaveLength(0);
    await frames(30);
    expect(heard()).toEqual([]);
    // Back on: the same reef, read again.
    await readerTurns(true);
    await frames(2);
    expect(spaces()).toHaveLength(64);
    await act(async () => { root!.unmount(); });
    root = undefined;
    expect(hoisted.readerListeners.size, "the listener goes with the board").toBe(0);
  });
});

describe("RB1.16 a double tap on iOS and on Android", () => {
  it("chooses each tray coral through iOS's tap handler, and through Android's activate, once each", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), BOOT, polyp(1)]) as never });
    heard();
    for (const slot of [0, 1, 2]) {
      expect(await iosDoubleTap(coral(slot)), `coral ${slot}`).toBe("reader tap");
      await frames(1);
      expect(labelOf(coral(slot)), `coral ${slot}`).toMatch(/, chosen$/);
      expect(heard(), `coral ${slot}`).toEqual([`say: ${slot === 1 ? "Boot" : "Polyp"} chosen`]);
    }
    await androidActivate(coral(1));
    await frames(1);
    expect(labelOf(coral(1))).toMatch(/, chosen$/);
    expect(heard()).toEqual(["say: Boot chosen"]);
  });

  it("aims at each of the 64 spaces through iOS's tap handler, and through Android's activate", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never });
    await iosDoubleTap(coral(0));
    await frames(1);
    heard();
    // Each space once, so none is a second tap: each one aims and says it fits.
    for (let s = 0; s < 64; s++) {
      const row = Math.floor(s / 8), col = s % 8;
      expect(await iosDoubleTap(space(row, col)), `space ${s}`).toBe("reader tap");
      await frames(1);
      expect(heard(), `space ${s}`).toEqual(["say: fits here"]);
      expect(labelOf(space(row, col)), `space ${s}`).toBe(`Row ${row + 1}, column ${col + 1}, empty, landing light, fits here`);
    }
    expect(saves).toHaveLength(1);
    await androidActivate(space(4, 4));
    await frames(1);
    expect(heard()).toEqual(["say: fits here"]);
    await androidActivate(space(4, 4));
    await frames(1);
    expect(saves).toHaveLength(2);
    expect(last().board[4 * 8 + 4]).toBeGreaterThan(0);
  });
});

describe("RB1.16 choosing, aiming and placing", () => {
  it("says \"Choose a coral first\", then \"fits here, clears one row\" or \"doesn't fit here\", and places on the second double tap", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], { fish: [24, 56] }) as never });
    heard();
    await iosDoubleTap(space(3, 7));
    await frames(1);
    expect(heard()).toEqual(["say: Choose a coral first"]);
    await iosDoubleTap(coral(0));
    await frames(1);
    heard();
    await iosDoubleTap(space(3, 7));
    await frames(1);
    expect(heard()).toEqual(["say: fits here, clears one row"]);
    expect(labelOf(space(3, 7))).toBe("Row 4, column 8, empty, landing light, fits here, clears one row");
    await iosDoubleTap(space(3, 0));
    await frames(1);
    expect(heard()).toEqual(["say: doesn't fit here"]);
    expect(labelOf(space(3, 0))).toBe("Row 4, column 1, pink coral with a fish, doesn't fit here");
    expect(saves).toHaveLength(1);
    // Back to the space that fits: the first double tap aims, the second places.
    await iosDoubleTap(space(3, 7));
    await frames(1);
    expect(heard()).toEqual(["say: fits here, clears one row"]);
    expect(saves).toHaveLength(1);
    await iosDoubleTap(space(3, 7));
    await frames(1);
    expect(saves).toHaveLength(2);
    expect(heard()).toEqual(["say: One row cleared. A fish swims free"]);
  });

  it("moves the chosen coral's spot one space with each custom action, and the reader follows it to the new spot", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [5], [polyp(), BOOT, polyp(3)]) as never });
    await iosDoubleTap(coral(0));
    await frames(1);
    expect(space(2, 2).props.accessibilityActions.map((a: { name: string; label?: string }) => a.label ?? a.name)).toEqual(["activate", "Move up", "Move down", "Move left", "Move right"]);
    await iosDoubleTap(space(0, 3));
    await frames(1);
    heard();
    await action(space(0, 3), "right");
    await frames(1);
    // One space right, to (0, 4): the reader follows it there.
    expect(heard()).toEqual(["focus: reef3d-reader-space-4"]);
    expect(labelOf(space(0, 4))).toBe("Row 1, column 5, empty, landing light, fits here");
    await action(space(0, 4), "right");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-5"]);
    expect(labelOf(space(0, 5))).toBe("Row 1, column 6, orange coral, doesn't fit here");
    await action(space(0, 5), "down");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-13"]);
    // At the reef's edge it stays, and says so.
    await action(space(1, 5), "up");
    await frames(1);
    heard();
    await action(space(0, 5), "up");
    await frames(1);
    expect(heard()).toEqual(["say: Edge of the reef"]);
    // A double tap on the new spot (its light) places there.
    await action(space(0, 5), "down");
    await frames(1);
    heard();
    expect(saves).toHaveLength(1);
    await iosDoubleTap(space(1, 5));
    await frames(1);
    expect(saves).toHaveLength(2);
    expect(last().board[13]).toBeGreaterThan(0);
    expect(heard()).toEqual(["say: Placed"]);
  });
});

/** A crafted round with Helper on, as a saved one carries it (Helper's own hearts). */
const helped = (s: Reef3DState): Reef3DState => ({ ...s, helper: true, helped: true, hearts: s.rules.helperHearts });
describe("RB1.16 the first-drop hint and the reader (review 1 on #673)", () => {
  it("keeps \"Drag a coral onto the reef\" off the reef while the reader has a coral chosen or aimed", async () => {
    await mount({ firstDropHint: true });
    expect(host("reef3d-first-drop")).toHaveLength(1);
    await iosDoubleTap(coral(0));
    await frames(1);
    expect(host("reef3d-first-drop"), "chosen").toHaveLength(0);
    await iosDoubleTap(space(0, 0));
    await frames(1);
    expect(host("reef3d-first-drop"), "aimed").toHaveLength(0);
    // The second double tap places: no hint in that commit, nor after (review 2 on #673).
    const before = saves.length;
    await iosDoubleTap(space(0, 0));
    expect(saves.length, "the drop is saved").toBeGreaterThan(before);
    expect(host("reef3d-first-drop"), "right after the drop").toHaveLength(0);
    for (let i = 0; i < 30; i++) { await frames(1); expect(host("reef3d-first-drop"), `${i + 1} frames after`).toHaveLength(0); }
  });
});

describe("RB1.16 the reader's Move goes one space on the reef's 8 by 8 (review 1 on #673)", () => {
  const LONG: Reef3DTrayPiece = { shape: 7, value: 1, color: 1, source: "converted" };
  it("moves a tall Boot up from the bottom row to the row above it, then down to the bottom row and no further", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [BOOT, polyp(1), polyp(3)]) as never });
    await iosDoubleTap(coral(0));
    await frames(1);
    await iosDoubleTap(space(7, 2));
    await frames(1);
    heard();
    await action(space(7, 2), "up");
    await frames(1);
    // Row 8 to row 7, not to the highest row the whole Boot fits on.
    expect(heard()).toEqual(["focus: reef3d-reader-space-50"]);
    expect(labelOf(space(6, 2))).toBe("Row 7, column 3, empty, doesn't fit here");
    await action(space(6, 2), "down");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-58"]);
    await action(space(7, 2), "down");
    await frames(1);
    expect(heard()).toEqual(["say: Edge of the reef"]);
    // Up to where it fits, and its double tap places there.
    for (const s of [50, 42]) { await action(space(Math.floor(s / 8), 2), "up"); await frames(1); }
    expect(heard()).toEqual(["focus: reef3d-reader-space-50", "focus: reef3d-reader-space-42"]);
    expect(labelOf(space(5, 2))).toBe("Row 6, column 3, empty, landing light, fits here");
  });

  it("moves a wide Long coral left and right along the last column, and says the edge past column 8", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [], [LONG, polyp(1), polyp(3)]) as never });
    await iosDoubleTap(coral(0));
    await frames(1);
    await iosDoubleTap(space(3, 7));
    await frames(1);
    heard();
    await action(space(3, 7), "left");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-30"]);
    await action(space(3, 6), "right");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-31"]);
    await action(space(3, 7), "right");
    await frames(1);
    expect(heard()).toEqual(["say: Edge of the reef"]);
    expect(labelOf(space(3, 7))).toBe("Row 4, column 8, empty, doesn't fit here");
    // The top-left corner's edges, up and left.
    await iosDoubleTap(space(0, 0));
    await frames(1);
    heard();
    await action(space(0, 0), "up");
    await frames(1);
    await action(space(0, 0), "left");
    await frames(1);
    expect(heard()).toEqual(["say: Edge of the reef", "say: Edge of the reef"]);
  });
});

describe("RB1.16 the reader's spot and its light are one pair (review 1 on #673)", () => {
  it("a Helper switch under Pause works the light out again: the spot that fitted nearby now doesn't fit, and its double tap places nothing", async () => {
    const p = { level: "endless" as never, helper: true, savedReef: helped(craft("endless", [2 * 8 + 2], [polyp(), polyp(1), polyp(3)])) as never };
    await mount(p);
    await iosDoubleTap(coral(0));
    await frames(1);
    heard();
    await iosDoubleTap(space(2, 2));
    await frames(1);
    expect(heard()).toEqual(["say: fits nearby"]);
    const before = saves.length, board = [...last().board];
    // Pause, Helper off from the sheet, and back to play.
    await rerender({ ...p, active: false });
    await rerender({ ...p, active: false, helper: false });
    await frames(5);
    await rerender({ ...p, active: true, helper: false });
    await frames(30);
    heard();
    expect(last().helper).toBe(false);
    expect(labelOf(space(2, 2))).toBe("Row 3, column 3, green coral, doesn't fit here");
    // The one double tap on that spot: nothing placed, and the spot's line as it is now.
    await iosDoubleTap(space(2, 2));
    await frames(1);
    expect(saves.length === before || last().board.every((v, i) => v === board[i]), "nothing placed").toBe(true);
    expect(heard()).toEqual(["say: doesn't fit here"]);
  });

  it("Show a fit replaces the spot with its own: a double tap on the older spot aims there again and places nothing", async () => {
    const reef = helped(craft("endless", [], [BOOT, null, null]));
    const fit = showReef3DFit(reef)!;
    expect(fit.slot).toBe(0);
    // A spot for the Boot that the plan's light doesn't cover.
    const old = { row: fit.row >= 4 ? 0 : 6, col: fit.col >= 4 ? 0 : 6 };
    await mount({ level: "endless" as never, helper: true, savedReef: reef as never });
    await iosDoubleTap(coral(0));
    await frames(1);
    await iosDoubleTap(space(old.row, old.col));
    await frames(1);
    heard();
    const before = saves.length;
    await act(async () => { host("reef3d-show-fit")[0]!.props.onAccessibilityTap(); });
    await frames(1);
    expect(labelOf(space(fit.row, fit.col))).toMatch(/landing light/);
    expect(labelOf(space(old.row, old.col))).not.toMatch(/landing light/);
    heard();
    // The older spot: its double tap is a first tap again (it aims and says), not a confirm of the plan's light.
    await iosDoubleTap(space(old.row, old.col));
    await frames(1);
    expect(saves).toHaveLength(before);
    expect(heard()).toEqual(["say: fits here"]);
    expect(labelOf(space(old.row, old.col))).toMatch(/landing light, fits here$/);
    // And the plan's own spot, taken again and confirmed, places on its light.
    await iosDoubleTap(space(fit.row, fit.col));
    await frames(1);
    await iosDoubleTap(space(fit.row, fit.col));
    await frames(1);
    expect(saves.length).toBeGreaterThan(before);
    expect(last().board[fit.row * 8 + fit.col]).toBeGreaterThan(0);
  });
});

describe("RB1.16 what the round says", () => {
  it("reads the streak in words, \"streak 12\", where the narrow phone's badge shows \"×12\"", async () => {
    W = 320; H = 568 - 20; hoisted.dims = { width: 320, height: 568, fontScale: 1 };
    await mount({ level: "endless" as never, savedReef: craft("endless", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], { fish: [56], streak: 11, score: 1250 }) as never, textScale: 1.3, helper: true });
    heard();
    await placeBy(0, 3, 7);
    expect(heard().at(-1)).toBe("say: One row cleared. streak 12");
    const badge = host("reef3d-badge-text")[0]!;
    expect(badge.props.children).toBe("×12");
  });

  it("says \"Clean Reef!\" with the clear that empties the reef", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", rowCells(3, 0, 6), [polyp(), polyp(1), polyp(3)]) as never });
    await placeBy(0, 3, 7);
    // No fish on the reef: one arrives on the drop and is freed by its own clear.
    expect(heard().at(-1)).toBe("say: One row cleared. A fish swims free. Clean Reef!");
  });

  it("says the tide and the hearts it leaves in one line, then sends the reader to the fresh tray's first coral", async () => {
    await mount({ level: "endless" as never, savedReef: preTide(3) as never });
    await placeBy(0, 6, 6);
    expect(heard().at(-1)).toBe("say: Placed. No coral fits. A tide washes the reef, 2 hearts left");
    let after: string[] = [];
    for (let i = 0; i < 30 && !after.length; i++) { await frames(10); after = heard(); }
    expect(after).toEqual(["focus: reef3d-reader-coral-0"]);
    expect(labelOf(coral(0))).toMatch(/^Coral 1 of 3, /);
  });

  it("says the last heart's ending: no coral fits, out of hearts, and the result card's title", async () => {
    await mount({ level: "endless" as never, savedReef: preTide(1) as never });
    await placeBy(0, 6, 6);
    expect(heard().at(-1)).toBe("say: Placed. No coral fits. Out of hearts. So close!");
  });

  it("says Free Play's Finish as its result card does", async () => {
    await mount({ level: "endless" as never, savedReef: craft("endless", [0], [polyp(), polyp(1), polyp(3)], { moves: 1, score: 10 }) as never });
    heard();
    await act(async () => { host("reef3d-finish")[0]!.props.onAccessibilityTap(); });
    await frames(1);
    expect(heard()).toEqual(["say: A lovely place to stop"]);
  });
});

describe("RB1.16 inactive means inactive, and lines never talk over the screen", () => {
  it("chooses, aims and places nothing under Pause, even a double tap landing as Pause opens", async () => {
    const p = { level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never };
    await mount(p);
    heard();
    const tap = coral(0).props.onAccessibilityTap;
    hoisted.windowAction = tap;
    await rerender({ ...p, active: false });
    expect(hoisted.windowAction).toBeNull();
    await frames(30);
    expect(labelOf(coral(0))).not.toMatch(/chosen/);
    await iosDoubleTap(coral(0));
    await iosDoubleTap(space(0, 0));
    await iosDoubleTap(space(0, 0));
    await action(space(0, 0), "right");
    await frames(30);
    expect(saves).toHaveLength(1);
    expect(labelOf(coral(0))).not.toMatch(/chosen/);
    expect(heard()).toEqual([]);
    await rerender({ ...p, active: true });
    await iosDoubleTap(coral(0));
    await frames(30);
    expect(labelOf(coral(0))).toMatch(/chosen$/);
  });

  it("holds a line made under Pause, waits 300 ms of play once Pause closes, then says it once, joined with its moment", async () => {
    const p = { level: reef3DLevel("w1-1")! as ArcadeLevel };
    await mount(p);
    heard();
    // Helper switched on from the Pause sheet: the round hears it while paused.
    await rerender({ ...p, active: false, helper: true });
    await frames(60);
    expect(heard()).toEqual([]);
    expect(last().helped).toBe(true);
    await rerender({ ...p, active: true, helper: true });
    // The screen sends the reader to Pause as the sheet closes; the board's line waits for it.
    await frames(1);
    for (let i = 0; i < 16; i++) { await frames(1); expect(heard(), `${i + 2} frames on`).toEqual([]); }
    await frames(3);
    expect(heard()).toEqual([`say: Helper on, ${last().hearts} hearts left`]);
    await frames(60);
    expect(heard()).toEqual([]);
  });

  it("keeps a choice's line in the queue when Pause opens in the same moment: silence until 300 ms of play after it closes, then the line once", async () => {
    const p = { level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never };
    await mount(p);
    heard();
    const el = await element({ ...p, active: false });
    // One batch: the double tap chooses (the round still active), and the screen turns the round inactive.
    await act(async () => { coral(0).props.onAccessibilityTap(); root!.update(el); });
    await frames(60);
    expect(heard(), "under Pause").toEqual([]);
    await rerender({ ...p, active: true });
    await frames(1);
    for (let i = 0; i < 16; i++) { await frames(1); expect(heard(), `${i + 2} frames on`).toEqual([]); }
    await frames(3);
    expect(heard()).toEqual(["say: Polyp chosen"]);
    await frames(60);
    expect(heard()).toEqual([]);
  });

  it("keeps a focus move in the queue the same way: a Move landing as Pause opens sends the reader only 300 ms after it closes", async () => {
    const p = { level: "endless" as never, savedReef: craft("endless", [], [polyp(), polyp(1), polyp(3)]) as never };
    await mount(p);
    await iosDoubleTap(coral(0));
    await frames(1);
    await iosDoubleTap(space(3, 3));
    await frames(1);
    heard();
    const el = await element({ ...p, active: false });
    await act(async () => { space(3, 3).props.onAccessibilityAction({ nativeEvent: { actionName: "right" } }); root!.update(el); });
    await frames(60);
    expect(heard(), "under Pause").toEqual([]);
    await rerender({ ...p, active: true });
    await frames(1);
    for (let i = 0; i < 16; i++) { await frames(1); expect(heard(), `${i + 2} frames on`).toEqual([]); }
    await frames(3);
    expect(heard()).toEqual(["focus: reef3d-reader-space-28"]);
  });
});

describe("VoiceOver finishes a Reef Builder level", () => {
  it.each([["w1-1", 1], ["w4-1", 1], ["w4-1", 3]] as const)("%s from seed %i plays a whole round by double taps alone", async (id, firstSeed) => {
    // A seed the planning bot wins with, played out first on the pure engine.
    let seed: number = firstSeed;
    for (; seed < 60; seed++) {
      let s = createReef3D(id, seed, false);
      for (let i = 0; i < 300 && s.status === "playing"; i++) s = reduceReef3D(s, { type: "place", ...showReef3DFit(s)! });
      if (s.status === "cleared") break;
    }
    expect(seed).toBeLessThan(60);
    if (firstSeed === 1) expect(seed).toBe(1);
    await mount({ seed, level: reef3DLevel(id)! });
    let drops = 0;
    let rockAnchors = 0;
    for (let i = 0; i < 300 && !ends.length; i++) {
      const round = last(), m = showReef3DFit(round);
      expect(m, `drop ${drops}`).toBeTruthy();
      if (round.rules.rocks.includes(m!.space)) rockAnchors++;
      const before = saves.length;
      await placeBy(m!.slot, m!.row, m!.col);
      // Mid-clear or mid-tide the tray waits: let the moment pass and try again.
      for (let tries = 0; saves.length === before && tries < 12; tries++) { await frames(20); await placeBy(m!.slot, m!.row, m!.col); }
      expect(saves.length, `drop ${drops}`).toBeGreaterThan(before);
      expect(last().rules.rocks.every(rock => last().board[rock] === ROCK_VALUE)).toBe(true);
      drops++;
      await frames(40);
    }
    expect(last().status).toBe("cleared");
    const said = heard().filter(l => l.startsWith("say: "));
    const stars = ends[0]!.result.stars;
    expect(said.at(-1)).toMatch(new RegExp(`A happier little reef, ${stars} stars?$`));
    expect(drops).toBeGreaterThan(3);
    if (firstSeed === 3) expect(rockAnchors).toBeGreaterThan(0);
  });
});

const WORLD_SPACES = [
  ["w2-1", []], ["w3-1", []], ["w4-1", [18, 45]],
  ["w5-4", [10, 26, 37, 53]], ["w6-1", [9, 22, 33, 46, 49, 62]],
] as const satisfies readonly (readonly [Reef3DLevelId, readonly number[]])[];

describe("RB1.20 reading Worlds 2–6", () => {
  it.each(WORLD_SPACES)("%s reads and answers iOS double taps on each coral and reef space", async (id, rocks) => {
    const reef = craft(id, [0, 1, 2, 3], [polyp(), polyp(1), BOOT], { fish: [2] });
    await mount({ level: reef3DLevel(id)!, savedReef: reef as never });
    for (const [slot, name] of ["Polyp", "Polyp", "Boot"].entries()) {
      expect(coral(slot).props).toMatchObject({ accessible: true, accessibilityRole: "button" });
      expect(await iosDoubleTap(coral(slot))).toBe("reader tap");
      await frames(1);
      expect(heard()).toEqual([`say: ${name} chosen`]);
    }
    const occupied = ["pink coral", "orange coral", "green coral with a fish", "purple coral"];
    for (let s = 0; s < 64; s++) {
      const row = Math.floor(s / 8), col = s % 8, view = space(row, col);
      const status = (rocks as readonly number[]).includes(s) ? "rock" : occupied[s] ?? "empty";
      expect(view.props).toMatchObject({ accessible: true, accessibilityRole: "button" });
      expect(labelOf(view)).toMatch(new RegExp(`^Row ${row + 1}, column ${col + 1}, ${status}(?:,|$)`));
      expect(await iosDoubleTap(view)).toBe("reader tap");
      await frames(1);
      if (status === "rock") expect(heard()).toEqual(["say: doesn't fit here"]);
      else heard();
    }
    expect(saves).toHaveLength(1);
    expect(last().hearts).toBe(reef.hearts);
  });

  it("moves through a rock one space at a time in rows and columns, with a no-fit on the rock", async () => {
    const id = "w4-1";
    const reef = craft(id, [], [polyp(), polyp(1), polyp(3)]);
    await mount({ level: reef3DLevel(id)!, savedReef: reef as never });
    await iosDoubleTap(coral(0));
    await iosDoubleTap(space(2, 1));
    await frames(1);
    heard();
    for (const [from, move, to] of [[17, "right", 18], [18, "right", 19], [19, "left", 18], [18, "up", 10], [10, "down", 18], [18, "down", 26]] as const) {
      await action(space(Math.floor(from / 8), from % 8), move);
      await frames(1);
      expect(heard()).toEqual([`focus: reef3d-reader-space-${to}`]);
      const view = space(Math.floor(to / 8), to % 8);
      if (to === 18) {
        expect(labelOf(view)).toBe("Row 3, column 3, rock, doesn't fit here");
        expect(await iosDoubleTap(view)).toBe("reader tap");
        await frames(1);
        expect(heard()).toEqual(["say: doesn't fit here"]);
        expect(saves).toHaveLength(1);
        expect(last().hearts).toBe(reef.hearts);
      } else {
        expect(labelOf(view)).toMatch(/landing light, fits here$/);
      }
    }
  });

  it("stops at the bottom and right edges when moving past W6's edge rock", async () => {
    const id = "w6-1";
    const reef = craft(id, [], [polyp(), polyp(1), polyp(3)]);
    await mount({ level: reef3DLevel(id)!, savedReef: reef as never });
    await iosDoubleTap(coral(0));
    await iosDoubleTap(space(7, 5));
    await frames(1);
    heard();
    await action(space(7, 5), "right");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-62"]);
    expect(labelOf(space(7, 6))).toBe("Row 8, column 7, rock, doesn't fit here");
    await action(space(7, 6), "down");
    await frames(1);
    expect(heard()).toEqual(["say: Edge of the reef"]);
    await action(space(7, 6), "right");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-63"]);
    expect(labelOf(space(7, 7))).toBe("Row 8, column 8, empty, landing light, fits here");
    await action(space(7, 7), "right");
    await frames(1);
    expect(heard()).toEqual(["say: Edge of the reef"]);
    await action(space(7, 7), "up");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-55"]);
    await action(space(6, 7), "left");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-54"]);
    expect(saves).toHaveLength(1);
  });

  it("moves a Fan's gap corner over a rock and confirms by double-tapping that anchor", async () => {
    const id = "w4-1", reef = craft(id, [], [{ ...polyp(), shape: 11 }, polyp(1), polyp(3)]);
    await mount({ level: reef3DLevel(id)!, savedReef: reef as never });
    await iosDoubleTap(coral(0));
    await iosDoubleTap(space(2, 3));
    await frames(1);
    heard();
    await action(space(2, 3), "left");
    await frames(1);
    expect(heard()).toEqual(["focus: reef3d-reader-space-18"]);
    const anchor = space(2, 2);
    expect(labelOf(anchor)).toBe("Row 3, column 3, rock, fits around it");
    expect(labelOf(space(2, 3))).toBe("Row 3, column 4, empty, landing light");
    expect(saves).toHaveLength(1);
    await iosDoubleTap(anchor);
    await frames(1);
    expect(last().moves).toBe(1);
    expect(last().board[18]).toBe(ROCK_VALUE);
    expect([19, 26, 27, 28].map(cell => last().board[cell])).toEqual([1, 1, 1, 1]);
  });

  it("lights and confirms Show a fit when its seed-3 Fan is anchored on rock 45", async () => {
    const id = "w4-1", seed = 3;
    let reef = createReef3D(id, seed, true);
    for (let i = 0; i < 11; i++) {
      const { slot, row, col } = showReef3DFit(reef)!;
      reef = reduceReef3D(reef, { type: "place", slot, row, col });
    }
    expect(reef.moves).toBe(11);
    const fit = showReef3DFit(reef)!;
    expect(fit).toMatchObject({ row: 5, col: 5, preview: { cells: [46, 53, 54, 55] } });
    expect(reef.pieces[fit.slot]?.shape).toBe(11);
    await mount({ level: reef3DLevel(id)!, seed, helper: true, savedReef: reef as never });
    await iosDoubleTap(host("reef3d-show-fit")[0]!);
    await frames(1);
    const anchor = space(5, 5);
    expect(labelOf(anchor)).toMatch(/^Row 6, column 6, rock, fits around it(?:,|$)/);
    for (const cell of [46, 53, 54, 55]) {
      expect(labelOf(space(Math.floor(cell / 8), cell % 8))).toContain("landing light");
    }
    expect(last().moves).toBe(11);
    await iosDoubleTap(anchor);
    expect(last().moves).toBe(12);
    expect(last().board[45]).toBe(ROCK_VALUE);
  });

  it("reads the Helper redirect from a rock footprint and ends the hint on the first saved drop", async () => {
    const id = "w4-1";
    const seed = 2, reef = createReef3D(id, seed, true);
    await mount({ level: reef3DLevel(id)!, seed, helper: true, firstDropHint: true });
    expect(host("reef3d-first-drop")).toHaveLength(1);
    await iosDoubleTap(coral(2));
    await frames(1);
    await iosDoubleTap(space(1, 2));
    await frames(1);
    expect(heard()).toEqual(["say: Pair, up chosen", "say: fits nearby"]);
    expect(saves).toHaveLength(1);
    expect(last().hearts).toBe(reef.hearts);
    expect(labelOf(space(1, 2))).toBe("Row 2, column 3, empty, fits nearby");
    expect(labelOf(space(1, 1))).toContain("landing light");
    expect(labelOf(space(2, 1))).toContain("landing light");
    await iosDoubleTap(space(1, 2));
    expect(last().moves).toBe(1);
    expect([last().board[9], last().board[17], last().board[18], last().hearts]).toEqual([1, 1, ROCK_VALUE, reef.hearts]);
    expect(host("reef3d-first-drop")).toHaveLength(0);
    await frames(30);
    expect(host("reef3d-first-drop")).toHaveLength(0);
  });

  it("says fits nearby on the rock itself when Helper redirects a Polyp", async () => {
    const id = "w4-1";
    const reef = helped(craft(id, [], [polyp(), polyp(1), polyp(3)]));
    await mount({ level: reef3DLevel(id)!, savedReef: reef as never, helper: true });
    await iosDoubleTap(coral(0));
    await frames(1);
    heard();

    expect(await iosDoubleTap(space(2, 2))).toBe("reader tap");
    await frames(1);
    expect(heard()).toEqual(["say: fits nearby"]);
    expect(labelOf(space(2, 2))).toBe("Row 3, column 3, rock, fits nearby");
    expect(labelOf(space(3, 2))).toBe("Row 4, column 3, empty, landing light");
    expect(saves).toHaveLength(1);

    await iosDoubleTap(space(2, 2));
    await frames(1);
    expect(heard()).toEqual(["say: Placed"]);
    expect(saves).toHaveLength(2);
    expect([last().moves, last().board[26], last().board[18], last().hearts]).toEqual([1, 1, ROCK_VALUE, 5]);
  });

  it("distinguishes a Fan's off-diagonal rock anchor from its empty mirror", async () => {
    const id = "w5-4";
    const reef = craft(id, [], [{ ...polyp(), shape: 11 }, polyp(1), polyp(3)]);
    await mount({ level: reef3DLevel(id)!, savedReef: reef as never });
    await iosDoubleTap(coral(0));
    await frames(1);
    heard();

    // Both footprints fit. Only the first has a rock beneath its gap corner.
    const labels = [], announcements = [];
    for (const [row, col] of [[3, 2], [2, 3]] as const) {
      await iosDoubleTap(space(row, col));
      await frames(1);
      labels.push(labelOf(space(row, col)));
      announcements.push(...heard());
    }
    expect(labels).toEqual([
      "Row 4, column 3, rock, fits around it",
      "Row 3, column 4, empty, fits here",
    ]);
    expect(announcements).toEqual(["say: fits around it", "say: fits here"]);
    expect(saves).toHaveLength(1);
  });
});
