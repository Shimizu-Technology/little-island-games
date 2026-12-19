/**
 * #371's recheck (N-5): `withFlightWorlds` builds the new flight's difficulty table only when a world it
 * guards is switched on. With the switch empty, or only Endless on (which has no rows), it returns
 * today's table and reasons without reading the proved data that table needs. With Number Canopy on and
 * no flying world (review N-4), it still takes Number Canopy's rows out of today's table, and builds nothing.
 */
import { describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

const built = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/arcade/games/fruit-bat-flight/flight/difficulty', async (load) => {
  const real = await load<typeof import('../src/arcade/games/fruit-bat-flight/flight/difficulty')>();
  return { ...real, flightWorldTable: () => { built.n++; return real.flightWorldTable(); } };
});

describe('the new flight table, built only when a world needs it', () => {
  it.each([[[]], [['endless']], [['learn']], [['learn', 'endless']], [['w1']], [['w1', 'endless']], [['w1', 'learn']]] as [(WorldId | 'endless')[]][])('%j', async (modes) => {
    const { withFlightWorlds, boundaryTables } = await import('../src/arcade/boundaries');
    const { flightWorldBeats, restBeats } = await import('../src/arcade/restBeats');
    const tables = boundaryTables();
    built.n = 0;
    const out = withFlightWorlds(new Set(modes), flightWorldBeats, tables, restBeats);
    const flying = modes.some((m) => m !== 'endless' && m !== 'learn'), learn = modes.includes('learn');
    expect(built.n).toBe(flying ? 1 : 0);
    if (flying) expect(out.tables.filter((t) => t.game === 'fruit-bat-flight')).toHaveLength(2);
    else if (!learn) expect(out).toEqual({ tables: [...tables], notes: [...restBeats] });
    else {
      // Today's table, less Number Canopy's rows, which it had.
      const learnRow = (r: { level: string }) => r.level.startsWith('learn-');
      expect(tables.find((t) => t.game === 'fruit-bat-flight')!.rows.some(learnRow)).toBe(true);
      expect(out.tables).toEqual(tables.map((t) => (t.game === 'fruit-bat-flight' ? { ...t, rows: t.rows.filter((r) => !learnRow(r)), helper: t.helper.filter((h) => !learnRow(h)) } : t)));
    }
  });
});
