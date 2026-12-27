/**
 * The 3D Shell Song touch surface's shared part (spec: "The 3D scene follows the layout", round 4 K1, r11). Each
 * platform's surface feeds the same thing: one raw multi-touch event, its kind and its changed touches in the event's
 * order, each with its id and its point in the surface's own frame. The board adds the surface's place on the board and
 * hands it to `gesture.ts`, which hit-tests SS1.06's rectangles.
 *
 * The surface is not an accessibility element: no `accessible`, no role, label or actions, so with no screen reader
 * running nothing a screen reader could find lies over the shells. With one running the board unmounts the surface and
 * draws each shell as its own button instead (`ReaderShells` in Buttons.tsx).
 */
import type React from "react";
import type { Song3DRawTouch } from "./gesture";

export type Song3DSurfaceProps = {
  readonly children?: React.ReactNode;
  /** False outside a playing round: every touch is let through to nothing. */
  readonly active: boolean;
  /** One raw event, in the surface's own points. */
  readonly onTouch: (event: Song3DRawTouch) => void;
  /** The system took the gesture with fingers still down: every finger is cancelled. */
  readonly onLost: () => void;
  readonly testID?: string;
};

export type Song3DTouchKind = Song3DRawTouch["kind"] | "finalize";
/** A touch as the native gesture reports it, in the surface's own points. */
export type Song3DNativePoint = { readonly id: number; readonly x: number; readonly y: number };

/** The first finger begins and activates the gesture, the last one lifting ends it, and the system taking it fails it. */
export function song3DManagerStep(kind: Song3DTouchKind, changed: number, all: number): "activate" | "end" | "fail" | null {
  "worklet";
  if (kind === "down") return all <= changed ? "activate" : null;
  if (kind === "up") return all <= changed ? "end" : null;
  if (kind === "cancel") return "fail";
  return null;
}

/** Packs one event's touches as id, x, y triples, so they cross to the JS thread together and in order. */
export function song3DPackTouches(points: readonly Song3DNativePoint[]): number[] {
  "worklet";
  const out: number[] = [];
  for (const p of points) out.push(p.id, p.x, p.y);
  return out;
}

/** Hands one packed native event to the board on the JS thread. A finalize lets go of every finger still down. */
export function song3DFeedTouches(to: Pick<Song3DSurfaceProps, "onTouch" | "onLost">, kind: Song3DTouchKind, packed: readonly number[]) {
  if (kind === "finalize") {
    to.onLost();
    return;
  }
  const points: { id: number; x: number; y: number }[] = [];
  for (let i = 0; i + 2 < packed.length; i += 3) points.push({ id: packed[i], x: packed[i + 1], y: packed[i + 2] });
  if (points.length) to.onTouch({ kind, points });
}
