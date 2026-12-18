/**
 * Rail Parade path checks (three/path.ts) for tests/rail-garden-path.test.ts: the drawn line stays on
 * the grid on straight runs, never cuts a corner into a neighbouring square, and glides and turns
 * without jumps. Each check walks thousands of frames of simulated parades (millions of points for
 * the corners), so it collects measures and problems in plain code and the test asserts once on
 * them; one test assertion per point took minutes.
 */
import type { RailSquare } from "../../src/arcade/games/rail-parade/three/frame";
import { createSample, easeStep, memberDistance, RoundedPath, TailTrail, type PathSample } from "../../src/arcade/games/rail-parade/three/path";

/** Seeds: straight runs and corners walk 60 steps each, glides and turns 80. */
export const SEEDS = { short: seeds(1, 40), long: seeds(1, 30) };

function seeds(from: number, to: number) {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

type Dir = "up" | "down" | "left" | "right";
const DELTA: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const COLS = 12,
  ROWS = 16;

/** A tiny parade that obeys the shared contract: followers step into squares the Islander left. */
export function simulate(seed: number, steps: number, startLength = 6) {
  let rnd = seed;
  const rand = () => (rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let body: RailSquare[] = Array.from({ length: startLength }, (_, i) => ({ col: 6 - i, row: 9 }));
  let dir: Dir = "right";
  const out: { body: RailSquare[]; next: RailSquare; tailHold: boolean }[] = [];
  for (let i = 0; i < steps; i++) {
    const options = (["up", "down", "left", "right"] as Dir[]).filter((d) => {
      const [dc, dr] = DELTA[d];
      const c = body[0].col + dc,
        r = body[0].row + dr;
      return c >= 0 && c < COLS && r >= 0 && r < ROWS && !body.some((s) => s.col === c && s.row === r);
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
export function members(path: RoundedPath, body: RailSquare[], next: RailSquare | null, progress: number, tailHold: boolean, trail: RailSquare | null = null) {
  const moving = next !== null;
  const e = moving ? easeStep(progress, false) : 0;
  path.set(next, body, e, trail);
  const out: PathSample[] = [];
  for (let i = 0; i < body.length; i++) out.push({ ...path.sample(memberDistance(i, moving, e), createSample()) });
  if (moving && tailHold) out.push({ ...path.sample(body.length, createSample()) });
  return out;
}

export const isCorner = (sq: RailSquare[], k: number) => {
  if (k <= 0 || k >= sq.length - 1) return false;
  const a = [sq[k - 1].col - sq[k].col, sq[k - 1].row - sq[k].row],
    b = [sq[k + 1].col - sq[k].col, sq[k + 1].row - sq[k].row];
  return a[0] * b[0] + a[1] * b[1] === 0;
};

/** Straight runs: how far any drawn centre strays from its grid position, moving and standing still. */
export function straightRuns(seedList: readonly number[]) {
  const path = new RoundedPath();
  let checked = 0,
    worst = 0,
    worstStill = 0;
  for (const seed of seedList) {
    for (const { body, next, tailHold } of simulate(seed, 60)) {
      for (const progress of [0, 0.13, 0.5, 0.87, 0.999]) {
        const drawn = members(path, body, next, progress, tailHold);
        const squares = [next, ...body];
        for (let i = 0; i < body.length; i++) {
          // Member i walks from squares[i + 1] (its own) to squares[i] (ahead).
          if (isCorner(squares, i) || isCorner(squares, i + 1)) continue;
          const a = squares[i + 1],
            b = squares[i];
          const col = a.col + (b.col - a.col) * progress,
            row = a.row + (b.row - a.row) * progress;
          worst = Math.max(worst, Math.hypot(drawn[i].col - col, drawn[i].row - row));
          checked++;
        }
      }
      // Standing still, everyone not on a corner square stands on its square's centre.
      const still = members(path, body, null, 0, false);
      for (let i = 0; i < body.length; i++) {
        if (isCorner(body, i)) continue;
        worstStill = Math.max(worstStill, Math.hypot(still[i].col - body[i].col, still[i].row - body[i].row));
      }
    }
  }
  return { seeds: seedList.length, checked, worst, worstStill };
}

/** Corners: every drawn point lies inside one of the two squares of its segment and inside the fence. */
export function cornerCuts(seedList: readonly number[]) {
  const path = new RoundedPath();
  const s = createSample();
  const problems: string[] = [];
  let points = 0,
    outside = 0;
  const inSquare = (sq: RailSquare) => Math.abs(s.col - sq.col) <= 0.5 + 1e-9 && Math.abs(s.row - sq.row) <= 0.5 + 1e-9;
  for (const seed of seedList) {
    for (const { body, next } of simulate(seed, 60)) {
      for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
        path.set(next, body, progress);
        const squares = [next, ...body];
        for (let d = 0; d <= squares.length - 1; d += 0.02) {
          path.sample(d, s);
          points++;
          const k = Math.min(squares.length - 2, Math.floor(d));
          // Only the two squares of this segment may hold the point: never a neighbouring hedge or the fence.
          const inside = inSquare(squares[k]) || inSquare(squares[k + 1]);
          const inGarden = s.col >= -0.5 && s.col <= COLS - 0.5 && s.row >= -0.5 && s.row <= ROWS - 0.5;
          if (inside && inGarden) continue;
          outside++;
          // Keep the first few for the message; `outside` counts them all.
          if (problems.length < 10) problems.push(`seed ${seed} progress ${progress} d ${d.toFixed(2)}: (${s.col.toFixed(3)}, ${s.row.toFixed(3)}) ${inside ? "past the fence" : "in a neighbouring square"}`);
        }
      }
    }
  }
  return { seeds: seedList.length, points, outside, problems };
}

/** Glides: the furthest anyone moves in one frame (a tenth of a step), across turns, commits and joins. */
export function glides(seedList: readonly number[]) {
  const path = new RoundedPath();
  let worst = 0,
    compared = 0;
  for (const seed of seedList) {
    let previous: PathSample[] | null = null;
    const trail = new TailTrail();
    for (const { body, next, tailHold } of simulate(seed, 80)) {
      const behind = trail.update(body);
      for (let f = 0; f < 10; f++) {
        const now = members(path, body, next, f / 10, tailHold, behind);
        // The line after a commit is one longer when a chick joined; compare everyone who was there.
        if (previous)
          for (let i = 0; i < Math.min(previous.length, now.length); i++) {
            worst = Math.max(worst, Math.hypot(now[i].col - previous[i].col, now[i].row - previous[i].row));
            compared++;
          }
        previous = now;
      }
    }
  }
  return { seeds: seedList.length, compared, worst };
}

/** Turns: the largest change of a follower's heading between frames of a twentieth of a step. */
export function turns(seedList: readonly number[]) {
  const path = new RoundedPath();
  let worst = 0,
    compared = 0;
  for (const seed of seedList) {
    let previous: PathSample[] | null = null;
    const trail = new TailTrail();
    for (const { body, next, tailHold } of simulate(seed, 80)) {
      const behind = trail.update(body);
      for (let f = 0; f < 20; f++) {
        const now = members(path, body, next, f / 20, tailHold, behind);
        if (previous) {
          for (let i = 1; i < Math.min(previous.length, now.length); i++) {
            const a = Math.atan2(previous[i].dirRow, previous[i].dirCol),
              b = Math.atan2(now[i].dirRow, now[i].dirCol);
            let d = Math.abs(b - a) % (Math.PI * 2);
            if (d > Math.PI) d = Math.PI * 2 - d;
            worst = Math.max(worst, d);
            compared++;
          }
        }
        previous = now;
      }
    }
  }
  return { seeds: seedList.length, compared, worst };
}
