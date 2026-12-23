/**
 * splash p1.04 (issue #472): Home's badge list reads milestones as shown. A World 3 marker that only a kept game
 * (one this build doesn't know) explains hides the World 3 badge; a known game with World 3 open shows it. Home
 * writes nothing for it. HomeScreen is replaced by a probe that records the badges and milestones HomeRoute passes.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { KEPT, progress, saturated, shellSong29 } from './helpers/kept-saves';
import { parseSave, type Save } from '../src/state/validation';
import { HomeRoute } from '../src/home/HomeRoute';

const fixture = vi.hoisted(() => ({
  seen: [] as { badges: string[]; milestones: string[] }[],
  store: { ready: true, recovery: null, epoch: 1, saving: false, error: null, save: {} as Save, personalize: (..._: unknown[]) => { fixture.writes++; return true; } },
  writes: 0,
}));
vi.mock('react-native', () => ({ StyleSheet: { create: <T,>(s: T) => s } }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'main' }));
vi.mock('../src/ui/Text', () => ({ Text: 'p' }));
vi.mock('../src/components/SaveStatus', () => ({ SaveStatus: () => null }));
vi.mock('../src/components/Recovery', () => ({ Recovery: () => null }));
vi.mock('../src/home/characterRenderer', () => ({ HomeCharacter: () => null }));
vi.mock('../src/home/HomeBadgesSheet', () => ({ validBadgeId: () => false }));
vi.mock('../src/home/HomeScreen', () => ({
  HomeScreen: (props: { badges: string[]; milestones: string[] }) => { fixture.seen.push({ badges: props.badges, milestones: props.milestones }); return null; },
}));
vi.mock('../src/state/Store', () => ({ useStore: () => fixture.store }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** What Home shows for this save: the last badges and milestones HomeRoute handed to HomeScreen. */
async function home(raw: unknown) {
  fixture.store.save = parseSave(JSON.stringify(raw)); fixture.seen = []; fixture.writes = 0;
  let screen!: ReactTestRenderer;
  await act(() => { screen = create(<HomeRoute/>); });
  await act(() => { screen.update(<HomeRoute/>); });
  await act(() => screen.unmount());
  const last = fixture.seen.at(-1)!;
  return { arcade: last.badges.filter(id => id.startsWith('arcade-')), marker: last.milestones.includes('world:open-3'), writes: fixture.writes };
}

describe("Home's badge list", () => {
  it('hides World 3 when only a kept game explains its marker, and writes nothing', async () => {
    const raw = saturated();
    expect(await home(raw)).toEqual({ arcade: ['arcade-1', 'arcade-2', 'arcade-4'], marker: false, writes: 0 });
    // The saved milestones still hold the marker: only what Home reads changes.
    expect(fixture.store.save.personalization!.people.family.milestones).toContain('world:open-3');
  });

  it('shows World 3 when a known game has World 3 open', async () => {
    const raw = saturated();
    raw.arcade.people.family.games['shell-song'] = progress({ ...shellSong29().stars, 'w2-4': 1 });
    expect(await home(raw)).toEqual({ arcade: ['arcade-1', 'arcade-2', 'arcade-3', 'arcade-4'], marker: true, writes: 0 });
  });

  it('shows World 3 when the marker stands with no game at World 3 (older saves)', async () => {
    const raw = saturated();
    raw.arcade.people.family.games[KEPT] = progress({ 'w1-1': 3 });
    expect(await home(raw)).toEqual({ arcade: ['arcade-1', 'arcade-2', 'arcade-3', 'arcade-4'], marker: true, writes: 0 });
  });
});
