/**
 * CC1.09 review round 1: the cues a turn, a slide and a Deck swap give, both in play and when one of
 * them was kept through a breath or clear beat and runs on the next bundle's first frame. Each case
 * plays the real rules through CargoRun and checks the cues, the haptics they ask for and the
 * Islander's lean.
 */
import { describe, expect, it } from 'vitest';
import { bundles, highWater, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { SPAWN_COL } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { cargoScoredSeed } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun, cuesBetween, handedOver, type CargoCue } from '../src/arcade/games/canoe-cargo/play/controller';
import { cargoSounds } from '../src/arcade/games/canoe-cargo/play/sounds';
import { holdOf } from './helpers/cargo';

const MAST = bundles.findIndex((b) => b.id === 'canoe-mast');
const MOVES = new Set<CargoCue['kind']>(['turn', 'slide', 'deck', 'bump']);

function round() {
  const run = new CargoRun('endless', cargoScoredSeed('endless', 9), false, null);
  const cues: CargoCue[] = [];
  run.configure({ active: true, helper: false, onCue: (c) => cues.push(c) });
  run.step(0.001);
  return { run, cues };
}
/** The Canoe Mast standing upright (turn 1) at column 6 over a hold whose bottom `depth` rows are full but for the last column. */
function mastAt(run: CargoRun, depth: number, extra: Partial<CargoState> = {}) {
  const board = holdOf(...Array(depth).fill('########.'));
  run.state = { ...run.state, board, high: highWater(board), piece: { ...run.state.piece, bundle: MAST, turn: 1 }, row: 0, col: 6, phase: 'play', ...extra };
}
const tap = (run: CargoRun) => { run.touchBegin(); run.tap(); run.lift(); };
const hardDrop = (run: CargoRun) => { run.touchBegin(); run.flick(); run.lift(); };
const moves = (cues: CargoCue[]) => cues.filter((c) => MOVES.has(c.kind));
const haptics = (cues: CargoCue[]) => cues.flatMap(cargoSounds).filter((s) => s.haptic).length;

/** Locks the mast (into a cleared row when `depth` is 1), so the run is in its breath or clear beat. */
function beat(depth: 0 | 1, extra: Partial<CargoState> = {}) {
  const r = round();
  mastAt(r.run, depth, extra);
  hardDrop(r.run);
  expect(r.run.state.phase).toBe(depth ? 'clear' : 'breath');
  r.cues.length = 0;
  return r;
}
/** Steps a millisecond at a time until the next bundle is in play, and returns the cues of that one frame. */
function toSpawn(run: CargoRun, cues: CargoCue[]) {
  const token = run.state.token;
  for (let i = 0; i < 2000 && run.state.token === token; i++) {
    cues.length = 0;
    run.step(0.001);
  }
  expect(run.state.phase).toBe('play');
  return [...cues];
}

describe('a turn is one cue, even when it nudges the bundle off a wall', () => {
  it('gives exactly one turn, one haptic and no lean for an upright Canoe Mast at column 6 tapped once', () => {
    const { run, cues } = round();
    mastAt(run, 0);
    const was = run.state;
    cues.length = 0;
    tap(run);
    // The rules turned the mast and nudged it left off the wall, so its column moved too.
    expect(run.state.piece.turn).toBe(2);
    expect(run.state.col).not.toBe(was.col);
    expect(cues).toEqual([{ kind: 'turn' }]);
    expect(haptics(cues)).toBe(1);
    expect(run.pose.steer).toBe(0);
  });

  it('gives exactly one slide, with its lean, for a plain slide', () => {
    const { run, cues } = round();
    mastAt(run, 0);
    cues.length = 0;
    run.touchBegin();
    run.slide(-1);
    run.lift();
    expect(run.state.col).toBe(5);
    expect(cues).toEqual([{ kind: 'slide' }]);
    expect(haptics(cues)).toBe(1);
    expect(run.pose.steer).toBe(-1);
  });

  it('reads a turn with a column change as a turn alone, state to state', () => {
    const s = round().run.state;
    const a: CargoState = { ...s, piece: { ...s.piece, turn: 1 }, col: 6 };
    expect(cuesBetween(a, { ...a, piece: { ...a.piece, turn: 2 }, col: 5 })).toEqual([{ kind: 'turn' }]);
    expect(cuesBetween(a, { ...a, col: 5 })).toEqual([{ kind: 'slide' }]);
  });
});

describe('an action kept through a beat is heard when the next bundle runs it', () => {
  for (const depth of [0, 1] as const) {
    const name = depth ? 'clear' : 'breath';

    it(`a turn kept through the ${name} beat gives exactly one turn on the spawn frame`, () => {
      const { run, cues } = beat(depth);
      tap(run);
      expect(run.state.buffer).toBe('rotate');
      expect(cues).toEqual([]);
      const spawned = toSpawn(run, cues);
      expect(run.state.piece.turn).toBe(1);
      expect(moves(spawned)).toEqual([{ kind: 'turn' }]);
      expect(haptics(moves(spawned))).toBe(1);
    });

    for (const side of ['left', 'right'] as const) {
      it(`a slide ${side} kept through the ${name} beat gives exactly one slide, leaning ${side}`, () => {
        const { run, cues } = beat(depth);
        // A touch begun in a beat keeps only its tap, so this board never buffers a slide itself; the
        // rules still keep one, so the cue is proved from a rule-made buffer.
        run.state = { ...run.state, buffer: side };
        const spawned = toSpawn(run, cues);
        expect(run.state.col).toBe(SPAWN_COL + (side === 'left' ? -1 : 1));
        expect(moves(spawned)).toEqual([{ kind: 'slide' }]);
        expect(Math.sign(run.pose.steer)).toBe(side === 'left' ? -1 : 1);
      });
    }

    it(`a Deck swap kept through the ${name} beat, after a bundle that used the Deck, gives exactly one deck`, () => {
      const { run, cues } = beat(depth, { holdUsed: true });
      expect(run.state.holdUsed).toBe(true);
      run.deck();
      expect(run.state.buffer).toBe('hold');
      const spawned = toSpawn(run, cues);
      expect(run.state.holdUsed).toBe(true);
      expect(moves(spawned)).toEqual([{ kind: 'deck' }]);
    });

    it(`a Deck swap kept through the ${name} beat, after a bundle that did not use the Deck, gives exactly one deck`, () => {
      const { run, cues } = beat(depth);
      expect(run.state.holdUsed).toBe(false);
      run.deck();
      const spawned = toSpawn(run, cues);
      expect(run.state.holdUsed).toBe(true);
      expect(moves(spawned)).toEqual([{ kind: 'deck' }]);
    });
  }

  it('gives no move cue for a beat that kept nothing, and only the bump for a kept action the rules refused', () => {
    const { run, cues } = beat(0);
    expect(moves(toSpawn(run, cues))).toEqual([]);
    // State to state: a kept slide that bumped the wall on arrival is heard as its bump alone.
    const a: CargoState = { ...run.state, phase: 'breath', buffer: 'left' };
    const b: CargoState = { ...run.state, phase: 'play', token: a.token + 1, bump: a.bump + 1, col: SPAWN_COL };
    expect(handedOver(a, b)).toBeNull();
    expect(moves(cuesBetween(a, b))).toEqual([{ kind: 'bump' }]);
  });
});
