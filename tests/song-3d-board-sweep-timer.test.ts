/**
 * SS1.12 (issue #611), review 1 NIT-2: when the win sweep starts after the ending (`SONG3D_SWEEP_START_OFFSET_MS`
 * above 0; it is 0 today), its timer is the runner's own, so leaving or pausing the board before it fires stops it.
 * The offset is set to 300 ms here; everything else is the real runner, engine and voice pools on the fake clock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeAudio, fakeClock, wait } from './helpers/song-3d-audio';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-haptics', () => ({ impactAsync: () => {}, notificationAsync: () => {}, selectionAsync: () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock('../src/components/feel', async original => ({ ...(await original<object>()), feel: () => {} }));
vi.mock('../src/arcade/games/shell-song/play/tones', async original => ({ ...(await original<object>()), SONG3D_SWEEP_START_OFFSET_MS: 300 }));

const { Song3DRun } = await import('../src/arcade/games/shell-song/play/run');
const { song3DLevel, song3DRules } = await import('../src/arcade/games/shell-song/song/levels3d');
type Run = InstanceType<typeof Song3DRun>;

const W11 = song3DRules(song3DLevel('w1-1'));
const OFFSET = 300;

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); });
afterEach(() => { vi.useRealTimers(); });

/** Plays the level right up to the touch-down that clears it, and stops there, the ending just begun. */
async function untilCleared() {
  const audio = await fakeAudio({ sound: true, feel: () => {} });
  const run: Run = new Song3DRun(W11, 4071303787, {}, audio.tone, {}, fakeClock);
  run.setActive(true);
  // Read live each time: apply() moves the round on, which TypeScript's narrowing cannot see.
  const phase = () => run.engine.round.phase as string;
  let finger = 1;
  for (let guard = 0; guard < 400 && phase() !== 'cleared'; guard++) {
    while (run.engine.stage.kind !== 'turn') await wait(25);
    for (const shell of [...run.engine.round.pattern]) {
      const id = finger++;
      run.apply({ type: 'down', touches: [{ id, shell }] });
      if (phase() === 'cleared') break;
      await wait(200);
      run.apply({ type: 'up', ids: [id] });
      await wait(120);
    }
  }
  expect(phase()).toBe('cleared');
  const at = Date.now();
  const sweeps = () => audio.calls.filter(c => c.key === 'song3d-sweep');
  return { run, at, sweeps };
}

describe('the win sweep, when it starts after the ending', () => {
  it('plays once, its offset after the ending, when the board stays', async () => {
    const { run, at, sweeps } = await untilCleared();
    expect(sweeps()).toEqual([]);
    await wait(OFFSET + 200);
    expect(sweeps()).toHaveLength(1);
    expect(sweeps()[0].t - at).toBe(OFFSET);
    run.dispose();
  });

  it('never plays when the board is left before its offset', async () => {
    const { run, sweeps } = await untilCleared();
    await wait(OFFSET - 100);
    run.dispose();
    await wait(OFFSET + 1000);
    expect(sweeps()).toEqual([]);
  });

  it('never plays when the board is paused before its offset', async () => {
    const { run, sweeps } = await untilCleared();
    await wait(OFFSET - 100);
    run.setActive(false);
    await wait(OFFSET + 1000);
    expect(sweeps()).toEqual([]);
    run.dispose();
  });
});
