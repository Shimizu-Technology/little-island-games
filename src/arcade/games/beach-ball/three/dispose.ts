import type { BufferGeometry, InstancedMesh, Material, Mesh, Object3D, Texture } from 'three';

/** Every texture a material holds (maps of any kind). */
export function texturesOf(material: Material): Texture[] {
  const out: Texture[] = [];
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    if (value && typeof value === 'object' && (value as Texture).isTexture) out.push(value as Texture);
  }
  return out;
}

export type GpuResources = { geometries: Set<BufferGeometry>; materials: Set<Material>; textures: Set<Texture>; instanced: Set<InstancedMesh> };

/** Everything a scene graph holds on the GPU: geometries, materials, the textures in them and instance buffers. */
export function gpuResourcesOf(root: Object3D): GpuResources {
  const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), textures = new Set<Texture>(), instanced = new Set<InstancedMesh>();
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    geometries.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      materials.add(mat);
      for (const t of texturesOf(mat)) textures.add(t);
    }
    if ((o as InstancedMesh).isInstancedMesh) instanced.add(o as InstancedMesh);
  });
  const background = (root as { background?: unknown }).background as Texture | undefined;
  if (background && background.isTexture) textures.add(background);
  return { geometries, materials, textures, instanced };
}

/**
 * Free everything under `root`, recursively, plus the geometries and materials the caller kept outside
 * the graph. Each resource is freed exactly once, however many meshes share it, and geometry listed in
 * `freedAlready` is left alone.
 */
export function disposeBeach(root: Object3D, extraGeometries: Iterable<BufferGeometry> = [], extraMaterials: Iterable<Material> = [], freedAlready: ReadonlySet<BufferGeometry> = new Set()): void {
  const { geometries, materials, textures, instanced } = gpuResourcesOf(root);
  for (const g of extraGeometries) geometries.add(g);
  // Geometry another owner has just freed (an Islander rig's own) is never freed twice.
  for (const g of freedAlready) geometries.delete(g);
  for (const m of extraMaterials) {
    materials.add(m);
    for (const t of texturesOf(m)) textures.add(t);
  }
  for (const i of instanced) i.dispose();
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of textures) t.dispose();
}
