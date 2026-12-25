/**
 * RB1.01 (issue #575): Reef Builder's off switch. With `REEF_3D` empty, every world, Make Ten Reef and Free Play play
 * today's 2D reef, and its rounds save and resume exactly as today through `save-round` and `finish`. Later tickets
 * extend this file as worlds switch on; the retirement ticket deletes it.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REEF_3D } from '../src/arcade/games/reef-builder/play/choose';
import { createReef, legalReefMoves, reefLevel, reefLevels, reefResult, reefTransition, validReef, type ReefState } from '../src/arcade/games/reef-builder/engine';
import * as frozen from '../src/arcade/games/reef-builder/legacy/v2';
import { arcadeTransition, emptyArcade, validReefSession, type ReefSession } from '../src/arcade/progress';

const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
/** A whole 2D round on one level: the engine's own legal moves, picked by a fixed rule, to its end or 60 drops. */
function round(level: ReefState['level'], seed: number) {
  const states: ReefState[] = [createReef(level, seed)];
  while (states.at(-1)!.status === 'playing' && states.length < 61) {
    const s = states.at(-1)!, moves = legalReefMoves(s);
    states.push(reefTransition(s, { type: 'place', ...moves[(s.moves * 5) % moves.length] }));
  }
  return states;
}
/** Every 2D round below, state by state, at 87da8bdd. */
const PLAYED = 'a6336a85d38be6e28d3fcb47d595b12ee51d4597e88254883556b9fdbdceda07';

describe('the Reef Builder off switch, empty', () => {
  it('switches nothing on, and nothing in the app reads it yet', () => {
    expect(REEF_3D).toBeInstanceOf(Set);
    expect(REEF_3D.size).toBe(0);
    for (const id of [...new Set(reefLevels.map(l => l.world)), 'endless' as const]) expect(REEF_3D.has(id), id).toBe(false);
    const readers = walk('src').filter(f => /\.(tsx?|mjs)$/.test(f) && /reef-builder\/play\/choose|\.\/play\/choose/.test(readFileSync(f, 'utf8')) && f.includes('reef-builder') === false);
    expect(readers).toEqual([]);
  });
  it('the arcade still plays the 2D reef for every level and Free Play', () => {
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    const entry = plays.slice(plays.indexOf('"reef-builder": {'), plays.indexOf('"reef-builder": {') + 1200);
    expect(entry).toContain('<ReefBoard');
    expect(entry).toContain('initial={p.savedReef ?? createReef(');
    expect(entry).toContain('onSave={p.onSaveReef}');
    expect(plays).toContain('import { ReefBoard } from "./games/reef-builder/View";');
  });
  it('plays, saves and finishes 2D rounds exactly as today, in every world, Make Ten Reef and Free Play', () => {
    const digest = createHash('sha256');
    const levels = [...['w1-3', 'w2-5', 'w3-2', 'w4-6', 'w5-4', 'w6-7', 'learn-3'].map(id => reefLevel(id as Parameters<typeof reefLevel>[0])), 'endless' as const];
    for (const [n, level] of levels.entries()) {
      const states = round(level, 900 + n);
      let arcade = emptyArcade();
      for (const s of states) {
        digest.update(JSON.stringify(s));
        expect(validReef(s)).toBe(true);
        expect(frozen.validReef(s)).toBe(true);
        if (s.status !== 'playing') continue;
        // Today's board saves every playing state as the round's session; the family save accepts each.
        const session: ReefSession = { version: 1, game: 'reef-builder', round: `reef-off-${n}`, state: s };
        expect(validReefSession(session)).toBe(true);
        arcade = arcadeTransition(arcade, 'family', { type: 'save-round', session });
        expect(arcade.people.family.session).toBe(session);
      }
      const end = states.at(-1)!, result = level === 'endless' ? reefResult(reefTransition(end, { type: 'finish' })) : reefResult(end);
      if (result) {
        arcade = arcadeTransition(arcade, 'family', { type: 'finish', game: 'reef-builder', level: level === 'endless' ? 'endless' : level.id, stars: result.stars as 0 | 1 | 2 | 3, score: result.score, round: `reef-off-${n}`, name: 'Family' });
        expect(arcade.people.family.session).toBeUndefined();
        expect(arcade.people.family.rounds).toContain(`reef-off-${n}`);
      }
    }
    expect(digest.digest('hex')).toBe(PLAYED);
  });
});
