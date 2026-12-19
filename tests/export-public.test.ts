import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GUARDED_IN_EXPORT, UNCHECKED_IN_EXPORT, derivedSpeechKeys, heldLibrary, isPrivateWordFile, publicPaths } from '../scripts/export-public.mjs';
import { exportedTree } from './helpers/exported-tree';

// Opt in on heavily loaded shared hosts; keep normal CI's hang guard unchanged.
// This fixture copies and validates complete trees, not interactive latency.
// Each export run is its own test (about 6-11 s on an idle Mac), so no single test nears CI's
// 120 s budget; they share one snapshot, made once below.
const slow = process.env.LITTLE_ISLAND_SLOW_QA === '1' || process.env.LITTLE_ISLAND_SLOW_HOST === '1' ? 900_000 : undefined;
const run = (script: string, target: string) => execFileSync(process.execPath, [script, target], { encoding: 'utf8', stdio: 'pipe' });
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
let scratch = '', snapshot = '', script = '';

describe('public source export boundary', () => {
  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), 'island-export-test-'));
    snapshot = join(scratch, 'snapshot');
    script = join(snapshot, 'scripts/export-public.mjs');
    run(resolve('scripts/export-public.mjs'), snapshot);
    // One full export (about 11 s idle); hooks otherwise get Vitest's 10 s default.
  }, slow ?? 120_000);
  // Deleting a whole exported tree takes seconds too, so cleanup gets the same budget as the export.
  afterAll(() => { if (scratch) rmSync(scratch, { recursive: true, force: true }); }, slow ?? 120_000);

  it('exports eligible source and holds back Library records awaiting re-approval', () => {
    // Library records awaiting family re-approval stay out; the rest of the Library still validates.
    const held = json('content/library/export-held.json') as { items: string[]; files: { path: string }[] };
    const exported = json(join(snapshot, 'content/library/items.json')) as { id: string }[];
    expect(exported.length).toBeGreaterThan(0);
    expect(exported.map(item => item.id).filter(id => held.items.includes(id))).toEqual([]);
    for (const file of held.files) expect(existsSync(join(snapshot, file.path)), file.path).toBe(false);
    expect(readFileSync(join(snapshot, 'content/library/export-held.json'), 'utf8')).toBe(readFileSync('content/library/export-held.json', 'utf8'));
    for (const tool of ['scripts/library/validate.mjs', 'scripts/library/destinations.mjs']) execFileSync(process.execPath, [tool], { cwd: snapshot, stdio: 'pipe' });
    for (const name of ['src/app/index.tsx', 'modules/island-nearby/ios/IslandNearbyModule.swift', 'tests/fixtures/neural-audio.json', 'patches/expo-audio+57.0.5.patch', 'README.md', 'LICENSE']) expect(existsSync(join(snapshot, name)), name).toBe(true);
    for (const name of ['docs', '.git', 'node_modules', 'ios', 'android', 'dist', 'artifacts']) expect(existsSync(join(snapshot, name)), name).toBe(false);
    const app = json(join(snapshot, 'app.json'));
    expect(app.expo.ios.appleTeamId).toBeUndefined();
    // Also holds when the test runs inside an exported tree.
    expect(app.expo.ios.bundleIdentifier).toBe('com.example.littleisland');
    if (app.expo.android) expect(app.expo.android.package).toBe('com.example.littleisland');
    expect(app.expo.version).toBe('1.0.0');
    expect(app.expo.extra?.eas).toBeUndefined();
    expect(json(join(snapshot, 'eas.json')).submit).toBeUndefined();
  });

  it('leaves out the speech only held records use, derived keys included, and keeps everything else', () => {
    // Failures name speech keys and ids only.
    const { ids, speechKeys } = heldLibrary() as { ids: Set<string>; speechKeys: Set<string> };
    const source = json('scripts/learn/library.json') as Record<string, string>;
    const manifest = json(join(snapshot, 'scripts/learn/library.json')) as Record<string, string>;
    const receipt = json(join(snapshot, 'scripts/library/audio-receipt.json')) as { clips: Record<string, unknown> };
    const hasClip = (key: string) => existsSync(join(snapshot, `assets/audio/${key}.m4a`));
    // Exactly the held-only speech leaves: the registration, its receipt and the recordings agree.
    expect(Object.keys(manifest).sort()).toEqual(Object.keys(source).filter(key => !speechKeys.has(key)).sort());
    expect(Object.keys(receipt.clips).sort()).toEqual(Object.keys(manifest).sort());
    expect([...speechKeys].filter(hasClip)).toEqual([]);
    for (const name of ['book', 'content-pass', 'exhibit', 'legacy', 'new']) {
      const slice = json(join(snapshot, `content/library/${name}-speech.json`)) as Record<string, string>;
      expect(Object.keys(slice).filter(key => speechKeys.has(key)), name).toEqual([]);
    }
    const actions = json(join(snapshot, 'content/library/spoken-actions.json')) as Record<string, Record<string, string>>;
    expect(Object.keys(actions).filter(id => ids.has(id))).toEqual([]);

    // A held topic's id-derived speech leaves unless its legacy page still asks for it; a kept topic keeps its own.
    const fallback = new Set(Object.values(json('content/library/legacy-provenance.json') as Record<string, { libraryId: string }>).map(e => e.libraryId));
    const heldDerived = [...ids].filter(id => !fallback.has(id)).flatMap(derivedSpeechKeys).filter(key => key in source);
    expect(heldDerived.filter(key => key in manifest || hasClip(key))).toEqual([]);
    const fallbackDerived = [...ids].filter(id => fallback.has(id)).flatMap(derivedSpeechKeys).filter(key => key in source);
    expect(fallbackDerived.filter(key => !(key in manifest) || !hasClip(key))).toEqual([]);
    const kept = (json(join(snapshot, 'content/library/items.json')) as { id: string; type: string }[]).filter(item => item.type === 'topic');
    expect(kept.length).toBeGreaterThan(0);
    for (const item of kept) {
      const own = [...derivedSpeechKeys(item.id), ...Object.values(actions[item.id] ?? {})].filter(key => key in source);
      expect(own.length, item.id).toBeGreaterThan(0);
      expect(own.filter(key => !(key in manifest) || !hasClip(key)), item.id).toEqual([]);
    }
    // In the family source this removes real recordings; inside an exported tree nothing is held to remove.
    const present = new Set((json('content/library/items.json') as { id: string }[]).map(item => item.id));
    if ([...ids].some(id => present.has(id))) expect(heldDerived.length).toBeGreaterThan(0);
  });

  it('ships every local config plugin app.json names', () => {
    const plugins = (json(join(snapshot, 'app.json')).expo.plugins as (string | [string, unknown])[]).map(plugin => Array.isArray(plugin) ? plugin[0] : plugin);
    const local = plugins.filter(plugin => plugin.startsWith('.'));
    expect(local).toContain('./plugins/withIslandSplash.cjs');
    expect(local.filter(plugin => !existsSync(join(snapshot, plugin)))).toEqual([]);
  });

  /** The private modules an exported file imports, as it writes them. */
  const privateImports = (path: string) =>
    [...readFileSync(join(snapshot, path), 'utf8').matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.[^"'\n]+)["']/g)].map(([, target]) => target).filter(target => {
      // An import may leave out its extension, and exact-path rules only match the full file name.
      const resolved = posix.join(posix.dirname(path), target);
      return ['', '.ts', '.tsx', '.mts', '.cts', '.mjs', '.cjs', '.js'].some(ext => isPrivateWordFile(resolved + ext));
    });

  it('type-checks every exported TypeScript file except those whose private import is guarded', () => {
    // tsc cannot resolve a private module in the export, so a new import of one must be guarded and listed, or left out.
    const importsPrivate = (publicPaths() as string[]).filter(path => /\.tsx?$/.test(path) && privateImports(path).length > 0);
    expect(importsPrivate.sort()).toEqual([...UNCHECKED_IN_EXPORT].sort());
    const { exclude } = json(join(snapshot, 'tsconfig.json')) as { exclude: string[] };
    expect(exclude.filter(path => /\.tsx?$/.test(path)).sort()).toEqual([...UNCHECKED_IN_EXPORT].sort());
    expect(exclude).toContain('node_modules');
  });

  it('lints every exported file, and lets only guarded private imports go unresolved', () => {
    const guarded = (publicPaths() as string[]).filter(path => /\.[cm]?[jt]sx?$/.test(path) && privateImports(path).length > 0);
    const listed = GUARDED_IN_EXPORT as Record<string, string[]>;
    expect(guarded.sort()).toEqual(Object.keys(listed).sort());
    for (const path of guarded) // Each file lists exactly the private modules it imports.
      expect([...new Set(privateImports(path).map(target => posix.join(posix.dirname(path), target)))].sort(), path).toEqual([...listed[path]].sort());
    // The export's config is this one plus one override per file, for that file and that rule only.
    const config = readFileSync(join(snapshot, 'eslint.config.js'), 'utf8');
    const overrides = [...config.matchAll(/^    files: (\[.*\]),\n    rules: \{ "import\/no-unresolved": \["error", \{ ignore: (\[.*\]) \}\] \},$/gm)];
    expect(overrides.flatMap(([, files]) => JSON.parse(files) as string[]).sort()).toEqual(Object.keys(listed).sort());
    expect(config.match(/no-unresolved/g)).toHaveLength(overrides.length);
    if (!exportedTree) expect(readFileSync('eslint.config.js', 'utf8')).not.toContain('no-unresolved');
  });

  it('still fails lint on a made-up private import in a guarded file', { timeout: slow ?? 120_000 }, () => {
    // The export's own config and ESLint, on the exported files; it borrows this checkout's packages.
    const modules = join(snapshot, 'node_modules');
    const unresolved = (path: string, extra = '') => {
      const input = readFileSync(join(snapshot, path), 'utf8') + extra;
      const lint = spawnSync(process.execPath, [resolve('node_modules/eslint/bin/eslint.js'), '--format', 'json', '--stdin', '--stdin-filename', path], { cwd: snapshot, encoding: 'utf8', input });
      const [{ messages }] = JSON.parse(lint.stdout) as [{ messages: { ruleId: string; severity: number; message: string }[] }];
      return messages.filter(m => m.ruleId === 'import/no-unresolved' && m.severity === 2).map(m => /'([^']+)'/.exec(m.message)![1]);
    };
    symlinkSync(resolve('node_modules'), modules);
    try {
      for (const [path, made] of [
        ['scripts/art/pictures/build.mjs', ['../../words/does-not-exist.mjs', '../../../src/puzzles/words/does-not-exist.mjs']],
        // The second is private and real elsewhere, but not a module this file may name.
        ['tests/word-search-starter.test.ts', ['../scripts/words/does-not-exist.mjs', '../scripts/words/density.mjs', '../src/puzzles/words/does-not-exist.mjs']],
      ] as const) {
        expect(unresolved(path), path).toEqual([]);
        expect(unresolved(path, made.map(target => `\nawait import('${target}');`).join('')), path).toEqual(made);
      }
    } finally { unlinkSync(modules); }
  });

  it('compares the public catalogs with main, the only branch the public repository has', () => {
    expect(json(join(snapshot, 'package.json')).littleIsland.publishedRefs).toEqual(['origin/main']);
    // Here the default stands: both published refs, read from scripts/published-refs.mjs.
    if (!exportedTree) expect(json('package.json').littleIsland).toBeUndefined();
  });

  it('the exported tool exports again without the private README or documentation', { timeout: slow }, () => {
    const second = join(scratch, 'second');
    try {
      run(script, second);
      expect(existsSync(join(second, 'content/library/items.json'))).toBe(true);
    } finally {
      // Removed here so the shared cleanup has only one tree to delete.
      rmSync(second, { recursive: true, force: true });
    }
  });

  it('refuses a target inside the source tree', () => {
    expect(() => run(script, snapshot)).toThrow();
    expect(() => run(script, join(snapshot, '..nested'))).toThrow();
  });

  it.each([
    ['privacy', ['Sta', 'ssie'].join('')],
    ['email', ['private', '@', 'mail-host', '.com'].join('')],
    ['token', ['ghp_', 'a'.repeat(36)].join('')],
    ['key', ['-----BEGIN ', 'PRIVATE KEY-----'].join('')],
    ['store-key', JSON.stringify({ apiKeyId: 'A'.repeat(10) })],
  ])('rejects %s data atomically', { timeout: slow }, (id, text) => {
    const fixture = join(snapshot, 'scripts/guard-fixture.txt'), target = join(scratch, id);
    writeFileSync(fixture, text);
    try {
      expect(() => run(script, target)).toThrow();
      expect(existsSync(target)).toBe(false);
    } finally { rmSync(fixture); }
  });

  it('rejects a credential file', { timeout: slow }, () => {
    const credential = join(snapshot, 'scripts/.env');
    writeFileSync(credential, 'example');
    try { expect(() => run(script, join(scratch, 'env'))).toThrow(); } finally { rmSync(credential); }
  });

  it('rejects unreferenced audio', { timeout: slow }, () => {
    const extra = join(snapshot, 'assets/audio/legacy-unknown.m4a');
    writeFileSync(extra, 'not a verified neural clip');
    try { expect(() => run(script, join(scratch, 'unknown-audio'))).toThrow(/Unreferenced or legacy audio/); } finally { rmSync(extra); }
  });

  it('rejects a recording that differs from its generation receipt', { timeout: slow }, () => {
    const clip = join(snapshot, 'assets/audio/apple.m4a'), original = readFileSync(clip);
    writeFileSync(clip, 'changed recording');
    try { expect(() => run(script, join(scratch, 'changed-audio'))).toThrow(/generation receipt/); } finally { writeFileSync(clip, original); }
  });
});
