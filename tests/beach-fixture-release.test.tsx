/**
 * BB1.20 (issue #288), review round 1: the watchable 20-point match never loads or runs in a release build. The
 * fixture's modules count every real load here. With the frame meter's own switch off, solo Free Play is
 * `BeachBoard3D` itself, the Pause sheet has no fixture control, and not one fixture module is loaded. The same
 * round in a test build loads them, so the counts really measure something. The names are made up.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { worldIds, type WorldId } from '../src/arcade/types';

const runtime = vi.hoisted(() => ({ extra: {} as Record<string, unknown>, loads: [] as string[] }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: runtime.extra }; } } }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
// Only these two load the link between them (fixture.ts), so it is never loaded without one of them.
// The board is a stand-in: what matters here is which component the round draws.
vi.mock('../src/arcade/games/beach-ball/play/Board', () => ({ BeachBoard3D: function BeachBoard3D() { return null; } }));
vi.mock('../src/arcade/games/beach-ball/play/FreePlay', async importOriginal => { runtime.loads.push('FreePlay'); return await importOriginal(); });
vi.mock('../src/arcade/games/beach-ball/play/PauseFixture', async importOriginal => { runtime.loads.push('PauseFixture'); return await importOriginal(); });
vi.mock('../src/arcade/games/beach-ball/play/ladder', async importOriginal => { runtime.loads.push('ladder'); return await importOriginal(); });

const ALL = new Set<WorldId | 'endless'>([...worldIds, 'endless']);
const props = {
  level: 'endless', seed: 4321, helper: false, active: true, outfit: 'sunhat', onResult: () => {}, onEnd: () => {}, onTone: () => {}, onSay: () => false, debug: false, onPause: () => {},
  width: 390, height: 763, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Wren Atoll', 'Bibi'] }, scores: [],
};
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  Object.assign(runtime, { extra: {}, loads: [] });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
/** A solo Free Play round with every world on, and its Pause sheet's extra part, from a fresh copy of the entry. */
async function round() {
  const { beach3DBoard, BeachPauseExtra } = await import('../src/arcade/games/beach-ball/play/entry');
  await act(async () => { tree = create(<>{beach3DBoard(props as never, ALL)}<BeachPauseExtra level="endless" on={ALL}/></>); });
  const boards = () => tree!.root.findAll((n: ReactTestInstance) => (n.type as { name?: string } | null)?.name === 'BeachBoard3D');
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(done => setTimeout(done, 10)); });
    if (!boards().length) throw new Error('The board has not mounted yet.');
  }, { timeout: 60_000 });
  // The Pause sheet's own lazy parts get the same time to arrive.
  for (let i = 0; i < 20; i++) await act(async () => { await new Promise(done => setTimeout(done, 5)); });
  const ids = tree!.root.findAll((n: ReactTestInstance) => typeof n.type === 'string').map(n => n.props.testID);
  return { boards: boards(), ids };
}

it('draws BeachBoard3D itself in a release build, with no control and no fixture module ever loaded', async () => {
  const { boards, ids } = await round();
  expect(boards).toHaveLength(1);
  // Nothing stands between the entry's Suspense boundary and the board, and the board has no outside player.
  expect(boards[0].props).toMatchObject({ level: 'endless', seed: 4321, names: ['Wren Atoll', 'Bibi'] });
  expect(boards[0].props.driver).toBeUndefined();
  expect(boards[0].props.onResult).toBe(props.onResult);
  expect(ids).not.toContain('beach-fixture');
  expect(ids).not.toContain('beach-frame-meter');
  expect(runtime.loads).toEqual([]);
});

it('loads each fixture module once in a test build, and shows the control', async () => {
  runtime.extra = { lagoonMeasurement: true };
  const { boards, ids } = await round();
  expect(boards).toHaveLength(1);
  expect(ids).toContain('beach-fixture');
  expect([...runtime.loads].sort()).toEqual(['FreePlay', 'PauseFixture', 'ladder']);
});
