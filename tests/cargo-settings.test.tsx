/**
 * CC1.01 (#247): two optional Canoe Cargo settings in the saved `settings`. Older saves load
 * unchanged and read the defaults; nothing is written on load; valid values round-trip; anything
 * else is refused. The frozen saves are the ones `tests/crossing-progress.test.tsx` pins.
 */
import { readFileSync } from 'node:fs';
import React, { createContext, useLayoutEffect } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateProfiles, encodeSave } from '../src/state/profiles';
import { StoreProvider, useStore } from '../src/state/Store';
import { cargoDragFeels, cargoSettings, emptySave, parseSave, type CargoDragFeel, type Save } from '../src/state/validation';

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

const fixture = (name: string) => readFileSync(`tests/fixtures/crossing-saves/${name}`, 'utf8');
const familyBuild = fixture('family-3.0.0-28.json'), testBuild = fixture('test-4.0.0-21.json');
const DEFAULTS = { showCargoButtons: false, cargoDragFeel: 'standard' };

let store: ReturnType<typeof useStore>, root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe() { const s = useStore(); useLayoutEffect(() => { store = s; }, [s]); return null; }
async function open(raw: string) {
  db.raw = raw;
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe /></StoreProvider>); });
  expect(store.ready).toBe(true);
  expect(store.recovery).toBeNull();
  return store.save;
}
async function close() { await act(async () => { root?.unmount(); root = undefined; }); }
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

const settingsOf = (raw: string) => JSON.parse(raw).settings as Record<string, unknown>;
const withSettings = (save: Save, patch: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(encodeSave(save)), settings: { ...save.settings, ...patch } });

describe('a save without the Canoe Cargo settings', () => {
  it('opens the current program/4.0 save unchanged with the defaults, and writes nothing', async () => {
    expect(settingsOf(testBuild)).not.toHaveProperty('showCargoButtons');
    expect(settingsOf(testBuild)).not.toHaveProperty('cargoDragFeel');
    const save = await open(testBuild);
    expect(save.settings).toEqual(settingsOf(testBuild));
    expect(cargoSettings(save.settings)).toEqual(DEFAULTS);
    expect(db).toEqual({ raw: testBuild, preserved: [], writes: 0 });
    expect(encodeSave(save)).toBe(testBuild);
  });

  it('opens a save the current code writes unchanged with the defaults, and writes nothing', async () => {
    await open(encodeSave(migrateProfiles(emptySave())));
    const raw = db.raw!;
    await close();
    Object.assign(db, { preserved: [], writes: 0 });
    const save = await open(raw);
    expect(Object.keys(save.settings)).toEqual(['sound', 'help']);
    expect(cargoSettings(save.settings)).toEqual(DEFAULTS);
    expect(db).toEqual({ raw, preserved: [], writes: 0 });
    expect(encodeSave(save)).toBe(raw);
  });

  it('opens the 3.0.0 save with the defaults; its one envelope upgrade adds no setting, then nothing more is written', async () => {
    const save = await open(familyBuild);
    expect(save.settings).toEqual(settingsOf(familyBuild));
    expect(cargoSettings(save.settings)).toEqual(DEFAULTS);
    // The 3.0.0 envelope upgrade is the app's existing one-time write; the settings it writes are the original's.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(settingsOf(db.raw!)).toEqual(settingsOf(familyBuild));
    const settled = db.raw!;
    await close();
    expect(await open(settled)).toEqual(save);
    expect(db).toEqual({ raw: settled, preserved: [familyBuild], writes: 1 });
  });

  it('reads each frozen 3.0.0 save in tests/fixtures/save-v3 with its settings unchanged and the defaults', () => {
    const receipt = JSON.parse(readFileSync('tests/fixtures/save-v3/RECEIPT.json', 'utf8')) as { files: Record<string, unknown> };
    for (const file of Object.keys(receipt.files)) {
      const raw = readFileSync(`tests/fixtures/save-v3/${file}`, 'utf8'), save = parseSave(raw);
      expect(save.settings, file).toEqual(settingsOf(raw));
      expect(cargoSettings(save.settings), file).toEqual(DEFAULTS);
    }
  });
});

describe('a save with the Canoe Cargo settings', () => {
  const values = cargoDragFeels.flatMap((cargoDragFeel) => [true, false].map((showCargoButtons) => ({ showCargoButtons, cargoDragFeel })));

  it('offers the three drag feels the spec names', () => {
    expect(cargoDragFeels).toEqual(['gentle', 'standard', 'snappy']);
  });

  it.each(values)('round-trips $showCargoButtons and $cargoDragFeel identically', ({ showCargoButtons, cargoDragFeel }) => {
    const raw = withSettings(parseSave(testBuild), { showCargoButtons, cargoDragFeel });
    const save = parseSave(raw);
    expect(save.settings).toEqual({ ...settingsOf(testBuild), showCargoButtons, cargoDragFeel });
    expect(cargoSettings(save.settings)).toEqual({ showCargoButtons, cargoDragFeel });
    expect(encodeSave(save)).toBe(raw);
    expect(parseSave(encodeSave(save))).toEqual(save);
  });

  it('opens through the Store unchanged and writes nothing', async () => {
    const raw = withSettings(parseSave(testBuild), { showCargoButtons: true, cargoDragFeel: 'gentle' });
    const save = await open(raw);
    expect(cargoSettings(save.settings)).toEqual({ showCargoButtons: true, cargoDragFeel: 'gentle' });
    expect(db).toEqual({ raw, preserved: [], writes: 0 });
    expect(encodeSave(save)).toBe(raw);
  });

  it('keeps a setting a grown-up changes, adds no Arcade field, and reopens as written', async () => {
    const before = await open(testBuild);
    await act(async () => { store.settings({ showCargoButtons: true, cargoDragFeel: 'snappy' }); });
    expect(db.writes).toBe(1);
    const written = JSON.parse(db.raw!);
    expect(written.settings).toEqual({ ...settingsOf(testBuild), showCargoButtons: true, cargoDragFeel: 'snappy' });
    expect(JSON.stringify(written.arcade)).toBe(JSON.stringify(JSON.parse(testBuild).arcade));
    expect(Object.keys(store.save.arcade!)).toEqual(Object.keys(before.arcade!));
    const settled = db.raw!;
    await close();
    expect(cargoSettings((await open(settled)).settings)).toEqual({ showCargoButtons: true, cargoDragFeel: 'snappy' });
    expect(db.writes).toBe(1);
  });

  it.each<[string, unknown]>([
    ['showCargoButtons', 'true'], ['showCargoButtons', 1], ['showCargoButtons', 0], ['showCargoButtons', null], ['showCargoButtons', {}],
    ['cargoDragFeel', 'Gentle'], ['cargoDragFeel', 'fast'], ['cargoDragFeel', ''], ['cargoDragFeel', ' standard'], ['cargoDragFeel', null],
    ['cargoDragFeel', 1], ['cargoDragFeel', true], ['cargoDragFeel', ['standard']], ['cargoDragFeel', { standard: true }],
  ])('refuses %s = %j and keeps the original', (key, value) => {
    const raw = withSettings(parseSave(testBuild), { [key]: value });
    expect(() => parseSave(raw)).toThrow('Some saved game data is invalid. Your original has been kept.');
  });

  it('refuses an invalid value through the Store and keeps the original bytes', async () => {
    const raw = withSettings(parseSave(testBuild), { cargoDragFeel: 'turbo' as CargoDragFeel });
    db.raw = raw;
    await act(async () => { root = TestRenderer.create(<StoreProvider><Probe /></StoreProvider>); });
    expect(store.recovery).not.toBeNull();
    expect(db.raw).toBe(raw);
    expect(db.writes).toBe(0);
    expect(db.preserved).toEqual([raw]);
  });

  it.each<[string, Record<string, unknown>, { showCargoButtons: boolean; cargoDragFeel: CargoDragFeel }]>([
    ['only showCargoButtons', { showCargoButtons: true }, { showCargoButtons: true, cargoDragFeel: 'standard' }],
    ['only cargoDragFeel', { cargoDragFeel: 'gentle' }, { showCargoButtons: false, cargoDragFeel: 'gentle' }],
  ])('accepts a save with %s, round-trips it byte for byte and reads the other default', async (_name, patch, read) => {
    const raw = withSettings(parseSave(testBuild), patch), save = parseSave(raw);
    expect(save.settings).toEqual({ ...settingsOf(testBuild), ...patch });
    expect(Object.keys(save.settings)).toEqual(Object.keys({ ...settingsOf(testBuild), ...patch }));
    expect(cargoSettings(save.settings)).toEqual(read);
    expect(encodeSave(save)).toBe(raw);
    expect(await open(raw)).toEqual(save);
    expect(db).toEqual({ raw, preserved: [], writes: 0 });
  });

  it('carries both settings through a grown-up backup and restore', async () => {
    const raw = withSettings(parseSave(testBuild), { showCargoButtons: true, cargoDragFeel: 'gentle' });
    await open(raw);
    let backup = '';
    await act(async () => { backup = await store.backup(); });
    expect(backup).toBe(raw);
    expect(db.writes).toBe(0);
    await close();
    // Restore it over a save that has neither setting.
    Object.assign(db, { preserved: [], writes: 0 });
    await open(testBuild);
    await act(async () => { await store.restore(backup); });
    expect(store.recovery).toBeNull();
    expect(cargoSettings(store.save.settings)).toEqual({ showCargoButtons: true, cargoDragFeel: 'gentle' });
    expect(settingsOf(db.raw!)).toEqual(settingsOf(raw));
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(JSON.parse(raw).arcade));
    const settled = db.raw!, writes = db.writes;
    await close();
    expect(cargoSettings((await open(settled)).settings)).toEqual({ showCargoButtons: true, cargoDragFeel: 'gentle' });
    expect(db.writes).toBe(writes);
  });
});
