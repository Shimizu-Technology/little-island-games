/**
 * order p1.08 (issue #504): Tall Order's view seam, screen size in and view out (spec-tall-order L84–L89, L251; design
 * note order p1.01, sections 3, 4 and 6). It is checked on a 320 × 800 web view, a narrow iPad window, phones upright and
 * the iPad mini (744 × 1133 with its insets) in both orientations, at text size 1 and at the largest text size, in a
 * level and in Free Play, and on the web build's 390 and 1280 pt windows (QA-02, Light tier). The spec's numbers are
 * written out here, so they can't drift with the code.
 */
import { describe, expect, it } from 'vitest';
import { followBottom, spawnBottom } from '../src/arcade/games/tall-order/order/camera';
import { CARD, cardHeight, controls, fruitShown, orderFraming, orderRoundHeaderMode, overlaps, toScreen, type Box, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { finishSize } from '../src/arcade/games/fruit-bat-flight/play/layout';

/** The spec's numbers: the envelope, the edge clearance, the fills, the 60 pt fruit floor and the room kept between things. */
const ENVELOPE = 0.52, EDGE = 0.06, FILL_MAX = 0.75, FILL_FLOOR = 0.7, FILL_FLOOR_LARGEST = 0.66, LANDSCAPE_FILL = 0.8, FRUIT_PT = 60, KEEP = 6, FRUIT = 0.11;
/** The largest text size iOS offers (AX5), and the text size the card's numbers and the header stop growing at. */
const LARGEST = 3.12, TEXT_SIZES = [1, 1.3, 2, LARGEST];

type View = { label: string; w: number; h: number; top: number; bottom: number; left?: number; right?: number; family?: true; sides?: true; small?: true };
/** The views L251 names, and the web build's two windows. The family's devices are an iPhone 15 and an iPad mini. */
const VIEWS: readonly View[] = [
  { label: '320 × 800 web view', w: 320, h: 800, top: 0, bottom: 0 },
  { label: 'narrow iPad window', w: 375, h: 1133, top: 24, bottom: 20 },
  { label: 'narrowest iPad window', w: 320, h: 1133, top: 24, bottom: 20 },
  { label: 'iPhone 15 upright', w: 393, h: 852, top: 59, bottom: 34, family: true },
  { label: 'iPhone SE upright', w: 375, h: 667, top: 20, bottom: 0 },
  { label: 'iPhone 15 Plus upright', w: 430, h: 932, top: 59, bottom: 34 },
  { label: 'iPad mini upright', w: 744, h: 1133, top: 24, bottom: 20, family: true },
  { label: 'iPad mini sideways', w: 1133, h: 744, top: 24, bottom: 20, family: true },
  { label: 'web 390', w: 390, h: 844, top: 0, bottom: 0 },
  { label: 'web 1280', w: 1280, h: 800, top: 0, bottom: 0 },
  // Side safe areas, even and uneven: everything stays between them.
  { label: 'iPhone 15 upright, 44 pt left inset', w: 393, h: 852, top: 59, bottom: 34, left: 44, right: 0, sides: true },
  { label: '320 × 800, 44 pt left inset', w: 320, h: 800, top: 0, bottom: 0, left: 44, right: 0, sides: true },
  { label: '320 × 800, 59 pt both sides', w: 320, h: 800, top: 0, bottom: 0, left: 59, right: 59, sides: true },
  { label: 'narrow iPad window, 24 pt left inset', w: 375, h: 1133, top: 24, bottom: 20, left: 24, right: 0, sides: true },
  { label: 'narrowest iPad window, 20 pt both sides', w: 320, h: 1133, top: 24, bottom: 20, left: 20, right: 20, sides: true },
  { label: 'iPad mini sideways, 59 pt left inset', w: 1133, h: 744, top: 24, bottom: 20, left: 59, right: 0, sides: true },
  { label: 'phone sideways (no hold), 59 pt both sides', w: 852, h: 393, top: 0, bottom: 21, left: 59, right: 59, sides: true },
  // Small near-square web windows (the minimum-size rule).
  { label: 'web 400 × 390', w: 400, h: 390, top: 0, bottom: 0, small: true },
  { label: 'web 350 × 340', w: 350, h: 340, top: 0, bottom: 0, small: true },
  { label: 'web 320 × 310', w: 320, h: 310, top: 0, bottom: 0, small: true },
  { label: 'web 300 × 300', w: 300, h: 300, top: 0, bottom: 0, small: true },
];

const frameOf = (v: View, s: number, freePlay: boolean) => orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 }, s, freePlay);
const EVERY = VIEWS.flatMap(v => TEXT_SIZES.flatMap(s => [false, true].map(freePlay => ({ v, s, freePlay, f: frameOf(v, s, freePlay), tag: `${v.label} at ${s}x, ${freePlay ? 'Free Play' : 'a level'}` }))));
const wide = (b: Box) => b.x1 - b.x0, tall = (b: Box) => b.y1 - b.y0;
/** Whether the playfield was scaled down to keep the envelope whole on a view too narrow for it, between its side safe areas. */
const narrow = (f: OrderFraming) => Math.abs(ENVELOPE * f.H - (f.width - f.insets.left - f.insets.right)) < 1e-6;
/** The minimum-size rule: the spec's fills are promised on views at least 500 pt tall; a smaller window still gets at least half its height. */
const SMALL_VIEW = 500, SMALL_FILL = 0.5, BUTTON_PT = 44;

describe('the view seam on every view', () => {
  it('the 0.52 H play envelope fits whole, below the top safe inset', () => {
    for (const { f, v, tag } of EVERY) {
      expect(wide(f.envelope) / f.H, tag).toBeCloseTo(ENVELOPE, 9);
      expect(f.envelope.x0, tag).toBeGreaterThanOrEqual((v.left ?? 0) - 1e-9);
      expect(f.envelope.x1, tag).toBeLessThanOrEqual(v.w - (v.right ?? 0) + 1e-9);
      expect(f.envelope.y0, tag).toBeGreaterThanOrEqual(v.top);
      expect(tall(f.envelope), tag).toBeCloseTo(f.H, 9);
    }
  });

  it('the header, Back, Pause, Finish and the order card stay off the envelope', () => {
    for (const { f, tag } of EVERY) {
      const things: [string, Box][] = [['Back', f.back], ['Pause', f.pause], ['card', f.card], ...(f.finish ? [['Finish', f.finish] as [string, Box]] : [])];
      // Upright, the header's whole band sits above the playfield; on a landscape view only its corner buttons draw.
      if (!f.landscape) things.push(['header', f.band]);
      for (const [name, b] of things) expect(overlaps(b, f.envelope), `${tag}: ${name}`).toBe(false);
      // The card and Finish keep 6 pt from the envelope, and never meet Back, Pause or each other.
      for (const b of [f.card, ...(f.finish ? [f.finish] : [])]) {
        const gap = Math.max(f.envelope.y0 - b.y1, f.envelope.x0 - b.x1, b.x0 - f.envelope.x1);
        expect(gap, tag).toBeGreaterThanOrEqual(KEEP - 1e-9);
      }
      for (const [a, b] of [[f.card, f.back], [f.card, f.pause], ...(f.finish ? [[f.card, f.finish], [f.finish, f.pause], [f.finish, f.back]] : [])]) expect(overlaps(a, b), tag).toBe(false);
      // Back, Pause and Finish are each at least 44 pt each way, and every one of them and the card stays between the side safe areas.
      for (const c of controls(f)) {
        expect(wide(c), tag).toBeGreaterThanOrEqual(BUTTON_PT);
        expect(tall(c), tag).toBeGreaterThanOrEqual(BUTTON_PT);
      }
      for (const b of [...controls(f), f.card]) {
        expect(b.x0, tag).toBeGreaterThanOrEqual(f.insets.left - 1e-9);
        expect(b.x1, tag).toBeLessThanOrEqual(f.width - f.insets.right + 1e-9);
      }
    }
    // Planted fault: Finish drawn 20 pt tall fails the 44 pt check on every Free Play row.
    // Planted fault: a card pinned 66 pt tall at the top of a 75% playfield on the iPhone 15 at 2x (81 pt): it meets the envelope.
  });

  it('the tray and catch line sit at least the bottom safe inset plus 0.06 H above the bottom edge, at the start and with a climbed camera', () => {
    for (const { f, v, tag } of EVERY) {
      expect(v.h - f.line, tag).toBeGreaterThanOrEqual(v.bottom + EDGE * f.H - 1e-9);
      // The tray's line at the start, and the tray's shadow (the one marker left at the bottom) once the camera has climbed.
      for (const cam of [0, 0.05, 0.4, 3, 30]) expect(toScreen(f, 0, cam, cam).y, `${tag}, camera ${cam}`).toBeCloseTo(f.line, 9);
    }
  });

  it('fruit appear at the top of the playfield, below the top safe inset, as the camera will stand once any ease ends', () => {
    for (const { f, v, tag } of EVERY) for (const caught of [0, 6, 7, 8, 20, 600]) {
      const at = toScreen(f, 0, spawnBottom(caught), followBottom(caught));
      expect(at.y, `${tag}, ${caught} caught`).toBeCloseTo(f.fieldTop, 9);
      expect(at.y, tag).toBeGreaterThanOrEqual(v.top);
    }
  });

  it('in the native app, fruit are at least 60 pt across on the family\'s iPhone and iPad, held as each is held in play', () => {
    for (const { f, tag } of EVERY.filter(e => e.v.family)) expect(f.fruit, tag).toBeGreaterThanOrEqual(FRUIT_PT);
    for (const { f, tag } of EVERY) expect(f.fruit / f.H, tag).toBeCloseTo(FRUIT, 12);
  });

  it('fills 70–75% of an upright screen (66% at the largest text), at least 80% of a landscape iPad; a view too narrow scales down and keeps the envelope whole', () => {
    for (const { f, s, v, tag } of EVERY) {
      if (f.landscape) { expect(f.fill, tag).toBeGreaterThanOrEqual(LANDSCAPE_FILL); continue; }
      expect(f.fill, tag).toBeLessThanOrEqual(FILL_MAX + 1e-12);
      if (narrow(f)) continue;
      if (f.height < SMALL_VIEW) { expect(f.fill, tag).toBeGreaterThanOrEqual(SMALL_FILL - 1e-9); continue; }
      // No real upright screen has side safe areas; on those made-up rows the card may drop under the bar, and the fill keeps 66%.
      if (v.sides) { expect(f.fill, tag).toBeGreaterThanOrEqual(FILL_FLOOR_LARGEST); continue; }
      expect(f.fill, tag).toBeGreaterThanOrEqual(s >= 2 ? FILL_FLOOR_LARGEST : FILL_FLOOR);
    }
    // The narrow iPad windows and nothing else are too narrow for the envelope: it spans their whole width.
    expect([...new Set(EVERY.filter(e => narrow(e.f)).map(e => e.v.label))]).toEqual(['narrow iPad window', 'narrowest iPad window', '320 × 800, 44 pt left inset', '320 × 800, 59 pt both sides', 'narrow iPad window, 24 pt left inset', 'narrowest iPad window, 20 pt both sides']);
    // Planted fault: a 0.75 fill on every view puts the narrow iPad window's envelope 0.52 × 850 = 442 pt across a 375 pt window.
  });

  it('the face stays inside the envelope at both ends of the tray\'s range, below the top inset and the header, clear of the controls and the card', () => {
    for (const { f, v, tag } of EVERY) {
      expect(f.faces).toHaveLength(4);
      for (const { tray, side, box } of f.faces) {
        const at = `${tag}, tray ${tray}, face ${side < 0 ? 'left' : 'right'}`;
        expect(box.x0, at).toBeGreaterThanOrEqual(f.envelope.x0 - 1e-9);
        expect(box.x1, at).toBeLessThanOrEqual(f.envelope.x1 + 1e-9);
        expect(box.y0, at).toBeGreaterThanOrEqual(Math.max(v.top, f.band.y1));
        for (const c of [...controls(f), f.card]) expect(overlaps(box, c), at).toBe(false);
      }
    }
  });
});

describe('the header, chosen by the window', () => {
  it('controls on 320 × 800 and a narrow iPad window, the usual header over the sand on the upright iPad mini, controls on its side', () => {
    for (const s of TEXT_SIZES) {
      expect(orderRoundHeaderMode({ width: 320, height: 800, fontScale: s, topInset: 0 }), `${s}x`).toBe('controls');
      expect(orderRoundHeaderMode({ width: 375, height: 1133, fontScale: s, topInset: 24 }), `${s}x`).toBe('controls');
      expect(orderRoundHeaderMode({ width: 393, height: 852, fontScale: s, topInset: 59 }), `${s}x`).toBe('controls');
      expect(orderRoundHeaderMode({ width: 744, height: 1133, fontScale: s, topInset: 24 }), `${s}x`).toBe('overlay');
      expect(orderRoundHeaderMode({ width: 1133, height: 744, fontScale: s, topInset: 24 }), `${s}x`).toBe('controls');
    }
    // Planted fault: choosing by the device kind (isPhone() is false on the web) gives 320 × 800 the usual header.
  });

  it('sideways on the iPad mini, Back and Pause stand in the corners, outside the envelope, with the card and Finish beside it', () => {
    const f = frameOf(VIEWS[7], 1, true);
    expect([f.back.x0, f.back.x1, f.pause.x0, f.pause.x1]).toEqual([14, 58, 1075, 1119]);
    expect(f.envelope.x0).toBeCloseTo(395.8, 1);
    expect(f.envelope.x1).toBeCloseTo(737.2, 1);
    expect(f.fieldTop).toBeCloseTo(24 + 4, 9);
    expect(f.fill).toBeCloseTo(0.883, 3);
    expect(f.fruit).toBeCloseTo(72.2, 1);
    expect(f.card.x1).toBeLessThanOrEqual(f.envelope.x0 - KEEP);
    expect(f.finish!.x0).toBeGreaterThanOrEqual(f.envelope.x1 + KEEP);
  });

  it('at large text the header gives way before the card\'s pictures do', () => {
    // An upright tablet window, 600 × 700 with a 34 pt home indicator: the usual header fits at text size 1, not at 1.6.
    const view = { width: 600, height: 700, topInset: 0 };
    expect(orderRoundHeaderMode({ ...view, fontScale: 1 })).toBe('overlay');
    expect(orderRoundHeaderMode({ ...view, fontScale: 1.6 })).toBe('controls');
    const f = orderFraming(600, 700, { top: 0, bottom: 34 }, 1.6, false);
    expect(f.mode).toBe('controls');
    expect(f.fill).toBeGreaterThanOrEqual(FILL_FLOOR);
    // The pictures never shrink: Rio at 36 pt and each kind at 40 pt, at every text size.
    expect([CARD.rio, CARD.picture]).toEqual([36, 40]);
    // Planted fault: keeping the usual header at 1.6x drops this fill to (700 − 34 − 168) / 1.06 / 700 = 67.1%, under the floor.
  });
});

describe('the iPhone 15 at the top of the fill (design note section 4)', () => {
  const phone = VIEWS[3];

  it('at text size 1: a 75% fill, H 639 pt, 81.7 pt above the playfield, the card in the bar, 6 pt clear of the playfield', () => {
    for (const freePlay of [false, true]) {
      const f = frameOf(phone, 1, freePlay);
      expect(f.mode).toBe('controls');
      expect(f.fill).toBe(FILL_MAX);
      expect(f.H).toBeCloseTo(639.0, 1);
      expect(f.fieldTop - phone.top).toBeCloseTo(81.7, 1);
      expect(f.fruit).toBeCloseTo(70.3, 1);
      expect(wide(f.envelope)).toBeCloseTo(332.3, 1);
      expect(f.cardUnderBar).toBe(false);
      expect([f.card.y0, f.card.y1]).toEqual([63, 129]);
      expect(tall(f.card)).toBe(66);
      // What it needs, 4 + 66 + 6 = 76 pt of 81.7: 5.7 pt are spare.
      expect(f.fieldTop - f.card.y1).toBeGreaterThanOrEqual(KEEP);
      expect(f.fieldTop - phone.top - (4 + 66 + 6)).toBeCloseTo(5.7, 1);
      expect([f.back.x0, f.back.x1, f.pause.x0, f.pause.x1]).toEqual([14, 58, 335, 379]);
      expect([f.back.y0, f.back.y1]).toEqual([61, 105]);
      expect(f.card.x0).toBe(66);
      expect(f.card.x1).toBeCloseTo(freePlay ? f.finish!.x0 - 8 : 327, 9);
    }
    // Planted fault: keeping the usual header on phones (about 100 pt under the island) leaves no room for the card above a 75% playfield.
  });

  it('Free Play\'s Finish is capped at 1.3x: never larger than 89.1 × 44.4 pt, 8 pt from Pause, and the card keeps 164 pt', () => {
    for (const s of TEXT_SIZES) {
      const f = frameOf(phone, s, true), fin = f.finish!;
      expect(wide(fin), `${s}x`).toBeLessThanOrEqual(89.1 + 1e-9);
      expect(tall(fin), `${s}x`).toBeLessThanOrEqual(44.4 + 1e-9);
      expect(fin.y0, `${s}x`).toBeGreaterThanOrEqual(phone.top);
      expect(fin.y1, `${s}x`).toBeLessThanOrEqual(phone.top + 48);
      expect(f.pause.x0 - fin.x1, `${s}x`).toBe(8);
      if (s >= 1.3) {
        expect(fin.x0).toBeCloseTo(238, 0);
        expect([f.card.x0, Math.round(f.card.x1)]).toEqual([66, 230]);
      }
    }
    expect(finishSize(1.3).w).toBeCloseTo(89.05, 2);
    // Planted fault: letting Finish grow to 2x (121 pt) leaves Free Play's card 132 pt, too narrow for Rio and two kinds (140 pt): it goes under the bar and fails the bar's card above.
  });

  it('at 2x the card is 81 pt and the fill lowers to 74.0%; at the largest text it stops there, with the pictures still 40 pt', () => {
    for (const s of [2, LARGEST]) {
      const f = frameOf(phone, s, false);
      expect(tall(f.card)).toBe(81);
      expect(cardHeight(s)).toBe(81);
      expect(f.fieldTop - phone.top).toBeCloseTo(4 + 81 + 6, 6);
      expect(f.fill).toBeCloseTo(0.7397, 4);
      expect(f.fill).toBeGreaterThanOrEqual(FILL_FLOOR_LARGEST);
    }
    // Planted fault: a fill fixed at 75% while the card grows puts the card's bottom 9.3 pt into the envelope at 2x.
  });
});

describe('the 320 × 800 web view', () => {
  it('a level\'s card fits the bar\'s 188 pt middle; Free Play\'s goes under the bar and clears the playfield by 6 pt', () => {
    for (const s of TEXT_SIZES) {
      const level = frameOf(VIEWS[0], s, false), free = frameOf(VIEWS[0], s, true);
      expect(level.cardUnderBar, `${s}x`).toBe(false);
      expect([level.card.x0, level.card.x1], `${s}x`).toEqual([66, 254]);
      expect(free.cardUnderBar, `${s}x`).toBe(true);
      expect(free.card.y0, `${s}x`).toBe(48 + KEEP);
      expect(free.fieldTop - free.card.y1, `${s}x`).toBeGreaterThanOrEqual(KEEP);
      // At 75% (H = 600 pt) it uses 126 pt of the 164 above the playfield, or 141 pt at the largest text.
      expect(free.H, `${s}x`).toBe(600);
      expect(free.card.y1 + KEEP, `${s}x`).toBe(s >= 2 ? 141 : s === 1 ? 126 : 48 + KEEP + cardHeight(s) + KEEP);
    }
  });
});

describe('fruit come into view through the playfield\'s top edge', () => {
  it('during an ease on the landscape iPad mini, no fruit is drawn above the playfield\'s top or into the top inset', () => {
    const f = frameOf(VIEWS[7], 1, false), v = VIEWS[7];
    for (const caught of [8, 9, 20]) for (const lag of [0, 0.05, 0.1]) {
      // The camera stands `lag` below where it will stand once its ease ends, and the fruit falls from the post-ease top.
      const cam = followBottom(caught) - lag, from = spawnBottom(caught);
      for (let fallen = 0; fallen <= 0.3; fallen += 0.01) {
        const shown = fruitShown(f, 0.1, from - fallen, cam), tag = `${caught} caught, ease ${lag} H behind, fallen ${fallen.toFixed(2)} H`;
        if (!shown) { expect(toScreen(f, 0, from - fallen, cam).y, tag).toBeLessThanOrEqual(f.fieldTop + 1e-9); continue; }
        expect(shown.y0, tag).toBeGreaterThanOrEqual(f.fieldTop - 1e-9);
        expect(shown.y0, tag).toBeGreaterThanOrEqual(v.top);
        expect(tall(shown), tag).toBeLessThanOrEqual(f.fruit + 1e-9);
      }
    }
    // Without the window, a fruit spawned 0.10 H above the eased top would reach 28 − 0.21 × 656.6 = −110 pt, off the screen's top edge.
    expect(f.fieldTop - (0.1 + FRUIT) * f.H).toBeLessThan(0);
    // Planted fault: drawing each fruit whole once its bottom enters the playfield fails the first expectation mid-ease.
  });
});

describe('side safe areas and small windows', () => {
  it('the envelope is centred on the band between the side safe areas, and the card under the bar is kept inside it', () => {
    const phone = orderFraming(393, 852, { top: 59, bottom: 34, left: 44, right: 0 }, 1, false);
    expect(phone.middle).toBeCloseTo(44 + (393 - 44) / 2, 9);
    expect(phone.envelope.x0).toBeGreaterThanOrEqual(44);
    const free = orderFraming(320, 800, { left: 44, right: 0 }, 1, true);
    expect(free.cardUnderBar).toBe(true);
    expect(free.card.x0).toBeGreaterThanOrEqual(44 + 14);
    expect(free.envelope.x0).toBeCloseTo(44, 9);
    expect(free.envelope.x1).toBeCloseTo(320, 9);
    // With 59 pt each side, Finish no longer fits the bar beside Back: it goes under the bar, and the card under it.
    const tight = orderFraming(320, 800, { left: 59, right: 59 }, 1, true);
    expect(overlaps(tight.finish!, tight.back)).toBe(false);
    expect(tight.finish!.y0).toBe(48 + KEEP);
    expect(tight.card.y0).toBeCloseTo(tight.finish!.y1 + KEEP, 9);
    // Planted fault: centring on the whole width (width / 2) puts the iPhone's envelope 13.6 pt under its left safe area.
  });

  it('a small near-square window takes whichever layout leaves the larger playfield, at least half its height', () => {
    for (const [w, h] of [[400, 390], [350, 340], [320, 310], [300, 300]]) for (const s of TEXT_SIZES) for (const freePlay of [false, true]) {
      const f = orderFraming(w, h, {}, s, freePlay), tag = `${w} × ${h} at ${s}x${freePlay ? ', Free Play' : ''}`;
      expect(f.fill, tag).toBeGreaterThanOrEqual(SMALL_FILL - 1e-9);
    }
    // Where its beaches are too narrow for Free Play's card, the card goes above the playfield.
    for (const [w, h] of [[350, 340], [320, 310], [300, 300]]) expect(orderFraming(w, h, {}, 1, true).landscape, `${w} × ${h}`).toBe(false);
    // Wide views still put the card beside the envelope.
    expect(orderFraming(1133, 744, { top: 24, bottom: 20 }, 1, true).landscape).toBe(true);
    expect(orderFraming(1280, 800, {}, 1, true).landscape).toBe(true);
    // Planted fault: the side layout on every view wider than tall leaves 320 × 310 Free Play a 1 pt playfield.
  });

  it('under a usual header forced by overlayTop, a wider-than-tall arena keeps the card above the playfield, and the header off the envelope', () => {
    // An upright tablet window's usual header (62 pt), over an arena cut shorter than it is wide.
    for (const [w, h] of [[600, 580], [700, 600], [1133, 744]]) for (const freePlay of [false, true]) {
      const f = orderFraming(w, h, {}, 1, freePlay, 62), tag = `${w} × ${h}${freePlay ? ', Free Play' : ''}`;
      expect(f.mode, tag).toBe('overlay');
      expect(f.landscape, tag).toBe(false);
      expect(f.envelope.y0, tag).toBeGreaterThanOrEqual(62 + KEEP);
      expect(overlaps(f.band, f.envelope), tag).toBe(false);
    }
    // Planted fault: the side layout under an overlay header puts 600 × 580's envelope at y 4, under the 62 pt header.
  });
});
