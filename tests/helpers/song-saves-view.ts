/**
 * SS1.09 (issue #608): what `tests/song-saves.test.ts` reads from a family save, and the check that a learner's own
 * progress only rises. `read-before-song.json` holds `songView` of each fixture as the base build read it.
 */
import { expect } from 'vitest';
import { arcadeLearner, gameProgress, type GameProgress } from '../../src/arcade/progress';
import { daresFor } from '../../src/arcade/dares';
import { dareMarked } from '../../src/arcade/saveAction';
import { starCount } from '../../src/arcade/types';
import type { Save } from '../../src/state/validation';

/** Shell Song's two listen-only dares, read from the frozen dare table. */
export const SONG_DARES = ['w1-6', 'w3-6'].map(level => daresFor('shell-song', level as never)[0]);
type Note = { independent: number; helped: number; days: number[]; rounds: string[]; items: string[] };
type Skill = { tries: number; right: number; box: number; day: number };
export type LearnerView = {
  name: string | null;
  song: GameProgress; stars: number; games: Record<string, GameProgress>; helper: boolean;
  stickers: string[]; chest: unknown; rounds: string[]; session: unknown; dares: boolean[];
  learning: { notes: Record<string, Note>; skills: Record<string, Skill> } | null;
};
export type SongView = { people: Record<string, LearnerView>; scores: { game: string; name: string; score: number }[] };

/** Every learner's own progress, Shell Song's first, and the whole Free Play board. */
export function songView(save: Save): SongView {
  const arcade = save.arcade!;
  return {
    people: Object.fromEntries(Object.keys(arcade.people).sort().map(id => {
      const p = arcadeLearner(arcade, id), song = gameProgress(p, 'shell-song'), learner = save.learning?.people.find(l => l.id === id);
      return [id, {
        name: learner?.name ?? null, song, stars: starCount(song.stars), games: p.games as Record<string, GameProgress>, helper: p.helper,
        stickers: p.stickers, chest: p.chest, rounds: p.rounds, session: p.session ?? null, dares: SONG_DARES.map(d => dareMarked(save, id, d.slot)),
        learning: learner ? { notes: learner.notes as Record<string, Note>, skills: learner.skills as Record<string, Skill> } : null,
      }];
    })),
    scores: arcade.scores,
  };
}
/** A learner's id from their name in the save. */
export const learnerId = (save: Save, name: string) => save.learning!.people.find(l => l.name === name)!.id;

const within = (after: readonly unknown[], before: readonly unknown[], what: string) => { for (const v of before) expect(after, what).toContain(v); };
/**
 * Every learner in `before` keeps everything they had or more: in every game the best, each level's stars, the open
 * worlds, the unlocked and the chosen outfit and "coached"; their stickers, any chest offer, each dare mark and each
 * learning record. A learning record's independent count, days and rounds never fall, its helped count never falls,
 * and it keeps every item it credited. A skill's tries and right answers never fall (its spacing box is the practice
 * schedule, which a helped round moves back as it always has: it is not a record of anything earned).
 */
export function expectOnlyRises(before: SongView, after: SongView, label: string) {
  // An empty "before" would compare nothing and always pass.
  expect(Object.keys(before.people).length, `${label}: learners to compare`).toBeGreaterThan(0);
  for (const [id, b] of Object.entries(before.people)) {
    const a = after.people[id], at = `${label}: ${b.name ?? id}`;
    expect(a, at).toBeDefined();
    const games = new Set([...Object.keys(b.games), 'shell-song']);
    for (const game of games) {
      const bg = game === 'shell-song' ? b.song : b.games[game], ag = game === 'shell-song' ? a.song : a.games[game];
      expect(ag, `${at} ${game}`).toBeDefined();
      expect(ag.best, `${at} ${game} best`).toBeGreaterThanOrEqual(bg.best);
      for (const [level, stars] of Object.entries(bg.stars)) expect(ag.stars[level as keyof typeof ag.stars] ?? 0, `${at} ${game} ${level} stars`).toBeGreaterThanOrEqual(stars!);
      within(ag.openWorlds, bg.openWorlds, `${at} ${game} openWorlds`);
      within(ag.unlockedOutfits, bg.unlockedOutfits, `${at} ${game} unlockedOutfits`);
      expect(ag.outfit, `${at} ${game} outfit`).toBe(bg.outfit);
      if (bg.coached) expect(ag.coached, `${at} ${game} coached`).toBe(true);
    }
    expect(a.stars, `${at} Shell Song stars`).toBeGreaterThanOrEqual(b.stars);
    within(a.stickers, b.stickers, `${at} stickers`);
    if (b.chest) expect(a.chest, `${at} chest`).toEqual(b.chest);
    b.dares.forEach((marked, i) => { if (marked) expect(a.dares[i], `${at} dare ${SONG_DARES[i].title}`).toBe(true); });
    if (!b.learning) continue;
    expect(a.learning, `${at} learning`).not.toBeNull();
    for (const [key, n] of Object.entries(b.learning.notes)) {
      const m = a.learning!.notes[key], where = `${at} learning ${key}`;
      expect(m, where).toBeDefined();
      expect(m.independent, `${where} independent`).toBeGreaterThanOrEqual(n.independent);
      expect(m.helped, `${where} helped`).toBeGreaterThanOrEqual(n.helped);
      within(m.days, n.days, `${where} days`);
      within(m.rounds, n.rounds, `${where} rounds`);
      within(m.items, n.items, `${where} items`);
    }
    for (const [skill, s] of Object.entries(b.learning.skills)) {
      const t = a.learning!.skills[skill], where = `${at} skill ${skill}`;
      expect(t, where).toBeDefined();
      expect(t.tries, `${where} tries`).toBeGreaterThanOrEqual(s.tries);
      expect(t.right, `${where} right`).toBeGreaterThanOrEqual(s.right);
    }
  }
}
