/**
 * CC1.15 (issue #263), review round 1: the real Canoe Cargo play surface offers VoiceOver's five custom moves only while
 * the round is active, and each action the reader sends reaches the board as that one move. The gesture library is
 * a stand-in here, because the surface's touches are covered in the board and gesture tests; this file is about
 * the actions the surface lists and what each one sends.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ os: 'ios' }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Platform: { get OS() { return phone.os; } }, AccessibilityInfo: {} }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args) }));
vi.mock('react-native-reanimated', () => ({ useSharedValue: (value: unknown) => ({ value }) }));
vi.mock('react-native-gesture-handler', () => {
  // Every builder call returns the same builder, so the surface can chain its gesture set-up as it does on a phone.
  const builder = (): unknown => new Proxy({}, { get: (_t, _name, self) => () => self });
  return {
    Gesture: { Pan: builder, Tap: builder, Race: builder },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
});

const { CargoSurface } = await import('../src/arcade/games/canoe-cargo/play/Surface');
const { CARGO_ACTIONS } = await import('../src/arcade/games/canoe-cargo/play/voice');

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  if (tree) act(() => tree!.unmount());
  tree = undefined;
  phone.os = 'ios';
  vi.unstubAllGlobals();
});

const render = (active: boolean, send?: (a: string) => void, tap = () => {}) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const none = () => {};
  act(() => {
    tree = create(<CargoSurface active={active} cell={30} label="Canoe Cargo" top={0}
      begin={none} slide={none} pull={none} flick={none} tap={tap} lift={none} act={send}/>);
  });
  return tree!.root.find((n) => n.props.testID === 'cargo3d-touch');
};

describe('VoiceOver custom moves on the real play surface', () => {
  it('lists the five moves while active and sends each one as itself', () => {
    const sent: string[] = [];
    const view = render(true, (a) => sent.push(a));
    expect(view.props.accessibilityActions).toEqual(CARGO_ACTIONS);
    for (const { name } of CARGO_ACTIONS) view.props.onAccessibilityAction({ nativeEvent: { actionName: name } });
    expect(sent).toEqual(['left', 'right', 'rotate', 'drop', 'hold']);
    // An action the surface does not list (VoiceOver's own activate, say) is not a move.
    view.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    expect(sent).toHaveLength(5);
  });

  it('turns the bundle on a double tap: iOS sends its own event, Android an "activate" action', () => {
    const sent: string[] = [], taps: string[] = [];
    render(true, (a) => sent.push(a), () => taps.push('tap')).props.onAccessibilityTap();
    expect([taps, sent]).toEqual([['tap'], []]);
    phone.os = 'android';
    const view = render(true, (a) => sent.push(a));
    const actions = view.props.accessibilityActions as { name: string; label: string }[];
    expect(actions.map((a) => `${a.name}:${a.label}`)).toEqual(['left:Left', 'right:Right', 'activate:Turn', 'drop:Drop', 'hold:Deck']);
    for (const { name } of actions) view.props.onAccessibilityAction({ nativeEvent: { actionName: name } });
    expect(sent).toEqual(['left', 'right', 'rotate', 'drop', 'hold']);
  });

  it('lists no moves and takes none while it is not active', () => {
    const sent: string[] = [];
    const view = render(false, (a) => sent.push(a));
    expect(view.props.accessibilityActions).toBeUndefined();
    expect(view.props.onAccessibilityAction).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it('lists no moves when the board gives it none to send', () => {
    const view = render(true);
    expect(view.props.accessibilityActions).toBeUndefined();
    expect(view.props.onAccessibilityAction).toBeUndefined();
  });
});
