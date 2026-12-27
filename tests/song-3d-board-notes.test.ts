/**
 * SS1.12 (issue #611): the 3D Shell Song board's notes, as they reach the app's real voice pools (spec: "Held notes need
 * a shared fade", ruling I4; "Timing on the device"; "Bluetooth headphones, said plainly"; "A child who can't hear, or
 * with the sound off", ruling H9; "Haptics", ruling I2). The board's round runner (`play/run.ts`) drives the real
 * engine on a fake clock, and every clip key gets a real `voicePool` over fake players that log when each voice is above
 * zero. Nothing here restates a constant the board uses: times are read from the players' own logs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audibleSpans, fakeAudio, fakeClock, wait, type FakeAudio } from './helpers/song-3d-audio';

const haptics = vi.hoisted(() => ({ felt: [] as string[] }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-haptics', () => ({ impactAsync: () => {}, notificationAsync: () => {}, selectionAsync: () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/components/feel', async original => ({ ...(await original<object>()), feel: (kind: string) => { haptics.felt.push(kind); } }));

const { Song3DRun } = await import('../src/arcade/games/shell-song/play/run');
const { song3DLevel, song3DRules } = await import('../src/arcade/games/shell-song/song/levels3d');
const { SONG3D_SWEEP_START_OFFSET_MS } = await import('../src/arcade/games/shell-song/play/tones');
type Run = InstanceType<typeof Song3DRun>;

const FREE = song3DRules('endless');
const W11 = song3DRules(song3DLevel('w1-1'));
const feel = (kind: string) => { haptics.felt.push(kind); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); haptics.felt = []; });
afterEach(() => { vi.useRealTimers(); });

async function start(rules = FREE, seed = 7, sound = true, options: { helper?: boolean } = {}) {
  const audio = await fakeAudio({ sound, feel });
  const results: unknown[] = [];
  const run = new Song3DRun(rules, seed, options, audio.tone, { onEnd: f => results.push(['end', f]), onResult: f => results.push(['result', f]) }, fakeClock);
  run.setActive(true);
  return { run, audio, results };
}
const stage = (run: Run) => run.engine.stage.kind;
async function untilTurn(run: Run, limit = 30_000) {
  for (let t = 0; t < limit && stage(run) !== 'turn'; t += 25) await wait(25);
  expect(stage(run)).toBe('turn');
}
let finger = 1;
/** Taps one shell: down, held `hold` ms, up, then `gap` ms. */
async function tap(run: Run, shell: number, hold = 200, gap = 120) {
  const id = finger++;
  run.apply({ type: 'down', touches: [{ id, shell }] });
  await wait(hold);
  run.apply({ type: 'up', ids: [id] });
  await wait(gap);
}
/** The child taps the whole song back, right. */
async function playBack(run: Run) {
  await untilTurn(run);
  for (const shell of [...run.engine.round.pattern]) await tap(run, shell);
}
const shellSpans = (audio: FakeAudio, from = 0) => audibleSpans(audio.log.filter(e => e.t >= from && e.key.startsWith('song3d-voice-')));
/** Every overlap of two shell voices: only a crossfade, where the earlier one is fading out, of at most 80 ms. */
function crossfadesOnly(audio: FakeAudio, from = 0) {
  const spans = shellSpans(audio, from), faults: string[] = [];
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
    const a = spans[i], b = spans[j], overlap = Math.min(a.to, b.to) - Math.max(a.from, b.from);
    if (overlap <= 0) continue;
    const fading = audio.releases.some(r => r.key === a.key && r.t >= a.from && r.t <= b.from);
    if (!fading || overlap > 80) faults.push(`${a.key}@${a.from}-${a.to} and ${b.key}@${b.from}-${b.to} overlap ${overlap} ms${fading ? '' : ' with no fade'}`);
  }
  return faults;
}

describe('every played note has an end (I4), at Free Play\'s fastest step', () => {
  it('lets each 440 ms-step note go at the end of its 360 ms lit time, silent by the next play(), with no two voices up outside a crossfade', async () => {
    const { run, audio } = await start();
    while (run.engine.round.pattern.length < 10) await playBack(run);
    const from = Date.now();
    await untilTurn(run);
    const plays = audio.log.filter(e => e.t >= from && e.op === 'play' && e.key.startsWith('song3d-voice-'));
    const pattern = run.engine.round.pattern;
    expect(plays.map(p => p.key)).toEqual(pattern.map(s => `song3d-voice-${s}`));
    // The fastest step: every note starts 440 ms after the one before it.
    expect(plays.slice(1).map((p, i) => p.t - plays[i].t)).toEqual(Array(pattern.length - 1).fill(440));
    const releases = audio.releases.filter(r => r.t >= from);
    expect(releases).toHaveLength(pattern.length);
    releases.forEach((r, i) => {
      // The release begins as the 360 ms lit time ends, through the shared 80 ms fade.
      expect(r.t - plays[i].t, `note ${i}`).toBe(360);
      expect(r.fade).toBe(80);
      const voice = plays[i].voice;
      // Falling volumes over the 80 ms, before the voice is paused and its volume put back.
      const volumes = audio.log.filter(e => e.voice === voice && e.op === 'volume' && e.t > r.t && e.t < r.t + 80).map(e => e.v!);
      expect(volumes.length, `note ${i} steps`).toBeGreaterThanOrEqual(4);
      expect(volumes.every((v, k) => v < 1 && (k === 0 || v < volumes[k - 1])), `note ${i} falls: ${volumes}`).toBe(true);
      // Silent (paused) by the next note's play().
      const pause = audio.log.find(e => e.voice === voice && e.op === 'pause' && e.t > r.t)!;
      if (i + 1 < plays.length) expect(pause.t, `note ${i} silent before note ${i + 1}`).toBeLessThanOrEqual(plays[i + 1].t);
    });
    expect(crossfadesOnly(audio, from)).toEqual([]);
    run.dispose();
  });

  it('also ends the slip\'s wrong note at 150 ms and the right shell\'s show at 1.0 s, and a guided song\'s held taps on lift', async () => {
    const { run, audio } = await start(W11, 913419405);
    await untilTurn(run);
    for (let slip = 0; slip < 2; slip++) {
      const pattern = run.engine.round.pattern, wrong = (pattern[0] + 1) % W11.shells;
      const at = Date.now();
      await tap(run, wrong, 600, 0);
      const wrongPlay = audio.log.find(e => e.t >= at && e.op === 'play' && e.key === `song3d-voice-${wrong}`)!;
      const wrongRelease = audio.releases.find(r => r.t >= at && r.key === `song3d-voice-${wrong}`)!;
      // Held down for 600 ms, the wrong note still lets go at 150 ms; the right shell sings from 480 ms for 1.0 s.
      expect(wrongRelease.t - wrongPlay.t).toBe(150);
      await untilTurn(run);
      const show = audio.log.find(e => e.t > wrongPlay.t && e.op === 'play' && e.key === `song3d-voice-${pattern[0]}`)!;
      expect(show.t - wrongPlay.t).toBe(480);
      const showRelease = audio.releases.find(r => r.t > show.t && r.key === show.key)!;
      expect(showRelease.t - show.t).toBe(1000);
    }
    expect(run.engine.guide).toBe(true);
    // The guided song: each guided tap is a held note, let go on its lift.
    const from = Date.now();
    for (const shell of [...run.engine.round.pattern]) {
      const lift = Date.now() + 250;
      await tap(run, shell, 250, 100);
      expect(audio.releases.find(r => r.t >= lift - 1 && r.key === `song3d-voice-${shell}`)?.t).toBe(lift);
    }
    expect(crossfadesOnly(audio, 0)).toEqual([]);
    expect(audio.releases.filter(r => r.t >= from).length).toBeGreaterThan(0);
    run.dispose();
  });

  it('crossfades a held note over 80 ms when a new shell is touched, never two voices up any longer', async () => {
    const { run, audio } = await start(W11, 913419405);
    await untilTurn(run);
    const [a, b] = run.engine.round.pattern;
    const t0 = Date.now();
    run.apply({ type: 'down', touches: [{ id: 91, shell: a }] });
    await wait(300);
    run.apply({ type: 'down', touches: [{ id: 92, shell: b }] });
    await wait(400);
    run.apply({ type: 'up', ids: [91, 92] });
    await wait(300);
    const [first, second] = shellSpans(audio, t0);
    expect([first.key, first.from - t0, second.key, second.from - t0]).toEqual([`song3d-voice-${a}`, 0, `song3d-voice-${b}`, 300]);
    // The held note fades under the new one for exactly the 80 ms crossfade.
    expect(Math.min(first.to, second.to) - second.from).toBe(80);
    expect(crossfadesOnly(audio)).toEqual([]);
    run.dispose();
  });
});

describe('Bluetooth headphones disconnecting mid-note', () => {
  it('still lets the note go at lit end, carries the song on by light with no stall or slip, and sounds again from the next note', async () => {
    const control = await start(W11, 2083896903);
    const cut = await start(W11, 2083896903);
    // Both rounds run on one clock; the second loses its sound 100 ms into the first note.
    while (!(cut.run.engine.note && cut.run.engine.stage.kind === 'play')) await wait(5);
    await wait(100);
    // Exactly the one voice sounding the note stops.
    expect(cut.audio.stopExternally(`song3d-voice-${cut.run.engine.note!.shell}`)).toBe(1);
    await untilTurn(cut.run);
    // The same events at the same engine times: nothing stalled, nothing slipped.
    expect(cut.run.log).toEqual(control.run.log);
    expect(cut.run.log.some(e => e.kind === 'slip')).toBe(false);
    const notes = cut.run.log.filter(e => e.kind === 'onset');
    const plays = cut.audio.log.filter(e => e.op === 'play' && e.key.startsWith('song3d-voice-'));
    // The board still let the stopped note go at the end of its lit time (its stale handle changes nothing)…
    const firstRelease = cut.audio.releases[0];
    expect(firstRelease.t - plays[0].t).toBe(510);
    // The first note's voice went quiet 100 ms in, by itself, well before the lit end let it go…
    const pauses = cut.audio.log.filter(e => e.voice === plays[0].voice && e.op === 'pause');
    expect(pauses[0].t - plays[0].t).toBe(100);
    expect(pauses[0].t).toBeLessThan(firstRelease.t);
    // …so the release, on a handle whose voice had already stopped, wrote no fade onto it.
    const nextPlay = cut.audio.log.find(e => e.voice === plays[0].voice && e.op === 'play' && e.t > plays[0].t);
    const fadesAfter = cut.audio.log.filter(e => e.voice === plays[0].voice && e.op === 'volume' && e.t > firstRelease.t && (!nextPlay || e.t < nextPlay.t));
    expect(fadesAfter).toEqual([]);
    // …and every later note sounded again.
    expect(plays).toHaveLength(notes.length);
    control.run.dispose(); cut.run.dispose();
  });
});

describe('Sound off (H9) and haptics (I2)', () => {
  /** One scripted round: a song, a slip, a guide, and the rest of the level. */
  async function script(sound: boolean) {
    haptics.felt = [];
    const { run, audio } = await start(W11, 616162440, sound);
    const frames: string[] = [];
    const sample = async (ms: number) => {
      for (let t = 0; t < ms; t += 10) { frames.push(JSON.stringify([run.engine.now, run.frame().shells, run.hud().dots, run.hud().idle])); await wait(10); }
    };
    await sample(2400 + 1300);
    await untilTurn(run);
    await tap(run, (run.engine.round.pattern[0] + 1) % 3, 200, 0);
    await sample(3000);
    await untilTurn(run);
    await tap(run, (run.engine.round.pattern[0] + 1) % 3, 200, 0);
    await sample(4000);
    while (run.engine.round.phase !== 'cleared') await playBack(run);
    await sample(1500);
    const felt = [...haptics.felt];
    run.dispose();
    return { log: run.log, frames, felt, audio };
  }

  it('gives identical engine events, glows and timings with Sound on and off, and no haptic at all with Sound off', async () => {
    const on = await script(true);
    const off = await script(false);
    expect(off.log).toEqual(on.log);
    expect(off.frames).toEqual(on.frames);
    expect(on.log.some(e => e.kind === 'guide')).toBe(true);
    expect(off.felt).toEqual([]);
    expect(off.audio.log).toEqual([]);
    // With Sound on, only the child's own notes (tap) and the slip's "hmm" (soft) are felt.
    const childNotes = on.log.filter(e => e.kind === 'onset' && e.by === 'child').length;
    const hmms = on.log.filter(e => e.kind === 'hmm').length;
    expect(on.felt.filter(k => k === 'tap')).toHaveLength(childNotes);
    expect(on.felt.filter(k => k === 'soft')).toHaveLength(hmms);
    expect(on.felt).toHaveLength(childNotes + hmms);
  });

  it('sends every note the board plays itself, the wave, the win sweep and Mina\'s hum with haptic: false', async () => {
    const { run, audio } = await start(W11, 616162440);
    await untilTurn(run);
    await tap(run, (run.engine.round.pattern[0] + 1) % 3, 200, 0);
    await untilTurn(run);
    await tap(run, (run.engine.round.pattern[0] + 1) % 3, 200, 0);
    while (run.engine.round.phase !== 'cleared') await playBack(run);
    await wait(1500);
    const songNotes = run.log.filter(e => e.kind === 'onset' && e.by === 'song').length;
    const quiet = audio.calls.filter(c => !c.haptic);
    expect(quiet.filter(c => c.key.startsWith('song3d-voice-'))).toHaveLength(songNotes);
    for (const cue of ['song3d-wave', 'song3d-sweep', 'song3d-hum']) {
      expect(audio.calls.filter(c => c.key === cue).length, cue).toBeGreaterThan(0);
      expect(audio.calls.filter(c => c.key === cue).every(c => !c.haptic), cue).toBe(true);
    }
    expect(audio.calls.filter(c => c.key === 'song3d-hmm').every(c => c.haptic)).toBe(true);
    run.dispose();
  });
});

describe('the win sweep (carry-forward from SS1.14)', () => {
  it('plays song3d-sweep on the cleared ending event, SONG3D_SWEEP_START_OFFSET_MS into it, in place of the last song\'s wave', async () => {
    const { run, audio, results } = await start(W11, 4071303787);
    const endingAt: number[] = [];
    const cleared = () => run.engine.round.phase === 'cleared';
    while (!cleared()) {
      await playBack(run);
      if (cleared()) endingAt.push(Date.now());
    }
    const ending = run.log.find(e => e.kind === 'ending')!;
    expect(ending).toMatchObject({ phase: 'cleared' });
    await wait(1300);
    const sweeps = audio.calls.filter(c => c.key === 'song3d-sweep');
    expect(sweeps).toHaveLength(1);
    // The ending begins on the last tap's touch-down; the sweep starts at that moment plus its offset.
    const lastTap = audio.calls.filter(c => c.key.startsWith('song3d-voice-') && c.haptic).at(-1)!;
    expect(sweeps[0].t - lastTap.t).toBe(SONG3D_SWEEP_START_OFFSET_MS);
    // The last song has no wave.
    const songs = run.engine.round.rules.mode === 'level' ? run.engine.round.rules.units.length : 0;
    expect(audio.calls.filter(c => c.key === 'song3d-wave')).toHaveLength(songs - 1);
    // The result is fixed once at the ending and the card opens once, 1.2 s later.
    expect(results.map(r => (r as unknown[])[0])).toEqual(['end', 'result']);
    expect(endingAt).toHaveLength(1);
    run.dispose();
  });
});
