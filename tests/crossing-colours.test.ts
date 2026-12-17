/**
 * p1.07: in every world a child can tell safe ground, road, rails and water apart at a glance, with
 * and without colour blindness. Measured from the colours the scene draws, under the lights it hangs.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Color, type BufferGeometry, type Mesh } from 'three';
import { ALL_VIEWPORTS } from './helpers/crossing-scene';
import { apart, ciede2000, contrast, faces, facing, laid, lightOn, lit, luminance, rgb, SIGHT_NAMES, topColour, type Rgb, type Sight } from './helpers/crossing-colour';
import { CrossingWorld, type CrossingRowData } from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import { PORTRAIT_ROWS } from '../src/arcade/games/crab-crossing/three/camera';
import type { InstancedBatch } from '../src/arcade/games/crab-crossing/three/batches';
import type { GroundSet } from '../src/arcade/games/crab-crossing/three/dressing';
import { crossingLook } from '../src/arcade/games/crab-crossing/three/look';
import { CAR_PALETTES, bambooRaft, collectibleShell, hafaAdaiBus, islandCar, islandTram, lagoonLog, islandCanoe, shellOutline } from '../src/arcade/games/crab-crossing/three/pieces';
import { WAVE, waveAt } from '../src/arcade/games/crab-crossing/three/rows';
import { ENDLESS_WORLDS, WORLD_ROWS, worldAtRow } from '../src/arcade/games/crab-crossing/three/scenery';
import { puddle, PUDDLE_ALPHA, puddleAt, RING, type Puddle } from '../src/arcade/games/crab-crossing/three/worldPieces';
import { defaultLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const worlds = new Map(ENDLESS_WORLDS.map((id) => [id, new CrossingWorld(id, defaultLook)] as const));
afterAll(() => worlds.forEach((w) => w.dispose()));

type Strip = keyof GroundSet;
const SAFE: Strip[] = ['sandLight', 'sandDark', 'grassLight', 'grassDark'],
  TRAFFIC: Strip[] = ['roadPlain', 'roadDashed', 'tramRail'],
  WATER: Strip[] = ['lagoonLight', 'lagoonDark'];
/** Safe ground with everything that hurts, and road and rails with water: a splash is not a car. */
const PAIRS = [...SAFE.flatMap((a) => [...TRAFFIC, ...WATER].map((b) => [a, b] as const)), ...TRAFFIC.flatMap((a) => WATER.map((b) => [a, b] as const))];
/** Far enough apart to tell at a glance (CIEDE2000). World 1 may come closer than this, and then it sets the bar. */
const CLEAR = 12;

type World = (typeof ENDLESS_WORLDS)[number];
type Where = 'on the nine columns' | 'beside them';
const measured = new Map<string, Rgb>();
/** The colour a world's strip is painted, before the light. */
function colour(id: World, strip: Strip, where: Where = 'on the nine columns'): Rgb {
  const key = `${id} ${strip} ${where}`;
  let c = measured.get(key);
  if (!c) {
    const g = worlds.get(id)!.dressing.grounds.get(id)![strip].mesh.geometry;
    // Canoe Lagoon's beach is one square wide; everywhere else the ground runs on out of view.
    c = where === 'on the nine columns' ? topColour(g, 0, 4.5) : id === 'w2' && SAFE.includes(strip) ? topColour(g, 4.5, 5.5) : topColour(g, 5.5, 14);
    measured.set(key, c);
  }
  return c;
}
/** Every pair's distance, closest first. */
function pairs(id: World, sight: Sight, where: Where) {
  const w = worlds.get(id)!, light = lightOn(w.scene),
    shown = Object.fromEntries([...SAFE, ...TRAFFIC, ...WATER].map((s) => [s, lit(colour(id, s, where), light)])) as Record<Strip, Rgb>;
  return PAIRS.map(([a, b]) => ({ pair: `${a} and ${b}`, d: apart(shown[a], shown[b], sight) })).sort((x, y) => x.d - y.d);
}
const bar = (sight: Sight, where: Where) => Math.min(CLEAR, pairs('w1', sight, where)[0].d);

describe('how colours are measured', () => {
  it('matches the published CIEDE2000 pairs', () => {
    expect(ciede2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(ciede2000([50, 2.5, 0], [73, 25, -18])).toBeCloseTo(27.1492, 4);
    expect(ciede2000([50, 2.5, 0], [50, 0, -2.5])).toBeCloseTo(4.3065, 4);
    expect(ciede2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 4);
  });
  it('reads the palette through the world’s own light', () => {
    for (const id of ENDLESS_WORLDS) {
      const look = crossingLook(id);
      expect(new Color(...colour(id, 'sandLight')).getHexString()).toBe(look.sandLight.slice(1).toLowerCase());
      expect(new Color(...colour(id, 'lagoonDark')).getHexString()).toBe(look.waterDeep.slice(1).toLowerCase());
      expect(new Color(...colour(id, 'tramRail')).getHexString()).toBe(look.railBallast.slice(1).toLowerCase());
    }
    // Moonlight is blue and dim, so a measurement that skipped the light would show here.
    const moon = lightOn(worlds.get('w3')!.scene);
    expect(moon[0]).toBeLessThan(0.65);
    expect(moon[2]).toBeGreaterThan(moon[0] * 1.5);
  });
});

describe('safe ground, road, rails and water', () => {
  for (const where of ['on the nine columns', 'beside them'] as const)
    it.each(ENDLESS_WORLDS.flatMap((id) => SIGHT_NAMES.map((sight) => [id, sight] as const)))(`look apart ${where} in %s with %s`, (id, sight) => {
      const least = bar(sight, where);
      expect(pairs(id, sight, where).filter((p) => p.d < least).map((p) => `${p.pair}: ${p.d.toFixed(1)}, needs ${least.toFixed(1)}`)).toEqual([]);
    });

  it('look apart in Endless too, through every change of light and water', () => {
    /** The light in between is neither world's own, so the closest pairs come a little closer than at home. */
    const least: Record<Sight, number> = { normal: CLEAR, protanopia: CLEAR - 1, deuteranopia: CLEAR - 1, tritanopia: 7.5 };
    const w = new CrossingWorld('endless', defaultLook),
      row: CrossingRowData[] = [{ row: 0, kind: 'lagoon' }],
      tint = new Color();
    const close: string[] = [];
    for (let border = WORLD_ROWS; border <= ENDLESS_WORLDS.length * WORLD_ROWS; border += WORLD_ROWS)
      for (let cam = border - 18; cam <= border + 8; cam++)
        for (let at = cam - 4; at <= cam + 15; at++) {
          // The scene lights the view and tints the row itself.
          row[0] = { row: at, kind: 'lagoon' };
          w.setCameraState({ camRow: cam, camCol: 4, sideOffset: 0, retreating: false });
          w.update({ rows: row, islander: { fromRow: cam, fromCol: 4, toRow: cam, toCol: 4, progress: 0, direction: 'forward' }, camera: { row: cam, col: 4, idleTime: 0, helper: true, reducedMotion: false, countingLevel: false, width: 768, height: 1024 }, clock: 0, reducedMotion: false }, 0);
          const id = worldAtRow('endless', at) as World, strip = at % 2 ? 'lagoonDark' : 'lagoonLight', pool = w.dressing.grounds.get(id)![strip];
          if (pool.count === 0) continue;
          const light = lightOn(w.scene), t = tint.fromBufferAttribute(pool.mesh.instanceColor!, 0).toArray(), own = colour(id, strip),
            water = lit([own[0] * t[0], own[1] * t[1], own[2] * t[2]], light),
            ground = Object.fromEntries([...SAFE, ...TRAFFIC].map((s) => [s, lit(colour(id, s), light)])) as Record<Strip, Rgb>;
          for (const sight of SIGHT_NAMES) {
            for (const g of [...SAFE, ...TRAFFIC]) if (apart(ground[g], water, sight) < least[sight]) close.push(`${id} ${g} and water, row ${at}, ${sight}`);
            for (const a of SAFE) for (const b of TRAFFIC) if (apart(ground[a], ground[b], sight) < least[sight]) close.push(`${id} ${a} and ${b}, row ${at}, ${sight}`);
          }
        }
    expect(close).toEqual([]);
    w.dispose();
  }, 60_000);

  it('look apart across an Endless border too, where the last row of one world meets the first of the next', () => {
    // Two rows with different hazards: the water’s waves, the rails and the road’s dashes help here as well.
    const least: Record<Sight, number> = { normal: CLEAR, protanopia: 8, deuteranopia: 8, tritanopia: 8 };
    const w = new CrossingWorld('endless', defaultLook), row: CrossingRowData[] = [{ row: 0, kind: 'lagoon' }], tint = new Color();
    /** What may lie in row `at`, as the scene lights and tints it with the camera at `cam`. */
    const shown = (at: number, cam: number) => {
      row[0] = { row: at, kind: 'lagoon' };
      w.setCameraState({ camRow: cam, camCol: 4, sideOffset: 0, retreating: false });
      w.update({ rows: row, islander: { fromRow: cam, fromCol: 4, toRow: cam, toCol: 4, progress: 0, direction: 'forward' }, camera: { row: cam, col: 4, idleTime: 0, helper: true, reducedMotion: false, countingLevel: false, width: 768, height: 1024 }, clock: 0, reducedMotion: false }, 0);
      const id = worldAtRow('endless', at) as World, dark = at % 2 === 1, strip: Strip = dark ? 'lagoonDark' : 'lagoonLight', pool = w.dressing.grounds.get(id)![strip],
        light = lightOn(w.scene), own = colour(id, strip);
      expect(pool.count, `row ${at} in view from ${cam}`).toBe(1);
      const t = tint.fromBufferAttribute(pool.mesh.instanceColor!, 0).toArray(),
        of = (s: Strip) => ({ name: `${id} ${s}`, c: lit(colour(id, s), light) });
      return { safe: (dark ? ['sandDark', 'grassDark'] as const : ['sandLight', 'grassLight'] as const).map(of), water: { name: `${id} water`, c: lit([own[0] * t[0], own[1] * t[1], own[2] * t[2]], light) }, road: of('roadPlain') };
    };
    const close = new Set<string>();
    for (let border = WORLD_ROWS; border <= ENDLESS_WORLDS.length * WORLD_ROWS; border += WORLD_ROWS)
      for (let cam = border - 12; cam <= border + 3; cam++) {
        const before = shown(border - 1, cam), after = shown(border, cam);
        for (const [a, b] of [[before, after], [after, before]] as const)
          for (const safe of a.safe) for (const bad of [b.water, b.road]) for (const sight of SIGHT_NAMES)
            if (apart(safe.c, bad.c, sight) < least[sight]) close.add(`${safe.name} beside ${bad.name}, ${sight}`);
      }
    expect([...close]).toEqual([]);
    w.dispose();
  }, 60_000);
});

describe('the waves on the water', () => {
  /** A phone draws this many points to one square. */
  const PHONE = 844 / (PORTRAIT_ROWS * 0.7655);
  it('mark every water strip in every world, light enough to see with any sight', () => {
    for (const id of ENDLESS_WORLDS) {
      const light = lightOn(worlds.get(id)!.scene), look = crossingLook(id);
      for (const strip of WATER) {
        const g = worlds.get(id)!.dressing.grounds.get(id)![strip].mesh.geometry, water = lit(colour(id, strip), light);
        for (let i = 0, x = -Infinity; (x = waveAt(i, strip === 'lagoonDark').x) < 12; i++) {
          if (x < -12) continue;
          const z = waveAt(i, strip === 'lagoonDark').z,
            line = faces(g).filter((f) => f.normal[1] > 0.99 && Math.hypot(f.at[0] - x, f.at[2] - z) < WAVE.width / 2 && [look.waterFoam, look.waterGlint].some((c) => rgb(c).every((v, k) => Math.abs(v - f.color[k]) < 1e-4)));
          expect(line.length, `${id} ${strip} wave ${i}`).toBeGreaterThan(8);
          const wave = lit(line[0].color, light);
          expect(luminance(wave), `${id} wave ${i} is light`).toBeGreaterThan(luminance(water));
          for (const sight of SIGHT_NAMES) expect(apart(wave, water, sight), `${id} ${strip} wave ${i} ${sight}`).toBeGreaterThan(CLEAR);
        }
      }
    }
    // About as long as a fingertip is wide and a few points thick, so it shows on the smallest view.
    expect(WAVE.width * PHONE).toBeGreaterThan(30);
    expect(WAVE.line * PHONE * 0.7).toBeGreaterThan(3);
    expect(ALL_VIEWPORTS.every(([, w, h]) => (h > w ? h / PORTRAIT_ROWS : h / 10) > 37)).toBe(true);
  });

  it('lie under the foam line of every log, raft and canoe', () => {
    // A ride floats 0.04 above the water (CrossingWorld).
    for (const make of [() => lagoonLog(3), () => lagoonLog(4), bambooRaft, islandCanoe])
      shape(make, (g) => {
        const foam = faces(g).filter((f) => f.normal[1] > 0.99 && rgb('#D8FAF2').every((v, k) => Math.abs(v - f.color[k]) < 1e-4));
        expect(foam.length).toBeGreaterThan(0);
        for (const f of foam) expect(f.at[1] + 0.04).toBeGreaterThan(WAVE.lift + 0.004);
      });
  });

  it('are never on ground: no light mark lies in the middle of a sand, grass or road strip', () => {
    for (const id of ENDLESS_WORLDS) {
      const light = lightOn(worlds.get(id)!.scene);
      for (const strip of [...SAFE, 'roadPlain', 'roadDashed'] as Strip[]) {
        const under = lit(colour(id, strip), light),
          marks = faces(worlds.get(id)!.dressing.grounds.get(id)![strip].mesh.geometry).filter((f) => {
            if (f.normal[1] < 0.99 || Math.abs(f.at[2]) > WAVE.z + WAVE.swell + 0.05 || Math.abs(f.at[0]) > 4.4) return false;
            const c = lit(f.color, light);
            return luminance(c) > luminance(under) && apart(c, under) > CLEAR;
          });
        expect(marks, `${id} ${strip}`).toEqual([]);
      }
    }
  });
});

/** The share of what a child sees of a thing that is clearly not the colour it stands on. */
const standsOut = (g: ReturnType<typeof facing>, ground: Rgb, sight: Sight) =>
  g.filter((f) => apart(f.color, ground, sight) >= CLEAR).reduce((a, f) => a + f.area, 0) / g.reduce((a, f) => a + f.area, 0);
const shape = <T>(make: () => BufferGeometry, read: (g: BufferGeometry) => T) => {
  const g = make(), out = read(g);
  g.dispose();
  return out;
};
/** Every triangle turned from the child. */
const facesAway = (g: BufferGeometry) => {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 3) if ((p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) - (p.getY(i + 1) - p.getY(i)) * (p.getX(i + 2) - p.getX(i)) >= 0) return false;
  return true;
};
/** The Islander as dressed for play, every painted part standing where the rig holds it. */
const islander = (w: CrossingWorld) => {
  const out: ReturnType<typeof facing> = [];
  w.islander.root.updateMatrixWorld(true);
  w.islander.root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.geometry.getAttribute('color') || !(m.material as { vertexColors?: boolean }).vertexColors) return;
    out.push(...shape(() => m.geometry.clone().applyMatrix4(m.matrixWorld), (g) => facing(g, w.scene)));
  });
  return out;
};

describe('cars, shells and the Islander', () => {
  it.each(ENDLESS_WORLDS)('stand out on every surface of %s, with any sight', (id) => {
    const w = worlds.get(id)!, light = lightOn(w.scene),
      seen = (make: () => BufferGeometry, glow?: Rgb) => shape(make, (g) => facing(g, w.scene, glow)),
      gold = w.materials.gold.emissive.toArray() as [number, number, number],
      ink = w.materials.ink.color.toArray() as [number, number, number],
      ground = (strip: Strip) => lit(colour(id, strip), light),
      things: [string, ReturnType<typeof facing>, Strip[]][] = [
        ['the Islander', islander(w), [...SAFE, ...TRAFFIC, ...WATER]],
        ['the bus', seen(hafaAdaiBus), ['roadPlain', 'roadDashed']],
        ['the tram', seen(islandTram), ['tramRail']],
        ...CAR_PALETTES.map((p, v): [string, ReturnType<typeof facing>, Strip[]] => [`the ${p.body} car`, seen(() => islandCar(v)), ['roadPlain', 'roadDashed']]),
      ];
    for (const sight of SIGHT_NAMES) {
      for (const [name, parts, on] of things)
        for (const strip of on) expect(standsOut(parts, ground(strip), sight), `${name} on ${strip}, ${sight}`).toBeGreaterThan(0.6);
      const shell = seen(collectibleShell, gold);
      for (const strip of [...SAFE, 'roadPlain', 'roadDashed'] as Strip[])
        // Gold is close to grass and sand for some eyes. There its ink line draws the whole shell.
        if (standsOut(shell, ground(strip), sight) < 0.6) expect(apart(ink, ground(strip), sight), `a shell’s line on ${strip}, ${sight}`).toBeGreaterThan(2 * CLEAR);
    }
  });

  it('draws an ink line around every shell', () => {
    const w = worlds.get('w5')!, ink = (w as unknown as { shellInk: InstancedBatch }).shellInk;
    w.update({ rows: [{ row: 1, kind: 'sand', shells: [{ col: 3 }, { col: 6 }] }], islander: { fromRow: 0, fromCol: 4, toRow: 0, toCol: 4, progress: 0, direction: 'forward' }, camera: { row: 0, col: 4, idleTime: 0, helper: true, reducedMotion: true, countingLevel: false, width: 768, height: 1024 }, clock: 0, reducedMotion: true }, 0);
    expect(ink.mesh.count).toBe(2);
    expect(ink.mesh.material).toBe(w.materials.ink);
    const line = shellOutline(), shell = collectibleShell();
    line.computeBoundingBox();
    shell.computeBoundingBox();
    expect(line.boundingBox!.max.x).toBeGreaterThan(shell.boundingBox!.max.x + 0.02);
    expect(line.boundingBox!.min.x).toBeLessThan(shell.boundingBox!.min.x - 0.02);
    // Even on both sides and inside the shell, so no side is heavier as it rocks or from where the child looks.
    expect(line.boundingBox!.max.x).toBeCloseTo(-line.boundingBox!.min.x, 6);
    expect(line.boundingBox!.min.z).toBeGreaterThan(shell.boundingBox!.min.z);
    expect(line.boundingBox!.max.z).toBeLessThan(shell.boundingBox!.max.z);
    // It follows the shell's waist: nothing fills the corner between the fan and the hinge.
    const p = line.getAttribute('position');
    const inside = (x: number, y: number) => {
      for (let i = 0; i < p.count; i += 3) {
        const s = [0, 1, 2].map((k) => {
          const a = i + k, b = i + ((k + 1) % 3);
          return (p.getX(b) - p.getX(a)) * (y - p.getY(a)) - (p.getY(b) - p.getY(a)) * (x - p.getX(a));
        });
        if (s.every((v) => v <= 0) || s.every((v) => v >= 0)) return true;
      }
      return false;
    };
    expect([inside(0, 0.3), inside(0.15, 0.1), inside(0.22, 0.14), inside(-0.22, 0.14)]).toEqual([true, true, false, false]);
    // Facing away from the child: ink draws back faces.
    expect(facesAway(line)).toBe(true);
    line.dispose();
    shell.dispose();
  });
});

describe('Rainy Coast’s puddles', () => {
  const look = crossingLook('w5'), light = lightOn(worlds.get('w5')!.scene),
    ground = (s: Strip) => lit(colour('w5', s), light),
    wet = (s: Strip) => laid(rgb(look.puddle), ground(s), PUDDLE_ALPHA),
    ringed = (s: Strip) => laid(rgb(RING.color), wet(s), RING.alpha),
    bodies = CAR_PALETTES.map((p) => lit(p.body, light));

  it('are quieter than any car, even where a drop has just landed', () => {
    const darkest = Math.min(...bodies.map(luminance));
    for (const s of ['roadPlain', 'roadDashed'] as Strip[]) {
      const weakest = Math.min(...bodies.map((b) => contrast(b, ground(s))));
      for (const c of [wet(s), ringed(s)]) {
        expect(luminance(c), s).toBeLessThan(darkest);
        expect(contrast(c, ground(s)), s).toBeLessThan(weakest);
      }
    }
    // On sand and grass a puddle hardly shows.
    for (const s of SAFE) for (const c of [wet(s), ringed(s)]) expect(contrast(c, ground(s)), s).toBeLessThan(1.35);
  });

  it('never look like water to fall into', () => {
    for (const s of [...SAFE, 'roadPlain', 'roadDashed'] as Strip[])
      for (const sight of SIGHT_NAMES) for (const water of WATER) expect(apart(wet(s), ground(water), sight), `${s} and ${water}, ${sight}`).toBeGreaterThan(bar(sight, 'on the nine columns'));
  });

  it('never lie like stepping stones: their edges fade out, and the next row’s is always squares away', () => {
    const g = puddle(look.puddle), p = g.getAttribute('position'), c = g.getAttribute('color');
    let widest = 0;
    for (let i = 0; i < p.count; i++) widest = Math.max(widest, c.getW(i) > 0 ? Math.hypot(p.getX(i), p.getZ(i) * 2) : 0);
    for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i) * 2) > widest + 1e-6) expect(c.getW(i)).toBe(0);
    expect(Array.from({ length: p.count }, (_, i) => c.getW(i)).filter((a) => a === 0).length).toBeGreaterThan(16);
    g.dispose();
    const a: Puddle = { x: 0, z: 0, size: 0 }, b: Puddle = { x: 0, z: 0, size: 0 };
    for (let row = -8; row < 420; row++) {
      puddleAt(row, 0, a);
      expect(Math.abs(a.x)).toBeLessThanOrEqual(4);
      expect(Math.abs(puddleAt(row + 1, 0, b).x - a.x), `rows ${row} and ${row + 1}`).toBeGreaterThan(2.9);
      for (const side of [1, 2]) expect(Math.abs(puddleAt(row, side, b).x)).toBeGreaterThan(5);
    }
  });
});
