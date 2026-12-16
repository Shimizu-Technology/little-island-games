import { Group, Mesh, type BufferGeometry } from 'three';
import type { OutfitId } from '../../../progress';
import { resolveRunnerOutfit } from '../skiaTrackDraw';
import { ball, box, capsule, cone, cyl, lit, merge, paint } from './paint';
import { CircleGeometry } from 'three';
import { shadowMat } from './paint';

/**
 * Kai, the Islander, as a jointed low-poly rig seen from behind. Every limb hangs from a real
 * joint (hip, knee, shoulder, elbow), so the run cycle reads at any speed. Units are metres;
 * Kai stands 1.55 m to the top of the hair, feet at y = 0, facing -z.
 */
export type KaiRig = {
  root: Group; body: Group; hips: Group; spine: Group; head: Group;
  thighL: Group; shinL: Group; thighR: Group; shinR: Group;
  armL: Group; foreL: Group; armR: Group; foreR: Group;
  kite: Group; shadow: Mesh;
};

const joint = (parent: Group, x: number, y: number, z: number) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };
const part = (parent: Group, geo: BufferGeometry) => { const m = new Mesh(geo, lit); parent.add(m); return m; };

export function buildKai(outfit: OutfitId): KaiRig {
  const c = resolveRunnerOutfit(outfit);
  const root = new Group(), body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, .78, 0);
  part(hips, merge([box(.36, .2, .22, [0, -.02, 0], c.shorts)]));
  const spine = joint(hips, 0, .06, 0);
  part(spine, merge([
    // Torso, shirt hem and a small backpack: the back is what the player sees all run.
    box(.38, .4, .22, [0, .22, 0], c.shirt), box(.4, .06, .24, [0, .03, 0], c.shirtShade),
    box(.28, .3, .12, [0, .24, .16], c.bandana), box(.24, .07, .13, [0, .38, .16], c.trim),
    box(.05, .3, .04, [-.11, .24, .1], c.shirtShade), box(.05, .3, .04, [.11, .24, .1], c.shirtShade),
  ]));
  const head = joint(spine, 0, .5, 0);
  const hat = c.hat === 'sunhat'
    ? [cyl(.3, .3, .03, [0, .2, 0], c.trim, 14), cyl(.15, .17, .12, [0, .27, 0], c.bandana, 12)]
    : c.hat === 'goggles' ? [box(.3, .06, .05, [0, .14, .13], c.bandana), ball(.05, [-.08, .14, .16], '#9FD8F2', 6), ball(.05, [.08, .14, .16], '#9FD8F2', 6)] : [];
  part(head, merge([
    cyl(.06, .07, .08, [0, .0, 0], c.skinShade, 8),
    ball(.2, [0, .16, 0], c.skin, 14, [1, 1.02, .98]),
    ball(.205, [0, .2, .02], c.hair, 14, [1.02, .9, 1.02]),
    ball(.045, [-.2, .15, 0], c.skin, 6), ball(.045, [.2, .15, 0], c.skin, 6),
    // Bandana band and its two tails flying behind.
    cyl(.207, .207, .05, [0, .22, 0], c.bandana, 14),
    box(.05, .14, .03, [-.05, .17, .22], c.bandana, [.5, 0, .2]), box(.05, .12, .03, [.04, .15, .22], c.bandana, [.7, 0, -.2]),
    ...hat,
  ]));
  const limb = (parent: Group, len: number, r: number, color: string, end?: BufferGeometry) =>
    part(parent, merge([capsule(r, len - r * 2, [0, -len / 2, 0], color), ...(end ? [end] : [])]));
  const leg = (side: number) => {
    const thigh = joint(hips, side * .1, -.05, 0);
    limb(thigh, .36, .075, c.shorts);
    const shin = joint(thigh, 0, -.34, 0);
    limb(shin, .38, .06, c.skin, merge([box(.13, .09, .25, [0, -.38, -.04], c.shoe), box(.135, .03, .26, [0, -.425, -.04], c.trim)]));
    return { thigh, shin };
  };
  const arm = (side: number) => {
    const upper = joint(spine, side * .23, .4, 0);
    limb(upper, .26, .055, c.shirt);
    const fore = joint(upper, 0, -.25, 0);
    limb(fore, .26, .048, c.skin, ball(.06, [0, -.27, 0], c.skin, 8));
    return { upper, fore };
  };
  const L = leg(-1), R = leg(1), AL = arm(-1), AR = arm(1);
  // Kite Glide: a diamond kite overhead, held by both hands.
  const kite = joint(root, 0, 2.3, .2);
  part(kite, merge([
    paint(new CircleGeometry(.62, 4).rotateZ(Math.PI / 4).scale(.8, 1.15, 1).rotateX(-.35), c.kiteA),
    box(.04, 1.3, .03, [0, 0, .01], c.kiteB, [-.35, 0, 0]), box(.9, .04, .03, [0, .05, .02], c.kiteB, [-.35, 0, 0]),
    cone(.05, .5, [0, -.95, .3], c.kiteB, 4, [-.6, 0, 0]),
  ]));
  kite.visible = false;
  const shadow = new Mesh(new CircleGeometry(.42, 18).rotateX(-Math.PI / 2), shadowMat);
  shadow.renderOrder = -1;
  root.add(shadow);
  return { root, body, hips, spine, head, thighL: L.thigh, shinL: L.shin, thighR: R.thigh, shinR: R.shin, armL: AL.upper, foreL: AL.fore, armR: AR.upper, foreR: AR.fore, kite, shadow };
}

export type KaiPose = {
  /** Gait phase in radians, advanced by distance so feet never skate. */
  phase: number;
  /** -1..1 lean into a lane change. */
  lean: number;
  air: number; vy: number; roll: number; rollAge: number; kite: boolean; crash: number; stumble: number; land: number;
  blink: boolean; heightAboveSupport: number;
};

const S = Math.sin;
/** Pose the rig. All angles in radians; +x rotation swings a limb forward (toward -z). */
export function poseKai(k: KaiRig, p: KaiPose) {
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
  // Contact shadow stays on the support and shrinks as Kai rises.
  const h = Math.max(0, p.heightAboveSupport);
  k.shadow.position.y = .02 - h;
  k.shadow.scale.setScalar(Math.max(.35, 1 - h * .18));
}
