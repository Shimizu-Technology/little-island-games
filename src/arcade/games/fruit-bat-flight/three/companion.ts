/** Why Tavi cheers (#193): every 10 trees, a level's last tree, or passing the child's own best in Endless. */
export type FlightCheerReason = 'ten-trees' | 'last-tree' | 'own-best';

/** Tavi's own field in the scene frame: the ride's ear-and-head cheer reads it (three/ride.ts). */
export type FlightCompanionExtra = {
  /** Latest cheer and when it started (scene clock), or null. A new clock means a new cheer. */
  readonly cheer: { readonly clock: number; readonly reason: FlightCheerReason } | null;
};
