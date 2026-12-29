import { readdirSync, readFileSync } from 'node:fs';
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
import { SONG3D_OPENING_MS, SONG3D_WORD_PACE } from '../src/arcade/games/shell-song/song/timing';
import { SONG3D_WORD_INTRO_MS } from '../src/arcade/games/shell-song/play/lesson';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
type Status = Pick<import('expo-audio').AudioStatus, 'didJustFinish'> & Partial<Pick<import('expo-audio').AudioStatus, 'error' | 'playing' | 'isBuffering' | 'isLoaded'>>;
const { playClip, pauseClip, stopClip, narration } = vi.hoisted(() => ({
  playClip: vi.fn((_key: string, _automatic: boolean) => true),
  pauseClip: vi.fn(),
  stopClip: vi.fn(),
  narration: { current: null as string | null, status: undefined as ((status: Status) => void) | undefined, playing: false, live: undefined as Partial<import('expo-audio').AudioStatus> | undefined },
}));
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => ({ play() {}, pause() {}, remove() {}, seekTo: async () => {}, addListener: () => ({ remove() {} }) }),
  useAudioPlayer: () => ({ play() {}, pause() {} }),
}));
vi.mock('../src/components/Audio', () => {
  const player = {
    pause: pauseClip,
    get playing() { return narration.playing; },
    // The player's live status (`currentStatus`); undefined unless a case sets it, so the other cases keep their meaning.
    get currentStatus() { return narration.live; },
    addListener: (_event: string, status: typeof narration.status) => {
      narration.status = status;
      return { remove: () => { if (narration.status === status) narration.status = undefined; } };
    },
  };
  return { useSoundControls: () => ({ play: playClip, stop: stopClip, player }) };
});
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

function mp4Box(bytes: Buffer, type: string): Buffer {
  for (let offset = 0; offset + 8 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    if (size < 8 || offset + size > bytes.length) break;
    if (bytes.toString('ascii', offset + 4, offset + 8) === type) {
      return bytes.subarray(offset + 8, offset + size);
    }
    offset += size;
  }
  throw new Error(`Missing MP4 box ${type}`);
}

function clipSeconds(path: string): number {
  const bytes = readFileSync(new URL(`../assets/audio/${path}`, import.meta.url));
  const header = mp4Box(mp4Box(bytes, 'moov'), 'mvhd');
  // The movie header stores duration in ticks at its own timescale.
  if (header[0] === 0) return header.readUInt32BE(16) / header.readUInt32BE(12);
  if (header[0] === 1) return Number(header.readBigUInt64BE(24)) / header.readUInt32BE(20);
  throw new Error(`Unsupported MP4 movie header version in ${path}`);
}

let root: ReactTestRenderer | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  playClip.mockReset();
  pauseClip.mockReset();
  stopClip.mockReset();
  narration.current = null;
  narration.playing = false;
  narration.live = undefined;
  vi.unstubAllGlobals();
});

describe('Sound a Word lesson on the hub narration player', () => {
  const phoneme = 'arcade-phoneme-s';
  const another = 'arcade-phoneme-a';
  let audio: ReturnType<typeof useArcadeAudio>;

  function Probe({ sheetOpen = true }: { sheetOpen?: boolean }) {
    const sound = useArcadeAudio('shell-song', { sound: true, help: true }, false, true, sheetOpen, true, word, true);
    React.useLayoutEffect(() => { audio = sound; });
    return <PlayTeaching goal="Watch the shells." detail="" onHear={() => sound.say(SONG3D_WORD_SPEECH)} onPlay={() => {}}>{null}</PlayTeaching>;
  }

  async function open() {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    playClip.mockImplementation(key => { narration.current = key; return true; });
    pauseClip.mockImplementation(() => { narration.current = null; });
    stopClip.mockImplementation(() => { narration.current = null; });
    await act(async () => { root = create(<Probe/>); });
  }

  function hear() { root!.root.findByType('Button' as never).props.onPress(); }

  it('lets Hear how to play replace a lesson phoneme on the same player', async () => {
    await open();
    expect(audio.sayLesson!(phoneme)).toBe(true);
    expect(narration.current).toBe(phoneme);
    hear();
    expect(narration.current).toBe(SONG3D_WORD_SPEECH);
  });

  it('drops lesson lines during Hear how to play, through buffering, and releases on real completion', async () => {
    await open();
    hear();
    narration.status!({ didJustFinish: false, playing: false, isBuffering: true, isLoaded: true });
    expect(audio.sayLesson!(phoneme)).toBe(false);
    expect(narration.current).toBe(SONG3D_WORD_SPEECH);
    narration.current = null;
    narration.status!({ didJustFinish: true });
    expect(playClip).toHaveBeenCalledExactlyOnceWith(SONG3D_WORD_SPEECH, false);
    expect(audio.sayLesson!(another)).toBe(true);
    expect(narration.current).toBe(another);
  });

  it('releases a hub line when playback reports an error', async () => {
    await open();
    hear();
    expect(audio.sayLesson!(phoneme)).toBe(false);
    narration.status!({ didJustFinish: false, error: 'load failed' });
    expect(audio.sayLesson!(phoneme)).toBe(true);
  });

  it('keeps the new hub line through a prior generation’s late completion', async () => {
    await open();
    hear();
    const prior = narration.status!;
    expect(audio.say(SONG3D_WORD_START_SPEECH)).toBe(true);
    prior({ didJustFinish: true });
    expect(audio.sayLesson!(phoneme)).toBe(false);
    narration.playing = true;
    narration.status!({ didJustFinish: true });
    expect(audio.sayLesson!(phoneme)).toBe(false);
    expect(narration.current).toBe(SONG3D_WORD_START_SPEECH);
    narration.playing = false;
    narration.status!({ didJustFinish: true });
    expect(audio.sayLesson!(phoneme)).toBe(true);
  });

  it('keeps a loading hub line through the previous phoneme’s late finish on the new listener', async () => {
    await open();
    expect(audio.sayLesson!(phoneme)).toBe(true);
    hear();
    // Android: the new source buffers, so the player is not playing yet, while its live status says it is loading.
    narration.playing = false;
    narration.live = { isLoaded: false, isBuffering: true, playing: true, duration: 0, currentTime: 0 };
    narration.status!({ didJustFinish: true, playing: false, isBuffering: false, isLoaded: true });
    expect(audio.sayLesson!(another)).toBe(false);
    narration.status!({ didJustFinish: false, playing: false, isBuffering: false, isLoaded: true });
    expect(audio.sayLesson!(another)).toBe(false);
    expect(narration.current).toBe(SONG3D_WORD_SPEECH);
  });

  it('releases a settled hub pause and keeps priority while the player is buffering', async () => {
    await open();
    hear();
    const paused = { didJustFinish: false, playing: false, isBuffering: false, isLoaded: true };
    narration.status!({ ...paused, isBuffering: true });
    expect(audio.sayLesson!(phoneme)).toBe(false);
    narration.status!(paused);
    expect(audio.sayLesson!(phoneme)).toBe(true);
  });

  it('lets lesson stop clear only a lesson line and lets hub stop release its own line', async () => {
    await open();
    expect(audio.sayLesson!(phoneme)).toBe(true);
    audio.sayLesson!.stop!();
    expect(narration.current).toBeNull();
    expect(pauseClip).toHaveBeenCalledTimes(1);
    expect(stopClip).not.toHaveBeenCalled();

    expect(audio.sayLesson!(phoneme)).toBe(true);
    hear();
    audio.sayLesson!.stop!();
    expect(narration.current).toBe(SONG3D_WORD_SPEECH);
    expect(pauseClip).toHaveBeenCalledTimes(1);
    expect(stopClip).not.toHaveBeenCalled();
    audio.say.stop!();
    expect(narration.current).toBeNull();
    expect(stopClip).toHaveBeenCalledTimes(1);
    expect(audio.sayLesson!(another)).toBe(true);
  });

  it('keeps the hub and lesson callbacks and their stops stable on a screen render', async () => {
    await open();
    const first = audio;
    const firstHubStop = first.say.stop;
    const firstLessonStop = first.sayLesson!.stop;
    hear();
    await act(async () => { root!.update(<Probe sheetOpen={false}/>); });
    expect(audio.say).toBe(first.say);
    expect(audio.say.stop).toBe(firstHubStop);
    expect(audio.sayLesson).toBe(first.sayLesson);
    expect(audio.sayLesson!.stop).toBe(firstLessonStop);
    expect(audio.sayLesson!(phoneme)).toBe(false);
    expect(narration.current).toBe(SONG3D_WORD_SPEECH);
  });
});

describe('Shell Song 3D level speech', () => {
  it('guards the shipped switch until all four clips leave UNRECORDED', () => {
    expect(SONG_3D.size === 0 || KEYS.every(key => !UNRECORDED.has(key))).toBe(true);
  });

  it('selects the 3D keys only for switched worlds, Free Play and Sound a Word', () => {
    const play = mixed();
    expect(play.Teach).toBeTypeOf('function');
    for (const level of [w1, 'endless'] as const) {
      expect(play.ownLesson?.(level)).toBe(true);
      expect(play.speech(false, false, level)).toBe('arcade-song-intro-3d');
      expect(play.startSpeech?.(false, false, level)).toBe('arcade-song-start-3d');
    }
    expect(play.ownLesson?.(word)).toBe(true);
    expect(play.speech(true, false, word)).toBe('arcade-song-word-3d');
    expect(play.startSpeech?.(true, false, word)).toBe('arcade-song-word-start-3d');
    for (const [level, learning, key] of [[w2, false, 'arcade-song-intro'], [undefined, true, 'arcade-song-word']] as const) {
      if (level) expect(play.ownLesson?.(level)).toBe(false);
      expect(play.speech(learning, false, level)).toBe(key);
      expect(play.startSpeech?.(learning, false, level)).toBe(key);
    }
    expect([SONG3D_SPEECH, SONG3D_START_SPEECH, SONG3D_WORD_SPEECH, SONG3D_WORD_START_SPEECH]).toEqual(KEYS);
    expect(SONG3D_WORD_TEACHING).toBe(lines['arcade-song-word-3d']);
  });

  it('keeps every phoneme recording below 1,900 ms in both voices', () => {
    const voices = ['', 'calm/'];
    for (const voice of voices) expect(clipSeconds(`${voice}${SONG3D_WORD_SPEECH}.m4a`) * 1000).toBeLessThan(SONG3D_WORD_INTRO_MS);
    const clips = voices.map(prefix => readdirSync(new URL(`../assets/audio/${prefix}`, import.meta.url))
      .filter(name => /^arcade-phoneme-[a-z]\.m4a$/.test(name)).sort());
    expect(clips[0]).toHaveLength(14);
    expect(clips[1]).toEqual(clips[0]);
    const durations = voices.flatMap((prefix, i) => clips[i].map(name => {
      const duration = clipSeconds(prefix + name) * 1000;
      expect(duration, prefix + name).toBeGreaterThan(0);
      expect(duration, prefix + name).toBeLessThan(SONG3D_WORD_PACE.lit);
      return duration;
    }));
    console.log(`Phoneme clips: ${durations.length}, ${Math.min(...durations)}–${Math.max(...durations)} ms`);
  });

  it('shows the lesson words and sends the four recorded keys to the speech player on the 3D path', async () => {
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
    expect(playClip).toHaveBeenCalledExactlyOnceWith('arcade-song-intro-3d', false);
    playClip.mockClear();
    for (const key of KEYS) {
      expect(say!(key), key).toBe(true);
      expect(UNRECORDED.has(key), key).toBe(false);
      expect(recorded[key], key).toBe(lines[key]);
    }
    expect(playClip.mock.calls).toEqual(KEYS.map(key => [key, false]));
    playClip.mockClear();
    const off = withSong3D(BASE, { on: new Set() });
    expect(say!(off.speech(false, false, w1))).toBe(true);
    expect(playClip).toHaveBeenCalledExactlyOnceWith('arcade-song-intro', false);
  });

  it('keeps each recorded start line at most 2 seconds in both voices, with the first song at 2.4 seconds', () => {
    const starts = [
      { key: 'arcade-song-start-3d', text: 'Listen, then play it back' },
      { key: 'arcade-song-word-start-3d', text: 'Listen, then tap them back' },
    ] as const;
    for (const { key, text } of starts) {
      expect(lines[key]).toBe(text);
      for (const prefix of ['', 'calm/']) {
        const path = `${prefix}${key}.m4a`;
        const seconds = clipSeconds(path);
        expect(seconds, path).toBeGreaterThan(0);
        expect(seconds, path).toBeLessThanOrEqual(2);
      }
    }
    expect(SONG3D_OPENING_MS).toBe(2400);
  });
});
