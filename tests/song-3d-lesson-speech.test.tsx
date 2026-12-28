import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import lines from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import { PlayTeaching } from '../src/arcade/PlayTeaching';
import { UNRECORDED } from '../src/arcade/unrecorded';
import type { ArcadePlay } from '../src/arcade/plays';
import { songLevel, songLevels } from '../src/arcade/games/shell-song/engine';
import { SONG_3D } from '../src/arcade/games/shell-song/play/choose';
import { withSong3D } from '../src/arcade/games/shell-song/play/entry';
import {
  SONG3D_SPEECH, SONG3D_START_SPEECH, SONG3D_WORD_SPEECH, SONG3D_WORD_START_SPEECH, SONG3D_WORD_TEACHING,
} from '../src/arcade/games/shell-song/play/words';
import { SONG3D_OPENING_MS } from '../src/arcade/games/shell-song/song/timing';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const playClip = vi.hoisted(() => vi.fn(() => true));
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => ({ play() {}, pause() {}, remove() {}, seekTo: async () => {}, addListener: () => ({ remove() {} }) }),
  useAudioPlayer: () => ({ play() {}, pause() {} }),
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play: playClip, stop() {} }) }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' } }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/arcade/TeachStart', () => ({ TeachStart: () => null }));
vi.mock('../src/board/WarmUI', () => ({ Copy: 'Copy', Heading: 'Heading', Button: 'Button' }));

const { useArcadeAudio } = await import('../src/arcade/audio');
const KEYS = ['arcade-song-intro-3d', 'arcade-song-start-3d', 'arcade-song-word-3d', 'arcade-song-word-start-3d'] as const;
const BASE: ArcadePlay = {
  levels: songLevels, level: songLevel, clearedTitle: 'A song worth sharing',
  speech: learning => learning ? 'arcade-song-word' : 'arcade-song-intro',
  learningSkill: () => null,
  Board: () => <></>,
};
const w1 = songLevel('w1-1'), w2 = songLevel('w2-1'), word = songLevel('learn-1');
const mixed = () => withSong3D(BASE, { on: new Set(['w1', 'endless', 'learn']) });

let root: ReactTestRenderer | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  playClip.mockClear();
  vi.unstubAllGlobals();
});

describe('SS1.17 level speech while clips wait for switch-on', () => {
  it('guards the shipped switch until all four clips leave UNRECORDED', () => {
    expect(SONG_3D.size === 0 || KEYS.every(key => !UNRECORDED.has(key))).toBe(true);
  });

  it('selects the 3D keys only for switched worlds and Free Play, keeping the Sound a Word board and keys 2D', () => {
    const play = mixed();
    expect(play.Teach).toBeTypeOf('function');
    for (const level of [w1, 'endless'] as const) {
      expect(play.ownLesson?.(level)).toBe(true);
      expect(play.speech(false, false, level)).toBe('arcade-song-intro-3d');
      expect(play.startSpeech?.(false, false, level)).toBe('arcade-song-start-3d');
    }
    for (const [level, learning, key] of [[w2, false, 'arcade-song-intro'], [word, true, 'arcade-song-word'], [undefined, true, 'arcade-song-word']] as const) {
      if (level) expect(play.ownLesson?.(level)).toBe(false);
      expect(play.speech(learning, false, level)).toBe(key);
      expect(play.startSpeech?.(learning, false, level)).toBe(key);
    }
    expect([SONG3D_SPEECH, SONG3D_START_SPEECH, SONG3D_WORD_SPEECH, SONG3D_WORD_START_SPEECH]).toEqual(KEYS);
    expect(SONG3D_WORD_TEACHING).toBe(lines['arcade-song-word-3d']);
  });

  it('leaves the words on screen and mutes all four pending keys before the speech player can fall back', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const play = mixed();
    let say: ReturnType<typeof useArcadeAudio>['say'];
    function Probe() {
      const audio = useArcadeAudio('shell-song', { sound: true, effects: true } as never, false, true, true);
      say = audio.say;
      return <PlayTeaching goal="Watch the shells." detail={play.teachingDetail!(false, false, w1)}
        onHear={() => audio.say(play.speech(false, false, w1))} onPlay={() => {}}><></></PlayTeaching>;
    }
    await act(async () => { root = create(<Probe/>); });
    expect(root!.root.findByType('Copy' as never).children).toContain(lines['arcade-song-intro-3d']);
    root!.root.findByType('Button' as never).props.onPress();
    for (const key of KEYS) {
      expect(say!(key), key).toBe(false);
      expect(UNRECORDED.has(key), key).toBe(true);
      expect(recorded, key).not.toHaveProperty(key);
    }
    expect(playClip).not.toHaveBeenCalled();
    const off = withSong3D(BASE);
    expect(say!(off.speech(false, false, w1))).toBe(true);
    expect(playClip).toHaveBeenCalledExactlyOnceWith('arcade-song-intro', false);
  });

  it('budgets each start line at most 2 seconds, with the first song fixed at 2.4 seconds', () => {
    // Measured against both voices for "Pack the gaps. Send the canoes!", "The sound at the start
    // of cat.", "Match the target sum. Send two canoes!" and "Toss at the answer that matches.
    // Take your time." Budget 3.5 syllables/s plus 250 ms of tail.
    const starts = [
      { key: 'arcade-song-start-3d', text: 'Listen, then play it back' },
      { key: 'arcade-song-word-start-3d', text: 'Listen, then tap them back' },
    ] as const;
    for (const { key, text } of starts) {
      // Vowel groups give the spoken syllables for these fixed words, including both in "listen".
      const syllables = (lines[key].match(/[aeiouy]+/gi) ?? []).length;
      expect(syllables * 1000 / 3.5 + 250, lines[key]).toBeLessThanOrEqual(2000);
      expect(lines[key]).toBe(text);
    }
    expect(SONG3D_OPENING_MS).toBe(2400);
  });
});
