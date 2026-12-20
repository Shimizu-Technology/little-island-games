/**
 * CC1.19 (#431): on the web, pressing and releasing Escape opens Canoe Cargo's Pause sheet and leaves it open.
 *
 * The web's sheet is react-native-web's Modal, which closes itself on Escape's keyup. This mounts the real 3D board
 * beside that Modal's own content, whose keyup listener is the one the browser runs, and sends each key through a small
 * stand-in for the page the way a browser does: the document's listeners first, then the window's, with React allowed to
 * draw in between. A press opened on the way down would be closed by its own keyup; this proves it stays open.
 */
import React, { useEffect, useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

type Listener = (e: FakeKey) => void;
type FakeKey = { type: string; code: string; key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: null; preventDefault(): void; stopPropagation(): void };
const page = vi.hoisted(() => ({ os: 'web', document: new Map<string, Set<(e: never) => void>>(), window: new Map<string, Set<(e: never) => void>>() }));
vi.mock('react-native', () => ({ AccessibilityInfo: {}, View: 'View', Pressable: 'Pressable', Platform: { get OS() { return page.os; } } }));
// The Modal's own code runs as it is; only the View it draws into and its style sheet are stand-ins, as there is no page.
vi.mock('react-native-web/dist/exports/View', () => ({ default: 'View' }));
vi.mock('react-native-web/dist/exports/StyleSheet', () => ({ default: { create: (s: object) => s } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (_: { onFrame: GLFrame }) => null }));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({ CargoStage: class { update() {} render() {} dispose() {} } }));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({ CargoSurface: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/play/Cards', () => ({ DeckCard: 'DeckCard', NextCard: 'NextCard' }));

const target = (map: Map<string, Set<(e: never) => void>>) => ({
  addEventListener: (type: string, f: Listener) => { if (!map.has(type)) map.set(type, new Set()); map.get(type)!.add(f as never); },
  removeEventListener: (type: string, f: Listener) => map.get(type)?.delete(f as never),
});
/** A page with a document and a window: react-native-web reads it once, as it loads, to decide that it runs in a browser. */
function openPage() {
  page.document = new Map(); page.window = new Map();
  const document = { createElement: () => ({}), ...target(page.document) };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', { document, ...target(page.window) });
}
openPage();
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  openPage();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

const { CargoBoard3D } = await import('../src/arcade/games/canoe-cargo/play/Board');
const { cargo3DLevel } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { cargoLevel } = await import('../src/arcade/games/canoe-cargo/engine');
const ModalContent = (await import('react-native-web/dist/exports/Modal/ModalContent' as string)).default as React.ComponentType<{ active: boolean; onRequestClose: () => void; children?: React.ReactNode }>;

const W1 = cargo3DLevel(cargoLevel('w1-2'), new Set(['w1', 'endless'] as const))!;
const opened = { count: 0, resume: () => {} };
/** The arcade screen's part: Pause makes the board inactive and opens the sheet, and the sheet's own close resumes. */
function Game() {
  const [paused, setPaused] = useState(false);
  // The sheet's "Resume play", pressed by hand: no key closes the sheet.
  useEffect(() => { opened.resume = () => setPaused(false); }, []);
  return <>
    <CargoBoard3D level={W1} seed={12345} helper={false} active={!paused} outfit="sunhat" best={null} onResult={() => {}} onTone={() => {}}
      width={390} height={797} overlayTop={48} onPause={() => { opened.count++; setPaused(true); }}/>
    {paused ? <ModalContent active onRequestClose={() => setPaused(false)}><></></ModalContent> : null}
  </>;
}
/** One key event as the browser sends it: up from the document to the window, each listener in turn, React drawing after each. */
async function send(type: 'keydown' | 'keyup', code: string, ctrlKey = false) {
  let stopped = false;
  const key = code === 'Escape' ? 'Escape' : code.replace(/^Key/, '').toLowerCase();
  const e: FakeKey = { type, code, key, repeat: false, ctrlKey, metaKey: false, altKey: false, target: null, preventDefault() {}, stopPropagation() { stopped = true; } };
  for (const at of [page.document, page.window]) {
    if (stopped) return;
    for (const f of [...(at.get(type) ?? [])]) await act(async () => { (f as Listener)(e); });
  }
}
const press = async (code: string) => { await send('keydown', code); await send('keyup', code); };
const sheetOpen = () => tree!.root.findAll((n) => n.type === ModalContent).length === 1;

it('pressing and releasing Escape opens Pause and leaves it open; Escape on the open sheet still closes it', async () => {
  opened.count = 0;
  await act(async () => { tree = create(<Game/>); });
  // The sheet's own listener is there: a sheet drawn now listens for Escape's keyup on the document.
  await act(async () => { tree!.update(<><Game/><ModalContent active onRequestClose={() => {}}><></></ModalContent></>); });
  expect(page.document.get('keyup')?.size).toBe(1);
  await act(async () => { tree!.update(<Game/>); });
  expect(page.document.get('keyup')?.size ?? 0).toBe(0);
  expect(sheetOpen()).toBe(false);
  await press('Escape');
  expect(opened.count).toBe(1);
  expect(sheetOpen()).toBe(true);
  // On the open sheet, Escape closes it, and the same press does not open Pause again.
  await press('Escape');
  expect(sheetOpen()).toBe(false);
  expect(opened.count).toBe(1);
  // And Escape opens it again.
  await press('Escape');
  expect(sheetOpen()).toBe(true);
  expect(opened.count).toBe(2);
});

it('P still opens Pause on the way down and leaves it open', async () => {
  opened.count = 0;
  await act(async () => { tree = create(<Game/>); });
  await send('keydown', 'KeyP');
  expect(sheetOpen()).toBe(true);
  await send('keyup', 'KeyP');
  expect(sheetOpen()).toBe(true);
  expect(opened.count).toBe(1);
});

it('an Escape keyup with no keydown on the board, such as one that closed another sheet, opens nothing', async () => {
  opened.count = 0;
  await act(async () => { tree = create(<Game/>); });
  await send('keyup', 'Escape');
  expect(sheetOpen()).toBe(false);
  expect(opened.count).toBe(0);
});

it('an Escape whose keyup never came back to the board opens nothing later', async () => {
  for (const [why, lose] of [
    // The window lost focus with the key down: another app or tab had the keyup.
    ['blur', async () => { for (const f of [...(page.window.get('blur') ?? [])]) await act(async () => { (f as () => void)(); }); }],
    // P opened Pause with Escape still down, and the child pressed Resume.
    ['P', async () => { await send('keydown', 'KeyP'); expect(sheetOpen()).toBe(true); await act(async () => { opened.resume(); }); }],
  ] as const) {
    await act(async () => { tree = create(<Game/>); });
    await send('keydown', 'Escape');
    await lose();
    opened.count = 0;
    await send('keyup', 'Escape');
    expect(sheetOpen(), why).toBe(false);
    expect(opened.count, why).toBe(0);
    // The next whole press still opens Pause.
    await press('Escape');
    expect(sheetOpen(), why).toBe(true);
    await act(async () => { tree!.unmount(); });
    tree = undefined;
  }
});

it('an Escape that has become a browser shortcut by its keyup opens nothing, then or later', async () => {
  opened.count = 0;
  await act(async () => { tree = create(<Game/>); });
  await send('keydown', 'Escape');
  await send('keyup', 'Escape', true);
  await send('keyup', 'Escape');
  expect(sheetOpen()).toBe(false);
  expect(opened.count).toBe(0);
});
