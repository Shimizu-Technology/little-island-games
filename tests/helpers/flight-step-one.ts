/**
 * Fruit Bat Flight held at step 1 of the off switch, the look checkpoint, for one test file: both switches (`FLIGHT_3D`
 * and `RIDE_LOOK`) hold Sunset Forest ('w1') and Endless only, whatever the app ships. The app ships step 2, every
 * mode (tests/flight-ride-switch.test.ts pins it); this keeps the checkpoint's own proofs, that Worlds 2 to 6, Number
 * Canopy and the whole game's surfaces stay today's while only World 1 and Endless are on.
 *
 * The switches have to be set as their module first loads, because plays.tsx builds Fruit Bat's level list, and
 * dares.ts its dare words, from them. A test file therefore uses both lines, as tests/helpers/flight-switch.ts does:
 *
 *   vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal =>
 *     (await import('./helpers/flight-step-one')).stepOneSwitch(await importOriginal()));
 *   afterAll(restoreStepOne);
 */
type SwitchModule = typeof import('../../src/arcade/games/fruit-bat-flight/play/switch');

/** The checkpoint's modes, in both switches. */
export const STEP_ONE = ['w1', 'endless'] as const;

/** The modes the app ships in each switch, recorded before they are set to step 1; null until the switch has loaded. */
export const stepOneShipped: { flight: string[] | null; ride: string[] | null } = { flight: null, ride: null };
let served: { flight: Set<string>; ride: Set<string> } | undefined;

const put = (set: Set<string>, modes: readonly string[]) => {
  set.clear();
  for (const mode of modes) set.add(mode);
};

/** Records the shipped modes, sets those very sets to step 1, and gives back the same module. */
export function stepOneSwitch(real: SwitchModule): SwitchModule {
  if (served) throw new Error('The Fruit Bat switches are already at step 1. Restore them before setting them again.');
  served = { flight: real.FLIGHT_3D as Set<string>, ride: real.RIDE_LOOK as Set<string> };
  stepOneShipped.flight = [...served.flight];
  stepOneShipped.ride = [...served.ride];
  put(served.flight, STEP_ONE);
  put(served.ride, STEP_ONE);
  return real;
}

/** Puts the shipped modes back. It fails if the switches were never set, so an unused mock cannot go unnoticed. */
export function restoreStepOne(): void {
  if (!served || !stepOneShipped.flight || !stepOneShipped.ride) throw new Error('The Fruit Bat switches were never set to step 1, so the mock of play/switch.ts did not run.');
  put(served.flight, stepOneShipped.flight);
  put(served.ride, stepOneShipped.ride);
  served = undefined;
  stepOneShipped.flight = null;
  stepOneShipped.ride = null;
}
