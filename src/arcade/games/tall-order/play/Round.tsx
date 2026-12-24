/**
 * One Tall Order round as the arcade shows it (play/entry.tsx loads this the first time a round shows): the board, with
 * the app's haptics setting read from the family's save. A catch's light tap and a finished order's vibration go through
 * the app's own feel helper (components/feel.ts), only while that setting is on, and never under Reduce Motion: the same
 * as every other arcade game (arcade/audio.ts passes `{ reduceMotion }` on each haptic).
 */
import React, { useCallback } from 'react';
import type { Feel } from '../../../../components/feel';
import { useReducedMotion } from '../../../../components/motion';
import { useStore } from '../../../../state/Store';
import type { Settings } from '../../../../state/validation';
import { OrderBoard, type OrderBoardProps } from './Board';

/** The app's haptics setting: it follows the sound and effects switches together, as Home's does (HD-04). */
export const orderHaptics = (settings: Pick<Settings, 'sound' | 'effects'>) => settings.sound && settings.effects !== false;
type FeelHelper = typeof import('../../../../components/feel');
/**
 * The feel helper loads the first time a round vibrates; a helper that can't load vibrates nothing, as feel() itself
 * allows, and the next vibration tries the load again.
 */
let helper: Promise<FeelHelper> | null = null;
export const orderFeel = (kind: Feel, options: { reduceMotion?: boolean } = {}) => {
  const loading = (helper ??= import('../../../../components/feel'));
  void loading.then(m => m.feel(kind, options)).catch(() => { if (helper === loading) helper = null; });
};

export function OrderRound(p: Omit<OrderBoardProps, 'onFeel'>) {
  const settings = useStore().save.settings, reduced = useReducedMotion();
  const onFeel = useCallback((kind: Feel) => orderFeel(kind, { reduceMotion: reduced }), [reduced]);
  return <OrderBoard {...p} onFeel={orderHaptics(settings) && !reduced ? onFeel : undefined}/>;
}
