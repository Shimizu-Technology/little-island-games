/**
 * Tall Order's view constants, pure and free of three (design note order p1.01, section 6). The view seam and the 3D
 * beach (`order p1.08`, `order p1.09`) add the camera pose and projection here.
 *
 * The Islander holds the tray on one fixed side, and the face (the rig's front face parts) must stay in view at both
 * ends of the tray's range. Its outer edge sits at most FACE_REACH from the tray's centre: the tray's 0.12 H range plus
 * 0.14 H is the play envelope's half-width, 0.26 H, so the face stays inside the envelope on every view that keeps the
 * envelope whole. Its inner edge clears the fruit beside it: half a fruit plus the most those fruit lean toward it.
 */
import { FACE_FRUIT } from '../order/tower';
import { FRUIT_SIZE, STEP_HEIGHT } from '../order/tuning';

/** The play envelope's width, centred: everything that matters to play stays inside it. */
export const ENVELOPE_WIDTH = 0.52;
/** The farthest the face's outer edge may sit from the tray's centre, for every look and for Helper's tray. */
export const FACE_REACH = 0.14;
/** The most the fruit beside the face may lean toward it (order/tower.ts, `faceLean`). */
export const FACE_LEAN_BUDGET = 0.02;
/** The nearest the face's inner edge may sit to the tray's centre: half a fruit and that lean. */
export const FACE_CLEARANCE = FRUIT_SIZE / 2 + FACE_LEAN_BUDGET;
/** The face sits beside the first fruit or two: its box reaches from the tray's line up to the top of the second. */
export const FACE_TOP = FACE_FRUIT * STEP_HEIGHT;
/**
 * The tray's line, and after the climb the tray's shadow, sit at least the bottom safe inset plus this above the
 * screen's bottom edge (spec-tall-order L86), so a finger on the tray stays out of the home-indicator strip.
 */
export const EDGE_CLEAR = 0.06;
/**
 * The drawn tray reaches this far below its line on screen, its outline and its nearer side's perspective included
 * (order p1.27b; pieces.ts, TRAY_DROP plus INK, drawn from CAMERA_DISTANCE). tests/order-climb-scene.test.ts measures it.
 */
export const TRAY_BELOW = 0.064;
/**
 * At least this much sand shows under the drawn tray, in H, even where the screen gives no bottom safe inset, wherever
 * the spec's fill floor leaves room for it (play/framing.ts).
 */
export const TRAY_SAND = 0.02;
/** The tallest playfield that fits `room` points above the screen's bottom edge with its drawn tray clear: the spec's line (L86) and TRAY_SAND under the tray. */
export const fieldFits = (room: number, bottom: number) => Math.min((room - bottom) / (1 + EDGE_CLEAR), room / (1 + TRAY_BELOW + TRAY_SAND));

/*
 * The 3D beach's view (order p1.09; design note order p1.01, sections 3, 5 and 6). One world unit is one playfield
 * height (H). The fruit plane is z = 0: x is the engine's x (0 at the envelope's middle) and y the engine's height above
 * the tray's line. The camera looks straight along -z from CAMERA_DISTANCE in front of it, and in play only ever moves
 * straight up and down: no turn, no tilt, no shake (the end view also steps it straight back, `endPose`). Its field of view is set from the view seam, so in the fruit plane one H on
 * screen is exactly the seam's H in points, and the engine's (0, cam) lands on the seam's (middle, line). What the
 * engine tests is where it is drawn.
 */

/** How far in front of the fruit plane the camera stands, in H. Far enough that the beach's depth bends the view little. */
export const CAMERA_DISTANCE = 3.2;

/** The seam's numbers the camera needs: the screen, points per H, and where the envelope's middle and the tray's line are. */
export type ViewFrame = { readonly width: number; readonly height: number; readonly H: number; readonly middle: number; readonly line: number };
/** The camera, with its bottom edge at `cam`: where it stands, its vertical field of view in degrees, and its aspect. */
export type CameraPose = { readonly x: number; readonly y: number; readonly z: number; readonly fov: number; readonly aspect: number };

/** The camera with the playfield's bottom edge at `cam` H above the tray's line. Only `y` ever changes with `cam`. */
export function cameraPose(f: ViewFrame, cam: number): CameraPose {
  const halfHigh = f.height / f.H / 2;
  return {
    x: (f.width / 2 - f.middle) / f.H,
    y: cam + (f.line - f.height / 2) / f.H,
    z: CAMERA_DISTANCE,
    fov: (2 * Math.atan(halfHigh / CAMERA_DISTANCE) * 180) / Math.PI,
    aspect: f.width / f.height,
  };
}

/**
 * The end view's camera (order p1.19 rework): the playfield shows `zoom` H, as `cameraPose` would with H ÷ zoom points a
 * H, but the field of view stays play's own and the camera steps back to `zoom` times CAMERA_DISTANCE. Everything in the
 * fruit plane is drawn exactly where the zoomed view seam puts it, and the picture never bends like a wide lens, however
 * tall the tower (a 600-fruit tower asked for 165° when the end zoomed by widening the view). `shift` moves it sideways
 * (H, toward the right; order p1.21): the fruit plane's x = shift is then drawn at the envelope's middle.
 */
export function endPose(f: ViewFrame, cam: number, zoom: number, shift = 0): CameraPose {
  const play = cameraPose(f, cam);
  if (zoom === 1 && shift === 0) return play;
  const z = cameraPose({ ...f, H: f.H / zoom }, cam);
  return { ...z, x: z.x + shift, z: CAMERA_DISTANCE * zoom, fov: play.fov };
}

/**
 * How much a thing `z` H behind the fruit plane shrinks on screen toward the camera's axis: 1 in the fruit plane. `from`
 * is the camera's distance from the fruit plane: CAMERA_DISTANCE in play, further back in a zoomed end view.
 */
export const depthScale = (z: number, from = CAMERA_DISTANCE) => from / (from - z);

/**
 * The Islander (spec-tall-order "Islander"; design note section 6). They stand behind the fruit plane, so every falling
 * fruit draws in front of them, on ISLANDER_SIDE of the tray, always the same side. Their front face is drawn at
 * RIG_SCALE H a metre, as seen in the fruit plane: the rig is scaled up by its depth to make up for the distance.
 *
 * - The tray's line is at their shoulder: SHOULDER metres up the rig.
 * - The face's middle sits FACE_MIDDLE from the tray's centre, halfway between FACE_CLEARANCE and FACE_REACH, so the
 *   front face (about 0.36 m wide, 0.059 H) keeps about 0.003 H inside both.
 * - Its lowest part is about 0.025 H and its highest about 0.057 H above the tray's line: beside the first and second
 *   fruit, under the third fruit's widest point (design note section 6; tests/order-face.test.ts measures it).
 */
export const ISLANDER_SIDE = 1 as const;
export const RIG_SCALE = 0.165;
export const SHOULDER = 1.26;
export const FACE_MIDDLE = (FACE_CLEARANCE + FACE_REACH) / 2;
/** The depth of the Islander's face plane (the front of the head), behind the fruit plane. */
export const FACE_PLANE = -0.085;
/** The rig's head: its front surface's distance in front of the rig's root, in rig metres (islander.ts, head scale 1.16). */
export const HEAD_FRONT = 0.2 * 1.16;

/** The Islander's root, as the scene places it: x, y and z in the world, and the rig's scale. */
export type IslanderPlace = { readonly x: number; readonly y: number; readonly z: number; readonly scale: number };

/**
 * Where the Islander stands with the tray at `tray` and the camera at `pose`. The root is placed so its face plane is
 * drawn exactly as if it stood in the fruit plane: the root's drawn place is under the face's middle, at the feet,
 * SHOULDER below the tray's line.
 */
export function islanderPlace(pose: Pick<CameraPose, 'x' | 'y'> & { readonly z?: number }, tray: number): IslanderPlace {
  const k = depthScale(FACE_PLANE, pose.z), scale = RIG_SCALE / k;
  const drawnX = tray + ISLANDER_SIDE * FACE_MIDDLE, drawnY = -SHOULDER * RIG_SCALE;
  return { x: pose.x + (drawnX - pose.x) / k, y: pose.y + (drawnY - pose.y) / k, z: FACE_PLANE - HEAD_FRONT * scale, scale };
}

/** The backdrop climbs with the tower: palm tops from about 1 H up, clouds from about 2 H up, then a cloud sky. */
export const PALM_TOPS = 1;
export const CLOUDS_FROM = 2;
/** The beach sky at the start, and the mid-sky tint of the cloud sky above (the tall-tower dip fades to it, order p1.10). */
export const BEACH_SKY = '#BFE6F2';
export const MID_SKY = '#9CC8E4';

/** The sand, from in front of the camera to the sea, wide enough to reach every screen's edges, and the sea behind it (pieces.ts). */
export const SAND_NEAR = 1, SAND_FAR = -3, SAND_WIDE = 40, SEA_FROM = -2.3;

/**
 * Where the play beach's lines fall on this screen, in points from the top, as the 3D beach draws them before the camera
 * climbs (order p1.24): the far edge of the sea (the horizon), the foam where the sea meets the sand, and the tray's
 * line; and (order p1.27b) the shallows' far edge and the headland's top. The sand lies at the Islander's feet (StandWorld, `placeGround`). The painted beach under the GL view uses them
 * (play/Backdrop.tsx), so a round shown before its first GL picture reaches the screen still shows its beach.
 */
export function beachLines(f: ViewFrame): { readonly horizon: number; readonly foam: number; readonly shallows: number; readonly headland: number } {
  const pose = cameraPose(f, 0), ground = islanderPlace(pose, 0).y;
  // In front of the camera's axis, a point at height y and depth z is drawn this far below the screen's middle.
  const at = (z: number, y = ground) => f.height / 2 - ((y - pose.y) * CAMERA_DISTANCE * f.H) / (pose.z - z);
  return { horizon: at(SAND_FAR), foam: at(SEA_FROM), shallows: at(SHALLOWS_FROM - SHALLOWS_OUT), headland: at(SAND_FAR + 0.01, ground + HEADLAND_HIGH) };
}

/** The shallows (order p1.27b; three/scenery.ts): from just past the foam's far side, fading into the sea over this far, in H. */
export const SHALLOWS_FROM = SEA_FROM - 0.025, SHALLOWS_OUT = 0.55;
/**
 * The low headland on the horizon, standing on the sea's far edge (three/scenery.ts): its tallest point above the sea,
 * in H, and its place across the view (u, from -1/2 at the view's left side to 1/2 at its right), and a small islet's.
 */
export const HEADLAND_HIGH = 0.1;
export const HEADLAND_ACROSS: readonly [number, number] = [0.12, 0.7], ISLET_ACROSS: readonly [number, number] = [-0.42, -0.3];
