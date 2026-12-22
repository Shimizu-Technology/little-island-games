/**
 * Fruit Bat Flight's 3D off switch (`FLIGHT_3D`) held empty for one test file, for a file whose subject is something
 * other than which modes the app ships switched on. The file then reads today's 2D flight whatever the app ships.
 *
 * The switch has to be emptied as its module first loads, because plays.tsx builds Fruit Bat's level list, and
 * dares.ts its dare words, from it. A test file therefore uses both lines:
 *
 *   vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal =>
 *     (await import('./helpers/flight-switch')).emptyFlightSwitch(await importOriginal()));
 *   afterAll(restoreFlightSwitch);
 *
 * A file that calls vi.resetModules() must call vi.doUnmock on play/switch first. Otherwise the reload empties a second
 * switch that this file's restore never sees.
 *
 * What the app ships is pinned by tests/flight-play-switch.test.ts and tests/flight-checkpoint.test.tsx.
 */
type SwitchModule = typeof import('../../src/arcade/games/fruit-bat-flight/play/switch');

/** The modes the app ships switched on, recorded before the switch is emptied; null until the switch has loaded. */
export const flightShipped: { modes: string[] | null } = { modes: null };
let served: Set<string> | undefined;

/** Records the modes the switch shipped with, empties that very set, and gives back the same module. */
export function emptyFlightSwitch(real: SwitchModule): SwitchModule {
  // Emptying it again would record an empty set as what the app ships.
  if (served) throw new Error('The Fruit Bat switch is already emptied. Restore it before emptying it again.');
  served = real.FLIGHT_3D as Set<string>;
  flightShipped.modes = [...served];
  served.clear();
  return real;
}

/** Puts the shipped modes back. It fails if the switch was never emptied, so an unused mock cannot go unnoticed. */
export function restoreFlightSwitch(): void {
  if (!served || !flightShipped.modes) throw new Error('The Fruit Bat switch was never emptied, so the mock of play/switch.ts did not run.');
  served.clear();
  for (const mode of flightShipped.modes) served.add(mode);
  served = undefined;
  flightShipped.modes = null;
}
