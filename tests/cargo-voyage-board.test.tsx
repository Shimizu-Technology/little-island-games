/**
 * CC1.20 (#262): the 3D Number Voyage board as React mounts it, with a test-supplied CARGO_3D set
 * holding "learn" (this file empties the exported set as it loads). The GL surface, the harbor and the touch surface are
 * stand-ins that record what the board asks of them; the round itself is real, on a proved seed.
 *
 * Covers: the harbor framed in Number Voyage mode, no hearts and the level's sum in their place, the
 * live row sums read from the rules' own `cargoRowPreview` (portrait band, landscape right-dock card),
 * matching rows marked in gold and in words, the "Tide makes room!" wave and its Continue (focused for
 * VoiceOver, Space and Enter wake it, a waking touch only wakes), and the copy behind the switch.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import type { CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import type { ArcadePlay } from '../src/arcade/plays';
import type { ArcadeLevel, LevelId } from '../src/arcade/types';
import { cargoShipped, restoreCargoSwitch } from './helpers/cargo-switch';

type Touch = { begin(): void; slide(c: number): void; pull(on: boolean): void; flick(): void; tap(): void; lift(): void; active: boolean; label: string };
const runtime = vi.hoisted(() => ({
  os: 'ios',
  gl: null as null | { onFrame: GLFrame; active: boolean },
  run: null as null | CargoRun,
  views: [] as CargoView[],
  surface: null as null | Touch,
  listeners: new Map<string, Set<(e: unknown) => void>>(),
  focus: [] as unknown[],
}));
vi.mock('react-native', () => ({ AccessibilityInfo: {}, View: 'View', Pressable: 'Pressable', Platform: { get OS() { return runtime.os; } } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (node: unknown) => { runtime.focus.push(node); } }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/scene', () => ({
  CargoStage: class {
    update(run: CargoRun, view: CargoView) {
      runtime.run = run;
      runtime.views.push(view);
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Surface', () => ({
  CargoSurface: (p: Touch) => {
    runtime.surface = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/canoe-cargo/play/Cards', () => ({ DeckCard: 'DeckCard', NextCard: 'NextCard' }));
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
afterAll(restoreCargoSwitch);

const { CargoBoard3D } = await import('../src/arcade/games/canoe-cargo/play/Board');
const { cargo3DLevel, cargoScoredSeed, voyageGoals, CARGO_3D } = await import('../src/arcade/games/canoe-cargo/play/choose');
const { withCargo3D } = await import('../src/arcade/games/canoe-cargo/play/entry');
const { cargoLevel } = await import('../src/arcade/games/canoe-cargo/engine');
const { cargoResult, cellsAt, createCargo3D, landingRow } = await import('../src/arcade/games/canoe-cargo/cargo/engine');
const { cargoRowPreview } = await import('../src/arcade/games/canoe-cargo/cargo/voyage');
const { cargoTarget, voyageSum } = await import('../src/arcade/games/canoe-cargo/cargo/pace');
const { harborFraming } = await import('../src/arcade/games/canoe-cargo/three/view');
const words = await import('../src/arcade/games/canoe-cargo/play/words');
const { finishPlace, HUD, HUD_SNUG, sumLayout } = await import('../src/arcade/games/canoe-cargo/play/layout');
const { boardCovers } = await import('../src/arcade/games/canoe-cargo/play/covers');
const { buttonRects } = await import('../src/arcade/games/canoe-cargo/play/buttonLayout');
const Cards = await vi.importActual<typeof import('../src/arcade/games/canoe-cargo/play/Cards')>('../src/arcade/games/canoe-cargo/play/Cards');
const { bundles } = await import('../src/arcade/games/canoe-cargo/cargo/bundles');

const ON = new Set(['learn'] as const);
const LEARN = (id: LevelId) => cargo3DLevel(cargoLevel(id), ON)!;
const FRAME = 1 / 60;
const PORTRAIT = { width: 390, height: 797 };
const LANDSCAPE = { width: 844, height: 369 };

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { os: 'ios', gl: null, run: null, views: [], surface: null, listeners: new Map(), focus: [] });
  vi.stubGlobal('window', {
    addEventListener: (type: string, f: (e: unknown) => void) => { if (!runtime.listeners.has(type)) runtime.listeners.set(type, new Set()); runtime.listeners.get(type)!.add(f); },
    removeEventListener: (type: string, f: (e: unknown) => void) => runtime.listeners.get(type)?.delete(f),
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

/** The Continue button's native node, as the reader-focus call receives it. */
const CONTINUE_NODE = { node: 'continue' };
function mount(over: Partial<React.ComponentProps<typeof CargoBoard3D>> = {}) {
  const props: React.ComponentProps<typeof CargoBoard3D> = {
    level: LEARN('learn-1'), seed: 12345, helper: false, active: true, outfit: 'island', best: null, onResult: vi.fn(), onEnd: vi.fn(), onTone: vi.fn(),
    overlayTop: 48, ...PORTRAIT, ...over,
  };
  act(() => { tree = create(<CargoBoard3D {...props}/>, { createNodeMock: (el) => ((el.props as { testID?: string }).testID === 'cargo3d-continue' ? CONTINUE_NODE : null) }); });
  return props;
}
const frames = (n: number, dt = FRAME) => {
  for (let i = 0; i < n; i++) act(() => runtime.gl!.onFrame({} as never, 1, 1, dt));
};
const byId = (id: string): ReactTestInstance[] => tree!.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
const textOf = (n: ReactTestInstance): string => n.findAll((c) => (c.type as unknown) === 'Text').map((t) => t.children.filter((c) => typeof c === 'string').join('')).join(' ');
const run = () => runtime.run!;
/** A round without its frame clock (ticks and the leftover of the last frame), which runs on even while nothing moves. */
const clockless = (s: CargoRun['state']) => ({ ...s, tick: 0, carry: 0 });
/** Every row the sums show, in order. */
const shownRows = () => byId('cargo3d-sums')[0]?.findAll((n) => ['cargo3d-sum-row', 'cargo3d-sum-past', 'cargo3d-sum-match'].includes(n.props.testID as string) && typeof n.type === 'string') ?? [];
function key(code: string, type: 'keydown' | 'keyup' = 'keydown') {
  const e = { type, code, key: code === 'Space' ? ' ' : code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault() {} };
  act(() => { for (const f of [...(runtime.listeners.get(type) ?? [])]) f(e); });
}
/** Lands every bundle where it appears until the hold fills and Number Voyage's wave comes. */
function fillTheHold() {
  for (let i = 0; i < 200 && !run().state.rescues; i++) {
    act(() => run().press('drop'));
    frames(12);
  }
  expect(run().state.rescues).toBe(1);
}

describe('the Number Voyage board', () => {
  it('frames the harbor in Number Voyage mode with no hearts, the level\'s sum in their place, and its proved seed', () => {
    const level = LEARN('learn-3');
    mount({ level });
    frames(2);
    expect(runtime.views.at(-1)!.mode).toBe('number-voyage');
    expect(clockless(run().state)).toEqual(clockless(createCargo3D('learn-3', cargoScoredSeed(level, 12345), false)));
    expect(level.seeds).toContain(cargoScoredSeed(level, 12345));
    expect(byId('cargo3d-hearts')).toEqual([]);
    const sum = byId('cargo3d-sum')[0];
    expect(sum.props.accessibilityLabel).toBe('Make rows that add up to 12');
    expect(textOf(sum)).toBe('MAKE 12');
    // The canoes pill stays.
    expect(byId('cargo3d-canoes')[0].props.accessibilityLabel).toBe('0 of 5 canoes');
    // VoiceOver hears the sum on the touch surface too.
    expect(runtime.surface!.label).toContain('Number Voyage. Make rows that add up to 12');
  });

  it('shows the live row sums from the rules\' own cargoRowPreview in the fixed 44 pt band under the hold, and follows every slide and turn', () => {
    mount();
    frames(2);
    const framing = harborFraming(PORTRAIT.width, PORTRAIT.height, { top: 0, bottom: 0, left: 0, right: 0 }, 48, false, 'number-voyage');
    const band = byId('cargo3d-sums')[0];
    expect(band.props.style).toMatchObject({ left: framing.sumBand!.x, top: framing.sumBand!.y, width: framing.sumBand!.width, height: 44 });
    const sum = voyageSum('learn-1');
    for (const move of ['left', 'left', 'rotate', 'right', 'right', 'right', 'rotate', 'right', 'left'] as const) {
      act(() => run().press(move));
      frames(1);
      const rows = cargoRowPreview(run().state);
      expect(rows.length).toBeGreaterThan(0);
      const layout = sumLayout(framing, rows.length)!;
      const shown = shownRows();
      expect(shown).toHaveLength(rows.length);
      shown.forEach((n, i) => expect(textOf(n)).toBe(layout.slots[i].short ? words.rowWordsShort(rows[i], sum) : words.rowWords(rows[i], sum)));
      expect(band.props.accessibilityLabel).toBe(words.rowsLabel(rows, sum));
    }
  });

  it('marks a row that makes the sum in warm gold and with "✓ match", and a row that misses with the sum it missed', () => {
    mount({ level: LEARN('learn-5') });
    frames(2);
    const s = run().state, target = voyageSum('learn-5');
    // An empty hold but the keel row, which the bundle will finish where it lands.
    const empty: CargoRun['state']['board'] = s.board.map(() => null);
    const at = { ...s, board: empty };
    const cells = cellsAt(at.piece, landingRow(at), at.col), keel = Math.max(...cells.map(([r]) => r));
    const mine = cells.filter(([r]) => r === keel).map(([, c]) => c), rest = 9 - mine.length;
    const fill = (total: number) => {
      // Spread `total` over the rest of the keel row, each parcel worth 1 to 3.
      const values = Array<number>(rest).fill(1);
      let left = total - rest;
      for (let i = 0; i < rest && left > 0; i++) { const add = Math.min(2, left); values[i] += add; left -= add; }
      expect(left).toBe(0);
      const board: (CargoRun['state']['board'][number])[] = [...empty];
      let k = 0;
      for (let c = 0; c < 9; c++) if (!mine.includes(c)) board[keel * 9 + c] = { kind: 'crate' as const, value: values[k++], stuck: true };
      return board;
    };
    const matching = target - mine.length * s.piece.value;
    act(() => { run().state = { ...s, board: fill(matching) }; run().press('rotate'); run().press('rotate'); run().press('rotate'); run().press('rotate'); });
    frames(1);
    expect(cargoRowPreview(run().state)).toEqual([expect.objectContaining({ complete: true, match: true, canoes: 2, sum: target })]);
    const match = byId('cargo3d-sum-match');
    expect(match).toHaveLength(1);
    expect(textOf(match[0])).toBe(`${target} ✓ match · 2 canoes`);
    expect(match[0].props.style).toEqual(expect.arrayContaining([expect.objectContaining({ backgroundColor: '#FFD15C' })]));
    // One more on the rest of the row: full, but it misses the sum, and says so.
    act(() => { run().state = { ...run().state, board: fill(matching + 1) }; run().press('rotate'); run().press('rotate'); run().press('rotate'); run().press('rotate'); });
    frames(1);
    expect(byId('cargo3d-sum-match')).toEqual([]);
    expect(textOf(shownRows()[0])).toBe(`${target + 1}, not ${target} · 1 canoe`);
  });

  it('marks a row still filling that is already past the sum in pale slate and with "past", without alarm', () => {
    mount();
    frames(2);
    const s = run().state, sum = voyageSum('learn-1');
    // Every spot of the keel row but three is taken by 3s, so the row is past 9 wherever the bundle lands.
    const board: CargoRun['state']['board'] = s.board.map((_, i) => (i >= 13 * 9 && i < 13 * 9 + 5 ? { kind: 'crate' as const, value: 3, stuck: true } : null));
    act(() => { run().state = { ...s, board }; for (let i = 0; i < 4; i++) run().press('right'); });
    frames(1);
    const rows = cargoRowPreview(run().state), at = rows.findIndex((r) => !r.complete && r.sum > sum);
    expect(at).toBeGreaterThanOrEqual(0);
    const shown = shownRows();
    expect(shown.map((n) => n.props.testID)).toEqual(rows.map((r) => (!r.complete && r.sum > sum ? 'cargo3d-sum-past' : 'cargo3d-sum-row')));
    expect(textOf(shown[at])).toContain(`past ${sum}`);
    expect(byId('cargo3d-sums')[0].props.accessibilityLabel).toContain(`past ${sum}, ${rows[at].missing} space`);
    const ground = shown[at].props.style.flat().filter(Boolean).at(-1).backgroundColor;
    expect(ground).toBe('#C9D6DE');
    expect(['#FFD15C', undefined]).not.toContain(ground);
  });

  it('moves the sums into the right dock\'s card beside the hold in landscape, with the sum pill above Next', () => {
    mount({ ...LANDSCAPE, showButtons: true });
    frames(2);
    const framing = harborFraming(LANDSCAPE.width, LANDSCAPE.height, { top: 0, bottom: 0, left: 0, right: 0 }, 48, true, 'number-voyage');
    const card = framing.items.find((i) => i.id === 'sums')!.rect, target = framing.items.find((i) => i.id === 'target')!.rect;
    expect(byId('cargo3d-sums')[0].props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: card.x, top: card.y, width: card.width, height: card.height })]));
    expect(card.x).toBeGreaterThan(framing.hold.x + framing.hold.width);
    expect(byId('cargo3d-sum-target')[0].props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: target.x, top: target.y })]));
    expect(textOf(byId('cargo3d-sum-target')[0])).toBe('Make 9');
    // The sum shows once: the dock's pill, and not the top bar's too, for the eye and for VoiceOver. Still no hearts.
    expect(byId('cargo3d-sum')).toEqual([]);
    expect(byId('cargo3d-hearts')).toEqual([]);
    expect(tree!.root.findAll((n) => n.props.accessibilityLabel === 'Make rows that add up to 9' && typeof n.type === 'string')).toHaveLength(1);
    // The hold keeps Normal play's size: the card takes nothing from it.
    expect(framing.hold).toEqual(harborFraming(LANDSCAPE.width, LANDSCAPE.height, { top: 0, bottom: 0, left: 0, right: 0 }, 48, true, 'normal').hold);
  });

  it('keeps the round fair when the device turns mid-round: no Continue, no count, nothing lost', () => {
    const props = mount();
    frames(2);
    act(() => run().press('left'));
    act(() => run().press('drop'));
    frames(12);
    const before = run().state;
    act(() => tree!.update(<CargoBoard3D {...props} {...LANDSCAPE}/>));
    frames(1);
    // Number Voyage never falls by itself, so a turn has nothing to freeze: the same bundle waits where it was.
    expect(run().state.pause).toBe('none');
    expect(byId('cargo3d-continue-pause')).toEqual([]);
    expect(byId('cargo3d-count')).toEqual([]);
    expect(clockless(run().state)).toEqual(clockless(before));
    expect(runtime.views.at(-1)).toMatchObject({ ...LANDSCAPE, mode: 'number-voyage' });
  });

  it('lets go of every held button and key when the device turns, though the round itself never freezes', () => {
    runtime.os = 'web';
    const props = mount({ showButtons: true });
    frames(2);
    const buttons = () => tree!.root.findAll((n) => typeof n.props.down === 'function' && typeof n.props.step === 'function')[0];
    // A finger on Left and the Down key both held.
    const col = run().state.col;
    act(() => buttons().props.down('left', 'left'));
    expect(run().state.col).toBe(col - 1);
    key('ArrowDown');
    expect(run().state.soft).toBe(true);
    act(() => tree!.update(<CargoBoard3D {...props} {...LANDSCAPE}/>));
    frames(1);
    expect(run().state.pause).toBe('none');
    // Both are let go: soft drop is off, and each press starts afresh, as a new press does.
    expect(run().state.soft).toBe(false);
    act(() => buttons().props.down('left', 'left'));
    expect(run().state.col).toBe(col - 2);
    key('ArrowDown');
    expect(run().state.soft).toBe(true);
    key('ArrowDown', 'keyup');
    act(() => buttons().props.up('left'));
    expect(run().state.soft).toBe(false);
  });
});

describe('the Deck and Next cards in Number Voyage', () => {
  /** A root with props of its own, so the renderer's searches can start from it. */
  const Host = ({ children }: { children: React.ReactNode }) => <>{children}</>;
  it('asks the cards to show values in Number Voyage only', () => {
    mount();
    frames(2);
    for (const type of ['DeckCard', 'NextCard']) expect(tree!.root.findAll((n) => (n.type as unknown) === type)[0].props.numbered, type).toBe(true);
    act(() => tree?.unmount());
    mount({ level: cargo3DLevel(cargoLevel('w1-1'), new Set(['w1'] as const))! });
    frames(2);
    for (const type of ['DeckCard', 'NextCard']) expect(tree!.root.findAll((n) => (n.type as unknown) === type)[0].props.numbered, type).toBe(false);
  });

  it('draws each coming and tucked bundle\'s value on a badge on its parcels, readable on the smallest card, and says it to VoiceOver', () => {
    const rect = { x: 0, y: 0, width: 64, height: 60 };
    const next = [{ bundle: 0, turn: 0, kind: 'crate' as const, value: 3 }, { bundle: 5, turn: 0, kind: 'fish' as const, value: 1 }];
    const held = { bundle: 2, turn: 0, kind: 'taro' as const, value: 2 };
    for (const cell of [8, 16]) {
      act(() => { tree = create(<Host>
        <Cards.NextCard rect={rect} next={next} cell={cell} numbered/>
        <Cards.DeckCard rect={rect} held={held} used={false} cell={cell} disabled={false} onPress={() => {}} numbered/>
      </Host>); });
      const values = byId('cargo3d-mini-value');
      expect(values.map(textOf)).toEqual(['3', '1', '2']);
      for (const v of values) {
        const font = (v.findAll((c) => (c.type as unknown) === 'Text')[0].props.style as { fontSize: number }).fontSize;
        expect(font, `cell ${cell}`).toBeGreaterThanOrEqual(10);
      }
      expect(byId('cargo3d-next')[0].props.accessibilityLabel).toBe(`Next: ${bundles[0].name}, parcels of 3, then ${bundles[5].name}, parcels of 1`);
      expect(byId('cargo3d-deck')[0].props.accessibilityLabel).toBe(`Deck holds the ${bundles[2].name}, parcels of 2, tap to swap`);
      act(() => tree?.unmount());
    }
    // Every badge sits on one of its bundle's own parcels, whatever the shape.
    for (let b = 0; b < bundles.length; b++) {
      act(() => { tree = create(<Cards.MiniBundle piece={{ bundle: b, turn: 0, kind: 'crate', value: 2 }} cell={12} numbered/>); });
      const badge = byId('cargo3d-mini-value')[0].props.style as { left: number; top: number; width: number };
      const centre = { x: badge.left + badge.width / 2, y: badge.top + badge.width / 2 };
      const tiles = tree!.root.findAll((n) => typeof n.type === 'string' && n.props.style?.backgroundColor && n.props.testID === undefined);
      expect(tiles.some((t) => { const st = t.props.style; return centre.x > st.left && centre.x < st.left + 12 && centre.y > st.top && centre.y < st.top + 12; }), bundles[b].name).toBe(true);
      act(() => tree?.unmount());
    }
  });

  it('keeps the cards unnumbered outside Number Voyage, on screen and for VoiceOver', () => {
    const rect = { x: 0, y: 0, width: 64, height: 60 };
    const piece = { bundle: 0, turn: 0, kind: 'crate' as const, value: 3 };
    act(() => { tree = create(<Host>
      <Cards.NextCard rect={rect} next={[piece]} cell={12}/>
      <Cards.DeckCard rect={rect} held={piece} used cell={12} disabled={false} onPress={() => {}}/>
    </Host>); });
    expect(byId('cargo3d-mini-value')).toEqual([]);
    expect(byId('cargo3d-next')[0].props.accessibilityLabel).toBe(`Next: ${bundles[0].name}`);
    expect(byId('cargo3d-deck')[0].props.accessibilityLabel).toBe(`Deck holds the ${bundles[0].name}, used until this bundle lands`);
  });
});

describe('"Tide makes room!" and Continue', () => {
  it('floats "Tide makes room!" over the hold during the wave, then holds on Continue, focused for VoiceOver and named without hearts', () => {
    mount();
    frames(2);
    let tide = false;
    for (let i = 0; i < 200 && !run().state.rescues; i++) {
      act(() => run().press('drop'));
      for (let k = 0; k < 12; k++) {
        frames(1);
        if (run().state.phase === 'rescue' && byId('cargo3d-tide').length) {
          tide = true;
          expect(textOf(byId('cargo3d-tide')[0])).toBe(words.TIDE_ROOM);
          expect(byId('cargo3d-continue-rescue')).toEqual([]);
          // The words have their own dark ground over the wave's white foam.
          const style = Object.assign({}, ...byId('cargo3d-tide')[0].findAll((n) => (n.type as unknown) === 'Text')[0].props.style.flat());
          expect(style).toMatchObject({ color: '#FFE08A', backgroundColor: 'rgba(16,47,57,.88)' });
        }
      }
    }
    expect(tide).toBe(true);
    frames(60);
    const prompt = byId('cargo3d-continue-rescue')[0];
    expect(prompt).toBeDefined();
    expect(textOf(prompt)).toContain(words.TIDE_ROOM);
    expect(textOf(prompt)).toContain(words.RESCUE_CONTINUE);
    const go = byId('cargo3d-continue')[0];
    expect(go.props.accessibilityLabel).toBe(words.continueLabel('rescue', true, 0));
    expect(go.props.accessibilityLabel).not.toMatch(/heart|rescue/i);
    // VoiceOver moves straight to Continue: no sheet closes here, so nothing else takes the focus.
    expect(runtime.focus).toContain(CONTINUE_NODE);
    expect(byId('cargo3d-hearts')).toEqual([]);
    // The play area says the same: a double tap there only wakes the round.
    expect(runtime.surface!.label).toBe(words.surfaceLabel(false, voyageSum('learn-1'), 'ios', 'tap'));
    // The round waits for as long as the child needs.
    const waiting = run().state;
    frames(300, 0.1);
    expect(clockless(run().state)).toEqual(clockless(waiting));
    // A waking touch only wakes: no turn, slide or landing.
    act(() => { runtime.surface!.begin(); runtime.surface!.flick(); runtime.surface!.tap(); runtime.surface!.lift(); });
    expect(run().state.phase).toBe('play');
    expect(run().state.loads).toBe(waiting.loads);
    expect(run().state.piece.turn).toBe(waiting.piece.turn);
    expect(byId('cargo3d-continue-rescue')).toEqual([]);
    frames(1);
    expect(runtime.surface!.label).toBe(words.surfaceLabel(false, voyageSum('learn-1')));
  });

  it('moves VoiceOver to Continue after a Big Wave Rescue in World 1 too, naming the hearts left, one or more', () => {
    const level = cargo3DLevel(cargoLevel('w1-1'), new Set(['w1'] as const))!;
    mount({ level });
    frames(2);
    const said: string[] = [];
    for (let rescue = 1; rescue <= 2; rescue++) {
      runtime.focus = [];
      for (let i = 0; i < 400 && run().state.rescues < rescue; i++) {
        act(() => run().press('drop'));
        frames(12);
      }
      expect(run().state.rescues).toBe(rescue);
      for (let i = 0; i < 600 && run().currentHud.waiting !== 'rescue'; i++) frames(1);
      expect(run().currentHud.waiting).toBe('rescue');
      expect(byId('cargo3d-tide')).toEqual([]);
      const go = byId('cargo3d-continue')[0];
      expect(go.props.accessibilityLabel).toBe(words.continueLabel('rescue', false, run().currentHud.hearts));
      said.push(go.props.accessibilityLabel);
      // The card says what happened before its Continue, as the label does.
      const card = byId('cargo3d-continue-rescue')[0], hearts = run().currentHud.hearts;
      expect(textOf(card)).toContain('Big Wave Rescue!');
      expect(textOf(card)).toContain(`The top rows washed away. ${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left.`);
      expect(textOf(card)).toContain(words.RESCUE_CONTINUE);
      expect(runtime.focus).toEqual([CONTINUE_NODE]);
      act(() => { run().wake(); });
      for (let i = 0; i < 400 && run().currentHud.count !== null; i++) frames(1);
    }
    expect(said).toEqual(['Continue. Big Wave Rescue! The top rows washed away. 2 hearts left.', 'Continue. Big Wave Rescue! The top rows washed away. 1 heart left.']);
  });

  it('wakes on Space or Enter on the web without landing the bundle', () => {
    for (const code of ['Space', 'Enter']) {
      runtime.os = 'web';
      mount();
      frames(2);
      fillTheHold();
      frames(60);
      expect(run().currentHud.waiting).toBe('rescue');
      const loads = run().state.loads, row = run().state.row;
      key(code);
      expect(run().state.phase, code).toBe('play');
      expect([run().state.loads, run().state.row], code).toEqual([loads, row]);
      act(() => tree?.unmount());
      tree = undefined;
    }
  });

  it('marks the round helped and caps a round that needed the wave at 1 star, with a result line of canoes and matching sums only', () => {
    mount();
    frames(2);
    fillTheHold();
    expect(run().state.helped).toBe(true);
    const result = cargoResult({ ...run().state, phase: 'cleared', canoes: 6, lines: 3 })!;
    expect(result.stars).toBe(1);
    expect(result.detail).toBe('6 canoes sailed · 3 matching sums');
    expect(result.detail).not.toMatch(/heart|rescue/i);
  });

  it('hands the screen the round as the rules ended it: helped after a wave or a row that missed the sum, not helped after a clean round', () => {
    for (const how of ['clean', 'missed sum', 'wave'] as const) {
      const props = mount();
      frames(2);
      if (how === 'wave') fillTheHold();
      // The last row: eight 1s in the bottom row, and an upright plank that drops into its last column and sends the target.
      const s = run().state, board: (CargoRun['state']['board'][number])[] = s.board.map(() => null);
      for (let c = 0; c < 8; c++) board[13 * 9 + c] = { kind: 'crate', value: 1, stuck: false };
      // Two canoes short, or one short after one row that already missed.
      const target = cargoTarget('learn-1')!, sent = how === 'missed sum' ? { canoes: target - 1, lines: target / 2 } : { canoes: target - 2, lines: (target - 2) / 2 };
      expect(target % 2).toBe(0);
      act(() => {
        run().state = { ...s, board, high: false, phase: 'play', beat: 0, pause: 'none', buffer: null, ...sent, piece: { ...s.piece, bundle: 0, turn: 1, value: how === 'missed sum' ? 2 : 1 }, col: 7, row: 0 };
        run().press('drop');
      });
      frames(120);
      const helped = how !== 'clean';
      expect(run().state, how).toMatchObject({ phase: 'cleared', helped });
      const result = cargoResult(run().state)!;
      expect(props.onEnd, how).toHaveBeenCalledExactlyOnceWith({ result, helped });
      expect(props.onResult, how).toHaveBeenCalledExactlyOnceWith(result, helped);
      act(() => tree?.unmount());
      tree = undefined;
    }
  });
});

describe('Number Voyage\'s card, Helper words and result line, behind the off switch', () => {
  /** Today's entry, as far as the wrapper reads it: its own levels, goal and Helper words. */
  const today = {
    levels: (['learn-1', 'learn-8', 'w1-1'] as const).map((id) => cargoLevel(id)),
    level: (id: LevelId) => cargoLevel(id),
    goal: () => 'today goal',
    helperDetail: 'today helper',
    learningSkill: () => null,
    Board: () => null,
    speech: () => 'arcade-cargo-sum',
  } as unknown as ArcadePlay;

  it('ships with "learn" on', () => {
    expect(cargoShipped.worlds).not.toBeNull();
    expect(cargoShipped.worlds).toContain('learn');
  });

  it('plays today\'s own entry with the switch empty', () => {
    expect(CARGO_3D.size).toBe(0);
    expect(withCargo3D(today)).toBe(today);
  });

  it('gives Number Voyage its card goals, goal line and Helper words only when "learn" is in the set', () => {
    const play = withCargo3D(today, ON);
    const learn = play.level('learn-1');
    expect(learn.goals).toEqual(voyageGoals(4, 9));
    expect(learn.goals).toEqual(['Send 4 canoes', 'Miss 9 in one row at most, with no wave', 'Make 9 in every row, with no wave']);
    for (const g of learn.goals) expect(g).not.toMatch(/heart|rescue/i);
    expect(play.goal!(learn, false)).toBe('Pack rows that add up to 9. Send 4 canoes sailing.');
    expect(play.goal!(play.level('learn-8'), false)).toBe('Pack rows that add up to 21. Send 7 canoes sailing.');
    const helper = (level: ArcadeLevel) => (typeof play.helperDetail === 'function' ? play.helperDetail(true, level) : play.helperDetail);
    expect(helper(learn)).toBe('Highlights a helpful spot. Same stars.');
    expect(words.VOYAGE_HELPER).toBe('Highlights a helpful spot. Same stars.');
    // World 1 is not switched on here: it keeps today's card and words.
    const w1 = play.level('w1-1');
    expect(w1).toBe(today.level('w1-1'));
    expect(play.goal!(w1, false)).toBe('today goal');
    expect(helper(w1)).toBe('today helper');
  });

  it('keeps Number Voyage on today\'s card and words when only other worlds are on', () => {
    const play = withCargo3D(today, new Set(['w1', 'endless'] as const));
    const learn = play.level('learn-1');
    expect(learn).toBe(today.level('learn-1'));
    expect(play.goal!(learn, false)).toBe('today goal');
    expect(typeof play.helperDetail === 'function' ? play.helperDetail(true, learn) : play.helperDetail).toBe('today helper');
    expect(words.cargoHelperFor(cargoLevel('learn-1'), new Set(['w1'] as const))).toBe(words.CARGO_HELPER_2D);
    expect(words.cargoHelperFor(cargoLevel('w1-1'), new Set(['w1', 'learn'] as const))).toBe(words.CARGO_HELPER);
  });
});

describe('what the board draws over the harbor, and the slim bar on a phone', () => {
  it('draws its cards, sums, buttons, hint and Finish where the harbor keeps its pieces clear', () => {
    const style = (n: ReactTestInstance) => Object.assign({}, ...[n.props.style].flat(9).filter(Boolean)) as { left?: number; top?: number; bottom?: number; width?: number; height?: number };
    for (const size of [PORTRAIT, LANDSCAPE]) for (const showButtons of [false, true]) for (const level of [LEARN('learn-1'), 'endless'] as const) {
      mount({ level, showButtons, ...size });
      frames(2);
      const mode = level === 'endless' ? 'endless' : 'number-voyage';
      const f = harborFraming(size.width, size.height, { top: 0, bottom: 0, left: 0, right: 0 }, 48, showButtons, mode), covers = boardCovers(f);
      const at = `${size.width} ${mode}${showButtons ? ' buttons' : ''}`;
      const inCovers = (r: { x: number; y: number; width: number; height: number }) => covers.some((c) => r.x >= c.x - 0.5 && r.y >= c.y - 0.5 && r.x + r.width <= c.x + c.width + 0.5 && r.y + r.height <= c.y + c.height + 0.5);
      for (const type of ['DeckCard', 'NextCard']) expect(inCovers(tree!.root.findAll((n) => (n.type as unknown) === type)[0].props.rect), `${at} ${type}`).toBe(true);
      for (const r of buttonRects(f) ?? []) expect(inCovers(r), `${at} button`).toBe(true);
      if (mode === 'number-voyage') { const s = style(byId('cargo3d-sums')[0]); expect(inCovers({ x: s.left!, y: s.top!, width: s.width!, height: s.height! }), `${at} sums`).toBe(true); }
      else expect(inCovers(finishPlace(f)!), `${at} Finish`).toBe(true);
      act(() => tree?.unmount());
      tree = undefined;
    }
  });

  it('draws the bar\'s pills closer at 390 points from the first bundle on, and at their usual size on an iPad', () => {
    const level = cargo3DLevel(cargoLevel('w2-6'), new Set(['w2'] as const))!;
    const look = (id: string) => Object.assign({}, ...[byId(id)[0].findAll((n) => (n.type as unknown) === 'Text')[0].props.style].flat(9).filter(Boolean));
    mount({ level, helper: true });
    frames(2);
    expect(look('cargo3d-score').fontSize).toBe(HUD_SNUG.big);
    expect(look('cargo3d-hearts').fontSize).toBe(HUD_SNUG.heart);
    expect(Object.assign({}, ...byId('cargo3d-score')[0].props.style.filter(Boolean)).paddingHorizontal).toBe(HUD_SNUG.padX);
    act(() => tree?.unmount());
    mount({ level, helper: true, width: 744, height: 1089 });
    frames(2);
    expect(look('cargo3d-score').fontSize).toBe(HUD.big);
    expect(look('cargo3d-hearts').fontSize).toBe(HUD.heart);
  });
});
