/**
 * Reef Builder 3D touch surface seam (RB1.12, issue #586): what each platform's surface hands the board. The native
 * surface reads touches in the gesture's UI-thread callbacks and sends each event's touches across in one call, in
 * order; the web surface reads pointer events; the Node fallback takes none (tests call `onTouch` directly).
 *
 * Points are in the surface's own points (the arena's), never the window's: the board adds the arena's corner.
 */
import type React from "react";

export type ReefTouchKind = "down" | "move" | "up" | "cancel";

export type ReefSurfaceProps = {
  readonly children?: React.ReactNode;
  readonly active: boolean;
  readonly label: string;
  /** One finger's touch, in the surface's points. `cancel` with id -1 lets go of every finger. */
  readonly onTouch: (kind: ReefTouchKind, id: number, x: number, y: number) => void;
};

/** One native touch, as the gesture's UI-thread callbacks receive it (`x`, `y` in the gesture's own view). */
export type ReefTouchPoint = { readonly id: number; readonly x: number; readonly y: number };

/** What the gesture's manager does after a touch event: the first finger begins and activates, the last one up ends. */
export function reefManagerStep(kind: ReefTouchKind, changed: number, all: number): "activate" | "end" | "fail" | null {
  "worklet";
  if (kind === "down") return all <= changed ? "activate" : null;
  if (kind === "up") return all <= changed ? "end" : null;
  if (kind === "cancel") return "fail";
  return null;
}

/** Packs an event's touches as id, x, y triples, so they cross to the JS thread in one call and in order. */
export function packReefTouches(points: readonly ReefTouchPoint[]): number[] {
  "worklet";
  const out: number[] = [];
  for (const p of points) out.push(p.id, p.x, p.y);
  return out;
}

/** Hands one packed event to the board, finger by finger. */
export function feedReefTouches(onTouch: ReefSurfaceProps["onTouch"], kind: ReefTouchKind | "finalize", packed: readonly number[]) {
  if (kind === "finalize") {
    onTouch("cancel", -1, 0, 0);
    return;
  }
  for (let i = 0; i + 2 < packed.length; i += 3) onTouch(kind, packed[i], packed[i + 1], packed[i + 2]);
}

/** Where a band button's touch began: in the button's own points, and on the page. */
export type ReefPressStart = { readonly locationX: number; readonly locationY: number; readonly pageX: number; readonly pageY: number };

/**
 * True when the finger that began at `start` lifts at page point `end` inside a `width × height` button: a finger
 * that slid off the button before lifting presses nothing. The lift point is the start's own point moved by the
 * finger's travel on the page, so it never depends on which view reports the lift.
 */
export function reefLiftInside(start: ReefPressStart, end: { readonly pageX: number; readonly pageY: number }, width: number, height: number): boolean {
  const x = start.locationX + (end.pageX - start.pageX), y = start.locationY + (end.pageY - start.pageY);
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x <= width && y <= height;
}
