/**
 * The sheets that close onto a running game (Pause, Show me, Back to the map). A native modal takes every touch until
 * it has gone, and iOS can lose its dismissal and leave an unseen one over the game, so these are drawn in the screen
 * and stop taking touches the moment they start to close.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ reduced: false, os: 'ios', back: [] as (() => boolean)[], focused: 0, keyboard: 0 }));
vi.mock('react-native', () => {
  class Value {
    stop = () => {};
    constructor(public value: number) {}
    setValue(value: number) { this.stop(); this.value = value; }
    interpolate() { return 0; }
  }
  return {
    View: 'View', Image: 'Image', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, flatten: (style: unknown) => Array.isArray(style) ? Object.assign({}, ...style.flat(5).filter(Boolean)) : style },
    PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { get OS() { return runtime.os; } }, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AccessibilityInfo: { sendAccessibilityEvent: () => { runtime.focused++; } }, Keyboard: { dismiss: () => { runtime.keyboard++; } },
    BackHandler: { addEventListener: (_: string, go: () => boolean) => { runtime.back.push(go); return { remove: () => { runtime.back = runtime.back.filter(f => f !== go); } }; } },
    // Animations take their real time and arrive at the end; a new one, or setValue, stops the one before.
    Animated: { createAnimatedComponent: (component: unknown) => component, View: 'AnimatedView', Value, timing: (value: Value, to: { toValue: number; duration: number }) => ({ start: (done?: (end: { finished: boolean }) => void) => {
      value.stop();
      const timer = setTimeout(() => { value.stop = () => {}; value.setValue(to.toValue); done?.({ finished: true }); }, to.duration);
      value.stop = () => { clearTimeout(timer); value.stop = () => {}; done?.({ finished: false }); };
    } }), spring: () => ({ start: () => {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect', Text: 'SvgText' }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => runtime.reduced }));
const { Sheet } = await import('../src/components/ui');
const { sendReaderTo } = await import('../src/components/readerFocus');

let tree: ReactTestRenderer | undefined, closed: string[] = [];
type Props = { visible: boolean; overGame?: boolean };
const sheet = (title: string, props: Props) => <Sheet key={title} title={title} onClose={() => { closed.push(title); }} {...props}>{null}</Sheet>;
const all = (type: string) => tree!.root.findAll(node => (node.type as unknown) === type);
const over = () => all('View').filter(node => node.props.testID === 'sheet-over-game');
const opacity = () => (all('AnimatedView')[0].props.style[1].opacity as { value: number }).value;
const draw = (...sheets: React.ReactElement[]) => act(async () => {
  const at = { createNodeMock: () => ({}) };
  if (tree) tree.update(<>{sheets}</>); else tree = create(<>{sheets}</>, at);
});
const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); Object.assign(runtime, { reduced: false, os: 'ios', back: [], focused: 0, keyboard: 0 }); closed = []; });
afterEach(async () => { await act(async () => tree?.unmount()); tree = undefined; vi.runAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([['ios', false], ['ios', true], ['android', false]])('is never a native modal, and lets touches through as soon as it starts to close (%s, Reduce Motion %s)', async (os, reduced) => {
  Object.assign(runtime, { os, reduced });
  for (let round = 0; round < 3; round++) {
    await draw(sheet('Show me', { visible: true, overGame: true }));
    await wait(300);
    expect([all('Modal').length, over().length, opacity()]).toEqual([0, 1, 1]);
    expect(over()[0].props).toMatchObject({ pointerEvents: 'auto', accessibilityViewIsModal: true, accessibilityElementsHidden: false, importantForAccessibility: 'auto' });
    await draw(sheet('Show me', { visible: false, overGame: true }));
    // Still fading out, and already out of the way of a finger or a screen reader.
    expect(over()[0].props).toMatchObject({ pointerEvents: 'none', accessibilityViewIsModal: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    await wait(200);
    expect(over()).toHaveLength(0);
  }
});
it('does what a modal did by itself: the keyboard goes, a screen reader starts at the title, and Back or escape closes it', async () => {
  await draw(sheet('Show me', { visible: false, overGame: true }));
  expect([runtime.keyboard, runtime.focused, runtime.back.length]).toEqual([0, 0, 0]);
  await draw(sheet('Show me', { visible: true, overGame: true }));
  // Not before it can be seen.
  expect([runtime.keyboard, runtime.focused, runtime.back.length]).toEqual([1, 0, 1]);
  await wait(300);
  expect(runtime.focused).toBe(1);
  // Drawn again with a new onClose, as the arcade screen does, it keeps its place in line for Back.
  const back = runtime.back[0];
  await draw(sheet('Show me', { visible: true, overGame: true }));
  expect(runtime.back[0]).toBe(back);
  expect(runtime.back[0]()).toBe(true);
  over()[0].props.onAccessibilityEscape();
  expect(closed).toEqual(['Show me', 'Show me']);
  await draw(sheet('Show me', { visible: false, overGame: true }));
  expect(runtime.back).toHaveLength(0);
});
it('one sheet follows another at once, there and back, and only the open one takes touches', async () => {
  const pair = (first: boolean) => draw(sheet('Paused', { visible: first, overGame: true }), sheet('Show me', { visible: !first, overGame: true }));
  await pair(true);
  await wait(300);
  for (const first of [false, true, false]) {
    await pair(first);
    expect(over().map(node => node.props.pointerEvents)).toEqual(first ? ['auto', 'none'] : ['none', 'auto']);
    await wait(1000);
    expect(over().map(node => node.props.pointerEvents)).toEqual(['auto']);
  }
});
it('opened again while it closes, it stays', async () => {
  await draw(sheet('Show me', { visible: true, overGame: true }));
  await wait(300);
  await draw(sheet('Show me', { visible: false, overGame: true }));
  await wait(100);
  await draw(sheet('Show me', { visible: true, overGame: true }));
  await wait(1000);
  expect([over()[0].props.pointerEvents, opacity()]).toEqual(['auto', 1]);
});
it('on the web it stays a modal, for its keyboard focus, and goes at once', async () => {
  runtime.os = 'web';
  await draw(sheet('Show me', { visible: true, overGame: true }));
  await wait(300);
  expect([over().length, all('Modal')[0].props.visible]).toEqual([0, true]);
  await draw(sheet('Show me', { visible: false, overGame: true }));
  expect(all('Modal')[0].props.visible).toBe(false);
});
it('sends a screen reader only where there is one to send, and never in a browser, which has no such call', () => {
  const sent = ['ios', 'android', 'web'].map(os => { runtime.os = os; runtime.focused = 0; sendReaderTo({} as never); sendReaderTo(null); return runtime.focused; });
  expect(sent).toEqual([1, 1, 0]);
});
it('every other sheet is a modal and plays its exit', async () => {
  await draw(sheet('Sticker book', { visible: true }));
  await draw(sheet('Sticker book', { visible: false }));
  expect([over().length, all('Modal')[0].props.visible]).toEqual([0, true]);
  await wait(200);
  expect(all('Modal')[0].props.visible).toBe(false);
});
it('is how the round\'s own sheets work, beside the screen they cover, and leaving a round never leaves it paused', () => {
  const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
  for (const own of ['pauseOpen', 'sheet === "leave"', 'sheet === "teach"']) expect(screen).toContain(`\n    <Sheet overGame visible={${own}} `);
  expect(screen).toContain('\n    </View>\n    <Sheet overGame visible={pauseOpen}');
  // Pause shows only in a round, and never behind another sheet (issue #308).
  expect(screen).toContain('const pauseOpen = playing && paused && !sheet;');
  // Back to the game's name when they close, never to the Map button, which ends the round.
  expect(screen).toMatch(/<Heading ref=\{gameName\}[^>]*>\s*\{game\.name\}/);
  // A header with no title (the "controls" mode) sends it to Pause instead.
  expect(screen).toContain('sendReaderTo(gameName.current ?? pauseRef.current)');
  // Both ways out of a round (Pause's "Back to level map" and the header's "Leave round") share one handler. Once the
  // child really leaves, it closes the sheet and ends both pause and play; only a failed save keeps the round open.
  expect(screen).toMatch(/onPress=\{leaveRound\}[^\n]*Back to level map/);
  expect(screen).toMatch(/onPress=\{leaveRound\}[^\n]*Leave round/);
  expect(screen).toMatch(/function leaveRound\(\) \{\n    setSheet\(null\);\n    if \(!finishError && !saveFixed\(\)\) return;\n[^\n]*\n    setPaused\(false\); setPlaying\(false\);/);
});
