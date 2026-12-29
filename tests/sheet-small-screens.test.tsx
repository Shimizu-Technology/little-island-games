/**
 * The shared Sheet on small screens (hub/small-screens):
 * - its scroll content ends with the safe area's bottom inset plus the normal spacing, so the last button (Pause's
 *   "Back to level map") is whole and tappable above the screen's edge when scrolled to the end;
 * - while some of its content is below the scroll view's edge it shows "More below" under the scroll view, never over
 *   the content, and the cue goes once the content's end is in view;
 * - `focusOnOpen` gives the focus to a button in it as it opens (Pause, back from How to play), in place of its title.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ os: 'ios', focused: [] as unknown[] }));
vi.mock('react-native', () => {
  class Value {
    constructor(public value: number) {}
    setValue(value: number) { this.value = value; }
    interpolate() { return 0; }
  }
  return {
    View: 'View', Image: 'Image', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, flatten: (style: unknown) => Array.isArray(style) ? Object.assign({}, ...style.flat(5).filter(Boolean)) : style },
    PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { get OS() { return runtime.os; } }, useWindowDimensions: () => ({ width: 320, height: 568, fontScale: 1 }),
    AccessibilityInfo: { sendAccessibilityEvent: (node: unknown) => { runtime.focused.push(node); } }, Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    Animated: { createAnimatedComponent: (component: unknown) => component, View: 'AnimatedView', Value, timing: (value: Value, to: { toValue: number; duration: number }) => ({ start: (done?: (end: { finished: boolean }) => void) => {
      setTimeout(() => { value.setValue(to.toValue); done?.({ finished: true }); }, to.duration);
    } }), spring: () => ({ start: () => {} }) },
  };
});
const insets = { top: 47, bottom: 34, left: 0, right: 0 };
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => insets }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect', Text: 'SvgText' }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
const { Sheet, SHEET_END_SPACE } = await import('../src/components/ui');

let tree: ReactTestRenderer | undefined;
const scroll = () => tree!.root.findAll(n => String(n.type) === 'ScrollView')[0];
const cues = () => tree!.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'sheet-more');
const draw = (element: React.ReactElement) => act(async () => { if (tree) tree.update(element); else tree = create(element, { createNodeMock: () => ({}) }); });
const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
/** The scroll view reports its height, its content's height and its offset, as a device does. */
const report = (view: number, content: number, y = 0) => act(async () => {
  const s: ReactTestInstance = scroll();
  s.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 320, height: view } } });
  s.props.onContentSizeChange(320, content);
  s.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } });
});
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); Object.assign(runtime, { os: 'ios', focused: [] }); });
afterEach(async () => { await act(async () => tree?.unmount()); tree = undefined; vi.runAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('a phone sheet\'s content ends with the safe area\'s bottom inset plus the normal spacing, so its last button is whole above the edge', async () => {
  expect(SHEET_END_SPACE).toBeGreaterThanOrEqual(16);
  await draw(<Sheet visible overGame title="Your game is paused" onClose={() => {}}>{null}</Sheet>);
  const style = scroll().props.contentContainerStyle;
  expect(style.paddingBottom).toBe(insets.bottom + SHEET_END_SPACE);
  // Its gap between controls is the same normal spacing.
  expect(style.paddingBottom - insets.bottom).toBeGreaterThanOrEqual(style.gap);
});

it('"More below" shows while some of the content is below the edge, under the scroll view and never over it, and goes at the end', async () => {
  await draw(<Sheet visible overGame title="Your game is paused" onClose={() => {}}>{null}</Sheet>);
  // Content that fits: no cue.
  await report(400, 380);
  expect(cues()).toHaveLength(0);
  // Pause at 320 x 568 with a level's extra lines: taller than its view.
  await report(400, 560);
  expect(cues()).toHaveLength(1);
  // The strip is the scroll view's next sibling, in the layout (no absolute position), and a screen reader skips it.
  const cue = cues()[0], kids = cue.parent!.children as ReactTestInstance[];
  expect(kids.indexOf(cue)).toBe(kids.indexOf(scroll()) + 1);
  expect(cue.props.style.position).toBeUndefined();
  expect([cue.props.accessibilityElementsHidden, cue.props.importantForAccessibility]).toEqual([true, 'no-hide-descendants']);
  // Scrolled part of the way: the last button is still below the edge, and the cue stays.
  await report(380, 560, 100);
  expect(cues()).toHaveLength(1);
  // Scrolled to the end: the cue goes, and its end stays in view as the scroll view grows back.
  await report(380, 560, 180);
  expect(cues()).toHaveLength(0);
});

it('a `fill` sheet manages its own scrolling and never shows the cue', async () => {
  await draw(<Sheet visible fill title="Sticker book" onClose={() => {}}>{null}</Sheet>);
  expect(tree!.root.findAll(n => String(n.type) === 'ScrollView')).toHaveLength(0);
  expect(cues()).toHaveLength(0);
});

it('`focusOnOpen` sends the screen reader to that button as the sheet opens, and to the title without one', async () => {
  const howTo = { name: 'How to play' };
  let back = true;
  const focusOnOpen = () => back ? howTo as never : null;
  await draw(<Sheet visible overGame title="Your game is paused" onClose={() => {}} focusOnOpen={focusOnOpen}>{null}</Sheet>);
  await wait(300);
  expect(runtime.focused).toEqual([howTo]);
  // Closed, and opened again with no button to go back to: the title, as before.
  back = false;
  await draw(<Sheet visible={false} overGame title="Your game is paused" onClose={() => {}} focusOnOpen={focusOnOpen}>{null}</Sheet>);
  await wait(300);
  await draw(<Sheet visible overGame title="Your game is paused" onClose={() => {}} focusOnOpen={focusOnOpen}>{null}</Sheet>);
  await wait(300);
  expect(runtime.focused).toHaveLength(2);
  expect(runtime.focused[1]).not.toBe(howTo);
});

it('on the web `focusOnOpen` gives that button the keyboard focus once the browser\'s modal is up', async () => {
  runtime.os = 'web';
  let focused = 0;
  const howTo = { focus: () => { focused++; } };
  await draw(<Sheet visible overGame title="Your game is paused" onClose={() => {}} focusOnOpen={() => howTo as never}>{null}</Sheet>);
  expect(focused).toBe(0);
  await wait(0);
  expect(focused).toBe(1);
});
