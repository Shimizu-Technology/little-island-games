import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  Quaternion,
  Scene,
  Vector3,
  type AmbientLight,
  type DirectionalLight,
  type HemisphereLight,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import { defaultLook, normalizeLook, type IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { createMaterials, inflate, merge, type SceneMaterials } from '../../../kit3d/paint';
import { addLights, disposeScene } from '../../../kit3d/scene';
import type { Song3DLayout, Song3DRect } from '../play/layout';
import { buildSeatedIslander, poseSeatedIslander, type SeatedIslander } from './islander3d';
import { buildMina, measureMinaBounds, poseMina, type MinaLocalBounds, type MinaModel, type MinaPose } from './mina3d';
import { sandLetterGeometry, sandLetterTops } from './sandLetters';
import {
  COS_PITCH,
  GUIDE_RING_LIGHT,
  guideRingStrength,
  hash01,
  hexRgb,
  lathe,
  litRingGrowth,
  projectOffset,
  RING,
  ringGeometry,
  SAND_MARK,
  SHADOW,
  shellColour,
  shellModel,
  shellOf,
  SIN_PITCH,
  SONG3D_LIFT,
  SONG3D_LIT_GLOW,
  SONG3D_PITCH_DEG,
  SONG3D_WAVE_LIFT,
  sweep,
  symbolGeometry,
  SYMBOL_SIZE,
  waveStrength,
  drawnBoxOf,
  shadowOf,
  type Song3DShellLight,
  type V3,
} from './shells3d';

/**
 * The 3D Shell Song shore: one Guam beach at the tide line, with wet sand in front where the shells lie,
 * gentle surf at the water's edge, a strip of reef flat and its breaking line, the open sea to the
 * horizon, a headland on the horizon and a palm at each side (spec: "The shore, the shells and the
 * look"). The child's Home sky and weather are the only things that change it.
 *
 * The camera is fixed: orthographic, looking 45° down, one world unit one point on screen, framed on the
 * window's arena (the window less its safe insets) so the GL view fills the whole arena, under the 48 pt
 * bar too. It never moves, zooms or shakes. Each window has one framing, which the shell count and the
 * screen shown never change; a one-row window shows a wider shore, measured in shells.
 *
 * Coordinates: x is the window's x in points; the sand is the plane y = 0, and a point on it at depth z
 * is drawn at window y = z · sin 45°. Each shell's drawn middle lands exactly on its touch area's centre.
 * The board owns every rule and every clock: the stage draws a plain frame and moves nothing on its own.
 */

export const SONG3D_CAMERA_DISTANCE = 6000;
const NEAR = 1, FAR = 20000;
/** The cartoon outline, in points, for the shells and the scenery. */
export const SHORE_INK_PT = 1.7;
/** How far a model stays inside the arena's sides, and below the bar (or the HUD band under it). */
export const EDGE_PT = 3;
export const BAR_CLEAR_PT = 2;

export type Song3DShellLook = {
  readonly light: Song3DShellLight;
  /** Seconds since the shell took this light: the lit ring grows from it, the guide's ring breathes by it. */
  readonly since?: number;
};

/**
 * What the stage's choreography is doing on this frame:
 * - `rest`: the 1.0 s rest (or opening) before a song — Mina is already in her still singing pose,
 *   the Islander sits still, and surf and weather freeze.
 * - `playback`: Mina sings the song — identical stillness (no sway, blink, nod, surf, or weather
 *   motion); only the lit shell and its dot change.
 * - `turn`: the child's turn — Mina rests in her listening pose; the Islander may reach toward the
 *   tapped shell (dropped under Reduce Motion); surf and weather run gently (unless Reduce Motion).
 * - `slip`: a slip's "hmm" — Mina tilts her head so a child who can't hear still sees it.
 * - `cheer`: end of a song or level — Mina cheers (still celebratory pose under Reduce Motion).
 * - `picture`: Sound a Word's picture screen — Islander and Mina stay at the same height in the scene.
 */
export type Song3DChoreography = 'rest' | 'playback' | 'turn' | 'slip' | 'cheer' | 'picture';

export type Song3DIslanderReach = {
  /** Shell slot (0..count-1) the child tapped. */
  readonly slot: number;
  /** Reach strength in 0..1 (1 at peak reach when omitted). */
  readonly strength?: number;
};

/** What the board hands the stage each frame. Nothing here is read back by the rules. */
/** The scene only needs the geometry it draws. The lesson has no round controls or hit targets. */
export type Song3DShoreLayout = Pick<Song3DLayout, 'arena' | 'scene' | 'tableScene' | 'rows' | 'size' | 'picture'>
  & { readonly shells: readonly { readonly area: Song3DRect }[]; readonly controls?: Song3DRect };

export type Song3DStageFrame<Layout extends Song3DShoreLayout = Song3DLayout> = {
  /** SS1.06's layout for this window, shell count and screen (window points). */
  readonly layout: Layout;
  /** Each shell's light, by slot; a missing shell is unlit. */
  readonly shells?: readonly (Song3DShellLook | undefined)[];
  /** Lowercase sound marks by shell slot in Sound a Word. */
  readonly letters?: string;
  /** Seconds since the post-song wave began, or null. */
  readonly wave?: number | null;
  /** The shore's own clock in seconds (surf and weather). Frozen automatically during `rest` and `playback`. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Home's sky and weather (a clear day when left out). */
  readonly atmosphere?: Atmosphere;
  /** The child's saved Islander look (`defaultLook` when left out). Never costumed by star unlocks. */
  readonly islanderLook?: IslanderLook;
  /** Mina's chosen star outfit (`island` when left out). */
  readonly outfit?: OutfitId;
  /** Whose turn it is and what the characters are doing (`turn` when left out). */
  readonly phase?: Song3DChoreography;
  /** World and Free Play rounds can use spare scene space or the flanks to sit nearer the shells. */
  readonly seatNearShells?: boolean;
  /** Seconds into Mina's cheer (used only in `cheer` when `!reducedMotion`). */
  readonly cheerTime?: number;
  /** Which shell the Islander is reaching toward on the child's turn (dropped under Reduce Motion and outside `turn`). */
  readonly reach?: Song3DIslanderReach | null;
};

export type ShoreWorldOptions = {
  readonly atmosphere?: Atmosphere;
  readonly islanderLook?: IslanderLook;
  readonly outfit?: OutfitId;
};

// ---------------------------------------------------------------------------------------------
// The look: our own Guam shore palette, by Home sky, and how each weather changes it.
// ---------------------------------------------------------------------------------------------

export const SHORE_ACTORS = {
  /** Wet sand: the glossy edge by the water, the wet sand the shells lie on, and a little drier near the camera. */
  sandEdge: '#B39871',
  sandWet: '#C8AE87',
  sandNear: '#D3BB94',
  trunk: '#94704B',
  trunkRing: '#76583A',
  frond: '#3F8E46',
  frondDark: '#2F7238',
  coconut: '#6A4829',
  /** The low mound of loose sand a palm's trunk stands in. */
  sandMound: '#BBA07A',
  rock: '#9A9180',
  rockDark: '#7F7768',
  cliffGreen: '#4E8B45',
  cliffGreenDark: '#3C7337',
} as const;

export type ShoreSky = {
  readonly skyTop: string; readonly skyHorizon: string;
  readonly seaFar: string; readonly seaNear: string;
  readonly reef: string; readonly reefPatch: string; readonly shallow: string; readonly foam: string;
  readonly hemiSky: string; readonly hemiGround: string; readonly hemiIntensity: number;
  readonly ambientIntensity: number;
  readonly sunColor: string; readonly sunIntensity: number; readonly sunPosition: readonly [number, number, number];
};

export const SHORE_SKIES: Record<Atmosphere['timeOfDay'], ShoreSky> = {
  day: {
    skyTop: '#3F9FDB', skyHorizon: '#C2E8F1', seaFar: '#2477AA', seaNear: '#2C93B6',
    reef: '#52C2B3', reefPatch: '#3B9C90', shallow: '#86D8C5', foam: '#F6FCFA',
    hemiSky: '#E8F4FF', hemiGround: '#B8946A', hemiIntensity: 1.1, ambientIntensity: 0.12,
    sunColor: '#FFF1DC', sunIntensity: 2.4, sunPosition: [-5, 9, 8],
  },
  sunset: {
    skyTop: '#C46E7C', skyHorizon: '#FFC791', seaFar: '#566C96', seaNear: '#6A86A8',
    reef: '#6DA8A4', reefPatch: '#55878A', shallow: '#A2C9B6', foam: '#FFF3E6',
    hemiSky: '#FFE3CC', hemiGround: '#A98468', hemiIntensity: 1.05, ambientIntensity: 0.14,
    sunColor: '#FFD3A8', sunIntensity: 2.2, sunPosition: [-8, 5, 7],
  },
  night: {
    skyTop: '#101A3C', skyHorizon: '#2D3B70', seaFar: '#132E57', seaNear: '#1A4068',
    reef: '#1F5B6D', reefPatch: '#174759', shallow: '#2D6F7E', foam: '#C6D3E8',
    // A cool moon and a soft fill: the shore reads at bedtime, and a lit shell glows against it.
    hemiSky: '#C8D2F5', hemiGround: '#6E6478', hemiIntensity: 0.8, ambientIntensity: 0.14,
    sunColor: '#D6E0FF', sunIntensity: 1.1, sunPosition: [-4, 9, 6],
  },
};

/** The particle each weather draws. */
export const SHORE_PARTICLE = { none: -1, drop: 0, flake: 1, leaf: 2, spark: 3 } as const;

export type ShoreWeather = {
  readonly skyTint: string; readonly tint: number; readonly sun: number;
  readonly particle: string; readonly particleAlt: string;
  readonly form: number; readonly fall: number; readonly drift: boolean;
};

export const SHORE_WEATHER: Record<Atmosphere['weather'], ShoreWeather> = {
  clear: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#FFFFFF', particleAlt: '#FFFFFF', form: SHORE_PARTICLE.none, fall: 0, drift: false },
  rain: { skyTint: '#8C99A4', tint: 0.42, sun: 0.82, particle: '#DCEBF5', particleAlt: '#B8D2E4', form: SHORE_PARTICLE.drop, fall: 220, drift: false },
  snow: { skyTint: '#DDE5EE', tint: 0.32, sun: 0.92, particle: '#FFFFFF', particleAlt: '#EAF2FF', form: SHORE_PARTICLE.flake, fall: 26, drift: true },
  leaves: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#D98A3E', particleAlt: '#7FA34A', form: SHORE_PARTICLE.leaf, fall: 20, drift: true },
  fireflies: { skyTint: '#FFFFFF', tint: 0, sun: 1, particle: '#FFF07A', particleAlt: '#D8FF8A', form: SHORE_PARTICLE.spark, fall: 4, drift: true },
};

export type ResolvedShoreLook = {
  readonly atmosphere: Atmosphere;
  readonly sky: ShoreSky;
  readonly weather: ShoreWeather;
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly seaFar: string;
  readonly seaNear: string;
  readonly sunIntensity: number;
};

export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const out = [16, 8, 0].map(s => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t));
  return `#${out.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** The shore under a Home sky and weather. */
export function resolveShoreLook(atmosphere: Atmosphere = defaultAtmosphere): ResolvedShoreLook {
  const sky = SHORE_SKIES[atmosphere.timeOfDay] ?? SHORE_SKIES.day;
  const weather = SHORE_WEATHER[atmosphere.weather] ?? SHORE_WEATHER.clear;
  const tint = (hex: string, share = 1) => mixHex(hex, weather.skyTint, weather.tint * share);
  return {
    atmosphere, sky, weather,
    skyTop: tint(sky.skyTop), skyHorizon: tint(sky.skyHorizon),
    seaFar: tint(sky.seaFar, 0.6), seaNear: tint(sky.seaNear, 0.5),
    sunIntensity: sky.sunIntensity * weather.sun,
  };
}

// ---------------------------------------------------------------------------------------------
// The framing: where the camera puts everything on this window (pure).
// ---------------------------------------------------------------------------------------------

export type ShoreShellSpot = {
  readonly area: Song3DRect;
  /** The touch area's centre, where the shell's drawn middle lands. */
  readonly centre: readonly [number, number];
};

export type ShoreFraming = {
  readonly arena: Song3DRect;
  /** The bottom of the bar, or of the HUD band under it: no model reaches above this. */
  readonly barBottom: number;
  /** The scene strip as the layout table gives it (the full reserve): the backdrop is fixed to it. */
  readonly sceneTop: number;
  readonly sceneBottom: number;
  readonly horizon: number;
  readonly reefEdge: number;
  /** The water's edge. Sand runs from here to the bottom of the arena. */
  readonly shore: number;
  /** The headland's waterline and its height on screen. */
  readonly headland: { readonly left: number; readonly right: number; readonly waterline: number; readonly rise: number };
  /** Each palm's box on screen: its base on the sand behind the shells, whole inside the arena and below the bar. */
  readonly palms: readonly { readonly side: -1 | 1; readonly box: Song3DRect }[];
  readonly oneRow: boolean;
  /** How wide the shore shows, in shell sizes. */
  readonly shoreWidth: number;
  readonly seatAdvance: number;
  readonly flanks?: { readonly left: Song3DRect; readonly right: Song3DRect };
  readonly shells: readonly ShoreShellSpot[];
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Frame the shore and find the safe seating bands around the shell and controls areas. */
export function shoreFraming(layout: Song3DShoreLayout, seatNearShells = false): ShoreFraming {
  const arena = layout.arena, sceneTop = layout.scene.y, sceneH = layout.tableScene;
  const sceneBottom = sceneTop + sceneH, barBottom = sceneTop - 8;
  const rise = clamp(Math.round(0.2 * sceneH), 12, 64);
  const horizon = Math.round(Math.max(sceneTop + Math.min(0.3 * sceneH, 150), barBottom + BAR_CLEAR_PT + rise + 4));
  const shore = Math.round(sceneBottom - clamp(0.36 * sceneH, 22, 150));
  const reefEdge = Math.round(horizon + 0.32 * (shore - horizon));
  const W = arena.width;
  // Keep the characters at their fitted size. Only move their feet into spare scene space,
  // leaving room for the front of the pose and the rings around the shells.
  const spare = layout.scene.height - sceneH;
  const shellTop = Math.min(...layout.shells.map(s => s.area.y));
  const seatAdvance = seatNearShells && !layout.picture && spare >= 80
    ? Math.max(0, Math.min(spare - 36, Math.round(arena.height / 4), shellTop - 8 - sceneBottom))
    : 0;
  const width = clamp(rise * 2.7, 36, 0.28 * W);
  const right = arena.x + Math.min(W - EDGE_PT - 4, 0.6 * W + width);
  const headland = { left: right - width, right, waterline: horizon + 3, rise };
  const palmBase = sceneBottom - 4, palmTop = barBottom + BAR_CLEAR_PT;
  // Let upright palms scale with the strip height (including iPad upright) so they never read shorter than the child.
  const palmH = Math.min(palmBase - palmTop, W < arena.height ? Math.max(300, Math.round(0.42 * arena.height)) : 300);
  // On upright screens, use taller slender palms tucked near the arena sides so they stand taller
  // than the seated child while leaving generous open sand between them for Islander and Mina.
  const palmShare = W < arena.height ? 0.125 : 0.3;
  const compactFlanks = seatNearShells && !layout.picture && !seatAdvance && W > arena.height && layout.rows === 1;
  const palmW = Math.min(palmShare * W, (compactFlanks ? 0.28 : 0.95) * palmH);
  const palmEdge = compactFlanks ? 0 : EDGE_PT;
  const rightH = palmH * (W < arena.height ? 0.94 : 0.99);
  const rightW = palmW * (W < arena.height ? 0.88 : 0.98);
  const palms = [
    { side: -1 as const, box: { x: arena.x + palmEdge, y: palmBase - palmH, width: palmW, height: palmH } },
    { side: 1 as const, box: { x: arena.x + W - palmEdge - rightW, y: palmBase - rightH, width: rightW, height: rightH } },
  ];
  const flankTop = sceneTop + 2;
  const flankHeight = (layout.controls?.y ?? sceneTop) - 8 - flankTop;
  const flankLeft = palms[0].box.x + palms[0].box.width + 4, flankRight = palms[1].box.x - 4;
  const shellLeft = Math.min(...layout.shells.map(s => s.area.x));
  const shellRight = Math.max(...layout.shells.map(s => s.area.x + s.area.width));
  const flanks = compactFlanks && flankHeight > 0 ? {
    left: { x: flankLeft, y: flankTop, width: Math.max(0, shellLeft - 8 - flankLeft), height: flankHeight },
    right: { x: shellRight + 8, y: flankTop, width: Math.max(0, flankRight - shellRight - 8), height: flankHeight },
  } : undefined;
  return {
    arena, barBottom, sceneTop, sceneBottom, horizon, reefEdge, shore, headland, palms,
    oneRow: layout.rows === 1, shoreWidth: W / layout.size, seatAdvance, flanks,
    shells: layout.shells.map(s => ({ area: s.area, centre: [s.area.x + s.area.width / 2, s.area.y + s.area.height / 2] as const })),
  };
}

/** The world point drawn at window point (sx, sy), `d` points behind the sand's origin plane along the view. */
export function worldAt(sx: number, sy: number, d: number): V3 {
  return [sx, -sy * COS_PITCH - d * SIN_PITCH, sy * SIN_PITCH - d * COS_PITCH];
}
/** The sand's depth z drawn at window y. */
export const sandZ = (sy: number) => sy / SIN_PITCH;
/** Where a world point is drawn, in window points. */
export const windowPoint = (x: number, y: number, z: number): [number, number] => [x, z * SIN_PITCH - y * COS_PITCH];

export function applyShoreCamera(camera: OrthographicCamera, arena: Song3DRect): void {
  camera.up.set(0, 1, 0);
  camera.position.set(0, SONG3D_CAMERA_DISTANCE * SIN_PITCH, SONG3D_CAMERA_DISTANCE * COS_PITCH);
  camera.lookAt(0, 0, 0);
  camera.left = arena.x; camera.right = arena.x + arena.width;
  camera.top = -arena.y; camera.bottom = -(arena.y + arena.height);
  camera.near = NEAR; camera.far = FAR; camera.zoom = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

// ---------------------------------------------------------------------------------------------
// Backdrop geometry, in points.
// ---------------------------------------------------------------------------------------------

/** A flat strip of rows on a plane: each row a window y and its colour; `at(sx, sy)` places a point. */
function rows(left: number, right: number, bands: readonly [number, string, number?][], at: (sx: number, sy: number) => V3, columns = 2, alpha = false): BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const [sy, hex, a] of bands) {
    const c = hexRgb(hex);
    for (let i = 0; i <= columns; i++) { pos.push(...at(left + ((right - left) * i) / columns, sy)); col.push(...c, ...(alpha ? [a ?? 1] : [])); }
  }
  const n = columns + 1;
  for (let r = 0; r < bands.length - 1; r++) for (let i = 0; i < columns; i++) {
    const a = r * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, alpha ? 4 : 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  g.dispose();
  return flat;
}

/** A flat blob lying on a plane at height y: a soft irregular disc, `rx` × `rz` points on screen. */
function blob(cx: number, sy: number, rx: number, ry: number, y: number, hex: string, seed: number): BufferGeometry {
  const pos: number[] = [], c = hexRgb(hex), n = 14;
  const z0 = sandZ(sy);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1) / n) * 2 * Math.PI;
    const k0 = 0.75 + 0.35 * hash01(seed * 31 + i), k1 = 0.75 + 0.35 * hash01(seed * 31 + ((i + 1) % n));
    // Centre, then the rim counter-clockwise seen from above, so each face turns up (+Y) toward the camera.
    pos.push(cx, y, z0, cx + rx * k0 * Math.cos(a0), y, z0 - (ry * k0 * Math.sin(a0)) / SIN_PITCH, cx + rx * k1 * Math.cos(a1), y, z0 - (ry * k1 * Math.sin(a1)) / SIN_PITCH);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => c).flat(), 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The sky: a sheet facing the camera behind the horizon, top to horizon. */
function skyGeometry(f: ShoreFraming, look: ResolvedShoreLook): BufferGeometry {
  const a = f.arena, d = -f.horizon + 60;
  const mid = mixHex(look.skyTop, look.skyHorizon, 0.55);
  return rows(a.x - 20, a.x + a.width + 20, [[a.y - 20, look.skyTop], [a.y + (f.horizon - a.y) * 0.55, mid], [f.horizon + 30, look.skyHorizon]], (sx, sy) => worldAt(sx, sy, d));
}

/** The sea's plane, just under the sand's, and how far above it the reef patches lie: well clear of a 16-bit depth step (20000 / 65536 ≈ 0.3), so they never fight the sea. */
export const SEA_Y = -0.3, REEF_PATCH_RISE = 1.2;

/** The sea from the horizon to the water's edge: open sea, the reef's breaking line, the reef flat and the shallows. */
function seaGeometry(f: ShoreFraming, look: ResolvedShoreLook): BufferGeometry {
  const a = f.arena, s = look.sky, L = a.x - 20, R = a.x + a.width + 20, y = SEA_Y;
  const onSea = (sx: number, sy: number): V3 => [sx, y, (sy + y * COS_PITCH) / SIN_PITCH];
  const reefTop = f.reefEdge + 1.5;
  const parts = [rows(L, R, [
    [f.horizon, look.seaFar], [f.reefEdge - 1, look.seaNear], [reefTop, s.reef],
    [reefTop + (f.shore - reefTop) * 0.6, s.reef], [f.shore + 8, s.shallow],
  ], onSea)];
  // Darker patches of reef on the flat, never on the breaking line or the shallows.
  const band = f.shore - reefTop;
  const count = Math.round(clamp(a.width / 46, 6, 22));
  for (let i = 0; i < count; i++) {
    const cx = a.x + ((i + 0.3 + 0.4 * hash01(i * 7 + 3)) / count) * a.width;
    const ry = clamp(band * 0.12, 1.2, 12), sy = reefTop + band * (0.25 + 0.4 * hash01(i * 7 + 5));
    parts.push(blob(cx, sy, ry * (2.2 + 1.4 * hash01(i * 7 + 1)), ry, SEA_Y + REEF_PATCH_RISE, s.reefPatch, i + 1));
  }
  const sea = merge(parts);
  for (const g of parts) g.dispose();
  return sea;
}

/** Wet sand from the water's edge to below the arena, with a glossy band by the water. */
/** The sand's colour bands down the screen: the glossy edge by the water, the wet sand, the drier sand near the camera. */
function sandBands(f: ShoreFraming): [number, string][] {
  const a = f.arena, A = SHORE_ACTORS, bottom = a.y + a.height + 20;
  const edge = Math.min(f.shore + clamp((f.sceneBottom - f.shore) * 0.3, 5, 22), f.sceneBottom);
  return [[f.shore - 1, A.sandEdge], [edge, A.sandWet], [bottom, A.sandNear]];
}
function sandGeometry(f: ShoreFraming): BufferGeometry {
  const a = f.arena;
  return rows(a.x - 20, a.x + a.width + 20, sandBands(f), (sx, sy) => [sx, 0, sandZ(sy)]);
}
/** The sand's colour drawn at window y (its bands blend straight down the screen). */
function sandAt(f: ShoreFraming, sy: number): V3 {
  const bands = sandBands(f);
  for (let i = 1; i < bands.length; i++) {
    if (sy <= bands[i][0] || i === bands.length - 1) {
      const [y0, h0] = bands[i - 1], [y1, h1] = bands[i], t = clamp((sy - y0) / Math.max(1e-6, y1 - y0), 0, 1), a = hexRgb(h0), b = hexRgb(h1);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  return hexRgb(bands[0][1]);
}

/** Gentle surf: foam along the water's edge and a broken white line where the reef breaks the swell. */
function foamGeometry(f: ShoreFraming, look: ResolvedShoreLook): BufferGeometry {
  const a = f.arena, foam = hexRgb(look.sky.foam), pos: number[] = [], col: number[] = [];
  const quad = (x0: number, x1: number, top0: number, top1: number, bot0: number, bot1: number, y: number) => {
    const p = (sx: number, sy: number): V3 => [sx, y, (sy + y * COS_PITCH) / SIN_PITCH];
    pos.push(...p(x0, top0), ...p(x0, bot0), ...p(x1, top1), ...p(x1, top1), ...p(x0, bot0), ...p(x1, bot1));
    for (let k = 0; k < 6; k++) col.push(...foam);
  };
  const L = a.x - 24, R = a.x + a.width + 24, steps = Math.ceil((R - L) / 14);
  const lace = clamp((f.shore - f.reefEdge) * 0.09, 1.6, 4.5);
  for (let i = 0; i < steps; i++) {
    const x0 = L + i * 14, x1 = x0 + 14;
    const w0 = Math.sin(x0 * 0.05) * 1.2 + Math.sin(x0 * 0.13) * 0.6, w1 = Math.sin(x1 * 0.05) * 1.2 + Math.sin(x1 * 0.13) * 0.6;
    quad(x0, x1, f.shore - lace, f.shore - lace, f.shore + 1.2 + w0, f.shore + 1.2 + w1, 0.25);
  }
  // The breaking line: dashes along the reef's edge.
  const h = clamp((f.shore - f.horizon) * 0.03, 1.1, 3.2);
  for (let x = L, k = 0; x < R; k++) {
    // Uneven white water: long and short breaks, each a little thicker in its middle, some a touch nearer.
    const len = 5 + 22 * hash01(k * 3 + 1), gap = 3 + 12 * hash01(k * 3 + 2), dy = (hash01(k * 3 + 3) - 0.5) * h * 1.4, th = h * (0.6 + 0.7 * hash01(k * 5 + 7));
    const mid = x + len / 2, y = f.reefEdge + dy;
    quad(x, mid, y, y - th / 2, y, y + th / 2, 0.1);
    quad(mid, x + len, y - th / 2, y, y + th / 2, y, 0.1);
    x += len + gap;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

/** Scale and place a model's parts so its drawn box fits `box` (whole), its base on the box's bottom; `anchor` pins a side. */
type Fit = { readonly k: number; readonly x: number; readonly z: number };
/** The uniform scale and move that fit a drawn box (and its ink, `inset` beyond it) into `whole`, anchored left, centre or right, on its foot. */
function fitOf(b: ReturnType<typeof drawnBoxOf>, whole: Song3DRect, anchor: -1 | 0 | 1, inset = SHORE_INK_PT): Fit {
  const box = { x: whole.x + inset, y: whole.y + inset, width: whole.width - 2 * inset, height: whole.height - 2 * inset };
  const k = Math.min(box.height / b.height, box.width / b.width);
  const x = anchor < 0 ? box.x - k * b.minX : anchor > 0 ? box.x + box.width - k * b.maxX : box.x + box.width / 2 - k * b.cx;
  return { k, x, z: sandZ(box.y + box.height - k * b.maxY) };
}
/** A fitted copy of a model: positions scaled and moved in one pass; a uniform scale leaves normals and colours as they are. */
function fitted(g: BufferGeometry, f: Fit): BufferGeometry {
  const src = g.getAttribute('position').array as Float32Array, pos = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) { pos[i] = src[i] * f.k + f.x; pos[i + 1] = src[i + 1] * f.k; pos[i + 2] = src[i + 2] * f.k + f.z; }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  for (const name of ['normal', 'color'] as const) { const at = g.getAttribute(name); if (at) out.setAttribute(name, at.clone()); }
  return out;
}

/** A model built once, in its own units, and fitted to each window: the inked body, a bare part with no outline, and their drawn box. */
type Prop = { readonly body: BufferGeometry; readonly bare: BufferGeometry | null; readonly box: ReturnType<typeof drawnBoxOf> };
function propOf(inked: BufferGeometry[], bare: BufferGeometry[]): Prop {
  const box = drawnBoxOf([...inked, ...bare]);
  const out = { body: merge(inked), bare: bare.length ? merge(bare) : null, box };
  for (const g of [...inked, ...bare]) g.dispose();
  return out;
}

const smoothstep = (e0: number, e1: number, x: number) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/** The palm's mound, fitted: loose sand at the trunk, fading at its rim into the beach colour it stands on (`rim`). */
function tintMound(src: BufferGeometry, out: BufferGeometry, rim: V3): BufferGeometry {
  const p = src.getAttribute("position"), c = out.getAttribute("color"), loose = hexRgb(SHORE_ACTORS.sandMound);
  for (let i = 0; i < p.count; i++) {
    // How far out from the trunk the vertex lies (the mound is built round the origin, MOUND wide and deep).
    const t = smoothstep(0.35, 0.95, Math.hypot(p.getX(i) / MOUND[0], p.getZ(i) / MOUND[1]));
    c.setXYZ(i, loose[0] + (rim[0] - loose[0]) * t, loose[1] + (rim[1] - loose[1]) * t, loose[2] + (rim[2] - loose[2]) * t);
  }
  c.needsUpdate = true;
  return out;
}
const MOUND: [number, number] = [14, 8];

/** A palm, base at the origin, leaning toward `side`: a ringed curved trunk, a crown of drooping fronds and three coconuts. */
function palmProp(side: -1 | 1, seed: number, slim = false): Prop {
  const A = SHORE_ACTORS;
  const trunkR = slim ? 4.3 : 6;
  const trunkH = slim ? 265 : 100;
  const leanX = slim ? 7 : 20;
  const crown: V3 = [side * leanX, trunkH, -4];
  const bez = (v: number): V3 => {
    const c: V3 = [side * (slim ? 1.5 : 3), trunkH * 0.55, 0], u = 1 - v;
    return [2 * u * v * c[0] + v * v * crown[0], 2 * u * v * c[1] + v * v * crown[1], 2 * u * v * c[2] + v * v * crown[2]];
  };
  const tone = (hex: string): V3 => hexRgb(hex);
  const trunk = sweep(10, 26, v => (v <= 0.02 ? bez(0) : v >= 0.98 ? bez(1) : bez((v - 0.02) / 0.96)), () => [0, 0, 1],
    v => trunkR * (1 - 0.42 * v) * Math.min(1, v * 25, (1 - v) * 25), v => trunkR * (1 - 0.42 * v) * Math.min(1, v * 25, (1 - v) * 25),
    (_u, v) => tone(((v * (slim ? 22 : 13)) % 1) < 0.22 ? A.trunkRing : A.trunk));
  // The trunk stands in a low mound of loose sand, so it reads as rooted in the beach. The mound has no ink
  // outline and no edge: it swells from the trunk and meets the beach flat, and each window tints its rim to
  // the beach colour where it stands (`tintMound`), so it never reads as a saucer under the trunk. (Its rim
  // stands just clear of the sand, so the two never fight.)
  const mound = lathe(18, 16, v => (v <= 0.95 ? [v / 0.95, 0.6 + 2.6 * Math.pow(1 - (v / 0.95) ** 2, 2)] : [0, 0.6]), () => tone(A.sandMound), MOUND);
  { const p = mound.getAttribute('position'), n = mound.getAttribute('normal'); for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.61) n.setXYZ(i, 0, 1, 0); }
  const parts = [trunk];
  const fronds = 8;
  for (let i = 0; i < fronds; i++) {
    const ang = (i / fronds) * 2 * Math.PI + 0.3 * hash01(seed * 17 + i);
    const dir: V3 = [Math.cos(ang), 0, Math.sin(ang) * 0.75];
    const len = (slim ? 22 : 44) + (slim ? 5 : 10) * hash01(seed * 17 + i + 40);
    const droop = (slim ? 20 : 24) + (slim ? 4 : 8) * hash01(seed * 17 + i + 80);
    const along = (v: number): V3 => [crown[0] + dir[0] * len * v, crown[1] + 9 * Math.sin(Math.PI * v * 0.7) - droop * v * v, crown[2] + dir[2] * len * v];
    const sideOf = (): V3 => [-dir[2], 0, dir[0]];
    const dark = i % 2 === 0;
    parts.push(sweep(7, 11, along, sideOf, v => (slim ? 5.8 : 7.5) * Math.pow(Math.sin(Math.PI * Math.min(1, v * 1.1)), 0.7), v => 1.3 * Math.pow(Math.sin(Math.PI * v), 0.5),
      (u, v) => tone(dark !== (Math.floor(v * 9) % 2 === 0) || Math.abs(Math.cos(2 * Math.PI * u)) < 0.3 ? A.frond : A.frondDark)));
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * Math.PI + 0.6;
    const cr = slim ? 3.1 : 3.6;
    parts.push(lathe(10, 7, v => [cr * Math.sin(Math.PI * v), cr * Math.cos(Math.PI * v)], () => tone(A.coconut)).translate(crown[0] + 3.8 * Math.cos(a), crown[1] - 4.2, crown[2] + 3.8 * Math.sin(a)));
  }
  return propOf(parts, [mound]);
}

/** The headland: a limestone mass with a green top, standing out of the sea, base at the origin, its foot below the waterline. */
function headlandProp(): Prop {
  const A = SHORE_ACTORS;
  // A limestone block: a low green cap, then a steep cliff face falling straight into the sea, streaked downward.
  const mass = (w: number, d: number, h: number, lean: number, seed: number) => lathe(40, 18, v => {
    if (v <= 0.3) { const t = v / 0.3; return [0.82 * Math.sqrt(t), h * (1 - 0.1 * t * t)]; }
    if (v <= 0.9) { const t = (v - 0.3) / 0.6; return [0.82 + 0.18 * Math.pow(t, 2.2), h * 0.9 * (1 - t) - 1 * t]; }
    const t = (v - 0.9) / 0.1;
    return [1 - t, -1];
  }, (u, v) => {
    if (v <= 0.33) return hexRgb(hash01(Math.floor(u * 13) + seed) < 0.5 ? A.cliffGreen : A.cliffGreenDark);
    return hexRgb(hash01(Math.floor(u * 26) + seed * 7) < 0.45 ? A.rockDark : A.rock);
  }, [w, d]).applyMatrix4(new Matrix4().makeShear(0, 0, lean, 0, 0, 0));
  return propOf([mass(34, 10, 34, 0.18, 3), mass(22, 8, 20, -0.12, 11).translate(30, 0, 4)], []);
}

// ---------------------------------------------------------------------------------------------
// The world.
// ---------------------------------------------------------------------------------------------

/** The sand picture's foot above its touch area's bottom, its least gap below the shell's ink, and its ridge's growth (shares of `D`). */
export const SYMBOL_FOOT = 0.035, SYMBOL_GAP = 0.012, SYMBOL_RIDGE = 1.22;
const SAND_LETTER_SIZE = 0.34;
const SAND_LETTER_TOP = sandLetterTops(SYMBOL_RIDGE);
const LIT_RING_HEIGHT = 0.34;
/** The picture's two layers: the pale ridge of sand and the groove inside it, each a height above the sand (pt) and a growth. */
const SAND_LAYERS = [{ y: 0.5, hex: SAND_MARK.ridge, grow: SYMBOL_RIDGE }, { y: 0.8, hex: SAND_MARK.groove, grow: 1 }] as const;
/** How far each slot's picture reaches above its middle on screen, per unit of size (its ridge's top). */
const SYMBOL_TOP = Array.from({ length: 6 }, (_, slot) => {
  const g = symbolGeometry(shellOf(slot).symbol, 1, 0, SAND_MARK.ridge, SYMBOL_RIDGE);
  g.computeBoundingBox();
  const top = -g.boundingBox!.min.z * SIN_PITCH;
  g.dispose();
  return top;
});

export const SHORE_POOLS = { weather: 56 } as const;

type ShellMeshes = {
  readonly group: Group;
  readonly body: Mesh;
  readonly ink: Mesh;
  readonly material: MeshLambertMaterial;
  readonly litRing: Mesh;
  readonly guideRing: Mesh;
  readonly litRingMat: MeshBasicMaterial;
  readonly guideRingMat: MeshBasicMaterial;
  offset: readonly [number, number];
  /** Where its footprint's origin lies on the sand, and its size. */
  base: { x: number; z: number; size: number };
};

export type ShoreFrameStats = { drawCalls: number; triangles: number };

const backdropKey = (l: Song3DShoreLayout, seatNearShells?: boolean) =>
  [l.arena.x, l.arena.y, l.arena.width, l.arena.height, l.scene.y, l.tableScene, l.size, l.rows,
    seatNearShells ? l.scene.height : 0, seatNearShells ? l.controls?.y : 0, seatNearShells && Boolean(l.picture)].join('|');
const shellsKey = (l: Song3DShoreLayout) => [l.size, ...l.shells.map(s => `${s.area.x},${s.area.y},${s.area.width},${s.area.height}`)].join('|');
const lookKey = (a: Atmosphere) => `${a.timeOfDay}|${a.weather}`;
const islanderLookKey = (look: IslanderLook) => {
  const n = normalizeLook(look);
  return Object.keys(n).sort().map(k => `${k}=${n[k as keyof IslanderLook] ?? ''}`).join('|');
};

/** Every texture a material holds (maps of any kind). */
function texturesOf(material: Material): Texture[] {
  const out: Texture[] = [];
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    if (value && typeof value === 'object' && (value as Texture).isTexture) out.push(value as Texture);
  }
  return out;
}

/** Everything a scene graph holds on the GPU: geometries, materials and textures. */
export function gpuResourcesOf(root: Object3D): { geometries: Set<BufferGeometry>; materials: Set<Material>; textures: Set<Texture> } {
  const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), textures = new Set<Texture>();
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    geometries.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      materials.add(mat);
      for (const t of texturesOf(mat)) textures.add(t);
    }
  });
  const bg = (root as { background?: unknown }).background as Texture | undefined;
  if (bg && bg.isTexture) textures.add(bg);
  return { geometries, materials, textures };
}

/** The 3D Guam shore, its six shells, the child's seated Islander, and 3D Mina. Drawn from a plain frame each update. */
export class ShoreWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, NEAR, FAR);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  islander: SeatedIslander;
  mina: MinaModel;

  private framingNow: ShoreFraming | null = null;
  private layoutNow: Song3DShoreLayout | null = null;
  private backdropAt = '';
  private shellsAt = '';
  private lookAt = '';
  private lookNow: ResolvedShoreLook = resolveShoreLook();
  private islanderAt: string;
  private lastLookRef: IslanderLook | null = null;
  private outfitNow: OutfitId;
  private minaBounds: MinaLocalBounds;
  private islanderCenterX = 0;
  private islanderCenterY = 0;
  private freezeStartClock: number | null = null;
  private pausedOffset = 0;
  private readonly islanderHolder = new Group();
  private readonly minaHolder = new Group();
  private readonly hemi: HemisphereLight;
  private readonly ambient: AmbientLight;
  private readonly sun: DirectionalLight;
  /** Geometries this world built and still holds (freed on replace and on dispose). */
  private readonly owned = new Set<BufferGeometry>();
  private readonly extraMaterials: Material[] = [];

  private readonly sky: Mesh;
  private readonly sea: Mesh;
  private readonly sand: Mesh;
  private readonly foam: Mesh;
  private readonly palmsLit: Mesh;
  private readonly palmsInk: Mesh;
  private readonly headLit: Mesh;
  private readonly headInk: Mesh;
  private readonly shadows: Mesh;
  private readonly symbols: Mesh;
  private readonly weather: InstancedMesh;
  private weatherCount = 0;
  readonly shells: readonly ShellMeshes[];
  /** The ink thickness (model units) the shells' hulls were built for. */
  private shellInk = 0;
  private readonly bodies: ReturnType<typeof shellModel>[];
  /** Each shell's drawn height, a share of `D`. */
  /** How far below its drawn middle each shell's ink outline reaches, in units of D, at the current ink thickness. */
  private inkFoot: number[] = [];
  /** Each shell's footprint on the sand, for its shadow (the models never change). */
  private readonly footprints: ReturnType<typeof shadowOf>[];
  /** The palms (wide & tall-slender upright variants) and the headland in their own units, built lazily. */
  private props: { readonly palmsWide: Prop[]; readonly palmsSlim: Prop[]; readonly head: Prop } | null = null;

  constructor(init: Atmosphere | ShoreWorldOptions = defaultAtmosphere) {
    const opts: ShoreWorldOptions = 'timeOfDay' in init ? { atmosphere: init } : init;
    const atmosphere = opts.atmosphere ?? defaultAtmosphere;
    const initialLook = opts.islanderLook ?? defaultLook;
    this.outfitNow = opts.outfit ?? 'island';
    this.lastLookRef = initialLook;
    this.islanderAt = islanderLookKey(initialLook);
    const m = this.materials;
    addLights(this.scene);
    const lights = this.scene.children as unknown as { isHemisphereLight?: boolean; isAmbientLight?: boolean; isDirectionalLight?: boolean }[];
    this.hemi = lights.find(l => l.isHemisphereLight) as unknown as HemisphereLight;
    this.ambient = lights.find(l => l.isAmbientLight) as unknown as AmbientLight;
    this.sun = lights.find(l => l.isDirectionalLight) as unknown as DirectionalLight;

    const placeholder = () => this.own(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)));
    const mesh = (name: string, mat: Material, order = 0) => { const x = new Mesh(placeholder(), mat); x.name = name; x.renderOrder = order; x.frustumCulled = false; this.scene.add(x); return x; };
    this.sky = mesh('sky', m.glowFlat, -10);
    this.sea = mesh('sea', m.glowFlat);
    this.sand = mesh('sand', m.lit);
    this.foam = mesh('foam', m.glowFlat);
    this.headLit = mesh('headland.lit', m.lit);
    this.headInk = mesh('headland.ink', m.ink);
    this.palmsLit = mesh('palms.lit', m.lit);
    this.palmsInk = mesh('palms.ink', m.ink);
    this.shadows = mesh('shadows', m.shadow, 1);
    this.symbols = mesh('symbols', m.lit);
    this.weather = new InstancedMesh(placeholder(), m.glow, SHORE_POOLS.weather);
    this.weather.name = 'weather';
    this.weather.count = 0;
    this.weather.visible = false;
    this.weather.frustumCulled = false;
    this.scene.add(this.weather);

    this.islanderHolder.name = 'islander.holder';
    this.minaHolder.name = 'mina.holder';
    this.islander = buildSeatedIslander(initialLook, m);
    this.islanderHolder.add(this.islander.rig.root);
    this.mina = buildMina(this.outfitNow, m);
    this.minaBounds = measureMinaBounds(this.mina);
    this.minaHolder.add(this.mina.root);
    this.scene.add(this.islanderHolder, this.minaHolder);

    this.bodies = Array.from({ length: 6 }, (_, slot) => shellModel(slot, 0.02));
    this.footprints = this.bodies.map(b => shadowOf(b.lit));
    this.shellInk = 0.02;
    this.shells = this.bodies.map((model, slot) => {
      const material = new MeshLambertMaterial({ vertexColors: true, color: shellColour(slot, 'unlit') });
      const ringMat = () => new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, color: '#FFFFFF' });
      const litRingMat = ringMat(), guideRingMat = ringMat();
      guideRingMat.color.set(mixHex(GUIDE_RING_LIGHT, shellOf(slot).lit, 0.35));
      this.extraMaterials.push(material, litRingMat, guideRingMat);
      const group = new Group();
      group.name = `shell.${shellOf(slot).id}`;
      const body = new Mesh(this.own(model.lit), material), ink = new Mesh(this.own(model.ink), m.ink);
      body.name = `shell.${shellOf(slot).id}.body`; ink.name = `shell.${shellOf(slot).id}.ink`;
      group.add(body, ink);
      const litRing = new Mesh(this.own(ringGeometry(RING.litInner, RING.litPeak, RING.outer)), litRingMat);
      const guideRing = new Mesh(this.own(ringGeometry(RING.guideInner, RING.guidePeak, RING.outer)), guideRingMat);
      litRing.name = `shell.${shellOf(slot).id}.ring`; guideRing.name = `shell.${shellOf(slot).id}.guide`;
      litRing.renderOrder = 2; guideRing.renderOrder = 3;
      for (const o of [group, litRing, guideRing]) { o.visible = false; this.scene.add(o); }
      for (const o of [body, ink, litRing, guideRing]) o.frustumCulled = false;
      return { group, body, ink, material, litRing, guideRing, litRingMat, guideRingMat, offset: model.offset, base: { x: 0, z: 0, size: 1 } };
    });
    this.inkFoot = this.shells.map(s => drawnBoxOf([s.ink.geometry]).maxY - s.offset[1]);
    this.applyLook(resolveShoreLook(atmosphere));
    this.lookAt = lookKey(atmosphere);
  }

  private own<G extends BufferGeometry>(g: G): G { this.owned.add(g); return g; }

  /** Swap a mesh's geometry for a new one this world owns, freeing the old one when nothing else draws it. */
  private swap(mesh: Mesh | InstancedMesh, g: BufferGeometry): void {
    const old = mesh.geometry;
    this.own(g);
    mesh.geometry = g;
    if (old !== g) {
      let shared = false;
      this.scene.traverse(o => { if ((o as Mesh).isMesh && (o as Mesh).geometry === old) shared = true; });
      if (!shared) { old.dispose(); this.owned.delete(old); }
    }
  }

  get framing(): ShoreFraming | null { return this.framingNow; }
  get currentLook(): ResolvedShoreLook { return this.lookNow; }
  get outfit(): OutfitId { return this.outfitNow; }

  /** Swap the child's saved Islander look, freeing the replaced rig cleanly. */
  setIslanderLook(look: IslanderLook): void {
    if (look === this.lastLookRef) return;
    this.lastLookRef = look;
    const key = islanderLookKey(look);
    if (key === this.islanderAt) return;
    this.islanderAt = key;
    this.islanderHolder.remove(this.islander.rig.root);
    this.islander.dispose();
    this.islander = buildSeatedIslander(look, this.materials);
    this.islanderHolder.add(this.islander.rig.root);
    if (this.framingNow) this.placeCharacters(this.framingNow);
  }

  /** Swap Mina's star outfit, freeing the replaced model and its extra materials cleanly. */
  setOutfit(outfit: OutfitId): void {
    if (outfit === this.outfitNow) return;
    this.outfitNow = outfit;
    this.minaHolder.remove(this.mina.root);
    this.mina.dispose();
    this.mina = buildMina(outfit, this.materials);
    this.minaBounds = measureMinaBounds(this.mina);
    this.minaHolder.add(this.mina.root);
    if (this.framingNow) this.placeCharacters(this.framingNow);
  }

  /**
   * Fit the Islander and Mina using their projected bounds across all poses. A round with space above
   * the shells moves both forward. A short, wide round can use the flanks beside the shells.
   */
  private placeCharacters(f: ShoreFraming): void {
    const topY = f.sceneTop + 2;
    const bottomY = f.sceneBottom - 2;
    const availH = Math.max(16, bottomY - topY);
    const openLeft = f.palms[0].box.x + f.palms[0].box.width + 4;
    const openRight = f.palms[1].box.x - 4;
    const openW = Math.max(24, openRight - openLeft);

    const isl = this.islander.bounds;
    const mina = this.minaBounds;
    const islHeight = Math.max(1.24, isl.height), minaHeight = Math.max(0.95, mina.height);
    // Tall upright strips target ~80% height for the Islander's pose box (~138 pt drawn on 393×852)
    // and ~0.65× that drawn height for Mina (~90 pt), while compact strips use up to 92% of the strip height.
    const share = availH <= 140 ? 0.92 : availH >= 200 ? 0.8 : 0.92 - ((availH - 140) / 60) * 0.12;
    const gap = clamp(Math.round(availH * 0.06), 6, 16);
    const pairScales = (height: number) => {
      const i = height / islHeight, m = height * 0.74 / minaHeight;
      const fit = Math.min(1, Math.max(0, openW - gap) / (i * isl.width + m * mina.width));
      return [i * fit, m * fit] as const;
    };
    let [islScale, minaScale] = pairScales(availH * share);
    let flankSeats: typeof f.flanks;
    if (f.flanks) {
      const { left, right } = f.flanks;
      const leftScale = Math.min(Math.max(0, left.width - 4) / isl.width, left.height / islHeight);
      const minaHeightCap = 0.8 * leftScale * isl.height;
      const rightScale = Math.min(Math.max(0, right.width - 4) / mina.width, right.height / minaHeight, minaHeightCap / mina.height);
      if (leftScale >= 1.1 * islScale && rightScale >= 1.1 * minaScale) {
        flankSeats = f.flanks;
        islScale = leftScale;
        minaScale = rightScale;
      } else {
        [islScale, minaScale] = pairScales(availH);
      }
    }

    const pairW = islScale * isl.width + gap + minaScale * mina.width;
    const arenaMid = f.arena.x + f.arena.width / 2;
    const pairLeft = clamp(arenaMid - pairW / 2, openLeft, Math.max(openLeft, openRight - pairW));

    const feet = flankSeats ? flankSeats.left.y + flankSeats.left.height : bottomY + f.seatAdvance;
    const islLeft = flankSeats ? flankSeats.left.x + (flankSeats.left.width - islScale * isl.width) / 2 : pairLeft;
    const minaLeft = flankSeats ? flankSeats.right.x + (flankSeats.right.width - minaScale * mina.width) / 2 : pairLeft + islScale * isl.width + gap;
    const islX = islLeft - islScale * isl.minX;
    const islZ = sandZ(feet - islScale * isl.maxY);
    this.islanderHolder.position.set(islX, 0, islZ);
    this.islanderHolder.scale.setScalar(islScale);
    this.islanderCenterX = islX + islScale * isl.cx;
    this.islanderCenterY = feet - islScale * (isl.maxY - isl.cy);

    const minaX = minaLeft - minaScale * mina.minX;
    const minaZ = sandZ(feet - minaScale * mina.maxY);
    this.minaHolder.position.set(minaX, 0, minaZ);
    this.minaHolder.scale.setScalar(minaScale);
  }

  private applyLook(look: ResolvedShoreLook): void {
    this.lookNow = look;
    const s = look.sky;
    this.scene.background = new Color(look.skyTop);
    this.hemi.color.set(s.hemiSky); this.hemi.groundColor.set(s.hemiGround); this.hemi.intensity = s.hemiIntensity * (0.9 + 0.1 * look.weather.sun);
    this.ambient.intensity = s.ambientIntensity;
    this.sun.color.set(s.sunColor); this.sun.intensity = look.sunIntensity;
    this.sun.position.set(s.sunPosition[0], s.sunPosition[1], s.sunPosition[2]);
    const w = look.weather;
    if (w.form !== SHORE_PARTICLE.none) {
      this.swap(this.weather, particleGeometry(w.form, w.particle, w.particleAlt));
      this.weather.material = w.form === SHORE_PARTICLE.leaf ? this.materials.lit : this.materials.glow;
    }
    if (this.framingNow) this.layoutBackdrop(this.framingNow);
  }

  private layoutBackdrop(f: ShoreFraming): void {
    const look = this.lookNow;
    this.swap(this.sky, skyGeometry(f, look));
    this.swap(this.sea, seaGeometry(f, look));
    this.swap(this.sand, sandGeometry(f));
    this.swap(this.foam, foamGeometry(f, look));
  }

  private layoutScenery(f: ShoreFraming): void {
    // The palms and the headland are built once, in their own units, and only fitted to each window.
    const props = this.props ??= {
      palmsWide: f.palms.map((p, i) => this.ownProp(palmProp(p.side, i + 1, false))),
      palmsSlim: f.palms.map((p, i) => this.ownProp(palmProp(p.side, i + 1, true))),
      head: this.ownProp(headlandProp()),
    };
    const palmSet = f.arena.width < f.arena.height || f.flanks ? props.palmsSlim : props.palmsWide;
    const lit: BufferGeometry[] = [], ink: BufferGeometry[] = [];
    f.palms.forEach((p, i) => {
      const prop = palmSet[i], fit = fitOf(prop.box, p.box, p.side);
      const body = fitted(prop.body, fit);
      ink.push(inflate(body, SHORE_INK_PT));
      lit.push(body);
      if (prop.bare) lit.push(tintMound(prop.bare, fitted(prop.bare, fit), sandAt(f, p.box.y + p.box.height)));
    });
    this.swap(this.palmsLit, merge(lit)); this.swap(this.palmsInk, merge(ink));
    for (const g of [...lit, ...ink]) g.dispose();
    const h = f.headland;
    // Its foot runs below the waterline, hidden by the sea in front of it; its back stays in front of the horizon.
    const head = fitted(props.head.body, fitOf(props.head.box, { x: h.left, y: h.waterline - h.rise, width: h.right - h.left, height: h.rise }, 0, 0));
    this.swap(this.headLit, head); this.swap(this.headInk, inflate(head, SHORE_INK_PT * 0.8));
  }

  private ownProp(p: Prop): Prop {
    this.own(p.body);
    if (p.bare) this.own(p.bare);
    return p;
  }

  /** Put each shell's drawn middle on its touch area's centre, and draw its picture and shadow. */
  private layoutShells(layout: Song3DShoreLayout, f: ShoreFraming, letters?: string): void {
    const D = layout.size, ink = SHORE_INK_PT / D;
    if (Math.abs(ink - this.shellInk) > 1e-9) {
      this.shellInk = ink;
      this.shells.forEach((s, slot) => this.swap(s.ink, inflate(this.bodies[slot].lit, ink)));
      this.inkFoot = this.shells.map(s => drawnBoxOf([s.ink.geometry]).maxY - s.offset[1]);
    }
    const shadows: BufferGeometry[] = [], marks: BufferGeometry[] = [];
    // The pictures in the sand, in front of each shell at the foot of its touch area. A short area (T near D)
    // leaves less sand below the shell, so the pictures shrink to fit there and never run into a shell; they
    // all share the size the tightest shell leaves, so no picture reads as bigger or more important.
    const footOf = (slot: number) => f.shells[slot].area.y + f.shells[slot].area.height - SYMBOL_FOOT * D;
    const symbolSize = Math.min((letters ? SAND_LETTER_SIZE : SYMBOL_SIZE) * D, ...f.shells.map((spot, slot) => {
      // The picture's middle sits half its size above the foot, and its ridge stands 0.5 pt up, nearer the shell on screen.
      const shellFoot = spot.centre[1] + this.inkFoot[slot] * D;
      const letter = letters?.[slot];
      const glowFoot = spot.centre[1] + (RING.outer * SIN_PITCH - this.shells[slot].offset[1]) * D - LIT_RING_HEIGHT * COS_PITCH;
      const front = letter ? Math.max(shellFoot, glowFoot) : shellFoot;
      const markTop = letter ? SAND_LETTER_TOP[letter] : SYMBOL_TOP[slot];
      return (footOf(slot) - front - SYMBOL_GAP * D - SAND_LAYERS[0].y * COS_PITCH) / (0.5 + markTop);
    }));
    this.shells.forEach((s, slot) => {
      const spot = f.shells[slot];
      if (!spot) { s.base = { x: 0, z: 0, size: D }; return; }
      const [cx, cy] = spot.centre;
      const bx = cx - s.offset[0] * D, by = cy - s.offset[1] * D;
      s.base = { x: bx, z: sandZ(by), size: D };
      s.group.position.set(bx, 0, s.base.z);
      s.group.scale.setScalar(D);
      // The rings centre on the shell's drawn middle across the screen (a lopsided shell's origin sits off it).
      s.litRing.position.set(cx, LIT_RING_HEIGHT, s.base.z);
      s.guideRing.position.set(cx, 0.4, s.base.z);
      // A soft contact shadow under the footprint, nudged toward the front right.
      const fp = this.footprints[slot];
      const sh = new CircleGeometry(1, 28).rotateX(-Math.PI / 2);
      sh.scale(fp.rx * SHADOW.grow * D, 1, fp.rz * SHADOW.grow * D).rotateY(-fp.angle).translate(bx + (fp.x + SHADOW.x) * D, 0.2, s.base.z + (fp.z + SHADOW.z) * D);
      shadows.push(sh.toNonIndexed()); sh.dispose();
      const size = symbolSize, symbolY = footOf(slot) - size / 2;
      const sym = shellOf(slot).symbol;
      for (const { y, hex, grow } of SAND_LAYERS) {
        const g = letters?.[slot] ? sandLetterGeometry(letters[slot], size, y, hex, grow) : symbolGeometry(sym, size, y, hex, grow);
        g.translate(cx, 0, sandZ(symbolY));
        marks.push(g);
      }
    });
    for (const g of shadows) { if (g.getAttribute('uv')) g.deleteAttribute('uv'); }
    this.swap(this.shadows, shadows.length ? merge(shadows) : this.own(new BufferGeometry()));
    this.swap(this.symbols, marks.length ? merge(marks) : this.own(new BufferGeometry()));
    for (const g of [...shadows, ...marks]) g.dispose();
  }

  update(frame: Song3DStageFrame<Song3DShoreLayout>): void {
    const layout = frame.layout;
    const atmosphere = frame.atmosphere ?? defaultAtmosphere;
    const phase: Song3DChoreography = frame.phase ?? 'turn';
    const stillPlayback = phase === 'rest' || phase === 'playback';

    if (frame.islanderLook) this.setIslanderLook(frame.islanderLook);
    if (frame.outfit) this.setOutfit(frame.outfit);

    const lk = lookKey(atmosphere);
    const bk = backdropKey(layout, frame.seatNearShells), sk = `${shellsKey(layout)}|${frame.letters ?? ''}`;
    const reseat = bk !== this.backdropAt || (frame.seatNearShells && sk !== this.shellsAt);
    if (bk !== this.backdropAt || sk !== this.shellsAt) {
      this.layoutNow = layout;
      this.framingNow = shoreFraming(layout, frame.seatNearShells);
    }
    const f = this.framingNow!;
    if (bk !== this.backdropAt) {
      this.backdropAt = bk;
      applyShoreCamera(this.camera, layout.arena);
      this.layoutBackdrop(f);
      this.layoutScenery(f);
    }
    if (reseat) this.placeCharacters(f);
    if (sk !== this.shellsAt) { this.shellsAt = sk; this.layoutShells(layout, f, frame.letters); }
    if (lk !== this.lookAt) { this.lookAt = lk; this.applyLook(resolveShoreLook(atmosphere)); }

    // During the 1.0 s rest and song playback, freeze the shore clock and accumulate paused time so
    // surf and weather resume cleanly from where they froze with no jump on the next turn.
    let envClock: number;
    if (stillPlayback) {
      if (this.freezeStartClock === null) this.freezeStartClock = frame.clock;
      envClock = frame.reducedMotion ? 0 : this.freezeStartClock - this.pausedOffset;
    } else {
      if (this.freezeStartClock !== null) {
        if (frame.clock >= this.freezeStartClock) this.pausedOffset += frame.clock - this.freezeStartClock;
        this.freezeStartClock = null;
      } else if (frame.clock < this.pausedOffset) {
        this.pausedOffset = 0;
      }
      envClock = frame.reducedMotion ? 0 : frame.clock - this.pausedOffset;
    }

    this.drawShells(frame, f);
    this.drawCharacters(frame, f, phase, envClock);
    this.drawSurf(envClock);
    this.drawWeather(envClock, f);
  }

  /** Pose the child's Islander and 3D Mina for this frame's choreography and Reduce Motion setting. */
  private drawCharacters(frame: Song3DStageFrame<Song3DShoreLayout>, f: ShoreFraming, phase: Song3DChoreography, envClock: number): void {
    const rm = frame.reducedMotion;
    const still = phase === 'rest' || phase === 'playback' || phase === 'slip';

    // Islander reach: only on the child's turn when motion is not reduced, aimed from the Islander's
    // real screen position toward the tapped shell's real position (including its row).
    let reachAim: readonly [number, number] | null = null;
    let reachStrength = 0;
    if (phase === 'turn' && !rm && frame.reach && f.shells.length > 0) {
      const spot = f.shells[frame.reach.slot];
      if (spot) {
        const dx = spot.centre[0] - this.islanderCenterX;
        const dy = Math.max(16, spot.centre[1] - this.islanderCenterY);
        const dist = Math.hypot(dx, dy) || 1;
        reachAim = [dx / dist, dy / dist];
        reachStrength = clamp(frame.reach.strength ?? 1, 0, 1);
      }
    }
    poseSeatedIslander(this.islander, {
      still,
      reachAim,
      reachStrength,
      clock: envClock,
      reducedMotion: rm,
    });

    // Mina takes her still singing pose before each rest and holds it through playback; tilts on a slip;
    // cheers only at the end of a song or level (still celebratory pose under Reduce Motion).
    const minaPose: MinaPose =
      phase === 'rest' || phase === 'playback' ? 'sing'
        : phase === 'slip' ? 'slip'
          : phase === 'cheer' ? 'cheer'
            : 'idle';
    poseMina(this.mina, {
      pose: minaPose,
      cheerTime: frame.cheerTime ?? 0,
      reducedMotion: rm,
    });
  }

  /** Each shell in its light: its colour, its glow, its lift (a brightness change only under Reduce Motion) and its rings. */
  private drawShells(frame: Song3DStageFrame<Song3DShoreLayout>, f: ShoreFraming): void {
    // On Sound a Word's picture screen, the three pictures replace the shell field while the shore and characters stay put.
    const hideField = frame.layout.picture !== null;
    this.shadows.visible = !hideField;
    this.symbols.visible = !hideField;
    const count = hideField ? 0 : f.shells.length, rm = frame.reducedMotion;
    this.shells.forEach((s, slot) => {
      const shown = slot < count;
      s.group.visible = shown;
      if (!shown) { s.litRing.visible = s.guideRing.visible = false; return; }
      const look = frame.shells?.[slot], light = look?.light ?? 'unlit', since = look?.since ?? 0;
      s.material.color.set(shellColour(slot, light));
      if (light === 'lit') s.material.emissive.set(shellColour(slot, 'lit')).multiplyScalar(SONG3D_LIT_GLOW);
      else s.material.emissive.setRGB(0, 0, 0);
      const wave = frame.wave == null ? 0 : waveStrength(slot, count, frame.wave, rm);
      const lift = rm ? 0 : (light === 'lit' ? SONG3D_LIFT : 0) + SONG3D_WAVE_LIFT * wave;
      s.group.position.y = lift * s.base.size;
      // The lit ring grows as it lights (full at once under Reduce Motion); the wave lights the same ring.
      const ring = light === 'lit' ? 1 : wave;
      s.litRing.visible = ring > 0.001;
      if (s.litRing.visible) {
        const grow = light === 'lit' ? litRingGrowth(since, rm) : 1;
        s.litRing.scale.set(s.base.size * grow, 1, s.base.size * grow);
        s.litRingMat.color.set(shellColour(slot, 'lit'));
        s.litRingMat.opacity = 0.85 * ring;
      }
      s.guideRing.visible = light === 'guide';
      if (s.guideRing.visible) {
        s.guideRing.scale.set(s.base.size, 1, s.base.size);
        s.guideRingMat.opacity = guideRingStrength(since, rm);
      }
    });
  }

  /** The surf breathes gently in and out; frozen during rest/playback and under Reduce Motion. */
  private drawSurf(envClock: number): void {
    this.foam.position.set(Math.sin(envClock * 0.5) * 2, 0, (Math.sin(envClock * 0.9) * 1.2) / SIN_PITCH);
  }

  /** Home's weather falls over the sea, behind the palms and characters; frozen during rest/playback and under Reduce Motion. */
  private drawWeather(envClock: number, f: ShoreFraming): void {
    const w = this.lookNow.weather;
    let n = 0;
    if (w.form !== SHORE_PARTICLE.none) {
      const a = f.arena, top = a.y - 8, bottom = f.shore - 4, h = bottom - top, d = -f.shore - 4;
      const t = envClock, m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
      q.setFromAxisAngle(new Vector3(1, 0, 0), -PITCH_RAD);
      for (let i = 0; i < SHORE_POOLS.weather; i++) {
        const u = hash01(i * 5 + 1), v = hash01(i * 5 + 2);
        const fall = (((v * h + t * w.fall * (0.8 + 0.4 * hash01(i))) % h) + h) % h;
        const sway = w.drift && t ? Math.sin(t * 1.1 + i) * 6 : 0;
        const sx = a.x + u * a.width + sway, sy = top + fall;
        // Each drop, flake or leaf shrinks as it reaches the water, never sliced by it.
        const size = clamp((bottom - sy) / 10, 0, 1);
        if (size <= 0.05) continue;
        const spin = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), w.drift ? hash01(i + 9) * 6 + t * 0.8 : 0.12);
        m.compose(p.set(...worldAt(sx, sy, d)), q.clone().multiply(spin), s.setScalar(size));
        this.weather.setMatrixAt(n++, m);
      }
    }
    this.weatherCount = n;
    this.weather.count = n;
    this.weather.visible = n > 0;
    this.weather.instanceMatrix.needsUpdate = true;
  }

  /** Draw calls and triangles this frame would cost, read from the scene graph. */
  measureFrameStats(): ShoreFrameStats {
    let drawCalls = 0, triangles = 0;
    this.scene.traverseVisible(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const inst = o as InstancedMesh, n = inst.isInstancedMesh ? inst.count : 1;
      const idx = mesh.geometry.getIndex(), pos = mesh.geometry.getAttribute('position');
      if (n <= 0 || !pos) return;
      drawCalls += 1;
      triangles += Math.floor((idx ? idx.count : pos.count) / 3) * n;
    });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  /** Geometries and materials this world owns, in the graph or not (for disposal checks). */
  ownedResources(): { geometries: BufferGeometry[]; materials: Material[] } {
    const m = this.materials;
    return {
      geometries: [...this.owned],
      materials: [...this.extraMaterials, ...this.mina.extraMaterials, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /** Free every geometry, instance buffer, material and texture, recursively. */
  dispose(): void {
    const { geometries, materials } = this.ownedResources();
    const { materials: inGraph, textures } = gpuResourcesOf(this.scene);
    for (const mat of materials) for (const t of texturesOf(mat)) textures.add(t);
    this.islander.dispose();
    this.mina.dispose();
    disposeScene(this.scene, geometries);
    for (const mat of materials) if (!inGraph.has(mat)) mat.dispose();
    for (const tex of textures) tex.dispose();
    this.scene.background = null;
    this.owned.clear();
  }

  /** The weather particles drawn this frame, for tests. */
  get weatherDrawn(): number { return this.weatherCount; }
  get layout(): Song3DShoreLayout | null { return this.layoutNow; }
  /** Every model on the shore that must stay whole inside the arena and below the bar. */
  scenery(): Object3D[] { return [this.palmsLit, this.palmsInk, this.headLit, this.headInk]; }
}

const PITCH_RAD = (SONG3D_PITCH_DEG * Math.PI) / 180;

/** One weather particle, facing the camera, in points. */
function particleGeometry(form: number, a: string, b: string): BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const tri = (pts: [number, number][], hex: string) => { for (const [x, y] of pts) { pos.push(x, y, 0); col.push(...hexRgb(hex)); } };
  if (form === SHORE_PARTICLE.drop) tri([[-0.6, 5], [-0.6, -5], [0.6, 5], [0.6, 5], [-0.6, -5], [0.6, -5]], a);
  else if (form === SHORE_PARTICLE.leaf) { tri([[0, 3.2], [-2.2, 0], [0, -3.2], [0, 3.2], [0, -3.2], [2.2, 0]], a); tri([[0, 3.2], [0.4, 0], [0, -3.2]], b); }
  else {
    const r = form === SHORE_PARTICLE.flake ? 2.2 : 1.8;
    for (let i = 0; i < 6; i++) { const t0 = (i / 6) * 2 * Math.PI, t1 = ((i + 1) / 6) * 2 * Math.PI; tri([[0, 0], [r * Math.cos(t0), r * Math.sin(t0)], [r * Math.cos(t1), r * Math.sin(t1)]], i % 2 ? a : b); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}

/** Re-exported for the stage and its tests. */
export { projectOffset };
