/**
 * Issue #444: this checks what a screen reader can do on Beach Ball's real touch area, as a phone draws it (Surface.native.tsx)
 * and in the Node fallback, and what it hears there. Only the gesture library is a stand-in, and it keeps the
 * surface's own touch handlers, so the test can send the touch iOS sends when nothing answers a double tap.
 *
 * iOS gives a VoiceOver double tap to `onAccessibilityTap` alone; without one it touches the middle of the view.
 * Android never calls `onAccessibilityTap` and sends an "activate" action. Both send "increment" and "decrement"
 * for a swipe up and down on an adjustable control.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mode } from '../src/arcade/games/beach-ball/play/controls';
import { surfaceLabel } from '../src/arcade/games/beach-ball/play/words';

type TouchEvent = { changedTouches: { id: number; x: number; y: number }[]; allTouches: { id: number; x: number; y: number }[] };
type Handler = (e: TouchEvent, manager: { begin(): void; activate(): void; end(): void; fail(): void }) => void;
const gesture = vi.hoisted(() => ({ on: {} as Record<string, unknown> }));

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (f: (...a: unknown[]) => void, ...a: unknown[]) => f(...a) }));
vi.mock('react-native-gesture-handler', () => {
  const chain: unknown = new Proxy({}, { get: (_, name: string) => (given: unknown) => { gesture.on[name] = given; return chain; } });
  return { Gesture: { Manual: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
const phone = (await import('../src/arcade/games/beach-ball/play/Surface.native')).BeachSurface;
const fallback = (await import('../src/arcade/games/beach-ball/play/Surface')).BeachSurface;

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  if (tree) act(() => tree!.unmount());
  tree = undefined;
  gesture.on = {};
  vi.unstubAllGlobals();
});
function mount(Surface: typeof phone) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const to = { down: vi.fn(), move: vi.fn(), up: vi.fn(), cancel: vi.fn(), tap: vi.fn(), slide: vi.fn() };
  act(() => { tree = create(<Surface active label="Beach court." {...to}/>); });
  const view = tree!.root.find(n => n.props.testID === 'beach-touch' && typeof n.type === 'string');
  return { view, to };
}
/** Touches the middle of the court through the surface's own gesture, as a finger does. */
function touchMiddle() {
  const at = [{ id: 1, x: 195, y: 422 }], manager = { begin() {}, activate() {}, end() {}, fail() {} };
  (gesture.on.onTouchesDown as Handler)({ changedTouches: at, allTouches: at }, manager);
  (gesture.on.onTouchesUp as Handler)({ changedTouches: at, allTouches: at }, manager);
}
/** Sends a VoiceOver double tap the way React Native's iOS view answers it: to the tap handler, or else as a touch in the middle. */
function iosDoubleTap(view: ReactTestInstance) {
  act(() => {
    if (view.props.onAccessibilityTap) view.props.onAccessibilityTap();
    else touchMiddle();
  });
}
const action = (view: ReactTestInstance, actionName: string) => act(() => view.props.onAccessibilityAction({ nativeEvent: { actionName } }));
function expectNoTouch(to: ReturnType<typeof mount>['to']) {
  for (const touch of [to.down, to.move, to.up, to.cancel]) expect(touch).not.toHaveBeenCalled();
}

describe('a screen reader on the phone\'s touch area', () => {
  it('hears an adjustable court with the board\'s own label', () => {
    const { view } = mount(phone);
    expect(view.props).toMatchObject({ accessible: true, accessibilityRole: 'adjustable', accessibilityLabel: 'Beach court.' });
    // TalkBack offers a double tap and the swipes only for actions the view lists, so the list itself is pinned.
    expect(view.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['activate', 'increment', 'decrement']);
  });

  it('runs the reader\'s tap once for an iOS double tap, and no touch reaches the court', () => {
    const { view, to } = mount(phone);
    iosDoubleTap(view);
    expect(to.tap).toHaveBeenCalledTimes(1);
    expect(to.slide).not.toHaveBeenCalled();
    expectNoTouch(to);
  });

  it('runs the reader\'s tap once for Android\'s "activate" action', () => {
    const { view, to } = mount(phone);
    action(view, 'activate');
    expect(to.tap).toHaveBeenCalledTimes(1);
    expect(to.slide).not.toHaveBeenCalled();
    expectNoTouch(to);
  });

  it('slides right on a swipe up and left on a swipe down, with no tap', () => {
    const { view, to } = mount(phone);
    action(view, 'increment');
    action(view, 'decrement');
    expect(to.slide.mock.calls).toEqual([[1], [-1]]);
    expect(to.tap).not.toHaveBeenCalled();
    expectNoTouch(to);
  });

  it('still sends a finger\'s own touch to the court, and not to the reader\'s tap', () => {
    const { to } = mount(phone);
    touchMiddle();
    expect(to.down).toHaveBeenCalledWith(1, 195, 422);
    expect(to.up).toHaveBeenCalledWith(1);
    expect(to.tap).not.toHaveBeenCalled();
  });
});

it('follows the same rule in the Node fallback', () => {
  const { view, to } = mount(fallback);
  expect(view.props).toMatchObject({ accessible: true, accessibilityRole: 'adjustable' });
  expect(view.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual(['activate', 'increment', 'decrement']);
  act(() => view.props.onAccessibilityTap());
  expect(to.tap).toHaveBeenCalledTimes(1);
  action(view, 'activate');
  expect(to.tap).toHaveBeenCalledTimes(2);
  action(view, 'increment');
  action(view, 'decrement');
  expect(to.slide.mock.calls).toEqual([[1], [-1]]);
});

describe('the court\'s label', () => {
  const modes: Mode[] = ['solo', 'together'];

  it('names the swipes that slide the paddle while a phone match plays, and never a drag', () => {
    expect(surfaceLabel('solo')).toBe('Beach court. Swipe up to slide your paddle right, or down to slide it left.');
    // The reader's slides move Seat 0's paddle alone (run.ts `readerSlide`), so the words promise nothing more.
    expect(surfaceLabel('together')).toBe('Beach court. Swipe up to slide the bottom paddle right, or down to slide it left. Swipes do not move the top paddle.');
    for (const mode of modes) expect(surfaceLabel(mode)).not.toMatch(/drag|double tap/i);
  });

  it('says when the match waits, counts down, is paused or is over, and then names no slide', () => {
    for (const mode of modes) {
      expect(surfaceLabel(mode, { hold: 'tap' })).toBe('Beach court. Double tap to continue.');
      expect(surfaceLabel(mode, { hold: 'count' })).toBe('Beach court. Get ready.');
      expect(surfaceLabel(mode, { hold: 'paused' })).toBe('Beach court. Paused.');
      expect(surfaceLabel(mode, { over: true })).toBe('Beach court. The match is over.');
      // Pausing during the celebration holds a match that is already over.
      expect(surfaceLabel(mode, { over: true, hold: 'paused' })).toBe('Beach court. The match is over.');
    }
  });

  it('names the pointer\'s moves in a browser, which has no swipes', () => {
    expect(surfaceLabel('solo', { web: true })).toBe('Beach court. Drag anywhere to slide your paddle.');
    expect(surfaceLabel('together', { web: true })).toBe('Beach court. Each player drags in their own half to slide their paddle.');
    for (const mode of modes) {
      expect(surfaceLabel(mode, { web: true })).not.toMatch(/swipe/i);
      expect(surfaceLabel(mode, { web: true, hold: 'tap' })).toBe('Beach court. Tap to continue.');
      expect(surfaceLabel(mode, { web: true, hold: 'count' })).toBe('Beach court. Get ready.');
      expect(surfaceLabel(mode, { web: true, hold: 'paused' })).toBe('Beach court. Paused.');
      expect(surfaceLabel(mode, { web: true, over: true })).toBe('Beach court. The match is over.');
    }
  });
});
