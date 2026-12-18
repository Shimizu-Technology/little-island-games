/**
 * The 3D Number Grove drawn from its rules' view (spec: Number Grove). `numberGroveFrameOf` is pure: it turns
 * the view into the plain frame PP1.05's grove draws, with no dive, telegraph, power-up, breeze or swoop glow.
 * Three friendly beetles hover, the right one glows gold when Help is asked or Helper is on, and a netted one
 * floats up wrapped in its net. `NumberGroveStage` owns one grove for one round and frees all of it with the round.
 */
import type { WebGLRenderer } from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { GroveView } from '../patrol/numberGrove';
import type { GroveBeetle, GroveBurst, GroveSceneFrame } from '../three/frame';
import { GroveWorld } from '../three/GroveWorld';
import type { LauncherDesignId } from '../three/launcher';
import { stageInsets } from './framing';
import type { StageView } from './scene';

/** The grove's own effects for Number Grove: the sparkle ring of a net, and nothing else. */
export type GroveStageView = Omit<StageView, 'fx'> & { bursts?: GroveBurst[] };

export function numberGroveFrameOf(v: GroveView, o: GroveStageView): GroveSceneFrame {
  const beetles: GroveBeetle[] = v.beetles.map((b) => ({
    x: b.x,
    y: b.y,
    kind: 'standard',
    ...(b.mode === 'net' ? { netted: b.progress } : {}),
    ...(b.glow ? { glow: true } : {}),
  }));
  return {
    islander: { x: v.islander, cheer: o.cheer, dip: null, sit: null },
    bursts: o.bursts ?? [],
    twinToss: false,
    beetles,
    husks: v.husk ? [{ x: v.husk.x, y: v.husk.y }] : [],
    powerUps: [],
    // The leaf shields stand whole along the beach: nothing in Number Grove ever reaches them.
    shields: [{ wear: 3 }, { wear: 3 }, { wear: 3 }],
    breezeShield: false,
    swoopGlow: null,
    width: o.width,
    height: o.height,
    insets: stageInsets(o.overlayTop),
    clock: o.clock,
    reducedMotion: o.reducedMotion,
    atmosphere: o.atmosphere,
    launcher: o.launcher,
  };
}

export class NumberGroveStage {
  readonly grove: GroveWorld;
  constructor(look: IslanderLook, o: { launcher: LauncherDesignId; atmosphere?: StageView['atmosphere'] }) {
    this.grove = new GroveWorld(look, { launcher: o.launcher, atmosphere: o.atmosphere });
  }
  update(v: GroveView, o: GroveStageView) {
    this.grove.update(numberGroveFrameOf(v, o));
  }
  render(renderer: WebGLRenderer) {
    this.grove.render(renderer);
  }
  dispose() {
    this.grove.dispose();
  }
}
