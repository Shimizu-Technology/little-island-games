/**
 * No game's 3D switch may change the word list a saved Word Hunt or Anagrams round is checked against
 * (src/wordgames/lexicon.ts). A found word that leaves the list refuses a child's whole save; a word a build
 * adds makes earlier builds refuse that build's saves. The list reads taglines, world details and dare words,
 * and a switch may change any of them. So: the list with every switch empty is the one 4.0.0 (21) had, and it
 * stays the same with any one mode of any game's switch on, with a game's first family build (World 1 and
 * Endless), with a whole game on, and with every game on.
 *
 * Switches are found in the source, so a new game's `<NAME>_3D` is checked with no change here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { worldIds } from '../src/arcade/types';

type Change = { added: string[]; removed: string[] };
/** A switch, the game folder it sits in, and every file that exports it: the one the test sets comes first. */
type Switch = { name: string; game: string; files: string[] };
/** The modes switched on, by switch name. A switch that isn't listed is empty. */
type On = Readonly<Record<string, readonly string[]>>;

/** Every mode a switch can list, and every arcade game has: the six worlds, the learning world and Endless. */
const EVERY_MODE: readonly string[] = [...worldIds, 'endless'];
/** Each mode alone, then the first family build, then the whole game. */
const CASES: readonly (readonly string[])[] = [...EVERY_MODE.map((mode) => [mode]), ['w1', 'endless'], EVERY_MODE];

/**
 * Leaks already reported, word for word, and the mode that causes each. Wherever that mode is on, the change must
 * be exactly these words. When the fix lands, those checks fail and say which row to delete.
 */
const KNOWN: Readonly<Record<string, Change & { mode: string; fix: string }>> = {
  // The World 1 dare's title and detail for the new flight (FLIGHT_DARE_WORDS) say "golden fruit".
  FLIGHT_3D: { mode: 'w1', added: ['GOLDEN'], removed: [], fix: "Fruit Bat's GOLDEN dare freeze (PR #354)" },
};

/** The switches a file exports: `export const X_3D`, `export { X_3D }` and `export { X_3D } from '...'`. */
function exportedSwitches(source: string): string[] {
  const consts = [...source.matchAll(/^export const (\w+)/gm)].map(([, name]) => name);
  const lists = [...source.matchAll(/^export \{([^}]*)\}/gm)].flatMap(([, list]) => list.split(',').map((part) => part.trim().split(/\s+as\s+/).at(-1)!));
  return [...consts, ...lists].filter((name) => /^[A-Z]\w*_3D$/.test(name));
}
const arcadeFiles = readdirSync('src/arcade', { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.tsx?$/.test(file));
/** play/switch.ts first, because it imports nothing, then play/choose.ts, then anything else. */
const rank = (file: string) => (/\/play\/switch\.ts$/.test(file) ? 0 : /\/play\/choose\.ts$/.test(file) ? 1 : 2);
const exporters = new Map<string, string[]>();
for (const file of arcadeFiles) for (const name of exportedSwitches(readFileSync(`src/arcade/${file}`, 'utf8'))) exporters.set(name, [...exporters.get(name) ?? [], file]);
const switches: Switch[] = [...exporters].map(([name, found]) => {
  const first = [...found].sort((a, b) => rank(a) - rank(b))[0];
  // A choose.ts beside a switch.ts must hand on the same Set, so it is checked however it is written.
  const choose = first.replace(/\/play\/switch\.ts$/, '/play/choose.ts');
  return { name, game: /^games\/([^/]+)\//.exec(first)?.[1] ?? first, files: [...new Set([first, ...found, ...arcadeFiles.filter((file) => file === choose)])] };
}).sort((a, b) => a.name.localeCompare(b.name));

const exportOf = async (s: Switch, file: string) => (await import(/* @vite-ignore */ `../src/arcade/${file}`) as Record<string, unknown>)[s.name];
const setOf = async (s: Switch) => {
  const set = await exportOf(s, s.files[0]);
  if (!(set instanceof Set)) throw new Error(`${s.name} is not a Set exported from src/arcade/${s.files[0]}`);
  return set as Set<string>;
};
const used = new Set<unknown>();

/** The word list as a fresh app builds it when exactly these modes are on, or as this build ships. */
async function wordsWith(on: On | 'as shipped'): Promise<ReadonlySet<string>> {
  vi.resetModules();
  const sets = await Promise.all(switches.map(setOf));
  if (on !== 'as shipped') switches.forEach((s, i) => {
    sets[i].clear();
    for (const mode of on[s.name] ?? []) sets[i].add(mode);
  });
  const words = (await import('../src/wordgames/lexicon')).getWordLexicon();
  // A list, dare or game row kept from an earlier load would hide every leak, so each load must be all new.
  for (const part of [words, (await import('../src/arcade/dares')).arcadeDares, (await import('../src/arcade/registry')).arcadeGames]) {
    if (used.has(part)) throw new Error('The word list was built from an earlier load, so this test cannot see what a switch changes');
    used.add(part);
  }
  return words;
}
const change = (from: ReadonlySet<string>, to: ReadonlySet<string>): Change => ({ added: [...to].filter((w) => !from.has(w)).sort(), removed: [...from].filter((w) => !to.has(w)).sort() });
const list = (words: readonly string[]) => words.join(', ') || 'none';
/** The known leaks these modes cause. */
const knownFor = (on: On) => Object.entries(KNOWN).filter(([name, row]) => on[name]?.includes(row.mode));
/** Fails unless the words that came and went are exactly the known leaks of what was switched on: none, for most. */
function expectOnlyKnown(what: string, c: Change, on: On = {}) {
  const known = knownFor(on), words = (key: keyof Change) => known.flatMap(([, row]) => row[key]).sort();
  const expected: Change = { added: words('added'), removed: words('removed') };
  if (known.length && !c.added.length && !c.removed.length)
    throw new Error(`${list([...expected.added, ...expected.removed])} no longer leaks: delete ${known.map(([name]) => `KNOWN.${name}`).join(' and ')} in tests/lexicon-switch-guard.test.ts`);
  const but = known.length ? ` KNOWN expects added: ${list(expected.added)}; removed: ${list(expected.removed)}.` : '';
  expect(c, `${what} changes the save word list. Added: ${list(c.added)}. Removed: ${list(c.removed)}.${but}`).toEqual(expected);
}

describe("the save word list and the games' 3D switches", () => {
  let empty: ReadonlySet<string>;
  beforeAll(async () => { empty = await wordsWith({}); });

  it('finds every switch', () => {
    expect(switches.map(({ name, game }) => ({ name, game }))).toEqual(expect.arrayContaining([
      { name: 'BEACH_3D', game: 'beach-ball' }, { name: 'CARGO_3D', game: 'canoe-cargo' }, { name: 'CROSSING_3D', game: 'crab-crossing' },
      { name: 'FLIGHT_3D', game: 'fruit-bat-flight' }, { name: 'PALM_3D', game: 'palm-patrol' }, { name: 'RAIL_3D', game: 'rail-parade' },
    ]));
    expect(Object.keys(KNOWN).filter((name) => !switches.some((s) => s.name === name))).toEqual([]);
  });

  it('has one Set behind each switch, so every file that exports it reads the one this test sets', async () => {
    vi.resetModules();
    for (const s of switches) {
      const set = await setOf(s);
      for (const file of s.files.slice(1))
        expect(await exportOf(s, file) === set, `${s.name} from src/arcade/${file} must be the same Set as in src/arcade/${s.files[0]}, not a copy or missing`).toBe(true);
    }
  });

  it('sets the switches before any dare or game row loads, so no text is read too early', async () => {
    vi.resetModules();
    const early: string[] = [], text = ['../src/arcade/dares', '../src/arcade/registry'];
    for (const path of text) vi.doMock(path, () => { early.push(path); return {}; });
    try { for (const s of switches) await setOf(s); } finally { for (const path of text) vi.doUnmock(path); vi.resetModules(); }
    expect(early).toEqual([]);
  });

  it('is the 4.0.0 (21) list, no word more or less, with every switch empty', () => {
    // The same list tests/crossing-dares.test.ts reads.
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/);
    expect(before).toHaveLength(1894);
    expectOnlyKnown('With every switch empty, this build', change(new Set(before), empty));
  });

  it('is the same with the switches as this build ships them, with no known leak allowed', async () => {
    expectOnlyKnown('The switches as shipped', change(empty, await wordsWith('as shipped')));
  });

  for (const s of switches) for (const modes of CASES) {
    const on: On = { [s.name]: modes }, what = `${s.name} (${s.game}) with ${modes === EVERY_MODE ? 'every mode' : modes.join(' and ')} on`;
    const leaks = knownFor(on).map(([, row]) => `, apart from ${list([...row.added, ...row.removed])} until ${row.fix}`).join('');
    it(`is the same with ${what}${leaks}`, async () => {
      expectOnlyKnown(what, change(empty, await wordsWith(on)), on);
    });
  }

  it('is the same with every switch fully on, known leaks apart', async () => {
    const on: On = Object.fromEntries(switches.map((s) => [s.name, EVERY_MODE]));
    expectOnlyKnown('Every switch fully on together', change(empty, await wordsWith(on)), on);
  });
});
