/**
 * CC1.06 condition (c): loading Canoe Cargo's entry (play/entry.tsx, which the app's game list imports)
 * runs nothing at load. Every module that would start the 3D game is replaced here by one that fails
 * the moment it loads: three, the GL surface, the gesture and animation worklets, audio and asset
 * loading, the 3D board and meter, the Pause sheet controls, the buttons and keys, the store, the
 * harbor, the 3D rules engine and the real-engine Show me lesson (CC1.16). The entry still loads and builds Canoe
 * Cargo's play entry, so none of them is imported until a round asks for its board.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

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

describe('(c) the entry has no load-time side effects', () => {
  it('loads and builds the entry without loading any of the 3D game', async () => {
    const { cargoPlay } = await import('../src/arcade/games/canoe-cargo/play/entry');
    const play = cargoPlay({ clearedTitle: 'x', learningSkill: () => null });
    expect(play.levels).toHaveLength(56);
    // Reading a level's card, goal, Helper words, lesson words and spoken lines loads none of the game either.
    const level = play.level('w1-1');
    expect(play.goal?.(level, false)).toBeTruthy();
    expect(play.teachingDetail?.(false, false, level)).toBeTruthy();
    expect(typeof play.helperDetail === 'function' && play.helperDetail(false, level)).toBeTruthy();
    expect(play.speech(false, false, level)).toBeTruthy();
    expect(play.headerMode?.(level, { width: 390, height: 844, players: 1 })).toBe('controls');
    expect(loaded).toEqual([]);
  });

  it('keeps every module the entry loads free of top-level calls into audio, assets or engines', () => {
    for (const file of ['entry.tsx', 'lazy.tsx', 'choose.ts', 'words.ts', 'best.ts', 'meter.ts', 'notes.ts', 'scenery.ts']) {
      const src = readFileSync(`src/arcade/games/canoe-cargo/play/${file}`, 'utf8');
      expect(src, file).not.toMatch(/preload|loadAsync|Asset\.|createAudioPlayer|new HarborWorld|createCargo3D/);
    }
  });
});
