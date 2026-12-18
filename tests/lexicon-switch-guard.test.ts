/**
 * No game's 3D switch may change the word list a saved Word Hunt or Anagrams round is checked against
 * (src/wordgames/lexicon.ts). A found word that leaves the list refuses a child's whole save; a word a build
 * adds makes earlier builds refuse that build's saves. The list reads taglines, world details and dare words,
 * and a switch may change any of them. So: the list with every switch empty is the one 4.0.0 (21) had, and
 * turning on any game's switch, or all of them, leaves it the same.
 *
 * Switches are found in the source, so a new game's `<NAME>_3D` in its play/choose.ts is checked with no change here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { worldIds } from '../src/arcade/types';

type Change = { added: string[]; removed: string[] };
type Switch = { name: string; game: string };

/** Every mode a switch can list: the six worlds, the learning world and Endless. */
const EVERY_MODE = [...worldIds, 'endless'];

/** Leaks already reported, word for word. Delete a row when its fix lands: its `it.fails` below goes red to say so. */
const KNOWN: Readonly<Record<string, Change & { fix: string }>> = {
  // The dares' titles and details for the new flight (FLIGHT_DARE_WORDS) say "golden fruit".
  FLIGHT_3D: { added: ['GOLDEN'], removed: [], fix: 'PR #354' },
};

/** Every `export const <NAME>_3D` under src/arcade, once each, with the game folder it sits in. */
const found = readdirSync('src/arcade', { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file))
  .flatMap((file) => [...readFileSync(`src/arcade/${file}`, 'utf8').matchAll(/^export const ([A-Z]\w*_3D)\b/gm)]
    .map(([, name]) => ({ name, game: /^games\/([^/]+)\/play\//.exec(file)?.[1] ?? `not in a game's play folder: ${file}` })));
const switches: Switch[] = [...new Map(found.map((s) => [`${s.game}/${s.name}`, s])).values()].sort((a, b) => a.name.localeCompare(b.name));

const chooseOf = async (s: Switch) => {
  const set = (await import(/* @vite-ignore */ `../src/arcade/games/${s.game}/play/choose.ts`) as Record<string, unknown>)[s.name];
  if (!(set instanceof Set)) throw new Error(`${s.name} is not a Set exported from ${s.game}/play/choose.ts`);
  return set as Set<string>;
};
const used = new Set<unknown>();

/** The word list as a fresh app builds it when exactly these switches are fully on, or as this build ships. */
async function wordsWith(on: readonly Switch[] | 'as shipped'): Promise<ReadonlySet<string>> {
  vi.resetModules();
  const sets = await Promise.all(switches.map(chooseOf));
  if (on !== 'as shipped') switches.forEach((s, i) => {
    sets[i].clear();
    if (on.includes(s)) for (const mode of EVERY_MODE) sets[i].add(mode);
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
const beyond = (c: Change, known: readonly Change[]): Change => ({ added: c.added.filter((w) => !known.some((k) => k.added.includes(w))), removed: c.removed.filter((w) => !known.some((k) => k.removed.includes(w))) });
/** Fails with only the words that came or went, and what was switched on. */
function expectNoChange(what: string, c: Change) {
  const list = (words: string[]) => words.join(', ') || 'none';
  expect(c, `${what} changes the save word list. Added: ${list(c.added)}. Removed: ${list(c.removed)}.`).toEqual({ added: [], removed: [] });
}

describe("the save word list and the games' 3D switches", () => {
  let empty: ReadonlySet<string>;
  beforeAll(async () => { empty = await wordsWith([]); });

  it('finds every switch', () => {
    expect(switches).toEqual(expect.arrayContaining([
      { name: 'BEACH_3D', game: 'beach-ball' }, { name: 'CARGO_3D', game: 'canoe-cargo' }, { name: 'CROSSING_3D', game: 'crab-crossing' },
      { name: 'FLIGHT_3D', game: 'fruit-bat-flight' }, { name: 'PALM_3D', game: 'palm-patrol' }, { name: 'RAIL_3D', game: 'rail-parade' },
    ]));
    expect(Object.keys(KNOWN).filter((name) => !switches.some((s) => s.name === name))).toEqual([]);
  });

  it('sets the switches before any dare or game row loads, so no text is read too early', async () => {
    vi.resetModules();
    const early: string[] = [], text = ['../src/arcade/dares', '../src/arcade/registry'];
    for (const path of text) vi.doMock(path, () => { early.push(path); return {}; });
    try { for (const s of switches) await chooseOf(s); } finally { for (const path of text) vi.doUnmock(path); vi.resetModules(); }
    expect(early).toEqual([]);
  });

  it('is the 4.0.0 (21) list, no word more or less, with every switch empty', () => {
    // The same list tests/crossing-dares.test.ts reads.
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/);
    expect(before).toHaveLength(1894);
    expectNoChange('With every switch empty, this build', change(new Set(before), empty));
  });

  it('is the same with the switches as this build ships them, known leaks included', async () => {
    expectNoChange('The switches as shipped', change(empty, await wordsWith('as shipped')));
  });

  for (const s of switches) {
    const known = KNOWN[s.name], what = `${s.name} (${s.game}) fully on`;
    it(`is the same with ${what}${known ? `, apart from ${[...known.added, ...known.removed].join(', ')}` : ''}`, async () => {
      expectNoChange(what, beyond(change(empty, await wordsWith([s])), known ? [known] : []));
    });
    if (known) it.fails(`${what} leaks ${[...known.added, ...known.removed].join(', ')} until ${known.fix}`, async () => {
      expectNoChange(what, change(empty, await wordsWith([s])));
    });
  }

  it('is the same with every switch fully on, known leaks apart', async () => {
    expectNoChange('Every switch fully on together', beyond(change(empty, await wordsWith(switches)), Object.values(KNOWN)));
  });
});
