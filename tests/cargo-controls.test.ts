/**
 * CC1.19 (#257): the saved Drag feel, the optional buttons' held presses (DAS 170 ms, ARR 50 ms, and
 * the piece token that stops a held button on lock) and the web keyboard, on the real 3D engine.
 * World 1 and Free Play are switched on with a set of this test's own; the app ships
 * every world, Number Voyage and Free Play on (CC1.17).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cargoLevel } from '../src/arcade/games/canoe-cargo/engine';
import { createCargo3D, spawnRow, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { BREATH_MS, COUNT_MS, HELPER_SOFT_MS, SOFT_MS, SPAWN_COL } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { CARGO_3D, cargo3DLevel, cargoScoredSeed } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import { dragFeelLabel, dragScale } from '../src/arcade/games/canoe-cargo/play/feel';
import { panStart, panStep, readDrag, STANDARD_DRAG } from '../src/arcade/games/canoe-cargo/play/gesture';
import { ARR_MS, CargoPresses, DAS_MS, heldMoves, softStepMs } from '../src/arcade/games/canoe-cargo/play/held';
import { BUTTONS, cargoKey, handleCargoKey, TEXT_FIELDS } from '../src/arcade/games/canoe-cargo/play/keys';
import { cargoDragFeels } from '../src/state/validation';
import { holdOf } from './helpers/cargo';

const ON = new Set(['w1', 'endless'] as const);
const W1 = cargo3DLevel(cargoLevel('w1-1'), ON)!;
const FRAME = 1 / 60;
const CELL = 36;

function start(level: typeof W1 | 'endless' = W1) {
  const run = new CargoRun(level, cargoScoredSeed(level, 5), false, null);
  run.configure({ active: true, helper: false });
  return run;
}
function frames(run: CargoRun, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) run.step(Math.min(FRAME, seconds - t));
}
function set(run: CargoRun, s: Partial<CargoState>) {
  run.state = { ...run.state, ...s };
}
/** The Lashed Square (2 by 2) at column 4 of an empty hold: room for four moves left and three right. */
function roomy(run: CargoRun) {
  set(run, { board: holdOf(), piece: { ...run.state.piece, bundle: 3, turn: 0 }, row: spawnRow({ bundle: 3 }), col: 4 });
}

describe('the exported switch', () => {
  it('ships with every world, Number Voyage and Endless on', () => expect([...CARGO_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']));
});

describe('Drag feel', () => {
  it('names the three stops as the Pause sheet shows them, Standard when unset', () => {
    expect(cargoDragFeels.map(dragFeelLabel)).toEqual(['Gentle 0.80×', 'Standard 1.00×', 'Snappy 1.25×']);
    expect(cargoDragFeels.map(dragScale)).toEqual([0.8, 1, 1.25]);
    expect(dragScale(undefined)).toBe(STANDARD_DRAG);
  });

  it('scales the 1:1 drag smoothly: columns are round(travel × feel / cell), never jumping or going back', () => {
    for (const feel of cargoDragFeels.map(dragScale)) {
      let last = 0;
      for (let dx = 0; dx <= 9 * CELL; dx += 0.5) {
        const columns = readDrag(dx, 0, 100, CELL, 0, feel).columns;
        expect(columns, `${feel} at ${dx}`).toBe(Math.round((dx * feel) / CELL));
        expect(columns - last, `${feel} at ${dx}`).toBeGreaterThanOrEqual(0);
        expect(columns - last, `${feel} at ${dx}`).toBeLessThanOrEqual(1);
        last = columns;
      }
      let back = 0;
      for (let dx = 0; dx <= 9 * CELL; dx += 0.5) {
        const columns = readDrag(-dx, 0, 100, CELL, 0, feel).columns;
        expect(back - columns, `${feel} at -${dx}`).toBeGreaterThanOrEqual(0);
        expect(back - columns, `${feel} at -${dx}`).toBeLessThanOrEqual(1);
        expect(Math.abs(columns + Math.round((dx * feel) / CELL)), `${feel} at -${dx}`).toBeLessThanOrEqual(1);
        back = columns;
      }
    }
    // One column needs half a cell of travel at Standard (18 pt), more at Gentle (22.5 pt) and less at Snappy (14.4 pt).
    const first = (feel: number) => {
      let dx = 0;
      while (readDrag(dx, 0, 100, CELL, 0, feel).columns === 0) dx += 0.05;
      return dx;
    };
    expect(first(1)).toBeCloseTo(CELL / 2, 1);
    expect(first(0.8)).toBeCloseTo(CELL / 2 / 0.8, 1);
    expect(first(1.25)).toBeCloseTo(CELL / 2 / 1.25, 1);
    // Four cells of travel: 3 columns Gentle (3.2), 4 Standard, 5 Snappy.
    expect([0.8, 1, 1.25].map((f) => readDrag(4 * CELL, 0, 100, CELL, 0, f).columns)).toEqual([3, 4, 5]);
  });

  it('leaves the pull and flick tests alone at every stop', () => {
    for (const feel of [0.8, 1, 1.25]) {
      expect(readDrag(10, 60, 40, CELL, 1200, feel)).toMatchObject({ pull: true, flick: true });
      expect(readDrag(10, 20, 400, CELL, 0, feel)).toMatchObject({ pull: true, flick: false });
      expect(readDrag(80, 20, 400, CELL, 0, feel)).toMatchObject({ pull: false, flick: false });
    }
  });

  it('keeps the second-finger offset: the first finger\'s own travel, scaled, sets the columns', () => {
    for (const feel of [0.8, 1, 1.25]) {
      let track = panStart(1000);
      const at = (x: number, y: number, now: number, pointers: number) => {
        const r = panStep(track, { translationX: x, translationY: y, velocityY: 0, numberOfPointers: pointers }, now, CELL, feel);
        track = r.track;
        return r.send;
      };
      // The first finger slides two cells.
      at(2 * CELL, 0, 1100, 1);
      expect(track.columns).toBe(Math.round(2 * feel));
      // A second finger moves the middle point three cells further and two cells down, then lifts with a jump.
      expect(at(5 * CELL, 2 * CELL, 1150, 2)).toEqual({ slide: null, flick: false, pull: null });
      expect(at(6 * CELL, 3 * CELL, 1200, 1)).toEqual({ slide: null, flick: false, pull: null });
      expect(track.columns).toBe(Math.round(2 * feel));
      // The first finger slides on one more cell of its own: three cells in all.
      at(7 * CELL, 3 * CELL, 1300, 1);
      expect(track.columns, `feel ${feel}`).toBe(Math.round(3 * feel));
      expect(track.flicked).toBe(false);
    }
  });
});

describe('held buttons and keys', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts a held slide\'s moves: one at once, one at DAS (170 ms), then one every ARR (50 ms)', () => {
    expect(DAS_MS).toBe(170);
    expect(ARR_MS).toBe(50);
    expect([0, 169, 170, 219, 220, 269, 270, 1000].map(heldMoves)).toEqual([1, 1, 2, 2, 3, 3, 4, 18]);
  });

  it('repeats a held Left exactly on that clock, measured each millisecond, and stops on the lift', () => {
    // A stand-in round that never runs out of room, so every repeat is a move that can be counted.
    const calls: string[] = [];
    const s = createCargo3D('w1-1', 7, false);
    const fake = { active: true, state: { ...s, board: holdOf(), col: 4 }, press: (t: string) => calls.push(t), soft() {}, deck() {} };
    const presses = new CargoPresses(fake as unknown as CargoRun);
    presses.down('button-0', 'left');
    for (let t = 0; t <= 1000; t++) {
      expect(calls.length, `${t} ms`).toBe(heldMoves(t));
      vi.advanceTimersByTime(1);
    }
    presses.up('button-0');
    const after = calls.length;
    vi.advanceTimersByTime(1000);
    expect(calls.length).toBe(after);
    expect(new Set(calls)).toEqual(new Set(['left']));
    // Let go before DAS: one move only.
    calls.length = 0;
    presses.down('key-ArrowRight', 'right');
    vi.advanceTimersByTime(DAS_MS - 1);
    presses.up('key-ArrowRight');
    vi.advanceTimersByTime(1000);
    expect(calls).toEqual(['right']);
  });

  it('slides the real bundle on that clock, waits quietly against the wall, and a second press of a held id does nothing', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    presses.down('button-2', 'right');
    expect(run.state.col).toBe(5);
    presses.down('button-2', 'right');
    expect(run.state.col).toBe(5);
    vi.advanceTimersByTime(DAS_MS - 1);
    expect(run.state.col).toBe(5);
    vi.advanceTimersByTime(1);
    expect(run.state.col).toBe(6);
    vi.advanceTimersByTime(ARR_MS);
    expect(run.state.col).toBe(7);
    // At the wall the repeats send nothing: no bump, no sound.
    const bump = run.state.bump;
    vi.advanceTimersByTime(10 * ARR_MS);
    expect(run.state.col).toBe(7);
    expect(run.state.bump).toBe(bump);
    presses.up('button-2');
  });

  it('stops a held slide for good once its bundle locks: the next bundle never moves for it', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    presses.down('button-0', 'left');
    expect(run.state.col).toBe(3);
    // Another press lands the bundle while Left is still held.
    run.press('drop');
    expect(run.state.loads).toBe(1);
    vi.advanceTimersByTime(DAS_MS + 10 * ARR_MS);
    frames(run, BREATH_MS / 1000 + 0.05);
    expect(run.state.phase).toBe('play');
    expect(run.state.token).toBeGreaterThan(0);
    const col = run.state.col;
    vi.advanceTimersByTime(DAS_MS + 10 * ARR_MS);
    expect(run.state.col).toBe(col);
    expect(col).toBe(SPAWN_COL);
    presses.up('button-0');
  });

  it('lowers while ↓ is held, ends on lock, and the late lift never touches the next bundle', () => {
    const run = start();
    const presses = new CargoPresses(run);
    presses.down('button-3', 'soft');
    expect(run.state.soft).toBe(true);
    frames(run, 3);
    expect(run.state.loads).toBe(1);
    expect(run.state.soft).toBe(false);
    // The next bundle is pulled down by a finger; letting go of the old ↓ press leaves that pull alone.
    run.touchBegin();
    run.pull(true);
    expect(run.state.soft).toBe(true);
    presses.up('button-3');
    expect(run.state.soft).toBe(true);
    run.lift();
    // A plain press and lift turns soft drop off again.
    presses.down('key-ArrowDown', 'soft');
    expect(run.state.soft).toBe(true);
    presses.up('key-ArrowDown');
    expect(run.state.soft).toBe(false);
  });

  it('spends a ↓ or slide pressed during the breath: one slide waits for the next bundle, nothing repeats on it', () => {
    const run = start();
    run.press('drop');
    expect(run.state.phase).toBe('breath');
    const presses = new CargoPresses(run);
    presses.down('button-3', 'soft');
    presses.down('button-2', 'right');
    expect(run.state.buffer).toBe('right');
    frames(run, BREATH_MS / 1000 + 0.05);
    expect(run.state.phase).toBe('play');
    expect(run.state.col).toBe(SPAWN_COL + 1);
    expect(run.state.soft).toBe(false);
    vi.advanceTimersByTime(DAS_MS + 4 * ARR_MS);
    expect(run.state.col).toBe(SPAWN_COL + 1);
    expect(run.state.soft).toBe(false);
  });

  it('lands once per press of ⇓, turns once per press, and uses the Deck once', () => {
    const run = start();
    const presses = new CargoPresses(run);
    presses.down('button-1', 'rotate');
    expect(run.state.piece.turn).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(run.state.piece.turn).toBe(1);
    presses.up('button-1');
    presses.down('key-KeyH', 'hold');
    expect(run.state.holdUsed).toBe(true);
    presses.up('key-KeyH');
    presses.down('button-4', 'drop');
    expect(run.state.loads).toBe(1);
    vi.advanceTimersByTime(1000);
    frames(run, 1);
    expect(run.state.loads).toBe(1);
    presses.up('button-4');
  });

  /** Pause and Continue, then run the 3, 2, 1 count up to `msLeft` before its end. */
  function countingDown(run: CargoRun, msLeft: number) {
    frames(run, 0.3);
    run.configure({ active: false, helper: false });
    run.configure({ active: true, helper: false });
    roomy(run);
    run.wake();
    expect(run.state.pause).toBe('count');
    frames(run, (COUNT_MS - msLeft) / 1000);
    expect(run.state.pause).toBe('count');
  }

  it('never repeats a slide held from the 3, 2, 1 count into play: the count ends with the bundle where it froze', () => {
    for (const action of ['left', 'right'] as const) {
      for (const msLeft of [100, 10, 400]) {
        const run = start();
        countingDown(run, msLeft);
        const presses = new CargoPresses(run);
        const frozen = { col: run.state.col, token: run.state.token };
        presses.down('button-0', action);
        expect(run.state.col).toBe(frozen.col);
        // The count ends while the press is still held, then DAS and ARR would have fired several times.
        frames(run, msLeft / 1000 + 0.05);
        expect(run.state.pause).toBe('none');
        expect(run.state.token).toBe(frozen.token);
        vi.advanceTimersByTime(DAS_MS + 8 * ARR_MS);
        expect(run.state.col, `${action} ${msLeft} ms`).toBe(frozen.col);
        // Moving again takes a fresh press.
        presses.down('button-0', action);
        expect(run.state.col).toBe(frozen.col);
        presses.up('button-0');
        presses.down('button-0', action);
        expect(run.state.col).toBe(frozen.col + (action === 'left' ? -1 : 1));
        presses.up('button-0');
      }
    }
  });

  it('never lowers for a ↓ held from the 3, 2, 1 count, and the held Space key lands nothing either', () => {
    const run = start();
    countingDown(run, 100);
    const presses = new CargoPresses(run);
    presses.down('button-3', 'soft');
    handleCargoKey(run, presses, undefined, key('Space'));
    frames(run, 0.2);
    expect(run.state.pause).toBe('none');
    expect(run.state.soft).toBe(false);
    expect(run.state.loads).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(run.state.soft).toBe(false);
  });

  it('takes one accessibility step: one slide with no repeats, and one row lowered by ↓', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    presses.step('button-0', 'left');
    expect(run.state.col).toBe(3);
    expect(presses.holding('button-0')).toBe(false);
    vi.advanceTimersByTime(DAS_MS + 4 * ARR_MS);
    expect(run.state.col).toBe(3);
    expect(softStepMs(false)).toBeGreaterThan(SOFT_MS);
    expect(softStepMs(false)).toBeLessThan(2 * SOFT_MS);
    expect(softStepMs(true)).toBeGreaterThan(HELPER_SOFT_MS);
    expect(softStepMs(true)).toBeLessThan(2 * HELPER_SOFT_MS);
    for (const helper of [false, true]) {
      const r = start();
      r.configure({ active: true, helper });
      roomy(r);
      frames(r, FRAME);
      const p = new CargoPresses(r), row = r.state.row;
      p.step('button-3', 'soft');
      expect(r.state.soft).toBe(true);
      // Frames and the timer run together, one drawn frame at a time.
      for (let t = 0; t < 400; t += 1000 / 60) {
        r.step(FRAME);
        vi.advanceTimersByTime(1000 / 60);
      }
      expect(r.state.soft).toBe(false);
      expect(r.state.row, `helper ${helper}`).toBe(row + 1);
    }
  });

  it('lets go of everything on releaseAll, and presses nothing while the round is paused', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    presses.down('button-0', 'left');
    presses.down('button-3', 'soft');
    presses.releaseAll();
    expect(run.state.soft).toBe(false);
    expect(presses.holding('button-0')).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(run.state.col).toBe(3);
    run.configure({ active: false, helper: false });
    presses.down('button-0', 'left');
    expect(presses.holding('button-0')).toBe(false);
    expect(run.state.col).toBe(3);
  });
});

/** A keyboard event as the browser sends it. */
function key(code: string, type: 'keydown' | 'keyup' = 'keydown', over: Partial<Omit<KeyboardEvent, 'target'>> & { target?: unknown } = {}) {
  const chars: Record<string, string> = { Space: ' ', Enter: 'Enter', NumpadEnter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift', Escape: 'Escape' };
  const e = {
    type, code, key: chars[code] ?? (code.startsWith('Key') ? code.slice(3).toLowerCase() : code), repeat: false, ctrlKey: false, metaKey: false, altKey: false,
    prevented: false, target: null as unknown, preventDefault() { this.prevented = true; }, ...over,
  };
  return e;
}

describe('the web keyboard', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('reads every key the spec lists, by code or by character', () => {
    const read = (code: string) => cargoKey(key(code));
    expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyX', 'ArrowDown', 'Space', 'KeyH', 'KeyC', 'ShiftLeft', 'ShiftRight', 'KeyP', 'Escape', 'Enter', 'NumpadEnter'].map(read))
      .toEqual(['left', 'right', 'rotate', 'rotate', 'soft', 'space', 'hold', 'hold', 'hold', 'hold', 'pause', 'pause', 'enter', 'enter']);
    expect(['x', 'X', 'h', 'H', 'c', 'C', 'p', 'P', 'Shift', ' ', 'Escape'].map((k) => cargoKey({ code: '', key: k })))
      .toEqual(['rotate', 'rotate', 'hold', 'hold', 'hold', 'hold', 'pause', 'pause', 'hold', 'space', 'pause']);
    expect(cargoKey(key('KeyA'))).toBeNull();
    expect(cargoKey(key('Tab'))).toBeNull();
  });

  it('plays every key during play', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    const onPause = vi.fn();
    const press = (code: string, over = {}) => {
      const down = key(code, 'keydown', over), up = key(code, 'keyup');
      expect(handleCargoKey(run, presses, onPause, down)).toBe(true);
      expect(down.prevented).toBe(true);
      handleCargoKey(run, presses, onPause, up);
    };
    press('ArrowLeft');
    expect(run.state.col).toBe(3);
    press('ArrowRight');
    press('ArrowRight');
    expect(run.state.col).toBe(5);
    press('ArrowUp');
    expect(run.state.piece.turn).toBe(1);
    press('KeyX');
    expect(run.state.piece.turn).toBe(2);
    handleCargoKey(run, presses, onPause, key('ArrowDown'));
    expect(run.state.soft).toBe(true);
    handleCargoKey(run, presses, onPause, key('ArrowDown', 'keyup'));
    expect(run.state.soft).toBe(false);
    // Enter does nothing during play.
    const before = run.state;
    press('Enter');
    expect(run.state).toBe(before);
    for (const code of ['KeyH', 'KeyC', 'ShiftLeft']) {
      const fresh = start();
      handleCargoKey(fresh, new CargoPresses(fresh), onPause, key(code));
      expect(fresh.state.holdUsed, code).toBe(true);
    }
    press('Space');
    expect(run.state.loads).toBe(1);
    expect(onPause).not.toHaveBeenCalled();
    press('KeyP');
    press('Escape');
    expect(onPause).toHaveBeenCalledTimes(2);
  });

  it('holds ArrowLeft on the DAS and ARR clock, ignoring the keyboard\'s own repeats', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    handleCargoKey(run, presses, undefined, key('ArrowLeft'));
    expect(run.state.col).toBe(3);
    // The keyboard repeats every 33 ms: none of it counts.
    for (let i = 0; i < 5; i++) handleCargoKey(run, presses, undefined, key('ArrowLeft', 'keydown', { repeat: true }));
    expect(run.state.col).toBe(3);
    vi.advanceTimersByTime(DAS_MS);
    expect(run.state.col).toBe(2);
    vi.advanceTimersByTime(ARR_MS);
    expect(run.state.col).toBe(1);
    handleCargoKey(run, presses, undefined, key('ArrowLeft', 'keyup'));
    vi.advanceTimersByTime(4 * ARR_MS);
    expect(run.state.col).toBe(1);
  });

  it('only wakes on Space or Enter while the round waits for Continue, and never lands on the waking press', () => {
    for (const code of ['Space', 'Enter', 'NumpadEnter']) {
      const run = start();
      frames(run, 0.5);
      run.configure({ active: false, helper: false });
      run.configure({ active: true, helper: false });
      expect(run.currentHud.waiting).toBe('pause');
      const presses = new CargoPresses(run);
      // Arrow keys, X, the Deck and ↓ do nothing while it waits.
      const frozen = run.state;
      for (const other of ['ArrowLeft', 'ArrowUp', 'KeyX', 'ArrowDown', 'KeyH']) {
        handleCargoKey(run, presses, undefined, key(other));
        handleCargoKey(run, presses, undefined, key(other, 'keyup'));
      }
      expect(run.state).toBe(frozen);
      handleCargoKey(run, presses, undefined, key(code));
      expect(run.state.pause).toBe('count');
      expect(run.state.loads).toBe(0);
      // A Space still held through the 3, 2, 1 count only repeats: nothing lands, before or after it.
      for (let i = 0; i < 60; i++) {
        handleCargoKey(run, presses, undefined, key(code, 'keydown', { repeat: true }));
        frames(run, 0.05);
      }
      expect(run.state.pause).toBe('none');
      expect(run.state.loads).toBe(0);
      handleCargoKey(run, presses, undefined, key(code, 'keyup'));
      expect(run.state.loads).toBe(0);
    }
  });

  it('wakes after a Big Wave Rescue on Space without landing, and the next Space lands', () => {
    const run = start();
    const board = holdOf(...Array(12).fill('########.'));
    set(run, { board, piece: { ...run.state.piece, bundle: 3, turn: 0 }, row: spawnRow({ bundle: 3 }), col: SPAWN_COL });
    run.press('drop');
    frames(run, 2);
    expect(run.currentHud.waiting).toBe('rescue');
    const presses = new CargoPresses(run);
    const loads = run.state.loads;
    handleCargoKey(run, presses, undefined, key('Space'));
    expect(run.state.phase).toBe('play');
    expect(run.state.loads).toBe(loads);
    handleCargoKey(run, presses, undefined, key('Space', 'keyup'));
    handleCargoKey(run, presses, undefined, key('Space'));
    expect(run.state.loads).toBe(loads + 1);
  });

  /** A focused element that matches only the given selector, as `closest` finds it. */
  const focused = (selector: string | null) => ({ closest: (s: string) => (s === selector ? {} : null) });

  it('leaves keys typed into a text field, Space and Enter on a focused control, and browser shortcuts alone', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    for (const code of ['Space', 'ArrowLeft', 'KeyP']) {
      const typed = key(code, 'keydown', { target: focused(TEXT_FIELDS) });
      expect(handleCargoKey(run, presses, undefined, typed), code).toBe(false);
      expect(typed.prevented).toBe(false);
    }
    // Space and Enter on a focused control are that control's; the arrows still play.
    for (const code of ['Space', 'Enter']) expect(handleCargoKey(run, presses, undefined, key(code, 'keydown', { target: focused(BUTTONS) }))).toBe(false);
    expect(handleCargoKey(run, presses, undefined, key('ArrowLeft', 'keydown', { target: focused(BUTTONS) }))).toBe(true);
    handleCargoKey(run, presses, undefined, key('ArrowLeft', 'keyup'));
    expect(run.state.col).toBe(3);
    // The play area is the board's own surface, so it is left out of the controls.
    expect(BUTTONS).toContain('[role="button"]:not([data-testid="cargo3d-touch"])');
    expect(handleCargoKey(run, presses, undefined, key('Space', 'keydown', { target: focused(null) }))).toBe(true);
    expect(run.state.loads).toBe(1);
    for (const mod of ['ctrlKey', 'metaKey', 'altKey']) expect(handleCargoKey(run, presses, undefined, key('KeyP', 'keydown', { [mod]: true }))).toBe(false);
    expect(handleCargoKey(run, presses, undefined, key('KeyA'))).toBe(false);
  });

  it('lets go of a held key on its keyup even after focus moved into a text field', () => {
    const run = start();
    roomy(run);
    const presses = new CargoPresses(run);
    handleCargoKey(run, presses, undefined, key('ArrowLeft'));
    handleCargoKey(run, presses, undefined, key('ArrowDown'));
    expect(run.state.soft).toBe(true);
    for (const code of ['ArrowLeft', 'ArrowDown']) expect(handleCargoKey(run, presses, undefined, key(code, 'keyup', { target: focused(TEXT_FIELDS) }))).toBe(true);
    expect(run.state.soft).toBe(false);
    vi.advanceTimersByTime(DAS_MS + 4 * ARR_MS);
    expect(run.state.col).toBe(3);
    // A keyup for a key the game is not holding is left to the page.
    expect(handleCargoKey(run, presses, undefined, key('Space', 'keyup'))).toBe(false);
  });

  it('works in Free Play too', () => {
    const run = start('endless');
    const presses = new CargoPresses(run);
    handleCargoKey(run, presses, undefined, key('Space'));
    expect(run.state.loads).toBe(1);
  });
});
