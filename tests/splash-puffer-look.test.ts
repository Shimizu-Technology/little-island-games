/**
 * splash p2.01 (issue #488): the sleepy puffer fish reads as a fish, and one a child must not cut (spec-fruit-splash "The
 * sleepy puffer fish"), at the phone's size and under every sky. World 2's rule is "look before you swipe", so a child
 * must know it at a glance.
 *
 * - **Its outline.** Seen as the camera sees it, however far it rocks, its outline is not a ball: its spikes, its forked
 *   tail and its fins stand at least 0.15 of its radius past its round body's own outline, ten or more points in all, the
 *   tail fanning out at its back and a fin on top. The puffed, grumpy fish has the same outline. Every point of both stays
 *   within radius 1 (the engine's circle; the cut accuracy is tests/splash-3d-view.test.ts).
 * - **Its face, toward the child.** A big sleeping face (closed eyes each at least 0.28 of its radius across) on its front,
 *   turned toward the viewer; in flight it only rocks on the screen's own axis, no more than PUFFER_ROCK either way, so
 *   its face never turns away. Fruit still tumble. Sliced, the puffed fish rolls back into the sea no more than PUFF_ROLL
 *   either way, its grumpy face upright to within 45° (none under Reduce Motion), on the same sinking path.
 * - **Its colours, under every sky as its lights fall on it:** its dark face at least 3:1 against its cream face; its
 *   spikes at least 15 CIEDE2000 from its back; and for the water, Flip and every fruit's skin, its back or its cream at
 *   least 15 from each (at night every blue is near the night water and Flip, so its cream and its light outline,
 *   tests/splash-lagoon-sky.test.ts, set it apart there).
 *   Basket and weather distances are tests/splash-trial-colours.test.ts's.
 *
 * Planted faults (each fails here): the p1.14 puffer fish, a grey-blue ball with short spikes, fails the outline; a back
 * in the day's deepest water colour fails the colours; a tumbling puffer fish turns its face away; the p1.15 roll of a turn and a half turns the grumpy face upside down.
 */
import { BufferGeometry, ConeGeometry, Euler, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay } from '../src/home/atmosphere';
import { LagoonWorld, PUFF_ROLL_FROM } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { PUFF_SECONDS } from '../src/arcade/games/fruit-splash/play/frame';
import { inflate, merge } from '../src/arcade/kit3d/paint';
import { facets, FLIP_COLOURS, INK, puffedInkGeometry, PUFFER_COLOURS, pufferInkGeometry, PUFFER_CORE, PUFF_ROLL, PUFFER_ROCK, PUFFER_YAW, puffedGeometry, pufferGeometry, SKINS } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES, type SkyId } from '../src/arcade/games/fruit-splash/three/sky';
import { apart, contrast, hexOf, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, whole } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** How far past its round body's outline a point must stand to count, as a share of its radius. */
const STANDS_OUT = 0.15;
/** Points of its outline that stand out: spikes, tail and fins together. */
const POINTS = 10;
/** The least width of each closed eye, as a share of its radius. */
const EYE_ACROSS = 0.28;
const COLOUR_APART = 15, FACE_CONTRAST = 3;
const BIN = 2;
/** The sharpest turn the face's rim may make, in degrees: a smooth oval of many points, no stair steps. */
const SMOOTH_TURN = 15;

/** Every corner, edge middle and face middle of a geometry's triangles: enough points to find its outline. */
function samples(g: BufferGeometry): Vector3[] {
  const geo = g.index ? g.toNonIndexed() : g, p = geo.getAttribute('position'), out: Vector3[] = [];
  for (let t = 0; t + 2 < p.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(p, t + k));
    out.push(a, b, c, a.clone().add(b).multiplyScalar(0.5), b.clone().add(c).multiplyScalar(0.5), c.clone().add(a).multiplyScalar(0.5), a.clone().add(b).add(c).divideScalar(3));
  }
  return out;
}

/** Its outline as the camera sees it (along −z), rocked `rock` on the screen's axis: how far it reaches, every 2°. */
function outline(g: BufferGeometry, rock: number): number[] {
  const bins = Array<number>(360 / BIN).fill(0), c = Math.cos(rock), s = Math.sin(rock);
  for (const v of samples(g)) {
    const x = v.x * c - v.y * s, y = v.x * s + v.y * c;
    const b = Math.floor((((Math.atan2(y, x) * 180) / Math.PI + 360) % 360) / BIN);
    bins[b] = Math.max(bins[b], Math.hypot(x, y));
  }
  return bins;
}

/** Why an outline does not read as a puffer fish; empty when it does. */
function outlineProblems(g: BufferGeometry, rock: number): string[] {
  const bins = outline(g, rock), body = [...bins].sort((a, b) => a - b)[Math.floor(bins.length / 2)], out: string[] = [];
  // Runs of the outline standing out past the body, each with its middle angle and width in degrees.
  const runs: { at: number; width: number }[] = [];
  const up = bins.map(r => r >= body + STANDS_OUT);
  const start = up.findIndex(u => !u);
  if (start < 0) return ['the whole outline stands out: no round body'];
  for (let k = 0, run = -1; k <= bins.length; k++) {
    const i = (start + k) % bins.length, on = k < bins.length && up[i];
    if (on && run < 0) run = k;
    if (!on && run >= 0) { runs.push({ at: (((start + (run + k - 1) / 2) * BIN + BIN / 2) % 360), width: (k - run) * BIN }); run = -1; }
  }
  const rockDeg = (rock * 180) / Math.PI, near = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  if (runs.length < POINTS) out.push(`${runs.length} points stand out past its body, under ${POINTS}`);
  // Its tail: what stands out at its back, its two lobes together, fans out at least 20°.
  if (runs.filter(r => near(r.at, 180 + rockDeg) <= 30).reduce((w, r) => w + r.width, 0) < 20) out.push('no tail fanning out at its back');
  if (!runs.some(r => near(r.at, 105 + rockDeg) <= 20)) out.push('no fin on top');
  return out;
}

type Tri = [Vector3, Vector3, Vector3];
/** The triangles of `g` (skipping any with no area) whose colour is `hex` and whose middles pass `keep`. */
function trianglesOf(g: BufferGeometry, keep: (m: Vector3) => boolean, hex?: string): Tri[] {
  const geo = g.index ? g.toNonIndexed() : g, p = geo.getAttribute('position'), c = geo.getAttribute('color'), want = hex ? rgb(hex) : null, out: Tri[] = [];
  for (let t = 0; t + 2 < p.count; t += 3) {
    if (want && ![0, 1, 2].every(k => Math.abs(c.getComponent(t, k) - want[k]) < 1e-3)) continue;
    const tri = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(p, t + k)) as Tri;
    if (new Vector3().subVectors(tri[2], tri[1]).cross(new Vector3().subVectors(tri[0], tri[1])).lengthSq() < 1e-14) continue;
    if (keep(tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3))) out.push(tri);
  }
  return out;
}
const at = (v: Vector3) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
/** The edges used by just one of `tris`: where the surface they make stops, or has come apart. */
function openEdges(tris: Tri[]): [Vector3, Vector3][] {
  const uses = new Map<string, { n: number; edge: [Vector3, Vector3] }>();
  for (const tri of tris) for (let k = 0; k < 3; k++) {
    const a = tri[k], b = tri[(k + 1) % 3], ka = at(a), kb = at(b);
    if (ka === kb) continue;
    const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`, u = uses.get(id);
    if (u) u.n++; else uses.set(id, { n: 1, edge: [a, b] });
  }
  return [...uses.values()].filter(u => u.n === 1).map(u => u.edge);
}
/** Its cream face patch: the cream triangles on its front, above its cream belly. */
const facePatch = (g: BufferGeometry) => trianglesOf(g, m => m.z > 0.3 && m.y > -0.55, PUFFER_COLOURS.belly);
/** The sharpest turn, in degrees, the face's rim makes as the camera sees it: small for a smooth oval, 90° at a stair step. */
function sharpestTurn(face: Tri[]): number {
  const joins = new Map<string, { v: Vector3; ends: Vector3[] }>();
  const join = (u: Vector3, v: Vector3) => (joins.get(at(u)) ?? joins.set(at(u), { v: u, ends: [] }).get(at(u))!).ends.push(v);
  for (const [a, b] of openEdges(face)) { join(a, b); join(b, a); }
  let most = 0;
  for (const { v, ends } of joins.values()) {
    if (ends.length !== 2) return 180;
    const d1 = new Vector2(v.x - ends[0].x, v.y - ends[0].y), d2 = new Vector2(ends[1].x - v.x, ends[1].y - v.y);
    most = Math.max(most, (Math.acos(Math.max(-1, Math.min(1, d1.dot(d2) / (d1.length() * d2.length())))) * 180) / Math.PI);
  }
  return most;
}
/** Its face patch's outline on the screen (x, y): the convex hull of its points. */
function hull(face: Tri[]): Vector2[] {
  const pts = face.flat().map(v => new Vector2(v.x, v.y)).sort((a, b) => a.x - b.x || a.y - b.y), cross = (o: Vector2, a: Vector2, b: Vector2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Vector2[]) => list.reduce<Vector2[]>((h, p) => { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); return h; }, []);
  const lower = half(pts), upper = half([...pts].reverse());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
/** The points of its spikes, on the camera's side, that the camera sees on its face. */
function spikesOnFace(g: BufferGeometry): Vector3[] {
  const rim = hull(facePatch(g)), on = (v: Vector3) => rim.every((a, i) => { const b = rim[(i + 1) % rim.length]; return (b.x - a.x) * (v.y - a.y) - (b.y - a.y) * (v.x - a.x) > 0; });
  return [PUFFER_COLOURS.spike, PUFFER_COLOURS.spikeLow].flatMap(hex => painted(g, hex)).filter(v => v.z > 0 && on(v));
}

/** The p1.14 puffer fish: a grey-blue ball of 0.92 with short spikes and a small tail cone (the planted fault). */
function oldPuffer(): BufferGeometry {
  const parts: BufferGeometry[] = [facets(new SphereGeometry(0.92, 16, 12), (_x, y) => (y < -0.3 ? '#C9D8E2' : '#6F8FA6'))];
  const up = new Vector3(0, 1, 0), dir = new Vector3(), turn = new Quaternion();
  for (const [lat, n] of [[-0.45, 6], [0.1, 8], [0.6, 6]] as const) for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + lat;
    dir.set(Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)).normalize();
    parts.push(facets(new ConeGeometry(0.07, 0.12, 5).translate(0, 0.93, 0).applyQuaternion(turn.setFromUnitVectors(up, dir)), () => '#4E6E86'));
  }
  for (const x of [-0.3, 0.3]) parts.push(facets(new TorusGeometry(0.11, 0.025, 4, 8, Math.PI).rotateZ(Math.PI).translate(x, 0.22, 0.85), () => '#22323D'));
  parts.push(facets(new ConeGeometry(0.2, 0.12, 4).rotateZ(Math.PI / 2).translate(-0.92, 0, 0), () => '#5A7B93'));
  return merge(parts);
}

/** The points of a geometry painted one colour. */
function painted(g: BufferGeometry, hex: string): Vector3[] {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), want = rgb(hex), out: Vector3[] = [];
  for (let i = 0; i < p.count; i++) if ([0, 1, 2].every(k => Math.abs(c.getComponent(i, k) - want[k]) < 1e-3)) out.push(new Vector3().fromBufferAttribute(p, i));
  return out;
}

/** Why a puffer fish's colours do not stand apart under a sky; empty when they do. Its colours are lit facing the camera. */
function colourProblems(world: LagoonWorld, sky: SkyId, colours: typeof PUFFER_COLOURS): string[] {
  world.update({ ...frameOn(viewOf(devices[2])), sky });
  const light = lightOn(world.scene, [0, 0, 1]), on = (hex: string) => lit(hex, light), L = LAGOON_SKIES[sky], out: string[] = [];
  const back = on(colours.back), cream = on(colours.belly);
  const face = contrast(on(colours.face), on(colours.belly));
  if (face < FACE_CONTRAST) out.push(`${sky}: its face ${face.toFixed(2)}:1 against its cream face`);
  const spikes = apart(on(colours.spike), back);
  if (spikes < COLOUR_APART) out.push(`${sky}: its spikes ${spikes.toFixed(1)} from its back`);
  const tint = rgb(L.flip), flip = (hex: string) => rgb(hex).map((v, i) => v * tint[i]) as unknown as Rgb;
  const others: [string, Rgb][] = [
    ...L.water.map(([at, hex]) => [`the water at ${at}`, rgb(hex)] as [string, Rgb]),
    ...Object.entries(FLIP_COLOURS).filter(([k]) => k !== 'eye' && k !== 'glint').map(([k, hex]) => [`Flip's ${k}`, flip(hex)] as [string, Rgb]),
    ...SKINS.map((hex, k) => [`fruit ${k}`, on(hex)] as [string, Rgb]),
  ];
  // Its two tones together: for each colour it could be taken for, its back or its cream stands apart from it. (At night
  // every blue is near the night water and Flip, so there its cream face and belly, and its light outline, set it apart.)
  for (const [name, c] of others) {
    const d = Math.max(apart(back, c), apart(cream, c));
    if (d < COLOUR_APART) out.push(`${sky}: its back and cream both within ${d.toFixed(1)} of ${name}`);
  }
  return out;
}

const ROCKS = [-PUFFER_ROCK, -PUFFER_ROCK / 2, 0, PUFFER_ROCK / 2, PUFFER_ROCK];

describe('the sleepy puffer fish reads as a fish', () => {
  it('its outline: spikes, a fanned tail and a top fin standing out past its round body, however it rocks, whole and puffed', () => {
    expect(PUFFER_CORE).toBeLessThanOrEqual(0.75);
    for (const [name, g] of [['sleepy', pufferGeometry()], ['puffed', puffedGeometry()]] as const) {
      for (const rock of ROCKS) expect(outlineProblems(g, rock), `${name}, rocked ${rock}`).toEqual([]);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i), p.getY(i), p.getZ(i)), name).toBeLessThanOrEqual(1 + 1e-6);
      g.dispose();
    }
  });

  it('planted fault: the p1.14 puffer fish, a ball with short spikes, fails the outline', () => {
    const problems = outlineProblems(oldPuffer(), 0);
    expect(problems.some(p => /points stand out/.test(p))).toBe(true);
    expect(problems).toContain('no tail fanning out at its back');
  });

  it('its big sleeping face is on its front, toward the viewer, and the puffed fish is the same fish', () => {
    const g = pufferGeometry(), face = painted(g, PUFFER_COLOURS.face);
    expect(face.length).toBeGreaterThan(0);
    // The face looks toward the camera (+z), turned no more than its 3/4 turn.
    const toward = face.reduce((s, v) => s.add(v), new Vector3()).normalize();
    expect(toward.z).toBeGreaterThan(Math.cos(PUFFER_YAW + 0.15));
    for (const v of face) expect(v.z, 'every point of its face is on its front').toBeGreaterThan(0.4);
    // Two closed eyes, each wide: split the face's upper points (the eyes) either side of its middle.
    const eyes = face.filter(v => v.y > 0.05), mid = eyes.reduce((s, v) => s + v.x, 0) / eyes.length;
    for (const side of [eyes.filter(v => v.x < mid), eyes.filter(v => v.x >= mid)]) {
      const xs = side.map(v => v.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(EYE_ACROSS);
    }
    // The puffed fish has the same body colours: back, belly, spikes and fins.
    const puffed = puffedGeometry();
    for (const hex of [PUFFER_COLOURS.back, PUFFER_COLOURS.belly, PUFFER_COLOURS.spike, PUFFER_COLOURS.fin]) {
      expect(painted(g, hex).length, `sleepy ${hex}`).toBeGreaterThan(0);
      expect(painted(puffed, hex).length, `puffed ${hex}`).toBeGreaterThan(0);
    }
    g.dispose(); puffed.dispose();
  });

  it('in flight it only rocks, no more than PUFFER_ROCK either way, so its face never turns away; fruit still tumble', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    const spins = Array.from({ length: 40 }, (_, k) => k * 1.7 - 30);
    for (const spin of spins) {
      world.update(frameOn(v, { objects: [whole(1, 0, -0.2, 0.5, 0.08, 'puffer', 0, spin), whole(2, 0, 0.2, 0.5, 0.12, 'fruit', 0, spin)] }));
      const puffer = world.whole[0].lit.rotation, fruit = world.whole[1].lit.rotation;
      expect([puffer.x, puffer.y]).toEqual([0, 0]);
      expect(Math.abs(puffer.z)).toBeLessThanOrEqual(PUFFER_ROCK + 1e-9);
      expect(world.whole[0].ink.rotation.z).toBe(puffer.z);
      if (Math.abs(spin) > 0.5) expect(fruit.y).not.toBe(0);
    }
    // Planted fault: the fruit's tumble on a puffer fish turns its face away from the camera at some spin.
    const g = pufferGeometry(), face = painted(g, PUFFER_COLOURS.face), toward = face.reduce((s, p) => s.add(p), new Vector3()).normalize();
    const away = spins.some(spin => toward.clone().applyEuler(new Euler(0.3, spin * 0.6, spin)).z < 0.3);
    expect(away).toBe(true);
    g.dispose();
    world.dispose();
  });

  it('sliced, it rolls back into the sea no more than PUFF_ROLL either way, its grumpy face upright to within 45°; under Reduce Motion it does not roll', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    // The puffed face's own up: from its frown to its open eyes.
    const g = puffedGeometry(), centre = (ps: Vector3[]) => ps.reduce((s, p) => s.add(p), new Vector3()).divideScalar(ps.length);
    const up = centre(painted(g, '#F4F8FA')).sub(centre(painted(g, PUFFER_COLOURS.face).filter(p => p.y < 0)));
    const tilt = (turn: number) => Math.abs(Math.atan2(up.clone().applyEuler(new Euler(0, 0, turn)).x, up.clone().applyEuler(new Euler(0, 0, turn)).y));
    // Its turn toward the viewer leans the drawn face a little even unrolled.
    expect(tilt(0)).toBeLessThan(0.12);
    const ages = Array.from({ length: 17 }, (_, k) => (k / 16) * (PUFF_SECONDS - 1e-3));
    let most = 0;
    for (const x of [-0.3, 0.3]) for (const age of ages) {
      const puffs = [{ x, y: 0.5, age }];
      world.update({ ...frameOn(v), puffs });
      const slot = world.puffs[0], at = slot.lit.position.clone(), turn = slot.lit.rotation.z;
      expect([slot.lit.rotation.x, slot.lit.rotation.y]).toEqual([0, 0]);
      expect(slot.ink.rotation.z).toBe(turn);
      expect(Math.abs(turn)).toBeLessThanOrEqual(PUFF_ROLL + 1e-9);
      expect(tilt(turn)).toBeLessThanOrEqual(Math.PI / 4 + 1e-6);
      most = Math.max(most, Math.abs(turn));
      // Under Reduce Motion: the same sink, no roll.
      world.update({ ...frameOn(v), puffs, reduced: true });
      expect(world.puffs[0].lit.rotation.z).toBe(0);
      expect(world.puffs[0].lit.position.distanceTo(at)).toBeLessThan(1e-9);
    }
    expect(most).toBeGreaterThan(PUFF_ROLL * 0.9);
    // Planted fault: the p1.15 roll, a turn and a half, turns its grumpy face upside down.
    expect(ages.some(age => tilt(Math.PI * 1.5 * Math.max(0, Math.min(1, (age - PUFF_ROLL_FROM) / (PUFF_SECONDS - PUFF_ROLL_FROM)))) > Math.PI / 4)).toBe(true);
    g.dispose();
    world.dispose();
  });

  it.each(timesOfDay)('%s: its face against its cream, its spikes against its back, and its back against the water, Flip and every fruit', sky => {
    const world = new LagoonWorld(defaultLook);
    expect(colourProblems(world, sky as SkyId, PUFFER_COLOURS)).toEqual([]);
    world.dispose();
  });

  it('its cream face has a smooth oval edge, whole and puffed; planted fault: a face cut from a sphere\'s triangles is stair-stepped', () => {
    for (const g of [pufferGeometry(), puffedGeometry()]) {
      const face = facePatch(g);
      expect(face.length).toBeGreaterThan(100);
      expect(sharpestTurn(face)).toBeLessThanOrEqual(SMOOTH_TURN);
      g.dispose();
    }
    // The round-3 face: the triangles of a coarse sphere cap whose middles fall inside the oval, so its edge steps.
    const cap = new SphereGeometry(PUFFER_CORE + 0.004, 36, 26, Math.PI / 2 - 0.8, 1.6, 0.85, 1.25);
    const stepped = facets(cap, (x, y, z) => (z > 0.4 && Math.hypot(x / 0.44, (y - 0.04) / 0.36) < 1 ? PUFFER_COLOURS.belly : '#000000'));
    expect(sharpestTurn(facePatch(stepped))).toBeGreaterThan(SMOOTH_TURN);
    stepped.dispose();
  });

  it('no spike stands on its face as the camera sees it, whole and puffed; planted fault: a spike on its forehead', () => {
    for (const g of [pufferGeometry(), puffedGeometry()]) {
      expect(spikesOnFace(g)).toEqual([]);
      g.dispose();
    }
    const dir = new Vector3(-0.2, 0.62, 0.76).normalize(), length = 0.99 - (PUFFER_CORE - 0.04);
    const spike = facets(new ConeGeometry(0.13, length, 6).translate(0, PUFFER_CORE - 0.04 + length / 2, 0).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir)).rotateY(PUFFER_YAW), () => PUFFER_COLOURS.spike);
    const faulty = merge([pufferGeometry(), spike]);
    expect(spikesOnFace(faulty).length).toBeGreaterThan(0);
    faulty.dispose();
  });

  it('its ink outline hugs it, whole and puffed: a closed skin with no face come loose; planted fault: each face pushed out on its own', () => {
    for (const [ink, lit] of [[pufferInkGeometry(), pufferGeometry()], [puffedInkGeometry(), puffedGeometry()]]) {
      expect(openEdges(trianglesOf(ink, () => true))).toEqual([]);
      // Every point of the ink within INK of the fish's own reach, so the hit circle is unchanged.
      ink.computeBoundingSphere();
      lit.computeBoundingSphere();
      expect(Math.max(...samples(ink).map(v => v.length()))).toBeLessThanOrEqual(1 + INK + 1e-6);
      ink.dispose(); lit.dispose();
    }
    // The round-3 outline: kit3d's inflate pushes each face out along its own normal, so spikes and fins open into slivers.
    const g = pufferGeometry(), loose = inflate(g, INK);
    expect(openEdges(trianglesOf(loose, () => true)).length).toBeGreaterThan(50);
    g.dispose(); loose.dispose();
  });

  it('planted fault: a fish painted so that, as the day lights it, back and cream alike are the day\'s deepest water fails the colours', () => {
    const world = new LagoonWorld(defaultLook);
    world.update({ ...frameOn(viewOf(devices[2])), sky: 'day' });
    const light = lightOn(world.scene, [0, 0, 1]), deep = rgb(LAGOON_SKIES.day.water[LAGOON_SKIES.day.water.length - 1][1]);
    const water = hexOf(deep.map((v, i) => Math.min(1, v / light[i])) as unknown as Rgb);
    expect(colourProblems(world, 'day', { ...PUFFER_COLOURS, back: water, belly: water } as unknown as typeof PUFFER_COLOURS).some(p => /within .* of the water/.test(p))).toBe(true);
    world.dispose();
  });
});
