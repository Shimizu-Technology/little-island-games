/**
 * Mounting the app's real Store for the unfinished-reef tests. The test file mocks `src/state/storage` with
 * `reef-family-disk.ts` and `src/state/reefRecordStorage` with `reef-record-double.ts` (or a platform adapter).
 */
import { readFileSync } from 'node:fs';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StoreProvider, useStore } from '../../src/state/Store';
import { reefRecordKey, reefSeal, type ReefRecord, type ReefStateCheck } from '../../src/state/reefRecords';
import { parseSave, type Save } from '../../src/state/validation';

export type StoreValue = ReturnType<typeof useStore>;
/** The save the fixture producer wrote with this build's Store (tests/fixtures/reef-saves/README.md). */
export const SAVE = readFileSync('tests/fixtures/reef-saves/program-4.0-87da8bdd.json', 'utf8');
export const STAR = 'learner-my33r1gb', WAVE = 'learner-my33r1jy';
export const COVE = 'cove-device-v1';
/** Puzzles' own preferences row, which nothing a Reef record does may change. */
export const COVE_ROW = JSON.stringify({ version: 1, people: { family: { band: 2, reader: 'Growing', mistakes: 'Friendly', fillNotes: false } }, favorites: [], hidden: [], pins: {} });
/** The stub 3D state check: a state is valid when it says so. */
export const stubState: ReefStateCheck = state => !!state && typeof state === 'object' && (state as { ok?: unknown }).ok === true;
export const sleep = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });
export function reefRecord(save: Save, learner: string, patch: Partial<ReefRecord> = {}): ReefRecord {
  return { version: 1, learner, round: `reef-3d-${learner}`, level: 'w1-3', helped: false, seal: reefSeal(save, learner), state: { ok: true, moves: 1 }, ...patch };
}
export const fixtureSave = () => parseSave(SAVE);
export const recordText = (learner: string, patch: Partial<ReefRecord> = {}) => JSON.stringify(reefRecord(fixtureSave(), learner, patch));
export { reefRecordKey };

let root: ReactTestRenderer | undefined;
/** Mounts the Store with a state check; 'default' leaves the prop out, so StoreProvider's own default is used. */
export async function mount(reefState: ReefStateCheck | 'default' = stubState) {
  const seen: { store?: StoreValue } = {};
  function Probe() { const s = useStore(); React.useLayoutEffect(() => { seen.store = s; }, [s]); return null; }
  const started = performance.now();
  await act(async () => { root = create(reefState === 'default' ? <StoreProvider><Probe /></StoreProvider> : <StoreProvider reefState={reefState}><Probe /></StoreProvider>); });
  return { get: () => seen.store!, started };
}
/** Waits, with real time passing, until `done` holds or `limit` ms have gone; returns the ms it took. */
export async function until(done: () => boolean, limit = 6_000, from = performance.now()) {
  // One short act at a time, so React renders what the Store published before `done` looks again.
  while (!done() && performance.now() - from < limit) await act(async () => { await sleep(5); });
  return performance.now() - from;
}
export async function unmount() { if (root) { const r = root; root = undefined; await act(async () => { r.unmount(); }); } }
/** Runs a Store call inside act and lets its queued work run. */
export async function step<T>(f: () => T | Promise<T>, settle = 20): Promise<T> {
  let out!: T;
  await act(async () => { out = await f(); await sleep(settle); });
  return out;
}
export const me = (s: StoreValue) => ({ epoch: s.epoch, learner: s.save.learning?.active ?? 'family' });
