import React, { memo } from 'react';
import type { PatrolSurfaceProps } from './touchSurface';
/** Pointer events, with x measured from the surface's own left edge. The rules ignore any pointer but the first. */
export const PatrolSurface = memo(function PatrolSurface({ children, active, label, down, move, up, cancel, tap }: PatrolSurfaceProps) {
  const x = (e: React.PointerEvent<HTMLDivElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left;
  return <div data-testid="patrol-touch" data-patrol-surface="" data-play-surface="" role="button" aria-label={label} tabIndex={0}
    style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', outline: 'none' }}
    onPointerDown={e => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      down(e.pointerId, x(e));
    }}
    onPointerMove={e => { if (active) move(e.pointerId, x(e)); }}
    onPointerUp={e => up(e.pointerId)} onPointerCancel={e => cancel(e.pointerId)}
    onBlur={() => cancel(null)} onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.detail === 0 && active) tap(); }}>{children}</div>;
});
