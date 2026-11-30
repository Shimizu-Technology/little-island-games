/** Acknowledgement is independent of animation completion. Neither alone hides art. */
export type SettleGate = { committed: boolean; finished: boolean; revision?: string };
export function canRevealResting(gate: SettleGate, renderedRevision: string): boolean {
  "worklet";
  return gate.committed && gate.finished && gate.revision === renderedRevision;
}
export const settleSpring = {
  mass: 1,
  stiffness: 900,
  damping: 60,
  velocity: 0,
  overshootClamping: true,
  energyThreshold: 0.00001,
} as const;
/** Critically damped spring with bounded release-velocity continuity; exact at cap. */
export function settleProgress(elapsed: number, reduced = false, duration = 240, initialVelocity = 0): number {
  "worklet";
  if (reduced || elapsed >= duration) return 1;
  const t = Math.max(0, elapsed) * 240 / duration / 1000;
  const omega = Math.sqrt(settleSpring.stiffness / settleSpring.mass);
  const v0 = Math.max(-omega * 0.45, Math.min(omega * 0.95, initialVelocity));
  return Math.max(0, Math.min(1, 1 - (1 + (omega - v0) * t) * Math.exp(-omega * t)));
}
/** Smooth damped envelope for lateral release-velocity carry-through; vanishes at cap. */
export function settleLateralEnvelope(elapsed: number, reduced = false, duration = 240): number {
  "worklet";
  if (reduced || elapsed <= 0 || elapsed >= duration) return 0;
  const t = elapsed * 240 / duration / 1000;
  const omega = Math.sqrt(settleSpring.stiffness / settleSpring.mass);
  const fade = Math.max(0, 1 - elapsed / duration);
  return t * Math.exp(-omega * t) * fade;
}
export function trayExit(dx: number, dy: number, vertical: boolean): "pending" | "scroll" | "pickup" {
  "worklet";
  const cross = vertical ? -dx : -dy;
  const along = Math.abs(vertical ? dy : dx);
  if (along > 14 && along > Math.abs(cross)) return "scroll";
  return cross > 8 && cross > along ? "pickup" : "pending";
}
