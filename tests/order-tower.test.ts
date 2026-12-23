/**
 * order p1.03 (issue #499): the tower bends, never falls, and the camera climbs. Each fruit's sideways offset springs
 * toward the fruit below it, with lag and damping, computed by the engine; the top's lean never passes 0.05 H; a caught
 * fruit settles onto the middle of the fruit below with a soft bounce; the camera holds the catch line 0.35 H above the
 * playfield's bottom, easing up 0.05 H in about 0.5 s; every fruit is in view long enough; and a very long tower keeps
 * its top 120 fruit as pieces and only kinds and ribbons below.
 */
import { describe, expect, it } from 'vitest';
import { CAMERA_EASE_SECONDS, cameraBottom, catchLine, createCamera, followBottom, followCamera, spawnBottom, validCamera } from '../src/arcade/games/tall-order/order/camera';
import { crossingsInTick } from '../src/arcade/games/tall-order/order/catch';
import { createOrder, MOST_TOWER, orderStep, validateOrder, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { bottomAt, planWorld1 } from '../src/arcade/games/tall-order/order/plan';
import { bendStep, catchPiece, createBend, faceLean, KEPT_PIECES, pieceOffsets, SETTLE_SECONDS, settleBounce, topLean, topOffset, type TowerBend } from '../src/arcade/games/tall-order/order/tower';
import { FALL_SPEED } from '../src/arcade/games/tall-order/order/tuning';
import { lowest, play } from './helpers/order-driver';

/** The issue's numbers, written out. */
const DT = 1 / 240, LEAN_PER_FRUIT = 0.01, LEAN_CAP = 0.05, STRAIGHT_BY = 0.6, SETTLE = 0.17, BOUNCE = 0.01;
const HALF_FRUIT = 0.055, ENVELOPE = 0.52, TOWER_ZONE = 0.08, EMPTY_ZONE = 0.18 / 2 + 0.02;
const HOLD = 0.35, RISE = 0.05, EASE = 0.5, SEE = 1.5, SEE_HELPER = 1.9, HELPER_FALL = 0.26, PIECES = 120, KINDS = 2000;
/** "Straight": the top within 2% of the lean cap of the tray's middle. */
const STRAIGHT = 0.001;

/** A still tower of n pieces standing on a tray at x. */
function tower(n: number, x = 0): TowerBend {
  let b = createBend(x);
  for (let i = 0; i < n; i++) b = catchPiece(b, 0, 0);
  return { ...b, settle: null };
}
/** The input rates a drag arrives at: a 60 Hz screen, a 120 Hz one, and every engine tick (keys, a glide). */
const RATES = [60, 120, 240] as const;
/**
 * Moves the tray at `speed` H/s for `seconds`, the finger's place arriving `hz` times a second (the tray then holds
 * still between moves, as the engine's 1:1 drag does); returns the tower, the tray and the greatest top lean on the way.
 */
function sweep(b: TowerBend, x: number, speed: number, seconds: number, hz = 240) {
  let most = 0, mostFace = 0;
  const every = 240 / hz;
  for (let i = 0; i < Math.round(seconds * 240); i++) {
    if (i % every === 0) x += speed * every * DT;
    b = bendStep(b, x);
    most = Math.max(most, Math.abs(topLean(b)));
    mostFace = Math.max(mostFace, faceLean(b));
  }
  return { b, x, most, mostFace };
}
/** The top's lean after a second's steady drag, averaged over its last 1/60 s, so a 60 Hz drag's in-frame ripple doesn't count. */
function steadyLean(b: TowerBend, x: number, speed: number, hz: number) {
  const r = sweep(b, x, speed, 1 - 1 / 60, hz);
  let sum = 0;
  ({ b, x } = r);
  for (let i = 0; i < 4; i++) { if (i % (240 / hz) === 0) x += speed * (240 / hz) * DT; b = bendStep(b, x); sum += topLean(b); }
  return sum / 4;
}
/** After the tray stops: the last moment the top was not straight, and how far it swung back past straight. */
function stop(b: TowerBend, x: number, seconds = 2) {
  let last = 0, back = 0;
  const side = Math.sign(topLean(b));
  for (let i = 1; i <= seconds * 240; i++) { b = bendStep(b, x); if (Math.abs(topLean(b)) > STRAIGHT) last = i / 240; back = Math.max(back, -side * topLean(b)); }
  return { b, last, back };
}

describe('the bend', () => {
  it('at 60, 120 and 240 Hz input, a drag at 0.5, 1 and 2 H/s leans the same: min(0.01 × n, 0.05) H at 1 H/s, half at 0.5', () => {
    for (const hz of RATES) for (const speed of [0.5, 1, 2]) for (const n of [1, 2, 3, 5, 6, 12, 50, 120]) {
      const want = Math.min(LEAN_PER_FRUIT * n, LEAN_CAP) * Math.min(speed, 1), label = `${hz} Hz, ${speed} H/s, n ${n}`;
      // Behind: the tray moves right, so the top leans left.
      const lean = steadyLean(tower(n, -2), -2, speed, hz);
      expect(lean, label).toBeLessThan(0);
      expect(Math.abs(Math.abs(lean) - want), label).toBeLessThanOrEqual(0.0015);
      // And never past the 0.05 H cap, nor 0.02 H for the fruit beside the face, on the way.
      const way = sweep(tower(n, -2), -2, speed, 1, hz);
      expect(way.most, label).toBeLessThanOrEqual(LEAN_CAP + 1e-9);
      expect(way.mostFace, label).toBeLessThanOrEqual(0.02 + 1e-12);
      // Across the tray's range, -0.12 to 0.12 H, a 1 H/s drag reaches at least 90% of it at every rate.
      if (speed === 1) expect(Math.abs(topLean(sweep(tower(n, -0.12), -0.12, 1, 0.24, hz).b)), label).toBeGreaterThan(0.9 * want);
      // Planted fault, input rate: clipping the spring's pull leans a 60 Hz drag a quarter as far, and this fails.
    }
  });

  it('at 240 Hz, a tower of n fruit leans min(0.01 × n, 0.05) H behind a 1 H/s drag, whatever its height', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 12, 30, 60, 119, 120]) {
      const want = Math.min(LEAN_PER_FRUIT * n, LEAN_CAP);
      // Behind: the tray moves right, so the top leans left.
      const steady = sweep(tower(n, -0.5), -0.5, 1, 1);
      expect(topLean(steady.b), `n ${n}`).toBeLessThan(0);
      expect(Math.abs(topLean(steady.b)), `n ${n}`).toBeCloseTo(want, 3);
      expect(sweep(tower(n, 0.5), 0.5, -1, 1).b.lean.reduce((a, l) => a + l, 0), `n ${n}`).toBeCloseTo(want, 3);
      // Slower, it leans less: at 0.5 H/s, half as much.
      expect(Math.abs(topLean(sweep(tower(n, -0.5), -0.5, 0.5, 1).b)), `n ${n}`).toBeCloseTo(want / 2, 3);
      // Across the tray's whole range, -0.12 to 0.12 H (0.24 s), it reaches at least 90% of that lean.
      expect(Math.abs(topLean(sweep(tower(n, -0.12), -0.12, 1, 0.24).b)), `n ${n}`).toBeGreaterThan(0.9 * want);
      // Planted fault, lag: 0.02 s a fruit leans a tower as far at 0.5 H/s as at 1 H/s, and this fails.
    }
  });

  it('straightens within about 0.6 s of the tray stopping, with a small wobble, at every input rate and speed', () => {
    for (const hz of RATES) for (const speed of [0.5, 1, 2]) for (const n of [1, 2, 3, 5, 8, 30, 120]) {
      const label = `${hz} Hz, ${speed} H/s, n ${n}`, moved = sweep(tower(n, -2), -2, speed, 1, hz), { b, last, back } = stop(moved.b, moved.x);
      expect(last, label).toBeLessThanOrEqual(STRAIGHT_BY);
      expect(back, label).toBeGreaterThan(0);
      expect(back, label).toBeLessThan(0.1 * LEAN_CAP);
      // Then it stands exactly straight: every piece at the tray's middle.
      expect(pieceOffsets(b, 0, moved.x).every(x => x === 0), label).toBe(true);
      // Planted fault, damping: a damping ratio of 0.2 still swings past 0.001 H after 0.6 s, and this fails.
    }
  });

  it('the top\'s lean never passes 0.05 H however the tray moves, and the fruit beside the face lean at most 0.02 H', () => {
    let seed = 7, mostTop = 0, mostFace = 0;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const hz of RATES) for (const n of [1, 2, 3, 5, 6, 10, 40, 120]) {
      let b = tower(n), x = 0, speed = 0;
      const every = 240 / hz;
      for (let i = 0; i < 240 * 20; i++) {
        // Drags of up to 3 H/s turning back at the range's ends, stops, and jumps (a finger put down far away), changing every 1/8 s.
        if (i % 30 === 0) { const r = random(); speed = r < 0.2 ? 0 : (random() * 2 - 1) * 3; if (r > 0.9) x = (random() * 2 - 1) * 0.12; }
        if (i % every === 0) {
          if (Math.abs(x + speed * every * DT) > 0.12) speed = -speed;
          x += speed * every * DT;
        }
        b = bendStep(b, x);
        mostTop = Math.max(mostTop, Math.abs(topLean(b)));
        mostFace = Math.max(mostFace, faceLean(b));
      }
    }
    expect(mostTop).toBeLessThanOrEqual(LEAN_CAP + 1e-12);
    expect(mostTop).toBeGreaterThan(0.045);
    expect(mostFace).toBeLessThanOrEqual(0.02 + 1e-12);
    // Planted fault, cap: without the hold on the top, a ten-fruit tower dragged at 3 H/s leans past 0.05 H, and this fails.
  });

  it('a new fruit on a leaning tower changes the top\'s lean smoothly, never in a jump', () => {
    for (const hz of RATES) {
      // Five fruit leaning their most behind a 2 H/s drag; the sixth and seventh are caught mid-drag.
      let { b, x } = sweep(tower(5, -2), -2, 2, 1, hz);
      for (const k of [6, 7]) {
        let before = topLean(b);
        b = catchPiece(b, x, 0);
        // The drag goes on at a true 2 H/s, its samples arriving at the screen's own rate.
        const every = 240 / hz;
        for (let i = 0; i < 24; i++) {
          if (i % every === 0) x += 2 * every * DT;
          b = bendStep(b, x);
          expect(Math.abs(topLean(b) - before), `${hz} Hz, fruit ${k}`).toBeLessThan(0.002);
          before = topLean(b);
        }
      }
    }
    // Planted fault: holding each fruit to 0.05 ÷ n H snaps the top 0.008 H in one tick as the sixth lands, and this fails.
  });

  it('is computed by the engine, tick by tick, from the tray\'s motion, and the catch meets the bent top', () => {
    // Replaying the round's tray through the chain gives the round's own bend, tick for tick.
    let s = orderStep(createOrder(orderLevel('w1-2')!, 4, false), { type: 'down', id: 1, x: 0 }, 0), b = createBend(0), checked = 0, leaned = 0;
    while (s.phase === 'play' && s.tick < 240 * 40) {
      const f = lowest(s);
      if (f) s = orderStep(s, { type: 'move', id: 1, x: Math.max(-0.12, Math.min(0.12, f.x + 0.05 * Math.sin(s.tick / 9))) }, 0);
      const was = s.height;
      s = orderStep(s, { type: 'tick' }, DT);
      b = bendStep(b, s.tray.x);
      if (s.height > was) b = { ...b, lean: [...b.lean, 0].slice(-KEPT_PIECES), sway: [...b.sway, 0].slice(-KEPT_PIECES), settle: s.bend.settle };
      expect(s.bend).toEqual(b);
      leaned = Math.max(leaned, Math.abs(topLean(s.bend)));
      checked++;
    }
    expect(checked).toBeGreaterThan(5000);
    expect(s.height).toBeGreaterThan(10);
    expect(leaned).toBeGreaterThan(0.01);
    // A tower leaning 0.03 H away from the fruit: it is judged against the bent top's middle, not the tray's.
    const atTop = (gap: number) => {
      let r = orderStep(createOrder(orderLevel('w1-1')!, 2, false), { type: 'down', id: 1, x: 0 }, 0);
      while (r.height < 3) { const f = lowest(r); if (f) r = orderStep(r, { type: 'move', id: 1, x: f.x }, 0); r = orderStep(r, { type: 'tick' }, DT); }
      while (!r.fruit.length || bottomAt(r.fruit[0].from, r.fruit[0].at, r.tick + 1, FALL_SPEED) > catchLine(r.height)) r = orderStep(r, { type: 'tick' }, DT);
      const f = r.fruit[0], dir = f.x >= 0 ? 1 : -1, tray = f.x - dir * (gap - 0.03);
      const set: OrderState = { ...r, tray: { x: tray, finger: null, glide: false }, bend: { ...r.bend, base: tray, lean: [-0.01 * dir, -0.01 * dir, -0.01 * dir], sway: [0, 0, 0] } };
      expect(validateOrder(set)).toBe(true);
      expect(set.tray.x + topOffset(set.bend, set.tick, set.tray.x)).toBeCloseTo(f.x - dir * gap, 9);
      return orderStep(set, { type: 'tick' }, DT).outcomes[f.n];
    };
    expect(atTop(0.079)).toBe(1);
    expect(atTop(0.081)).toBe(0);
    // Planted fault: judging against the tray (the straight tower) instead of the bent top catches the second.
  });
});

describe('settling', () => {
  it('a caught fruit settles onto the middle of the fruit below, so the tower never creeps sideways', () => {
    // Every fruit on the tower caught 0.07 H off the top's middle, the tray standing still under it.
    const { state } = play('w1-1', 9, (f, s) => (s.height ? -0.07 * Math.sign(f.x || 1) : 0));
    expect(state.missed).toBe(0);
    expect(state.height).toBeGreaterThan(30);
    expect(Math.abs(state.bend.settle!.x - state.tray.x)).toBeCloseTo(0.07, 6);
    // The tray stood still under the last fruit: every kept piece below it stands on the tray's middle, and the last
    // fruit, caught as the round ended, has only its settle's slide left, which is gone 0.17 s later.
    const offsets = pieceOffsets(state.bend, state.tick, state.tray.x);
    expect(offsets.slice(0, -1)).toEqual(offsets.slice(0, -1).map(() => 0));
    expect(Math.abs(offsets.at(-1)!)).toBeCloseTo(0.07, 6);
    expect(topOffset(state.bend, state.tick + Math.floor(SETTLE * 240), state.tray.x)).toBe(0);
    // Planted fault: keeping each fruit where it landed leaves the top 0.07 H off (or n × 0.07 H, stacked), and this fails.
  });

  it('settles over 0.17 s, with a bounce of at most 0.01 H that is over by then', () => {
    expect(SETTLE_SECONDS).toBe(SETTLE);
    // A fruit caught 0.08 H right of a still, straight tower on a tray at the middle.
    const b = catchPiece(tower(3), 0.08, 1000), end = 1000 + Math.floor(SETTLE * 240), half = 1000 + Math.floor((SETTLE * 240) / 2);
    let most = 0;
    for (let t = 1000; t <= end; t++) most = Math.max(most, settleBounce(b, t));
    expect(topOffset(b, 1000, 0)).toBeCloseTo(0.08, 12);
    // Halfway through it is halfway there, at the bounce's height; just before the end it is still on its way.
    expect(topOffset(b, half, 0)).toBeCloseTo(0.04, 3);
    expect(settleBounce(b, half)).toBeCloseTo(BOUNCE, 4);
    expect(topOffset(b, end - 1, 0)).toBeGreaterThan(0);
    expect(topOffset(b, end, 0)).toBe(0);
    expect(settleBounce(b, end)).toBe(0);
    expect(most).toBeLessThanOrEqual(BOUNCE);
    // It only ever moves toward the middle.
    for (let t = 1001; t <= end; t++) expect(topOffset(b, t, 0)).toBeLessThanOrEqual(topOffset(b, t - 1, 0));
    // Planted faults: a 0.02 H bounce, a 0.3 s settle, or a 0.01 s one, fails here.
  });

  it('no fruit ever leaves the play envelope, a settling one included, after an edge catch and a fast drag', () => {
    const edge = (x: number) => Math.abs(x) + HALF_FRUIT;
    let worst = 0;
    for (const hz of RATES) for (const seed of [1, 2, 3, 7, 11]) for (const catchNo of [0, 1, 2, 3]) {
      // Catch fruit number `catchNo` at its zone's edge, from the middle's side, then drag the tray to the range's end on the fruit's side.
      let s = orderStep(createOrder(orderLevel('w1-1')!, seed, false), { type: 'down', id: 1, x: 0 }, 0), frame = 0;
      const every = 240 / hz;
      while (s.height <= catchNo) {
        const f = lowest(s);
        if (f) {
          const dir = Math.sign(f.x || 1), top = s.height ? topOffset(s.bend, s.tick, s.tray.x) : 0;
          s = orderStep(s, { type: 'move', id: 1, x: Math.max(-0.12, Math.min(0.12, s.height === catchNo ? f.x - dir * ((s.height ? TOWER_ZONE : EMPTY_ZONE) - 0.001) - top : f.x)) }, 0);
        }
        s = orderStep(s, { type: 'tick' }, DT);
      }
      expect(s.missed, `seed ${seed}`).toBe(0);
      const dir = Math.sign(s.bend.settle!.x || 1);
      for (let i = 0; i < 120; i++) {
        if (i % every === 0) s = orderStep(s, { type: 'move', id: 1, x: Math.max(-0.12, Math.min(0.12, s.tray.x + dir * 6 * every * DT)) }, 0);
        s = orderStep(s, { type: 'tick' }, DT);
        frame++;
        const tower = pieceOffsets(s.bend, s.tick, s.tray.x).map(x => edge(s.tray.x + x)), falling = s.fruit.map(f => edge(f.x));
        worst = Math.max(worst, ...tower, ...falling, Math.abs(s.tray.x) + 0.18 / 2);
      }
      expect(frame).toBe(120);
    }
    expect(worst).toBeLessThanOrEqual(ENVELOPE / 2 + 1e-12);
    // Planted fault: carrying the settle's offset with the tray puts the settling fruit's edge 0.28 H out, and this fails.
  });
});

describe('the camera', () => {
  it('holds once the catch line passes 0.35 H above the playfield\'s bottom, easing up 0.05 H in about 0.5 s after each catch', () => {
    expect(CAMERA_EASE_SECONDS).toBe(EASE);
    for (let caught = 0; caught <= 7; caught++) expect(followBottom(caught)).toBe(0);
    expect(followBottom(8)).toBeCloseTo(RISE, 12);
    for (const caught of [8, 9, 20, 300]) expect(catchLine(caught) - followBottom(caught)).toBeCloseTo(HOLD, 9);
    // A real round, every fruit caught: track the camera tick by tick.
    let s = orderStep(createOrder(orderLevel('w1-1')!, 5, false), { type: 'down', id: 1, x: 0 }, 0), cam = 0, catches = 0;
    const eases: { tick: number; from: number }[] = [];
    while (s.phase === 'play') {
      const f = lowest(s);
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      const was = s.height;
      s = orderStep(s, { type: 'tick' }, DT);
      const now = cameraBottom(s.camera, s.height, s.tick);
      expect(now).toBeGreaterThanOrEqual(cam - 1e-12);
      if (s.height > was) { catches++; if (s.height > 7) eases.push({ tick: s.tick, from: now }); }
      if (s.height <= 7) expect(now).toBe(0);
      cam = now;
      const ease = eases.at(-1);
      if (ease && s.tick === ease.tick + EASE * 240 / 2) { expect(now).toBeGreaterThan(ease.from + 0.01); expect(now).toBeLessThan(ease.from + RISE - 0.01); }
      if (ease && s.tick === ease.tick + EASE * 240) expect(now).toBeCloseTo(ease.from + RISE, 9);
      if (ease && s.tick === ease.tick + EASE * 240 - 12) expect(now).toBeLessThan(ease.from + RISE - 1e-4);
    }
    expect(catches).toBeGreaterThan(40);
    expect(eases.length).toBe(catches - 7);
    expect(catchLine(s.height) - followBottom(s.height)).toBeCloseTo(HOLD, 9);
    // Planted faults: a hold at 0.30 H, or a 1 s ease, fails here.
  });

  it('a catch mid-ease starts the next ease from where the camera stands, so it never jumps or moves down', () => {
    let c = createCamera();
    c = followCamera(c, 7, 8, 100);
    const mid = cameraBottom(c, 8, 160);
    c = followCamera(c, 8, 9, 160);
    expect(cameraBottom(c, 9, 160)).toBe(mid);
    expect(cameraBottom(c, 9, 160 + 120)).toBeCloseTo(2 * RISE, 12);
    for (let t = 160; t < 300; t++) expect(cameraBottom(c, 9, t + 1)).toBeGreaterThanOrEqual(cameraBottom(c, 9, t));
  });
});

/**
 * Every fruit's time in view: from its bottom edge entering the top of the playfield (the eased camera's bottom + 1 H)
 * to its bottom reaching the catch line, counted in whole ticks, so it never over-counts.
 */
function engineInView(level: string, seed: number, catchIt: (n: number) => boolean, helper: boolean) {
  let s = orderStep(createOrder(orderLevel(level as 'w1-1') ?? orderLevels[0], seed, helper), { type: 'down', id: 1, x: 0 }, 0);
  const seen = new Map<number, number>(), times: number[] = [];
  while (s.phase === 'play') {
    const f = lowest(s);
    if (f) s = orderStep(s, { type: 'move', id: 1, x: catchIt(f.n) ? f.x : f.x > 0 ? -0.12 : 0.12 }, 0);
    const falling = s.fruit.map(item => item.n);
    s = orderStep(s, { type: 'tick' }, DT);
    for (const n of falling) if (s.outcomes[n] !== undefined && seen.has(n)) { times.push(seen.get(n)! / 240); seen.delete(n); }
    const top = cameraBottom(s.camera, s.height, s.tick) + 1;
    for (const item of s.fruit) if (bottomAt(item.from, item.at, s.tick, item.fall) <= top) seen.set(item.n, (seen.get(item.n) ?? 0) + 1);
  }
  return times;
}

/**
 * The same count for World 1's plan run at another fall speed, every fruit caught: the plan's drops, falling at `fall`
 * onto the rising line, with the eased camera. The engine itself is proved with Helper's slower fall in
 * tests/order-helper.test.ts.
 */
function planInView(level: typeof orderLevels[number], seed: number, fall: number) {
  const { drops } = planWorld1({ paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: 90 * 240, fall }, seed, Array.from({ length: 400 }, () => 1 as const));
  let caught = 0, camera = createCamera(), next = 0;
  const air: { n: number; at: number; from: number; seen: number }[] = [], times: number[] = [];
  for (let t = 1; next < drops.length || air.length; t++) {
    const before = caught;
    crossingsInTick(air.map(f => ({ n: f.n, b0: bottomAt(f.from, f.at, t - 1, fall), b1: bottomAt(f.from, f.at, t, fall) })), catchLine(caught), RISE, n => {
      const i = air.findIndex(f => f.n === n);
      times.push(air[i].seen / 240);
      air.splice(i, 1);
      caught++;
      return true;
    });
    if (next < drops.length && drops[next].tick === t) air.push({ n: drops[next++].n, at: t, from: spawnBottom(caught), seen: 0 });
    camera = followCamera(camera, before, caught, t);
    const top = cameraBottom(camera, caught, t) + 1;
    for (const f of air) if (bottomAt(f.from, f.at, t, fall) <= top) f.seen++;
  }
  return times;
}

describe('time to see a fruit', () => {
  it('World 1, single drops, Helper off and on: every fruit is in view at least 1.5 s, counting every catch that raises the line', () => {
    const patterns: Record<string, (n: number) => boolean> = { all: () => true, 'every third missed': n => n % 3 !== 2, 'one in five missed': n => n % 5 !== 4 };
    let least = Infinity;
    for (const level of orderLevels) for (const seed of [1, 2]) for (const [name, catchIt] of Object.entries(patterns)) for (const helper of [false, true]) {
      const times = engineInView(level.id, seed, catchIt, helper);
      expect(times.length, `${level.id} ${name}`).toBeGreaterThan(40);
      least = Math.min(least, ...times);
    }
    expect(least).toBeGreaterThanOrEqual(SEE);
    // Planted fault: fruit spawning 0.15 H lower (at the camera's current top minus the ease) fall short of 1.5 s, and this fails.
  });

  it('with Helper\'s 0.26 H/s fall, World 1\'s plan gives every fruit at least 1.9 s in view', () => {
    let least = Infinity, leastOff = Infinity;
    for (const level of orderLevels) for (const seed of [1, 2, 3]) {
      least = Math.min(least, ...planInView(level, seed, HELPER_FALL));
      leastOff = Math.min(leastOff, ...planInView(level, seed, 0.32));
    }
    expect(least).toBeGreaterThanOrEqual(SEE_HELPER);
    expect(leastOff).toBeGreaterThanOrEqual(SEE);
  });
});

describe('a very tall tower', () => {
  it('keeps its top 120 fruit as pieces, and below them only kinds and ribbons up to 2,000 fruit, then counts', () => {
    expect([KEPT_PIECES, MOST_TOWER]).toEqual([PIECES, KINDS]);
    // A tower past 120, leaning: the lowest kept piece joins the straight column, and no fruit moves.
    const swept = sweep(tower(PIECES, -0.5), -0.5, 1, 0.3), tray = swept.x;
    let b = swept.b;
    const before = pieceOffsets(b, 0, tray);
    // The new fruit lands right on the old top.
    b = catchPiece(b, tray + before.at(-1)!, 0);
    expect(b.lean).toHaveLength(PIECES);
    const after = pieceOffsets(b, 0, tray);
    // The new top stands where the old top stood; every other kept fruit is where it was.
    [...before.slice(1), before.at(-1)!].forEach((x, i) => expect(after[i]).toBeCloseTo(x, 12));
    // In a real Free Play round, every state on the way past 120 validates, and the pieces stay 120.
    let s = orderStep(createOrder('endless', 6, false), { type: 'down', id: 1, x: 0 }, 0);
    while (s.height < PIECES + 6) {
      const f = lowest(s);
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      s = orderStep(s, { type: 'tick' }, 1 / 20);
      expect(s.bend.lean).toHaveLength(Math.min(s.height, PIECES));
      if (s.height >= PIECES - 2) expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    }
    expect(s.tower).toHaveLength(s.height);
    // Planted fault: keeping every fruit as a piece (KEPT_PIECES 2000) fails the length checks.
  }, 60_000);

  it('refuses a bend or a camera no round reaches', () => {
    const { states } = play('w1-3', 2, f => f.n % 4 !== 1, { keep: 40 });
    const mid = states.find(s => s.height > 12 && s.bend.lean.some(x => x !== 0))!;
    expect(mid).toBeDefined();
    expect(validateOrder(mid)).toBe(true);
    const bad: unknown[] = [
      { ...mid, bend: { ...mid.bend, lean: [...mid.bend.lean, 0] } },
      { ...mid, bend: { ...mid.bend, lean: mid.bend.lean.map(() => 0.0099) } },
      { ...mid, bend: { ...mid.bend, lean: mid.bend.lean.map((x, i) => (i ? x : 0.02)) } },
      { ...mid, bend: { ...mid.bend, sway: mid.bend.sway.map(() => 2) } },
      { ...mid, bend: { ...mid.bend, base: 0.2 } },
      { ...mid, bend: { ...mid.bend, settle: null } },
      { ...mid, bend: { ...mid.bend, settle: { at: mid.tick + 1, x: 0 } } },
      { ...mid, bend: { ...mid.bend, settle: { at: 0, x: 0.2 } } },
      { ...mid, camera: { from: followBottom(mid.height) + 0.01, at: 0 } },
      { ...mid, camera: { from: 0, at: mid.tick + 1 } },
      { ...mid, camera: { from: -0.01, at: 0 } },
      { ...mid, bend: undefined },
      // An S-curve whose top comes back to the middle, though the fruit halfway up stand far past the lean cap.
      { ...mid, bend: { ...mid.bend, lean: mid.bend.lean.map((_, i) => (i < 6 ? 0.01 : i < 12 ? -0.01 : 0)) } },
    ];
    for (const v of bad) expect(validateOrder(v)).toBe(false);
    // Before the camera has ever climbed (7 fruit or fewer), no ease can have started.
    expect(validCamera({ from: 0, at: 0 }, 3, 100)).toBe(false);
    expect(validCamera({ from: 0, at: -1 }, 3, 100)).toBe(true);
    expect(validCamera({ from: 0, at: 90 }, 8, 100)).toBe(true);
    // Planted fault: without the guard, an ease at tick 0 with three fruit caught validates, and this fails.
  });
});
