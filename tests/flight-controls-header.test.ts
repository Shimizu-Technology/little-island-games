/**
 * p1.16 (issue #427): Fruit Bat's header while a 3D round plays (play/header.ts). Upright on a phone, Back and Pause
 * take the place of the usual header wherever that header would leave the HUD no room above the playfield; the usual
 * header stays wherever it fits. Landscape and tablets keep what they had.
 *
 * The choice is checked here against the rules worked out independently (tests/helpers/flight-header.ts for the
 * header, play/layout.ts for the HUD and the playfield's top), with each screen's own top inset (`topInset`, which
 * ArcadeScreen passes). Where a caller gives none, it assumes the tallest top a phone has (UPRIGHT_TOP_INSET_MAX).
 *
 * The round lines include the dare titles, which dares.ts writes from the switch as it loads, so this file empties the
 * switch as it loads (tests/helpers/flight-switch.ts) and the boundaries below are read with today's dare words beside
 * the new ones. tests/flight-checkpoint.test.tsx checks the header at step 1 (World 1 and Endless on), and
 * tests/arcade-header-small.test.tsx that no round draws the usual header at the largest text as the app ships (step 2).
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { FLIGHT_3D, FLIGHT_EVERY_MODE } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { flightLevels, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyLevels } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { flightHeaderMode, flightRoundHeaderMode, flightRoundLines, uprightRoundHeader, usualHeaderText, USUAL_HEADER, UPRIGHT_TOP_INSET_MAX } from '../src/arcade/games/fruit-bat-flight/play/header';
import { PHONE_SHORT_SIDE, ROUND_HEADER_MAX, roundHeaderText } from '../src/arcade/roundHeaderFit';
import { flightHudItems, hudBox, playfieldTopLimit, type HudScreen } from '../src/arcade/games/fruit-bat-flight/play/layout';
import { flightView } from '../src/arcade/games/fruit-bat-flight/three/view';
import type { WorldId } from '../src/arcade/types';
import { CONTROLS_BAR, FLIGHT_NAME, FLIGHT_SCREENS, roundLines, TEXT_SCALES, uprightHeader, type HeaderScreen } from './helpers/flight-header';
import { restoreFlightSwitch } from './helpers/flight-switch';

vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => (await import('./helpers/flight-switch')).emptyFlightSwitch(await importOriginal()));
afterAll(restoreFlightSwitch);

const served = FLIGHT_3D as Set<WorldId | 'endless'>;
afterEach(() => served.clear());

const top = (t: number) => ({ top: t, bottom: 34, left: 0, right: 0 });
/** More phones held upright, with their own top safe areas: older and newer, short and tall. */
const MORE_PHONES: readonly HeaderScreen[] = [
  { width: 402, height: 874, insets: top(62) },
  { width: 440, height: 956, insets: top(62) },
  { width: 393, height: 852, insets: top(59) },
  { width: 430, height: 932, insets: top(59) },
  { width: 375, height: 812, insets: top(50) },
  { width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { width: 414, height: 736, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { width: 390, height: 844, insets: top(47) },
  { width: 414, height: 896, insets: top(48) },
  { width: 360, height: 800, insets: top(28) },
  { width: 412, height: 915, insets: top(32) },
  // The web: no safe area at all.
  { width: 390, height: 844, insets: top(0) },
];
const PHONES_UPRIGHT = [...FLIGHT_SCREENS.filter((s) => s.width < s.height && s.width < 600), ...MORE_PHONES];
/** Text sizes from 1 to past the header's 2x, and the largest there is. */
const SWEEP = [...Array.from({ length: 23 }, (_, i) => Math.round((1 + i * 0.05) * 100) / 100), 2.5, 3.1, Infinity];
const ROUNDS: readonly (FlightLevel | 'endless')[] = [...flightLevels(), 'endless'];
const name = (r: FlightLevel | 'endless') => (r === 'endless' ? 'endless' : r.id);
const label = (s: HeaderScreen) => `${s.width}x${s.height} top ${s.insets.top}`;
/** The choice for screen `s` at `fontScale`, under its own top inset. */
const own = (s: HeaderScreen, fontScale: number) => flightRoundHeaderMode({ width: s.width, height: s.height, fontScale, topInset: s.insets.top });
/** Text sizes 1 to 2 in the shared rule's own 0.01 steps (the header draws 2x and past it as 2x). */
const FINE = Array.from({ length: 101 }, (_, i) => Math.round((1 + i * 0.01) * 100) / 100);

/**
 * Worked out independently with screen `s`'s own top inset: whether the usual header leaves the smallest HUD (text
 * size 1, numbers alone, Reduce Motion's slot) no room above the playfield's highest top in some round.
 */
function usualLeavesNoRoom(s: HeaderScreen, fontScale: number) {
  return ROUNDS.some((r) => roundLines(r).some((line) => {
    const overlayTop = uprightHeader(s, fontScale, line);
    const scr: HudScreen = { width: s.width, height: s.height, insets: s.insets, overlayTop, fontScale: 1, slot: true, view: flightView(s.width, s.height) };
    const items = flightHudItems({ target: r === 'endless' ? null : r.target, fruitGoal: r === 'endless' ? null : r.fruitGoal, maxHearts: 5, finish: r === 'endless' });
    return hudBox(items, scr, 1, true).y1 > playfieldTopLimit(scr) + 1e-9;
  }));
}

/**
 * Where each phone switches, under its own top inset: the last text size where the usual header fits / the first
 * where it does not ("always": from text size 1; "never": the usual header fits even at its 2x).
 */
const BOUNDARIES: Record<string, string> = {
  '320x568 top 20': 'always',
  '375x667 top 20': '1.31 / 1.32',
  '414x736 top 20': '1.68 / 1.69',
  '375x812 top 50': '1.5 / 1.51',
  '390x844 top 0': 'never',
  '390x844 top 47': '1.75 / 1.76',
  '390x844 top 59': '1.5 / 1.51',
  '393x852 top 59': '1.56 / 1.57',
  '402x874 top 62': '1.62 / 1.63',
  '414x896 top 48': 'never',
  '430x932 top 59': 'never',
  '440x956 top 62': 'never',
  '360x800 top 28': 'never',
  '412x915 top 32': 'never',
};

describe("Fruit Bat's header while a 3D round plays", () => {
  it('is left to the screen where today\'s 2D flight plays (the switch empty)', () => {
    for (const s of FLIGHT_SCREENS) for (const f of SWEEP) {
      expect(flightHeaderMode({ id: 'w1-1', world: 'w1' }, { width: s.width, height: s.height, fontScale: f, topInset: s.insets.top })).toBeUndefined();
      expect(flightHeaderMode('endless', { width: s.width, height: s.height, fontScale: f })).toBeUndefined();
    }
  });

  it('is Back and Pause on its side, phone or tablet, at every text size, as before', () => {
    for (const s of FLIGHT_SCREENS.filter((x) => x.width > x.height)) for (const f of SWEEP) {
      expect(own(s, f)).toBe('controls');
      expect(flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f })).toBe('controls');
    }
  });

  it('is the usual header on a tablet held upright, at every text size, as before', () => {
    for (const s of FLIGHT_SCREENS.filter((x) => x.width < x.height && x.width >= PHONE_SHORT_SIDE)) for (const f of SWEEP) {
      expect(own(s, f)).toBe('overlay');
      expect(flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f })).toBe('overlay');
    }
  });

  it('keeps the usual header for normal text on a normal phone, under its own top: every flying level, Number Canopy and Endless', () => {
    served.clear();
    for (const mode of FLIGHT_EVERY_MODE) served.add(mode);
    const levels = [...flightLevels().map((l) => ({ id: l.id, world: l.world })), ...canopyLevels.map((l) => ({ id: l.id, world: 'learn' as const })), 'endless' as const];
    // The home-button phones (a 20 pt status bar), the larger phone (#381's 59 pt, and 47 pt), and the 16 Pro (62 pt).
    for (const [width, height, topInset] of [[375, 667, 20], [414, 736, 20], [390, 844, 59], [390, 844, 47], [402, 874, 62]])
      for (const fontScale of [1, undefined])
        for (const level of levels) expect(flightHeaderMode(level, { width, height, fontScale, topInset }), `${level === 'endless' ? level : level.id} ${width}x${height} top ${topInset}`).toBe('overlay');
  });

  it('is Back and Pause on the smallest phone at every text size, and on the larger phone at the largest text', () => {
    for (const f of SWEEP) expect(flightRoundHeaderMode({ width: 320, height: 568, fontScale: f, topInset: 20 }), `320x568 at ${f}`).toBe('controls');
    expect(flightRoundHeaderMode({ width: 390, height: 844, fontScale: Infinity, topInset: 59 })).toBe('controls');
    expect(flightRoundHeaderMode({ width: 402, height: 874, fontScale: Infinity, topInset: 62 })).toBe('controls');
  });

  it("matches the rule worked out with each phone's own top inset, at every text size, and Back and Pause always leave the HUD room", () => {
    for (const s of PHONES_UPRIGHT)
      for (const f of [...SWEEP, ...TEXT_SCALES]) {
        const chosen = own(s, f);
        expect(chosen, `${label(s)} at ${f}`).toBe(usualLeavesNoRoom(s, f) ? 'controls' : 'overlay');
        if (chosen === 'controls')
          for (const r of ROUNDS) {
            const overlayTop = s.insets.top + CONTROLS_BAR;
            const scr: HudScreen = { width: s.width, height: s.height, insets: s.insets, overlayTop, fontScale: 1, slot: true, view: flightView(s.width, s.height) };
            const items = flightHudItems({ target: r === 'endless' ? null : r.target, fruitGoal: r === 'endless' ? null : r.fruitGoal, maxHearts: 5, finish: r === 'endless' });
            expect(hudBox(items, scr, 1, true).y1, `${name(r)} ${label(s)}`).toBeLessThanOrEqual(playfieldTopLimit(scr));
          }
      }
  });

  it('switches at the last text size where the usual header fits and the first where it does not, under each phone\'s own top', () => {
    const at: Record<string, string> = {};
    for (const s of PHONES_UPRIGHT) {
      const first = FINE.findIndex((f) => own(s, f) === 'controls');
      // Once on, it stays on: never back to the usual header at a larger text size.
      if (first >= 0) for (const f of FINE.slice(first)) expect(own(s, f), `${label(s)} at ${f}`).toBe('controls');
      if (first > 0) {
        // The rule worked out independently on both sides of the switch: the header fits at the last, and leaves no room at the first.
        expect(usualLeavesNoRoom(s, FINE[first - 1]), `${label(s)} fits at ${FINE[first - 1]}`).toBe(false);
        expect(usualLeavesNoRoom(s, FINE[first]), `${label(s)} no room at ${FINE[first]}`).toBe(true);
      }
      at[label(s)] = first < 0 ? 'never' : first === 0 ? 'always' : `${FINE[first - 1]} / ${FINE[first]}`;
    }
    console.log('the usual header fits up to / Back and Pause from:', at);
    expect(at).toEqual(BOUNDARIES);
  });

  it(`assumes the tallest phone top (${UPRIGHT_TOP_INSET_MAX} pt) when no top inset is given: it can switch early, never late`, () => {
    for (const s of PHONES_UPRIGHT)
      for (const f of SWEEP) {
        const unknown = flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f });
        expect(unknown, `${label(s)} at ${f}`).toBe(flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f, topInset: UPRIGHT_TOP_INSET_MAX }));
        // Under any top up to the tallest, the screen's own choice is Back and Pause only where the unknown one is too.
        for (const t of [0, 20, 28, 47, 59, 62]) if (flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f, topInset: t }) === 'controls') expect(unknown, `${label(s)} at ${f} under ${t}`).toBe('controls');
      }
    // Without it, the home-button phones lose the usual header at text size 1, where with their own 20 pt it fits.
    expect(flightRoundHeaderMode({ width: 375, height: 667, fontScale: 1 })).toBe('controls');
    expect(flightRoundHeaderMode({ width: 375, height: 667, fontScale: 1, topInset: 20 })).toBe('overlay');
  });

  it("works out the usual header as the tests' own rule does, for every round line and text size", () => {
    for (const s of PHONES_UPRIGHT)
      for (const r of ROUNDS) {
        expect(flightRoundLines(r), name(r)).toEqual(roundLines(r));
        for (const line of roundLines(r)) for (const f of SWEEP) expect(uprightRoundHeader(s.width, s.height, f, line, s.insets.top), `${line} ${label(s)} at ${f}`).toBe(uprightHeader(s, f, line));
      }
  });

  it("keeps its copy of the header's sizes in step with the shared rule: roundHeaderText's multipliers fill its limit exactly", () => {
    // roundHeaderFit.ts keeps its sizes private; its limit is ROUND_HEADER_MAX less the 8 pt above and below and the 1 pt line.
    const room = ROUND_HEADER_MAX.portrait - (2 * USUAL_HEADER.pad + 1);
    let limited = 0;
    for (const s of PHONES_UPRIGHT)
      for (const r of ROUNDS)
        for (const line of roundLines(r))
          for (const f of [1.3, 1.6, 2]) {
            const caps = roundHeaderText({ width: s.width, height: s.height, fontScale: f, name: FLIGHT_NAME, line, cap: 2, headerWidth: s.width });
            const mName = Math.min(f, caps.name), mLine = Math.min(f, caps.line);
            if (mName >= f && mLine >= f) continue;
            limited++;
            // What the shared rule chose fits its limit under these sizes, and one step more on a limited line would not.
            expect(usualHeaderText(s.width, FLIGHT_NAME, line, mName, mLine), `${line} ${label(s)} at ${f}`).toBeLessThanOrEqual(room);
            if (mLine < f) expect(usualHeaderText(s.width, FLIGHT_NAME, line, mName, mLine + 0.01), `${line} ${label(s)} at ${f}`).toBeGreaterThan(room);
            if (mName < f) expect(usualHeaderText(s.width, FLIGHT_NAME, line, mName + 0.01, mLine), `${line} ${label(s)} at ${f}`).toBeGreaterThan(room);
          }
    expect(limited).toBeGreaterThan(100);
  });
});
