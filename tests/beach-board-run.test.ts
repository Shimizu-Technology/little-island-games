/**
 * BB1.13 (issue #281): the 3D Beach Ball board's match outside React (play/run.ts) and what a screen reader
 * hears (play/voice.ts). The match is the real engine: the run only feeds it touches, keys and time in the
 * engine's own input shapes. Covers the exact VoiceOver lines for World 1 and Free Play, solo and two
 * players; the pause, rotation and background matrix (rally, breath, drop-in, match point and celebration);
 * and touches and keys reaching the paddles through the engine's own touch rules. All names are made up.
 */
import { describe, expect, it } from 'vitest';
import { BREATH_TICKS, COUNT_TICKS, GLIDE_SPEED, PARTY_TICKS, RIBBON_TICKS, TICK } from '../src/arcade/games/beach-ball/play/constants';
import { beachPlayFixed, type Ball, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { BeachRun, KEY_FINGER, hudOf, type BeachRunOptions } from '../src/arcade/games/beach-ball/play/run';
import { KEY_NUDGE, KEY_SPEED } from '../src/arcade/games/beach-ball/play/keys';
import { MATCH_POINT, PAUSED, RESUMED, RESUMED_TAP, pointWords, resultWords, spokenNames, startWords } from '../src/arcade/games/beach-ball/play/voice';
import { ballAt } from '../src/arcade/games/beach-ball/play/shape';

const FRAME = 1 / 60;
const NAMES = ['Wren Atoll', 'Juno Reef'] as const;
type Said = string[];

function make(o: Partial<BeachRunOptions> = {}) {
  const mode = o.mode ?? 'solo';
  const run = new BeachRun({ level: 'w1-1', seed: 7, helper: false, mode, strength: 'gentle', opening: 0, names: spokenNames(mode, mode === 'solo' ? [NAMES[0], 'Bibi ••'] : NAMES), ...o });
  const said: Said = [], ends: unknown[] = [], dones: unknown[] = [];
  const configure = (active: boolean, helper = false) => run.configure({ active, helper, onHud: () => {}, onEnd: f => ends.push(f), onDone: r => dones.push(r), onSay: w => said.push(w) });
  configure(true);
  return { run, said, ends, dones, configure };
}
const frames = (run: BeachRun, seconds: number) => {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) run.step(FRAME);
};
/** A live ball one tick from the goal at the far end of `scorer`'s court, so `scorer` wins the point on the next tick. */
const goalBall = (scorer: 0 | 1, x = 180): Ball => ballAt(x, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);
/** A live ball crossing midcourt toward Seat 0, far from any paddle. */
const rallyBall = (): Ball => ballAt(180, 300, 30, 240, 0, 240, 0, null);
/** Places a fixture state straight into the run, as a later frame would find it. */
const place = (run: BeachRun, over: Partial<BeachPlayState>) => {
  run.state = { ...run.state, ...over };
};
/** Without the leftover sub-tick time, which a pause keeps but the frozen picture does not show. */
const frozen = ({ carry: _carry, ...rest }: BeachPlayState) => rest;

describe('what a screen reader hears', () => {
  it('announces the match start with the players, the mode and the target, for World 1 and Free Play, solo and two players', () => {
    const cases: [Partial<BeachRunOptions>, string][] = [
      [{}, 'Solo match. Wren Atoll against Bibi, Gentle. First to 5 points.'],
      [{ strength: 'zippy' }, 'Solo match. Wren Atoll against Bibi, Zippy. First to 5 points.'],
      [{ mode: 'together' }, 'Two-player match. Wren Atoll against Juno Reef. First to 5 points.'],
      [{ level: 'endless', strength: 'steady' }, 'Solo Free Play. Wren Atoll against Bibi, Steady. Play as long as you like, then tap Finish.'],
      [{ level: 'endless', mode: 'together' }, 'Two-player Free Play. Wren Atoll against Juno Reef. First to 7 points.'],
    ];
    for (const [o, words] of cases) {
      const { run, said } = make(o);
      expect(said).toEqual([]);
      run.step(FRAME);
      expect(said[0], JSON.stringify(o)).toBe(words);
      expect(startWords(run.state, run.names)).toBe(words);
      run.step(FRAME);
      expect(said).toHaveLength(1);
    }
  });

  it('says every point as "<Name> scores! <P1> to <P2>", Player 1 first, in solo and two-player matches and Free Play', () => {
    for (const [o, second] of [[{}, 'Bibi'], [{ mode: 'together' as const }, 'Juno Reef'], [{ level: 'endless' as const }, 'Bibi'], [{ level: 'endless' as const, mode: 'together' as const }, 'Juno Reef']] as const) {
      const { run, said } = make(o);
      run.step(FRAME);
      place(run, { balls: [goalBall(0)] });
      run.step(FRAME);
      expect(said.at(-1), JSON.stringify(o)).toBe('Wren Atoll scores! 1 to 0');
      frames(run, (BREATH_TICKS + 10) * TICK);
      place(run, { balls: [goalBall(1)] });
      run.step(FRAME);
      expect(said.at(-1), JSON.stringify(o)).toBe(`${second} scores! 1 to 1`);
    }
    expect(pointWords(1, ['Wren Atoll', 'Bibi'], [3, 4])).toBe('Bibi scores! 3 to 4');
  });

  it('says both points of one frame in order, each with the score after it', () => {
    const { run, said } = make({ level: 'endless', mode: 'together' });
    run.step(FRAME);
    place(run, { points: [2, 2], balls: [goalBall(0, 100), goalBall(1, 260)] });
    run.step(FRAME);
    expect(said.at(-1)).toBe('Wren Atoll scores! 3 to 2 Juno Reef scores! 3 to 3');
  });

  it('says "Match point!" as the ribbon shows, 0.90 s into the breath, and never in solo Free Play', () => {
    const { run, said } = make();
    run.step(FRAME);
    place(run, { points: [3, 1], balls: [goalBall(0)] });
    run.step(FRAME);
    expect(said.at(-1)).toBe('Wren Atoll scores! 4 to 1');
    frames(run, (RIBBON_TICKS - 20) * TICK);
    expect(said).not.toContain(MATCH_POINT);
    frames(run, 0.1);
    expect(said.at(-1)).toBe('Match point!');
    expect(said.filter(w => w === MATCH_POINT)).toHaveLength(1);
    const free = make({ level: 'endless' });
    free.run.step(FRAME);
    place(free.run, { points: [9, 9], balls: [goalBall(0)] });
    frames(free.run, 1.5);
    expect(free.said.join(' ')).not.toContain(MATCH_POINT);
  });

  it('says pause and resume: a rally waits for a tap, a breath goes straight on', () => {
    const { run, said, configure } = make();
    run.step(FRAME);
    place(run, { balls: [rallyBall()] });
    configure(false);
    expect(said.at(-1)).toBe(PAUSED);
    configure(true);
    expect(said.at(-1)).toBe(RESUMED_TAP);
    expect(RESUMED_TAP).toBe('Back to the match. Tap to continue.');
    // A breath: the ball has just scored and waits on its serve spot.
    place(run, { hold: 'none', balls: [goalBall(0)] });
    run.step(FRAME);
    configure(false);
    configure(true);
    expect(said.slice(-2)).toEqual([PAUSED, RESUMED]);
    expect([PAUSED, RESUMED]).toEqual(['Paused.', 'Back to the match.']);
  });

  it('says the final result the moment it is fixed: solo win and loss, two-player, and Free Play Finish', () => {
    const solo = make();
    solo.run.step(FRAME);
    place(solo.run, { points: [4, 2], balls: [goalBall(0)] });
    solo.run.step(FRAME);
    expect(solo.said.at(-1)).toBe('Wren Atoll scores! 5 to 2 Wren Atoll wins the match, 5 to 2! What a splash!');
    const lost = make({ strength: 'steady' });
    lost.run.step(FRAME);
    place(lost.run, { points: [3, 4], balls: [goalBall(1)] });
    lost.run.step(FRAME);
    expect(lost.said.at(-1)).toBe('Bibi scores! 3 to 5 Bibi wins the match, 5 to 3. Good match!');
    const two = make({ mode: 'together' });
    two.run.step(FRAME);
    place(two.run, { points: [2, 4], balls: [goalBall(1)] });
    two.run.step(FRAME);
    expect(two.said.at(-1)).toBe('Juno Reef scores! 2 to 5 Juno Reef wins the match, 5 to 2! Great match!');
    const free = make({ level: 'endless' });
    free.run.step(FRAME);
    place(free.run, { score: 230 });
    free.run.finish();
    free.run.step(FRAME);
    expect(free.said.at(-1)).toBe('Finished! Your score is 230.');
    expect(resultWords(free.run.state, free.run.names)).toBe('Finished! Your score is 230.');
    // Free Play for two ends at 7 with a lead, as the engine decides.
    const freeTwo = make({ level: 'endless', mode: 'together' });
    freeTwo.run.step(FRAME);
    place(freeTwo.run, { points: [6, 5], balls: [goalBall(0)] });
    freeTwo.run.step(FRAME);
    expect(freeTwo.said.at(-1)).toBe('Wren Atoll scores! 7 to 5 Wren Atoll wins the match, 7 to 5! Great match!');
  });

  it('greets the match once a screen reader turns out to be on after the first frames, but never once a point is played', () => {
    const { run, said, configure } = make();
    const late = (onSay: ((w: string) => void) | null) => run.configure({ active: true, helper: false, onHud: () => {}, onEnd: () => {}, onDone: () => {}, onSay });
    late(null);
    frames(run, 0.1);
    expect(said).toEqual([]);
    configure(true);
    run.step(FRAME);
    expect(said).toEqual([startWords(run.state, run.names)]);
    run.step(FRAME);
    expect(said).toHaveLength(1);
    // A screen reader switched on after the first point hears the next point, never a late match start.
    const mid = make();
    mid.run.configure({ active: true, helper: false, onHud: () => {}, onEnd: () => {}, onDone: () => {}, onSay: null });
    frames(mid.run, 0.1);
    place(mid.run, { balls: [goalBall(0)] });
    frames(mid.run, 0.1);
    expect(mid.run.state.points).toEqual([1, 0]);
    mid.configure(true);
    frames(mid.run, 0.1);
    expect(mid.said.some(w => w.startsWith('Solo match'))).toBe(false);
  });

  it('says nothing at all while no screen reader is on', () => {
    const run = new BeachRun({ level: 'w1-1', seed: 7, helper: false, mode: 'solo', strength: 'gentle', opening: 0, names: spokenNames('solo', NAMES) });
    run.configure({ active: true, helper: false, onHud: () => {}, onEnd: () => {}, onDone: () => {}, onSay: null });
    run.step(FRAME);
    place(run, { balls: [goalBall(0)] });
    expect(() => run.step(FRAME)).not.toThrow();
  });
});

describe('pause, rotation and the background freeze everything the same way', () => {
  /** A match mid-rally with Seat 0's finger dragging, so the paddle has real speed. */
  function midRally(o: Partial<BeachRunOptions> = {}) {
    const m = make(o);
    frames(m.run, 1);
    place(m.run, { balls: [rallyBall()] });
    m.run.touchDown(1, 170, 540);
    m.run.step(FRAME);
    for (let i = 1; i <= 4; i++) {
      m.run.touchMove(1, 170 + 4 * i, 540);
      m.run.step(FRAME);
    }
    expect(m.run.state.paddles[0].finger).not.toBeNull();
    expect(m.run.state.paddles[0].pvx).not.toBe(0);
    return m;
  }
  const ways = {
    pause: (m: ReturnType<typeof make>) => { m.configure(false); },
    background: (m: ReturnType<typeof make>) => { m.configure(false); },
  };

  for (const [way, freeze] of Object.entries(ways)) {
    it(`freezes every clock, ball and paddle and lets go of every finger (${way}), then a rally waits for a tap and the 3, 2, 1 count`, () => {
      const m = midRally({ mode: 'together' });
      m.run.touchDown(2, 200, 60);
      m.run.step(FRAME);
      expect(m.run.state.paddles[1].finger).not.toBeNull();
      freeze(m);
      const held = m.run.state;
      expect(held.hold).toBe('paused');
      expect(held.paddles.map(p => [p.finger, p.pvx])).toEqual([[null, 0], [null, 0]]);
      // Paused frames pass no time: nothing moves, however long the sheet stays open.
      for (let i = 0; i < 120; i++) m.run.step(0);
      expect(m.run.state).toBe(held);
      // Touches while paused are not queued for later.
      m.run.touchDown(3, 100, 540);
      m.configure(true);
      expect(m.run.state.hold).toBe('tap');
      expect(hudOf(m.run.state)).toMatchObject({ hold: 'tap', count: null });
      frames(m.run, 1);
      expect(frozen(m.run.state)).toEqual(frozen({ ...held, hold: 'tap' }));
      // A tap starts the 1.5 s count; touches during the count claim nothing, and then the rally goes on exactly as it froze.
      m.run.touchDown(4, 180, 540);
      m.run.step(FRAME);
      expect(m.run.state.hold).toBe('count');
      expect(hudOf(m.run.state).count).toBe(3);
      m.run.touchUp(4);
      const counts = new Set<number | null>();
      let counted = FRAME;
      while (m.run.state.hold === 'count') {
        // Through the whole count the rally stays exactly as it froze.
        expect(m.run.state.balls).toEqual(held.balls);
        expect(m.run.state.tick).toBe(held.tick);
        counts.add(hudOf(m.run.state).count);
        m.run.step(FRAME);
        counted += FRAME;
      }
      expect([...counts]).toEqual([3, 2, 1]);
      expect(counted).toBeCloseTo(1.5, 1);
      frames(m.run, 2 * FRAME);
      expect(m.run.state.hold).toBe('none');
      expect(m.run.state.tick).toBeGreaterThan(held.tick);
      expect(m.run.state.paddles.map(p => p.finger)).toEqual([null, null]);
    });
  }

  it('turning the device holds a rally at "Tap to continue" at once, and never during the opening layout', () => {
    const early = make();
    early.run.step(FRAME);
    early.run.hold();
    expect(early.run.state.hold).toBe('none');
    const m = midRally();
    const before = m.run.state;
    m.run.hold();
    expect(m.run.state.hold).toBe('tap');
    expect(m.run.state.paddles.map(p => [p.finger, p.pvx])).toEqual([[null, 0], [null, 0]]);
    expect(m.run.state.balls).toEqual(before.balls);
    expect(m.said.slice(-1)).toEqual([RESUMED_TAP]);
  });

  it('comes back to a breath, a drop-in and the match point ribbon with no count', () => {
    // The opening drop-in.
    const opening = make();
    opening.run.step(FRAME);
    opening.configure(false);
    opening.configure(true);
    expect(opening.run.state.hold).toBe('none');
    // A point breath at match point, with the ribbon showing.
    const m = make();
    m.run.step(FRAME);
    place(m.run, { points: [3, 0], balls: [goalBall(0)] });
    frames(m.run, 1.2);
    expect(m.said.at(-1)).toBe(MATCH_POINT);
    const wait = m.run.state.balls[0].wait;
    m.configure(false);
    m.configure(true);
    expect(m.run.state.hold).toBe('none');
    expect(m.run.state.balls[0].wait).toBe(wait);
    m.run.step(FRAME);
    expect(m.run.state.balls[0].wait).toBeLessThan(wait);
    // The rotation path does the same.
    m.run.hold();
    expect(m.run.state.hold).toBe('none');
  });

  it('fixes the result at the winning point, freezes the celebration, and finishes it at once on resume', () => {
    for (const way of ['pause', 'rotate'] as const) {
      const m = make();
      frames(m.run, 0.3);
      place(m.run, { points: [4, 0], hits: 6, ballRally: 3, score: 460, balls: [goalBall(0)] });
      m.run.step(FRAME);
      expect(m.run.state.phase).toBe('celebrate');
      expect(m.ends).toHaveLength(1);
      expect(m.ends[0]).toEqual(beachPlayFixed(m.run.state));
      expect(m.dones).toHaveLength(0);
      frames(m.run, 0.5);
      const party = m.run.state.party;
      expect(party).toBeLessThan(PARTY_TICKS);
      // Helper switched now counts only for the next round: the fixed result keeps helped = false.
      if (way === 'pause') {
        m.configure(false, true);
        for (let i = 0; i < 30; i++) m.run.step(0);
        expect(m.run.state.party).toBe(party);
        m.configure(true, true);
      } else m.run.hold();
      expect(m.run.state.phase).toBe('cleared');
      expect(m.run.state.hold).toBe('none');
      expect(m.dones).toHaveLength(1);
      expect(m.dones[0]).toMatchObject({ cleared: true, stars: 3, helped: false, winner: 0, facts: { rally: 3 } });
      expect(m.ends).toHaveLength(1);
      frames(m.run, 1);
      expect(m.dones).toHaveLength(1);
    }
  });

  it('runs the full 1.60 s celebration with no pause, then reports the result once', () => {
    const m = make({ mode: 'together' });
    m.run.step(FRAME);
    place(m.run, { points: [1, 4], balls: [goalBall(1)] });
    m.run.step(FRAME);
    expect(m.ends).toHaveLength(1);
    frames(m.run, 1.5);
    expect(m.dones).toHaveLength(0);
    frames(m.run, 0.2);
    expect(m.dones).toEqual([expect.objectContaining({ cleared: true, winner: 1 })]);
  });

  it('Free Play Finish keeps the score, gives no level stars and needs no celebration', () => {
    const m = make({ level: 'endless' });
    m.run.step(FRAME);
    place(m.run, { score: 310, points: [3, 1] });
    m.run.finish();
    m.run.step(FRAME);
    expect(m.ends).toHaveLength(1);
    expect(m.dones).toEqual([expect.objectContaining({ cleared: false, outcome: 'stopped', stars: 0, score: 310 })]);
    // A level has no Finish.
    const level = make();
    level.run.step(FRAME);
    level.run.finish();
    level.run.step(FRAME);
    expect(level.run.state.phase).toBe('play');
  });
});

describe('touches and keys go through the engine\'s own touch rules', () => {
  it('tracks 1:1 within 48 u, glides at 1,080 u/s with no flick speed from further away, and lets go on lift', () => {
    const { run } = make();
    run.step(FRAME);
    run.touchDown(1, 180 + 40, 560);
    run.step(FRAME);
    expect(run.state.paddles[0].x).toBe(220);
    run.touchUp(1);
    run.step(FRAME);
    expect(run.state.paddles[0]).toMatchObject({ x: 220, pvx: 0, finger: null });
    run.touchDown(2, 60, 590);
    run.step(FRAME);
    const p = run.state.paddles[0];
    expect(p.glide).toBe(true);
    expect(p.pvx).toBe(0);
    // One frame holds eight whole 2 ms ticks of the engine's clock.
    expect(220 - p.x).toBeCloseTo(GLIDE_SPEED * 8 * TICK, 6);
  });

  it('in solo play any touch claims Seat 0, even at the top of the court', () => {
    const { run } = make();
    run.step(FRAME);
    run.touchDown(1, 200, 40);
    run.step(FRAME);
    expect(run.state.paddles[0].x).toBe(200);
    expect(run.state.paddles[0].finger?.id).toBe(1);
  });

  it('in two-player play each half claims its seat, an extra finger on a taken half is ignored, and a finger keeps its seat across the middle', () => {
    const { run } = make({ mode: 'together' });
    run.step(FRAME);
    run.touchDown(1, 170, 450);
    run.touchDown(2, 190, 150);
    run.touchDown(3, 90, 500);
    run.step(FRAME);
    expect(run.state.paddles.map(p => p.finger?.id)).toEqual([1, 2]);
    run.touchMove(3, 60, 500);
    run.step(FRAME);
    expect(run.state.paddles[0].x).toBe(170);
    run.touchMove(1, 200, 120);
    run.step(FRAME);
    expect(run.state.paddles[0].x).toBe(200);
    expect(run.state.paddles[1].x).toBe(190);
    run.touchUp(1);
    run.step(FRAME);
    expect(run.state.paddles.map(p => p.finger?.id ?? null)).toEqual([null, 2]);
  });

  it('slides with held arrow keys (Seat 0) and A or D (Seat 1 for two players), nudges on a quick tap, and never moves Bibi', () => {
    const { run } = make({ mode: 'together' });
    run.step(FRAME);
    run.key({ kind: 'slide', seat: 0, dir: 1 }, true);
    frames(run, 0.25);
    const slid = run.state.paddles[0].x - 180;
    expect(slid).toBeGreaterThan(KEY_SPEED * 0.2);
    expect(slid).toBeLessThan(KEY_SPEED * 0.25 + KEY_NUDGE + 1);
    expect(run.state.paddles[0].finger?.id).toBe(KEY_FINGER[0]);
    run.key({ kind: 'slide', seat: 0, dir: 1 }, false);
    frames(run, 2 * FRAME);
    expect(run.state.paddles[0].finger).toBeNull();
    // A tap: down and up before the next frame still nudges.
    run.key({ kind: 'slide', seat: 1, dir: -1 }, true);
    run.key({ kind: 'slide', seat: 1, dir: -1 }, false);
    frames(run, 2 * FRAME);
    expect(run.state.paddles[1].x).toBeCloseTo(180 - KEY_NUDGE, 6);
    // A touch on that half wins over the key.
    run.touchDown(9, 250, 100);
    run.key({ kind: 'slide', seat: 1, dir: -1 }, true);
    frames(run, 0.2);
    expect(run.state.paddles[1].x).toBe(250);
    const solo = make();
    solo.run.step(FRAME);
    solo.run.key({ kind: 'slide', seat: 1, dir: 1 }, true);
    frames(solo.run, 0.1);
    expect(solo.run.state.bibi.scripted).toBe(false);
  });

  it('a touch put down while a key is held takes that half from the key at once, and its moves count', () => {
    const { run } = make({ mode: 'together' });
    run.step(FRAME);
    run.key({ kind: 'slide', seat: 0, dir: 1 }, true);
    frames(run, 0.1);
    expect(run.state.paddles[0].finger?.id).toBe(KEY_FINGER[0]);
    const x = run.state.paddles[0].x;
    run.touchDown(5, x - 20, 560);
    run.step(FRAME);
    expect(run.state.paddles[0].finger?.id).toBe(5);
    expect(run.state.paddles[0].x).toBe(x - 20);
    run.touchMove(5, x - 40, 560);
    run.step(FRAME);
    expect(run.state.paddles[0].x).toBe(x - 40);
    // The other half's key is untouched.
    run.key({ kind: 'slide', seat: 1, dir: 1 }, true);
    run.step(FRAME);
    run.touchDown(6, 100, 560);
    run.step(FRAME);
    expect(run.state.paddles.map(p => p.finger?.id)).toEqual([5, KEY_FINGER[1]]);
  });

  it('a touch on the frame right after a key tap or a screen reader slide is not lost', () => {
    for (const before of [
      (run: BeachRun) => { run.key({ kind: 'slide', seat: 0, dir: -1 }, true); run.key({ kind: 'slide', seat: 0, dir: -1 }, false); },
      (run: BeachRun) => run.readerSlide(1),
    ]) {
      const { run } = make();
      run.step(FRAME);
      before(run);
      run.step(FRAME);
      expect(run.state.paddles[0].finger?.id).toBe(KEY_FINGER[0]);
      const x = run.state.paddles[0].x;
      run.touchDown(7, x + 30, 560);
      run.step(FRAME);
      expect(run.state.paddles[0].finger?.id).toBe(7);
      expect(run.state.paddles[0].x).toBe(x + 30);
      run.touchMove(7, x + 10, 560);
      run.step(FRAME);
      expect(run.state.paddles[0].x).toBe(x + 10);
    }
  });

  it('Space or Enter is "Tap to continue", and never claims a paddle', () => {
    const { run, configure } = make();
    frames(run, 1);
    place(run, { balls: [rallyBall()] });
    configure(false);
    configure(true);
    run.key({ kind: 'resume' }, true);
    run.step(FRAME);
    expect(run.state.hold).toBe('count');
    expect(run.state.count).toBeLessThan(COUNT_TICKS);
    expect(run.state.paddles.map(p => p.finger)).toEqual([null, null]);
  });
});
