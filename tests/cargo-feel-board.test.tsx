/**
 * CC1.09: the 3D Canoe Cargo board as React mounts it, for the feel it draws over the harbor: every
 * cue's sounds and haptics reach the arcade's tone on the frame they happen (two at once both play),
 * "Double Sail!" and the rest float over the hold without taking a touch, "Streak ×N" shows for
 * clears in a row, and the 3, 2, 1 count slides into place, or ticks in place under Reduce Motion.
 * The GL surface, the harbor and the touch surface are stand-ins; the round itself is real.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Touch = { begin(): void; slide(c: number): void; pull(on: boolean): void; flick(): void; tap(): void; lift(): void };
const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame },
  run: null as null | CargoRun,
  surface: null as null | Touch,
  reduced: false,
}));
vi.mock('react-native', () => ({ AccessibilityInfo: {}, View: 'View', Platform: { OS: 'ios' } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return null; } }));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    update(run: CargoRun) { runtime.run = run; }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({ CargoSurface: (p: Touch) => { runtime.surface = p; return null; } }));
vi.mock('../src/arcade/games/canoe-cargo/play/Cards', () => ({ DeckCard: 'DeckCard', NextCard: 'NextCard' }));

const { CargoBoard3D, calloutSize } = await import('../src/arcade/games/canoe-cargo/play/Board');
const { cargo3DLevel } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { cargoLevel } = await import('../src/arcade/games/canoe-cargo/engine');
const { bundles, highWater } = await import('../src/arcade/games/canoe-cargo/cargo/engine');
const { CALLOUT_SECONDS } = await import('../src/arcade/games/canoe-cargo/play/effects');
const { COUNT_SLIDE_MS } = await import('../src/arcade/games/canoe-cargo/play/controller');
const { holdOf } = await import('./helpers/cargo');

const ON = new Set(['w1', 'endless'] as const);
const W1 = cargo3DLevel(cargoLevel('w1-8'), ON)!;
const FRAME = 1 / 60;
const MAST = bundles.findIndex((b) => b.id === 'canoe-mast');

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, run: null, surface: null, reduced: false });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

function mount(over: Partial<React.ComponentProps<typeof CargoBoard3D>> = {}) {
  const props: React.ComponentProps<typeof CargoBoard3D> = {
    level: W1, seed: 12345, helper: false, active: true, outfit: 'sunhat', best: null, onResult: vi.fn(), onEnd: vi.fn(), onTone: vi.fn(),
    overlayTop: 48, width: 390, height: 797, ...over,
  };
  act(() => { tree = create(<CargoBoard3D {...props}/>); });
  frames(1);
  return {
    props,
    update: (next: Partial<React.ComponentProps<typeof CargoBoard3D>>) => { Object.assign(props, next); act(() => tree!.update(<CargoBoard3D {...props}/>)); },
  };
}
const frames = (n: number, dt = FRAME) => { for (let i = 0; i < n; i++) act(() => runtime.gl!.onFrame({} as never, 1, 1, dt)); };
const byId = (id: string): ReactTestInstance[] => tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
const textOf = (id: string) => byId(id).map((n) => n.props.children);
/** The upright Canoe Mast over a well `depth` rows deep in the last column, then a flick. */
function sendRows(depth: number) {
  const run = runtime.run!, board = holdOf(...Array(depth).fill('########.'));
  run.state = { ...run.state, board, high: highWater(board), piece: { ...run.state.piece, bundle: MAST, turn: 1 }, row: 0, col: 6, phase: 'play' };
  act(() => { const t = runtime.surface!; t.begin(); t.flick(); t.lift(); });
}

describe('sounds and haptics from the board', () => {
  it('plays every sound of one frame through the arcade\'s tone: the thud heard, the chord felt, and Poko\'s cheer', () => {
    const { props } = mount();
    const onTone = props.onTone as ReturnType<typeof vi.fn>;
    onTone.mockClear();
    sendRows(2);
    expect(onTone.mock.calls).toEqual([['cargo-drop', false], ['cargo-clear-2', true], ['cargo-cheer', false]]);
    onTone.mockClear();
    frames(25);
    // The next bundle: a slide ticks, and a slide into the wall only bumps, unfelt.
    act(() => { const t = runtime.surface!; t.begin(); t.slide(-1); });
    expect(onTone.mock.calls).toContainEqual(['cargo-slide', true]);
    onTone.mockClear();
    act(() => { const t = runtime.surface!; t.slide(-12); t.lift(); });
    expect(onTone.mock.calls.filter(([tone]) => tone === 'cargo-bump')).toEqual([['cargo-bump', false]]);
  });
});

describe('celebrations over the hold', () => {
  it('floats "Double Sail!" over the hold without taking a touch, then lets it go after 1.2 s', () => {
    mount();
    sendRows(2);
    frames(1);
    const [callout] = byId('cargo3d-callout');
    expect(callout.props.pointerEvents).toBe('none');
    expect(textOf('cargo3d-callout-text')).toEqual(['Double Sail!']);
    expect(byId('cargo3d-streak')).toEqual([]);
    expect(callout.props.accessibilityLabel).toBe('Double Sail!');
    frames(Math.ceil(CALLOUT_SECONDS / FRAME) + 2);
    expect(byId('cargo3d-callout')).toEqual([]);
  });

  it('names "Triple Sail!" and "Full Voyage!", and badges clears in a row "Streak ×N"', () => {
    mount({ level: 'endless' });
    sendRows(3);
    frames(1);
    expect(textOf('cargo3d-callout-text')).toEqual(['Triple Sail!']);
    frames(25);
    sendRows(4);
    frames(1);
    expect(textOf('cargo3d-callout-text')).toEqual(['Full Voyage!']);
    expect(textOf('cargo3d-streak')).toEqual(['Streak ×2']);
    expect(byId('cargo3d-callout')[0].props.accessibilityLabel).toBe('Full Voyage!. Streak ×2');
    frames(25);
    // A single row says nothing in words, but the streak badge still counts up.
    sendRows(1);
    frames(1);
    expect(byId('cargo3d-callout-text')).toEqual([]);
    expect(textOf('cargo3d-streak')).toEqual(['Streak ×3']);
  });

  it('shrinks "Full Voyage!" to fit one line across the hold of a 667 by 375 phone held sideways', () => {
    const flat = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style as Record<string, unknown>) ?? {});
    mount({ level: 'endless', width: 667, height: 375 });
    sendRows(4);
    frames(1);
    expect(textOf('cargo3d-callout-text')).toEqual(['Full Voyage!']);
    const [text] = byId('cargo3d-callout-text');
    const hold = flat(byId('cargo3d-callout')[0].props.style).width as number;
    const size = flat(text.props.style).fontSize as number;
    expect(hold).toBeLessThan(200);
    expect(size).toBe(calloutSize(hold, true));
    expect(size).toBeLessThan(34);
    // Twelve heavy letters at about 0.62 of a point each still fit across the hold.
    expect(12 * 0.62 * size).toBeLessThanOrEqual(hold);
    expect(text.props.numberOfLines).toBe(1);
    expect(text.props.adjustsFontSizeToFit).toBe(true);
    // A tall phone's wider hold keeps the full sizes.
    expect([calloutSize(326, true), calloutSize(326, false)]).toEqual([34, 30]);
  });
});

describe('the 3, 2, 1 count', () => {
  const countAfterPause = (update: (p: { active: boolean }) => void) => {
    frames(20);
    update({ active: false });
    update({ active: true });
    act(() => byId('cargo3d-continue')[0].props.onPress());
  };
  it('slides each number down into place', () => {
    const { update } = mount();
    countAfterPause(update);
    frames(1, 0.04);
    const early = byId('cargo3d-count-number')[0].props.style;
    expect(early.transform[0].translateY).toBeLessThan(0);
    expect(early.opacity).toBeLessThan(1);
    frames(1, COUNT_SLIDE_MS / 1000);
    expect(Math.abs(byId('cargo3d-count-number')[0].props.style.transform[0].translateY)).toBe(0);
  });
  it('ticks cleanly in place under Reduce Motion', () => {
    runtime.reduced = true;
    const { update } = mount();
    countAfterPause(update);
    for (let i = 0; i < 6; i++) {
      frames(1, 0.04);
      expect(byId('cargo3d-count-number')[0].props.style).toBeUndefined();
    }
  });
});
