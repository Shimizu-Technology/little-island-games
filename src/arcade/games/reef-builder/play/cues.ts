/**
 * The 3D board's cue and haptic mapping. It depends on the round's events so the board
 * can use it without loading the arcade's per-level sound registry.
 */
import type { Feel } from '../../../../components/feel';
import type { Reef3DEvent } from './engine3d';

/** Every cue key Reef Builder 3D registers when switched on, in the order the player loads them. */
export const REEF3D_TONES = [
  'reef3d-pick', 'reef3d-place',
  'reef3d-chime-1', 'reef3d-chime-2', 'reef3d-chime-3', 'reef3d-chime-4',
  'reef3d-streak-1', 'reef3d-streak-2', 'reef3d-streak-3', 'reef3d-streak-4', 'reef3d-streak-5', 'reef3d-streak-6',
  'reef3d-clean', 'reef3d-tide', 'reef3d-pip',
] as const;
export type Reef3DTone = typeof REEF3D_TONES[number];

/** The streak's notes climb for streaks 1 to 6, then hold on the sixth. */
export const REEF3D_STREAK_STEPS = 6;
/** Clear chimes: richer for 1, 2, 3, and 4 or more lines. */
export const REEF3D_CHIME_STEPS = 4;

/** One moment's sound and haptic: the cue to play (or none) and the `feel()` row to vibrate (or none). */
export type Reef3DCue = { readonly tone: Reef3DTone | null; readonly feel: Feel | null };

export const reef3DChimeTone = (lines: number): Reef3DTone => `reef3d-chime-${Math.max(1, Math.min(REEF3D_CHIME_STEPS, Math.floor(lines)))}` as Reef3DTone;
export const reef3DStreakTone = (streak: number): Reef3DTone => `reef3d-streak-${Math.max(1, Math.min(REEF3D_STREAK_STEPS, Math.floor(streak)))}` as Reef3DTone;

/** The haptic of a clear: a warm pulse, stronger for 2 or more lines at once. */
export const reef3DClearFeel = (lines: number): Feel => (lines >= 2 ? 'success' : 'medium');

/**
 * The sounds and haptics of one batch of round events, in order (each on the frame its events arrive). `streak` counts
 * only in the worlds and Free Play (Make Ten has none, so a clear there plays its chime and no streak note).
 * - a pick-up: the soft bubble and a light tick;
 * - a placing: the coral "tik" and a soft thud, or, when it clears, the chime for its lines and the streak's note with a
 *   warm pulse instead, plus the Clean Reef flourish when it empties the reef;
 * - Pip's cheer when Pip loops (a streak of 3 or more, a freed fish or a Clean Reef) and on the win;
 * - the tide's wash as it starts to roll, with a gentle haptic;
 * - nothing for a bad drop, a float home, a refused drop past ten or anything else.
 */
export function reef3DCues(events: readonly Reef3DEvent[], options: { readonly streaks: boolean }): Reef3DCue[] {
  const cues: Reef3DCue[] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.kind === 'pick') cues.push({ tone: 'reef3d-pick', feel: 'select' });
    else if (e.kind === 'place') {
      const clear = events.slice(i + 1).find((n): n is Extract<Reef3DEvent, { kind: 'clear-start' }> => n.kind === 'clear-start' && n.at === e.at);
      if (!clear) { cues.push({ tone: 'reef3d-place', feel: 'soft' }); continue; }
      const lines = clear.rows.length + clear.cols.length;
      cues.push({ tone: reef3DChimeTone(lines), feel: reef3DClearFeel(lines) });
      if (options.streaks && e.streak > 0) cues.push({ tone: reef3DStreakTone(e.streak), feel: null });
      if (clear.cleanReef) cues.push({ tone: 'reef3d-clean', feel: null });
      if ((options.streaks && e.streak >= 3) || clear.freedFish.length > 0 || clear.cleanReef) cues.push({ tone: 'reef3d-pip', feel: null });
    } else if (e.kind === 'tide-wash-start') cues.push({ tone: 'reef3d-tide', feel: 'soft' });
    else if (e.kind === 'ending-start' && e.reason === 'cleared') cues.push({ tone: 'reef3d-pip', feel: null });
  }
  return cues;
}

type FeelHelper = typeof import('../../../../components/feel');
/**
 * The feel helper loads the first time a round vibrates, as Tall Order's and Fruit Splash's do; one that can't load
 * vibrates nothing, and the next vibration tries the load again.
 */
let helper: Promise<FeelHelper> | null = null;
export function reef3DVibrate(kind: Feel, options: { readonly reduceMotion?: boolean } = {}): Promise<void> {
  const loading = (helper ??= import('../../../../components/feel'));
  return loading.then(m => m.feel(kind, { reduceMotion: options.reduceMotion })).catch(() => { if (helper === loading) helper = null; });
}
