/**
 * PP1.06: one 3D Palm Patrol round as the board drives it (play/controller.ts), on the real rules and a
 * real proved seed. Covers sliding 1:1 on the next frame, sprinting across the beach without wasted
 * tosses, lifting, the one-tap buffer, a second finger, keys on the web, Pause and turning the device in
 * every part of a round, `onEnd` at the start of a beat, Helper during a beat, and Finish.
 */
import { describe, expect, it } from 'vitest';
import { KEY_FINGER, PatrolRun, SETTLE_TICKS, type PatrolEnding } from '../src/arcade/games/palm-patrol/play/controller';
import { patrolKey } from '../src/arcade/games/palm-patrol/play/keys';
import { patrolServedSeed } from '../src/arcade/games/palm-patrol/play/seeds';
import { patrolLevel } from '../src/arcade/games/palm-patrol/patrol/levels';
import { BREATHER_NOTICE, TAP_TO_CONTINUE } from '../src/arcade/games/palm-patrol/patrol/view';
import { CLEAR_BEAT_TICKS, END_BEAT_TICKS, FIRE_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import type { PatrolHud } from '../src/arcade/games/palm-patrol/play/hud';

const FRAME = 1 / 60;
const W1 = patrolLevel('w1-1')!;

function round(level: typeof W1 | 'endless' = W1, helper = false) {
  const run = new PatrolRun(level, patrolServedSeed(level, 7), helper);
  const log = { ends: 0, done: [] as PatrolEnding[], huds: [] as PatrolHud[], order: [] as string[] };
  const configure = (active: boolean, h = helper) => run.configure({
    active, helper: h, onHud: (x) => log.huds.push(x), onCue: () => {},
    onEnd: () => { log.ends++; log.order.push('end'); }, onDone: (e) => { log.done.push(e); log.order.push('done'); },
  });
  configure(true);
  const frames = (seconds: number) => { for (let t = 0; t < seconds - 1e-9; t += FRAME) run.step(FRAME); };
  return { run, log, configure, frames };
}
const key = (code: string) => patrolKey(code, null)!;

describe('touch', () => {
  it('slides 1:1 on the very next frame, with no lag and no spring', () => {
    const { run } = round();
    expect(run.state.launcher).toBe(180);
    run.touchDown(1, 200);
    run.step(FRAME);
    expect(run.state.launcher).toBe(200);
    for (const x of [214, 230, 250, 262, 240]) {
      run.touchMove(1, x);
      run.step(FRAME);
      expect(run.state.launcher).toBe(x);
    }
    // Past either end of the rail it stops at the end.
    run.touchMove(1, 400);
    run.step(FRAME);
    expect(run.state.launcher).toBe(332);
  });

  it('sprints smoothly to a finger put down across the beach, tossing nothing until it arrives', () => {
    const { run } = round();
    run.touchDown(1, 330);
    const xs: number[] = [];
    let shotsInTransit = 0;
    for (let i = 0; i < 30; i++) {
      run.step(FRAME);
      xs.push(run.state.launcher);
      if (run.state.target === null) break;
      shotsInTransit += run.state.shots;
    }
    expect(run.state.launcher).toBe(330);
    expect(shotsInTransit).toBe(0);
    // Smooth: every step is at most 960 u/s, never a jump.
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(960 * FRAME + 18 + 1e-6);
    expect(xs.length).toBeGreaterThan(5);
    run.step(FRAME);
    expect(run.state.shots).toBe(1);
  });

  it('keeps tossing while held and stops the moment the finger lifts', () => {
    const { run, frames } = round();
    run.touchDown(1, 180);
    frames(1);
    const held = run.state.shots;
    expect(held).toBeGreaterThanOrEqual(4);
    run.touchUp(1);
    run.step(FRAME);
    const at = run.state.shots;
    frames(1);
    expect(run.state.shots).toBe(at);
  });

  it('tosses once for a quick tap, and never queues more than one for mashing', () => {
    const { run, frames } = round();
    run.touchDown(1, 180);
    run.touchUp(1);
    frames(1);
    expect(run.state.shots).toBe(1);
    // Five taps inside one cooldown: one toss now, one buffered, nothing after the finger lifts.
    for (let i = 0; i < 5; i++) {
      run.touchDown(2 + i, 180);
      run.touchUp(2 + i);
      run.step(FRAME);
    }
    expect(5 * FRAME).toBeLessThan(FIRE_TICKS / TICKS_PER_SECOND);
    frames(1.5);
    expect(run.state.shots).toBe(3);
  });

  it('ignores a second finger while the first is down', () => {
    const { run } = round();
    run.touchDown(1, 190);
    run.step(FRAME);
    run.touchDown(2, 40);
    run.touchMove(2, 30);
    run.step(FRAME);
    expect(run.state.launcher).toBe(190);
    expect(run.state.target).toBeNull();
    expect(run.state.finger?.id).toBe(1);
  });
});

describe('keys on the web', () => {
  it('slides with ArrowLeft, ArrowRight, A and D without tossing, and tosses while Space, ArrowUp or W is held', () => {
    const { run, frames } = round();
    run.key(key('ArrowLeft'), true);
    frames(0.2);
    run.key(key('ArrowLeft'), false);
    expect(run.state.launcher).toBeLessThan(180 - 40);
    expect(run.state.shots).toBe(0);
    expect(run.state.finger).toBeNull();
    const left = run.state.launcher;
    run.key(key('KeyD'), true);
    frames(0.1);
    run.key(key('KeyD'), false);
    expect(run.state.launcher).toBeGreaterThan(left);
    run.key(key('KeyA'), true);
    frames(0.05);
    run.key(key('KeyA'), false);
    for (const code of ['Space', 'ArrowUp', 'KeyW']) {
      const before = run.state.shots;
      run.key(key(code), true);
      frames(0.5);
      expect(run.state.finger?.id).toBe(KEY_FINGER);
      expect(run.state.shots - before, code).toBeGreaterThanOrEqual(2);
      // Sliding while tossing keeps the toss going.
      run.key(key('ArrowRight'), true);
      frames(0.1);
      run.key(key('ArrowRight'), false);
      expect(run.state.finger?.id).toBe(KEY_FINGER);
      run.key(key(code), false);
      run.step(FRAME);
      expect(run.state.finger).toBeNull();
      const stopped = run.state.shots;
      frames(0.5);
      expect(run.state.shots).toBe(stopped);
    }
    expect(patrolKey('KeyQ', null)).toBeNull();
    expect(patrolKey('Space', { closest: (s: string) => (s.includes('button') ? {} : null) })).toBeNull();
    expect(patrolKey('ArrowLeft', { closest: (s: string) => (s.includes('input') ? {} : null) })).toBeNull();
  });
});

describe('Pause, turning the device and going away', () => {
  it('freezes every timer and actor identically and lets go of a held finger', () => {
    const { run, configure, frames } = round('endless');
    run.touchDown(1, 180);
    frames(1);
    configure(false);
    const frozen = run.state;
    expect(frozen.phase).toBe('paused');
    expect(frozen.finger).toBeNull();
    for (let i = 0; i < 30; i++) run.step(0);
    expect(run.state).toBe(frozen);
    // A finger still down behind the sheet is not a toss when play comes back.
    run.touchUp(1);
    configure(true);
    expect(run.state.phase).toBe('ready');
    expect(run.currentHud.notice).toBe(TAP_TO_CONTINUE);
  });

  it('comes back mid-wave to "Tap to continue", then counts 3, 2, 1 for 1.5 s, ignoring touches, and plays on', () => {
    const { run, configure, frames } = round();
    frames(0.5);
    configure(false);
    const beetles = run.state.beetles.map(b => ({ ...b }));
    configure(true);
    frames(1);
    expect(run.state.phase).toBe('ready');
    expect(run.state.beetles).toEqual(beetles);
    run.touchDown(3, 100);
    run.touchUp(3);
    run.step(FRAME);
    expect(run.currentHud.countdown).toBe(3);
    expect(run.currentHud.notice).toBeNull();
    // Taps during the count do nothing.
    run.touchDown(4, 60);
    frames(0.6);
    expect(run.currentHud.countdown).toBe(2);
    expect(run.state.launcher).toBe(180);
    frames(0.9);
    expect(run.state.phase).toBe('play');
    expect(run.state.shots).toBe(0);
  });

  it('holds and comes back to "Tap to continue" when the device turns mid-wave', () => {
    const { run, frames } = round();
    run.touchDown(1, 180);
    frames(0.5);
    run.hold();
    expect(run.state.phase).toBe('ready');
    expect(run.state.finger).toBeNull();
  });

  it('holds nothing while the arena settles its opening size, nor once play is over', () => {
    const { run, frames } = round();
    expect(SETTLE_TICKS / TICKS_PER_SECOND).toBe(0.25);
    run.hold();
    expect(run.state.phase).toBe('play');
    frames(0.2);
    run.hold();
    expect(run.state.phase).toBe('play');
    frames(0.1);
    run.hold();
    expect(run.state.phase).toBe('ready');
    const after = round('endless');
    after.frames(0.5);
    after.run.finish();
    after.run.step(FRAME);
    const over = after.run.state;
    after.run.hold();
    expect(after.run.state).toBe(over);
  });

  it('resumes a breather at once, with "The beetles rest a moment" over divers regrouped in safe slots', () => {
    const { run, configure, frames } = round('endless');
    frames(15.05);
    expect(run.state.stage).toBe('breather');
    expect(run.currentHud.notice).toBe(BREATHER_NOTICE);
    expect(run.state.marchY).toBe(0);
    configure(false);
    configure(true);
    expect(run.state.phase).toBe('play');
    expect(run.currentHud.countdown).toBeNull();
    frames(1.9);
    for (const b of run.state.beetles) expect(b.y).toBeLessThanOrEqual(208);
  });

  it('calls onEnd as the ending beat starts, then the result 1.0 s later; Pause during the beat finishes it at once', () => {
    for (const pauseInBeat of [false, true]) {
      const { run, log, configure, frames } = round('endless');
      frames(0.5);
      // An arranged last heart: the ending beat has just begun.
      run.state = { ...run.state, phase: 'ending', beat: END_BEAT_TICKS, end: 'hearts', finger: null, lives: { ...run.state.lives, hearts: 0, hit: 3 } };
      run.step(FRAME);
      expect(log.ends).toBe(1);
      expect(log.done).toHaveLength(0);
      if (pauseInBeat) {
        configure(false);
        expect(log.done).toHaveLength(0);
        configure(true);
        expect(log.done).toHaveLength(1);
      } else {
        frames(0.9);
        expect(log.done).toHaveLength(0);
        frames(0.15);
        expect(log.done).toHaveLength(1);
      }
      expect(log.order).toEqual(['end', 'done']);
      expect(log.done[0].result).toMatchObject({ outcome: 'game-over', stars: 0, end: 'hearts', helped: false });
      expect(log.done[0].heartsLost).toBe(3);
    }
  });

  it('calls onEnd as the 0.6 s clear beat starts, then the result; Helper leaves helped alone; Pause finishes it at once', () => {
    for (const pauseInBeat of [false, true]) {
      const { run, log, configure, frames } = round();
      frames(0.5);
      // An arranged last net: the clear beat has just begun.
      run.state = { ...run.state, phase: 'clearing', beat: CLEAR_BEAT_TICKS, end: 'cleared', finger: null };
      run.step(FRAME);
      expect(log.ends).toBe(1);
      expect(log.done).toHaveLength(0);
      configure(true, true);
      expect(run.state.helped).toBe(false);
      if (pauseInBeat) {
        configure(false, true);
        expect(log.done).toHaveLength(0);
        configure(true, true);
        expect(log.done).toHaveLength(1);
      } else {
        frames(0.5);
        expect(log.done).toHaveLength(0);
        frames(0.15);
        expect(log.done).toHaveLength(1);
      }
      expect(log.order).toEqual(['end', 'done']);
      expect(log.done[0].result).toMatchObject({ cleared: true, outcome: 'cleared', end: 'cleared', helped: false });
    }
  });

  it('leaves the round\'s helped flag alone when Helper changes during a beat', () => {
    const { run, log, configure, frames } = round('endless');
    frames(0.3);
    run.state = { ...run.state, phase: 'ending', beat: END_BEAT_TICKS, end: 'hearts', finger: null, lives: { ...run.state.lives, hearts: 0, hit: 3 } };
    run.step(FRAME);
    configure(true, true);
    expect(run.state.helped).toBe(false);
    frames(1.1);
    expect(log.done[0].result.helped).toBe(false);
  });

  it('ends at once with the ending beat when Helper is switched off after three hits, and fixes the result then', () => {
    const { run, log, configure, frames } = round('endless', true);
    frames(0.3);
    run.state = { ...run.state, lives: { ...run.state.lives, hearts: 2, hit: 3 } };
    configure(true, false);
    expect(run.state.phase).toBe('ending');
    expect(log.ends).toBe(1);
    frames(1.05);
    expect(log.done[0].result).toMatchObject({ end: 'helper', helped: true });
  });

  it('switches Helper on mid-round: five hearts, slower play, and helped latched', () => {
    const { run, configure, frames } = round('endless');
    frames(0.5);
    configure(true, true);
    expect(run.state.helper).toBe(true);
    expect(run.state.lives.maxHearts).toBe(5);
    expect(run.state.helped).toBe(true);
    configure(true, false);
    expect(run.state.helped).toBe(true);
  });
});

describe('Endless', () => {
  it('starts with three hearts and three leaf shields from Wave 1, and Finish keeps the score with no stars', () => {
    const { run, log } = round('endless');
    expect(run.currentHud).toMatchObject({ wave: 'Wave 1', hearts: 3, maxHearts: 3, score: 0 });
    expect(run.state.shields).toEqual([3, 3, 3]);
    run.touchDown(1, 180);
    for (let i = 0; i < 600 && run.state.score === 0; i++) run.step(FRAME);
    expect(run.state.score).toBeGreaterThan(0);
    const score = run.state.score;
    run.finish();
    run.step(FRAME);
    expect(log.order).toEqual(['end', 'done']);
    expect(log.done[0].result).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0, score, end: 'finish' });
  });

  it('starts a fresh wave on the first frame with no count (Play Again)', () => {
    const { run } = round('endless');
    expect(run.state.phase).toBe('play');
    expect(run.state.stage).toBe('entry');
    expect(run.currentHud.countdown).toBeNull();
    const before = run.state.beetles.map(b => b.y);
    run.step(FRAME);
    expect(run.state.beetles.map(b => b.y)).not.toEqual(before);
  });
});

describe('World 1', () => {
  it('clears a level and reports the round once, with onEnd first', () => {
    const { run, log, frames } = round();
    run.touchDown(1, 180);
    for (let i = 0; i < 60 * 40 && !log.done.length; i++) {
      // Follow the lowest living beetle across the beach.
      const target = run.state.beetles.filter(b => b.mode !== 'net').sort((a, b) => b.y - a.y)[0];
      if (target) run.touchMove(1, target.x);
      run.step(FRAME);
    }
    expect(log.order).toEqual(['end', 'done']);
    expect(log.done[0].result).toMatchObject({ cleared: true, outcome: 'cleared', end: 'cleared' });
    expect(log.done[0].caught).toBe(5);
    frames(1);
    expect(log.done).toHaveLength(1);
  });
});
