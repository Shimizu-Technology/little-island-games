/**
 * Word Search letters on the web. A screen reader presses a letter with a click no pointer made; react-native-web has
 * no `onAccessibilityTap`, so such a click used to do nothing. The grid is one Tab stop, and the letter that has focus
 * is the one Space and Enter choose.
 */
import React, { createContext } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SearchPuzzle } from '../src/puzzles/words/core';
import { searchEngine } from '../src/puzzles/words/game';
import { WordSearchBoard } from '../src/puzzles/words/WordSearchBoard';
import bank from './fixtures/word-search/bank.json';

vi.mock('react-native', () => ({
  AccessibilityInfo: {}, Platform: { OS: 'web' }, ScrollView: 'scroll', TextInput: 'input', View: 'view',
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: 'svg', Circle: 'circle', Line: 'line', SvgXml: 'picture' }));
vi.mock('../src/components/ui', () => ({ Button: 'button', Copy: 'copy', Heading: 'heading', C: {} }));
vi.mock('../src/components/Text', () => ({ Text: 'text' }));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play: () => true }) }));
vi.mock('../src/puzzles/words/picture-context', () => ({ SearchPicturesContext: createContext({ idFor: () => undefined, load: async () => { throw Error(); } }) }));

const puzzle = bank.puzzles[0] as SearchPuzzle, columns = puzzle.cells[0].length, word = puzzle.words[0].cells;
const start = () => searchEngine.create(puzzle, { version: 1 }, { ownRead: false, supportOff: false });
let screen: ReactTestRenderer | undefined, keydown: (e: object) => void, focused: number[];
beforeEach(() => {
  focused = [];
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', { addEventListener: (_: string, heard: typeof keydown) => { keydown = heard; }, removeEventListener() {} });
});
afterEach(async () => {
  if (screen) await act(async () => screen!.unmount());
  screen = undefined;
  vi.unstubAllGlobals();
});
async function show(state = start(), active = true) {
  const dispatch = vi.fn();
  const letterNodes = puzzle.cells.flat().map((_, i) => ({ focus: () => { focused.push(i); } }));
  await act(async () => {
    screen = create(<WordSearchBoard state={state} dispatch={dispatch} active={active} width={353}/>, {
      createNodeMock: () => ({ measureInWindow(cb: (x: number, y: number) => void) { cb(0, 0); }, querySelectorAll: () => letterNodes }),
    });
  });
  return dispatch;
}
const letters = () => screen!.root.findAll(n => n.type === ('view' as unknown) && n.props.accessibilityRole === 'button');
const click = (i: number, detail = 0) => act(async () => { letters()[i].props.onClick({ detail }); });
/** A key pressed while focus is in the grid, or on one of the buttons under it. */
const press = async (key: string, where: 'grid' | 'button' = 'grid') => {
  const preventDefault = vi.fn();
  const target = { closest: (selector: string) => selector.includes('word-search-keyboard') || (where === 'grid' && selector.includes('search-grid')) ? {} : null };
  await act(async () => { keydown({ key, target, preventDefault }); });
  return preventDefault;
};

it('finds a word from two screen reader clicks, and says which letter is chosen', async () => {
  const dispatch = await show();
  await click(word[0]);
  expect(letters().map(n => n.props['aria-pressed']).indexOf(true)).toBe(word[0]);
  expect(dispatch).not.toHaveBeenCalled();
  await click(word.at(-1)!);
  expect(dispatch.mock.calls).toEqual([[['find', word[0], word.at(-1), 0]]]);
  expect(letters().some(n => n.props['aria-pressed'])).toBe(false);
});

it('leaves a click that came from a finger or mouse to the grid, which has already dealt with it', async () => {
  await show();
  await click(word[0], 1);
  expect(letters().some(n => n.props['aria-pressed'])).toBe(false);
});

it('starts a drag on the grid, but not from the made-up mouse press a screen reader sends to a letter', async () => {
  await show();
  const grid = screen!.root.findByProps({ testID: 'search-grid' }), asked = (letter: boolean) => ({ target: { closest: () => letter ? {} : null } });
  for (const name of ['onStartShouldSetResponder', 'onMoveShouldSetResponder']) {
    expect(grid.props[name](asked(false)), name).toBe(true);
    expect(grid.props[name](asked(true)), name).toBe(false);
  }
});

it('ignores clicks while the board is inactive', async () => {
  const dispatch = await show(start(), false);
  await click(word[0]); await click(word.at(-1)!);
  expect(dispatch).not.toHaveBeenCalled();
});

it('is one Tab stop; arrows move the focus itself, and Enter chooses the letter that has it', async () => {
  const dispatch = await show(), stops = () => letters().flatMap((n, i) => n.props.tabIndex === 0 ? [i] : []);
  expect(stops()).toEqual([0]);
  await press('ArrowRight'); await press('ArrowDown');
  expect(focused).toEqual([1, columns + 1]);
  expect(stops()).toEqual([columns + 1]);
  // A screen reader can put focus on any letter itself.
  await act(async () => { letters()[word[0]].props.onFocus(); });
  expect(stops()).toEqual([word[0]]);
  expect(await press('Enter')).toHaveBeenCalled();
  await act(async () => { letters()[word.at(-1)!].props.onFocus(); });
  await press(' ');
  expect(dispatch.mock.calls).toEqual([[['find', word[0], word.at(-1), 0]]]);
});

it('keeps Space, Enter and arrows for the button that has focus, while Escape still cancels', async () => {
  await show();
  for (const key of ['Enter', ' ', 'ArrowRight']) expect(await press(key, 'button'), key).not.toHaveBeenCalled();
  expect(letters().some(n => n.props['aria-pressed'])).toBe(false);
  expect(focused).toEqual([]);
  await click(word[0]);
  await press('Escape', 'button');
  expect(letters().some(n => n.props['aria-pressed'])).toBe(false);
});

it('says where a hint starts, which is otherwise only a drawn ring', async () => {
  await show(searchEngine.step(start(), ['hint'], puzzle)!.state);
  const named = letters().flatMap((n, i) => /hint starts here/.test(n.props.accessibilityLabel) ? [i] : []);
  expect(named).toHaveLength(1);
  expect(puzzle.words.map(w => w.cells[0])).toContain(named[0]);
  const status = screen!.root.find(n => n.props.accessibilityLiveRegion === 'polite');
  expect(status.props.accessibilityLabel).toContain(`It starts here. Row ${Math.floor(named[0] / columns) + 1}, column ${named[0] % columns + 1}.`);
  expect(status.children.join('')).toBe('It starts here.');
});
