import { CircleGeometry, Color, Group, Mesh, MeshLambertMaterial, TorusGeometry, type BufferGeometry, type Material } from 'three';
import { cyl, merge, paint, type SceneMaterials } from '../../../kit3d/paint';
import type { FlightSlot } from './frame';
import { WORLD_H } from './view';

export type FlightRingIndex = 0 | 1 | 2;

/** The rings slot's own field in the scene frame (#194, Number Canopy). */
export type FlightRingsExtra = {
  /** Where the three rings stand along the flight (H). */
  readonly x: number;
  /** The number on each ring, top to bottom as `heights`. */
  readonly numbers: readonly [number, number, number];
  /** Ring centres (H). */
  readonly heights: readonly [number, number, number];
  /** The ring the glider is heading for, or null when nothing is chosen yet. */
  readonly chosen: FlightRingIndex | null;
  /** The ring flown through and whether it was right (a wrong ring pops gently), or null. */
  readonly result?: { readonly index: FlightRingIndex; readonly right: boolean; readonly clock: number } | null;
};

/** Slot for Number Canopy's three answer rings (p2.10), isolated from the forest. */
export type FlightRingsSlot = FlightSlot<FlightRingsExtra>;

export function createEmptyRingsSlot(_materials: SceneMaterials): FlightRingsSlot {
  const root = new Group();
  root.name = 'flight-rings-slot';
  return {
    root,
    update() {},
    dispose() {
      root.clear();
    },
  };
}

/** A ring's outer radius in H, as the rules lay them out (flight/canopy.ts, RING_RADIUS). */
export const RING_OUTER_H = 0.1;
const OUTER = RING_OUTER_H * WORLD_H;
const TUBE = 0.13;
/** Each ring has its own rim colour, and its place says which it is: colour is never the only cue. */
const RIMS = ['#F2B441', '#E8735A', '#5BB8A6'] as const;
const FACE = '#FFF4DA';
const INK = '#173D3A';
const HALO = '#FFE27A';
const RIGHT = '#7DDC8A';
/**
 * In the raised forest (A2, #465) each ring's face takes this much of its own colour as light of its own, on top of the
 * scene's: the raised key light comes lower and more from the side, so a face toward the child takes less of it than
 * under today's light, and the number on its face would read a little less clearly. With it, the number keeps at least
 * today's contrast under every Home sky (tests/flight-ride-canopy.test.ts measures it).
 */
export const RAISED_FACE_LIGHT = 0.16;
/** Seconds a new question's rings take to grow in, a right ring to glow and fade, and a wrong ring's pop. */
export const RING_GROW_SECONDS = 0.35;
export const RING_POP_SECONDS = 0.45;

/** Stroke digits on a 1 × 2 box, y up: rounded tubes that read at a distance, with no 2D canvas. */
const STROKES: Record<string, readonly (readonly [number, number, number, number])[]> = {
  '0': [[0, 0, 1, 0], [1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 0]],
  '1': [[0.5, 0, 0.5, 2], [0.2, 1.7, 0.5, 2]],
  '2': [[0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]],
  '3': [[0, 2, 1, 2], [1, 2, 1, 0], [0, 1, 1, 1], [0, 0, 1, 0]],
  '4': [[0, 2, 0, 1], [0, 1, 1, 1], [1, 2, 1, 0]],
  '5': [[1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]],
  '6': [[1, 2, 0, 2], [0, 2, 0, 0], [0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1]],
  '7': [[0, 2, 1, 2], [1, 2, 0.4, 0]],
  '8': [[0, 0, 1, 0], [1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 0], [0, 1, 1, 1]],
  '9': [[1, 0, 1, 2], [1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1], [1, 0, 0, 0]],
};
/** A digit's width and height in world units, and the space between two digits. */
const DIGIT_W = 0.42;
const DIGIT_H = 0.84;
const DIGIT_GAP = 0.2;
function digitGeometry(ch: string): BufferGeometry {
  const parts = STROKES[ch].map(([x1, y1, x2, y2]) => {
    const ax = (x1 - 0.5) * DIGIT_W, ay = (y1 / 2 - 0.5) * DIGIT_H, bx = (x2 - 0.5) * DIGIT_W, by = (y2 / 2 - 0.5) * DIGIT_H, len = Math.hypot(bx - ax, by - ay);
    return cyl(0.075, 0.075, len + 0.15, [(ax + bx) / 2, (ay + by) / 2, 0], INK, 6, [0, 0, -Math.atan2(bx - ax, by - ay)]);
  });
  return merge(parts);
}

type RingParts = { group: Group; rim: Mesh; halo: Mesh; digits: [Mesh, Mesh] };

/**
 * Number Canopy's three rings (p2.10): hoops facing the child, one above another, each with its number
 * on a pale face. The chosen ring wears a gold halo; a right ring glows as the glider flies through; a
 * wrong one pops gently (a still halo under Reduce Motion). Every geometry is built once; a new question
 * only swaps which digit each number shows, so nothing is allocated per frame.
 */
export function createRingsSlot(materials: SceneMaterials): FlightRingsSlot {
  return ringsSlot(materials, false);
}

/**
 * The same rings in the raised forest (A2, #465): drawn and timed exactly as `createRingsSlot`'s, with each face lit a
 * little from within (`RAISED_FACE_LIGHT`) so the raised light never lowers the number's contrast.
 */
export function createRaisedRingsSlot(materials: SceneMaterials): FlightRingsSlot {
  return ringsSlot(materials, true);
}

function ringsSlot(materials: SceneMaterials, raised: boolean): FlightRingsSlot {
  const root = new Group();
  root.name = 'flight-rings';
  root.visible = false;
  const geometries: BufferGeometry[] = [];
  const own = <G extends BufferGeometry>(g: G) => (geometries.push(g), g);
  const ownMaterials: Material[] = [];
  const faceMaterial = raised
    ? (ownMaterials[0] = new MeshLambertMaterial({ vertexColors: true, emissive: new Color(FACE), emissiveIntensity: RAISED_FACE_LIGHT }))
    : materials.lit;
  const digitGeos = Object.fromEntries(Object.keys(STROKES).map((d) => [d, own(digitGeometry(d))])) as Record<string, BufferGeometry>;
  const face = own(paint(new CircleGeometry(OUTER - TUBE, 28), FACE));
  const haloGeo = own(paint(new TorusGeometry(OUTER + TUBE * 1.2, TUBE * 0.7, 8, 36), HALO));
  const rightHaloGeo = own(paint(new TorusGeometry(OUTER + TUBE * 1.2, TUBE * 0.7, 8, 36), RIGHT));
  const rims = RIMS.map((c) => own(paint(new TorusGeometry(OUTER - TUBE / 2, TUBE, 10, 40), c)));
  const rings: RingParts[] = [0, 1, 2].map((i) => {
    const group = new Group();
    group.name = `flight-ring-${i}`;
    const rim = new Mesh(rims[i], materials.lit);
    const faceMesh = new Mesh(face, faceMaterial);
    faceMesh.position.z = -0.12;
    const halo = new Mesh(haloGeo, materials.glow);
    halo.position.z = -0.04;
    halo.visible = false;
    const digits: [Mesh, Mesh] = [new Mesh(digitGeos['0'], materials.lit), new Mesh(digitGeos['0'], materials.lit)];
    for (const d of digits) d.position.z = -0.02;
    group.add(faceMesh, rim, halo, ...digits);
    root.add(group);
    return { group, rim, halo, digits };
  });

  let shownKey = '';
  let grownAt = 0;
  let clock = 0;
  const show = (parts: RingParts, n: number) => {
    const text = String(Math.max(0, Math.floor(n)));
    const [a, b] = parts.digits;
    if (text.length === 1) {
      a.geometry = digitGeos[text];
      a.position.x = 0;
      b.visible = false;
    } else {
      const step = (DIGIT_W + DIGIT_GAP) / 2;
      a.geometry = digitGeos[text[0]];
      a.position.x = -step;
      b.geometry = digitGeos[text[text.length - 1]];
      b.position.x = step;
      b.visible = true;
    }
  };

  return {
    root,
    update({ extra, step, frame }) {
      if (!extra) {
        root.visible = false;
        return;
      }
      root.visible = true;
      clock += step;
      const reduced = frame.reducedMotion;
      const key = `${extra.x}|${extra.numbers.join(',')}`;
      if (key !== shownKey) {
        shownKey = key;
        grownAt = clock;
        rings.forEach((r, i) => show(r, extra.numbers[i]));
      }
      const grow = reduced ? 1 : Math.min(1, (clock - grownAt) / RING_GROW_SECONDS);
      const grown = 0.6 + 0.4 * (1 - (1 - grow) * (1 - grow));
      for (let i = 0; i < 3; i++) {
        const r = rings[i];
        r.group.position.set(extra.x * WORLD_H, extra.heights[i] * WORLD_H, 0);
        const result = extra.result && extra.result.index === i ? extra.result : null;
        let scale = grown;
        r.halo.visible = extra.chosen === i;
        r.halo.geometry = haloGeo;
        if (result && result.right) {
          r.halo.visible = true;
          r.halo.geometry = rightHaloGeo;
          if (!reduced) scale *= 1 + 0.12 * Math.min(1, result.clock / RING_POP_SECONDS);
        } else if (result) {
          // A gentle pop: the ring swells a little and settles while the glider drifts back.
          const u = Math.min(1, result.clock / RING_POP_SECONDS);
          if (!reduced) scale *= 1 + 0.18 * Math.sin(Math.PI * u);
          r.halo.visible = reduced || u < 1;
        }
        r.group.scale.setScalar(scale);
      }
    },
    dispose() {
      root.clear();
      for (const g of geometries) g.dispose();
      for (const m of ownMaterials) m.dispose();
    },
  };
}
