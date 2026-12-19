/**
 * #371's recheck (N-5): `withFlightWorlds` builds the new flight's difficulty table only when a world it
 * guards is switched on. With the switch empty, or only Endless on (which has no rows), it returns
 * today's table and reasons without reading the proved data that table needs.
 */
import { describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

const built = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/arcade/games/fruit-bat-flight/flight/difficulty', async (load) => {
  const real = await load<typeof import('../src/arcade/games/fruit-bat-flight/flight/difficulty')>();
  return { ...real, flightWorldTable: () => { built.n++; return real.flightWorldTable(); } };
});

describe('the new flight table, built only when a world needs it', () => {
  it.each([[[]], [['endless']], [['w1']], [['w1', 'endless']]] as [(WorldId | 'endless')[]][])('%j', async (modes) => {
    const { withFlightWorlds, boundaryTables } = await import('../src/arcade/boundaries');
    const { flightWorldBeats, restBeats } = await import('../src/arcade/restBeats');
    const tables = boundaryTables();
    built.n = 0;
    const out = withFlightWorlds(new Set(modes), flightWorldBeats, tables, restBeats);
    const anyWorld = modes.some((m) => m !== 'endless');
    expect(built.n).toBe(anyWorld ? 1 : 0);
    if (!anyWorld) expect(out).toEqual({ tables: [...tables], notes: [...restBeats] });
    else expect(out.tables.filter((t) => t.game === 'fruit-bat-flight')).toHaveLength(2);
  });
});
