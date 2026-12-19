/**
 * CC1.19 (#257): the 3D Canoe Cargo board's optional buttons, saved Drag feel and web keyboard as React
 * mounts them. The GL surface, the harbor and the touch surface are stand-ins that record what the
 * board asks of them; the round itself is real, on a proved seed. World 1 and Free Play are switched
 * on with a set of this test's own; the exported CARGO_3D stays empty.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Surface = { begin(): void; slide(c: number): void; pull(on: boolean): void; flick(): void; tap(): void; lift(): void; active: boolean; feel?: number; cell: number };
type Key = { type: string; code: string; key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: null; preventDefault(): void };
const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  run: null as null | CargoRun,
  views: [] as CargoView[],
  surface: null as null | Surface,
  listeners: new Map<string, Set<(e: Key) => void>>(),
}));
vi.mock('react-native', () => ({ AccessibilityInfo: {}, View: 'View', Pressable: 'Pressable', Platform: { get OS() { return runtime.os; } } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    update(run: CargoRun, view: CargoView) {
      runtime.run = run;
      runtime.views.push(view);
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({
  CargoSurface: (p: Surface) => {
    runtime.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Cards', () => ({ DeckCard: 'DeckCard', NextCard: 'NextCard' }));

const { CargoBoard3D } = await import('../src/arcade/games/canoe-cargo/play/Board');
const { cargo3DLevel } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { cargoLevel } = await import('../src/arcade/games/canoe-cargo/engine');
const { harborFraming } = await import('../src/arcade/games/canoe-cargo/three/view');
const { buttonRects } = await import('../src/arcade/games/canoe-cargo/play/buttonLayout');
const { ARR_MS, DAS_MS } = await import('../src/arcade/games/canoe-cargo/play/held');
const { COUNT_MS, SPAWN_COL } = await import('../src/arcade/games/canoe-cargo/cargo/tuning');

const ON = new Set(['w1', 'endless'] as const);
const W1 = cargo3DLevel(cargoLevel('w1-2'), ON)!;
const FRAME = 1 / 60;
const PHONE = { width: 390, height: 797 };
const SIDEWAYS = { width: 844, height: 369 };
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, run: null, views: [], surface: null, listeners: new Map() });
  vi.stubGlobal('window', {
    addEventListener: (type: string, f: (e: Key) => void) => { if (!runtime.listeners.has(type)) runtime.listeners.set(type, new Set()); runtime.listeners.get(type)!.add(f); },
    removeEventListener: (type: string, f: (e: Key) => void) => runtime.listeners.get(type)?.delete(f),
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Props = React.ComponentProps<typeof CargoBoard3D>;
function mount(over: Partial<Props> = {}) {
  const props: Props = { level: W1, seed: 12345, helper: false, active: true, outfit: 'sunhat', best: null, onResult: vi.fn(), onEnd: vi.fn(), onTone: vi.fn(), overlayTop: 48, ...PHONE, ...over };
  act(() => { tree = create(<CargoBoard3D {...props}/>); });
  return {
    props,
    update: (next: Partial<Props>) => {
      Object.assign(props, next);
      act(() => tree!.update(<CargoBoard3D {...props}/>));
    },
  };
}
const frames = (n: number) => {
  for (let i = 0; i < n; i++) act(() => runtime.gl!.onFrame({} as never, 1, 1, FRAME));
};
const byId = (id: string): ReactTestInstance[] => tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
const buttons = () => [0, 1, 2, 3, 4].flatMap((i) => byId(`cargo3d-button-${i}`));
const run = () => runtime.run!;
/** The Lashed Square at column 4 of an empty hold, so a slide always has room. */
function roomy() {
  const r = run();
  r.state = { ...r.state, board: r.state.board.map(() => null), piece: { ...r.state.piece, bundle: 3, turn: 0 }, col: 4 };
}
function key(type: 'keydown' | 'keyup', code: string, repeat = false) {
  const chars: Record<string, string> = { Space: ' ', Enter: 'Enter', Escape: 'Escape' };
  const e: Key = { type, code, key: chars[code] ?? code, repeat, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault() {} };
  act(() => { for (const f of [...(runtime.listeners.get(type) ?? [])]) f(e); });
}
const tap = (code: string) => { key('keydown', code); key('keyup', code); };
/** Pause then resume mid-fall: the round waits behind Continue. */
function pauseAndReturn(update: (p: Partial<Props>) => void) {
  update({ active: false });
  update({ active: true });
  expect(byId('cargo3d-continue-pause')).toHaveLength(1);
}

describe('"Show buttons"', () => {
  it('shows no buttons by default, and frames the harbor and hold without them', () => {
    mount();
    frames(1);
    expect(buttons()).toEqual([]);
    expect(byId('cargo3d-buttons')).toEqual([]);
    expect(runtime.views.at(-1)).toMatchObject({ showButtons: false });
    expect(runtime.surface!.cell).toBe(harborFraming(PHONE.width, PHONE.height, NO_INSETS, 48, false, 'normal').cell);
  });

  it('shows the five-button bar under the hold in portrait, framed with room for it, in levels and Free Play', () => {
    for (const level of [W1, 'endless' as const]) {
      mount({ showButtons: true, level });
      frames(1);
      const f = harborFraming(PHONE.width, PHONE.height, NO_INSETS, 48, true, level === 'endless' ? 'endless' : 'normal');
      const expected = buttonRects(f)!;
      const shown = buttons();
      expect(shown).toHaveLength(5);
      shown.forEach((b, i) => {
        expect(b.props.accessibilityRole).toBe('button');
        expect(typeof b.props.accessibilityLabel).toBe('string');
        expect(b.props.accessibilityLabel.length).toBeGreaterThan(4);
        const style = (b.props.style as (s: { pressed: boolean }) => unknown[])({ pressed: false })[0];
        expect(style).toEqual({ position: 'absolute', left: expected[i].x, top: expected[i].y, width: expected[i].width, height: expected[i].height });
        expect(expected[i].width).toBeGreaterThanOrEqual(44);
        expect(expected[i].height).toBeGreaterThanOrEqual(44);
      });
      expect(new Set(expected.map((r) => r.y)).size).toBe(1);
      expect(runtime.views.at(-1)).toMatchObject({ showButtons: true });
      expect(runtime.surface!.cell).toBe(f.cell);
      act(() => tree!.unmount());
    }
  });

  it('shows a 2-row cluster in the right dock in landscape', () => {
    mount({ showButtons: true, ...SIDEWAYS });
    frames(1);
    const f = harborFraming(SIDEWAYS.width, SIDEWAYS.height, NO_INSETS, 48, true, 'normal');
    expect(buttons()).toHaveLength(5);
    expect(new Set(buttonRects(f)!.map((r) => r.y)).size).toBe(2);
    expect(buttonRects(f)!.every((r) => r.x > f.hold.x + f.hold.width)).toBe(true);
  });

  it('follows the switch turned on mid-round from the Pause sheet', () => {
    const { update } = mount();
    frames(5);
    update({ active: false });
    update({ active: true, showButtons: true });
    expect(buttons()).toHaveLength(5);
    frames(1);
    expect(runtime.views.at(-1)).toMatchObject({ showButtons: true });
  });
});

describe('the buttons', () => {
  beforeEach(() => vi.useFakeTimers());

  it('slide on the touch-down, repeat with DAS and ARR while held, and stop on the lift', () => {
    mount({ showButtons: true });
    frames(1);
    roomy();
    const left = byId('cargo3d-button-0')[0];
    act(() => left.props.onPressIn());
    expect(run().state.col).toBe(3);
    act(() => { vi.advanceTimersByTime(DAS_MS); });
    expect(run().state.col).toBe(2);
    act(() => { vi.advanceTimersByTime(ARR_MS); });
    expect(run().state.col).toBe(1);
    act(() => left.props.onPressOut());
    act(() => { vi.advanceTimersByTime(4 * ARR_MS); });
    expect(run().state.col).toBe(1);
  });

  it('turn, lower while held, and land, each on its own button', () => {
    mount({ showButtons: true });
    frames(1);
    const [, turn, , lower, land] = buttons();
    act(() => { turn.props.onPressIn(); turn.props.onPressOut(); });
    expect(run().state.piece.turn).toBe(1);
    act(() => lower.props.onPressIn());
    expect(run().state.soft).toBe(true);
    act(() => lower.props.onPressOut());
    expect(run().state.soft).toBe(false);
    act(() => { land.props.onPressIn(); land.props.onPressOut(); });
    expect(run().state.loads).toBe(1);
  });

  it('let go of a held button when Pause opens, so nothing moves after the round returns', () => {
    const { update } = mount({ showButtons: true });
    frames(10);
    roomy();
    act(() => byId('cargo3d-button-0')[0].props.onPressIn());
    expect(run().state.col).toBe(3);
    update({ active: false });
    update({ active: true });
    act(() => { vi.advanceTimersByTime(DAS_MS + 4 * ARR_MS); });
    expect(run().state.col).toBe(3);
  });

  it('move nothing for a button held through the 3, 2, 1 count, until a fresh press', () => {
    const { update } = mount({ showButtons: true });
    frames(10);
    pauseAndReturn(update);
    act(() => byId('cargo3d-continue')[0].props.onPress());
    roomy();
    // Pressed and held 100 ms before the count ends.
    frames(Math.round((COUNT_MS - 100) / 1000 / FRAME));
    expect(byId('cargo3d-count')).toHaveLength(1);
    const left = byId('cargo3d-button-0')[0];
    act(() => left.props.onPressIn());
    expect(run().state.col).toBe(4);
    frames(12);
    expect(byId('cargo3d-count')).toEqual([]);
    act(() => { vi.advanceTimersByTime(DAS_MS + 8 * ARR_MS); });
    expect(run().state.col).toBe(4);
    act(() => { left.props.onPressOut(); vi.advanceTimersByTime(1); });
    act(() => byId('cargo3d-button-0')[0].props.onPressIn());
    expect(run().state.col).toBe(3);
  });

  it('let go of every held button and key when the device turns mid-hold, and the same button presses again', () => {
    runtime.os = 'web';
    const { update } = mount({ showButtons: true });
    frames(10);
    roomy();
    act(() => byId('cargo3d-button-0')[0].props.onPressIn());
    key('keydown', 'ArrowRight');
    expect(run().state.col).toBe(4);
    // The bar moves to the right dock: its Left never sees a lift.
    update(SIDEWAYS);
    expect(byId('cargo3d-continue-pause')).toHaveLength(1);
    act(() => byId('cargo3d-continue')[0].props.onPress());
    frames(Math.round(COUNT_MS / 1000 / FRAME) + 6);
    expect(byId('cargo3d-count')).toEqual([]);
    act(() => { vi.advanceTimersByTime(DAS_MS + 8 * ARR_MS); });
    expect(run().state.col).toBe(4);
    // Left in its new place presses at once: nothing is left held under its id.
    act(() => byId('cargo3d-button-0')[0].props.onPressIn());
    expect(run().state.col).toBe(3);
    act(() => byId('cargo3d-button-0')[0].props.onPressOut());
    // The arrow key, still physically down, only repeats until a fresh press.
    key('keydown', 'ArrowRight', true);
    expect(run().state.col).toBe(3);
    key('keyup', 'ArrowRight');
    key('keydown', 'ArrowRight');
    expect(run().state.col).toBe(4);
  });

  it('take a tap between two buttons on the bar itself, so it never reaches the play area', () => {
    mount({ showButtons: true });
    frames(1);
    const [bar] = byId('cargo3d-buttons');
    expect(bar.props.pointerEvents).toBeUndefined();
    expect(bar.props.onStartShouldSetResponder()).toBe(true);
    expect(bar.props.accessibilityElementsHidden).toBe(true);
    expect(bar.props.importantForAccessibility).toBe('no-hide-descendants');
    // The bar is drawn first, so every button sits over it.
    const all = tree!.root.findAll((n) => typeof n.type === 'string' && typeof n.props.testID === 'string' && n.props.testID.startsWith('cargo3d-button'));
    expect(all[0].props.testID).toBe('cargo3d-buttons');
  });

  it('take one step for an accessibility activation: ↓ lowers one row, Left slides once, and a finger\'s own press never counts twice', () => {
    mount({ showButtons: true });
    frames(1);
    roomy();
    const row = run().state.row;
    act(() => byId('cargo3d-button-3')[0].props.onAccessibilityTap());
    expect(run().state.soft).toBe(true);
    for (let i = 0; i < 20; i++) {
      frames(1);
      act(() => { vi.advanceTimersByTime(1000 / 60); });
    }
    expect(run().state.soft).toBe(false);
    expect(run().state.row).toBe(row + 1);
    // TalkBack reports only the press: one slide, no repeats.
    act(() => byId('cargo3d-button-0')[0].props.onPress());
    expect(run().state.col).toBe(3);
    act(() => { vi.advanceTimersByTime(DAS_MS + 4 * ARR_MS); });
    expect(run().state.col).toBe(3);
    // A finger's press in, lift and the press that follows in the same release: one slide.
    const left = byId('cargo3d-button-0')[0];
    act(() => { left.props.onPressIn(); left.props.onPressOut(); left.props.onPress(); });
    expect(run().state.col).toBe(2);
    // A press cancelled with no onPress leaves nothing behind: the next activation still steps.
    act(() => { left.props.onPressIn(); left.props.onPressOut(); vi.advanceTimersByTime(1); });
    expect(run().state.col).toBe(1);
    act(() => left.props.onPress());
    expect(run().state.col).toBe(0);
  });

  it('only wake the round while it waits for Continue, as a touch does', () => {
    const { update } = mount({ showButtons: true });
    frames(10);
    pauseAndReturn(update);
    const before = { col: run().state.col, loads: run().state.loads };
    act(() => { byId('cargo3d-button-4')[0].props.onPressIn(); byId('cargo3d-button-4')[0].props.onPressOut(); });
    expect(run().state.pause).toBe('count');
    expect({ col: run().state.col, loads: run().state.loads }).toEqual(before);
  });

  it('are disabled while the round is not in play', () => {
    const { update } = mount({ showButtons: true });
    frames(1);
    update({ active: false });
    expect(buttons().every((b) => b.props.disabled === true)).toBe(true);
    update({ active: true });
    expect(buttons().every((b) => b.props.disabled === false)).toBe(true);
  });
});

describe('Drag feel', () => {
  it('passes the saved stop to the touch surface: 0.80, 1.00 or 1.25 columns per cell, Standard when unset', () => {
    mount();
    expect(runtime.surface!.feel).toBe(1);
    act(() => tree!.unmount());
    for (const [dragFeel, feel] of [['gentle', 0.8], ['standard', 1], ['snappy', 1.25]] as const) {
      mount({ dragFeel });
      expect(runtime.surface!.feel).toBe(feel);
      act(() => tree!.unmount());
    }
  });
});

describe('the web keyboard', () => {
  beforeEach(() => vi.useFakeTimers());

  it('listens only while the board is active: never while the Pause sheet or another sheet is open', () => {
    runtime.os = 'web';
    const { update } = mount();
    frames(1);
    expect(runtime.listeners.get('keydown')?.size).toBe(1);
    expect(runtime.listeners.get('keyup')?.size).toBe(1);
    update({ active: false });
    expect(runtime.listeners.get('keydown')?.size).toBe(0);
    expect(runtime.listeners.get('keyup')?.size).toBe(0);
    const frozen = run().state;
    tap('Space');
    tap('ArrowLeft');
    expect(run().state).toBe(frozen);
    update({ active: true });
    expect(runtime.listeners.get('keydown')?.size).toBe(1);
  });

  it('never listens on a phone or tablet', () => {
    mount();
    expect(runtime.listeners.get('keydown')?.size ?? 0).toBe(0);
  });

  it('plays the round from the keys, and P or Escape opens Pause', () => {
    runtime.os = 'web';
    const onPause = vi.fn();
    mount({ onPause });
    frames(1);
    roomy();
    tap('ArrowLeft');
    expect(run().state.col).toBe(3);
    tap('ArrowRight');
    expect(run().state.col).toBe(4);
    tap('ArrowUp');
    tap('KeyX');
    expect(run().state.piece.turn).toBe(2);
    key('keydown', 'ArrowDown');
    expect(run().state.soft).toBe(true);
    key('keyup', 'ArrowDown');
    expect(run().state.soft).toBe(false);
    tap('KeyH');
    expect(run().state.holdUsed).toBe(true);
    tap('Space');
    expect(run().state.loads).toBe(1);
    tap('KeyP');
    tap('Escape');
    expect(onPause).toHaveBeenCalledTimes(2);
  });

  it('wakes on Space or Enter while the round waits for Continue, and never lands on the waking press', () => {
    runtime.os = 'web';
    for (const code of ['Space', 'Enter']) {
      const { update } = mount();
      frames(10);
      pauseAndReturn(update);
      const loads = run().state.loads, col = run().state.col;
      key('keydown', code);
      expect(byId('cargo3d-count')).toHaveLength(1);
      // Held through the 3, 2, 1 count: its repeats land nothing.
      for (let i = 0; i < 100; i++) {
        key('keydown', code, true);
        frames(1);
      }
      expect(byId('cargo3d-count')).toEqual([]);
      key('keyup', code);
      expect(run().state.loads).toBe(loads);
      expect(run().state.col).toBe(col);
      act(() => tree!.unmount());
      tree = undefined;
    }
  });

  it('lets go of a held key when the window loses focus', () => {
    runtime.os = 'web';
    mount();
    frames(1);
    roomy();
    key('keydown', 'ArrowLeft');
    expect(run().state.col).toBe(3);
    act(() => { for (const f of runtime.listeners.get('blur')!) f({} as Key); });
    act(() => { vi.advanceTimersByTime(DAS_MS + 4 * ARR_MS); });
    expect(run().state.col).toBe(3);
    key('keydown', 'ArrowDown');
    expect(run().state.soft).toBe(true);
    act(() => { for (const f of runtime.listeners.get('blur')!) f({} as Key); });
    expect(run().state.soft).toBe(false);
  });

  it('reads no key while the board mounts inactive, as it does behind a sheet that is still closing', () => {
    runtime.os = 'web';
    mount({ active: false });
    expect(runtime.listeners.get('keydown')?.size ?? 0).toBe(0);
    tap('ArrowLeft');
    tap('Space');
    frames(1);
    expect(run().state.col).toBe(SPAWN_COL);
    expect(run().state.loads).toBe(0);
  });
});

describe('a mouse press on a card or button on the web', () => {
  it('leaves the keyboard to the round while the board is active, and to the sheet while it is not', () => {
    runtime.os = 'web';
    const blur = vi.fn(), control = { blur, closest: () => ({}) };
    vi.stubGlobal('document', { activeElement: control });
    const { update } = mount({ showButtons: true });
    const press = () => {
      const preventDefault = vi.fn();
      for (const f of [...(runtime.listeners.get('mousedown') ?? [])]) f({ target: control, preventDefault } as never);
      return preventDefault.mock.calls.length;
    };
    // The browser never moves its focus to the pressed control, and one focused before gives it up.
    expect(press()).toBe(1);
    expect(blur).toHaveBeenCalledTimes(1);
    update({ active: false });
    expect(press()).toBe(0);
  });
});
