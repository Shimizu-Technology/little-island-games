/**
 * "Make it later" on the first "Make your islander" sheet is remembered for that learner, across
 * launches. The saves are a 3.0.0 (28) family build's and a 4.0.0 (21) test build's own
 * (tests/fixtures/crossing-saves/README.md): two learners there have no islander yet. Each is
 * restored, then opened through the app's real Store; each mount of the Store is one launch.
 *
 * The choice is kept in the optional `settings.islanderLater`, a list of learner ids. The 4.0.0 (21)
 * build lets a setting it doesn't know through. That it loads a save holding the list, and keeps the
 * list when it saves, was checked with its own `parseSave`: set ISLANDER_NEW_SAVE=<file> to write the
 * save this build makes (the 4.0.0 (21) one, after "Make it later"), then parse that file in a
 * `git archive` of d6385dc2 with node_modules linked. 3.0.0 (0f428c2f) reads no envelope-3 save,
 * with or without the list.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirstIslander } from '../src/personalization/FirstIslander';
import { personFor } from '../src/personalization/model';
import { StoreProvider, useStore } from '../src/state/Store';
import { parseSave } from '../src/state/validation';

const db = vi.hoisted(() => ({ raw: null as string | null, preserved: [] as string[] }));
vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async (raw: string) => { db.preserved.push(raw); },
    readDrafts: async () => [],
    writeDraft: async () => {},
    discardSession: async () => {},
  },
}));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/components/Audio', () => ({ AudioPreferences: createContext({}) }));
// The sheet itself: its "Make it later" button only calls onClose (tests/fixes4-ui.test.tsx).
vi.mock('../src/personalization/Creator', () => ({
  Creator: ({ onClose }: { onClose: () => void }) => React.createElement('make-islander', { onLater: onClose }),
}));

const fixture = (name: string) => readFileSync(`tests/fixtures/crossing-saves/${name}`, 'utf8');
const familyBuild = fixture('family-3.0.0-28.json'), testBuild = fixture('test-4.0.0-21.json');

let store: ReturnType<typeof useStore>, root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe() { const s = useStore(); useLayoutEffect(() => { store = s; }, [s]); return null; }
/** The map's prompt, keyed the way HubScreen keys it. */
function Map() { const s = useStore(); return s.ready ? <FirstIslander key={`${s.save.learning?.active ?? 'family'}:${s.epoch}`} allowed /> : null; }
async function launch() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe /><Map /></StoreProvider>); });
  expect(store.ready).toBe(true);
  expect(store.recovery).toBeNull();
}
async function quit() { await act(async () => { root?.unmount(); root = undefined; }); }
const sheet = () => root!.root.findAll(node => (node.type as unknown) === 'make-islander');
const later = async () => { await act(async () => { (sheet()[0].props.onLater as () => void)(); }); };
async function restoreFamilyBuild(raw = familyBuild) {
  await launch();
  await act(async () => { await store.restore(raw); });
  expect(store.save.learning?.active).toBe('nova');
  expect(personFor(store.save).made).toBe(false);
}

beforeEach(() => { Object.assign(db, { raw: null, preserved: [] }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await quit(); vi.unstubAllGlobals(); });

describe('Make it later, after restoring a 3.0.0 backup', () => {
  it('asks a learner with no islander once, and not again on the next launch', async () => {
    await restoreFamilyBuild();
    expect(sheet()).toHaveLength(1);
    await later();
    expect(sheet()).toHaveLength(0);

    await quit();
    await launch();
    expect(store.save.learning?.active).toBe('nova');
    expect(sheet()).toHaveLength(0);
  });

  it('is remembered for that learner only: another learner with no islander is still asked', async () => {
    await restoreFamilyBuild();
    await later();
    await act(async () => { store.selectLearner('pip'); });
    expect(sheet()).toHaveLength(1);

    await quit();
    await launch();
    expect(store.save.learning?.active).toBe('pip');
    expect(sheet()).toHaveLength(1);
    await act(async () => { store.selectLearner('nova'); });
    expect(sheet()).toHaveLength(0);
  });

  it('leaves the learner without an islander and every other part of the save as it was', async () => {
    await restoreFamilyBuild();
    const before = store.save;
    await later();
    await quit();
    await launch();
    const after = parseSave(db.raw!);
    expect(personFor(after, 'nova')).toEqual(personFor(before, 'nova'));
    expect(after.personalization).toEqual(before.personalization);
    expect(after.learning).toEqual(before.learning);
    expect(after.arcade).toEqual(before.arcade);
  });
});

describe('the saved choice', () => {
  it('works the same after restoring a 4.0.0 (21) backup', async () => {
    await restoreFamilyBuild(testBuild);
    expect(sheet()).toHaveLength(1);
    await later();
    await quit();
    await launch();
    expect(sheet()).toHaveLength(0);
    expect(store.save.settings.islanderLater).toEqual(['nova']);
    if (process.env.ISLANDER_NEW_SAVE) writeFileSync(process.env.ISLANDER_NEW_SAVE, db.raw!);
  });

  it('is not written on load: a restored save is kept as it was until the sheet is closed', async () => {
    await restoreFamilyBuild();
    expect(store.save.settings.islanderLater).toBeUndefined();
    await quit();
    await launch();
    expect(parseSave(db.raw!).settings.islanderLater).toBeUndefined();
  });

  it('is not saved once the learner has an islander', async () => {
    await restoreFamilyBuild();
    await act(async () => { expect(store.personalize({ made: true }, { learner: 'nova', epoch: store.epoch })).toBe(true); });
    await later();
    expect(store.save.settings.islanderLater).toBeUndefined();
  });

  it('leaves with a learner who is removed', async () => {
    await restoreFamilyBuild();
    await later();
    await act(async () => { store.selectLearner('pip'); });
    await later();
    expect(store.save.settings.islanderLater).toEqual(['nova', 'pip']);
    await act(async () => { expect(await store.removeLearner('nova')).toBe(true); });
    expect(parseSave(db.raw!).settings.islanderLater).toEqual(['pip']);
  });

  it('loads a list that names a learner an older build has since removed, and keeps it as it is', () => {
    const save = parseSave(testBuild);
    const raw = JSON.stringify({ ...JSON.parse(testBuild), settings: { ...save.settings, islanderLater: ['nova', 'gone-1'] } });
    expect(parseSave(raw).settings.islanderLater).toEqual(['nova', 'gone-1']);
  });

  it('refuses a list that is not learner ids', () => {
    const base = JSON.parse(testBuild);
    for (const islanderLater of ['nova', [1], ['nova', 'nova'], ['Nova'], ['a', 'b', 'c', 'd', 'e', 'f']]) {
      expect(() => parseSave(JSON.stringify({ ...base, settings: { ...base.settings, islanderLater } })), JSON.stringify(islanderLater)).toThrow();
    }
  });
});
