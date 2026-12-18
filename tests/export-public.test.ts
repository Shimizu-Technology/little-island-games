import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Opt in on heavily loaded shared hosts; keep normal CI's hang guard unchanged.
// This fixture copies and validates complete trees, not interactive latency.
describe('public source export boundary', () => {
  it('exports eligible source, holds back Library records awaiting re-approval, and rejects private data atomically', () => {
    const scratch = mkdtempSync(join(tmpdir(), 'island-export-test-'));
    const snapshot = join(scratch, 'snapshot');
    const run = (script: string, target: string) => execFileSync(process.execPath, [script, target], { encoding: 'utf8', stdio: 'pipe' });
    try {
      run(resolve('scripts/export-public.mjs'), snapshot);
      // Library records awaiting family re-approval stay out; the rest of the Library still validates.
      const held = JSON.parse(readFileSync('content/library/export-held.json', 'utf8')) as { items: string[]; files: { path: string }[] };
      const exported = JSON.parse(readFileSync(join(snapshot, 'content/library/items.json'), 'utf8')) as { id: string }[];
      expect(exported.length).toBeGreaterThan(0);
      expect(exported.map(item => item.id).filter(id => held.items.includes(id))).toEqual([]);
      for (const file of held.files) expect(existsSync(join(snapshot, file.path)), file.path).toBe(false);
      expect(readFileSync(join(snapshot, 'content/library/export-held.json'), 'utf8')).toBe(readFileSync('content/library/export-held.json', 'utf8'));
      for (const script of ['scripts/library/validate.mjs', 'scripts/library/destinations.mjs']) execFileSync(process.execPath, [script], { cwd: snapshot, stdio: 'pipe' });
      for (const name of ['src/app/index.tsx', 'modules/island-nearby/ios/IslandNearbyModule.swift', 'tests/fixtures/neural-audio.json', 'patches/expo-audio+57.0.5.patch', 'README.md', 'LICENSE']) expect(existsSync(join(snapshot, name)), name).toBe(true);
      for (const name of ['docs', '.git', 'node_modules', 'ios', 'android', 'dist', 'artifacts']) expect(existsSync(join(snapshot, name)), name).toBe(false);
      const app = JSON.parse(readFileSync(join(snapshot, 'app.json'), 'utf8'));
      expect(app.expo.ios.appleTeamId).toBeUndefined();
      // Also holds when the test runs inside an exported tree.
      expect(app.expo.ios.bundleIdentifier).toBe('com.example.littleisland');
      if (app.expo.android) expect(app.expo.android.package).toBe('com.example.littleisland');
      expect(app.expo.version).toBe('1.0.0');
      expect(app.expo.extra?.eas).toBeUndefined();
      expect(JSON.parse(readFileSync(join(snapshot, 'eas.json'), 'utf8')).submit).toBeUndefined();
      const script = join(snapshot, 'scripts/export-public.mjs');
      // The exported tool works without the private README or documentation.
      run(script, join(scratch, 'second'));
      expect(() => run(script, snapshot)).toThrow();
      expect(() => run(script, join(snapshot, '..nested'))).toThrow();
      const fixture = join(snapshot, 'scripts/guard-fixture.txt');
      const attempts = [
        ['privacy', ['Sta', 'ssie'].join('')],
        ['email', ['private', '@', 'mail-host', '.com'].join('')],
        ['token', ['ghp_', 'a'.repeat(36)].join('')],
        ['key', ['-----BEGIN ', 'PRIVATE KEY-----'].join('')],
        ['store-key', JSON.stringify({ apiKeyId: 'A'.repeat(10) })],
      ];
      for (const [id, text] of attempts) {
        writeFileSync(fixture, text);
        const target = join(scratch, id);
        expect(() => run(script, target), id).toThrow();
        expect(existsSync(target), id).toBe(false);
      }
      rmSync(fixture);
      const credential = join(snapshot, 'scripts/.env');
      writeFileSync(credential, 'example');
      expect(() => run(script, join(scratch, 'env'))).toThrow();
      rmSync(credential);
      const extra = join(snapshot, 'assets/audio/legacy-unknown.m4a');
      writeFileSync(extra, 'not a verified neural clip');
      expect(() => run(script, join(scratch, 'unknown-audio'))).toThrow(/Unreferenced or legacy audio/);
      rmSync(extra);
      writeFileSync(join(snapshot, 'assets/audio/apple.m4a'), 'changed recording');
      expect(() => run(script, join(scratch, 'changed-audio'))).toThrow(/generation receipt/);
    } finally { rmSync(scratch, { recursive: true, force: true }); }
  }, process.env.LITTLE_ISLAND_SLOW_QA === '1' ? 900_000 : undefined);
});
