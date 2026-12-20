import { describe, expect, it } from 'vitest';
import { createRun, isBlinking, runFrame, runTransition, validRun, type RunInput, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import type { Obstacle, Section } from '../src/arcade/games/lagoon-run/track/course';
import { POWER_SECONDS, RUNNER_HALF_DEPTH, SLAM_VELOCITY, TROLLEY_TOP, WOBBLE_SECONDS, laneX } from '../src/arcade/games/lagoon-run/track/tuning';
import { runLevel } from '../src/arcade/games/scrolling/content';

/** One engine step, so every case is exact to the step. */
const DT = 1 / 120;
let serial = 0;
const thing = (kind: Obstacle['kind'], lane: number, at: number, length: number, speed = 0): Obstacle => ({ id: ++serial, kind, lane, at, length, speed, cars: kind === 'trolley' ? Math.min(8, Math.max(1, Math.round(length / 11))) : 0, look: 0 });
const tram = (lane: number, at: number, length: number, speed = 0) => thing('trolley', lane, at, length, speed);
const section = (id: number, obstacles: Obstacle[]): Section => ({ id, template: 'test', start: 1, length: 900, obstacles, shells: [], pickups: [] });
/** Each inner list is one section. */
const course = (groups: Obstacle[][], patch: Partial<RunState> = {}, helper = false): RunState => ({ ...createRun(runLevel('w2-2'), 3, helper), learned: 7, sectionStart: 9e7, sections: groups.map((g, i) => section(i + 1, g)), ...patch });
const until = (s: RunState, done: (s: RunState) => boolean, cap = 30) => { for (let t = 0; t < cap && !done(s) && s.status === 'playing'; t += DT) s = runFrame(s, [], DT); expect(done(s)).toBe(true); return s; };
const go = (s: RunState, seconds: number) => { for (let i = 0; i < Math.round(seconds / DT); i++) s = runFrame(s, [], DT); return s; };
const hits = (s: RunState) => s.bumps + s.stumbles;
const hearts = (s: RunState) => s.lives.hearts;
/** Every way of listing the same things: both orders, in one section or one each. */
const listings = <T,>(a: T, b: T): [string, T[][]][] => [['a, b', [[a, b]]], ['b, a', [[b, a]]], ['a | b', [[a], [b]]], ['b | a', [[b], [a]]]];

describe('Lagoon Run: the blink after a crash', () => {
  const LONG = () => tram(1, 40, 120);
  /** Crash into the long tram, then on until the blink's own time has run out and only the tram keeps it going. */
  const inside = (groups: Obstacle[][]) => { const s = go(until(course(groups), x => x.bumps > 0), 3); expect(isBlinking(s)).toBe(true); expect(s.distance).toBeLessThan(140); return s; };

  it('never costs a hit while it shows: swiping out of a long tram into another just bounces back', () => {
    const a = LONG(), b = tram(2, 5, 600);
    for (const [order, groups] of listings(a, b)) {
      let s = inside(groups);
      for (let swipes = 0; swipes < 5; swipes++) {
        s = go(runTransition(s, { type: 'right' }), .3);
        expect({ order, swipes, hits: hits(s), caught: s.caught, hearts: hearts(s), lane: s.lane, x: s.x }).toEqual({ order, swipes, hits: 1, caught: 0, hearts: 2, lane: 1, x: 0 });
        expect(isBlinking(s)).toBe(true);
      }
      s = until(s, x => !isBlinking(x));
      expect(s.distance - RUNNER_HALF_DEPTH).toBeCloseTo(160, 0);
      expect(hits(s)).toBe(1);
    }
  });
  it('ends as soon as the runner is clear to the side', () => {
    const s = until(runTransition(inside([[LONG()]]), { type: 'right' }), x => !isBlinking(x), .3);
    expect(s.x).toBeLessThan(laneX(2));
    expect(hits(s)).toBe(1);
  });
  it('is not carried on by a second tram: that one counts as soon as the first is behind', () => {
    // End to end, 10 cm between them, so the runner is in both for a moment.
    const a = tram(1, 40, 60), b = tram(1, 100.1, 120);
    for (const [order, groups] of listings(a, b)) {
      let s = until(course(groups), x => x.bumps > 0);
      s = until(s, x => x.bumps > 1);
      expect(s.distance - RUNNER_HALF_DEPTH, order).toBeCloseTo(100, 0);
      expect(hearts(s)).toBe(1);
    }
    // And not before: with ten metres in both, nothing counts until the first is behind.
    for (const [order, groups] of listings(tram(1, 40, 60), tram(1, 90, 120))) {
      const s = until(until(course(groups), x => x.bumps > 0), x => x.bumps > 1);
      expect(s.distance - RUNNER_HALF_DEPTH, order).toBeGreaterThanOrEqual(100);
      expect(s.distance - RUNNER_HALF_DEPTH, order).toBeLessThan(100.5);
    }
  });
  it('gives no free pass through a tram first touched on the very step it ends', () => {
    const crates = thing('stack', 1, 40, 1.4);
    let s = until(course([[crates]]), x => x.bumps > 0), before = s;
    while (isBlinking(s)) { before = s; s = runFrame(s, [], DT); }
    const touched = (before.distance + s.distance) / 2 + RUNNER_HALF_DEPTH;
    for (const [order, groups] of listings(crates, tram(1, touched, 60))) {
      const on = until(course(groups), x => x.time >= s.time - 1e-9);
      expect(on.distance).toBeCloseTo(s.distance, 6);
      expect({ order, bumps: on.bumps }).toEqual({ order, bumps: 2 });
    }
    // Touched one step sooner, the runner was already inside when the blink would have ended.
    const sooner = until(course([[crates, tram(1, touched - (s.distance - before.distance), 60)]]), x => x.time >= s.time - 1e-9);
    expect(sooner.bumps).toBe(1);
    expect(isBlinking(sooner)).toBe(true);
  });
  it('is never cut short: its own time passes through everything, however it is entered', () => {
    let s = until(course([[thing('stack', 1, 40, 1.4), tram(2, 5, 600)]]), x => x.bumps > 0);
    s = go(s, .6);
    s = go(runTransition(s, { type: 'right' }), .5);
    expect(s).toMatchObject({ lane: 2, x: laneX(2), bumps: 1, caught: 0 });
    // Inside the long tram when its time is up, so it goes on; stepping out ends it.
    s = go(s, 3);
    expect(isBlinking(s)).toBe(true);
    s = until(runTransition(s, { type: 'left' }), x => !isBlinking(x), .3);
    expect(hits(s)).toBe(1);
  });
  it('survives a pause and a copy in the middle of the long tram', () => {
    const s = inside([[LONG()]]), copy = JSON.parse(JSON.stringify(s)) as RunState;
    expect(validRun(copy)).toBe(true);
    expect(go(copy, 2)).toEqual(go(s, 2));
  });
});

describe('Lagoon Run: hits in any order', () => {
  it('one step counts at most one hit, whichever sections the trams are in', () => {
    for (const [order, groups] of listings(tram(2, 5, 300), tram(2, 6, 300))) {
      const s = until(runTransition(go(course(groups), .8), { type: 'right' }), x => hits(x) > 0, 1);
      expect({ order, stumbles: s.stumbles, bumps: s.bumps, hearts: hearts(s) }).toEqual({ order, stumbles: 1, bumps: 0, hearts: 3 });
    }
  });
  it('a side touch and a head-on touch in the same step are the one head-on hit', () => {
    const from = go(course([]), .8), swerving = runTransition(from, { type: 'right' });
    const touch = until(course([[tram(2, 5, 300)]]), x => x.time >= from.time - 1e-9);
    let s = runTransition(touch, { type: 'right' }), last = s;
    while (!hits(s)) { last = s; s = runFrame(s, [], DT); }
    expect(swerving.lane).toBe(2);
    const crates = thing('stack', 1, (last.distance + s.distance) / 2 + RUNNER_HALF_DEPTH, 1.4);
    for (const [order, groups] of listings(tram(2, 5, 300), crates)) {
      let both = runTransition(until(course(groups), x => x.time >= from.time - 1e-9), { type: 'right' });
      both = until(both, x => hits(x) > 0, 1);
      both = go(both, 2);
      expect({ order, stumbles: both.stumbles, bumps: both.bumps, caught: both.caught }).toEqual({ order, stumbles: 0, bumps: 1, caught: 0 });
    }
  });
  it('of two things hit head-on at once, the longer one is the one that counts as hit', () => {
    const short = tram(1, 40, 11), long = tram(1, 40, 44);
    for (const [order, groups] of listings(short, long)) expect(until(course(groups), x => x.bumps > 0).struck, order).toBe(long.id);
  });
  it('random crowded courses play out the same however their things are listed, and no hit counts mid-blink', () => {
    let seed = 7;
    const r = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x6d2b79f5 | 0; return ((seed ^ seed >>> 13) >>> 0) / 4294967296; };
    let counted = 0, extended = 0;
    for (let game = 0; game < 40; game++) {
      const things: Obstacle[] = [];
      for (let i = 0; i < 26; i++) { const k = Math.floor(r() * 5), lane = Math.floor(r() * 3), at = 25 + r() * 420; things.push(k === 0 ? thing('hurdle', lane, at, .5) : k === 1 ? thing('bar', lane, at, .5) : k === 2 ? thing('stack', lane, at, 1.4) : tram(lane, at, 11 * (1 + Math.floor(r() * 5)), k === 4 ? 7 : 0)); }
      const inputs = Array.from({ length: 2400 }, () => r() < .03 ? [{ type: (['left', 'right', 'jump', 'duck'] as const)[Math.floor(r() * 4)] } as RunInput] : []);
      const lives = { hearts: 5, maxHearts: 5, invulnerable: 0, hit: 0 };
      const listed = [[things], [[...things].reverse()], [things.filter((_, i) => i % 2), things.filter((_, i) => !(i % 2))]];
      const play = (groups: Obstacle[][], watch: boolean) => {
        let s = course(groups, { lives }, true);
        for (const input of inputs) {
          const n = runFrame(s, input, DT);
          if (watch) {
            // Only the step that ends the blink, clear of all it was passing through, may count one.
            if (hits(n) > hits(s)) { counted++; expect(hits(n)).toBe(hits(s) + 1); if (isBlinking(s)) { expect(s.recover).toBeLessThanOrEqual(DT + 1e-9); expect(s.through).toEqual([]); } }
            if (s.recover <= 0 && isBlinking(s) && isBlinking(n) && n.recover <= 0) extended++;
          }
          s = n;
        }
        return { ...s, sections: [] };
      };
      const first = play(listed[0], true);
      for (const other of listed.slice(1)) expect(play(other, false)).toEqual(first);
    }
    expect(counted).toBeGreaterThan(80);
    expect(extended).toBeGreaterThan(100);
  });
});

describe('Lagoon Run: the Turtle Shield and the crab', () => {
  it.each(['side', 'head-on'])('a %s hit it takes while the crab is close sends the crab away', kind => {
    let s = until(runTransition(go(course([[tram(2, 5, 600), thing('stack', 1, 60, 1.4)]], { shield: true }), .8), { type: 'right' }), x => x.stumbles > 0, 1);
    expect(s).toMatchObject({ shield: true });
    if (kind === 'side') s = runTransition(go(s, .3), { type: 'right' });
    s = until(s, x => !x.shield);
    expect(s).toMatchObject({ wobble: 0, caught: 0, bumps: 0, cue: 'shield' });
    expect(hearts(s)).toBe(3);
  });
  it('a Kite picked up while the crab is close leaves the crab behind', () => {
    const s = until(runTransition(go(course([[tram(2, 5, 600)]]), .8), { type: 'right' }), x => x.stumbles > 0, 1);
    s.sections = s.sections.map(x => ({ ...x, pickups: [{ id: 900, lane: 1, at: s.distance + 6, power: 'kite' as const }] }));
    const up = until(s, x => x.kite > 0);
    expect(up).toMatchObject({ wobble: 0, lastPower: 'kite' });
    // Nothing is lost by that: the glide outlasts the crab, and no hit can land during it.
    expect(POWER_SECONDS.kite).toBeGreaterThan(WOBBLE_SECONDS);
  });
});

describe('Lagoon Run: a bump in mid-air', () => {
  const WALL = () => tram(2, 5, 900);
  /** Where the runner comes down, with or without a swerve into the wall `after` seconds into the flight. */
  const landing = (s: RunState, after: number | null, then?: (s: RunState) => RunState) => {
    if (after !== null) { s = go(s, after); expect(s.grounded).toBe(false); const was = hits(s); s = until(runTransition(s, { type: 'right' }), x => hits(x) > was, .3); expect(s).toMatchObject({ stumbles: 1, bumps: 0, grounded: false }); }
    if (then) s = then(s);
    return until(s, x => x.grounded, 4);
  };
  const takeoff = (sandals: number) => runTransition(go(course([[WALL()]], { sandals }), .8), { type: 'jump' });
  it.each([['a jump', 0, [.05, .15, .25, .35]], ['a Spring Sandals jump', 60, [.05, .2]]] as const)('%s lands where it would have', (_, sandals, when) => {
    const from = takeoff(sandals), clean = landing(from, null).distance - from.distance;
    for (const after of when) {
      const far = landing(takeoff(sandals), after).distance - from.distance;
      expect(Math.abs(far / clean - 1), `bumped after ${after} s`).toBeLessThan(.03);
    }
  });
  it('so does a fall off a roof', () => {
    const fall = () => until(course([[tram(1, 10, 30), WALL()]], { y: TROLLEY_TOP, support: TROLLEY_TOP, distance: 12, x: 0 }), x => !x.grounded && x.distance > 40);
    const from = fall(), clean = landing(from, null).distance - from.distance;
    // The wall's own roof is a step down for the first moments of the fall.
    for (const after of [.14, .2]) expect(Math.abs(landing(fall(), after).distance - from.distance - clean) / clean, `${after}`).toBeLessThan(.04);
  });
  it('a jump started while still slowed covers the same ground as any other', () => {
    const clean = takeoff(0), far = landing(clean, null).distance - clean.distance;
    const slowed = runTransition(go(until(runTransition(go(course([[WALL()]]), .8), { type: 'right' }), x => x.stumbles > 0, 1), .1), { type: 'jump' });
    expect(slowed.slow).toBeGreaterThan(.3);
    expect(Math.abs((until(slowed, x => x.grounded).distance - slowed.distance) / far - 1)).toBeLessThan(.03);
  });
  it.each([['a hurdle', 'hurdle', 0, 12.6], ['an awning, on Spring Sandals', 'bar', 60, 22]] as const)('a jump that just clears %s still clears it', (_, kind, sandals, reach) => {
    // Take off ever later and earlier, down to the last centimetres that still work at full speed.
    let tried = 0;
    for (let from = 1; from < reach; from += .05) {
      const run = (after: number | null) => {
        let s = runTransition({ ...course([[thing(kind, 1, 60 + from, .5), WALL()]], { sandals, distance: 60, traffic: 4 }, true) }, { type: 'jump' });
        if (after !== null) s = runTransition(go(s, after), { type: 'right' });
        return go(s, 1.6);
      };
      if (hits(run(null))) continue;
      for (const after of [.05, .12, .2, .28]) { const s = run(after); if (!s.stumbles) continue; tried++; expect({ from, after, bumps: s.bumps }).toEqual({ from, after, bumps: 0 }); }
    }
    expect(tried).toBeGreaterThan(200);
  });
  it('a slam keeps its full speed, whether the bump comes before it or during it', () => {
    const DROP = .04, drop = (s: RunState) => { const n = go(s, DROP); expect(n.grounded).toBe(false); return { fell: s.y - n.y, vy: n.vy }; };
    const slam = (s: RunState) => runTransition(s, { type: 'duck' });
    const clean = drop(slam(go(takeoff(0), .3)));
    expect(clean.vy).toBeLessThan(SLAM_VELOCITY);
    const bumped = until(runTransition(go(takeoff(0), .25), { type: 'right' }), x => x.stumbles > 0, .3);
    expect(bumped.slow).toBeGreaterThan(.4);
    const after = drop(slam(bumped));
    expect(after.fell).toBeCloseTo(clean.fell, 6); expect(after.vy).toBeCloseTo(clean.vy, 6);
    // Swerving as the slam starts: the bump lands partway down.
    const during = slam(runTransition(go(takeoff(0), .3), { type: 'right' })), end = drop(during);
    expect(go(during, DROP).stumbles).toBe(1);
    expect(end.fell).toBeCloseTo(clean.fell, 6); expect(end.vy).toBeCloseTo(clean.vy, 6);
  });
  it('the stop after a crash stays on real time: a runner hit in the air drops at once', () => {
    let s = runTransition(until(course([[thing('stack', 1, 60, 1.4)]]), x => x.distance > 55), { type: 'jump' });
    s = until(s, x => x.bumps > 0);
    const n = runFrame(s, [], DT);
    expect(n.vy - s.vy).toBeCloseTo(-s.gravity * DT, 6);
  });
});
