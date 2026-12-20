/**
 * PP1.18 (issue #421): when the Crown is the last beetle of a level, its whole 1.2 s celebration plays before the
 * result shows, and the round's result is fixed the moment it is netted. A level whose last beetle is not the Crown
 * ends as it always has.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { patrolFixed, patrolResult, type PatrolInput, type PatrolState } from '../src/arcade/games/palm-patrol/patrol/engine';
import { courseFor, fixedCourse, patrolLevel, patrolLevels, soloCrown } from '../src/arcade/games/palm-patrol/patrol/levels';
import { CLEAR_BEAT_TICKS, CROWN_BEAT_TICKS, NET_TICKS, RAIL_Y } from '../src/arcade/games/palm-patrol/patrol/tuning';
import { CROWN_RISE, patrolView, viewIn } from '../src/arcade/games/palm-patrol/patrol/view';
import { PatrolRun, type PatrolEnding } from '../src/arcade/games/palm-patrol/play/controller';
import { CONFETTI_SECONDS, Effects } from '../src/arcade/games/palm-patrol/play/effects';
import type { PatrolMoment } from '../src/arcade/games/palm-patrol/play/moments';
import { PatrolStage } from '../src/arcade/games/palm-patrol/play/scene';
import { aimFor, clone, FINGER, FRAME, over, pilot, plainWave, real, start, tick, TICK, ticks, type Engine } from './helpers/patrol';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** Plays with the careful pilot to the first tick the round's play is over. */
function toEnd(e: Engine, from: PatrolState) {
  let first: PatrolState | null = null;
  pilot(e, from, { frame: TICK, onState: (s) => { if (!first && s.phase !== 'play') first = s; } });
  return first as unknown as PatrolState;
}
/** A calm wave that drops a bubble, then the Crown alone: the level ends on the Crown with the bubble still falling. */
const crownWave = { ...plainWave([1], { sway: 0 }), formation: 'crown' as const, slots: soloCrown };
const withBubble = fixedCourse([plainWave([5], { sway: 0, drop: 3 }), crownWave], { level: patrolLevel('w1-8')! });
const DRAW = { width: 390, height: 844, overlayTop: 48, cheer: null, launcher: 'island' as const };

describe('the Crown as a level\'s last beetle', () => {
  it('celebrates for 1.2 s in every world\'s level 8 that ends on it alone, with the result fixed as it is netted', () => {
    for (const world of ['w1', 'w2', 'w3', 'w4', 'w5'] as const) {
      const s = toEnd(real, start(patrolLevel(`${world}-8`)!, 3, true));
      expect([s.phase, s.end, s.beat, s.cue], world).toEqual(['clearing', 'cleared', CROWN_BEAT_TICKS, 'clear']);
      expect(CROWN_BEAT_TICKS / 300, 'as long as its confetti').toBe(CONFETTI_SECONDS);
      expect(real.validate(s), world).toBe(true);
      // Nothing a child does counts any more: no toss, no slide, no Helper, no Finish.
      for (const input of [{ type: 'down', id: FINGER, x: 60 }, { type: 'move', id: FINGER, x: 60 }, { type: 'up', id: FINGER }, { type: 'helper', value: !s.helper }, { type: 'finish' }] as PatrolInput[]) expect(real.reduce(s, input)).toBe(s);
      let at = s;
      for (let i = 1; i < CROWN_BEAT_TICKS; i++) {
        at = real.step(at, tick, TICK);
        expect({ ...at, beat: s.beat, carry: s.carry }, `${world} tick ${i}`).toEqual(s);
      }
      expect(real.validate(at)).toBe(true);
      // It ends on the very state the level cleared to before it had a celebration, so nothing saved changes.
      const done = real.step(at, tick, TICK);
      expect({ ...done, carry: 0 }).toEqual({ ...s, phase: 'cleared', beat: 0, bubbles: [], carry: 0, ...(s.bubbles.length ? { cue: 'pop', event: s.event + 1 } : {}) });
      expect(patrolResult(done)).toEqual(patrolFixed(s));
      expect(patrolFixed(s)).toMatchObject({ cleared: true, outcome: 'cleared' });
    }
  });

  it('glides a bubble still falling home over the same 1.2 s', () => {
    const e = over(withBubble), s = toEnd(e, e.create(1));
    expect([s.phase, s.beat, s.bubbles.length]).toEqual(['clearing', CROWN_BEAT_TICKS, 1]);
    const last = viewIn(withBubble, ticks(e, s, CROWN_BEAT_TICKS - 1)).bubbles[0];
    expect(Math.hypot(last.x - s.launcher, last.y - RAIL_Y)).toBeLessThan(2);
    expect(ticks(e, s, CROWN_BEAT_TICKS)).toMatchObject({ phase: 'cleared', bubbles: [], cue: 'pop' });
  });

  it('keeps W6-8\'s celebration for a Crown netted last, and clears at once when an escort is', () => {
    const level = patrolLevel('w6-8')!, diamond = courseFor(level, 3).wave(4);
    const e = over(fixedCourse([{ ...diamond, sway: 0, dives: null }], { level }));
    // The diamond settled, with only one beetle left, one net from the end.
    const settled = ticks(e, e.create(1), 460);
    const ends = (crown: boolean) => {
      const id = diamond.slots.findIndex((x) => (x.kind === 'crown') === crown);
      return toEnd(e, { ...clone(settled), beetles: settled.beetles.filter((b) => b.id === id).map((b) => ({ ...b, hp: 1 })) });
    };
    expect(ends(true)).toMatchObject({ phase: 'clearing', beat: CROWN_BEAT_TICKS });
    expect(ends(false)).toMatchObject({ phase: 'cleared', beat: 0, cue: 'clear' });
  });

  it('leaves every other level\'s end alone: at once, or 0.6 s for a falling bubble', () => {
    for (const id of ['w1-5', 'w2-3', 'w3-2'] as const) {
      const s = toEnd(real, start(patrolLevel(id)!, 2, true));
      expect([s.phase, s.beat], id).toEqual(s.bubbles.length ? ['clearing', CLEAR_BEAT_TICKS] : ['cleared', 0]);
    }
    expect(patrolLevels.filter((l) => l.id.endsWith('-8'))).toHaveLength(6);
  });

  it('freezes while paused and finishes at once on the way back, as the clear beat does', () => {
    const s = ticks(real, toEnd(real, start(patrolLevel('w1-8')!, 2)), 90), paused = real.reduce(s, { type: 'pause' });
    expect([paused.phase, paused.back, paused.beat]).toEqual(['paused', 'clearing', CROWN_BEAT_TICKS - 90]);
    expect(real.validate(paused)).toBe(true);
    expect(real.step(paused, tick, 5)).toBe(paused);
    expect(real.reduce(paused, { type: 'helper', value: true })).toBe(paused);
    const back = real.reduce(paused, { type: 'resume' });
    expect([back.phase, back.count, back.beat]).toEqual(['cleared', 0, 0]);
    expect(patrolResult(back)).toEqual(patrolFixed(s));
  });
});

describe('the celebration on screen', () => {
  it('floats the Crown up in view the whole time while husks in the air fly on and off the top', () => {
    let s = toEnd(real, start(patrolLevel('w1-8')!, 2));
    s = { ...s, husks: [{ x: 60, y: 400, volley: s.shots - 1, landed: false }] };
    const from = s.beetles[0], ys: number[] = [];
    expect([from.mode, from.left]).toEqual(['net', NET_TICKS]);
    for (let i = 0; i < CROWN_BEAT_TICKS; i++) {
      const v = patrolView(s);
      expect(v.beetles).toHaveLength(1);
      expect(v.beetles[0].netted).toBeCloseTo(i / CROWN_BEAT_TICKS, 9);
      ys.push(v.beetles[0].y);
      if (i === 60) expect(v.husks[0].y).toBeLessThan(300);
      if (i === 300) expect(v.husks).toEqual([]);
      s = real.step(s, tick, TICK);
    }
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThan(ys[i - 1]);
    expect(from.y - ys[ys.length - 1]).toBeGreaterThan(CROWN_RISE * 0.99);
    // Still whole below the top of the grove as it ends.
    expect(ys[ys.length - 1] - 31.5).toBeGreaterThan(0);
  });

  for (const reduced of [false, true])
    it(`draws ${reduced ? 'no blossoms under Reduce Motion, only the Crown floating' : 'the blossoms and the spinning crown to the end'}, and chimes for no bubble`, () => {
      const run = new PatrolRun(patrolLevel('w1-8')!, 2, false), effects = new Effects(), stage = new PatrolStage(defaultLook, { launcher: 'island' });
      const heard: PatrolMoment[] = [], fixed: PatrolEnding[] = [], done: PatrolEnding[] = [];
      run.configure({ active: true, helper: false, onHud: () => {}, onCue: (m) => heard.push(m), onEnd: (x) => fixed.push(x), onDone: (x) => done.push(x) });
      type Pool = { mesh: { visible: boolean; count: number } };
      const grove = stage.grove as unknown as { pieces: { blossom: Pool; gold: Pool }; crownHats: { lit: Pool } };
      const n = (b: Pool) => (b.mesh.visible ? b.mesh.count : 0);
      let clock = 0, wave = 1, down = false, frames = 0, blossoms = 0, crowns = 0, chimes = 0;
      for (let i = 0; i < 60 * 90 && !done.length; i++) {
        const aim = run.state.phase === 'play' ? aimFor(real, run.state) : null;
        if (aim) { if (down) run.touchMove(1, aim.x); else run.touchDown(1, aim.x); down = true; }
        run.step(FRAME);
        clock += FRAME;
        if (effects.observe(run.view, run.state, clock, run.state.wave !== wave)) chimes++;
        wave = run.state.wave;
        stage.update(run.view, { ...DRAW, clock, reducedMotion: reduced, fx: effects.frame(run.view, clock) });
        if (run.state.phase !== 'clearing') continue;
        if (!frames++) {
          // The result is passed on once, on the frame the Crown is netted, before the card may show.
          expect([fixed.length, done.length]).toEqual([1, 0]);
          expect(heard).toEqual(expect.arrayContaining(['net', 'crown-net', 'clear']));
        }
        if (n(grove.pieces.blossom) > 0 && n(grove.pieces.gold) > 0) blossoms++;
        crowns += n(grove.crownHats.lit);
      }
      expect(frames * FRAME).toBeGreaterThan(1.15);
      expect(frames * FRAME).toBeLessThanOrEqual(1.2 + FRAME);
      expect(crowns).toBe(frames);
      // The very last frame's scraps have shrunk to nothing.
      if (reduced) expect(blossoms).toBe(0);
      else expect(blossoms).toBeGreaterThanOrEqual(frames - 2);
      expect(done).toEqual(fixed);
      expect(heard).not.toContain('pop');
      expect(chimes).toBe(0);
      stage.dispose();
    });
});
