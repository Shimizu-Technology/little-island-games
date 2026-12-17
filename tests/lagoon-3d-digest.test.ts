import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  Fog,
  HemisphereLight,
  Material,
  type InstancedMesh,
  type Light,
  type Mesh,
  type Object3D,
} from 'three';
import { createRun, runFrame, type RunInput } from '../src/arcade/games/lagoon-run/track/engine';
import { runLevel, runLevels } from '../src/arcade/games/scrolling/content';
import { LagoonWorld } from '../src/arcade/games/lagoon-run/three/LagoonWorld';
import { bend } from '../src/arcade/games/lagoon-run/three/paint';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import type { OutfitId } from '../src/arcade/progress';
import type { WorldId } from '../src/arcade/types';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DT = 1 / 60;
const FIXTURE_PATH = 'tests/fixtures/lagoon-3d-digest.json';

type Scenario = {
  id: string;
  world: WorldId;
  levelId: string;
  seed: number;
  outfit: OutfitId;
  look: IslanderLook;
  aspect: number;
  reduced: boolean;
  frames: number;
  kiteAtEnd?: boolean;
};

const SCENARIOS: Scenario[] = [
  {
    id: 'w1-default-portrait',
    world: 'w1',
    levelId: 'w1-2',
    seed: 7,
    outfit: 'island',
    look: defaultLook,
    aspect: 0.46,
    reduced: false,
    frames: 240,
  },
  {
    id: 'w3-sundress-landscape',
    world: 'w3',
    levelId: 'w3-4',
    seed: 19,
    outfit: 'sunhat',
    look: {
      skinTone: 'cocoa',
      hairStyle: 'afro-puffs',
      hairColor: 'pink',
      outfit: 'sundress',
      hat: 'sunhat',
      accessory: 'backpack',
      shoes: 'sandals',
      shoeColor: 'coral',
    },
    aspect: 1.33,
    reduced: false,
    frames: 300,
  },
  {
    id: 'w6-hoodie-reduced-kite',
    world: 'w6',
    levelId: 'w6-3',
    seed: 42,
    outfit: 'starlight',
    look: {
      skinTone: 'shell',
      hairStyle: 'short-spiky',
      hairColor: 'blonde',
      outfit: 'hoodie',
      hat: 'cap',
      accessory: 'coder-headset',
      shoes: 'boots',
      shoeColor: 'ink',
      build: 'boy',
    },
    aspect: 0.46,
    reduced: true,
    frames: 240,
    kiteAtEnd: true,
  },
  {
    id: 'learn-mix-glasses',
    world: 'learn',
    levelId: 'learn',
    seed: 11,
    outfit: 'explorer',
    look: {
      skinTone: 'earth',
      hairStyle: 'long-wavy',
      hairColor: 'lagoon',
      outfit: 'mix',
      top: 'tank',
      bottom: 'skirt',
      hat: 'flower-crown',
      accessory: 'glasses',
      shoes: 'flip-flops',
      shoeColor: 'lilac',
    },
    aspect: 0.46,
    reduced: false,
    frames: 240,
  },
];

const MOVES: RunInput[] = [
  { type: 'left' },
  { type: 'jump' },
  { type: 'right' },
  { type: 'duck' },
  { type: 'right' },
];

function q(n: number, scale = 1e4): number {
  const r = Math.round(n * scale);
  return r === 0 ? 0 : r;
}

function quantizeArray(arr: ArrayLike<number>, scale = 1e4, len = arr.length): number[] {
  const out = new Array<number>(len);
  for (let i = 0; i < len; i++) out[i] = q(arr[i], scale);
  return out;
}

function collectVisible(obj: Object3D, meshes: Mesh[], lights: Light[]) {
  if (!obj.visible) return;
  if ((obj as Mesh).isMesh) meshes.push(obj as Mesh);
  if ((obj as Light).isLight) lights.push(obj as Light);
  for (const child of obj.children) collectVisible(child, meshes, lights);
}

function describeMaterial(mat: Material) {
  const rec = mat as unknown as Record<string, unknown>;
  const hex = (k: string) => {
    const v = rec[k] as { getHexString?: () => string } | undefined;
    return v && typeof v.getHexString === 'function' ? v.getHexString() : null;
  };
  return {
    type: mat.type,
    vertexColors: mat.vertexColors,
    side: mat.side,
    fog: rec.fog ?? null,
    transparent: mat.transparent,
    opacity: q(mat.opacity, 1e3),
    depthWrite: mat.depthWrite,
    color: hex('color'),
    emissive: hex('emissive'),
    specular: hex('specular'),
    shininess: typeof rec.shininess === 'number' ? q(rec.shininess, 1e2) : null,
    curved: mat.onBeforeCompile !== Material.prototype.onBeforeCompile,
  };
}

function hashMesh(mesh: Mesh): string {
  const h = createHash('sha256');
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = g.getAttribute('color');
  const idx = g.getIndex();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const inst = mesh as InstancedMesh;
  const payload = {
    renderOrder: mesh.renderOrder,
    matrixWorld: quantizeArray(mesh.matrixWorld.elements, 1e4),
    materials: mats.map(describeMaterial),
    posCount: pos ? pos.count : 0,
    pos: pos ? quantizeArray(pos.array, 1e4) : null,
    nor: nor ? quantizeArray(nor.array, 1e3) : null,
    col: col ? quantizeArray(col.array, 1e3) : null,
    idx: idx ? Array.from(idx.array) : null,
    instCount: inst.isInstancedMesh ? inst.count : null,
    instMatrices: inst.isInstancedMesh ? quantizeArray(inst.instanceMatrix.array, 1e4, inst.count * 16) : null,
  };
  h.update(JSON.stringify(payload));
  return h.digest('hex');
}

function readBend(world: LagoonWorld): number {
  const maybe = world as unknown as { bend?: { value: number } };
  return maybe.bend ? maybe.bend.value : bend.value;
}

function digestScenario(sc: Scenario) {
  const level = sc.levelId === 'learn'
    ? runLevels.find(l => l.world === 'learn')!
    : runLevel(sc.levelId as never);
  const world = new LagoonWorld(sc.world, sc.outfit, sc.look);
  let state = createRun(level, sc.seed, false);
  for (let f = 0; f < sc.frames; f++) {
    const input = f > 0 && f % 36 === 0 ? [MOVES[((f / 36) - 1) % MOVES.length]] : [];
    state = runFrame(state, input, DT);
    world.update(state, DT, sc.aspect, sc.reduced);
  }
  if (sc.kiteAtEnd) {
    state = { ...state, kite: 3, y: 4.5, grounded: false };
    world.update(state, DT, sc.aspect, sc.reduced);
  }

  world.scene.updateMatrixWorld(true);
  world.camera.updateMatrixWorld(true);

  const meshes: Mesh[] = [];
  const lights: Light[] = [];
  collectVisible(world.scene, meshes, lights);

  const meshDigests = meshes.map(hashMesh).sort();
  const lightDigests = lights.map(l => {
    const hemi = l as HemisphereLight;
    return JSON.stringify({
      type: l.type,
      color: l.color.getHexString(),
      groundColor: hemi.isHemisphereLight ? hemi.groundColor.getHexString() : null,
      intensity: q(l.intensity, 1e3),
      matrixWorld: quantizeArray(l.matrixWorld.elements, 1e4),
    });
  }).sort();

  const fog = world.scene.fog instanceof Fog
    ? { color: world.scene.fog.color.getHexString(), near: q(world.scene.fog.near, 1e2), far: q(world.scene.fog.far, 1e2) }
    : null;

  const camera = {
    fov: q(world.camera.fov, 1e4),
    aspect: q(world.camera.aspect, 1e4),
    near: q(world.camera.near, 1e4),
    far: q(world.camera.far, 1e4),
    matrixWorld: quantizeArray(world.camera.matrixWorld.elements, 1e4),
    projectionMatrix: quantizeArray(world.camera.projectionMatrix.elements, 1e4),
  };

  const bendValue = readBend(world);
  const digest = createHash('sha256')
    .update(JSON.stringify({ meshCount: meshDigests.length, meshDigests, lightDigests, fog, camera, bend: q(bendValue, 1e6) }))
    .digest('hex');

  world.dispose();
  return {
    id: sc.id,
    meshCount: meshDigests.length,
    bend: bendValue,
    digest,
  };
}

describe('Lagoon Run 3D scene digest matches base commit', () => {
  it('produces identical visible geometry, colours, materials, transforms, camera and bend', () => {
    const actual = SCENARIOS.map(digestScenario);
    if (process.env.WRITE_LAGOON_3D_DIGEST === '1') {
      writeFileSync(FIXTURE_PATH, JSON.stringify(actual, null, 2) + '\n');
    }
    const expected = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
    expect(actual).toEqual(expected);
  });
});
