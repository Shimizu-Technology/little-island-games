import { BackSide, BoxGeometry, BufferGeometry, Color, CylinderGeometry, ConeGeometry, Float32BufferAttribute, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SphereGeometry, CapsuleGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** World bend: the course drops away with distance, so the horizon curves and speed reads. */
export const bend = { value: .00055 };

/** Bend every vertex by its view-space depth. Shared by every material in the scene. */
function curved<M extends Material>(m: M): M {
  m.onBeforeCompile = shader => {
    shader.uniforms.uBend = bend;
    shader.vertexShader = 'uniform float uBend;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      mvPosition.y -= uBend * mvPosition.z * mvPosition.z;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}
/** One lit, vertex-coloured material for nearly everything: one shader program, few state changes. */
export const lit = curved(new MeshLambertMaterial({ vertexColors: true }));
/** Polished gold: shells glint as they spin. Emissive keeps them bright on the shaded side. */
export const gold = curved(new MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: '#FFF1B8', emissive: '#5C3A00' }));
/** Cartoon ink line: the back faces of a slightly inflated copy, drawn in one dark colour. */
export const ink = curved(new MeshBasicMaterial({ color: '#2E211B', side: BackSide }));
/** Copy a geometry pushed out along its normals by `d` metres, for an ink outline. */
export function inflate(g: BufferGeometry, d: number): BufferGeometry {
  const out = new BufferGeometry(), pos = g.getAttribute('position'), nor = g.getAttribute('normal'), p = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = pos.array[i * 3 + k] + nor.array[i * 3 + k] * d;
  out.setAttribute('position', new Float32BufferAttribute(p, 3));
  out.setAttribute('normal', nor.clone());
  out.computeBoundingSphere();
  return out;
}
/** Self-lit parts: headlights, glowing pickups, sky. */
export const glow = curved(new MeshBasicMaterial({ vertexColors: true }));
export const glowNoFog = curved(new MeshBasicMaterial({ vertexColors: true, fog: false }));
/** Unbent versions for the far backdrop and sky, which sit beyond the curve. */
export const litFlat = new MeshLambertMaterial({ vertexColors: true, fog: false });
export const glowFlat = new MeshBasicMaterial({ vertexColors: true, fog: false });
export const shadowMat = curved(new MeshBasicMaterial({ color: '#1c2b33', transparent: true, opacity: .28, depthWrite: false }));

const tmp = new Color();
/** Give a geometry one flat vertex colour (non-indexed, so faces stay crisp). */
export function paint(g: BufferGeometry, color: string, shade = 0): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  tmp.set(color);
  if (shade) tmp.offsetHSL(0, 0, shade);
  const n = geo.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
  geo.setAttribute('color', new Float32BufferAttribute(c, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}
/** Merge painted parts into a single draw call. */
export function merge(parts: BufferGeometry[]): BufferGeometry {
  const out = mergeGeometries(parts.map(p => { if (p.getAttribute('uv')) p.deleteAttribute('uv'); return p; }), false)!;
  out.computeBoundingSphere();
  return out;
}

type V3 = [number, number, number];
const place = (g: BufferGeometry, at: V3, rot?: V3) => {
  if (rot) { g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); }
  g.translate(at[0], at[1], at[2]);
  return g;
};
export const box = (w: number, h: number, d: number, at: V3, color: string, rot?: V3) => paint(place(new BoxGeometry(w, h, d, 1, 1, Math.max(1, Math.round(d / 4))), at, rot), color);
export const cyl = (rt: number, rb: number, h: number, at: V3, color: string, seg = 8, rot?: V3) => paint(place(new CylinderGeometry(rt, rb, h, seg), at, rot), color);
export const cone = (r: number, h: number, at: V3, color: string, seg = 8, rot?: V3) => paint(place(new ConeGeometry(r, h, seg), at, rot), color);
export const ball = (r: number, at: V3, color: string, seg = 10, scale?: V3) => {
  const g = new SphereGeometry(r, seg, Math.max(6, Math.round(seg * .7)));
  if (scale) g.scale(scale[0], scale[1], scale[2]);
  return paint(place(g, at), color);
};
export const capsule = (r: number, len: number, at: V3, color: string, rot?: V3, seg = 8) => paint(place(new CapsuleGeometry(r, len, Math.max(3, seg / 3 | 0), seg), at, rot), color);
/** A box with softened edges, for characters. */
export const rbox = (w: number, h: number, d: number, at: V3, color: string, radius = .06, rot?: V3) => paint(place(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), at, rot), color);
