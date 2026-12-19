/**
 * CC1.06 condition (c): loading Canoe Cargo's entry (play/entry.tsx, which the app's game list imports)
 * runs nothing at load. Every module that would start the 3D game is replaced here by one that fails
 * the moment it loads: three, the GL surface, the gesture and animation worklets, audio and asset
 * loading, the 3D board and meter, the Pause sheet controls, the buttons and keys, the store, the
 * harbor, the 3D rules engine and the real-engine Show me lesson (CC1.16). The entry still loads and wraps today's entry, so none of them is
 * imported until a 3D round asks for its board.
 */
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
// Loaded here so the switch is always emptied before afterAll restores it, also when a single test runs.
import '../src/arcade/games/canoe-cargo/play/switch';
import { restoreCargoSwitch } from './helpers/cargo-switch';

const loaded: string[] = [];
function refuse(name: string): never {
  loaded.push(name);
  throw new Error(`${name} loaded with the game list`);
}
vi.mock('three', () => refuse('three'));
vi.mock('expo-gl', () => refuse('expo-gl'));
vi.mock('expo-audio', () => refuse('expo-audio'));
vi.mock('expo-asset', () => refuse('expo-asset'));
vi.mock('expo-constants', () => refuse('expo-constants'));
vi.mock('react-native', () => refuse('react-native'));
vi.mock('react-native-gesture-handler', () => refuse('react-native-gesture-handler'));
vi.mock('react-native-reanimated', () => refuse('react-native-reanimated'));
vi.mock('react-native-worklets', () => refuse('react-native-worklets'));
vi.mock('../src/arcade/audio', () => refuse('arcade audio'));
vi.mock('../src/arcade/kit3d/GLStage', () => refuse('GLStage'));
vi.mock('../src/arcade/games/canoe-cargo/play/Board', () => refuse('3D board'));
vi.mock('../src/arcade/games/canoe-cargo/play/PauseMeter', () => refuse('Pause meter'));
vi.mock('../src/arcade/games/canoe-cargo/play/SavedBoard', () => refuse('saved-settings board'));
vi.mock('../src/arcade/games/canoe-cargo/play/pauseControls', () => refuse('Pause sheet controls'));
vi.mock('../src/arcade/games/canoe-cargo/play/Buttons', () => refuse('button bar'));
vi.mock('../src/arcade/games/canoe-cargo/play/keys', () => refuse('keyboard'));
vi.mock('../src/arcade/games/canoe-cargo/play/held', () => refuse('held presses'));
vi.mock('../src/state/Store', () => refuse('store'));
vi.mock('../src/arcade/games/canoe-cargo/play/controller', () => refuse('round controller'));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => refuse('scene'));
vi.mock('../src/arcade/games/canoe-cargo/play/sounds', () => refuse('cues'));
vi.mock('../src/arcade/games/canoe-cargo/three', () => refuse('harbor'));
vi.mock('../src/arcade/games/canoe-cargo/three/HarborWorld', () => refuse('harbor world'));
vi.mock('../src/arcade/games/canoe-cargo/cargo/engine', () => refuse('3D rules engine'));
vi.mock('../src/arcade/games/canoe-cargo/cargo/touch', () => refuse('touch tokens'));
vi.mock('../src/arcade/games/canoe-cargo/play/ShowMe', () => refuse('Show me lesson'));
vi.mock('../src/arcade/games/canoe-cargo/play/lesson', () => refuse('lesson round'));
// The switch itself is real, and emptied as it loads, so the entry's default is today's game whatever the app ships.
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
afterAll(restoreCargoSwitch);

describe('(c) the entry has no load-time side effects', () => {
  it('loads and wraps today\'s entry without loading any of the 3D game', async () => {
    const { withCargo3D } = await import('../src/arcade/games/canoe-cargo/play/entry');
    const today = { levels: [], level: () => { throw new Error('unused'); }, speech: () => 'x', clearedTitle: 'x', learningSkill: () => null, Board: () => null as never };
    expect(withCargo3D(today)).toBe(today);
    const wrapped = withCargo3D(today, new Set(['w1', 'endless']));
    expect(wrapped).not.toBe(today);
    // Asking which lesson a level uses, and reading its words, loads none of the lesson either.
    const level = { id: 'w1-1', world: 'w1', index: 0, name: 'x' } as const;
    expect(wrapped.ownLesson?.(level as never)).toBe(true);
    expect(wrapped.teachingDetail?.(false, false, level as never)).toBeTruthy();
    expect(loaded).toEqual([]);
  });

  it('keeps every module the entry loads free of top-level calls into audio, assets or engines', () => {
    for (const file of ['entry.tsx', 'lazy.tsx', 'choose.ts', 'switch.ts', 'words.ts', 'best.ts', 'meter.ts', 'notes.ts', 'scenery.ts']) {
      const src = readFileSync(`src/arcade/games/canoe-cargo/play/${file}`, 'utf8');
      expect(src, file).not.toMatch(/preload|loadAsync|Asset\.|createAudioPlayer|new HarborWorld|createCargo3D/);
    }
  });
});
