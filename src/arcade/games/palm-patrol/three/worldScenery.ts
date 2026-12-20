import type { BufferGeometry, Object3D } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import { finish, makeBatch, push, reset, type Batch } from './batches';
import type { GroveWorldId } from './look';
import { SIN_EL } from './view';
import { CROWN_SWAY, palmGivesWay, worldPropKinds, type PropKind, type PropPlace } from './worldPieces';

/**
 * Each world's own pieces in the grove, and the scenery's ease from one world to the next (spec: Endless,
 * "Scenery cycles to the next world palette every 4 waves"). Drawing only: nothing here is read by the rules.
 */

/** `t` of the way from one world's scenery to the next: 0 is all `from`, 1 is all `to`. */
export type GroveScenery = { readonly from: GroveWorldId; readonly to: GroveWorldId; readonly t: number };

/** How much of a world is in the scenery now, 0 to 1. */
export const shareIn = (b: GroveScenery, world: GroveWorldId) => (b.from === world ? 1 - b.t : 0) + (b.to === world ? b.t : 0);

/**
 * How big a world's own pieces stand now, 0 to 1. The pieces of the world eased from shrink away over the
 * first half of the ease and the next world's grow over the second half, so one world's pieces at most are
 * drawn at once and every ease stays within the frame budget.
 */
export const propShareIn = (b: GroveScenery, world: GroveWorldId) => {
  if (b.from === b.to) return b.from === world ? 1 : 0;
  if (b.from === world) return Math.max(0, 1 - 2 * b.t);
  return b.to === world ? Math.max(0, 2 * b.t - 1) : 0;
};

/** How far the palm crowns toss in the breeze, eased with the scenery. */
export const crownSwayOf = (b: GroveScenery) => CROWN_SWAY[b.from] * (1 - b.t) + CROWN_SWAY[b.to] * b.t;

/**
 * How big a palm stands now, 0 to 1, by the x its crown hangs at: none where a world's own pieces stand. Like those
 * pieces, the palms of the world eased from sink away over the first half and the next world's grow over the second,
 * so a palm and the tree or stone that takes its place never stand there together.
 */
export function palmStandsIn(b: GroveScenery, crownX: number, stands: 'top' | 'side'): number {
  const from = palmGivesWay(b.from, crownX, stands) ? 0 : 1, to = palmGivesWay(b.to, crownX, stands) ? 0 : 1;
  return from === to ? from : b.t < 0.5 ? from * (1 - 2 * b.t) : to * (2 * b.t - 1);
}

type Built = { readonly kind: PropKind; readonly batch: Batch; readonly places: readonly PropPlace[] };

/**
 * The pieces of every world a round may show, built once per world and kept for the round. A world's pieces
 * grow out of the sand as its share of the scenery rises and sink back as it falls, so an ease between two
 * worlds never pops a piece in or out.
 */
export class WorldProps {
  private readonly built = new Map<GroveWorldId, Built[]>();
  private readonly all: Batch[] = [];
  readonly geometries: BufferGeometry[] = [];

  constructor(private readonly parent: Object3D, private readonly materials: SceneMaterials) {}

  /** Build a world's pieces now (each round builds the worlds it may show before it starts). */
  ensure(world: GroveWorldId): readonly Built[] {
    let b = this.built.get(world);
    if (!b) {
      b = worldPropKinds(world).map(kind => {
        const g = kind.build();
        this.geometries.push(g);
        const places = kind.places();
        const batch = makeBatch(`${world}.${kind.name}`, this.parent, g, kind.material === 'glow' ? this.materials.glow : this.materials.lit, places.length, kind.renderOrder);
        this.all.push(batch);
        return { kind, batch, places };
      });
      this.built.set(world, b);
    }
    return b;
  }

  /** Every batch built so far. */
  batches(): readonly Batch[] {
    return this.all;
  }

  /** Place this frame's pieces for the scenery now, skipping every piece out of view, and every set the screen's sides would cut. */
  place(scenery: GroveScenery, inView: (x0: number, x1: number, y0: number, y1: number) => boolean, across: { viewLeft: number; viewRight: number }, clock: number, reducedMotion: boolean): void {
    for (const b of this.all) reset(b);
    const worlds = scenery.from === scenery.to ? [scenery.from] : [scenery.from, scenery.to];
    for (const world of worlds) {
      const share = propShareIn(scenery, world);
      if (share <= 1e-4) continue;
      for (const { kind, batch, places } of this.ensure(world)) {
        for (const p of places) {
          if (p.set && (p.set[0] < across.viewLeft || p.set[1] > across.viewRight)) continue;
          const reach = kind.reach * p.s;
          if (!inView(p.x - reach, p.x + reach, p.y - reach, p.y + reach)) continue;
          const t = reducedMotion ? 0 : clock;
          let x = p.x, rz = 0, ry = p.ry, s = p.s * share;
          if (kind.motion === 'sway') rz = -0.06 - 0.05 * Math.sin(t * 1.3 + p.phase);
          if (kind.motion === 'bob') { x += 14 * Math.sin(t * 0.18 + p.phase); ry += 0.05 * Math.sin(t * 0.9 + p.phase); rz = 0.04 * Math.sin(t * 1.1 + p.phase); }
          if (kind.motion === 'flicker') s *= 1 + 0.06 * Math.sin(t * 7 + p.phase);
          push(batch, x, kind.lift, p.y / SIN_EL, 0, ry, rz, s);
        }
      }
    }
    for (const b of this.all) finish(b);
  }
}

/**
 * Eases the painted scenery (sand, sea, the planted strip, palm trunks and crowns, young palms) from one
 * world's colours to the next. The two worlds' pieces share every vertex, so the ease mixes each vertex's
 * colour in place: no geometry is rebuilt while it runs, and every frame moves on smoothly from the last.
 */
export class SceneryMixer {
  private from: Float32Array[] | null = null;
  private to: Float32Array[] | null = null;
  /** The world (and sky) the `to` colours were built for. */
  private toKey: string | null = null;

  /** True while it holds the colours of `key` to ease toward. */
  holds(key: string): boolean {
    return this.toKey === key;
  }

  /**
   * Mix the targets `t` of the way to the colours `build` gives for `key`. The targets' own colours, as built
   * for the world eased from, are kept the first time and every later frame mixes from them.
   */
  mix(targets: readonly BufferGeometry[], key: string, build: () => Float32Array[], t: number): void {
    if (!this.from || this.from.length !== targets.length) this.from = targets.map(g => Float32Array.from(colours(g)));
    if (this.toKey !== key || !this.to) { this.to = build(); this.toKey = key; }
    targets.forEach((g, i) => {
      const a = this.from![i], b = this.to![i], out = colours(g);
      // Pieces with a different vertex count can't be mixed: they switch halfway (none does today).
      if (a.length !== b.length || out.length !== a.length) { if (out.length === (t < 0.5 ? a : b).length) out.set(t < 0.5 ? a : b); }
      else for (let k = 0; k < out.length; k++) out[k] = a[k] + (b[k] - a[k]) * t;
      g.getAttribute('color').needsUpdate = true;
    });
  }

  /** The ease is over: the targets show the `to` colours in full, and those become the colours eased from next. */
  settle(targets: readonly BufferGeometry[]): void {
    if (this.to && this.to.length === targets.length) targets.forEach((g, i) => { const out = colours(g); if (out.length === this.to![i].length) { out.set(this.to![i]); g.getAttribute('color').needsUpdate = true; } });
    this.from = this.to;
    this.to = null;
    this.toKey = null;
  }

  /** Put the colours eased from back, and forget the ease (it was turned back, or the pieces are rebuilt). */
  restore(targets: readonly BufferGeometry[]): void {
    if (this.from && this.toKey && this.from.length === targets.length) targets.forEach((g, i) => { const out = colours(g); if (out.length === this.from![i].length) { out.set(this.from![i]); g.getAttribute('color').needsUpdate = true; } });
    this.forget();
  }

  /** The targets were rebuilt from scratch: nothing kept applies to them any more. */
  forget(): void {
    this.from = null;
    this.to = null;
    this.toKey = null;
  }
}

const colours = (g: BufferGeometry) => g.getAttribute('color').array as Float32Array;
