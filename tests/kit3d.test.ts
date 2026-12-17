import { describe, expect, it, vi } from 'vitest';
import { Material, Mesh, Scene, type BufferGeometry, type WebGLProgramParametersWithUniforms } from 'three';
import {
  accessories,
  brows,
  cheeks,
  defaultLook,
  freckles,
  hairColors,
  hairStyles,
  hats,
  lashes,
  outfits,
  shoes,
  skinTones,
  type IslanderLook,
} from '../src/islander/look';
import { buildIslander } from '../src/arcade/kit3d/islander';
import { box, createMaterials } from '../src/arcade/kit3d/paint';
import { addLights, disposeScene } from '../src/arcade/kit3d/scene';
import { LagoonWorld } from '../src/arcade/games/lagoon-run/three/LagoonWorld';
import { createRun, runFrame } from '../src/arcade/games/lagoon-run/track/engine';
import { runLevel } from '../src/arcade/games/scrolling/content';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const isCurvedMaterial = (mat: Material) => mat.onBeforeCompile !== Material.prototype.onBeforeCompile;

function compileBendUniform(mat: Material): { hasBend: boolean; uniform: { value: number } | undefined } {
  const shader = {
    uniforms: {} as Record<string, { value: number }>,
    vertexShader: '#include <project_vertex>',
    fragmentShader: '',
  };
  mat.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, {} as never);
  return {
    hasBend: shader.vertexShader.includes('uBend'),
    uniform: shader.uniforms.uBend,
  };
}

describe('kit3d per-scene horizon bend', () => {
  it('keeps a flat scene flat after a curved scene ran, and a curved scene curved after a flat one', () => {
    // 1. Run a curved Lagoon Run world first (normal, then Reduce Motion).
    const lagoon = new LagoonWorld('w1', 'island', defaultLook);
    let s = createRun(runLevel('w1-2'), 5);
    s = runFrame(s, [], 1 / 60);
    lagoon.update(s, 1 / 60, 0.46, false);
    expect(lagoon.materials.curved).toBe(true);
    expect(lagoon.bend.value).toBe(0.00055);
    lagoon.update(s, 1 / 60, 0.46, true);
    expect(lagoon.bend.value).toBe(0.0003);

    // 2. Build a flat scene right after the curved one.
    const flatMats = createMaterials({ curved: false });
    const flatScene = new Scene();
    addLights(flatScene, 'overhead');
    flatScene.add(new Mesh(box(1, 1, 1, [0, 0, 0], '#4AC0C5'), flatMats.lit));
    expect(flatMats.curved).toBe(false);
    expect(flatMats.bend.value).toBe(0);
    for (const mat of [flatMats.lit, flatMats.gold, flatMats.ink, flatMats.glow, flatMats.glowNoFog, flatMats.shadow]) {
      expect(isCurvedMaterial(mat)).toBe(false);
      expect(compileBendUniform(mat)).toEqual({ hasBend: false, uniform: undefined });
    }
    disposeScene(flatScene);
    flatMats.dispose();
    lagoon.dispose();

    // 3. Now build a flat scene first, then a curved Lagoon world after it.
    const flatFirst = createMaterials({ curved: false });
    expect(flatFirst.curved).toBe(false);
    expect(flatFirst.bend.value).toBe(0);

    const lagoonAfter = new LagoonWorld('w3', 'sunhat', defaultLook);
    lagoonAfter.update(s, 1 / 60, 0.46, false);
    expect(lagoonAfter.materials.curved).toBe(true);
    expect(lagoonAfter.bend.value).toBe(0.00055);
    for (const mat of [lagoonAfter.materials.lit, lagoonAfter.materials.gold, lagoonAfter.materials.ink, lagoonAfter.materials.glow, lagoonAfter.materials.shadow]) {
      expect(isCurvedMaterial(mat)).toBe(true);
      const compiled = compileBendUniform(mat);
      expect(compiled.hasBend).toBe(true);
      expect(compiled.uniform).toBe(lagoonAfter.bend);
      expect(compiled.uniform?.value).toBe(0.00055);
    }

    // Mutating the curved scene's bend never bends the flat scene.
    lagoonAfter.bend.value = 0.001;
    expect(flatFirst.bend.value).toBe(0);
    expect(compileBendUniform(flatFirst.lit).hasBend).toBe(false);

    flatFirst.dispose();
    lagoonAfter.dispose();
  });

  it('gives two curved material sets independent bend uniforms', () => {
    const a = createMaterials({ curved: true, bend: 0.00055 });
    const b = createMaterials({ curved: true, bend: 0.0002 });
    a.bend.value = 0.0009;
    expect(b.bend.value).toBe(0.0002);
    expect(compileBendUniform(a.lit).uniform?.value).toBe(0.0009);
    expect(compileBendUniform(b.lit).uniform?.value).toBe(0.0002);
    a.dispose();
    b.dispose();
  });
});

describe('kit3d Islander rig with face', () => {
  it('exposes its joints without game-specific props and adds face detail when enabled', () => {
    const bare = buildIslander(defaultLook, { face: false });
    const faced = buildIslander({ ...defaultLook, lashes: 'lashes', freckles: 'freckles', cheeks: 'rosy', accessory: 'glasses' }, { face: true });
    expect('kite' in faced).toBe(false);
    for (const key of ['root', 'body', 'hips', 'spine', 'head', 'thighL', 'shinL', 'thighR', 'shinR', 'armL', 'foreL', 'armR', 'foreR', 'shadow'] as const) {
      expect(faced[key]).toBeDefined();
    }
    const vertCount = (root: typeof bare.root) => {
      let n = 0;
      root.traverse(o => { const m = o as Mesh; if (m.isMesh) n += m.geometry.getAttribute('position').count; });
      return n;
    };
    expect(vertCount(faced.head)).toBeGreaterThan(vertCount(bare.head));
    bare.dispose();
    faced.dispose();
  });

  it('builds for every wardrobe choice with the face on and frees every geometry and material it made', () => {
    const looks: IslanderLook[] = [
      ...Object.keys(skinTones).map(skinTone => ({ ...defaultLook, skinTone: skinTone as keyof typeof skinTones })),
      ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle })),
      ...Object.keys(hairColors).map(hairColor => ({ ...defaultLook, hairColor: hairColor as keyof typeof hairColors })),
      ...outfits.map(outfit => ({ ...defaultLook, outfit, ...(outfit === 'mix' ? { top: 'hoodie-top' as const, bottom: 'trousers' as const } : {}) })),
      ...hats.map(hat => ({ ...defaultLook, hat })),
      ...accessories.map(accessory => ({ ...defaultLook, accessory })),
      ...shoes.map(s => ({ ...defaultLook, shoes: s })),
      ...brows.map(b => ({ ...defaultLook, brows: b })),
      ...lashes.map(l => ({ ...defaultLook, lashes: l })),
      ...freckles.map(f => ({ ...defaultLook, freckles: f })),
      ...cheeks.map(ch => ({ ...defaultLook, cheeks: ch })),
    ];

    for (const look of looks) {
      const rig = buildIslander(look, { face: true });
      const geometries = new Set<BufferGeometry>();
      const materials = new Set<Material>();
      rig.root.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        geometries.add(m.geometry);
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
      });
      expect(geometries.size).toBeGreaterThan(10);
      expect(materials.size).toBeGreaterThanOrEqual(3);

      const freedGeos = new Set<BufferGeometry>();
      const freedMats = new Set<Material>();
      for (const g of geometries) g.addEventListener('dispose', () => freedGeos.add(g));
      for (const mat of materials) mat.addEventListener('dispose', () => freedMats.add(mat));

      rig.dispose();
      expect(freedGeos.size).toBe(geometries.size);
      expect(freedMats.size).toBe(materials.size);
    }
  });
});
