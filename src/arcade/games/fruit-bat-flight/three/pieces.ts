import { BufferGeometry, Color, Float32BufferAttribute, PlaneGeometry } from 'three';
import { ball, box, cone, cyl, merge, rbox } from '../../../kit3d/paint';
import type { FlightWorldLook, SkyMoodLook } from './look';

/**
 * Exact height (world units) of the carved opening cap at the end of every upper and lower trunk.
 * Sits flush at the opening boundary (y = 0 in cap local space, extending backward into the trunk).
 */
export const TRUNK_CAP_HEIGHT = 0.36;

/**
 * Cartoon ink thickness for foreground playfield items (trees, fruit).
 * Trunks shrink their base radius by this amount so the outer inked edge sits at exact ±width/2.
 */
export const FLIGHT_INK_THICKNESS = 0.012;

/**
 * Unit-width, unit-height ringed coconut-palm / forest trunk shaft (`diameter = 1.0`, `y in [0, 1]`).
 * Scaled in X & Z by `tree.width * WORLD_H` and in Y by shaft length so every trunk width (0.06..0.09 H)
 * and opening position shares one instanced mesh with zero cap distortion.
 */
export function treeTrunkShaft(look: FlightWorldLook): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const r = 0.5 - 0.014;
  const bands = 4;
  const bandH = 1 / bands;
  for (let i = 0; i < bands; i++) {
    const col = i % 3 === 0 ? look.trunkLight : i % 3 === 1 ? look.trunkBase : look.trunkShade;
    // Slight natural palm-ring step while never exceeding outer radius `r`.
    const rTop = r * (i % 2 === 0 ? 1 : 0.96);
    const rBot = r * (i % 2 === 0 ? 0.96 : 1);
    parts.push(cyl(rTop, rBot, bandH + 0.002, [0, (i + 0.5) * bandH, 0], col, 8));
  }
  return merge(parts);
}

/**
 * Crisp, easy-to-read woody cap at the end of a trunk opening (`diameter = 1.0`, `y in [-TRUNK_CAP_HEIGHT, 0]`).
 * Top face sits flush at `y = 0` so nothing protrudes into the opening, and outer radius stays within
 * `0.5 - 0.014` so the inked silhouette agrees with the logical trunk width within < 1% of H.
 * Flipped 180° around Z for the upper trunk so its crisp lip sits flush at `openingTop`.
 */
export function treeTrunkCap(look: FlightWorldLook): BufferGeometry {
  const r = 0.5 - 0.014;
  const h = TRUNK_CAP_HEIGHT;
  return merge([
    // Crisp sunlit golden-wood rim flush with the opening edge (y = 0 down to -0.10).
    cyl(r * 0.97, r, 0.1, [0, -0.05, 0], look.capTop, 10),
    // Warm carved amber bevel collar (y = -0.10 down to -0.22).
    cyl(r, r * 0.96, 0.12, [0, -0.16, 0], look.capRim, 10),
    // Vibrant leaf-band accent tucked cleanly inside the trunk width so openings pop on every sky.
    cyl(r * 0.99, r * 0.95, 0.07, [0, -0.255, 0], look.capAccent, 10),
    // Base transition ring meeting the trunk shaft cleanly (y = -0.29 down to -0.36).
    cyl(r * 0.95, r * 0.97, h - 0.29, [0, -0.29 - (h - 0.29) / 2, 0], look.trunkShade, 8),
  ]);
}

/**
 * Golden fruit (in each tree opening): a plump, gleaming Guam golden mango with a bright emerald leaf.
 * Drawn with `materials.gold` + cartoon ink outline; distinct teardrop silhouette (~0.44 world units tall).
 */
export function goldenFruitGeometry(): BufferGeometry {
  return merge([
    // Plump lower & upper mango teardrop lobes.
    ball(0.19, [0, -0.03, 0], '#FFD54F', 10, [0.92, 1.15, 0.88]),
    ball(0.145, [0.035, -0.08, 0.02], '#FFB338', 8, [0.95, 1.0, 0.85]),
    // Warm sunlit highlight cheek on the camera side.
    ball(0.085, [-0.04, 0.04, 0.12], '#FFF3A8', 7, [0.9, 1.1, 0.45]),
    // Short brown stem and lively emerald mango leaf on top.
    cyl(0.018, 0.022, 0.09, [0, 0.21, 0], '#6B4628', 5, [0, 0, -0.18]),
    rbox(0.18, 0.04, 0.09, [0.09, 0.22, 0.02], '#4EBA5B', 0.015, [0.15, 0.1, 0.32]),
  ]);
}

/**
 * Trail fruit (3 to 5 small fruit guiding the path between trees):
 * a 5-pointed ruby-coral island starfruit-berry — completely distinct from golden fruit in BOTH
 * shape (5-point crisp star vs plump teardrop mango) AND colour (bright coral-berry vs warm gold).
 */
export function trailFruitGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Luminous cream star heart facing the camera so the star pops even on night skies.
    ball(0.095, [0, 0, 0], '#FFF3C4', 6, [1, 1, 0.62]),
  ];
  // Five distinct radiating coral-ruby star points.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const cx = Math.cos(a) * 0.115;
    const cy = Math.sin(a) * 0.115;
    parts.push(
      cone(0.068, 0.15, [cx, cy, 0], i % 2 === 0 ? '#FF5578' : '#FF7794', 4, [0, 0, a - Math.PI / 2]),
    );
  }
  // Tiny teal-emerald calyx bud behind center for extra storybook detail.
  parts.push(ball(0.045, [0, 0, -0.05], '#3EB89A', 5));
  return merge(parts);
}

/** Soft layered upper cumulus cloud cluster (un-inked; sits along soft sky y >= 1). */
export function cloudPuffGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  const lit = sky.cloudLit;
  const shade = sky.cloudShade;
  if (variant === 1) {
    return merge([
      ball(0.76, [0, 0.18, 0], lit, 7, [1.5, 0.68, 0.72]),
      ball(0.58, [-0.88, 0.06, 0.06], lit, 6, [1.35, 0.62, 0.7]),
      ball(0.62, [0.92, 0.08, -0.04], lit, 6, [1.4, 0.64, 0.7]),
      ball(0.66, [0.1, -0.08, 0.08], shade, 6, [1.8, 0.44, 0.65]),
    ]);
  }
  return merge([
    ball(0.84, [0, 0.22, 0], lit, 7, [1.45, 0.72, 0.75]),
    ball(0.64, [-0.95, 0.08, 0.04], lit, 6, [1.3, 0.62, 0.7]),
    ball(0.68, [0.98, 0.12, -0.05], lit, 6, [1.35, 0.65, 0.7]),
    ball(0.54, [-0.35, 0.36, -0.06], lit, 6, [1.2, 0.68, 0.65]),
    ball(0.72, [0, -0.09, 0.08], shade, 6, [1.9, 0.44, 0.68]),
  ]);
}

/**
 * Lush tropical canopy cluster for the soft ground below y = 0 (leaf tops kiss y = 0).
 * Un-inked (soft safe boundary) with 3 sunlit tropical foliage tones, layered lower foliage domes
 * (no flat boxy seam), and occasional hibiscus blooms.
 */
export function canopyMoundGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Deep seamless forest canopy base extending well below the leaf line (down to y = -5.0).
    box(3.2, 4.2, 1.4, [0, -2.9, -0.4], look.canopyDeep),
    // Mid-depth rolling foliage layer so the bottom canopy strip looks rich and 3D all the way down.
    ball(1.15, [-0.5, -1.85, 0.2], look.canopyDeep, 6, [1.45, 0.9, 0.7]),
    ball(1.1, [0.75, -1.95, 0.15], look.canopyMid, 6, [1.35, 0.85, 0.68]),
    ball(1.2, [0.1, -3.05, 0.25], look.canopyDeep, 6, [1.55, 0.95, 0.7]),
    // Soft rounded upper treetop domes whose highest tops kiss y = 0.0 cleanly.
    ball(0.95, [0, -0.74, 0.15], look.canopyMid, 7, [1.35, 0.78, 0.78]),
    ball(0.76, [-0.88, -0.68, 0.25], look.canopyLight, 6, [1.22, 0.76, 0.75]),
    ball(0.82, [0.85, -0.72, 0.12], look.canopyLight, 6, [1.25, 0.76, 0.76]),
    ball(0.62, [0.08, -0.49, 0.36], look.canopyLight, 6, [1.3, 0.72, 0.7]),
  ];
  // Sculpted radiating tropical palm-frond fans nestled below y = -0.04.
  for (let i = 0; i < 4; i++) {
    const a = -0.85 + i * 0.56;
    parts.push(
      box(0.58, 0.06, 0.22, [Math.sin(a) * 0.65, -0.34 - Math.abs(a) * 0.12, 0.48], i % 2 === 0 ? look.canopyLight : look.canopyMid, [
        0.15,
        0,
        -a * 0.45,
      ]),
    );
  }
  if (variant === 1) {
    // Occasional sunlit hibiscus blossoms tucked into the canopy foliage.
    parts.push(
      ball(0.11, [-0.55, -0.36, 0.66], look.canopyFlower, 5),
      ball(0.095, [0.62, -0.44, 0.64], look.canopyFlower, 5),
    );
  }
  return merge(parts);
}

/**
 * Un-inked background silhouette palm / forest tree for mid-depth parallax (z = -36 and z = -50).
 * Shorter, atmospheric treeline silhouettes so foreground inked trunks and the Islander always pop.
 */
export function backgroundTreeGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  const parts: BufferGeometry[] = [];
  if (variant === 0) {
    // Slender distant island coconut palm with gracefully drooping fronds (trunk grounded well below canopy).
    const h = 9.2;
    parts.push(cyl(0.16, 0.3, h, [0, h * 0.5 - 4.6, 0], sky.bgTrunk, 6));
    const crownY = h - 4.6;
    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2 + 0.3;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      parts.push(
        box(0.42, 0.09, 1.35, [dx * 0.7, crownY - 0.08, dz * 0.7], sky.bgCrown, [0.35, Math.PI / 2 - a, 0]),
      );
    }
    parts.push(ball(0.55, [0, crownY + 0.14, 0], sky.bgCrown, 6, [1.25, 0.65, 1.05]));
  } else {
    // Soft distant tropical breadfruit / banyan tree silhouette (trunk grounded well below canopy).
    parts.push(
      cyl(0.24, 0.42, 7.6, [0, -0.6, 0], sky.bgTrunk, 6),
      ball(1.25, [0, 3.6, 0], sky.bgCrown, 7, [1.35, 0.85, 0.85]),
      ball(0.95, [-0.95, 3.15, 0.15], sky.bgCrown, 6, [1.2, 0.8, 0.8]),
      ball(0.98, [0.98, 3.2, -0.15], sky.bgCrown, 6, [1.2, 0.82, 0.8]),
    );
  }
  return merge(parts);
}

/** Distant Guam volcanic hill ridge silhouette (Two Lovers Point / Mt. Lamlam profile). */
export function ridgeHillGeometry(color: string, width = 18, height = 7): BufferGeometry {
  return merge([
    ball(1, [0, 0, 0], color, 8, [width * 0.52, height, 4.5]),
    ball(1, [width * 0.34, -height * 0.12, -1], color, 7, [width * 0.36, height * 0.72, 3.8]),
    ball(1, [-width * 0.36, -height * 0.16, 0.8], color, 7, [width * 0.34, height * 0.65, 3.5]),
  ]);
}

/**
 * Unlit 3-band gradient sky wall placed behind the far ridges (`z = -140`).
 * Maps the 3 sky stops tightly across the visible sky band so every device orientation
 * shows the full zenith -> mid -> warm horizon gradient.
 */
export function skyGradientPlane(sky: SkyMoodLook, width = 260, height = 76): BufferGeometry {
  const g = new PlaneGeometry(width, height, 1, 20);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const top = new Color(sky.skyTop);
  const mid = new Color(sky.skyMid);
  const hor = new Color(sky.skyHorizon);
  const c = new Color();

  for (let i = 0; i < pos.count; i++) {
    // Sky plane is centered at cameraY (~4..5); visible vertical span at z = -140 is roughly [-14 .. +24].
    const localY = pos.getY(i);
    const t = Math.max(0, Math.min(1, (localY + 12) / 30));
    if (t < 0.42) {
      c.copy(hor).lerp(mid, t / 0.42);
    } else {
      c.copy(mid).lerp(top, (t - 0.42) / 0.58);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Celestial sun or full glowing island moon + soft halo (unlit, unfogged). */
export function celestialOrbGeometry(sky: SkyMoodLook): BufferGeometry {
  if (sky.isMoon) {
    return merge([
      ball(4.5, [0, 0, -0.45], sky.orbHalo, 16, [1, 1, 0.12]),
      ball(2.9, [0, 0, 0], sky.orbCore, 16, [1, 1, 0.2]),
      // Subtle storybook moon craters in gentle warm silver-gold.
      ball(0.52, [-0.75, 0.65, 0.55], '#EADFA8', 8, [1, 0.9, 0.2]),
      ball(0.36, [0.8, -0.45, 0.55], '#EADFA8', 8, [1, 1, 0.2]),
    ]);
  }
  return merge([
    ball(6.0, [0, 0, -0.35], sky.orbHalo, 16, [1, 1, 0.12]),
    ball(3.6, [0, 0, 0], sky.orbCore, 16, [1, 1, 0.2]),
  ]);
}

/** Four-point diamond star for the Home Night sky (unlit, unfogged). */
export function nightStarGeometry(): BufferGeometry {
  return merge([
    ball(0.18, [0, 0, 0], '#FFF7CF', 6, [1, 1, 0.3]),
    cone(0.08, 0.45, [0, 0.22, 0], '#FFF7CF', 4),
    cone(0.08, 0.45, [0, -0.22, 0], '#FFF7CF', 4, [0, 0, Math.PI]),
    cone(0.08, 0.45, [0.22, 0, 0], '#FFF7CF', 4, [0, 0, -Math.PI / 2]),
    cone(0.08, 0.45, [-0.22, 0, 0], '#FFF7CF', 4, [0, 0, Math.PI / 2]),
  ]);
}

/**
 * Wind streak ribbon with an unmistakable directional chevron tip pointing +y (upward gust).
 * Rotate Z by PI for a downward (-1) gust so children read gust direction at least 1 s early.
 */
export function windStreakGeometry(look: FlightWorldLook): BufferGeometry {
  return merge([
    // Tapered breezy ribbon tail (3 gentle offset wisps).
    box(0.038, 0.55, 0.02, [0, 0.05, 0], look.windStreak),
    box(0.028, 0.38, 0.02, [-0.03, -0.34, 0], look.windStreak, [0, 0, 0.14]),
    // Crisp dual chevron tip pointing cleanly in +y.
    box(0.14, 0.042, 0.02, [-0.048, 0.36, 0.01], look.windArrow, [0, 0, 0.72]),
    box(0.14, 0.042, 0.02, [0.048, 0.36, 0.01], look.windArrow, [0, 0, -0.72]),
    box(0.11, 0.036, 0.02, [-0.038, 0.22, 0.01], look.windStreak, [0, 0, 0.72]),
    box(0.11, 0.036, 0.02, [0.038, 0.22, 0.01], look.windStreak, [0, 0, -0.72]),
  ]);
}

/**
 * Still directional arrow cue for Reduce Motion gusts (pointing +y; rotate Z by PI for -1).
 * Spec: "wind streaks become a still arrow".
 */
export function windStillArrowGeometry(look: FlightWorldLook): BufferGeometry {
  return merge([
    rbox(0.14, 0.72, 0.05, [0, -0.14, 0], look.windStreak, 0.035),
    cone(0.28, 0.44, [0, 0.38, 0], look.windArrow, 4),
  ]);
}

/** Home weather particles: drifting leaf, snowflake, rain streak, and glowing firefly. */
export function weatherLeafGeometry(): BufferGeometry {
  return merge([
    rbox(0.22, 0.04, 0.11, [0, 0, 0], '#76C968', 0.015),
    box(0.24, 0.02, 0.02, [0, 0.015, 0], '#E4C26B'),
  ]);
}

export function weatherSnowGeometry(): BufferGeometry {
  return ball(0.075, [0, 0, 0], '#F4FAFF', 6);
}

export function weatherRainGeometry(): BufferGeometry {
  return box(0.026, 0.42, 0.026, [0, 0, 0], '#CBE6F8', [0, 0, -0.22]);
}

export function weatherFireflyGeometry(): BufferGeometry {
  return merge([
    ball(0.065, [0, 0, 0], '#FFF39E', 6),
    ball(0.11, [0, 0, -0.02], '#FFD25A', 6, [1, 1, 0.35]),
  ]);
}
