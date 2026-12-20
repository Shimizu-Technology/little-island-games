/**
 * "Make it later" on the first "Make your islander" sheet is remembered for that learner, across
 * launches. The saves are a 3.0.0 (28) family build's and a 4.0.0 (21) test build's own
 * (tests/fixtures/crossing-saves/README.md): two learners there have no islander yet. Each is
 * restored, then opened through the app's real Store; each mount of the Store is one launch.
 *
 * The choice is kept in the optional `settings.islanderLater`, a list of learner ids. The 4.0.0 (21)
 * build lets a setting it doesn't know through: the last describe below loads its own `parseSave` and
 * `encodeSave` from git history (a `git archive` of d6385dc2 in a temporary folder, with node_modules
 * linked) and reads the save this build writes after "Make it later". A vendored bundle of them would
 * be about 9 MB, because that build's save rules reach its screens. An exported source tree has no
 * history, so there that describe is skipped. 3.0.0 (0f428c2f) reads no envelope-3 save, with or
 * without the list.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirstIslander } from '../src/personalization/FirstIslander';
import { islanderPromptDue, personFor } from '../src/personalization/model';
import { encodeSave } from '../src/state/profiles';
import { StoreProvider, useStore } from '../src/state/Store';
import { parseSave, type Save } from '../src/state/validation';
import { exportedTree } from './helpers/exported-tree';

const db = vi.hoisted(() => ({ raw: null as string | null, preserved: [] as string[], writes: 0 }));
vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; db.writes++; },
    preserve: async (raw: string) => { db.preserved.push(raw); },
    readDrafts: async () => [],
    writeDraft: async () => { db.writes++; },
    discardSession: async () => { db.writes++; },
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
async function mount() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe /><Map /></StoreProvider>); });
  expect(store.ready).toBe(true);
}
async function launch() {
  await mount();
  expect(store.recovery).toBeNull();
}
/** The 4.0.0 (21) save, launched as it is: the way a family that had that build opens this one. */
async function launchTestBuild(raw = testBuild) {
  db.raw = raw;
  await launch();
  expect(store.save.learning?.active).toBe('nova');
  expect(personFor(store.save).made).toBe(false);
}
/** The 4.0.0 (21) save with `settings.islanderLater` set to a value, as raw JSON. */
const withList = (islanderLater: unknown) => {
  const whole = JSON.parse(testBuild);
  return JSON.stringify({ ...whole, settings: { ...whole.settings, islanderLater } });
};
async function quit() { await act(async () => { root?.unmount(); root = undefined; }); }
const sheet = () => root!.root.findAll(node => (node.type as unknown) === 'make-islander');
const later = async () => { await act(async () => { (sheet()[0].props.onLater as () => void)(); }); };
async function restoreFamilyBuild(raw = familyBuild) {
  await launch();
  await act(async () => { await store.restore(raw); });
  expect(store.save.learning?.active).toBe('nova');
  expect(personFor(store.save).made).toBe(false);
}

beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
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
  });

  it('opens a 4.0.0 (21) save as it is: nothing is written on load, and it would save back as the same bytes', async () => {
    await launchTestBuild();
    expect(db).toEqual({ raw: testBuild, preserved: [], writes: 0 });
    expect(encodeSave(store.save)).toBe(testBuild);
    expect(store.save.settings.islanderLater).toBeUndefined();
    expect(sheet()).toHaveLength(1);
  });

  it('loads an empty list, and removing the only learner on it leaves the list empty', async () => {
    const raw = withList([]);
    expect(parseSave(raw).settings.islanderLater).toEqual([]);
    await launchTestBuild(raw);
    expect(db).toEqual({ raw, preserved: [], writes: 0 });
    expect(store.save.settings.islanderLater).toEqual([]);
    expect(sheet()).toHaveLength(1);
    await later();
    expect(store.save.settings.islanderLater).toEqual(['nova']);
    await act(async () => { expect(await store.removeLearner('nova')).toBe(true); });
    expect(parseSave(db.raw!).settings.islanderLater).toEqual([]);
  });

  it('still asks a learner who is added after another chose "Make it later"', async () => {
    await launchTestBuild();
    await later();
    await act(async () => { expect(store.addLearner('Coral')).toBe(true); });
    const added = store.save.learning!.active;
    expect(added).not.toBe('nova');
    expect(personFor(store.save).made).toBe(false);
    expect(sheet()).toHaveLength(1);

    await quit();
    await launch();
    expect(store.save.learning?.active).toBe(added);
    expect(store.save.settings.islanderLater).toEqual(['nova']);
    expect(sheet()).toHaveLength(1);
  });

  it('lets the learner make an islander afterwards, and then the sheet stays closed for good', async () => {
    await launchTestBuild();
    await later();
    await act(async () => { expect(store.personalize({ made: true }, { learner: 'nova', epoch: store.epoch })).toBe(true); });
    expect(personFor(parseSave(db.raw!), 'nova').made).toBe(true);
    // With an islander, "Make it later" has nothing left to remember.
    expect(store.islanderLater({ learner: 'nova', epoch: store.epoch })).toBe(false);

    await quit();
    await launch();
    expect(personFor(store.save).made).toBe(true);
    expect(sheet()).toHaveLength(0);
    // The islander alone keeps it closed, with the learner on the list or not.
    const off: Save = { ...store.save, settings: { ...store.save.settings, islanderLater: [] } };
    expect(islanderPromptDue(off)).toBe(false);
  });

  it.each([[null], [true], [{}]])('sends a save whose list is %j to recovery, writing nothing and keeping the original', async (islanderLater) => {
    const raw = withList(islanderLater);
    expect(() => parseSave(raw)).toThrow();
    db.raw = raw;
    await mount();
    expect(store.recovery).not.toBeNull();
    expect(db).toEqual({ raw, preserved: [raw], writes: 0 });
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

/** The 4.0.0 (21) test build's own save rules, from git history. */
const PREVIOUS = 'd6385dc2';
type PreviousRules = { parseSave: (raw: string) => { settings: Record<string, unknown> }; encodeSave: (save: unknown) => string };
// This tree's own `.git` (a folder in a clone, a file in a worktree): an exported tree unpacked under some other
// repository must skip, not climb to that repository's history.
// A public repository made from an exported tree has its own `.git`, but never this commit.
const inGit = existsSync('.git') && !exportedTree;

describe.skipIf(!inGit)('a save written after "Make it later", read by the 4.0.0 (21) build\'s own parseSave and encodeSave', () => {
  let previous: PreviousRules, folder: string | undefined;
  beforeAll(async () => {
    if (spawnSync('git', ['cat-file', '-e', `${PREVIOUS}^{commit}`], { stdio: 'ignore' }).status !== 0) {
      throw new Error(`${PREVIOUS} (4.0.0 (21)) is not in this clone: fetch the full history (git fetch --unshallow)`);
    }
    folder = mkdtempSync(join(tmpdir(), 'island-4.0.0-21-'));
    // The source its save rules load, as that commit has it. Pictures and sounds only need to exist.
    const source = execFileSync('git', ['archive', PREVIOUS, 'src', 'content', 'modules', 'app.json', 'package.json', 'tsconfig.json', 'scripts/learn', 'scripts/lab-audio.json', 'scripts/published-refs.mjs'], { maxBuffer: 1 << 28 });
    execFileSync('tar', ['-x', '-C', folder], { input: source });
    for (const file of execFileSync('git', ['ls-tree', '-r', '--name-only', PREVIOUS, 'assets'], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n')) {
      mkdirSync(dirname(join(folder, file)), { recursive: true });
      writeFileSync(join(folder, file), '');
    }
    symlinkSync(resolve('node_modules'), join(folder, 'node_modules'));
    const validation = await import(/* @vite-ignore */ join(folder, 'src/state/validation.ts'));
    const profiles = await import(/* @vite-ignore */ join(folder, 'src/state/profiles.ts'));
    previous = { parseSave: validation.parseSave, encodeSave: profiles.encodeSave };
  }, 600_000);
  afterAll(() => { if (folder) rmSync(folder, { recursive: true, force: true }); });

  /** The save this build writes after "Make it later" on the 4.0.0 (21) save, launched as it is. */
  async function written() {
    await launchTestBuild();
    await later();
    await quit();
    expect(db.writes).toBe(1);
    return db.raw!;
  }

  it('is the 4.0.0 (21) envelope with one more setting', async () => {
    const whole = JSON.parse(await written()), before = JSON.parse(testBuild);
    expect(whole.version).toBe(3);
    expect(Object.keys(whole).sort()).toEqual(Object.keys(before).sort());
    expect(whole.settings).toEqual({ ...before.settings, islanderLater: ['nova'] });
  });

  it('loads there, and that build keeps the list when it saves', async () => {
    const raw = await written(), old = previous.parseSave(raw);
    expect(old.settings.islanderLater).toEqual(['nova']);
    const saved = previous.encodeSave(old);
    expect(JSON.parse(saved).settings.islanderLater).toEqual(['nova']);
    expect(saved).toBe(raw);
    // Back in this build, the learner is still not asked.
    db.raw = saved;
    await launch();
    expect(db.writes).toBe(1);
    expect(sheet()).toHaveLength(0);
  });

  it('is those rules and not these: they let a setting they do not know through, and still refuse a bad one they do know', () => {
    const raw = withList('nova');
    expect(() => parseSave(raw)).toThrow();
    expect(previous.parseSave(raw).settings.islanderLater).toBe('nova');
    expect(() => previous.parseSave(JSON.stringify({ ...JSON.parse(testBuild), settings: { ...JSON.parse(testBuild).settings, sound: 'loud' } }))).toThrow();
  });

  // Canoe Cargo (CC1.17, issue #265): the 4.0.0 (21) build predates its two Pause-sheet settings.
  it('loads a save with Canoe Cargo\'s "Show buttons" and "Drag feel" set by this build, and keeps both when it saves', async () => {
    await launchTestBuild();
    await act(async () => { store.settings({ showCargoButtons: true, cargoDragFeel: 'snappy' }); });
    await quit();
    const raw = db.raw!, old = previous.parseSave(raw);
    expect(JSON.parse(raw).settings).toEqual({ ...JSON.parse(testBuild).settings, showCargoButtons: true, cargoDragFeel: 'snappy' });
    expect(old.settings).toMatchObject({ showCargoButtons: true, cargoDragFeel: 'snappy' });
    expect(previous.encodeSave(old)).toBe(raw);
  });
});
