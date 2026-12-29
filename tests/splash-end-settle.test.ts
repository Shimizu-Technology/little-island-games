/**
 * splash p1.23 (final look notes, E2 and E3): the round's end beat never hands over to the card with Flip half out of the
 * water, and under Reduce Motion he is never held in a leap or a dive.
 *
 * - His one cheering leap ends inside the beat and he carries on, nose first, until no part of him is above the water
 *   (play/dolphin.ts, `END_UNDER_SECONDS`). The card's entry (`SplashRun.onDone`) starts only once he is under, and he
 *   stays under from then until it does.
 * - The beat stays short: with a card entry of up to 0.25 s, the whole end is within 1.5 s.
 * - The result, stars and save are fixed at the last cut: the card gets exactly that result.
 * - Under Reduce Motion, when the last fruit is cut while he is mid-leap, every frame of the beat shows him at rest in
 *   the waves, the pose he takes between tosses.
 *
 * "Above the water" is measured on his real mesh (three/pieces.ts `dolphinGeometry`), placed as the lagoon places him
 * (three/LagoonWorld.ts: his pose's position, roll and pitch, scaled to `FLIP_LENGTH`): the water hides what is below
 * its surface (y = 0).
 *
 * Planted faults (each fails a test here): the end leap stretched back over the whole beat (the old snap pose, nose down
 * with his tail out at the card); the card opened before he is under (`END_BEAT_SECONDS` shorter than
 * `END_UNDER_SECONDS`); Reduce Motion's old held pose at the round's end.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { dolphinAt, END_LEAP_SECONDS, END_UNDER_SECONDS, FLIP_LENGTH, REST_Y, SETTLE_SECONDS, type Dolphin } from '../src/arcade/games/fruit-splash/play/dolphin';
import { END_BEAT_REDUCED_SECONDS, END_BEAT_SECONDS } from '../src/arcade/games/fruit-splash/play/endBeat';
import { splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { SplashRun, type SplashFixed } from '../src/arcade/games/fruit-splash/play/run';
import { splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import type { SplashResult, SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { dolphinGeometry } from '../src/arcade/games/fruit-splash/three/pieces';

const noop = () => {};
const DT = 1 / 60;
const view = splashView(844, 390);
/** The longest card entry the end allows for (the card fades or rises in over about 0.2–0.3 s). */
const CARD_ENTRY = 0.25;

const mesh = dolphinGeometry().getAttribute('position');
/** How high his highest point stands above the water's surface, as the lagoon draws him; at or below 0 he is under. */
function highest(d: Dolphin): number {
  const m = new Matrix4().compose(new Vector3(d.x, d.y, d.z), new Quaternion().setFromEuler(new Euler(d.roll, d.yaw ?? 0, d.pitch, 'YZX')), new Vector3(FLIP_LENGTH, FLIP_LENGTH, FLIP_LENGTH));
  const v = new Vector3();
  let top = -Infinity;
  for (let i = 0; i < mesh.count; i++) top = Math.max(top, v.fromBufferAttribute(mesh, i).applyMatrix4(m).y);
  return top;
}

/** A W1-1 round whose last fruit is sliced at the top of its arc, while Flip is still in that toss's leap. */
function lastCut(reduced: boolean) {
  const ends: SplashFixed[] = [], dones: SplashResult[] = [];
  const level = splashLevel('w1-1'), run = new SplashRun({ level: 'w1-1', seed: level.seeds[0], helper: false });
  run.configure({ active: true, helper: false, reduced, onHud: noop, onEnd: f => ends.push(f), onDone: r => dones.push(r) });
  let before: SplashState | null = null;
  for (let k = 0; k < 20000 && run.state.phase === 'play'; k++) {
    const s = run.state, last = s.nextToss < 0 && s.objects.length === 1 && s.toss.every(o => o.launch <= s.tick) ? s.objects[0] : null;
    if (last && Math.abs(s.tick - (last.launch + Math.round((last.vy / last.pull) * TICKS_PER_SECOND))) < 1) {
      const at = objectAt(last, s.tick);
      before = s;
      run.touchDown(1, at.x - 0.3, at.y);
      run.touchMove(1, at.x + 0.3, at.y);
      run.touchUp(1);
    }
    run.step(1 / TICKS_PER_SECOND);
  }
  return { run, ends, dones, before: before! };
}

/** Plays the beat out frame by frame as the board draws it: Flip on each frame, and the frame the card's entry starts. */
function playBeat(reduced: boolean) {
  const cut = lastCut(reduced), flips: { after: number; flip: Dolphin }[] = [];
  let doneAt = -1;
  for (let f = 0; f < 600 && doneAt < 0; f++) {
    cut.run.step(DT);
    flips.push({ after: cut.run.afterEnd, flip: splashFrame(cut.run.state, view, 60 + f * DT, reduced, [], undefined, cut.run.afterEnd).flip });
    if (cut.dones.length) doneAt = f;
  }
  return { ...cut, flips, doneAt };
}

describe('the end beat settles Flip before the card', () => {
  it('his leap ends inside the beat, and he is under the water before the card, staying under until it comes in', () => {
    expect(END_LEAP_SECONDS).toBeLessThan(END_UNDER_SECONDS);
    expect(END_UNDER_SECONDS).toBeLessThanOrEqual(END_BEAT_SECONDS - 0.1);
    const { flips, doneAt, run } = playBeat(false);
    expect(run.state.phase).toBe('done');
    expect(doneAt, 'the card never opened').toBeGreaterThan(0);
    // He does leap: well out of the water at the top.
    expect(Math.max(...flips.map(f => highest(f.flip)))).toBeGreaterThan(0.3);
    // From the moment he is under to the card's entry, no part of him is above the water, the card's own frame included.
    const under = flips.filter(f => f.after >= END_UNDER_SECONDS - 1e-9);
    expect(under.length).toBeGreaterThan(3);
    for (const f of under) expect(highest(f.flip), `${f.after.toFixed(3)} s into the beat`).toBeLessThanOrEqual(0);
    expect(highest(flips[doneAt].flip)).toBeLessThanOrEqual(0);
    // He goes under smoothly: never back up once the leap has passed its top.
    const ys = flips.map(f => f.flip.y), top = ys.indexOf(Math.max(...ys));
    for (let i = top + 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1] + 1e-12);
  });

  it('the card\'s entry starts only once he has settled, and the whole end stays within about 1.0–1.5 s', () => {
    const { flips, doneAt } = playBeat(false);
    const settledFrame = flips.findIndex(f => highest(f.flip) <= 0 && f.after >= END_LEAP_SECONDS);
    expect(settledFrame).toBeGreaterThan(0);
    expect(doneAt).toBeGreaterThan(settledFrame);
    const beat = (doneAt + 1) * DT;
    expect(beat).toBeGreaterThanOrEqual(1 - DT);
    expect(beat + CARD_ENTRY).toBeLessThanOrEqual(1.5 + DT);
  });

  it('the card is handed the result fixed at the last cut, unchanged by the beat', () => {
    const { ends, dones, run } = playBeat(false);
    expect(ends).toHaveLength(1);
    expect(dones).toHaveLength(1);
    expect(dones[0]).toBe(ends[0].result);
    for (let k = 0; k < 120; k++) run.step(DT);
    expect(dones).toHaveLength(1);
  });
});

describe('Reduce Motion: Flip rests in the waves through the beat', () => {
  it('cut while he is mid-leap, he settles to rest in the waves without a snap and stays there through the beat, never in a held leap or dive', () => {
    const { flips, doneAt, before } = playBeat(true);
    // The case the look check found: the last cut lands while that toss's leap is still on.
    expect(dolphinAt(before, before.tick / TICKS_PER_SECOND, null, true).pose).toBe('flip');
    expect(doneAt).toBeGreaterThan(0);
    expect(flips.at(-1)!.after).toBeGreaterThanOrEqual(END_BEAT_REDUCED_SECONDS - 1e-9);
    // The at-rest pose: as he rests between tosses under Reduce Motion. Since splash p1.26 he settles into it over
    // SETTLE_SECONDS from where the round left him, rather than snapping there on the beat's first frame.
    const rest = { y: REST_Y, pitch: 0, roll: 0, pose: 'rest' };
    for (const f of flips) expect(f.flip.pose).toBe('rest');
    for (const f of flips.filter(g => g.after >= SETTLE_SECONDS)) expect(f.flip).toEqual(expect.objectContaining(rest));
    for (let i = 1; i < flips.length; i++) expect(Math.abs(flips[i].flip.y - flips[i - 1].flip.y)).toBeLessThan(0.1);
    expect(SETTLE_SECONDS).toBeLessThan(END_BEAT_REDUCED_SECONDS - 0.2);
    // At rest his back shows above the water, low in the waves: not sticking up out of it.
    const top = highest(flips.at(-1)!.flip);
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(0.15);
  });
});
