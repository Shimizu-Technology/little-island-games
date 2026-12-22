import React, { memo } from 'react';
import type { CrossingSurfaceProps } from './touchSurface';
/** Pointer events: the first pointer is followed until it lifts; any other pointer is ignored. */
export const CrossingSurface = memo(function CrossingSurface({ children, active, label, down, move, up, cancel, hop }: CrossingSurfaceProps) {
  return <div data-testid="crossing-touch" data-crossing-surface="" data-play-surface="" role="button" aria-label={label} tabIndex={0}
    style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', outline: 'none' }}
    onPointerDown={e => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      // Follow the finger outside the surface; a pointer the browser no longer knows is still followed here.
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    }}
    onPointerMove={e => { if (active) move(e.pointerId, e.clientX, e.clientY, e.timeStamp); }}
    onPointerUp={e => up(e.pointerId)} onPointerCancel={e => cancel(e.pointerId)}
    onBlur={() => cancel(null)} onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.detail === 0 && active) hop('up'); }}>{children}</div>;
});
