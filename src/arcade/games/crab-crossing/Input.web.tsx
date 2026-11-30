import React from 'react';
import type { CrabSurfaceProps } from './touch';
export function CrabSurface({ children, active, label, down, drag, release, accessibleHop }: CrabSurfaceProps) {
  return <div role="button" aria-label={label} tabIndex={0} style={{ touchAction: 'none', userSelect: 'none' }}
    onPointerDown={e => {
      if (!active || !e.isPrimary || e.button !== 0) return;
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
      down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    }}
    onPointerMove={e => { if (active && e.isPrimary && e.buttons) drag(e.pointerId, e.clientX, e.clientY, e.timeStamp); }}
    onPointerUp={e => release(e.pointerId, false)} onPointerCancel={e => release(e.pointerId, true)}
    onLostPointerCapture={e => release(e.pointerId, true)} onBlur={() => release(-1, true)}
    onClick={e => { if (e.detail === 0 && active) accessibleHop(); }}>{children}</div>;
}
