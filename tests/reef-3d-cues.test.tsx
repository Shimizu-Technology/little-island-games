/**
 * RB1.14 (issue #588): Reef Builder 3D's island cues and haptics.
 * - **The shipped cues** (scripts/art/reef-premium-sounds.mjs): each file's format and length, the chimes richer for 1,
 *   2, 3 and 4 or more lines (their notes read back from the samples), and the streak's six steps climbing our own
 *   five-note scale; made offline (no network anywhere in the generator), each in the public receipt with its hash and
 *   synthesis, each on the public export's list, and the generator byte-identical on a second run.
 * - **Which cue each moment plays** (play/sounds.ts `reef3DCues`), from the real runtime's events: a bad drop plays
 *   nothing and vibrates nothing.
 * - **"Clean Reef!"** sits in the board's middle unless the points or the praise word are there, then a quarter away.
 * - **The real board** (play/Board3D.tsx, the lagoon stood in): its cues through `onTone` with no haptic there, and its
 *   own haptics through the app's real `feel()` (expo-haptics stood in): a light tick on a pick-up, a soft thud on
 *   placing, a warm pulse on a clear, none for a bad drop, and none while the round isn't active, the haptics setting is
 *   off or motion is reduced. Over three rounds every lagoon is freed and no timer is left.
 */
import React from "react";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import type { ArcadeLevel } from "../src/arcade/types";
import { createReef3D, reduceReef3DRuntime, resumeReef3DRuntime, type Reef3DEvent, type Reef3DRuntimeInput } from "../src/arcade/games/reef-builder/play/engine3d";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { REEF3D_TONES, reef3DCues, reef3DVibrate, reefGameSounds } from "../src/arcade/games/reef-builder/play/sounds";
import type { Reef3DState } from "../src/arcade/games/reef-builder/play/state";
import { boardFrameOf, dragCoral } from "./helpers/reef-3d-finger";
import { colCells, craft, polyp, preTide, rowCells } from "./helpers/reef-3d-fx";

const hoisted = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean }, worlds: 0, disposed: 0, reduced: false,
  haptics: [] as string[],
  /** A frame (s) the GL stage draws in its own effect as it turns inactive: after the board's feel goes, before its Pause. */
  windowFrame: 0,
  /** Something else (a press) that lands in the same moment. */
  windowAction: null as null | (() => void),
  scene: null as null | { celebration?: { pip: { kind: string } | null; tide: unknown } },
}));
await vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions[".wav"] = (m, path) => { m.exports = path; };
});
vi.mock("react-native", () => ({ View: "View", Text: "Text", Platform: { OS: "ios" }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("expo-haptics", () => ({
  impactAsync: (style: string) => { hoisted.haptics.push(`impact:${style}`); return Promise.resolve(); },
  notificationAsync: (kind: string) => { hoisted.haptics.push(`notification:${kind}`); return Promise.resolve(); },
  selectionAsync: () => { hoisted.haptics.push("selection"); return Promise.resolve(); },
  ImpactFeedbackStyle: { Light: "light", Soft: "soft", Medium: "medium", Heavy: "heavy" }, NotificationFeedbackType: { Success: "success", Warning: "warning" },
}));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => hoisted.reduced }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/arcade/kit3d/GLStage", async () => {
  const R = await import("react");
  return {
    GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
      hoisted.gl = p;
      // A child's effects run before the board's own: a frame drawn here lands after the board's layout effect has
      // marked it inactive and before its Pause effect has frozen the reef, as a real animation frame can.
      R.useEffect(() => {
        if (!p.active && hoisted.windowFrame > 0) { const s = hoisted.windowFrame; hoisted.windowFrame = 0; p.onFrame({} as never, 0, 0, s); }
        if (!p.active && hoisted.windowAction) { const a = hoisted.windowAction; hoisted.windowAction = null; a(); }
      }, [p.active]);
      return null;
    },
  };
});
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({
  LagoonWorld: class { constructor() { hoisted.worlds++; } update(f: never) { hoisted.scene = f; } render() {} dispose() { hoisted.disposed++; } },
}));

const SFX = "assets/arcade/reef-sfx";
const SAMPLE_RATE = 22_050;
const SCALE = [415.3, 466.16, 523.25, 622.25, 698.46, 830.61];

function readWav(path: string) {
  const b = readFileSync(path);
  const format = { audio: b.readUInt16LE(20), channels: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34) };
  const n = b.readUInt32LE(40) / 2, pcm = new Float64Array(n);
  for (let i = 0; i < n; i++) pcm[i] = b.readInt16LE(44 + i * 2) / 32768;
  return { format, pcm, seconds: n / SAMPLE_RATE };
}
/** The strength of `hz` in `pcm` over [from, to) seconds (a Goertzel filter). */
function strength(pcm: Float64Array, hz: number, from = 0, to = pcm.length / SAMPLE_RATE) {
  const a = Math.floor(from * SAMPLE_RATE), b = Math.min(pcm.length, Math.floor(to * SAMPLE_RATE));
  const k = 2 * Math.cos((2 * Math.PI * hz) / SAMPLE_RATE);
  let s1 = 0, s2 = 0;
  for (let i = a; i < b; i++) { const s0 = pcm[i]! + k * s1 - s2; s2 = s1; s1 = s0; }
  return Math.sqrt(s1 * s1 + s2 * s2 - k * s1 * s2) / (b - a);
}
/** The scale steps that ring in a clip: those within 12 dB of its strongest step. */
const ringing = (pcm: Float64Array) => {
  const s = SCALE.map(hz => strength(pcm, hz)), top = Math.max(...s);
  return s.map((v, i) => (v > top / 4 ? i : -1)).filter(i => i >= 0);
};

describe("RB1.14 the shipped island cues", () => {
  const files = Object.fromEntries(Object.entries(reefGameSounds.tones).map(([key, load]) => [key, String(load()).replace(`${process.cwd()}/`, "")]));

  it("registers one file a cue, every one 22,050 Hz mono 16-bit, starting at once and ending at exactly 0, each as long as its moment", () => {
    expect(Object.keys(files)).toEqual([...REEF3D_TONES]);
    const length: Record<string, [number, number]> = {
      "reef3d-pick": [0.06, 0.08], "reef3d-place": [0.065, 0.085], "reef3d-clean": [0.9, 1.2], "reef3d-tide": [0.8, 1.0], "reef3d-pip": [0.25, 0.45],
      ...Object.fromEntries([1, 2, 3, 4].map(n => [`reef3d-chime-${n}`, [0.95, 1.05]])),
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [`reef3d-streak-${n}`, [0.3, 0.6]])),
    };
    for (const [key, path] of Object.entries(files)) {
      const { format, pcm, seconds } = readWav(path);
      expect(format, key).toEqual({ audio: 1, channels: 1, rate: SAMPLE_RATE, bits: 16 });
      expect(seconds, key).toBeGreaterThanOrEqual(length[key]![0]);
      expect(seconds, key).toBeLessThanOrEqual(length[key]![1]);
      // Sounding within its first 5 ms (on the event's frame), and ending at exactly 0, with no click.
      expect(Math.max(...Array.from(pcm.subarray(0, Math.round(0.005 * SAMPLE_RATE)), Math.abs)), key).toBeGreaterThan(0.002);
      expect(pcm[pcm.length - 1], key).toBe(0);
    }
    // A bad drop is silent: no clip for it at all.
    expect(Object.keys(files).filter(k => /bump|bad|wrong|miss/.test(k))).toEqual([]);
  });

  it("rings richer chimes for 1, 2, 3 and 4 or more lines: one, two, three and four notes of our scale", () => {
    expect([1, 2, 3, 4].map(n => ringing(readWav(files[`reef3d-chime-${n}`]!).pcm))).toEqual([[0], [0, 2], [0, 2, 3], [0, 2, 3, 5]]);
  });

  it("climbs our own five-note island scale for streaks 1 to 6: each step its own note, higher than the last", () => {
    const notes = [1, 2, 3, 4, 5, 6].map(n => {
      const s = SCALE.map(hz => strength(readWav(files[`reef3d-streak-${n}`]!).pcm, hz));
      return s.indexOf(Math.max(...s));
    });
    expect(notes).toEqual([0, 1, 2, 3, 4, 5]);
    // Five notes, the sixth step the first an octave up.
    expect(SCALE[5]! / SCALE[0]!).toBeCloseTo(2, 2);
  });

  it("is made offline, by us: the generator reaches no network, and every file is in the public receipt with its hash and synthesis, and on the export's list", () => {
    const generator = readFileSync("scripts/art/reef-premium-sounds.mjs", "utf8");
    expect(generator).not.toMatch(/\bfetch\s*\(|node:https?|node:net|node:dgram|https?:\/\//);
    expect([...generator.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]).sort()).toEqual(["node:buffer", "node:crypto", "node:fs", "node:path", "node:url"]);
    const receipt = JSON.parse(readFileSync("scripts/public-audio-receipt.json", "utf8")) as { sha256: Record<string, string>; sources: Record<string, { generator: string; key: string; parameters: unknown }> };
    const exporter = readFileSync("scripts/export-public.mjs", "utf8");
    const shipped = [...Object.values(files), String(reefGameSounds.music!()).replace(`${process.cwd()}/`, "")];
    expect(Object.keys(receipt.sha256).filter(p => p.startsWith("arcade/reef-sfx/")).sort()).toEqual(shipped.map(p => p.replace("assets/", "")).sort());
    for (const path of shipped) {
      const rel = path.replace("assets/", "");
      expect(receipt.sha256[rel], rel).toBe(createHash("sha256").update(readFileSync(path)).digest("hex"));
      expect(receipt.sources[rel], rel).toMatchObject({ generator: "scripts/art/reef-premium-sounds.mjs" });
      const name = rel.replace("arcade/reef-sfx/", "").replace(".wav", "");
      const listed = exporter.includes(`'${name}'`) || /chime-|streak-/.test(name) && exporter.includes(`arcade/reef-sfx/${name.replace(/\d+$/, "")}\${i + 1}.wav`);
      expect(listed, `${rel} on the export list`).toBe(true);
    }
  });

  it("writes byte-identical files and receipt on a second run, touching only its own receipt entries", () => {
    const scratch = mkdtempSync(join(tmpdir(), "reef-sfx-"));
    try {
      const real = readFileSync("scripts/public-audio-receipt.json", "utf8");
      const copy = join(scratch, "receipt.json");
      writeFileSync(copy, real);
      execFileSync(process.execPath, ["scripts/art/reef-premium-sounds.mjs", "--out", join(scratch, "out"), "--receipt", copy], { encoding: "utf8" });
      expect(readFileSync(copy, "utf8")).toBe(real);
      for (const path of [...Object.values(files), `${SFX}/lagoon-wash.wav`]) {
        expect(readFileSync(join(scratch, "out", path.split("/").at(-1)!)).equals(readFileSync(path)), path).toBe(true);
      }
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 120_000);
});

/** One runtime input's events. */
function eventsOf(state: Reef3DState, inputs: Reef3DRuntimeInput[]): Reef3DEvent[][] {
  let rt = resumeReef3DRuntime(state);
  return inputs.map(input => { const out = reduceReef3DRuntime(rt, input); rt = out.state; return [...out.events]; });
}
/** The round the engine itself leaves after `inputs`. */
function eventsOfState(state: Reef3DState, inputs: Reef3DRuntimeInput[]): Reef3DState {
  let rt = resumeReef3DRuntime(state);
  for (const input of inputs) rt = reduceReef3DRuntime(rt, input).state;
  return rt.round;
}
const cues = (events: Reef3DEvent[], streaks = true) => reef3DCues(events, { streaks }).map(c => `${c.tone ?? "-"}/${c.feel ?? "-"}`);
/** Row 3 one coral short, with a fish waiting at space 56 (away from it), so no new fish arrives on the drop. */
const oneLine = (o: Partial<Reef3DState> = {}) => craft("endless", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], { fish: [56], ...o });

describe("RB1.14 which cue each moment plays", () => {
  it("a pick-up: the soft bubble and a light tick; a placing: the coral tik and a soft thud", () => {
    const [pick, place] = eventsOf(oneLine(), [{ type: "step", ms: 200 }, { type: "pick", slot: 1 }, { type: "place", slot: 1, row: 0, col: 0 }]).slice(1);
    expect(cues(pick!)).toEqual(["reef3d-pick/select"]);
    expect(cues(place!)).toEqual(["reef3d-place/soft"]);
  });

  it("a bad drop plays nothing and vibrates nothing: no clip, no haptic", () => {
    const [, pick, bad] = eventsOf(oneLine(), [{ type: "step", ms: 200 }, { type: "pick", slot: 1 }, { type: "place", slot: 1, row: 3, col: 0 }]);
    expect(bad!.some(e => e.kind === "float-home-start")).toBe(true);
    expect(cues(pick!)).toEqual(["reef3d-pick/select"]);
    expect(cues(bad!)).toEqual([]);
  });

  it("a clear: its chime with a warm pulse (stronger for 2 or more lines), the streak's next note (holding at the sixth), Pip on a streak of 3, a freed fish or a Clean Reef", () => {
    const one = eventsOf(oneLine(), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!;
    expect(cues(one)).toEqual(["reef3d-chime-1/medium", "reef3d-streak-1/-"]);
    const two = eventsOf(craft("endless", [...rowCells(3, 0, 6), ...colCells(7, [0, 1, 2, 4, 5, 6, 7]), 56], [polyp(), polyp(1), polyp(3)], { fish: [56] }), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!;
    expect(cues(two)).toEqual(["reef3d-chime-2/success", "reef3d-streak-1/-"]);
    expect(cues(eventsOf(oneLine({ streak: 2 }), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!)).toEqual(["reef3d-chime-1/medium", "reef3d-streak-3/-", "reef3d-pip/-"]);
    expect(cues(eventsOf(oneLine({ streak: 8 }), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!)).toEqual(["reef3d-chime-1/medium", "reef3d-streak-6/-", "reef3d-pip/-"]);
    expect(cues(eventsOf(oneLine({ fish: [26, 56] }), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!)).toEqual(["reef3d-chime-1/medium", "reef3d-streak-1/-", "reef3d-pip/-"]);
    const clean = eventsOf(craft("endless", rowCells(3, 0, 6), [polyp(), polyp(1), polyp(3)]), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!;
    expect(cues(clean)).toEqual(["reef3d-chime-1/medium", "reef3d-streak-1/-", "reef3d-clean/-", "reef3d-pip/-"]);
    // Make Ten has no streak: its clears play the chime alone.
    expect(cues(one, false)).toEqual(["reef3d-chime-1/medium"]);
  });

  it("a tide: the wash as it starts to roll, with a gentle haptic, and nothing during its hold", () => {
    const cells: number[] = [];
    for (const r of [0, 3, 7]) for (const c of [0, 2, 4, 6]) cells.push(r * 8 + c);
    for (const r of [1, 5]) for (const c of [1, 3, 5, 7]) cells.push(r * 8 + c);
    for (const c of [1, 2, 3, 4, 5, 6]) cells.push(16 + c);
    for (const c of [0, 2, 3, 4, 5, 6]) cells.push(32 + c);
    for (const c of [0, 1, 2, 3, 4, 5]) cells.push(48 + c);
    const state = craft("endless", cells, [polyp(1), { shape: 6, value: 1, color: 2, source: "dealt" }, null], { seed: 515, hearts: 3, tides: 0, fish: [0, 48], moves: 1, streak: 3, emptyDrops: 1 });
    const [drop, hold, wash] = eventsOf(state, [{ type: "place", slot: 0, row: 6, col: 6 }, { type: "step", ms: 300 }, { type: "step", ms: 300 }]);
    expect(drop!.some(e => e.kind === "tide-hold-start")).toBe(true);
    expect(cues(drop!)).toEqual(["reef3d-place/soft"]);
    expect(cues(hold!)).toEqual([]);
    expect(cues(wash!)).toEqual(["reef3d-tide/soft"]);
  });
});

// ---------------------------------------------------------------------------------------------
// The real board.
// ---------------------------------------------------------------------------------------------

const W = 393, H = 852 - 59 - 34;
let root: TestRenderer.ReactTestRenderer | undefined;
const tones: [string, unknown][] = [];
const saves: Reef3DState[] = [];
async function element(p: Partial<ReefBoard3DProps>) {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const props = {
    level: reef3DLevel("w1-1")! as ArcadeLevel, seed: 9, helper: false, active: true, width: W, height: H, outfit: "island", haptics: true,
    onResult: () => {}, onEnd: () => {}, onSaveReef: (s: unknown) => { saves.push(s as Reef3DState); },
    onTone: Object.assign((key: string, haptic?: unknown) => { tones.push([key, haptic]); }, {}) as never,
    onSay: (() => false) as never, debug: false, family: { mode: "solo", strength: "gentle", names: ["Tester"] }, scores: [],
    ...p,
  } as ReefBoard3DProps;
  return <ReefBoard3D {...props}/>;
}
async function mount(p: Partial<ReefBoard3DProps> = {}) { const el = await element(p); await act(async () => { root = TestRenderer.create(el); }); }
async function rerender(p: Partial<ReefBoard3DProps>) { const el = await element(p); await act(async () => { root!.update(el); }); }
async function frames(n: number) { await act(async () => { for (let i = 0; i < n; i++) hoisted.gl!.onFrame({} as never, 0, 0, hoisted.gl!.active ? 1 / 60 : 0); }); }
/** Lets the feel helper's first lazy load and each vibration's promise settle. */
const settle = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise(r => setTimeout(r, 0)); }); };
const touch = async (kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number) => {
  const s = root!.root.findAll(n => typeof n.props.onTouch === "function")[0]!;
  await act(async () => { s.props.onTouch(kind, id, x, y); });
};
const last = () => {
  const saved = saves.at(-1);
  if (saved) return saved;
  const p = root!.root.findAll(n => typeof n.props.seed === "number" && typeof n.props.onSaveReef === "function")[0].props as ReefBoard3DProps;
  return createReef3D(p.level === "endless" ? "endless" : p.level.id, p.seed, p.helper);
};
/** The opening reef has coral on row 7, columns 0 to 2: a coral dropped there can't land. */
const blocked = (round: Reef3DState) => ({ slot: round.pieces.findIndex(p => p !== null), row: 7, col: 0 });

beforeEach(() => {
  hoisted.gl = null; hoisted.worlds = 0; hoisted.disposed = 0; hoisted.reduced = false; hoisted.haptics.length = 0; hoisted.windowFrame = 0; hoisted.windowAction = null; hoisted.scene = null;
  tones.length = 0; saves.length = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("RB1.14 the real board's cues and haptics", () => {
  // The haptic helper loads the app's feel() lazily on its first use; load it once here, so each test's vibrations
  // settle within that test.
  beforeAll(async () => { await reef3DVibrate("tap"); });
  it("plays each moment's cue with no haptic through the player, and vibrates the app's own rows itself; a bad drop gives nothing at all", async () => {
    await mount();
    await frames(20);
    await settle();
    expect(tones).toEqual([]);
    // A bad drop: picked up (the light tick), then let go where it can't land: it floats home, silent and still.
    await dragCoral(touch, boardFrameOf(W, H, last()), last(), blocked(last()));
    await frames(10);
    await settle();
    expect(saves).toHaveLength(0);
    expect(tones).toEqual([["reef3d-pick", false]]);
    expect(hoisted.haptics).toEqual(["selection"]);
    // A real drop that lands: the tick on the pick-up and the soft thud on placing.
    tones.length = 0; hoisted.haptics.length = 0;
    const round = last(), slot = round.pieces.findIndex(p => p !== null);
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot, row: 0, col: 0 });
    await frames(5);
    await settle();
    expect(saves).toHaveLength(1);
    expect(tones).toEqual([["reef3d-pick", false], ["reef3d-place", false]]);
    expect(hoisted.haptics).toEqual(["selection", "impact:soft"]);
  });

  it("feels each moment through the app's existing rows: a warm medium pulse for a clear, a stronger success pulse for 2 or more lines, nothing under Reduce Motion", async () => {
    for (const lines of [1, 2]) {
      const [cue] = reef3DCues(eventsOf(lines === 1 ? oneLine() : craft("endless", [...rowCells(3, 0, 6), ...colCells(7, [0, 1, 2, 4, 5, 6, 7]), 56], [polyp(), polyp(1), polyp(3)], { fish: [56] }), [{ type: "place", slot: 0, row: 3, col: 7 }])[0]!, { streaks: true });
      hoisted.haptics.length = 0;
      await reef3DVibrate(cue!.feel!);
      await reef3DVibrate(cue!.feel!, { reduceMotion: true });
      expect(hoisted.haptics, `${lines} lines`).toEqual([lines === 1 ? "impact:medium" : "notification:success"]);
    }
    hoisted.haptics.length = 0;
    for (const kind of ["select", "soft"] as const) await reef3DVibrate(kind);
    expect(hoisted.haptics).toEqual(["selection", "impact:soft"]);
  });

  it("vibrates nothing with the haptics setting off or under Reduce Motion, though the cues still play", async () => {
    for (const [p, reduced] of [[{ haptics: false }, false], [{}, true]] as const) {
      hoisted.reduced = reduced; hoisted.haptics.length = 0; tones.length = 0; saves.length = 0;
      await mount(p);
      await frames(20);
      const round = last(), slot = round.pieces.findIndex(x => x !== null);
      await dragCoral(touch, boardFrameOf(W, H, round), round, { slot, row: 0, col: 0 });
      await frames(5);
      await settle();
      expect(tones.map(t => t[0])).toEqual(["reef3d-pick", "reef3d-place"]);
      expect(hoisted.haptics).toEqual([]);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("sounds and vibrates nothing while the round isn't active (Pause, a sheet, the background)", async () => {
    await mount();
    await frames(20);
    await rerender({ active: false });
    // Whatever arrives under Pause (frames, a touch) sounds nothing.
    await frames(30);
    const round = last(), slot = round.pieces.findIndex(x => x !== null);
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot, row: 0, col: 0 });
    await frames(10);
    await settle();
    expect(tones).toEqual([]);
    expect(hoisted.haptics).toEqual([]);
  });

  it("opens frozen when it mounts inactive (under a sheet, or in the background): nothing lands, sounds or vibrates until it plays on", async () => {
    await mount({ active: false });
    await frames(10);
    const round = last(), slot = round.pieces.findIndex(x => x !== null);
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot, row: 0, col: 0 });
    await frames(10);
    await settle();
    expect(saves).toHaveLength(0);
    expect(tones).toEqual([]);
    expect(hoisted.haptics).toEqual([]);
    // Back in play, the same drop lands with its cues.
    await rerender({ active: true });
    await frames(10);
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot, row: 0, col: 0 });
    await frames(5);
    await settle();
    expect(saves).toHaveLength(1);
    expect(tones.map(t => t[0])).toEqual(["reef3d-pick", "reef3d-place"]);
  });

  it("sounds and vibrates nothing for a moment that arrives as the round turns inactive, before Pause reaches the reef", async () => {
    const p = { level: "endless" as never, savedReef: preTide(3) as never };
    await mount(p);
    await frames(12);
    const round = last();
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot: 0, row: 6, col: 6 });
    await frames(18);
    await settle();
    // 300 ms into the tide's 0.6 s hold.
    expect(tones.map(t => t[0])).toEqual(["reef3d-pick", "reef3d-place"]);
    expect(hoisted.scene?.celebration?.tide ?? null).toBeNull();
    tones.length = 0; hoisted.haptics.length = 0;
    // Pause opens; a frame of 0.5 s lands between the board going inactive and its Pause effect: the wash starts in it.
    hoisted.windowFrame = 0.5;
    await rerender({ ...p, active: false });
    await settle();
    expect(hoisted.windowFrame).toBe(0);
    expect(hoisted.scene?.celebration?.tide).toBeTruthy();
    expect(tones).toEqual([]);
    expect(hoisted.haptics).toEqual([]);
  });

  it("ignores the band's Finish while the round isn't active, even pressed as Pause opens, and finishes once it is", async () => {
    const ended: unknown[] = [];
    const finishButton = () => root!.root.findAll(n => n.props.testID === "reef3d-finish" && typeof n.type === "string")[0]!;
    const p = { level: "endless" as never, onEnd: (r: unknown) => { ended.push(r); } };
    await mount(p);
    await frames(10);
    // A press that lands as Pause opens: after the board goes inactive, before its Pause effect freezes the reef.
    hoisted.windowAction = finishButton().props.onAccessibilityTap;
    await rerender({ ...p, active: false });
    expect(hoisted.windowAction).toBeNull();
    await frames(5);
    expect(saves).toHaveLength(0);
    expect(ended).toEqual([]);
    await act(async () => { finishButton().props.onAccessibilityTap(); });
    await frames(5);
    expect(saves).toHaveLength(0);
    expect(last().status).toBe("playing");
    await rerender({ ...p, active: true });
    await act(async () => { finishButton().props.onAccessibilityTap(); });
    await frames(5);
    expect(ended).toHaveLength(1);
    expect(saves).toHaveLength(0);
  });

  it("ignores the band's \"Show a fit\" pressed as Pause opens, and shows the fit once the round is active", async () => {
    const button = () => root!.root.findAll(n => n.props.testID === "reef3d-show-fit" && typeof n.type === "string")[0]!;
    const p = { helper: true };
    await mount(p);
    await frames(10);
    const unlit = button().props.style.backgroundColor;
    hoisted.windowAction = button().props.onAccessibilityTap;
    await rerender({ ...p, active: false });
    expect(hoisted.windowAction).toBeNull();
    await frames(5);
    expect(button().props.style.backgroundColor).toBe(unlit);
    await rerender({ ...p, active: true });
    await frames(5);
    await act(async () => { button().props.onAccessibilityTap(); });
    await frames(5);
    expect(button().props.style.backgroundColor).not.toBe(unlit);
  });

  it("on the web, lets go of a lift (and every touch) while the round isn't active", async () => {
    const { ReefSurface } = await import("../src/arcade/games/reef-builder/play/Surface.web");
    const got: string[] = [];
    const onTouch = (kind: string) => { got.push(kind); };
    const ev = { pointerId: 1, clientX: 10, clientY: 12, button: 0, currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0 }), setPointerCapture() {} }, preventDefault() {} };
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => { r = TestRenderer.create(<ReefSurface active={false} label="Free Play reef" onTouch={onTouch as never}/>); });
    const press = () => { const div = r.root.findByType("div" as never); for (const h of ["onPointerDown", "onPointerMove", "onPointerUp"]) div.props[h](ev); };
    press();
    expect(got).toEqual([]);
    await act(async () => { r.update(<ReefSurface active label="Free Play reef" onTouch={onTouch as never}/>); });
    press();
    expect(got).toEqual(["down", "move", "up"]);
    await act(async () => { r.unmount(); });
  });

  it("hides the streak badge once the last heart goes, through the hold and the settle, while the round keeps its streak", async () => {
    const state = preTide(1);
    await mount({ level: "endless" as never, savedReef: state as never });
    await frames(12);
    const badge = () => root!.root.findAll(n => n.props.testID === "reef3d-badge" && typeof n.type === "string");
    expect(badge()).toHaveLength(1);
    const round = last();
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot: 0, row: 6, col: 6 });
    for (const ms of [100, 300, 300, 300, 300]) {
      await frames(ms / (1000 / 60));
      expect(badge(), `${ms} ms on`).toHaveLength(0);
    }
    // Display only: the stored round is the engine's own, streak and all.
    const engine = eventsOfState(state, [{ type: "step", ms: 200 }, { type: "place", slot: 0, row: 6, col: 6 }]);
    expect(last().status).toBe("over");
    expect(last().streak).toBe(engine.streak);
    expect(engine.streak).toBeGreaterThanOrEqual(2);
  });

  it("keeps Pip's loop, and cheers once, when the drop that earned the loop also passes the best", async () => {
    let passed = 0;
    await mount({ level: "endless" as never, savedReef: oneLine({ streak: 2, score: 100 }) as never, best: 100, onPassedBest: () => { passed++; } });
    await frames(12);
    const round = last();
    await dragCoral(touch, boardFrameOf(W, H, round), round, { slot: 0, row: 3, col: 7 });
    await frames(6);
    expect(passed).toBe(1);
    expect(tones.map(t => t[0])).toEqual(["reef3d-pick", "reef3d-chime-1", "reef3d-streak-3", "reef3d-pip"]);
    expect(hoisted.scene?.celebration?.pip?.kind).toBe("loop");
  });

  it("over three rounds frees every lagoon it made and leaves no timer running", async () => {
    vi.useFakeTimers();
    for (let round = 0; round < 3; round++) {
      await mount({ seed: 9 + round });
      await frames(20);
      const r = last(), slot = r.pieces.findIndex(x => x !== null);
      await dragCoral(touch, boardFrameOf(W, H, r), r, { slot, row: 0, col: 0 });
      await frames(60);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    expect(hoisted.worlds).toBe(3);
    expect(hoisted.disposed).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("RB1.14 the Clean Reef label keeps clear of the points and the praise word", () => {
  it("sits at least 1.5 rows from the points wherever the line was, and from the praise word above it", async () => {
    const { cleanReefRow, praiseRow } = await import("../src/arcade/games/reef-builder/play/Board3D");
    const rows: number[] = [];
    for (let row = 0; row < 8; row++) {
      const points = [{ text: "+540", space: row * 8 + 7, opacity: 1, rise: 0 }];
      const at = cleanReefRow({ points, praise: null, cleanReef: { text: "Clean Reef!", opacity: 1 } } as never);
      rows.push(at);
      expect(Math.abs(at - (row + 0.5)), `points on row ${row}`).toBeGreaterThanOrEqual(1.5);
      const praised = cleanReefRow({ points, praise: { text: "Splendid!", row, opacity: 1 }, cleanReef: { text: "Clean Reef!", opacity: 1 } } as never);
      expect(Math.abs(praised - (row + 0.5)), `points and praise on row ${row}`).toBeGreaterThanOrEqual(1.5);
      expect(Math.abs(praised - praiseRow(row)), `praise by row ${row}`).toBeGreaterThanOrEqual(1);
    }
    // The middle whenever it is free.
    expect(rows).toEqual([4, 4, 6, 6, 2, 2, 4, 4]);
  });

  it("puts the praise word below a clear on the top row or the next, never on the points' line, at 320 x 568 with a four-digit score", async () => {
    const { FxLabels } = await import("../src/arcade/games/reef-builder/play/Board3D");
    const frame = boardFrameOf(320, 568 - 20, craft("endless", [], [polyp(), polyp(1), polyp(3)], { score: 1250 }));
    const b = frame.board;
    for (let row = 0; row < 8; row++) {
      for (const rise of [0, 0.5, 1]) {
        const labels = { points: [{ text: "+1250", space: row * 8 + 7, opacity: 1, rise }], praise: { text: "Splendid!", row, opacity: 1, rise }, cleanReef: null };
        let r!: TestRenderer.ReactTestRenderer;
        await act(async () => { r = TestRenderer.create(<FxLabels labels={labels} frame={frame} font={false}/>); });
        const box = (id: string) => {
          const view = r.root.findByProps({ testID: id }), text = view.findByType("Text" as never);
          return { top: view.props.style.top as number, bottom: (view.props.style.top as number) + (text.props.style.lineHeight as number) };
        };
        const points = box("reef3d-points"), praise = box("reef3d-praise"), where = `row ${row}, rise ${rise}`;
        expect(praise.top >= points.bottom || praise.bottom <= points.top, `${where}: praise ${praise.top}-${praise.bottom}, points ${points.top}-${points.bottom}`).toBe(true);
        if (row <= 1) expect(praise.top, `${where}: below the line`).toBeGreaterThanOrEqual(points.bottom);
        expect(praise.top, where).toBeGreaterThanOrEqual(b.y);
        expect(praise.bottom, where).toBeLessThanOrEqual(b.y + b.height);
        await act(async () => { r.unmount(); });
      }
    }
  });
});
