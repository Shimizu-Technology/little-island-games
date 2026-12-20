import { Group, Mesh, type BufferGeometry } from 'three';
import { buildFor, hairColors, normalizeLook, outfitDefaults, outfitPalettes, shoeColors, skinTones, type IslanderLook } from '../../islander/look';
import { garmentFor, toneOf } from '../../islander/rig/Clothes';
import { mix } from '../../islander/rig/hairArt';
import { ball, box, capsule, cone, contactShadow, contactShadowDisc, cyl, merge, outlined, rbox, type SceneMaterials } from './paint';

/**
 * The player's own Islander as a jointed low-poly rig. Every limb hangs from a real joint
 * (hip, knee, shoulder, elbow), so game-specific poses (running, hopping, turning) work from
 * outside the rig. Units are metres; the Islander stands about 1.55 m tall, feet at y = 0,
 * facing -z. Games attach their own props (such as Lagoon Run's kite) to the exposed joints.
 */
export type IslanderRig = {
  root: Group; body: Group; hips: Group; spine: Group; head: Group;
  thighL: Group; shinL: Group; thighR: Group; shinR: Group;
  armL: Group; foreL: Group; armR: Group; foreR: Group;
  shadow: Mesh;
  /** Free every geometry this rig built, but not the scene's materials or props a game attached. */
  dispose(): void;
};

export type IslanderMaterials = Pick<SceneMaterials, 'lit' | 'ink' | 'shadow'>;

export type IslanderOptions = {
  /** Render the front face (eyes, brows, smile, lashes, cheeks, freckles, glasses). Off for rear-only cameras. */
  face?: boolean;
  /** The scene's materials, so the rig shares shader state and horizon bend with it. */
  materials: IslanderMaterials;
};

/** What the 3D rig needs from a saved Islander look: resolved colours and silhouettes. */
export type IslanderStyle = {
  skin: string; skinShade: string; darkSkin: boolean;
  hair: string; hairStyle: IslanderLook['hairStyle']; ears: boolean;
  shirt: string; shirtShade: string; trim: string;
  sleeve: 'bare' | 'short' | 'long'; sleeveColor: string; hand: string;
  legs: 'bare' | 'shorts' | 'long'; legColor: string;
  skirt: { color: string; length: number; flare: number } | null;
  shoe: string; shoeStyle: NonNullable<IslanderLook['shoes']>;
  hat: IslanderLook['hat']; accessory: IslanderLook['accessory'];
  shoulders: number;
  brows: NonNullable<IslanderLook['brows']>;
  lashes: boolean;
  freckles: boolean;
  cheeks: 'none' | 'soft' | 'rosy';
};

const DRESS_LENGTH: Partial<Record<IslanderLook['outfit'], number>> = { 'comet-gown': .5, 'tutu-set': .2, 'jersey-dress': .3 };

export function islanderStyle(input: IslanderLook): IslanderStyle {
  const look = normalizeLook(input), wear = garmentFor(look), build = buildFor(look);
  const colors = look.palette ? outfitPalettes[look.palette] : outfitDefaults[look.outfit];
  const skin = skinTones[look.skinTone], dark = look.skinTone === 'cocoa' || look.skinTone === 'earth';
  const dress = wear.bottom === 'none', long = wear.legs === 'long';
  const sleeve = wear.sleeve === 'none' ? 'bare' : ['long', 'billow', 'bulky'].includes(wear.sleeve) ? 'long' : 'short';
  return {
    skin, skinShade: mix(skin, dark ? '#26110B' : '#A96144', dark ? .3 : .22), darkSkin: dark,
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
    brows: look.brows ?? 'soft',
    lashes: look.lashes === 'lashes' || (look.lashes === undefined && look.presentation === 'girl'),
    freckles: look.freckles === 'freckles',
    cheeks: look.cheeks === 'none' ? 'none' : look.cheeks === 'rosy' ? 'rosy' : 'soft',
  };
}

const joint = (parent: Group, x: number, y: number, z: number) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };

// Head ellipsoid geometry constants (center at y = .16, facing -z).
const HEAD_RX = .2, HEAD_RY = .204, HEAD_RZ = .196, HEAD_CY = .16;

function faceAt(x: number, y: number, out = .004): [number, number, number] {
  const dx = x / HEAD_RX, dy = (y - HEAD_CY) / HEAD_RY;
  const z = -HEAD_RZ * Math.sqrt(Math.max(.02, 1 - dx * dx - dy * dy));
  const nx = x / (HEAD_RX * HEAD_RX), ny = (y - HEAD_CY) / (HEAD_RY * HEAD_RY), nz = z / (HEAD_RZ * HEAD_RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return [x + nx / len * out, y + ny / len * out, z + nz / len * out];
}

function faceTilt(x: number, y: number): [number, number, number] {
  const dx = x / HEAD_RX, dy = (y - HEAD_CY) / HEAD_RY;
  const z = -HEAD_RZ * Math.sqrt(Math.max(.02, 1 - dx * dx - dy * dy));
  const nx = x / (HEAD_RX * HEAD_RX), ny = (y - HEAD_CY) / (HEAD_RY * HEAD_RY), nz = z / (HEAD_RZ * HEAD_RZ);
  return [Math.atan2(ny, Math.hypot(nx, nz)), -Math.atan2(nx, -nz), 0];
}

/** A flattened ellipsoid patch laid tangent to the head surface at (x, y). */
function facePatch(rx: number, ry: number, depth: number, x: number, y: number, out: number, color: string, seg = 10): BufferGeometry {
  const g = ball(1, [0, 0, 0], color, seg, [rx, ry, depth]);
  const [px, py, pz] = faceTilt(x, y);
  g.rotateX(px); g.rotateY(py); g.rotateZ(pz);
  const [tx, ty, tz] = faceAt(x, y, out);
  g.translate(tx, ty, tz);
  return g;
}

/** Connect 3D points with rounded tube segments so brows, lids, lashes, smile and glasses read cleanly. */
function stroke3D(pts: [number, number, number][], r: number, color: string, seg = 6): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < pts.length; i++) {
    parts.push(ball(r, pts[i], color, seg));
    if (i === 0) continue;
    const a = pts[i - 1], b = pts[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) continue;
    const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const g = cyl(r, r, len, [0, 0, 0], color, seg);
    const horiz = Math.hypot(dx, dz);
    g.rotateX(Math.atan2(horiz, dy));
    g.rotateY(Math.atan2(dx, dz));
    g.translate(mid[0], mid[1], mid[2]);
    parts.push(g);
  }
  return parts;
}

/** Build a polyline laid across the head surface at height `out`. */
function faceStroke(pts: [number, number][], r: number, out: number, color: string, seg = 6): BufferGeometry[] {
  return stroke3D(pts.map(([x, y]) => faceAt(x, y, out)), r, color, seg);
}

/** Rotate and translate a group of hat parts together so crowns, bands and brims never clip each other. */
function tiltParts(parts: BufferGeometry[], tiltX: number, y: number, z: number): BufferGeometry[] {
  for (const g of parts) { g.rotateX(tiltX); g.translate(0, y, z); }
  return parts;
}

/** Hair seen from behind (and framed cleanly around the front when `face` is on). */
function hairParts(c: IslanderStyle, face: boolean): BufferGeometry[] {
  const h = c.hair;
  const covered = face && !['none', 'flower-crown', 'runner-headband'].includes(c.hat);
  // Rear-only cap matches Lagoon Run's original geometry bit-for-bit.
  const cap = (scale: [number, number, number] = [1.02, .9, 1.02], y = .2) => ball(.205, [0, y, .02], h, 14, scale);
  // With the face on, seat the cap high and seamless over the crown while keeping the forehead clear down to the brows.
  const frontCap = (scale: [number, number, number] = [1.03, .92, 1.0], y = .208, z = .024) => ball(.208, [0, y, z], h, 14, scale);
  // Soft forehead bangs nestled directly into frontCap above y = .245 (clear of brows and eyes).
  const softBangs = () => covered ? [] : [
    ball(.064, [-.08, .272, -.102], h, 8, [1.25, .82, .88]),
    ball(.068, [0, .28, -.108], h, 8, [1.35, .82, .88]),
    ball(.064, [.08, .272, -.102], h, 8, [1.25, .82, .88]),
  ];
  const sideSwept = () => covered ? [] : [
    ball(.072, [-.046, .278, -.105], h, 8, [1.55, .84, .88]),
    ball(.06, [.074, .276, -.1], h, 8, [1.2, .82, .86]),
  ];

  if (!face) {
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

  switch (c.hairStyle) {
    case 'buzz-cut':
      // Full rounded close-cropped cap over the whole crown with a clean high hairline.
      return [ball(.204, [0, .195, .016], h, 14, [1.01, .92, .98])];
    case 'mohawk-fade':
      return [
        ball(.204, [0, .195, .016], h, 14, [1.01, .92, .98]),
        ...(covered ? [] : [
          // Soft rounded crest along the centerline, stopping cleanly above the forehead.
          rbox(.064, .09, .24, [0, .36, .035], h, .028),
          ball(.042, [0, .385, -.055], h, 8, [.8, 1, 1.1]),
          ball(.042, [0, .365, .14], h, 8, [.8, 1, 1.1]),
        ]),
      ];
    case 'short-spiky':
      return [
        frontCap(),
        ...(covered ? [] : [-.11, 0, .11].flatMap(x => [
          cone(.058, .15, [x, .385, .02], h, 5, [-.25, 0, -x * 2]),
          cone(.055, .14, [x * .8, .315, .16], h, 5, [.9, 0, -x * 2]),
        ])),
      ];
    case 'curls':
      return [
        frontCap([1.05, .93, 1.0], .208, .03),
        ...[
          ...(covered ? [] : [[-.14, .31, .06], [0, .36, .06], [.14, .31, .06], [-.1, .3, -.075], [.1, .3, -.075], [0, .33, -.065]]),
          [-.18, .14, .09], [0, .2, .19], [.18, .14, .09],
          [-.18, .22, -.015], [.18, .22, -.015],
          [-.09, .06, .17], [.09, .06, .17],
        ].map(p => ball(.082, p as [number, number, number], h, 8)),
      ];
    case 'afro-puffs':
      return [
        frontCap(),
        ...(covered
          ? [ball(.1, [-.2, .22, .06], h, 10), ball(.1, [.2, .22, .06], h, 10)]
          : [ball(.13, [-.18, .36, .03], h, 10), ball(.13, [.18, .36, .03], h, 10)]),
      ];
    case 'top-knot':
      return [frontCap(), ...softBangs(), ...(covered ? [] : [ball(.1, [0, .42, .04], h, 10)])];
    case 'ponytail':
      // High and to one side, as in the drawn Islander (src/islander/rig/hairArt.ts): tied behind the head it can't be seen
      // from the front, and the child looks short-haired. Under a hat it is tied lower, clear of the brim.
      // The tail hangs a little behind the ear, so a headband passes in front of it, and ends above the shoulder. It keeps
      // the default look no wider than its arms: Rail Parade sizes the Islander by that width.
      return covered
        ? [frontCap(), ball(.045, [-.19, .185, .115], c.trim, 7), capsule(.05, .11, [-.21, .085, .135], h, undefined, 8)]
        : [
            frontCap(), ...sideSwept(),
            ball(.055, [-.115, .375, .09], c.trim, 6),
            ball(.062, [-.18, .365, .115], h, 7),
            capsule(.054, .17, [-.21, .23, .15], h, undefined, 6),
          ];
    case 'pigtails':
      return [frontCap(), ...softBangs(), ball(.042, [-.19, .18, .09], c.trim, 8), ball(.042, [.19, .18, .09], c.trim, 8), capsule(.055, .16, [-.22, .08, .1], h, [.2, 0, -.4]), capsule(.055, .16, [.22, .08, .1], h, [.2, 0, .4])];
    case 'braids':
      return [
        frontCap(), ...sideSwept(),
        // Beside the neck, so both plaits show from the front; straight down the back they hide behind the head.
        // They end above the shoulders, so a raised arm or a lifted chin doesn't push one into the other.
        ...[-1, 1].flatMap(side => [
          ball(.048, [side * .2, .135, .095], h, 8, [1, .9, 1]),
          ball(.048, [side * .214, .075, .1], h, 8, [1, .9, 1]),
          ball(.043, [side * .216, .018, .104], h, 8, [1, .9, 1]),
          ball(.031, [side * .213, -.026, .106], c.trim, 6),
        ]),
      ];
    case 'bob':
      // Plush chin-skimming bob: seamless crown + back dome + tucked cheek-framing panels, leaving the face open.
      return [
        frontCap([1.05, .94, 1.01], .21, .026),
        ball(.222, [0, .155, .058], h, 14, [1.04, .95, .86]),
        capsule(.064, .16, [-.172, .13, .016], h, [0, 0, .06], 10),
        capsule(.064, .16, [.172, .13, .016], h, [0, 0, -.06], 10),
        ...sideSwept(),
      ];
    case 'long-straight':
      return [
        frontCap([1.04, .93, 1.0], .208, .028),
        ...softBangs(),
        box(.36, .44, .08, [0, -.02, .15], h, [.12, 0, 0]),
        capsule(.052, .26, [-.178, .04, .055], h, [.06, 0, -.04], 8),
        capsule(.052, .26, [.178, .04, .055], h, [.06, 0, .04], 8),
      ];
    case 'long-wavy':
      return [
        frontCap([1.05, .93, 1.0], .208, .028),
        ...sideSwept(),
        cyl(.17, .22, .46, [0, -.03, 0], h, 10, [.12, 0, 0]).scale(1, 1, .45).translate(0, 0, .14),
        capsule(.056, .24, [-.18, .05, .045], h, [.08, 0, -.05], 8),
        capsule(.056, .24, [.18, .05, .045], h, [.08, 0, .05], 8),
      ];
    case 'side-part':
      return [frontCap(), ...sideSwept()];
    default: // crop
      return [frontCap(), ...softBangs()];
  }
}

function hatParts(c: IslanderStyle, face: boolean): BufferGeometry[] {
  if (!face) {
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
  // With the face on, tilt hats gently back (+rotX lifts the front at -z) so the crown sits snug
  // and the eyes and brows remain clearly visible even from a 46° downward camera.
  switch (c.hat) {
    case 'sunhat':
      return tiltParts([
        cyl(.265, .275, .026, [0, 0, 0], c.trim, 16),
        cyl(.165, .195, .12, [0, .065, 0], c.shirt, 12),
      ], .26, .31, .04);
    case 'woven-sunhat':
      return tiltParts([
        cyl(.27, .28, .026, [0, 0, 0], '#D9B16E', 16),
        cyl(.165, .195, .12, [0, .065, 0], '#C99B57', 12),
        cyl(.198, .202, .028, [0, .026, 0], c.shirt, 12),
      ], .26, .31, .04);
    case 'cap': case 'captain-cap': {
      const captain = c.hat === 'captain-cap';
      const crown = captain ? '#FFF6E2' : c.shirt;
      const band = captain ? '#31466B' : c.trim;
      const brim = captain ? '#1F2B40' : c.trim;
      return tiltParts([
        ball(.222, [0, .01, 0], crown, 14, [1, .66, 1]),
        // Band sits cleanly outside the crown radius so the two surfaces never z-fight.
        cyl(.231, .231, .034, [0, .002, 0], band, 14),
        rbox(.19, .022, .11, [0, -.002, -.225], brim, .01),
      ], .24, .272, .032);
    }
    case 'bookworm-beanie':
      return tiltParts([
        ball(.216, [0, .025, 0], c.shirt, 14, [1, .72, 1]),
        // Cuff sits cleanly outside the dome radius so there is no sawtooth overlap.
        cyl(.226, .226, .055, [0, -.005, 0], c.trim, 14),
        ball(.058, [0, .185, .005], c.trim, 8),
      ], .2, .275, .03);
    case 'flower-crown': {
      // Soft green vine with cream and coral blossoms (matching 2D Islander.tsx) so it reads on any hair colour.
      const vine: BufferGeometry[] = [cyl(.188, .188, .02, [0, .308, .018], '#538D63', 14, [.16, 0, 0])];
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        const x = Math.sin(a) * .192, z = .018 + Math.cos(a) * .192, y = .308 - Math.cos(a) * .03;
        vine.push(ball(.042, [x, y, z], i % 2 ? '#FF9F89' : '#FFF8E6', 6));
        vine.push(ball(.016, [x * 1.12, y + .005, .018 + (z - .018) * 1.12], '#F5A631', 5));
      }
      return vine;
    }
    case 'runner-headband':
      return [
        ...tiltParts([
          cyl(.208, .208, .042, [0, 0, 0], c.trim, 14),
          ball(.02, [0, 0, -.208], '#FAD25E', 6),
        ], .18, .258, .02),
        box(.05, .14, .03, [-.05, .21, .22], c.trim, [.5, 0, .2]),
        box(.05, .12, .03, [.04, .19, .22], c.trim, [.7, 0, -.2]),
      ];
    default: return [];
  }
}

/**
 * Storybook 3D face matching the spirit and colours of `src/islander/rig/Face.tsx`.
 * Features hug the front ellipsoid surface and sit high enough to read clearly from both
 * front level and a 46° downward camera (Crab Crossing).
 */
function faceParts(c: IslanderStyle): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const line = c.darkSkin ? '#231512' : '#3B2418';
  const browColor = c.darkSkin ? '#231512' : '#4A2A1B';
  const iris = c.darkSkin ? '#1D110D' : '#2A1A14';
  const eyeX = .072, eyeY = .148;

  // Soft storybook cheeks (blended toward skin so vertex colours stay gentle on every skin tone).
  if (c.cheeks !== 'none') {
    const rosy = c.cheeks === 'rosy';
    const blush = mix(c.skin, rosy ? '#F47968' : '#E88D7D', c.darkSkin ? (rosy ? .5 : .32) : (rosy ? .58 : .38));
    for (const side of [-1, 1]) {
      parts.push(facePatch(.036, .022, .006, side * .118, .102, .002, blush, 10));
      if (rosy) {
        const core = mix(c.skin, '#F47968', c.darkSkin ? .64 : .72);
        parts.push(facePatch(.021, .013, .006, side * .118, .102, .0035, core, 8));
      }
    }
  }

  // Eyes: crisp warm sclera, dark espresso iris, subtle warm lower glint, dark pupil, bright catchlights and upper lid arc.
  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    parts.push(facePatch(.032, .034, .009, cx, eyeY, .003, '#FFFDF8', 12));
    parts.push(facePatch(.024, .027, .009, cx, eyeY - .001, .0065, iris, 12));
    parts.push(facePatch(.015, .009, .006, cx, eyeY - .014, .0085, '#7A4934', 8));
    parts.push(facePatch(.012, .013, .008, cx, eyeY, .0095, '#190E0B', 8));
    // Twin catchlights (upper-left and tiny lower-right in viewer space).
    parts.push(facePatch(.0085, .0085, .006, cx + .009, eyeY + .011, .012, '#FFFFFF', 7));
    parts.push(facePatch(.0042, .0042, .005, cx - .008, eyeY - .009, .0115, '#FFFFFF', 6));
    // Upper eyelid line framing the top of the eye.
    parts.push(...faceStroke([
      [cx - side * .031, eyeY + .009],
      [cx - side * .014, eyeY + .029],
      [cx + side * .014, eyeY + .029],
      [cx + side * .033, eyeY + .005],
    ], .0052, .0095, line, 6));
    // Optional lashes flicking outward from the outer corner of each eye.
    if (c.lashes) {
      parts.push(
        ...faceStroke([[cx + side * .031, eyeY + .012], [cx + side * .048, eyeY + .024]], .0042, .0095, line, 5),
        ...faceStroke([[cx + side * .033, eyeY + .001], [cx + side * .049, eyeY + .008]], .0038, .009, line, 5),
      );
    }
  }

  // Brows: soft, straight, bold or arched, sitting cleanly above the eyes.
  const browR = c.brows === 'bold' ? .0082 : .0058;
  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    const pts: [number, number][] = c.brows === 'straight'
      ? [[cx - side * .026, .207], [cx, .208], [cx + side * .026, .207]]
      : c.brows === 'arched'
        ? [[cx - side * .027, .204], [cx, .22], [cx + side * .027, .202]]
        : [[cx - side * .027, .205], [cx, .214], [cx + side * .027, .204]];
    parts.push(...faceStroke(pts, browR, .009, browColor, 6));
  }

  // Gentle little button nose.
  parts.push(facePatch(.013, .01, .012, 0, .112, .006, mix(c.skin, c.skinShade, .35), 8));

  // Small friendly smile, seated high enough to read clearly from a 46° downward camera too.
  parts.push(...faceStroke([
    [-.038, .083],
    [-.02, .07],
    [0, .065],
    [.02, .07],
    [.038, .083],
  ], .0054, .0088, line, 6));

  // Freckles: three soft warm dots on each cheek.
  if (c.freckles) {
    const fc = c.darkSkin ? '#BE8060' : '#A46246';
    for (const side of [-1, 1]) {
      parts.push(
        facePatch(.0055, .0055, .004, side * .128, .113, .0065, fc, 6),
        facePatch(.0055, .0055, .004, side * .103, .116, .0065, fc, 6),
        facePatch(.0055, .0055, .004, side * .115, .097, .0065, fc, 6),
      );
    }
  }

  // Front eyewear: hollow frames so eyes stay completely visible, plus temples back to the ears.
  if (c.accessory === 'glasses' || c.accessory === 'reading-glasses' || c.accessory === 'safety-goggles') {
    parts.push(...eyewearParts(c.accessory, eyeX, eyeY));
  }

  return parts;
}

function eyewearParts(kind: 'glasses' | 'reading-glasses' | 'safety-goggles', eyeX: number, eyeY: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const zFront = -HEAD_RZ - .022;
  if (kind === 'safety-goggles') {
    const frame = '#44968F', strap = '#5CB5AA';
    const w = .122, h = .044, r = .0075;
    const pts: [number, number, number][] = [
      [-w, eyeY + h * .75, zFront + .018], [-w * .6, eyeY + h, zFront], [0, eyeY + h, zFront - .004], [w * .6, eyeY + h, zFront], [w, eyeY + h * .75, zFront + .018],
      [w, eyeY - h * .75, zFront + .018], [w * .6, eyeY - h, zFront], [0, eyeY - h, zFront - .004], [-w * .6, eyeY - h, zFront], [-w, eyeY - h * .75, zFront + .018],
      [-w, eyeY + h * .75, zFront + .018],
    ];
    parts.push(...stroke3D(pts, r, frame, 6));
    parts.push(...stroke3D([[0, eyeY + h, zFront - .004], [0, eyeY - h, zFront - .004]], .0055, frame, 5));
    // Side & back goggle strap around the head, clearing the hair cap cleanly.
    for (const side of [-1, 1]) {
      parts.push(...stroke3D([
        [side * w, eyeY, zFront + .018],
        [side * .212, eyeY + .004, -.06],
        [side * .222, eyeY + .004, .06],
        [side * .168, eyeY + .004, .178],
        [0, eyeY + .004, .234],
      ], .008, strap, 6));
    }
    return parts;
  }

  const round = kind === 'reading-glasses';
  const frame = round ? '#633622' : '#4E2816';
  const accent = round ? '#C57B40' : '#D88E4A';
  const rx = round ? .044 : .046, ry = round ? .043 : .04, seg = 12, tube = round ? .0048 : .0058;
  for (const side of [-1, 1]) {
    const cx = side * eyeX;
    const ringPts: [number, number, number][] = [];
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      const px = cx + Math.cos(a) * rx, py = eyeY + Math.sin(a) * ry;
      const curve = Math.abs(px) * Math.abs(px) * .95;
      ringPts.push([px, py, zFront + curve]);
    }
    parts.push(...stroke3D(ringPts, tube, frame, 5));
    // Warm amber top-rim accent matching the 2D frames.
    parts.push(...stroke3D(ringPts.slice(1, 5).map(([x, y, z]) => [x, y, z - .0015]), tube * .62, accent, 5));
    // Side temple reaching cleanly back to the ear.
    const outerX = cx + side * rx;
    parts.push(...stroke3D([
      [outerX, eyeY + .005, zFront + outerX * outerX * .95],
      [side * .206, eyeY + .008, -.03],
      [side * .204, eyeY + .002, .055],
    ], .0048, frame, 5));
  }
  // Nose bridge connecting left and right frames.
  const bx = eyeX - rx;
  parts.push(...stroke3D([
    [-bx, eyeY + .006, zFront + bx * bx * .95],
    [0, eyeY + .012, zFront - .002],
    [bx, eyeY + .006, zFront + bx * bx * .95],
  ], .0048, frame, 5));
  return parts;
}

export function buildIslander(look: IslanderLook, options: IslanderOptions): IslanderRig {
  const face = options.face ?? false;
  const mats = options.materials;
  const part = (parent: Group, geo: BufferGeometry) => outlined(parent, geo, mats);

  const c = islanderStyle(look);
  const root = new Group(), body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, .78, 0);
  part(hips, merge([
    rbox(.34, .22, .24, [0, -.02, 0], c.legs === 'bare' ? c.shirt : c.legColor, .08),
    ...(c.skirt ? [cyl(.18, c.skirt.flare, c.skirt.length, [0, .02 - c.skirt.length / 2, 0], c.skirt.color, 14)] : []),
  ]));
  const spine = joint(hips, 0, .06, 0);
  const w = c.shoulders, pack = c.accessory === 'backpack';
  part(spine, merge([
    // Torso and hem.
    rbox(w, .44, .25, [0, .22, 0], c.shirt, .1), rbox(w + .02, .07, .26, [0, .03, 0], c.shirtShade, .03),
    ...(pack ? [rbox(.28, .3, .14, [0, .24, .17], c.shirtShade, .05), rbox(.24, .08, .15, [0, .38, .17], c.trim, .03),
      box(.05, .3, .04, [-.11, .24, .1], c.trim), box(.05, .3, .04, [.11, .24, .1], c.trim)] : []),
    ...(c.accessory === 'flower-lei' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const a = i / 10 * Math.PI * 2; return ball(.04, [Math.sin(a) * .13, .43, Math.cos(a) * .1], i % 2 ? '#F49AB5' : '#FFF0A8', 6); }) : []),
    ...(c.accessory === 'checker-scarf' ? [cyl(.12, .13, .07, [0, .43, 0], '#D85F5F', 12), box(.08, .2, .03, [.06, .32, .13], '#D85F5F', [.2, 0, 0])] : []),
  ]));
  const head = joint(spine, 0, .5, 0);
  // A slightly oversized head: cartoon proportions read better small and from a distance.
  head.scale.setScalar(1.16);
  const strap = !face && ['glasses', 'reading-glasses', 'safety-goggles'].includes(c.accessory);
  const headset = c.accessory === 'coder-headset';
  part(head, merge([
    cyl(.06, .07, .08, [0, .0, 0], c.skinShade, 8),
    ball(.2, [0, .16, 0], c.skin, 20, [1, 1.02, .98]),
    ...(c.ears ? [ball(.045, [-.2, .15, 0], c.skin, 6), ball(.045, [.2, .15, 0], c.skin, 6)] : []),
    ...hairParts(c, face), ...hatParts(c, face),
    ...(strap ? [cyl(.212, .212, .025, [0, .16, .01], c.accessory === 'safety-goggles' ? '#4F5365' : '#2B2B35', 14)] : []),
    ...(headset ? (face
      ? [
          // Arched overhead band clear of the face and hair + padded ear cups with mint stripe.
          ...stroke3D([
            [-.22, .16, .005], [-.222, .285, .01], [-.145, .385, .015], [0, .418, .018],
            [.145, .385, .015], [.222, .285, .01], [.22, .16, .005],
          ], .014, '#365386', 6),
          ball(.064, [-.22, .15, .005], '#6E95CE', 8, [.72, 1.05, .95]),
          ball(.064, [.22, .15, .005], '#6E95CE', 8, [.72, 1.05, .95]),
          box(.012, .06, .016, [-.262, .15, .005], '#7CEFD2'),
          box(.012, .06, .016, [.262, .15, .005], '#7CEFD2'),
        ]
      : [cyl(.215, .215, .03, [0, .2, 0], '#3A3F4F', 14, [0, 0, Math.PI / 2]), ball(.06, [-.21, .15, 0], '#3A3F4F', 8), ball(.06, [.21, .15, 0], '#3A3F4F', 8)]) : []),
  ]));
  // Face features sit on the front surface without an inflated ink halo so blush, eyes and catchlights stay clean.
  if (face) head.add(new Mesh(merge(faceParts(c)), mats.lit));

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
  const shadow = contactShadow(contactShadowDisc(.42, 18), mats.shadow);
  root.add(shadow);
  const built = new Set<BufferGeometry>();
  root.traverse(o => { const m = o as Mesh; if (m.isMesh) built.add(m.geometry); });
  return {
    root, body, hips, spine, head,
    thighL: L.thigh, shinL: L.shin, thighR: R.thigh, shinR: R.shin,
    armL: AL.upper, foreL: AL.fore, armR: AR.upper, foreR: AR.fore,
    shadow,
    dispose() { for (const g of built) g.dispose(); },
  };
}
