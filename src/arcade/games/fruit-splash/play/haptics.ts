/**
 * Fruit Splash's vibration, the way Tall Order vibrates (tall-order/play/Round.tsx): straight through the app's own feel
 * helper (src/components/feel.ts), loaded the first time a round vibrates, only while the app's haptics setting is on,
 * and never under Reduce Motion. The kind comes from cues.ts (`splashFeel`).
 */
import type { Feel } from '../../../../components/feel';
import type { Settings } from '../../../../state/validation';

/** The app's haptics setting: it follows the sound and effects switches together, as Home's and Tall Order's do (HD-04). */
export const splashHaptics = (settings: Partial<Pick<Settings, 'sound' | 'effects'>>) => settings.sound === true && settings.effects !== false;

type FeelHelper = typeof import('../../../../components/feel');
/**
 * The feel helper loads the first time a round vibrates; a helper that can't load vibrates nothing, as feel() itself
 * allows, and the next vibration tries the load again.
 */
let helper: Promise<FeelHelper> | null = null;
export const splashVibrate = (kind: Feel, options: { reduceMotion?: boolean } = {}) => {
  const loading = (helper ??= import('../../../../components/feel'));
  void loading.then(m => m.feel(kind, options)).catch(() => { if (helper === loading) helper = null; });
};
