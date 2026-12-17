import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// patches/@shopify+react-native-skia+2.6.2.patch: Skia read Reanimated's whole package.json to learn its
// version, which put that file's tool list in the app and tripped the native word scan.
describe('Skia checks the Reanimated version without bundling its package file', () => {
  const pkg = (name: string, file: string) => readFileSync(join('node_modules', name, file), 'utf8');
  const skia = '@shopify/react-native-skia';
  it.each(['src/external/reanimated/renderHelpers.ts', 'lib/module/external/reanimated/renderHelpers.js', 'lib/commonjs/external/reanimated/renderHelpers.js'])('%s', file => {
    const source = pkg(skia, file);
    expect(source).not.toContain('reanimated/package.json');
    expect(source).toContain('require("react-native-reanimated").reanimatedVersion');
  });
  it('reads a version that Reanimated exports and keeps current', () => {
    expect(JSON.parse(pkg(skia, 'package.json')).version).toBe('2.6.2');
    for (const [index, version] of [['src/index.ts', 'src/platform-specific/jsVersion.ts'], ['lib/module/index.js', 'lib/module/platform-specific/jsVersion.js']]) {
      expect(pkg('react-native-reanimated', index)).toMatch(/export \{ jsVersion as reanimatedVersion \}/);
      const installed = JSON.parse(pkg('react-native-reanimated', 'package.json')).version;
      expect(pkg('react-native-reanimated', version)).toContain(`jsVersion = '${installed}'`);
      expect(installed >= '3.0.0').toBe(true);
    }
  });
});
