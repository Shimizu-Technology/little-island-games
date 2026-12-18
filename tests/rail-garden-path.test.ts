import { describe, expect, it } from 'vitest';
import type { RailSquare } from '../src/arcade/games/rail-parade/three/frame';
import {
  CORNER_RADIUS,
  TailTrail,
  createSample,
  easeStep,
  memberDistance,
  RoundedPath,
  type PathSample,
} from '../src/arcade/games/rail-parade/three/path';

type Dir = 'up' | 'down' | 'left' | 'right';
const DELTA: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const COLS = 12, ROWS = 16;

/** A tiny parade that obeys the shared contract: followers step into squares the Islander left. */
function simulate(seed: number, steps: number, startLength = 6) {
  let rnd = seed;
  const rand = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let body: RailSquare[] = Array.from({ length: startLength }, (_, i) => ({ col: 6 - i, row: 9 }));
  let dir: Dir = 'right';
  const out: { body: RailSquare[]; next: RailSquare; tailHold: boolean }[] = [];
  for (let i = 0; i < steps; i++) {
    const options = (['up', 'down', 'left', 'right'] as Dir[]).filter(d => {
      const [dc, dr] = DELTA[d];
      const c = body[0].col + dc, r = body[0].row + dr;
      return c >= 0 && c < COLS && r >= 0 && r < ROWS && !body.some(s => s.col === c && s.row === r);
    });
    if (options.length === 0) break;
    if (!options.includes(dir) || rand() < 0.35) dir = options[Math.floor(rand() * options.length)];
    const [dc, dr] = DELTA[dir];
    const next = { col: body[0].col + dc, row: body[0].row + dr };
    const tailHold = body.length < 40 && rand() < 0.2;
    out.push({ body, next, tailHold });
    body = [next, ...(tailHold ? body : body.slice(0, -1))];
  }
  return out;
}

/** Every member's drawn position for one frame, the newcomer last. */
function members(path: RoundedPath, body: RailSquare[], next: RailSquare | null, progress: number, tailHold: boolean, trail: RailSquare | null = null) {
  const moving = next !== null;
  const e = moving ? easeStep(progress, false) : 0;
  path.set(next, body, e, trail);
  const out: PathSample[] = [];
  for (let i = 0; i < body.length; i++) out.push({ ...path.sample(memberDistance(i, moving, e), createSample()) });
  if (moving && tailHold) out.push({ ...path.sample(body.length, createSample()) });
  return out;
}

const isCorner = (sq: RailSquare[], k: number) => {
  if (k <= 0 || k >= sq.length - 1) return false;
  const a = [sq[k - 1].col - sq[k].col, sq[k - 1].row - sq[k].row], b = [sq[k + 1].col - sq[k].col, sq[k + 1].row - sq[k].row];
  return a[0] * b[0] + a[1] * b[1] === 0;
};

describe('Rail Parade path: one smooth line with rounded corners', () => {
  it('rounds every 90° corner with a radius of about 0.45 of a square', () => {
    expect(CORNER_RADIUS).toBeGreaterThanOrEqual(0.4);
    expect(CORNER_RADIUS).toBeLessThanOrEqual(0.5);
  });

  it('keeps every drawn centre within 0.05 of its grid position on straight runs', () => {
    const path = new RoundedPath();
    let checked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (const { body, next, tailHold } of simulate(seed, 60)) {
        for (const progress of [0, 0.13, 0.5, 0.87, 0.999]) {
          const drawn = members(path, body, next, progress, tailHold);
          const squares = [next, ...body];
          for (let i = 0; i < body.length; i++) {
            // Member i walks from squares[i + 1] (its own) to squares[i] (ahead).
            const straight = !isCorner(squares, i) && !isCorner(squares, i + 1);
            if (!straight) continue;
            const a = squares[i + 1], b = squares[i];
            const col = a.col + (b.col - a.col) * progress, row = a.row + (b.row - a.row) * progress;
            expect(Math.hypot(drawn[i].col - col, drawn[i].row - row)).toBeLessThanOrEqual(0.05);
            checked++;
          }
        }
        // Standing still, everyone not on a corner square stands on its square's centre.
        const still = members(path, body, null, 0, false);
        for (let i = 0; i < body.length; i++) {
          if (isCorner(body, i)) continue;
          expect(Math.hypot(still[i].col - body[i].col, still[i].row - body[i].row)).toBeLessThanOrEqual(0.05);
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it('never cuts a corner: every drawn point stays inside the squares it walks through, so no fence or hedge square is ever crossed', () => {
    const path = new RoundedPath();
    const s = createSample();
    for (let seed = 1; seed <= 40; seed++) {
      for (const { body, next } of simulate(seed, 60)) {
        for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
          path.set(next, body, progress);
          const squares = [next, ...body];
          for (let d = 0; d <= squares.length - 1; d += 0.02) {
            path.sample(d, s);
            const k = Math.min(squares.length - 2, Math.floor(d));
            // Only the two squares of this segment may hold the point: never a neighbouring hedge or the fence.
            const inSquare = (sq: RailSquare) => Math.abs(s.col - sq.col) <= 0.5 + 1e-9 && Math.abs(s.row - sq.row) <= 0.5 + 1e-9;
            expect(inSquare(squares[k]) || inSquare(squares[k + 1]), `seed ${seed} d ${d.toFixed(2)}`).toBe(true);
            expect(s.col).toBeGreaterThanOrEqual(-0.5);
            expect(s.col).toBeLessThanOrEqual(COLS - 0.5);
            expect(s.row).toBeGreaterThanOrEqual(-0.5);
            expect(s.row).toBeLessThanOrEqual(ROWS - 0.5);
          }
        }
      }
    }
  });

  it('glides: nobody jumps between frames, across turns, step commits and new chicks joining', () => {
    const path = new RoundedPath();
    let worst = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const steps = simulate(seed, 80);
      let previous: PathSample[] | null = null;
      const trail = new TailTrail();
      for (const { body, next, tailHold } of steps) {
        const behind = trail.update(body);
        for (let f = 0; f < 10; f++) {
          const now = members(path, body, next, f / 10, tailHold, behind);
          if (previous) {
            // The line after a commit is one longer when a chick joined; compare everyone who was there.
            for (let i = 0; i < Math.min(previous.length, now.length); i++) {
              const jump = Math.hypot(now[i].col - previous[i].col, now[i].row - previous[i].row);
              worst = Math.max(worst, jump);
            }
          }
          previous = now;
        }
      }
    }
    // A tenth of a step is 0.1 square; nothing may move further than that in one frame.
    expect(worst).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it('turns followers smoothly around the corners (no 90° snaps) on the same path the Islander laid', () => {
    const path = new RoundedPath();
    let worstTurn = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let previous: PathSample[] | null = null;
      const trail = new TailTrail();
      for (const { body, next, tailHold } of simulate(seed, 80)) {
        const behind = trail.update(body);
        for (let f = 0; f < 20; f++) {
          const now = members(path, body, next, f / 20, tailHold, behind);
          if (previous) {
            for (let i = 1; i < Math.min(previous.length, now.length); i++) {
              const a = Math.atan2(previous[i].dirRow, previous[i].dirCol), b = Math.atan2(now[i].dirRow, now[i].dirCol);
              let d = Math.abs(b - a) % (Math.PI * 2);
              if (d > Math.PI) d = Math.PI * 2 - d;
              worstTurn = Math.max(worstTurn, d);
            }
          }
          previous = now;
        }
      }
    }
    // Each follower moves 0.05 square per frame here; a 0.45 arc turns 90° over about 0.9 square of path.
    expect(worstTurn).toBeLessThan(Math.PI / 6);
  });

  it('keeps the Islander on the centre line out of a turn, and the corner fully round once it has left', () => {
    const path = new RoundedPath();
    const s = createSample();
    const body = [{ col: 5, row: 5 }, { col: 4, row: 5 }, { col: 3, row: 5 }];
    const next = { col: 5, row: 4 };
    for (const e of [0, 0.3, 0.6, 1]) {
      path.set(next, body, e);
      path.sample(memberDistance(0, true, e), s);
      expect(s.col).toBeCloseTo(5, 9);
      expect(s.row).toBeCloseTo(5 - e, 9);
    }
    // After the step, the corner at the old square is a full quarter circle for Rilla and the chicks.
    path.set(null, [next, ...body.slice(0, 2)], 0);
    expect(path.radius[1]).toBeCloseTo(CORNER_RADIUS, 9);
    path.sample(1, s);
    const off = (1 - Math.SQRT1_2) * CORNER_RADIUS;
    expect(s.col).toBeCloseTo(5 - off, 9);
    expect(s.row).toBeCloseTo(5 - off, 9);
  });

  it('glides steadily in the arcade and eases Clever Chicks’ single steps', () => {
    expect(easeStep(0.25, false)).toBeCloseTo(0.25, 9);
    expect(easeStep(0.25, true)).toBeLessThan(0.25);
    expect(easeStep(0.75, true)).toBeGreaterThan(0.75);
    for (const learning of [false, true]) {
      expect(easeStep(0, learning)).toBe(0);
      expect(easeStep(1, learning)).toBe(1);
    }
  });
});
