/**
 * Issue #382: a swipe's turn shows and sounds at once, without making swipes more sensitive.
 * The latency is measured on the real path (touches → the round → the engine → the stage's garden,
 * at 60 frames a second) by tests/helpers/rail-steering.ts; set RAIL_STEERING_TABLE to a file path
 * to write the table and every sample there.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import type { Direction } from '../src/arcade/games/grid/rules';
import { createParade, paradeReduce, paradeStep, type ParadeState } from '../src/arcade/games/rail-parade/parade/engine';
import { paradeAhead } from '../src/arcade/games/rail-parade/play/ahead';
import { paradeLevel, paradeServedSeed, type ParadeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { ParadeRun } from '../src/arcade/games/rail-parade/play/controller';
import { SWIPE_PX } from '../src/arcade/games/rail-parade/play/gesture';
import { paradeKey } from '../src/arcade/games/rail-parade/play/keys';
import type { ParadeSound } from '../src/arcade/games/rail-parade/play/reactions';
import { ParadeStage } from '../src/arcade/games/rail-parade/play/scene';
import { surfaceAction } from '../src/arcade/games/rail-parade/play/touchSurface';
import type { RailSquare } from '../src/arcade/games/rail-parade/three/frame';
import { colToX, rowToZ } from '../src/arcade/games/rail-parade/three/frame';
import { CORNER_RADIUS, createSample, EarlyTurn, memberDistance, RoundedPath, TailTrail, type PathSample } from '../src/arcade/games/rail-parade/three/path';
import { measureAll, steeringTable } from './helpers/rail-steering';
import { COLS, ROWS, simulate } from './helpers/rail-path';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W1 = paradeLevel('w1-1')!;

/**
 * The bound for (a) and (b): the frame that takes the swipe draws and sounds it. One 60 fps frame
 * (16.7 ms) plus a 3 ms margin. Before #382, (a) and (b) waited for the next square: up to a whole
 * step (257, 160, 233 and 321 ms at the four speeds).
 */
const FIRST_MS = 20;
/**
 * (c), the turn complete: the latest any swipe finished before #382, less what the early corner and
 * lean saved, with a 10 ms margin (measured after: 407, 310, 383 and 454 ms).
 */
const COMPLETE_MS: Record<string, number> = { 'W1-1': 417, 'W6-8': 320, 'Endless start': 393, 'Helper W1-1': 464 };
const BEFORE_COMPLETE_MS: Record<string, number> = { 'W1-1': 457, 'W6-8': 360, 'Endless start': 433, 'Helper W1-1': 521 };

describe('turn latency (#382)', () => {
  const rows = measureAll();
  if (process.env.RAIL_STEERING_TABLE) {
    const out = [steeringTable(rows), ''];
    for (const r of rows) for (const s of r.samples) out.push([r.speed, s.way, s.share, Math.round(s.first ?? -1), Math.round(s.feedback ?? -1), Math.round(s.complete ?? -1), s.swooshes].join('\t'));
    writeFileSync(process.env.RAIL_STEERING_TABLE, out.join('\n'));
  }

  it('shows the turn on the frame that takes the swipe, at every point of a step and every speed', () => {
    for (const r of rows) {
      expect(r.samples).toHaveLength(40);
      for (const s of r.samples) expect(s.first, `${r.speed} ${s.way} at ${s.share}`).not.toBeNull();
      expect(r.first.max, r.speed).toBeLessThanOrEqual(FIRST_MS);
    }
  });

  it('plays the swoosh and haptic on that frame too, exactly once per turn', () => {
    for (const r of rows) {
      expect(r.feedback.max, r.speed).toBeLessThanOrEqual(FIRST_MS);
      for (const s of r.samples) expect(s.swooshes, `${r.speed} ${s.way} at ${s.share}`).toBe(1);
    }
  });

  it('completes the turn no later than before', () => {
    for (const r of rows) {
      expect(r.complete.max, r.speed).toBeLessThanOrEqual(COMPLETE_MS[r.speed]);
      expect(r.complete.max, r.speed).toBeLessThan(BEFORE_COMPLETE_MS[r.speed]);
    }
  });
});

type Sounds = { sound: ParadeSound; heading?: Direction }[];
function round(level: ParadeLevel | 'endless' = W1, helper = false) {
  const run = new ParadeRun(level, paradeServedSeed(level, 0), helper);
  const sounds: Sounds = [];
  const configure = (active: boolean) =>
    run.configure({ active, helper, onHud: () => {}, onSound: (sound, heading) => sounds.push({ sound, heading }), onEnd: () => {}, onDone: () => {} });
  configure(true);
  const stage = new ParadeStage({ world: level === 'endless' ? 'w1' : level.world, look: defaultLook, outfit: 'island' });
  const frame = (dt = FRAME) => {
    run.step(dt);
    stage.update(run.state, run.state.hold ? 0 : dt, 390, 844, false);
  };
  return { run, sounds, configure, stage, frame };
}
const swooshes = (sounds: Sounds) => sounds.filter((s) => s.sound === 'turn' || s.sound === 'save').length;
/** Moving right along row 12, `share` of the way into the step from col 5 to col 6. */
function underway(r: ReturnType<typeof round>, share: number) {
  r.run.turn('right');
  r.frame();
  for (let i = 0; i < 600 && !(r.run.state.move && r.run.state.body[0].col === 5 && r.run.state.move.elapsed >= share * r.run.state.move.ms); i++) r.frame();
  expect(r.run.state.body[0]).toEqual({ col: 5, row: 12 });
}
const drag = (run: ParadeRun, dx: number, dy: number, id = 1) => {
  run.touchDown(id, 200, 400);
  run.touchMove(id, 200 + dx, 400 + dy);
  run.touchUp(id);
};

describe('no accidental turns (#382)', () => {
  it('needs the same 18 points of travel: a shorter drag, a diagonal and a tap turn nothing, show nothing and sound nothing', () => {
    expect(SWIPE_PX).toBe(18);
    for (const [dx, dy] of [[0, -(SWIPE_PX - 1)], [0, SWIPE_PX - 1], [SWIPE_PX - 1, -(SWIPE_PX - 1)], [0, 0]]) {
      const r = round();
      underway(r, 0.3);
      const heard = r.sounds.length,
        root = r.stage.garden.islander.root,
        z = root.position.z;
      drag(r.run, dx, dy);
      for (let i = 0; i < 60; i++) {
        r.frame();
        expect(Math.abs(root.position.z - z), `${dx},${dy}`).toBeLessThan(1e-9);
      }
      expect(r.run.state.direction).toBe('right');
      expect(r.sounds.slice(heard).filter((s) => s.sound === 'turn')).toEqual([]);
      r.stage.dispose();
    }
  });

  it('ignores a second finger', () => {
    const r = round();
    underway(r, 0.3);
    r.run.touchDown(1, 200, 400);
    r.run.touchDown(2, 100, 400);
    r.run.touchMove(2, 100, 400 - 60);
    r.run.touchUp(2);
    r.run.touchUp(1);
    r.frame();
    expect(r.run.state.queue).toEqual([]);
    expect(swooshes(r.sounds)).toBe(0);
    r.stage.dispose();
  });

  it('never sounds or draws a swipe the rules refuse: the same way, straight back, or a third turn', () => {
    const r = round();
    underway(r, 0.2);
    const heard = r.sounds.length;
    drag(r.run, 40, 0); // the same way
    drag(r.run, -40, 0); // straight back
    r.frame();
    expect(r.run.state.queue).toEqual([]);
    expect(r.sounds.slice(heard)).toEqual([]);
    expect(paradeAhead(r.run.state)).toBeNull();
    drag(r.run, 0, -40); // up: queued, certain, heard once
    r.frame();
    expect(r.run.state.queue).toEqual(['up']);
    expect(r.sounds.slice(heard)).toEqual([{ sound: 'turn', heading: 'up' }]);
    drag(r.run, 40, 0); // right after up: queued second, heard when it becomes certain
    drag(r.run, 0, 40); // a third: refused
    r.frame();
    expect(r.run.state.queue).toEqual(['up', 'right']);
    expect(r.sounds.slice(heard)).toEqual([{ sound: 'turn', heading: 'up' }]);
    // The first turn is made with no second swoosh; the second is heard as it becomes certain.
    for (let i = 0; i < 60 && r.run.state.direction !== 'up'; i++) r.frame();
    expect(r.sounds.slice(heard).filter((s) => s.sound === 'turn')).toEqual([{ sound: 'turn', heading: 'up' }, { sound: 'turn', heading: 'right' }]);
    for (let i = 0; i < 60 && r.run.state.direction !== 'right'; i++) r.frame();
    expect(r.run.state.direction).toBe('right');
    expect(r.sounds.slice(heard).filter((s) => s.sound === 'turn')).toEqual([{ sound: 'turn', heading: 'up' }, { sound: 'turn', heading: 'right' }]);
    for (let i = 0; i < 30; i++) r.frame();
    expect(r.sounds.slice(heard).filter((s) => s.sound === 'turn')).toHaveLength(2);
    r.stage.dispose();
  });

  it('turns the same way, at the same moment, with the same one swoosh from a swipe, an arrow, a key or a screen reader', () => {
    const paths: Record<string, (run: ParadeRun) => void> = {
      swipe: (run) => drag(run, 0, -SWIPE_PX),
      arrow: (run) => run.turn('up'),
      key: (run) => {
        const k = paradeKey('ArrowUp', null)!;
        if (k.kind === 'turn') run.turn(k.direction);
      },
      reader: (run) => surfaceAction('up', { turn: (d) => run.turn(d), go: () => run.go() }),
    };
    const seen: unknown[] = [];
    for (const name of Object.keys(paths)) {
      const r = round();
      underway(r, 0.4);
      const heard = r.sounds.length;
      paths[name](r.run);
      const trace: unknown[] = [];
      for (let i = 0; i < 40; i++) {
        r.frame();
        const s = r.run.state, root = r.stage.garden.islander.root;
        trace.push([s.time, s.direction, s.queue.join(), root.position.x.toFixed(6), root.position.z.toFixed(6), root.rotation.y.toFixed(6)]);
      }
      seen.push({ trace, sounds: r.sounds.slice(heard) });
      r.stage.dispose();
    }
    for (const s of seen) expect(s).toEqual(seen[0]);
  });
});

describe('a turn drawn early that the rules do not take (#382)', () => {
  /** Swipe up mid-step, then Pause and a different choice in the count, which replaces the queue. */
  function recover(choice: Direction) {
    const r = round();
    underway(r, 0.6);
    const root = r.stage.garden.islander.root,
      z0 = rowToZ(16, 12);
    drag(r.run, 0, -SWIPE_PX);
    // On round the corner, off the straight line, before the square.
    for (let i = 0; i < 30 && r.run.state.move!.elapsed < 0.9 * r.run.state.move!.ms; i++) r.frame();
    expect(r.run.state.body[0].col).toBe(5);
    expect(z0 - root.position.z).toBeGreaterThan(0.02);
    r.configure(false);
    r.configure(true);
    r.run.go();
    r.frame();
    r.run.turn(choice);
    const points: { x: number; z: number }[] = [{ x: root.position.x, z: root.position.z }];
    // Through the count, then two thirds of a second of play: the turn, and no fence yet.
    let resumed = -1;
    for (let i = 0, after = 0; i < 200 && after < 40; i++) {
      r.frame();
      if (!r.run.state.hold && resumed < 0) resumed = points.length;
      if (!r.run.state.hold) after++;
      points.push({ x: root.position.x, z: root.position.z });
    }
    let worst = 0, across = 0;
    for (let i = 1; i < points.length; i++) {
      worst = Math.max(worst, Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
      across = Math.max(across, Math.abs(points[i].z - points[i - 1].z));
    }
    // Sideways on the frame the count ends, when the rules' answer changes under the Islander.
    const change = Math.abs(points[resumed].z - points[resumed - 1].z);
    const turns = r.sounds.filter((s) => s.sound === 'turn');
    r.stage.dispose();
    return { worst, across, change, points, run: r.run, turns };
  }

  it('glides back onto the straight line when the turn is cancelled, with no jump', () => {
    const { worst, across, change, points, run, turns } = recover('right');
    // No faster than the walk itself (1/263 of a square a ms, 0.063 a frame) plus a little drift back;
    // back toward the line by under 0.015 square a frame (dropping the early corner at once moves 0.038).
    expect(worst).toBeLessThan(0.08);
    expect(change).toBeLessThan(0.015);
    expect(across).toBeLessThan(0.015);
    expect(run.state.direction).toBe('right');
    // Back on row 12, walking straight on.
    for (const p of points.slice(-10)) expect(Math.abs(p.z - rowToZ(16, 12))).toBeLessThan(0.005);
    expect(turns).toEqual([{ sound: 'turn', heading: 'up' }]);
  });

  it('swings over to the other way when the choice is the other turn, with no jump', () => {
    const { worst, change, points, run, turns } = recover('down');
    expect(worst).toBeLessThan(0.08);
    expect(change).toBeLessThan(0.015);
    expect(run.state.direction).toBe('down');
    // On the new lane, col 6, heading down.
    for (const p of points.slice(-10)) expect(Math.abs(p.x - colToX(12, 6))).toBeLessThan(0.005);
    expect(turns.map((t) => t.heading)).toEqual(['up', 'down']);
  });
});

describe('what is drawn early is what the rules do (#382)', () => {
  it('a turn is certain exactly when the rules take it at that square, over random play in every kind of garden', () => {
    const levels: (ParadeLevel | 'endless')[] = [W1, paradeLevel('w1-5')!, paradeLevel('w3-4')!, paradeLevel('w5-6')!, paradeLevel('w6-8')!, 'endless'];
    let rnd = 7;
    const rand = () => (rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const ways: Direction[] = ['up', 'right', 'down', 'left'];
    let certain = 0,
      uncertain = 0;
    for (const level of levels)
      for (const helper of [false, true]) {
        let s: ParadeState = createParade(level, paradeServedSeed(level, 0), helper);
        for (let f = 0; f < 60 * 40; f++) {
          if (rand() < 0.08) s = paradeReduce(s, { type: 'turn', direction: ways[Math.floor(rand() * 4)] });
          if (s.phase === 'over') break;
          const want = s.queue[0] ?? null,
            ahead = paradeAhead(s),
            at = s.move?.next ?? null,
            event = s.event;
          if (ahead !== null) expect(ahead).toBe(want);
          s = paradeStep(s, { type: 'tick' }, FRAME);
          // The square was reached this frame: did the rules take the queued turn there?
          if (want && at && s.event !== event && (s.body[0].col === at.col && s.body[0].row === at.row)) {
            const taken = s.phase === 'step' && s.direction === want && s.cue === 'turn';
            expect(taken).toBe(ahead !== null);
            if (taken) certain++;
            else uncertain++;
          }
        }
      }
    expect(certain).toBeGreaterThan(50);
    expect(uncertain).toBeGreaterThan(5);
  });

  it('draws nothing early in Clever Chicks', () => {
    const level = paradeLevel('learn-1')!;
    let s = createParade(level, paradeServedSeed(level, 0));
    s = paradeReduce(s, { type: 'turn', direction: 'down' });
    s = paradeReduce(s, { type: 'turn', direction: 'right' });
    expect(paradeAhead(s)).toBeNull();
  });
});

describe('the early corner on the path (#382)', () => {
  /**
   * The tiny parades of tests/helpers/rail-path.ts, each turn made certain at a random share of the
   * step before it, laid out frame by frame as the garden lays them.
   */
  function walk(seed: number, frames: number, check: (members: PathSample[], path: RoundedPath, squares: RailSquare[]) => void) {
    let rnd = seed * 7 + 1;
    const rand = () => (rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const steps = simulate(seed, 60);
    const path = new RoundedPath(), early = new EarlyTurn(), trail = new TailTrail();
    for (let k = 0; k < steps.length - 1; k++) {
      const { body, next } = steps[k];
      const behind = trail.update(body);
      const after = steps[k + 1].next;
      const turning = (after.col - next.col) * (next.col - body[0].col) + (after.row - next.row) * (next.row - body[0].row) === 0;
      const from = rand();
      for (let f = 0; f < frames; f++) {
        const e = f / frames;
        early.update(next, body, e, behind, turning && e >= from ? after : null, 1 / 60);
        path.set(next, body, e, behind, early.ahead, early.radius, early.held);
        const members: PathSample[] = [];
        for (let i = 0; i < body.length; i++) members.push({ ...path.sample(memberDistance(i, true, e), createSample()) });
        check(members, path, early.ahead ? [early.ahead, next, ...body] : [next, ...body]);
      }
    }
  }

  it('glides: nobody jumps between frames, as a turn becomes certain, through its corner and as the step commits', () => {
    let worst = 0, compared = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let previous: PathSample[] | null = null;
      walk(seed, 10, (now) => {
        if (previous) for (let i = 0; i < Math.min(previous.length, now.length); i++) {
          worst = Math.max(worst, Math.hypot(now[i].col - previous[i].col, now[i].row - previous[i].row));
          compared++;
        }
        previous = now;
      });
    }
    expect(compared).toBeGreaterThan(10_000);
    expect(worst).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it('never cuts a corner: every drawn point stays inside the squares of its segment, the early corner included', () => {
    let points = 0, outside = 0;
    const s = createSample();
    const inSquare = (sq: RailSquare) => Math.abs(s.col - sq.col) <= 0.5 + 1e-9 && Math.abs(s.row - sq.row) <= 0.5 + 1e-9;
    for (let seed = 1; seed <= 20; seed++)
      walk(seed, 4, (_, path, squares) => {
        expect(Math.max(...path.radius.slice(0, path.length))).toBeLessThanOrEqual(CORNER_RADIUS + 1e-12);
        for (let d = -path.lead; d <= squares.length - 1 - path.lead; d += 0.02) {
          path.sample(d, s);
          points++;
          const k = Math.min(squares.length - 2, Math.floor(d + path.lead));
          const inGarden = s.col >= -0.5 && s.col <= COLS - 0.5 && s.row >= -0.5 && s.row <= ROWS - 0.5;
          if (!((inSquare(squares[k]) || inSquare(squares[k + 1])) && inGarden)) outside++;
        }
      });
    expect(points).toBeGreaterThan(100_000);
    expect(outside).toBe(0);
  });

  it('starts the Islander round a turn certain early in its step 0.45 square before the centre, and keeps that corner as the step commits', () => {
    const path = new RoundedPath(), early = new EarlyTurn(), s = createSample();
    const body = [{ col: 5, row: 5 }, { col: 4, row: 5 }, { col: 3, row: 5 }], next = { col: 6, row: 5 }, after = { col: 6, row: 4 };
    for (const e of [0.1, 0.3, 0.5, 0.55]) {
      early.update(next, body, e, null, after, 1 / 60);
      path.set(next, body, e, null, early.ahead, early.radius, early.held).sample(memberDistance(0, true, e), s);
      // Straight on until 0.45 square before the centre of col 6.
      expect(early.radius).toBeCloseTo(CORNER_RADIUS, 9);
      expect(s.row).toBeCloseTo(5, 9);
      expect(s.col).toBeCloseTo(5 + e, 9);
    }
    early.update(next, body, 0.8, null, after, 1 / 60);
    path.set(next, body, 0.8, null, early.ahead, early.radius, early.held).sample(memberDistance(0, true, 0.8), s);
    expect(s.row).toBeLessThan(5 - 0.02);
    // The step commits: the corner at col 6 keeps its full radius as the corner being left.
    const committed = [next, ...body.slice(0, 2)];
    early.update(after, committed, 0, null, null, 1 / 60);
    expect(early.held).toBeCloseTo(CORNER_RADIUS, 9);
    path.set(after, committed, 0, null, early.ahead, early.radius, early.held);
    expect(path.radius[1]).toBeCloseTo(CORNER_RADIUS, 9);
  });
});
