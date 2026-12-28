/**
 * The round cover's gesture (kit3d/coverGesture): on iOS and Android a tap and a pan that do nothing, so a gesture
 * handler on the round below never takes a touch that came down on the cover; on the web the cover alone.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

vi.mock('react-native-gesture-handler', async () => {
  const { createElement } = await import('react');
  return {
    GestureDetector: ({ gesture, children }: { gesture: unknown; children: React.ReactNode }) => createElement('gesture-detector', { gesture }, children),
    Gesture: { Tap: () => ({ kind: 'tap' }), Pan: () => ({ kind: 'pan' }), Race: (...gestures: unknown[]) => ({ race: gestures }) },
  };
});
const native = await import('../src/arcade/kit3d/coverGesture.native');
const web = await import('../src/arcade/kit3d/coverGesture');

describe('the round cover\'s gesture', () => {
  const draw = async (element: React.ReactElement) => { let r!: TestRenderer.ReactTestRenderer; await act(async () => { r = TestRenderer.create(element); }); return r; };
  it('on iOS and Android: the cover carries a tap and a pan that do nothing', async () => {
    const r = await draw(<native.CoverGesture>{React.createElement('cover-view')}</native.CoverGesture>);
    const detector = r.root.findByType('gesture-detector' as never);
    expect(detector.props.gesture).toEqual({ race: [{ kind: 'tap' }, { kind: 'pan' }] });
    expect(detector.findAllByType('cover-view' as never)).toHaveLength(1);
  });
  it('on the web: the cover as it is', async () => {
    const r = await draw(<web.CoverGesture>{React.createElement('cover-view')}</web.CoverGesture>);
    expect(r.root.findAllByType('gesture-detector' as never)).toHaveLength(0);
    expect(r.root.findAllByType('cover-view' as never)).toHaveLength(1);
  });
});
