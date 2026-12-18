import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';

/**
 * Instanced pools: one draw call for every piece of a kind, refilled each frame without allocating.
 * An empty pool is hidden, so it costs no draw call.
 */
export type Batch = {
  readonly name: string;
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  count: number;
};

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

const _p = new Vector3(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3(), _m = new Matrix4();

/** Add one instance at a world position, turned by Euler angles and scaled. */
export function push(b: Batch, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): void {
  if (b.count >= b.capacity) {
    if (IS_DEV && !warned.has(b)) { warned.add(b); console.warn(`[BeachWorld] Pool "${b.name}" overflowed capacity ${b.capacity}.`); }
    return;
  }
  _e.set(rx, ry, rz);
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
  b.mesh.setMatrixAt(b.count++, _m);
}

export const reset = (b: Batch) => { b.count = 0; };

/** Publish this frame's instances, and hide an empty pool. */
export function finish(b: Batch): void {
  b.mesh.count = b.count;
  b.mesh.visible = b.count > 0;
  b.mesh.instanceMatrix.needsUpdate = true;
}
