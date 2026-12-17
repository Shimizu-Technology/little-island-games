/**
 * A closing sheet stays mounted for its exit and takes every touch while it does. One that closes
 * onto a running game goes at once, so the child's first tap reaches the board.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ reduced: false }));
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
    PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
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

let tree: ReactTestRenderer | undefined;
type Props = { visible: boolean; snap?: boolean; queue?: boolean };
const sheet = (title: string, props: Props) => <Sheet key={title} title={title} onClose={() => {}} {...props}>{null}</Sheet>;
const modal = (n = 0) => tree!.root.findAll(node => (node.type as unknown) === 'Modal')[n];
const open = (n = 0) => modal(n).props.visible as boolean;
const progress = () => (modal().findAll(node => (node.type as unknown) === 'AnimatedView')[0].props.style[1].opacity as { value: number }).value;
const draw = (...sheets: React.ReactElement[]) => act(async () => { if (tree) tree.update(<>{sheets}</>); else tree = create(<>{sheets}</>); });
const wait = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.reduced = false; });
afterEach(async () => { await act(async () => tree?.unmount()); tree = undefined; vi.runAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([false, true])('goes at once when it closes onto a running game, and opens again after (Reduce Motion %s)', async reduced => {
  runtime.reduced = reduced;
  await draw(sheet('Show me', { visible: false }));
  await draw(sheet('Show me', { visible: true }));
  await wait(300);
  expect([open(), progress()]).toEqual([true, 1]);
  await draw(sheet('Show me', { visible: false, snap: true }));
  expect([open(), progress()]).toEqual([false, 0]);
  await draw(sheet('Show me', { visible: true, snap: true }));
  await wait(300);
  expect([open(), progress()]).toEqual([true, 1]);
});
it('plays its exit everywhere else', async () => {
  await draw(sheet('Show me', { visible: true }));
  await draw(sheet('Show me', { visible: false }));
  expect(open()).toBe(true);
  await wait(200);
  expect(open()).toBe(false);
});

// iOS drops a modal presented while another is up or closing: React would think the second is open and nothing would show.
const pair = (first: boolean, second: boolean, snap: boolean) => draw(sheet('Paused', { visible: first, snap, queue: true }), sheet('Show me', { visible: second, snap, queue: true }));
it.each([[true, 350], [false, 530]])('one sheet follows another, there and back, and never two at once (snap %s)', async (snap, gap) => {
  await pair(true, false, snap);
  await wait(300);
  for (const toSecond of [true, false, true]) {
    const [from, to] = toSecond ? [0, 1] : [1, 0];
    await pair(!toSecond, toSecond, snap);
    for (let ms = 0; ms < gap; ms += 10) {
      expect(open(to), `${ms} ms`).toBe(false);
      await wait(10);
    }
    expect([open(from), open(to)]).toEqual([false, true]);
    await wait(1000);
    expect([open(from), open(to)]).toEqual([false, true]);
  }
});
it('a sheet that was still waiting and is closed again never shows', async () => {
  await pair(true, false, true);
  await pair(false, true, true);
  await wait(100);
  await pair(false, false, true);
  await wait(1000);
  expect([open(0), open(1)]).toEqual([false, false]);
});
it('is how the round\'s own sheets work, and leaving a round never leaves it paused', () => {
  const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
  for (const own of ['paused && !sheet', 'sheet === "leave"', 'sheet === "teach"']) expect(screen).toContain(`<Sheet queue visible={${own}} snap={playing} `);
  expect(screen).toMatch(/onPress=\{\(\) => \{ setSheet\(null\); setPaused\(false\); setPlaying\(false\);[^\n]*Leave round/);
});
