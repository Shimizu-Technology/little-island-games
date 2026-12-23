/**
 * Fruit Bat Flight's ride switch (`RIDE_LOOK`, amendment 2) held empty for one test file: the switch-off proof. With
 * it emptied, World 1 and Endless show the checkpoint's glider and forest (build 30's look), whatever the app ships.
 * Since the look checkpoint (#464) the app ships it on and never empty (tests/flight-ride-switch.test.ts pins it once):
 * emptying it is for tests only. To roll the look back, revert the merge commit, not the switch.
 *
 * The switch has to be emptied as its module first loads, as tests/helpers/flight-switch.ts does for FLIGHT_3D. A test
 * file therefore uses both lines:
 *
 *   vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal =>
 *     (await import('./helpers/ride-switch')).emptyRideSwitch(await importOriginal()));
 *   afterAll(restoreRideSwitch);
 *
 * Only RIDE_LOOK is emptied: FLIGHT_3D stays as shipped. A file that calls vi.resetModules() must call vi.doUnmock on
 * play/switch first, so a reload doesn't empty a second switch this file's restore never sees.
 */
type SwitchModule = typeof import('../../src/arcade/games/fruit-bat-flight/play/switch');

/** The modes the app ships riding, recorded before the switch is emptied; null until the switch has loaded. */
export const rideShipped: { modes: string[] | null } = { modes: null };
let served: Set<string> | undefined;

/** Records the modes the ride switch shipped with, empties that very set, and gives back the same module. */
export function emptyRideSwitch(real: SwitchModule): SwitchModule {
  if (served) throw new Error('The Fruit Bat ride switch is already emptied. Restore it before emptying it again.');
  served = real.RIDE_LOOK as Set<string>;
  rideShipped.modes = [...served];
  served.clear();
  return real;
}

/** Puts the shipped modes back. It fails if the switch was never emptied, so an unused mock cannot go unnoticed. */
export function restoreRideSwitch(): void {
  if (!served || !rideShipped.modes) throw new Error('The Fruit Bat ride switch was never emptied, so the mock of play/switch.ts did not run.');
  served.clear();
  for (const mode of rideShipped.modes) served.add(mode);
  served = undefined;
  rideShipped.modes = null;
}
