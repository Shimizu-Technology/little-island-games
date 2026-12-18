/**
 * p1.10: Number Lagoon in the 3D crossing (issue #175).
 * Covers levels, alternating walkways/stones, soft bumps, wrong-stone bounce, solved-stone forward
 * hops, stars/score/helped, VoiceOver data, invariants + fuzzing (never-stuck & validation), and
 * the 3D scene (three-digit stones, non-colour Helper/solved cues, budgets, disposal, zero drift).
 */
import { describe, expect, it, vi } from 'vitest';
import type { BufferGeometry, InstancedMesh, Material, Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { countingWorld } from '../src/arcade/games/crab-crossing/crossing/course';
import {
  createCrossing,
  crossingIn,
  crossingReduce,
  crossingResult,
  crossingScore,
  crossingStep,
  crossingView,
  crossingWorld,
  validCrossing,
  type CrossingState,
} from '../src/arcade/games/crab-crossing/crossing/engine';
import { rng } from '../src/arcade/games/crab-crossing/crossing/generator';
import {
  countingLevels,
  crossingLevel,
  crossingSeed,
  makeCountingLevel,
  STONE_COLS,
  type CrossingLevel,
} from '../src/arcade/games/crab-crossing/crossing/levels';
import { HOP_TICKS } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { stoneAt } from '../src/arcade/games/crab-crossing/crossing/world';
import type { Direction } from '../src/arcade/games/grid/rules';
import { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import { describeCountingStep, stoneDigitLayout } from '../src/arcade/games/crab-crossing/play/learning';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { crossingCues } from '../src/arcade/games/crab-crossing/play/sounds';
import { validTerminalResult } from '../src/arcade/terminal';
import { singleChanges } from './helpers/crossing-corrupt';
import { answer } from './helpers/lagoon';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const TICK = { type: 'tick' as const };
const FRAME = 1 / 60;

function stepTicks(s: CrossingState, ticks: number): CrossingState {
  return crossingStep(s, TICK, ticks / 240);
}

function hopAndLand(s: CrossingState, dir: Direction): CrossingState {
  let next = crossingReduce(s, { type: 'hop', direction: dir });
  for (let i = 0; i < 6 && next.hop; i++) next = stepTicks(next, HOP_TICKS);
  return next;
}

/** Walk sideways on a walkway to column `targetCol`, landing after each hop. */
function walkToCol(s: CrossingState, targetCol: number): CrossingState {
  let cur = s;
  let guard = 0;
  while (cur.phase === 'play' && Math.round(cur.x) !== targetCol && guard++ < 20) {
    cur = hopAndLand(cur, targetCol > cur.x ? 'right' : 'left');
  }
  return cur;
}

/** From any reachable counting state, drive a greedy forward path to finish the level. */
function solveFrom(start: CrossingState): { state: CrossingState; steps: number } {
  let s = start;
  let steps = 0;
  while (s.phase === 'play' && steps++ < 400) {
    if (s.hop) {
      s = stepTicks(s, HOP_TICKS);
      continue;
    }
    const world = crossingWorld(s);
    const here = world.row(s.row);
    if (here.kind === 'stones') {
      s = hopAndLand(s, 'up');
      continue;
    }
    const nextRow = world.row(s.row + 1);
    const right = nextRow.stones?.find((st) => st.correct);
    if (!right) {
      s = hopAndLand(s, 'up');
      continue;
    }
    if (Math.round(s.x) !== right.col) {
      s = hopAndLand(s, right.col > s.x ? 'right' : 'left');
    } else {
      s = hopAndLand(s, 'up');
    }
  }
  return { state: s, steps };
}

describe('Number Lagoon levels and layout', () => {
  it('keeps all eight counting levels exactly as earlier builds served them', () => {
    // Names and patterns as 2.x and 3.x shipped them: saves, cards and the number-line skill read these.
    const legacy = [
      ['Count on', [1, 2, 3, 4, 5, 6, 7, 8, 9]],
      ['Count back', [9, 8, 7, 6, 5, 4, 3, 2, 1]],
      ['Count on by 2', [2, 4, 6, 8, 10, 12, 14, 16, 18]],
      ['Count on by 2', [2, 4, 6, 8, 10, 12, 14, 16, 18]],
      ['Count back by 2', [18, 16, 14, 12, 10, 8, 6, 4, 2]],
      ['Count on by 5', [5, 10, 15, 20, 25, 30, 35, 40, 45]],
      ['Count on by 5', [5, 10, 15, 20, 25, 30, 35, 40, 45]],
      ['Count back by 5', [45, 40, 35, 30, 25, 20, 15, 10, 5]],
    ].map(([name, numbers], i) => ({ id: `learn-${i + 1}`, index: i + 1, name: name as string, numbers: numbers as number[] }));
    expect(countingLevels).toHaveLength(8);
    expect(countingLevels.map((l) => l.id)).toEqual(legacy.map((l) => l.id));
    for (let i = 0; i < legacy.length; i++) {
      const l = countingLevels[i],
        old = legacy[i];
      expect(l.name).toBe(old.name);
      expect(l.index).toBe(old.index);
      expect(l.world).toBe('learn');
      expect(l.counting).toBe(true);
      expect(l.numbers).toEqual(old.numbers);
      expect(l.distance).toBe(old.numbers.length * 2 - 1);
      expect(l.shellGoal).toBe(0);
      expect(l.shellsPlaced).toBe(0);
      expect(l.goals[0]).toContain(old.numbers.join(' → '));
      expect(l.goals[1]).toMatch(/at most 1 wrong stone/i);
      expect(l.goals[2]).toMatch(/no wrong stones/i);
      expect(l.goals.join(' ')).not.toMatch(/burrow|bump|hops?\b/i);
      expect(crossingLevel(l.id)).toBe(l);
    }
  });

  it('alternates open sand walkways and rows of three distinct stones across every level and seed', () => {
    for (const level of countingLevels) {
      for (const seed of [0, 1, 7, 42, 99991]) {
        const w = crossingWorld(createCrossing(level, crossingSeed(level, seed)));
        expect(w.finish).toBe(level.distance);
        for (let r = 0; r <= level.distance + 1; r++) {
          const row = w.row(r);
          if (r % 2 === 0) {
            expect(row.kind, `${level.id} row ${r}`).toBe('rest');
            expect(row.blockers).toEqual([]);
            expect(row.shells).toEqual([]);
            expect(row.lane).toBeNull();
          } else {
            const idx = (r - 1) / 2;
            expect(row.kind, `${level.id} row ${r}`).toBe('stones');
            expect(row.lane).toBeNull();
            expect(row.shells).toEqual([]);
            expect(row.stones).toHaveLength(3);
            expect(row.stones!.map((st) => st.col)).toEqual([...STONE_COLS]);
            const values = row.stones!.map((st) => st.value);
            expect(new Set(values).size, `${level.id} row ${r} distinct`).toBe(3);
            for (const v of values) {
              expect(Number.isInteger(v) && v >= 1 && v <= 999).toBe(true);
            }
            const correct = row.stones!.filter((st) => st.correct);
            expect(correct).toHaveLength(1);
            expect(correct[0].value).toBe(level.numbers![idx]);
          }
        }
      }
    }
  });
});

describe('Number Lagoon rules: soft bumps, wrong-stone bounce, solved-stone forward hop, calm world', () => {
  const level3 = crossingLevel('learn-3')!; // Count on by 2

  it('keeps the world calm forever with no traffic, drift, timer, hearts lost or shells', () => {
    let s = createCrossing(level3, 17, false);
    const startLives = s.lives;
    // Wait two full minutes doing nothing.
    for (let i = 0; i < 120; i++) s = crossingStep(s, TICK, 1);
    expect(s.phase).toBe('play');
    expect(s.travel).toBe(0);
    expect(s.row).toBe(0);
    expect(s.lives).toEqual(startLives);
    expect(s.shells).toBe(0);
    expect(s.wrong).toBe(0);
    expect(s.helped).toBe(false);
    expect(validCrossing(s)).toBe(true);
  });

  it('treats water beside the stones and sideways/back hops off a stone as a soft bump with no cost', () => {
    let s = createCrossing(level3, 21, false);
    const w = crossingWorld(s);
    // Walk sideways freely across the whole walkway (0..8) and bump at both edges.
    s = walkToCol(s, 0);
    expect(s.x).toBe(0);
    const edgeLeft = crossingReduce(s, { type: 'hop', direction: 'left' });
    expect(edgeLeft.cue).toBe('blocked');
    expect(edgeLeft.hop).toBeNull();
    // Forward hop into water beside stones (col 0, 1, 3, 5, 7, 8) is always a soft bump, never a splash or wrong stone.
    for (const waterCol of [0, 1, 3, 5, 7, 8]) {
      s = walkToCol(s, waterCol);
      const bumped = crossingReduce(s, { type: 'hop', direction: 'up' });
      expect(bumped.cue, `water col ${waterCol}`).toBe('blocked');
      expect(bumped.hop).toBeNull();
      expect(bumped.wrong).toBe(0);
      expect(bumped.helped).toBe(false);
      expect(bumped.lives.hit).toBe(0);
      expect(validCrossing(bumped)).toBe(true);
      s = bumped;
    }
    // Hop onto the first correct stone.
    const firstRight = w.row(1).stones!.find((st) => st.correct)!;
    s = walkToCol(s, firstRight.col);
    s = hopAndLand(s, 'up');
    expect(s.row).toBe(1);
    expect(s.x).toBe(firstRight.col);
    expect(s.cue).toBe('correct');
    expect(s.wrong).toBe(0);
    expect(s.helped).toBe(false);

    // Sideways and back hops off a solved stone are soft bumps with zero cost.
    for (const dir of ['left', 'right', 'down'] as const) {
      const bumped = crossingReduce(s, { type: 'hop', direction: dir });
      expect(bumped.cue, `off-stone ${dir}`).toBe('blocked');
      expect(bumped.hop).toBeNull();
      expect(bumped.row).toBe(1);
      expect(bumped.x).toBe(firstRight.col);
      expect(bumped.wrong).toBe(0);
      expect(bumped.helped).toBe(false);
      expect(bumped.lives.hit).toBe(0);
      expect(validCrossing(bumped)).toBe(true);
      s = bumped;
    }

    // Forward hop off a solved stone reaches the next walkway at the same column.
    s = hopAndLand(s, 'up');
    expect(s.row).toBe(2);
    expect(s.x).toBe(firstRight.col);
    expect(s.cue).toBe('land');
    // Hopping back from walkway 2 toward already-solved stone row 1 is also a soft bump.
    const backFromWalkway = crossingReduce(s, { type: 'hop', direction: 'down' });
    expect(backFromWalkway.cue).toBe('blocked');
    expect(backFromWalkway.hop).toBeNull();
    expect(validCrossing(backFromWalkway)).toBe(true);
  });

  it('bounces gently back from a wrong stone to the exact walkway square with the same stones and no heart lost', () => {
    let s = createCrossing(level3, 33, false);
    const w = crossingWorld(s);
    const stonesBefore = w.row(1).stones!.map((st) => ({ ...st }));
    const wrongStone = stonesBefore.find((st) => !st.correct)!;
    s = walkToCol(s, wrongStone.col);
    const heartsBefore = s.lives.hearts;

    // Start forward hop onto wrong stone (plus an accidental queued forward tap that bounce should clear).
    s = crossingReduce(s, { type: 'hop', direction: 'up' });
    s = crossingReduce(s, { type: 'hop', direction: 'up' });
    expect(s.queue).toEqual(['up']);
    // Land on the wrong stone -> immediately starts bounce back!
    s = stepTicks(s, HOP_TICKS);
    expect(s.cue).toBe('wrong');
    expect(s.wrong).toBe(1);
    expect(s.helped).toBe(true);
    expect(s.lives.hit).toBe(0);
    expect(s.lives.hearts).toBe(heartsBefore);
    expect(s.furthest).toBe(0);
    expect(s.queue).toEqual([]);
    expect(s.hop?.bounce).toBe(true);
    expect(s.hop?.fromRow).toBe(1);
    expect(s.hop?.toRow).toBe(0);
    expect(s.hop?.toX).toBe(wrongStone.col);
    expect(s.facing).toBe('up');
    expect(validCrossing(s)).toBe(true);

    // Mid-bounce state validates and view exposes bounceStone.
    const mid = stepTicks(s, 18);
    expect(validCrossing(mid)).toBe(true);
    expect(crossingView(mid).lagoon?.bouncing).toBe(true);
    expect(crossingView(mid).lagoon?.bounceStone).toEqual({ row: 1, col: wrongStone.col });

    // Finish bounce -> back on the exact walkway square they came from, same three stones in the same places.
    const landed = stepTicks(mid, HOP_TICKS - 18);
    expect(landed.hop).toBeNull();
    expect(landed.row).toBe(0);
    expect(landed.x).toBe(wrongStone.col);
    expect(landed.furthest).toBe(0);
    expect(landed.lives.hit).toBe(0);
    expect(landed.cue).toBe('land');
    expect(crossingWorld(landed).row(1).stones).toEqual(stonesBefore);
    expect(validCrossing(landed)).toBe(true);
  });

  it('awards 3 / 2 / 1 stars, score 100, and exact helped flag from the engine', () => {
    // 0 wrong, Helper off -> 3 stars, score 100, helped false
    const clean = solveFrom(createCrossing(level3, 5, false)).state;
    expect(clean.phase).toBe('cleared');
    expect(crossingScore(clean)).toBe(100);
    const rClean = crossingResult(clean)!;
    expect(rClean).toMatchObject({ cleared: true, outcome: 'cleared', stars: 3, score: 100, helped: false });
    expect(validTerminalResult(rClean)).toBe(true);

    // 0 wrong, Helper on (then toggled off before finish) -> 3 stars, score 100, helped true
    let helperRun = createCrossing(level3, 5, true);
    helperRun = crossingReduce(helperRun, { type: 'helper', value: false });
    const helperDone = solveFrom(helperRun).state;
    expect(crossingResult(helperDone)).toMatchObject({ cleared: true, stars: 3, score: 100, helped: true });

    // 1 wrong stone, Helper off (Journey 4!) -> 2 stars, score 100, helped true
    let oneWrong = createCrossing(level3, 5, false);
    const wrong1 = crossingWorld(oneWrong).row(1).stones!.find((st) => !st.correct)!;
    oneWrong = walkToCol(oneWrong, wrong1.col);
    oneWrong = hopAndLand(oneWrong, 'up'); // bounces and lands back on row 0
    expect(oneWrong.wrong).toBe(1);
    const oneDone = solveFrom(oneWrong).state;
    expect(crossingResult(oneDone)).toMatchObject({ cleared: true, stars: 2, score: 100, helped: true });

    // 2 wrong stones -> 1 star, score 100, helped true, zero hearts lost
    let twoWrong = oneWrong;
    twoWrong = hopAndLand(twoWrong, 'up');
    expect(twoWrong.wrong).toBe(2);
    expect(twoWrong.lives.hit).toBe(0);
    const twoDone = solveFrom(twoWrong).state;
    expect(crossingResult(twoDone)).toMatchObject({ cleared: true, stars: 1, score: 100, helped: true });
    expect(twoDone.lives.hit).toBe(0);

    // Finish input is ignored on counting levels (only Endless can stop early).
    const start = createCrossing(level3, 5, false);
    expect(crossingReduce(start, { type: 'finish' }).phase).toBe('play');
  });

  it('exposes VoiceOver data (pattern so far, three stones with positions, number straight ahead)', () => {
    let s = createCrossing(level3, 12, false);
    const w = crossingWorld(s);
    const row1 = w.row(1).stones!;

    // At start (col 4, middle): patternSoFar empty, 3 stones with left/middle/right, ahead = middle stone value.
    let v = crossingView(s);
    expect(v.counting).toBe(true);
    expect(v.lagoon?.patternSoFar).toEqual([]);
    expect(v.lagoon?.nextStones.map((st) => [st.position, st.col, st.value])).toEqual([
      ['left', 2, row1[0].value],
      ['middle', 4, row1[1].value],
      ['right', 6, row1[2].value],
    ]);
    expect(v.lagoon?.ahead).toBe(row1[1].value);
    const spoken0 = describeCountingStep(v.lagoon!);
    expect(spoken0).toContain('Start at 2');
    expect(spoken0).toContain(`left ${row1[0].value}`);
    expect(spoken0).toContain(`middle ${row1[1].value}`);
    expect(spoken0).toContain(`right ${row1[2].value}`);
    expect(spoken0).toContain(`Straight ahead: ${row1[1].value}`);

    // Step sideways to col 3 (water ahead): ahead is null!
    s = hopAndLand(s, 'left');
    v = crossingView(s);
    expect(v.lagoon?.ahead).toBeNull();

    // Solve stone 1 (2) and step onto walkway 2 -> patternSoFar is [2], nextStones are row 3!
    const right1 = row1.find((st) => st.correct)!;
    s = walkToCol(s, right1.col);
    s = hopAndLand(s, 'up'); // row 1 (solved stone)
    expect(crossingView(s).lagoon?.patternSoFar).toEqual([2]);
    expect(crossingView(s).lagoon?.ahead).toBeNull(); // walkway ahead
    s = hopAndLand(s, 'up'); // walkway row 2
    v = crossingView(s);
    expect(v.lagoon?.patternSoFar).toEqual([2]);
    expect(v.lagoon?.nextRow).toBe(3);
    expect(v.lagoon?.nextStones.map((st) => st.value)).toEqual(w.row(3).stones!.map((st) => st.value));
    expect(v.lagoon?.ahead).toBe(stoneAt(w.row(3), Math.round(s.x))?.value ?? null);
    expect(describeCountingStep(v.lagoon!)).toContain('Pattern so far: 2.');
  });
});

describe('Number Lagoon invariants and fuzzing', () => {
  it('fuzzes all 8 levels: every reachable state validates, never loses hearts, and always has a forward path to finish', () => {
    let statesChecked = 0,
      wrongBounces = 0,
      cleared = 0,
      reachabilityChecks = 0;

    for (const level of countingLevels) {
      for (const seed of [1, 19, 404, 7777]) {
        const r = rng(seed * 97 + level.index * 13);
        let s = createCrossing(level, seed, r.next() < 0.3);
        const samplesForPath: CrossingState[] = [s];

        for (let i = 0; i < 480 && s.phase === 'play'; i++) {
          const roll = r.next();
          if (roll < 0.65) {
            // Half the taps head for the right stone, so some rounds are finished; the rest go anywhere.
            const right = crossingWorld(s).row(s.row + 1).stones?.find((st) => st.correct);
            const dir = r.next() < 0.5 && right && !s.hop && right.col !== s.x
              ? right.col > s.x ? 'right' : 'left'
              : r.pick(['up', 'up', 'left', 'right', 'down'] as const);
            s = crossingReduce(s, { type: 'hop', direction: dir });
          } else if (roll < 0.72) {
            s = crossingReduce(s, { type: 'helper', value: !s.helper });
          } else if (roll < 0.75) {
            s = crossingReduce(s, { type: 'finish' });
          }
          s = crossingStep(s, TICK, r.next() * 0.08 + 0.004);
          expect(validCrossing(s), `${level.id}:${seed} step ${i}`).toBe(true);
          expect(validCrossing(JSON.parse(JSON.stringify(s)))).toBe(true);
          expect(s.lives.hit).toBe(0);
          expect(s.shells).toBe(0);
          expect(s.travel).toBe(0);
          if (s.wrong > 0) expect(s.helped).toBe(true);
          if (s.hop?.bounce) wrongBounces++;
          if (i % 40 === 0) samplesForPath.push(s);
          statesChecked++;
        }

        // From every sampled reachable state (including mid-hop, mid-bounce, after wrong stones),
        // a forward path must exist to clear the level.
        for (const snap of samplesForPath) {
          const solved = solveFrom(snap);
          expect(solved.state.phase, `stuck in ${level.id}:${seed} from row ${snap.row} col ${snap.x}`).toBe('cleared');
          expect(validCrossing(solved.state)).toBe(true);
          expect(solved.state.lives.hit).toBe(0);
          reachabilityChecks++;
        }
        if (s.phase === 'cleared') {
          cleared++;
          expect(crossingResult(s)).toMatchObject({ cleared: true, score: 100, stars: s.wrong === 0 ? 3 : s.wrong === 1 ? 2 : 1, helped: s.helped });
        }
      }
    }

    expect(statesChecked).toBeGreaterThan(5000);
    expect(wrongBounces).toBeGreaterThan(100);
    expect(reachabilityChecks).toBeGreaterThan(100);
    expect(cleared).toBeGreaterThanOrEqual(8);
  });

  it('refuses corrupted counting states via single-field mutation fuzzing', () => {
    const level = crossingLevel('learn-5')!;
    let s = createCrossing(level, 42, false);
    const w = crossingWorld(s);
    const wrong = w.row(1).stones!.find((st) => !st.correct)!;
    const right = w.row(1).stones!.find((st) => st.correct)!;

    // Gather diverse real counting states: start, mid-hop, bouncing, standing on solved stone, cleared.
    const samples: CrossingState[] = [s];
    s = walkToCol(s, wrong.col);
    s = crossingReduce(s, { type: 'hop', direction: 'up' });
    samples.push(stepTicks(s, 10)); // hopping toward wrong stone
    s = stepTicks(s, HOP_TICKS);
    samples.push(stepTicks(s, 10)); // mid-bounce off wrong stone!
    s = stepTicks(s, HOP_TICKS); // landed back on walkway
    samples.push(s);
    s = walkToCol(s, right.col);
    s = hopAndLand(s, 'up'); // standing on solved stone row 1
    samples.push(s);
    const done = solveFrom(s).state;
    samples.push(done);

    for (const sample of samples) {
      expect(validCrossing(sample)).toBe(true);
      // Explicit forbidden mutations must always fail validation.
      expect(validCrossing({ ...sample, travel: 5 })).toBe(false);
      expect(validCrossing({ ...sample, shells: 1 })).toBe(false);
      expect(validCrossing({ ...sample, lives: { ...sample.lives, hit: 1, hearts: sample.lives.maxHearts - 1 } })).toBe(false);
      expect(validCrossing({ ...sample, wrong: 2, helped: false })).toBe(false);
      expect(validCrossing({ ...sample, phase: 'over', cue: 'over' })).toBe(false);
      expect(validCrossing({ ...sample, phase: 'stopped', cue: 'finish' })).toBe(false);
    }

    // Run singleChanges across all samples and verify no illegal corruption slips through.
    const legalPaths = new Set(['carry', 'event', 'queue', 'facing', 'helped', 'tick', 'cue', 'x', 'seed', 'level', 'wrong', 'hop.t']);
    let refused = 0,
      total = 0;
    const unexplained: string[] = [];
    for (const sample of samples) {
      for (const c of singleChanges(sample)) {
        if (JSON.stringify(c.state) === JSON.stringify(sample)) continue;
        total++;
        if (!validCrossing(c.state)) {
          refused++;
          continue;
        }
        if (!legalPaths.has(c.path)) unexplained.push(`${c.path}=${JSON.stringify(c.value)} (cue=${sample.cue}, phase=${sample.phase})`);
      }
    }
    expect(unexplained).toEqual([]);
    expect(refused / total).toBeGreaterThan(0.85);
  });
});

describe('Number Lagoon 3D scene (LearningRows, three-digit stones, cues, disposal, zero drift)', () => {
  const VIEWPORTS = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ];

  function countInstances(stage: CrossingStage): number {
    let total = 0;
    const group = stage.world.scene.getObjectByName('number-lagoon-stones');
    group?.traverse((o) => {
      const m = o as InstancedMesh;
      if (m.isInstancedMesh && m.visible) total += m.count;
    });
    return total;
  }

  it('draws stones within budget, adds non-colour Helper & solved geometry, supports 3-digit numbers, and disposes cleanly', () => {
    const level = crossingLevel('learn-8')!; // Count back by 5 (45..5)
    for (let roundIdx = 0; roundIdx < 10; roundIdx++) {
      const run = new CrossingRun(level, 100 + roundIdx, roundIdx % 2 === 0);
      run.configure({ active: true, helper: roundIdx % 2 === 0, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
      const stage = new CrossingStage(run.state, 'learn', defaultLook, null, 'island');
      for (const vp of VIEWPORTS) {
        stage.update(run, FRAME, vp.width, vp.height, false);
        const stats = stage.world.measureFrameStats();
        expect(stats.drawCalls).toBeLessThanOrEqual(120);
        expect(stats.triangles).toBeLessThanOrEqual(120000);
        expect(countInstances(stage)).toBeGreaterThan(20);
      }

      // Verify full GPU disposal of every geometry and material in the scene (including LearningRows).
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
      expect(freedGeos.size, `round ${roundIdx} geos`).toBe(geos.size);
      expect(freedMats.size, `round ${roundIdx} mats`).toBe(mats.size);
    }
  });

  it('adds distinct non-colour meshes for Helper (beacon + halo) and solved stones (checkmark badge)', () => {
    const level = crossingLevel('learn-3')!;
    const runOff = new CrossingRun(level, 7, false);
    const runOn = new CrossingRun(level, 7, true);
    const stageOff = new CrossingStage(runOff.state, 'learn', defaultLook, null, 'island');
    const stageOn = new CrossingStage(runOn.state, 'learn', defaultLook, null, 'island');
    stageOff.update(runOff, FRAME, 390, 844, false);
    stageOn.update(runOn, FRAME, 390, 844, false);
    // Helper adds beacon (lit + ink) + halo ring = +3 extra instances beyond colour!
    expect(countInstances(stageOn)).toBeGreaterThan(countInstances(stageOff));

    // Solve stone 1 -> adds the raised checkmark medallion badge instance!
    const w = crossingWorld(runOff.state);
    const right1 = w.row(1).stones!.find((st) => st.correct)!;
    runOff.state = hopAndLand(walkToCol(runOff.state, right1.col), 'up');
    const beforeSolved = countInstances(stageOff);
    stageOff.update(runOff, FRAME, 390, 844, false);
    expect(countInstances(stageOff)).toBeGreaterThan(beforeSolved);

    stageOff.dispose();
    stageOn.dispose();
  });

  it('renders three-digit stones (100..999) cleanly within stone width and zero camera drift on idle', () => {
    for (const v of [1, 45, 100, 125, 480, 999]) {
      const layout = stoneDigitLayout(v);
      expect(layout.digits).toBe(String(v));
      expect(layout.totalWidth).toBeLessThan(0.8); // comfortably inside 0.86 stone deck
    }
    const bigLevel: CrossingLevel = makeCountingLevel('learn-8', 8, 'Count by 100', [100, 200, 300, 400, 500, 600, 700, 800, 900]);
    const bigWorld = countingWorld(bigLevel.numbers!, 42, 'big-3digit');
    const eng = crossingIn(bigWorld, bigLevel);
    const s = eng.create(42, true);
    expect(eng.validate(s)).toBe(true);
    const stage = new CrossingStage(s, 'learn', defaultLook, null, 'island');
    const round = { state: s, held: false, idle: 0 };
    stage.update(round, FRAME, 390, 844, false);
    const camStart = stage.world.cameraState;
    // Idle 60 seconds: camera never drifts on Number Lagoon!
    for (let i = 0; i < 60; i++) {
      round.idle += 1;
      stage.update(round, 1, 390, 844, false);
    }
    expect(stage.world.cameraState.camRow).toBeCloseTo(camStart.camRow, 6);
    stage.dispose();
  });

  it('adds zero stone meshes on ordinary crossing levels and names the stones\' sounds with the crossing\'s own', () => {
    const run = new CrossingRun(crossingLevel('w1-1')!, crossingSeed(crossingLevel('w1-1')!, 0), false);
    const stage = new CrossingStage(run.state, 'w1', defaultLook, null, 'island');
    stage.update(run, FRAME, 390, 844, false);
    expect(stage.world.scene.getObjectByName('number-lagoon-stones')).toBeUndefined();
    stage.dispose();

    expect(crossingCues({ cue: 'correct', streak: 2 })).toEqual([{ key: 'shell', combo: 2 }]);
    expect(crossingCues({ cue: 'correct', streak: 12 })).toEqual([{ key: 'shell', combo: 7 }]);
    expect(crossingCues({ cue: 'wrong', streak: 0 })).toEqual([{ key: 'shell-0' }]);
  });

  it('climbs in pitch with each right stone, keeps the climb after a wrong one, and never times the child', () => {
    const level = crossingLevel('learn-3')!;
    const run = new CrossingRun(level, crossingSeed(level, 5), false);
    const played: { cue: string; streak: number }[] = [];
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: (sound) => played.push(sound), onEnd: () => {} });
    const go = (dir: Direction, rest = 0.5) => {
      run.hop(dir);
      for (let t = 0; t < 1 + rest; t += FRAME) run.step(FRAME);
    };
    const to = (col: number) => {
      for (let i = 0; i < 9 && Math.round(run.state.x) !== col; i++) go(col > run.state.x ? 'right' : 'left');
    };
    const stonesAt = () => crossingWorld(run.state).row(run.state.furthest + 1).stones!;
    const right = () => {
      to(stonesAt().find((z) => z.correct)!.col);
      go('up');
      go('up', 5); // a long think on the walkway costs nothing
    };
    right();
    right();
    to(stonesAt().find((z) => !z.correct)!.col);
    go('up');
    right();
    right();
    const stones = played.filter((p) => p.cue === 'correct' || p.cue === 'wrong').map((p) => `${p.cue}:${p.cue === 'correct' ? p.streak : ''}`);
    expect(stones).toEqual(['correct:0', 'correct:1', 'wrong:', 'correct:2', 'correct:3']);
  });

  it('hears nothing from the world on a counting level: no traffic, tram, bell or milestone', () => {
    for (const level of countingLevels) {
      let s = createCrossing(level, crossingSeed(level, 3), false);
      const heard: string[] = [];
      const stage = new CrossingStage(s, 'learn', defaultLook, null, 'island');
      const round = { state: s, held: false, idle: 0, hear: (cue: string) => void heard.push(cue) };
      for (let i = 0; i < level.numbers!.length && s.phase === 'play'; i++) {
        s = answer(s, 1);
        round.state = s;
        for (let f = 0; f < 30; f++) stage.update(round, FRAME, 390, 844, false);
      }
      expect(heard, level.id).toEqual([]);
      stage.dispose();
    }
  });
});
