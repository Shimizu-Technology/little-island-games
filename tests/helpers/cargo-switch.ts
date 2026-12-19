/**
 * Canoe Cargo's 3D off switch (`CARGO_3D`) held empty for one test file, for a file whose subject is something other
 * than which worlds the app ships switched on. The file then reads today's 2D game whatever the app ships.
 *
 * The switch has to be emptied as its module first loads, because plays.tsx builds Canoe Cargo's entry from it. A test
 * file therefore uses both lines:
 *
 *   vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal =>
 *     (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
 *   afterAll(restoreCargoSwitch);
 *
 * A file that calls vi.resetModules() must call vi.doUnmock on play/switch first. Otherwise the reload empties a second
 * switch that this file's restore never sees.
 *
 * What the app ships is pinned by tests/cargo-play-switch.test.ts, which reads `cargoShipped`.
 */
type SwitchModule = typeof import('../../src/arcade/games/canoe-cargo/play/switch');

/** The worlds the app ships switched on, recorded before the switch is emptied; null until the switch has loaded. */
export const cargoShipped: { worlds: string[] | null } = { worlds: null };
let served: Set<string> | undefined;

/** Records the worlds the switch shipped with, empties that very set, and gives back the same module. */
export function emptyCargoSwitch(real: SwitchModule): SwitchModule {
  // Emptying it again would record an empty set as what the app ships.
  if (served) throw new Error('The Canoe Cargo switch is already emptied. Restore it before emptying it again.');
  served = real.CARGO_3D as Set<string>;
  cargoShipped.worlds = [...served];
  served.clear();
  return real;
}

/** Puts the shipped worlds back. It fails if the switch was never emptied, so an unused mock cannot go unnoticed. */
export function restoreCargoSwitch(): void {
  if (!served || !cargoShipped.worlds) throw new Error('The Canoe Cargo switch was never emptied, so the mock of play/switch.ts did not run.');
  served.clear();
  for (const world of cargoShipped.worlds) served.add(world);
  served = undefined;
  cargoShipped.worlds = null;
}
