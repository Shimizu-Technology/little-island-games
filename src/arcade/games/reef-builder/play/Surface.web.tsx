import React, { memo, useState } from "react";
import { REEF3D_FOCUS_RING } from "./keys";
import type { ReefSurfaceProps } from "./touchSurface";

type Pointer = { pointerId: number; clientX: number; clientY: number; currentTarget: HTMLElement; button?: number; preventDefault(): void };

/**
 * Pointer events: every pointer reaches the board, which lets the first one own a coral until it lifts. A mouse is a
 * pointer like a finger: its press lifts the coral, its drag shows the landing light, its release drops it or floats it
 * home, exactly as touch.
 */
export const ReefSurface = memo(function ReefSurface({ children, active, label, onTouch }: ReefSurfaceProps) {
  const at = (e: Pointer) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // Focusable and named, so the keys play on it when Pause closes (the shared screen sends the keyboard here). Focus
  // from the keyboard shows a two-tone ring inside its edge (review 1 on #673); a click or a tap shows none.
  const [ring, setRing] = useState(false);
  return <div data-testid="reef-touch" data-play-surface="" role="application" aria-label={label} aria-roledescription="reef" tabIndex={0}
    style={{ position: "absolute", inset: 0, touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", outline: "none", ...(ring ? { boxShadow: REEF3D_FOCUS_RING } : {}) }}
    onFocus={e => {
      const t = e.currentTarget as HTMLElement & { matches?: (s: string) => boolean };
      let keyboard = true;
      try { keyboard = typeof t.matches === "function" ? t.matches(":focus-visible") : true; } catch { /* an older browser: show it */ }
      setRing(keyboard);
    }}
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
    onBlur={() => { setRing(false); onTouch("cancel", -1, 0, 0); }} onContextMenu={e => e.preventDefault()}>{children}</div>;
});
