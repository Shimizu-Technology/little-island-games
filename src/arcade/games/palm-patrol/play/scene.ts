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
};

export function groveFrameOf(v: PatrolView, o: StageView): GroveSceneFrame {
  const beetles: GroveBeetle[] = [];
  // A netted beetle leaves the grove at once; its flash and sparkle mark the catch (effects.ts).
  for (const b of v.beetles) {
    if (b.mode === 'net') continue;
    beetles.push({ x: b.x, y: b.y, kind: b.kind === 'beetle' ? 'standard' : b.kind, ...(b.telegraph !== null ? { telegraph: b.telegraph } : {}) });
  }
  const powerUps: GrovePowerUp[] = v.bubbles.map((p) => ({ x: p.x, y: p.y, kind: p.kind === 'twin' ? 'twin-toss' : 'leaf-repair' }));
  const shields: GroveShield[] = v.shields.map((s) => ({ wear: Math.max(0, Math.min(3, s.bumps)) as 0 | 1 | 2 | 3, gap: s.gap }));
  const glow = v.glow.left && v.glow.right ? 'both' : v.glow.left ? 'left' : v.glow.right ? 'right' : null;
  return {
    islander: { x: v.islander.x, cheer: o.cheer },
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
