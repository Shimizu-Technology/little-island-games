/**
 * Number Lagoon mounted in CrossingBoard: hides hearts and shells, shows the pattern so far,
 * exposes VoiceOver metadata, and passes the engine's `helped` flag straight to `onResult`.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcadeResult } from '../src/arcade/types';
import type { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import type { CrossingSurfaceProps } from '../src/arcade/games/crab-crossing/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  round: null as null | CrossingRun,
  surface: [] as CrossingSurfaceProps[],
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'Pressable', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/games/crab-crossing/audioRuntime', () => ({ useCrabCues: () => () => {} }));
vi.mock('../src/arcade/games/lagoon-run/World', () => ({ Shell: 'Shell' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/crab-crossing/play/scene', () => ({
  CrossingStage: class {
    update(round: CrossingRun) {
      runtime.round = round;
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/crab-crossing/play/Surface', () => ({
  CrossingSurface: (p: CrossingSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { CrossingBoard } = await import('../src/arcade/games/crab-crossing/play/Board');
const { crossingLevel } = await import('../src/arcade/games/crab-crossing/crossing/levels');
const { crossingWorld } = await import('../src/arcade/games/crab-crossing/crossing/engine');

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  runtime.gl = null;
  runtime.round = null;
  runtime.surface = [];
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const byId = (id: string) => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');

async function frame(dt = 1 / 60) {
  await act(async () => runtime.gl!.onFrame({} as never, 390, 844, dt));
  return runtime.round!;
}

describe('CrossingBoard in Number Lagoon', () => {
  it('hides hearts and shells, shows the pattern so far, updates it on solved stones, and reports engine helped', async () => {
    const results: { result: ArcadeResult; helped: boolean }[] = [];
    await act(async () => {
      tree = create(
        <CrossingBoard
          level={crossingLevel('learn-3')!}
          seed={5}
          helper={false}
          active
          bestRow={null}
          outfit="island"
          onResult={(result, helped) => results.push({ result, helped })}
          onTone={() => {}}
        />,
      );
    });

    // Hearts and shells are hidden on counting levels (note from #183 recheck).
    expect(byId('crossing-hearts')).toHaveLength(0);
    expect(byId('crossing-shells')).toHaveLength(0);
    expect(byId('crossing-distance')).toHaveLength(1);
    expect(byId('crossing-learning-hud')).toHaveLength(1);
    expect(byId('crossing-learning-pattern')[0].props.children).toBe('Start at 2 → ?');

    const run = await frame();
    const w = crossingWorld(run.state);

    // Deliberately pick one wrong stone on row 1, then complete the level -> 2 stars, score 100, helped=true!
    const wrong1 = w.row(1).stones!.find((st) => !st.correct)!;
    const drive = async (dir: 'up' | 'left' | 'right') => {
      run.hop(dir);
      for (let i = 0; i < 12; i++) await frame(0.05);
    };
    while (Math.round(run.state.x) !== wrong1.col) await drive(wrong1.col > run.state.x ? 'right' : 'left');
    await drive('up'); // bounce back!
    expect(run.state.wrong).toBe(1);
    expect(run.state.row).toBe(0);

    // Solve all 9 stones.
    for (let step = 0; step < 9; step++) {
      const stoneRow = step * 2 + 1;
      const right = w.row(stoneRow).stones!.find((st) => st.correct)!;
      while (Math.round(run.state.x) !== right.col) await drive(right.col > run.state.x ? 'right' : 'left');
      await drive('up'); // land on correct stone
      if (step === 0) {
        expect(byId('crossing-learning-pattern')[0].props.children).toBe('2 → ?');
      }
      if (step < 8) await drive('up'); // forward onto next walkway
    }

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(results).toHaveLength(1);
    expect(results[0].helped).toBe(true);
    expect(results[0].result).toMatchObject({ cleared: true, outcome: 'cleared', stars: 2, score: 100 });
  });
});
