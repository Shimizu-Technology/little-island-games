import { CircleGeometry, ConeGeometry, Group, type BufferGeometry } from 'three';
import type { OutfitId } from '../../../progress';
import { KITES, type Kite } from '../kites';
import type { IslanderLook } from '../../../../islander/look';
import { buildIslander, islanderStyle, type IslanderMaterials, type IslanderRig, type IslanderStyle } from '../../../kit3d/islander';
import { box, createMaterials, merge, outlined, paint } from '../../../kit3d/paint';

export type RunnerRig = IslanderRig & { kite: Group };
export type RunnerStyle = IslanderStyle;
export const runnerStyle = islanderStyle;

/** A diamond kite (sail tilted back toward the camera), its spars, pattern and a bowed tail. */
export function kiteModel(k: Kite): BufferGeometry {
  const tilt = -.35, at = (x: number, y: number, z = .02): [number, number, number] => [x, y * Math.cos(tilt), z - y * Math.sin(tilt)];
  const diamond = (r: number, color: string, z: number, sx = .8, sy = 1.15) => paint(new CircleGeometry(r, 4).scale(sx, sy, 1).translate(0, 0, z).rotateX(tilt), color);
  const parts: BufferGeometry[] = [diamond(.62, k.sail, 0), diamond(.62, k.sail, -.005).rotateY(Math.PI)];
  // Stripes span the diamond's width at their height (half-width .496 at the middle, 0 at the tips, .713 up or down).
  if (k.pattern === 'stripes') for (const y of [-.3, 0, .3]) parts.push(box(2 * .496 * (1 - Math.abs(y) / .713), .1, .01, at(0, y, .03), k.trim, [tilt, 0, 0]));
  if (k.pattern === 'halves') parts.push(paint(new CircleGeometry(.62, 2, 0, Math.PI).scale(.8, 1.15, 1).translate(0, 0, .012).rotateX(tilt), k.trim));
  if (k.pattern === 'star') for (let i = 0; i < 5; i++) parts.push(paint(new ConeGeometry(.08, .24, 3).translate(0, .16, 0).rotateZ(-i / 5 * Math.PI * 2).translate(0, .05, .015).rotateX(tilt), k.trim));
  if (k.pattern === 'star') parts.push(paint(new CircleGeometry(.09, 10).translate(0, .05, .016).rotateX(tilt), k.trim));
  parts.push(box(.04, 1.3, .03, [0, 0, .01], k.pattern === 'cross' ? k.trim : '#7A5236', [tilt, 0, 0]), box(.9, .04, .03, at(0, .05), k.pattern === 'cross' ? k.trim : '#7A5236', [tilt, 0, 0]));
  // A tail of bows, alternating colours, trailing down and back.
  parts.push(box(.02, .9, .02, [0, -1.05, .45], '#FFF4DA', [-.6, 0, 0]));
  for (let i = 0; i < 4; i++) parts.push(box(.16, .07, .03, [0, -.78 - i * .2, .33 + i * .13], i % 2 ? k.trim : k.sail, [-.6, 0, .4]), box(.16, .07, .03, [0, -.78 - i * .2, .33 + i * .13], i % 2 ? k.trim : k.sail, [-.6, 0, -.4]));
  return merge(parts);
}

/** Build the shared Islander rig (face off for the rear camera) and attach Lagoon Run's kite outside it. */
export function buildRunner(look: IslanderLook, outfit: OutfitId, materials?: IslanderMaterials): RunnerRig {
  const mats = materials ?? createMaterials({ curved: false });
  const rig = buildIslander(look, { face: false, materials: mats });
  // Kite Glide: the run's unlocked kite overhead, held by both hands.
  const kite = new Group();
  kite.position.set(0, 2.3, .2);
  rig.root.add(kite);
  outlined(kite, kiteModel(KITES[outfit]), mats);
  kite.visible = false;
  return { ...rig, kite };
}

export type RunnerPose = {
  /** Gait phase in radians, advanced by distance so feet never skate. */
  phase: number;
  /** -1..1 lean into a lane change. */
  lean: number;
  air: number; vy: number; roll: number; rollAge: number; kite: boolean; crash: number; stumble: number; land: number;
  blink: boolean; heightAboveSupport: number;
};

const S = Math.sin;
/** Pose the rig. All angles in radians; +x rotation swings a limb forward (toward -z). */
export function poseRunner(k: RunnerRig, p: RunnerPose) {
  const run = S(p.phase), run2 = S(p.phase * 2);
  let hipsY = .78 + Math.abs(S(p.phase)) * .06 - .03, lean = .22, tuck = 0;
  const legSwing = .95, armSwing = .9;
  let tl = run * legSwing, tr = -run * legSwing;
  let sl = Math.max(0, -S(p.phase - .9)) * 1.5 + .25, sr = Math.max(0, S(p.phase - .9)) * 1.5 + .25;
  let al = -run * armSwing, ar = run * armSwing, fl = -1.25 - run * .25, fr = -1.25 + run * .25;
  let armOut = .12, bodyRoll = 0;
  if (p.air > 0 && !p.kite) {
    // Airborne: knees up into a tuck at the apex, arms up and out for balance.
    tuck = Math.max(0, Math.min(1, 1 - Math.abs(p.vy) / 7));
    tl = -.4 - tuck * 1.1; tr = .35 - tuck * .9; sl = .6 + tuck * 1.6; sr = 1.1 + tuck * 1.2;
    al = -2.3 + tuck * .4; ar = .4; fl = -.5; fr = -1; armOut = .5; lean = .1 + tuck * .25;
  }
  let ball = 0;
  if (p.roll > 0) {
    // Roll: tuck into a tight ball (knees to chest, arms hugging shins) and tumble forward
    // around the ball's own centre, so the silhouette stays low and round from behind.
    const age = p.rollAge, curl = Math.min(1, age / .07);
    ball = curl; hipsY = .78 - .38 * curl; lean = .2 + curl * 1.25;
    tl = -2.4 * curl; tr = -2.4 * curl; sl = 2.6 * curl; sr = 2.6 * curl;
    al = -.6 * curl; ar = -.6 * curl; fl = -1.9; fr = -1.9; armOut = .05;
    bodyRoll = -Math.min(1, age / .5) * Math.PI * 2 * curl;
  }
  if (p.kite) {
    hipsY = .82; lean = -.05; tl = -.2 + S(p.phase * .3) * .1; tr = .3; sl = .5; sr = .9;
    al = -2.9; ar = -2.9; fl = 0; fr = 0; armOut = .15;
  }
  if (p.crash > 0) {
    // A short stagger backward, then upright again.
    const c = Math.min(1, p.crash * 3);
    lean = -.35 * c; al = -1.8 * c; ar = -1.6 * c; armOut = .8 * c; tl = .3; tr = -.2;
  }
  const squash = p.land > 0 ? S(Math.min(1, p.land / .13) * Math.PI) * .08 : 0;
  // The whole body spins about the ball centre (0.42 m up) during a roll.
  const pivot = .42 * ball;
  k.body.rotation.set(bodyRoll, 0, 0);
  k.body.position.set(0, pivot - (Math.cos(bodyRoll) * pivot), -Math.sin(bodyRoll) * pivot);
  k.hips.position.y = hipsY - squash;
  k.hips.rotation.set(0, 0, -p.lean * .18);
  k.hips.rotation.y = p.air > 0 || p.roll > 0 ? 0 : run * .12;
  k.spine.rotation.set(lean + p.stumble * .3, p.air > 0 || p.roll > 0 ? 0 : -run * .22, p.lean * .12);
  k.head.rotation.set(-lean * .55 + run2 * .03, 0, -p.lean * .1);
  k.thighL.rotation.set(-tl, 0, 0); k.thighR.rotation.set(-tr, 0, 0);
  k.shinL.rotation.set(sl, 0, 0); k.shinR.rotation.set(sr, 0, 0);
  k.armL.rotation.set(-al, 0, -armOut); k.armR.rotation.set(-ar, 0, armOut);
  k.foreL.rotation.set(fl, 0, 0); k.foreR.rotation.set(fr, 0, 0);
  k.kite.visible = p.kite;
  k.kite.rotation.z = S(p.phase * .25) * .12;
  k.root.visible = !p.blink;
  // Contact shadow stays on the support and shrinks as the runner rises.
  const h = Math.max(0, p.heightAboveSupport);
  k.shadow.position.y = .02 - h;
  k.shadow.scale.setScalar(Math.max(.35, 1 - h * .18));
}
