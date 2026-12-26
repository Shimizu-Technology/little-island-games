/**
 * order p1.15 (issue #511): the QA ledger's Tall Order trial section says no more than the build does.
 *
 * - There is exactly one Tall Order trial section, and it comes before "Native family-preview build path (Library 3.0)".
 * - While `src/arcade/types.ts` lists `tall-order` as off, the section says the build ships it switched off, and never
 *   that it is on for families.
 * - Each device-only check is on a line that says "Not run, for the lead", and no such line says "passed": a browser or
 *   test result is never written up as a device pass.
 * - While types.ts lists `tall-order` as off, "the QA matrix gains it" is listed as open, for the switch-on, never as a
 *   pass: the matrix's frozen roster grows only with the switch-on. Once it no longer lists `tall-order`, the item is
 *   closed at the switch-on.
 *
 * docs/ is left out of the public export, so these cases skip there.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportedTree } from './helpers/exported-tree';
import * as types from '../src/arcade/types';

const HEADING = '## Tall Order: Phase 1 trial checks (order p1.15)';
const NATIVE = '## Native family-preview build path (Library 3.0)';
const NOT_RUN = 'Not run, for the lead';

/** The device-only checks, each found by words its line must hold. */
const DEVICE_ONLY: readonly (readonly [string, readonly string[]])[] = [
  ['phone upright, and the rotation given back', ['phone upright', 'rotation given back']],
  ['the iPad in both orientations, turned mid-round', ['iPad in both orientations', 'middle of a round']],
  ['a hard tray drag along the bottom on an iPhone', ['iPhone', 'hard tray drag']],
  ['frame rate on a device', ['frame rate on a device']],
  ['moving back to the foundation build: a badge earned partly through Tall Order hides, then comes back', ['moving back to the foundation build', 'badge earned partly through Tall Order hides, then it comes back']],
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
  if (at.length !== 1) issues.push(`${at.length} Tall Order trial sections, not one`);
  const native = lines.indexOf(NATIVE);
  if (native < 0) issues.push('no Native family-preview heading');
  else if (at.length === 1 && at[0] > native) issues.push('the Tall Order trial section comes after the Native family-preview heading');
  const section = trialSection(ledger);
  const text = section.join('\n');
  const matrix = section.filter(line => line.includes('QA matrix gains it'));
  if (offListed(typesSource).includes('tall-order')) {
    if (!/ships Tall Order switched off/.test(text)) issues.push('the section doesn\'t say this build ships Tall Order switched off');
    if (/\bon for families\b|switched on for (the )?famil/i.test(text)) issues.push('the section says Tall Order is on for families');
    if (!matrix.some(line => line.includes('open, for the switch-on'))) issues.push('the QA matrix item isn\'t listed as open, for the switch-on');
    if (matrix.some(line => /passed/i.test(line))) issues.push('the QA matrix item says passed');
  } else if (!matrix.some(line => line.includes('closed at the switch-on'))) issues.push('the QA matrix item isn\'t closed at the switch-on');
  for (const [check, words] of DEVICE_ONLY) {
    const found = section.filter(line => words.every(w => line.toLowerCase().includes(w.toLowerCase())));
    if (!found.some(line => line.includes(NOT_RUN))) issues.push(`${check}: no "${NOT_RUN}" line`);
  }
  for (const line of section) if (line.includes(NOT_RUN) && /passed/i.test(line)) issues.push(`a "${NOT_RUN}" line says passed: ${line}`);
  return issues;
}

describe.skipIf(exportedTree)('the Tall Order trial section of docs/QA.md (issue #511)', () => {
  // Read in beforeAll, never in this factory: a skipped describe's factory still runs at collection, and the exported
  // tree has no docs/.
  let ledger = '', source = '', offBuild = '';
  beforeAll(() => {
    ledger = readFileSync('docs/QA.md', 'utf8');
    source = readFileSync('src/arcade/types.ts', 'utf8');
    // A fixture of the off build's switch: Tall Order listed off beside Fruit Splash.
    offBuild = source.replace(/export const arcadeOffIds = \[[^\]]*\]/, 'export const arcadeOffIds = ["fruit-splash", "tall-order"]');
  });

  it('keeps every rule', () => {
    expect(ledgerIssues(ledger, source)).toEqual([]);
    expect(trialSection(ledger).length).toBeGreaterThan(10);
  });

  it('catches a device check written as passed', () => {
    const flipped = ledger.replace(`- ${NOT_RUN}: frame rate on a device`, `- ${NOT_RUN}: frame rate on a device, passed`);
    expect(flipped).not.toBe(ledger);
    expect(ledgerIssues(flipped, source)).toEqual([expect.stringContaining('says passed')]);
  });

  it('catches a device check that drops "Not run, for the lead"', () => {
    const dropped = ledger.replace(`- ${NOT_RUN}: on an iPhone, a hard tray drag`, '- Checked: on an iPhone, a hard tray drag');
    expect(dropped).not.toBe(ledger);
    expect(ledgerIssues(dropped, source)).toEqual([expect.stringContaining('a hard tray drag along the bottom on an iPhone')]);
  });

  it('catches a second section, or one moved after the Native heading', () => {
    const lines = ledger.split('\n');
    const section = trialSection(ledger);
    const twice = [...lines, '', ...section].join('\n');
    expect(ledgerIssues(twice, source)).toContain('2 Tall Order trial sections, not one');
    const start = lines.indexOf(HEADING);
    const rest = [...lines.slice(0, start), ...lines.slice(start + section.length)];
    const moved = [...rest, '', ...section].join('\n');
    expect(ledgerIssues(moved, source)).toContain('the Tall Order trial section comes after the Native family-preview heading');
    expect(ledgerIssues(rest.join('\n'), source)).toContain('0 Tall Order trial sections, not one');
  });

  it('catches the QA matrix item written up as a pass, or left open after the switch-on', () => {
    const closed = '- The QA matrix gains it: closed at the switch-on.';
    expect(ledger).toContain(closed);
    const passed = ledger.replace(closed, '- The QA matrix gains it: passed in tests.');
    const open = ledger.replace(closed, '- The QA matrix gains it: open, for the switch-on.');
    // On the off build's switch a pass is caught, and the open wording is what it asks for.
    expect(ledgerIssues(passed, offBuild)).toEqual(['the QA matrix item isn\'t listed as open, for the switch-on', 'the QA matrix item says passed']);
    expect(ledgerIssues(open, offBuild)).toEqual([]);
    // With the switch on, the item is closed: left open, or written up as a pass, it's caught.
    expect(ledgerIssues(open, source)).toEqual(['the QA matrix item isn\'t closed at the switch-on']);
    expect(ledgerIssues(passed, source)).toEqual(['the QA matrix item isn\'t closed at the switch-on']);
  });

  it('lets the section stay as written once types.ts no longer lists tall-order, and still catches it on an off build', () => {
    // This build switches Tall Order on: the section's "switched off" wording is history, and nothing else changes.
    expect(offListed(source)).not.toContain('tall-order');
    expect(ledgerIssues(ledger, source)).toEqual([]);
    const on = ledger.replace('This build ships Tall Order switched off', 'This build has Tall Order on for families');
    expect(on).not.toBe(ledger);
    expect(ledgerIssues(on, source)).toEqual([]);
    // The converse, on a fixture of the off build: the same wording would be caught.
    expect(offListed(offBuild)).toContain('tall-order');
    // On the off build the closed matrix item is caught too: it closes only with the switch-on.
    expect(ledgerIssues(ledger, offBuild)).toEqual(['the QA matrix item isn\'t listed as open, for the switch-on']);
    const issues = ledgerIssues(on, offBuild);
    expect(issues).toContain('the section doesn\'t say this build ships Tall Order switched off');
    expect(issues).toContain('the section says Tall Order is on for families');
  });
});

describe('the switch as this build ships it', () => {
  it('the real module matches types.ts\'s source', () => {
    const listed = offListed(readFileSync('src/arcade/types.ts', 'utf8'));
    expect([...types.arcadeOffIds]).toEqual(listed);
    expect(types.playableArcade('tall-order')).toBe(!listed.includes('tall-order'));
  });
});
