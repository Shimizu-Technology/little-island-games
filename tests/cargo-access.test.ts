/**
 * CC1.15 (#263): every way to play the 3D Canoe Cargo, on the real round (play/controller.ts) and the
 * pure layout. What VoiceOver hears in Number Voyage, the six worlds and Free Play, and that it never
 * floods; Helper's words; every screen in the issue, both ways up, with "Show buttons" off and on;
 * larger text up to 2×; Reduce Motion's keep and remove lists; and no way to reach the network.
 * Worlds are switched on with this test's own set; this file empties the exported CARGO_3D as it loads.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { cargoLevel, cargoLevels } from '../src/arcade/games/canoe-cargo/engine';
import { cargoDone, highWater, spawnRow, type CargoParcel, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { planBundle, sightOf } from '../src/arcade/games/canoe-cargo/cargo/bot';
import { bundles } from '../src/arcade/games/canoe-cargo/cargo/bundles';
import { voyageSum } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { DARE_ROWS } from '../src/arcade/games/canoe-cargo/cargo/prove';
import { BREATH_MS, CLEAR_MS, COLS, ROWS, SPAWN_COL } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { cargoRowPreview } from '../src/arcade/games/canoe-cargo/cargo/voyage';
import { CARGO_3D, cargo3DLevel, cargoScoredSeed, type Cargo3DLevel } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun, wakeable } from '../src/arcade/games/canoe-cargo/play/controller';
import { amberGlow } from '../src/arcade/games/canoe-cargo/play/effects';
import {
  CARD_LABEL,
  EDGE,
  FINISH_H,
  finishPlace,
  HINT_ROOM,
  HINT_TEXT,
  hintHeight,
  hintPlace,
  HUD,
  hudFit,
  hudPillHeight,
  hudRoom,
  PROMPT,
  promptWidth,
  textWidth,
  wrapLines,
  type HudPill,
} from '../src/arcade/games/canoe-cargo/play/layout';
import { harborFrame, type CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import { CARGO_FREE_PLAY_HELPER, CARGO_HELPER, CARGO_HELPER_2D, CARGO_HINT, cardBundle, cargoHelperFor, PAUSE_CONTINUE, RESCUE_CONTINUE, rowsLabel, surfaceLabel, TIDE_ROOM, VOYAGE_HELPER } from '../src/arcade/games/canoe-cargo/play/words';
import { bundleWords, CARGO_ACTIONS, columnOf, HIGH_WORDS, REPEAT_SECONDS, SETTLE_SECONDS } from '../src/arcade/games/canoe-cargo/play/voice';
import { harborFraming, type HarborFraming, type Rect } from '../src/arcade/games/canoe-cargo/three/view';
import { holdOf, idx } from './helpers/cargo';
import { restoreCargoSwitch } from './helpers/cargo-switch';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
afterAll(restoreCargoSwitch);
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));

const ALL_ON = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const);
const level = (id: string) => cargo3DLevel(cargoLevel(id as never), ALL_ON)!;
const FRAME = 1 / 60;
const MAST = bundles.findIndex((b) => b.id === 'canoe-mast');
const TWIN = bundles.findIndex((b) => b.id === 'twin-crate');
const SQUARE = bundles.findIndex((b) => b.id === 'lashed-square');

function start(l: Cargo3DLevel | 'endless', o: { helper?: boolean; reader?: boolean; entropy?: number } = {}) {
  const said: string[] = [];
  const run = new CargoRun(l, cargoScoredSeed(l, o.entropy ?? 3), o.helper ?? false);
  const configure = (active: boolean, reader = o.reader ?? true, helper = o.helper ?? false) =>
    run.configure({ active, helper, onSay: reader ? (w) => said.push(w) : null });
  configure(true);
  return { run, said, configure };
}
const frames = (run: CargoRun, n: number) => {
  for (let i = 0; i < n; i++) run.step(FRAME);
};
const settle = (run: CargoRun) => frames(run, Math.ceil(SETTLE_SECONDS / FRAME) + 1);
const set = (run: CargoRun, s: Partial<CargoState>) => {
  run.state = { ...run.state, ...s };
};
const hardDrop = (run: CargoRun) => run.press('drop');
/** Runs the breath or clear beat out to the next bundle in play. */
const toNext = (run: CargoRun) => {
  for (let i = 0; i < 400 && run.state.phase !== 'play' && !cargoDone(run.state) && !wakeable(run.state); i++) run.step(FRAME);
};
const all = (said: string[]) => said.join(' | ');

/** A Number Voyage hold whose bottom row has seven parcels worth `total` between them, with columns 7 and 8 open. */
function voyageRow(total: number): (CargoParcel | null)[] {
  const board: (CargoParcel | null)[] = Array(COLS * ROWS).fill(null);
  const values = Array(7).fill(1);
  for (let left = total - 7, i = 0; left > 0; i = (i + 1) % 7) {
    const add = Math.min(2, left, 3 - values[i]);
    values[i] += add;
    left -= add;
  }
  values.forEach((v, c) => (board[idx(ROWS - 1, c)] = { kind: 'fish', value: v, stuck: false }));
  return board;
}
/** A mast standing over a well of `depth` full rows (every column but the last), ready to send them all. */
function mastOverWell(run: CargoRun, depth: number, extra: Partial<CargoState> = {}) {
  const board = holdOf(...Array(depth).fill('########.'));
  set(run, { board, high: highWater(board), piece: { ...run.state.piece, bundle: MAST, turn: 1 }, row: 0, col: 6, phase: 'play', ...extra });
}
/** A hold full to row 2, so the next lock fills it. */
function nearlyFull(run: CargoRun) {
  const board = holdOf(...Array(12).fill('########.'));
  set(run, { board, high: true, piece: { ...run.state.piece, bundle: SQUARE, turn: 0 }, row: spawnRow({ bundle: SQUARE }), col: SPAWN_COL });
}

/** Plays a round to its end as the planning bot would, through the run's own presses. */
function botFinish(run: CargoRun, limit = 3000) {
  const l = run.level, dare = l === 'endless' ? undefined : DARE_ROWS[l.id as keyof typeof DARE_ROWS];
  for (let n = 0; n < limit && !cargoDone(run.state); n++) {
    if (wakeable(run.state)) run.wake();
    else if (run.state.pause === 'none' && run.state.phase === 'play') {
      const token = run.state.token;
      for (const a of planBundle(sightOf(run.state), { rows: dare })) {
        if (run.state.token !== token && a !== 'hold') break;
        if (a === 'hold') run.deck();
        else if (a === 'continue') run.wake();
        else run.press(a);
      }
      if (run.state.phase === 'play' && run.state.token === token) run.press('drop');
    }
    toNext(run);
    while (run.state.phase === 'sail' || run.state.phase === 'settle') run.step(FRAME);
  }
}

describe('VoiceOver in Number Voyage (story 32)', () => {
  const learn = level('learn-3');
  it('says the sum, the bundle with its parcel value, its column and the rows it touches as the round starts', () => {
    const { run, said } = start(learn);
    frames(run, 1);
    const s = run.state, sum = voyageSum(s.level);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain(`Make rows that add up to ${sum}.`);
    expect(said[0]).toContain(`${bundles[s.piece.bundle].name}, ${bundles[s.piece.bundle].cells.length} parcels of ${s.piece.value}.`);
    expect(said[0]).toContain(`Column ${columnOf(s)} of 9.`);
    expect(said[0]).toContain(rowsLabel(cargoRowPreview(s), sum));
  });

  it('says the column and every live row total and the spaces left once the bundle stays put, never on each move', () => {
    const { run, said } = start(learn);
    frames(run, 1);
    said.length = 0;
    const sum = voyageSum(run.state.level);
    set(run, { board: voyageRow(sum - 3), piece: { bundle: TWIN, turn: 0, kind: 'fish', value: 1 }, col: 2, row: spawnRow({ bundle: TWIN }) });
    for (let i = 0; i < 5; i++) {
      run.press('right');
      frames(run, 2);
    }
    // Five slides in a tenth of a second: not one word yet.
    expect(said).toEqual([]);
    settle(run);
    expect(said).toHaveLength(1);
    const s = run.state, rows = cargoRowPreview(s);
    expect(columnOf(s)).toBe(8);
    expect(said[0]).toBe(`Column 8 of 9. ${rowsLabel(rows, voyageSum(s.level))}`);
    // The bundle would fill the bottom row one short of the sum: said as a miss with its one canoe.
    expect(said[0]).toContain(`This bundle fills 1 row. Row 1: ${sum - 1}, not ${sum}, 1 canoe.`);
    // Staying put says nothing more.
    frames(run, 120);
    expect(said).toHaveLength(1);
    // One column left the bundle lands on the row instead, so the row it would touch is said with its total so far and the spaces left.
    run.press('left');
    settle(run);
    expect(said[1]).toContain('Column 7 of 9. This bundle fills no row yet.');
    expect(said[1]).toMatch(/Row 1: 2 so far, 7 spaces left\./);
  });

  it('says a turn, and says the place again when the wall refuses a slide', () => {
    const { run, said } = start(learn);
    frames(run, 1);
    said.length = 0;
    set(run, { piece: { ...run.state.piece, bundle: TWIN, turn: 0 }, col: 0 });
    run.press('rotate');
    settle(run);
    expect(said.at(-1)).toMatch(/^Turned\. Column \d of 9\./);
    run.press('left');
    run.press('left');
    run.press('left');
    settle(run);
    expect(said.at(-1)).toMatch(/^Column 1 of 9\./);
  });

  it('says what the Deck holds and the bundle now in play, with its value and place', () => {
    const { run, said } = start(learn);
    frames(run, 1);
    said.length = 0;
    const first = run.state.piece, next = run.state.next[0];
    run.deck();
    expect(said).toHaveLength(1);
    // The tucked bundle's parcel value is said, the same words the Deck card's own label uses.
    expect(said[0]).toContain(`Deck holds the ${bundles[first.bundle].name}, parcels of ${first.value}.`);
    expect(said[0]).toContain(`Deck holds the ${cardBundle(bundles[first.bundle].name, first.value)}.`);
    expect(said[0]).toContain(`Now: ${bundleWords(next, true)}`);
    expect(said[0]).toContain(`Column ${columnOf(run.state)} of 9.`);
  });

  it('says the row sent, the bonus canoe for making the sum, and the canoes so far', () => {
    const { run, said } = start(learn);
    frames(run, 1);
    const sum = voyageSum(run.state.level);
    set(run, { board: voyageRow(sum - 2), piece: { bundle: TWIN, turn: 0, kind: 'fish', value: 1 }, col: 7, row: spawnRow({ bundle: TWIN }) });
    said.length = 0;
    hardDrop(run);
    expect(said.join(' ')).toContain(`A row sailed! 2 canoes sailed. 1 bonus for making ${sum}. 2 of ${learn.target} canoes.`);
  });

  it('says "Tide makes room!" when the hold fills, with no hearts, and names the next bundle once Continue wakes it', () => {
    const { run, said } = start(learn);
    frames(run, 1);
    nearlyFull(run);
    said.length = 0;
    hardDrop(run);
    toNext(run);
    expect(wakeable(run.state)).toBe(true);
    expect(said.join(' ')).toContain(`${TIDE_ROOM} The top rows washed away.`);
    expect(said.join(' ')).not.toMatch(/heart/i);
    said.length = 0;
    run.wake();
    expect(said[0]).toContain(bundleWords(run.state.piece, true));
  });

  it('plays every Number Voyage level to the end, saying every clear and the result, never two moves in one breath', () => {
    for (let n = 1; n <= 8; n++) {
      const l = level(`learn-${n}`);
      const { run, said } = start(l);
      botFinish(run);
      expect(run.state.phase, l.id).toBe('cleared');
      expect(all(said), l.id).toContain(`Make rows that add up to ${voyageSum(l.id)}.`);
      expect(said.filter((w) => /canoes? sailed\./.test(w)).length, l.id).toBeGreaterThan(0);
      expect(said.at(-1), l.id).toMatch(/^Level cleared! \d stars?\./);
    }
  });
});

describe('VoiceOver in Worlds 1 to 6 and Free Play', () => {
  it('names each bundle and its column as it comes in, and says a slide or turn once the bundle stays put', () => {
    const { run, said } = start(level('w2-3'));
    frames(run, 1);
    expect(said[0]).toBe(`${bundleWords(run.state.piece, false)} Column ${columnOf(run.state)} of 9.`);
    said.length = 0;
    run.press('right');
    run.press('rotate');
    // A falling bundle that only drops a row says nothing.
    frames(run, 3);
    expect(said).toEqual([]);
    settle(run);
    expect(said).toEqual([`Turned. Column ${columnOf(run.state)} of 9.`]);
    said.length = 0;
    hardDrop(run);
    toNext(run);
    expect(said.at(-1)).toBe(`${bundleWords(run.state.piece, false)} Column ${columnOf(run.state)} of 9.`);
  });

  it('says "Double Sail", "Triple Sail" and "Full Voyage" with the canoes sent and a streak', () => {
    const cases = [[1, 'A row sailed!'], [2, 'Double Sail!'], [3, 'Triple Sail!'], [4, 'Full Voyage!']] as const;
    for (const [depth, words] of cases) {
      const l = level('w3-2');
      const { run, said } = start(l);
      frames(run, 1);
      mastOverWell(run, depth, { combo: 1, canoes: 2 });
      said.length = 0;
      hardDrop(run);
      expect(said[0], words).toBe(`${words} ${depth} ${depth === 1 ? 'canoe' : 'canoes'} sailed. Streak of 2. ${Math.min(l.target, 2 + depth)} of ${l.target} canoes.`);
    }
    // Free Play has no target, so no canoes so far.
    const { run, said } = start('endless');
    frames(run, 1);
    mastOverWell(run, 2);
    said.length = 0;
    hardDrop(run);
    expect(said[0]).toBe('Double Sail! 2 canoes sailed.');
  });

  it('warns of high water once in 2.5 s, however often the cargo crosses the line', () => {
    const { run, said } = start(level('w4-1'));
    frames(run, 1);
    said.length = 0;
    for (let i = 0; i < 3; i++) {
      set(run, { high: false });
      set(run, { board: holdOf(...Array(11).fill('#.#.#.#.#')), piece: { ...run.state.piece, bundle: SQUARE, turn: 0 }, col: 1, row: spawnRow({ bundle: SQUARE }) });
      hardDrop(run);
      toNext(run);
    }
    expect(said.filter((w) => w.includes(HIGH_WORDS))).toHaveLength(1);
    frames(run, Math.ceil(REPEAT_SECONDS / FRAME));
    if (wakeable(run.state)) run.wake();
    toNext(run);
    set(run, { high: false, phase: 'play' });
    set(run, { board: holdOf(...Array(11).fill('#.#.#.#.#')), piece: { ...run.state.piece, bundle: SQUARE, turn: 0 }, col: 1, row: spawnRow({ bundle: SQUARE }) });
    hardDrop(run);
    expect(said.filter((w) => w.includes(HIGH_WORDS))).toHaveLength(2);
  });

  it('says a Big Wave Rescue with the hearts left, down to the last, then the result', () => {
    for (const l of [level('w1-4'), level('w6-8')]) {
      const { run, said } = start(l);
      frames(run, 1);
      for (const left of [2, 1]) {
        nearlyFull(run);
        said.length = 0;
        hardDrop(run);
        toNext(run);
        expect(said.join(' '), `${l.id} ${left}`).toContain(`Big Wave Rescue! The top rows washed away. ${left} ${left === 1 ? 'heart' : 'hearts'} left.`);
        run.wake();
      }
      nearlyFull(run);
      said.length = 0;
      hardDrop(run);
      toNext(run);
      frames(run, 80);
      expect(said.join(' '), l.id).toContain('Out of hearts.');
      expect(said.at(-1), l.id).toMatch(/^Out of hearts\. .*Try again!$/);
    }
  });

  it('says Free Play\'s finish with its score, and every world\'s cleared result with its stars', () => {
    const { run, said } = start('endless');
    frames(run, 1);
    mastOverWell(run, 2);
    hardDrop(run);
    toNext(run);
    run.finish();
    frames(run, 80);
    expect(said.at(-1)).toMatch(new RegExp(`^Free Play finished\\. Score ${run.state.score}\\.`));
    for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']) {
      const r = start(level(`${w}-2`));
      botFinish(r.run);
      expect(r.run.state.phase, w).toBe('cleared');
      expect(r.said.at(-1), w).toMatch(/^Level cleared! [123] stars?\./);
    }
  });

  it('says nothing at all while no screen reader is on, and starts with the bundle in play when one is turned on mid-round', () => {
    const { run, said, configure } = start(level('w1-1'), { reader: false });
    frames(run, 30);
    run.press('left');
    settle(run);
    hardDrop(run);
    toNext(run);
    expect(said).toEqual([]);
    configure(true, true);
    frames(run, 1);
    expect(said[0]).toBe(`${bundleWords(run.state.piece, false)} Column ${columnOf(run.state)} of 9.`);
  });
});

describe('Helper\'s words on the start card and the Pause sheet', () => {
  it('match the issue word for word in the worlds and Number Voyage, and promise no stars in Free Play', () => {
    expect(CARGO_HELPER).toBe('Five hearts, slower falling, extra landing time and gentler tides. Same stars.');
    expect(VOYAGE_HELPER).toBe('Highlights a helpful spot. Same stars.');
    for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']) expect(cargoHelperFor(cargoLevel(`${w}-4` as never), ALL_ON), w).toBe(CARGO_HELPER);
    for (let n = 1; n <= 8; n++) expect(cargoHelperFor(cargoLevel(`learn-${n}` as never), ALL_ON)).toBe(VOYAGE_HELPER);
    expect(cargoHelperFor('endless', ALL_ON)).toBe(CARGO_FREE_PLAY_HELPER);
    expect(CARGO_FREE_PLAY_HELPER).not.toMatch(/same stars/i);
    // With the switch empty, every level keeps today's words.
    expect(CARGO_3D.size).toBe(0);
    for (const level of [...cargoLevels, 'endless' as const]) expect(cargoHelperFor(level)).toBe(CARGO_HELPER_2D);
  });
});

describe('the custom actions VoiceOver offers on the play area', () => {
  it('are Left, Right, Turn, Drop and Deck, as the buttons and the card name them, in that order', () => {
    expect(CARGO_ACTIONS.map((a) => a.label).join(' ')).toBe('Left Right Turn Drop Deck');
  });

  it('are what the play area tells a reader to use, with no touch move it would swallow; a browser has only the touch moves', () => {
    for (const [endless, sum] of [[false, null], [true, null], [false, 12]] as const) {
      for (const os of ['ios', 'android']) {
        const said = surfaceLabel(endless, sum, os);
        expect(said).toContain('Double tap to turn the bundle.');
        // A double tap turns it, so Turn needs no second mention.
        for (const { name, label } of CARGO_ACTIONS) if (name !== 'rotate') expect(said).toMatch(new RegExp(`\\b${label}\\b`));
        expect(said).not.toMatch(/drag|flick|pull/i);
        // Android's reader lists the other moves in a menu; only iOS steps through them with a swipe.
        expect(/Swipe up or down/.test(said)).toBe(os === 'ios');
        expect(/actions menu/.test(said)).toBe(os === 'android');
      }
      expect(surfaceLabel(endless, sum, 'web')).toMatch(/Tap to turn the bundle\. Drag sideways/);
      // Waiting for Continue, a double tap only wakes the round, and during the count nothing moves.
      expect(surfaceLabel(endless, sum, 'ios', 'tap')).toMatch(/\. Double tap to keep packing\.$/);
      expect(surfaceLabel(endless, sum, 'web', 'tap')).toMatch(/\. Tap to keep packing\.$/);
      expect(surfaceLabel(endless, sum, 'ios', 'count')).toMatch(/\. Get ready\.$/);
    }
    expect(surfaceLabel(false, 12)).toContain('Make rows that add up to 12.');
  });
});

/** The issue's screens, as the board gets them: the whole screen, and the arena inside the safe areas. */
const SCREENS: readonly (readonly [number, number])[] = [
  [375, 667], [375, 647], [390, 844], [390, 763], [430, 932], [430, 839],
  [744, 1133], [744, 1089], [1133, 744], [1133, 700],
  [844, 390], [726, 369], [667, 375],
];
const MODES = ['normal', 'endless', 'number-voyage'] as const;
const framings = () => SCREENS.flatMap(([w, h]) => MODES.flatMap((mode) => [false, true].map((buttons) => harborFraming(w, h, { top: 0, bottom: 0, left: 0, right: 0 }, 48, buttons, mode))));
const label = (f: HarborFraming) => `${f.width}x${f.height} ${f.mode} buttons ${f.showButtons ? 'on' : 'off'}`;
const inside = (r: Rect, f: HarborFraming) => r.x >= -0.01 && r.y >= -0.01 && r.x + r.width <= f.width + 0.01 && r.y + r.height <= f.height + 0.01;
const apart = (a: Rect, b: Rect) => a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01 || b.y + b.height <= a.y + 0.01;

describe('every screen in the issue, both ways up, with "Show buttons" off and on', () => {
  it('fits the hold, the docks, the buttons and the row sums inside the screen, none of them over the hold', () => {
    for (const f of framings()) {
      const name = label(f);
      expect(inside(f.hold, f), name).toBe(true);
      // Square cells: 9 across, 14 down. The smallest anywhere is the compact phone held sideways.
      expect(f.hold.width / 9, name).toBeCloseTo(f.cell, 3);
      expect(f.cell, name).toBeGreaterThanOrEqual(21);
      for (const item of f.items) {
        expect(inside(item.rect, f), `${name} ${item.id}`).toBe(true);
        expect(apart(item.rect, f.hold), `${name} ${item.id}`).toBe(true);
      }
      if (f.buttonBar) {
        expect(inside(f.buttonBar, f), name).toBe(true);
        expect(apart(f.buttonBar, f.hold), name).toBe(true);
      }
      expect(!!f.buttonBar || f.items.some((i) => i.id === 'buttons'), name).toBe(f.showButtons);
      if (f.mode === 'number-voyage') {
        if (f.orientation === 'portrait') {
          // The fixed 44 pt band right under the hold.
          expect(f.sumBand!.height, name).toBe(44);
          expect(f.sumBand!.y, name).toBeGreaterThanOrEqual(f.hold.y + f.hold.height - 0.01);
          if (f.buttonBar) expect(apart(f.sumBand!, f.buttonBar), name).toBe(true);
        } else {
          // Landscape: the sum card sits in the right dock, beside the hold, taking nothing from it.
          const sums = f.items.find((i) => i.id === 'sums')!.rect;
          expect(sums.x, name).toBeGreaterThanOrEqual(f.hold.x + f.hold.width);
          const normal = harborFraming(f.width, f.height, { top: 0, bottom: 0, left: 0, right: 0 }, 48, f.showButtons, 'normal');
          expect(f.cell, name).toBe(normal.cell);
        }
      }
    }
  });
});

/** The widest each pill gets: the most canoes, five hearts, the score cap and Number Voyage's largest sum. */
const WIDEST = (f: HarborFraming): HudPill[] => [
  ...(f.mode === 'endless' ? [] : [{ big: '17/17', small: 'CANOES' }]),
  ...(f.mode === 'number-voyage' ? (f.orientation === 'portrait' ? [{ small: 'MAKE', big: '21' }] : []) : [{ hearts: 5 }]),
  { big: '★ 99999999' },
];
const TYPICAL = (f: HarborFraming): HudPill[] => [
  ...(f.mode === 'endless' ? [] : [{ big: '4/8', small: 'CANOES' }]),
  ...(f.mode === 'number-voyage' ? (f.orientation === 'portrait' ? [{ small: 'MAKE', big: '12' }] : []) : [{ hearts: 3 }]),
  { big: '★ 1240' },
];

describe('larger text, up to 2×', () => {
  it('keeps the slim bar between Back and Pause and above the Deck, Next and the hold, wrapping at its own size when it must', () => {
    let wrapped = 0, grown = 0;
    for (const f of framings()) {
      const room = hudRoom(f);
      for (const pills of [WIDEST(f), TYPICAL(f)]) {
        const fit = hudFit(f, pills);
        expect(fit.height, label(f)).toBeLessThanOrEqual(room.height);
        expect(fit.rows, label(f)).toBeLessThanOrEqual(2);
        if (fit.rows > 1) {
          wrapped++;
          expect(fit.scale, label(f)).toBe(1);
        }
        if (fit.scale > 1) grown++;
        // Every single pill fits the bar's width at the size it is drawn.
        for (const p of pills) expect(textWidth(p.big ?? '', HUD.big * fit.scale), label(f)).toBeLessThan(room.width);
      }
      // Landscape always has one row at 1.2 times, whatever the pills say.
      if (f.orientation === 'landscape') expect(hudFit(f, WIDEST(f))).toEqual({ scale: 1.2, rows: 1, height: hudPillHeight(1.2) });
    }
    // The model is not idle: some phones in portrait wrap, and most screens still let the bar grow.
    expect(wrapped).toBeGreaterThan(0);
    expect(grown).toBeGreaterThan(wrapped);
  });

  it('wraps the hint and the prompt word by word, never in fewer lines than their width alone needs', () => {
    const size = 14, w = (t: string) => textWidth(t, size);
    // Two words that fit one line together stay on it, and one point narrower the second moves down.
    expect(wrapLines('Lift left', size, w('Lift left'))).toBe(1);
    expect(wrapLines('Lift left', size, w('Lift left') - 1)).toBe(2);
    // Three words where only one fits each line take three lines, where the width alone would count two.
    const room = w('Lift') * 1.9;
    expect(Math.ceil(w('Lift Lift Lift') / room)).toBe(2);
    expect(wrapLines('Lift Lift Lift', size, room)).toBe(3);
    // A word wider than the box on its own breaks across as many lines as it fills.
    expect(wrapLines('Outrigger', size, w('Outrigger') / 2)).toBe(2);
    for (const f of framings()) {
      const hint = hintPlace(f), inner = hint.width - 2 * HINT_TEXT.padX, big = HINT_TEXT.size * HINT_TEXT.scale;
      expect(wrapLines(CARGO_HINT, big, inner), label(f)).toBeGreaterThanOrEqual(Math.ceil(textWidth(CARGO_HINT, big) / inner));
      const p = promptWidth(f) - 2 * PROMPT.padX, text = PROMPT.text * PROMPT.scale;
      for (const t of [RESCUE_CONTINUE, PAUSE_CONTINUE]) expect(wrapLines(t, text, p), label(f)).toBeGreaterThanOrEqual(Math.ceil(textWidth(t, text) / p));
    }
  });

  it('keeps the first-bundle hint in its room and clear of Finish, or inside the hold\'s empty bottom', () => {
    for (const f of framings()) {
      const hint = hintPlace(f), h = hintHeight(CARGO_HINT, hint.width, hint.scale);
      // Under the button bar, beside Finish and in the side dock: tests/cargo-on-screen.test.tsx.
      if (f.showButtons || f.orientation === 'landscape' || hint.width < f.width / 1.5) continue;
      if (hint.top !== undefined) {
        expect(h, label(f)).toBeLessThanOrEqual(HINT_ROOM);
        expect(hint.top + h, label(f)).toBeLessThanOrEqual(f.height - EDGE);
        const finish = finishPlace(f);
        if (finish && f.orientation === 'portrait') expect(hint.top + h, label(f)).toBeLessThanOrEqual(finish.y);
      } else {
        // Inside the hold's bottom edge, growing upward: it stays inside the hold.
        expect(f.height - hint.bottom! - h, label(f)).toBeGreaterThanOrEqual(f.hold.y);
      }
    }
    expect(HINT_TEXT.scale).toBe(1.2);
  });

  it('keeps Continue and its words inside the prompt, the prompt between the side docks, and all of it on the screen', () => {
    for (const f of framings()) {
      const w = promptWidth(f), inner = w - 2 * PROMPT.padX;
      // The button's word at its largest, with its padding, fits the prompt.
      expect(textWidth('Continue', PROMPT.go * PROMPT.scale) + 2 * PROMPT.goPadX, label(f)).toBeLessThanOrEqual(inner);
      if (f.orientation === 'landscape') {
        const leftDock = Math.max(...f.items.filter((i) => i.rect.x < f.hold.x).map((i) => i.rect.x + i.rect.width));
        const rightDock = Math.min(...f.items.filter((i) => i.rect.x >= f.hold.x + f.hold.width).map((i) => i.rect.x));
        expect(f.width / 2 - w / 2, label(f)).toBeGreaterThanOrEqual(leftDock);
        expect(f.width / 2 + w / 2, label(f)).toBeLessThanOrEqual(rightDock);
      }
      // The tallest prompt: "Tide makes room!", the button, and the longer of the two lines under it, wrapped word by word, all at their largest.
      const line = Math.round(PROMPT.text * PROMPT.line) * PROMPT.scale;
      const lines = Math.max(wrapLines(RESCUE_CONTINUE, PROMPT.text * PROMPT.scale, inner), wrapLines(PAUSE_CONTINUE, PROMPT.text * PROMPT.scale, inner));
      const tall = 2 * PROMPT.padY + PROMPT.title * PROMPT.titleScale * 1.25 + PROMPT.gap + Math.max(PROMPT.goMin, PROMPT.go * PROMPT.scale * 1.3) + PROMPT.gap + lines * line;
      expect(tall, label(f)).toBeLessThanOrEqual(f.height - 48);
    }
  });

  it('keeps the Deck and Next labels on their line and every button\'s glyph inside its button', () => {
    expect(11 * 1.2 * 1.2).toBeLessThanOrEqual(CARD_LABEL);
    for (const f of framings()) {
      if (!f.buttonBar) continue;
      // The bar is at least 44 pt tall, and a glyph at its largest (24 × 1.2) with its line fits it.
      expect(f.buttonBar.height, label(f)).toBeGreaterThanOrEqual(44);
      expect(24 * 1.2 * 1.2, label(f)).toBeLessThanOrEqual(f.buttonBar.height);
    }
    expect(FINISH_H).toBeGreaterThanOrEqual(44);
  });
});

describe('Reduce Motion: what it keeps and what it removes', () => {
  const VIEW: CargoView = { width: 390, height: 797, overlayTop: 48, mode: 'normal', showButtons: false };
  it('keeps 1:1 play, instant hard drops, the 150 ms breath and the 340 ms clear, and the same rules on every frame', () => {
    const still = start(level('w2-2'), { reader: false }), moving = start(level('w2-2'), { reader: false });
    for (const r of [still, moving]) {
      frames(r.run, 1);
      mastOverWell(r.run, 2);
    }
    for (const r of [still, moving]) hardDrop(r.run);
    // The hard drop locks on the press itself.
    expect(still.run.state.loads).toBe(1);
    let clearMs = 0;
    for (let i = 0; i < 40; i++) {
      for (const [r, reduced] of [[still, true], [moving, false]] as const) {
        r.run.step(0.001 * 10);
        harborFrame(r.run, VIEW, reduced, 'sunhat');
      }
      if (still.run.state.phase === 'clear') clearMs += 10;
      expect(still.run.state).toEqual(moving.run.state);
    }
    expect(clearMs).toBe(CLEAR_MS - 10);
    // The breath after a lock that sends nothing.
    for (const r of [still, moving]) hardDrop(r.run);
    let breath = 0;
    while (still.run.state.phase === 'breath') {
      still.run.step(0.001);
      breath++;
    }
    expect(breath).toBe(BREATH_MS);
  });

  it('removes the hull dip, the high-water sway, the sea-foam drop column and every spray, and holds the amber line and lantern light steady', () => {
    const { run } = start(level('w5-3'), { reader: false });
    frames(run, 1);
    mastOverWell(run, 4);
    set(run, { board: run.state.board.map((p, i) => p ?? (i < 9 * 5 && i % 9 !== 8 && i > 9 * 3 ? { kind: 'fish', value: 1, stuck: false } : null)) });
    set(run, { high: highWater(run.state.board) });
    hardDrop(run);
    const moving: number[] = [], amber = new Set<number>(), landing = new Set<string>();
    let movingSpray = 0, movingColumn = 0;
    for (let i = 0; i < 30; i++) {
      run.step(FRAME);
      const still = harborFrame(run, VIEW, true, 'sunhat'), live = harborFrame(run, VIEW, false, 'sunhat');
      expect(still.hull).toBe(0);
      expect(still.dropColumn).toBeNull();
      expect(still.spray).toEqual([]);
      moving.push(live.hull ?? 0);
      movingSpray += live.spray?.length ?? 0;
      movingColumn += live.dropColumn ? 1 : 0;
      if (still.highWater) amber.add(still.amber ?? 0);
      landing.add(JSON.stringify(still.landing));
    }
    expect(moving.some((h) => h !== 0)).toBe(true);
    expect(movingSpray).toBeGreaterThan(0);
    expect(movingColumn).toBeGreaterThan(0);
    // The amber gunwale line holds one strength, and the lantern light only moves when the bundle does.
    for (const t of [0, 0.4, 0.9, 1.7]) expect(amberGlow(t, true)).toBe(amberGlow(0, true));
    expect(amber.size).toBeLessThanOrEqual(1);
    expect(landing.size).toBeLessThanOrEqual(2);
  });
});

/** Every source file under `dir`. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('offline play', () => {
  it('has no way to reach the network anywhere in the 3D canoe hold or the shared 3D kit', () => {
    const files = [...sources('src/arcade/games/canoe-cargo'), ...sources('src/arcade/kit3d')];
    expect(files.length).toBeGreaterThan(40);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|https?:\/\/|navigator\.onLine|expo-network|NetInfo/);
    }
  });
});
