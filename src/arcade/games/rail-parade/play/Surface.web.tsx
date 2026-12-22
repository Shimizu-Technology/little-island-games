import React, { memo } from 'react';
import type { ParadeSurfaceProps } from './touchSurface';
/** Pointer events: the first pointer is followed until it lifts; any other pointer is ignored. */
export const ParadeSurface = memo(function ParadeSurface({ children, active, label, down, move, up, cancel, go }: ParadeSurfaceProps) {
  return <div data-testid="parade-touch" data-parade-surface="" data-play-surface="" role="button" aria-label={label} tabIndex={0}
    style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', outline: 'none' }}
    onPointerDown={e => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      down(e.pointerId, e.clientX, e.clientY);
    }}
    onPointerMove={e => { if (active) move(e.pointerId, e.clientX, e.clientY); }}
    onPointerUp={e => up(e.pointerId)} onPointerCancel={e => cancel(e.pointerId)}
    onBlur={() => cancel(null)} onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.detail === 0 && active) go(); }}>{children}</div>;
});
