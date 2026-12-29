/**
 * SS1.13 (issue #612): VoiceOver announcements, lead notes (a) and (b), rest-reading rule (including Sound a Word's
 * 1.8 s starts and late-resolving `useScreenReader`), and end-to-end W1-1 play by accessibility taps alone.
 *
 * Uses the real `src/components/screenReader.ts` (`useScreenReader` and `announce`), mocking only React Native's
 * `AccessibilityInfo`, so every test asserts the real `announceForAccessibility` calls and real engine events.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAudio, fakeClock, wait, type FakeAudio } from './helpers/song-3d-audio';
import { hostsById, measureArena, measureText, rectOf, runtime } from './helpers/song-3d-mounted';
import type { Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';
import type { ArcadeFixedResult } from '../src/arcade/plays';
import type { ArcadeLevel, ArcadeResult } from '../src/arcade/types';

const a11y = vi.hoisted(() => {
  let enabled = false;
  let deferredPromise: Promise<boolean> | null = null;
  const listeners = new Set<(on: boolean) => void>();
  const announced: { t: number; seq: number; words: string }[] = [];
  let seq = 0;
  return {
    get enabled() { return enabled; },
    set enabled(v: boolean) { enabled = v; },
    announced,
    listeners,
    nextSeq() { return ++seq; },
    reset(initial = false) {
      enabled = initial;
      deferredPromise = null;
      listeners.clear();
      announced.length = 0;
      seq = 0;
    },
    deferInitial() {
      let resolve!: (v: boolean) => void;
      const p = new Promise<boolean>(r => { resolve = r; });
      deferredPromise = p;
      return {
        promise: p,
        resolve(v: boolean) { enabled = v; deferredPromise = null; resolve(v); },
      };
    },
    emit(on: boolean) {
      enabled = on;
      for (const fn of [...listeners]) fn(on);
    },
    isScreenReaderEnabled() {
      if (deferredPromise) return deferredPromise;
      return Promise.resolve(enabled);
    },
    addEventListener(event: string, fn: (on: boolean) => void) {
      if (event === 'screenReaderChanged') listeners.add(fn);
      return { remove: () => { listeners.delete(fn); } };
    },
    announceForAccessibility(words: string) {
      announced.push({ t: Date.now(), seq: ++seq, words });
    },
  };
});

vi.mock('react-native', async () => {
  const base = (await import('./helpers/song-3d-mounted')).reactNative;
  return {
    ...base,
    AccessibilityInfo: {
      isScreenReaderEnabled: () => a11y.isScreenReaderEnabled(),
      addEventListener: (event: string, fn: (on: boolean) => void) => a11y.addEventListener(event, fn),
      announceForAccessibility: (words: string) => a11y.announceForAccessibility(words),
    },
  };
});
vi.mock('react-native-svg', async () => (await import('./helpers/song-3d-mounted')).svg);
vi.mock('../src/components/Text', async () => (await import('./helpers/song-3d-mounted')).text);
vi.mock('../src/components/motion', async () => (await import('./helpers/song-3d-mounted')).motion);
// Real `src/components/screenReader.ts` is NOT mocked: useScreenReader and announce run against AccessibilityInfo above.
vi.mock('../src/islander/active', async () => (await import('./helpers/song-3d-mounted')).islander);
vi.mock('../src/ui/fonts', async () => (await import('./helpers/song-3d-mounted')).fonts);
vi.mock('../src/arcade/kit3d/GLStage', async () => (await import('./helpers/song-3d-mounted')).glStage);
vi.mock('expo-haptics', async () => (await import('./helpers/song-3d-mounted')).haptics);
vi.mock('../src/components/feel', async original => (await import('./helpers/song-3d-mounted')).feelModule(original as () => Promise<object>));
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));

const { Song3DBoard } = await import('../src/arcade/games/shell-song/play/Board3D');
const { Song3DRun } = await import('../src/arcade/games/shell-song/play/run');
const { announcementBetween, joinAnnouncements, SONG3D_CLEARED_TITLE, song3DHeartsLeftLine, song3DListenLine, song3DNextShellLine, song3DPictureLabel, song3DResultLine } =
  await import('../src/arcade/games/shell-song/play/a11y');
const { announce } = await import('../src/components/screenReader');
const { song3DLevel, song3DRules } = await import('../src/arcade/games/shell-song/song/levels3d');
const { SONG3D_SHELLS } = await import('../src/arcade/games/shell-song/song/shells');
const { createSong3DEngine, song3DReduce } = await import('../src/arcade/games/shell-song/song/engine');
const { createSong3DWordEngine } = await import('../src/arcade/games/shell-song/song/soundWord');
const { SONG3D_READER_JOINED_REST_MS, SONG3D_READER_REST_MS } = await import('../src/arcade/games/shell-song/song/timing');
const { songGameSounds } = await import('../src/arcade/games/shell-song/play/tones');

const W11 = song3DLevel('w1-1');
const W31 = song3DLevel('w3-1');
const LEARN1 = song3DLevel('learn-1');
const PHONE = { width: 393, height: 759 };
const WORD = 'cat';
const POOL = ['cat', 'dog', 'sun', 'hat', 'cup'] as const;

type BoardSound = { t: number; seq: number; key: string; haptic: boolean };

type MountedBoard = {
  tree: ReactTestRenderer;
  audio: FakeAudio;
  sounds: BoardSound[];
  ends: ArcadeFixedResult[];
  results: [ArcadeResult, boolean | undefined][];
  narration: { t: number; seq: number; key?: string; kind: 'play' | 'stop' }[];
  update(next: Partial<Props>): void;
  unmount(): void;
};
type Props = { level: ArcadeLevel | 'endless'; seed: number; helper: boolean; active: boolean; width: number; height: number };

let mounted: MountedBoard | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', reader: false, reduced: false, fontScale: 1, nunito: true, felt: [], gl: null });
  a11y.reset(false);
});
afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mountReal(p: Partial<Props> & { level: ArcadeLevel | 'endless' }, settings = { sound: true, effects: true, voices: true, automatic: false }) {
  const audio = await fakeAudio({ sound: settings.sound, effects: settings.effects, feel: k => { runtime.felt.push(k); } });
  const narration: MountedBoard['narration'] = [];
  const say = Object.assign((key: string, automatic = false) => {
    if (!settings.sound || !settings.voices || (automatic && !settings.automatic)) return false;
    narration.push({ t: Date.now(), seq: a11y.nextSeq(), key, kind: 'play' });
    return true;
  }, { stop: () => narration.push({ t: Date.now(), seq: a11y.nextSeq(), kind: 'stop' }) });
  const sounds: BoardSound[] = [];
  const origTone = audio.tone;
  const wrappedTone = Object.assign(
    (key: string, haptic = true) => {
      sounds.push({ t: Date.now(), seq: a11y.nextSeq(), key, haptic });
      return origTone(key, haptic);
    },
    {
      play: (key: string, o: { haptic?: boolean } = {}) => {
        sounds.push({ t: Date.now(), seq: a11y.nextSeq(), key, haptic: o.haptic !== false });
        return origTone.play?.(key, o);
      },
      hold: (key: string, o: { haptic?: boolean } = {}) => {
        sounds.push({ t: Date.now(), seq: a11y.nextSeq(), key, haptic: o.haptic !== false });
        return origTone.hold?.(key, o);
      },
      hush: (keys: readonly string[]) => origTone.hush?.(keys),
    },
  ) as typeof origTone;
  const ends: ArcadeFixedResult[] = [];
  const results: [ArcadeResult, boolean | undefined][] = [];
  let props: Props = { seed: 0, helper: false, active: true, ...PHONE, ...p };
  const el = () => (
    <Song3DBoard
      {...props}
      outfit="island"
      onTone={wrappedTone}
      onSay={say}
      onEnd={f => { ends.push(f); }}
      onResult={(r, h) => { results.push([r, h]); }}
      clock={fakeClock}
    />
  );
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(el());
    for (let i = 0; i < 4; i++) await Promise.resolve();
  });
  measureText(tree);
  mounted = {
    tree, audio, sounds, ends, results, narration,
    update(next) {
      props = { ...props, ...next };
      audio.setActive(props.active);
      act(() => tree.update(el()));
      if (next.width !== undefined || next.height !== undefined) measureArena(tree, props);
    },
    unmount() { act(() => tree.unmount()); },
  };
  return mounted;
}

const one = (id: string) => hostsById(mounted!.tree, id)[0];
const has = (id: string) => hostsById(mounted!.tree, id).length > 0;
function frame(): Song3DStageFrame {
  return mounted!.tree.root.findAll(n => typeof n.props.read === 'function' && n.props.layout)[0].props.read();
}
const lit = () => frame().shells?.findIndex(s => s?.light === 'lit') ?? -1;
const phase = () => frame().phase;
const pass = (ms: number) => act(async () => { await wait(ms); });

describe('SS1.20 on the mounted board', () => {
  const tap = (slot: number) => act(() => one(`song3d-reader-shell-${slot}`).props.onPress());
  const word = LEARN1.word!;
  const phoneme = (slot: number) => `arcade-phoneme-${word[slot]}`;

  it.each([false, true])('speaks on request regardless of automatic narration (%s) and finishes by reader taps', async automatic => {
    a11y.enabled = true;
    const board = await mountReal({ level: LEARN1 }, { sound: true, effects: true, voices: true, automatic });
    const started = Date.now();
    await pass(2399);
    expect(board.narration).toEqual([]);
    await pass(1);
    expect(lit()).toBe(0);
    expect(board.narration.at(-1)).toMatchObject({ key: phoneme(0), t: started + 2400 });
    await pass(1899);
    expect(lit()).toBe(0);
    await pass(1);
    expect(lit()).toBe(-1);
    await pass(1299);
    expect(board.narration).toHaveLength(1);
    await pass(1 + 2 * 3200);
    expect(board.narration.filter(e => e.kind === 'play').map(e => e.key)).toEqual([0, 1, 2].map(phoneme));
    expect(board.narration[1]).toMatchObject({ kind: 'stop', t: started + 5600 });
    expect(lit()).toBe(-1);
    expect(has('song3d-hearts')).toBe(false);
    expect(has('song3d-replay-glow')).toBe(false);
    expect([0, 1, 2].map(slot => one(`song3d-reader-shell-${slot}`).props.accessibilityLabel)).toEqual(word.split(''));
    expect(spoken()).toEqual(['Listen, 3 sounds', 'Your turn']);

    const tapped = Date.now();
    tap(2);
    expect(board.narration.at(-1)).toMatchObject({ key: phoneme(2), t: tapped });
    expect(runtime.felt).toEqual(['tap']);
    expect(songGameSounds.tones['song3d-say-tap']).toBeUndefined();
    expect(board.audio.log.find(e => e.key === 'song3d-say-tap')).toBeUndefined();
    await pass(149);
    expect(board.narration.at(-1)?.kind).toBe('play');
    await pass(1);
    expect(board.narration.at(-1)).toMatchObject({ kind: 'stop', t: tapped + 150 });
    await pass(80);
    expect(board.audio.calls.at(-1)).toMatchObject({ key: 'song3d-hmm', t: tapped + 230 });
    await pass(250);
    expect(board.narration.at(-1)).toMatchObject({ key: phoneme(0), t: tapped + 480 });
    await pass(1899);
    expect(spoken()).toEqual(['Listen, 3 sounds', 'Your turn']);
    await pass(1);
    expect(spoken()).toEqual(['Listen, 3 sounds', 'Your turn', `Next: ${word[0]}`]);
    expect(a11y.announced.at(-1)).toMatchObject({ t: tapped + 2380 });
    expect(board.narration.at(-1)?.seq).toBeLessThan(a11y.announced.at(-1)!.seq);

    for (const slot of [0, 1, 2]) { tap(slot); await pass(310); }
    expect(one('song3d-button-hear-word').props.accessibilityLabel).toBe('Hear the blended word');
    expect(one('song3d-button-show-picture').props.accessibilityLabel).toBe('Help · show the picture');
    const pics = hostsById(board.tree, /^song3d-picture-\d$/);
    expect(pics).toHaveLength(3);
    const picture = pics.find(n => n.props.accessibilityLabel === song3DPictureLabel(word));
    expect(picture).toBeDefined();
    act(() => picture!.props.onPress());
    await pass(1200);
    expect(board.results).toEqual([[expect.objectContaining({ stars: 3, score: 130, detail: '1 song · 0 slips' }), false]]);
    for (const line of a11y.announced) {
      const previousAudio = board.narration.filter(e => e.seq < line.seq).at(-1);
      expect(previousAudio?.kind).not.toBe('play');
    }
  });

  it.each([
    { sound: false, effects: true, voices: true, automatic: false },
    { sound: true, effects: true, voices: false, automatic: false },
    { sound: true, effects: false, voices: true, automatic: false },
  ])('gates audio and tap haptics for %o', async settings => {
    a11y.enabled = true;
    const board = await mountReal({ level: LEARN1 }, settings);
    await pass(12_000);
    const at = Date.now();
    tap(2);
    await pass(150);
    expect(runtime.felt).toEqual(settings.sound && settings.effects ? ['tap'] : []);
    expect(board.narration.some(e => e.kind === 'play')).toBe(settings.sound && settings.voices);
    if (!settings.voices) {
      expect(board.audio.calls).toContainEqual({ key: 'song3d-voice-2', t: at, via: 'hold', haptic: true });
      expect(board.audio.releases).toContainEqual({ key: 'song3d-voice-2', t: at + 150, fade: 80 });
    }
    if (!settings.sound || !settings.effects) expect(board.audio.log).toEqual([]);
    await pass(2230);
    expect(a11y.announced.at(-1)).toMatchObject({ t: at + 2380, words: `Next: ${word[0]}` });
    if (!settings.voices) expect(board.audio.releases).toContainEqual({ key: 'song3d-voice-0', t: at + 2300, fade: 80 });
  });

  it('samples the late reader value at the start of each Replay rest', async () => {
    const late = a11y.deferInitial();
    const board = await mountReal({ level: LEARN1 });
    const started = Date.now();
    await pass(100);
    await act(async () => { late.resolve(true); });
    expect(spoken()).toEqual(['Listen, 3 sounds']);
    await pass(11900);
    expect(board.narration[0]).toMatchObject({ t: started + 2400 });
    const startReplay = Date.now();
    act(() => one('song3d-button-replay').props.onPress());
    await pass(100);
    act(() => a11y.emit(false));
    await pass(1699);
    expect(phase()).toBe('rest');
    await pass(1 + 9600);
    expect(board.narration).toContainEqual(expect.objectContaining({ t: startReplay + 1800, key: phoneme(0) }));
    const replayWithoutReader = Date.now();
    act(() => one('song3d-button-replay').props.onPress());
    await pass(100);
    act(() => a11y.emit(true));
    await pass(399);
    expect(phase()).toBe('rest');
    await pass(1);
    expect(board.narration).toContainEqual(expect.objectContaining({ t: replayWithoutReader + 500, key: phoneme(0) }));
  });
});

/** Watches playback, asserting ZERO VoiceOver announcements fire while Mina is playing. */
async function watchQuietPlayback(): Promise<number[]> {
  const seen: number[] = [];
  let last = -1;
  for (let t = 0; t < 20_000 && phase() !== 'turn'; t += 10) {
    const beforeCount = a11y.announced.length;
    const wasPlaying = phase() === 'playback';
    const l = lit();
    if (wasPlaying && l >= 0 && l !== last) seen.push(l);
    last = l;
    await pass(10);
    if (wasPlaying && phase() === 'playback') {
      expect(a11y.announced.slice(beforeCount), 'no announcement during playback').toEqual([]);
    }
  }
  expect(phase()).toBe('turn');
  return seen;
}

const pressReaderShell = (slot: number) => act(() => { one(`song3d-reader-shell-${slot}`).props.onPress(); });
const pressButton = (name: string) => act(() => { one(`song3d-button-${name}`).props.onPress(); });
const spoken = () => a11y.announced.map(a => a.words);

/** B1 invariant: no two VoiceOver announcements ever share a timestamp (iOS would drop the first). */
function expectNoSharedTimestamps() {
  for (let i = 1; i < a11y.announced.length; i++) {
    expect(
      a11y.announced[i].t,
      `announcement "${a11y.announced[i].words}" shared timestamp ${a11y.announced[i].t} with "${a11y.announced[i - 1].words}"`,
    ).toBeGreaterThan(a11y.announced[i - 1].t);
  }
}

/** Whether a spoken line is a joined two-part announcement (2.4 s lead) vs a single line (1.8 s lead). */
function expectedLeadMs(words: string): number {
  const joined = (words.includes('Song ') && words.includes('Listen,'))
    || (words.includes('Not that one.') && words.includes('left.'))
    || (words.includes("Let's play it together") && words.includes('Next:'));
  return joined ? SONG3D_READER_JOINED_REST_MS : SONG3D_READER_REST_MS;
}

/** Short feedback cues exempt from the note lead-time rule (lead ruling: speech never covers a note; these are short feedback sounds). */
const EXEMPT_FEEDBACK_SOUNDS: ReadonlySet<string> = new Set(['song3d-wave', 'song3d-sweep', 'song3d-hum', 'song3d-hmm']);
const isChildTapNote = (s: BoardSound) => s.haptic && s.key.startsWith('song3d-voice-');

/**
 * B2 invariant (compared strictly by time `s.t >= ann.t`, never by sequence number):
 * With a screen reader on, every non-exempt sound the board plays at or after an announcement
 * starts at least 1,800 ms later, or 2,400 ms later for a joined two-part line.
 * Only `EXEMPT_FEEDBACK_SOUNDS` (`song3d-wave`, `song3d-sweep`, `song3d-hum`, `song3d-hmm`) and
 * the child's own tap notes are exempt.
 */
function expectBoardLeadTimes(sounds: readonly BoardSound[]) {
  const boardNotes = sounds.filter(s => !EXEMPT_FEEDBACK_SOUNDS.has(s.key) && !isChildTapNote(s));
  for (const ann of a11y.announced) {
    const next = boardNotes.find(s => s.t >= ann.t);
    if (!next) continue;
    const need = expectedLeadMs(ann.words);
    expect(
      next.t - ann.t,
      `sound ${next.key} started ${next.t - ann.t} ms after "${ann.words}" (need >= ${need} ms)`,
    ).toBeGreaterThanOrEqual(need);
  }
}

describe('VoiceOver end-to-end play by accessibility taps alone (W1-1)', () => {
  it('finishes W1-1 through screen-reader buttons and Replay only at a child\'s pace, asserting every announcement in order with zero speech during playback, no shared timestamps (B1), and time-based B2 lead times', async () => {
    a11y.enabled = true;
    await mountReal({ level: W11, seed: 0 });
    expect(has('song3d-touch')).toBe(false);
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(3);
    expect(spoken()).toEqual(['Listen, 2 notes']);

    // Song 1 plays with zero announcements during playback, then "Your turn".
    const song1 = await watchQuietPlayback();
    expect(song1).toHaveLength(2);
    expect(spoken()).toEqual(['Listen, 2 notes', 'Your turn']);

    // Use Replay button at child's pace (350 ms): announces "Listen, 2 notes", waits 1.8 s, plays quietly, then "Your turn".
    await pass(350);
    pressButton('replay');
    expect(spoken().at(-1)).toBe('Listen, 2 notes');
    const replayed = await watchQuietPlayback();
    expect(replayed).toEqual(song1);
    expect(spoken()).toEqual(['Listen, 2 notes', 'Your turn', 'Listen, 2 notes', 'Your turn']);

    // Tap Song 1 at child's pace (350 ms between taps); last tap coalesces wave + rest into ONE joined line (B1).
    await pass(350);
    for (const s of song1) {
      pressReaderShell(s);
      await pass(350);
    }
    expect(spoken()).toEqual([
      'Listen, 2 notes',
      'Your turn',
      'Listen, 2 notes',
      'Your turn',
      'Song 1 of 2 done. Listen, 3 notes',
    ]);

    // Song 2 (last song): waits 2.4 s after the joined line, plays quietly, "Your turn", then finish at child's pace.
    const song2 = await watchQuietPlayback();
    expect(song2).toHaveLength(3);
    await pass(350);
    for (const s of song2) {
      pressReaderShell(s);
      await pass(350);
    }
    // Wait through the 1.2 s calm ending until the result opens.
    await pass(1300);

    // Lead note (a): last song NEVER announces "Song 2 of 2 done", and wave never sounds with sweep.
    expect(spoken()).toEqual([
      'Listen, 2 notes',
      'Your turn',
      'Listen, 2 notes',
      'Your turn',
      'Song 1 of 2 done. Listen, 3 notes',
      'Your turn',
      'A song worth sharing, 3 stars',
    ]);
    expectNoSharedTimestamps();
    expectBoardLeadTimes(mounted!.sounds);
    expect(mounted!.audio.calls.filter(c => c.key === 'song3d-wave')).toHaveLength(1);
    expect(mounted!.audio.calls.filter(c => c.key === 'song3d-sweep')).toHaveLength(1);
    expect(mounted!.results).toHaveLength(1);
    expect(mounted!.results[0][0]).toMatchObject({ cleared: true, stars: 3, outcome: 'cleared', facts: { replays: 1 } });
  });

  it('announces slips, the guide ("Let\'s play it together" + "Next: <shell name>" before each tap), and 1-star result at a child\'s pace with B1 and time-based B2 invariants', async () => {
    a11y.enabled = true;
    await mountReal({ level: W11, seed: 0 });
    const song1 = await watchQuietPlayback();

    // First slip at child's pace (400 ms) -> "Not that one. Listen again." (1.8 s lead before right-shell show).
    await pass(400);
    pressReaderShell((song1[0] + 1) % 3);
    expect(spoken().at(-1)).toBe('Not that one. Listen again.');
    await watchQuietPlayback();
    expect(spoken().at(-1)).toBe('Your turn');

    // Second slip at child's pace (400 ms) -> "Not that one. Listen again.", slower replay, then guide starts.
    await pass(400);
    pressReaderShell((song1[0] + 1) % 3);
    expect(spoken().at(-1)).toBe('Not that one. Listen again.');
    await watchQuietPlayback();
    expect(spoken().at(-1)).toBe(`Let's play it together. Next: ${SONG3D_SHELLS[song1[0]].shell}`);

    // Wrong tap while guided does nothing and does not repeat announcement.
    const countBeforeWrong = a11y.announced.length;
    await pass(350);
    pressReaderShell((song1[0] + 1) % 3);
    await pass(350);
    expect(a11y.announced.length).toBe(countBeforeWrong);

    // First right guided tap at child's pace announces the next shell's name.
    pressReaderShell(song1[0]);
    expect(spoken().at(-1)).toBe(`Next: ${SONG3D_SHELLS[song1[1]].shell}`);
    await pass(400);

    // Second right guided tap finishes Song 1 with one joined line (B1) and 2.4 s lead before Song 2 (B2).
    pressReaderShell(song1[1]);
    await pass(350);
    expect(spoken().at(-1)).toBe('Song 1 of 2 done. Listen, 3 notes');

    // Song 2 starts unguided ("Your turn") and finishes at child's pace with 1 star (singular!).
    const song2 = await watchQuietPlayback();
    expect(spoken().at(-1)).toBe('Your turn');
    await pass(400);
    for (const s of song2) {
      pressReaderShell(s);
      await pass(350);
    }
    await pass(1300);
    expect(spoken().at(-1)).toBe('A song worth sharing, 1 star');
    expectNoSharedTimestamps();
    expectBoardLeadTimes(mounted!.sounds);
    expect(mounted!.results[0][0]).toMatchObject({ cleared: true, stars: 1 });
    expect(mounted!.results[0][1]).toBe(true);
  });

  it('announces "Song 2 of 4 done" and 2 stars on a 4-song world level with 1 slip', async () => {
    a11y.enabled = true;
    await mountReal({ level: W31, seed: 0 });
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(5);

    // Song 1 with 1 slip -> 2 stars at finish.
    let song = await watchQuietPlayback();
    await pass(200);
    pressReaderShell((song[0] + 1) % 5);
    expect(spoken().at(-1)).toBe('Not that one. Listen again.');
    song = await watchQuietPlayback();
    await pass(200);
    for (const s of song) { pressReaderShell(s); await pass(250); }
    expect(spoken().at(-1)).toBe('Song 1 of 4 done. Listen, 3 notes');

    // Song 2 clean -> "Song 2 of 4 done. Listen, 4 notes".
    song = await watchQuietPlayback();
    await pass(200);
    for (const s of song) { pressReaderShell(s); await pass(250); }
    expect(spoken().at(-1)).toBe('Song 2 of 4 done. Listen, 4 notes');

    // Song 3 clean -> "Song 3 of 4 done. Listen, 5 notes".
    song = await watchQuietPlayback();
    await pass(200);
    for (const s of song) { pressReaderShell(s); await pass(250); }
    expect(spoken().at(-1)).toBe('Song 3 of 4 done. Listen, 5 notes');

    // Song 4 (last) clean -> result "A song worth sharing, 2 stars" (no "Song 4 of 4 done").
    song = await watchQuietPlayback();
    await pass(200);
    for (const s of song) { pressReaderShell(s); await pass(250); }
    await pass(1300);
    expect(spoken().some(s => s.includes('Song 4 of 4 done'))).toBe(false);
    expect(spoken().at(-1)).toBe('A song worth sharing, 2 stars');
    expectNoSharedTimestamps();
    expectBoardLeadTimes(mounted!.sounds);
  });
});

describe('Free Play VoiceOver announcements', () => {
  it('announces "2 hearts left", singular "1 heart left", and "So close!" when out of hearts at a child\'s pace, with B1 and time-based B2 invariants', async () => {
    a11y.enabled = true;
    await mountReal({ level: 'endless', seed: 5 });
    expect(spoken()).toEqual(['Listen, 2 notes']);

    // Slip 1 (3 -> 2 hearts) at child's pace (400 ms): joined two-part line -> 2.4 s before right-shell show.
    let song = await watchQuietPlayback();
    await pass(400);
    pressReaderShell((song[0] + 1) % 4);
    expect(spoken().at(-1)).toBe('Not that one. 2 hearts left. Listen again.');

    // Slip 2 (2 -> 1 heart: singular "1 heart left", never "1 hearts left"): joined two-part line -> 2.4 s before right-shell show.
    song = await watchQuietPlayback();
    await pass(400);
    pressReaderShell((song[0] + 1) % 4);
    expect(spoken().at(-1)).toBe('Not that one. 1 heart left. Listen again.');
    expect(spoken().some(s => s.includes('1 hearts left'))).toBe(false);

    // Slip 3 (1 -> 0 hearts -> 1.8 s before right-shell show -> calm ending -> "So close!")
    song = await watchQuietPlayback();
    await pass(400);
    pressReaderShell((song[0] + 1) % 4);
    expect(spoken().at(-1)).toBe('Not that one.');
    await pass(5000);
    expect(spoken().at(-1)).toBe('So close!');
    expectNoSharedTimestamps();
    expectBoardLeadTimes(mounted!.sounds);
    expect(mounted!.results[0][0]).toMatchObject({ cleared: false, outcome: 'game-over' });
  });

  it('announces "A lovely place to stop" when Finish is tapped in Free Play', async () => {
    a11y.enabled = true;
    await mountReal({ level: 'endless', seed: 5 });
    await watchQuietPlayback();
    await pass(200);
    pressButton('finish');
    expect(spoken().at(-1)).toBe('A lovely place to stop');
    expectNoSharedTimestamps();
    expect(mounted!.results[0][0]).toMatchObject({ cleared: false, outcome: 'stopped' });
  });
});

describe('B2 screen-reader rest and slip lead timings vs screen-reader-off invariance', () => {
  it('lengthens Replay (1.8 s), world next-song rest (2.4 s), Free Play next-song rest (1.8 s), Pause/rotate rests (1.8 s), and slip show (1.8 s / 2.4 s) ONLY while screenReader is on, keeping screenReader-off timings identical to today', () => {
    const runEngine = (rules: ReturnType<typeof song3DRules>, sr: boolean) => {
      let e = createSong3DEngine(rules, 913419405, { screenReader: sr });
      // Opening rest is always 2,400 ms.
      expect(e.stage).toMatchObject({ kind: 'rest', until: 2400 });
      e = song3DReduce(e, { type: 'step', ms: 3600 }).engine;
      expect(e.stage.kind).toBe('turn');

      // Replay rest: 1,800 ms with SR on, 500 ms with SR off.
      const replayStart = e.now;
      e = song3DReduce(e, { type: 'replay' }).engine;
      const replayMs = e.stage.kind === 'rest' ? e.stage.until - replayStart : -1;
      e = song3DReduce(e, { type: 'step', ms: replayMs + 1200 }).engine;
      expect(e.stage.kind).toBe('turn');

      // Rotate rest: 1,800 ms with SR on, 1,000 ms with SR off.
      const rotateStart = e.now;
      e = song3DReduce(e, { type: 'rotate' }).engine;
      const rotateMs = e.stage.kind === 'rest' ? e.stage.until - rotateStart : -1;
      e = song3DReduce(e, { type: 'step', ms: rotateMs + 1200 }).engine;
      expect(e.stage.kind).toBe('turn');

      // Slip timeline: hmm stays at +230 ms; right-shell show is 1,800 ms (world) / 2,400 ms (Free Play) with SR on, 480 ms with SR off.
      const slipAt = e.now;
      const wrong = (e.round.pattern[0] + 1) % rules.shells;
      let r = song3DReduce(e, { type: 'down', touches: [{ id: 1, shell: wrong }] });
      r = song3DReduce(r.engine, { type: 'step', ms: 230 });
      expect(r.events.find(ev => ev.kind === 'hmm')?.at).toBe(slipAt + 230);
      // Toggling screenReader mid-slip must NOT mutate the running slip's show time.
      let slipMid = song3DReduce(r.engine, { type: 'screen-reader', on: !sr }).engine;
      slipMid = song3DReduce(slipMid, { type: 'screen-reader', on: sr }).engine;
      const showStep = song3DReduce(slipMid, { type: 'step', ms: 3000 });
      const showOnset = showStep.events.find(ev => ev.kind === 'onset' && ev.by === 'song')!;
      const showMs = showOnset.at - slipAt;

      // Finish Song 1 cleanly to measure next-song rest.
      let clean = createSong3DEngine(rules, 913419405, { screenReader: sr });
      clean = song3DReduce(clean, { type: 'step', ms: 3600 }).engine;
      for (let i = 0; i < clean.round.pattern.length; i++) {
        const s = clean.round.pattern[i];
        clean = song3DReduce(clean, { type: 'down', touches: [{ id: 10 + i, shell: s }] }).engine;
        clean = song3DReduce(clean, { type: 'up', ids: [10 + i] }).engine;
        if (clean.stage.kind === 'turn') clean = song3DReduce(clean, { type: 'step', ms: 60 }).engine;
      }
      const nextRestMs = clean.stage.kind === 'rest' ? clean.stage.until - clean.now : -1;
      return { replayMs, rotateMs, showMs, nextRestMs };
    };

    expect(runEngine(song3DRules(W11), false)).toEqual({ replayMs: 500, rotateMs: 1000, showMs: 480, nextRestMs: 1000 });
    expect(runEngine(song3DRules(W11), true)).toEqual({ replayMs: 1800, rotateMs: 1800, showMs: 1800, nextRestMs: 2400 });
    expect(runEngine(song3DRules('endless'), false)).toEqual({ replayMs: 500, rotateMs: 1000, showMs: 480, nextRestMs: 1000 });
    expect(runEngine(song3DRules('endless'), true)).toEqual({ replayMs: 1800, rotateMs: 1800, showMs: 2400, nextRestMs: 1800 });
    expect(joinAnnouncements(['Song 1 of 2 done', 'Listen, 3 notes'])).toBe('Song 1 of 2 done. Listen, 3 notes');
    expect(SONG3D_CLEARED_TITLE).toBe('A song worth sharing');
  });

  it('S1 (turn during a level next-song rest): with screen reader on, a turn 100 ms after Song 1 finishes restarts the 2.4 s lead and re-says the joined line; with reader off, turn stays 1.0 s', async () => {
    a11y.enabled = true;
    await mountReal({ level: W11, seed: 0 });
    const song1 = await watchQuietPlayback();
    await pass(350);
    pressReaderShell(song1[0]);
    await pass(350);
    const tapAt = Date.now();
    pressReaderShell(song1[1]);
    expect(spoken().at(-1)).toBe('Song 1 of 2 done. Listen, 3 notes');

    // Screen turns 100 ms into Song 2's 2.4 s joined rest.
    await pass(100);
    const turnAt = Date.now();
    mounted!.update({ width: 759, height: 393 });
    // Re-says the joined line so iOS never loses "Song 1 of 2 done".
    expect(spoken().at(-1)).toBe('Song 1 of 2 done. Listen, 3 notes');
    const song2 = await watchQuietPlayback();
    expect(song2).toHaveLength(3);
    const song2First = mounted!.sounds.find(s => s.t >= turnAt && !EXEMPT_FEEDBACK_SOUNDS.has(s.key) && !isChildTapNote(s))!;
    // Full 2.4 s from the turn (2.5 s after the tap).
    expect(song2First.t - turnAt).toBe(2400);
    expect(song2First.t - tapAt).toBe(2500);
    expectNoSharedTimestamps();
    expectBoardLeadTimes(mounted!.sounds);

    // With screen reader off, a turn 100 ms after Song 1 finishes still gives the original 1.0 s rest from the turn.
    let e = createSong3DEngine(song3DRules(W11), 913419405, { screenReader: false });
    e = song3DReduce(e, { type: 'step', ms: 3600 }).engine;
    for (let i = 0; i < e.round.pattern.length; i++) {
      const s = e.round.pattern[i];
      e = song3DReduce(e, { type: 'down', touches: [{ id: 50 + i, shell: s }] }).engine;
      e = song3DReduce(e, { type: 'up', ids: [50 + i] }).engine;
      if (e.stage.kind === 'turn') e = song3DReduce(e, { type: 'step', ms: 60 }).engine;
    }
    e = song3DReduce(e, { type: 'step', ms: 100 }).engine;
    const offTurnAt = e.now;
    const turned = song3DReduce(e, { type: 'rotate' });
    expect(turned.events.filter(ev => ev.kind === 'rest')).toEqual([{ kind: 'rest', at: offTurnAt, ms: 1000 }]);
    expect(turned.engine.stage).toMatchObject({ kind: 'rest', until: offTurnAt + 1000 });
  });

  it('N1 (late timer + Replay in one apply): batches sync() and input reduce so one announcement posts and Replay waits 1.8 s', async () => {
    const audio = await fakeAudio({ sound: true, feel: () => {} });
    // Manual clock whose `now()` jumps past the end of playback without firing the scheduled turn timer first.
    let now = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    let nextId = 1;
    const clock = {
      now: () => now,
      later: (fn: () => void, ms: number) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; },
      cancel: (id: unknown) => { timers.delete(id as number); },
    };
    const posted: { t: number; words: string }[] = [];
    const run = new Song3DRun(
      song3DRules(W11),
      913419405,
      { screenReader: true },
      audio.tone,
      { onAnnounce: words => { posted.push({ t: now, words }); } },
      clock,
    );
    run.setActive(true);
    expect(posted).toEqual([{ t: 0, words: 'Listen, 2 notes' }]);

    // Jump clock to 3,600 ms (exact end of Song 1 playback) WITHOUT running the turn timer yet, then press Replay.
    now = 3600;
    run.apply({ type: 'replay' });
    // Only ONE announcement at t=3600 ("Listen, 2 notes"), never two calls ("Your turn" + "Listen, 2 notes") at 3600.
    expect(posted).toEqual([
      { t: 0, words: 'Listen, 2 notes' },
      { t: 3600, words: 'Listen, 2 notes' },
    ]);
    // Replay waits the full 1.8 s lead (starts at 5,400 ms).
    expect(run.engine.stage).toMatchObject({ kind: 'rest', until: 5400, why: 'replay' });
    run.dispose();
  });
});

describe('Lead notes (a) and (b) and Sound a Word rest-reading rule at the a11y/run level', () => {
  it('review 3 nit 1: a superseded "Your turn" is dropped whenever any line follows it in the same burst', async () => {
    const { coalesceAnnouncements } = await import('../src/arcade/games/shell-song/play/a11y');
    // A late turn timer flushed right before a wrong tap: the child hears only what happened.
    expect(coalesceAnnouncements(['Your turn', 'Not that one. Listen again.'])).toBe('Not that one. Listen again.');
    // ...and right before Replay (N1).
    expect(coalesceAnnouncements(['Your turn', 'Listen, 3 notes'])).toBe('Listen, 3 notes');
    // "Your turn" on its own, or last in a burst, is kept.
    expect(coalesceAnnouncements(['Your turn'])).toBe('Your turn');
    expect(coalesceAnnouncements(['Listen, 3 notes', 'Your turn'])).toMatch(/Your turn$/);
  });

  it('Lead note (a): suppresses "Song N of M done" when wave and end(cleared) arrive in the same batch', () => {
    const base = createSong3DEngine(song3DRules(W11), 913419405);
    const cleared = { ...base, round: { ...base.round, song: 1, phase: 'cleared' as const }, stage: { kind: 'ended' as const } };
    const line = announcementBetween(base, cleared, [
      { kind: 'wave', at: 5000 },
      { kind: 'end', at: 5000, phase: 'cleared' },
    ]);
    expect(line).toBe('A song worth sharing, 3 stars');
    expect(line).not.toContain('Song');
    expect(song3DHeartsLeftLine(1)).toBe('1 heart left');
    expect(song3DHeartsLeftLine(2)).toBe('2 hearts left');
    expect(song3DNextShellLine(0)).toBe('Next: striped turban');
    expect(song3DPictureLabel('cat')).toBe('Word picture: cat');
    expect(song3DResultLine(cleared, 'cleared')).toBe('A song worth sharing, 3 stars');
    expect(song3DListenLine(createSong3DWordEngine(WORD, POOL, 1))).toBe('Listen, 3 sounds');
  });

  it('Lead note (b): Sound a Word turn + cue in one tick announces ONLY "Next: <letter>", never "Your turn", and nothing during the 1,900 ms lit shell', async () => {
    const audio = await fakeAudio({ sound: true, feel: () => {} });
    const engine = createSong3DWordEngine(WORD, POOL, 1, { screenReader: true });
    const run = Song3DRun.fromEngine(engine, audio.tone, { onAnnounce: announce }, fakeClock);
    run.setActive(true);
    expect(spoken()).toEqual(['Listen, 3 sounds']);

    // Advance through the 2.4 s opening rest and all 3 sounds (3 × 3,200 ms = 9,600 ms): zero announcements during playback.
    for (let t = 0; t < 2400 + 9590; t += 100) {
      await wait(100);
      if (run.engine.stage.kind === 'play') expect(spoken()).toEqual(['Listen, 3 sounds']);
    }
    await wait(20);
    expect(run.engine.stage.kind).toBe('turn');
    expect(spoken()).toEqual(['Listen, 3 sounds', 'Your turn']);

    // Out-of-order tap (shell 2 when shell 0 'c' is expected).
    run.apply({ type: 'down', touches: [{ id: 1, shell: 2 }] });
    run.apply({ type: 'up', ids: [1] });
    expect(run.engine.stage.kind).toBe('prompt');

    // Through 0..480 ms and the entire 1,900 ms lit shell (up to 2,379 ms), nothing is announced.
    await wait(2379);
    expect(run.engine.stage.kind).toBe('prompt');
    expect(spoken()).toEqual(['Listen, 3 sounds', 'Your turn']);

    // At 2,380 ms, engine emits `turn` and `cue` ("Next: c") in the SAME tick.
    const logBefore = run.log.length;
    await wait(1);
    const tickEvents = run.log.slice(logBefore);
    expect(tickEvents.map(e => e.kind)).toEqual(['fade', 'dark', 'turn', 'cue']);
    expect(run.engine.stage.kind).toBe('turn');
    // ONLY "Next: c" is announced — NEVER "Your turn" as well!
    expect(spoken()).toEqual(['Listen, 3 sounds', 'Your turn', 'Next: c']);

    // Finish the word and pick the right picture -> 3 stars.
    for (let i = 0; i < 3; i++) {
      run.apply({ type: 'down', touches: [{ id: 10 + i, shell: i }] });
      await wait(60);
      run.apply({ type: 'up', ids: [10 + i] });
      await wait(240);
    }
    expect(run.engine.stage.kind).toBe('picture');
    run.apply({ type: 'picture', word: WORD });
    await wait(1200);
    expect(spoken().at(-1)).toBe('A song worth sharing, 3 stars');
    run.dispose();
  });

  it('rest-reading rule: flipping screen-reader during a Sound a Word rest keeps the running rest length and applies the new value on the next rest', async () => {
    const audio = await fakeAudio({ sound: true, feel: () => {} });
    const run = Song3DRun.fromEngine(createSong3DWordEngine(WORD, POOL, 1, { screenReader: false }), audio.tone, { onAnnounce: announce }, fakeClock);
    run.setActive(true);
    // Reach first turn (2,400 + 9,600 = 12,000 ms).
    await wait(12_000);
    expect(run.engine.stage.kind).toBe('turn');

    // 1. Start Replay with screenReader = false -> 500 ms rest. Flip ON at +100 ms -> running rest stays 500 ms!
    const t1 = Date.now();
    run.apply({ type: 'replay' });
    await wait(100);
    run.apply({ type: 'screen-reader', on: true });
    await wait(399);
    expect(run.engine.stage.kind).toBe('rest');
    await wait(1);
    expect(run.engine.stage.kind).toBe('play');
    expect(Date.now() - t1).toBe(500);

    // Finish playback -> back to turn.
    await wait(9600);
    expect(run.engine.stage.kind).toBe('turn');

    // 2. Next Replay starts with screenReader = true -> 1,800 ms rest! Flip OFF at +100 ms -> running rest stays 1,800 ms!
    const t2 = Date.now();
    run.apply({ type: 'replay' });
    expect(spoken().at(-1)).toBe('Listen, 3 sounds');
    await wait(100);
    run.apply({ type: 'screen-reader', on: false });
    await wait(1699);
    expect(run.engine.stage.kind).toBe('rest');
    await wait(1);
    expect(run.engine.stage.kind).toBe('play');
    expect(Date.now() - t2).toBe(1800);

    // 3. Pause mid-playback -> resume starts with screenReader = false -> 1,000 ms rest.
    run.setActive(false);
    await wait(500);
    const t3 = Date.now();
    run.setActive(true);
    await wait(999);
    expect(run.engine.stage.kind).toBe('rest');
    await wait(1);
    expect(run.engine.stage.kind).toBe('play');
    expect(Date.now() - t3).toBe(1000);

    // 4. Pause mid-playback, flip screenReader ON while paused -> resume starts with 1,800 ms rest!
    run.setActive(false);
    run.apply({ type: 'screen-reader', on: true });
    const t4 = Date.now();
    run.setActive(true);
    await wait(1799);
    expect(run.engine.stage.kind).toBe('rest');
    await wait(1);
    expect(run.engine.stage.kind).toBe('play');
    expect(Date.now() - t4).toBe(1800);
    run.dispose();
  });
});

describe('real useScreenReader() hook resolving late and toggling live via screenReaderChanged', () => {
  it.each([
    ['w2-1', 4, 3], ['w3-1', 5, 4], ['w3-5', 6, 4], ['w4-1', 6, 4], ['w5-1', 6, 3], ['w6-8', 6, 5],
  ] as const)('finishes %s through %i labelled reader buttons with Reduce Motion', async (id, count, rounds) => {
    const labels = ['striped turban, diamond', 'auger spire, square', 'sundial shell, star', 'helmet conch, crescent', 'top shell, triangle', 'spotted cowrie, circle'];
    runtime.reduced = true;
    await mountReal({ level: song3DLevel(id), seed: 0 });
    expect(has('song3d-touch')).toBe(true);
    await pass(2450);
    expect(phase()).toBe('playback');
    act(() => a11y.emit(true));
    expect(has('song3d-touch')).toBe(false);
    const buttons = hostsById(mounted!.tree, /^song3d-reader-shell-/);
    expect(buttons.map(b => b.props.accessibilityLabel)).toEqual(labels.slice(0, count).map((label, i) => `Shell ${i + 1} of ${count}, ${label}`));
    expect(buttons.map(rectOf)).toEqual(frame().layout.shells.map(s => s.area));
    // The reader can disconnect and reconnect mid-song without resetting it or mounting both touch paths.
    act(() => a11y.emit(false));
    expect(has('song3d-touch')).toBe(true);
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(0);
    act(() => a11y.emit(true));
    expect(has('song3d-touch')).toBe(false);

    for (let song = 0; song < rounds; song++) {
      const notes = await watchQuietPlayback();
      await pass(200);
      for (const slot of notes) {
        pressReaderShell(slot);
        expect(lit()).toBe(slot);
        expect(frame().reducedMotion).toBe(true);
        expect(frame().reach).toBeNull();
        await pass(300);
      }
    }
    await pass(1300);
    expect(spoken().at(-1)).toBe('A song worth sharing, 3 stars');
    expect(mounted!.results).toHaveLength(1);
    expect(mounted!.results[0][0]).toMatchObject({ cleared: true, stars: 3 });
  });

  it('starts false, resolves true 30 ms later during opening rest, announces "Listen, 2 notes" once, swaps cleanly, and keeps exact timings', async () => {
    const initial = a11y.deferInitial();
    await mountReal({ level: W11, seed: 0 });
    // Before isScreenReaderEnabled resolves: surface is mounted, buttons are not, nothing announced yet.
    expect(has('song3d-touch')).toBe(true);
    expect(has('song3d-reader-shell-0')).toBe(false);
    expect(spoken()).toEqual([]);

    await pass(30);
    await act(async () => {
      initial.resolve(true);
      for (let i = 0; i < 4; i++) await Promise.resolve();
    });
    // Swapped immediately: surface unmounted, buttons mounted, opening "Listen, 2 notes" announced once.
    expect(has('song3d-touch')).toBe(false);
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(3);
    expect(spoken()).toEqual(['Listen, 2 notes']);

    // Song 1 still starts at exact 2,400 ms (2,370 ms remaining).
    await pass(2369);
    expect(phase()).toBe('rest');
    await pass(1);
    expect(phase()).toBe('playback');

    // Flip off and back on via screenReaderChanged mid-playback: never mounts both, announces nothing during playback.
    await pass(100);
    act(() => { a11y.emit(false); });
    expect(has('song3d-touch')).toBe(true);
    expect(has('song3d-reader-shell-0')).toBe(false);
    await pass(100);
    act(() => { a11y.emit(true); });
    expect(has('song3d-touch')).toBe(false);
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(3);
    expect(spoken()).toEqual(['Listen, 2 notes']);

    // Playback ends -> "Your turn".
    const song1 = await watchQuietPlayback();
    expect(spoken()).toEqual(['Listen, 2 notes', 'Your turn']);

    // Single activation per button tap, playing once for 180 ms.
    const from = Date.now();
    pressReaderShell(song1[0]);
    await pass(300);
    const voice = mounted!.audio.calls.filter(c => c.t >= from && c.key.startsWith('song3d-voice-'));
    expect(voice.map(c => c.key)).toEqual([`song3d-voice-${song1[0]}`]);
    const rel = mounted!.audio.releases.find(r => r.t >= from)!;
    expect(rel.t - from).toBe(180);
  });

  it('when engine transitions directly into playback, announcementBetween never emits a line even if events contain noise', () => {
    const base = createSong3DEngine(song3DRules(W11), 913419405);
    const { engine: playing, events } = song3DReduce(base, { type: 'step', ms: 2400 });
    expect(playing.stage.kind).toBe('play');
    expect(announcementBetween(base, playing, events)).toBe('');
    // Even if a rest event were somehow present alongside play stage, nothing speaks during playback.
    expect(announcementBetween(base, playing, [...events, { kind: 'rest', at: 2400, ms: 1000 }])).toBe('');
  });

  it('keeps surface and reader shell rectangles aligned and never overlaps surface with buttons', async () => {
    a11y.enabled = true;
    await mountReal({ level: W11, seed: 0 });
    expect(has('song3d-touch')).toBe(false);
    const rects = hostsById(mounted!.tree, /^song3d-reader-shell-/).map(rectOf);
    expect(rects).toEqual(frame().layout.shells.map(s => s.area));
  });
});
