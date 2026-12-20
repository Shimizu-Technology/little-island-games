/**
 * PP1.18 (issue #421): what the first on-screen run found in the 3D grove's scenery, each read through the real
 * camera on the sizes children play on. World 6's latte stones read as latte stones, World 4 shows its breadfruit,
 * World 5 rains under a clear Home sky, a cloud's shadow has no hard edge, and the power-up bubbles stand out on
 * every world's sand.
 */
import { describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Vector3, type BufferGeometry, type InstancedMesh } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import type { GroveSceneFrame } from '../src/arcade/games/palm-patrol/three/frame';
import { GROVE_POOLS, GroveWorld } from '../src/arcade/games/palm-patrol/three/GroveWorld';
import { GROVE_ACTORS, resolveGroveLook, type GroveWorldId } from '../src/arcade/games/palm-patrol/three/look';
import { BUBBLE_RADIUS, bubbleGlintGeometry, bubbleShellGeometry, driftShadowGeometry, emeraldFrondGeometry } from '../src/arcade/games/palm-patrol/three/pieces';
import { COS_EL, SIN_EL } from '../src/arcade/games/palm-patrol/three/view';
import { BREADFRUIT_GREEN, LATTE_SET, latteGeometry, worldPropKinds } from '../src/arcade/games/palm-patrol/three/worldPieces';
import { GROVE_WORLDS, groveLookOf } from '../src/arcade/games/palm-patrol/three/worlds';
import { palmWorldNote } from '../src/arcade/games/palm-patrol/play/notes';
import { contrast, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';

// The Islander rig's look pulls in the 2D art module, which the node tests stand in for.
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** Upright phones and iPads, then both on their sides. `top` is the safe inset above the 48 pt bar. */
const DEVICES = [
  { label: '375x667', w: 375, h: 667, top: 20, bottom: 0 },
  { label: '390x844', w: 390, h: 844, top: 47, bottom: 34 },
  { label: '744x1133', w: 744, h: 1133, top: 24, bottom: 20 },
  { label: '1133x744', w: 1133, h: 744, top: 24, bottom: 20 },
  { label: '844x390', w: 844, h: 390, top: 0, bottom: 21 },
] as const;
/** More sizes for pieces that stand in sets: some screen always ends where a set stands. */
const MORE = [
  { label: '430x932', w: 430, h: 932, top: 59, bottom: 34 },
  { label: '667x375', w: 667, h: 375, top: 0, bottom: 0 },
  { label: '932x430', w: 932, h: 430, top: 0, bottom: 21 },
  { label: '768x1024', w: 768, h: 1024, top: 24, bottom: 0 },
  { label: '820x1180', w: 820, h: 1180, top: 24, bottom: 20 },
  { label: '1180x820', w: 1180, h: 820, top: 24, bottom: 20 },
  { label: '1024x1366', w: 1024, h: 1366, top: 24, bottom: 20 },
  { label: '1366x1024', w: 1366, h: 1024, top: 24, bottom: 20 },
  // A window on an iPad or the web can be any width.
  ...[600, 700, 800, 900, 1000, 1100, 1200, 1300].map((w) => ({ label: `${w}x900`, w, h: 900, top: 24, bottom: 20 })),
];
type Batch = { mesh: InstancedMesh };
type Inside = { crowns: Batch; weather: Batch; gardenRain: Batch; bubbles: Batch; bubbleMat: { opacity: number; color: Color }; props: { batches(): readonly { name: string; mesh: InstancedMesh }[] } };
const inside = (w: GroveWorld) => w as unknown as Inside;
const frame = (d: { w: number; h: number; top: number; bottom: number }, extra: Partial<GroveSceneFrame> = {}): GroveSceneFrame =>
  ({ islander: { x: 180 }, beetles: [], husks: [], powerUps: [], shields: [{ wear: 3 }, { wear: 3 }, { wear: 3 }], width: d.w, height: d.h, insets: { top: d.top, bottom: d.bottom }, clock: 1, reducedMotion: true, ...extra });

type Box = { x0: number; x1: number; y0: number; y1: number };
/** The drawn box (logical units) of an instance's vertices that pass `only`, and their count. */
function drawn(mesh: InstancedMesh, i: number, only: (k: number) => boolean = () => true): Box {
  const m = new Matrix4(), v = new Vector3(), p = mesh.geometry.getAttribute('position');
  mesh.getMatrixAt(i, m);
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (let k = 0; k < p.count; k++) {
    if (!only(k)) continue;
    v.fromBufferAttribute(p, k).applyMatrix4(m);
    const y = v.z * SIN_EL - v.y * COS_EL;
    b.x0 = Math.min(b.x0, v.x); b.x1 = Math.max(b.x1, v.x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
  }
  return b;
}
const boxes = (b: Batch) => Array.from({ length: b.mesh.count }, (_, i) => drawn(b.mesh, i));
const overlap = (a: Box, b: Box) => a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1;
const painted = (g: BufferGeometry, hex: string) => {
  const c = g.getAttribute('color'), want = new Color(hex);
  return (k: number) => Math.abs(c.getX(k) - want.r) + Math.abs(c.getY(k) - want.g) + Math.abs(c.getZ(k) - want.b) < 1e-3;
};
/**
 * The part of the screen a child sees the scenery in: edge to edge, under the words of the see-through bar across the
 * top, which end about 36 pt down it. A phone on its side has no bar.
 */
const clear = (w: GroveWorld): Box => {
  const f = w.framing;
  return { x0: f.viewLeft, x1: f.viewRight, y0: ((f.sideHud ? 0 : f.insets.top + 36) - f.boxTop) / f.scale, y1: f.viewBottom };
};
const within = (b: Box, v: Box) => b.x0 >= v.x0 && b.x1 <= v.x1 && b.y0 >= v.y0 && b.y1 <= v.y1;
function stand(world: GroveWorldId, d: { w: number; h: number; top: number; bottom: number }, look: (w: GroveWorld, prop: (name: string) => InstancedMesh) => void) {
  const w = new GroveWorld(defaultLook, { world });
  w.update(frame(d));
  look(w, (name) => inside(w).props.batches().find((b) => b.name === `${world}.${name}`)!.mesh);
  w.dispose();
}

describe('World 6: latte stones', () => {
  it('draws each as a tall pillar, wider at its foot, under a wide rounded capstone with its flat side up', () => {
    const g = latteGeometry(), p = g.getAttribute('position'), pts: [number, number][] = [];
    for (let k = 0; k < p.count; k++) pts.push([p.getX(k), p.getZ(k) * SIN_EL - p.getY(k) * COS_EL]);
    const top = Math.min(...pts.map((q) => q[1])), foot = Math.max(...pts.map((q) => q[1])), tall = foot - top;
    /** How wide the stone is drawn at a height, its own shade on the sand left out. */
    const shade = painted(g, '#B98472'), rim = painted(g, '#D8A58E');
    const wide = (y: number) => {
      let x0 = Infinity, x1 = -Infinity;
      for (let i = 0; i < p.count; i += 3) {
        if ([i, i + 1, i + 2].some((k) => shade(k) || rim(k))) continue;
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
          const [ax, ay] = pts[i + a], [bx, by] = pts[i + b];
          if ((ay - y) * (by - y) > 0 || ay === by) continue;
          const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        }
      }
      return x1 > x0 ? x1 - x0 : 0;
    };
    const at = (share: number) => wide(top + tall * share), cap = Math.max(...Array.from({ length: 40 }, (_, i) => at(i / 40)));
    // The capstone is the widest part and sits in the top half; under it, the pillar is drawn over a third of the stone's height.
    expect(at(0.2)).toBeGreaterThan(cap * 0.95);
    const pillar = Array.from({ length: 101 }, (_, i) => i / 100).filter((s) => at(s) > 0 && at(s) < cap * 0.7 && s > 0.3);
    expect(pillar.length / 100).toBeGreaterThan(0.35);
    expect(at(0.85)).toBeGreaterThan(at(0.55));
    // The capstone rounds in toward the pillar: narrower and narrower from its rim down.
    expect(at(0.42)).toBeLessThan(at(0.32));
    // Flat side up: the flat top is level, the highest part of the stone, and drawn as its own pale face.
    const lid = painted(g, '#FFFFFF'), ys = pts.filter((_, k) => lid(k)).map((q) => q[1]);
    expect(Math.min(...ys)).toBeCloseTo(top, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(tall * 0.2);
    g.dispose();
  });

  it('sets them in two parallel rows, stone facing stone, whole and clear of every palm on phones and iPads', () => {
    const places = worldPropKinds('w6').find((k) => k.name === 'latte')!.places(), size = LATTE_SET.pairs * 2;
    expect(places.length % size).toBe(0);
    for (let i = 0; i < places.length; i += size) {
      const back = places.slice(i, i + LATTE_SET.pairs), front = places.slice(i + LATTE_SET.pairs, i + size);
      expect(new Set(back.map((p) => p.y)).size).toBe(1);
      expect(new Set(front.map((p) => p.y)).size).toBe(1);
      expect(front[0].y).toBeGreaterThan(back[0].y);
      expect(front.map((p) => p.x)).toEqual(back.map((p) => p.x));
    }
    for (const d of [...DEVICES, ...MORE]) stand('w6', d, (w, prop) => {
      const latte = prop('latte'), view = clear(w), palms = boxes(inside(w).crowns);
      const seen = boxes({ mesh: latte }).filter((b) => within(b, view) && !palms.some((c) => overlap(b, c)));
      expect(seen.length, d.label).toBeGreaterThanOrEqual(size);
      // The set at the top of the playfield is whole by itself: the sets at the sides never make up for a cut-off row.
      const middle = seen.filter((b) => b.x0 > 0 && b.x1 < 360 && b.y0 < 200);
      expect(middle.length, `${d.label}: the set at the top`).toBe(size);
      // And none, anywhere, is cut by the edge of the screen or stands under a palm: it is wholly in sight, or out of it.
      const shown = boxes({ mesh: latte }).filter((b) => b.x1 > view.x0 && b.x0 < view.x1);
      expect(shown.filter((b) => !within(b, view)), `${d.label}: cut off`).toEqual([]);
      expect(shown.filter((b) => palms.some((c) => overlap(b, c))), `${d.label}: under a palm`).toEqual([]);
      // A set shows all ten stones or none, and a screen on its side shows the two at its sides as well.
      expect(latte.count % size, d.label).toBe(0);
      if (d.w > d.h * 1.3) expect(latte.count, d.label).toBe(size * 3);
    });
  });
});

describe('World 4: breadfruit on the ridge', () => {
  it('shows at least two whole trees\' fruit under the bar on every size, with no palm over them', () => {
    for (const d of DEVICES) stand('w4', d, (w, prop) => {
      const trees = prop('breadfruit'), fruit = painted(trees.geometry, BREADFRUIT_GREEN), view = clear(w), palms = boxes(inside(w).crowns);
      // Each fruit is one round ball of the fruit's green: the front ones of every tree hang lowest, across the near side of its crown.
      let whole = 0;
      for (let i = 0; i < trees.count; i++) {
        const b = drawn(trees, i, fruit), low = { ...b, y0: b.y0 + (b.y1 - b.y0) * 0.6 };
        if (within(low, view) && !palms.some((c) => overlap(drawn(trees, i), c))) whole++;
      }
      expect(whole, d.label).toBeGreaterThanOrEqual(2);
    });
  });

  it('looks nothing like Coconut Cove: breadfruit, not coconut palms, across the top, over red earth', () => {
    const top = (world: GroveWorldId) => {
      let n = 0;
      stand(world, DEVICES[0], (w) => { n = boxes(inside(w).crowns).filter((b) => b.x1 > 0 && b.x0 < 360 && b.y0 < 0).length; });
      return n;
    };
    expect(top('w1')).toBeGreaterThanOrEqual(3);
    expect(top('w4')).toBe(0);
    for (const t of timesOfDay) {
      const red = (world: GroveWorldId) => { const c = new Color(groveLookOf(world).skies[t].groveFloor); return c.r / c.g; };
      expect(red('w4'), t).toBeGreaterThan(red('w1') * 1.4);
    }
  });

  it('never stands a palm and a breadfruit tree in one place while Endless eases in or out', () => {
    const w = new GroveWorld(defaultLook, { worlds: ['w3', 'w4', 'w5'] });
    for (const [from, to] of [['w3', 'w4'], ['w4', 'w5']] as const) for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      w.update(frame(DEVICES[1], { scenery: { from, to, t } }));
      const trees = inside(w).props.batches().find((b) => b.name === 'w4.breadfruit')!.mesh.count;
      const palms = boxes(inside(w).crowns).filter((b) => b.x1 > 0 && b.x0 < 360 && b.y0 < 0).length;
      expect(Math.min(trees, palms), `${from}→${to} ${t}`).toBe(0);
    }
    w.dispose();
  });
});

describe('World 5: rain in the Rain Garden', () => {
  const rainAt = (w: GroveWorld) => inside(w).gardenRain.mesh.visible ? inside(w).gardenRain.mesh.count : 0;
  it('makes the map note true under a clear Home sky, in that world only, and leaves the Home\'s own weather to it', () => {
    expect(palmWorldNote('w5', new Set(['w5']))).toMatch(/^Rain on the leaves\./);
    for (const world of GROVE_WORLDS) {
      const w = new GroveWorld(defaultLook, { world });
      for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
        w.update(frame(DEVICES[1], { atmosphere: { timeOfDay, weather } }));
        expect(rainAt(w), `${world} ${timeOfDay}/${weather}`).toBe(world === 'w5' && weather === 'clear' ? GROVE_POOLS.gardenRain : 0);
        expect(inside(w).weather.mesh.count).toBe(weather === 'clear' ? 0 : GROVE_POOLS.weather);
      }
      w.dispose();
    }
    // Lighter than the Home's rain.
    expect(GROVE_POOLS.gardenRain).toBeLessThan(GROVE_POOLS.weather);
  });

  it('falls, holds still under Reduce Motion, and comes and goes with the world in Endless', () => {
    const w = new GroveWorld(defaultLook, { worlds: ['w4', 'w5'] });
    const at = (clock: number, reducedMotion: boolean, t = 1) => {
      w.update(frame(DEVICES[1], { clock, reducedMotion, scenery: { from: 'w4', to: 'w5', t } }));
      return Array.from(inside(w).gardenRain.mesh.instanceMatrix.array.slice(0, 16 * 10));
    };
    expect(at(1, false)).not.toEqual(at(1.05, false));
    expect(at(1, true)).toEqual(at(9, true));
    expect([0, 0.25, 0.5, 1].map((t) => { at(1, true, t); return rainAt(w); })).toEqual([0, 0.25, 0.5, 1].map((t) => t * GROVE_POOLS.gardenRain));
    w.dispose();
  });
});

describe('cloud shadows and bubbles', () => {
  it('fades a cloud\'s shadow out softly to nothing, wider than it is tall, with no green stain in it', () => {
    const built = driftShadowGeometry(), g = built.index ? built.toNonIndexed() : built, p = g.getAttribute('position'), c = g.getAttribute('color');
    const w = new Color(c.getX(0), c.getY(0), c.getZ(0));
    expect(w.g, 'a shade, not a green or brown stain').toBeLessThanOrEqual(Math.min(w.r, w.b));
    let edge = 0, steepest = 0;
    for (let i = 0; i < p.count; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const j = i + a, k = i + b, A = c.getW(j), B = c.getW(k);
      const step = Math.abs(A - B) / Math.hypot(p.getX(j) - p.getX(k), p.getZ(j) - p.getZ(k));
      steepest = Math.max(steepest, step);
      if (Math.min(A, B) === 0) edge = Math.max(edge, step);
    }
    // Where the shade starts it rises gently: no line to see on the sand.
    expect(edge).toBeLessThan(1.6);
    expect(steepest).toBeLessThan(2.8);
    let x = 0, z = 0;
    for (let k = 0; k < p.count; k++) if (c.getW(k) > 0.1) { x = Math.max(x, Math.abs(p.getX(k))); z = Math.max(z, Math.abs(p.getZ(k))); }
    expect(x).toBeGreaterThan(z * 1.15);
    g.dispose();
  });

  it('outlines every power-up bubble at 3:1 or more on every world\'s lit sand, under every sky and weather', () => {
    // The see-through shell stops where the outline begins, so nothing washes the outline pale.
    const shell = bubbleShellGeometry(), glint = bubbleGlintGeometry(), q = new Vector3();
    shell.computeBoundingSphere();
    const edge = painted(glint, GROVE_ACTORS.bubbleEdge), p = glint.getAttribute('position');
    let inner = Infinity, outer = 0;
    for (let k = 0; k < p.count; k++) if (edge(k)) { const r = q.fromBufferAttribute(p, k).length(); inner = Math.min(inner, r); outer = Math.max(outer, r); }
    expect(inner).toBeGreaterThanOrEqual(shell.boundingSphere!.radius - 1e-3);
    expect(outer).toBeCloseTo(BUBBLE_RADIUS, 3);
    expect(outer - inner).toBeGreaterThan(1.5);
    shell.dispose(); glint.dispose();
    for (const world of GROVE_WORLDS) {
      const w = new GroveWorld(defaultLook, { world });
      for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
        const atmosphere = { timeOfDay, weather };
        w.update(frame(DEVICES[1], { atmosphere }));
        const sand = lit(rgb(resolveGroveLook(atmosphere, groveLookOf(world)).sky.sand), lightOn(w.scene));
        expect(contrast(rgb(GROVE_ACTORS.bubbleEdge), sand), `${world} ${timeOfDay}/${weather}`).toBeGreaterThanOrEqual(3);
      }
      w.dispose();
    }
  });

  it('keeps the Leaf Repair frond a deep green inside its bubble on Breezy Palms\' pale sand', () => {
    const w = new GroveWorld(defaultLook, { world: 'w2' });
    w.update(frame(DEVICES[1]));
    const light = lightOn(w.scene), mat = inside(w).bubbleMat, veil: Rgb = [mat.color.r, mat.color.g, mat.color.b];
    /** A colour seen through the shell, mixed the way the screen mixes it (in sRGB). */
    const through = (c: Rgb): Rgb => {
      const s = new Color(...c).convertLinearToSRGB(), v = new Color(...veil).convertLinearToSRGB();
      const m = s.lerp(v, mat.opacity).convertSRGBToLinear();
      return [m.r, m.g, m.b];
    };
    const g = emeraldFrondGeometry(), deep = painted(g, GROVE_ACTORS.emeraldFrond);
    expect(Array.from({ length: g.getAttribute('position').count }, (_, k) => deep(k)).filter(Boolean).length).toBeGreaterThan(0);
    const sand = through(lit(rgb(resolveGroveLook(undefined, groveLookOf('w2')).sky.sand), light));
    for (const tone of [GROVE_ACTORS.emeraldFrond, GROVE_ACTORS.emeraldFrondLight]) expect(contrast(through(lit(rgb(tone), light)), sand), tone).toBeGreaterThanOrEqual(3);
    g.dispose();
    w.dispose();
  });
});
