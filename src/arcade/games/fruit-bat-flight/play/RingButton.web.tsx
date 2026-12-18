import React, { memo } from 'react';
import type { RingButtonProps } from './ringProps';

/**
 * The web's ring button, as the forest's own surface (Surface.web.tsx): react-native-web's Pressable
 * waits 50 ms before a press-in and drops a quicker click, and sends a screen reader's click only to
 * onPress. So each way in picks once, at once: a pointer going down (a mouse's main button, a finger, a
 * pen), a screen reader's click (no pointer behind it), or Space or Enter while the button has focus.
 * A mouse's own click after its pointer-down is the same press and picks nothing more.
 */
export const RingButton = memo(function RingButton({ ring, label, selected, enabled, pick }: RingButtonProps) {
  return <div data-testid={`canopy3d-ring-${ring}`} role="button" aria-label={label} aria-pressed={selected} aria-disabled={!enabled} tabIndex={0}
    style={{ width: '100%', height: '100%', borderRadius: '50%', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', cursor: 'pointer' }}
    onPointerDown={(e) => {
      if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      e.stopPropagation();
      pick(ring);
    }}
    onClick={(e) => { if (e.detail === 0 && enabled) pick(ring); }}
    onKeyDown={(e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      if (enabled && !e.repeat) pick(ring);
    }}
    onContextMenu={(e) => e.preventDefault()}/>;
});
