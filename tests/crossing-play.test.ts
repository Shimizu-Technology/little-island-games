/**
 * p1.04: the 3D crossing joined to the app. The gesture layer, the round controller, the scene
 * adapter and the small pieces around them, driven the way a player drives them: touches and
 * time in, what the engine and the scene show out.
 */
import { describe, expect, it, vi } from 'vitest';
import type { BufferGeometry, Material, Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { HopGesture, swipeDirection, SWIPE_PX } from '../src/arcade/games/crab-crossing/play/gesture';
import { CrossingRun, type CrossingSound } from '../src/arcade/games/crab-crossing/play/controller';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { RowActors, tramWarning } from '../src/arcade/games/crab-crossing/play/actors';
import { react } from '../src/arcade/games/crab-crossing/play/reactions';
import { endlessMarkRow } from '../src/arcade/games/crab-crossing/play/mark';
import { MARK_HALF, MARK_Y, markSeam } from '../src/arcade/games/crab-crossing/play/mark3d';
import { CROSSING_3D, crossing3DLevel, playsCrossing3D } from '../src/arcade/games/crab-crossing/play/choose';
import { crossingCues } from '../src/arcade/games/crab-crossing/play/sounds';
import { describeTally, emptyTally, FrameClock, showFrameMeter, SLOW_MS, tallyFrame } from '../src/arcade/games/crab-crossing/play/meter';
import { countingLevel } from '../src/arcade/games/crab-crossing/play/learning';
import { crossingLevel, crossingLevels, crossingSeed, type CrossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { crossingWorld, type CrossingResult } from '../src/arcade/games/crab-crossing/crossing/engine';
import { laneS, tramBell, tramReach } from '../src/arcade/games/crab-crossing/crossing/world';
import { COLS, HOP_TICKS } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { projectGridPoint } from '../src/arcade/games/crab-crossing/three/camera';
import { crabLevel, crabLevels } from '../src/arcade/games/crab-crossing/engine';
import { validTerminalResult } from '../src/arcade/terminal';
import { arcadeTransition, boardName, emptyArcade, validArcade } from '../src/arcade/progress';
import { allLevelIds, type LevelId } from '../src/arcade/types';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const PHONE = { width: 390, height: 844 };
const SIZES = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
];

function round(level: CrossingLevel | 'endless' = crossingLevel('w1-1')!, entropy = 0, helper = false) {
  const run = new CrossingRun(level, crossingSeed(level, entropy), helper);
  const sounds: CrossingSound[] = [];
  const ends: CrossingResult[] = [];
  run.configure({ active: true, helper, onHud: () => {}, onSound: (s) => sounds.push(s), onEnd: (r) => ends.push(r) });
  return { run, sounds, ends };
}
/** A served W1 round whose first squares straight ahead are not blocked. */
function openStart(rows: number) {
  for (const level of crossingLevels)
    for (let e = 0; e < level.seeds.length; e++) {
      const r = round(level, e),
        world = crossingWorld(r.run.state),
        x = r.run.state.x;
      let open = true;
      for (let k = 1; k <= rows; k++) open &&= !(world.row(k).solid & (1 << x));
      if (open) return r;
    }
  return null;
}
const settle = (run: CrossingRun, seconds = 1) => {
  for (let t = 0; t < seconds; t += FRAME) run.step(FRAME);
};

describe('the touch layer', () => {
  it('reads a tap as forward, and a clear swipe as its own direction', () => {
    expect(swipeDirection(2, 3, 120)).toBeNull();
    expect(swipeDirection(-SWIPE_PX, 2, 400)).toBe('left');
    expect(swipeDirection(SWIPE_PX, 0, 400)).toBe('right');
    expect(swipeDirection(0, SWIPE_PX, 400)).toBe('down');
    expect(swipeDirection(0, -SWIPE_PX, 400)).toBe('up');
    // A short quick flick counts too.
    expect(swipeDirection(-7, 1, 10)).toBe('left');
  });

  it('crouches on touch-down and hops forward on release', () => {
    const g = new HopGesture();
    expect(g.down(1, 100, 100, 0)).toBe(true);
    expect(g.held).toBe(true);
    expect(g.up(1)).toBe('up');
    expect(g.held).toBe(false);
  });

  it('hops as soon as a swipe is clear, even one that started as a still tap, and the lift adds nothing', () => {
    const g = new HopGesture();
    g.down(1, 100, 100, 0);
    expect(g.move(1, 102, 100, 300)).toBeNull();
    expect(g.held).toBe(true);
    expect(g.move(1, 120, 101, 340)).toBe('right');
    expect(g.held).toBe(false);
    expect(g.move(1, 160, 101, 360)).toBeNull();
    expect(g.up(1)).toBeNull();
  });

  it('ignores a second finger while the first is down', () => {
    const g = new HopGesture();
    g.down(1, 100, 100, 0);
    expect(g.down(2, 200, 100, 10)).toBe(false);
    expect(g.move(2, 260, 100, 20)).toBeNull();
    expect(g.up(2)).toBeNull();
    expect(g.up(1)).toBe('up');
  });

  it('drops a touch the system cancels, without a hop', () => {
    const g = new HopGesture();
    g.down(1, 100, 100, 0);
    g.cancel(1);
    expect(g.held).toBe(false);
    expect(g.up(1)).toBeNull();
    g.down(3, 0, 0, 0);
    g.cancel();
    expect(g.up(3)).toBeNull();
  });
});

describe('a round in the controller', () => {
  it('starts a hop on the next drawn frame after release', () => {
    const { run } = round();
    run.touchDown(1, 100, 400, 0);
    expect(run.held).toBe(true);
    run.touchUp(1);
    expect(run.state.hop).toBeNull();
    run.step(FRAME);
    expect(run.state.hop).not.toBeNull();
    expect(run.state.hop!.t).toBeGreaterThan(0);
  });

  it('never loses a tap from three quick taps: one hops, two wait', () => {
    const open = openStart(1);
    expect(open, 'a served W1 seed whose first square ahead is open').not.toBeNull();
    const { run } = open!;
    for (let i = 0; i < 3; i++) {
      run.touchDown(i + 1, 100, 400, i * 30);
      run.touchUp(i + 1);
    }
    run.step(FRAME);
    expect(run.state.hop?.dir).toBe('up');
    expect(run.state.queue).toEqual(['up', 'up']);
  });

  it('lands every one of three quick swipes, and drops only a fourth while two wait', () => {
    const { run, sounds } = round();
    const x = run.state.x;
    const swipe = (id: number, dx: number) => {
      run.touchDown(id, 200, 400, id * 20);
      run.touchMove(id, 200 + dx, 400, id * 20 + 10);
      run.touchUp(id);
    };
    // The start strip keeps the middle three squares open.
    swipe(1, -40);
    swipe(2, 40);
    swipe(3, -40);
    swipe(4, 40);
    run.step(FRAME);
    expect(run.state.hop?.dir).toBe('left');
    expect(run.state.queue).toEqual(['right', 'left']);
    settle(run, 1);
    expect(sounds.filter((s) => s.cue === 'hop')).toHaveLength(3);
    expect(run.state.x).toBe(x - 1);
    expect(run.state.row).toBe(0);
  });

  it('hops sideways at once from a swipe that starts as a tap, with no hop on the lift', () => {
    const { run } = round();
    const x = run.state.x;
    run.touchDown(1, 100, 400, 0);
    run.touchMove(1, 102, 400, 250);
    run.step(FRAME);
    expect(run.state.hop).toBeNull();
    run.touchMove(1, 80, 401, 300);
    run.step(FRAME);
    expect(run.state.hop?.dir).toBe('left');
    run.touchUp(1);
    settle(run, 0.5);
    expect(run.state.x).toBe(x - 1);
    expect(run.state.row).toBe(0);
  });

  it('takes no input and lets go of the crouch while paused; time does not move', () => {
    const { run } = round();
    run.touchDown(1, 100, 400, 0);
    run.hop('left');
    run.configure({ active: false, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    expect(run.held).toBe(false);
    run.hop('right');
    run.touchDown(2, 100, 400, 0);
    run.touchUp(2);
    const before = run.state;
    run.step(0);
    expect(run.state).toBe(before);
    expect(run.state.hop).toBeNull();
    expect(run.state.tick).toBe(0);
  });

  it('counts idle time only while nothing is asked, for the camera drift', () => {
    const { run } = round();
    settle(run, 1);
    expect(run.idle).toBeGreaterThan(0.9);
    run.hop('left');
    expect(run.idle).toBe(0);
  });

  it('says the round was helped only when Helper was on, never from the stars', () => {
    const plain = round('endless');
    plain.run.finish();
    plain.run.step(FRAME);
    expect(plain.ends).toHaveLength(1);
    expect(plain.ends[0].stars).toBe(0);
    expect(plain.ends[0].helped).toBe(false);
    expect(validTerminalResult(plain.ends[0])).toBe(true);

    const helped = round('endless');
    helped.run.configure({ active: true, helper: true, onHud: () => {}, onSound: () => {}, onEnd: (r) => helped.ends.push(r) });
    helped.run.step(FRAME);
    helped.run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: (r) => helped.ends.push(r) });
    helped.run.finish();
    helped.run.step(FRAME);
    expect(helped.ends[0].helped).toBe(true);
  });

  it('keeps the Endless score on Finish and reports the result once', () => {
    const { run, ends } = round('endless');
    settle(run, 0.2);
    run.finish();
    settle(run, 0.5);
    expect(ends).toHaveLength(1);
    expect(ends[0].outcome).toBe('stopped');
    expect(ends[0].score).toBe(run.state.furthest * 10);
  });

  it('only a level ends at its distance; Finish does nothing there', () => {
    const { run, ends } = round();
    run.finish();
    settle(run, 0.2);
    expect(ends).toHaveLength(0);
    expect(run.state.phase).toBe('play');
  });
});

describe('the scene', () => {
  const look = defaultLook;
  const update = (stage: CrossingStage, run: CrossingRun, size = PHONE, dt = FRAME, reduced = false) =>
    stage.update(run, dt, size.width, size.height, reduced);
  const onScreen = (stage: CrossingStage, run: CrossingRun, size = PHONE) => {
    const p = projectGridPoint(stage.world.cameraState, run.state.row, run.state.x, size.width, size.height, 0);
    return p.screenX > 0 && p.screenX < 1 && p.screenY > 0 && p.screenY < 1 ? p : null;
  };

  it('knows when a level counts, so later pieces can stay away', () => {
    expect(countingLevel({ counting: true })).toBe(true);
    expect(countingLevel({ counting: false })).toBe(false);
  });

  it('draws the rows around the camera with what is on them, and the tram light from the bell', () => {
    const level = crossingLevel('w1-8')!;
    const { run } = round(level);
    const world = crossingWorld(run.state);
    const actors = new RowActors(world);
    const rows = actors.rows(-3, 20, 0, []);
    expect(rows.map((r) => r.row)).toEqual(Array.from({ length: 24 }, (_, i) => i - 3));
    for (const r of rows) {
      const src = r.row < 0 ? null : world.row(r.row);
      if (!src) expect(r.kind).toBe('sand');
      else if (src.lane) expect(r.movers).toHaveLength(src.lane.things.length);
    }
    // The tram light follows the engine's bell exactly.
    let tramRow = -1;
    for (let r = 1; r < level.distance && tramRow < 0; r++) if (world.row(r).kind === 'tram') tramRow = r;
    if (tramRow > 0) {
      const row = world.row(tramRow);
      for (let tau = 0; tau < 30; tau += 0.05) {
        const want = !tramBell(row, tau) ? 'off' : row.lane!.things.some((t) => Math.abs(laneS(row.lane!, t, tau)) < tramReach(t)) ? 'passing' : 'warn';
        expect(tramWarning(row, tau)).toBe(want);
      }
    }
  });

  it('keeps a shell gone once taken, even after the engine forgets rows behind', () => {
    const { run } = round();
    const world = crossingWorld(run.state);
    let r = 1;
    while (!world.row(r).shells.length) r++;
    const col = world.row(r).shells[0];
    const actors = new RowActors(world);
    expect(actors.rows(r, r, 0, [])[0].shells?.some((s) => s.col === col)).toBe(true);
    expect(actors.rows(r, r, 0, [r * COLS + col])[0].shells?.some((s) => s.col === col)).toBe(false);
    expect(actors.rows(r, r, 0, [])[0].shells?.some((s) => s.col === col)).toBe(false);
  });

  it('crouches on a held finger, lets go when the hop starts, and blinks only without Reduce Motion', () => {
    const { run } = round();
    const out = { crouch: 0, visible: true };
    react(out, run.state, true, 0.1, false);
    expect(out.crouch).toBe(1);
    run.hop('left');
    run.step(FRAME);
    react(out, run.state, true, FRAME, false);
    expect(out.crouch).toBe(0);
    const left = Array.from({ length: 100 }, (_, i) => ({ ...run.state, lives: { ...run.state.lives, invulnerable: 1 - i / 100 } }));
    expect([...new Set(left.map((hit) => react(out, hit, false, 0.01, false).visible))].sort()).toEqual([false, true]);
    expect(left.every((hit) => react(out, hit, false, 0.01, true).visible)).toBe(true);
  });

  it('keeps the Islander on screen through hops, a hit and a turn of the device, at every size', () => {
    for (const size of SIZES) {
      const { run } = round(crossingLevel('w1-6')!);
      const stage = new CrossingStage(run.state, 'w1', look, { kind: 'finish', row: 40 }, 'island');
      let hits = 0;
      for (let f = 0; f < 60 * 25 && run.state.phase === 'play'; f++) {
        if (f % 12 === 0) run.hop(f % 96 === 48 ? 'down' : f % 60 === 0 ? 'left' : 'up');
        const before = run.state.lives.hit;
        run.step(FRAME);
        if (run.state.lives.hit > before) hits++;
        // Turn the device halfway through.
        const s = f > 600 ? { width: size.height, height: size.width } : size;
        update(stage, run, s);
        if (run.state.hop === null) expect(onScreen(stage, run, s), `${size.width}x${size.height} frame ${f}`).not.toBeNull();
      }
      expect(hits).toBeGreaterThan(0);
      stage.dispose();
    }
  });

  it('stays within 120 draw calls and 120,000 triangles while playing', () => {
    for (const level of [crossingLevel('w1-8')!, 'endless' as const]) {
      const { run } = round(level);
      const stage = new CrossingStage(run.state, 'w1', look, { kind: 'best', row: 12 }, 'island');
      for (let f = 0; f < 60 * 8; f++) {
        if (f % 20 === 0) run.hop('up');
        run.step(FRAME);
        update(stage, run, { width: 768, height: 1024 });
        const st = stage.world.measureFrameStats();
        expect(st.drawCalls).toBeLessThanOrEqual(120);
        expect(st.triangles).toBeLessThanOrEqual(120000);
      }
      stage.dispose();
    }
  });

  it('frees every GPU object it made, ten rounds in a row', () => {
    for (let n = 0; n < 10; n++) {
      const { run } = round(n % 2 ? 'endless' : crossingLevel('w1-1')!, n);
      const stage = new CrossingStage(run.state, 'w1', look, { kind: n % 2 ? 'best' : 'finish', row: 25 }, 'island');
      for (let f = 0; f < 120; f++) {
        if (f % 15 === 0) run.hop('up');
        run.step(FRAME);
        update(stage, run);
      }
      const geos = new Set<BufferGeometry>(),
        mats = new Set<Material>(),
        freedGeos = new Set<BufferGeometry>(),
        freedMats = new Set<Material>();
      stage.world.scene.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        geos.add(mesh.geometry);
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mats.add(m);
      });
      for (const g of geos) g.addEventListener('dispose', () => freedGeos.add(g));
      for (const m of mats) m.addEventListener('dispose', () => freedMats.add(m));
      stage.dispose();
      expect(freedGeos.size, `round ${n} geometries`).toBe(geos.size);
      expect(freedMats.size, `round ${n} materials`).toBe(mats.size);
    }
  });

  it('lays the mark in the seam between rows, where no log covers it', () => {
    const { run } = round('endless');
    for (const [kind, row, seam] of [['best', 12, 12.5], ['finish', 30, 29.5]] as const) {
      const stage = new CrossingStage(run.state, 'w1', look, { kind, row }, 'island');
      const ribbon = stage.world.scene.children.find((o) => o.position.z === -seam);
      expect(ribbon, kind).toBeDefined();
      expect(ribbon!.position.y).toBe(MARK_Y);
      stage.dispose();
    }
    expect(markSeam('best', 7)).toBe(7.5);
    // A log's body reaches 0.36 from its row's centre; the seam sits 0.5 from both rows.
    expect(0.5 - MARK_HALF).toBeGreaterThanOrEqual(0.36);
  });

  it('draws nothing new and moves nothing while paused', () => {
    const { run } = round();
    const stage = new CrossingStage(run.state, 'w1', look, null, 'island');
    run.hop('up');
    run.step(FRAME);
    update(stage, run);
    const cam = stage.world.cameraState;
    for (let i = 0; i < 30; i++) {
      run.step(0);
      update(stage, run, PHONE, 0);
    }
    expect(stage.world.cameraState).toEqual(cam);
    expect(run.state.hop!.t).toBeLessThan(HOP_TICKS);
    stage.dispose();
  });
});

describe('around the round', () => {
  it('marks the chosen name’s own best Endless row, and nothing for a name with no score', () => {
    const scores = [
      { game: 'crab-crossing' as const, name: 'Kai', score: 205 },
      { game: 'lagoon-run' as const, name: 'Mia', score: 900 },
    ];
    expect(endlessMarkRow(scores, 'Kai')).toBe(20);
    expect(endlessMarkRow(scores, '  Kai ')).toBe(20);
    expect(endlessMarkRow(scores, 'Mia')).toBeNull();
    expect(endlessMarkRow(scores, 'Noa')).toBeNull();
    expect(endlessMarkRow([{ game: 'crab-crossing', name: 'Kai', score: 9 }], 'Kai')).toBeNull();
  });

  it('finds the mark under the same name the board saves it under', () => {
    let save = emptyArcade();
    save = arcadeTransition(save, 'family', { type: 'finish', game: 'crab-crossing', level: 'endless', stars: 0, score: 230, round: 'arcade-test-1', name: '  Kai   Lee ' });
    expect(save.scores[0].name).toBe(boardName('  Kai   Lee '));
    expect(endlessMarkRow(save.scores, '  Kai   Lee ')).toBe(23);
  });

  it('adds no field to the arcade save: a round from this build saves what the previous build reads', () => {
    let save = emptyArcade();
    const { run, ends } = round('endless');
    run.finish();
    run.step(FRAME);
    const result = ends[0];
    save = arcadeTransition(save, 'family', { type: 'finish', game: 'crab-crossing', level: 'endless', stars: 0, score: result.score, round: 'arcade-test-2', name: 'Kai' });
    save = arcadeTransition(save, 'family', { type: 'finish', game: 'crab-crossing', level: 'w1-1', stars: 2, score: 300, round: 'arcade-test-3', name: 'Kai' });
    expect(validArcade(save)).toBe(true);
    expect(Object.keys(save).sort()).toEqual(['breakMinutes', 'music', 'people', 'recent', 'scores', 'unlockAll', 'version']);
    expect(JSON.stringify(save)).not.toContain('helped');
  });

  it('lets a result say it was helped, and nothing else new', () => {
    const base = { cleared: true, outcome: 'cleared', stars: 2, score: 300, detail: '30 rows' };
    expect(validTerminalResult(base)).toBe(true);
    expect(validTerminalResult({ ...base, helped: true })).toBe(true);
    expect(validTerminalResult({ ...base, helped: false })).toBe(true);
    expect(validTerminalResult({ ...base, helped: 'yes' })).toBe(false);
    expect(validTerminalResult({ ...base, rows: 30 })).toBe(false);
  });

  it('plays all six worlds, Number Lagoon and Endless in 3D; nothing keeps the old game', () => {
    expect([...CROSSING_3D].sort()).toEqual(['endless', 'learn', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(playsCrossing3D('endless')).toBe(true);
    let drawn = 0,
      counted = 0;
    for (const id of allLevelIds) {
      const old = crabLevel(id as LevelId);
      const next = crossing3DLevel(old);
      expect(playsCrossing3D(old), id).toBe(true);
      if (old.world === 'learn') {
        counted++;
        expect(next?.id).toBe(id);
        expect(next?.counting).toBe(true);
        expect(next?.name).toBe(old.name);
        expect(next?.numbers).toEqual(old.numbers);
        // Number Lagoon's card is true: pattern and wrong-stone goals, no burrow, bumps or hop limit.
        expect(next!.goals.join(' '), id).toMatch(/wrong stone/i);
        expect(next!.goals.join(' '), id).not.toMatch(/burrow|hops?\b|bump/i);
        continue;
      }
      drawn++;
      expect(next?.id).toBe(id);
      expect(next?.seeds.length).toBeGreaterThan(0);
      // The card is the new game's: distance, bumps, shells; no burrow, no hop limit.
      expect(next!.goals.join(' '), id).toMatch(/row \d+/);
      expect(next!.goals.join(' '), id).not.toMatch(/burrow|hops?\b/i);
    }
    expect(drawn).toBe(48);
    expect(counted).toBe(8);
    expect(crabLevels.every((l) => crossing3DLevel(l) !== null)).toBe(true);
  });

  it('maps each engine cue to its sound', () => {
    expect(crossingCues({ cue: 'hop', streak: 0 })).toEqual([{ key: 'crab-hop' }]);
    expect(crossingCues({ cue: 'car', streak: 0 })).toEqual([{ key: 'crossing-car-bump' }]);
    expect(crossingCues({ cue: 'tram', streak: 0 })).toEqual([{ key: 'crossing-tram-bump' }]);
    expect(crossingCues({ cue: 'splash', streak: 0 })).toEqual([{ key: 'crossing-splash' }]);
    expect(crossingCues({ cue: 'shell', streak: 12 })).toEqual([{ key: 'shell', combo: 7 }]);
    expect(crossingCues({ cue: 'land', streak: 0 })).toEqual([{ key: 'crossing-land', haptic: false }]);
  });
});

describe('the frame meter', () => {
  it('shows only in Little Island Dev', () => {
    expect(showFrameMeter({ extra: { lagoonMeasurement: true } })).toBe(true);
    expect(showFrameMeter({ extra: {} })).toBe(false);
    expect(showFrameMeter(null)).toBe(false);
  });

  it('adds up time and slow frames, and never counts paused or background time', () => {
    const tally = emptyTally();
    const clock = new FrameClock();
    let now = 0;
    const frame = (gap: number, playing = true) => {
      now += gap;
      clock.frame(now, playing, tally);
    };
    frame(16);
    for (let i = 0; i < 99; i++) frame(16.7);
    frame(50);
    // Paused for ten seconds: no frames count, and the first frame back starts a new chain.
    frame(16.7, false);
    frame(10000, false);
    frame(16.7);
    frame(16.7);
    expect(tally.frames).toBe(101);
    expect(tally.slow).toBe(1);
    expect(tally.ms).toBeCloseTo(99 * 16.7 + 50 + 16.7, 5);
    expect(describeTally(tally).text).toContain(`slower than ${SLOW_MS} ms`);
    expect(describeTally(tally).share).toBeCloseTo((1 / 101) * 100, 5);
  });

  it('skips a gap so long it is the app coming back', () => {
    const t = emptyTally();
    tallyFrame(t, 5000);
    tallyFrame(t, Number.NaN);
    expect(t.frames).toBe(0);
  });
});
