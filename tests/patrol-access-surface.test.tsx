/**
 * What a screen reader can do on Palm Patrol's real play surface, as a phone draws it (Surface.native.tsx), and as the
 * boards use it. The gesture library is a stand-in: touches are covered in the board and gesture tests.
 *
 * iOS sends a double tap to `onAccessibilityTap` alone. Without it, iOS touches the middle of the surface, which would
 * send the Islander there. Android sends an "activate" action. Both send "increment" and "decrement" for a swipe up and
 * down on an adjustable control.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (f: (...a: unknown[]) => void, ...a: unknown[]) => f(...a) }));
vi.mock('react-native-gesture-handler', () => {
  const chain: unknown = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Manual: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
const surfaces = {
  phone: (await import('../src/arcade/games/palm-patrol/play/Surface.native')).PatrolSurface,
  fallback: (await import('../src/arcade/games/palm-patrol/play/Surface')).PatrolSurface,
};

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  if (tree) act(() => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});
function mount(kind: keyof typeof surfaces, quiet?: boolean) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const did: string[] = [], Surface = surfaces[kind], touch = (name: string) => () => { did.push(name); };
  act(() => {
    tree = create(<Surface active label="Palm grove" quiet={quiet} down={touch('down')} move={touch('move')} up={touch('up')} cancel={touch('cancel')}
      tap={touch('toss')} slide={dir => { did.push(dir > 0 ? 'right' : 'left'); }}/>);
  });
  return { view: tree!.root.find(n => n.props.testID === 'patrol-touch' && typeof n.type === 'string'), did };
}

describe('a screen reader on Palm Patrol\'s play surface', () => {
  for (const kind of ['phone', 'fallback'] as const) {
    it(`tosses on a double tap on iOS and Android, and slides right on a swipe up and left on a swipe down (${kind})`, () => {
      const { view, did } = mount(kind);
      expect(view.props).toMatchObject({ accessible: true, accessibilityRole: 'adjustable', accessibilityLabel: 'Palm grove' });
      act(() => view.props.onAccessibilityTap());
      for (const actionName of ['activate', 'increment', 'decrement']) act(() => view.props.onAccessibilityAction({ nativeEvent: { actionName } }));
      expect(did).toEqual(['toss', 'toss', 'right', 'left']);
    });

    it(`offers no moves on Number Grove's beach, and a double tap there touches nothing (${kind})`, () => {
      const { view, did } = mount(kind, true);
      expect(view.props.accessibilityActions).toBeUndefined();
      expect(view.props.accessibilityRole).toBeUndefined();
      // It must be there: with none, iOS would touch the middle of the beach and toss at that beetle.
      act(() => view.props.onAccessibilityTap());
      expect(did).toEqual([]);
    });
  }
});
