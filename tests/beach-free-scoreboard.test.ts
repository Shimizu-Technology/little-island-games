/**
 * BB1.20 (issue #288): what a solo Free Play score does to the family's saved board (src/arcade/progress.ts).
 * A 0 leaves the board as it was, any other score gives the name its best of old and new, and the board keeps
 * the top five, where a tie at the bottom stays with the names already on it. The names are made up.
 */
import { describe, expect, it } from 'vitest';
import { arcadeTransition, emptyArcade, validArcade, type ArcadeSave } from '../src/arcade/progress';

type Row = readonly [name: string, score: number];
const board = (...rows: Row[]): ArcadeSave => ({ ...emptyArcade(), scores: rows.map(([name, score]) => ({ game: 'beach-ball' as const, name, score })) });
const shown = (a: ArcadeSave): Row[] => a.scores.filter(s => s.game === 'beach-ball').map(s => [s.name, s.score]);
let rounds = 0;
/** One solo Free Play finished with this score, saved as the arcade saves it. */
function finish(before: ArcadeSave, name: string, score: number) {
  const round = `scoreboard-${++rounds}`;
  const after = arcadeTransition(before, 'family', { type: 'finish', game: 'beach-ball', level: 'endless', stars: 0, score, round, name, facts: { rally: 3 } });
  // The finish itself was accepted, whatever it did to the board.
  expect(after.people.family.rounds).toContain(round);
  expect(validArcade(after)).toBe(true);
  return after;
}

describe('the saved Free Play board', () => {
  it('is left unchanged by a score of 0, for a new name and for a name already on it', () => {
    const empty = board(), some = board(['Pela Reef', 300], ['Sol Tide', 100]);
    expect(finish(empty, 'Pela Reef', 0).scores).toEqual([]);
    expect(finish(some, 'Wren Shore', 0).scores).toEqual(some.scores);
    expect(finish(some, 'Sol Tide', 0).scores).toEqual(some.scores);
  });

  it('adds a row for a new name, in order of score', () => {
    const one = finish(board(), 'Pela Reef', 120);
    expect(shown(one)).toEqual([['Pela Reef', 120]]);
    expect(shown(finish(one, 'Sol Tide', 450))).toEqual([['Sol Tide', 450], ['Pela Reef', 120]]);
  });

  it('keeps the better of the old and new scores for a name already on it, in one row', () => {
    const before = board(['Pela Reef', 300], ['Sol Tide', 200]);
    expect(shown(finish(before, 'Sol Tide', 150))).toEqual([['Pela Reef', 300], ['Sol Tide', 200]]);
    expect(shown(finish(before, 'Sol Tide', 200))).toEqual([['Pela Reef', 300], ['Sol Tide', 200]]);
    expect(shown(finish(before, 'Sol Tide', 310))).toEqual([['Sol Tide', 310], ['Pela Reef', 300]]);
  });

  it('keeps the top five: a sixth name must beat the lowest, and then takes its place', () => {
    const full = board(['Pela Reef', 500], ['Sol Tide', 400], ['Wren Shore', 300], ['Juno Atoll', 200], ['Mika Palm', 100]);
    expect(finish(full, 'Nilo Wave', 90).scores).toEqual(full.scores);
    expect(shown(finish(full, 'Nilo Wave', 250))).toEqual([['Pela Reef', 500], ['Sol Tide', 400], ['Wren Shore', 300], ['Nilo Wave', 250], ['Juno Atoll', 200]]);
  });

  it('leaves a new name\'s 100 off a board of five 100s, while a name on it still can rise', () => {
    const full = board(['Pela Reef', 100], ['Sol Tide', 100], ['Wren Shore', 100], ['Juno Atoll', 100], ['Mika Palm', 100]);
    expect(finish(full, 'Nilo Wave', 100).scores).toEqual(full.scores);
    expect(shown(finish(full, 'Nilo Wave', 110))).toEqual([['Nilo Wave', 110], ['Pela Reef', 100], ['Sol Tide', 100], ['Wren Shore', 100], ['Juno Atoll', 100]]);
    expect(shown(finish(full, 'Mika Palm', 110))[0]).toEqual(['Mika Palm', 110]);
  });

  it('never touches another game\'s rows', () => {
    const mixed: ArcadeSave = { ...board(['Pela Reef', 100]), scores: [{ game: 'palm-patrol', name: 'Pela Reef', score: 900 }, { game: 'beach-ball', name: 'Pela Reef', score: 100 }] };
    const after = finish(mixed, 'Pela Reef', 400);
    expect(after.scores.filter(s => s.game === 'palm-patrol')).toEqual([{ game: 'palm-patrol', name: 'Pela Reef', score: 900 }]);
    expect(shown(after)).toEqual([['Pela Reef', 400]]);
  });
});
