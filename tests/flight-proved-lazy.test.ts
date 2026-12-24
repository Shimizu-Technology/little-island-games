/**
 * The proved flight data stays off the app's start (program lead's condition on #371). proved.ts holds the
 * data as one literal inside a function that builds it on the first call, and flight/levels.ts builds its
 * 48 levels on the first call too. With FLIGHT_3D empty, loading the modules the app loads at
 * start (play/choose.ts, plays.tsx, dares.ts, audio.ts) and reading Fruit Bat's level list and dares never
 * calls it; the first 3D Fruit Bat level or seed asked for does. With the real switch as it ships (every mode, step 2;
 * World 1 and Endless at the checkpoint, p1.17, held below too) the same holds, along the app's cold-launch path too (_layout → Store → challenge/catalog →
 * arcade/dares): plays.tsx builds Fruit Bat's level list on its first read, not as it loads, and play/choose.ts
 * answers which version plays from the switch alone.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { provedSource } from '../scripts/arcade/prove-flight';
import type { WorldId } from '../src/arcade/types';

// audio.ts requires its .wav tones; here a tone is its path.
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => {
    m.exports = path;
  };
});
const reads = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/flight/proved', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/arcade/games/fruit-bat-flight/flight/proved')>();
  return {
    provedFlight: () => {
      reads.n++;
      return real.provedFlight();
    },
  };
});

vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {}, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-haptics', () => ({ impactAsync: () => {}, notificationAsync: () => {}, selectionAsync: () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-audio', () => ({ createAudioPlayer: () => ({}), useAudioPlayer: () => ({}) }));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({}) }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

afterEach(() => vi.resetModules());

/** Loads the app-start modules afresh with exactly these Fruit Bat modes switched on (or the real switch, untouched), counting reads from 0. */
async function load(...on: (WorldId | 'endless')[] | ['as it ships']) {
  vi.resetModules();
  reads.n = 0;
  const choose = await import('../src/arcade/games/fruit-bat-flight/play/choose');
  const served = choose.FLIGHT_3D as Set<WorldId | 'endless'>;
  if (on[0] !== 'as it ships') {
    served.clear();
    for (const w of on as (WorldId | 'endless')[]) served.add(w);
  }
  // The cold launch loads the save first: the Store and its validation register the Challenge catalog, which reads
  // the arcade's dares, before the arcade's play table or screen loads.
  const store = await import('../src/state/Store');
  const catalog = await import('../src/challenge/catalog');
  const { arcadePlays } = await import('../src/arcade/plays');
  const dares = await import('../src/arcade/dares');
  await import('../src/arcade/audio');
  return { choose, play: arcadePlays['fruit-bat-flight'], dares, store, catalog };
}

describe('the proved flight data stays off the app start', () => {
  it('with the switch empty, loading the Store, challenge/catalog.ts, play/choose.ts, plays.tsx, dares.ts and audio.ts reads none of it', async () => {
    const m = await load();
    // What the app reads of Fruit Bat with the switch empty: its level list, a level, its dares, which version plays.
    expect(m.play.levels.length).toBeGreaterThan(0);
    for (const id of ['w1-1', 'w2-3', 'w6-8', 'learn-1'] as const) expect(m.choose.playsFlight3D(m.play.level(id))).toBe(false);
    expect(m.choose.playsFlight3D('endless')).toBe(false);
    expect(m.dares.arcadeDares.some((d) => d.game === 'fruit-bat-flight')).toBe(true);
    expect(reads.n).toBe(0);
  });

  it.each([
    ['the real switch (every mode, step 2)', ['as it ships'], ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'], ['Collect 15 golden fruit', 'Collect 28 golden fruit']],
    ['step 1 (World 1 and Endless)', ['w1', 'endless'], ['w1', 'endless'], ['Collect 15 golden fruit', 'Collect 28 fruit']],
  ] as [string, Parameters<typeof load>, string[], string[]][])('with %s, loading the same modules and reading the dares reads none of it; the level list does', async (_, on, modes, titles) => {
    const m = await load(...on);
    expect([...m.choose.FLIGHT_3D]).toEqual(modes);
    // The Store and the Challenge catalog loaded first, as on a cold launch; the catalog holds Fruit Bat's two dares.
    expect(typeof m.store.StoreProvider).toBe('function');
    const slots = m.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight').map((d) => d.slot);
    for (const slot of slots) expect(m.dares.arcadeDareCatalog().dares.has(slot), String(slot)).toBe(true);
    expect(typeof m.catalog.challengeFor).toBe('function');
    const dares = m.dares.arcadeDares.filter((d) => d.game === 'fruit-bat-flight');
    expect(dares.map((d) => d.level)).toEqual(['w1-6', 'w4-4']);
    expect(dares.map((d) => d.title)).toEqual(titles);
    expect(reads.n).toBe(0);
    // The first read of Fruit Bat's level list builds the switched-on worlds' 3D levels, and every later read gets that same list.
    const levels = m.play.levels;
    expect(reads.n).toBeGreaterThan(0);
    expect(m.play.levels).toBe(levels);
    expect(levels.find((l) => l.id === 'w1-1')).toBe(m.choose.flight3DLevel({ id: 'w1-1', world: 'w1' }));
  });

  it('with the real switch, asking for a World 1 level reads it too', async () => {
    const m = await load('as it ships');
    expect(reads.n).toBe(0);
    expect(m.choose.playsFlight3D(m.play.level('w1-1'))).toBe(true);
    expect(reads.n).toBeGreaterThan(0);
  });

  it('is read on the first 3D Fruit Bat level asked for, and built once', async () => {
    const m = await load('w1', 'endless');
    expect(m.choose.flight3DLevel(m.play.level('w1-1'))?.seeds).toHaveLength(8);
    expect(reads.n).toBeGreaterThan(0);
    const { provedFlight } = await import('../src/arcade/games/fruit-bat-flight/flight/proved');
    expect(provedFlight()).toBe(provedFlight());
  });
});

describe('proved.ts in its lazy form', () => {
  it('is exactly what the prover writes, and decodes to the data that was proved', async () => {
    const { provedFlight } = await import('../src/arcade/games/fruit-bat-flight/flight/proved');
    const data = provedFlight();
    expect(readFileSync('src/arcade/games/fruit-bat-flight/flight/proved.ts', 'utf8')).toBe(provedSource(data));
    // SHA-256 of the data literal both proof runs wrote, before proved.ts took this form.
    expect(createHash('sha256').update(JSON.stringify(data)).digest('hex')).toBe('f317c2f579a2ca6495c63d09baa35219e5bc2712ffc45d8170c8bbd7d518461d');
  });
});
