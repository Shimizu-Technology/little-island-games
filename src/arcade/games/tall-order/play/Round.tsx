/**
 * One Tall Order round as the arcade shows it (play/entry.tsx loads this the first time a round shows): the board, with
 * the app's haptics setting read from the family's save. A catch's light tap and a finished order's vibration go through
 * the app's own feel helper (components/feel.ts), and only while that setting is on.
 */
import React from 'react';
import type { Feel } from '../../../../components/feel';
import { useStore } from '../../../../state/Store';
import type { Settings } from '../../../../state/validation';
import { OrderBoard, type OrderBoardProps } from './Board';

/** The app's haptics setting: it follows the sound and effects switches together, as Home's does (HD-04). */
export const orderHaptics = (settings: Pick<Settings, 'sound' | 'effects'>) => settings.sound && settings.effects !== false;
/** The feel helper loads the first time a round vibrates; a helper that can't load vibrates nothing, as feel() itself allows. */
let helper: Promise<typeof import('../../../../components/feel')> | null = null;
export const orderFeel = (kind: Feel) => { void (helper ??= import('../../../../components/feel')).then(m => m.feel(kind)).catch(() => {}); };

export function OrderRound(p: Omit<OrderBoardProps, 'onFeel'>) {
  const settings = useStore().save.settings;
  return <OrderBoard {...p} onFeel={orderHaptics(settings) ? orderFeel : undefined}/>;
}
