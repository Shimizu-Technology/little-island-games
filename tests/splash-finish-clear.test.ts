/**
 * splash p1.24: Free Play's Finish lets the air clear before the card. After Finish nothing new is tossed; every fruit,
 * puffer fish and pair of halves still in the air plays out (the objects fall on and go into the water with a missed
 * fruit's ring), and the card's entry (`SplashRun.onDone`) starts only once nothing is drawn above or over the water
 * and Flip is under, within the cap (play/endBeat.ts). An object that would still be up at the cap (a toss that had
 * just left the water) fades out where it is, so no fruit is ever on the frame before the card. Under Reduce Motion
 * the objects fade where they are and Flip rests in the waves. The score, result and save stay as Finish left them: a
 * fruit or puffer fish left after Finish is not a miss and costs nothing. When the cap fade starts, everything it fades
 * is well above the water, so it fades with no ring. Pausing holds the beat; the card still comes by the cap in play time.
 *
 * Planted faults (each fails a test here): the card at the old fixed time (`endBeatSeconds` ignoring what is in the
 * air); the cap fade removed (`endFade` always 1 outside Reduce Motion), so a just-tossed fruit is still drawn at the
 * card; objects still falling, or fading over the whole beat, under Reduce Motion; the cap fade starting early enough to
 * catch a toss at the waterline; a ring drawn for an object that faded; a puffer fish landing with no ring; the beat
 * counting on while the board is paused.
 */
import { describe, expect, it } from 'vitest';
import { END_UNDER_SECONDS, UNDER_Y } from '../src/arcade/games/fruit-splash/play/dolphin';
import { END_BEAT_REDUCED_SECONDS, END_BEAT_SECONDS, END_CAP_SECONDS, END_CLEAR_SECONDS, END_FADE_SECONDS, END_REST_SECONDS, endBeatSeconds, endFade, landsAfterEnd } from '../src/arcade/games/fruit-splash/play/endBeat';
import { splashFrame, type SplashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { SplashRun, type SplashFixed } from '../src/arcade/games/fruit-splash/play/run';
import { splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { splashResult, type SplashResult, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';

const noop = () => {};
const DT = 1 / 60;
const TICK = 1 / TICKS_PER_SECOND;
const view = splashView(844, 390);

type When = (s: SplashState) => boolean;
const has = (kind: 'fruit' | 'puffer') => (s: SplashState) => s.objects.some(o => o.kind === kind);
/** What must be up at Finish: a fruit and a puffer fish, a fruit, or a puffer fish. */
const BOTH: When = s => has('fruit')(s) && has('puffer')(s), FRUIT = has('fruit'), PUFFER = has('puffer');
const counts = (s: SplashState) => ({ score: s.score, sliced: s.sliced, missed: s.missed, puffed: s.puffed, bigSplashes: s.bigSplashes });

/**
 * A Free Play round where Finish is tapped while what `up` asks for is in the air and `when` holds,
 * with a pair of halves still gliding to the basket from a fruit sliced shortly before. A round is played through once
 * untouched; for a moment that fits, it is played again from a little earlier with one fruit sliced (one short swipe
 * across its middle), kept only if it sliced that fruit and the moment still fits.
 */
function finishWith(when: When, reduced: boolean, up: When = BOTH) {
  for (let seed = 1; seed < 12; seed++) {
    const plain = new SplashRun({ level: 'endless', seed, helper: false }), seen = new Map<number, SplashState>();
    plain.configure({ active: true, helper: false, onHud: noop, onEnd: noop, onDone: noop });
    // Free Play's first stretches toss one fruit at a time; its two-fruit tosses come within the first minute.
    for (let k = 0; k < 60 * TICKS_PER_SECOND; k++) {
      const at = plain.state;
      seen.set(at.tick, at);
      // Moments are tried a tenth of a second apart, so the search stays short.
      if (!up(at) || !when(at) || at.tick % (TICKS_PER_SECOND / 10)) { plain.step(TICK); continue; }
      for (let back = 0.8; back >= 0.2; back -= 0.1) {
        const from = seen.get(at.tick - Math.round(back * TICKS_PER_SECOND));
        if (!from) continue;
        for (const target of from.objects.filter(o => o.kind === 'fruit' && objectAt(o, from.tick).y > 0.25)) {
          const ends: SplashFixed[] = [], dones: SplashResult[] = [];
          const run = new SplashRun({ level: 'endless', seed, helper: false });
          run.state = from;
          run.configure({ active: true, helper: false, reduced, onHud: noop, onEnd: f => ends.push(f), onDone: r => dones.push(r) });
          const p = objectAt(target, from.tick);
          run.touchDown(1, p.x - target.r * 0.8, p.y);
          run.touchMove(1, p.x + target.r * 0.8, p.y);
          run.touchUp(1);
          while (run.state.tick < at.tick) run.step(TICK);
          const s = run.state;
          if (!s.events.some(e => e.kind === 'split' && e.id === target.id) || !up(s) || !when(s)) continue;
          const before = counts(s);
          run.finish();
          run.step(DT);
          expect(ends).toHaveLength(1);
          return { run, ends, dones, before, finished: run.state };
        }
      }
      plain.step(TICK);
    }
  }
  throw new Error('no Free Play moment found');
}

/** The beat as the board draws it: the frame after each step, up to and including the one the card's entry starts on. */
function playBeat(r: ReturnType<typeof finishWith>, reduced: boolean, pauseAt?: number) {
  const frames: { after: number; frame: SplashFrame }[] = [];
  let doneAt = -1, paused = false;
  for (let f = 0; f < 300 && doneAt < 0; f++) {
    // `pauseAt`: the board goes inactive (Pause) for a second at that point of the beat, then comes back.
    if (pauseAt !== undefined && !paused && r.run.afterEnd >= pauseAt) {
      paused = true;
      const held = r.run.afterEnd, still = splashFrame(r.run.state, view, 60, reduced, [], undefined, held);
      r.run.configure({ active: false, helper: false, reduced, onHud: noop, onEnd: f => r.ends.push(f), onDone: d => r.dones.push(d) });
      for (let k = 0; k < 60; k++) r.run.step(0);
      expect(r.dones, 'the card never opens while paused').toHaveLength(0);
      expect(r.run.afterEnd).toBe(held);
      expect(splashFrame(r.run.state, view, 60, reduced, [], undefined, r.run.afterEnd)).toEqual(still);
      r.run.configure({ active: true, helper: false, reduced, onHud: noop, onEnd: f => r.ends.push(f), onDone: d => r.dones.push(d) });
    }
    r.run.step(DT);
    if (r.dones.length) doneAt = frames.length;
    frames.push({ after: r.run.afterEnd, frame: splashFrame(r.run.state, view, 60 + f * DT, reduced, [], undefined, r.run.afterEnd) });
  }
  // A pause asked for really happened inside the beat, so its checks above ran.
  if (pauseAt !== undefined) expect(paused, `the beat reached ${pauseAt} s before the card`).toBe(true);
  return { frames, doneAt };
}

/** Nothing above or over the water: no fruit, puffer fish or half drawn, and Flip under (or at rest in the waves, under Reduce Motion). */
function clear(f: SplashFrame, reduced: boolean) {
  return f.objects.length === 0 && (f.halves.length === 0 || f.halvesFade === 0) && (reduced ? f.flip.pose === 'rest' : f.flip.y <= UNDER_Y + 1e-9);
}

/** No object goes from shown to gone above the water: it is down (with its ring) or it faded out first. */
function neverVanishes(frames: { after: number; frame: SplashFrame }[], s: SplashState, reduced: boolean) {
  for (let i = 1; i < frames.length; i++) {
    for (const o of frames[i - 1].frame.objects) {
      if (frames[i].frame.objects.some(n => n.id === o.id)) continue;
      const engine = s.objects.find(x => x.id === o.id)!;
      if (!reduced && frames[i].after * TICKS_PER_SECOND >= engine.land - s.tick) {
        const x = objectAt(engine, engine.land).x;
        expect(frames[i].frame.splashes.some(sp => Math.abs(sp.x - x) < 1e-9 && sp.age < 0.1), `object ${o.id} goes in with its ring`).toBe(true);
      } else expect(o.fade ?? 1, `object ${o.id} faded out before it went`).toBeLessThan(0.15);
    }
  }
}

describe('Free Play\'s Finish: the air clears before the card', () => {
  it('a toss that had just left the water: the cap is reached, and it fades out before the card', () => {
    // Finish while something is up that would still be in the air at the cap.
    // By construction something would still be up when the card opens, if the cap fade were not there.
    const r = finishWith(s => landsAfterEnd(s) > END_CAP_SECONDS + 0.05, false), s = r.finished;
    expect(s.phase).toBe('done');
    expect(landsAfterEnd(s)).toBeGreaterThan(END_CAP_SECONDS);
    const { frames, doneAt } = playBeat(r, false);
    expect(doneAt, 'the card never opened').toBeGreaterThan(0);
    // At Finish: a fruit, a puffer fish and a pair of halves are drawn in the air.
    const first = frames[0].frame;
    expect(first.objects.some(o => o.kind === 'fruit')).toBe(true);
    expect(first.objects.some(o => o.kind === 'puffer')).toBe(true);
    expect(first.halves.length).toBeGreaterThanOrEqual(2);
    // The card's entry starts at the cap, not before, with nothing above or over the water on its frame or the one before.
    expect(frames[doneAt].after).toBeGreaterThanOrEqual(END_CAP_SECONDS - 1e-9);
    expect(frames[doneAt].after).toBeLessThanOrEqual(END_CAP_SECONDS + DT);
    expect(clear(frames[doneAt].frame, false)).toBe(true);
    expect(clear(frames[doneAt - 1].frame, false)).toBe(true);
    // The lagoon rests before the card: nothing drawn up for the last END_REST_SECONDS.
    const lastUp = frames.findLastIndex(f => !clear(f.frame, false));
    expect(frames[doneAt].after - frames[lastUp].after).toBeGreaterThanOrEqual(END_REST_SECONDS - DT - 1e-9);
    // The capped objects faded where they were, never dropped whole.
    expect(frames.some(f => f.frame.objects.some(o => (o.fade ?? 1) < 1 && (o.fade ?? 1) > 0))).toBe(true);
    neverVanishes(frames, s, false);
  });

  it('a fruit already falling: everything is down early, the lagoon rests, then the card, inside the cap', () => {
    const r = finishWith(s => landsAfterEnd(s) < END_UNDER_SECONDS - 0.1, false, FRUIT), s = r.finished;
    const { frames, doneAt } = playBeat(r, false);
    expect(frames[0].frame.objects.some(o => o.kind === 'fruit')).toBe(true);
    expect(frames[0].frame.halves.length).toBeGreaterThanOrEqual(2);
    // Nothing up for long, so the beat is the plain one: Flip's dive and the rest.
    expect(endBeatSeconds(false, s)).toBe(END_BEAT_SECONDS);
    expect(frames[doneAt].after).toBeGreaterThanOrEqual(END_BEAT_SECONDS - 1e-9);
    expect(frames[doneAt].after).toBeLessThanOrEqual(END_BEAT_SECONDS + DT);
    expect(clear(frames[doneAt].frame, false)).toBe(true);
    expect(clear(frames[doneAt - 1].frame, false)).toBe(true);
    // Every object went in with its ring, though the engine never counted a miss: none faded.
    expect(frames.every(f => f.frame.objects.every(o => o.fade === undefined))).toBe(true);
    expect(frames.some(f => f.frame.splashes.length > 0)).toBe(true);
    neverVanishes(frames, s, false);
  });

  it('a fruit landing after Flip is under but before the cap: the beat waits for it, then rests', () => {
    const r = finishWith(s => landsAfterEnd(s) > END_UNDER_SECONDS + 0.05 && landsAfterEnd(s) < END_CLEAR_SECONDS - 0.05, false, FRUIT), s = r.finished;
    const { frames, doneAt } = playBeat(r, false);
    const wait = landsAfterEnd(s) + END_REST_SECONDS;
    expect(wait).toBeGreaterThan(END_BEAT_SECONDS);
    expect(frames[doneAt].after).toBeGreaterThanOrEqual(wait - 1e-9);
    expect(frames[doneAt].after).toBeLessThanOrEqual(wait + DT);
    expect(clear(frames[doneAt].frame, false)).toBe(true);
    expect(clear(frames[doneAt - 1].frame, false)).toBe(true);
    expect(frames.every(f => f.frame.objects.every(o => o.fade === undefined))).toBe(true);
    neverVanishes(frames, s, false);
  });

  it('the score, result and save stay as Finish left them: a fruit down after Finish is not a miss', () => {
    const r = finishWith(s => landsAfterEnd(s) > END_CAP_SECONDS + 0.05, false);
    const fixed = r.ends[0].result;
    expect(fixed).toEqual(splashResult(r.finished));
    expect(fixed.score).toBe(r.before.score);
    playBeat(r, false);
    for (let k = 0; k < 120; k++) r.run.step(DT);
    expect(r.dones).toHaveLength(1);
    // The card (and the save the arcade screen makes from onEnd) get exactly the result fixed at Finish.
    expect(r.dones[0]).toBe(fixed);
    expect(r.ends).toHaveLength(1);
    const s = r.run.state;
    expect(counts(s)).toEqual(r.before);
    expect(s.tick).toBe(r.finished.tick);
    expect(s.objects).toEqual(r.finished.objects);
  });

  it('Reduce Motion: the objects fade where they are, Flip rests in the waves, and the air is clear before the card', () => {
    const r = finishWith(s => landsAfterEnd(s) > END_CAP_SECONDS + 0.05, true), s = r.finished;
    const { frames, doneAt } = playBeat(r, true);
    expect(doneAt).toBeGreaterThan(0);
    expect(frames[doneAt].after).toBeGreaterThanOrEqual(END_BEAT_REDUCED_SECONDS - 1e-9);
    expect(frames[doneAt].after).toBeLessThanOrEqual(END_BEAT_REDUCED_SECONDS + DT);
    expect(END_BEAT_REDUCED_SECONDS).toBeLessThanOrEqual(END_CAP_SECONDS);
    const first = frames[0].frame;
    expect(first.objects.some(o => o.kind === 'fruit')).toBe(true);
    expect(first.objects.some(o => o.kind === 'puffer')).toBe(true);
    expect(first.halves.length).toBeGreaterThanOrEqual(2);
    let fading = 0;
    for (const { frame } of frames) {
      expect(frame.flip.pose).toBe('rest');
      expect(frame.splashes).toHaveLength(0);
      // Each object holds where Finish left it, fading out there.
      for (const o of frame.objects) {
        const at = objectAt(s.objects.find(x => x.id === o.id)!, s.tick);
        expect(o.x).toBe(at.x);
        expect(o.y).toBe(at.y);
        expect(o.fade).toBeLessThan(1);
        fading++;
      }
    }
    expect(fading).toBeGreaterThan(0);
    // No object on the card's frame or the one before; the halves are faded out by the card.
    expect(frames[doneAt - 1].frame.objects).toHaveLength(0);
    expect(clear(frames[doneAt].frame, true)).toBe(true);
    neverVanishes(frames, s, true);
    expect(r.dones[0]).toBe(r.ends[0].result);
  });

  it('a puffer fish in the air at Finish goes into the water with its ring, is not counted and costs nothing', () => {
    // A puffer fish due down inside the beat, before the cap fade: it lands as a missed one does.
    const r = finishWith(s => s.objects.some(o => o.kind === 'puffer' && (o.land - s.tick) / TICKS_PER_SECOND < END_CLEAR_SECONDS - END_FADE_SECONDS), false, PUFFER), s = r.finished;
    const puffer = s.objects.find(o => o.kind === 'puffer' && (o.land - s.tick) / TICKS_PER_SECOND < END_CLEAR_SECONDS - END_FADE_SECONDS)!;
    const { frames, doneAt } = playBeat(r, false);
    const shown = frames.filter(f => f.frame.objects.some(o => o.id === puffer.id));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every(f => f.frame.objects.find(o => o.id === puffer.id)!.fade === undefined)).toBe(true);
    // It went in at its landing point, with a missed fruit's ring.
    const x = objectAt(puffer, puffer.land).x;
    expect(frames.some(f => f.frame.splashes.some(sp => Math.abs(sp.x - x) < 1e-9))).toBe(true);
    neverVanishes(frames, s, false);
    expect(clear(frames[doneAt - 1].frame, false)).toBe(true);
    for (let k = 0; k < 60; k++) r.run.step(DT);
    expect(counts(r.run.state)).toEqual(r.before);
    expect(r.dones[0]).toBe(r.ends[0].result);
    expect(r.dones[0].score).toBe(r.before.score);
  });

  it('Pause in the extended beat holds it, and the card still comes by its time in play', () => {
    const r = finishWith(s => landsAfterEnd(s) > END_UNDER_SECONDS + 0.05 && landsAfterEnd(s) < END_CLEAR_SECONDS - 0.05, false, FRUIT), s = r.finished;
    const wait = landsAfterEnd(s) + END_REST_SECONDS;
    // Paused while the late fruit is still falling.
    const { frames, doneAt } = playBeat(r, false, END_UNDER_SECONDS);
    expect(frames[doneAt].after).toBeGreaterThanOrEqual(wait - 1e-9);
    expect(frames[doneAt].after).toBeLessThanOrEqual(wait + DT);
    expect(clear(frames[doneAt - 1].frame, false)).toBe(true);
    neverVanishes(frames, s, false);
    expect(r.dones[0]).toBe(r.ends[0].result);
  });

  it('Pause in the capped beat, mid-fade, holds it, and the card still comes at the cap in play time', () => {
    const r = finishWith(s => landsAfterEnd(s) > END_CAP_SECONDS + 0.05, false), s = r.finished;
    const { frames, doneAt } = playBeat(r, false, END_CLEAR_SECONDS - END_FADE_SECONDS / 2);
    expect(frames[doneAt].after).toBeGreaterThanOrEqual(END_CAP_SECONDS - 1e-9);
    expect(frames[doneAt].after).toBeLessThanOrEqual(END_CAP_SECONDS + DT);
    expect(clear(frames[doneAt - 1].frame, false)).toBe(true);
    neverVanishes(frames, s, false);
    expect(counts(r.run.state)).toEqual(r.before);
  });

  it('when the cap fade starts, everything it fades is well above the water, so it fades with no ring, then or in the rest', () => {
    const from = END_CLEAR_SECONDS - END_FADE_SECONDS;
    for (const helper of [false, true]) {
      // `checked`: objects the cap fade fades; `rested`: those due down inside the rest window, after they are gone.
      let checked = 0, rested = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const run = new SplashRun({ level: 'endless', seed, helper });
        run.configure({ active: true, helper, onHud: noop, onEnd: noop, onDone: noop });
        for (let k = 0; k < 60 * TICKS_PER_SECOND; k++) {
          const s = run.state;
          // Every 0.05 s, and Free Play seed 1's tick 499, a known toss due down inside the rest window.
          if (s.tick % 12 === 0 || s.tick === 499) {
            const done = { ...s, phase: 'done' as const };
            for (const o of s.objects.filter(o => endFade(o, s, from + 0.01, false) < 1)) {
              checked++;
              // Its whole body clear of the water from the fade's start.
              expect(objectAt(o, s.tick + from * TICKS_PER_SECOND).y, `seed ${seed} tick ${s.tick} object ${o.id}`).toBeGreaterThan(2 * o.r);
              // No ring where it is, through the fade: rings come only from objects that went in.
              for (const after of [from, from + END_FADE_SECONDS / 2, END_CLEAR_SECONDS - 0.01]) {
                const at = objectAt(o, s.tick + after * TICKS_PER_SECOND), f = splashFrame(done, view, 60, false, [], undefined, after);
                expect(f.splashes.some(sp => Math.abs(sp.x - at.x) < 1e-9)).toBe(false);
              }
              // Due down in the rest window, after it faded out: no ring where it would have gone in.
              const land = (o.land - s.tick) / TICKS_PER_SECOND;
              if (land <= END_CAP_SECONDS) {
                rested++;
                const f = splashFrame(done, view, 60, false, [], undefined, Math.min(END_CAP_SECONDS, land + 0.02)), x = objectAt(o, o.land).x;
                expect(f.splashes.some(sp => Math.abs(sp.x - x) < 1e-9), `seed ${seed} tick ${s.tick} object ${o.id}: a ring after it faded`).toBe(false);
              }
            }
            // Through the rest window, every ring is a fruit or puffer fish that really went in: a miss before Finish,
            // or one down by END_CLEAR_SECONDS that was never faded. None where nothing landed.
            const went = [
              ...s.events.filter(e => e.kind === 'splash').map(e => e.x),
              ...s.objects.filter(o => (o.land - s.tick) / TICKS_PER_SECOND <= END_CLEAR_SECONDS).map(o => objectAt(o, o.land).x),
            ];
            for (const after of [END_CLEAR_SECONDS, END_CLEAR_SECONDS + END_REST_SECONDS / 2, END_CAP_SECONDS]) {
              for (const sp of splashFrame(done, view, 60, false, [], undefined, after).splashes) {
                expect(went.some(x => Math.abs(sp.x - x) < 1e-9), `seed ${seed} tick ${s.tick} at ${after} s: a ring where nothing went in`).toBe(true);
              }
            }
          }
          run.step(TICK);
        }
      }
      expect(checked, `Helper ${helper ? 'on' : 'off'}: objects the cap fade fades`).toBeGreaterThan(50);
      expect(rested, `Helper ${helper ? 'on' : 'off'}: objects due down in the rest window`).toBeGreaterThan(5);
    }
  });

  it('a level round has nothing in the air at its end, so its beat is unchanged', () => {
    const level = splashLevel('w1-1'), run = new SplashRun({ level: 'w1-1', seed: level.seeds[0], helper: false });
    run.configure({ active: true, helper: false, onHud: noop, onEnd: noop, onDone: noop });
    for (let k = 0; k < 20000 && run.state.phase === 'play'; k++) run.step(TICK);
    expect(run.state.phase).toBe('done');
    expect(run.state.objects).toHaveLength(0);
    expect(endBeatSeconds(false, run.state)).toBe(END_BEAT_SECONDS);
    expect(endBeatSeconds(true, run.state)).toBe(END_BEAT_REDUCED_SECONDS);
  });
});
