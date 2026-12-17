/**
 * p1.08: what a child sees and hears when something happens. Three hits that differ with the sound
 * off and with eyes shut, a tram that always rings first, the bird that says "Hop!", and Reduce
 * Motion for each. Hits are real ones: rounds are played until a car, a tram and water each hit.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InstancedMesh, Material, Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { CrossingRun, type CrossingSound } from '../src/arcade/games/crab-crossing/play/controller';
import { CrossingStage, type CrossingRound } from '../src/arcade/games/crab-crossing/play/scene';
import { RowActors } from '../src/arcade/games/crab-crossing/play/actors';
import { BIRD_AFTER, BIRD_EVERY, BIRD_SECONDS, IdleBirdClock } from '../src/arcade/games/crab-crossing/play/bird';
import { BLINK_FROM, HIT_SECONDS, HIT_SECONDS_REDUCED, hitAge, poseHit, restingPose, type HitPose } from '../src/arcade/games/crab-crossing/play/hits';
import { BLINK_HIDDEN, BLINK_HZ, IslanderReactions, LET_GO } from '../src/arcade/games/crab-crossing/play/reactions';
import { BELL_EVERY, CAR_EVERY, CrossingAmbience, crossingCues, TRAM_PASS_SECONDS, type AmbientCue } from '../src/arcade/games/crab-crossing/play/sounds';
import { crossingLevel, crossingLevels, crossingSeed, type CrossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { crossingView, crossingWorld, tau, type CrossingResult, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { ENDING_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/crab-crossing/crossing/tuning';
import type { CrossingRowData } from '../src/arcade/games/crab-crossing/three/CrossingWorld';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
afterEach(() => vi.restoreAllMocks());

const FRAME = 1 / 60;
const PHONE = { width: 390, height: 844 };
const KINDS = ['car', 'tram', 'splash'] as const;
type Kind = (typeof KINDS)[number];

function round(level: CrossingLevel | 'endless', entropy = 0, helper = false) {
  const run = new CrossingRun(level, crossingSeed(level, entropy), helper),
    sounds: CrossingSound[] = [],
    ends: CrossingResult[] = [];
  run.configure({ active: true, helper, onHud: () => {}, onSound: (s) => sounds.push(s), onEnd: (r) => ends.push(r) });
  return { run, sounds, ends };
}
/** A round played straight ahead until this kind of hit takes a heart, stopped on that very frame. */
function until(kind: Kind, each: (run: CrossingRun) => void = () => {}) {
  const found = whereHit.get(kind) ?? findHit(kind);
  whereHit.set(kind, found);
  const r = round(found.level, found.entropy);
  for (let f = 0; f <= found.frame; f++) {
    if (f % found.every === 0) r.run.hop('up');
    r.run.step(FRAME);
    each(r.run);
  }
  expect(r.run.state.cue).toBe(kind);
  return r;
}
const whereHit = new Map<Kind, { level: CrossingLevel; entropy: number; every: number; frame: number }>();
function findHit(kind: Kind) {
  for (const level of crossingLevels.filter((l) => l.world === 'w1'))
    for (let entropy = 0; entropy < 4; entropy++)
      for (const every of [13, 17]) {
        const { run } = round(level, entropy);
        for (let frame = 0; frame < 60 * 20 && run.state.phase === 'play'; frame++) {
          if (frame % every === 0) run.hop('up');
          run.step(FRAME);
          if (run.state.cue === kind && run.state.phase === 'play') return { level, entropy, every, frame };
        }
      }
  throw new Error(`no ${kind}`);
}
const stageOf = (run: CrossingRun) => new CrossingStage(run.state, 'w1', defaultLook, null, 'island');
const draw = (stage: CrossingStage, round: CrossingRound, dt = FRAME, reduced = false) => stage.update(round, dt, PHONE.width, PHONE.height, reduced);
const reactionsOf = (stage: CrossingStage) => (stage as unknown as { reactions: IslanderReactions }).reactions;
const look = (stage: CrossingStage) => {
  const r = stage.world.islander.root;
  return { x: r.position.x, y: r.position.y, z: r.position.z, yaw: r.rotation.y, roll: r.rotation.z, sx: r.scale.x, sy: r.scale.y, visible: r.visible };
};
const outlineOn = (stage: CrossingStage) => {
  let n = 0;
  stage.world.islander.root.traverse((o) => {
    const m = (o as Mesh).material as Material | undefined;
    if (m && m === (reactionsOf(stage) as unknown as { outline: { material: Material } }).outline.material) n++;
  });
  return n > 0;
};
/** The pose a kind strikes over its whole length, for a hit in column 4 two rows past the strip. */
const poses = (kind: Kind, reduced = false, way = 1) => {
  const out: HitPose[] = [];
  for (let age = 0; age < (reduced ? HIT_SECONDS_REDUCED : HIT_SECONDS); age += 0.01) {
    const p = restingPose();
    poseHit(p, age, { impact: { kind, row: 6, x: 4, tick: 0 }, home: { row: 4, x: 4 }, from: { x: 0, y: 0.1, z: -5.5 }, drift: way * (kind === 'tram' ? 9 : 2), shown: null }, reduced);
    out.push(p);
  }
  return out;
};

describe('three hits a child can tell apart by looking', () => {
  it('squashes and spins for a car, carries and tumbles for a tram, plops under for water', () => {
    for (const way of [1, -1]) {
      const car = poses('car', false, way),
        tram = poses('tram', false, way),
        splash = poses('splash', false, way);
      // Squashed flat, spun round, knocked the way the car was going; never rolled over, never under water.
      expect(Math.min(...car.map((p) => p.scale.y))).toBeLessThan(0.6);
      expect(Math.max(...car.map((p) => Math.abs(p.turn)))).toBeGreaterThan(Math.PI * 2);
      expect(Math.max(...car.map((p) => p.offset.x * way))).toBeGreaterThan(0.8);
      expect(car.every((p) => p.roll === 0 && p.offset.y > -0.1)).toBe(true);
      // Carried further than a car knocks, then right over once; never squashed like a car, never spun.
      expect(Math.max(...tram.map((p) => p.offset.x * way))).toBeGreaterThan(1.5);
      expect(Math.max(...tram.map((p) => Math.abs(p.roll)))).toBeGreaterThan(Math.PI);
      expect(Math.min(...tram.map((p) => p.scale.y))).toBeGreaterThan(0.8);
      expect(tram.every((p) => p.turn === 0)).toBe(true);
      // Down into the water and up again; no other hit goes below the ground.
      expect(Math.min(...splash.map((p) => p.offset.y))).toBeLessThan(-1);
      expect(splash.every((p) => p.roll === 0)).toBe(true);
    }
  });

  it('plays each on a real hit: from where the Islander was drawn to the square the engine chose, with no jump', () => {
    for (const kind of KINDS) {
      let stage: CrossingStage | null = null;
      const { run } = until(kind, (r) => {
        stage ??= stageOf(r);
        draw(stage, r);
      });
      const s = run.state,
        home = { x: s.x - 4, z: -s.row };
      let last = look(stage!),
        far = 0;
      for (let f = 0; f < 70; f++) {
        run.step(FRAME);
        draw(stage!, run);
        const now = look(stage!);
        // Smooth all the way: never more than a fast hop's step in one frame.
        expect(Math.hypot(now.x - last.x, now.z - last.z), `${kind} frame ${f}`).toBeLessThan(0.45);
        far = Math.max(far, Math.hypot(now.x - home.x, now.y, now.z - home.z));
        last = now;
      }
      expect(far, kind).toBeGreaterThan(0.6);
      expect(last.x).toBeCloseTo(home.x, 5);
      expect(last.z).toBeCloseTo(home.z, 5);
      expect(last.roll).toBeCloseTo(0, 5);
      stage!.dispose();
    }
  });

  it('keeps the Islander over the playfield for a hit on any column, either way', () => {
    for (const kind of ['car', 'tram'] as const)
      for (const drift of [-9, -2, 2, 9])
        for (let x = -0.5; x <= 8.5; x += 0.5)
          for (let age = 0; age < HIT_SECONDS; age += 0.02) {
            const p = restingPose(),
              home = { row: 3, x: Math.max(0, Math.min(8, Math.round(x))) };
            poseHit(p, age, { impact: { kind, row: 5, x, tick: 0 }, home, from: null, drift, shown: null }, false);
            // The middle of the body, which is what a tumble turns around.
            const middle = home.x - 4 + p.offset.x - (p.roll ? 0.6 * Math.sin(p.roll) : 0);
            expect(Math.abs(middle)).toBeLessThanOrEqual(4.5);
          }
  });

  it('shakes nothing: the camera is where it would be with no reaction at all', () => {
    for (const kind of KINDS) {
      const camera = (still: boolean) => {
        const spy = still
          ? vi.spyOn(IslanderReactions.prototype, 'update').mockImplementation(function (this: IslanderReactions) {
              return this.frame;
            })
          : null;
        let stage: CrossingStage | null = null;
        const seen: unknown[] = [];
        const { run } = until(kind, (r) => {
          stage ??= stageOf(r);
          draw(stage, r);
        });
        for (let f = 0; f < 70; f++) {
          run.step(FRAME);
          draw(stage!, run);
          seen.push(stage!.world.cameraState);
        }
        stage!.dispose();
        spy?.mockRestore();
        return seen;
      };
      expect(camera(false), kind).toEqual(camera(true));
    }
  });

  it('leaves rings and drops on the water, a puff by the road, and tidies both away', () => {
    for (const kind of KINDS) {
      const { run } = until(kind),
        stage = stageOf(run),
        fx = (reactionsOf(stage) as unknown as { fx: { root: { visible: boolean }; rings: { mesh: Mesh }[]; bits: InstancedMesh } }).fx;
      let rings = 0,
        bits = 0;
      for (let f = 0; f < 70; f++) {
        run.step(FRAME);
        draw(stage, run);
        if (!fx.root.visible) continue;
        rings = Math.max(rings, fx.rings.filter((r) => r.mesh.visible).length);
        if (fx.bits.visible) bits++;
      }
      expect(rings, kind).toBe(kind === 'splash' ? 3 : 0);
      expect(bits, kind).toBeGreaterThan(5);
      expect(fx.root.visible).toBe(false);
      stage.dispose();
    }
  });
});

describe('control, protection and the end of a round', () => {
  it('gives way to the child’s next hop at once, whenever it comes', () => {
    for (const kind of KINDS)
      for (const wait of [0, 5, 15, 30, 45]) {
        let stage: CrossingStage | null = null;
        const { run } = until(kind, (r) => {
          stage ??= stageOf(r);
          draw(stage, r);
        });
        for (let f = 0; f < wait; f++) {
          run.step(FRAME);
          draw(stage!, run);
        }
        const free = (['left', 'right', 'down'] as const).find((d) => {
          const probe = round(whereHit.get(kind)!.level, 0);
          probe.run.state = run.state;
          probe.run.hop(d);
          probe.run.step(FRAME);
          return probe.run.state.hop !== null;
        })!;
        run.hop(free);
        run.step(FRAME);
        draw(stage!, run);
        expect(run.state.hop, `${kind} after ${wait} frames`).not.toBeNull();
        expect(hitAge(run.state, false)).toBeNull();
        for (let t = 0; t < LET_GO; t += FRAME) {
          run.step(FRAME);
          draw(stage!, run);
        }
        const f = reactionsOf(stage!).frame;
        expect([f.offset.x, f.offset.y, f.offset.z, f.turn]).toEqual([0, 0, 0, 0]);
        expect(look(stage!).roll).toBe(0);
        stage!.dispose();
      }
  });

  it('never touches the round: the same state with the scene drawn and without, even frozen', () => {
    const freeze = (v: unknown): unknown => {
      if (v && typeof v === 'object' && !Object.isFrozen(v)) Object.values(Object.freeze(v)).forEach(freeze);
      return v;
    };
    for (const kind of KINDS) {
      let stage: CrossingStage | null = null;
      const drawn = until(kind, (r) => {
        freeze(r.state);
        stage ??= stageOf(r);
        draw(stage, r);
      }).run;
      const plain = until(kind).run;
      for (let f = 0; f < 60; f++) {
        for (const r of [drawn, plain]) r.step(FRAME);
        freeze(drawn.state);
        draw(stage!, drawn);
      }
      expect(drawn.state).toEqual(plain.state);
      stage!.dispose();
    }
  });

  it('shows the hit plainly, then blinks while still protected, then stops', () => {
    for (const kind of KINDS) {
      const { run } = until(kind),
        stage = stageOf(run),
        during = new Set<boolean>(),
        after = new Set<boolean>(),
        safe = new Set<boolean>();
      for (let f = 0; f < 100; f++) {
        run.step(FRAME);
        draw(stage, run);
        const age = (run.state.tick - run.state.impact!.tick) / TICKS_PER_SECOND;
        (age < BLINK_FROM - 0.02 ? during : run.state.lives.invulnerable > 0 ? (age > BLINK_FROM ? after : new Set<boolean>()) : safe).add(stage.world.islander.root.visible);
        expect(outlineOn(stage)).toBe(false);
      }
      expect([...during]).toEqual([true]);
      expect([...after].sort()).toEqual([false, true]);
      expect([...safe]).toEqual([true]);
      stage.dispose();
    }
  });

  it('never flashes more than three times in any second, whatever the child does', () => {
    expect(BLINK_HZ).toBeLessThanOrEqual(3);
    expect(BLINK_HIDDEN[1] - BLINK_HIDDEN[0]).toBeLessThan(0.5);
    let hits = 0,
      blinks = 0,
      splashes = 0;
    for (let seed = 0; seed < 12; seed++)
      for (const every of [10, 23]) {
        const { run } = round('endless', seed, true),
          stage = stageOf(run),
          vanished: number[] = [];
        let was = true,
          shownFrom = 0,
          impact = run.state.impact;
        // Hopping straight on through everything, protected or not: hits and splashes come as fast as they can.
        for (let f = 0; f < 60 * 30 && run.state.phase === 'play'; f++) {
          if (f % every === 0) run.hop('up');
          run.step(FRAME);
          draw(stage, run);
          const now = stage.world.islander.root.visible,
            t = f * FRAME;
          if (run.state.impact !== impact) {
            impact = run.state.impact;
            hits++;
            if (run.state.cue === 'safe') splashes++;
            // It always starts in sight.
            expect(now).toBe(true);
          }
          if (was && !now) {
            expect(t - shownFrom).toBeGreaterThan(0.12);
            vanished.push(t);
          }
          if (!was && now) shownFrom = t;
          was = now;
        }
        blinks += vanished.length;
        for (const t of vanished) expect(vanished.filter((v) => v >= t && v < t + 1).length).toBeLessThanOrEqual(3);
        stage.dispose();
      }
    expect(hits).toBeGreaterThan(40);
    expect(splashes).toBeGreaterThan(0);
    expect(blinks).toBeGreaterThan(20);
  });

  it('shows no protection once the round is ending or over, and the last hit plays to its end in sight', () => {
    for (const reduced of [false, true]) {
      const { run, ends } = round('endless', 3),
        stage = stageOf(run);
      let ending = 0,
        playing = 0;
      for (let f = 0; f < 60 * 120 && ends.length === 0; f++) {
        if (f % 13 === 0) run.hop('up');
        run.step(FRAME);
        draw(stage, run, FRAME, reduced);
        if (run.state.phase !== 'ending') continue;
        ending++;
        if (hitAge(run.state, reduced) !== null) playing++;
        expect([stage.world.islander.root.visible, outlineOn(stage)], `ending frame ${ending}`).toEqual([true, false]);
      }
      expect(ending * FRAME).toBeGreaterThan(0.9);
      expect(playing * FRAME).toBeGreaterThan((reduced ? HIT_SECONDS_REDUCED : HIT_SECONDS) - 0.05);
      for (let f = 0; f < 30; f++) {
        draw(stage, run, FRAME, reduced);
        expect([stage.world.islander.root.visible, outlineOn(stage)]).toEqual([true, false]);
      }
      stage.dispose();
      // Finished or stopped in the middle of the protection.
      for (const phase of ['cleared', 'stopped'] as const) {
        const hit = until('car').run,
          after = stageOf(hit);
        for (let f = 0; f < 70; f++) {
          hit.step(FRAME);
          draw(after, { ...hit, state: { ...hit.state, phase, cue: 'finish' }, held: false, idle: 0 }, FRAME, reduced);
          expect([after.world.islander.root.visible, outlineOn(after)], `${phase} frame ${f}`).toEqual([true, false]);
        }
        after.dispose();
      }
    }
  });

  it('ends the round about a second after the last hit, with the animation played out', () => {
    expect(HIT_SECONDS).toBeLessThanOrEqual(ENDING_TICKS / TICKS_PER_SECOND);
    const { run, ends } = round('endless', 3);
    let last = -1,
      over = -1;
    for (let f = 0; f < 60 * 120 && over < 0; f++) {
      if (f % 13 === 0) run.hop('up');
      const before = run.state.phase;
      run.step(FRAME);
      if (before === 'play' && run.state.phase === 'ending') last = f;
      if (ends.length) over = f;
    }
    expect(last).toBeGreaterThan(0);
    expect(ends[0].outcome).toBe('game-over');
    expect((over - last) * FRAME).toBeGreaterThan(0.9);
    expect((over - last) * FRAME).toBeLessThan(1.1);
  });

  it('holds the pose while paused', () => {
    const { run } = until('tram'),
      stage = stageOf(run);
    for (let f = 0; f < 25; f++) {
      run.step(FRAME);
      draw(stage, run);
    }
    const at = look(stage);
    for (let f = 0; f < 30; f++) {
      run.step(0);
      draw(stage, run, 0);
    }
    expect(look(stage)).toEqual(at);
    stage.dispose();
  });
});

describe('Reduce Motion', () => {
  it('holds one still pose for each hit, all three different, then stands on the strip', () => {
    const still = KINDS.map((kind) => {
      const all = poses(kind, true);
      for (const p of all) expect(p).toEqual(all[0]);
      expect(all[0].turn).toBe(0);
      return JSON.stringify(all[0]);
    });
    expect(new Set(still).size).toBe(3);
    for (const kind of KINDS) {
      const { run } = until(kind),
        stage = stageOf(run),
        places = new Set<string>();
      for (let f = 0; f < 60; f++) {
        run.step(FRAME);
        draw(stage, run, FRAME, true);
        const { x, y, z, roll, sy } = look(stage);
        places.add([x, y, z, roll, sy].map((n) => n.toFixed(4)).join());
      }
      // Two places only: where it happened, and the strip.
      expect(places.size, kind).toBe(2);
      stage.dispose();
    }
  });

  it('wears a steady outline for exactly as long as the protection, and never blinks', () => {
    const { run } = until('car'),
      stage = stageOf(run),
      before = (draw(stage, run, FRAME, true), stage.world.measureFrameStats());
    for (let f = 0; f < 100; f++) {
      run.step(FRAME);
      draw(stage, run, FRAME, true);
      expect(stage.world.islander.root.visible).toBe(true);
      expect(outlineOn(stage), `frame ${f}`).toBe(run.state.lives.invulnerable > 0);
    }
    expect(before.drawCalls).toBeGreaterThan(0);
    stage.dispose();
  });
});

describe('the bird', () => {
  const birdOf = (stage: CrossingStage) => (reactionsOf(stage) as unknown as { bird: { root: { visible: boolean }; bird: { position: { toArray(): number[] } } } }).bird;

  it('comes after 8 seconds, stays a little, and never more often than every 20', () => {
    const clock = new IdleBirdClock(),
      starts: number[] = [];
    let idle = 0,
      here = false;
    for (let f = 0; f < 60 * 90; f++) {
      idle += FRAME;
      const t = clock.step(true, idle, FRAME);
      if (t !== null && !here) starts.push(idle);
      here = t !== null;
    }
    expect(starts[0]).toBeGreaterThanOrEqual(BIRD_AFTER - FRAME);
    expect(starts[0]).toBeLessThan(BIRD_AFTER + 0.1);
    expect(starts.length).toBeGreaterThan(2);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(BIRD_EVERY - FRAME);
    expect(BIRD_SECONDS).toBeLessThan(BIRD_EVERY);
  });

  it('counts only time standing on the strip, and keeps its 20 seconds even if the child hops in between', () => {
    const clock = new IdleBirdClock();
    const wait = (seconds: number, waiting: boolean, from = 0) => {
      let seen = 0;
      for (let t = FRAME; t <= seconds; t += FRAME) if (clock.step(waiting, from + t, FRAME) !== null) seen++;
      return seen;
    };
    // Idle on a log does not count toward the strip.
    expect(wait(30, false)).toBe(0);
    expect(wait(7.9, true, 30)).toBe(0);
    expect(wait(1, true, 37.9)).toBeGreaterThan(0);
    // An input sends it away; eight quiet seconds later it is still too soon.
    expect(clock.step(true, 0, FRAME)).toBeNull();
    expect(wait(15, true)).toBe(0);
    expect(wait(5, true, 15)).toBeGreaterThan(0);
  });

  it('circles over the waiting Islander, leaves the round alone, and goes the moment a finger lands', () => {
    const { run } = round(crossingLevel('w1-1')!),
      alone = round(crossingLevel('w1-1')!).run,
      stage = stageOf(run),
      places = new Set<string>();
    let shown = 0;
    for (let f = 0; f < 60 * 10; f++) {
      run.step(FRAME);
      alone.step(FRAME);
      draw(stage, run);
      if (!birdOf(stage).root.visible) continue;
      shown++;
      places.add(birdOf(stage).bird.position.toArray().map((n) => n.toFixed(2)).join());
    }
    expect(shown).toBeGreaterThan(60);
    expect(places.size).toBeGreaterThan(50);
    expect(run.state).toEqual(alone.state);
    run.touchDown(1, 100, 100, 0);
    run.step(FRAME);
    draw(stage, run);
    expect(birdOf(stage).root.visible).toBe(false);
    stage.dispose();
  });

  it('appears still with Reduce Motion', () => {
    const { run } = round(crossingLevel('w1-1')!),
      stage = stageOf(run),
      places = new Set<string>();
    for (let f = 0; f < 60 * 10; f++) {
      run.step(FRAME);
      draw(stage, run, FRAME, true);
      if (birdOf(stage).root.visible) places.add(birdOf(stage).bird.position.toArray().join());
    }
    expect(places.size).toBe(1);
    stage.dispose();
  });

  it('stays away from a counting level, from lanes, and from a round that is over', () => {
    const { run } = round(crossingLevel('w1-1')!),
      world = crossingWorld(run.state),
      stage = stageOf(run),
      reactions = reactionsOf(stage);
    let lane = 1;
    while (world.row(lane).kind === 'rest') lane++;
    const seen = (s: CrossingState, counting = false) => {
      let n = 0;
      for (let f = 0; f < 60 * 30; f++) {
        reactions.update(s, { ...crossingView(run.state), counting }, false, 100 + f * FRAME, FRAME, { middle: 0, half: 10, bottom: -10 }, false);
        if (birdOf(stage).root.visible) n++;
      }
      return n;
    };
    expect(seen(run.state, true)).toBe(0);
    expect(seen({ ...run.state, row: lane })).toBe(0);
    expect(seen({ ...run.state, phase: 'cleared' })).toBe(0);
    expect(seen(run.state)).toBeGreaterThan(0);
    stage.dispose();
  });
});

describe('three hits, and everything else, a child can tell apart by listening', () => {
  const CUES = ['hop', 'land', 'blocked', 'shell', 'stretch', 'car', 'tram', 'splash', 'bell', 'tram-pass', 'car-pass', 'milestone'] as const;
  const play = (cue: CrossingSound['cue'], streak = 0) => crossingCues({ cue, streak });

  it('gives every cue its own sound, and a shell streak eight rising ones', () => {
    const keys = CUES.map((c) => play(c).map((p) => p.key).join());
    expect(new Set(keys).size).toBe(CUES.length);
    expect(keys.every(Boolean)).toBe(true);
    expect([0, 1, 5, 7, 12].map((n) => play('shell', n)[0].combo)).toEqual([0, 1, 5, 7, 7]);
    // What the world does is never felt under the finger.
    for (const c of ['bell', 'tram-pass', 'car-pass', 'land'] as const) expect(play(c)[0].haptic).toBe(false);
  });

  const files = ['land', 'blocked', 'car-pass', 'car-bump', 'tram-bell', 'tram-pass', 'tram-bump', 'splash', 'milestone'];
  it('ships short mono clips, each in the player, the public export list and its receipt', () => {
    const audio = readFileSync('src/arcade/audio.ts', 'utf8'),
      exporter = readFileSync('scripts/export-public.mjs', 'utf8'),
      receipt = JSON.parse(readFileSync('scripts/public-audio-receipt.json', 'utf8')),
      hashes = new Set<string>();
    for (const name of files) {
      const path = `arcade/crossing-sfx/${name}.wav`,
        wav = readFileSync(`assets/${path}`),
        sha = createHash('sha256').update(wav).digest('hex'),
        seconds = wav.readUInt32LE(40) / 2 / 22_050;
      expect([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34)]).toEqual([1, 1, 22_050, 16]);
      expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
      expect(seconds, name).toBeLessThan(name === 'tram-pass' ? 2 : 1);
      let peak = 0;
      for (let i = 44; i < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)) / 32768);
      expect(peak, name).toBeGreaterThan(0.15);
      expect(peak, name).toBeLessThan(0.7);
      expect(audio).toContain(`"crossing-${name}": () => require("../../assets/${path}")`);
      expect(exporter).toContain(`'${name}'`);
      expect(receipt.sha256[path], name).toBe(sha);
      hashes.add(sha);
    }
    expect(hashes.size).toBe(files.length);
  });
});

describe('what the crossing hears on the rows it draws', () => {
  type Heard = { at: number; cue: AmbientCue };
  /** Stand still on the start strip while the lanes run, hearing rows 0 to `to`. */
  function listen(state: CrossingState, to: number, seconds: number, pace = 1, dt = FRAME) {
    const world = crossingWorld(state),
      actors = new RowActors(world),
      ambience = new CrossingAmbience(world),
      heard: Heard[] = [],
      arrivals: { at: number; row: number }[] = [],
      was = new Map<number, string>();
    let warned = new Map<number, number>();
    for (let t = 0; t < seconds; t += dt) {
      const at = t * pace,
        rows = actors.rows(0, to, at, []);
      for (const r of rows) {
        if (r.kind !== 'tram') continue;
        if (r.tramWarning === 'warn' && was.get(r.row) === 'off') warned.set(r.row, t);
        if (r.tramWarning === 'passing' && was.get(r.row) === 'warn' && warned.has(r.row)) arrivals.push({ at: t, row: r.row });
        was.set(r.row, r.tramWarning!);
      }
      ambience.update(state, at, rows, dt, (cue) => heard.push({ at: t, cue }));
    }
    return { heard, arrivals, warned };
  }

  it('rings before every tram, in every level and Endless, with Helper too', () => {
    let trams = 0;
    for (const level of [...crossingLevels.filter((l) => l.world === 'w1'), 'endless' as const])
      for (const [pace, lead] of [[1, 2], [0.8, 2.5]] as const) {
        const { run } = round(level, 1);
        const { heard, arrivals } = listen(run.state, 24, 40, pace);
        for (const a of arrivals) {
          trams++;
          const bells = heard.filter((h) => h.cue === 'bell' && h.at >= a.at - lead - 0.1 && h.at < a.at);
          // Heard at least this long before, and kept up until it comes.
          expect(bells.length).toBeGreaterThanOrEqual(3);
          expect(a.at - bells[0].at).toBeGreaterThan(lead - BELL_EVERY);
          expect(a.at - bells[bells.length - 1].at).toBeLessThanOrEqual(BELL_EVERY + FRAME);
        }
      }
    expect(trams).toBeGreaterThan(20);
  });

  /** Rows whose trams ring and pass together, however the round is laid out. */
  const tramRows = (count: number, tramWarning: 'warn' | 'passing' | 'off'): CrossingRowData[] => Array.from({ length: count }, (_, i) => ({ row: i + 1, kind: 'tram', tramWarning, movers: [] }));

  it('never piles up: one bell and one passing tram however many there are', () => {
    const { run } = round('endless'),
      ambience = new CrossingAmbience(crossingWorld(run.state)),
      heard: Heard[] = [];
    let t = 0;
    const go = (rows: CrossingRowData[], seconds: number) => {
      for (const end = t + seconds; t < end; t += FRAME) ambience.update(run.state, t, rows, FRAME, (cue) => heard.push({ at: t, cue }));
    };
    go(tramRows(5, 'warn'), 3);
    const bells = heard.filter((h) => h.cue === 'bell');
    expect(bells.length).toBeLessThanOrEqual(Math.ceil(3 / BELL_EVERY));
    for (let i = 1; i < bells.length; i++) expect(bells[i].at - bells[i - 1].at).toBeGreaterThanOrEqual(BELL_EVERY - FRAME);
    go(tramRows(5, 'passing'), TRAM_PASS_SECONDS + 0.5);
    expect(heard.filter((h) => h.cue === 'tram-pass')).toHaveLength(1);
  });

  it('forgets a tram row that has left the screen', () => {
    const { run } = round('endless'),
      ambience = new CrossingAmbience(crossingWorld(run.state)),
      { passing } = ambience as unknown as { passing: Set<number> };
    ambience.update(run.state, 0, tramRows(3, 'passing'), FRAME, () => {});
    expect([...passing]).toEqual([1, 2, 3]);
    ambience.update(run.state, 0, tramRows(5, 'passing').slice(2), FRAME, () => {});
    expect([...passing]).toEqual([3, 4, 5]);
    ambience.update(run.state, 0, [], FRAME, () => {});
    expect(passing.size).toBe(0);
  });

  it('hears nothing from rows that are not drawn, and nothing while paused or once the round is over', () => {
    const { run } = round(crossingLevels.find((l) => l.world === 'w1' && Array.from({ length: l.distance }, (_, r) => crossingWorld(round(l).run.state).row(r).kind).includes('tram'))!),
      world = crossingWorld(run.state),
      ambience = new CrossingAmbience(world),
      hear = vi.fn();
    for (let t = 0; t < 20; t += FRAME) ambience.update(run.state, t, [], FRAME, hear);
    for (let t = 20; t < 25; t += FRAME) ambience.update(run.state, 20, tramRows(3, 'warn'), 0, hear);
    for (const phase of ['ending', 'over', 'cleared', 'stopped'] as const) {
      for (let t = 26; t < 28; t += FRAME) ambience.update({ ...run.state, phase }, t, tramRows(3, 'warn'), FRAME, hear);
      ambience.update({ ...run.state, phase }, 28, tramRows(3, 'passing'), FRAME, hear);
      const traffic = new RowActors(world);
      for (let t = 28; t < 40; t += FRAME) ambience.update({ ...run.state, phase }, t, traffic.rows(0, 24, t, []), FRAME, hear);
    }
    expect(hear).not.toHaveBeenCalled();
  });

  it('hears a car as it comes by on the next row, not one further off, and not too often', () => {
    const level = crossingLevels.find((l) => l.world === 'w1' && l.seeds.some((_, e) => crossingWorld(round(l, e).run.state).row(1).kind === 'road'))!,
      entropy = level.seeds.findIndex((_, e) => crossingWorld(round(level, e).run.state).row(1).kind === 'road'),
      { run } = round(level, entropy),
      lane = crossingWorld(run.state).row(1).lane!;
    const { heard } = listen(run.state, 1, lane.loop * 3);
    const cars = heard.filter((h) => h.cue === 'car-pass');
    expect(cars.length).toBeGreaterThanOrEqual(2);
    expect(cars.length).toBeLessThanOrEqual(lane.things.length * 3 + 1);
    for (let i = 1; i < cars.length; i++) expect(cars[i].at - cars[i - 1].at).toBeGreaterThanOrEqual(CAR_EVERY - FRAME);
    // The same traffic from five rows away is not near.
    const far = new CrossingAmbience(crossingWorld(run.state)),
      actors = new RowActors(crossingWorld(run.state)),
      hear = vi.fn();
    for (let t = 0; t < lane.loop * 2; t += FRAME) far.update({ ...run.state, row: 6 }, t, actors.rows(1, 1, t, []), FRAME, hear);
    expect(hear).not.toHaveBeenCalled();
  });

  it('marks every 25th new row once, and not the rows the round opened with', () => {
    const { run } = round('endless'),
      ambience = new CrossingAmbience(crossingWorld(run.state)),
      at: number[] = [];
    for (let furthest = 30; furthest <= 101; furthest++) ambience.update({ ...run.state, furthest }, 0, [], FRAME, (cue) => cue === 'milestone' && at.push(furthest));
    expect(at).toEqual([50, 75, 100]);
  });

  it('reaches the round’s sound only while it is active', () => {
    const { run, sounds } = round('endless');
    run.hear('bell');
    expect(sounds.map((s) => s.cue)).toEqual(['bell']);
    run.configure({ active: false, helper: false, onHud: () => {}, onSound: (s) => sounds.push(s), onEnd: () => {} });
    run.hear('bell');
    expect(sounds).toHaveLength(1);
  });

  it('is fed by the scene with the rows it draws', () => {
    const spy = vi.spyOn(CrossingAmbience.prototype, 'update'),
      { run } = round(crossingLevel('w1-8')!),
      stage = stageOf(run);
    run.step(FRAME);
    draw(stage, run);
    expect(spy).toHaveBeenCalledOnce();
    const [s, lane, rows, dt, hear] = spy.mock.calls[0];
    expect([s, lane, dt, hear]).toEqual([run.state, tau(run.state), FRAME, run.hear]);
    expect(rows[0].row).toBe(stage.rows.minRow - 1);
    expect(rows[rows.length - 1].row).toBe(stage.rows.maxRow + 1);
    stage.dispose();
  });
});

describe('GPU memory', () => {
  it('frees the outline with the round, worn or not', () => {
    for (const reduced of [false, true]) {
      const { run } = until('car'),
        stage = stageOf(run),
        { material } = (reactionsOf(stage) as unknown as { outline: { material: Material } }).outline,
        freed = vi.fn();
      material.addEventListener('dispose', freed);
      draw(stage, run, FRAME, reduced);
      expect(outlineOn(stage)).toBe(reduced);
      stage.dispose();
      expect(freed).toHaveBeenCalledOnce();
    }
  });
});
