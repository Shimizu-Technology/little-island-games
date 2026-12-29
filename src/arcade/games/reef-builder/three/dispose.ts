import type { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';
import { disposeScene } from '../../../kit3d/scene';

/** Every texture a material holds (maps of any kind). */
export function texturesOf(material: Material): Texture[] {
  const out: Texture[] = [];
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    if (value && typeof value === 'object' && (value as Texture).isTexture) out.push(value as Texture);
  }
  return out;
}

/** Everything a scene graph holds on the GPU: geometries, materials and the textures in them. */
export function gpuResourcesOf(root: Object3D): { geometries: Set<BufferGeometry>; materials: Set<Material>; textures: Set<Texture> } {
  const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), textures = new Set<Texture>();
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    geometries.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      materials.add(mat);
      for (const t of texturesOf(mat)) textures.add(t);
    }
  });
  const background = (root as { background?: unknown }).background as Texture | undefined;
  if (background && background.isTexture) textures.add(background);
  return { geometries, materials, textures };
}

/**
 * Free everything under `root`, recursively: every geometry, instance buffer, material and texture,
 * plus geometries and materials the caller kept outside the graph.
 */
export function disposeLagoon(root: Object3D, extraGeometries: Iterable<BufferGeometry> = [], extraMaterials: Iterable<Material> = []): void {
  const { materials: inGraph, textures } = gpuResourcesOf(root);
  // Materials still in the graph are freed by `disposeScene`; free only the ones kept outside it.
  const outside = new Set([...extraMaterials].filter(m => !inGraph.has(m)));
  for (const m of [...inGraph, ...outside]) for (const t of texturesOf(m)) textures.add(t);
  disposeScene(root, extraGeometries);
  for (const m of outside) m.dispose();
  for (const t of textures) t.dispose();
}
