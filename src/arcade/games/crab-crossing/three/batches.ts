/**
 * Instanced pools for the crossing scene: one draw call for every piece of a kind, filled again each
 * frame with no allocation, and the test for what the camera can see.
 */
import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material, type Scene } from 'three';
import { inflate, type SceneMaterials } from '../../../kit3d/paint';
import { CAMERA_COS_EL, CAMERA_COS_YAW, CAMERA_SIN_EL, CAMERA_SIN_YAW } from './camera';

export type InstancedBatch = {
  readonly name: string;
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  count: number;
  overflowWarned: boolean;
};
export type OutlinedBatch = { readonly lit: InstancedBatch; readonly ink: InstancedBatch };

/** A piece's real reach from its origin, with its ink line and contact shadow. */
export type PieceCullBounds = { readonly halfX: number; readonly halfZ: number; readonly minY: number; readonly maxY: number };
/** What the camera sees this frame, in its own units. */
export type CullView = { camX: number; camZ: number; sideOffset: number; halfWidth: number; syBottom: number; syTop: number };

export const INK_THICKNESS = 0.014;
const CULL_PAD = 0.04;
const SIN_YAW_SIN_EL = CAMERA_SIN_YAW * CAMERA_SIN_EL;
const COS_YAW_SIN_EL = CAMERA_COS_YAW * CAMERA_SIN_EL;
const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');

const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler();
const _scale = new Vector3(1, 1, 1);
const _mat = new Matrix4();

export function makeBatch(name: string, scene: Scene, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): InstancedBatch {
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  scene.add(mesh);
  return { name, mesh, capacity, count: 0, overflowWarned: false };
}

export function makeOutlinedBatch(
  name: string,
  scene: Scene,
  geo: BufferGeometry,
  materials: SceneMaterials,
  capacity: number,
  owned: BufferGeometry[],
  inkThickness = INK_THICKNESS,
): OutlinedBatch {
  const inkGeo = inflate(geo, inkThickness);
  owned.push(geo, inkGeo);
  return {
    lit: makeBatch(`${name}.lit`, scene, geo, materials.lit, capacity),
    ink: makeBatch(`${name}.ink`, scene, inkGeo, materials.ink, capacity),
  };
}

export function pushMatrix(batch: InstancedBatch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): void {
  if (batch.count >= batch.capacity) {
    if (IS_DEV && !batch.overflowWarned) {
      batch.overflowWarned = true;
      console.warn(`[CrossingWorld] Pool "${batch.name}" overflowed capacity ${batch.capacity}; increase pool sizing.`);
    }
    return;
  }
  _pos.set(x, y, z);
  _euler.set(0, ry, 0);
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  batch.mesh.setMatrixAt(batch.count++, _mat);
}

export function pushOutlined(batch: OutlinedBatch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): void {
  pushMatrix(batch.lit, x, y, z, ry, sx, sy, sz);
  pushMatrix(batch.ink, x, y, z, ry, sx, sy, sz);
}

/** Whether any of a piece at (wx, wy, wz) can be on screen. */
export function isBoxVisible(wx: number, wy: number, wz: number, bounds: PieceCullBounds, v: Readonly<CullView>): boolean {
  const dx = wx - v.camX;
  const dz = wz - v.camZ;
  const sx = dx * CAMERA_COS_YAW - dz * CAMERA_SIN_YAW - v.sideOffset;
  const reachSx = bounds.halfX * CAMERA_COS_YAW + bounds.halfZ * CAMERA_SIN_YAW;
  if (sx + reachSx < -v.halfWidth - CULL_PAD || sx - reachSx > v.halfWidth + CULL_PAD) return false;
  const sy = -dx * SIN_YAW_SIN_EL - dz * COS_YAW_SIN_EL + wy * CAMERA_COS_EL;
  const reachSyXZ = bounds.halfX * SIN_YAW_SIN_EL + bounds.halfZ * COS_YAW_SIN_EL;
  if (sy + reachSyXZ + bounds.maxY * CAMERA_COS_EL < v.syBottom - CULL_PAD) return false;
  return sy - reachSyXZ + bounds.minY * CAMERA_COS_EL <= v.syTop + CULL_PAD;
}

/** Deterministic unsigned integer hash for reproducible scenery without Math.random. */
export function hashInt(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}
