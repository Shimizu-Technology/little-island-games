import { CircleGeometry, ConeGeometry, Group, Mesh, type BufferGeometry } from 'three';
import type { OutfitId } from '../../../progress';
import { KITES, type Kite } from '../kites';
import { buildFor, hairColors, normalizeLook, outfitDefaults, outfitPalettes, shoeColors, skinTones, type IslanderLook } from '../../../../islander/look';
import { garmentFor, toneOf } from '../../../../islander/rig/Clothes';
import { mix } from '../../../../islander/rig/hairArt';
import { ball, box, capsule, cone, cyl, inflate, ink, lit, merge, paint, rbox, shadowMat } from './paint';

/**
 * The player's own Islander as a jointed low-poly rig seen from behind. Every limb hangs from a
 * real joint (hip, knee, shoulder, elbow), so the run cycle reads at any speed. Units are metres;
 * the runner stands about 1.55 m to the top of the hair, feet at y = 0, facing -z.
 */
export type RunnerRig = {
  root: Group; body: Group; hips: Group; spine: Group; head: Group;
  thighL: Group; shinL: Group; thighR: Group; shinR: Group;
  armL: Group; foreL: Group; armR: Group; foreR: Group;
  kite: Group; shadow: Mesh;
};

/** What the 3D rig needs from a saved Islander look: resolved colours and silhouettes. */
export type RunnerStyle = {
  skin: string; skinShade: string; hair: string; hairStyle: IslanderLook['hairStyle']; ears: boolean;
  shirt: string; shirtShade: string; trim: string; sleeve: 'bare' | 'short' | 'long'; sleeveColor: string; hand: string;
  legs: 'bare' | 'shorts' | 'long'; legColor: string; skirt: { color: string; length: number; flare: number } | null;
  shoe: string; shoeStyle: NonNullable<IslanderLook['shoes']>; hat: IslanderLook['hat']; accessory: IslanderLook['accessory']; shoulders: number;
};

const DRESS_LENGTH: Partial<Record<IslanderLook['outfit'], number>> = { 'comet-gown': .5, 'tutu-set': .2, 'jersey-dress': .3 };

export function runnerStyle(input: IslanderLook): RunnerStyle {
  const look = normalizeLook(input), wear = garmentFor(look), build = buildFor(look);
  const colors = look.palette ? outfitPalettes[look.palette] : outfitDefaults[look.outfit];
  const skin = skinTones[look.skinTone], dark = look.skinTone === 'cocoa' || look.skinTone === 'earth';
  const dress = wear.bottom === 'none', long = wear.legs === 'long';
  const sleeve = wear.sleeve === 'none' ? 'bare' : ['long', 'billow', 'bulky'].includes(wear.sleeve) ? 'long' : 'short';
  return {
    skin, skinShade: mix(skin, dark ? '#26110B' : '#A96144', dark ? .3 : .22),
    hair: hairColors[look.hairColor], hairStyle: look.hairStyle,
    ears: !['long-straight', 'long-wavy', 'bob', 'braids'].includes(look.hairStyle),
    shirt: colors.primary, shirtShade: mix(colors.primary, '#1E2A3A', .25), trim: colors.trim,
    sleeve, sleeveColor: toneOf(wear.sleeveTone, colors), hand: wear.sleeve === 'bulky' ? colors.trim : skin,
    legs: long ? 'long' : dress || wear.bottom === 'skirt' ? 'bare' : 'shorts',
    legColor: wear.legTone === 'primary' ? colors.primary : colors.secondary,
    skirt: dress ? { color: wear.top === 'dress-ruffle' ? colors.secondary : colors.primary, length: DRESS_LENGTH[look.outfit] ?? .36, flare: look.outfit === 'tutu-set' ? .36 : .29 }
      : wear.bottom === 'skirt' ? { color: colors.secondary, length: .28, flare: .28 } : null,
    shoe: shoeColors[look.shoeColor ?? 'cream'], shoeStyle: look.shoes ?? 'sneakers',
    hat: look.hat, accessory: look.accessory,
    shoulders: build === 'boy' ? .41 : build === 'girl' ? .35 : .38,
  };
}

const joint = (parent: Group, x: number, y: number, z: number) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };
/** A lit part with its ink outline, so the runner reads as a cartoon against a busy track. */
const part = (parent: Group, geo: BufferGeometry) => { const m = new Mesh(geo, lit); parent.add(m, new Mesh(inflate(geo, .014), ink)); return m; };

/** Hair seen from behind: the cap every style shares, plus what hangs, puffs or spikes from it. */
function hairParts(c: RunnerStyle): BufferGeometry[] {
  const h = c.hair, cap = (scale: [number, number, number] = [1.02, .9, 1.02], y = .2) => ball(.205, [0, y, .02], h, 14, scale);
  switch (c.hairStyle) {
    case 'buzz-cut': return [ball(.203, [0, .19, .01], h, 14, [1, .84, 1])];
    case 'mohawk-fade': return [ball(.203, [0, .19, .01], h, 14, [1, .84, 1]), box(.06, .09, .36, [0, .35, .02], h)];
    case 'short-spiky': return [cap(), ...[-.12, 0, .12].flatMap(x => [cone(.06, .16, [x, .38, .02], h, 5, [-.3, 0, -x * 2]), cone(.055, .14, [x * .8, .31, .16], h, 5, [.9, 0, -x * 2])])];
    case 'curls': return [cap([1.06, .95, 1.06]), ...[[-.15, .3, .1], [0, .36, .1], [.15, .3, .1], [-.18, .14, .1], [0, .2, .19], [.18, .14, .1], [-.09, .06, .17], [.09, .06, .17]].map(p => ball(.085, p as [number, number, number], h, 8))];
    case 'afro-puffs': return [cap(), ball(.13, [-.18, .36, .03], h, 10), ball(.13, [.18, .36, .03], h, 10)];
    case 'top-knot': return [cap(), ball(.1, [0, .42, .04], h, 10)];
    case 'ponytail': return [cap(), ball(.05, [0, .25, .22], c.trim, 8), capsule(.065, .2, [0, .08, .27], h, [.35, 0, 0])];
    case 'pigtails': return [cap(), capsule(.055, .16, [-.2, .1, .1], h, [.2, 0, -.4]), capsule(.055, .16, [.2, .1, .1], h, [.2, 0, .4])];
    case 'braids': return [cap(), capsule(.045, .3, [-.1, -.02, .19], h, [.12, 0, 0]), capsule(.045, .3, [.1, -.02, .19], h, [.12, 0, 0])];
    case 'bob': return [ball(.225, [0, .16, .03], h, 14, [1.05, .95, 1.05])];
    case 'long-straight': return [cap([1.04, .92, 1.04]), box(.36, .44, .08, [0, -.02, .15], h, [.12, 0, 0])];
    // Flatten the hanging hair front to back before moving it behind the head.
    case 'long-wavy': return [cap([1.05, .93, 1.05]), cyl(.17, .22, .46, [0, -.03, 0], h, 10, [.12, 0, 0]).scale(1, 1, .45).translate(0, 0, .14)];
    default: return [cap()];
  }
}

function hatParts(c: RunnerStyle): BufferGeometry[] {
  switch (c.hat) {
    case 'sunhat': return [cyl(.31, .31, .03, [0, .31, 0], c.trim, 16), cyl(.16, .19, .13, [0, .38, 0], c.shirt, 12)];
    case 'woven-sunhat': return [cyl(.32, .32, .03, [0, .31, 0], '#D9B16E', 16), cyl(.16, .19, .13, [0, .38, 0], '#C99B57', 12), cyl(.19, .19, .03, [0, .34, 0], c.shirt, 12)];
    case 'cap': case 'captain-cap': {
      const crown = c.hat === 'captain-cap' ? '#31466B' : c.shirt;
      return [ball(.232, [0, .23, .02], crown, 14, [1, .7, 1]), box(.2, .025, .14, [0, .23, -.25], c.hat === 'captain-cap' ? '#1F2B40' : c.trim), cyl(.233, .233, .03, [0, .23, .02], c.trim, 14)];
    }
    case 'bookworm-beanie': return [ball(.22, [0, .25, .01], c.shirt, 14, [1, .75, 1]), cyl(.222, .222, .06, [0, .2, .01], c.trim, 14), ball(.06, [0, .42, .01], c.trim, 8)];
    case 'flower-crown': return [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i / 8 * Math.PI * 2; return ball(.045, [Math.sin(a) * .19, .3, Math.cos(a) * .19], i % 2 ? '#F49AB5' : '#FFD45E', 6); });
    case 'runner-headband': return [cyl(.212, .212, .05, [0, .24, .01], c.trim, 14), box(.05, .14, .03, [-.05, .2, .22], c.trim, [.5, 0, .2]), box(.05, .12, .03, [.04, .18, .22], c.trim, [.7, 0, -.2])];
    default: return [];
  }
}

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

export function buildRunner(look: IslanderLook, outfit: OutfitId): RunnerRig {
  const c = runnerStyle(look);
  const root = new Group(), body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, .78, 0);
  part(hips, merge([
    rbox(.34, .22, .24, [0, -.02, 0], c.legs === 'bare' ? c.shirt : c.legColor, .08),
    ...(c.skirt ? [cyl(.18, c.skirt.flare, c.skirt.length, [0, .02 - c.skirt.length / 2, 0], c.skirt.color, 14)] : []),
  ]));
  const spine = joint(hips, 0, .06, 0);
  const w = c.shoulders, pack = c.accessory === 'backpack';
  part(spine, merge([
    // Torso and hem: the back is what the player sees all run.
    rbox(w, .44, .25, [0, .22, 0], c.shirt, .1), rbox(w + .02, .07, .26, [0, .03, 0], c.shirtShade, .03),
    ...(pack ? [rbox(.28, .3, .14, [0, .24, .17], c.shirtShade, .05), rbox(.24, .08, .15, [0, .38, .17], c.trim, .03),
      box(.05, .3, .04, [-.11, .24, .1], c.trim), box(.05, .3, .04, [.11, .24, .1], c.trim)] : []),
    ...(c.accessory === 'flower-lei' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const a = i / 10 * Math.PI * 2; return ball(.04, [Math.sin(a) * .13, .43, Math.cos(a) * .1], i % 2 ? '#F49AB5' : '#FFF0A8', 6); }) : []),
    ...(c.accessory === 'checker-scarf' ? [cyl(.12, .13, .07, [0, .43, 0], '#D85F5F', 12), box(.08, .2, .03, [.06, .32, .13], '#D85F5F', [.2, 0, 0])] : []),
  ]));
  const head = joint(spine, 0, .5, 0);
  // A slightly oversized head: cartoon proportions read better small and from behind.
  head.scale.setScalar(1.16);
  const strap = ['glasses', 'reading-glasses', 'safety-goggles'].includes(c.accessory);
  part(head, merge([
    cyl(.06, .07, .08, [0, .0, 0], c.skinShade, 8),
    ball(.2, [0, .16, 0], c.skin, 20, [1, 1.02, .98]),
    ...(c.ears ? [ball(.045, [-.2, .15, 0], c.skin, 6), ball(.045, [.2, .15, 0], c.skin, 6)] : []),
    ...hairParts(c), ...hatParts(c),
    ...(strap ? [cyl(.212, .212, .025, [0, .16, .01], c.accessory === 'safety-goggles' ? '#4F5365' : '#2B2B35', 14)] : []),
    ...(c.accessory === 'coder-headset' ? [cyl(.215, .215, .03, [0, .2, 0], '#3A3F4F', 14, [0, 0, Math.PI / 2]), ball(.06, [-.21, .15, 0], '#3A3F4F', 8), ball(.06, [.21, .15, 0], '#3A3F4F', 8)] : []),
  ]));
  const limb = (parent: Group, len: number, r: number, color: string, end?: BufferGeometry) =>
    part(parent, merge([capsule(r, len - r * 2, [0, -len / 2, 0], color, undefined, 12), ...(end ? [end] : [])]));
  const foot = () => {
    const s = c.shoeStyle;
    if (s === 'sandals' || s === 'flip-flops') return merge([rbox(.11, .07, .22, [0, -.38, -.04], c.skin, .03), rbox(.14, .035, .27, [0, -.425, -.04], c.shoe, .015), box(.115, .02, .04, [0, -.36, -.08], c.shoe)]);
    if (s === 'boots' || s === 'rain-boots') return merge([cyl(.075, .08, .2, [0, -.3, 0], c.shoe, 12), rbox(.14, .1, .27, [0, -.38, -.04], c.shoe, .045), rbox(.145, .035, .28, [0, -.425, -.04], mix(c.shoe, '#1E2A3A', .4), .015)]);
    return merge([rbox(.14, .1, .27, [0, -.38, -.045], c.shoe, .045), rbox(.145, .035, .28, [0, -.425, -.045], c.trim, .015)]);
  };
  const leg = (side: number) => {
    const thigh = joint(hips, side * .1, -.05, 0);
    limb(thigh, .36, .075, c.legs === 'bare' ? c.skin : c.legColor);
    const shin = joint(thigh, 0, -.34, 0);
    limb(shin, .38, .06, c.legs === 'long' ? c.legColor : c.skin, foot());
    return { thigh, shin };
  };
  const arm = (side: number) => {
    const upper = joint(spine, side * (w / 2 + .04), .4, 0);
    limb(upper, .26, .055, c.sleeve === 'bare' ? c.skin : c.sleeve === 'long' ? c.sleeveColor : c.skin,
      c.sleeve === 'short' ? merge([cyl(.074, .066, .13, [0, -.06, 0], c.sleeveColor, 14), ball(.074, [0, .0, 0], c.sleeveColor, 14)]) : undefined);
    const fore = joint(upper, 0, -.25, 0);
    const watch = side > 0 && c.accessory === 'calculator-watch' ? [box(.07, .04, .07, [0, -.2, 0], '#4F5365')] : [];
    part(fore, merge([capsule(.05, .26 - .1, [0, -.13, 0], c.sleeve === 'long' ? c.sleeveColor : c.skin, undefined, 12), ball(.062, [0, -.28, 0], c.hand, 12), ...watch]));
    return { upper, fore };
  };
  const L = leg(-1), R = leg(1), AL = arm(-1), AR = arm(1);
  // Kite Glide: the run's unlocked kite overhead, held by both hands.
  const kite = joint(root, 0, 2.3, .2);
  part(kite, kiteModel(KITES[outfit]));
  kite.visible = false;
  const shadow = new Mesh(new CircleGeometry(.42, 18).rotateX(-Math.PI / 2), shadowMat);
  shadow.renderOrder = -1;
  root.add(shadow);
  return { root, body, hips, spine, head, thighL: L.thigh, shinL: L.shin, thighR: R.thigh, shinR: R.shin, armL: AL.upper, foreL: AL.fore, armR: AR.upper, foreR: AR.fore, kite, shadow };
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
