/**
 * RB1.01 (issue #575): Reef Builder's off switch. With `REEF_3D` empty, every world, Make Ten Reef and Free Play play
 * today's 2D reef, and its rounds save and resume exactly as today through `save-round` and `finish`. Later tickets
 * extend this file as worlds switch on; the retirement ticket deletes it.
 *
 * RB1.03 (issue #577) adds the entry wrapper, `withReef3D`: with the switch empty it changes no field of today's entry
 * and adds only `savedRound`, whose `plays3D` is false everywhere; with a world on, each swapped field decides by level.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REEF_3D } from '../src/arcade/games/reef-builder/play/choose';
import { withReef3D } from '../src/arcade/games/reef-builder/play/entry';
import type { ArcadeBoardProps, ArcadePlay } from '../src/arcade/plays';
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
  it('switches nothing on, and only Reef Builder\'s own entry wrapper reads it', () => {
    expect(REEF_3D).toBeInstanceOf(Set);
    expect(REEF_3D.size).toBe(0);
    for (const id of [...new Set(reefLevels.map(l => l.world)), 'endless' as const]) expect(REEF_3D.has(id), id).toBe(false);
    const reef = join('src', 'arcade', 'games', 'reef-builder');
    const readers = walk('src').filter(f => /\.(tsx?|mjs)$/.test(f) && (/reef-builder\/play\/choose/.test(readFileSync(f, 'utf8')) || (f.startsWith(reef) && /\.\/(play\/)?choose['"]/.test(readFileSync(f, 'utf8')))));
    expect(readers).toEqual([join('src', 'arcade', 'games', 'reef-builder', 'play', 'entry.tsx')]);
    // The shared screen never reads the switch or any Reef module: it has only `savedRound`.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/games\/reef-builder|REEF_3D|withReef3D/);
  });
  it('the arcade still plays the 2D reef for every level and Free Play', () => {
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    const entry = plays.slice(plays.indexOf('"reef-builder": withReef3D({'), plays.indexOf('"reef-builder": withReef3D({') + 1300);
    expect(entry).toContain('<ReefBoard');
    // Only today's v2 state reaches the 2D board (`saved2D`), so its resume is the same as before.
    expect(entry).toContain('initial={saved2D(p.savedReef) ?? createReef(');
    expect(plays).toContain('const saved2D = (saved: ArcadeSavedReef | undefined): ReefState | undefined => saved?.version === 2 ? saved : undefined;');
    expect(entry).toContain('onSave={p.onSaveReef}');
    expect(entry).toMatch(/\}\),\n {2}"shell-song"/);
    expect(plays).toContain('import { ReefBoard } from "./games/reef-builder/View";');
  });
  it('withReef3D with the switch empty keeps every field of the entry it is given and adds only savedRound, false everywhere', () => {
    const Board = () => null as never;
    const entry = { levels: reefLevels, level: reefLevel, speech: () => 'arcade-reef-intro', clearedTitle: 'A happier little reef', learningSkill: () => null, Board, helperDetail: 'x', goal: () => 'y' } as unknown as Omit<ArcadePlay, 'savedRound'>;
    const wrapped = withReef3D(entry);
    expect(Object.keys(wrapped).sort()).toEqual([...Object.keys(entry), 'savedRound'].sort());
    for (const k of Object.keys(entry) as (keyof typeof entry)[]) expect(wrapped[k], k).toBe(entry[k]);
    for (const level of [...reefLevels, 'endless' as const]) expect(wrapped.savedRound!.plays3D(level), level === 'endless' ? level : level.id).toBe(false);
    // A switch with worlds on but no 3D board to play them plays nothing in 3D, and keeps the 2D board.
    const noBoard = withReef3D(entry, { on: new Set(['w1', 'endless']) });
    expect(noBoard.Board).toBe(Board);
    expect([...reefLevels, 'endless' as const].some(l => noBoard.savedRound!.plays3D(l))).toBe(false);
  });
  it('withReef3D with one world on and one off decides Board and plays3D by level (mixed switch)', () => {
    const calls: string[] = [];
    const Board2D = (p: ArcadeBoardProps) => { calls.push(`2d:${p.level === 'endless' ? p.level : p.level.id}`); return null as never; };
    const Board3D = (p: ArcadeBoardProps) => { calls.push(`3d:${p.level === 'endless' ? p.level : p.level.id}`); return null as never; };
    const entry = { levels: reefLevels, level: reefLevel, Board: Board2D } as unknown as Omit<ArcadePlay, 'savedRound'>;
    const mixed = withReef3D(entry, { on: new Set(['w1']), Board3D });
    for (const level of reefLevels) expect(mixed.savedRound!.plays3D(level), level.id).toBe(level.world === 'w1');
    expect(mixed.savedRound!.plays3D('endless')).toBe(false);
    for (const level of [reefLevel('w1-3'), reefLevel('w2-1'), 'endless' as const]) mixed.Board({ level } as ArcadeBoardProps);
    expect(calls).toEqual(['3d:w1-3', '2d:w2-1', '2d:endless']);
  });
  it('the wrapper runs nothing when it loads', () => {
    // Only imports, types and declarations at the top level of play/entry.tsx: nothing it could run as it loads.
    const src = readFileSync('src/arcade/games/reef-builder/play/entry.tsx', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const top = src.split('\n').filter(l => l.length && !/^\s/.test(l) && !l.startsWith('}'));
    for (const line of top) expect(line).toMatch(/^(import |export type |const worldOf = |export function withReef3D\()/);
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
