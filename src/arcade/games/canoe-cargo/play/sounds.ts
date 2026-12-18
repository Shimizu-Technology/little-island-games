/**
 * The sound and haptic of each cue (spec: "Controls, accessibility and sound"). Canoe Cargo's own
 * island percussion and surf (scripts/art/cargo-premium-sounds.mjs) plays on the frame the rules
 * report the cue, through the arcade's own player, so the sound setting governs every one of them.
 *
 * A cue can play more than one sound: a clear plays its chord and, on a streak, the next step of the
 * rising ladder. Only the first sound of a cue may be felt, so one event is never felt twice.
 *
 * Haptics (spec: "Haptics"): a subtle tick on a slide or a turn, a crisp wood thump on a drop or a
 * lock, a warm pulse on a row sent (stronger for two, three and four rows; the clear's pulse is the
 * one felt when a lock sends rows), and a gentle splash pulse on a Big Wave Rescue. A refused move,
 * turn or Deck swap is heard as a soft bump and never felt. The weights live in feel.ts.
 */
import type { CargoCue } from './controller';

export type CargoSound = { readonly tone: string; readonly haptic: boolean };

/** The streak ladder has six steps; a longer streak stays on the top step. */
export const STREAK_STEPS = 6;

/** The rows-sent chord for 1 to 4 rows. */
export const clearTone = (rows: number) => `cargo-clear-${Math.max(1, Math.min(4, rows))}`;
/** The ladder step for a streak: the second clear in a row plays the first step. */
export const streakTone = (combo: number) => `cargo-streak-${Math.max(1, Math.min(STREAK_STEPS, combo - 1))}`;

/** The sounds a cue plays, in order; an empty list plays nothing. */
export function cargoSounds(cue: CargoCue): CargoSound[] {
  switch (cue.kind) {
    case 'slide':
      return [{ tone: 'cargo-slide', haptic: true }];
    case 'turn':
      return [{ tone: 'cargo-turn', haptic: true }];
    case 'bump':
      return [{ tone: 'cargo-bump', haptic: false }];
    case 'lock':
      return [{ tone: cue.dropped ? 'cargo-drop' : 'cargo-lock', haptic: cue.rows === 0 }];
    case 'clear':
      return cue.combo >= 2 ? [{ tone: clearTone(cue.rows), haptic: true }, { tone: streakTone(cue.combo), haptic: false }] : [{ tone: clearTone(cue.rows), haptic: true }];
    case 'deck':
      return [{ tone: 'shell-3', haptic: false }];
    case 'high':
      return [{ tone: 'cargo-high', haptic: false }];
    case 'rescue':
      return [{ tone: 'cargo-rescue', haptic: true }];
    case 'count':
      return [{ tone: 'shell-4', haptic: false }];
    case 'cheer':
      return [{ tone: 'cargo-cheer', haptic: false }];
    default:
      return [];
  }
}

/** Every cue that plays something, for tests and the receipt check: one of each kind and size. */
export function cargoCueSamples(): CargoCue[] {
  return [
    { kind: 'slide' }, { kind: 'turn' }, { kind: 'bump' },
    { kind: 'lock', dropped: true, rows: 0 }, { kind: 'lock', dropped: false, rows: 0 },
    ...[1, 2, 3, 4].map((rows) => ({ kind: 'clear', rows, combo: 1 }) as const),
    ...Array.from({ length: STREAK_STEPS }, (_, i) => ({ kind: 'clear', rows: 1, combo: i + 2 }) as const),
    { kind: 'deck' }, { kind: 'high' }, { kind: 'rescue', hearts: 2 }, { kind: 'count' }, { kind: 'cheer' },
  ];
}
