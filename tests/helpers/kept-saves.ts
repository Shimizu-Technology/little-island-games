/**
 * Saves that name an arcade game this build doesn't know (splash p1.04). They start from the 4.0.0 (21) test build's
 * own save (tests/fixtures/crossing-saves/test-4.0.0-21.json: learners family, nova and pip, nova active) and add
 * an invented game, `sea-kite`, in the shapes any arcade game's data has. A switched-off game (splash p1.05) is kept
 * exactly as an unknown one is, so `keptPlaces` takes any kept id.
 */
import { readFileSync } from 'node:fs';
import { badgesFor, grantsFor, shownMilestones } from '../../src/badges/engine';

export const KEPT = 'sea-kite';
export type RawSave = any;
export const crossingTestBuild = () => readFileSync(new URL('../fixtures/crossing-saves/test-4.0.0-21.json', import.meta.url), 'utf8');
export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** One arcade game's progress, in the shape every build writes, for these stars. */
export function progress(stars: Record<string, number>, extra: { best?: number; openWorlds?: string[] } = {}) {
  const total = Object.values(stars).reduce((a, b) => a + b, 0);
  const worlds = ([['w1', 0], ['w2', 12], ['w3', 30], ['w4', 50], ['w5', 75], ['w6', 100], ['learn', 0]] as const).filter(([, n]) => total >= n).map(([id]) => id);
  const outfits = ([['island', 0], ['sunhat', 12], ['explorer', 30], ['starlight', 60]] as const).filter(([, n]) => total >= n).map(([id]) => id);
  return { stars, openWorlds: extra.openWorlds ?? worlds, best: extra.best ?? 0, outfit: 'island', unlockedOutfits: outfits, coached: false };
}
/** Stars on every level of World 1 and World 2 and the first of World 3: 51, so World 4 is open. */
export const fiftyOneStars = () => Object.fromEntries([...Array.from({ length: 8 }, (_, i) => `w1-${i + 1}`), ...Array.from({ length: 8 }, (_, i) => `w2-${i + 1}`), 'w3-1'].map(id => [id, 3]));

/**
 * The kept game in all six places: progress, Free Play scores (six rows, out of score order, one before today's
 * rows), the recent game of nova, pip and the unassigned profile, favourites (nova, pip, unassigned), badge
 * milestones and opened worlds, and a waiting sticker chest for nova and for pip. `id` is the kept game: `sea-kite`,
 * or a game this build knows and has switched off.
 */
export function keptPlaces(id: string = KEPT): RawSave {
  const s = JSON.parse(crossingTestBuild());
  const people = s.arcade.people;
  people.nova.games[id] = progress({ 'w1-1': 3, 'w1-2': 2 }, { best: 120 });
  people.nova.chest = { ...people.nova.chest, game: id, level: 'w1-1' };
  people.pip.games[id] = progress({ 'w1-1': 1 });
  people.pip.rounds = [...people.pip.rounds, 'kite-chest'];
  people.pip.chest = { game: id, level: 'w1-1', round: 'kite-chest', sticker: 'reef-fish' };
  const rows = [['Ana', 50], ['Bo', 900], ['Cy', 10], ['Dee', 300], ['Eli', 70], ['Fay', 20]].map(([name, score]) => ({ game: id, name, score }));
  s.arcade.scores = [rows[0], ...s.arcade.scores, ...rows.slice(1)];
  const p = s.profiles.people;
  p.nova.recentArcade = id; p.nova.favoriteGames = [id];
  p.pip.recentArcade = id; p.pip.favoriteGames = ['memory', id];
  s.profiles.unassigned.preferences = { favoriteGames: [id], recentArcade: id };
  const me = s.personalization.people;
  me.nova.milestones = [...me.nova.milestones, `arcade:${id}:w1-1`, `arcade:${id}:w1-2`];
  me.pip.milestones = [...me.pip.milestones, `arcade:${id}:w1-1`];
  return s;
}

/** Every kept entry of an encoded save, place by place: what must stay byte-equal across play in known games. */
export function keptEntries(raw: string, id = KEPT) {
  const s = JSON.parse(raw), people = Object.entries(s.arcade.people) as [string, RawSave][];
  const profiles = Object.entries(s.profiles.people) as [string, RawSave][];
  return {
    progress: Object.fromEntries(people.map(([who, p]) => [who, p.games[id] ?? null])),
    chests: Object.fromEntries(people.map(([who, p]) => [who, p.chest?.game === id ? p.chest : null])),
    scores: s.arcade.scores.filter((r: RawSave) => r.game === id),
    favorites: Object.fromEntries(profiles.map(([who, p]) => [who, (p.favoriteGames ?? []).filter((g: string) => g === id)])),
    recents: { ...Object.fromEntries(profiles.map(([who, p]) => [who, p.recentArcade ?? null])), unassigned: s.profiles.unassigned.preferences?.recentArcade ?? null },
    unassigned: s.profiles.unassigned.preferences ?? null,
    milestones: Object.fromEntries((Object.entries(s.personalization.people) as [string, RawSave][]).map(([who, p]) => [who, p.milestones.filter((m: string) => m.split(':')[1] === id)])),
  };
}

/** The kept game with World 3 open: 30 stars. */
export const kiteWorld3 = () => progress(Object.fromEntries([...Array.from({ length: 8 }, (_, i) => `w1-${i + 1}`), ...Array.from({ length: 2 }, (_, i) => `w2-${i + 1}`)].map(id => [id, 3])));
/** Twenty-nine Shell Song stars, no world full: one more opens its World 3. */
export const shellSong29 = () => progress({ ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`w1-${i + 1}`, 3])), 'w2-1': 3, 'w2-2': 3, 'w2-3': 2 });
/**
 * The kept-places save with the family learner active. Family shows Arcade 1, 2 and 4 from known games (43 levels,
 * none a whole world) and holds the World 3 marker only through the kept game, which has World 3 open. Its earned
 * rewards are those of the badges it shows.
 */
export function saturated(marker = true): RawSave {
  const s = keptPlaces();
  s.learning.active = 'family';
  const family = s.arcade.people.family;
  family.games[KEPT] = kiteWorld3();
  family.games['shell-song'] = shellSong29();
  const me = s.personalization.people.family;
  const levels = ['rail-parade', 'palm-patrol', 'beach-ball', 'fruit-bat-flight', 'lagoon-run', 'canoe-cargo'].flatMap(game => Array.from({ length: 7 }, (_, i) => `arcade:${game}:w1-${i + 1}`));
  me.milestones = [...me.milestones, ...levels, `arcade:${KEPT}:w1-1`, ...(marker ? ['world:open-3'] : [])];
  const shown = badgesFor(shownMilestones(me.milestones, family.games));
  me.earned = [...new Set([...me.earned, ...grantsFor(shown)])];
  return s;
}
