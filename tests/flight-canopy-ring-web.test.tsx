/**
 * p2.10 (#353 review): Number Canopy's ring button on the web. react-native-web's Pressable waits 50 ms
 * before a press-in, drops a quicker click, and sends a screen reader's click only to onPress, so the web
 * has its own button, like the forest's (Surface.web.tsx). Each way in picks its ring exactly once, at once:
 * a pointer going down, a screen reader's click, or Space or Enter while it has focus.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RingButtonProps } from '../src/arcade/games/fruit-bat-flight/play/ringProps';

const { RingButton } = await import('../src/arcade/games/fruit-bat-flight/play/RingButton.web');

let tree: ReactTestRenderer | undefined;
beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
async function button(over: Partial<RingButtonProps> = {}) {
  const pick = vi.fn();
  const props: RingButtonProps = { ring: 2, label: 'Bottom ring, 7', selected: false, enabled: true, pick, ...over };
  await act(async () => { tree = create(<RingButton {...props}/>); });
  return { el: tree!.root.findByType('div'), pick };
}
const pointer = (over: Record<string, unknown> = {}) => ({ pointerType: 'mouse', button: 0, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...over });
const key = (k: string, over: Record<string, unknown> = {}) => ({ key: k, repeat: false, preventDefault: vi.fn(), ...over });

describe('the web ring button', () => {
  it('is a focusable button that says which ring it is and whether it is chosen', async () => {
    const { el } = await button({ selected: true });
    expect(el.props).toMatchObject({ role: 'button', 'aria-label': 'Bottom ring, 7', 'aria-pressed': true, 'aria-disabled': false, tabIndex: 0, 'data-testid': 'canopy3d-ring-2' });
  });

  it('picks at once as a pointer goes down, however quick the click, and its own click adds nothing', async () => {
    for (const pointerType of ['mouse', 'touch', 'pen']) {
      const { el, pick } = await button();
      const down = pointer({ pointerType });
      // No timers run: the pick is synchronous with the pointer going down.
      el.props.onPointerDown(down);
      expect(pick, pointerType).toHaveBeenCalledTimes(1);
      expect(pick).toHaveBeenCalledWith(2);
      expect(down.preventDefault).toHaveBeenCalled();
      // The browser's click that follows a pointer press carries a click count.
      el.props.onClick({ detail: 1 });
      expect(pick, pointerType).toHaveBeenCalledTimes(1);
    }
  });

  it('ignores a mouse\'s other buttons', async () => {
    const { el, pick } = await button();
    el.props.onPointerDown(pointer({ button: 2 }));
    el.props.onPointerDown(pointer({ button: 1 }));
    expect(pick).not.toHaveBeenCalled();
  });

  it('picks once for a screen reader\'s click, which has no pointer behind it', async () => {
    const { el, pick } = await button();
    el.props.onClick({ detail: 0 });
    expect(pick).toHaveBeenCalledTimes(1);
    expect(pick).toHaveBeenCalledWith(2);
  });

  it('picks once for Space or Enter with focus, not on a key repeat or another key', async () => {
    const { el, pick } = await button();
    const space = key(' ');
    el.props.onKeyDown(space);
    expect(space.preventDefault).toHaveBeenCalled();
    expect(pick).toHaveBeenCalledTimes(1);
    el.props.onKeyDown(key('Enter'));
    expect(pick).toHaveBeenCalledTimes(2);
    el.props.onKeyDown(key(' ', { repeat: true }));
    el.props.onKeyDown(key('a'));
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it('does nothing while the round is paused or over', async () => {
    const { el, pick } = await button({ enabled: false });
    el.props.onPointerDown(pointer());
    el.props.onClick({ detail: 0 });
    el.props.onKeyDown(key('Enter'));
    expect(pick).not.toHaveBeenCalled();
  });
});
