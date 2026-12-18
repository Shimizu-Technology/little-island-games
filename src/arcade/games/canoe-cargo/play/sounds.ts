/**
 * Which of today's tones each cue plays, until Canoe Cargo's own island percussion arrives (spec:
 * "Controls, accessibility and sound"; the sound ticket owns this file). Today's 2D board already
 * plays these same tones, so the checkpoint build sounds familiar.
 */
import type { CargoCue } from './controller';

/** A tone for a cue, and whether it buzzes; null plays nothing. */
export function cargoTone(cue: CargoCue): { tone: string; haptic: boolean } | null {
  switch (cue.kind) {
    case 'turn':
      return { tone: 'shell-2', haptic: false };
    case 'slide':
      return { tone: 'shell-1', haptic: false };
    case 'lock':
      return { tone: 'coral', haptic: true };
    case 'clear':
      return { tone: 'clear', haptic: true };
    case 'bump':
      return { tone: 'bump', haptic: false };
    case 'deck':
      return { tone: 'shell-3', haptic: false };
    case 'rescue':
      return { tone: 'shell-0', haptic: true };
    case 'count':
      return { tone: 'shell-4', haptic: false };
    default:
      return null;
  }
}
