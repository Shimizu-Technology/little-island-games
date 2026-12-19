/**
 * p1.04: the difficulty table (src/arcade/boundaries.ts and docs/ARCADE_BOUNDARIES.md) reads each
 * Rail Parade level from the version it plays, following play/choose.ts. A switched-off level keeps
 * today's numbers, a switched-on world shows the new parade's, the chain never eases in any mix the
 * program ships, Helper is never harder, and the counting-to-spelling rest beat stays named.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldId } from '../src/arcade/types';

/** Puts back the worlds the set held before a test changed it. */
let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; vi.resetModules(); });

/** The difficulty table as it builds when exactly these Rail Parade worlds play the new parade. */
async function tableWith(...on: (WorldId | 'endless')[]) {
  vi.resetModules();
  const choose = await import('../src/arcade/games/rail-parade/play/choose');
  const served = choose.RAIL_3D as Set<WorldId | 'endless'>, prior = [...served];
  restore = () => { served.clear(); for (const w of prior) served.add(w); };
  served.clear();
  for (const w of on) served.add(w);
  const boundaries = await import('../src/arcade/boundaries');
  const { restBeats } = await import('../src/arcade/restBeats');
  const tables = boundaries.buildBoundaryTables();
  return {
    boundaries,
    restBeats,
    tables,
    rail: tables.find((t) => t.game === 'rail-parade')!,
    old: await import('../src/arcade/games/rail-parade/engine'),
    parade: await import('../src/arcade/games/rail-parade/parade/levels'),
  };
}
type Loaded = Awaited<ReturnType<typeof tableWith>>;
const round = (n: number) => Number(n.toFixed(4));

/** Today's numbers for a level, read from the old board's own runtime curve. */
function today(m: Loaded, id: string) {
  const l = m.old.railLevel(id as 'w1-1'), s = m.old.createRail(l, 42, false);
  return { tick: round(m.old.railTick(s)), tickPeak: round(m.old.railTick({ ...s, collected: l.target })), food: l.target, hedges: l.hedges.length, snake: l.snakeSpan };
}
/** The new parade's numbers for a level: its steady step, chicks, hedge squares and snake. */
function fresh(m: Loaded, id: string) {
  const l = m.parade.paradeLevel(id as 'w1-1')!;
  return { tick: l.stepMs / 1000, tickPeak: l.stepMs / 1000, food: l.target, hedges: l.hedges.length, snake: l.snake?.span ?? 0 };
}
// p1.10: Clever Chicks switches on with Worlds 2 to 6 (p1.12), so the last mix carries `learn` too.
const SHIPS: (WorldId | 'endless')[][] = [[], ['w1', 'endless'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']];

describe('the difficulty table follows the version each level plays', () => {
  it('with the switch empty, every level keeps today\'s numbers', async () => {
    const m = await tableWith();
    for (const r of m.rail.rows) expect(r.values, r.level).toEqual(today(m, r.level));
    expect(m.boundaries.boundaryMarkdown(m.restBeats, m.tables)).toContain('Worlds switched on in this table: none.');
  });

  it('with World 1 on, only World 1 reads the new parade', async () => {
    const m = await tableWith('w1', 'endless');
    for (const r of m.rail.rows) expect(r.values, r.level).toEqual(r.level.startsWith('w1-') ? fresh(m, r.level) : today(m, r.level));
    expect(m.rail.rows.find((r) => r.level === 'w1-4')!.values.snake).toBe(0);
    expect(m.boundaries.boundaryMarkdown(m.restBeats, m.tables)).toContain('Worlds switched on in this table: w1.');
  });

  it('with every world on, all 48 levels read the new parade and Clever Chicks keeps today\'s', async () => {
    const m = await tableWith('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless');
    for (const r of m.rail.rows) expect(r.values, r.level).toEqual(r.level.startsWith('learn-') ? today(m, r.level) : fresh(m, r.level));
    for (const h of m.rail.helper) {
      const l = m.parade.paradeLevel(h.level)!;
      expect([h.off, h.on], h.level).toEqual([l.stepMs / 1000, round(Math.round(l.stepMs * 1.25) / 1000)]);
    }
  });

  it('with Clever Chicks on as well, its levels read the new garden: a steady glide, its tiles, no hedges or snake', async () => {
    const m = await tableWith('w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless');
    for (const r of m.rail.rows) expect(r.values, r.level).toEqual(fresh(m, r.level));
    for (const r of m.rail.rows.filter((x) => x.level.startsWith('learn-'))) expect(r.values).toMatchObject({ tick: 0.12, tickPeak: 0.12, hedges: 0, snake: 0 });
  });

  it.each(SHIPS.map((on) => [on.join(' ') || 'none', on] as const))('never eases, keeps Helper no harder and keeps the counting-to-spelling rest beat, switched on: %s', async (_, on) => {
    const m = await tableWith(...on);
    expect(m.boundaries.boundaryIssues(m.restBeats, m.tables)).toEqual([]);
    const rail = m.boundaries.easings(m.tables).filter((e) => e.game === 'rail-parade');
    expect(rail.map((e) => `${e.level} ${e.metric}`)).toEqual(['learn-5 food']);
    expect(m.restBeats.some((n) => n.game === 'rail-parade' && n.level === 'learn-5' && 'restBeat' in n)).toBe(true);
  });
});
