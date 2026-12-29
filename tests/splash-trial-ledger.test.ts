/**
 * splash p1.19 (issue #487): the QA ledger's Fruit Splash trial section says no more than the build does.
 *
 * - There is exactly one Fruit Splash trial section, and it comes before "Native family-preview build path (Library 3.0)".
 * - While `src/arcade/types.ts` lists `fruit-splash` as off, the section says the build ships it switched off, and never
 *   that it is on for families.
 * - Each device-only check is on a line that says "Not run, for the lead", and no such line says "passed": a browser or
 *   test result is never written up as a device pass.
 * - While types.ts lists `fruit-splash` as off, "the QA matrix gains it" is listed as open, for the switch-on, never as a
 *   pass: the matrix's frozen roster grows only with the switch-on.
 *
 * docs/ is left out of the public export, so these cases skip there.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportedTree } from './helpers/exported-tree';
import * as types from '../src/arcade/types';

const HEADING = '## Fruit Splash: Phase 1 trial checks (splash p1.19)';
const NATIVE = '## Native family-preview build path (Library 3.0)';
const NOT_RUN = 'Not run, for the lead';

/** The device-only checks, each found by words its line must hold. */
const DEVICE_ONLY: readonly (readonly [string, readonly string[]])[] = [
  ['the phone held sideways, and the rotation given back', ['phone held sideways', 'rotation given back']],
  ['the iPad in both orientations, turned mid-round', ['iPad in both orientations', 'middle of a round']],
  ['on an iPhone, swipes near the system edges never leave the app', ['iPhone', 'system edges', 'never leave']],
  ['frame rate on a device', ['frame rate on a device']],
  ['moving back to the foundation build: a badge earned partly through Fruit Splash hides, then comes back', ['moving back to the foundation build after playing', 'badge earned partly through Fruit Splash hides, then it comes back']],
  ['moving back from the foundation build to the current family build', ['moving back from the foundation build to the current family build']],
  ['the basket\'s fill glow, judged on a device', ['basket', 'fill glow']],
  ['halves in the starlight basket, judged on a device', ['halves', 'starlight basket']],
];

const offListed = (source: string) => JSON.parse(/export const arcadeOffIds = (\[[^\]]*\])/.exec(source)![1]) as string[];

/** The section's lines, from its heading to the next `## ` heading. */
export function trialSection(ledger: string): string[] {
  const lines = ledger.split('\n');
  const start = lines.indexOf(HEADING);
  if (start < 0) return [];
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start, end < 0 ? undefined : end);
}

/** Every rule the ledger breaks, as words; empty when it keeps them all. */
export function ledgerIssues(ledger: string, typesSource: string): string[] {
  const issues: string[] = [];
  const lines = ledger.split('\n');
  const at = lines.flatMap((line, i) => (line === HEADING ? [i] : []));
  if (at.length !== 1) issues.push(`${at.length} Fruit Splash trial sections, not one`);
  const native = lines.indexOf(NATIVE);
  if (native < 0) issues.push('no Native family-preview heading');
  else if (at.length === 1 && at[0] > native) issues.push('the Fruit Splash trial section comes after the Native family-preview heading');
  const section = trialSection(ledger);
  const text = section.join('\n');
  if (offListed(typesSource).includes('fruit-splash')) {
    if (!/ships Fruit Splash switched off/.test(text)) issues.push('the section doesn\'t say this build ships Fruit Splash switched off');
    if (/\bon for families\b|switched on for (the )?famil/i.test(text)) issues.push('the section says Fruit Splash is on for families');
    const matrix = section.filter(line => line.includes('QA matrix gains it'));
    if (!matrix.some(line => line.includes('open, for the switch-on'))) issues.push('the QA matrix item isn\'t listed as open, for the switch-on');
    if (matrix.some(line => /passed/i.test(line))) issues.push('the QA matrix item says passed');
  }
  for (const [check, words] of DEVICE_ONLY) {
    const found = section.filter(line => words.every(w => line.toLowerCase().includes(w.toLowerCase())));
    if (!found.some(line => line.includes(NOT_RUN))) issues.push(`${check}: no "${NOT_RUN}" line`);
  }
  for (const line of section) if (line.includes(NOT_RUN) && /passed/i.test(line)) issues.push(`a "${NOT_RUN}" line says passed: ${line}`);
  return issues;
}

/** The ledger with `from` replaced inside the Fruit Splash section only: Tall Order's section, earlier in the file, has
 * the same device and matrix lines, and a plain replace would plant the fault there. */
function plantInSection(ledger: string, from: string, to: string): string {
  const section = trialSection(ledger).join('\n');
  const at = ledger.indexOf(section);
  if (!section || at < 0 || !section.includes(from)) return ledger;
  return ledger.slice(0, at) + section.replace(from, to) + ledger.slice(at + section.length);
}

describe.skipIf(exportedTree)('the Fruit Splash trial section of docs/QA.md (issue #487)', () => {
  // Read in beforeAll, never in this factory: a skipped describe's factory still runs at collection, and the exported
  // tree has no docs/.
  let ledger = '', source = '', offBuild = '';
  beforeAll(() => {
    ledger = readFileSync('docs/QA.md', 'utf8');
    source = readFileSync('src/arcade/types.ts', 'utf8');
    // A fixture of the off build's switch: Fruit Splash listed off beside Tall Order.
    offBuild = source.replace(/export const arcadeOffIds = \[[^\]]*\]/, 'export const arcadeOffIds = ["fruit-splash", "tall-order"]');
  });

  it('keeps every rule', () => {
    expect(ledgerIssues(ledger, source)).toEqual([]);
    expect(trialSection(ledger).length).toBeGreaterThan(10);
  });

  it('catches a device check written as passed', () => {
    const flipped = plantInSection(ledger, `- ${NOT_RUN}: frame rate on a device`, `- ${NOT_RUN}: frame rate on a device, passed`);
    expect(flipped).not.toBe(ledger);
    expect(ledgerIssues(flipped, source)).toEqual([expect.stringContaining('says passed')]);
  });

  it('catches a device check that drops "Not run, for the lead"', () => {
    const dropped = plantInSection(ledger, `- ${NOT_RUN}: on an iPhone, swipes`, '- Checked: on an iPhone, swipes');
    expect(dropped).not.toBe(ledger);
    expect(ledgerIssues(dropped, source)).toEqual([expect.stringContaining('swipes near the system edges never leave the app')]);
  });

  it('catches a second section, or one moved after the Native heading', () => {
    const lines = ledger.split('\n');
    const section = trialSection(ledger);
    const twice = [...lines, '', ...section].join('\n');
    expect(ledgerIssues(twice, source)).toContain('2 Fruit Splash trial sections, not one');
    const start = lines.indexOf(HEADING);
    const rest = [...lines.slice(0, start), ...lines.slice(start + section.length)];
    const moved = [...rest, '', ...section].join('\n');
    expect(ledgerIssues(moved, source)).toContain('the Fruit Splash trial section comes after the Native family-preview heading');
    expect(ledgerIssues(rest.join('\n'), source)).toContain('0 Fruit Splash trial sections, not one');
  });

  it('catches the QA matrix item written up as a pass', () => {
    const passed = plantInSection(ledger, '- The QA matrix gains it: open, for the switch-on.', '- The QA matrix gains it: passed in tests.');
    expect(passed).not.toBe(ledger);
    // On the off build's switch it's caught; once the switch-on lists the game in the matrix, the item may stay as written.
    expect(ledgerIssues(passed, offBuild)).toEqual(['the QA matrix item isn\'t listed as open, for the switch-on', 'the QA matrix item says passed']);
    expect(ledgerIssues(passed, source)).toEqual([]);
  });

  it('lets the section stay as written once types.ts no longer lists fruit-splash, and still catches it on an off build', () => {
    // This build switches Fruit Splash on: the section's "switched off" wording is history, and nothing else changes.
    expect(offListed(source)).not.toContain('fruit-splash');
    expect(ledgerIssues(ledger, source)).toEqual([]);
    const on = plantInSection(ledger, 'This build ships Fruit Splash switched off', 'This build has Fruit Splash on for families');
    expect(on).not.toBe(ledger);
    expect(ledgerIssues(on, source)).toEqual([]);
    // The converse, on a fixture of the off build: the same wording would be caught.
    expect(offListed(offBuild)).toContain('fruit-splash');
    expect(ledgerIssues(ledger, offBuild)).toEqual([]);
    const issues = ledgerIssues(on, offBuild);
    expect(issues).toContain('the section doesn\'t say this build ships Fruit Splash switched off');
    expect(issues).toContain('the section says Fruit Splash is on for families');
  });
});

describe('the switch as this build ships it', () => {
  it('the real module matches types.ts\'s source', () => {
    const listed = offListed(readFileSync('src/arcade/types.ts', 'utf8'));
    expect([...types.arcadeOffIds]).toEqual(listed);
    expect(types.playableArcade('fruit-splash')).toBe(!listed.includes('fruit-splash'));
  });
});
