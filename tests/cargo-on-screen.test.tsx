/**
 * CC1.21 (#395): the fixes from the 3D Canoe Cargo's first run on a real screen. A press on the Deck card or a
 * button counts once however short or long it is, and leaves the keyboard to the round; the first-bundle hint never
 * covers the hold with the buttons on; Finish keeps off the canoe; the next bundles are easy to see held sideways;
 * the lesson leaves its sheet room for its words and buttons; the lantern light is a soft glow; and the hold's planks have
 * even dark grooves. The Drag feel choice is in tests/cargo-pause-controls.test.tsx.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Mesh, Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { contrast, laid, lightOn, lit, luminance, rgb } from './helpers/crossing-colour';
import { nunitoLines } from './helpers/nunito';
import { DEVICES, drawnBox, frame, visibleTones } from './helpers/cargo-harbor';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable', Platform: { OS: 'web' }, AccessibilityInfo: {} }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));

const { CargoButtons } = await import('../src/arcade/games/canoe-cargo/play/Buttons');
const { DeckCard } = await import('../src/arcade/games/canoe-cargo/play/Cards');
const { BUTTONS, keepKeysOnGame } = await import('../src/arcade/games/canoe-cargo/play/keys');
const { CLICK_AFTER_LIFT_MS } = await import('../src/arcade/games/canoe-cargo/play/pressGuard');
const { buttonRects } = await import('../src/arcade/games/canoe-cargo/play/buttonLayout');
const { CANOE_CELLS, cardLayout, EDGE, FINISH_H, finishPlace, hintHeight, hintPlace, nextCell } = await import('../src/arcade/games/canoe-cargo/play/layout');
const { LESSON_MAX_H, LESSON_MIN_H, lessonBox, lessonReach, lessonSums, lessonThumb, THUMB_PT } = await import('../src/arcade/games/canoe-cargo/play/lessonLayout');
const { CARGO_LESSON, VOYAGE_LESSON } = await import('../src/arcade/games/canoe-cargo/play/lesson');
const { sumLayout } = await import('../src/arcade/games/canoe-cargo/play/layout');
const { CARGO_HINT, CARGO_TEACHING, VOYAGE_TEACHING } = await import('../src/arcade/games/canoe-cargo/play/words');
const { bundles } = await import('../src/arcade/games/canoe-cargo/cargo/bundles');
const { COS_PITCH, FRAME_CELLS, harborFraming, SIN_PITCH } = await import('../src/arcade/games/canoe-cargo/three/view');
const { HarborWorld } = await import('../src/arcade/games/canoe-cargo/three');
const { HARBOR_WORLDS } = await import('../src/arcade/games/canoe-cargo/three/worlds');
const { HARBOR_ACTORS, HARBOR_TIMBER } = await import('../src/arcade/games/canoe-cargo/three/look');
const { holdGeometry, LANTERN_GLOW, lanternAlpha, lanternCellGeometry, PARCEL } = await import('../src/arcade/games/canoe-cargo/three/pieces');

type Framing = ReturnType<typeof harborFraming>;
type Box = { x: number; y: number; width: number; height: number };
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6 && a.y < b.y + b.height - 1e-6 && b.y < a.y + a.height - 1e-6;
const inside = (a: Box, b: Box) => a.x >= b.x - 1e-6 && a.y >= b.y - 1e-6 && a.x + a.width <= b.x + b.width + 1e-6 && a.y + a.height <= b.y + b.height + 1e-6;

let tree: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.useFakeTimers(); });
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** How each way of pressing reaches a control, as a browser and a phone send it. */
type Handlers = { onPressIn: () => void; onPressOut: () => void; onPress: (e?: unknown) => void; onBlur?: () => void };
const later = (ms: number) => vi.advanceTimersByTime(ms);
const click = (detail: number) => ({ nativeEvent: { type: 'click', detail } });
const PRESSES: [string, (h: Handlers) => void][] = [
  ['a 0 ms click, which a browser may report only as a click', (h) => h.onPress(click(1))],
  ['a 0 ms click with its press', (h) => { h.onPressIn(); h.onPressOut(); h.onPress(click(1)); }],
  ['a tap whose click comes in a later task', (h) => { h.onPressIn(); later(40); h.onPressOut(); later(30); h.onPress(click(1)); }],
  ['a normal click', (h) => { h.onPressIn(); later(110); h.onPressOut(); h.onPress(click(1)); }],
  ['a long press', (h) => { h.onPressIn(); later(1800); h.onPressOut(); later(5); h.onPress(click(1)); }],
  ['a phone, where the press comes before the lift', (h) => { h.onPressIn(); later(60); h.onPress({ nativeEvent: { touches: [] } }); later(70); h.onPressOut(); }],
  ['a phone, where the press comes with the lift', (h) => { h.onPressIn(); later(60); h.onPressOut(); h.onPress({ nativeEvent: { touches: [] } }); }],
  ['the keyboard, repeating while it is held', (h) => { h.onPressIn(); for (let i = 0; i < 5; i++) { h.onPress(click(0)); later(40); } h.onPressOut(); }],
  ['a screen reader, with no finger', (h) => h.onPress()],
  ['a screen reader in a browser', (h) => h.onPress(click(0))],
];

describe('one press counts once', () => {
  const deck = (onPress: () => void) => {
    act(() => { tree = create(<DeckCard rect={{ x: 0, y: 0, width: 96, height: 80 }} held={null} used={false} cell={12} disabled={false} onPress={onPress}/>); });
    return tree!.root.findAll((n) => (n.type as unknown) === 'Pressable')[0].props as unknown as Handlers & { delayPressIn?: number };
  };
  for (const [name, press] of PRESSES) {
    it(`swaps the Deck once for ${name}, and again for the next one`, () => {
      const swap = vi.fn(), h = deck(swap);
      press(h);
      expect(swap).toHaveBeenCalledTimes(1);
      later(400);
      press(h);
      expect(swap).toHaveBeenCalledTimes(2);
    });
  }
  it('swaps the Deck on the touch-down itself, with no press delay', () => {
    const swap = vi.fn(), h = deck(swap);
    expect(h.delayPressIn).toBe(0);
    h.onPressIn();
    expect(swap).toHaveBeenCalledTimes(1);
  });
  it('never lets a press that was called off eat the next one', () => {
    const swap = vi.fn(), h = deck(swap);
    h.onPressIn();
    h.onPressOut();
    later(1);
    h.onPress();
    expect(swap).toHaveBeenCalledTimes(2);
  });
  it('counts a quick click-only press right after a normal one, which has had its own click', () => {
    const swap = vi.fn(), h = deck(swap);
    h.onPressIn();
    later(60);
    h.onPressOut();
    later(5);
    h.onPress(click(1));
    expect(swap).toHaveBeenCalledTimes(1);
    later(120);
    h.onPress(click(1));
    expect(swap).toHaveBeenCalledTimes(2);
  });
  it('counts a click-only press soon after one that slid off, whose click never came', () => {
    const swap = vi.fn(), h = deck(swap);
    h.onPressIn();
    later(60);
    h.onPressOut();
    later(CLICK_AFTER_LIFT_MS);
    h.onPress(click(1));
    expect(swap).toHaveBeenCalledTimes(2);
  });
  it('is ready again after the card or a button is turned off under a finger, whose lift is never heard', () => {
    const swap = vi.fn(), step = vi.fn(), f = harborFraming(390, 844, NO_INSETS, 48, true, 'normal');
    const both = (disabled: boolean) => <>
      <DeckCard rect={{ x: 0, y: 0, width: 96, height: 80 }} held={null} used={false} cell={12} disabled={disabled} onPress={swap}/>
      <CargoButtons rects={buttonRects(f)!} area={f.buttonBar!} disabled={disabled} down={() => {}} up={() => {}} step={step}/>
    </>;
    act(() => { tree = create(both(false)); });
    const controls = () => tree!.root.findAll((n) => (n.type as unknown) === 'Pressable').map((n) => n.props as unknown as Handlers);
    expect(controls()).toHaveLength(6);
    for (const h of controls()) h.onPressIn();
    swap.mockClear();
    act(() => tree!.update(both(true)));
    later(1);
    act(() => tree!.update(both(false)));
    for (const h of controls()) h.onPress();
    expect(swap).toHaveBeenCalledTimes(1);
    expect(step).toHaveBeenCalledTimes(5);
  });
  it('lets go of a button that leaves the board under a finger', () => {
    const f = harborFraming(390, 844, NO_INSETS, 48, true, 'normal'), up = vi.fn();
    act(() => { tree = create(<CargoButtons rects={buttonRects(f)!} area={f.buttonBar!} disabled={false} down={() => {}} up={up} step={() => {}}/>); });
    expect(up).not.toHaveBeenCalled();
    act(() => tree!.unmount());
    tree = undefined;
    expect(up.mock.calls.map(([id]) => id).sort()).toEqual([0, 1, 2, 3, 4].map((i) => `button-${i}`));
  });
  for (const [name, press] of PRESSES) {
    it(`acts once on each button for ${name}`, () => {
      const f = harborFraming(390, 844, NO_INSETS, 48, true, 'normal'), down = vi.fn(), step = vi.fn();
      act(() => { tree = create(<CargoButtons rects={buttonRects(f)!} area={f.buttonBar!} disabled={false} down={down} up={() => {}} step={step}/>); });
      for (let i = 0; i < 5; i++) {
        down.mockClear();
        step.mockClear();
        press(tree!.root.findAll((n) => (n.type as unknown) === 'Pressable' && n.props.testID === `cargo3d-button-${i}`)[0].props as unknown as Handlers);
        expect(down.mock.calls.length + step.mock.calls.length, `button ${i}`).toBe(1);
      }
    });
  }
});

describe('the keyboard after a press', () => {
  /** An element as `closest` sees it: the comma-separated selectors it matches. */
  const el = (...matches: string[]) => ({ blur: vi.fn(), closest: (s: string) => (s.split(',').some((one) => matches.includes(one.trim())) ? {} : null) });
  it('keeps focus off the pressed card or button, and takes it off one reached with Tab', () => {
    const preventDefault = vi.fn(), tabbed = el('a[href]');
    expect(keepKeysOnGame({ target: el('a[href]'), preventDefault }, tabbed)).toBe(true);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(tabbed.blur).toHaveBeenCalledTimes(1);
  });
  it('leaves presses on the play area, text and nothing alone', () => {
    const preventDefault = vi.fn(), focused = el('input');
    for (const target of [el(), null, {}]) expect(keepKeysOnGame({ target, preventDefault }, focused)).toBe(false);
    keepKeysOnGame({ target: el('a[href]'), preventDefault: () => {} }, focused);
    expect(preventDefault).not.toHaveBeenCalled();
    // A field being typed in keeps its focus.
    expect(focused.blur).not.toHaveBeenCalled();
  });
  it('never counts the play area as a control: a browser draws it as a button', () => {
    for (const one of BUTTONS.split(',').map((s) => s.trim()).filter((s) => s === 'button' || s.startsWith('button') || s.startsWith('[role="button"]'))) {
      expect(one).toContain(':not([data-testid="cargo3d-touch"])');
    }
  });
});

/** The framing table's screens with their safe areas, and the arenas the board really gets inside them. */
const SCREENS: [string, number, number, typeof NO_INSETS, number][] = [
  ['375×667', 375, 667, { ...NO_INSETS, top: 20 }, 62], ['390×844', 390, 844, { ...NO_INSETS, top: 47, bottom: 34 }, 62], ['430×932', 430, 932, { ...NO_INSETS, top: 59, bottom: 34 }, 62],
  ['744×1133', 744, 1133, { ...NO_INSETS, top: 24, bottom: 20 }, 62], ['1133×744', 1133, 744, { ...NO_INSETS, top: 24, bottom: 20 }, 54],
  ['844×390', 844, 390, { top: 0, bottom: 21, left: 59, right: 59 }, 62], ['667×375', 667, 375, NO_INSETS, 62],
  ...([[360, 640], [375, 667], [375, 647], [375, 623], [390, 844], [390, 797], [390, 763], [430, 932], [430, 885], [744, 1133], [744, 1113], [1133, 744], [1133, 724], [844, 390], [844, 369], [667, 375],
    [430, 839], [744, 1089], [1133, 700], [726, 369]] as const)
    .map(([w, h]): [string, number, number, typeof NO_INSETS, number] => [`${w}×${h} arena`, w, h, NO_INSETS, 48]),
];
const MODES = ['normal', 'endless', 'number-voyage'] as const;
const framings = (buttons: boolean, modes: readonly (typeof MODES)[number][] = MODES) =>
  SCREENS.flatMap(([name, w, h, insets, header]) => modes.map((mode): [string, Framing] => [`${name} ${mode} buttons ${buttons ? 'on' : 'off'}`, harborFraming(w, h, insets, header, buttons, mode)]));
/** The hint's box at the largest text it allows. */
function hintBox(f: Framing): Box {
  const p = hintPlace(f), height = hintHeight(CARGO_HINT, p.width, p.scale);
  return { x: p.left, y: p.top ?? f.height - p.bottom! - height, width: p.width, height };
}

describe('the first-bundle hint', () => {
  it('never covers a hold cell with the buttons on, and stays on the screen and clear of every card, button and Finish', () => {
    for (const [name, f] of framings(true)) {
      const hint = hintBox(f), finish = finishPlace(f);
      expect(overlaps(hint, f.hold), `${name}: the hold`).toBe(false);
      expect(inside(hint, { x: 0, y: 0, width: f.width, height: f.height }), `${name}: on the screen`).toBe(true);
      for (const item of f.items) if (item.id !== 'pier') expect(overlaps(hint, item.rect), `${name}: ${item.id}`).toBe(false);
      for (const b of buttonRects(f)!) expect(overlaps(hint, b), `${name}: a button`).toBe(false);
      if (finish) expect(overlaps(hint, finish), `${name}: Finish`).toBe(false);
      if (f.sumBand) expect(overlaps(hint, f.sumBand), `${name}: the sums`).toBe(false);
    }
  });
  it('stays off the hold held sideways with the buttons off too, above the Islander\'s head', () => {
    for (const on of [true, false]) for (const [name, f] of framings(on)) {
      if (f.orientation !== 'landscape') continue;
      const hint = hintBox(f);
      expect(overlaps(hint, f.hold), name).toBe(false);
      expect(hint.y + hint.height, name).toBeLessThanOrEqual(f.islander.footY - f.islander.height);
    }
  });
  it('leaves the hold clear in Free Play on the phones in the table, upright with the buttons off', () => {
    for (const [name, f] of framings(false, ['endless'])) {
      const hint = hintBox(f);
      expect(overlaps(hint, f.hold), name).toBe(false);
      expect(inside(hint, { x: 0, y: 0, width: f.width, height: f.height }), `${name}: on the screen`).toBe(true);
      if (f.orientation === 'portrait') expect(overlaps(hint, finishPlace(f)!), name).toBe(false);
    }
  });
});

describe('the hint beside Finish under the button bar', () => {
  it('is level with Finish on a 390×763 board', () => {
    const f = harborFraming(390, 763, NO_INSETS, 48, true, 'endless');
    expect(hintPlace(f).top).toBe(finishPlace(f)!.y);
  });
});

describe('Finish and the canoe', () => {
  /** How far under the hold (cells) the canoe is drawn, at each distance from its middle. */
  const drawn = () => {
    const pos = holdGeometry().frame.getAttribute('position');
    return Array.from({ length: pos.count }, (_, i) => ({ x: pos.getX(i), under: -(pos.getY(i) * COS_PITCH - pos.getZ(i) * SIN_PITCH) - 7 }));
  };
  it('knows how far down the canoe reaches', () => {
    const lowest = Math.max(...drawn().map((p) => p.under));
    expect(lowest).toBeLessThanOrEqual(CANOE_CELLS);
    expect(lowest).toBeGreaterThan(CANOE_CELLS - 0.05);
  });
  it('keeps Finish below the whole canoe where the phone has the room, and as low as it goes where it has not', () => {
    for (const [name, f] of framings(false, ['endless'])) {
      if (f.orientation !== 'portrait') continue;
      const finish = finishPlace(f)!, below = f.hold.y + f.hold.height;
      expect(finish.height, name).toBe(FINISH_H);
      expect(finish.width, name).toBeGreaterThanOrEqual(96);
      expect(inside(finish, { x: 0, y: 0, width: f.width, height: f.height }), name).toBe(true);
      if (f.height - below >= CANOE_CELLS * f.cell + FINISH_H + EDGE) expect(finish.y - below, name).toBeGreaterThanOrEqual(CANOE_CELLS * f.cell);
      else expect(f.height - (finish.y + finish.height), name).toBeLessThanOrEqual(2);
    }
  });
  it('clears the hull on a 375×667 phone, with only the outrigger pole\'s last points under it', () => {
    const f = harborFraming(375, 667, NO_INSETS, 48, false, 'endless'), finish = finishPlace(f)!, below = f.hold.y + f.hold.height;
    const under = drawn().filter((p) => { const x = f.width / 2 + p.x * f.cell; return x >= finish.x && x <= finish.x + finish.width; }).map((p) => p.under * f.cell);
    // The hull itself is 0.86 cells deep at its bows; the pole in front of it ends a little lower.
    expect(finish.y - below).toBeGreaterThanOrEqual(0.86 * f.cell);
    expect(Math.max(...under) - (finish.y - below)).toBeLessThanOrEqual(3);
  });
});

describe('the Next card held sideways', () => {
  it('draws any three bundles in Free Play at 12 points a crate or more', () => {
    for (const on of [true, false]) for (const [name, f] of framings(on, ['endless'])) {
      if (f.orientation !== 'landscape') continue;
      const rect = f.items.find((i) => i.id === 'next')!.rect;
      for (let a = 0; a < bundles.length; a++) for (let b = 0; b < bundles.length; b++) for (let c = 0; c < bundles.length; c++) {
        expect(cardLayout(rect, [{ bundle: a }, { bundle: b }, { bundle: c }], nextCell(f, 3)).cell, `${name} ${a},${b},${c}`).toBeGreaterThanOrEqual(12);
      }
    }
  });
});

describe('the lesson leaves room for its words and buttons', () => {
  /** What stands over, between and under the picture and its words at a phone's width, down to "Hear how to play": 12 over the sheet, 67 of title, 32 of padding, three 16 pt gaps, a two-line goal and that 48 pt button. */
  const HEAR = 48, ROUND = 12 + 67 + 32 + 3 * 16 + 63 + HEAR;
  /** The sheet's pinned footer: its line, 12 of padding, the 48 pt start button, and the safe area or 14 under it. */
  const footer = (bottom: number) => 1 + 12 + 48 + Math.max(bottom, 14);
  const screen = (width: number, height: number, insets: { top: number; bottom: number }, learning: boolean, fontScale = 1) =>
    ({ width, height, insets, fontScale, goal: learning ? 'Pack rows that add up to 10. Send 4 canoes sailing.' : 'Pack full rows. Send 4 canoes sailing.', words: learning ? VOYAGE_TEACHING : CARGO_TEACHING });
  /** The height of the lesson's words under its picture, in the app's own font (a 16 pt size on 25 pt lines). */
  const wordsHeight = (learning: boolean, width: number) => nunitoLines(learning ? VOYAGE_TEACHING : CARGO_TEACHING, 16, width).length * 25;
  it('measures words as the browser draws them', () => {
    // Line breaks read off a browser picture of the sheet at 375×667.
    const words = 'Tap anywhere to turn. Drag to slide: a lantern light glows where it lands. Flick down to drop, or pull slowly. Tap Deck to save one. A full row';
    expect(nunitoLines(words, 16, 299)).toEqual(['Tap anywhere to turn. Drag to slide: a', 'lantern light glows where it lands. Flick', 'down to drop, or pull slowly. Tap Deck', 'to save one. A full row']);
  });
  it('shows them all without scrolling on a 390×844 phone, with and without its safe areas', () => {
    for (const insets of [{ top: 0, bottom: 0 }, { top: 47, bottom: 34 }]) for (const learning of [false, true]) {
      const box = lessonBox(screen(390, 844, insets, learning), learning);
      expect(box.width).toBe(314);
      expect(insets.top + ROUND + wordsHeight(learning, box.width) + box.height).toBeLessThanOrEqual(844 - footer(insets.bottom));
      expect(box.height - box.band).toBeGreaterThanOrEqual(190);
    }
  });
  it('gives a 375×667 phone the shortest picture that stays readable, with every word and most of "Hear how to play" above the start button', () => {
    for (const learning of [false, true]) {
      const box = lessonBox(screen(375, 667, { top: 0, bottom: 0 }, learning), learning);
      expect(box.height).toBe(LESSON_MIN_H);
      const hear = ROUND + wordsHeight(learning, box.width) + box.height;
      // Every word is above that button, and enough of it shows to read its own: 20 pt text in the middle of 48.
      expect(hear - 14).toBeLessThanOrEqual(667 - footer(0));
    }
  });
  it('keeps the tall picture where there is room, and never grows past it', () => {
    const tall = lessonBox(screen(430, 932, { top: 0, bottom: 0 }, false), false);
    expect(tall.height).toBeGreaterThan(tall.width * 1.2);
    expect(tall.band).toBe(0);
    for (const [w, h] of [[430, 1400], [744, 1133], [1133, 744], [844, 390], [390, 844]]) {
      const box = lessonBox(screen(w, h, { top: 0, bottom: 0 }, false), false);
      expect(box.height, `${w}×${h}`).toBeLessThanOrEqual(LESSON_MAX_H);
      expect(box.height, `${w}×${h}`).toBeGreaterThanOrEqual(LESSON_MIN_H);
      // Never nearly square, where the harbor would be framed sideways with a tall picture's room.
      expect(box.height / box.width < 0.63 || box.height / box.width > 1.19, `${w}×${h}`).toBe(true);
    }
  });
  it('fits it all on a tablet\'s centred sheet, whose footer stands clear of the safe area', () => {
    for (const bottom of [0, 20]) for (const learning of [false, true]) {
      const box = lessonBox(screen(1133, 744, { top: 24, bottom }, learning), learning), name = `${bottom} ${learning}`;
      expect(box.width, name).toBe(484);
      // 24 over the sheet, 12 more, 64 of title, 32 of padding, three gaps, the goal's lines and the words, and "Hear how to play".
      const goal = nunitoLines(learning ? 'Pack rows that add up to 10. Send 4 canoes sailing.' : 'Pack full rows. Send 4 canoes sailing.', 23, 484).length * 32;
      const hear = 24 + 12 + 64 + 32 + box.height + 3 * 16 + goal + wordsHeight(learning, 484) + HEAR;
      // The footer's line and padding, the start button and 18 under it, then 12 and the safe area under the sheet.
      expect(hear, name).toBeLessThanOrEqual(744 - (1 + 12 + 48 + 18 + 12 + bottom));
    }
    // The safe area comes out of the picture where there is no room to spare.
    const height = (bottom: number) => lessonBox(screen(1133, 744, { top: 24, bottom }, false), false).height;
    expect(height(20) - height(40)).toBe(20);
  });
  it('counts the start button at no more than twice its size, as it is drawn', () => {
    // With no words over it, only the two buttons, the paddings and the picture share the screen.
    const height = (fontScale: number) => lessonBox({ width: 1133, height: 620, insets: { top: 0, bottom: 0 }, fontScale, goal: '', words: '' }, false).height;
    // Between 2 and 2.5 times, "Hear how to play" grows by 10 pt and the start button not at all.
    expect(height(2) - height(2.5)).toBe(10);
    expect(height(1.5) - height(2)).toBe(20);
  });
  it('gives larger text the room the picture can spare', () => {
    expect(lessonBox(screen(390, 844, { top: 47, bottom: 34 }, false, 1.35), false).height).toBe(LESSON_MIN_H);
  });
  it('gives the Islander and Poko room to stand side by side, clear of the hold\'s wall, in a wide picture', () => {
    const boxOf = (world: InstanceType<typeof HarborWorld>, holder: Object3D) => {
      let minX = Infinity, maxX = -Infinity;
      holder.traverseVisible((o) => {
        const mesh = o as Mesh;
        // The soft shadow on the pier may touch its neighbour.
        if (!mesh.isMesh || (mesh.material as { transparent?: boolean }).transparent) return;
        const b = drawnBox(world, mesh);
        minX = Math.min(minX, b.minX);
        maxX = Math.max(maxX, b.maxX);
      });
      return { minX, maxX };
    };
    const world = new HarborWorld(defaultLook), w = world as unknown as { islanderHolder: Object3D; pokoHolder: Object3D };
    for (const [width, height] of [[360, 640], [375, 667], [390, 844], [430, 851], [744, 1133], [1133, 744], [844, 390]]) for (const learning of [false, true]) {
      const box = lessonBox(screen(width, height, { top: 0, bottom: 0 }, learning), learning), name = `${width}×${height}${learning ? ' sums' : ''}`;
      if (box.height - box.band > box.width) continue;
      world.update({ width: box.width, height: box.height - box.band, insets: NO_INSETS, overlayTop: 0, board: [], clock: 1, reducedMotion: true });
      const islander = boxOf(world, w.islanderHolder), poko = boxOf(world, w.pokoHolder), f = world.framing;
      expect(islander.minX, `${name}: on the picture`).toBeGreaterThanOrEqual(0);
      // On the narrowest phones a wing tip may just brush an arm.
      expect(islander.maxX - poko.minX, `${name}: side by side`).toBeLessThanOrEqual(1.5);
      expect(poko.maxX, `${name}: the wall`).toBeLessThanOrEqual(f.hold.x - FRAME_CELLS * f.cell - 4);
    }
    world.dispose();
  });
  it('keeps the thumb beside the hold in a wide picture, and the sums in their own band under it', () => {
    for (const [w, h] of [[390, 844], [375, 667], [744, 1133]]) for (const learning of [false, true]) {
      const lesson = learning ? VOYAGE_LESSON : CARGO_LESSON, box = lessonBox(screen(w, h, { top: 0, bottom: 0 }, learning), learning);
      const f = harborFraming(box.width, box.height - box.band, NO_INSETS, 0, false, learning ? 'number-voyage' : 'normal'), reach = lessonReach(lesson);
      expect(f.orientation).toBe('landscape');
      const at = (columns: number, down = 0) => lessonThumb(f, { col: 4, columns, down }, reach);
      for (const columns of [reach.min, 0, reach.max]) {
        expect(at(columns).x - THUMB_PT * 0.75, `${w}×${h} at ${columns}`).toBeGreaterThanOrEqual(f.hold.x + f.hold.width);
        expect(at(columns).x + THUMB_PT * 0.75, `${w}×${h} at ${columns}`).toBeLessThanOrEqual(box.width + 1);
        expect(at(columns, 1).y, `${w}×${h} at ${columns}`).toBeLessThan(f.height);
      }
      // A flick's thumb would reach past the harbor's edge, where the picture cuts it off (ShowMe.tsx).
      // It slides the way the bundle does, and down on a flick.
      expect(at(reach.max).x).toBeGreaterThan(at(reach.min).x);
      expect(at(0, 1).y).toBeGreaterThan(at(0).y);
      if (!learning) continue;
      const sums = sumLayout(lessonSums(f, box.band), 2)!;
      for (const slot of sums.slots) expect(inside(slot.rect, { x: 0, y: f.height, width: box.width, height: box.band })).toBe(true);
    }
  });
});

describe('the lantern landing light', () => {
  /** The light's colour at `across` (a share of a cell from side to side) over a plank, as its parts are laid one on another. */
  const glow = (across: number, plank: ReturnType<typeof rgb>, opacity: number, angle = 0) => {
    const x = (across / 2) * Math.cos(angle), y = (across / 2) * Math.sin(angle);
    return [HARBOR_ACTORS.lantern, HARBOR_ACTORS.lantern, HARBOR_ACTORS.lanternCore].reduce((under, tone, part) => laid(rgb(tone), under, opacity * lanternAlpha(part, x, y)), plank);
  };
  it('glows: brightest in the middle, softer all the way out, and gone at its cell\'s edge', () => {
    const plank = rgb(HARBOR_TIMBER.holdAlt);
    for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
      const steps = Array.from({ length: 19 }, (_, i) => luminance(glow(i * 0.05, plank, 0.9, angle)));
      for (let i = 1; i < steps.length; i++) expect(steps[i], `at ${(i * 0.05).toFixed(2)}`).toBeLessThanOrEqual(steps[i - 1] + 1e-9);
      // No step is a sharp edge, as a parcel's side is: the light never falls by a third of itself within a fortieth of a cell.
      for (let i = 1; i < steps.length; i++) expect(steps[i - 1] - steps[i], `edge at ${(i * 0.05).toFixed(2)}`).toBeLessThan(steps[0] / 3);
    }
    expect(contrast(glow(LANTERN_GLOW, plank, 0.9), plank)).toBeLessThan(1.05);
    // A parcel is nearly its whole cell, solid to its edge. Most of the light's solid middle is well inside that.
    expect(lanternAlpha(1, PARCEL / 2, 0)).toBeLessThan(0.15);
  });
  it('stays inside its own cell and keeps the hold\'s contrast across its middle under every sky and weather', () => {
    const p = lanternCellGeometry().getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getY(i)))).toBeLessThanOrEqual(LANTERN_GLOW / 2 + 1e-6);
    for (const home of HARBOR_WORLDS) {
      const world = new HarborWorld(defaultLook, { world: home, worlds: [home] }), w = world as unknown as { lanternMat: { opacity: number }; holdBack: Parameters<typeof drawnBox>[1] };
      for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
        world.update(frame(DEVICES[1], { atmosphere: { timeOfDay, weather }, scenery: { from: home, to: home, t: 0 }, landing: [{ row: 5, col: 4 }] }));
        const light = lightOn(world.scene, [0, 0, 1]);
        for (const back of visibleTones(w.holdBack.geometry)) {
          const plank = lit(back.rgb, light);
          for (const across of [0, 0.15, 0.3, 0.45, 0.6]) expect(contrast(glow(across, plank, w.lanternMat.opacity), plank), `${home} ${timeOfDay} ${weather} at ${across}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      world.dispose();
    }
  });
});

describe('the hold\'s planks', () => {
  it('have an even dark groove between every two columns, and nothing behind the hold shows through', () => {
    const tones = visibleTones(holdGeometry().back), dark = luminance(rgb(HARBOR_TIMBER.holdSeam));
    expect(dark).toBeLessThan(Math.min(luminance(rgb(HARBOR_TIMBER.hold)), luminance(rgb(HARBOR_TIMBER.holdAlt))));
    // The groove's own tone is drawn, between 3% and 8% of the floor.
    const groove = tones.find((t) => Math.abs(luminance(t.rgb) - dark) < 1e-4);
    expect(groove?.share).toBeGreaterThan(0.03);
    expect(groove?.share).toBeLessThan(0.08);
    // A ray at any point of the floor meets wood: one board spans every column, behind all the planks.
    const pos = holdGeometry().back.getAttribute('position');
    const spans = Array.from({ length: pos.count / 3 }, (_, t) => [0, 1, 2].map((k) => pos.getX(t * 3 + k))).map((xs) => Math.max(...xs) - Math.min(...xs));
    expect(Math.max(...spans)).toBeGreaterThanOrEqual(9);
  });
});
