/**
 * Rail Parade's arrow pad (spec: Optional arrow pad). The Pause sheet's "Show arrows" switch saves
 * Rail Parade's own `railArrows` setting, where absent means hidden; it is never Crab Crossing's
 * setting, and Crab Crossing never reads this one. While a screen reader runs the pad shows anyway,
 * and the saved choice is left as it is. On the web no screen reader is ever taken to be running
 * (announce.ts), so there the switch alone decides.
 */
import type { Settings } from '../../../../state/validation';

/** The saved choice: the pad shows only once the switch has been turned on. */
export const railArrowsSaved = (settings: Pick<Settings, 'railArrows'>) => settings.railArrows === true;
/** Whether the pad is on screen: the saved choice, or a screen reader running. */
export const railArrowsShown = (saved: boolean, reader: boolean) => saved || reader;
