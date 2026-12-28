import React, { memo } from "react";
import { REEF3D_FOCUS_RING_CSS, REEF3D_RING_ATTRIBUTE } from "./keys";
import type { ReefSurfaceProps } from "./touchSurface";

type Pointer = { pointerId: number; clientX: number; clientY: number; currentTarget: HTMLElement; button?: number; preventDefault(): void };

/**
 * Pointer events: every pointer reaches the board, which lets the first one own a coral until it lifts. A mouse is a
 * pointer like a finger: its press lifts the coral, its drag shows the landing light, its release drops it or floats it
 * home, exactly as touch.
 */
export const ReefSurface = memo(function ReefSurface({ children, active, label, onTouch }: ReefSurfaceProps) {
  const at = (e: Pointer) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // Focusable and named, so the keys play on it when Pause closes (the shared screen sends the keyboard here). While
  // it is keyboard-focused (`:focus-visible`) a two-tone ring shows inside its edge (review 1 on #673); a click or a tap
  // shows none. The ring is a live style rule (review 2), so a reef focused by a click and then played by keys shows it
  // the moment the browser counts it as keyboard focus. The inline style never sets a box shadow, which would hide it.
  const ring = { [REEF3D_RING_ATTRIBUTE]: "" };
  return <div data-testid="reef-touch" data-play-surface="" {...ring} role="application" aria-label={label} aria-roledescription="reef" tabIndex={0}
    style={{ position: "absolute", inset: 0, touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", outline: "none" }}
    onPointerDown={e => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      // Follow the finger outside the surface.
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      const p = at(e); onTouch("down", e.pointerId, p.x, p.y);
    }}
    onPointerMove={e => { if (active) { const p = at(e); onTouch("move", e.pointerId, p.x, p.y); } }}
    // A lift while the round isn't active is let go: Pause has already sent any held coral home.
    onPointerUp={e => { if (active) { const p = at(e); onTouch("up", e.pointerId, p.x, p.y); } }}
    onPointerCancel={e => onTouch("cancel", e.pointerId, 0, 0)}
    onBlur={() => onTouch("cancel", -1, 0, 0)} onContextMenu={e => e.preventDefault()}><style>{REEF3D_FOCUS_RING_CSS}</style>{children}</div>;
});
