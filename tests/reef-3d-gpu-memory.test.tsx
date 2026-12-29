/**
 * RB1.13 (issue #587; spec *Everything around the game*, "Performance"): GPU memory does not grow over 10 rounds in a
 * row. The real 3D board draws the real lagoon (three/LagoonWorld.ts) for ten rounds, each played with real drops and
 * then left, as Try again and the map leave it. Only the GL surface stands in: its renderer draws nothing, and records
 * every geometry, material and texture each frame's scene holds, as `renderer.info.memory` counts them on a device.
 * A resource is live from the first frame that draws it until it is disposed.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import type { BufferGeometry, InstancedMesh, Material, Object3D, Texture } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultLook } from "../src/islander/look";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ReefBoard3DProps } from "../src/arcade/games/reef-builder/play/Board3D";
import { createReef, reefLevel, validReef } from "../src/arcade/games/reef-builder/engine";
import { legalReef3DMoves } from "../src/arcade/games/reef-builder/play/engine3d";
import { gpuResourcesOf } from "../src/arcade/games/reef-builder/three/dispose";
import { REEF_WORLDS, reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import type { Reef3DState } from "../src/arcade/games/reef-builder/play/state";
import { boardFrameOf, dragCoral } from "./helpers/reef-3d-finger";
import { craft, polyp, rowCells } from "./helpers/reef-3d-fx";

type Resource = BufferGeometry | Material | Texture;
const gpu = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, worlds: [] as { ownedResources(): { geometries: BufferGeometry[]; materials: Material[] } }[] }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Platform: { OS: "ios" }, AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Path: "Path", Circle: "Circle" }));
vi.mock("react-native-safe-area-context", async () => ({ SafeAreaInsetsContext: (await import("react")).createContext(null) }));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => defaultLook }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { gpu.gl = p; return null; } }));
// The real lagoon, each one noted so its own resources are watched too.
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/arcade/games/reef-builder/three/LagoonWorld")>();
  class Watched extends actual.LagoonWorld {
    constructor(...args: ConstructorParameters<typeof actual.LagoonWorld>) { super(...args); gpu.worlds.push(this); }
  }
  return { ...actual, LagoonWorld: Watched };
});

const live = new Set<Resource>(), seen = new Set<Resource>();
function watch(scene: Object3D) {
  const { geometries, materials, textures } = gpuResourcesOf(scene);
  const owned = gpu.worlds.flatMap((w) => [...w.ownedResources().geometries, ...w.ownedResources().materials]);
  for (const r of [...geometries, ...materials, ...textures, ...owned] as Resource[]) {
    if (seen.has(r)) continue;
    seen.add(r); live.add(r);
    r.addEventListener("dispose", () => live.delete(r));
  }
}
let lastScene: Object3D | undefined;
const renderer = { render(scene: Object3D) { lastScene = scene; watch(scene); } } as never;

let root: TestRenderer.ReactTestRenderer | undefined;
const saves: Reef3DState[] = [];
beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); gpu.gl = null; gpu.worlds = []; live.clear(); seen.clear(); lastScene = undefined; saves.length = 0; });
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

const W = 393, H = 852 - 59 - 34;
async function frames(n: number) { await act(async () => { for (let i = 0; i < n; i++) gpu.gl!.onFrame(renderer, W, H, 1 / 60); }); }
const touch = async (kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number) => {
  const s = root!.root.findAll((n) => typeof n.props.onTouch === "function")[0];
  await act(async () => { s.props.onTouch(kind, id, x, y); });
};
const baseProps = {
  active: true, width: W, height: H, onResult: () => {}, onEnd: () => {},
  onSaveReef: (s: unknown) => { saves.push(s as Reef3DState); },
  onTone: (() => {}) as never, onSay: (() => false) as never, debug: false,
  family: { mode: "solo", strength: "gentle", names: ["Tester", "Pebble"] }, scores: [],
} as const;

it("frees each round's lagoon when the round goes: live GPU resources don't grow over 10 rounds in a row", async () => {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const after: number[] = [], during: number[] = [];
  const levels = ["w1-1", "w2-1", "w3-1", "w4-1", "w5-1", "w6-1", "endless", "w4-8", "w5-4", "endless"] as const;
  for (const [round, id] of levels.entries()) {
    saves.length = 0;
    const level = id === "endless" ? id : reef3DLevel(id)!;
    const savedReef = id === "endless"
      ? craft(id, rowCells(3, 0, 6), [polyp(), polyp(), polyp()], { moves: 70, lines: 14, score: 1800 }) : undefined;
    const props = {
      ...baseProps, level, savedReef, sceneryCycle: REEF_WORLDS,
      seed: 100 + round, helper: savedReef ? false : round % 3 === 0,
      outfit: (["island", "sunhat", "explorer", "starlight"] as const)[round % 4],
    } as unknown as ReefBoard3DProps;
    await act(async () => { root = TestRenderer.create(<ReefBoard3D key={round} {...props}/>); });
    await frames(5);
    for (let d = 0; d < 4; d++) {
      const s = saves[saves.length - 1];
      const move = savedReef && d === 0 ? { slot: 0, row: 3, col: 7 } : legalReef3DMoves(s)[0];
      await dragCoral(touch, boardFrameOf(W, H, s), s, move);
      await frames(20);
    }
    expect(saves.length, `round ${round} played`).toBeGreaterThanOrEqual(5);
    if (savedReef) expect(saves.at(-1)!.lines).toBeGreaterThanOrEqual(15);
    during.push(live.size);
    await act(async () => { root!.unmount(); }); root = undefined;
    after.push(live.size);
  }
  console.log("live GPU resources during each round", during.join(" "), "after each", after.join(" "));
  // While a round plays it holds its own lagoon; once it goes, only what every lagoon shares stays (built once).
  expect(during[0]).toBeGreaterThan(50);
  expect(Math.max(...after)).toBe(Math.min(...after));
  expect(Math.max(...during) - Math.min(...during)).toBeLessThanOrEqual(6);
  expect(after[9]).toBeLessThan(during[9]);
});

it("opens a v2 W5-4 save with a visible welcome-back clear and saves the settled round once", async () => {
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  const saved = createReef(reefLevel("w5-4"), 42);
  const column = Array.from({ length: 8 }, (_, row) => row * 8 + 2);
  const coral = column.filter(space => ![10, 26].includes(space));
  for (const space of coral) { saved.board[space] = 1; saved.appearance[space] = space % 4; }
  saved.fish.push(18);
  expect(validReef(saved)).toBe(true);
  const bytes = JSON.stringify(saved);
  const props = {
    ...baseProps, level: reef3DLevel("w5-4")!, savedReef: saved, helper: false, seed: 100, outfit: "island",
  } as unknown as ReefBoard3DProps;
  await act(async () => { root = TestRenderer.create(<ReefBoard3D {...props}/>); });
  await frames(1);
  expect(saves[0]).toMatchObject({ lines: 1, rescued: 1, score: 130, lastClear: coral, lastFishCells: [18] });
  expect((lastScene!.getObjectByName("stones.lit") as InstancedMesh).count).toBe(4);
  await frames(15);
  expect((lastScene!.getObjectByName("fx.lights") as InstancedMesh).count).toBe(coral.length);
  expect((lastScene!.getObjectByName("fx.swimming.lit") as InstancedMesh).count).toBe(1);
  await frames(42);
  expect((lastScene!.getObjectByName("fx.lights") as InstancedMesh).count).toBe(0);
  expect(saves).toHaveLength(1);
  expect(JSON.stringify(saved)).toBe(bytes);
});
