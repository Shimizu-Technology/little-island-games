import React, { memo } from 'react';
import type { Song3DSurfaceProps } from './touch';

/**
 * Pointer events over the shell field, in the surface's own points. A mouse click is a touch-down; each finger or the
 * mouse is its own pointer, so the two-finger rules hold on a touch screen too. It isn't a button or a reader element:
 * the web takes no screen reader to be running (screenReader.ts), and the shells' keys are SS1.13's.
 */
export const Song3DSurface = memo(function Song3DSurface({ children, active, onTouch, onLost, testID = 'song3d-touch' }: Song3DSurfaceProps) {
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return [{ id: e.pointerId, x: e.clientX - box.left, y: e.clientY - box.top }];
  };
  return <div data-testid={testID} data-song3d-surface="" data-play-surface=""
    style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', outline: 'none' }}
    onPointerDown={e => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      onTouch({ kind: 'down', points: point(e) });
    }}
    onPointerMove={e => { if (active) onTouch({ kind: 'move', points: point(e) }); }}
    onPointerUp={e => onTouch({ kind: 'up', points: point(e) })}
    onPointerCancel={e => onTouch({ kind: 'cancel', points: point(e) })}
    onBlur={() => onLost()} onContextMenu={e => e.preventDefault()}>{children}</div>;
});
