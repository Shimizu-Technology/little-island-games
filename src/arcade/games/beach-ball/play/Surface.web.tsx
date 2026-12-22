import React, { memo } from 'react';
import type { BeachSurfaceProps } from './touch';
/** Pointer events, every pointer at once, with x and y measured from the surface's own top-left corner. */
export const BeachSurface = memo(function BeachSurface({ children, active, label, down, move, up, cancel, tap }: BeachSurfaceProps) {
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  return <div data-testid="beach-touch" data-beach-surface="" data-play-surface="" role="button" aria-label={label} tabIndex={0}
    style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', outline: 'none' }}
    onPointerDown={e => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* This pointer cannot be captured. */ }
      down(e.pointerId, ...at(e));
    }}
    onPointerMove={e => { if (active) move(e.pointerId, ...at(e)); }}
    onPointerUp={e => up(e.pointerId)} onPointerCancel={e => cancel(e.pointerId)}
    onBlur={() => cancel(null)} onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.detail === 0 && active) tap(); }}>{children}</div>;
});
