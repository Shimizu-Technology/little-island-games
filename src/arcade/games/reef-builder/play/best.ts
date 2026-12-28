/**
 * Free Play's "passed best" (RB1.13, issue #587; spec *Your Islander and Pip*). Pure.
 *
 * In solo Free Play the board watches the chosen player name's saved best on the family's free-play board
 * (`ArcadeBoardProps.scores`). The round raises "passed best" once, on the drop that first takes its score above that
 * best, so Pip can cheer. A name with no saved Reef Builder score gets no event at all. The caller passes the name as
 * the board saves it (`boardName` in progress.ts), so this file stays free of the save's code.
 */

type BoardRow = { readonly game: string; readonly name: string; readonly score: number };

/** The chosen name's saved Free Play best, or null when the family board has no Reef Builder row for it. */
export function reef3DFreePlayBest(scores: readonly BoardRow[], savedName: string): number | null {
  const saved = scores.find((s) => s.game === "reef-builder" && s.name === savedName);
  return saved ? saved.score : null;
}

/** True when the score going from `before` to `after` passes the saved best for the first time. */
export function reef3DPassedBest(best: number | null, before: number, after: number): boolean {
  return best !== null && before <= best && after > best;
}
