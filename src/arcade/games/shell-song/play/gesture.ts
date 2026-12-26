/**
 * The 3D Shell Song board's touch math (spec: "The 3D scene follows the layout", round 4 K1; "The
 * child's turn"). Pure: it names only the layout's types and the engine's input type, and no app
 * file uses it yet.
 *
 * It does the part before the song engine, and nothing after it:
 * - it hit-tests each touch-down against the layout's shell rectangles, never by a ray into the 3D
 *   scene, so a touch is resolved on the frame it arrives. A touch outside every rectangle is dropped,
 *   along with everything that finger does later;
 * - it keeps each finger's shell from its touch-down: a touch keeps the shell it came down on;
 * - it turns one raw multi-touch event into one engine input, keeping the event's order.
 *
 * Every timing rule of a touch belongs to the engine (`song/engine.ts`): the 30 ms double contact,
 * the first in an event's order winning, a new shell ending the held note, a second finger on the held
 * shell, a slide doing nothing and a cancel ending as a lift. None of them lives here.
 */
import type { Song3DInput } from "../song/engine";
import type { Song3DRect } from "./layout";

/** One finger in a raw event, in the same points as the rectangles. */
export type Song3DPoint = { readonly id: number; readonly x: number; readonly y: number };
/** One native multi-touch event: its kind and its changed touches, in the event's order. */
export type Song3DRawTouch = { readonly kind: "down" | "move" | "up" | "cancel"; readonly points: readonly Song3DPoint[] };

/** The fingers on the board, each with the shell it came down on, in touch-down order. */
export type Song3DFingers = readonly { readonly id: number; readonly shell: number }[];
export const SONG3D_NO_FINGERS: Song3DFingers = [];

/** The engine inputs a touch event becomes. */
export type Song3DTouchInput = Extract<Song3DInput, { readonly type: "down" | "move" | "up" | "cancel" }>;
/** The fingers after an event, and its input for the engine, or `null` when nothing in it counts. */
export type Song3DGestureStep = { readonly fingers: Song3DFingers; readonly input: Song3DTouchInput | null };

const inside = (r: Song3DRect, x: number, y: number) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

/**
 * The shell a point lands on, or `null` outside every rectangle. Each rectangle holds its left and top
 * edges and not its right and bottom ones, so the hit rectangles, which meet halfway across each gap,
 * leave no dead strip and give no point to two shells.
 */
export function song3DShellAt(hits: readonly Song3DRect[], x: number, y: number): number | null {
  for (let i = 0; i < hits.length; i++) if (inside(hits[i], x, y)) return i;
  return null;
}

/**
 * Turns one raw event into the engine's input, with the fingers after it. `input` is `null` when no
 * finger in the event counts: a touch-down outside every shell, or a later event from such a finger.
 * - down: each new finger on a shell, in the event's order, with its shell;
 * - move: each known finger with the shell it came down on (the engine does nothing with a slide);
 * - up and cancel: the known fingers' ids, which leave the board.
 * A touch-down from a finger already on the board keeps its first shell and is not sent again.
 */
export function song3DGesture(fingers: Song3DFingers, hits: readonly Song3DRect[], event: Song3DRawTouch): Song3DGestureStep {
  const known = (id: number) => fingers.find(f => f.id === id);
  if (event.kind === "down") {
    const touches: { id: number; shell: number }[] = [];
    for (const p of event.points) {
      if (known(p.id) || touches.some(t => t.id === p.id)) continue;
      const shell = song3DShellAt(hits, p.x, p.y);
      if (shell !== null) touches.push({ id: p.id, shell });
    }
    return { fingers: touches.length ? [...fingers, ...touches] : fingers, input: touches.length ? { type: "down", touches } : null };
  }
  if (event.kind === "move") {
    const touches = event.points.flatMap(p => {
      const f = known(p.id);
      return f ? [{ id: f.id, shell: f.shell }] : [];
    });
    return { fingers, input: touches.length ? { type: "move", touches } : null };
  }
  const ids = [...new Set(event.points.map(p => p.id))].filter(id => known(id));
  const left = fingers.filter(f => !ids.includes(f.id));
  if (!ids.length) return { fingers, input: null };
  return { fingers: left, input: event.kind === "up" ? { type: "up", ids } : { type: "cancel", ids } };
}

/** The system took the gesture (a finalize with fingers still down): every finger on the board is cancelled. */
export function song3DGestureCancelAll(fingers: Song3DFingers): Song3DGestureStep {
  return { fingers: SONG3D_NO_FINGERS, input: fingers.length ? { type: "cancel", ids: fingers.map(f => f.id) } : null };
}
