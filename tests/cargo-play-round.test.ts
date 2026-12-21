/**
 * CC1.06: one 3D Canoe Cargo round as the board drives it (play/controller.ts), on the real engine.
 * Covers the calm start, touch (tap, 1:1 slide, pull, flick, and the piece token), Deck swaps, Big Wave
 * Rescue and its Continue, Pause with Continue and the 3, 2, 1 count, the ending beats and `onEnd`,
 * Free Play's hearts, Finish and "passed best", and the result lines. World 1 and Endless are switched
 * on with a set of this test's own; the app ships every world, Number Voyage and Endless on (CC1.17).
 */
import { describe, expect, it } from 'vitest';
import { cargoLevel } from '../src/arcade/games/canoe-cargo/engine';
import { cargoReduce, spawnRow, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { COLS, CLEAR_MS, BREATH_MS, END_MS, RESCUE_MS, SPAWN_COL } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { cargo3DLevel, cargoScoredSeed, CARGO_3D, type Cargo3DLevel } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun, ending, type CargoCue, type CargoHud, type CargoResult } from '../src/arcade/games/canoe-cargo/play/controller';
import { FLICK_DISTANCE, panStart, panStep, panTap, readDrag, TAP_MS, TAP_SLOP } from '../src/arcade/games/canoe-cargo/play/gesture';
import { holdOf, idx, parcel } from './helpers/cargo';
import { beatLeft, botPlay, realEngine } from '../src/arcade/games/canoe-cargo/cargo/bot';

const ON = new Set(['w1', 'endless'] as const);
const W1 = (n: number) => cargo3DLevel(cargoLevel(`w1-${n}` as const), ON)!;
const FRAME = 1 / 60;

type Log = { cues: CargoCue[]; huds: CargoHud[]; ends: CargoResult[]; dones: CargoResult[] };
function start(level: Cargo3DLevel | 'endless' = W1(1), o: { entropy?: number; helper?: boolean; best?: number | null } = {}) {
  const log: Log = { cues: [], huds: [], ends: [], dones: [] };
  const helper = o.helper ?? false;
  const run = new CargoRun(level, cargoScoredSeed(level, o.entropy ?? 5), helper, o.best ?? null);
  const configure = (active: boolean, h = helper) =>
    run.configure({ active, helper: h, onCue: (c) => log.cues.push(c), onHud: (x) => log.huds.push(x), onEnd: (r) => log.ends.push(r), onDone: (r) => log.dones.push(r) });
  configure(true);
  return { run, log, configure };
}
function frames(run: CargoRun, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) run.step(Math.min(FRAME, seconds - t));
}
/** A hand-set round on the run, keeping the run's own level and seed: the touch then starts from it. */
function set(run: CargoRun, s: Partial<CargoState>) {
  run.state = { ...run.state, ...s };
}
const tap = (run: CargoRun) => { run.touchBegin(); run.tap(); run.lift(); };

describe('the exported switch', () => {
  it('ships with every world, Number Voyage and Endless on', () => {
    expect([...CARGO_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });
});

describe('a calm start', () => {
  it('starts both World 1 levels and Free Play falling at once, with no count, no Continue and full hearts', () => {
    for (const level of [W1(1), W1(8), 'endless' as const]) {
      for (const helper of [false, true]) {
        const { run } = start(level, { helper });
        expect(run.state.phase).toBe('play');
        expect(run.state.pause).toBe('none');
        expect(run.currentHud.count).toBeNull();
        expect(run.currentHud.waiting).toBeNull();
        expect(run.currentHud.hearts).toBe(helper ? 5 : 3);
        expect(run.currentHud.next).toHaveLength(level === 'endless' ? 3 : 2);
        const row = run.state.row;
        frames(run, 1.2);
        // A row falls within the level's steady fall time; nothing waits for a tap.
        expect(run.state.row).toBeGreaterThan(row);
      }
    }
  });
  it('mounted before play is live (a sheet still closing), it still starts with no Continue', () => {
    const { run, configure } = start();
    configure(false);
    configure(true);
    expect(run.state.pause).toBe('none');
    expect(run.currentHud.waiting).toBeNull();
  });
});

describe('touch', () => {
  it('turns the bundle clockwise on the tap itself, before the next frame', () => {
    const { run } = start();
    const turn = run.state.piece.turn;
    tap(run);
    expect(run.state.piece.turn).toBe((turn + 1) % 4);
  });
  it('still turns when the recognisers report the tap after the finger lifted', () => {
    const { run } = start();
    run.touchBegin();
    run.lift();
    run.tap();
    expect(run.state.piece.turn).toBe(1);
  });
  it('slides 1:1, one cell of finger travel to one column, and the Islander leans that way', () => {
    const cell = 36.3;
    expect(readDrag(2 * cell, 3, 120, cell, 0).columns).toBe(2);
    expect(readDrag(-2.4 * cell, 3, 120, cell, 0).columns).toBe(-2);
    expect(readDrag(0.49 * cell, 0, 50, cell, 0).columns).toBe(0);
    const { run } = start();
    run.touchBegin();
    run.slide(-1);
    run.slide(-2);
    expect(run.state.col).toBe(SPAWN_COL - 2);
    expect(run.pose.steer).toBe(-1);
    run.slide(-1);
    expect(run.state.col).toBe(SPAWN_COL - 1);
    expect(run.pose.steer).toBe(1);
    frames(run, 1);
    expect(Math.abs(run.pose.steer)).toBeLessThan(0.05);
  });
  it('lowers the bundle at 20 rows a second on a slow pull (12.5 with Helper), and stops on lift', () => {
    expect(readDrag(4, 30, 400, 36, 120)).toEqual({ columns: 0, pull: true, flick: false });
    for (const [helper, rows] of [[false, 4], [true, 2]] as const) {
      const { run } = start(W1(1), { helper });
      run.touchBegin();
      run.pull(true);
      expect(run.state.soft).toBe(true);
      const row = run.state.row;
      frames(run, 0.2);
      expect(run.state.row - row).toBe(rows);
      run.lift();
      expect(run.state.soft).toBe(false);
    }
  });
  it('lands the bundle at once on a flick, and only when all four flick tests pass', () => {
    expect(readDrag(0, 60, 40, 36, 1200).flick).toBe(true);
    // Not far enough, too sideways, too slow on average, or too slow now: no flick.
    expect(readDrag(0, FLICK_DISTANCE, 30, 36, 2000).flick).toBe(false);
    expect(readDrag(55, 60, 40, 36, 1200).flick).toBe(false);
    expect(readDrag(0, 60, 200, 36, 1200).flick).toBe(false);
    expect(readDrag(0, 60, 40, 36, 790).flick).toBe(false);
    const { run, log } = start();
    run.touchBegin();
    run.flick();
    expect(run.state.loads).toBe(1);
    expect(run.state.lastDrop).not.toBeNull();
    expect(log.cues.some((c) => c.kind === 'lock' && c.dropped)).toBe(true);
    expect(run.pose.lift).toBe(1);
  });
  it('expires a drag, pull or tap once its bundle locks: the next bundle never moves for it', () => {
    const { run } = start();
    run.touchBegin();
    run.pull(true);
    frames(run, 3);
    expect(run.state.loads).toBe(1);
    expect(run.state.phase).toBe('play');
    const next = { col: run.state.col, turn: run.state.piece.turn, row: run.state.row };
    run.slide(-3);
    run.tap();
    run.pull(true);
    expect(run.state.soft).toBe(false);
    expect({ col: run.state.col, turn: run.state.piece.turn, row: run.state.row }).toEqual(next);
  });
  it('expires a drag on a successful Deck swap and keeps it on a refused one', () => {
    const { run, log } = start();
    run.touchBegin();
    run.slide(-1);
    run.deck();
    expect(run.state.holdUsed).toBe(true);
    expect(log.cues.some((c) => c.kind === 'deck')).toBe(true);
    run.slide(-2);
    run.pull(true);
    expect(run.state.col).toBe(SPAWN_COL);
    expect(run.state.soft).toBe(false);

    // The next bundle has no room at its spawn: the swap is refused at no cost and the drag carries on.
    const refused = start();
    const blocked = holdOf(...Array(14).fill('.........'));
    for (let c = 2; c < 7; c++) for (let r = 0; r < 2; r++) blocked[idx(r, c)] = parcel();
    set(refused.run, { board: blocked, row: 6, col: 0, piece: { ...refused.run.state.piece, turn: 0 } });
    const before = refused.run.state;
    refused.run.touchBegin();
    refused.run.deck();
    expect(refused.run.state.bump).toBe(before.bump + 1);
    expect(refused.run.state.token).toBe(before.token);
    expect(refused.run.state.hearts).toBe(before.hearts);
    refused.run.slide(1);
    expect(refused.run.state.col).toBe(1);
  });
});

/** A hold that fills on this drop: rows 2 to 13 full but for the last column, so no row sends. */
function nearlyFull(run: CargoRun) {
  const board = holdOf(...Array(12).fill('########.'));
  set(run, { board, piece: { ...run.state.piece, bundle: 3, turn: 0 }, row: spawnRow({ bundle: 3 }), col: SPAWN_COL });
}

describe('Big Wave Rescue and Continue', () => {
  it('spends a heart, waits for Continue as long as it takes, and the waking touch only wakes', () => {
    const { run, log } = start();
    nearlyFull(run);
    run.touchBegin();
    run.flick();
    frames(run, (BREATH_MS + RESCUE_MS) / 1000 + 0.1);
    expect(run.state.phase).toBe('wait');
    expect(run.state.hearts).toBe(2);
    expect(log.cues.some((c) => c.kind === 'rescue')).toBe(true);
    expect(run.currentHud.waiting).toBe('rescue');
    const waiting = run.state;
    frames(run, 30);
    expect(run.state).toBe(waiting);
    // A tap, a slide and a flick in one waking touch: the bundle only wakes.
    run.touchBegin();
    run.slide(-2);
    run.tap();
    run.flick();
    run.lift();
    expect(run.state.phase).toBe('play');
    expect(run.state.piece.turn).toBe(0);
    expect(run.state.col).toBe(SPAWN_COL);
    expect(run.state.loads).toBe(waiting.loads);
    expect(run.currentHud.waiting).toBeNull();
    // Steering starts with the next touch.
    tap(run);
    expect(run.state.piece.turn).toBe(1);
  });
  it('wakes on Continue (the button, Space or Enter) without landing or turning the bundle', () => {
    const { run } = start();
    nearlyFull(run);
    run.touchBegin();
    run.flick();
    frames(run, 1);
    const loads = run.state.loads;
    expect(run.wake()).toBe(true);
    expect(run.state.phase).toBe('play');
    expect(run.state.loads).toBe(loads);
    expect(run.state.piece.turn).toBe(0);
    expect(run.wake()).toBe(false);
  });
});

/** Pause and come back: the state as the child left it, then Continue and the 3, 2, 1 count. */
function pauseAndBack(t: ReturnType<typeof start>) {
  t.configure(false);
  expect(t.run.state.pause).toBe('paused');
  frames(t.run, 2);
  t.configure(true);
}
const frozen = (s: CargoState) => ({ phase: s.phase, row: s.row, col: s.col, clock: s.clock, grounded: s.grounded, resets: s.resets, beat: s.beat, turn: s.piece.turn, loads: s.loads, tide: s.tidePending, buffer: s.buffer });

describe('Pause', () => {
  const moments: [string, (run: CargoRun) => void][] = [
    ['mid-fall', (run) => frames(run, 0.4)],
    ['mid-grounded', (run) => { set(run, { row: 12, piece: { ...run.state.piece, bundle: 3, turn: 0 } }); frames(run, 0.2); expect(run.state.grounded).toBeGreaterThan(0); }],
    ['mid-breath', (run) => { run.touchBegin(); run.flick(); run.lift(); frames(run, 0.05); expect(run.state.phase).toBe('breath'); }],
    ['mid-clear', (run) => {
      const board = holdOf('###..####');
      set(run, { board, piece: { ...run.state.piece, bundle: 0, turn: 0 }, row: spawnRow({ bundle: 0 }), col: 3 });
      run.touchBegin(); run.flick(); run.lift(); frames(run, 0.1);
      expect(run.state.phase).toBe('clear');
    }],
  ];
  for (const [name, reach] of moments) {
    it(`returns ${name} with Continue, then a 1.5 s 3, 2, 1, then the exact frozen state`, () => {
      const t = start();
      reach(t.run);
      const before = frozen(t.run.state);
      pauseAndBack(t);
      expect(t.run.currentHud.waiting).toBe('pause');
      frames(t.run, 5);
      expect(frozen(t.run.state)).toEqual(before);
      // The waking tap starts the count and never turns the bundle.
      tap(t.run);
      expect(t.run.state.pause).toBe('count');
      const counted: number[] = [];
      for (let i = 0; i < 90; i++) {
        t.run.step(FRAME);
        if (t.run.currentHud.count !== null && counted[counted.length - 1] !== t.run.currentHud.count) counted.push(t.run.currentHud.count);
      }
      expect(counted).toEqual([3, 2, 1]);
      expect(t.run.state.pause).toBe('none');
      expect(frozen(t.run.state)).toEqual(before);
    });
  }
  it('returns to the rescue wait with no Continue for the pause and no count', () => {
    const t = start();
    nearlyFull(t.run);
    t.run.touchBegin(); t.run.flick(); t.run.lift();
    frames(t.run, 1);
    pauseAndBack(t);
    expect(t.run.state.pause).toBe('none');
    expect(t.run.state.phase).toBe('wait');
    expect(t.run.currentHud.waiting).toBe('rescue');
  });
  it('finishes a terminal 1.0 s beat cleanly after Pause, with no Continue', () => {
    const t = start();
    nearlyFull(t.run);
    set(t.run, { hearts: 1, rescues: 2 });
    t.run.touchBegin(); t.run.flick(); t.run.lift();
    frames(t.run, BREATH_MS / 1000 + 0.05);
    expect(t.run.state.phase).toBe('settle');
    pauseAndBack(t);
    expect(t.run.state.pause).toBe('none');
    expect(t.run.currentHud.waiting).toBeNull();
    frames(t.run, END_MS / 1000 + 0.05);
    expect(t.log.dones).toHaveLength(1);
    expect(t.log.dones[0].outcome).toBe('game-over');
  });
});

describe('the end of a round', () => {
  /** The proving bot's round, played through the run's own controls, up to the moment the round is decided. */
  function playToEnding(run: CargoRun, goal: Parameters<typeof botPlay>[2] = {}, decided = true) {
    const { inputs } = botPlay(realEngine, run.state, goal);
    const runTo = (tick: number) => {
      for (let s = run.state; s.tick < tick && !ending(s) && s.phase !== 'wait' && s.pause === 'none'; s = run.state)
        run.step((s.phase === 'play' ? Math.min(tick - s.tick, 50) : Math.min(tick - s.tick, beatLeft(s))) / 1000);
    };
    for (const [tick, action] of inputs) {
      runTo(tick);
      if (ending(run.state)) break;
      if (action === 'continue') run.wake(); else if (action === 'hold') run.deck(); else run.press(action);
    }
    if (!decided) return;
    for (let i = 0; i < 200 && !ending(run.state); i++) runTo(run.state.tick + 50);
    expect(ending(run.state)).toBe(true);
  }
  it('gives onEnd, once, the very result the end of the beat gives, in every mode, Helper switched on during the beat included', () => {
    const voyage = cargo3DLevel(cargoLevel('learn-3'), new Set(['learn'] as const))!;
    const W2 = cargo3DLevel(cargoLevel('w2-1'), new Set(['w2'] as const))!;
    const rounds: [string, Cargo3DLevel | 'endless', Parameters<typeof botPlay>[2] | 'finish'][] = [
      ['a won World 1 level', W1(3), {}], ['a won World 2 level', W2, {}], ['a World 1 dare', W1(6), { rows: 2 }],
      ['Number Voyage', voyage, {}], ['a lost Free Play', 'endless', { pileUp: () => true }], ['a Free Play ended with Finish', 'endless', 'finish'],
    ];
    for (const [name, level, goal] of rounds) for (const helperDuringBeat of [false, true]) {
      const t = start(level);
      if (goal === 'finish') {
        playToEnding(t.run, { until: (s) => s.loads >= 6 }, false);
        expect(t.log.ends, name).toHaveLength(0);
        t.run.finish();
      } else playToEnding(t.run, goal);
      expect(t.log.ends, name).toHaveLength(1);
      const helped = t.run.state.helped;
      if (helperDuringBeat) t.configure(true, true);
      frames(t.run, END_MS / 1000 + 0.1);
      expect(t.log.dones, name).toHaveLength(1);
      expect(t.log.dones[0], name).toEqual(t.log.ends[0]);
      expect(t.log.ends[0].helped, name).toBe(helped);
      expect(t.log.ends, name).toHaveLength(1);
    }
  });
  it('calls onEnd when the sail-out begins, with the result that is then saved after the beat', () => {
    const t = start(W1(1));
    const board = holdOf('###..####');
    set(t.run, { board, canoes: 3, piece: { ...t.run.state.piece, bundle: 0, turn: 0 }, row: spawnRow({ bundle: 0 }), col: 3 });
    t.run.touchBegin(); t.run.flick(); t.run.lift();
    expect(t.run.state.phase).toBe('sail');
    expect(t.log.ends).toHaveLength(1);
    expect(t.log.dones).toHaveLength(0);
    expect(t.log.ends[0]).toMatchObject({ cleared: true, stars: 3, outcome: 'cleared' });
    expect(t.run.currentHud.ending).toBe(true);
    frames(t.run, END_MS / 1000 - 0.05);
    expect(t.log.dones).toHaveLength(0);
    frames(t.run, 0.1);
    expect(t.log.dones).toHaveLength(1);
    expect(t.log.dones[0]).toEqual(t.log.ends[0]);
    expect(t.log.ends).toHaveLength(1);
  });
  it('calls onEnd when the last heart starts the settle, before the result', () => {
    const t = start(W1(2));
    nearlyFull(t.run);
    set(t.run, { hearts: 1, rescues: 2 });
    t.run.touchBegin(); t.run.flick(); t.run.lift();
    frames(t.run, BREATH_MS / 1000 + 0.02);
    expect(t.log.ends).toHaveLength(1);
    expect(t.log.ends[0]).toMatchObject({ cleared: false, stars: 0, outcome: 'game-over' });
    expect(t.log.dones).toHaveLength(0);
  });
  it('gives the result lines: canoes sailed and rescues, crates freed only where stuck crates came in', () => {
    const level = start(W1(1));
    const board = holdOf('###..####');
    set(level.run, { board, canoes: 3, rescues: 1, hearts: 2, piece: { ...level.run.state.piece, bundle: 0, turn: 0 }, row: spawnRow({ bundle: 0 }), col: 3 });
    level.run.touchBegin(); level.run.flick();
    frames(level.run, END_MS / 1000 + 0.1);
    expect(level.log.dones[0].detail).toBe('4 canoes sailed · 1 rescue');
    expect(level.log.dones[0].stars).toBe(2);

    const endless = start('endless');
    endless.run.finish();
    expect(endless.log.dones[0].detail).toBe('0 canoes sailed · 0 rescues');
    const tidal = start('endless');
    set(tidal.run, { tides: 2, freed: 5 });
    tidal.run.finish();
    expect(tidal.log.dones[0].detail).toBe('0 canoes sailed · 0 rescues · 5 crates freed');
  });
});

describe('Free Play', () => {
  it('has hearts from the start, and Finish keeps the score with no level stars', () => {
    const t = start('endless', { entropy: 123456 });
    expect(t.run.state.hearts).toBe(3);
    set(t.run, { score: 840 });
    t.run.finish();
    expect(t.log.ends).toHaveLength(1);
    expect(t.log.dones[0]).toMatchObject({ outcome: 'stopped', stars: 0, score: 840, cleared: false });
  });
  it('raises "passed best" once, the moment the score passes the chosen name\'s saved best', () => {
    const t = start('endless', { best: 100 });
    set(t.run, { score: 95 });
    for (let i = 0; i < 3; i++) {
      t.run.touchBegin(); t.run.flick(); t.run.lift();
      frames(t.run, 0.3);
    }
    expect(t.run.state.score).toBeGreaterThan(100);
    expect(t.log.cues.filter((c) => c.kind === 'passed-best')).toHaveLength(1);
    expect(t.run.currentHud.passedBest).toBe(true);
  });
  it('never raises it for a name with no saved score', () => {
    for (const best of [null, 0]) {
      const t = start('endless', { best });
      for (let i = 0; i < 3; i++) { t.run.touchBegin(); t.run.flick(); t.run.lift(); frames(t.run, 0.3); }
      expect(t.run.state.score).toBeGreaterThan(0);
      expect(t.log.cues.some((c) => c.kind === 'passed-best')).toBe(false);
    }
  });
  it('never raises it in a level', () => {
    const t = start(W1(3), { best: 1 });
    t.run.touchBegin(); t.run.flick();
    expect(t.log.cues.some((c) => c.kind === 'passed-best')).toBe(false);
  });
});

describe('Helper switched during a round', () => {
  it('reaches the engine on the next frame and keeps the round helped', () => {
    const t = start();
    t.configure(true, true);
    t.run.step(FRAME);
    expect(t.run.state.helper).toBe(true);
    t.configure(true, false);
    t.run.step(FRAME);
    expect(t.run.state.helper).toBe(false);
    expect(t.run.state.helped).toBe(true);
  });
});

describe('Helper switched on the Pause sheet or during a beat', () => {
  it('ends the round with no Continue in between when Helper goes off after three rescues', () => {
    const t = start(W1(2), { helper: true });
    frames(t.run, 0.4);
    set(t.run, { rescues: 3, hearts: 2 });
    t.configure(false, true);
    expect(t.run.state.pause).toBe('paused');
    const seen = t.log.huds.length;
    t.configure(true, false);
    // Helper reached the engine before the resume: the settle beat starts at once, with no Continue.
    expect(t.log.huds.slice(seen).some((h) => h.waiting === 'pause')).toBe(false);
    expect(t.run.currentHud.waiting).toBeNull();
    expect(t.run.state.pause).toBe('none');
    expect(t.run.state.hearts).toBe(0);
    expect(t.log.ends).toHaveLength(1);
    frames(t.run, END_MS / 1000 + 0.05);
    expect(t.log.dones[0].outcome).toBe('game-over');
    expect(t.log.dones[0].helped).toBe(true);
  });

  it('changes nothing in a sail-out or settle beat: the result is fixed when the beat starts', () => {
    for (const helperOn of [false, true]) {
      const t = start(W1(1), { helper: helperOn });
      const board = holdOf('###..####');
      set(t.run, { board, canoes: 3, piece: { ...t.run.state.piece, bundle: 0, turn: 0 }, row: spawnRow({ bundle: 0 }), col: 3 });
      t.run.touchBegin(); t.run.flick(); t.run.lift();
      expect(t.run.state.phase).toBe('sail');
      const hearts = t.run.state.hearts, ended = t.log.ends[0];
      t.configure(true, !helperOn);
      frames(t.run, 0.3);
      t.configure(true, helperOn);
      frames(t.run, END_MS / 1000);
      expect(t.run.state.hearts).toBe(hearts);
      expect(t.log.dones).toHaveLength(1);
      expect(t.log.dones[0]).toEqual(ended);
      expect(t.log.dones[0].helped).toBe(helperOn);
    }
  });
});

describe('turning the device', () => {
  it('freezes a falling bundle behind Continue, and a rescue wait or ending beat goes straight on', () => {
    const t = start();
    expect(t.run.hold()).toBe(false);
    expect(t.run.state.pause).toBe('none');
    frames(t.run, 0.4);
    expect(t.run.hold()).toBe(true);
    expect(t.run.currentHud.waiting).toBe('pause');

    const r = start();
    nearlyFull(r.run);
    r.run.touchBegin(); r.run.flick(); r.run.lift();
    frames(r.run, 1);
    expect(r.run.hold()).toBe(false);
    expect(r.run.state.phase).toBe('wait');
    expect(r.run.currentHud.waiting).toBe('rescue');

    const e = start();
    nearlyFull(e.run);
    set(e.run, { hearts: 1, rescues: 2 });
    e.run.touchBegin(); e.run.flick(); e.run.lift();
    frames(e.run, BREATH_MS / 1000 + 0.05);
    expect(e.run.state.phase).toBe('settle');
    expect(e.run.hold()).toBe(false);
    expect(e.run.currentHud.waiting).toBeNull();
  });

  it('lets go of the finger on the hold, and does nothing while the round is paused', () => {
    const t = start();
    frames(t.run, 0.2);
    t.run.touchBegin();
    t.run.pull(true);
    expect(t.run.state.soft).toBe(true);
    t.run.hold();
    expect(t.run.state.soft).toBe(false);
    const col = t.run.state.col;
    t.run.slide(2);
    expect(t.run.state.col).toBe(col);
    t.configure(false);
    const paused = t.run.state;
    expect(t.run.hold()).toBe(false);
    expect(t.run.state).toBe(paused);
  });
});

describe('a frozen hold stands still', () => {
  it('keeps the round clock still on Continue, the 3, 2, 1 count and the rescue wait', () => {
    const t = start();
    frames(t.run, 0.4);
    t.run.hold();
    const time = t.run.time;
    frames(t.run, 2);
    expect(t.run.time).toBe(time);
    t.run.wake();
    frames(t.run, 1.4);
    expect(t.run.state.pause).toBe('count');
    expect(t.run.time).toBe(time);
    frames(t.run, 0.2);
    expect(t.run.state.pause).toBe('none');
    frames(t.run, 0.5);
    expect(t.run.time).toBeGreaterThan(time + 0.4);

    const r = start();
    nearlyFull(r.run);
    r.run.touchBegin(); r.run.flick(); r.run.lift();
    frames(r.run, 1);
    expect(r.run.state.phase).toBe('wait');
    const waited = r.run.time;
    frames(r.run, 3);
    expect(r.run.time).toBe(waited);
  });
});

describe('the pan on the play area', () => {
  it('counts a still pan as a tap only when it lifts within TAP_MS, as the tap recogniser does', () => {
    expect(panTap(TAP_SLOP, false, true, TAP_MS)).toBe(true);
    expect(panTap(TAP_SLOP, false, true, TAP_MS + 1)).toBe(false);
    expect(panTap(TAP_SLOP + 1, false, true, 100)).toBe(false);
    expect(panTap(0, true, true, 100)).toBe(false);
    expect(panTap(0, false, false, 100)).toBe(false);
  });

  /**
   * A stand-in for gesture-handler's pan: the translation is how far the middle point of every finger
   * down has travelled, and a finger coming down or lifting keeps that travel (an offset), so the
   * translation does not jump unless `jump` says it does (some platforms report one on the lift).
   */
  function handler(start: number) {
    const fingers = new Map<number, { x: number; y: number }>();
    let tx = 0, ty = 0, track = panStart(start);
    const mid = () => {
      const all = [...fingers.values()];
      return { x: all.reduce((n, f) => n + f.x, 0) / all.length, y: all.reduce((n, f) => n + f.y, 0) / all.length };
    };
    const send = (now: number, velocityY = 0) => {
      const r = panStep(track, { translationX: tx, translationY: ty, velocityY, numberOfPointers: fingers.size }, now, 36);
      track = r.track;
      return r.send;
    };
    return {
      get track() { return track; },
      down(id: number, x: number, y: number) { fingers.set(id, { x, y }); },
      move(id: number, x: number, y: number, now: number, velocityY = 0) {
        const was = mid();
        fingers.set(id, { x, y });
        const is = mid();
        tx += is.x - was.x;
        ty += is.y - was.y;
        return send(now, velocityY);
      },
      up(id: number, now: number, jump = { x: 0, y: 0 }, velocityY = 0) {
        fingers.delete(id);
        tx += jump.x;
        ty += jump.y;
        return send(now, velocityY);
      },
    };
  }
  const NOTHING = { slide: null, flick: false, pull: null };

  it('ignores a brushing second finger: no flick when it lifts, from the review\'s own translations', () => {
    let track = panStart(1000);
    const at = (x: number, y: number, now: number, pointers: number, velocityY = 0) => {
      const r = panStep(track, { translationX: x, translationY: y, velocityY, numberOfPointers: pointers }, now, 36);
      track = r.track;
      return r.send;
    };
    expect(at(10, 5, 1020, 1)).toEqual(NOTHING);
    expect(at(10, 60, 1030, 2)).toEqual(NOTHING);
    // The second finger lifts; the handler keeps the 55 pt it moved the middle point as an offset.
    expect(at(10, 61, 1050, 1, 3000)).toEqual(NOTHING);
    expect(at(10, 63, 1060, 1, 3000)).toEqual(NOTHING);
    expect(track.flicked).toBe(false);
    expect(track.columns).toBe(0);
  });

  it('keeps the first finger\'s columns through a second finger\'s down, move and lift, and steers on after it', () => {
    const h = handler(1000);
    h.down(1, 100, 400);
    expect(h.move(1, 136, 400, 1100)).toEqual({ ...NOTHING, slide: 1 });
    // A palm comes down far to the right and drags further right and down: nothing reaches the round.
    h.down(2, 300, 500);
    expect(h.move(2, 444, 520, 1150)).toEqual(NOTHING);
    expect(h.move(2, 480, 700, 1170, 4000)).toEqual(NOTHING);
    // It lifts, keeping the middle point's 2.5 columns and 100 pt as the handler's offset.
    expect(h.up(2, 1200)).toEqual(NOTHING);
    expect(h.track.columns).toBe(1);
    // The first finger steers on from where it is, one column per cell of its own travel.
    expect(h.move(1, 140, 400, 1220)).toEqual(NOTHING);
    expect(h.move(1, 176, 401, 1300)).toEqual({ ...NOTHING, slide: 2 });
    expect(h.move(1, 104, 402, 1400)).toEqual({ ...NOTHING, slide: 0 });
    expect(h.track.flicked).toBe(false);
  });

  it('takes in a jump some platforms report on the lift, and never reads it or its speed as a flick', () => {
    const h = handler(1000);
    h.down(1, 100, 400);
    h.move(1, 100, 404, 1020);
    h.down(2, 200, 420);
    h.move(2, 210, 520, 1030);
    // The lift jumps the translation 3 columns over and 80 pt down, with a burst of reported speed.
    expect(h.up(2, 1040, { x: 108, y: 80 }, 6000)).toEqual(NOTHING);
    expect(h.move(1, 100, 410, 1050, 6000)).toEqual(NOTHING);
    expect(h.track.columns).toBe(0);
    expect(h.track.flicked).toBe(false);
    // A held pull carries on through it all, and the first finger can still pull and flick on its own.
    expect(h.move(1, 100, 440, 1500).pull).toBe(true);
    expect(h.move(1, 100, 900, 1510).flick).toBe(true);
  });

  it('starts a new touch with no offset, and nothing after a flick moves the bundle', () => {
    let track = panStart(2000);
    const at = (x: number, y: number, now: number) => {
      const r = panStep(track, { translationX: x, translationY: y, velocityY: 0, numberOfPointers: 1 }, now, 36);
      track = r.track;
      return r.send;
    };
    expect(at(36, 0, 2100)).toEqual({ ...NOTHING, slide: 1 });
    track = panStart(3000);
    expect(at(0, 60, 3040).flick).toBe(true);
    expect(at(-108, 0, 3100)).toEqual(NOTHING);
  });
});

describe('the clear beat keeps its length', () => {
  it('runs a sent row through the 340 ms beat before the next bundle', () => {
    const t = start();
    const board = holdOf('###..####');
    set(t.run, { board, piece: { ...t.run.state.piece, bundle: 0, turn: 0 }, row: spawnRow({ bundle: 0 }), col: 3 });
    const token = t.run.state.token;
    t.run.touchBegin(); t.run.flick(); t.run.lift();
    expect(t.log.cues.some((c) => c.kind === 'clear' && c.rows === 1)).toBe(true);
    frames(t.run, CLEAR_MS / 1000 - 0.03);
    expect(t.run.state.token).toBe(token);
    frames(t.run, 0.05);
    expect(t.run.state.token).toBe(token + 1);
    expect(t.run.state.board.slice(13 * COLS).every((p) => p === null)).toBe(true);
    expect(cargoReduce(t.run.state, { type: 'tick' })).toBeDefined();
  });
});
