/**
 * react-native-web tells every visitor that a screen reader is running. These boards used to believe it, so in a
 * browser Word Search would ignore the mouse and the finger, and Sudoku never offered larger cells.
 */
import React, { createContext } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { announce, useScreenReader } from '../src/components/screenReader';
import { GridShell } from '../src/puzzles/grid/GridShell';
import { createGrid, type GridSpec } from '../src/puzzles/grid/model';
import type { SearchPuzzle } from '../src/puzzles/words/core';
import { searchEngine } from '../src/puzzles/words/game';
import { WordSearchBoard } from '../src/puzzles/words/WordSearchBoard';
import bank from './fixtures/word-search/bank.json';

const env = vi.hoisted(() => ({
  os: 'web',
  /** What the platform answers: always true on the web. */
  reader: true,
  asked: 0,
  listeners: [] as ((on: boolean) => void)[],
  said: [] as string[],
  /** The grid's drag handlers, as it last made them. */
  pan: {} as Record<string, (event: unknown, gesture: unknown) => void>,
}));
vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isScreenReaderEnabled: async () => { env.asked += 1; return env.reader; },
    addEventListener: (_: string, heard: (on: boolean) => void) => {
      env.listeners.push(heard);
      return { remove: () => { env.listeners = env.listeners.filter((one) => one !== heard); } };
    },
    announceForAccessibility: (words: string) => env.said.push(words),
  },
  Platform: { get OS() { return env.os; } },
  PanResponder: { create: (handlers: typeof env.pan) => { env.pan = handlers; return { panHandlers: {} }; } },
  Pressable: 'Cell',
  ScrollView: 'scroll',
  TextInput: 'input',
  View: 'view',
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-reanimated', async () => {
  const { useRef } = await import('react');
  return { default: { View: 'AnimatedView' }, useAnimatedStyle: (style: () => object) => style(), useSharedValue: (first: number) => { const now = useRef(first); return useRef({ get: () => now.current, set: (next: number) => { now.current = next; } }).current; } };
});
vi.mock('react-native-svg', () => ({ default: 'svg', Circle: 'circle', Line: 'line', Path: 'path', SvgXml: 'picture' }));
vi.mock('../src/components/ui', () => ({ Button: 'button', Copy: 'copy', Heading: 'heading', C: {} }));
vi.mock('../src/components/Text', () => ({ Text: 'text' }));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play: () => true }) }));
vi.mock('../src/puzzles/words/picture-context', () => ({ SearchPicturesContext: createContext({ idFor: () => undefined, load: async () => { throw Error(); } }) }));

let screen: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} });
  Object.assign(env, { os: 'web', reader: true, asked: 0, listeners: [], said: [] });
});
afterEach(async () => {
  if (screen) await act(async () => screen!.unmount());
  screen = undefined;
  vi.unstubAllGlobals();
});
const show = async (board: React.ReactElement) => {
  await act(async () => {
    screen = create(board, { createNodeMock: () => ({ focus() {}, blur() {}, clear() {}, measureInWindow(cb: (x: number, y: number) => void) { cb(0, 0); } }) });
  });
  return screen!.root;
};
const buttons = (root: ReactTestInstance) => root.findAllByType('button' as React.ElementType).map((one) => one.children.join(''));

const heard: boolean[] = [];
function Listener() {
  heard.push(useScreenReader());
  return null;
}

it('takes no screen reader to be running on the web, and does not ask', async () => {
  heard.length = 0;
  await show(<Listener />);
  expect(heard).toEqual([false]);
  expect(env.asked).toBe(0);
  expect(env.listeners).toHaveLength(0);
});

it('follows VoiceOver and TalkBack on a device, and stops listening when it goes', async () => {
  for (const os of ['ios', 'android']) {
    Object.assign(env, { os, reader: true });
    heard.length = 0;
    await show(<Listener />);
    expect(heard.at(-1)).toBe(true);
    await act(async () => env.listeners[0](false));
    expect(heard.at(-1)).toBe(false);
    await act(async () => screen!.unmount());
    screen = undefined;
    expect(env.listeners).toHaveLength(0);
  }
});

it('ignores an answer that arrives after the screen has gone', async () => {
  let answer!: (on: boolean) => void;
  Object.assign(env, { os: 'ios', reader: new Promise<boolean>((done) => { answer = done; }) });
  heard.length = 0;
  await show(<Listener />);
  await act(async () => screen!.unmount());
  screen = undefined;
  await act(async () => answer(true));
  expect(heard).toEqual([false]);
});

it('announces words, and nothing for empty words', () => {
  announce('Wave 1 of 2.');
  announce('');
  expect(env.said).toEqual(['Wave 1 of 2.']);
});

const puzzle = bank.puzzles[0] as SearchPuzzle;
it('Word Search finds a word by dragging in a browser', async () => {
  const dispatch = vi.fn();
  const state = searchEngine.create(puzzle, { version: 1 }, { ownRead: false, supportOff: false });
  const root = await show(<WordSearchBoard state={state} dispatch={dispatch} active width={353} />);
  const surface = () => root.findAll((one) => !!one.props.onResponderGrant)[0];
  expect(surface().props.onStartShouldSetResponder()).toBe(true);
  expect(surface().props.onMoveShouldSetResponder()).toBe(true);
  const columns = puzzle.cells[0].length, size = (surface().props.style.width - 2) / columns, word = puzzle.words[0];
  const at = (cell: number) => ({ nativeEvent: { changedTouches: [{ identifier: 0, locationX: (cell % columns + .5) * size, locationY: (Math.floor(cell / columns) + .5) * size }] } });
  await act(async () => surface().props.onResponderGrant(at(word.cells[0])));
  await act(async () => surface().props.onResponderMove(at(word.cells.at(-1)!)));
  await act(async () => surface().props.onResponderRelease(at(word.cells.at(-1)!)));
  expect(dispatch).toHaveBeenCalledWith(['find-many', [[word.cells[0], word.cells.at(-1), 0]]]);
});

const sudoku: GridSpec = { kind: 'digits', rows: 9, columns: 9, symbols: [...'123456789'], givens: Array(81).fill(0) };
const dispatch = vi.fn();
const grid = () => show(<GridShell spec={sudoku} state={createGrid(sudoku)} active width={333} dispatch={dispatch} />);
const press = (root: ReactTestInstance, label: string) => act(async () => root.findAllByType('button' as React.ElementType).find((one) => one.children.includes(label))!.props.onPress());
const cellSize = (root: ReactTestInstance) => root.findAllByType('Cell' as React.ElementType)[0].props.style.width;
const words = (root: ReactTestInstance) => root.findAllByType('copy' as React.ElementType).map((one) => one.children.join('')).join(' ');

it('a nine-wide grid on a narrow browser enlarges its cells and goes back', async () => {
  const root = await grid();
  expect(cellSize(root)).toBe(37);
  // Nothing else in a browser says which cell is selected, so the caption stays.
  expect(words(root)).toContain('Selected row 1, column 1');
  await press(root, 'Enlarge cells');
  expect(cellSize(root)).toBe(44);
  expect(words(root)).toContain('Drag to move the board.');
  await press(root, 'Fit whole board');
  expect(cellSize(root)).toBe(37);
});

it('a mouse drags the enlarged board to its last column, and a click there chooses that cell', async () => {
  const root = await grid();
  await press(root, 'Enlarge cells');
  const at = (x: number) => ({ nativeEvent: { locationX: x, locationY: 22 } }), moved = (dx: number) => ({ numberActiveTouches: 1, dx, dy: 0 });
  dispatch.mockClear();
  env.pan.onPanResponderGrant(at(300), moved(0));
  env.pan.onPanResponderMove(at(290), moved(-10));
  env.pan.onPanResponderMove(at(150), moved(-150));
  env.pan.onPanResponderRelease(at(150), moved(-150));
  // Dragging only moves the board. The far edge stops it: 396 of board in 333 of room.
  expect(dispatch).not.toHaveBeenCalled();
  env.pan.onPanResponderGrant(at(325), moved(0));
  env.pan.onPanResponderRelease(at(325), moved(0));
  expect(dispatch).toHaveBeenCalledWith({ type: 'select', cell: 8 });
});

it('on a device one finger still chooses a cell on an enlarged board', async () => {
  Object.assign(env, { os: 'ios', reader: false });
  const root = await grid();
  await press(root, 'Enlarge cells');
  expect(words(root)).toContain('Two fingers move the board.');
  const at = (x: number) => ({ nativeEvent: { locationX: x, locationY: 22 } }), moved = (dx: number) => ({ numberActiveTouches: 1, dx, dy: 0 });
  dispatch.mockClear();
  env.pan.onPanResponderGrant(at(300), moved(0));
  env.pan.onPanResponderMove(at(150), moved(-150));
  env.pan.onPanResponderRelease(at(150), moved(-150));
  expect(dispatch).toHaveBeenCalledWith({ type: 'select', cell: 3 });
});

it('the same grid on a device stays whole for VoiceOver', async () => {
  Object.assign(env, { os: 'ios', reader: true });
  expect(buttons(await grid())).not.toContain('Enlarge cells');
});
