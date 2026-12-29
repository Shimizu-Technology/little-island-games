/**
 * RB1.14 test helper: a crafted Reef round played through the real runtime on a fake clock, its celebrations
 * (play/celebrate.ts) drawn by the real lagoon (three/LagoonWorld.ts) through the real scene frame (play/run.ts).
 * Nothing here restates a timing: every frame is the runtime's own play time after `step`.
 */
import { Matrix4, Vector3, type InstancedMesh, type Mesh, type Object3D } from "three";
import { defaultLook } from "../../src/islander/look";
import { BOARD_CELLS, ROCK_VALUE } from "../../src/arcade/games/reef-builder/play/corals";
import { createReef3D, reduceReef3DRuntime, resumeReef3DRuntime, type Reef3DEvent, type Reef3DRuntime, type Reef3DRuntimeInput } from "../../src/arcade/games/reef-builder/play/engine3d";
import { createReef3DFx, reef3DCelebration, reef3DFxLabels, reef3DFxOn, reef3DFxPrune, type Reef3DFx, type ReefCelebration } from "../../src/arcade/games/reef-builder/play/celebrate";
import { createReef3DBoardRun, reef3DSceneFrame } from "../../src/arcade/games/reef-builder/play/run";
import type { Reef3DLevelId, Reef3DState, Reef3DTrayPiece } from "../../src/arcade/games/reef-builder/play/state";
import { LagoonWorld } from "../../src/arcade/games/reef-builder/three/LagoonWorld";
import type { ReefWorld } from "../../src/arcade/games/reef-builder/play/levels3d";
import { withReef3D, type Reef3DOptions, type Reef3DSwitch } from "../../src/arcade/games/reef-builder/play/entry";
import { reefLevel, reefLevels } from "../../src/arcade/games/reef-builder/engine";
import type { ArcadePlay } from "../../src/arcade/plays";
import { worldToScreen } from "../../src/arcade/games/reef-builder/three/view";
import type { Atmosphere } from "../../src/atmosphere/palette";
import { boardFrameOf } from "./reef-3d-finger";

export type Level = Reef3DLevelId;
export const polyp = (color = 2): Reef3DTrayPiece => ({ shape: 0, value: 1, color, source: "dealt" });

const TEST_REEF_3D: Reef3DSwitch = new Set(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
const flatEntry = {
  levels: reefLevels,
  level: reefLevel,
  Board: () => { throw new Error("Expected the test level to use the 3D board"); },
} as unknown as Omit<ArcadePlay, "savedRound">;

/** Exercise the production entry with a test-supplied switch and an eagerly loaded board. */
export const accessibleTestReef = (Board3D: NonNullable<Reef3DOptions["Board3D"]>) => withReef3D(flatEntry, { on: TEST_REEF_3D, Board3D });

/** A round of `level` with coral on exactly `cells`, the tray `pieces`, and any other fields set. */
export function craft(level: Level, cells: readonly number[], pieces: (Reef3DTrayPiece | null)[], overrides: Partial<Reef3DState> = {}): Reef3DState {
  const base = createReef3D(level, 77, false);
  const board = Array<number>(BOARD_CELLS).fill(0), appearance = Array<number>(BOARD_CELLS).fill(-1);
  for (const r of base.rules.rocks) { board[r] = ROCK_VALUE; appearance[r] = (r + ROCK_VALUE) % 4; }
  for (const c of cells) { board[c] = 1; appearance[c] = c % 4; }
  return { ...base, board, appearance, fish: [], pieces, ...overrides };
}

/** Rows 2, 4 and 6 fullest; a Polyp at (6, 6) leaves a Block that fits nowhere: a tide (from the engine's own test). */
export function preTide(hearts: number, overrides: Partial<Reef3DState> = {}): Reef3DState {
  const cells: number[] = [];
  for (const r of [0, 3, 7]) for (const c of [0, 2, 4, 6]) cells.push(r * 8 + c);
  for (const r of [1, 5]) for (const c of [1, 3, 5, 7]) cells.push(r * 8 + c);
  for (const c of [1, 2, 3, 4, 5, 6]) cells.push(16 + c);
  for (const c of [0, 2, 3, 4, 5, 6]) cells.push(32 + c);
  for (const c of [0, 1, 2, 3, 4, 5]) cells.push(48 + c);
  return craft("endless", cells, [polyp(1), { shape: 6, value: 1, color: 2, source: "dealt" }, null], { seed: 515, hearts, tides: 3 - hearts, fish: [0, 48], moves: 1, streak: 3, emptyDrops: 1, ...overrides });
}

/** Spaces of row `r` (cols from..to), and of column `c`. */
export const rowCells = (r: number, from = 0, to = 7) => Array.from({ length: to - from + 1 }, (_, i) => r * 8 + from + i);
export const colCells = (c: number, rows: readonly number[]) => rows.map(r => r * 8 + c);

type StoneMesh = InstancedMesh;
type Inside = {
  stones: { lit: { mesh: StoneMesh }; ink: { mesh: StoneMesh } };
  bubbles: { mesh: { count: number } }; puffs: { mesh: { count: number } }; lights: { mesh: { count: number; getMatrixAt(i: number, m: unknown): void } };
  sparkles: { mesh: { count: number } }; ripples: { mesh: { count: number; getMatrixAt(i: number, m: unknown): void } }; weather: { mesh: { count: number; getMatrixAt(i: number, m: unknown): void } };
  swimming: { lit: { mesh: { count: number; getMatrixAt(i: number, m: unknown): void } } }; tideCoral: { lit: { mesh: { count: number; getMatrixAt(i: number, m: unknown): void } } }[];
  board: { lit: { mesh: { count: number } } }[]; halo: { mesh: { count: number } }; school: { lit: { mesh: { count: number; getMatrixAt(i: number, m: unknown): void } } };
  lightMat: { opacity: number }; swimLit: { opacity: number }; tideLit: { opacity: number }; rippleMat: { opacity: number };
};
export const inside = (w: LagoonWorld) => w as unknown as Inside;

export type FxRun = {
  runtime: Reef3DRuntime;
  fx: Reef3DFx;
  readonly events: Reef3DEvent[];
  readonly world: LagoonWorld;
  readonly width: number;
  readonly height: number;
  reduced: boolean;
  /** Sends one runtime input, as the board does: its events start their effects. */
  send(input: Reef3DRuntimeInput): readonly Reef3DEvent[];
  /** Plays `ms` of frames, 10 ms each, as the board's frame clock does, drawing every frame. */
  step(ms: number): void;
  /** Draws the frame now and returns what was drawn of the celebrations. */
  draw(): ReefCelebration;
  labels(): ReturnType<typeof reef3DFxLabels>;
  /** The play time now (ms). */
  now(): number;
  dispose(): void;
};

export function fxRun(state: Reef3DState, options: { reduced?: boolean; width?: number; height?: number; atmosphere?: Atmosphere; sceneryCycle?: readonly ReefWorld[] } = {}): FxRun {
  const width = options.width ?? 393, height = options.height ?? 852 - 59 - 34;
  const world = new LagoonWorld(defaultLook, { outfit: "island", ...(options.atmosphere ? { atmosphere: options.atmosphere } : {}) });
  const self: FxRun = {
    runtime: resumeReef3DRuntime(state), fx: createReef3DFx(), events: [], world, width, height, reduced: !!options.reduced,
    send(input) {
      const before = self.runtime, out = reduceReef3DRuntime(self.runtime, input);
      self.runtime = out.state;
      self.fx = reef3DFxOn(self.fx, before, out.events, { streaks: self.runtime.round.rules.targetSum === undefined });
      self.events.push(...out.events);
      return out.events;
    },
    step(ms) {
      for (let t = 0; t < ms; t += 10) { self.send({ type: "step", ms: Math.min(10, ms - t) }); self.draw(); }
    },
    draw() {
      self.fx = reef3DFxPrune(self.fx, self.runtime.timeline.playTimeMs);
      const frame = boardFrameOf(width, height, self.runtime.round);
      const celebration = reef3DCelebration(self.fx, self.runtime, self.reduced, { bandRight: frame.layout.orientation === "sideways" });
      world.update(reef3DSceneFrame(createReef3DBoardRun(self.runtime), frame, { clock: self.runtime.timeline.playTimeMs / 1000, reducedMotion: self.reduced, celebration, sceneryCycle: options.sceneryCycle, ...(options.atmosphere ? { atmosphere: options.atmosphere } : {}) }));
      return celebration;
    },
    labels: () => reef3DFxLabels(self.fx, self.runtime, self.reduced),
    now: () => self.runtime.timeline.playTimeMs,
    dispose: () => world.dispose(),
  };
  self.draw();
  return self;
}

/** A model's drawn rectangle on screen (pt): every visible vertex under `root`, ink included, as the camera draws it. */
export function onScreen(world: LagoonWorld, root: Object3D) {
  world.scene.updateMatrixWorld(true);
  const f = world.layout, v = new Vector3();
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  root.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const p = worldToScreen(f, v.x, v.y, v.z);
      left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
    }
  });
  return { left, right, top, bottom };
}

/** Pip's drawn rectangle on screen (pt). */
export const pipOnScreen = (world: LagoonWorld) => onScreen(world, world.pip.root);

/** Every joint rotation and the body's position of the Islander's rig, as one comparable list. */
export function islanderPose(world: LagoonWorld): number[] {
  const r = world.rig, out: number[] = [];
  for (const j of [r.body, r.spine, r.head, r.armL, r.foreL, r.armR, r.foreR]) out.push(j.rotation.x, j.rotation.y, j.rotation.z, j.position.x, j.position.y, j.position.z);
  return out.map(v => Math.round(v * 1e6) / 1e6);
}

/** Where each drawn instance of a pool sits on screen (pt), as the camera draws its centre. */
export function onScreenAt(world: LagoonWorld, mesh: { count: number; getMatrixAt(i: number, m: Matrix4): void }): { x: number; y: number }[] {
  const m = new Matrix4(), v = new Vector3(), out: { x: number; y: number }[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    v.setFromMatrixPosition(m);
    out.push(worldToScreen(world.layout, v.x, v.y, v.z));
  }
  return out;
}

/** Every instance's position in a pool, rounded, so frames can be compared. */
export function positions(mesh: { count: number; getMatrixAt(i: number, m: unknown): void }): number[][] {
  const out: number[][] = [];
  const m = new Matrix4(), v = new Vector3();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    v.setFromMatrixPosition(m);
    out.push([v.x, v.y, v.z].map(n => Math.round(n * 1e4) / 1e4));
  }
  return out;
}
