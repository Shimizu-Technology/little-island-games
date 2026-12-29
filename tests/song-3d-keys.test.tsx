/**
 * SS1.13 (issue #612): Web keyboard controls for 3D Shell Song (`1`–`6` shells by slot, `R` replay, `P` pause,
 * and `1`–`3` Sound a Word picture map; spec line 929).
 *
 * Tests both the pure key map (`play/keys.ts`) and full end-to-end runs on the mounted `Song3DBoard` driven
 * strictly by web `window` keyboard events: W1-1, Free Play, and a sample of Worlds 2–6 including 4-, 5-, and
 * 6-shell rows.
 */
import { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wait } from './helpers/song-3d-audio';
import { measureText, mountBoard, runtime, type Mounted } from './helpers/song-3d-mounted';
import type { Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';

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
vi.mock('../src/arcade/games/shell-song/play/Surface', () => import('../src/arcade/games/shell-song/play/Surface.web'));

const { handleSong3DKey, song3DKey, Song3DKeyPresses } = await import('../src/arcade/games/shell-song/play/keys');
const { song3DLevel } = await import('../src/arcade/games/shell-song/song/levels3d');
const { createSong3DWordEngine } = await import('../src/arcade/games/shell-song/song/soundWord');
const { Song3DRun } = await import('../src/arcade/games/shell-song/play/run');
const { fakeAudio, fakeClock } = await import('./helpers/song-3d-audio');

const WEB = { width: 900, height: 500 };

/** Minimal window event bus for testing real `window.addEventListener` wiring in Node. */
function fakeWindow() {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const win = {
    addEventListener(type: string, fn: (e: unknown) => void) {
      let set = listeners.get(type);
      if (!set) { set = new Set(); listeners.set(type, set); }
      set.add(fn);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string, event: Record<string, unknown> = {}) {
      let prevented = false;
      const e = { type, key: '', code: '', repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { prevented = true; }, ...event };
      for (const fn of [...(listeners.get(type) ?? [])]) fn(e);
      return prevented;
    },
  };
  return win;
}

let win: ReturnType<typeof fakeWindow>;
let board: Mounted | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  Object.assign(runtime, { os: 'web', reader: false, reduced: false, fontScale: 1, nunito: true, felt: [], gl: null });
  win = fakeWindow();
  vi.stubGlobal('window', win);
});
afterEach(() => {
  board?.unmount();
  board = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(p: Partial<Parameters<typeof mountBoard>[0]> & { level: Parameters<typeof mountBoard>[0]['level'] }) {
  board = await mountBoard({ seed: 0, ...WEB, ...p }, true);
  measureText(board.tree);
  return board;
}

function frame(): Song3DStageFrame {
  return board!.tree.root.findAll(n => typeof n.props.read === 'function' && n.props.layout)[0].props.read();
}
const lit = () => frame().shells?.findIndex(s => s?.light === 'lit') ?? -1;
const phase = () => frame().phase;
const pass = (ms: number) => act(async () => { await wait(ms); });

async function watchSong(): Promise<number[]> {
  const seen: number[] = [];
  let last = -1;
  for (let t = 0; t < 25_000 && phase() !== 'turn'; t += 10) {
    const l = lit();
    if (phase() === 'playback' && l >= 0 && l !== last) seen.push(l);
    last = l;
    await pass(10);
  }
  expect(phase()).toBe('turn');
  return seen;
}

function keyDown(digitOrKey: string, extra: Record<string, unknown> = {}) {
  const isDigit = /^[1-6]$/.test(digitOrKey);
  const code = isDigit ? `Digit${digitOrKey}` : digitOrKey.toLowerCase() === 'r' ? 'KeyR' : digitOrKey.toLowerCase() === 'p' ? 'KeyP' : '';
  let prevented = false;
  act(() => { prevented = win.dispatch('keydown', { key: digitOrKey, code, ...extra }); });
  return prevented;
}
function keyUp(digitOrKey: string, extra: Record<string, unknown> = {}) {
  const isDigit = /^[1-6]$/.test(digitOrKey);
  const code = isDigit ? `Digit${digitOrKey}` : '';
  let prevented = false;
  act(() => { prevented = win.dispatch('keyup', { key: digitOrKey, code, ...extra }); });
  return prevented;
}
async function pressShellKey(slot: number, hold = 200, gap = 120) {
  const k = String(slot + 1);
  expect(keyDown(k)).toBe(true);
  await pass(hold);
  expect(keyUp(k)).toBe(true);
  await pass(gap);
}
const voiceCalls = (from = 0) => board!.audio.calls.filter(c => c.t >= from && c.key.startsWith('song3d-voice-'));

describe('pure key map (play/keys.ts)', () => {
  it('maps 1–6 (top row, numpad, or key-only) up to shell count, ignoring slots past the row shell count', () => {
    for (const shells of [3, 4, 5, 6]) {
      for (let d = 1; d <= 6; d++) {
        const expected = d <= shells ? { kind: 'shell', slot: d - 1 } : null;
        expect(song3DKey({ key: String(d), code: `Digit${d}` }, { shells }), `Digit${d} on ${shells}`).toEqual(expected);
        expect(song3DKey({ key: String(d), code: `Numpad${d}` }, { shells }), `Numpad${d} on ${shells}`).toEqual(expected);
        expect(song3DKey({ key: String(d), code: '' }, { shells }), `key ${d} on ${shells}`).toEqual(expected);
      }
      expect(song3DKey({ key: '7', code: 'Digit7' }, { shells })).toBeNull();
      expect(song3DKey({ key: '0', code: 'Digit0' }, { shells })).toBeNull();
      expect(song3DKey({ key: 'r', code: 'KeyR' }, { shells })).toEqual({ kind: 'replay' });
      expect(song3DKey({ key: 'R', code: 'KeyR' }, { shells })).toEqual({ kind: 'replay' });
      expect(song3DKey({ key: 'p', code: 'KeyP' }, { shells })).toEqual({ kind: 'pause' });
      expect(song3DKey({ key: 'P', code: 'KeyP' }, { shells })).toEqual({ kind: 'pause' });
    }
  });

  it('maps 1–3 to Sound a Word pictures on the picture screen, ignoring 4–6 and R, and drives the Sound a Word engine', async () => {
    for (let d = 1; d <= 3; d++) {
      expect(song3DKey({ key: String(d), code: `Digit${d}` }, { shells: 3, picture: true })).toEqual({ kind: 'picture', index: d - 1 });
    }
    for (const d of [4, 5, 6]) {
      expect(song3DKey({ key: String(d), code: `Digit${d}` }, { shells: 3, picture: true })).toBeNull();
    }
    expect(song3DKey({ key: 'r', code: 'KeyR' }, { shells: 3, picture: true })).toBeNull();
    expect(song3DKey({ key: 'p', code: 'KeyP' }, { shells: 3, picture: true })).toEqual({ kind: 'pause' });

    // Drive a real Sound a Word engine on the picture screen via handleSong3DKey.
    const audio = await fakeAudio({ sound: true, feel: () => {} });
    const run = Song3DRun.fromEngine(createSong3DWordEngine('cat', ['cat', 'dog', 'sun'], 7), audio.tone, {}, fakeClock);
    run.setActive(true);
    await wait(2400 + 9600);
    for (let i = 0; i < 3; i++) {
      run.apply({ type: 'down', touches: [{ id: i + 1, shell: i }] });
      await wait(60);
      run.apply({ type: 'up', ids: [i + 1] });
      await wait(240);
    }
    expect(run.engine.stage.kind).toBe('picture');
    const rightIndex = run.engine.word!.choices.indexOf('cat');
    const presses = new Song3DKeyPresses();
    const handled = handleSong3DKey(run, presses, undefined, {
      type: 'keydown', key: String(rightIndex + 1), code: `Digit${rightIndex + 1}`,
      repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {},
    });
    expect(handled).toBe(true);
    await wait(1200);
    expect(run.engine.round.phase).toBe('cleared');
    run.dispose();
  });

  it('ignores browser shortcuts (ctrl/meta/alt) and text fields, while keyup always releases a held key', () => {
    const applied: unknown[] = [];
    const target = {
      engine: { round: { rules: { shells: 4 } }, stage: { kind: 'turn' }, word: null } as unknown as Parameters<typeof handleSong3DKey>[0]['engine'],
      apply: (i: unknown) => { applied.push(i); },
    };
    const presses = new Song3DKeyPresses();
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(handleSong3DKey(target, presses, undefined, {
        type: 'keydown', key: '1', code: 'Digit1', repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}, ...mod,
      })).toBe(false);
    }
    const textTarget = { closest: (sel: string) => (sel.includes('input') ? {} : null) };
    expect(handleSong3DKey(target, presses, undefined, {
      type: 'keydown', key: '1', code: 'Digit1', repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: textTarget, preventDefault() {},
    })).toBe(false);
    expect(applied).toEqual([]);

    // Hold key 1 outside input, then release with target inside input -> still releases!
    expect(handleSong3DKey(target, presses, undefined, {
      type: 'keydown', key: '1', code: 'Digit1', repeat: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {},
    })).toBe(true);
    expect(handleSong3DKey(target, presses, undefined, {
      type: 'keyup', key: '1', code: 'Digit1', repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: textTarget, preventDefault() {},
    })).toBe(true);
    expect(applied.map(a => (a as { type: string }).type)).toEqual(['down', 'up']);
  });
});

describe('mounted Song3DBoard driven by web keyboard alone', () => {
  it('plays W1-1 end to end by keys 1–3, R replay, and P pause; ignores 4–6 and held key-repeat', async () => {
    let pauses = 0;
    await mount({ level: song3DLevel('w1-1'), seed: 0, onPause: () => { pauses++; } });

    const song1 = await watchSong();
    // Keys 4, 5, 6 past 3 shells do nothing (not prevented, no sound, no slip).
    const beforeOut = Date.now();
    for (const k of ['4', '5', '6']) {
      expect(keyDown(k)).toBe(false);
      expect(keyUp(k)).toBe(false);
    }
    expect(voiceCalls(beforeOut)).toEqual([]);

    // R replays the song.
    expect(keyDown('r')).toBe(true);
    expect(keyDown('r', { repeat: true })).toBe(true);
    const replayed = await watchSong();
    expect(replayed).toEqual(song1);

    // P calls onPause; while inactive, keys do nothing; resuming continues.
    expect(keyDown('p')).toBe(true);
    expect(pauses).toBe(1);
    board!.update({ active: false });
    const whilePaused = Date.now();
    expect(keyDown('1')).toBe(false);
    expect(voiceCalls(whilePaused)).toEqual([]);
    board!.update({ active: true });
    expect(phase()).toBe('turn');

    // Held key-repeat NEVER plays a shell twice, and sustain holds until keyup!
    const holdStart = Date.now();
    const k0 = String(song1[0] + 1);
    expect(keyDown(k0)).toBe(true);
    await pass(120);
    expect(keyDown(k0, { repeat: true })).toBe(true);
    await pass(120);
    expect(keyDown(k0, { repeat: true })).toBe(true);
    await pass(160);
    expect(voiceCalls(holdStart)).toHaveLength(1);
    // Still lit and sustained at 400 ms before keyup!
    expect(lit()).toBe(song1[0]);
    expect(keyUp(k0)).toBe(true);
    expect(board!.audio.releases.some(r => r.t === holdStart + 400 && r.key === `song3d-voice-${song1[0]}`)).toBe(true);
    await pass(150);

    // Finish Song 1, then play Song 2 end to end by keys alone.
    for (const s of song1.slice(1)) await pressShellKey(s);
    const song2 = await watchSong();
    for (const s of song2) await pressShellKey(s);
    await pass(1300);

    expect(board!.results).toHaveLength(1);
    expect(board!.results[0][0]).toMatchObject({ cleared: true, stars: 3, outcome: 'cleared', facts: { replays: 1 } });
  });

  it('plays Free Play end to end by keys 1–4, R, P (ignoring 5–6) through multiple songs to game-over', async () => {
    let pauses = 0;
    await mount({ level: 'endless', seed: 5, onPause: () => { pauses++; } });

    // Play 2 songs cleanly by keys 1–4.
    for (let round = 0; round < 2; round++) {
      const song = await watchSong();
      expect(keyDown('5')).toBe(false);
      expect(keyDown('6')).toBe(false);
      if (round === 0) {
        expect(keyDown('p')).toBe(true);
        expect(pauses).toBe(1);
      }
      for (const s of song) await pressShellKey(s);
    }
    // Spend all 3 hearts by wrong keys -> reaches Free Play game-over end.
    for (let slip = 0; slip < 3; slip++) {
      const song = await watchSong();
      await pressShellKey((song[0] + 1) % 4, 200, 0);
    }
    await pass(4000);
    expect(board!.results).toHaveLength(1);
    expect(board!.results[0][0]).toMatchObject({ cleared: false, outcome: 'game-over', score: 50 });
  });

  it.each([
    ['w2-1', 4],
    ['w3-1', 5],
    ['w3-5', 6],
    ['w4-1', 6],
    ['w5-1', 6],
    ['w6-1', 6],
  ] as const)('plays %s (%d shells) end to end by web keys alone', async (id, shells) => {
    const pause = vi.fn();
    await mount({ level: song3DLevel(id), seed: 0, onPause: pause });
    const opening = await watchSong();
    expect(keyDown('p')).toBe(true);
    expect(pause).toHaveBeenCalledOnce();
    expect(keyDown('r')).toBe(true);
    const usedSlots = new Set<number>();
    let first = true;
    while (!board!.results.length) {
      const song = await watchSong();
      if (first) { expect(song).toEqual(opening); first = false; }
      // Every key past `shells` does nothing.
      for (let extra = shells + 1; extra <= 6; extra++) expect(keyDown(String(extra))).toBe(false);
      for (const s of song) {
        usedSlots.add(s);
        await pressShellKey(s);
      }
      if (board!.ends.length > 0) await pass(1300);
    }
    expect(board!.results).toHaveLength(1);
    expect(board!.results[0][0]).toMatchObject({ cleared: true, stars: 3, outcome: 'cleared', facts: { replays: 1 } });
    // Longest song in Worlds 2–6 uses at least 4 distinct slots (and 5 or 6 on 5/6-shell rows).
    expect(usedSlots.size).toBeGreaterThanOrEqual(Math.min(shells, 4));
  });
});
