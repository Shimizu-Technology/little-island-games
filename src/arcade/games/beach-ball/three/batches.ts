import { DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';

/**
 * Instanced pools: one draw call for every piece of a kind, refilled each frame without allocating.
 * An empty pool is hidden, so it costs no draw call. A pool made to fade keeps one opacity for each
 * piece, so one piece can fade out while its neighbours stay bright.
 */
export type Batch = {
  readonly name: string;
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  count: number;
  /** This holds each piece's own opacity in a pool made to fade, and it is null otherwise. */
  readonly opacity: InstancedBufferAttribute | null;
};

/** This names the geometry attribute that carries each piece's own opacity. */
export const INSTANCE_OPACITY = 'instanceOpacity';

/**
 * Let a material read each piece's own opacity, so the pieces of one pool fade one by one and never all at
 * once through the shared material. Every geometry drawn with it must carry the opacity attribute, which a
 * pool made with `fades` has.
 */
export function fadeEachInstance<M extends Material>(m: M): M {
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float ${INSTANCE_OPACITY};\nvarying float vInstanceOpacity;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvInstanceOpacity = ${INSTANCE_OPACITY};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceOpacity;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vInstanceOpacity;');
  };
  m.customProgramCacheKey = () => 'beach-instance-opacity';
  return m;
}

const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');
const warned = new WeakSet<Batch>();

export function makeBatch(name: string, parent: Object3D, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0, fades = false): Batch {
  let opacity: InstancedBufferAttribute | null = null;
  if (fades) {
    opacity = new InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1);
    opacity.setUsage(DynamicDrawUsage);
    geo.setAttribute(INSTANCE_OPACITY, opacity);
  }
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  parent.add(mesh);
  return { name, mesh, capacity, count: 0, opacity };
}

const _p = new Vector3(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3(), _m = new Matrix4();

/** Add one instance at a world position, turned by Euler angles and scaled, with its own opacity in a pool that fades. */
export function push(b: Batch, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, opacity = 1): void {
  if (b.count >= b.capacity) {
    if (IS_DEV && !warned.has(b)) { warned.add(b); console.warn(`[BeachWorld] Pool "${b.name}" overflowed capacity ${b.capacity}.`); }
    return;
  }
  _e.set(rx, ry, rz);
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
  if (b.opacity) b.opacity.setX(b.count, Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1);
  b.mesh.setMatrixAt(b.count++, _m);
}

export const reset = (b: Batch) => { b.count = 0; };

/** Publish this frame's instances, and hide an empty pool. */
export function finish(b: Batch): void {
  b.mesh.count = b.count;
  b.mesh.visible = b.count > 0;
  b.mesh.instanceMatrix.needsUpdate = true;
  if (b.opacity) b.opacity.needsUpdate = true;
}
