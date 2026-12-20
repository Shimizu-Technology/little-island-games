import type { BufferGeometry, Object3D } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import { finish, makeBatch, push, reset, type Batch } from './batches';
import type { HarborWorldId } from './look';
import { WATER_Y } from './pieces';
import { COS_PITCH, SIN_PITCH, screenToWorld, type HarborCover, type HarborFraming } from './view';
import { SKY_SWAY, worldPieceKinds, worldSpots, type PieceKind, type PieceSpot } from './worldPieces';

/**
 * Each world's own pieces in the harbor, and the scenery's ease from one world to the next (spec:
 * "Endless scenery"). Drawing only: nothing here is read by the rules.
 */

/** `t` of the way from one world's harbor to the next: 0 is all `from`, 1 is all `to`. */
export type HarborScenery = { readonly from: HarborWorldId; readonly to: HarborWorldId; readonly t: number };

/**
 * How big a world's own pieces stand now, 0 to 1. The pieces of the world eased from shrink away over
 * the first half of the ease and the next world's grow over the second half, so one world's pieces at
 * most are drawn at once and every ease stays within the frame budget.
 */
export function pieceShareIn(b: HarborScenery, world: HarborWorldId): number {
  if (b.from === b.to) return b.from === world ? 1 : 0;
  if (b.from === world) return Math.max(0, 1 - 2 * b.t);
  return b.to === world ? Math.max(0, 2 * b.t - 1) : 0;
}

/** The sky pieces stand just behind the headland, facing the camera. */
const SKY_BEHIND = 6;
const FACE_CAMERA = -Math.atan2(SIN_PITCH, COS_PITCH);

type Built = { readonly world: HarborWorldId; readonly kind: PieceKind; readonly batch: Batch; spots: PieceSpot[] };

/**
 * The pieces of every world a round may show, built once per world and kept for the round. A world's
 * pieces grow as its share of the scenery rises and shrink as it falls, so an ease between two worlds
 * never pops a piece in or out.
 */
export class WorldPieces {
  private readonly built = new Map<HarborWorldId, Built[]>();
  private readonly all: Built[] = [];
  readonly geometries: BufferGeometry[] = [];
  private framing: HarborFraming | null = null;
  private covers: readonly HarborCover[] = [];

  constructor(private readonly parent: Object3D, private readonly materials: SceneMaterials) {}

  /** Build a world's pieces now (a round builds every world it may show before it starts). */
  ensure(world: HarborWorldId): void {
    if (this.built.has(world)) return;
    const spots = this.framing ? worldSpots(this.framing, world, this.covers) : [];
    const list = worldPieceKinds(world).map((kind, i) => {
      const g = kind.build();
      this.geometries.push(g);
      const batch = makeBatch(`${world}.${kind.name}`, this.parent, g, kind.material === 'glow' ? this.materials.glow : this.materials.lit, kind.most, kind.zone === 'sky' ? -1 : 0);
      const b: Built = { world, kind, batch, spots: spots[i] ?? [] };
      this.all.push(b);
      return b;
    });
    this.built.set(world, list);
  }

  /** Every pool built so far. */
  batches(): Batch[] {
    return this.all.map(b => b.batch);
  }

  /** The spots each world's pieces take on this screen, clear of everything the board draws over it (`covers`). */
  layout(f: HarborFraming, covers: readonly HarborCover[] = []): void {
    this.framing = f;
    this.covers = covers;
    for (const [world, list] of this.built) {
      const spots = worldSpots(f, world, covers);
      list.forEach((b, i) => { b.spots = spots[i]; });
    }
  }

  /** Where a world's pieces stand now, for tests: each kind's spots on screen. */
  spotsOf(world: HarborWorldId): { name: string; spots: readonly PieceSpot[] }[] {
    return (this.built.get(world) ?? []).map(b => ({ name: b.kind.name, spots: b.spots }));
  }

  /** Place this frame's pieces for the scenery now. `horizonZ` is the lagoon's far edge (world z). */
  place(scenery: HarborScenery, horizonZ: number, clock: number, still: boolean): void {
    for (const b of this.all) reset(b.batch);
    const f = this.framing;
    if (f) {
      const hx = f.hold.x + f.hold.width / 2, hy = f.hold.y + f.hold.height / 2, c = f.cell;
      for (const world of scenery.from === scenery.to ? [scenery.from] : [scenery.from, scenery.to]) {
        const share = pieceShareIn(scenery, world);
        if (share <= 1e-4) continue;
        for (const { kind, batch, spots } of this.built.get(world) ?? []) {
          for (const p of spots) {
            const t = still ? 0 : clock;
            let s = p.s * share;
            if (kind.motion === 'twinkle' && !still) s *= 0.78 + 0.22 * Math.sin(t * 2.6 + p.phase);
            if (kind.motion === 'spread' && !still) {
              const u = (t * 0.45 + p.phase / (Math.PI * 2)) % 1;
              s *= (0.35 + 0.85 * u) * Math.min(1, (1 - u) / 0.2);
            }
            if (kind.zone === 'sky') {
              const z = horizonZ - SKY_BEHIND;
              // Clouds drift slowly to and fro in the breeze, never further than their own open stretch of sky.
              const sx = kind.motion === 'drift' && !still ? p.x + Math.sin(t * 0.25 + p.phase) * SKY_SWAY * c * p.s : p.x;
              const [x, y] = screenToWorld(f, sx, p.y, z);
              push(batch, x, y, z, FACE_CAMERA, 0, 0, s);
            } else {
              // A water piece floats on the lagoon at the depth its feet are drawn at.
              const up = (hy - p.y) / c, z = (WATER_Y * COS_PITCH - up) / SIN_PITCH, x = (p.x - hx) / c;
              const bob = kind.motion === 'bob' && !still ? Math.sin(t * 1.7 + p.phase) : 0;
              push(batch, x, WATER_Y + 0.04 * bob * s, z, 0, 0, 0.05 * bob, s);
            }
          }
        }
      }
    }
    for (const b of this.all) finish(b.batch);
  }
}
