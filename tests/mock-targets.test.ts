import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * A test can replace a module with a stand-in (`vi.mock`). When the module is later deleted or moved, Vitest says
 * nothing: the stand-in just stops doing anything. This fails instead and names each stand-in whose target is gone.
 */
const ROOT = process.cwd();
const ENDINGS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '/index.ts', '/index.tsx', '/index.js'];
const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/**
 * The modules a file replaces with `vi.mock` or `vi.doMock`. Some tests name them in a list or a constant and pass a
 * variable, so a file that does that has every relative path written in it checked
 * (except a folder's, which ends in a slash).
 * A package in such a list isn't checked, nor is a path put together while the test runs.
 */
function mockTargets(file: string, text: string): { line: number; target: string }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: { line: number; target: string }[] = [], paths: typeof found = [];
  let byName = false;
  const lineOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'vi'
      && ['mock', 'doMock'].includes(node.expression.name.text)) {
      // vi.mock('x') or vi.mock(import('x')).
      let arg: ts.Node | undefined = node.arguments[0];
      if (arg && ts.isCallExpression(arg) && arg.expression.kind === ts.SyntaxKind.ImportKeyword) arg = arg.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) found.push({ line: lineOf(node), target: arg.text });
      else byName = true;
    }
    if (ts.isStringLiteralLike(node) && /^\.\.?\/.*[^/]$/.test(node.text)) paths.push({ line: lineOf(node), target: node.text });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return byName ? [...found.filter(m => !m.target.startsWith('.')), ...paths] : found;
}

/** A relative target must be a file in the repo; any other must be Node's own or found in an installed package. */
function resolves(file: string, target: string): boolean {
  if (target.startsWith('.')) return ENDINGS.some(end => isFile(resolve(dirname(file), target) + end));
  if (isBuiltin(target)) return true;
  try { createRequire(file).resolve(target); return true; } catch { return false; }
}

const files = readdirSync(join(ROOT, 'tests'), { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name)).map(name => join(ROOT, 'tests', name));

describe('stand-ins in tests', () => {
  it('each replace a module that exists', () => {
    const all = files.flatMap(file => {
      const text = readFileSync(file, 'utf8');
      return /\b(doMock|mock)\b/.test(text) ? mockTargets(file, text).map(m => ({ ...m, file })) : [];
    });
    expect(all.length).toBeGreaterThan(100);
    const where = (m: (typeof all)[number]) => `${relative(ROOT, m.file)}:${m.line} ${m.target}`;
    expect(all.filter(m => !resolves(m.file, m.target)).map(where), 'these modules are gone: delete the stand-in or point it at the new file').toEqual([]);
  });

  it('are found however they are written, and a missing module is caught', () => {
    const at = join(ROOT, 'tests', 'sample.test.tsx');
    const text = "// vi.mock('./in-a-comment')\nvi.mock('../src/arcade/plays', () => ({}));\nvi.doMock(`../src/arcade/gone`);\nvi.mock(import('../src/gone'), () => ({}));";
    expect(mockTargets(at, text)).toEqual([
      { line: 2, target: '../src/arcade/plays' }, { line: 3, target: '../src/arcade/gone' }, { line: 4, target: '../src/gone' },
    ]);
    expect(mockTargets(at, "const LIST = ['../src/one', 'three'];\nfor (const path of LIST) vi.doMock(path, () => ({}));\nvi.mock('react-native');")).toEqual([
      { line: 3, target: 'react-native' }, { line: 1, target: '../src/one' },
    ]);
    expect(resolves(at, '../src/arcade/plays')).toBe(true);
    expect(resolves(at, '../src/arcade/games')).toBe(false);
    expect(resolves(at, '../src/arcade/gone')).toBe(false);
    expect(resolves(at, 'react-native')).toBe(true);
    expect(resolves(at, 'no-such-package')).toBe(false);
    expect(resolves(at, 'three/examples/jsm/utils/BufferGeometryUtils.js')).toBe(true);
    expect(resolves(at, 'three/examples/jsm/utils/Gone.js')).toBe(false);
    expect(resolves(at, 'fs')).toBe(true);
    expect(resolves(at, 'node:not-a-module')).toBe(false);
  });
});
