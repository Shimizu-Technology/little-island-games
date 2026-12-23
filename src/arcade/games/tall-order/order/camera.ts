/**
 * Where the camera stands (spec-tall-order L117, L195; design note order p1.01, sections 1 and 3). The camera's bottom
 * edge is the playfield's bottom, in H above the tray's line. Once the catch line passes CAMERA_HOLD above it, the camera
 * holds the line there: after each catch that raises its follow target, it eases up over CAMERA_EASE_SECONDS. It only
 * ever moves straight up.
 *
 * The follow target depends only on how many fruit are caught. Fruit appear at the top of the playfield as the camera
 * will stand once any ease ends, so a spawn height never depends on when an ease began, and World 1's plan reads the
 * follow target alone, never the ease. The drawing and the falling-fruit window (`three/window.ts`) read the eased
 * camera, `cameraBottom`.
 */
import { CAMERA_HOLD, STEP_HEIGHT, ticks } from './tuning';
import { keys, real, record } from './valid';

/** The catch line after this many catches: the empty tray's top is 0, and each catch raises it one step. */
export const catchLine = (caught: number) => caught * STEP_HEIGHT;
/**
 * The camera's follow target: its bottom edge once every ease has ended, after this many catches. It rises only once the
 * line truly passes CAMERA_HOLD, never by the rounding left when the seventh catch's line meets it.
 */
export const followBottom = (caught: number) => { const over = catchLine(caught) - CAMERA_HOLD; return over > 1e-9 ? over : 0; };
/** A new fruit's bottom: the top of the playfield as the camera will stand after this many catches. */
export const spawnBottom = (caught: number) => followBottom(caught) + 1;

/** Each ease up to a new follow target takes this long. */
export const CAMERA_EASE_SECONDS = 0.5;
export const CAMERA_EASE_TICKS = ticks(CAMERA_EASE_SECONDS);

/** The camera's ease: where its bottom edge stood when the ease began, and the tick it began on (-1: none yet). */
export type CameraEase = { from: number; at: number };
export const createCamera = (): CameraEase => ({ from: 0, at: -1 });

/** The ease's shape: smooth at both ends, and only ever rising. */
export const cameraEase = (u: number) => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v); };

/**
 * The camera's bottom edge on a tick, `caught` fruit caught, eased toward its follow target over `easeTicks` (the
 * round's tuning, at most the Feel limit's 0.6 s).
 */
export function cameraBottom(c: CameraEase, caught: number, tick: number, easeTicks = CAMERA_EASE_TICKS): number {
  const target = followBottom(caught);
  if (c.at < 0) return target;
  const u = (tick - c.at) / easeTicks;
  return u >= 1 ? target : c.from + (target - c.from) * cameraEase(u);
}

/** The camera after a tick's catches took the count from `before` to `after`: a raised target starts a new ease from where the camera stands. */
export function followCamera(c: CameraEase, before: number, after: number, tick: number, easeTicks = CAMERA_EASE_TICKS): CameraEase {
  if (followBottom(after) === followBottom(before)) return c;
  return { from: cameraBottom(c, before, tick, easeTicks), at: tick };
}

/** Refuses an ease no round reaches, `caught` fruit caught on tick `tick`. */
export function validCamera(v: unknown, caught: number, tick: number): v is CameraEase {
  if (!record(v) || !keys(v, ['from', 'at']) || !real(v.from) || !Number.isInteger(v.at)) return false;
  const c = v as CameraEase;
  if (c.at === -1) return c.from === 0 && followBottom(caught) === 0;
  // An ease starts only once the follow target has risen.
  return followBottom(caught) > 0 && c.at >= 0 && c.at <= tick && c.from >= 0 && c.from <= followBottom(caught) + 1e-9;
}
