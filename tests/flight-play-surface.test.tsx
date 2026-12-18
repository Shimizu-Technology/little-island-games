/**
 * p2.04 (issue #188): a tap counts when the finger goes down (spec: Lift and fall), on the web and on
 * a phone. Every finger that goes down is a tap, a second finger too; lifting does nothing.
 */
import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { FlightSurfaceProps } from '../src/arcade/games/fruit-bat-flight/play/touchSurface';

const gesture = vi.hoisted(() => ({ handlers: {} as Record<string, (e: unknown, m: unknown) => void>, manager: { begin: vi.fn(), activate: vi.fn(), end: vi.fn(), fail: vi.fn() } }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args) }));
vi.mock('react-native-gesture-handler', () => {
  const builder: Record<string, unknown> = {};
  for (const name of ['enabled', 'shouldCancelWhenOutside']) builder[name] = () => builder;
  for (const name of ['onTouchesDown', 'onTouchesUp', 'onTouchesCancelled', 'onTouchesMove'])
    builder[name] = (fn: (e: unknown, m: unknown) => void) => {
      gesture.handlers[name] = fn;
      return builder;
    };
  return { Gesture: { Manual: () => builder }, GestureDetector: ({ children }: { children: unknown }) => children };
});

type Memo = { type: (p: FlightSurfaceProps) => React.ReactElement<Record<string, (...a: unknown[]) => void>> };
const props = (tap: () => void, active = true): FlightSurfaceProps => ({ active, label: 'Fruit Bat Flight', tap });

describe('on the web', async () => {
  const { FlightSurface } = await import('../src/arcade/games/fruit-bat-flight/play/Surface.web');
  const el = (tap: () => void, active = true) => (FlightSurface as unknown as Memo).type(props(tap, active));
  const pointer = (extra: Record<string, unknown> = {}) => ({ pointerType: 'touch', button: 0, preventDefault: () => {}, ...extra });

  it('taps as the pointer goes down, for every finger, and never on the way up', () => {
    const tap = vi.fn(), e = el(tap);
    e.props.onPointerDown(pointer());
    expect(tap).toHaveBeenCalledTimes(1);
    e.props.onPointerDown(pointer({ pointerId: 2 }));
    expect(tap).toHaveBeenCalledTimes(2);
    expect(e.props.onPointerUp).toBeUndefined();
    // A pointer's own click is not another tap; a screen reader's activation (no pointer) is.
    e.props.onClick({ detail: 1 });
    expect(tap).toHaveBeenCalledTimes(2);
    e.props.onClick({ detail: 0 });
    expect(tap).toHaveBeenCalledTimes(3);
  });

  it('takes no tap while paused, and none from a right click', () => {
    const tap = vi.fn();
    el(tap, false).props.onPointerDown(pointer());
    el(tap).props.onPointerDown(pointer({ pointerType: 'mouse', button: 2 }));
    expect(tap).not.toHaveBeenCalled();
  });
});

describe('on a phone', async () => {
  const { FlightSurface } = await import('../src/arcade/games/fruit-bat-flight/play/Surface.native');
  it('taps on touches down, one for each finger that went down, and nothing as fingers lift', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const tap = vi.fn();
    let tree: ReturnType<typeof create> | undefined;
    act(() => { tree = create(<FlightSurface {...props(tap)}/>); });
    const view = tree!.root.find((n) => n.props.testID === 'flight3d-touch');
    gesture.handlers.onTouchesDown({ changedTouches: [{}], allTouches: [{}] }, gesture.manager);
    expect(tap).toHaveBeenCalledTimes(1);
    expect(gesture.manager.activate).toHaveBeenCalledTimes(1);
    // Two fingers at once, then a third while they are down: three more taps.
    gesture.handlers.onTouchesDown({ changedTouches: [{}, {}], allTouches: [{}, {}] }, gesture.manager);
    gesture.handlers.onTouchesDown({ changedTouches: [{}], allTouches: [{}, {}, {}] }, gesture.manager);
    expect(tap).toHaveBeenCalledTimes(4);
    gesture.handlers.onTouchesUp({ changedTouches: [{}], allTouches: [{}] }, gesture.manager);
    expect(tap).toHaveBeenCalledTimes(4);
    // VoiceOver's double-tap lifts.
    view.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    expect(tap).toHaveBeenCalledTimes(5);
    act(() => tree!.unmount());
    vi.unstubAllGlobals();
  });
});

describe('a screen reader\'s activation while paused', async () => {
  const { FlightSurface: Native } = await import('../src/arcade/games/fruit-bat-flight/play/Surface.native');
  const { FlightSurface: Fallback } = await import('../src/arcade/games/fruit-bat-flight/play/Surface');
  it('takes no tap on a phone or in the fallback while the board is paused, and one while it plays', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const Surface of [Native, Fallback]) {
      const tap = vi.fn();
      for (const active of [false, true]) {
        let tree: ReturnType<typeof create> | undefined;
        act(() => { tree = create(<Surface {...props(tap, active)}/>); });
        tree!.root.find((n) => n.props.testID === 'flight3d-touch').props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
        act(() => tree!.unmount());
      }
      expect(tap).toHaveBeenCalledTimes(1);
    }
    vi.unstubAllGlobals();
  });
});
