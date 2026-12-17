/**
 * A closing sheet stays mounted for its exit and takes every touch while it does. One that closes
 * onto a running game goes at once, so the child's first tap reaches the board.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(value: number) { this.value = value; } interpolate() { return 0; } }
  return {
    View: 'View', Image: 'Image', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, flatten: (style: unknown) => Array.isArray(style) ? Object.assign({}, ...style.flat(5).filter(Boolean)) : style },
    PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    // Animations never finish here, as if the exit were still playing.
    Animated: { createAnimatedComponent: (component: unknown) => component, View: 'AnimatedView', Value, timing: () => ({ start: () => {} }), spring: () => ({ start: () => {} }) },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect', Text: 'SvgText' }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
const { Sheet } = await import('../src/components/ui');

let tree: ReactTestRenderer;
const sheet = (visible: boolean, snap: boolean) => <Sheet visible={visible} snap={snap} title="Show me" onClose={() => {}}>{null}</Sheet>;
const open = () => tree.root.find(n => (n.type as unknown) === 'Modal').props.visible;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await act(async () => tree.unmount()); vi.unstubAllGlobals(); });

it('goes at once when it closes onto a running game, and opens again after', async () => {
  await act(async () => { tree = create(sheet(true, false)); });
  expect(open()).toBe(true);
  await act(async () => tree.update(sheet(false, true)));
  expect(open()).toBe(false);
  await act(async () => tree.update(sheet(true, true)));
  expect(open()).toBe(true);
});
it('plays its exit everywhere else', async () => {
  await act(async () => { tree = create(sheet(true, false)); });
  await act(async () => tree.update(sheet(false, false)));
  expect(open()).toBe(true);
});
it('is used by the sheets that close onto a round, never when another sheet follows', () => {
  const screen = readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8');
  expect(screen).toContain('visible={paused && !sheet} snap={playing && !sheet}');
  expect(screen).toContain('visible={sheet === "teach"} snap={playing && !paused}');
  expect(screen).toContain('visible={sheet === "leave"} snap={playing && !paused}');
});
