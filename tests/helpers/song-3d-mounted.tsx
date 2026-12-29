/**
 * The 3D Shell Song board (SS1.12, issue #611) mounted as the arcade will mount it, for its view and behaviour tests:
 * the real board, runner, engine, layout and surfaces, on a fake clock, with the real voice pools over fake players
 * (`song-3d-audio.ts`). React Native is a set of host stand-ins; the GL surface keeps the frames the board hands it.
 *
 * A test file mocks each module itself (mocks lift to the top of the file that names them) and takes the stand-ins from
 * here: `vi.mock('react-native', async () => (await import('./helpers/song-3d-mounted')).reactNative)`.
 */
import React, { useLayoutEffect, useRef } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { WebGLRenderer } from 'three';
import { vi } from 'vitest';
import type { GLFrame } from '../../src/arcade/kit3d/GLStage';
import type { ArcadeFixedResult } from '../../src/arcade/plays';
import type { ArcadeLevel, ArcadeResult } from '../../src/arcade/types';
import type { Song3DRect } from '../../src/arcade/games/shell-song/play/layout';
import { fakeAudio, fakeClock, type FakeAudio } from './song-3d-audio';
import { nunitoWidth } from './nunito';

export const runtime = {
  os: 'ios' as 'ios' | 'web',
  reader: false,
  reduced: false,
  fontScale: 1,
  /** Nunito has loaded (`ui/fonts.tsx`); until then the board draws in the system font. */
  nunito: true,
  felt: [] as string[],
  gl: null as null | { onFrame: GLFrame; active: boolean },
};

export const reactNative = {
  View: 'View',
  Pressable: 'Pressable',
  Platform: { get OS() { return runtime.os; } },
  useWindowDimensions: () => ({ width: 0, height: 0, scale: 2, fontScale: runtime.fontScale }),
  AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }), announceForAccessibility: () => {} },
  StyleSheet: { flatten: (s: unknown) => flatten(s) },
};
export const svg = { default: 'Svg', Path: 'Path', G: 'G', Circle: 'Circle', Ellipse: 'Ellipse', Line: 'Line', Polygon: 'Polygon', Rect: 'Rect' };
export const text = { Text: 'Text' };
export const motion = { useReducedMotion: () => runtime.reduced };
export const screenReader = { useScreenReader: () => runtime.reader, announce: () => {} };
export const fonts = { useNunitoLoaded: () => runtime.nunito };
export const islander = { useActiveIslanderLook: () => ({ skinTone: 'earth', hairStyle: 'curls', hairColor: 'auburn', outfit: 'sundress', hat: 'none', accessory: 'none' }) };
/** Exercise the stage's startup without a native GL surface. */
export function drawOpeningShore(onFrame: GLFrame) {
  const renderer = { render() {} } as unknown as WebGLRenderer;
  onFrame(renderer, 393, 759, 1 / 60);
  onFrame(renderer, 393, 759, 1 / 60);
}

export const glStage = {
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    const started = useRef(false);
    useLayoutEffect(() => {
      if (!p.active || started.current) return;
      started.current = true;
      drawOpeningShore(p.onFrame);
    }, [p.active, p.onFrame]);
    return null;
  },
};
export const haptics = { impactAsync: () => {}, notificationAsync: () => {}, selectionAsync: () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} };
export const feelModule = async (original: () => Promise<object>) => ({ ...(await original()), feel: (kind: string) => { runtime.felt.push(kind); } });

function flatten(s: unknown): Record<string, unknown> {
  if (!s) return {};
  if (Array.isArray(s)) return Object.assign({}, ...s.map(flatten));
  if (typeof s === 'function') return flatten((s as (o: { pressed: boolean }) => unknown)({ pressed: false }));
  return s as Record<string, unknown>;
}
export const styleOf = (n: ReactTestInstance) => flatten(n.props.style);

export type Mounted = {
  tree: ReactTestRenderer;
  audio: FakeAudio;
  ends: ArcadeFixedResult[];
  results: [ArcadeResult, boolean | undefined][];
  props: BoardProps;
  update(p: Partial<BoardProps>): void;
  unmount(): void;
};
type BoardProps = { level: ArcadeLevel | 'endless'; seed: number; helper: boolean; active: boolean; width: number; height: number; listenOnly?: boolean; onPause?: () => void };

/** Mounts the real board. Call after `vi.useFakeTimers()`. */
export async function mountBoard(p: Partial<BoardProps> & { level: ArcadeLevel | 'endless'; width: number; height: number }, sound = true): Promise<Mounted> {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { Song3DBoard } = await import('../../src/arcade/games/shell-song/play/Board3D');
  const audio = await fakeAudio({ sound, feel: kind => { runtime.felt.push(kind); } });
  const ends: ArcadeFixedResult[] = [];
  const results: [ArcadeResult, boolean | undefined][] = [];
  const onEnd = (f: ArcadeFixedResult) => { ends.push(f); };
  const onResult = (r: ArcadeResult, h?: boolean) => { results.push([r, h]); };
  let props: BoardProps = { seed: 1, helper: false, active: true, ...p };
  const el = () => <Song3DBoard {...props} outfit="island" onTone={audio.tone} onEnd={onEnd} onResult={onResult} clock={fakeClock}/>;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(el()); });
  const m: Mounted = {
    tree, audio, ends, results,
    get props() { return props; },
    update(next) {
      props = { ...props, ...next };
      audio.setActive(props.active);
      act(() => tree.update(el()));
      if (next.width !== undefined || next.height !== undefined) measureArena(tree, props);
    },
    unmount() { act(() => tree.unmount()); },
  };
  return m;
}

export function measureArena(tree: ReactTestRenderer, size?: { width: number; height: number }) {
  const [root] = hostsById(tree, 'song3d-board');
  const { width, height } = size ?? root.parent!.props;
  act(() => root.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));
}

/**
 * Lays out every measured label with real Nunito widths; `web` reports them as the web does, in whole points
 * (`offsetWidth`); `factor` stands in for another font (the system font before Nunito loads).
 */
export function measureText(tree: ReactTestRenderer, web = false, factor = 1, reportArena = true) {
  if (reportArena) measureArena(tree);
  act(() => {
    for (const n of tree.root.findAll(x => typeof x.props.testID === 'string' && x.props.testID.startsWith('song3d-measure-') && typeof x.type === 'string')) {
      const t = n.props.testID.slice('song3d-measure-'.length);
      n.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: web ? Math.round(nunitoWidth(t, 15, '800ExtraBold') * factor) : nunitoWidth(t, 15, '800ExtraBold') * factor, height: 21 } } });
    }
  });
}

/** Host elements with their rectangle in the board's points, every absolutely placed ancestor's offset added. */
export function rectOf(n: ReactTestInstance): Song3DRect {
  let x = 0, y = 0;
  const own = styleOf(n);
  for (let p: ReactTestInstance | null = n.parent; p; p = p.parent) {
    if (typeof p.type !== 'string') continue;
    const s = styleOf(p);
    if (s.position === 'absolute') { x += Number(s.left ?? 0); y += Number(s.top ?? 0); }
  }
  return { x: x + Number(own.left ?? 0), y: y + Number(own.top ?? 0), width: Number(own.width ?? 0), height: Number(own.height ?? 0) };
}
/** A host's test id: `testID`, or the web surface's `data-testid`. */
const idOf = (n: ReactTestInstance): string | undefined => n.props.testID ?? n.props['data-testid'];
export const hostsById = (tree: ReactTestRenderer, id: string | RegExp) =>
  tree.root.findAll(n => { const t = idOf(n); return typeof n.type === 'string' && typeof t === 'string' && (typeof id === 'string' ? t === id : id.test(t)); });
export const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');
export const overlaps = (a: Song3DRect, b: Song3DRect) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height - 1e-6 && b.y < a.y + a.height - 1e-6;
export const inside = (a: Song3DRect, b: Song3DRect) => a.x >= b.x - 1e-6 && a.y >= b.y - 1e-6 && a.x + a.width <= b.x + b.width + 1e-6 && a.y + a.height <= b.y + b.height + 1e-6;

/** Every element a screen reader could find: accessible, or with a role or label, and not hidden with its subtree. */
export function readerElements(tree: ReactTestRenderer): ReactTestInstance[] {
  const hidden = (n: ReactTestInstance): boolean => {
    for (let p: ReactTestInstance | null = n; p; p = p.parent) if (p.props?.accessibilityElementsHidden || p.props?.importantForAccessibility === 'no-hide-descendants') return true;
    return false;
  };
  return tree.root.findAll(n => typeof n.type === 'string' && n.props.accessible !== false
    && (n.props.accessible === true || n.props.accessibilityRole !== undefined || n.props.accessibilityLabel !== undefined || n.props.onAccessibilityTap !== undefined || n.props.accessibilityActions !== undefined)
    && !hidden(n));
}
