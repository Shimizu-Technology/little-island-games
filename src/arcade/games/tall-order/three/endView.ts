/**
 * The end of a round's camera path (order p1.10; spec-tall-order "The end", "Controls and access"; design note order
 * p1.01, section 2). Pure: no React and no three. It is written in the camera's bottom edge (`bottomH`, the playfield's
 * bottom in H above the tray's line), the same edge the engine's camera holds in play, with a zoom (how many H the
 * playfield shows) and a dip (how far the picture has faded to the mid-sky tint, 0 to 1).
 *
 * The tower's height h picks the path:
 * - **Under 4 H:** the camera eases out and down until the whole tower and the Islander are in view, in 2 s.
 * - **4 to 8 H:** one straight pan down to the tray's line, in 3 s, with no dip: it passes every height on the way.
 * - **Over 8 H:** the top 4 H pans, the picture dips to the mid-sky tint while the camera jumps down past the merged
 *   column to the bottom 4 H, landing half way out to the end zoom (JUMP_SHARE), and the bottom 4 H pans on out, in
 *   3 s. It ends on the Islander.
 *
 * Every pan speeds up over 0.2 s and slows over 0.2 s, so none is ever faster than 4 H a second, and the camera only
 * ever moves down, the jump included. Each path ends zoomed out on the tray's line, with the Islander, the stand and
 * Rio's rock in view. The board may ask for more zoom (order p1.19, play/endWords.ts `endFit`): enough that the whole
 * tower, its walk to the picnic and the end's words all fit on its screen; `zoomEnd` carries it. It also moves the
 * camera sideways and down past the tray's line as it zooms out (order p1.21, `shiftEnd`, `lowerEnd`), as little as it
 * must, so a tray that ended near either side still ends with the whole tower, the tray and the Islander head to feet
 * on the screen. Under Reduce Motion there is no glide or pan: the start frame holds, dips to the mid-sky tint,
 * holds it (cutting to the end frame half way through) and comes back from the dip.
 */
import { cameraEase } from '../order/camera';
import { CAMERA_HOLD } from '../order/tuning';

/** A tower under this many H eases out and down; from it up to TALL_FROM it pans straight down. */
export const SHORT_BELOW = 4;
/** Over this many H, the top 4 H and the bottom 4 H pan, with the dip between them. */
export const TALL_FROM = 8;
/** The top span and the bottom span of a tall tower's pan, in H. */
export const SPAN = 4;
/** How long each path takes, in seconds. */
export const SHORT_SECONDS = 2, PAN_SECONDS = 3;
/** The pans speed up over this long and slow over this long. */
export const RAMP_SECONDS = 0.2;
/** The dip: this long out to the mid-sky tint, the jump, then this long back. */
export const DIP_OUT_SECONDS = 0.3, DIP_IN_SECONDS = 0.3;
/**
 * The dip holds the whole mid-sky tint this long, and the jump (or Reduce Motion's cut) and the far tower's swap come
 * half way through it (order p1.19 rework 3), so even at 15 frames a second the frames either side of them are wholly
 * veiled.
 */
export const DIP_HOLD_SECONDS = 0.15;
/** A tall tower's two pans share what is left of the 3 s. */
export const TALL_PAN_SECONDS = (PAN_SECONDS - DIP_OUT_SECONDS - DIP_HOLD_SECONDS - DIP_IN_SECONDS) / 2;
/** Under Reduce Motion the start frame holds this long before the dip. */
export const STILL_SECONDS = 0.4;
/** The pan speed limit, in H a second. */
export const MOST_SPEED = 4;
/** Every end frame shows at least this many H of playfield: zoomed out, so the stand and Rio's rock are in view. */
export const END_ZOOM = 1.75;
/**
 * The tall path's jump lands this share of the way out to the end zoom (order p1.19 rework 3): far enough out that the
 * tower below its top, drawn as the column, is already slim when the veil lifts, never a wide striped pole up close.
 */
export const JUMP_SHARE = 0.5;
/** Room above a short tower's top in its end frame, in H. */
export const END_HEADROOM = 0.15;

/**
 * The far tower (order p1.19 rework). An end view that zooms out to FAR_ZOOM H or more draws only the top END_FULL kept
 * fruit whole (three/StandWorld.ts); the kept fruit below them are drawn as pieces of the merged column, so every end
 * frame stays within 120,000 triangles at any height. The swap never happens on screen (`far`).
 */
export const FAR_ZOOM = 2.5, END_FULL = 48;

/**
 * The end view's frame: where the camera's bottom edge stands (H above the tray's line), its zoom (H the playfield
 * shows), how far the camera has moved sideways (`x`, H in the fruit plane, toward the right), the dip (0 to 1), and
 * whether the far tower is drawn as the column's pieces (`far`). `far` turns on only
 * where the swap cannot be seen: from the end's first frame on the straight path (the swapped fruit, more
 * than 2.4 H under the top, are then below the screen: the camera's bottom edge holds CAMERA_HOLD under the top), and
 * at the tall path's jump or behind Reduce Motion's dip, where the mid-sky veil hides the scene. Once on, it stays on.
 */
export type EndFrame = { readonly bottomH: number; readonly zoom: number; readonly x: number; readonly dip: number; readonly far: boolean };

/** Where the end view starts: where the camera stands once the round's last ease ends. */
export const endStart = (hH: number) => Math.max(0, hH - CAMERA_HOLD);
/** The end frame's zoom: the whole tower in view under 4 H, and always zoomed out to END_ZOOM. */
export const endZoom = (hH: number) => (hH < SHORT_BELOW ? Math.max(END_ZOOM, hH + END_HEADROOM) : END_ZOOM);
/** How long the end view takes for a tower h H tall. */
export const endSeconds = (hH: number, reduceMotion = false) =>
  reduceMotion ? STILL_SECONDS + DIP_OUT_SECONDS + DIP_HOLD_SECONDS + DIP_IN_SECONDS : hH < SHORT_BELOW ? SHORT_SECONDS : PAN_SECONDS;
/** Which path a tower h H tall takes. */
export const endPath = (hH: number) => (hH < SHORT_BELOW ? 'short' : hH <= TALL_FROM ? 'straight' : 'tall');

/**
 * A pan's progress (0 to 1) after t of T seconds: speeding up over RAMP_SECONDS and slowing over RAMP_SECONDS, so its
 * peak speed is its distance ÷ (T − RAMP_SECONDS).
 */
export function panProgress(t: number, T: number): number {
  if (t <= 0) return 0;
  if (t >= T) return 1;
  const r = RAMP_SECONDS, v = 1 / (T - r);
  if (t < r) return (0.5 * v * t * t) / r;
  if (t <= T - r) return 0.5 * v * r + v * (t - r);
  const left = T - t;
  return 1 - (0.5 * v * left * left) / r;
}

const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
/**
 * The straight pan's zoom, against the pan's progress u (order p1.19 rework 3): out fast, then settling. By the time the
 * pan reaches the far tower (more than 2.4 H under the top, at least 27% of the way down), the zoom is over half way
 * to the end zoom, so the column is never seen more than twice as wide as in the end frame.
 */
export const zoomLead = (u: number) => 1 - (1 - clamp01(u)) ** 3;
/**
 * The camera's move to frame the Islander (order p1.21; spec-tall-order line 90 lets the camera move at the end):
 * sideways by `shiftEnd`, and down past the tray's line by `lowerEnd`, so the feet show. None in play's own frame, and
 * all of it once zoomed out to `zoomEnd`, in step with the zoom. So it moves while the camera glides or pans out, only
 * ever down, and under Reduce Motion or at the tall path's jump it moves only behind the veil.
 */
function withAim(fr: Omit<EndFrame, 'x'>, zoomEnd: number, shiftEnd: number, lowerEnd: number): EndFrame {
  const u = zoomEnd > 1 ? clamp01((fr.zoom - 1) / (zoomEnd - 1)) : 0;
  return { ...fr, bottomH: fr.bottomH - lowerEnd * u, x: shiftEnd * u };
}
/** The dip rises and falls smoothly. */
const dipShape = (u: number) => cameraEase(clamp01(u));

/**
 * The end view's frame t seconds after the round ends, for a tower h H tall. `from` is where the camera's bottom edge
 * stood when the round ended (at most `endStart(h)`, lower if the last ease had not ended), so the view never jumps up.
 */
export function endView(hH: number, t: number, reduceMotion = false, from = endStart(hH), zoomEnd = endZoom(hH), shiftEnd = 0, lowerEnd = 0): EndFrame {
  return withAim(endPath0(hH, t, reduceMotion, from, zoomEnd), zoomEnd, shiftEnd, lowerEnd);
}
function endPath0(hH: number, t: number, reduceMotion: boolean, from: number, zoomEnd: number): Omit<EndFrame, 'x'> {
  const start = Math.min(from, endStart(hH)), farEnd = zoomEnd >= FAR_ZOOM && hH >= SHORT_BELOW;
  if (reduceMotion) {
    const out = t - STILL_SECONDS;
    if (out < DIP_OUT_SECONDS) return { bottomH: start, zoom: 1, dip: dipShape(out / DIP_OUT_SECONDS), far: false };
    const held = out - DIP_OUT_SECONDS;
    if (held < DIP_HOLD_SECONDS / 2) return { bottomH: start, zoom: 1, dip: 1, far: false };
    if (held < DIP_HOLD_SECONDS) return { bottomH: 0, zoom: zoomEnd, dip: 1, far: farEnd };
    return { bottomH: 0, zoom: zoomEnd, dip: 1 - dipShape((held - DIP_HOLD_SECONDS) / DIP_IN_SECONDS), far: farEnd };
  }
  if (hH < SHORT_BELOW) {
    // A short tower is drawn whole all the way (`farEnd` is off): under 80 fruit fit the budget, and its column would
    // show up close as the camera eases out.
    const u = cameraEase(clamp01(t / SHORT_SECONDS));
    return { bottomH: start * (1 - u), zoom: 1 + (zoomEnd - 1) * u, dip: 0, far: farEnd };
  }
  if (hH <= TALL_FROM) {
    // The zoom leads the pan (`zoomLead`), so the tower's lower part, drawn as the column, comes into view already slim.
    const u = panProgress(t, PAN_SECONDS);
    return { bottomH: start * (1 - u), zoom: 1 + (zoomEnd - 1) * zoomLead(u), dip: 0, far: farEnd };
  }
  // The top 4 H: from the start down to h − 4, so the top pan has shown [h − 4, h + 0.65].
  const topEnd = Math.min(start, hH - SPAN), bottomStart = SPAN - 1, T = TALL_PAN_SECONDS, landing = Math.max(1, zoomEnd * JUMP_SHARE);
  if (t < T) return { bottomH: start + (topEnd - start) * panProgress(t, T), zoom: 1, dip: 0, far: false };
  const d = t - T;
  if (d < DIP_OUT_SECONDS) return { bottomH: topEnd, zoom: 1, dip: dipShape(d / DIP_OUT_SECONDS), far: false };
  // Half way through the dip's hold the camera jumps down past the merged column, to show the bottom 4 H, and the far
  // tower swaps there. It lands zoomed out (JUMP_SHARE), and the bottom pan zooms on out from there.
  const held = d - DIP_OUT_SECONDS;
  if (held < DIP_HOLD_SECONDS / 2) return { bottomH: topEnd, zoom: 1, dip: 1, far: false };
  if (held < DIP_HOLD_SECONDS) return { bottomH: bottomStart, zoom: landing, dip: 1, far: farEnd };
  if (held < DIP_HOLD_SECONDS + DIP_IN_SECONDS) return { bottomH: bottomStart, zoom: landing, dip: 1 - dipShape((held - DIP_HOLD_SECONDS) / DIP_IN_SECONDS), far: farEnd };
  const u = panProgress(held - DIP_HOLD_SECONDS - DIP_IN_SECONDS, T);
  return { bottomH: bottomStart * (1 - u), zoom: landing + (zoomEnd - landing) * u, dip: 0, far: farEnd };
}

/** After the end view, the tower goes off to the picnic: the Islander carries it this far, over this long. */
export const PICNIC_WALK = 0.45, PICNIC_WALK_SECONDS = 1;
/**
 * The picnic's beat, from the end of the end view to the result: the tower and "<n> fruit tall!" hold this long, so a
 * child can read them before the card (order p1.19). A tap skips it, and the end view too.
 */
export const PICNIC_SECONDS = 4;
/** How far along the walk to the picnic is, `after` seconds after the end view ends. None under Reduce Motion. */
export const picnicWalk = (after: number, reduceMotion = false) => (reduceMotion ? 0 : cameraEase(clamp01(after / PICNIC_WALK_SECONDS)));
/** The longest end, so a board can always move on to the result: the longest end view and the picnic's beat. */
export const END_MOST_SECONDS = PAN_SECONDS + PICNIC_SECONDS;

/**
 * Everything the scene draws of the end, t seconds after the round ended: the end view's frame, how far the Islander
 * has carried the tower toward the picnic (0 to 1), the seconds since the picnic's beat began (below 0: not yet), the
 * seconds since the round ended (`t`: a catch's settle carries on through the end, order p1.21), and the beat reached
 * (0: the end view, 1: the picnic, 2: over, on to the result). `shiftEnd` and `lowerEnd` are the camera's moves
 * sideways and down at the end frame (play/endWords.ts, `endFit`).
 */
export type EndScene = EndFrame & { readonly walk: number; readonly cheer: number; readonly t: number };
export function endSceneAt(hH: number, t: number, reduceMotion = false, from = endStart(hH), zoomEnd = endZoom(hH), shiftEnd = 0, lowerEnd = 0): { scene: EndScene; beat: 0 | 1 | 2 } {
  const shown = endSeconds(hH, reduceMotion), after = t - shown;
  const scene = { ...endView(hH, Math.min(t, shown), reduceMotion, from, zoomEnd, shiftEnd, lowerEnd), walk: picnicWalk(after, reduceMotion), cheer: after, t: Math.max(0, t) };
  return { scene, beat: after >= PICNIC_SECONDS ? 2 : after >= 0 ? 1 : 0 };
}
