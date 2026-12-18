import { describe, expect, it, vi } from 'vitest';
import {
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  AmbientLight,
  InstancedMesh,
  Material,
  Matrix4,
  Quaternion,
  Vector3,
  type Mesh,
  type Object3D,
} from 'three';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import type { WorldId } from '../src/arcade/types';
import { BOTTOM_REACH, COS_EL, projectPoint, railFraming, SIDE_REACH, SIN_EL, TOP_REACH, type RailFraming } from '../src/arcade/games/rail-parade/three/camera';
import {
  ARCADE_COLS,
  ARCADE_ROWS,
  colToX,
  LEARN_COLS,
  LEARN_ROWS,
  rowToZ,
  type RailGardenFrame,
  type RailSquare,
} from '../src/arcade/games/rail-parade/three/frame';
import { RailGarden } from '../src/arcade/games/rail-parade/three/GardenWorld';
import { poseParadeIslander } from '../src/arcade/games/rail-parade/three/pose';
import { drawable, labelGeometry, LABEL_MAX_WIDTH } from '../src/arcade/games/rail-parade/three/glyphs';
import { ACTOR_COLOURS, GARDEN_LOOKS, SKY_LIGHT, WEAR } from '../src/arcade/games/rail-parade/three/look';
import {
  chickModel,
  decorLayout,
  decorModel,
  FENCE_GAP,
  fenceModel,
  FOOTPRINT,
  footprintOf,
  hedgeModel,
  mangoModel,
  nestModel,
  rillaModel,
  tileModel,
} from '../src/arcade/games/rail-parade/three/pieces';
import { WEATHER_FLECKS } from '../src/arcade/games/rail-parade/three/weather';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const VIEWPORTS: [number, number][] = [[375, 667], [390, 844], [430, 932], [744, 1133], [820, 1180], [1133, 744], [1180, 820]];
const WORLDS: WorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn'];
const HEAVY_LOOK: IslanderLook = { ...defaultLook, hairStyle: 'afro-puffs', hat: 'woven-sunhat', outfit: 'comet-gown', accessory: 'backpack' };

/** A serpentine line `length` long, head first, over the rows from `bottom` upward, and the square it steps into. */
function serpentine(length: number, cols: number, bottom: number) {
  const cells: RailSquare[] = [];
  for (let r = bottom, dir = 1; cells.length < length + 1; r--, dir = -dir) {
    for (let i = 0; i < cols; i++) cells.push({ col: dir > 0 ? i : cols - 1 - i, row: r });
  }
  const visited = cells.slice(0, length + 1);
  return { body: visited.slice(0, length).reverse(), next: visited[length] };
}

const HEDGES: RailSquare[] = [[2, 4], [3, 4], [4, 4], [7, 4], [8, 4], [9, 4], [2, 6], [3, 6], [8, 6], [9, 6], [5, 5], [6, 5], [1, 7], [10, 7]].map(([col, row]) => ({ col, row }));
const SNAKE = { cells: [6, 5, 4, 3, 2, 1].map(col => ({ col, row: 2 })), next: { col: 7, row: 2 } };

function arcadeFrame(over: Partial<RailGardenFrame> = {}): RailGardenFrame {
  const { body, next } = serpentine(40, ARCADE_COLS, ARCADE_ROWS - 1);
  return {
    cols: ARCADE_COLS, rows: ARCADE_ROWS, body, next, progress: 0.5, tailHold: true, snake: SNAKE, hedges: HEDGES,
    pickup: { col: 5, row: 9, kind: 'mango' }, tiles: [], helper: true, reduceMotion: false, learning: false, arrows: false,
    width: 430, height: 932, ...over,
  };
}

function learnFrame(over: Partial<RailGardenFrame> = {}): RailGardenFrame {
  const { body, next } = serpentine(12, LEARN_COLS, LEARN_ROWS - 1);
  return {
    cols: LEARN_COLS, rows: LEARN_ROWS, body, next, progress: 0.4, tailHold: true, snake: null, hedges: [], pickup: null,
    tiles: [{ col: 3, row: 2, label: '25', kind: 'target' }, { col: 7, row: 3, label: 'M', kind: 'decoy' }],
    helper: true, reduceMotion: false, learning: true, arrows: false, width: 430, height: 932, ...over,
  };
}

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse(o => { if ((o as Mesh).isMesh) out.push(o as Mesh); });
  return out;
}

/** World boxes of everything in the parade this frame. */
function paradeBoxes(g: RailGarden): { label: string; box: Box3 }[] {
  const out: { label: string; box: Box3 }[] = [];
  if (g.islander.root.visible) out.push({ label: 'Islander', box: new Box3().setFromObject(g.islander.root) });
  if (g.rilla.visible) out.push({ label: 'Rilla', box: new Box3().setFromObject(g.rilla) });
  const chicks = (g as unknown as { chicks: { mesh: InstancedMesh } }).chicks.mesh;
  chicks.geometry.computeBoundingBox();
  const m = new Matrix4();
  for (let i = 0; i < chicks.count; i++) {
    chicks.getMatrixAt(i, m);
    out.push({ label: `chick ${i}`, box: chicks.geometry.boundingBox!.clone().applyMatrix4(m) });
  }
  return out;
}

function screenBox(f: RailFraming, b: Box3) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const p = projectPoint(f, x, y, z);
    left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
  }
  return { left, right, top, bottom };
}

// Colour distance on lit colours (CIE76 in Lab), for the sky checks.
function lab(hex: string, tint: [number, number, number]) {
  const c = new Color(hex);
  const lin = [c.r * tint[0], c.g * tint[1], c.b * tint[2]];
  const [r, g, b] = lin;
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const deltaE = (a: string, b: string, tint: [number, number, number]) => {
  const [l1, a1, b1] = lab(a, tint), [l2, a2, b2] = lab(b, tint);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
};
/** The colour of the light falling on an upward face under a sky, scaled so its brightest channel is 1. */
function skyTint(sky: Atmosphere['timeOfDay']): [number, number, number] {
  const s = SKY_LIGHT[sky];
  const sum = [0, 0, 0];
  for (const [hex, k] of [[s.ambient, s.ambientIntensity], [s.hemiSky, s.hemiIntensity], [s.sun, s.sunIntensity * 0.6]] as const) {
    const c = new Color(hex);
    sum[0] += c.r * k; sum[1] += c.g * k; sum[2] += c.b * k;
  }
  const max = Math.max(...sum);
  return [sum[0] / max, sum[1] / max, sum[2] / max];
}

describe('Rail Parade garden scene', () => {
  it('draws a full 40-slot parade within 120 draw calls and 120,000 triangles in every world, sky, weather and size', () => {
    let worst = { drawCalls: 0, triangles: 0 };
    for (const world of WORLDS) {
      for (const weather of weatherKinds) {
        const g = new RailGarden({ world, look: HEAVY_LOOK, outfit: 'starlight', atmosphere: { timeOfDay: 'night', weather } });
        for (const [width, height] of VIEWPORTS) {
          for (const arrows of [false, true]) {
            const frames = world === 'learn'
              ? [learnFrame({ width, height, arrows })]
              : [arcadeFrame({ width, height, arrows }), arcadeFrame({ width, height, arrows, pickup: { col: 5, row: 9, kind: 'nest' } })];
            for (const frame of frames) {
              g.update(frame, 1 / 60);
              const stats = g.measureFrameStats();
              expect(stats.drawCalls, `${world} ${weather} ${width}x${height}`).toBeLessThanOrEqual(120);
              expect(stats.triangles, `${world} ${weather} ${width}x${height}`).toBeLessThanOrEqual(120_000);
              worst = { drawCalls: Math.max(worst.drawCalls, stats.drawCalls), triangles: Math.max(worst.triangles, stats.triangles) };
            }
          }
        }
        g.dispose();
      }
    }
    // The arcade frame really is a full line: the Islander, Rilla and 38 chicks.
    const g = new RailGarden({ world: 'w6', look: defaultLook, outfit: 'island' });
    g.update(arcadeFrame(), 1 / 60);
    expect((g as unknown as { chicks: { mesh: InstancedMesh } }).chicks.mesh.count).toBe(38);
    g.dispose();
    expect(worst.drawCalls).toBeGreaterThan(30);
  });

  it('frees every geometry, instanced buffer and material it made, across outfit, sky and size changes', () => {
    const disposedGeos = new Set<BufferGeometry>(), disposedMats = new Set<Material>(), disposedInst = new Set<InstancedMesh>();
    const g1 = vi.spyOn(BufferGeometry.prototype, 'dispose').mockImplementation(function (this: BufferGeometry) { disposedGeos.add(this); });
    const g2 = vi.spyOn(Material.prototype, 'dispose').mockImplementation(function (this: Material) { disposedMats.add(this); });
    const g3 = vi.spyOn(InstancedMesh.prototype, 'dispose').mockImplementation(function (this: InstancedMesh) { disposedInst.add(this); return this; });
    try {
      for (let round = 0; round < 10; round++) {
        const seenGeos = new Set<BufferGeometry>(), seenMats = new Set<Material>(), seenInst = new Set<InstancedMesh>();
        const g = new RailGarden({ world: WORLDS[round % WORLDS.length], look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'day', weather: 'rain' } });
        const collect = () => {
          for (const m of meshes(g.scene)) {
            seenGeos.add(m.geometry);
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) seenMats.add(mat);
            if ((m as unknown as InstancedMesh).isInstancedMesh) seenInst.add(m as unknown as InstancedMesh);
          }
        };
        const frames = [arcadeFrame(), learnFrame({ tiles: [{ col: 1, row: 1, label: String(round), kind: 'target' }] }), arcadeFrame({ width: 1133, height: 744 })];
        for (const [i, frame] of frames.entries()) {
          g.update(frame, 0.1);
          collect();
          g.setOutfit(outfitIds[(round + i) % outfitIds.length]);
          g.setAtmosphere({ timeOfDay: timesOfDay[i % 3], weather: weatherKinds[(round + i) % weatherKinds.length] });
          g.update(frame, 0.1);
          collect();
        }
        g.dispose();
        expect([...seenGeos].filter(x => !disposedGeos.has(x)), `round ${round} geometries`).toEqual([]);
        expect([...seenMats].filter(x => !disposedMats.has(x)), `round ${round} materials`).toEqual([]);
        expect([...seenInst].filter(x => !disposedInst.has(x)), `round ${round} instanced buffers`).toEqual([]);
        expect(disposedMats.has(g.materials.lit) && disposedMats.has(g.materials.ink) && disposedMats.has(g.materials.shadow)).toBe(true);
      }
    } finally {
      g1.mockRestore(); g2.mockRestore(); g3.mockRestore();
    }
  });

  it('hands three only hex colours from its colour tables', () => {
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') strings.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (k !== 'id') walk(x); });
    };
    walk([GARDEN_LOOKS, ACTOR_COLOURS, WEAR, SKY_LIGHT]);
    expect(strings.length).toBeGreaterThan(100);
    for (const c of strings) expect(c).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('keeps the bent horizon off', () => {
    const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
    expect(g.materials.bend.value).toBe(0);
    for (const mat of [g.materials.lit, g.materials.ink, g.materials.glow, g.materials.shadow, g.materials.gold]) {
      expect(mat.onBeforeCompile).toBe(Material.prototype.onBeforeCompile);
    }
    g.dispose();
  });

  it('puts the child’s own Islander at the front in every wardrobe choice, with the face on, sized to the squares', () => {
    const looks: IslanderLook[] = [
      ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle })),
      ...hats.map(hat => ({ ...defaultLook, hat })),
      ...outfits.map(outfit => ({ ...defaultLook, outfit })),
      ...accessories.map(accessory => ({ ...defaultLook, accessory })),
    ];
    const body = [{ col: 4, row: 8 }, { col: 3, row: 8 }, { col: 2, row: 8 }];
    for (const look of looks) {
      const g = new RailGarden({ world: 'w1', look, outfit: 'island' });
      g.update(arcadeFrame({ body, next: null, progress: 0, tailHold: false }), 0);
      const root = g.islander.root;
      expect(root.position.x).toBeCloseTo(colToX(ARCADE_COLS, 4), 6);
      expect(root.position.z).toBeCloseTo(rowToZ(ARCADE_ROWS, 8), 6);
      // The storybook face is built (the last part on the head).
      const face = g.islander.head.children[g.islander.head.children.length - 1] as Mesh;
      expect(face.material).toBe(g.materials.lit);
      expect(face.geometry.getAttribute('position').count).toBeGreaterThan(300);
      // Facing along the line, the Islander is about a square wide: only the fullest skirts flare a little past.
      const box = new Box3().setFromObject(root);
      expect(box.max.x - box.min.x, `${look.hairStyle}/${look.hat}/${look.outfit}/${look.accessory}`).toBeLessThanOrEqual(1.1);
      g.dispose();
    }
    const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
    g.update(arcadeFrame({ body, next: null, progress: 0, tailHold: false }), 0);
    g.islander.root.rotation.y = 0;
    g.islander.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(g.islander.root);
    expect(box.max.x - box.min.x).toBeCloseTo(FOOTPRINT.islander, 1);
    g.dispose();
  });

  it('walks Rilla right behind in all four outfits, and the chicks taper behind her', () => {
    const geos = outfitIds.map(o => rillaModel(o));
    for (const geo of geos) expect(footprintOf(geo)).toBeCloseTo(FOOTPRINT.rilla, 3);
    // Each outfit really changes what she wears.
    const counts = geos.map(geo => geo.getAttribute('position').count);
    expect(new Set(counts).size).toBe(outfitIds.length);
    for (const geo of geos) geo.dispose();

    const frame = arcadeFrame({ next: null, progress: 0, tailHold: false });
    for (const outfit of outfitIds) {
      const g = new RailGarden({ world: 'w2', look: defaultLook, outfit });
      g.update(frame, 0);
      expect(g.rilla.visible).toBe(true);
      expect(g.rilla.position.x).toBeCloseTo(colToX(ARCADE_COLS, frame.body[1].col), 6);
      expect(g.rilla.position.z).toBeCloseTo(rowToZ(ARCADE_ROWS, frame.body[1].row), 6);
      g.dispose();
    }

    const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
    g.update(frame, 0);
    const chicks = (g as unknown as { chicks: { mesh: InstancedMesh } }).chicks.mesh;
    const m = new Matrix4(), p = new Vector3(), q = new Vector3();
    let previous = Infinity;
    for (let i = 0; i < chicks.count; i++) {
      chicks.getMatrixAt(i, m);
      m.decompose(p, new Quaternion(), q);
      const size = q.x * FOOTPRINT.chick;
      expect(size).toBeLessThanOrEqual(previous + 1e-6);
      expect(size).toBeGreaterThanOrEqual(FOOTPRINT.chickTail - 1e-6);
      previous = size;
    }
    expect(previous).toBeLessThan(FOOTPRINT.chick);
    g.dispose();
  });

  it('grows the new chick in on the tail square while everyone else steps on', () => {
    const { body, next } = serpentine(6, ARCADE_COLS, 12);
    const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
    const chicks = (g as unknown as { chicks: { mesh: InstancedMesh } }).chicks.mesh;
    const m = new Matrix4(), p = new Vector3(), s = new Vector3();
    const newcomer = (progress: number) => {
      g.update(arcadeFrame({ body, next, progress, tailHold: true }), 0);
      expect(chicks.count).toBe(body.length - 2 + 1);
      chicks.getMatrixAt(chicks.count - 1, m);
      m.decompose(p, new Quaternion(), s);
      return { x: p.x, z: p.z, scale: s.x };
    };
    const tail = body[body.length - 1];
    const early = newcomer(0.1), late = newcomer(1);
    expect(early.scale).toBeLessThan(0.2);
    expect(late.scale).toBeCloseTo(Math.max(FOOTPRINT.chickTail, FOOTPRINT.chick - 0.0063 * (body.length - 2)) / FOOTPRINT.chick, 6);
    for (const at of [early, late]) {
      expect(at.x).toBeCloseTo(colToX(ARCADE_COLS, tail.col), 6);
      expect(at.z).toBeCloseTo(rowToZ(ARCADE_ROWS, tail.row), 6);
    }
    // Without a chick joining, the line is just the squares it holds.
    g.update(arcadeFrame({ body, next, progress: 0.5, tailHold: false }), 0);
    expect(chicks.count).toBe(body.length - 2);
    // At the very start of the joining step the new chick has no size yet, so nothing is drawn for it:
    // no zero-scale chick, ink or shadow.
    const pools = g as unknown as { chickInk: { mesh: InstancedMesh }; shadows: { mesh: InstancedMesh } };
    g.update(arcadeFrame({ body, next, progress: 0.5, tailHold: false }), 0);
    const shadowsWithout = pools.shadows.mesh.count;
    g.update(arcadeFrame({ body, next, progress: 0, tailHold: true }), 0);
    expect(chicks.count).toBe(body.length - 2);
    expect(pools.chickInk.mesh.count).toBe(body.length - 2);
    expect(pools.shadows.mesh.count).toBe(shadowsWithout);
    for (const mesh of [chicks, pools.chickInk.mesh, pools.shadows.mesh]) {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.decompose(p, new Quaternion(), s);
        expect(Math.min(s.x, s.y, s.z), `instance ${i}`).toBeGreaterThan(1e-4);
      }
    }
    g.dispose();
  });

  it('frames the garden afresh when the screen, the arrows or the learning switch change', () => {
    const g = new RailGarden({ world: 'learn', look: defaultLook, outfit: 'island' });
    const frame = learnFrame({ width: 430, height: 932 });
    for (const over of [{}, { learning: false }, { learning: true }, { arrows: true }, { width: 390, height: 844 }] as Partial<RailGardenFrame>[]) {
      const next = { ...frame, ...over };
      g.update(next, 0);
      expect(g.framing, JSON.stringify(over)).toEqual(railFraming({ width: next.width, height: next.height, cols: next.cols, rows: next.rows, arrows: next.arrows, learning: next.learning }));
    }
    g.dispose();
  });

  it('never lets a character clip the fence or leave its room on screen at any of the four garden edges', () => {
    type Pose = { label: string; body: RailSquare[]; next: RailSquare | null; progress: number };
    const inside = (cols: number, rows: number, q: RailSquare) => q.col >= 0 && q.col < cols && q.row >= 0 && q.row < rows;
    const STEPS: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    /** A short line behind `head`, never through `ahead`: Rilla and a few chicks on squares the Islander left. */
    const lineFrom = (cols: number, rows: number, head: RailSquare, ahead: RailSquare | null, length = 5): RailSquare[] => {
      const body = [head];
      const taken = (q: RailSquare) => body.some(b => b.col === q.col && b.row === q.row) || (!!ahead && ahead.col === q.col && ahead.row === q.row);
      while (body.length < length) {
        const at = body[body.length - 1];
        const options = STEPS.map(([dc, dr]) => ({ col: at.col + dc, row: at.row + dr })).filter(q => inside(cols, rows, q) && !taken(q));
        if (!options.length) break;
        body.push(options[0]);
      }
      return body;
    };
    /** Every edge square: the middles of each side and all four corners. */
    const edgeSquares = (cols: number, rows: number): RailSquare[] => [
      { col: 0, row: 0 }, { col: cols - 1, row: 0 }, { col: 0, row: rows - 1 }, { col: cols - 1, row: rows - 1 },
      { col: cols >> 1, row: 0 }, { col: cols >> 1, row: rows - 1 }, { col: 0, row: rows >> 1 }, { col: cols - 1, row: rows >> 1 },
    ];
    const poses = (cols: number, rows: number): Pose[] => {
      const out: Pose[] = [];
      for (const edge of edgeSquares(cols, rows)) {
        for (const [dc, dr] of STEPS) {
          const from = { col: edge.col - dc, row: edge.row - dr };
          // Arriving on the edge square from each neighbour, the step finished: facing the fence.
          if (inside(cols, rows, from)) out.push({ label: `onto ${edge.col},${edge.row} from ${from.col},${from.row}`, body: lineFrom(cols, rows, from, edge), next: edge, progress: 1 });
          // Leaving it toward each neighbour, the step just begun: back to the fence (or facing the child on the far row).
          const to = { col: edge.col + dc, row: edge.row + dr };
          if (inside(cols, rows, to)) out.push({ label: `off ${edge.col},${edge.row} to ${to.col},${to.row}`, body: lineFrom(cols, rows, edge, to), next: to, progress: 0 });
        }
        out.push({ label: `waiting on ${edge.col},${edge.row}`, body: lineFrom(cols, rows, edge, null), next: null, progress: 0 });
      }
      return out;
    };
    const LOOKS: IslanderLook[] = [
      defaultLook,
      HEAVY_LOOK,
      { ...defaultLook, hairStyle: 'top-knot', hat: 'none', outfit: 'tutu-set', build: 'girl' },
      { ...defaultLook, hairStyle: 'afro-puffs', hat: 'bookworm-beanie', outfit: 'comet-gown', accessory: 'backpack' },
      { ...defaultLook, hairStyle: 'long-wavy', hat: 'captain-cap', outfit: 'captain-coat', accessory: 'coder-headset', build: 'boy' },
    ];
    let walked = 0;
    for (const [li, look] of LOOKS.entries()) {
      for (const [cols, rows, learning] of [[ARCADE_COLS, ARCADE_ROWS, false], [LEARN_COLS, LEARN_ROWS, true]] as const) {
        const g = new RailGarden({ world: learning ? 'learn' : 'w1', look, outfit: outfitIds[li % outfitIds.length] });
        const checkBoxes = (poseLabel: string, boxes: { label: string; box: Box3 }[]) => {
          const fenceX = cols / 2 + FENCE_GAP - 0.075, fenceZ = rows / 2 + FENCE_GAP - 0.075;
          for (const { label: who, box } of boxes) {
            const where = `${poseLabel} ${who} ${look.hairStyle}/${look.hat}/${look.outfit} ${cols}x${rows}`;
            expect(box.min.x, where).toBeGreaterThan(-fenceX);
            expect(box.max.x, where).toBeLessThan(fenceX);
            expect(box.min.z, where).toBeGreaterThan(-fenceZ);
            expect(box.max.z, where).toBeLessThan(fenceZ);
          }
          // The framing never depends on the pose, so each screen is checked against the same world boxes.
          for (const [width, height] of VIEWPORTS) {
            for (const arrows of [false, true]) {
              const f = railFraming({ width, height, cols, rows, arrows, learning });
              for (const { label: who, box } of boxes) {
                const where = `${poseLabel} ${who} ${look.hairStyle}/${look.hat}/${look.outfit} ${cols}x${rows} on ${width}x${height}${arrows ? ' with arrows' : ''}`;
                const sb = screenBox(f, box);
                // Inside the room the view keeps round the garden, so inside the screen and under the top bar.
                expect(sb.left, where).toBeGreaterThanOrEqual(f.board.x - SIDE_REACH * f.cell - 1e-6);
                expect(sb.right, where).toBeLessThanOrEqual(f.board.x + f.board.w + SIDE_REACH * f.cell + 1e-6);
                expect(sb.top, `${where} reach above the far row`).toBeGreaterThanOrEqual(f.board.y - TOP_REACH * f.cell - 1e-6);
                expect(sb.bottom, where).toBeLessThanOrEqual(f.board.y + f.board.h + BOTTOM_REACH * f.cell + 1e-6);
                expect(sb.left, where).toBeGreaterThanOrEqual(0);
                expect(sb.right, where).toBeLessThanOrEqual(width);
                expect(sb.top, `${where} under the top bar`).toBeGreaterThanOrEqual(f.header);
                expect(sb.bottom, where).toBeLessThanOrEqual(height);
                if (f.pad && width > height) expect(sb.right, `${where} beside the pad`).toBeLessThanOrEqual(f.pad.x + 1e-6);
                if (f.pad && width <= height) expect(sb.bottom, `${where} above the pad`).toBeLessThanOrEqual(f.pad.y + 1e-6);
              }
            }
          }
        };
        // Every look meets every Rilla outfit somewhere in the run.
        for (const [pi, pose] of poses(cols, rows).entries()) {
          g.setOutfit(outfitIds[(li + pi) % outfitIds.length]);
          g.restart();
          const frame: RailGardenFrame = {
            ...arcadeFrame(), cols, rows, body: pose.body, next: pose.next, progress: pose.progress, tailHold: false,
            snake: null, hedges: [], pickup: null, learning, reduceMotion: false,
          };
          if (pose.next) {
            // Half a square earlier on the same step, so the stride is at its widest on the edge square.
            g.update({ ...frame, progress: 0.5 }, 0);
            g.update(frame, 0);
            const rig = g.islander;
            expect(Math.abs(rig.thighL.rotation.x), `${pose.label} mid-stride`).toBeCloseTo(0.55, 3);
            walked++;
          } else {
            g.update(frame, 0);
            for (let i = 0; i < 6; i++) g.update(frame, 0.25);
            expect(Math.cos(g.islander.root.rotation.y - Math.PI), `${pose.label} turned to the child`).toBeCloseTo(1, 3);
          }
          checkBoxes(pose.label, paradeBoxes(g));
        }
        // The worst stride on every edge square, whatever way the Islander faces: the trailing foot reaches
        // furthest, so this bounds every real step past an edge, turns included.
        for (const edge of edgeSquares(cols, rows)) {
          for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            poseParadeIslander(g.islander, { x: colToX(cols, edge.col), z: rowToZ(rows, edge.row), yaw, moving: true, travelled: 0.5, reduceMotion: false });
            g.islander.root.updateMatrixWorld(true);
            checkBoxes(`stride on ${edge.col},${edge.row} facing ${yaw.toFixed(2)}`, [{ label: 'Islander', box: new Box3().setFromObject(g.islander.root, true) }]);
          }
        }
        g.dispose();

      }
    }
    expect(walked).toBeGreaterThan(100);
  });

  it('keeps the fence, ink line included, inside the room the view frames round the garden', () => {
    for (const [cols, rows, learning] of [[ARCADE_COLS, ARCADE_ROWS, false], [LEARN_COLS, LEARN_ROWS, true]] as const) {
      const fence = fenceModel(GARDEN_LOOKS.w1, cols, rows);
      fence.computeBoundingBox();
      const box = fence.boundingBox!.clone().expandByScalar(0.014);
      for (const [width, height] of VIEWPORTS) {
        for (const arrows of [false, true]) {
          const f = railFraming({ width, height, cols, rows, arrows, learning });
          const sb = screenBox(f, box);
          const where = `${cols}x${rows} on ${width}x${height}${arrows ? ' with arrows' : ''}`;
          expect(sb.left, where).toBeGreaterThanOrEqual(f.board.x - SIDE_REACH * f.cell - 1e-6);
          expect(sb.right, where).toBeLessThanOrEqual(f.board.x + f.board.w + SIDE_REACH * f.cell + 1e-6);
          expect(sb.top, where).toBeGreaterThanOrEqual(f.board.y - TOP_REACH * f.cell - 1e-6);
          expect(sb.bottom, where).toBeLessThanOrEqual(f.board.y + f.board.h + BOTTOM_REACH * f.cell + 1e-6);
        }
      }
      fence.dispose();
    }
  });

  it('sizes the pickups and pieces to the squares (spec: Character and pickup scale)', () => {
    const near = (geo: BufferGeometry, want: number) => { expect(footprintOf(geo)).toBeCloseTo(want, 3); geo.dispose(); };
    near(chickModel(), FOOTPRINT.chick);
    near(mangoModel(), FOOTPRINT.mango);
    near(nestModel(), FOOTPRINT.nest);
    near(tileModel(), FOOTPRINT.tile);
    for (const world of WORLDS) {
      const hedge = hedgeModel(GARDEN_LOOKS[world]);
      hedge.computeBoundingBox();
      // A hedge fills its own square and never reaches into the next.
      expect(hedge.boundingBox!.max.x).toBeLessThanOrEqual(0.5);
      expect(hedge.boundingBox!.min.x).toBeGreaterThanOrEqual(-0.5);
      expect(hedge.boundingBox!.max.z).toBeLessThanOrEqual(0.5);
      expect(hedge.boundingBox!.min.z).toBeGreaterThanOrEqual(-0.5);
      hedge.dispose();
    }
  });

  it('puts every drawn centre of the parade, the snake and the pickups on its square when the garden is still', () => {
    const { body } = serpentine(20, ARCADE_COLS, 13);
    const g = new RailGarden({ world: 'w3', look: defaultLook, outfit: 'island' });
    const frame = arcadeFrame({ body, next: null, progress: 0, tailHold: false, reduceMotion: true, snake: { cells: SNAKE.cells, next: null } });
    g.update(frame, 0);
    expect(g.islander.root.position.x).toBeCloseTo(colToX(ARCADE_COLS, body[0].col), 6);
    const snakeHead = (g as unknown as { snakeHead: Object3D }).snakeHead;
    expect(snakeHead.position.x).toBeCloseTo(colToX(ARCADE_COLS, SNAKE.cells[0].col), 6);
    expect(snakeHead.position.z).toBeCloseTo(rowToZ(ARCADE_ROWS, 2), 6);
    const mango = (g as unknown as { mango: Object3D }).mango;
    expect(mango.position.x).toBeCloseTo(colToX(ARCADE_COLS, 5), 6);
    expect(mango.position.z).toBeCloseTo(rowToZ(ARCADE_ROWS, 9), 6);
    // The snake's shaded lane runs along its row.
    const lane = (g as unknown as { lane: Object3D }).lane;
    expect(lane.visible).toBe(true);
    expect(lane.position.z).toBeCloseTo(rowToZ(ARCADE_ROWS, 2), 6);
    g.update({ ...frame, snake: null }, 0);
    expect(lane.visible).toBe(false);
    expect(snakeHead.visible).toBe(false);
    g.dispose();
  });

  it('lights the garden for every Home sky and keeps the parade, snake, mangoes and tiles easy to see', () => {
    for (const timeOfDay of timesOfDay) {
      const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay, weather: 'clear' } });
      const sky = SKY_LIGHT[timeOfDay];
      const lights = g.scene.children;
      const hemi = lights.find(o => (o as HemisphereLight).isHemisphereLight) as HemisphereLight;
      const sun = lights.find(o => (o as DirectionalLight).isDirectionalLight) as DirectionalLight;
      const amb = lights.find(o => (o as AmbientLight).isAmbientLight) as AmbientLight;
      expect(hemi.color.getHexString()).toBe(sky.hemiSky.slice(1).toLowerCase());
      expect(sun.color.getHexString()).toBe(sky.sun.slice(1).toLowerCase());
      expect(amb.intensity).toBe(sky.ambientIntensity);
      expect((g.scene.background as Color).getHexString()).toBe(sky.background.slice(1).toLowerCase());
      g.dispose();

      // Night is moonlit, not dark.
      const total = sky.hemiIntensity + sky.ambientIntensity + sky.sunIntensity * 0.6;
      const day = SKY_LIGHT.day, dayTotal = day.hemiIntensity + day.ambientIntensity + day.sunIntensity * 0.6;
      expect(total / dayTotal).toBeGreaterThan(0.6);

      const tint = skyTint(timeOfDay);
      const C = ACTOR_COLOURS;
      for (const world of WORLDS) {
        const look = GARDEN_LOOKS[world];
        for (const lawn of [look.lawnLight, look.lawnDark]) {
          for (const [what, colour] of [['chick', C.chick], ['Rilla', C.railBack], ['mango', C.mango], ['nest', C.nestTwig], ['tile', C.tile], ['hedge', look.hedge]] as const) {
            expect(deltaE(colour, lawn, tint), `${what} on ${world} lawn under ${timeOfDay}`).toBeGreaterThanOrEqual(20);
          }
          expect(deltaE(C.lane, lawn, tint), `snake lane on ${world} under ${timeOfDay}`).toBeGreaterThanOrEqual(20);
        }
      }
      expect(deltaE(C.snake, C.lane, tint), `snake on its lane under ${timeOfDay}`).toBeGreaterThanOrEqual(20);
      expect(deltaE(C.snakeBand, C.lane, tint), `snake bands on its lane under ${timeOfDay}`).toBeGreaterThanOrEqual(15);
      expect(deltaE(C.tileInk, C.tile, tint), `tile labels under ${timeOfDay}`).toBeGreaterThanOrEqual(60);
    }
  });

  it('shows each Home weather as a few small flecks above or beside the garden, held still with Reduce Motion', () => {
    for (const weather of weatherKinds) {
      const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'day', weather } });
      const frame = arcadeFrame({ reduceMotion: false });
      g.update(frame, 0);
      const before = g.measureFrameStats();
      const field = (g as unknown as { weather: { mesh: InstancedMesh | null } }).weather;
      if (weather === 'clear') { expect(field.mesh).toBeNull(); g.dispose(); continue; }
      const mesh = field.mesh!;
      expect(mesh.count).toBe(WEATHER_FLECKS);
      expect(WEATHER_FLECKS).toBeLessThanOrEqual(24);
      const m = new Matrix4(), p = new Vector3();
      for (let t = 0; t < 6; t += 0.37) {
        g.update(frame, 0.37);
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          p.setFromMatrixPosition(m);
          // Up in the air over the garden, or low but out past the fence.
          const outside = Math.abs(p.x) > ARCADE_COLS / 2 + FENCE_GAP + 0.3 || Math.abs(p.z) > ARCADE_ROWS / 2 + FENCE_GAP + 0.3;
          expect(p.y > 0.4 || outside, `${weather} fleck ${i}`).toBe(true);
        }
      }
      // One draw call at most, and few triangles.
      const empty = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
      empty.update(frame, 0);
      const plain = empty.measureFrameStats();
      expect(before.drawCalls - plain.drawCalls).toBeLessThanOrEqual(1);
      expect(before.triangles - plain.triangles).toBeLessThanOrEqual(2_500);
      empty.dispose();
      // Reduce Motion holds them still.
      const still = arcadeFrame({ reduceMotion: true });
      g.update(still, 0.5);
      const a = mesh.instanceMatrix.array.slice();
      g.update(still, 0.5);
      expect([...mesh.instanceMatrix.array]).toEqual([...a]);
      g.dispose();
    }
  });

  it('shows some of every Home weather on portrait phones and iPads both ways, fireflies never over a square', () => {
    const SCREENS: [number, number][] = [[430, 932], [375, 667], [390, 844], [744, 1133], [820, 1180], [1133, 744], [1180, 820]];
    const m = new Matrix4(), p = new Vector3();
    for (const weather of weatherKinds) {
      if (weather === 'clear') continue;
      for (const learning of [false, true]) {
        const g = new RailGarden({ world: learning ? 'learn' : 'w1', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'night', weather } });
        const mesh = (g as unknown as { weather: { mesh: InstancedMesh } }).weather.mesh;
        for (const [width, height] of SCREENS) {
          for (const arrows of [false, true]) {
            const frame = learning ? learnFrame({ width, height, arrows }) : arcadeFrame({ width, height, arrows });
            for (const [t, reduceMotion] of [[0, true], [0.4, false], [2.3, false], [5.1, false]] as const) {
              g.update({ ...frame, reduceMotion }, t);
              const f = g.framing!;
              const where = `${weather} ${learning ? 'learning' : 'arcade'} on ${width}x${height}${arrows ? ' with arrows' : ''} at ${t}`;
              let seen = 0;
              for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, m);
                p.setFromMatrixPosition(m);
                const at = projectPoint(f, p.x, p.y, p.z);
                const onScreen = at.x >= 0 && at.x <= width && at.y >= f.header && at.y <= (f.pad && width <= height ? f.pad.y : height) && (!f.pad || width <= height || at.x <= f.pad.x);
                if (onScreen) seen++;
                if (weather === 'fireflies') {
                  // A firefly's glow (radius 0.08) never sits over the playable squares on screen.
                  const r = 0.08 * f.cell;
                  const over = at.x + r > f.board.x && at.x - r < f.board.x + f.board.w && at.y + r > f.board.y && at.y - r < f.board.y + f.board.h;
                  expect(over, `${where} firefly ${i} at ${at.x.toFixed(0)},${at.y.toFixed(0)}`).toBe(false);
                }
              }
              expect(seen, `${where}: flecks on screen`).toBeGreaterThan(0);
              // Without the arrow pad hiding the near band, a good few fireflies glow on every screen.
              if (weather === 'fireflies' && !arrows) expect(seen, `${where}: fireflies on screen`).toBeGreaterThanOrEqual(4);
            }
          }
        }
        g.dispose();
      }
    }
  });

  it('grows the scenery beyond the fence without covering a playable square on any screen', () => {
    for (const world of WORLDS) {
      for (const [cols, rows] of [[ARCADE_COLS, ARCADE_ROWS], [LEARN_COLS, LEARN_ROWS]] as const) {
        const layout = decorLayout(GARDEN_LOOKS[world], cols, rows);
        expect(layout.length).toBeGreaterThan(40);
        for (const [width, height] of VIEWPORTS) {
          for (const arrows of [false, true]) {
            const f = railFraming({ width, height, cols, rows, arrows, learning: cols === LEARN_COLS });
            for (const p of layout) {
              const sb = screenBox(f, new Box3(new Vector3(p.x - p.radius, 0, p.z - p.radius), new Vector3(p.x + p.radius, p.height, p.z + p.radius)));
              const overlaps = sb.right > f.board.x && sb.left < f.board.x + f.board.w && sb.bottom > f.board.y && sb.top < f.board.y + f.board.h;
              expect(overlaps, `${world} ${p.kind} at ${p.x.toFixed(1)},${p.z.toFixed(1)} on ${width}x${height}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('keeps every vertex of the real scenery, fern fronds included, off the playable squares on screen', () => {
    // The board on screen is the projection of the ground rectangle, so a point at height y covers a
    // square exactly when its ground point slid back by y·cot 65° lies inside the garden: on every screen.
    const back = COS_EL / SIN_EL, v = new Vector3();
    for (const world of WORLDS) {
      for (const [cols, rows] of [[ARCADE_COLS, ARCADE_ROWS], [LEARN_COLS, LEARN_ROWS]] as const) {
        const decor = decorModel(GARDEN_LOOKS[world], cols, rows);
        const pos = decor.getAttribute('position');
        let covering = 0;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          if (Math.abs(v.x) < cols / 2 && Math.abs(v.z - v.y * back) < rows / 2) covering++;
        }
        expect(covering, `${world} ${cols}x${rows}`).toBe(0);
        decor.dispose();
      }
    }
  });

  it('writes every learning label clearly on its tile', () => {
    const labels = [...Array.from({ length: 101 }, (_, i) => String(i)), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...'abcxyz'];
    for (const label of labels) {
      expect(drawable(label), label).toBe(true);
      const geo = labelGeometry(label, ACTOR_COLOURS.tileInk, 0);
      geo.computeBoundingBox();
      const b = geo.boundingBox!;
      expect(b.max.x - b.min.x, label).toBeLessThanOrEqual(LABEL_MAX_WIDTH + 1e-6);
      expect(b.max.z - b.min.z, label).toBeLessThanOrEqual(0.6);
      expect(b.max.z - b.min.z, label).toBeGreaterThanOrEqual(0.3);
      geo.dispose();
    }
    // The helper's glow sits under the right tile only.
    const g = new RailGarden({ world: 'learn', look: defaultLook, outfit: 'island' });
    g.update(learnFrame(), 0);
    const glow = (g as unknown as { helperGlow: Object3D }).helperGlow;
    expect(glow.visible).toBe(true);
    expect(glow.position.x).toBeCloseTo(colToX(LEARN_COLS, 3), 6);
    g.update(learnFrame({ helper: false }), 0);
    expect(glow.visible).toBe(false);
    g.dispose();
  });
});
