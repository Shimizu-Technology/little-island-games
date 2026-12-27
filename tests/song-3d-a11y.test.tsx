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
import { hostsById, measureText, rectOf, runtime } from './helpers/song-3d-mounted';
import type { Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';
import type { ArcadeFixedResult } from '../src/arcade/plays';
import type { ArcadeLevel, ArcadeResult } from '../src/arcade/types';

const a11y = vi.hoisted(() => {
  let enabled = false;
  let deferredPromise: Promise<boolean> | null = null;
  const listeners = new Set<(on: boolean) => void>();
  const announced: { t: number; words: string }[] = [];
  return {
    get enabled() { return enabled; },
    set enabled(v: boolean) { enabled = v; },
    announced,
    listeners,
    reset(initial = false) {
      enabled = initial;
      deferredPromise = null;
      listeners.clear();
      announced.length = 0;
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
      announced.push({ t: Date.now(), words });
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
const { announcementBetween, song3DHeartsLeftLine, song3DListenLine, song3DNextShellLine, song3DPictureLabel, song3DResultLine } =
  await import('../src/arcade/games/shell-song/play/a11y');
const { announce } = await import('../src/components/screenReader');
const { song3DLevel, song3DRules } = await import('../src/arcade/games/shell-song/song/levels3d');
const { SONG3D_SHELLS } = await import('../src/arcade/games/shell-song/song/shells');
const { createSong3DEngine, song3DReduce } = await import('../src/arcade/games/shell-song/song/engine');
const { createSong3DWordEngine } = await import('../src/arcade/games/shell-song/song/soundWord');

const W11 = song3DLevel('w1-1');
const W31 = song3DLevel('w3-1');
const LEARN1 = song3DLevel('learn-1');
const PHONE = { width: 393, height: 759 };
const WORD = 'cat';
const POOL = ['cat', 'dog', 'sun', 'hat', 'cup'] as const;

type MountedBoard = {
  tree: ReactTestRenderer;
  audio: FakeAudio;
  ends: ArcadeFixedResult[];
  results: [ArcadeResult, boolean | undefined][];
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

async function mountReal(p: Partial<Props> & { level: ArcadeLevel | 'endless' }) {
  const audio = await fakeAudio({ sound: true, feel: k => { runtime.felt.push(k); } });
  const ends: ArcadeFixedResult[] = [];
  const results: [ArcadeResult, boolean | undefined][] = [];
  let props: Props = { seed: 0, helper: false, active: true, ...PHONE, ...p };
  const el = () => (
    <Song3DBoard
      {...props}
      outfit="island"
      onTone={audio.tone}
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
    tree, audio, ends, results,
    update(next) { props = { ...props, ...next }; audio.setActive(props.active); act(() => tree.update(el())); },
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

describe('VoiceOver end-to-end play by accessibility taps alone (W1-1)', () => {
  it('finishes W1-1 through screen-reader buttons and Replay only, asserting every announcement in order with zero speech during playback', async () => {
    a11y.enabled = true;
    await mountReal({ level: W11, seed: 0 });
    expect(has('song3d-touch')).toBe(false);
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(3);
    expect(spoken()).toEqual(['Listen, 2 notes']);

    // Song 1 plays with zero announcements during playback, then "Your turn".
    const song1 = await watchQuietPlayback();
    expect(song1).toHaveLength(2);
    expect(spoken()).toEqual(['Listen, 2 notes', 'Your turn']);

    // Use Replay button: announces "Listen, 2 notes", plays quietly, then "Your turn".
    pressButton('replay');
    expect(spoken().at(-1)).toBe('Listen, 2 notes');
    const replayed = await watchQuietPlayback();
    expect(replayed).toEqual(song1);
    expect(spoken()).toEqual(['Listen, 2 notes', 'Your turn', 'Listen, 2 notes', 'Your turn']);

    // Tap Song 1 through screen-reader shell buttons only.
    for (const s of song1) {
      pressReaderShell(s);
      await pass(250);
    }
    expect(spoken()).toEqual([
      'Listen, 2 notes',
      'Your turn',
      'Listen, 2 notes',
      'Your turn',
      'Song 1 of 2 done',
      'Listen, 3 notes',
    ]);

    // Song 2 (last song): plays quietly, "Your turn", then finish by screen-reader buttons.
    const song2 = await watchQuietPlayback();
    expect(song2).toHaveLength(3);
    for (const s of song2) {
      pressReaderShell(s);
      await pass(250);
    }
    // Wait through the 1.2 s calm ending until the result opens.
    await pass(1300);

    // Lead note (a): last song NEVER announces "Song 2 of 2 done", and wave never sounds with sweep.
    expect(spoken()).toEqual([
      'Listen, 2 notes',
      'Your turn',
      'Listen, 2 notes',
      'Your turn',
      'Song 1 of 2 done',
      'Listen, 3 notes',
      'Your turn',
      'A song worth sharing, 3 stars',
    ]);
    expect(mounted!.audio.calls.filter(c => c.key === 'song3d-wave')).toHaveLength(1);
    expect(mounted!.audio.calls.filter(c => c.key === 'song3d-sweep')).toHaveLength(1);
    expect(mounted!.results).toHaveLength(1);
    expect(mounted!.results[0][0]).toMatchObject({ cleared: true, stars: 3, outcome: 'cleared', facts: { replays: 1 } });
  });

  it('announces slips, the guide ("Let\'s play it together" + "Next: <shell name>" before each tap), and 1-star result in order', async () => {
    a11y.enabled = true;
    await mountReal({ level: W11, seed: 0 });
    const song1 = await watchQuietPlayback();

    // First slip -> "Not that one. Listen again."
    pressReaderShell((song1[0] + 1) % 3);
    expect(spoken().at(-1)).toBe('Not that one. Listen again.');
    await watchQuietPlayback();
    expect(spoken().at(-1)).toBe('Your turn');

    // Second slip -> "Not that one. Listen again.", slower replay, then guide starts.
    pressReaderShell((song1[0] + 1) % 3);
    expect(spoken().at(-1)).toBe('Not that one. Listen again.');
    await watchQuietPlayback();
    expect(spoken().at(-1)).toBe(`Let's play it together. Next: ${SONG3D_SHELLS[song1[0]].shell}`);

    // Wrong tap while guided does nothing and does not repeat announcement.
    const countBeforeWrong = a11y.announced.length;
    pressReaderShell((song1[0] + 1) % 3);
    await pass(200);
    expect(a11y.announced.length).toBe(countBeforeWrong);

    // First right guided tap announces the next shell's name.
    pressReaderShell(song1[0]);
    expect(spoken().at(-1)).toBe(`Next: ${SONG3D_SHELLS[song1[1]].shell}`);
    await pass(250);

    // Second right guided tap finishes Song 1.
    pressReaderShell(song1[1]);
    await pass(250);
    expect(spoken().slice(-2)).toEqual(['Song 1 of 2 done', 'Listen, 3 notes']);

    // Song 2 starts unguided ("Your turn") and finishes with 1 star (singular!).
    const song2 = await watchQuietPlayback();
    expect(spoken().at(-1)).toBe('Your turn');
    for (const s of song2) {
      pressReaderShell(s);
      await pass(250);
    }
    await pass(1300);
    expect(spoken().at(-1)).toBe('A song worth sharing, 1 star');
    expect(mounted!.results[0][0]).toMatchObject({ cleared: true, stars: 1 });
    expect(mounted!.results[0][1]).toBe(true);
  });

  it('announces "Song 2 of 4 done" and 2 stars on a 4-song world level with 1 slip', async () => {
    a11y.enabled = true;
    await mountReal({ level: W31, seed: 0 });
    expect(hostsById(mounted!.tree, /^song3d-reader-shell-/)).toHaveLength(5);

    // Song 1 with 1 slip -> 2 stars at finish.
    let song = await watchQuietPlayback();
    pressReaderShell((song[0] + 1) % 5);
    expect(spoken().at(-1)).toBe('Not that one. Listen again.');
    song = await watchQuietPlayback();
    for (const s of song) { pressReaderShell(s); await pass(250); }
    expect(spoken().slice(-2)).toEqual(['Song 1 of 4 done', 'Listen, 3 notes']);

    // Song 2 clean -> "Song 2 of 4 done".
    song = await watchQuietPlayback();
    for (const s of song) { pressReaderShell(s); await pass(250); }
    expect(spoken().slice(-2)).toEqual(['Song 2 of 4 done', 'Listen, 4 notes']);

    // Song 3 clean -> "Song 3 of 4 done".
    song = await watchQuietPlayback();
    for (const s of song) { pressReaderShell(s); await pass(250); }
    expect(spoken().slice(-2)).toEqual(['Song 3 of 4 done', 'Listen, 5 notes']);

    // Song 4 (last) clean -> result "A song worth sharing, 2 stars" (no "Song 4 of 4 done").
    song = await watchQuietPlayback();
    for (const s of song) { pressReaderShell(s); await pass(250); }
    await pass(1300);
    expect(spoken()).not.toContain('Song 4 of 4 done');
    expect(spoken().at(-1)).toBe('A song worth sharing, 2 stars');
  });
});

describe('Free Play VoiceOver announcements', () => {
  it('announces "2 hearts left", singular "1 heart left", and "So close!" when out of hearts', async () => {
    a11y.enabled = true;
    await mountReal({ level: 'endless', seed: 5 });
    expect(spoken()).toEqual(['Listen, 2 notes']);

    // Slip 1 (3 -> 2 hearts)
    let song = await watchQuietPlayback();
    pressReaderShell((song[0] + 1) % 4);
    expect(spoken().at(-1)).toBe('Not that one. Listen again. 2 hearts left.');

    // Slip 2 (2 -> 1 heart: singular "1 heart left", never "1 hearts left")
    song = await watchQuietPlayback();
    pressReaderShell((song[0] + 1) % 4);
    expect(spoken().at(-1)).toBe('Not that one. Listen again. 1 heart left.');
    expect(spoken().some(s => s.includes('1 hearts left'))).toBe(false);

    // Slip 3 (1 -> 0 hearts -> calm ending -> "So close!")
    song = await watchQuietPlayback();
    pressReaderShell((song[0] + 1) % 4);
    expect(spoken().at(-1)).toBe('Not that one.');
    await pass(4000);
    expect(spoken().at(-1)).toBe('So close!');
    expect(mounted!.results[0][0]).toMatchObject({ cleared: false, outcome: 'game-over' });
  });

  it('announces "A lovely place to stop" when Finish is tapped in Free Play', async () => {
    a11y.enabled = true;
    await mountReal({ level: 'endless', seed: 5 });
    await watchQuietPlayback();
    pressButton('finish');
    expect(spoken().at(-1)).toBe('A lovely place to stop');
    expect(mounted!.results[0][0]).toMatchObject({ cleared: false, outcome: 'stopped' });
  });
});

describe('Lead notes (a) and (b) and Sound a Word rest-reading rule at the a11y/run level', () => {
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

  it('Song3DBoard still refuses learn levels until SS1.20', async () => {
    const audio = await fakeAudio({ sound: true, feel: () => {} });
    expect(() => {
      act(() => {
        create(
          <Song3DBoard
            level={LEARN1}
            seed={0}
            helper={false}
            active
            outfit="island"
            onTone={audio.tone}
            onResult={() => {}}
            width={PHONE.width}
            height={PHONE.height}
            clock={fakeClock}
          />,
        );
      });
    }).toThrow(RangeError);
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
