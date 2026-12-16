import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Build 17 crashed on iPhone the moment Lagoon Run opened: Hermes has no FinalizationRegistry,
// which three's WebGLRenderer constructs. Node has one, so delete it to stand in for Hermes.
const scope = globalThis as Record<string, unknown>;
const saved = { FinalizationRegistry: scope.FinalizationRegistry, WeakRef: scope.WeakRef };

afterEach(() => Object.assign(scope, saved));

describe('Lagoon Run on Hermes', () => {
  it('provides the globals three needs when the engine lacks them', async () => {
    delete scope.FinalizationRegistry;
    delete scope.WeakRef;
    vi.resetModules();
    await import('../src/arcade/games/lagoon-run/three/hermes');
    const Registry = scope.FinalizationRegistry as typeof FinalizationRegistry;
    const Ref = scope.WeakRef as typeof WeakRef;
    const target = {};
    new Registry(() => {}).register(target, 1, target);
    expect(new Ref(target).deref()).toBe(target);
  });
  it('leaves native globals alone', async () => {
    vi.resetModules();
    await import('../src/arcade/games/lagoon-run/three/hermes');
    expect(scope.FinalizationRegistry).toBe(saved.FinalizationRegistry);
    expect(scope.WeakRef).toBe(saved.WeakRef);
  });
  it('loads before the renderer is built', () => {
    const stage = readFileSync('src/arcade/games/lagoon-run/three/GLStage.tsx', 'utf8');
    expect(stage.indexOf("import './hermes'")).toBeGreaterThan(-1);
    expect(stage.indexOf("import './hermes'")).toBeLessThan(stage.indexOf("from 'three'"));
  });
});
