/**
 * Fruit Bat Flight against two things other code reads by value (p2.09, issue #193; the program lead's
 * conditions on #354):
 *
 * - The word list a saved Word Hunt or Anagrams round is checked against (src/wordgames/lexicon.ts). A word
 *   that leaves it refuses a child's whole save, and a word that joins it makes a save an older build refuses.
 * - The registry entry, which must be program/4.0's, value for value, until the whole new game is on.
 *
 * The numbers and the entry here were worked out from program/4.0's own files at 70244457, without this
 * branch, and written in. Never recompute them from the branch to make a test pass.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ALL = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
const sevenOfEight = ALL.map((off) => [`all but ${off}`, ALL.filter((mode) => mode !== off)] as const);

/** SHA-256 of the sorted words, one to a line, as program/4.0's own files give them with the switch empty. */
const PROGRAM_4_WORDS = { count: 1894, sha256: '001b6ad5036673f5076bf7d234c23f72f528de700376d9fb38b181c2786aa3e7' };
/** The same from program/4.0's own files with World 1 on: GOLDEN joins, from the golden fruit dare's words (#343). */
const PROGRAM_4_WORDS_W1 = { count: 1895, sha256: '126fd119c28c568d37bf2ad14c1b1a4b92df14e2385c3b934f576548df85ef38' };

afterEach(() => {
  vi.doUnmock('../src/arcade/games/fruit-bat-flight/play/whole');
  vi.resetModules();
});

/** Fresh modules with exactly these Fruit Bat modes on. */
async function withModes(on: readonly string[]) {
  vi.resetModules();
  const { FLIGHT_3D } = await import('../src/arcade/games/fruit-bat-flight/play/switch');
  const served = FLIGHT_3D as Set<string>;
  served.clear();
  for (const mode of on) served.add(mode);
}
async function words(on: readonly string[]) {
  await withModes(on);
  return (await import('../src/wordgames/lexicon')).getWordLexicon();
}
const pin = (list: ReadonlySet<string>) => ({ count: list.size, sha256: createHash('sha256').update([...list].sort().join('\n')).digest('hex') });

describe("the word games' list", () => {
  it.each([
    ['empty', [], PROGRAM_4_WORDS],
    ['mixed', ['w2', 'w3', 'w5', 'w6', 'learn', 'endless'], PROGRAM_4_WORDS],
    ['step 2, every mode on', ALL, PROGRAM_4_WORDS_W1],
  ] as const)("is program/4.0's, word for word: %s", async (_, on, want) => {
    expect(pin(await words(on))).toEqual(want);
  });

  it("reads today's tagline from its own frozen copy, whatever the shelf shows", async () => {
    vi.doMock('../src/arcade/games/fruit-bat-flight/play/whole', () => ({ withFlightWholeGame: (today: object) => ({ ...today, tagline: 'Zigzag quokkas.' }) }));
    const list = await words([]);
    expect((await import('../src/arcade/registry')).arcadeGames.find((g) => g.id === 'fruit-bat-flight')!.tagline).toBe('Zigzag quokkas.');
    expect(list.has('QUOKKAS')).toBe(false);
    expect(pin(list)).toEqual(PROGRAM_4_WORDS);
  });
});

/** Fruit Bat's entry on program/4.0, copied from its registry file. */
const PROGRAM_4_ENTRY = {
  id: 'fruit-bat-flight', name: 'Fruit Bat Flight', tagline: 'Little wings. A glowing forest adventure.',
  color: '#51456F', surface: '#E7DCEF', subject: 'math', twoPlayer: false,
  worlds: [
    { id: 'w1', name: 'Sunset Forest', detail: 'First flutter', stars: 0 },
    { id: 'w2', name: 'Moonlit Palms', detail: 'Follow the moon', stars: 12 },
    { id: 'w3', name: 'Firefly Grove', detail: 'Glow into the breeze', stars: 30 },
    { id: 'w4', name: 'Trade Wind Ridge', detail: 'Gusts push you up and down between the palms.', stars: 50, palette: ['#264E65', '#6DADB0', '#F2D99B'] },
    { id: 'w5', name: 'Rainforest Falls', detail: 'Openings breathe and slide with the falling water.', stars: 75, palette: ['#4B426E', '#AA8FB6', '#F4C7A4'] },
    { id: 'w6', name: 'Dawn Canopy', detail: 'The tightest openings, with a pulsing tailwind.', stars: 100, palette: ['#704C45', '#D89D7C', '#FFE5A0'] },
    { id: 'learn', name: 'Number Canopy', detail: 'Fly through the answer', stars: 0, learning: true },
  ],
  hero: 'Tavi the fruit bat',
};

describe("Fruit Bat's entry in the registry", () => {
  it.each([['empty', []], ['checkpoint', ['w1', 'endless']], ...ALL.map((mode) => [`only ${mode}`, [mode]] as const), ...sevenOfEight] as (readonly [string, readonly string[]])[])(
    "is program/4.0's, value for value: %s", async (_, on) => {
      await withModes(on);
      const entry = (await import('../src/arcade/registry')).arcadeGames.find((g) => g.id === 'fruit-bat-flight')!;
      expect(entry).toStrictEqual(PROGRAM_4_ENTRY);
      expect(JSON.stringify(entry)).toBe(JSON.stringify(PROGRAM_4_ENTRY));
    });

  it('changes only the tagline and the hero line at step 2', async () => {
    await withModes(ALL);
    const entry = (await import('../src/arcade/registry')).arcadeGames.find((g) => g.id === 'fruit-bat-flight')!;
    expect({ ...entry }).toEqual({ ...PROGRAM_4_ENTRY, tagline: 'Tap to lift. Fly high through a glowing forest.', hero: 'Your Islander, flying with Tavi the fruit bat' });
  });

  it('cannot make an import cycle: the registry reads play/whole.ts, which runs only play/switch.ts, which imports nothing', () => {
    const folder = 'src/arcade/games/fruit-bat-flight/play/';
    // Every static import, re-export, import type, require and import() in the source.
    const imports = (text: string) => ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
    const sw = readFileSync(`${folder}switch.ts`, 'utf8'), whole = readFileSync(`${folder}whole.ts`, 'utf8');
    expect(imports(sw)).toEqual([]);
    expect(sw).not.toMatch(/\brequire\b|\bimport\s*\(/);
    // What is left to run once types are taken out.
    const run = ts.transpileModule(whole, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: true } }).outputText;
    expect(imports(run)).toEqual(['./switch']);
  });
});
