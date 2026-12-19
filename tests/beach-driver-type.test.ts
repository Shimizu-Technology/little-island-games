/**
 * BB1.20: a board's `driver` (the test build's watchable fixture) may read the match and make a child's touches,
 * but the type it is given stops it from writing the match's state at any depth or stepping the rules itself.
 * The checks below are compile-time: `npm run typecheck` fails if any of the marked writes becomes allowed.
 */
import { describe, expect, it } from 'vitest';
import type { BeachDriverRun } from '../src/arcade/games/beach-ball/play/run';

/** Every line here is a write a driver must not be able to make, so each one is expected to fail to compile. */
function forbiddenWrites(run: BeachDriverRun) {
  // @ts-expect-error A driver cannot move the Free Play tier on.
  run.state.tier = 5;
  // @ts-expect-error A driver cannot change the score.
  run.state.points[0] = 20;
  // @ts-expect-error A driver cannot change a ball's speed.
  run.state.balls[0].vy = 0;
  // @ts-expect-error A driver cannot move a paddle except by a touch.
  run.state.paddles[0].x = 180;
  // @ts-expect-error A driver cannot replace the state.
  run.state = run.state;
  // @ts-expect-error A driver cannot step the rules itself.
  run.step(1);
}

/** What a driver may do: read the match, and touch, tap and finish as a child can. */
function allowedUse(run: BeachDriverRun) {
  if (!run.active || run.state.phase !== 'play') return;
  run.touchDown(-4, run.state.paddles[0].x, 0);
  run.touchMove(-4, 120, 0);
  run.touchUp(-4);
  run.readerTap();
  run.finish();
}

describe("the board's driver type", () => {
  it('compiles the allowed uses and refuses the forbidden writes', () => {
    expect(typeof forbiddenWrites).toBe('function');
    expect(typeof allowedUse).toBe('function');
  });
});
