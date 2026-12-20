/**
 * Compares two recordings of the same round: one nobody touched, one with a single input. The clock is frozen
 * and the seed is fixed, so until the input both draw the same frames, and the first frame that differs is the
 * game's first visible answer. A frame is a small grey picture (Uint8Array), one byte per sampled point.
 */
/** A sampled point counts as changed past this much (of 255): far above nothing, far below anything a child sees. */
export const POINT = 12;
/** The share of points that must change before the answer counts as visible: a patch about 10 points square on a phone. */
export const VISIBLE = 0.0003;
/** The answer must be on screen by this frame after the input. */
export const FRAME_LIMIT = 1;

/** The share of points that differ, 0 to 1. */
export function changed(a, b) {
  if (a.length !== b.length) throw new Error(`frames of different sizes: ${a.length} and ${b.length}`);
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > POINT) n++;
  return n / a.length;
}
const same = (a, b) => changed(a, b) === 0;

/**
 * Where `before` (the frames just before the input) sits in the untouched run. A slow load can start a round a few
 * frames later, so it may not be at the same index. Null when it is nowhere: the runs aren't comparable.
 * A still picture fits in many places, all alike, and the first will do.
 */
export function align(untouched, before) {
  for (let at = 0; at + before.length <= untouched.length; at++) if (before.every((f, i) => same(untouched[at + i], f))) return at;
  return null;
}

/**
 * The first frame after the input (1 is the next one drawn) whose picture visibly differs from the untouched
 * run, with the share of the picture changed on every frame after the input. `first` is null when nothing changed.
 */
export function response(untouched, before, after) {
  const at = align(untouched, before);
  if (at === null) return { aligned: false, first: null, shares: [] };
  const shares = after.flatMap((f, i) => { const u = untouched[at + before.length + i]; return u ? [changed(u, f)] : []; });
  const i = shares.findIndex(s => s >= VISIBLE);
  return { aligned: true, first: i < 0 ? null : i + 1, shares };
}
