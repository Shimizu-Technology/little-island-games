/**
 * p1.12 (issue #221): every world of Rail Parade's 3D garden shows its own idea, keeps its name and
 * colours, stays easy to read under every Home sky and weather, and stays within the drawing limits; and
 * Endless moves on to the next world's scenery every 15 chicks without changing a rule (spec: "What makes
 * each world different", "Home sky and weather", Performance). Scene seam: the garden is built, updated
 * and disposed without a screen, from the real levels' own hedges and snakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { AmbientLight, BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { railWorlds } from '../src/arcade/registry';
import type { WorldId } from '../src/arcade/types';
import { RailGarden } from '../src/arcade/games/rail-parade/three/GardenWorld';
import { ARCADE_COLS, ARCADE_ROWS, PARADE_SLOTS, type RailGardenFrame, type RailSquare } from '../src/arcade/games/rail-parade/three/frame';
import { ACTOR_COLOURS, FOLIAGE_TRIM, GARDEN_LOOKS, gardenLight } from '../src/arcade/games/rail-parade/three/look';
import { FENCE_GAP, hedgeModel } from '../src/arcade/games/rail-parade/three/pieces';
import { WEATHER_FLECKS } from '../src/arcade/games/rail-parade/three/weather';
import { ENDLESS_GARDEN, endlessSeeds, learnLevels, paradeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { createParadeIn, paradeIn, paradeView, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { botPlay } from '../src/arcade/games/rail-parade/parade/bot';
import { ENDLESS_SCENERY_EVERY, endlessScenery, ParadeStage } from '../src/arcade/games/rail-parade/play/scene';
import { learningTiles } from '../src/arcade/games/rail-parade/play/learning';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ARCADE_WORLDS = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const;
const WORLDS: WorldId[] = [...ARCADE_WORLDS, 'learn'];
const key = (p: RailSquare) => `${p.col},${p.row}`;

/** A serpentine line `length` long from the bottom row upward, kept off `avoid`, head first. */
function line(length: number, cols: number, rows: number, avoid: readonly RailSquare[]): RailSquare[] {
  const blocked = new Set(avoid.map(key)), cells: RailSquare[] = [];
  for (let r = rows - 1, dir = 1; r >= 0 && cells.length < length; r--, dir = -dir) {
    for (let i = 0; i < cols && cells.length < length; i++) {
      const c = { col: dir > 0 ? i : cols - 1 - i, row: r };
      if (!blocked.has(key(c))) cells.push(c);
    }
  }
  return cells.reverse();
}

/** A full frame of a real arcade garden: its own hedges and snake, a 40-slot parade and a mango. */
function gardenFrame(g: { hedges: readonly RailSquare[]; snake: { row: number; span: number } | null }, over: Partial<RailGardenFrame> = {}): RailGardenFrame {
  const snake = g.snake ? { cells: Array.from({ length: g.snake.span }, (_, i) => ({ col: 6 - i, row: g.snake!.row })), next: { col: 7, row: g.snake.row } } : null;
  const busy = [...g.hedges, ...(snake?.cells ?? [])];
  const body = line(PARADE_SLOTS, ARCADE_COLS, ARCADE_ROWS, busy);
  const open = (p: RailSquare) => !busy.some(b => b.col === p.col && b.row === p.row) && !body.some(b => b.col === p.col && b.row === p.row);
  const pickup = [{ col: 5, row: 6 }, { col: 1, row: 3 }, { col: 10, row: 3 }].find(open)!;
  return {
    cols: ARCADE_COLS, rows: ARCADE_ROWS, body, next: null, progress: 0, tailHold: false, snake, hedges: g.hedges,
    pickup: { ...pickup, kind: 'mango' }, tiles: [], helper: false, reduceMotion: false, learning: false, arrows: false, width: 430, height: 932, ...over,
  };
}
/** A world's last level: its own hedges, and the snake every world has by then. */
const lastLevel = (w: (typeof ARCADE_WORLDS)[number]) => paradeLevel(`${w}-8`)!;

/** The squares the garden draws its trim on this frame, read back from the instanced trims. */
function drawnTrim(g: RailGarden): RailSquare[] {
  const mesh = (g as unknown as { hedges: { mesh: InstancedMesh } }).hedges.mesh, m = new Matrix4(), p = new Vector3(), out: RailSquare[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    out.push({ col: Math.round(p.x + (ARCADE_COLS - 1) / 2), row: Math.round(p.z + (ARCADE_ROWS - 1) / 2) });
  }
  return out;
}
/** Groups of squares that touch side by side, each sorted, largest first then by position. */
function islands(cells: readonly RailSquare[]): RailSquare[][] {
  const left = new Map(cells.map(c => [key(c), c])), out: RailSquare[][] = [];
  for (const start of cells) {
    if (!left.has(key(start))) continue;
    const group: RailSquare[] = [], todo = [start];
    left.delete(key(start));
    while (todo.length) {
      const c = todo.pop()!;
      group.push(c);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = left.get(`${c.col + dc},${c.row + dr}`);
        if (n) { left.delete(key(n)); todo.push(n); }
      }
    }
    out.push(group.sort((a, b) => a.row - b.row || a.col - b.col));
  }
  return out.sort((a, b) => a[0].row - b[0].row || a[0].col - b[0].col);
}
const span = (g: readonly RailSquare[], k: 'col' | 'row') => [Math.min(...g.map(c => c[k])), Math.max(...g.map(c => c[k]))];
const shape = (g: readonly RailSquare[]) => { const [c0] = span(g, 'col'), [r0] = span(g, 'row'); return g.map(c => `${c.col - c0},${c.row - r0}`).sort().join(' '); };
const mirrored = (g: readonly RailSquare[]) => g.map(c => ({ col: ARCADE_COLS - 1 - c.col, row: c.row }));

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse(o => { if ((o as Mesh).isMesh) out.push(o as Mesh); });
  return out;
}
/** The world's own fireflies, or null where it has none. */
const ambientOf = (g: RailGarden) => (g as unknown as { ambient: { mesh: InstancedMesh } | null }).ambient;
const weatherOf = (g: RailGarden) => (g as unknown as { weather: { mesh: InstancedMesh | null } }).weather;

// Colour distance on lit colours (CIE76 in Lab), as tests/rail-garden-scene.test.ts measures it.
function lab(hex: string, tint: readonly number[]) {
  const c = new Color(hex), [r, g, b] = [c.r * tint[0], c.g * tint[1], c.b * tint[2]];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const deltaE = (a: string, b: string, tint: readonly number[]) => {
  const [l1, a1, b1] = lab(a, tint), [l2, a2, b2] = lab(b, tint);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
};
/** The light falling on an upward face, read from the garden's own lights: its colour (brightest channel 1) and its total. */
function lightOn(g: RailGarden): { tint: number[]; total: number } {
  const hemi = g.scene.children.find(o => (o as HemisphereLight).isHemisphereLight) as HemisphereLight;
  const sun = g.scene.children.find(o => (o as DirectionalLight).isDirectionalLight) as DirectionalLight;
  const amb = g.scene.children.find(o => (o as AmbientLight).isAmbientLight) as AmbientLight;
  const sum = [0, 0, 0];
  for (const [c, k] of [[amb.color, amb.intensity], [hemi.color, hemi.intensity], [sun.color, sun.intensity * 0.6]] as const) {
    sum[0] += c.r * k; sum[1] += c.g * k; sum[2] += c.b * k;
  }
  const max = Math.max(...sum);
  return { tint: sum.map(v => v / max), total: amb.intensity + hemi.intensity + sun.intensity * 0.6 };
}

describe("each world's own idea", () => {
  it('keeps every world its name and colours', () => {
    expect(railWorlds.map(w => w.name)).toEqual(['Garden Parade', 'Fern Valley', 'Firefly Grove', 'Bamboo Bend', 'Mango Maze', 'Sunrise Nest', 'Clever Chicks']);
    const lawns = Object.fromEntries(WORLDS.map(w => [w, [GARDEN_LOOKS[w].lawnLight, GARDEN_LOOKS[w].lawnDark, GARDEN_LOOKS[w].lawnOuter]]));
    expect(lawns).toEqual({
      w1: ['#9BD66F', '#8BC960', '#79B955'], w2: ['#8FD07A', '#7FC36B', '#6AAE5C'], w3: ['#86C489', '#77B77C', '#5E9C6B'], w4: ['#A6D877', '#96CB68', '#84B85A'],
      w5: ['#A0D46C', '#90C75E', '#7DB352'], w6: ['#B1D97A', '#A2CC6C', '#8FB95E'], learn: ['#A3DB80', '#93CF71', '#7FBC62'],
    });
    for (const w of WORLDS) expect(GARDEN_LOOKS[w].id).toBe(w);
  });

  it('trims each world its own way, drawn on exactly the level’s own squares', () => {
    expect(FOLIAGE_TRIM).toEqual({ w1: 'hedge', w2: 'fern', w3: 'fern', w4: 'bamboo', w5: 'grove', w6: 'terrace', learn: 'hedge' });
    const drawn = new Map<string, number>();
    for (const w of ARCADE_WORLDS) {
      const g = new RailGarden({ world: w, look: defaultLook, outfit: 'island' });
      g.update(gardenFrame(lastLevel(w)), 0);
      expect(drawnTrim(g).map(key).sort(), w).toEqual(lastLevel(w).hedges.map(key).sort());
      const geo = (g as unknown as { hedges: { mesh: InstancedMesh } }).hedges.mesh.geometry;
      const model = hedgeModel(GARDEN_LOOKS[w]);
      expect([...geo.getAttribute('position').array], w).toEqual([...model.getAttribute('position').array]);
      model.dispose();
      drawn.set(FOLIAGE_TRIM[w], geo.getAttribute('position').count);
      g.dispose();
    }
    // Five different shapes, not one hedge recoloured.
    expect(new Set(drawn.values()).size).toBe(5);
  });

  it('Fern Valley: two fern islands in the middle of the lawn to loop around', () => {
    const g = new RailGarden({ world: 'w2', look: defaultLook, outfit: 'island' });
    g.update(gardenFrame(lastLevel('w2')), 0);
    const found = islands(drawnTrim(g));
    expect(found).toHaveLength(2);
    expect(shape(found[0])).toBe(shape(found[1]));
    for (const island of found) {
      const [c0, c1] = span(island, 'col'), [r0, r1] = span(island, 'row');
      // Away from the fence on every side, with room to walk all the way round.
      expect(c0).toBeGreaterThanOrEqual(3); expect(c1).toBeLessThanOrEqual(ARCADE_COLS - 4);
      expect(r0).toBeGreaterThanOrEqual(3); expect(r1).toBeLessThanOrEqual(ARCADE_ROWS - 4);
    }
    expect(FOLIAGE_TRIM.w2).toBe('fern');
    g.dispose();
  });

  it('Firefly Grove: a twilight grove of staggered fern pockets, with fireflies drifting past the fence', () => {
    const grove = new RailGarden({ world: 'w3', look: defaultLook, outfit: 'island' });
    grove.update(gardenFrame(lastLevel('w3')), 0);
    const pockets = islands(drawnTrim(grove));
    expect(pockets.length).toBe(4);
    // Staggered: neighbouring pockets alternate sides.
    const sides = pockets.map(p => span(p, 'col')[0] < ARCADE_COLS / 2);
    for (let i = 1; i < sides.length; i++) expect(sides[i]).not.toBe(sides[i - 1]);
    grove.dispose();
    for (const timeOfDay of timesOfDay) {
      const sky: Atmosphere = { timeOfDay, weather: 'clear' };
      const lawn = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island', atmosphere: sky });
      const g = new RailGarden({ world: 'w3', look: defaultLook, outfit: 'island', atmosphere: sky });
      // Twilight: a dimmer, cooler light and a darker sky than Garden Parade's under the same Home sky.
      const a = lightOn(lawn), b = lightOn(g);
      expect(b.total, timeOfDay).toBeLessThan(a.total);
      expect(b.tint[2] - b.tint[0], timeOfDay).toBeGreaterThan(a.tint[2] - a.tint[0]);
      const bg = (x: RailGarden) => (x.scene.background as Color).getHSL({ h: 0, s: 0, l: 0 }).l;
      expect(bg(g), timeOfDay).toBeLessThan(bg(lawn));
      // Fireflies of its own even under a clear sky, and none in Garden Parade.
      expect(ambientOf(lawn)).toBeNull();
      g.update(gardenFrame(lastLevel('w3')), 0.1);
      expect(ambientOf(g)!.mesh.count).toBe(WEATHER_FLECKS);
      lawn.dispose(); g.dispose();
    }
  });

  it('Firefly Grove’s fireflies drift, and hold still with Reduce Motion', () => {
    for (const weather of weatherKinds) {
      const g = new RailGarden({ world: 'w3', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'night', weather } });
      // Home's own fireflies are the grove's; it never draws two of them.
      const field = weather === 'fireflies' ? weatherOf(g).mesh! : ambientOf(g)!.mesh;
      if (weather === 'fireflies') expect(ambientOf(g)).toBeNull();
      const moving = gardenFrame(lastLevel('w3')), still = { ...moving, reduceMotion: true };
      g.update(moving, 0.5);
      const a = field.instanceMatrix.array.slice();
      g.update(moving, 0.5);
      expect([...field.instanceMatrix.array], `${weather}: they drift`).not.toEqual([...a]);
      g.update(still, 0.5);
      const b = field.instanceMatrix.array.slice();
      for (let i = 0; i < 6; i++) {
        g.update(still, 0.37);
        expect([...field.instanceMatrix.array], `${weather}: still with Reduce Motion`).toEqual([...b]);
      }
      g.dispose();
    }
  });

  it('Bamboo Bend: parallel bamboo corridors with wide two-square turns at both ends', () => {
    const g = new RailGarden({ world: 'w4', look: defaultLook, outfit: 'island' });
    g.update(gardenFrame(lastLevel('w4')), 0);
    const rows = islands(drawnTrim(g)).sort((a, b) => a[0].col - b[0].col);
    expect(rows).toHaveLength(2);
    for (const run of rows) {
      const [c0, c1] = span(run, 'col'), [r0, r1] = span(run, 'row');
      expect(c0).toBe(c1);
      expect(r1 - r0 + 1).toBeGreaterThanOrEqual(4);
      // Two open rows at least above and below, toward the fence and the snake's lane, for the turns.
      expect(r0).toBeGreaterThanOrEqual(lastLevel('w4').snake!.row + 3);
      expect(ARCADE_ROWS - 1 - r1).toBeGreaterThanOrEqual(2);
    }
    expect(span(rows[0], 'row')).toEqual(span(rows[1], 'row'));
    // The corridor between them is two squares wide.
    expect(rows[1][0].col - rows[0][0].col - 1).toBe(2);
    g.dispose();
  });

  it('Mango Maze: four matching grove blocks, mirrored side to side', () => {
    const g = new RailGarden({ world: 'w5', look: defaultLook, outfit: 'island' });
    g.update(gardenFrame(lastLevel('w5')), 0);
    const blocks = islands(drawnTrim(g));
    expect(blocks).toHaveLength(4);
    expect(new Set(blocks.map(shape)).size).toBe(1);
    const all = new Set(drawnTrim(g).map(key));
    for (const c of mirrored(drawnTrim(g))) expect(all.has(key(c)), key(c)).toBe(true);
    g.dispose();
  });

  it('Sunrise Nest: stepped terraces, each climbing a row in a two-turn curl', () => {
    const g = new RailGarden({ world: 'w6', look: defaultLook, outfit: 'island' });
    g.update(gardenFrame(lastLevel('w6')), 0);
    const terraces = islands(drawnTrim(g));
    expect(terraces).toHaveLength(4);
    for (const t of terraces) {
      const [r0, r1] = span(t, 'row');
      expect(r1 - r0).toBe(1);
      const upper = t.filter(c => c.row === r0).map(c => c.col), lower = t.filter(c => c.row === r1).map(c => c.col);
      // A step: the two rows share one square, and the upper one reaches out past it on one side.
      expect(upper.filter(c => lower.includes(c))).toHaveLength(1);
      expect(upper.some(c => !lower.includes(c))).toBe(true);
    }
    // Two high terraces and two low ones, the high ones the longer.
    expect(terraces.map(t => t.length)).toEqual([4, 4, 3, 3]);
    const all = new Set(drawnTrim(g).map(key));
    for (const c of mirrored(drawnTrim(g))) expect(all.has(key(c)), key(c)).toBe(true);
    g.dispose();
  });
});

describe('every world under every Home sky and weather', () => {
  it('keeps the path, the parade, the snake, mangoes, tiles and the trim easy to read, and nothing over a square', () => {
    const C = ACTOR_COLOURS;
    const baseline = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island' });
    const day = lightOn(baseline).total;
    baseline.dispose();
    // The Islander reads by the cartoon ink outline every kit3d figure wears (kit3d/paint.ts).
    const ISLANDER_INK = '#2E211B';
    const learn = learnLevels[0];
    let checked = 0;
    for (const world of WORLDS) {
      const look = GARDEN_LOOKS[world];
      // Clever Chicks is checked on its own 10 by 10 garden, with a line that fits it.
      const frame = world === 'learn'
        ? gardenFrame({ hedges: [], snake: null }, { cols: learn.cols, rows: learn.rows, body: line(12, learn.cols, learn.rows, []), pickup: null, learning: true })
        : gardenFrame(lastLevel(world));
      for (const timeOfDay of timesOfDay) {
        for (const weather of weatherKinds) {
          const g = new RailGarden({ world, look: defaultLook, outfit: 'island', atmosphere: { timeOfDay, weather } });
          const where = `${world} ${timeOfDay} ${weather}`;
          // The garden's own lights are the sky's, with a twilight world's dusk over them.
          const want = gardenLight(timeOfDay, look);
          expect((g.scene.background as Color).getHexString(), where).toBe(want.background.slice(1).toLowerCase());
          const { tint, total } = lightOn(g);
          // Moonlit or twilight, never dark.
          expect(total / day, where).toBeGreaterThan(0.6);
          for (const lawn of [look.lawnLight, look.lawnDark]) {
            for (const [what, colour] of [['Islander', ISLANDER_INK], ['chick', C.chick], ['Rilla', C.railBack], ['mango', C.mango], ['nest', C.nestTwig], ['tile', C.tile], ['trim', look.hedge], ['snake lane', C.lane]] as const) {
              expect(deltaE(colour, lawn, tint), `${what} on the lawn, ${where}`).toBeGreaterThanOrEqual(20);
            }
          }
          expect(deltaE(C.snake, C.lane, tint), `snake on its lane, ${where}`).toBeGreaterThanOrEqual(20);
          expect(deltaE(C.snakeBand, C.lane, tint), `snake bands, ${where}`).toBeGreaterThanOrEqual(15);
          expect(deltaE(C.tileInk, C.tile, tint), `tile labels, ${where}`).toBeGreaterThanOrEqual(60);
          // The weather and the grove's fireflies: up in the air, or low and out past the fence.
          const m = new Matrix4(), p = new Vector3();
          for (let t = 0; t < 3; t += 0.6) {
            g.update(frame, 0.6);
            for (const field of [weatherOf(g).mesh, ambientOf(g)?.mesh ?? null]) {
              if (!field) continue;
              for (let i = 0; i < field.count; i++) {
                field.getMatrixAt(i, m);
                p.setFromMatrixPosition(m);
                const outside = Math.abs(p.x) > frame.cols / 2 + FENCE_GAP + 0.3 || Math.abs(p.z) > frame.rows / 2 + FENCE_GAP + 0.3;
                expect(p.y > 0.4 || outside, `${where} fleck ${i}`).toBe(true);
              }
            }
          }
          g.dispose();
          checked++;
        }
      }
    }
    expect(checked).toBe(WORLDS.length * timesOfDay.length * weatherKinds.length);
  });
});

describe('the drawing limits', () => {
  const SCREENS: [number, number][] = [[375, 667], [430, 932], [1133, 744]];
  const within = (g: RailGarden, where: string) => {
    const stats = g.measureFrameStats();
    expect(stats.drawCalls, where).toBeLessThanOrEqual(120);
    expect(stats.triangles, where).toBeLessThanOrEqual(120_000);
    return stats;
  };

  it('keeps every world, with its own trim and snake and a full 40-slot parade, within 120 draw calls and 120,000 triangles', () => {
    for (const w of ARCADE_WORLDS) for (const weather of weatherKinds) {
      const g = new RailGarden({ world: w, look: defaultLook, outfit: 'starlight', atmosphere: { timeOfDay: 'night', weather } });
      for (const [width, height] of SCREENS) for (const arrows of [false, true]) {
        g.update(gardenFrame(lastLevel(w), { width, height, arrows, next: null }), 1 / 60);
        within(g, `${w} ${weather} ${width}x${height}`);
      }
      g.dispose();
    }
  });

  it('keeps Endless at a full 40-slot parade within them in every scenery it wears', () => {
    const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'night', weather: 'leaves' } });
    const seen = new Set<WorldId>();
    for (let chicks = 0; chicks < ENDLESS_SCENERY_EVERY * 7; chicks += ENDLESS_SCENERY_EVERY) {
      g.setWorld(endlessScenery(chicks));
      seen.add(g.world);
      for (const [width, height] of SCREENS) {
        g.update(gardenFrame(ENDLESS_GARDEN, { width, height }), 1 / 60);
        expect((g as unknown as { chicks: { mesh: InstancedMesh } }).chicks.mesh.count).toBe(PARADE_SLOTS - 2);
        within(g, `endless as ${g.world} ${width}x${height}`);
      }
    }
    expect([...seen].sort()).toEqual([...ARCADE_WORLDS]);
    g.dispose();
  });

  it('keeps Clever Chicks within them on every level', () => {
    for (const level of learnLevels) {
      const g = new RailGarden({ world: 'learn', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      const s = createParadeIn(level, level.id, level.seeds[0]);
      const v = paradeView(s);
      expect(learningTiles(v).length, level.id).toBeGreaterThan(0);
      for (const [width, height] of SCREENS) {
        g.update({
          cols: v.cols, rows: v.rows, body: line(PARADE_SLOTS, level.cols, level.rows, v.tiles), next: null, progress: 0, tailHold: false, snake: null, hedges: [],
          pickup: null, tiles: learningTiles(v),
          helper: true, reduceMotion: false, learning: true, arrows: true, width, height,
        }, 1 / 60);
        within(g, `${level.id} ${width}x${height}`);
      }
      g.dispose();
    }
  });
});

describe('Endless scenery', () => {
  it('moves on to the next world every 15 chicks, round again after Sunrise Nest', () => {
    expect(ENDLESS_SCENERY_EVERY).toBe(15);
    const at = (n: number) => endlessScenery(n);
    expect([0, 14, 15, 29, 30, 45, 60, 75, 89, 90, 105].map(at)).toEqual(['w1', 'w1', 'w2', 'w2', 'w3', 'w4', 'w5', 'w6', 'w6', 'w1', 'w2']);
  });

  it('changes only the drawing: the rules and every state are the same, with the same hedges, snake and garden drawn in every scenery', () => {
    // The bot plays a served Endless seed past two scenery changes. Its swipes are replayed twice, frame by
    // frame: once on the engine alone, once with the garden drawn every frame. Every state is the same.
    const engine = paradeIn(ENDLESS_GARDEN, 'endless'), seed = endlessSeeds[0];
    const goal = ENDLESS_SCENERY_EVERY * 2 + 1;
    const run = botPlay(engine, ENDLESS_GARDEN, createParadeIn(ENDLESS_GARDEN, 'endless', seed), { chicks: goal });
    expect(run.state.collected).toBeGreaterThanOrEqual(goal);
    // Whole-millisecond frames, so every recorded swipe lands on its own millisecond.
    const FRAME = 16;
    const play = (draw: ((s: ParadeState) => void) | null) => {
      let s = createParadeIn(ENDLESS_GARDEN, 'endless', seed);
      const states: string[] = [];
      let next = 0;
      while (s.collected < goal && s.time < run.state.time + 2000) {
        while (next < run.inputs.length && run.inputs[next][0] <= s.time) s = engine.reduce(s, { type: 'turn', direction: run.inputs[next++][1] });
        const before = JSON.stringify(s);
        draw?.(s);
        // Drawing never touches the state it is given.
        expect(JSON.stringify(s)).toBe(before);
        s = engine.step(s, { type: 'tick' }, Math.min(FRAME, Math.max(1, (run.inputs[next]?.[0] ?? Infinity) - s.time)) / 1000);
        states.push(JSON.stringify(s));
      }
      return { states, end: s };
    };
    const alone = play(null);
    const stage = new ParadeStage({ world: 'w1', look: defaultLook, outfit: 'island' });
    const worlds: WorldId[] = [];
    const drawn = play(s => {
      stage.update(s, FRAME / 1000, 430, 932, false);
      const frame = (stage as unknown as { frame: RailGardenFrame }).frame;
      if (worlds.at(-1) !== stage.garden.world) worlds.push(stage.garden.world);
      expect(stage.garden.world).toBe(endlessScenery(s.collected));
      // The garden drawn is Endless's own whatever the scenery: its four fern squares and its snake's row.
      expect(frame.hedges.map(key).sort()).toEqual(ENDLESS_GARDEN.hedges.map(key).sort());
      expect(drawnTrim(stage.garden).map(key).sort()).toEqual(ENDLESS_GARDEN.hedges.map(key).sort());
      expect([frame.cols, frame.rows]).toEqual([ENDLESS_GARDEN.cols, ENDLESS_GARDEN.rows]);
      if (frame.snake) {
        expect(frame.snake.cells).toHaveLength(ENDLESS_GARDEN.snake!.span);
        for (const c of frame.snake.cells) expect(c.row).toBe(ENDLESS_GARDEN.snake!.row);
      }
    });
    stage.dispose();
    expect(worlds).toEqual(['w1', 'w2', 'w3']);
    expect(drawn.states).toEqual(alone.states);
    expect(drawn.end.collected).toBeGreaterThanOrEqual(goal);
  });

  it('frees the last world’s scenery at each change, so GPU memory never grows', () => {
    const disposed = new Set<BufferGeometry>(), disposedInst = new Set<InstancedMesh>();
    const g1 = vi.spyOn(BufferGeometry.prototype, 'dispose').mockImplementation(function (this: BufferGeometry) { disposed.add(this); });
    const g2 = vi.spyOn(InstancedMesh.prototype, 'dispose').mockImplementation(function (this: InstancedMesh) { disposedInst.add(this); return this; });
    try {
      const g = new RailGarden({ world: 'w1', look: defaultLook, outfit: 'island', atmosphere: { timeOfDay: 'day', weather: 'clear' } });
      const seen = new Set<BufferGeometry>(), seenInst = new Set<InstancedMesh>();
      const live = () => {
        const geos = new Set<BufferGeometry>(), inst = new Set<InstancedMesh>();
        for (const m of meshes(g.scene)) {
          geos.add(m.geometry); seen.add(m.geometry);
          if ((m as unknown as InstancedMesh).isInstancedMesh) { inst.add(m as unknown as InstancedMesh); seenInst.add(m as unknown as InstancedMesh); }
        }
        return { geos, inst };
      };
      const counts: number[][] = [];
      // Three times round all six worlds: 18 changes.
      for (let chicks = 0; chicks < ENDLESS_SCENERY_EVERY * 18; chicks += ENDLESS_SCENERY_EVERY) {
        g.setWorld(endlessScenery(chicks));
        g.update(gardenFrame(ENDLESS_GARDEN), 1 / 60);
        const now = live();
        counts.push([now.geos.size, now.inst.size]);
        // Everything the scenery ever drew and no longer draws has been freed.
        expect([...seen].filter(x => !now.geos.has(x) && !disposed.has(x)), `as ${g.world}`).toEqual([]);
        expect([...seenInst].filter(x => !now.inst.has(x) && !disposedInst.has(x)), `as ${g.world}`).toEqual([]);
      }
      // The same world draws with the same number of buffers each time round.
      for (let i = 6; i < counts.length; i++) expect(counts[i], `change ${i}`).toEqual(counts[i - 6]);
      g.dispose();
      expect([...seen].filter(x => !disposed.has(x))).toEqual([]);
      expect([...seenInst].filter(x => !disposedInst.has(x))).toEqual([]);
    } finally {
      g1.mockRestore(); g2.mockRestore();
    }
  });
});
