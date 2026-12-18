/** Number Lagoon driven and read as drawn: rounds by hops, and the stones, signs and digits on the 3D scene. */
import { Box3, InstancedMesh, Matrix4, Mesh, Vector3, type Camera } from "three";
import type { Direction } from "../../src/arcade/games/grid/rules";
import { crossingReduce, crossingStep, crossingWorld, type CrossingState } from "../../src/arcade/games/crab-crossing/crossing/engine";
import { HOP_TICKS } from "../../src/arcade/games/crab-crossing/crossing/tuning";
import type { CrossingStage } from "../../src/arcade/games/crab-crossing/play/scene";

export const ticks = (s: CrossingState, n: number) => crossingStep(s, { type: "tick" }, n / 240);
export const tap = (s: CrossingState, direction: Direction) => crossingReduce(s, { type: "hop", direction });
/** One hop, and the bounce after a wrong stone, until the Islander stands again. */
export function land(s: CrossingState, direction: Direction) {
  let next = tap(s, direction);
  for (let i = 0; i < 6 && next.hop; i++) next = ticks(next, HOP_TICKS);
  return next;
}
export function walk(s: CrossingState, col: number) {
  for (let i = 0; i < 9 && s.x !== col; i++) s = land(s, col > s.x ? "right" : "left");
  return s;
}
export const stones = (s: CrossingState, row = s.furthest + 1) => crossingWorld(s).row(row).stones!;
export const rightStone = (s: CrossingState) => stones(s).find((z) => z.correct)!;
export const wrongStone = (s: CrossingState) => stones(s).find((z) => !z.correct)!;
/** Answers `n` rows from a walkway, ending on the walkway after the last. */
export function answer(s: CrossingState, n: number) {
  for (let i = 0; i < n; i++) s = land(land(walk(s, rightStone(s).col), "up"), "up");
  return s;
}

const DIGITS = Array.from({ length: 10 }, (_, d) => `digit-${d}`);
/** The drawn copies of one named part of the stones: none when it is hidden. */
export function drawn(stage: CrossingStage, name: string): Matrix4[] {
  const mesh = stage.world.scene.getObjectByName("number-lagoon-stones")?.getObjectByName(name);
  if (!(mesh instanceof InstancedMesh)) throw new Error(`no part is called ${name}`);
  return mesh.visible ? Array.from({ length: mesh.count }, (_, i) => (mesh.getMatrixAt(i, _m), _m.clone())) : [];
}
export function partBox(stage: CrossingStage, name: string): Box3 {
  const mesh = stage.world.scene.getObjectByName("number-lagoon-stones")!.getObjectByName(name) as InstancedMesh;
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!;
}
const _m = new Matrix4();
/** A drawn part's place: its column and row on the grid. */
export const place = (m: Matrix4) => ({ col: m.elements[12] + 4, row: -m.elements[14] });
export type DrawnDigit = { digit: number; at: Matrix4 };
export const digits = (stage: CrossingStage): DrawnDigit[] => DIGITS.flatMap((name, digit) => drawn(stage, name).map((at) => ({ digit, at })));

/** Every sign, left to right: the number a child reads on it and the column of the stone it is planted on. */
export function signs(stage: CrossingStage) {
  const all = digits(stage);
  return ["sign", "helperSign"]
    .flatMap((name) => {
      const box = partBox(stage, name);
      return drawn(stage, name).map((at) => {
        const flat = at.clone().invert(),
          onBoard = all
            .map((d) => ({ digit: d.digit, p: new Vector3().setFromMatrixPosition(d.at).applyMatrix4(flat) }))
            .filter(({ p }) => Math.abs(p.x) < box.max.x && p.z > box.min.z && p.z < -box.min.z && Math.abs(p.y) < 0.1)
            .sort((a, b) => a.p.x - b.p.x),
          foot = new Vector3(0, 0, box.max.z).applyMatrix4(at);
        return { name, at, reads: onBoard.map((d) => d.digit).join(""), foot: { x: foot.x, y: foot.y, z: foot.z, col: foot.x + 4, row: -foot.z } };
      });
    })
    .sort((a, b) => a.foot.col - b.foot.col);
}

export type ScreenRect = { left: number; top: number; right: number; bottom: number };
/** The screen rectangle, in pixels, around every drawn copy of a part. */
export function screenRects(stage: CrossingStage, name: string, width: number, height: number, camera: Camera = stage.world.camera): ScreenRect[] {
  const { min, max } = partBox(stage, name),
    p = new Vector3();
  return drawn(stage, name).map((at) => {
    const r = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          p.set(x, y, z).applyMatrix4(at).project(camera);
          const sx = ((p.x + 1) / 2) * width,
            sy = ((1 - p.y) / 2) * height;
          r.left = Math.min(r.left, sx);
          r.right = Math.max(r.right, sx);
          r.top = Math.min(r.top, sy);
          r.bottom = Math.max(r.bottom, sy);
        }
    return r;
  });
}
/** The screen rectangle around the Islander as drawn. */
export function islanderRect(stage: CrossingStage, width: number, height: number): ScreenRect {
  const r = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
    p = new Vector3();
  stage.world.scene.updateMatrixWorld(true);
  stage.world.islander.root.traverse((o) => {
    if (!(o instanceof Mesh) || !o.visible) return;
    const at = o.geometry.getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).project(stage.world.camera);
      r.left = Math.min(r.left, ((p.x + 1) / 2) * width);
      r.right = Math.max(r.right, ((p.x + 1) / 2) * width);
      r.top = Math.min(r.top, ((1 - p.y) / 2) * height);
      r.bottom = Math.max(r.bottom, ((1 - p.y) / 2) * height);
    }
  });
  return r;
}
