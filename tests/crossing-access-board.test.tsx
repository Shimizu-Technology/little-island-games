/**
 * p1.11 Every way to play (#176), as React mounts the board: the arrows switch on the Pause sheet
 * hides the arrows and leaves touch, swipe and keys alone; VoiceOver hears the round only while a
 * screen reader is on, through announcements (a live region reaches only Android); "Check ahead"
 * is an action on the game; and the choice is an optional app setting that older saves load
 * without and older builds ignore.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import type { CrossingSurfaceProps } from '../src/arcade/games/crab-crossing/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  round: null as null | CrossingRun,
  surface: [] as CrossingSurfaceProps[],
  reader: false,
  readerListeners: [] as ((on: boolean) => void)[],
  said: [] as string[],
  settings: {} as Record<string, unknown>,
  written: [] as Record<string, unknown>[],
  reduced: false,
}));
vi.mock('react-native', () => ({
  View: 'View',
  useWindowDimensions: () => ({ width: 1024, height: 768, fontScale: 1 }),
  Platform: { OS: 'ios' },
  AccessibilityInfo: {
    isScreenReaderEnabled: () => Promise.resolve(runtime.reader),
    addEventListener: (_: string, fn: (on: boolean) => void) => {
      runtime.readerListeners.push(fn);
      return { remove: () => (runtime.readerListeners = runtime.readerListeners.filter((f) => f !== fn)) };
    },
    announceForAccessibility: (words: string) => runtime.said.push(words),
  },
}));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'Pressable', Copy: 'Copy', ToggleRow: 'ToggleRow' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/state/Store', () => ({
  useStore: () => ({ save: { settings: runtime.settings }, settings: (next: Record<string, unknown>) => runtime.written.push(next) }),
}));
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
const { CrossingPauseExtra } = await import('../src/arcade/games/crab-crossing/play/PauseExtra');
const { crossingLevel } = await import('../src/arcade/games/crab-crossing/crossing/levels');
const { parseSave } = await import('../src/state/validation');
const { encodeSave } = await import('../src/state/profiles');

const FRAME = 1 / 60;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, round: null, surface: [], reader: false, readerListeners: [], said: [], settings: {}, written: [], reduced: false });
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

type Props = Partial<React.ComponentProps<typeof CrossingBoard>>;
const board = (p: Props = {}) => <CrossingBoard level={crossingLevel('w1-1')!} seed={0} helper={false} active bestRow={null} outfit="island" onResult={() => {}} onTone={() => {}} {...p} />;
async function mount(p: Props = {}) {
  await act(async () => {
    tree = create(board(p));
  });
}
async function frames(n: number) {
  for (let i = 0; i < n; i++) await act(async () => runtime.gl!.onFrame({} as never, 1024, 768, FRAME));
  return runtime.round!;
}
const find = (id: string) => tree!.root.findAll((n: ReactTestInstance) => n.props.testID === id && typeof n.type === 'string');
const surface = () => runtime.surface[runtime.surface.length - 1];

describe('the arrows switch', () => {
  it('shows the arrows by default, and hiding them leaves tap, swipe, keys and VoiceOver hopping', async () => {
    await mount();
    expect(find('crossing-arrows')).toHaveLength(1);
    await act(async () => tree!.update(board({ arrows: false })));
    expect(find('crossing-arrows')).toHaveLength(0);
    expect(find('crossing-arrow-up')).toHaveLength(0);
    // A tap hops forward.
    surface().down(1, 300, 400, 0);
    surface().up(1);
    let run = await frames(1);
    expect(run.state.hop?.dir).toBe('up');
    await frames(30);
    // A swipe hops sideways, and VoiceOver's actions still hop.
    surface().down(2, 300, 400, 0);
    surface().move(2, 340, 402, 30);
    run = await frames(1);
    expect(run.state.hop?.dir).toBe('right');
    await frames(30);
    surface().hop('left');
    run = await frames(1);
    expect(run.state.hop?.dir).toBe('left');
  });

  it('is a switch on the Pause sheet, on by default, that saves the choice', async () => {
    await act(async () => {
      tree = create(<CrossingPauseExtra level={crossingLevel('w1-1')!} />);
    });
    const row = tree!.root.findByType('ToggleRow' as never);
    expect(row.props.label).toBe('Arrow buttons');
    expect(row.props.value).toBe(true);
    await act(async () => row.props.onChange(false));
    expect(runtime.written).toEqual([{ crossingArrows: false }]);
    runtime.settings = { crossingArrows: false };
    await act(async () => tree!.update(<CrossingPauseExtra level={crossingLevel('w1-2')!} />));
    expect(tree!.root.findByType('ToggleRow' as never).props.value).toBe(false);
  });
});

describe('the setting in the save', () => {
  const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures/crossing-saves', name), 'utf8');
  it.each(['family-3.0.0-28.json', 'test-4.0.0-21.json'])('loads %s, from before the setting, with the arrows on, and keeps a choice made since', (name) => {
    const before = parseSave(fixture(name));
    expect(before.settings.crossingArrows).toBeUndefined();
    expect(before.settings.crossingArrows !== false).toBe(true);
    const chosen = { ...before, settings: { ...before.settings, crossingArrows: false } };
    const again = parseSave(encodeSave(chosen));
    expect(again.settings.crossingArrows).toBe(false);
    // Nothing else moved: the rest of the save reads exactly as it did.
    const plain = parseSave(encodeSave(before));
    expect({ ...again, settings: { ...again.settings, crossingArrows: undefined } }).toEqual({ ...plain, settings: { ...plain.settings, crossingArrows: undefined } });
  });

  it('rejects a setting that is not true or false, and an older build ignores it as it ignores any setting it does not know', () => {
    const save = parseSave(fixture('test-4.0.0-21.json'));
    expect(() => parseSave(encodeSave({ ...save, settings: { ...save.settings, crossingArrows: 'off' as never } }))).toThrow(/settings|save/i);
    expect(parseSave(encodeSave({ ...save, settings: { ...save.settings, crossingArrows: true } })).settings.crossingArrows).toBe(true);
    // Builds up to 4.0.0 check settings by name and let unknown ones through, exactly as this one does
    // with a setting from a newer build.
    expect(parseSave(encodeSave({ ...save, settings: { ...save.settings, fromANewerBuild: true } as never })).settings).toMatchObject({ fromANewerBuild: true });
  });
});

describe('VoiceOver on the board', () => {
  it('says nothing while no screen reader is on, and speaks the round once one starts', async () => {
    await mount({ arrows: false });
    await frames(30);
    expect(runtime.said).toEqual([]);
    await act(async () => runtime.readerListeners.forEach((f) => f(true)));
    await frames(2);
    expect(runtime.said[0]).toMatch(/^Reach row \d+\. \w+( \w+)? ahead\. /);
  });

  it('speaks landings when VoiceOver is on from the start, and answers "Check ahead" from the action', async () => {
    runtime.reader = true;
    await mount();
    await frames(2);
    const opening = runtime.said.length;
    expect(opening).toBe(1);
    surface().check();
    expect(runtime.said[runtime.said.length - 1]).toMatch(/^(Clear\.|Wait\.|Not safe here\. Hop back\.)$|in the way/);
    surface().hop('right');
    await frames(20);
    expect(runtime.said.slice(opening + 1).some((w) => / ahead\. |in the way/.test(w))).toBe(true);
  });

  it('leaves the hearts and the number strip without a live region: the announcement says it once on every platform', async () => {
    runtime.reader = true;
    await mount();
    for (const n of find('crossing-hearts')) expect(n.props.accessibilityLiveRegion).toBeUndefined();
    if (tree) await act(async () => tree!.unmount());
    await mount({ level: crossingLevel('learn-3')! });
    await frames(2);
    expect(runtime.said[runtime.said.length - 1]).toMatch(/^Start at \d+\. Next stones: left \d+, middle \d+, right \d+\./);
    for (const n of find('crossing-learning-hud')) expect(n.props.accessibilityLiveRegion).toBeUndefined();
  });
});
