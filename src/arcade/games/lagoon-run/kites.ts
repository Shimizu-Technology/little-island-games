import type { OutfitId } from '../../progress';

/**
 * Lagoon Run's star unlocks are kites. The runner is always the child's own Islander, so the
 * reward is gear only this game has, flown during Kite Glide, never a costume over their look.
 */
export type KitePattern = 'cross' | 'stripes' | 'halves' | 'star';
export type Kite = { name: string; sail: string; trim: string; pattern: KitePattern };
export const KITES: Record<OutfitId, Kite> = {
  island: { name: 'Lagoon kite', sail: '#49C7C8', trim: '#F59A62', pattern: 'cross' },
  sunhat: { name: 'Sunset kite', sail: '#F59B5E', trim: '#FFE07A', pattern: 'stripes' },
  explorer: { name: 'Reef kite', sail: '#4BC6A8', trim: '#2F6FA8', pattern: 'halves' },
  starlight: { name: 'Starlight kite', sail: '#5A5FC8', trim: '#FFE07A', pattern: 'star' },
};
