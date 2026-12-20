import { describe, expect, it, vi } from 'vitest';
import { Material, Mesh, Raycaster, Scene, Vector3, type BufferGeometry, type Object3D, type WebGLProgramParametersWithUniforms } from 'three';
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
    expect(lagoon.bend.value).toBe(0.00055);
    lagoon.update(s, 1 / 60, 0.46, true);
    expect(lagoon.bend.value).toBe(0.0003);

    // 2. Build a flat scene right after the curved one.
    const flatMats = createMaterials({ curved: false });
    const flatScene = new Scene();
    addLights(flatScene);
    flatScene.add(new Mesh(box(1, 1, 1, [0, 0, 0], '#4AC0C5'), flatMats.lit));
    expect(flatMats.bend.value).toBe(0);
    for (const mat of [flatMats.lit, flatMats.gold, flatMats.ink, flatMats.glow, flatMats.shadow]) {
      expect(isCurvedMaterial(mat)).toBe(false);
      expect(compileBendUniform(mat)).toEqual({ hasBend: false, uniform: undefined });
    }
    disposeScene(flatScene);
    flatMats.dispose();
    lagoon.dispose();

    // 3. Now build a flat scene first, then a curved Lagoon world after it.
    const flatFirst = createMaterials({ curved: false });
    expect(flatFirst.bend.value).toBe(0);

    const lagoonAfter = new LagoonWorld('w3', 'sunhat', defaultLook);
    lagoonAfter.update(s, 1 / 60, 0.46, false);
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

const vertices = (root: Object3D) => {
  let n = 0;
  root.traverse(o => { const m = o as Mesh; if (m.isMesh) n += m.geometry.getAttribute('position').count; });
  return n;
};

describe('kit3d Islander rig with face', () => {
  const materials = createMaterials();
  const wearing = (look: Partial<IslanderLook>, face = true) => buildIslander({ ...defaultLook, ...look }, { face, materials });

  it('exposes its joints without game-specific props and adds face detail when enabled', () => {
    const bare = wearing({}, false), faced = wearing({});
    expect('kite' in faced).toBe(false);
    for (const key of ['root', 'body', 'hips', 'spine', 'head', 'thighL', 'shinL', 'thighR', 'shinR', 'armL', 'foreL', 'armR', 'foreR', 'shadow'] as const) {
      expect(faced[key]).toBeDefined();
    }
    expect(vertices(faced.head)).toBeGreaterThan(vertices(bare.head));
  });

  it('draws every face choice the child can make', () => {
    // The face is the only head mesh without an ink outline, and it is added last.
    const faceOf = (look: Partial<IslanderLook>) => {
      const g = (wearing(look).head.children.at(-1) as Mesh).geometry;
      return [...g.getAttribute('position').array, ...g.getAttribute('color').array].map(v => v.toFixed(4)).join();
    };
    const distinct = (looks: Partial<IslanderLook>[]) => expect(new Set(looks.map(faceOf)).size, JSON.stringify(looks[0])).toBe(looks.length);
    distinct(lashes.map(l => ({ lashes: l })));
    distinct(freckles.map(f => ({ freckles: f })));
    distinct(cheeks.map(c => ({ cheeks: c })));
    distinct(brows.map(b => ({ brows: b })));
    distinct((['none', 'glasses', 'reading-glasses', 'safety-goggles'] as const).map(accessory => ({ accessory })));
  });

  it('builds for every wardrobe choice with the face on, with colours three can read, and frees what it made', () => {
    const looks: Partial<IslanderLook>[] = [
      ...Object.keys(skinTones).map(skinTone => ({ skinTone: skinTone as keyof typeof skinTones })),
      ...hairStyles.map(hairStyle => ({ hairStyle })),
      ...Object.keys(hairColors).map(hairColor => ({ hairColor: hairColor as keyof typeof hairColors })),
      ...outfits.map(outfit => ({ outfit, ...(outfit === 'mix' ? { top: 'hoodie-top' as const, bottom: 'trousers' as const } : {}) })),
      ...hats.map(hat => ({ hat })),
      ...accessories.map(accessory => ({ accessory })),
      ...shoes.map(s => ({ shoes: s })),
      ...brows.map(b => ({ brows: b })),
      ...lashes.map(l => ({ lashes: l })),
      ...freckles.map(f => ({ freckles: f })),
      ...cheeks.map(ch => ({ cheeks: ch })),
    ];
    // three warns for any colour it can't read, such as a name (patches/three+0.187.0.patch).
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const look of looks) {
      const rig = wearing(look);
      const made = new Set<BufferGeometry>(), freed = new Set<BufferGeometry>();
      rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) made.add(m.geometry); });
      expect(made.size).toBeGreaterThan(10);
      for (const g of made) g.addEventListener('dispose', () => freed.add(g));
      rig.dispose();
      expect(freed.size).toBe(made.size);
    }
    addLights(new Scene());
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('shows tied hair from the front, with and without a hat, so it never reads as short hair', () => {
    // The squares of the view straight ahead (a 2.8 cm grid around the head) where the head, hair or hat is what shows.
    const ray = new Raycaster(), from = new Vector3(), ahead = new Vector3(0, 0, 1);
    const frontOf = (look: Partial<IslanderLook>) => {
      const rig = wearing(look), cells = new Set<string>(), solid: Mesh[] = [];
      rig.root.traverse(o => { if (o instanceof Mesh && o.material === materials.lit) solid.push(o); });
      rig.root.updateMatrixWorld(true);
      for (let i = -20; i <= 20; i++) for (let j = 0; j < 30; j++) {
        ray.set(from.set(i * .028, 1.2 + j * .028, -3), ahead);
        if (ray.intersectObjects(solid, false)[0]?.object.parent === rig.head) cells.add(`${i},${j}`);
      }
      rig.dispose();
      return cells;
    };
    for (const hat of ['none', 'sunhat', 'bookworm-beanie', 'flower-crown', 'runner-headband'] as const) {
      const short = frontOf({ hairStyle: 'crop', hat });
      for (const [hairStyle, least] of [['ponytail', 18], ['braids', 30], ['pigtails', 50]] as const) {
        const extra = [...frontOf({ hairStyle, hat })].filter(cell => !short.has(cell)).length;
        expect(extra, `${hairStyle} + ${hat}`).toBeGreaterThanOrEqual(least);
      }
    }
  });

  it("leaves the scene's materials and a game's own props alone when it is freed", () => {
    const rig = wearing({}), prop = new Mesh(box(1, 1, 1, [0, 0, 0], '#4AC0C5'), materials.lit), freed = vi.fn();
    rig.head.add(prop);
    prop.geometry.addEventListener('dispose', freed);
    for (const m of [materials.lit, materials.ink, materials.shadow]) m.addEventListener('dispose', freed);
    rig.dispose();
    expect(freed).not.toHaveBeenCalled();
  });
});
