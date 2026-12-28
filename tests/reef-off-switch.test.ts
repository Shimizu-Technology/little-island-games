/**
 * RB1.01 (issue #575): Reef Builder's off switch. With `REEF_3D` empty, every world, Make Ten Reef and Free Play play
 * today's 2D reef, and its rounds save and resume exactly as today through `save-round` and `finish`. Later tickets
 * extend this file as worlds switch on; the retirement ticket deletes it.
 *
 * RB1.03 (issue #577) adds the entry wrapper, `withReef3D`: with the switch empty it changes no field of today's entry
 * and adds only `savedRound`, whose `plays3D` is false everywhere; with a world on, each swapped field decides by level.
 *
 * RB1.15 (issue #589) adds `heroWithIslander` to the swapped fields: with the switch empty the wrapper gives none, so
 * the level card, map, Pause and result pictures stay as today; with a world on it is true for that world only. The
 * one change the switch empty accepts is the "Dress Pip" closet, which now pictures Pip alone in each outfit (R15).
 *
 * RB1.10 (issue #584) wires `src/arcade/boundaries.ts` to read Reef Builder's rows by `REEF_3D` stage: with the switch
 * empty, Reef Builder's difficulty table stays byte-identical to today's 2D rows.
 *
 * RB1.14 (issue #588) lets `src/arcade/gameSounds.ts` read the switch for one gate: Reef Builder's own island cues and
 * lagoon wash register only with a world on. With the switch empty the arcade has no Reef entry there, so the 2D reef
 * plays today's clips and today's shared loop (tests/reef-3d-sounds.test.tsx pins both, byte for byte).
 *
 * RB1.17 (issue #591) adds the 3D "Show me" lesson (`Teach`, `ownLesson`) and level-based `speech`: with the switch
 * empty the wrapper gives no `Teach`, `ownLesson` or `teachingDetail` and today's `speech` itself, so "Show me" draws the screen's own
 * `Teaching.tsx` lesson, unchanged, and every level hears today's 2D intros.
 * RB1.16 (issue #590) adds the 3D board's screen-reader words, web keys and accessible tray and reef (play/a11y.ts,
 * play/keys.ts, play/ReaderReef.tsx). Only the 3D board uses them, so with the switch empty the 2D reef reads, listens
 * and plays exactly as today.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { boundaryTables } from '../src/arcade/boundaries';
import { REEF_3D } from '../src/arcade/games/reef-builder/play/choose';
import { withReef3D } from '../src/arcade/games/reef-builder/play/entry';
import type { ArcadeBoardProps, ArcadePlay } from '../src/arcade/plays';
import { createReef, legalReefMoves, reefLevel, reefLevels, reefResult, reefTransition, validReef, type ReefState } from '../src/arcade/games/reef-builder/engine';
import * as frozen from '../src/arcade/games/reef-builder/legacy/v2';
import { arcadeTransition, emptyArcade, outfitIds, outfitStars, validReefSession, type ReefSession } from '../src/arcade/progress';
import { closetCopy, closetWords } from '../src/arcade/presentation';
import { arcadeGames } from '../src/arcade/registry';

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

describe('Make Ten copy and lesson follow the learn switch', () => {
  it('changes only the switched-on Make Ten cards', () => {
    const level = reefLevel('learn-1');
    const parts = { Board3D: () => null as never, Teach3D: () => null as never };
    const before = 'Show a fit points to a place that works. Same stars.';
    const entry = { levels: reefLevels, level: reefLevel, helperDetail: before } as unknown as Omit<ArcadePlay, 'savedRound'>;
    const shipped = withReef3D(entry, parts);
    expect(shipped.helperDetail).toBe(before);
    expect(shipped.ownLesson).toBeUndefined();
    expect(shipped.level('learn-1')).toBe(level);
    const otherWorld = withReef3D(entry, { ...parts, on: new Set(['w1']) });
    expect(otherWorld.helperDetail).toEqual(expect.any(Function));
    if (typeof otherWorld.helperDetail !== 'function') throw new Error('Expected a Helper detail function');
    expect(otherWorld.helperDetail(true, level)).toBe(before);
    expect(otherWorld.ownLesson?.(level)).toBe(false);
    const on = withReef3D(entry, { ...parts, on: new Set(['learn']) });
    if (typeof on.helperDetail !== 'function') throw new Error('Expected a Helper detail function');
    expect(on.helperDetail(true, level)).toBe('Show a fit finds a number that makes ten. Same stars.');
    expect(on.ownLesson?.(level)).toBe(true);
    expect(on.level('learn-1').goals[2]).toBe('Finish for 3 stars');
  });
});

describe('the Reef Builder off switch, empty', () => {
  it('switches nothing on, and only Reef Builder\'s entry wrapper, the boundary table and the sound gate read it', () => {
    expect(REEF_3D).toBeInstanceOf(Set);
    expect(REEF_3D.size).toBe(0);
    for (const id of [...new Set(reefLevels.map(l => l.world)), 'endless' as const]) expect(REEF_3D.has(id), id).toBe(false);
    const reef = join('src', 'arcade', 'games', 'reef-builder');
    const readers = walk('src').filter(f => /\.(tsx?|mjs)$/.test(f) && (/reef-builder\/play\/choose/.test(readFileSync(f, 'utf8')) || (f.startsWith(reef) && /\.\/(play\/)?choose['"]/.test(readFileSync(f, 'utf8'))))).sort();
    expect(readers).toEqual([
      join('src', 'arcade', 'boundaries.ts'),
      join('src', 'arcade', 'gameSounds.ts'),
      join('src', 'arcade', 'games', 'reef-builder', 'play', 'entry.tsx'),
    ]);
    // The sound gate: Reef's entry is spread in only while a world is on, and nothing else there reads the switch.
    const sounds = readFileSync('src/arcade/gameSounds.ts', 'utf8');
    expect(sounds.match(/REEF_3D/g)).toHaveLength(2);
    expect(sounds).toContain('...(REEF_3D.size ? { "reef-builder": reefGameSounds } : {}),');
    // The shared screen never reads the switch or any Reef module: it has only `savedRound`.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/games\/reef-builder|REEF_3D|withReef3D/);
    // With REEF_3D empty, Reef Builder's difficulty table stays byte-identical to today's 2D rows.
    const reefTable = boundaryTables().find(t => t.game === 'reef-builder')!;
    expect(reefTable.rows).toEqual(reefLevels.map(l => ({ level: l.id, values: { lines: l.target, shapes: l.complexity, rocks: l.rocks.length } })));
    expect(reefTable.helper).toEqual([]);
  });
  it('the arcade still plays the 2D reef for every level and Free Play', () => {
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    const entry = plays.slice(plays.indexOf('"reef-builder": withReef3D({'), plays.indexOf('"reef-builder": withReef3D({') + 1300);
    expect(entry).toContain('<ReefBoard');
    // Only today's v2 state reaches the 2D board (`saved2D`), so its resume is the same as before.
    expect(entry).toContain('initial={saved2D(p.savedReef) ?? createReef(');
    expect(plays).toContain('const saved2D = (saved: ArcadeSavedReef | undefined): ReefState | undefined => saved?.version === 2 ? saved : undefined;');
    expect(entry).toContain('onSave={p.onSaveReef}');
    // Since RB1.13 the 3D parts follow the 2D entry (`reef3DParts`); with the switch empty they play nothing.
    expect(entry).toMatch(/\}, reef3DParts\),\n {2}"shell-song"/);
    expect(plays).toContain('import { ReefBoard } from "./games/reef-builder/View";');
  });
  it('withReef3D with the switch empty keeps every field of the entry it is given and adds only savedRound, false everywhere', () => {
    const Board = () => null as never;
    const entry = { levels: reefLevels, level: reefLevel, speech: () => 'arcade-reef-intro', clearedTitle: 'A happier little reef', learningSkill: () => null, Board, helperDetail: 'x', goal: () => 'y' } as unknown as Omit<ArcadePlay, 'savedRound'>;
    const wrapped = withReef3D(entry);
    expect(Object.keys(wrapped).sort()).toEqual([...Object.keys(entry), 'savedRound'].sort());
    for (const k of Object.keys(entry) as (keyof typeof entry)[]) expect(wrapped[k], k).toBe(entry[k]);
    for (const level of [...reefLevels, 'endless' as const]) expect(wrapped.savedRound!.plays3D(level), level === 'endless' ? level : level.id).toBe(false);
    // No `heroWithIslander`, so every picture stays as today.
    expect(wrapped.heroWithIslander).toBeUndefined();
    // A switch with worlds on but no 3D board to play them plays nothing in 3D, and keeps the 2D board and pictures.
    const noBoard = withReef3D(entry, { on: new Set(['w1', 'endless']) });
    expect(noBoard.Board).toBe(Board);
    expect([...reefLevels, 'endless' as const].some(l => noBoard.savedRound!.plays3D(l))).toBe(false);
    expect(noBoard.heroWithIslander).toBeUndefined();
    // A 3D board with the switch empty changes nothing either.
    const emptyOn = withReef3D(entry, { on: new Set(), Board3D: () => null as never });
    expect(emptyOn.Board).toBe(Board);
    expect(emptyOn.heroWithIslander).toBeUndefined();
    // plays.tsx's own Reef entry gives no `heroWithIslander` of its own: only the wrapper adds one.
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    const at = plays.indexOf('"reef-builder": withReef3D({');
    expect(plays.slice(at, plays.indexOf('"shell-song"', at))).not.toContain('heroWithIslander');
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
    // The pictures follow the same switch: the Islander with Pip only where the level plays 3D.
    for (const world of [...new Set(reefLevels.map(l => l.world)), 'endless' as const]) expect(mixed.heroWithIslander!(world), world).toBe(world === 'w1');
    const withFree = withReef3D(entry, { on: new Set(['w2', 'endless']), Board3D });
    for (const level of [...reefLevels, 'endless' as const]) {
      const world = level === 'endless' ? level : level.world;
      expect(withFree.heroWithIslander!(world), world).toBe(withFree.savedRound!.plays3D(level));
    }
  });
  it('changes the "Dress Pip" closet only: Pip alone in each outfit, with today\'s words and outfit ids', () => {
    const reef = arcadeGames.find(g => g.id === 'reef-builder')!;
    expect(reef.hero).toBe('Pip the reef fish');
    expect(closetWords['reef-builder']).toBeDefined();
    expect(closetCopy(reef)).toMatchObject({ title: 'Dress Pip', verb: 'wear', intro: 'Outfits open with your stars.', choose: 'Wear it', chosen: 'Wearing', chooseLabel: 'choose outfit', chosenLabel: 'wearing', picture: 'alone' });
    // The saved outfit ids and their star counts are today's.
    expect(outfitIds).toEqual(['island', 'sunhat', 'explorer', 'starlight']);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    // "alone" draws Pip's own picture, never Kiko: Reef Builder is in `companionArt`.
    expect(readFileSync('src/arcade/Art.tsx', 'utf8')).toMatch(/const companionArt[^\n]*"reef-builder": ReefCompanionArt/);
  });
  it('keeps today\'s Show me lesson and intros: no Teach or ownLesson, today\'s speech, and Teaching.tsx as it was', () => {
    const entry = { levels: reefLevels, level: reefLevel, speech: (learning: boolean) => (learning ? 'arcade-reef-ten' : 'arcade-reef-intro'), clearedTitle: '', Board: () => null as never } as unknown as Omit<ArcadePlay, 'savedRound'>;
    const Teach3D = () => null as never;
    for (const wrapped of [withReef3D(entry, { Teach3D, Board3D: () => null as never }), withReef3D(entry, { on: new Set(['w1']), Teach3D })]) {
      expect(wrapped).not.toHaveProperty('Teach');
      expect(wrapped).not.toHaveProperty('ownLesson');
      expect(wrapped).not.toHaveProperty('teachingDetail');
      expect(wrapped.speech).toBe(entry.speech);
    }
    // The screen's own lesson, its Reef branch included, is the file program/4.0 had before RB1.17.
    expect(createHash('sha256').update(readFileSync('src/arcade/Teaching.tsx')).digest('hex')).toBe('2020d47883c33cc03e51da3983bee6819e5075db8a049a02651ede1a9e1b0292');
  });
  it('keeps RB1.16\'s reader words, web keys and accessible reef to the 3D board: the 2D reef takes none of them', () => {
    const access = /reef-builder\/play\/(a11y|keys|ReaderReef)['"]|\.\/(a11y|keys|ReaderReef)['"]/;
    const reef = join('src', 'arcade', 'games', 'reef-builder');
    const users = walk('src').filter(f => /\.(tsx?|mjs)$/.test(f) && (f.startsWith(reef) || /reef-builder/.test(readFileSync(f, 'utf8'))) && access.test(readFileSync(f, 'utf8'))).sort();
    // The 3D board, and its web surface for the keyboard focus ring's two tones (review 1 on #673).
    expect(users).toEqual([join(reef, 'play', 'Board3D.tsx'), join(reef, 'play', 'Surface.web.tsx')]);
    // The 2D board's own files import nothing from the 3D play folder, so none of its labels or keys change.
    for (const f of ['View.tsx', 'engine.ts', 'geometry.ts', 'illustrated.ts']) expect(readFileSync(join(reef, f), 'utf8'), f).not.toMatch(/\.\/play\//);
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
