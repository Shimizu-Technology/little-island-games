/**
 * BB1.15 (issue #283): the 3D beach's nine offline sound cues and its haptics (spec-beach-ball: "Sound" and
 * "Haptics"). The cues come from the engine's own cues and state, every cue of a frame plays, the clips are
 * original procedural PCM in data URIs from scripts/art/beach-premium-sounds.mjs, and the arcade's player
 * loads them only behind BEACH_3D, following the sound and effects settings. With the switch empty, as it
 * ships, the 2D game's tones are exactly what they were.
 */
import React from 'react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../src/state/validation';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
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
const { BEACH_3D } = await import('../src/arcade/games/beach-ball/play/choose');
const { beachClips: CLIPS } = await import('../src/arcade/games/beach-ball/play/effects.generated');
const sounds = await import('../src/arcade/games/beach-ball/play/sounds');
const { beachClips, beachFeels, beachTone, BEACH_CLIPS, BEACH_CUES, BOING, CUSHION, FANFARE, FLICK, KNOCK, MATCH_POINT, POP, PUFF, RISING, SCORE } = sounds;
const { beachPlayStep, createBeachPlay } = await import('../src/arcade/games/beach-ball/play/engine');
const { ballAt } = await import('../src/arcade/games/beach-ball/play/shape');
const { SERVE_WAIT_TICKS } = await import('../src/arcade/games/beach-ball/play/constants');
const { feel } = await import('../src/components/feel');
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
    clips.push(...beachClips(before, s, heard));
    feels.push(...beachFeels(heard));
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
    const ev = (cue: Event['cue']): Event => ({ cue, ball: 0, x: 0, y: 0, seat: 0, flick: false, vx: 0 });
    expect(beachFeels([ev('paddle')])).toEqual(['tap']);
    expect(beachFeels([ev('wall')])).toEqual(['select']);
    expect(beachFeels([ev('ring')])).toEqual(['select']);
    expect(beachFeels([ev('point')])).toEqual(['success']);
    expect(beachFeels([ev('point'), ev('clear')])).toEqual(['success']);
    expect(beachFeels([ev('paddle'), ev('paddle'), ev('wall'), ev('ring'), ev('point')])).toEqual(['tap', 'select', 'success']);
    expect(beachFeels([ev('match'), ev('over'), ev('finish')])).toEqual([]);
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
  let tree: ReactTestRenderer | undefined, audio: ReturnType<typeof useArcadeAudio>;
  beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); mock.players.length = 0; vi.clearAllMocks(); world.clear(); });
  afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; world.clear(); for (const w of shipped) world.add(w); vi.unstubAllGlobals(); });
  const on: Settings = { sound: true, help: true };
  function Host({ settings, game }: { settings: Settings; game: 'beach-ball' }) {
    // eslint-disable-next-line react-hooks/globals -- the test reads the hook's latest value.
    audio = useArcadeAudio(game, settings, false, true, false);
    return null;
  }
  async function show(settings = on) {
    const host = <Host settings={settings} game="beach-ball"/>;
    await act(async () => { if (tree) tree.update(host); else tree = create(host); });
  }
  const beach = () => mock.players.filter(p => p.source.startsWith('data:audio/wav'));
  const played = (clip: number) => mock.players.filter(p => p.source === CLIPS[clip]).reduce((n, p) => n + p.play.mock.calls.length, 0);
  const felt = () => mock.impact.mock.calls.length + mock.notification.mock.calls.length + mock.selection.mock.calls.length;

  it('loads nothing new for Beach Ball while BEACH_3D is empty, as it ships', async () => {
    expect(shipped).toEqual([]);
    await show();
    expect(beach()).toEqual([]);
    const loaded = mock.players.map(p => p.source.replace(/^.*\/assets\//, ''));
    expect(loaded).toEqual(['audio/tap.wav', 'arcade/shell-0.wav', 'arcade/coral.wav', 'arcade/clear.wav', 'arcade/sticker.wav',
      'arcade/shell-0.wav', 'arcade/shell-1.wav', 'arcade/shell-2.wav', 'arcade/shell-3.wav', 'arcade/shell-4.wav']);
  });

  it('loads every clip, one voice each, with a test switch of World 1 and Free Play, and plays each by its key', async () => {
    world.add('w1');
    world.add('endless');
    await show();
    expect(beach().map(p => p.source)).toEqual([...CLIPS]);
    for (let clip = 0; clip < BEACH_CLIPS; clip++) {
      audio.tone(beachTone(clip), false);
      expect(played(clip), `clip ${clip}`).toBe(1);
    }
    // The board feels its own haptics, so the player adds none.
    expect(felt()).toBe(0);
  });

  it('never drops a cue: different cues play together, and a repeat waits for its clip to finish', async () => {
    world.add('w1');
    await show();
    audio.tone(beachTone(CUSHION), false);
    audio.tone(beachTone(KNOCK), false);
    audio.tone(beachTone(CUSHION), false);
    expect([played(CUSHION), played(KNOCK)]).toEqual([1, 1]);
    const voice = mock.players.find(p => p.source === CLIPS[CUSHION])!;
    for (const fn of voice.listeners) fn({ didJustFinish: true, isLoaded: true });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(played(CUSHION)).toBe(2);
  });

  it('is silent with the sound setting or the effects setting off', async () => {
    world.add('endless');
    for (const settings of [{ ...on, sound: false }, { ...on, effects: false }]) {
      await show(settings);
      for (let clip = 0; clip < BEACH_CLIPS; clip++) audio.tone(beachTone(clip), false);
      expect(mock.players.every(p => p.play.mock.calls.length === 0)).toBe(true);
    }
  });
});
