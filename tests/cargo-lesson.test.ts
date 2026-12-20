/**
 * CC1.16 (issue #264): the "Show me" lessons are rounds of the real 3D game. Each plays a real level with a seed the
 * planning bot proved for it, through the board's own round (play/controller.ts) and its touch binding, on the pure
 * rules. These tests follow each lesson millisecond by millisecond and check what the child sees: the arcade's
 * bundle slid into a gap, a tap that turns the next one, the lantern light on the last space, and a full row sent
 * with its canoe; Number Voyage's live row totals as the bundle slides, and a matching row sailing two canoes.
 */
import { describe, expect, it } from 'vitest';
import { bundles, landingCells } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { openingGap, voyageSum } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { COLS, ROWS } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { cargoRowPreview } from '../src/arcade/games/canoe-cargo/cargo/voyage';
import { CargoEffects, PAIR_SECONDS, SAIL_SECONDS } from '../src/arcade/games/canoe-cargo/play/effects';
import { CARGO_LESSON, CargoLessonRound, VOYAGE_LESSON, VOYAGE_LESSONS, middleColumn, type CargoLessonScript } from '../src/arcade/games/canoe-cargo/play/lesson';
import { rowPast, rowWords } from '../src/arcade/games/canoe-cargo/play/words';

const FRAME = 1 / 60;
const name = (r: CargoLessonRound) => bundles[r.state.piece.bundle].id;
/** Plays a lesson frame by frame, calling `look` after every frame. */
function play(lesson: CargoLessonScript, look: (r: CargoLessonRound) => void = () => {}, dt = FRAME) {
  const r = new CargoLessonRound(lesson);
  for (let i = 0; i < 2000 && !r.done; i++) {
    r.advance(dt);
    look(r);
  }
  expect(r.done).toBe(true);
  return r;
}
/** The round at millisecond `ms`, reached by whole frames. */
function at(lesson: CargoLessonScript, ms: number) {
  const r = new CargoLessonRound(lesson);
  r.seek(ms);
  return r;
}
const bottomRow = (r: CargoLessonRound) => r.state.board.slice((ROWS - 1) * COLS, ROWS * COLS);

describe('the lessons play proved seeds of real levels', () => {
  it('uses a seed the bot proved for each lesson level', () => {
    expect(provedCargo.levels[CARGO_LESSON.level]).toContain(CARGO_LESSON.seed);
    expect(provedCargo.levels[VOYAGE_LESSON.level]).toContain(VOYAGE_LESSON.seed);
  });

  it('is the real level on the real rules: its opening hold, its bundles and its sum', () => {
    const arcade = new CargoLessonRound(CARGO_LESSON);
    expect(arcade.state.level).toBe('w2-1');
    // W2-1 opens with one row of stuck crates and a gap four wide at columns 1 to 4.
    expect(openingGap('w2-1', 0)).toBe(1);
    expect(bottomRow(arcade).map((p) => (p ? 'x' : '.')).join('')).toBe('x....xxxx');
    expect(name(arcade)).toBe('bamboo-plank');
    const voyage = new CargoLessonRound(VOYAGE_LESSON);
    expect(voyage.state.level).toBe('learn-4');
    expect(voyageSum('learn-4')).toBe(12);
    expect(bottomRow(voyage).map((p) => (p ? p.value : '.')).join('')).toBe('1111....1');
    expect([voyage.state.piece, ...voyage.state.next].map((p) => `${bundles[p.bundle].id}:${p.value}`)).toEqual(['bamboo-plank:2', 'canoe-mast:1', 'corner-basket:2']);
  });

  it('gives the same round however the time is cut into frames, and the same still however it is reached', () => {
    for (const lesson of [CARGO_LESSON, VOYAGE_LESSON]) {
      const a = play(lesson, undefined, FRAME), b = play(lesson, undefined, 1 / 30), c = at(lesson, lesson.end);
      expect(b.state).toEqual(a.state);
      expect(c.state).toEqual(a.state);
      const still = at(lesson, lesson.still);
      const walked = new CargoLessonRound(lesson);
      while (walked.ms < lesson.still) walked.advance(Math.min(FRAME, (lesson.still - walked.ms) / 1000));
      expect(walked.ms).toBe(lesson.still);
      expect(walked.state).toEqual(still.state);
    }
  });
});

describe('the arcade lesson: slide, turn and drop a bundle into the gap', () => {
  it('slides the Bamboo Plank over the gap and flicks it into three of its four spaces', () => {
    const r = at(CARGO_LESSON, 1200);
    expect(r.state.loads).toBe(1);
    expect(r.state.lastDrop).not.toBeNull();
    expect(bottomRow(r).map((p) => (p ? 'x' : '.')).join('')).toBe('x.xxxxxxx');
    expect(r.state.lines).toBe(0);
  });

  it('turns the Corner Basket with one tap, slides it over the last space, and the lantern light glows in that space', () => {
    const before = at(CARGO_LESSON, 1590);
    expect(name(before)).toBe('corner-basket');
    expect(before.state.piece.turn).toBe(0);
    const turned = at(CARGO_LESSON, 1800);
    expect(turned.state.piece.turn).toBe(1);
    expect(turned.state.bump).toBe(0);
    const still = at(CARGO_LESSON, CARGO_LESSON.still);
    expect(still.state.phase).toBe('play');
    expect(still.state.piece.turn).toBe(1);
    // The lantern landing light is the exact cells the basket will rest in, and its corner fills column 1 of the bottom row.
    // play/scene.ts hands the harbor exactly these cells (tests/cargo-play-scene.test.ts).
    const light = landingCells(still.state).map(([row, col]) => ({ row, col }));
    expect(light).toContainEqual({ row: ROWS - 1, col: 1 });
    expect(light.filter((p) => p.row === ROWS - 1)).toEqual([{ row: ROWS - 1, col: 1 }]);
    // The still has the thumb down, under the basket it has just slid.
    expect(still.thumb).toMatchObject({ col: middleColumn(still.state), down: 0 });
  });

  it('flicks it in: the bottom row is full, flashes gold in its clear beat, and sends one canoe sailing', () => {
    const phases = new Set<string>();
    let canoes = 0;
    const r = play(CARGO_LESSON, (round) => {
      phases.add(round.state.phase);
      canoes = Math.max(canoes, round.run.effects.frame(round.state, round.run.time, false).canoes?.length ?? 0);
    });
    expect(r.state.loads).toBe(2);
    expect(r.state.lines).toBe(1);
    expect(r.state.canoes).toBe(1);
    expect(r.state.lastRows).toEqual([ROWS - 1]);
    expect(phases).toContain('clear');
    expect(canoes).toBe(1);
    // It never needs a rescue, and the bundles are only ever moved by the scripted touches.
    expect(r.state.rescues).toBe(0);
    expect(r.state.bump).toBe(0);
    // The lesson lasts long enough for the canoe to sail out past the hold.
    expect(CARGO_LESSON.end / 1000).toBeGreaterThanOrEqual(2.9 + SAIL_SECONDS);
  });

  it('shows the gold flash of the full row while the clear beat runs', () => {
    const r = at(CARGO_LESSON, 3000);
    expect(r.state.phase).toBe('clear');
    const frame = r.run.effects.frame(r.state, r.run.time, false);
    expect(frame.flash?.rows).toEqual([ROWS - 1]);
  });
});

describe('the Number Voyage lesson: check the row totals, then sail two canoes', () => {
  const words = (r: CargoLessonRound) => cargoRowPreview(r.state).map((row) => rowWords(row, 12));

  it('never lets a bundle fall on its own', () => {
    const r = at(VOYAGE_LESSON, 480);
    expect(r.state.row).toBe(new CargoLessonRound(VOYAGE_LESSON).state.row);
  });

  it('slides the Bamboo Plank of 2s from the wrong spot into the gap, and the total goes from 6 so far to 11 with 1 space left', () => {
    const before = at(VOYAGE_LESSON, 480), over = at(VOYAGE_LESSON, 1200);
    expect(`${name(before)}:${before.state.piece.value}`).toBe('bamboo-plank:2');
    expect(words(before)).toEqual(['6 so far · 6 spaces left']);
    // It lands in columns 4 to 6, the gap's first three spaces.
    expect(landingCells(over.state)).toEqual([4, 5, 6].map((c) => [ROWS - 1, c]));
    expect(words(over)).toEqual(['11 so far · 1 space left']);
    expect(bottomRow(at(VOYAGE_LESSON, 2000)).map((p) => (p ? p.value : '.')).join('')).toBe('1111222.1');
  });

  it('stands the Canoe Mast of 1s up over the wrong spot, where no row makes the sum, then turns gold at 12 over the last space', () => {
    const wrong = at(VOYAGE_LESSON, 2500);
    expect(`${name(wrong)}:${wrong.state.piece.value}:${wrong.state.piece.turn}`).toBe('canoe-mast:1:1');
    expect(words(wrong)).toEqual(Array(4).fill('1 so far · 8 spaces left'));
    const still = at(VOYAGE_LESSON, VOYAGE_LESSON.still);
    expect(words(still)).toEqual(['12 ✓ match · 2 canoes']);
    expect(cargoRowPreview(still.state)[0]).toMatchObject({ row: ROWS - 1, sum: 12, complete: true, match: true, canoes: 2 });
    expect(still.thumb).toMatchObject({ col: middleColumn(still.state), down: 0 });
  });

  it('drops it in: the matching row sends two canoes by the rules, and two canoes sail', () => {
    let sailing = 0;
    const r = play(VOYAGE_LESSON, (round) => {
      sailing = Math.max(sailing, round.run.effects.frame(round.state, round.run.time, false).canoes?.length ?? 0);
    });
    expect(r.state.lines).toBe(1);
    expect(r.state.canoes).toBe(2);
    expect(r.state.helped).toBe(false);
    expect(sailing).toBe(2);
  });

  it('ends every sum\'s lesson with its canoes gone and no row past the sum, since the last totals stay up until it starts again', () => {
    for (const lesson of VOYAGE_LESSONS) {
      const end = at(lesson, lesson.end), sum = voyageSum(lesson.level);
      expect(end.state.canoes, lesson.level).toBe(2);
      expect(end.run.effects.frame(end.state, end.run.time, false).canoes, lesson.level).toEqual([]);
      for (const row of cargoRowPreview(end.state)) expect(rowPast(row, sum), `${lesson.level}: ${rowWords(row, sum)}`).toBe(false);
    }
  });
});

describe('canoes on the lagoon follow the rules\' count (play/effects.ts)', () => {
  it('sails one canoe for an arcade row, one for a Number Voyage row that misses the sum, and two for a row that makes it', () => {
    // The lesson's own match, as above, and the same row read by a level with another sum, where it misses.
    const before = at(VOYAGE_LESSON, 3399), after = at(VOYAGE_LESSON, 3500);
    expect(after.state.canoes - before.state.canoes).toBe(2);
    const fx = new CargoEffects();
    fx.note(before.state, after.state, 10);
    expect(fx.frame(after.state, 10 + PAIR_SECONDS + 0.01, false).canoes).toHaveLength(2);
    const miss = { ...after.state, level: 'learn-5' as const };
    const missFx = new CargoEffects();
    missFx.note({ ...before.state, level: 'learn-5' }, miss, 10);
    expect(missFx.frame(miss, 10 + PAIR_SECONDS + 0.01, false).canoes).toHaveLength(1);
    const arcadeBefore = at(CARGO_LESSON, 2899), arcadeAfter = at(CARGO_LESSON, 3000), arcadeFx = new CargoEffects();
    arcadeFx.note(arcadeBefore.state, arcadeAfter.state, 10);
    expect(arcadeFx.frame(arcadeAfter.state, 10 + PAIR_SECONDS + 0.01, false).canoes).toHaveLength(1);
  });
});
