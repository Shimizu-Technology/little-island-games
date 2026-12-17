import type { BufferGeometry } from 'three';
import { box, merge } from '../../../kit3d/paint';
import { PLAYFIELD_COLUMNS } from './camera';
import type { CrossingWorldLook } from './look';

/** Width of the outer scenery apron on each side of the 9-column playfield (covers wide landscape). */
export const BORDER_APRON_WIDTH = 12;
export const ROW_TOTAL_WIDTH = PLAYFIELD_COLUMNS + BORDER_APRON_WIDTH * 2;

const HALF_PLAY = PLAYFIELD_COLUMNS / 2; // 4.5
const APRON_CENTER = HALF_PLAY + BORDER_APRON_WIDTH / 2; // 10.5

/** Ground surface elevations per row kind (gives subtle toy-diorama depth between safe banks, road and water). */
export const ROW_SURFACE_Y = {
  sand: 0,
  grass: 0,
  road: -0.05,
  tram: -0.04,
  lagoon: -0.14,
} as const;

export type CrossingRowKind = keyof typeof ROW_SURFACE_Y;

/** Raised sand or grass rest strip: 9-column bright playfield framed by slightly deeper border aprons. */
export function restRowStrip(
  kind: 'sand' | 'grass',
  alt: boolean,
  look: CrossingWorldLook,
): BufferGeometry {
  const topColor = kind === 'sand'
    ? (alt ? look.sandDark : look.sandLight)
    : (alt ? look.grassDark : look.grassLight);
  const borderColor = kind === 'sand' ? look.sandBorder : look.grassBorder;
  const accentColor = kind === 'sand'
    ? (alt ? look.sandLight : look.sandDark)
    : (alt ? look.grassLight : look.grassDark);

  const parts: BufferGeometry[] = [
    // Playfield strip (top at y = 0, depth 0.36 so adjacent water/road steps show a clean bank edge).
    box(PLAYFIELD_COLUMNS, 0.36, 1, [0, -0.18, 0], topColor),
    // Outer left and right border aprons (slightly raised 0.03 to frame the 9-column playfield).
    box(BORDER_APRON_WIDTH, 0.39, 1, [-APRON_CENTER, -0.165, 0], borderColor),
    box(BORDER_APRON_WIDTH, 0.39, 1, [APRON_CENTER, -0.165, 0], borderColor),
  ];

  // Subtle tile-grid stepping accents across the 9 columns so square columns read quietly.
  for (let c = 0; c < PLAYFIELD_COLUMNS; c++) {
    if ((c + (alt ? 1 : 0)) % 2 === 0) {
      parts.push(box(0.22, 0.015, 0.14, [c - 4 + (c % 3 - 1) * 0.18, 0.004, ((c * 37) % 5 - 2) * 0.12], accentColor));
    }
  }
  return merge(parts);
}

/** Asphalt road strip with optional dashed lane divider along the near (+z) edge for multi-row roads. */
export function roadRowStrip(
  alt: boolean,
  dashed: boolean,
  look: CrossingWorldLook,
): BufferGeometry {
  const topY = ROW_SURFACE_Y.road;
  const bodyH = 0.32;
  const cy = topY - bodyH / 2;
  const roadColor = alt ? look.roadAlt : look.road;

  const parts: BufferGeometry[] = [
    box(PLAYFIELD_COLUMNS, bodyH, 1, [0, cy, 0], roadColor),
    box(BORDER_APRON_WIDTH, bodyH, 1, [-APRON_CENTER, cy, 0], look.roadBorder),
    box(BORDER_APRON_WIDTH, bodyH, 1, [APRON_CENTER, cy, 0], look.roadBorder),
    // Subtle playfield boundary curb markers at columns -0.5 and +8.5.
    box(0.08, 0.03, 0.96, [-HALF_PLAY, topY + 0.015, 0], look.roadCurb),
    box(0.08, 0.03, 0.96, [HALF_PLAY, topY + 0.015, 0], look.roadCurb),
  ];

  if (dashed) {
    // Crisp lane divider dashes spanning the road width.
    for (let x = -11; x <= 11; x += 1.5) {
      parts.push(box(0.68, 0.014, 0.09, [x, topY + 0.007, 0.46], look.roadDash));
    }
  }
  return merge(parts);
}

/** Tram crossing strip: gravel ballast bed, chunky timber sleepers, and gleaming twin steel rails. */
export function tramRowStrip(look: CrossingWorldLook): BufferGeometry {
  const topY = ROW_SURFACE_Y.tram;
  const bodyH = 0.32;
  const cy = topY - bodyH / 2;
  const parts: BufferGeometry[] = [
    box(PLAYFIELD_COLUMNS, bodyH, 1, [0, cy, 0], look.railBallast),
    box(BORDER_APRON_WIDTH, bodyH, 1, [-APRON_CENTER, cy, 0], look.railBorder),
    box(BORDER_APRON_WIDTH, bodyH, 1, [APRON_CENTER, cy, 0], look.railBorder),
  ];

  // Timber railway sleepers across the visible span (spaced every 0.85 units).
  for (let x = -13; x <= 13; x += 0.85) {
    parts.push(box(0.24, 0.045, 0.78, [x, topY + 0.022, 0], look.railSleeper));
  }

  // Twin steel rails (dark web + bright worn steel top catching the sunlight).
  for (const rz of [-0.25, 0.25]) {
    parts.push(box(ROW_TOTAL_WIDTH, 0.05, 0.07, [0, topY + 0.06, rz], look.railSteel));
    parts.push(box(ROW_TOTAL_WIDTH, 0.025, 0.085, [0, topY + 0.09, rz], look.railHead));
  }
  return merge(parts);
}

/** Lagoon water strip: sunken turquoise channel, deeper border water, and bright seafoam ripples. */
export function lagoonRowStrip(alt: boolean, look: CrossingWorldLook): BufferGeometry {
  const topY = ROW_SURFACE_Y.lagoon;
  const bodyH = 0.24;
  const cy = topY - bodyH / 2;
  const waterColor = alt ? look.waterDeep : look.water;

  const parts: BufferGeometry[] = [
    box(PLAYFIELD_COLUMNS, bodyH, 1, [0, cy, 0], waterColor),
    box(BORDER_APRON_WIDTH, bodyH, 1, [-APRON_CENTER, cy, 0], look.waterBorder),
    box(BORDER_APRON_WIDTH, bodyH, 1, [APRON_CENTER, cy, 0], look.waterBorder),
  ];

  // Soft varied aqua wave shimmer streaks so lagoon water reads organically (distinct from road dashes).
  for (let i = 0; i < 11; i++) {
    const x = -10.2 + i * 2.0 + (alt ? 0.55 : -0.3) + ((i * 19) % 5 - 2) * 0.12;
    const z = ((i * 53 + (alt ? 17 : 0)) % 7 - 3) * 0.11;
    const w = 0.28 + (i % 3) * 0.18;
    const tint = i % 2 === 0 ? '#93EBE8' : look.waterFoam;
    parts.push(box(w, 0.01, 0.036, [x, topY + 0.006, z], tint));
  }
  return merge(parts);
}
