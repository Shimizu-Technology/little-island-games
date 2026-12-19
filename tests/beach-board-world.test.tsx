/**
 * BB1.13 (issue #281): the board's frames drawn by the real 3D beach (three/BeachWorld.ts). Covers the seats
 * as the board places them (Seat 0's saved Islander at y = 535 facing -z, Bibi's driftwood paddle at y = 65
 * in solo, Player 2's Islander at y = 65 facing +z), the spec's framing table and a full-bleed beach with no
 * margin or seam on every listed viewport, the ball and its trail clipped at both goal lines, BB1.09's height
 * cues used as they are, and every three.js object freed over ten matches in a row through the real board,
 * with BB1.15's effects (every pool full, Bibi dimmed and outlined, the cheer and clap, gusts and the ring) drawn
 * in each match before it ends.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Raycaster, Vector2, Vector3, type BufferGeometry, type Material, type Mesh, type MeshBasicMaterial, type Object3D, type Texture } from 'three';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { defaultLook } from '../src/islander/look';
import type { BeachEffectKind, BeachSceneFrame } from '../src/arcade/games/beach-ball/three/frame';
import { BEACH_DEVICES } from './helpers/beach-devices';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, worlds: [] as unknown[], clock: 0, last: null as unknown }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/feel', () => ({ feel: () => {} }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/islander/active', async () => {
  const { defaultLook: look } = await import('../src/islander/look');
  return { useActiveIslanderLook: () => look };
});
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/beach-ball/play/Surface', () => ({ BeachSurface: () => null }));
// The real beach, keeping each one the board builds so the test can watch what it frees.
vi.mock('../src/arcade/games/beach-ball/three/BeachWorld', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/beach-ball/three/BeachWorld')>();
  class Kept extends actual.BeachWorld {
    constructor(...args: ConstructorParameters<typeof actual.BeachWorld>) {
      super(...args);
      runtime.worlds.push(this);
    }
    update(frame: Parameters<typeof actual.BeachWorld.prototype.update>[0]) {
      runtime.last = frame;
      super.update(frame);
    }
  }
  return { ...actual, BeachWorld: Kept };
});

const { BeachWorld } = await import('../src/arcade/games/beach-ball/three/BeachWorld');
const { gpuResourcesOf } = await import('../src/arcade/games/beach-ball/three/dispose');
const { ballCues, bounceAltitude } = await import('../src/arcade/games/beach-ball/three/cues');
const { BeachBoard3D } = await import('../src/arcade/games/beach-ball/play/Board');
const { beachScene, boardInsets } = await import('../src/arcade/games/beach-ball/play/scene');
const { beachFraming } = await import('../src/arcade/games/beach-ball/play/framing');
const { createBeachPlay } = await import('../src/arcade/games/beach-ball/play/engine');
const { ballAt } = await import('../src/arcade/games/beach-ball/play/shape');
const { beachLevel } = await import('../src/arcade/games/beach-ball/engine');
const { resetTip } = await import('../src/arcade/games/beach-ball/play/tip');
type World = InstanceType<typeof BeachWorld>;
type Internals = { sand: Mesh; lagoon: Mesh; balls: { group: Object3D; lit: Mesh; ink: Mesh; shadow: Mesh; trail: Mesh }[]; paddles: { group: Object3D }[] };
const inside = (w: World) => w as unknown as Internals;

const FRAME = 1 / 60;
const sceneFor = (s: ReturnType<typeof createBeachPlay>, width: number, height: number, insets = boardInsets(48), reducedMotion = true) =>
  beachScene(s, { width, height, insets, clock: 1, reducedMotion, design: 'sunhat' });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, worlds: [], clock: 0, last: null });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
  resetTip();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the seats, as the board places them', () => {
  it('stands Seat 0\'s saved Islander at its paddle on y = 535 facing -z, with Bibi\'s driftwood paddle at y = 65 in solo play', () => {
    const world = new BeachWorld(defaultLook, null, { designs: ['sunhat'] });
    const s = createBeachPlay('w1-1', 7, false, 'solo', 'gentle', 0);
    world.update(sceneFor(s, 390, 844));
    const w = inside(world);
    expect(w.paddles[0].group.position.toArray()).toEqual([180, 0, 535]);
    expect(w.paddles[1].group.position.toArray()).toEqual([180, 0, 65]);
    const rig = world.rig(0)!;
    // Facing -z (up the court): no turn, standing just behind the paddle's back edge with the hands on it.
    expect(rig.root.rotation.y).toBe(0);
    expect(rig.root.position.x).toBe(180);
    expect(rig.root.position.z).toBeGreaterThan(545);
    expect(world.rig(1)).toBeNull();
    expect(world.paddleDesign(0)).toBe('sunhat');
    expect(world.paddleDesign(1)).toBe('island');
    world.dispose();
  });

  it('stands Player 2\'s resolved Islander at y = 65 facing +z for two players, following each paddle', () => {
    const partner = { ...defaultLook, hairStyle: 'afro-puffs' as const };
    const world = new BeachWorld(defaultLook, partner);
    const s = createBeachPlay('endless', 7, false, 'together', 'gentle', 1);
    s.paddles[0].x = 100;
    s.paddles[1].x = 250;
    world.update(sceneFor(s, 390, 844, boardInsets(0)));
    const w = inside(world);
    expect(w.paddles[1].group.position.toArray()).toEqual([250, 0, 65]);
    const rig = world.rig(1)!;
    expect(rig.root.rotation.y).toBeCloseTo(Math.PI, 12);
    expect(rig.root.position.x).toBe(250);
    expect(rig.root.position.z).toBeLessThan(55);
    expect(world.rig(0)!.root.position.x).toBe(100);
    world.dispose();
  });
});

describe('full bleed on every listed viewport', () => {
  // The spec's framing table: scale (pt per u) and the left and right beach margins (pt), by viewport and mode.
  const TABLE: [string, 'solo' | 'together', number, number, number][] = [
    ['375x667', 'solo', 0.978, 11.4, 11.4], ['375x667', 'together', 0.855, 8.0, 59.0],
    ['390x844', 'solo', 1.039, 8.0, 8.0], ['390x844', 'together', 0.896, 8.0, 59.4],
    ['430x932', 'solo', 1.150, 8.0, 8.0], ['430x932', 'together', 1.005, 8.0, 60.3],
    ['744x1133', 'together', 1.808, 24.5, 68.5], ['820x1180', 'together', 1.887, 70.4, 70.4],
    ['1133x744', 'together', 1.160, 357.7, 357.7],
    ['667x375', 'solo', 0.625, 221.0, 221.0], ['667x375', 'together', 0.625, 221.0, 221.0],
    ['844x390', 'solo', 0.580, 317.6, 317.6], ['844x390', 'together', 0.580, 317.6, 317.6],
    ['932x430', 'solo', 0.647, 349.6, 349.6], ['932x430', 'together', 0.647, 349.6, 349.6],
  ];

  it('frames the court exactly as the spec\'s table says', () => {
    for (const [label, mode, scale, left, right] of TABLE) {
      const d = BEACH_DEVICES.find(v => v.label === label)!;
      const f = beachFraming(d.w, d.h, { top: d.top, bottom: d.bottom }, mode);
      const where = `${label} ${mode}`;
      expect(Math.abs(f.scale - scale), where).toBeLessThan(0.0015);
      expect(Math.abs(f.leftMargin - left), where).toBeLessThan(0.1);
      expect(Math.abs(f.rightMargin - right), where).toBeLessThan(0.1);
    }
  });

  it('covers the whole board with sand and lagoon, edge to edge and corner to corner, with no dark margin or seam', () => {
    const world = new BeachWorld(defaultLook, defaultLook);
    const w = inside(world), ray = new Raycaster();
    const cases = BEACH_DEVICES.flatMap(d => (['solo', 'together'] as const).flatMap(mode => [
      // Inside the safe areas, as the arcade route draws the board, and with the table's own insets.
      { d, mode, insets: boardInsets(mode === 'solo' && !(d.w > d.h && d.h <= 450) ? 48 : 0) },
      { d, mode, insets: { top: d.top, bottom: d.bottom, left: 0, right: 0 } },
    ]));
    for (const { d, mode, insets } of cases) {
      const s = createBeachPlay('w1-1', 7, false, mode, 'gentle', 0);
      world.update(sceneFor(s, d.w, d.h, insets));
      world.scene.updateMatrixWorld(true);
      const f = world.framing;
      // The camera's view is the whole board: its edges land on the board's edges.
      expect(f.view.left * f.scale + f.court.x).toBeCloseTo(0, 9);
      expect(f.view.right * f.scale + f.court.x).toBeCloseTo(d.w, 9);
      expect(f.view.top * f.scale + f.court.y).toBeCloseTo(0, 9);
      expect(f.view.bottom * f.scale + f.court.y).toBeCloseTo(d.h, 9);
      // Every ray through the board, the outermost pixels included, finds sand or water.
      for (let i = 0; i <= 12; i++) {
        for (let j = 0; j <= 12; j++) {
          ray.setFromCamera(new Vector2(-1 + i / 6, -1 + j / 6), world.camera);
          expect(ray.intersectObjects([w.sand, w.lagoon], false).length, `${d.label} ${mode} ${i},${j}`).toBeGreaterThan(0);
        }
      }
    }
    world.dispose();
  });
});

describe('the ball on the beach', () => {
  it('clips the ball, its ink and its trail at both goal lines, and draws it in the 3D layer under the HUD', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const [top, bottom] = world.goalClip;
    for (const mesh of [w.balls[0].lit, w.balls[0].ink, w.balls[0].trail]) expect((mesh.material as Material).clippingPlanes).toBe(world.goalClip);
    // The shadow on the sand is not clipped.
    expect((w.balls[0].shadow.material as MeshBasicMaterial).clippingPlanes ?? []).toHaveLength(0);
    for (const [z, kept] of [[-14, false], [-0.01, false], [0, true], [300, true], [600, true], [600.01, false], [614, false]] as const) {
      const p = new Vector3(180, 10, z);
      expect(top.distanceToPoint(p) >= 0 && bottom.distanceToPoint(p) >= 0, `z = ${z}`).toBe(kept);
    }
    // A ball leaving through the top goal is still drawn, and the clip cuts it at z = 0.
    const s = createBeachPlay('w1-1', 7, false, 'solo', 'gentle', 0);
    s.balls = [ballAt(200, -8, 0, -300, 0, 240, 0, null)];
    world.update(sceneFor(s, 390, 844));
    expect(w.balls[0].group.visible).toBe(true);
    // Drawing switches on local clipping, which these material planes need.
    const renderer = { localClippingEnabled: false, render: vi.fn() };
    world.render(renderer as never);
    expect(renderer.localClippingEnabled).toBe(true);
    world.dispose();
  });

  it('hands BB1.09 only the logical centre, so its own height cues (and their Reduce Motion flattening) apply as they are', () => {
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const s = createBeachPlay('w1-1', 7, false, 'solo', 'gentle', 0);
    s.balls = [ballAt(120, 300, 0, 200, 0, 240, 0, null)];
    for (const reducedMotion of [false, true]) {
      const frame = sceneFor(s, 390, 844, boardInsets(48), reducedMotion);
      expect(frame.balls).toEqual([{ x: 120, y: 300 }]);
      world.update(frame);
      const cue = ballCues(bounceAltitude(300), reducedMotion);
      expect(w.balls[0].group.position.x).toBeCloseTo(120 + cue.offsetX, 9);
      expect(w.balls[0].group.position.z).toBeCloseTo(300 + cue.offsetY, 9);
      expect(w.balls[0].group.scale.x).toBeCloseTo(cue.scale, 9);
      expect(w.balls[0].shadow.position.x).toBe(120);
    }
    world.dispose();
  });
});

describe('memory over ten matches in a row', () => {
  it('frees every geometry, material and texture of every match exactly once, and GPU memory never grows', async () => {
    const counts: { geometries: number; materials: number; textures: number }[] = [];
    const live = new Set<object>();
    let tree: ReactTestRenderer | undefined;
    for (let match = 0; match < 10; match++) {
      const together = match % 2 === 1;
      const props = {
        level: match % 3 === 2 ? 'endless' as const : beachLevel('w1-1'), seed: 100 + match, helper: match % 4 === 0, active: true, outfit: 'starlight' as const,
        mode: together ? 'together' as const : 'solo' as const, strength: 'gentle' as const, names: ['Wren Atoll', together ? 'Juno Reef' : 'Bibi'] as [string, string],
        onResult: () => {}, width: 390, height: 844, overlayTop: together ? 0 : 48,
        atmosphere: { timeOfDay: match % 2 ? 'night' as const : 'day' as const, weather: match % 3 ? 'rain' as const : 'clear' as const },
      };
      await act(async () => { tree = create(<BeachBoard3D {...props}/>); });
      for (let i = 0; i < 30; i++) await act(async () => runtime.gl!.onFrame({ render() {}, localClippingEnabled: false } as never, 0, 0, FRAME));
      const world = runtime.worlds[match] as World;
      // BB1.15: every effect the match can show is drawn before it ends: each pool filled, Bibi resting and
      // then tired under Reduce Motion, the win's cheer and clap, a gust and the moving ring. The resources this
      // leaves on the beach are then counted and freed with the rest.
      const last = runtime.last as BeachSceneFrame;
      const effects = (Object.entries(world.effectPools) as [BeachEffectKind, { capacity: number }][])
        .flatMap(([kind, pool]) => Array.from({ length: pool.capacity }, (_, i) => ({ kind, x: 20 + (i * 37) % 320, y: 40 + (i * 53) % 520, opacity: 0.5 })));
      const seats = (flags: Partial<BeachSceneFrame['seats'][number]>) => last.seats.map(seat => ({ ...seat, ...flags })) as unknown as BeachSceneFrame['seats'];
      world.update({ ...last, effects, ring: { x: 150 }, gust: 0.8, seats: seats({ dim: true, rebound: { t: 0.05, flick: true, dir: 1 } }) });
      world.update({ ...last, effects, ring: { x: 210 }, gust: -0.8, seats: seats({ outline: true, celebrate: { kind: together ? 'clap' : 'cheer', t: 0.4 } }) });
      expect(world.measureFrameStats().drawCalls, `match ${match + 1}`).toBeLessThanOrEqual(120);
      const { geometries, materials, textures } = gpuResourcesOf(world.scene);
      const owned = world.ownedResources();
      for (const g of owned.geometries) geometries.add(g);
      for (const m of owned.materials) materials.add(m);
      const all: (BufferGeometry | Material | Texture)[] = [...geometries, ...materials, ...textures];
      const freed = new Map<object, number>();
      for (const r of all) {
        live.add(r);
        r.addEventListener('dispose', () => { freed.set(r, (freed.get(r) ?? 0) + 1); live.delete(r); });
      }
      counts.push({ geometries: geometries.size, materials: materials.size, textures: textures.size });
      await act(async () => tree!.unmount());
      expect(all.filter(r => freed.get(r) !== 1).length, `match ${match + 1}`).toBe(0);
      expect(live.size, `match ${match + 1}`).toBe(0);
    }
    expect(runtime.worlds).toHaveLength(10);
    // Each match builds the same set of materials as the last match of its kind, and frees them all.
    const solo = counts.filter((_, k) => k % 2 === 0).map(c => c.materials), two = counts.filter((_, k) => k % 2 === 1).map(c => c.materials);
    expect(new Set(solo).size).toBe(1);
    expect(new Set(two).size).toBe(1);
    console.info(`beach board dispose counts over ten matches: ${JSON.stringify(counts)}`);
  });
});
