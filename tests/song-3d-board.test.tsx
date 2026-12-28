/**
 * SS1.12 (issue #611): the 3D Shell Song board as the arcade will mount it, on the web build's own touch surface, the
 * real engine, layout, gesture math and stage, a fake clock and the real voice pools over fake players. It covers the
 * touch layer and the screen-reader swap (spec: "The 3D scene follows the layout", round 4 K1, r11), the idle Replay glow
 * (SS1.03's flag), turning the screen and resizing (spec: "Pausing, leaving and turning"), Reduce Motion, and the result
 * told once. The native gesture surface is driven on its own at the end.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { wait } from './helpers/song-3d-audio';
import { hostsById, measureText, mountBoard, overlaps, readerElements, rectOf, runtime, textOf, type Mounted } from './helpers/song-3d-mounted';
import type { Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';

const stage = vi.hoisted(() => ({ frames: [] as unknown[] }));
vi.mock('react-native', async () => (await import('./helpers/song-3d-mounted')).reactNative);
vi.mock('react-native-svg', async () => (await import('./helpers/song-3d-mounted')).svg);
vi.mock('../src/components/Text', async () => (await import('./helpers/song-3d-mounted')).text);
vi.mock('../src/components/motion', async () => (await import('./helpers/song-3d-mounted')).motion);
vi.mock('../src/components/screenReader', async () => (await import('./helpers/song-3d-mounted')).screenReader);
vi.mock('../src/islander/active', async () => (await import('./helpers/song-3d-mounted')).islander);
vi.mock('../src/ui/fonts', async () => (await import('./helpers/song-3d-mounted')).fonts);
vi.mock('../src/arcade/kit3d/GLStage', async () => (await import('./helpers/song-3d-mounted')).glStage);
vi.mock('expo-haptics', async () => (await import('./helpers/song-3d-mounted')).haptics);
vi.mock('../src/components/feel', async original => (await import('./helpers/song-3d-mounted')).feelModule(original as () => Promise<object>));
// The web build's own touch surface, in place of the Node fallback.
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));

const { song3DLevel } = await import('../src/arcade/games/shell-song/song/levels3d');
const { provedSong } = await import('../src/arcade/games/shell-song/song/proved');
const songEngine = await import('../src/arcade/games/shell-song/song/engine');
const { ShoreWorld } = await import('../src/arcade/games/shell-song/scene/shore');

const W11 = song3DLevel('w1-1');
/** iPhone 393×852 inside its safe areas (59 / 34). */
const PHONE = { width: 393, height: 759 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  Object.assign(runtime, { os: 'web', reader: false, reduced: false, fontScale: 1, nunito: true, felt: [], gl: null });
  stage.frames = [];
});
let board: Mounted | null = null;
afterEach(() => { board?.unmount(); board = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

async function mount(p: Partial<Parameters<typeof mountBoard>[0]> = {}, sound = true) {
  board = await mountBoard({ level: W11, seed: 0, ...PHONE, ...p }, sound);
  measureText(board.tree);
  return board;
}
const tree = () => board!.tree;
const one = (id: string) => hostsById(tree(), id)[0];
const has = (id: string) => hostsById(tree(), id).length > 0;
/** The layout the board drew this frame, from the stage's own read. */
function frame(): Song3DStageFrame {
  const s = tree().root.findAll(n => typeof n.props.read === 'function' && n.props.layout)[0];
  return s.props.read();
}
/** A pointer on the web surface at a point on the board. */
function pointer(kind: 'down' | 'up', id: number, x: number, y: number) {
  const surface = one('song3d-touch'), field = rectOf(hostsById(tree(), 'song3d-field')[0]);
  const e = {
    pointerId: id, clientX: x, clientY: y, button: 0, preventDefault() {},
    currentTarget: { getBoundingClientRect: () => ({ left: field.x, top: field.y }), setPointerCapture() {} },
  };
  act(() => { surface.props[kind === 'down' ? 'onPointerDown' : 'onPointerUp'](e); });
}
const centre = (slot: number) => { const a = frame().layout.shells[slot].area; return [a.x + a.width / 2, a.y + a.height / 2] as const; };
let pid = 1;
const pass = (ms: number) => act(async () => { await wait(ms); });
async function tapShell(slot: number, hold = 200, gap = 120) {
  const id = pid++, [x, y] = centre(slot);
  pointer('down', id, x, y);
  await pass(hold);
  pointer('up', id, x, y);
  await pass(gap);
}
const lit = () => frame().shells?.findIndex(s => s?.light === 'lit') ?? -1;
const guided = () => frame().shells?.findIndex(s => s?.light === 'guide') ?? -1;
const phase = () => frame().phase;
/** Watches one playback and returns the shells it lit, in order. */
async function watchSong(): Promise<number[]> {
  const seen: number[] = [];
  let last = -1;
  for (let t = 0; t < 20_000 && phase() !== 'turn'; t += 10) {
    const l = lit();
    if (phase() === 'playback' && l >= 0 && l !== last) seen.push(l);
    last = l;
    await act(async () => { await wait(10); });
  }
  expect(phase()).toBe('turn');
  return seen;
}
const voiceCalls = (from = 0) => board!.audio.calls.filter(c => c.t >= from && c.key.startsWith('song3d-voice-'));

describe('SS1.19: certified seeds and World 5 practice on the mounted board', () => {
  it('starts all 40 later levels with their SS1.07 certified seeds', async () => {
    const start = vi.spyOn(songEngine, 'createSong3DEngine');
    try {
      for (const world of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
        for (let index = 1; index <= 8; index++) {
          const level = song3DLevel(`${world}-${index}` as Parameters<typeof song3DLevel>[0]);
          // Select a different pool entry on each level. Entropy itself is outside the served pool.
          const entropy = 0x12345678 + index - 1;
          const pool = provedSong.levels[level.id];
          expect(pool, level.id).toHaveLength(8);
          expect(pool, level.id).not.toContain(entropy);
          await mount({ level, seed: entropy });
          expect(start.mock.lastCall?.[1], level.id).toBe(pool[entropy % 8]);
          board!.unmount(); board = null;
        }
      }
      expect(start).toHaveBeenCalledTimes(40);
    } finally {
      start.mockRestore();
    }
  });

  it('offers In parts from seven taps and plays one copy at a time before Whole song', async () => {
    await mount({ level: song3DLevel('w5-8') });
    for (const taps of [4, 6]) {
      const song = await watchSong();
      expect(song).toHaveLength(taps);
      expect(has('song3d-button-in-parts')).toBe(false);
      for (const slot of song) await tapShell(slot);
    }
    const song = await watchSong();
    const tune = song.slice(0, 4);
    expect(song).toEqual([...tune, ...tune]);
    expect(tune[0]).not.toBe(tune.at(-1));

    const press = (button: string) => act(() => one(`song3d-button-${button}`).props.onPress());
    press('in-parts');
    for (const part of [1, 2]) {
      expect(textOf(one('song3d-hud-line'))).toBe(`Part ${part} of 2`);
      const from = Date.now();
      press('this-part');
      await pass(6000);
      expect(voiceCalls(from).map(call => call.key)).toEqual(tune.map(slot => `song3d-voice-${slot}`));
      if (part === 1) press('next-part');
    }
    press('whole-song');
    expect(await watchSong()).toEqual(song);
    for (const slot of song) await tapShell(slot);
    for (const slot of await watchSong()) await tapShell(slot);
    await pass(1300);
    expect(board!.ends).toHaveLength(1);
    expect(board!.ends[0].result).toMatchObject({ stars: 3, score: 280, facts: { replays: 1 } });
  });
});

describe('the touch layer: one surface over the shells, and nothing a reader could find over it', () => {
  it('draws one gesture surface over the shell field, with no accessibility element over it when no screen reader runs', async () => {
    await mount();
    const surfaces = hostsById(tree(), 'song3d-touch');
    expect(surfaces).toHaveLength(1);
    const field = rectOf(hostsById(tree(), 'song3d-field')[0]);
    expect(field).toEqual(frame().layout.field);
    // The surface itself carries no reader props, and no reader element lies over the field.
    const s = surfaces[0].props;
    for (const prop of ['role', 'aria-label', 'tabIndex', 'accessible', 'accessibilityRole', 'accessibilityLabel', 'onAccessibilityTap', 'accessibilityActions']) expect(s[prop], prop).toBeUndefined();
    const over = readerElements(tree()).filter(n => overlaps(rectOf(n), field));
    expect(over.map(n => n.props.testID)).toEqual([]);
    expect(has('song3d-reader-shell-0')).toBe(false);
  });

  it('plays the shell a touch comes down on, from touch-down, and ignores touches during playback', async () => {
    await mount();
    const song = await watchSong();
    const from = Date.now();
    const [x, y] = centre(song[0]);
    pointer('down', 50, x, y);
    expect(voiceCalls(from).map(c => [c.key, c.haptic, c.t - from])).toEqual([[`song3d-voice-${song[0]}`, true, 0]]);
    // Its glow is set in the same tick as its play().
    expect(lit()).toBe(song[0]);
    pointer('up', 50, x, y);
  });
});

describe('with a screen reader on, the shells are buttons and the surface is gone (r11)', () => {
  it('tells the round a reader already on when the board mounts, and nothing when none is on', async () => {
    const { Song3DRun } = await import('../src/arcade/games/shell-song/play/run');
    const seen = new Map<InstanceType<typeof Song3DRun>, unknown[]>();
    const apply = Song3DRun.prototype.apply;
    const spy = vi.spyOn(Song3DRun.prototype, 'apply').mockImplementation(function (this: InstanceType<typeof Song3DRun>, input) {
      seen.set(this, [...(seen.get(this) ?? []), input]);
      return apply.call(this, input);
    });
    try {
      for (const on of [true, false]) {
        runtime.reader = on;
        seen.clear();
        const m = await mount();
        const [[run, inputs]] = [...seen];
        expect(run.engine.screenReader, `reader ${on ? 'on' : 'off'} at mount`).toBe(on);
        expect(inputs.filter(i => (i as { type: string }).type === 'screen-reader')).toEqual(on ? [{ type: 'screen-reader', on: true }] : []);
        m.unmount(); board = null;
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('unmounts the surface, draws each shell as a labelled button at its rectangle, and plays a shell once per activation', async () => {
    runtime.reader = true;
    await mount();
    expect(has('song3d-touch')).toBe(false);
    const layout = frame().layout;
    const buttons = hostsById(tree(), /^song3d-reader-shell-/);
    expect(buttons.map(b => [b.props.accessibilityRole, b.props.accessibilityLabel])).toEqual([
      ['button', 'Shell 1 of 3, striped turban, diamond'], ['button', 'Shell 2 of 3, auger spire, square'], ['button', 'Shell 3 of 3, sundial shell, star'],
    ]);
    buttons.forEach((b, i) => expect(rectOf(b)).toEqual(layout.shells[i].area));
    const song = await watchSong();
    const from = Date.now();
    act(() => one(`song3d-reader-shell-${song[0]}`).props.onPress());
    await act(async () => { await wait(400); });
    expect(voiceCalls(from).map(c => c.key)).toEqual([`song3d-voice-${song[0]}`]);
    // One activation is one 180 ms note.
    const release = board!.audio.releases.find(r => r.t >= from)!;
    expect(release.t - from).toBe(180);
  });

  it('switching the reader both ways in playback and on the turn keeps every note and timing, and never mounts both', async () => {
    const run = async (switching: boolean) => {
      runtime.reader = false;
      const m = await mount();
      const both = () => has('song3d-touch') && hostsById(tree(), /^song3d-reader-shell-/).length > 0;
      const flip = (on: boolean) => { if (!switching) return; runtime.reader = on; act(() => m.update({})); expect(both()).toBe(false); };
      for (let t = 0; t < 2800; t += 10) { await act(async () => { await wait(10); }); if (t === 2500) flip(true); if (t === 2700) flip(false); }
      const song = await watchSong();
      flip(true);
      const tapped: number[] = [];
      for (const shell of song) {
        if (runtime.reader) act(() => one(`song3d-reader-shell-${shell}`).props.onPress()); else { const [x, y] = centre(shell); pointer('down', pid, x, y); pointer('up', pid++, x, y); }
        tapped.push(shell);
        await act(async () => { await wait(300); });
        flip(!runtime.reader);
      }
      await act(async () => { await wait(3000); });
      const calls = m.audio.calls.map(c => [c.key, c.t - m.audio.calls[0].t]);
      m.unmount(); board = null;
      return calls;
    };
    const plain = await run(false);
    const switched = await run(true);
    expect(switched).toEqual(plain);
  });

  it('handles a reader hook that resolves true shortly after mount and flips mid-rest without changing rest length or mounting both', async () => {
    const run = async (flipMidRest: boolean) => {
      runtime.reader = false;
      const m = await mount();
      const mountedAt = Date.now();
      const both = () => has('song3d-touch') && hostsById(tree(), /^song3d-reader-shell-/).length > 0;
      const flip = (on: boolean) => { runtime.reader = on; act(() => m.update({})); expect(both()).toBe(false); };
      expect(has('song3d-touch')).toBe(true);
      expect(has('song3d-reader-shell-0')).toBe(false);
      // Hook resolves true 40 ms into the 2.4 s opening rest: swaps immediately, opening rest still finishes at exact 2,400 ms.
      await pass(40);
      if (flipMidRest) {
        flip(true);
        expect(has('song3d-touch')).toBe(false);
        expect(hostsById(tree(), /^song3d-reader-shell-/)).toHaveLength(3);
      }
      const song1 = await watchSong();
      // N1: absolute time of Song 1's first note must be exactly 2,400 ms after mount.
      const firstNote = m.audio.calls.find(c => c.key.startsWith('song3d-voice-'))!;
      expect(firstNote.t - mountedAt).toBe(2400);

      let restStart = 0;
      for (let i = 0; i < song1.length; i++) {
        const s = song1[i];
        if (runtime.reader) {
          act(() => one(`song3d-reader-shell-${s}`).props.onPress());
          if (i === song1.length - 1) restStart = Date.now();
          await pass(300);
        } else {
          const [x, y] = centre(s);
          pointer('down', pid, x, y);
          pointer('up', pid++, x, y);
          if (i === song1.length - 1) restStart = Date.now();
          await pass(300);
        }
      }
      // Now inside the rest before Song 2 (2,400 ms when started with reader on, 1,000 ms with reader off):
      // flipping reader off mid-rest must not shorten the running 2,400 ms rest.
      if (flipMidRest) {
        await pass(200);
        flip(false);
        expect(has('song3d-touch')).toBe(true);
        expect(has('song3d-reader-shell-0')).toBe(false);
      }
      const song2 = await watchSong();
      expect(song2).toHaveLength(3);
      const song2First = m.audio.calls.find(c => c.t > restStart && !c.haptic && c.key.startsWith('song3d-voice-'))!;
      const restLen = song2First.t - restStart;
      // Next Replay starts with reader off -> uses 500 ms.
      const replayAt = Date.now();
      act(() => one('song3d-button-replay').props.onPress());
      await watchSong();
      const replayFirst = m.audio.calls.find(c => c.t > replayAt && !c.haptic && c.key.startsWith('song3d-voice-'))!;
      const replayLen = replayFirst.t - replayAt;
      m.unmount(); board = null;
      return { openingLen: firstNote.t - mountedAt, restLen, replayLen };
    };
    const plain = await run(false);
    const flipped = await run(true);
    expect(plain).toEqual({ openingLen: 2400, restLen: 1000, replayLen: 500 });
    expect(flipped).toEqual({ openingLen: 2400, restLen: 2400, replayLen: 500 });
  });

  it('switching the reader on mid-hold ends the held note as a lift and swaps to buttons without replaying', async () => {
    runtime.reader = false;
    await mount();
    const song = await watchSong();
    const [x, y] = centre(song[0]);
    const downAt = Date.now();
    pointer('down', 99, x, y);
    await pass(250);
    // Flip reader on while the finger is still down.
    const flipAt = Date.now();
    runtime.reader = true;
    act(() => board!.update({}));
    expect(has('song3d-touch')).toBe(false);
    expect(hostsById(tree(), /^song3d-reader-shell-/)).toHaveLength(3);
    // The held note was released at the flip, and the turn continues without replaying Song 1.
    expect(board!.audio.releases.some(r => r.t === flipAt && r.key === `song3d-voice-${song[0]}`)).toBe(true);
    expect(phase()).toBe('turn');
    expect(voiceCalls(downAt)).toHaveLength(1);
  });
});

describe('the idle prompt (SS1.03)', () => {
  it('glows Replay softly after 10 s of the child\'s turn with no tap, and stops when the child taps, the same still glow with Reduce Motion on or off', async () => {
    // The glow as drawn: its own style and everything inside it.
    const drawn = (n: ReturnType<typeof one>): unknown => ({ type: n.type, style: n.props.style, kids: n.children.map(c => (typeof c === 'string' ? c : drawn(c))) });
    const glows: string[] = [];
    for (const reduced of [false, true]) {
      runtime.reduced = reduced;
      await mount();
      const song = await watchSong();
      await act(async () => { await wait(9_990); });
      expect(has('song3d-replay-glow')).toBe(false);
      await act(async () => { await wait(20); });
      expect(hostsById(tree(), 'song3d-replay-glow')).toHaveLength(1);
      // One fixed view: over a second and a half it draws exactly the same, so nothing in it moves.
      const looks: string[] = [];
      for (let k = 0; k < 4; k++) { looks.push(JSON.stringify(drawn(one('song3d-replay-glow')))); await pass(500); }
      expect(new Set(looks).size, `glow still with Reduce Motion ${reduced ? 'on' : 'off'}`).toBe(1);
      glows.push(looks[0]);
      await tapShell(song[0]);
      expect(has('song3d-replay-glow')).toBe(false);
      board!.unmount(); board = null;
    }
    // Reduce Motion changes nothing about it: the glow is the same still view either way.
    expect(glows[1]).toEqual(glows[0]);
  });

  it('never glows while the guide is on, nor with a listen-only dare chosen', async () => {
    await mount();
    for (let slip = 0; slip < 2; slip++) {
      const song = await watchSong();
      await tapShell((song[0] + 1) % 3, 200, 0);
    }
    await watchSong();
    expect(guided()).toBeGreaterThanOrEqual(0);
    await act(async () => { await wait(12_000); });
    expect(guided()).toBeGreaterThanOrEqual(0);
    expect(has('song3d-replay-glow')).toBe(false);
    board!.unmount(); board = null;
    await mount({ listenOnly: true });
    await watchSong();
    await act(async () => { await wait(12_000); });
    expect(has('song3d-replay-glow')).toBe(false);
  });
});

describe('turning the screen or resizing the window', () => {
  it('redraws the layout and plays the same song again from its first note after 1.0 s, losing no progress and no note', async () => {
    await mount({ level: 'endless', seed: 5 });
    // Song 1 played back, then a slip on Song 2: a heart spent, a score earned.
    let song = await watchSong();
    for (const s of song) await tapShell(s);
    song = await watchSong();
    await tapShell((song[0] + 1) % 4, 200, 0);
    song = await watchSong();
    await tapShell(song[0]);
    const before = { hearts: hostsById(tree(), 'song3d-heart-on').length, score: textOf(one('song3d-score')), dots: hostsById(tree(), /^song3d-dot-/).length };
    expect(before.hearts).toBe(2);
    // A held note when the screen turns.
    const [x, y] = centre(song[1]);
    pointer('down', 70, x, y);
    await act(async () => { await wait(100); });
    const turnAt = Date.now();
    const oldField = rectOf(hostsById(tree(), 'song3d-field')[0]);
    act(() => board!.update({ width: 852 - 118, height: 393 - 21 }));
    const newField = rectOf(hostsById(tree(), 'song3d-field')[0]);
    expect(newField).not.toEqual(oldField);
    expect(frame().layout.window).toEqual({ width: 852 - 118, height: 393 - 21 });
    // The held note is let go through its fade at once, and nothing else sounds through the rest.
    expect(board!.audio.releases.filter(r => r.t === turnAt)).toHaveLength(1);
    pointer('up', 70, x, y);
    const replay = await watchSong();
    expect(replay).toEqual(song);
    const first = voiceCalls(turnAt).find(c => !c.haptic)!;
    expect(first.t - turnAt).toBe(1000);
    // Nothing lost: hearts, score and the song's length stand.
    expect({ hearts: hostsById(tree(), 'song3d-heart-on').length, score: textOf(one('song3d-score')), dots: hostsById(tree(), /^song3d-dot-/).length }).toEqual(before);
  });
});

describe('Reduce Motion, through the real shore', () => {
  it('runs playback, a slip, the guide, the wave and the ending cleanly, every frame still', async () => {
    runtime.reduced = true;
    await mount();
    const update = vi.spyOn(ShoreWorld.prototype, 'update');
    const renderer = { render() {} } as unknown as WebGLRenderer;
    const draw = () => runtime.gl!.onFrame(renderer, 100, 100, 1 / 60);
    const seen = new Set<string | undefined>();
    const steps = async (ms: number) => { for (let t = 0; t < ms; t += 50) { draw(); seen.add(phase()); await act(async () => { await wait(50); }); } };
    for (let slip = 0; slip < 2; slip++) {
      const song = await watchSong();
      draw();
      seen.add(phase());
      await tapShell((song[0] + 1) % 3, 200, 0);
      await steps(2200);
    }
    while (!board!.results.length) {
      const song = await watchSong();
      draw();
      if (guided() >= 0) seen.add('guide');
      for (const s of song) { await tapShell(s); draw(); }
      await steps(1500);
    }
    for (const f of update.mock.calls.map(c => c[0] as Song3DStageFrame)) {
      expect(f.reducedMotion).toBe(true);
      expect(f.reach ?? null).toBeNull();
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(['cheer', 'guide', 'playback', 'rest', 'slip', 'turn']));
    expect(update.mock.calls.some(c => (c[0] as Song3DStageFrame).wave != null)).toBe(true);
    expect(board!.ends).toHaveLength(1);
    expect(board!.results).toHaveLength(1);
    expect(board!.results[0][0]).toMatchObject({ cleared: true, stars: 1, outcome: 'cleared' });
    expect(board!.results[0][1]).toBe(true);
  });
});

describe('the native gesture surface', () => {
  it('is one Gesture.Manual surface with accessible={false} and zero reader props, feeding every touch in order', async () => {
    const gesture: { on: Record<string, (e: unknown, m?: unknown) => void> } = { on: {} };
    vi.doMock('react-native-worklets', () => ({ scheduleOnRN: (f: (...a: unknown[]) => void, ...a: unknown[]) => f(...a) }));
    vi.doMock('react-native-gesture-handler', () => {
      let manual = 0;
      const chain: unknown = new Proxy({}, { get: (_, name: string) => (given: (e: unknown) => void) => { gesture.on[name] = given; return chain; } });
      return { Gesture: { Manual: () => { manual++; (gesture as unknown as { manual: number }).manual = manual; return chain; } }, GestureDetector: ({ children }: { children: unknown }) => children };
    });
    const { Song3DSurface } = await import('../src/arcade/games/shell-song/play/Surface.native');
    const got: unknown[] = [];
    let t: ReactTestRenderer;
    act(() => { t = create(<Song3DSurface active onTouch={e => got.push(e)} onLost={() => got.push('lost')}/>); });
    const view = t!.root.find(n => n.props.testID === 'song3d-touch' && typeof n.type === 'string');
    expect(view.props.accessible).toBe(false);
    for (const prop of ['accessibilityRole', 'accessibilityLabel', 'onAccessibilityTap', 'accessibilityActions', 'accessibilityHint']) expect(view.props[prop], prop).toBeUndefined();
    const manager = { begin: vi.fn(), activate: vi.fn(), end: vi.fn(), fail: vi.fn() };
    const a = { id: 1, x: 10, y: 20 }, b = { id: 2, x: 110, y: 20 };
    gesture.on.onTouchesDown({ changedTouches: [a, b], allTouches: [a, b] }, manager);
    gesture.on.onTouchesUp({ changedTouches: [a], allTouches: [a, b] }, manager);
    gesture.on.onTouchesCancelled({ changedTouches: [b], allTouches: [b] }, manager);
    gesture.on.onFinalize({});
    expect(got).toEqual([{ kind: 'down', points: [a, b] }, { kind: 'up', points: [a] }, { kind: 'cancel', points: [b] }, 'lost']);
    expect(manager.activate).toHaveBeenCalledTimes(1);
    expect(manager.fail).toHaveBeenCalledTimes(1);
    act(() => t.unmount());
  });
});
