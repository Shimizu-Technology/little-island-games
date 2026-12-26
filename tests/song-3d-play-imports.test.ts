/**
 * The 3D Shell Song layout and touch math stay pure and stay off (SS1.06): `play/layout.ts` names
 * nothing, `play/gesture.ts` names only the layout's types and the engine's input type, so neither
 * loads anything at run time or reaches a screen, store, renderer or the 2D game, and no app file
 * imports either of them yet.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appFiles, closure, edgesOf } from './helpers/import-graph';

const DIR = 'src/arcade/games/shell-song/play';
const MINE = [`${DIR}/layout.ts`, `${DIR}/gesture.ts`];
/** Each module and every module it names, type-only names included. */
const NAMED: Record<string, string[]> = { [`${DIR}/layout.ts`]: [], [`${DIR}/gesture.ts`]: [`${DIR}/layout.ts`, 'src/arcade/games/shell-song/song/engine.ts'] };

describe('the 3D Shell Song layout and touch math', () => {
  it.each(MINE)('%s names only what it may, and loads nothing at run time', file => {
    expect([...new Set(edgesOf('.', file).map(e => e.to ?? e.spec))].sort()).toEqual(NAMED[file]);
    for (const e of edgesOf('.', file)) {
      expect(e.to, `${file} -> ${e.spec}`).toBeDefined();
      expect(e.typeOnly, `${file} -> ${e.spec}`).toBe(true);
    }
    expect(closure('.', file).filter(f => f !== file)).toEqual([]);
  });

  it('no app file imports either yet (siblings in play/ are parsed whatever their import path looks like)', () => {
    // SS1.10's unwired stage reads the layout; it is itself imported by no app file yet (tests/song-3d-scene.test.ts).
    const unwired = (f: string) => f.startsWith('src/arcade/games/shell-song/scene/');
    const users = appFiles('.').filter(f => !MINE.includes(f) && !unwired(f) && (f.startsWith(`${DIR}/`) || /play\/(layout|gesture)/.test(readFileSync(f, 'utf8'))) && edgesOf('.', f).some(e => e.to !== undefined && MINE.includes(e.to)));
    expect(users).toEqual([]);
  });
});
