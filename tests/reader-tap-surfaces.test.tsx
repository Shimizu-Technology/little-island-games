/**
 * A VoiceOver double tap on the play surfaces of Crab Crossing, Rail Parade and Fruit Bat Flight, as a phone draws them
 * (Surface.native.tsx) and in the Node fallback (Surface.tsx). Only the gesture library is a stand-in, and it keeps the
 * surface's own touch handlers, so the test can send the touch iOS sends when nothing answers a double tap.
 *
 * iOS gives a VoiceOver double tap to `onAccessibilityTap` alone; without one it touches the middle of the view.
 * Android never calls `onAccessibilityTap` and sends an "activate" action. So each surface answers both, with the same
 * handler, and one double tap on either platform runs it exactly once.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';

const gesture = vi.hoisted(() => ({ on: {} as Record<string, unknown> }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (f: (...a: unknown[]) => void, ...a: unknown[]) => f(...a) }));
vi.mock('react-native-gesture-handler', () => {
  const chain: unknown = new Proxy({}, { get: (_, name: string) => (given: unknown) => { gesture.on[name] = given; return chain; } });
  return { Gesture: { Manual: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});

const { SURFACE_HINT } = await import('../src/arcade/games/crab-crossing/play/touchSurface');
const crab = { phone: (await import('../src/arcade/games/crab-crossing/play/Surface.native')).CrossingSurface, fallback: (await import('../src/arcade/games/crab-crossing/play/Surface')).CrossingSurface };
const rail = { phone: (await import('../src/arcade/games/rail-parade/play/Surface.native')).ParadeSurface, fallback: (await import('../src/arcade/games/rail-parade/play/Surface')).ParadeSurface };
const bat = { phone: (await import('../src/arcade/games/fruit-bat-flight/play/Surface.native')).FlightSurface, fallback: (await import('../src/arcade/games/fruit-bat-flight/play/Surface')).FlightSurface };

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  if (tree) act(() => tree!.unmount());
  tree = undefined;
  gesture.on = {};
  vi.unstubAllGlobals();
});
function render(element: React.ReactElement, testID: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  act(() => { tree = create(element); });
  return tree!.root.find(n => n.props.testID === testID && typeof n.type === 'string');
}
/**
 * Sends a VoiceOver double tap the way React Native's iOS view answers it: to the tap handler, or else as a touch in the
 * middle, which a disabled gesture ignores. Returns which path iOS took, so a test can require the tap handler.
 */
function iosDoubleTap(view: ReactTestInstance): 'reader tap' | 'middle touch' {
  let path: 'reader tap' | 'middle touch' = 'middle touch';
  act(() => {
    if (view.props.onAccessibilityTap) { path = 'reader tap'; view.props.onAccessibilityTap(); }
    else if (gesture.on.enabled !== false) {
      const at = [{ id: 1, absoluteX: 195, absoluteY: 422 }], manager = { begin() {}, activate() {}, end() {}, fail() {} };
      type Handler = (e: { changedTouches: typeof at; allTouches: typeof at }, m: typeof manager) => void;
      (gesture.on.onTouchesDown as Handler)({ changedTouches: at, allTouches: at }, manager);
      (gesture.on.onTouchesUp as Handler | undefined)?.({ changedTouches: at, allTouches: at }, manager);
    }
  });
  return path;
}
const androidActivate = (view: ReactTestInstance) => act(() => view.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
const touches = () => ({ down: vi.fn(), move: vi.fn(), up: vi.fn(), cancel: vi.fn() });
function expectNoTouch(to: ReturnType<typeof touches>) {
  for (const touch of [to.down, to.move, to.up, to.cancel]) expect(touch).not.toHaveBeenCalled();
}

describe('Crab Crossing', () => {
  for (const [where, Surface] of Object.entries(crab)) {
    const mount = () => {
      const to = { ...touches(), hop: vi.fn(), check: vi.fn() };
      return { to, view: render(<Surface active label="Crossing." {...to}/>, 'crossing-touch') };
    };
    it(`${where}: an iOS double tap hops forward once, the way "activate" does, with no touch`, () => {
      const { view, to } = mount();
      expect(iosDoubleTap(view)).toBe('reader tap');
      expect(to.hop.mock.calls).toEqual([['up']]);
      expect(to.check).not.toHaveBeenCalled();
      expectNoTouch(to);
      androidActivate(view);
      expect(to.hop.mock.calls).toEqual([['up'], ['up']]);
    });
    it(`${where}: Android's "activate" hops forward once and keeps the other actions`, () => {
      const { view, to } = mount();
      expect(view.props).toMatchObject({ accessible: true, accessibilityRole: 'button', accessibilityLabel: 'Crossing.', accessibilityHint: SURFACE_HINT });
      expect(view.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['activate', 'left', 'right', 'back', 'check']);
      androidActivate(view);
      expect(to.hop).toHaveBeenCalledTimes(1);
      expect(to.hop).toHaveBeenCalledWith('up');
      expectNoTouch(to);
    });
  }
});

describe('Rail Parade', () => {
  for (const [where, Surface] of Object.entries(rail)) {
    const mount = () => {
      const to = { ...touches(), turn: vi.fn(), go: vi.fn() };
      return { to, view: render(<Surface active label="Parade." {...to}/>, 'parade-touch') };
    };
    it(`${where}: an iOS double tap goes once, the way "activate" does, with no touch and no turn`, () => {
      const { view, to } = mount();
      expect(iosDoubleTap(view)).toBe('reader tap');
      expect(to.go).toHaveBeenCalledTimes(1);
      expect(to.turn).not.toHaveBeenCalled();
      expectNoTouch(to);
      androidActivate(view);
      expect(to.go).toHaveBeenCalledTimes(2);
    });
    it(`${where}: Android's "activate" goes once and keeps the turn actions`, () => {
      const { view, to } = mount();
      expect(view.props).toMatchObject({ accessible: true, accessibilityRole: 'button', accessibilityLabel: 'Parade.' });
      expect(view.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['activate', 'up', 'right', 'down', 'left']);
      androidActivate(view);
      expect(to.go).toHaveBeenCalledTimes(1);
      expect(to.turn).not.toHaveBeenCalled();
      expectNoTouch(to);
    });
  }
});

describe('Fruit Bat Flight', () => {
  for (const [where, Surface] of Object.entries(bat)) {
    const mount = (active: boolean) => {
      const tap = vi.fn();
      return { tap, view: render(<Surface active={active} label="Forest." tap={tap}/>, 'flight3d-touch') };
    };
    it(`${where}: an iOS double tap lifts once, the way "activate" does`, () => {
      const { view, tap } = mount(true);
      expect(iosDoubleTap(view)).toBe('reader tap');
      expect(tap).toHaveBeenCalledTimes(1);
      androidActivate(view);
      expect(tap).toHaveBeenCalledTimes(2);
    });
    it(`${where}: Android's "activate" lifts once`, () => {
      const { view, tap } = mount(true);
      expect(view.props).toMatchObject({ accessible: true, accessibilityRole: 'button', accessibilityLabel: 'Forest.' });
      expect(view.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['activate']);
      androidActivate(view);
      expect(tap).toHaveBeenCalledTimes(1);
    });
    it(`${where}: neither lifts while the flight is not playing`, () => {
      const { view, tap } = mount(false);
      expect(iosDoubleTap(view)).toBe('reader tap');
      androidActivate(view);
      expect(tap).not.toHaveBeenCalled();
    });
  }
});
