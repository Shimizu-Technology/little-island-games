/**
 * The grove drawn from the rules' view (spec: "Scene seam"). `groveFrameOf` is pure: it turns what the
 * rules say into the plain frame PP1.05's grove draws. `PatrolStage` owns one grove for one round and frees
 * all of it with the round.
 */
import type { WebGLRenderer } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { PatrolView } from '../patrol/view';
import type { GroveBeetle, GrovePowerUp, GroveSceneFrame, GroveShield } from '../three/frame';
import { GroveWorld } from '../three/GroveWorld';
import type { LauncherDesignId } from '../three/launcher';
import type { CheerReason } from '../three/stance';
import type { StageFx } from './effects';
import { stageInsets } from './framing';
import { sceneryAt, type SceneryBlend, type SceneryWorld } from './scenery';

/** A stage given no worlds plays in Coconut Cove. */
const COVE: readonly SceneryWorld[] = ['w1'];

export type StageView = {
  /** The board's size in points. */
  width: number;
  height: number;
  /** Where the board's framing starts below its top: the header's `overlayTop`. */
  overlayTop: number;
  /** Seconds of drawn play, for sway, glows and the cheer. */
  clock: number;
  reducedMotion: boolean;
  cheer: { reason: CheerReason; t: number } | null;
  atmosphere?: Atmosphere;
  launcher: LauncherDesignId;
  /** The world whose scenery shows, or the ease between two (play/scenery.ts); the grove keeps its own when absent. */
  scenery?: SceneryBlend;
  /** Hit flashes, sparkles, rustles, the dip and the clear beat's glide (effects.ts); none when absent. */
  fx?: StageFx;
};

/** The ending beat: the beetles wiggle and flutter up off the top of the grove (to y = -160) over its 1.0 s. */
export const FLUTTER_TO = -160;

export function groveFrameOf(v: PatrolView, o: StageView): GroveSceneFrame {
  const beetles: GroveBeetle[] = [];
  const fx = o.fx;
  // The ending beat: every beetle wiggles (held straight under Reduce Motion) and flutters up off the top.
  const ending = v.beat?.kind === 'ending' && !v.beat.queued ? v.beat.progress : null;
  for (const b of v.beetles) {
    const armored = b.kind === 'armored';
    let x = b.x, y = b.y;
    if (ending !== null) {
      y = b.y + (FLUTTER_TO - b.y) * ending * ending;
      if (!o.reducedMotion) x = b.x + 7 * Math.sin(ending * Math.PI * 8 + b.id);
    }
    beetles.push({
      x, y,
      kind: b.kind === 'beetle' ? 'standard' : b.kind,
      ...(b.telegraph !== null ? { telegraph: b.telegraph } : {}),
      ...(fx?.flashes.has(b.id) ? { flash: true } : {}),
      // Armor turns cracked gold on its first hit, with a pip bar of the hits it still needs.
      ...(armored && b.hp < b.maxHp ? { cracked: true, pips: { on: b.hp, of: b.maxHp } } : {}),
      ...(b.netted !== null ? { netted: b.netted } : {}),
    });
  }
  const bubbles = fx?.glide ?? v.bubbles;
  const powerUps: GrovePowerUp[] = bubbles.map((p) => ({ x: p.x, y: p.y, kind: p.kind === 'twin' ? 'twin-toss' : 'leaf-repair' }));
  const shields: GroveShield[] = v.shields.map((s, i) => ({
    wear: Math.max(0, Math.min(3, s.bumps)) as 0 | 1 | 2 | 3,
    gap: s.gap,
    ...(fx && fx.rustle[i] !== null && fx.rustle[i] !== undefined ? { rustle: fx.rustle[i]! } : {}),
  }));
  const glow = v.glow.left && v.glow.right ? 'both' : v.glow.left ? 'left' : v.glow.right ? 'right' : null;
  return {
    islander: { x: v.islander.x, cheer: o.cheer, dip: fx?.dip ?? null, sit: v.beat?.kind === 'ending' ? (v.beat.queued ? 0 : v.beat.progress) : null },
    bursts: fx?.bursts ?? [],
    twinToss: v.twin !== null,
    beetles,
    husks: v.husks,
    powerUps,
    shields,
    breezeShield: v.breeze !== null,
    swoopGlow: glow,
    width: o.width,
    height: o.height,
    insets: stageInsets(o.overlayTop),
    clock: o.clock,
    reducedMotion: o.reducedMotion,
    atmosphere: o.atmosphere,
    launcher: o.launcher,
    ...(o.scenery ? { scenery: o.scenery } : {}),
  };
}

export class PatrolStage {
  readonly grove: GroveWorld;
  /** The worlds the round may show, the first its start (a level's own world, or Endless's cycle). */
  private readonly worlds: readonly SceneryWorld[];
  constructor(look: IslanderLook, o: { launcher: LauncherDesignId; atmosphere?: Atmosphere; worlds?: readonly SceneryWorld[] }) {
    this.worlds = o.worlds ?? COVE;
    this.grove = new GroveWorld(look, { launcher: o.launcher, atmosphere: o.atmosphere, world: this.worlds[0], worlds: this.worlds });
  }
  /** Draws the round's view; the scenery follows the round's wave through its worlds unless `o` names one. */
  update(v: PatrolView, o: StageView) {
    this.grove.update(groveFrameOf(v, { ...o, scenery: o.scenery ?? sceneryAt(v, this.worlds) }));
  }
  render(renderer: WebGLRenderer) {
    this.grove.render(renderer);
  }
  dispose() {
    this.grove.dispose();
  }
}
