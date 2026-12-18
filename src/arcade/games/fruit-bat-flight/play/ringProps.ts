import type { RingIndex } from '../flight/canopy';

/** One of Number Canopy's three ring buttons; each platform's file turns a press into exactly one pick. */
export type RingButtonProps = {
  ring: RingIndex;
  label: string;
  selected: boolean;
  enabled: boolean;
  pick: (ring: RingIndex) => void;
};
export const RING_ACTIONS = [{ name: 'activate', label: 'Choose' }] as const;
