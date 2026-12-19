/**
 * Rail Parade turn latency (issue #382), measured on the real path a child's swipe takes:
 * touch points into the round (`ParadeRun.touchDown/Move/Up`, the same pure `SwipeGesture` both
 * platforms feed), the controller's next-frame input, the engine, and the stage that lays out the
 * 3D garden (`ParadeStage` → `RailGarden`). Frames are 60 a second, as the board draws them.
 *
 * A round goes right along row 12. On its second step a swipe up (or down) is recognised at a chosen
 * share of that step, in wall time between two frames; the next frame takes it. From that moment:
 *
 * - first: ms to the first drawn frame where the Islander visibly leaves the straight line toward
 *   the new way: its drawn heading has turned at least 5° toward it, or its drawn position has moved
 *   at least 0.02 square toward it;
 * - feedback: ms to the frame that sends the turn's swoosh and haptic;
 * - complete: ms to the first drawn frame where the Islander's heading is within 5° of the new way
 *   and it walks the new lane (within 0.02 square of the turn square's centre line).
 *
 * Wall time here is the frames' own clock, so a frame drawn at k/60 s shows the state at k/60 s.
 */
import { defaultLook } from '../../src/islander/look';
import type { Direction } from '../../src/arcade/games/grid/rules';
import { paradeLevel, paradeServedSeed, type ParadeLevel } from '../../src/arcade/games/rail-parade/parade/levels';
import { ParadeRun } from '../../src/arcade/games/rail-parade/play/controller';
import type { ParadeSound } from '../../src/arcade/games/rail-parade/play/reactions';
import { ParadeStage } from '../../src/arcade/games/rail-parade/play/scene';
import { colToX, rowToZ } from '../../src/arcade/games/rail-parade/three/frame';
import { headingYaw } from '../../src/arcade/games/rail-parade/three/path';

export const FRAME_MS = 1000 / 60;
/** A turn has visibly started at this much heading or this much sideways travel toward the new way. */
export const START_DEGREES = 5;
export const START_SQUARES = 0.02;
/** A turn is complete within this much heading of the new way, on the new lane within this much. */
export const DONE_DEGREES = 5;
export const DONE_SQUARES = 0.02;

export type SteeringSpeed = { name: string; level: ParadeLevel | 'endless'; helper: boolean };
/** The four speeds of the brief: W1-1 (263 ms a step), W6-8 (172), Endless at the start (238), Helper W1-1 (329). */
export const SPEEDS: readonly SteeringSpeed[] = [
  { name: 'W1-1', level: paradeLevel('w1-1')!, helper: false },
  { name: 'W6-8', level: paradeLevel('w6-8')!, helper: false },
  { name: 'Endless start', level: 'endless', helper: false },
  { name: 'Helper W1-1', level: paradeLevel('w1-1')!, helper: true },
];
/**
 * Where in the step the swipe is recognised: every 30th of it, 0%, 3.3%, ... 96.7% (10%, 20%, ...
 * 90% among them). A thirtieth of none of the four steps is close to a whole number of frames
 * (8.8, 5.7, 7.9 and 11.0 ms against 16.7), so at every speed the swipes land all across the wait
 * for the next frame, not in one slice of it (20ths of Helper's 329 ms step, 16.45 ms, sampled
 * only 4 ms of it).
 */
export const SHARES: readonly number[] = Array.from({ length: 30 }, (_, i) => i / 30);

export type SteeringSample = {
  speed: string;
  share: number;
  way: 'up' | 'down';
  stepMs: number;
  first: number | null;
  feedback: number | null;
  complete: number | null;
  /** Swooshes for this one turn (must be exactly one). */
  swooshes: number;
};

const CENTRE = { x: 200, y: 400 };
const angle = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const DEG = Math.PI / 180;

/** One swipe, `share` of the way through the parade's second step, toward `way`. */
export function measureTurn(speed: SteeringSpeed, share: number, way: 'up' | 'down'): SteeringSample {
  const run = new ParadeRun(speed.level, paradeServedSeed(speed.level, 0), speed.helper);
  const sounds: { at: number; sound: ParadeSound }[] = [];
  let wall = 0;
  run.configure({ active: true, helper: speed.helper, onHud: () => {}, onSound: (sound) => sounds.push({ at: wall, sound }), onEnd: () => {}, onDone: () => {} });
  const stage = new ParadeStage({ world: speed.level === 'endless' ? 'w1' : speed.level.world, look: defaultLook, outfit: 'island' });
  const root = stage.garden.islander.root;
  const cols = speed.level === 'endless' ? 12 : speed.level.cols;
  const rows = speed.level === 'endless' ? 16 : speed.level.rows;
  const frame = () => {
    // The frame drawn at `wall` (its sounds start with it).
    wall += FRAME_MS;
    run.step(FRAME_MS / 1000);
    stage.update(run.state, FRAME_MS / 1000, 390, 844, false);
  };
  try {
    // A swipe right starts the line along row 12, already facing right: its first step, col 4 to 5.
    run.turn('right');
    frame();
    const stepMs = run.state.move!.ms;
    // The second step, col 5 to 6, starts as the first ends; the swipe is made on it.
    const stepStart = wall - run.state.move!.elapsed + stepMs;
    const swipeAt = stepStart + share * stepMs;
    // Frames up to the one whose interval holds the swipe; the swipe lands between frames.
    while (wall + FRAME_MS < swipeAt - 1e-9) frame();
    const heard = sounds.length;
    const dy = way === 'up' ? -1 : 1;
    run.touchDown(1, CENTRE.x, CENTRE.y);
    // The finger travels 1 point per move event; the swipe is recognised at exactly 18.
    for (let d = 1; d <= 18; d++) run.touchMove(1, CENTRE.x, CENTRE.y + dy * d);
    run.touchUp(1);
    const z0 = rowToZ(rows, 12),
      fromYaw = headingYaw(1, 0),
      toYaw = headingYaw(0, dy),
      sign = Math.sign(angle(fromYaw, toYaw));
    let first: number | null = null,
      complete: number | null = null,
      lane: number | null = null;
    for (let i = 0; i < 120 && complete === null; i++) {
      frame();
      // The turn square: where the Islander stands when the step the new way starts.
      if (lane === null && run.state.direction === way) lane = colToX(cols, run.state.body[0].col);
      const turned = sign * angle(fromYaw, root.rotation.y),
        side = dy * (root.position.z - z0);
      if (first === null && (turned >= START_DEGREES * DEG || side >= START_SQUARES)) first = wall - swipeAt;
      if (lane !== null && Math.abs(angle(root.rotation.y, toYaw)) <= DONE_DEGREES * DEG && Math.abs(root.position.x - lane) <= DONE_SQUARES) complete = wall - swipeAt;
    }
    // A swipe in the frame that holds the square is taken by that frame, before the square: col 5.
    if (lane === null || (lane !== colToX(cols, 6) && lane !== colToX(cols, 5))) throw new Error(`${speed.name} ${share}: the turn was not made at col 5 or 6`);
    const swooshes = sounds.slice(heard).filter((s) => s.sound === 'turn' || s.sound === 'save');
    return { speed: speed.name, share, way, stepMs, first, feedback: swooshes.length ? swooshes[0].at - swipeAt : null, complete, swooshes: swooshes.length };
  } finally {
    stage.dispose();
  }
}

export type Spread = { min: number; median: number; max: number };
const spread = (v: number[]): Spread => {
  const s = [...v].sort((a, b) => a - b);
  return { min: s[0], median: s.length % 2 ? s[(s.length - 1) >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2, max: s[s.length - 1] };
};

export type SteeringRow = { speed: string; stepMs: number; first: Spread; feedback: Spread; complete: Spread; samples: SteeringSample[] };

/** Every speed, every share, both ways. */
export function measureAll(speeds: readonly SteeringSpeed[] = SPEEDS, shares: readonly number[] = SHARES): SteeringRow[] {
  return speeds.map((speed) => {
    const samples: SteeringSample[] = [];
    for (const share of shares) for (const way of ['up', 'down'] as const) samples.push(measureTurn(speed, share, way));
    const nums = (k: 'first' | 'feedback' | 'complete') => samples.map((s) => s[k] ?? Infinity);
    return { speed: speed.name, stepMs: samples[0].stepMs, first: spread(nums('first')), feedback: spread(nums('feedback')), complete: spread(nums('complete')), samples };
  });
}

const ms = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}` : '—');
/** A Markdown table: min / median / max ms per speed. */
export function steeringTable(rows: readonly SteeringRow[]): string {
  const cell = (s: Spread) => `${ms(s.min)} / ${ms(s.median)} / ${ms(s.max)}`;
  return [
    '| Speed | Step | (a) first change | (b) swoosh + haptic | (c) complete |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.speed} | ${r.stepMs} ms | ${cell(r.first)} | ${cell(r.feedback)} | ${cell(r.complete)} |`),
  ].join('\n');
}

export type { Direction };
