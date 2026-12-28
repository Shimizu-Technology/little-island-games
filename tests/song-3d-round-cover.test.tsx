import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FirstFrame } from '../src/arcade/kit3d/firstFrame';
import { song3DRound } from '../src/arcade/games/shell-song/play/Round3D';

const loading = vi.hoisted(() => ({ finish: undefined as (() => void) | undefined }));
vi.mock('../src/arcade/games/shell-song/play/RoundBoard', async () => {
  await new Promise<void>(resolve => { loading.finish = resolve; });
  return { SongRoundBoard: () => 'board' };
});

let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  vi.unstubAllGlobals();
});

it('holds the starting view while the 3D board loads and releases it as the board replaces the fallback', async () => {
  const release = vi.fn();
  const hold = vi.fn(() => release);
  const round = { level: 'endless', seed: 7 } as Parameters<typeof song3DRound>[0];
  await act(async () => { root = create(<FirstFrame.Provider value={hold}>{song3DRound(round)}</FirstFrame.Provider>); });
  expect(hold).toHaveBeenCalledTimes(1);
  expect(release).not.toHaveBeenCalled();
  expect(root!.toJSON()).toBeNull();

  await vi.waitFor(() => expect(loading.finish).toBeTypeOf('function'));
  await act(async () => { loading.finish!(); });
  await vi.waitFor(() => expect(root!.toJSON()).toBe('board'));
  expect(release).toHaveBeenCalledTimes(1);
});
