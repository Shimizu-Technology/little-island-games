import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { inflate } from '../../../kit3d/paint';

/**
 * Instanced pools: one draw call for every piece of a kind, refilled each frame without allocating.
 */
export type Batch = {
  readonly name: string;
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  count: number;
};
export type OutlinedBatch = { readonly lit: Batch; readonly ink: Batch };

/** Ink line thickness for actors (logical units). */
export const INK = 1.1;

const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');
const warned = new WeakSet<Batch>();

export function makeBatch(name: string, parent: Object3D, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): Batch {
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  parent.add(mesh);
  return { name, mesh, capacity, count: 0 };
}

export function makeOutlinedBatch(name: string, parent: Object3D, geo: BufferGeometry, lit: Material, ink: Material, capacity: number, owned: BufferGeometry[], thickness = INK): OutlinedBatch {
  const inkGeo = inflate(geo, thickness);
  owned.push(geo, inkGeo);
  return { lit: makeBatch(`${name}.lit`, parent, geo, lit, capacity), ink: makeBatch(`${name}.ink`, parent, inkGeo, ink, capacity) };
}

/** An outlined pool whose ink line is its own geometry (for example a simple silhouette). */
export function makeInkedBatch(name: string, parent: Object3D, model: { geometry: BufferGeometry; ink: BufferGeometry }, lit: Material, ink: Material, capacity: number, owned: BufferGeometry[]): OutlinedBatch {
  owned.push(model.geometry, model.ink);
  return { lit: makeBatch(`${name}.lit`, parent, model.geometry, lit, capacity), ink: makeBatch(`${name}.ink`, parent, model.ink, ink, capacity) };
}

const _p = new Vector3(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3(), _m = new Matrix4();

export function push(b: Batch, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): void {
  if (b.count >= b.capacity) {
    if (IS_DEV && !warned.has(b)) { warned.add(b); console.warn(`[GroveWorld] Pool "${b.name}" overflowed capacity ${b.capacity}.`); }
    return;
  }
  _e.set(rx, ry, rz);
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
  b.mesh.setMatrixAt(b.count++, _m);
}

export function pushOutlined(b: OutlinedBatch, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): void {
  push(b.lit, x, y, z, rx, ry, rz, sx, sy, sz);
  push(b.ink, x, y, z, rx, ry, rz, sx, sy, sz);
}

export const reset = (b: Batch) => { b.count = 0; };
export const resetOutlined = (b: OutlinedBatch) => { reset(b.lit); reset(b.ink); };

/** Publish this frame's instances: hide empty pools so they cost no draw call. */
export function finish(b: Batch): void {
  b.mesh.count = b.count;
  b.mesh.visible = b.count > 0;
  b.mesh.instanceMatrix.needsUpdate = true;
}
export const finishOutlined = (b: OutlinedBatch) => { finish(b.lit); finish(b.ink); };
