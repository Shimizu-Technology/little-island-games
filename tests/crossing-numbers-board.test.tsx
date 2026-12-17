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
  size: { width: 390, height: 844, scale: 2, fontScale: 1 },
  cues: [] as { key: string; combo?: number }[],
  hushed: [] as string[],
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, useWindowDimensions: () => runtime.size }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'Pressable', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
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
const { answer } = await import('./helpers/lagoon');
const { crossingWorld } = await import('../src/arcade/games/crab-crossing/crossing/engine');

/** The arcade player as the board sees it: every sound it is asked for, and every sound it is asked to cut off. */
const tone = Object.assign((key: string) => void runtime.cues.push({ key }), {
  play: (key: string, options?: { combo?: number }) => void runtime.cues.push({ key, combo: options?.combo }),
  hush: (keys: readonly string[]) => void runtime.hushed.push(...keys),
});
/** Every sound the round played, start to end. */
const heard: { key: string; combo?: number }[] = [];

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  runtime.gl = null;
  runtime.round = null;
  runtime.surface = [];
  runtime.cues = [];
  runtime.hushed = [];
  heard.length = 0;
  runtime.size = { width: 390, height: 844, scale: 2, fontScale: 1 };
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
          onTone={tone}
        />,
      );
    });

    // Hearts and shells are hidden on counting levels (note from #183 recheck).
    expect(byId('crossing-hearts')).toHaveLength(0);
    expect(byId('crossing-shells')).toHaveLength(0);
    expect(byId('crossing-distance')).toHaveLength(1);
    expect(byId('crossing-learning-hud')).toHaveLength(1);
    expect(byId('crossing-learning-pattern')[0].props.children).toBe('Start at 2');

    const run = await frame();
    const w = crossingWorld(run.state);

    // Deliberately pick one wrong stone on row 1, then complete the level -> 2 stars, score 100, helped=true!
    const wrong1 = w.row(1).stones!.find((st) => !st.correct)!;
    const drive = async (dir: 'up' | 'left' | 'right') => {
      run.hop(dir);
      for (let i = 0; i < 12; i++) await frame(0.05);
    };
    while (Math.round(run.state.x) !== wrong1.col) await drive(wrong1.col > run.state.x ? 'right' : 'left');
    heard.push(...runtime.cues);
    runtime.cues = [];
    await drive('up'); // bounce back!
    // A wrong stone is the gentle shell-0, through the crossing's own sounds.
    expect(runtime.cues.filter((c) => c.key !== 'crossing-land').map((c) => c.key)).toEqual(['crab-hop', 'shell-0']);
    heard.push(...runtime.cues);
    expect(run.state.wrong).toBe(1);
    expect(run.state.row).toBe(0);

    // Solve all 9 stones.
    for (let step = 0; step < 9; step++) {
      const stoneRow = step * 2 + 1;
      const right = w.row(stoneRow).stones!.find((st) => st.correct)!;
      while (Math.round(run.state.x) !== right.col) await drive(right.col > run.state.x ? 'right' : 'left');
      heard.push(...runtime.cues);
      runtime.cues = [];
      await drive('up'); // land on correct stone
      // The right-answer sound, once, on every stone, climbing in pitch with the right stones in a row.
      expect(runtime.cues.filter((c) => c.key === 'shell')).toEqual([{ key: 'shell', combo: Math.min(7, step) }]);
      heard.push(...runtime.cues);
      const solved = [2, 4, 6, 8, 10, 12, 14, 16, 18].slice(0, step + 1);
      // A phone has room for the last three; the "?" is always there until the last stone.
      expect(byId('crossing-learning-pattern')[0].props.children).toBe(
        `${step > 2 ? '… ' : ''}${solved.slice(-3).join(' → ')} ${step < 8 ? '→ ?' : '✓'}`,
      );
      if (step < 8) await drive('up'); // forward onto next walkway
    }

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(results).toHaveLength(1);
    expect(results[0].helped).toBe(true);
    expect(results[0].result).toMatchObject({ cleared: true, outcome: 'cleared', stars: 2, score: 100 });
    heard.push(...runtime.cues);
    // The round's end cuts the world's sounds off, as in every world; a counting level never played one.
    expect(runtime.hushed).toEqual(expect.arrayContaining(['crossing-tram-bell', 'crossing-tram-pass', 'crossing-car-pass']));
    expect(heard.filter((c) => /tram|car|bell|milestone|bump|splash/.test(c.key))).toEqual([]);
  });

  it('puts the pattern beside the count on a screen on its side, and under it on an upright one', async () => {
    for (const [width, height, beside] of [[844, 390, true], [1024, 768, true], [390, 844, false], [768, 1024, false]] as const) {
      runtime.size = { width, height, scale: 2, fontScale: 1 };
      await act(async () => {
        tree = create(<CrossingBoard level={crossingLevel('learn-3')!} seed={5} helper={false} active bestRow={null} outfit="island" onResult={() => {}} onTone={() => {}} />);
      });
      const row = byId('crossing-distance')[0].parent!;
      expect(byId('crossing-learning-hud')).toHaveLength(1);
      expect(row.findAll((n) => n.props.testID === 'crossing-learning-hud' && typeof n.type === 'string')).toHaveLength(beside ? 1 : 0);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
  });

  it('hugs its words with the pattern beside its name at every size, and shows more of it where there is room', async () => {
    const { LearningHud } = await import('../src/arcade/games/crab-crossing/play/LearningHud');
    const { hudGoals, hudOf } = await import('../src/arcade/games/crab-crossing/play/hud');
    const { createCrossing } = await import('../src/arcade/games/crab-crossing/crossing/engine');
    const level = crossingLevel('learn-8')!;
    const hud = hudOf(answer(createCrossing(level, 7), 7), hudGoals(level));
    for (const [width, height, fontScale, shown] of [
      [375, 667, 1, '… 25 → 20 → 15 → ?'],
      [390, 844, 1.3, '… 25 → 20 → 15 → ?'],
      [844, 390, 1, '… 35 → 30 → 25 → 20 → 15 → ?'],
      [1024, 768, 1, '… 35 → 30 → 25 → 20 → 15 → ?'],
    ] as const) {
      runtime.size = { width, height, scale: 2, fontScale };
      await act(async () => {
        tree = create(<LearningHud level={level} hud={hud} />);
      });
      const strip = byId('crossing-learning-hud')[0];
      expect(strip.props.style).toMatchObject({ alignSelf: 'flex-start', maxWidth: '100%', flexWrap: 'wrap' });
      expect(strip.props.style.justifyContent).toBeUndefined();
      expect(byId('crossing-learning-pattern')[0].props.children).toBe(shown);
      expect(strip.props.accessibilityLabel).toContain('Pattern so far: 45, 40, 35, 30, 25, 20, 15.');
    }
  });
});
