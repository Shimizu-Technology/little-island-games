/**
 * The saved "Drag feel" (spec: "Controls, landing feel and clear choreography"): how far one cell of
 * finger travel slides the bundle. Standard is 1:1; Gentle needs a longer drag per column and Snappy
 * a shorter one. The setting itself lives in the app's saved settings (CC1.01, `cargoDragFeel`).
 */
import type { CargoDragFeel } from '../../../../state/validation';
import { STANDARD_DRAG } from './gesture';

/** Columns per cell of finger travel at a Drag feel stop; an unset feel is Standard. */
export function dragScale(feel: CargoDragFeel | undefined): number {
  switch (feel) {
    case 'gentle':
      return 0.8;
    case 'snappy':
      return 1.25;
    default:
      return STANDARD_DRAG;
  }
}

/** The stop as the Pause sheet shows it, such as "Gentle 0.80×". */
export function dragFeelLabel(feel: CargoDragFeel): string {
  return `${feel.charAt(0).toUpperCase()}${feel.slice(1)} ${dragScale(feel).toFixed(2)}×`;
}
