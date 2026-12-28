/**
 * The 3D Shell Song layout and touch math stay pure and stay off (SS1.06): `play/layout.ts` names
 * nothing, `play/gesture.ts` names only the layout's types and the engine's input type, so neither
 * loads anything at run time or reaches a screen, store, renderer or the 2D game, and no app file
 * imports either of them yet, but SS1.12's board, which is itself imported by no app file yet.
 *
 * SS1.12 (issue #611): the board (`Board3D.tsx` and its runner, surfaces, buttons and band) reaches the 2D game only
 * through `levels3d.ts`'s one `songWords` import, edits and names nothing of another game, and no app file imports it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { appFiles, closure, edgesOf } from './helpers/import-graph';
import { SONG3D_BOARD_FILES } from './helpers/song-3d-board-files';

const DIR = 'src/arcade/games/shell-song/play';
const MINE = [`${DIR}/layout.ts`, `${DIR}/gesture.ts`];
const LESSON = [`${DIR}/ShowMe.tsx`, `${DIR}/lesson.ts`];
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
    const users = appFiles('.').filter(f => !MINE.includes(f) && !unwired(f) && !SONG3D_BOARD_FILES.includes(f) && (f.startsWith(`${DIR}/`) || /play\/(layout|gesture)/.test(readFileSync(f, 'utf8'))) && edgesOf('.', f).some(e => e.to !== undefined && MINE.includes(e.to)));
    expect(users).toEqual([]);
  });
});

describe('the 3D board stays lazily wired at the Phase 1 checkpoint', () => {
  const WIRING = [`${DIR}/PauseExtra.tsx`, `${DIR}/dare.ts`, `${DIR}/dots.ts`, `${DIR}/PauseMeter.tsx`, `${DIR}/Round3D.tsx`, `${DIR}/RoundBoard.tsx`, `${DIR}/meter.ts`, `${DIR}/whole.ts`, `${DIR}/words.ts`];

  it('has exactly its own files in play/, including the registry wrapper', () => {
    const files = readdirSync(DIR).map(n => `${DIR}/${n}`).sort();
    expect(files).toEqual([...MINE, ...SONG3D_BOARD_FILES, ...WIRING, ...LESSON, `${DIR}/choose.ts`, `${DIR}/entry.tsx`, `${DIR}/tones.ts`].sort());
  });

  it('has only the lazy round and lesson as users of the board modules', () => {
    const names = /Board3D|Buttons|Surface|WordPictureCards|a11y|band|keys|run|touch|wordPictures/;
    const users = appFiles('.').filter(f => !SONG3D_BOARD_FILES.includes(f) && names.test(readFileSync(f, 'utf8')) && edgesOf('.', f).some(e => e.to !== undefined && SONG3D_BOARD_FILES.includes(e.to)));
    expect(users.sort()).toEqual([`${DIR}/RoundBoard.tsx`, ...LESSON]);
    const boardEdges = (file: string) => edgesOf('.', `${DIR}/${file}`).flatMap(e => e.to && SONG3D_BOARD_FILES.includes(e.to) ? [e.to] : []).sort();
    expect(boardEdges('RoundBoard.tsx')).toEqual([`${DIR}/Board3D.tsx`]);
    expect(boardEdges('ShowMe.tsx')).toEqual([`${DIR}/WordPictureCards.tsx`, `${DIR}/run.ts`, `${DIR}/wordPictures.ts`]);
    expect(boardEdges('lesson.ts')).toEqual([`${DIR}/a11y.ts`, `${DIR}/run.ts`]);
    // Round3D.tsx has no static dependency on the board, the Pause part or the lesson.
    const tree = ts.createSourceFile(`${DIR}/Round3D.tsx`, readFileSync(`${DIR}/Round3D.tsx`, 'utf8'), ts.ScriptTarget.Latest, true);
    const eager: string[] = [], lazy: string[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) && ts.isStringLiteralLike(n.moduleSpecifier)) {
        const c = n.importClause, nb = c?.namedBindings;
        const typeOnly = !!c && (c.isTypeOnly || (!c.name && !!nb && ts.isNamedImports(nb) && nb.elements.length > 0 && nb.elements.every(e => e.isTypeOnly)));
        if (!typeOnly) eager.push(n.moduleSpecifier.text);
      } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteralLike(n.moduleSpecifier)) {
        const nb = n.exportClause;
        const typeOnly = n.isTypeOnly || (!!nb && ts.isNamedExports(nb) && nb.elements.length > 0 && nb.elements.every(e => e.isTypeOnly));
        if (!typeOnly) eager.push(n.moduleSpecifier.text);
      } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteralLike(n.moduleReference.expression)) {
        if (!n.isTypeOnly) eager.push(n.moduleReference.expression.text);
      } else if (ts.isCallExpression(n) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
        if (n.expression.kind === ts.SyntaxKind.ImportKeyword) lazy.push(n.arguments[0].text);
        else if (ts.isIdentifier(n.expression) && n.expression.text === 'require') eager.push(n.arguments[0].text);
      }
      ts.forEachChild(n, visit);
    };
    visit(tree);
    expect(eager.sort()).toEqual(['react']);
    expect(lazy.sort()).toEqual(['./PauseExtra', './RoundBoard', './ShowMe']);
    // The entry still does not name the board with World 1 and Free Play enabled.
    expect(readFileSync(`${DIR}/choose.ts`, 'utf8')).toContain("new Set(['w1', 'endless'])");
    expect(edgesOf('.', `${DIR}/entry.tsx`).map(e => e.to).filter(t => t && SONG3D_BOARD_FILES.includes(t))).toEqual([]);
  });

  it('reaches the 2D game only for songWords, and names nothing of another game', () => {
    const twoD = (f: string) => /^src\/arcade\/games\/shell-song\/(engine|View|illustrated)\.tsx?$|^src\/arcade\/games\/shell-song\/mina\//.test(f);
    const loaded = closure('.', `${DIR}/Board3D.tsx`);
    const into2D = loaded.flatMap(f => edgesOf('.', f).filter(e => e.to !== undefined && twoD(e.to) && !e.typeOnly).map(e => [e.from, e.to, e.bindings.map(b => b.imported)]));
    const oldEngine = 'src/arcade/games/shell-song/engine.ts';
    expect(into2D.sort()).toEqual([
      [`${DIR}/wordPictures.ts`, oldEngine, ['songWords']],
      ['src/arcade/games/shell-song/song/levels3d.ts', oldEngine, ['songWords']],
    ]);
    for (const file of SONG3D_BOARD_FILES) for (const e of edgesOf('.', file)) {
      if (e.to === undefined) continue;
      if (file !== `${DIR}/wordPictures.ts` || e.to !== oldEngine) expect(twoD(e.to), `${file} -> ${e.to}`).toBe(false);
      expect(/^src\/arcade\/games\/(?!shell-song\/)/.test(e.to), `${file} -> ${e.to}`).toBe(false);
      expect(e.to.startsWith('src/arcade/kit3d/'), `${file} -> ${e.to}`).toBe(false);
    }
  });

  it('loads the picture choices through the approved picture pool', () => {
    const provenance = edgesOf('.', `${DIR}/wordPictures.ts`).find(e => e.to === 'src/learn/reading/provenance.ts');
    expect(provenance?.bindings.map(b => b.imported)).toEqual(['pictureWords']);
  });
});
