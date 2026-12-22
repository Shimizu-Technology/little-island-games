import React, { memo } from 'react';
import type { FlightSurfaceProps } from './touchSurface';
/** Pointer events: every pointer going down is a tap (a mouse's main button, a finger, a pen). */
export const FlightSurface = memo(function FlightSurface({ children, active, label, tap }: FlightSurfaceProps) {
  return <div data-testid="flight3d-touch" data-flight-surface="" data-play-surface="" role="button" aria-label={label} tabIndex={0}
    style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', outline: 'none' }}
    onPointerDown={e => {
      if (!active || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      tap();
    }}
    onContextMenu={e => e.preventDefault()}
    // A screen reader's activation has no pointer behind it.
    onClick={e => { if (e.detail === 0 && active) tap(); }}>{children}</div>;
});
