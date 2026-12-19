/**
 * The "Show me" sheet's start button stays on screen (issue #393). On a phone the lesson is taller than the sheet, so a
 * button at the end of it sat below the screen's edge and a child had to scroll to start. Each lesson now hands its
 * start button to the sheet, which pins it under the part that scrolls.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ os: 'ios' }));
vi.mock('react-native', () => {
  class Value { constructor(public value: number) {} setValue(value: number) { this.value = value; } interpolate() { return 0; } }
  const animation = { start: (done?: (end: { finished: boolean }) => void) => done?.({ finished: true }), stop: () => {} };
  return {
    View: 'View', Image: 'Image', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, flatten: (style: unknown) => Array.isArray(style) ? Object.assign({}, ...style.flat(5).filter(Boolean)) : style },
    PanResponder: { create: () => ({ panHandlers: {} }) }, Platform: { get OS() { return runtime.os; } }, useWindowDimensions: () => ({ width: 402, height: 874, fontScale: 1 }),
    AccessibilityInfo: { sendAccessibilityEvent: () => {} }, Keyboard: { dismiss: () => {} }, BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    Animated: { createAnimatedComponent: (component: unknown) => component, View: 'AnimatedView', Value, timing: () => animation, spring: () => animation },
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect', Text: 'SvgText' }));
vi.mock('../src/ui/fonts', () => ({ useNunitoLoaded: () => false }));
vi.mock('../src/components/motion', () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock('../src/arcade/Art', () => ({ ReefFish: 'ReefFish', Shell: 'Shell' }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoCaptain: 'CargoCaptain', CargoCanoe: 'CargoCanoe', CargoTile: 'CargoTile' }));
const { Sheet, SheetFooter } = await import('../src/components/ui');
const { PlayTeaching } = await import('../src/arcade/PlayTeaching');
const { Teaching } = await import('../src/arcade/Teaching');
const { arcadeGames } = await import('../src/arcade/registry');

let tree: ReactTestRenderer | undefined;
const draw = (node: React.ReactElement) => act(async () => { if (tree) tree.update(node); else tree = create(node, { createNodeMock: () => ({}) }); });
const words = (node: ReactTestInstance): string => node.children.map(child => typeof child === 'string' ? child : words(child)).join('');
const is = (type: string) => (node: ReactTestInstance) => (node.type as unknown) === type;
const starts = (within = tree!.root) => within.findAll(node => is('Pressable')(node) && /I’m ready/.test(words(node)));
const inScroll = () => starts(tree!.root.find(is('ScrollView')));
afterEach(async () => { await act(async () => tree?.unmount()); tree = undefined; runtime.os = 'ios'; });

const game = (id: string) => arcadeGames.find(g => g.id === id)!;
const lessons = (played: () => void): [string, React.ReactElement][] => [
  ['the shared lesson frame', <PlayTeaching key="p" goal="Goal" detail="Detail" onHear={() => {}} onPlay={played}>{null}</PlayTeaching>],
  ...['reef-builder', 'shell-song', 'canoe-cargo'].flatMap(id => [false, true].map((learning): [string, React.ReactElement] =>
    [`${id}${learning ? ' learning' : ''}`, <Teaching key={`${id}${learning}`} game={game(id)} learning={learning} onHear={() => {}} onPlay={played}/>])),
];

it.each(['ios', 'android', 'web'])('every lesson has one start button, outside the part that scrolls, and it starts the game (%s)', async os => {
  runtime.os = os;
  let played = 0;
  for (const [name, lesson] of lessons(() => { played++; })) {
    await draw(<Sheet overGame visible title="Show me" onClose={() => {}}>{lesson}</Sheet>);
    expect(starts(), name).toHaveLength(1);
    expect(inScroll(), name).toHaveLength(0);
    const before = played;
    await act(async () => { starts()[0].props.onPress(); });
    expect(played, name).toBe(before + 1);
  }
});
it('keeps the newest start handler, and goes when its lesson does', async () => {
  const heard: string[] = [];
  const show = (name: string | null) => draw(<Sheet overGame visible title="Show me" onClose={() => {}}>{name && <PlayTeaching goal="Goal" detail="Detail" onHear={() => {}} onPlay={() => heard.push(name)}>{null}</PlayTeaching>}</Sheet>);
  await show('first');
  await show('second');
  await act(async () => { starts()[0].props.onPress(); });
  expect(heard).toEqual(['second']);
  await show(null);
  expect(starts()).toHaveLength(0);
});
it('a footer the caller passes wins, and outside a sheet the children are drawn in place', async () => {
  await draw(<Sheet visible title="Other" onClose={() => {}} footer={'own footer'}><SheetFooter>{'content footer'}</SheetFooter></Sheet>);
  expect([words(tree!.root).includes('own footer'), words(tree!.root).includes('content footer')]).toEqual([true, false]);
  await draw(<SheetFooter>{'content footer'}</SheetFooter>);
  expect(words(tree!.root)).toBe('content footer');
});
