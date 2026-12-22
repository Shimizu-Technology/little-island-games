/**
 * BB1.15 (issue #283): the 3D beach's nine offline sound cues and its haptics (spec-beach-ball: "Sound" and
 * "Haptics"). The cues come from the engine's own cues and state, every cue of a frame plays, the clips are
 * original procedural PCM in data URIs from scripts/art/beach-premium-sounds.mjs, and the arcade's player
 * loads them only behind BEACH_3D. Its haptics go through the same player, so sounds and haptics follow the
 * Sound and Game Sounds settings and an open sheet as every other game's do. With the switch empty the 2D game's tones are exactly what they were and the clips' module is never even loaded.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';

/** The arcade player requires the clips' module lazily; this counts each time it is really loaded. */
const loads = vi.hoisted(() => ({ generated: 0, clips: null as readonly string[] | null }));
await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  extensions['.wav'] = (m, path) => { m.exports = path; };
  // Metro resolves the player's require of the generated clips to its .ts file; Node here needs to be told how.
  extensions['.ts'] = (m, path) => {
    if (!path.endsWith('/beach-ball/play/effects.generated.ts')) throw new Error(`This test only loads the beach clips, not ${path}.`);
    loads.generated++;
    m.exports = { beachClips: loads.clips };
  };
});
type Player = { source: string; play: ReturnType<typeof vi.fn>; listeners: Set<(s: Record<string, unknown>) => void> };
const mock = vi.hoisted(() => ({ players: [] as Player[], impact: vi.fn((_: string) => Promise.resolve()), notification: vi.fn((_: string) => Promise.resolve()), selection: vi.fn(() => Promise.resolve()) }));
vi.mock('expo-audio', () => ({
  createAudioPlayer: (source: unknown) => {
    const player = {
      source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {}, play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(() => Promise.resolve()), remove: vi.fn(),
      listeners: new Set<(s: Record<string, unknown>) => void>(),
      addListener(_: string, fn: (s: Record<string, unknown>) => void) { this.listeners.add(fn); return { remove: () => this.listeners.delete(fn) }; },
    };
    mock.players.push(player);
    return player;
  },
  useAudioPlayer: () => ({ play() {}, pause() {}, loop: false, volume: 0 }),
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play() {}, stop() {} }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: mock.impact, notificationAsync: mock.notification, selectionAsync: mock.selection, ImpactFeedbackStyle: { Light: 'light', Soft: 'soft', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' } }));

const { useArcadeAudio } = await import('../src/arcade/audio');
// Importing the arcade's player loads no beach clip: they wait until a world plays the 3D beach.
const loadedOnImport = loads.generated;
const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
const { beachClips: CLIPS } = await import('../src/arcade/games/beach-ball/play/effects.generated');
loads.clips = CLIPS;
const sounds = await import('../src/arcade/games/beach-ball/play/sounds');
const { beachClips, beachFeel, beachHaptics, beachPaired, beachTone, BEACH_CLIPS, BEACH_CUES, BOING, CUSHION, FANFARE, FLICK, KNOCK, MATCH_POINT, POP, PUFF, RISING, SCORE } = sounds;
const { beachPlayStep, createBeachPlay } = await import('../src/arcade/games/beach-ball/play/engine');
const { ballAt } = await import('../src/arcade/games/beach-ball/play/shape');
const { arcadeFeel, feel } = await import('../src/components/feel');
type State = ReturnType<typeof createBeachPlay>;
type Event = Parameters<typeof beachClips>[2][number];

const FRAME = 1 / 60;
const live = (x: number, y: number, vx: number, vy: number) => ballAt(x, y, vx, vy, 0, 260, 0, null);
const goalBall = (scorer: 0 | 1, x = 180) => ballAt(x, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);
/** Plays `seconds` of frames and returns every frame's clips and haptics, in order. */
function play(start: State, seconds: number) {
  let s = start;
  const clips: number[] = [], feels: string[] = [], events: Event[] = [];
  for (let t = 0; t < seconds - 1e-9; t += FRAME) {
    const heard: Event[] = [], before = s;
    s = beachPlayStep(s, { type: 'tick' }, FRAME, heard);
    const frame = beachClips(before, s, heard), haptics = beachHaptics(frame);
    clips.push(...frame);
    feels.push(...frame.filter((_, k) => haptics[k]).map(clip => beachFeel(clip)!));
    events.push(...heard);
  }
  return { s, clips, feels, events };
}
const solo = (level: Parameters<typeof createBeachPlay>[0] = 'w1-1') => createBeachPlay(level, 7, false, 'solo', 'gentle', 0);

describe('the cues each frame plays, from the engine', () => {
  it('plays a soft cushion on a still block (and every Bibi return), a brighter thwack on a flick, a wall knock and a float boing', () => {
    const block = solo();
    block.balls = [live(180, 495, 0, 400)];
    expect(play(block, 0.1).clips).toEqual([CUSHION]);
    const flick = solo();
    flick.balls = [live(180, 495, 0, 400)];
    flick.paddles[0] = { x: 180, pvx: 450, finger: { id: 1, x: 180 }, glide: false };
    expect(play(flick, 0.1).clips).toEqual([FLICK]);
    const bibi = solo();
    bibi.balls = [live(180, 110, 0, -300)];
    expect(play(bibi, 0.15).clips).toEqual([CUSHION]);
    const wall = solo();
    wall.balls = [live(40, 300, -300, 160)];
    expect(play(wall, 0.15).clips).toEqual([KNOCK]);
    const ring = { ...solo('endless'), tier: 1, points: [4, 0] as [number, number], balls: [live(180, 180, 0, 300)] };
    expect(play(ring, 0.3).clips).toEqual([BOING]);
  });

  it('plays the surf splash and score chime on a point, rising one step per point in Counting Coast, and the drop-in pop as the served ball turns solid', () => {
    const point = solo();
    point.balls = [goalBall(0)];
    const run = play(point, 2);
    expect(run.clips).toEqual([SCORE, POP]);
    expect(run.s.balls[0].wait).toBe(0);
    for (let k = 1; k <= 7; k++) {
      const count = solo('learn-1');
      count.points = [k - 1, 0];
      count.balls = [goalBall(0)];
      const heard: Event[] = [];
      const after = beachPlayStep(count, { type: 'tick' }, FRAME, heard);
      expect(beachClips(count, after, heard)[0], `point ${k}`).toBe(RISING + Math.min(4, k - 1));
    }
    // Every Counting Coast chime is its own clip, rising, and none is the plain score clip.
    expect(new Set([0, 1, 2, 3, 4].map(k => CLIPS[RISING + k])).size).toBe(5);
    // The opening faceoff pops each ball as it drops in.
    expect(play(solo(), 1).clips).toEqual([POP]);
    expect(play(createBeachPlay('endless', 7, false, 'solo', 'gentle', 0), 1).clips).toEqual([POP]);
  });

  it('chimes at match point, puffs as Bibi tires at her 6th return, and plays the victory fanfare as the match is won by anyone', () => {
    const near = solo();
    near.points = [3, 0];
    near.balls = [goalBall(0)];
    expect(play(near, 1.2).clips).toEqual([SCORE, MATCH_POINT]);
    const tiring = solo();
    tiring.bibi = { ...tiring.bibi, returns: 5 };
    tiring.balls = [live(180, 140, 0, -320)];
    expect(play(tiring, 0.3).clips).toEqual([CUSHION, PUFF]);
    const pair = createBeachPlay('w1-1', 7, false, 'together', 'gentle', 0);
    pair.balls = [live(180, 140, 0, -320)];
    expect(play(pair, 0.3).clips).toEqual([CUSHION]);
    for (const [mode, scorer] of [['solo', 0], ['solo', 1], ['together', 1]] as const) {
      const s = createBeachPlay('w1-1', 7, false, mode, 'gentle', 0);
      s.points = scorer === 0 ? [4, 0] : [0, 4];
      s.balls = [goalBall(scorer)];
      expect(play(s, 0.1).clips, `${mode} ${scorer}`).toEqual([SCORE, FANFARE]);
    }
  });

  it('plays every cue of a busy frame, in order, none dropped', () => {
    const s = { ...solo('endless'), tier: 2, points: [8, 0] as [number, number], balls: [live(30, 300, -300, 160), live(180, 180, 0, 300)] };
    const heard: Event[] = [];
    const after = beachPlayStep(s, { type: 'tick' }, 0.4, heard);
    const clips = beachClips(s, after, heard);
    expect(clips.length).toBe(heard.length);
    expect(clips).toEqual(heard.map(e => (e.cue === 'wall' ? KNOCK : e.cue === 'ring' ? BOING : e.flick ? FLICK : CUSHION)));
    expect(clips).toEqual(expect.arrayContaining([KNOCK, BOING]));
  });
});

describe('haptics', () => {
  it('taps lightly on a paddle hit, ticks on a wall or float ring bounce, and pulses warmly on a point and a win, once per kind per frame', () => {
    expect([CUSHION, FLICK].map(beachFeel)).toEqual(['tap', 'tap']);
    expect([KNOCK, BOING].map(beachFeel)).toEqual(['select', 'select']);
    expect([SCORE, FANFARE, ...[0, 1, 2, 3, 4].map(k => RISING + k)].map(beachFeel).every(kind => kind === 'success')).toBe(true);
    expect([POP, MATCH_POINT, PUFF].map(beachFeel)).toEqual([null, null, null]);
    // Only the first clip of each kind is felt, and a clip with no haptic never is.
    expect(beachHaptics([CUSHION, FLICK, KNOCK, BOING, SCORE, FANFARE, POP, MATCH_POINT, PUFF])).toEqual([true, false, true, false, true, false, false, false, false]);
    // The engine's own frames: two balls returned together give one tap; a win's point and fanfare give one pulse.
    const two = { ...solo('endless'), tier: 2, points: [8, 0] as [number, number], balls: [live(150, 495, 0, 400), live(210, 495, 0, 400)] };
    expect(play(two, 0.1)).toMatchObject({ clips: [CUSHION, CUSHION], feels: ['tap'] });
    const win = solo();
    win.points = [4, 0];
    win.balls = [goalBall(0)];
    expect(play(win, 0.1)).toMatchObject({ clips: [SCORE, FANFARE], feels: ['success'] });
  });

  it('is felt by the arcade player from its own rows in arcadeFeel, exactly as beachFeel says, and no other clip has a row', () => {
    for (let clip = 0; clip < BEACH_CLIPS; clip++) expect(arcadeFeel[beachTone(clip)] ?? null, `clip ${clip}`).toBe(beachFeel(clip));
    expect(Object.keys(arcadeFeel).filter(key => key.startsWith('beach-')).sort()).toEqual(
      Array.from({ length: BEACH_CLIPS }, (_, clip) => clip).filter(clip => beachFeel(clip) !== null).map(beachTone).sort());
  });

  it('uses the shared kinds as they are: a light impact, a selection tick and the success double pulse, none under Reduce Motion or on the web', () => {
    vi.clearAllMocks();
    feel('tap', { reduceMotion: false });
    feel('select', { reduceMotion: false });
    feel('success', { reduceMotion: false });
    expect([mock.impact.mock.calls.map(c => c[0]), mock.selection.mock.calls.length, mock.notification.mock.calls.map(c => c[0])]).toEqual([['light'], 1, ['success']]);
    vi.clearAllMocks();
    for (const kind of ['tap', 'select', 'success'] as const) feel(kind, { reduceMotion: true });
    expect(mock.impact.mock.calls.length + mock.selection.mock.calls.length + mock.notification.mock.calls.length).toBe(0);
  });
});

describe('the offline clips', () => {
  const durations = [0.14, 0.12, 0.15, 0.32, 0.62, 0.1, 0.5, 0.4, 1.2, 0.55, 0.55, 0.55, 0.55, 0.55];
  it('holds nine distinct cues and five rising score chimes, each a mono 16-bit 22,050 Hz PCM WAV in a data URI', () => {
    expect(CLIPS.length).toBe(BEACH_CLIPS);
    expect(BEACH_CUES).toBe(9);
    const hashes = new Set<string>();
    const sizes: string[] = [];
    CLIPS.forEach((uri, i) => {
      expect(uri.startsWith('data:audio/wav;base64,'), `clip ${i}`).toBe(true);
      const wav = Buffer.from(uri.slice('data:audio/wav;base64,'.length), 'base64');
      expect([wav.toString('ascii', 0, 4), wav.toString('ascii', 8, 12), wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)], `clip ${i}`).toEqual(['RIFF', 'WAVE', 1, 1, 22_050, 16]);
      const samples = wav.readUInt32LE(40) / 2;
      expect(samples / 22_050, `clip ${i}`).toBeCloseTo(durations[i], 2);
      let peak = 0;
      for (let k = 0; k < samples; k++) peak = Math.max(peak, Math.abs(wav.readInt16LE(44 + k * 2)));
      expect(peak / 32767, `clip ${i}`).toBeGreaterThan(0.6);
      expect(peak, `clip ${i}`).toBeLessThan(32767);
      hashes.add(createHash('sha256').update(wav.subarray(44)).digest('hex'));
      sizes.push(`${i}:${durations[i]}s:${uri.length}B`);
    });
    expect(hashes.size).toBe(BEACH_CLIPS);
    const file = readFileSync('src/arcade/games/beach-ball/play/effects.generated.ts');
    console.info(`beach clips ${sizes.join(' ')}; effects.generated.ts is ${file.length} bytes`);
  });

  it('is synthesized by its own script, reading no sound file and fetching nothing', () => {
    const script = readFileSync('scripts/art/beach-premium-sounds.mjs', 'utf8');
    expect(script).not.toMatch(/readFileSync|fetch\(|https?:\/\/|\.wav['"]|assets\//);
    expect(script).toContain("'src/arcade/games/beach-ball/play/effects.generated.ts'");
  });
});

describe('the arcade player', () => {
  const world = BEACH_3D as Set<string>, shipped = [...world];
  let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>, sheet = false;
  beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; vi.clearAllMocks(); world.clear(); sheet = false; });
  afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; world.clear(); for (const w of shipped) world.add(w); vi.unstubAllGlobals(); });
  const on: Settings = { sound: true, help: true };
  function Host({ settings, game }: { settings: Settings; game: 'beach-ball' }) {
    audio = useArcadeAudio(game, settings, false, true, sheet);
    return null;
  }
  async function show(settings = on) {
    const host = <Host settings={settings} game="beach-ball"/>;
    await act(async () => { if (tree) tree.update(host); else tree = create(host); });
  }
  const beach = () => mock.players.filter(p => p.source.startsWith('data:audio/wav'));
  const played = (clip: number) => mock.players.filter(p => p.source === CLIPS[clip]).reduce((n, p) => n + p.play.mock.calls.length, 0);
  const felt = () => mock.impact.mock.calls.length + mock.notification.mock.calls.length + mock.selection.mock.calls.length;

  const voicesOf = (clip: number) => mock.players.filter(p => p.source === CLIPS[clip]);
  const kinds = () => ({ impact: mock.impact.mock.calls.map(c => c[0]), selection: mock.selection.mock.calls.length, notification: mock.notification.mock.calls.map(c => c[0]) });
  /** This plays one frame's clips as the board does: each through the tone, felt only where beachHaptics says. */
  const frame = (clips: number[]) => { const haptics = beachHaptics(clips); clips.forEach((clip, k) => audio.tone(beachTone(clip), haptics[k])); };

  it('loads nothing new for Beach Ball while BEACH_3D is empty, and never even loads the clips\' module', async () => {
    // The app ships every world, Counting Coast and Free Play on for the gate build (BB1.24); the beforeEach above empties the set for this test.
    expect(shipped).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
    expect(loadedOnImport).toBe(0);
    await show();
    expect(beach()).toEqual([]);
    expect(loads.generated).toBe(0);
    const loaded = mock.players.map(p => p.source.replace(/^.*\/assets\//, ''));
    expect(loaded).toEqual(['audio/tap.wav', 'arcade/shell-0.wav', 'arcade/coral.wav', 'arcade/clear.wav', 'arcade/sticker.wav',
      'arcade/shell-0.wav', 'arcade/shell-1.wav', 'arcade/shell-2.wav', 'arcade/shell-3.wav', 'arcade/shell-4.wav']);
    // The player names the clips' module only inside a function, never in an import, so no other game pays for it.
    const text = readFileSync('src/arcade/audio.ts', 'utf8');
    expect(text).not.toMatch(/^import .*beach-ball\/play\/effects\.generated/m);
    expect(text).toMatch(/require\("\.\/games\/beach-ball\/play\/effects\.generated"\)/);
  });

  it('loads every clip with a test switch of World 1 and Free Play, two voices for the six short clips two balls make together, and plays each by its key', async () => {
    world.add('w1');
    world.add('endless');
    await show();
    expect(loads.generated).toBe(1);
    expect([...new Set(beach().map(p => p.source))]).toEqual([...CLIPS]);
    for (let clip = 0; clip < BEACH_CLIPS; clip++) {
      expect(voicesOf(clip).length, `clip ${clip}`).toBe(clip <= POP ? 2 : 1);
      expect(beachPaired(beachTone(clip)), `clip ${clip}`).toBe(clip <= POP);
      audio.tone(beachTone(clip), false);
      expect(played(clip), `clip ${clip}`).toBe(1);
    }
    expect(felt()).toBe(0);
    expect(['palm-toss', 'beach-', 'beach-x', 'beach-1.5', 'beach-14'].map(beachPaired)).toEqual([false, false, false, false, false]);
  });

  it('loads every offline clip with the shipped gate-build switch, and plays each by its key', async () => {
    for (const w of shipped) world.add(w);
    await show();
    expect([...new Set(beach().map(p => p.source))]).toEqual([...CLIPS]);
    for (let clip = 0; clip < BEACH_CLIPS; clip++) {
      audio.tone(beachTone(clip), false);
      expect(played(clip), `clip ${clip}`).toBe(1);
    }
    // Every clip is bundled with the app, so none of them needs a connection.
    for (const source of CLIPS) expect(source, 'an offline clip').toMatch(/^data:audio\/wav/);
  });

  it('starts two same-kind cues from two balls in one frame at once, and a third waits for a voice rather than being dropped', async () => {
    world.add('endless');
    await show();
    for (const clip of [CUSHION, FLICK, KNOCK, BOING, SCORE, POP]) {
      frame([clip, clip]);
      expect(voicesOf(clip).map(p => p.play.mock.calls.length), `clip ${clip}`).toEqual([1, 1]);
    }
    // A fresh player hears the engine's own two-ball frame: both returns sound at once.
    await act(async () => tree!.unmount());
    tree = undefined;
    mock.players.length = 0;
    vi.clearAllMocks();
    await show();
    const two = { ...solo('endless'), tier: 2, points: [8, 0] as [number, number], balls: [live(150, 495, 0, 400), live(210, 495, 0, 400)] };
    frame(play(two, 0.1).clips);
    expect(voicesOf(CUSHION).map(p => p.play.mock.calls.length)).toEqual([1, 1]);
    expect(kinds()).toEqual({ impact: ['light'], selection: 0, notification: [] });
    frame([KNOCK, KNOCK, KNOCK]);
    expect(played(KNOCK)).toBe(2);
    for (const fn of voicesOf(KNOCK)[0].listeners) fn({ didJustFinish: true, isLoaded: true });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(played(KNOCK)).toBe(3);
  });

  it('is felt through the player as the spec says: a light tap on a hit, a tick on a bounce, a warm pulse on a point or a win, and nothing else', async () => {
    world.add('endless');
    await show();
    const feelOf = (clips: number[]) => { vi.clearAllMocks(); frame(clips); return kinds(); };
    expect(feelOf([CUSHION])).toEqual({ impact: ['light'], selection: 0, notification: [] });
    expect(feelOf([FLICK])).toEqual({ impact: ['light'], selection: 0, notification: [] });
    expect(feelOf([KNOCK])).toEqual({ impact: [], selection: 1, notification: [] });
    expect(feelOf([BOING])).toEqual({ impact: [], selection: 1, notification: [] });
    expect(feelOf([SCORE])).toEqual({ impact: [], selection: 0, notification: ['success'] });
    expect(feelOf([RISING + 2])).toEqual({ impact: [], selection: 0, notification: ['success'] });
    expect(feelOf([SCORE, FANFARE])).toEqual({ impact: [], selection: 0, notification: ['success'] });
    expect(feelOf([POP, MATCH_POINT, PUFF])).toEqual({ impact: [], selection: 0, notification: [] });
  });

  it('is silent and felt nowhere with the sound setting or the effects setting off, or while a sheet is open', async () => {
    world.add('endless');
    const every = Array.from({ length: BEACH_CLIPS }, (_, clip) => clip);
    for (const settings of [{ ...on, sound: false }, { ...on, effects: false }]) {
      await show(settings);
      frame(every);
      expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
      expect(felt()).toBe(0);
    }
    sheet = true;
    await show();
    frame(every);
    expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
    expect(felt()).toBe(0);
    // With the sheet closed and the settings on, the same frame is heard and felt.
    sheet = false;
    await show();
    frame(every);
    expect(played(CUSHION)).toBe(1);
    expect(felt()).toBe(3);
  });
});
