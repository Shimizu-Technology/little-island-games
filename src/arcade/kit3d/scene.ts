import {
  AmbientLight,
  DirectionalLight,
  HemisphereLight,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
} from 'three';

export type LightPreset = 'islandDay' | 'overhead';

/** Add a tested sunlit lighting rig to a scene. Every colour is hex (see patches/three+0.187.0.patch). */
export function addLights(scene: Scene, preset: LightPreset = 'islandDay') {
  if (preset === 'overhead') {
    // Higher sun for tilted top-down views so faces and rooftops read cleanly without harsh shadows.
    scene.add(new HemisphereLight('#EEF7FF', '#C2A074', 1.2));
    scene.add(new AmbientLight('#FFFFFF', .15));
    const sun = new DirectionalLight('#FFF0D4', 2.4);
    sun.position.set(-5, 13, 6);
    scene.add(sun);
    return;
  }
  // A low warm sun from the front left and a cooler sky fill: every prop gets a lit side and a shaded side.
  scene.add(new HemisphereLight('#E8F4FF', '#B8946A', 1.15));
  scene.add(new AmbientLight('#FFFFFF', .12));
  const sun = new DirectionalLight('#FFE9C7', 2.6);
  sun.position.set(-7, 9, 3);
  scene.add(sun);
}

/** Free every geometry, instanced buffer and (optionally) material reachable from `root`, plus extras. */
export function disposeScene(root: Object3D, extraGeometries?: Iterable<BufferGeometry>, disposeMaterials = true) {
  const geometries = new Set<BufferGeometry>(extraGeometries);
  const materials = new Set<Material>();
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    geometries.add(m.geometry);
    if (disposeMaterials) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
    const inst = o as InstancedMesh;
    if (inst.isInstancedMesh) inst.dispose();
  });
  for (const g of geometries) g.dispose();
  for (const mat of materials) mat.dispose();
}
