/**
 * p1.16 (issue #427): Fruit Bat's header while a 3D round plays (play/header.ts). Upright on a phone, Back and Pause
 * take the place of the usual header wherever that header would leave the HUD no room above the playfield; the usual
 * header stays wherever it fits. Landscape and tablets keep what they had.
 *
 * The choice is checked here against the rules worked out independently (tests/helpers/flight-header.ts for the
 * header, play/layout.ts for the HUD and the playfield's top), with each screen's own top inset.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { FLIGHT_3D, FLIGHT_EVERY_MODE } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { flightLevels, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyLevels } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { flightHeaderMode, flightRoundHeaderMode, flightRoundLines, uprightRoundHeader, UPRIGHT_TOP_INSET_MAX } from '../src/arcade/games/fruit-bat-flight/play/header';
import { flightHudItems, hudBox, playfieldTopLimit, type HudScreen } from '../src/arcade/games/fruit-bat-flight/play/layout';
import { flightView } from '../src/arcade/games/fruit-bat-flight/three/view';
import type { WorldId } from '../src/arcade/types';
import { CONTROLS_BAR, FLIGHT_SCREENS, roundLines, TEXT_SCALES, uprightHeader, type HeaderScreen } from './helpers/flight-header';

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
];
const PHONES_UPRIGHT = [...FLIGHT_SCREENS.filter((s) => s.width < s.height && s.width < 600), ...MORE_PHONES];
/** Text sizes from 1 to past the header's 2x, and the largest there is. */
const SWEEP = [...Array.from({ length: 23 }, (_, i) => Math.round((1 + i * 0.05) * 100) / 100), 2.5, 3.1, Infinity];
const ROUNDS: readonly (FlightLevel | 'endless')[] = [...flightLevels(), 'endless'];
const name = (r: FlightLevel | 'endless') => (r === 'endless' ? 'endless' : r.id);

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

describe("Fruit Bat's header while a 3D round plays", () => {
  it('is left to the screen where today\'s 2D flight plays (the switch ships empty)', () => {
    for (const s of FLIGHT_SCREENS) for (const f of SWEEP) {
      expect(flightHeaderMode({ id: 'w1-1', world: 'w1' }, { width: s.width, height: s.height, fontScale: f })).toBeUndefined();
      expect(flightHeaderMode('endless', { width: s.width, height: s.height, fontScale: f })).toBeUndefined();
    }
  });

  it('is Back and Pause on its side, phone or tablet, at every text size, as before', () => {
    for (const s of FLIGHT_SCREENS.filter((x) => x.width > x.height)) for (const f of SWEEP) expect(flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f })).toBe('controls');
  });

  it('is the usual header on a tablet held upright, at every text size, as before', () => {
    for (const s of FLIGHT_SCREENS.filter((x) => x.width < x.height && x.width >= 600)) for (const f of SWEEP) expect(flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f })).toBe('overlay');
  });

  it('keeps the usual header for normal text on a normal phone: 390x844 and 402x874 at text size 1, every round', () => {
    served.clear();
    for (const mode of FLIGHT_EVERY_MODE) served.add(mode);
    const levels = [...flightLevels().map((l) => ({ id: l.id, world: l.world })), ...canopyLevels.map((l) => ({ id: l.id, world: 'learn' as const }))];
    for (const [width, height] of [[390, 844], [402, 874]])
      for (const fontScale of [1, undefined]) {
        for (const level of levels) expect(flightHeaderMode(level, { width, height, fontScale }), `${level.id} ${width}x${height}`).toBe('overlay');
        expect(flightHeaderMode('endless', { width, height, fontScale }), `endless ${width}x${height}`).toBe('overlay');
      }
  });

  it('is Back and Pause on the smallest phone at every text size, and on the larger phone at the largest text', () => {
    for (const f of SWEEP) expect(flightRoundHeaderMode({ width: 320, height: 568, fontScale: f }), `320x568 at ${f}`).toBe('controls');
    expect(flightRoundHeaderMode({ width: 390, height: 844, fontScale: Infinity })).toBe('controls');
    expect(flightRoundHeaderMode({ width: 402, height: 874, fontScale: Infinity })).toBe('controls');
  });

  it("matches the rule worked out with each screen's own top inset, on #381's phones at both text sizes the tests check", () => {
    for (const s of FLIGHT_SCREENS.filter((x) => x.width < x.height && x.width < 600))
      for (const f of TEXT_SCALES) {
        const chosen = flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f });
        expect(chosen, `${s.width}x${s.height} at ${f}`).toBe(usualLeavesNoRoom(s, f) ? 'controls' : 'overlay');
      }
  });

  it('never keeps a header that leaves the HUD no room, on any phone held upright at any text size; Back and Pause always leave it room', () => {
    const early: string[] = [];
    for (const s of PHONES_UPRIGHT)
      for (const f of SWEEP) {
        const chosen = flightRoundHeaderMode({ width: s.width, height: s.height, fontScale: f }), noRoom = usualLeavesNoRoom(s, f);
        if (noRoom) expect(chosen, `${s.width}x${s.height} at ${f}`).toBe('controls');
        // A phone with a shorter top than the tallest may switch a little before it must: never the other way.
        else if (chosen === 'controls') early.push(`${s.width}x${s.height}@${f}`);
        if (chosen === 'controls')
          for (const r of ROUNDS) {
            const overlayTop = s.insets.top + CONTROLS_BAR;
            const scr: HudScreen = { width: s.width, height: s.height, insets: s.insets, overlayTop, fontScale: 1, slot: true, view: flightView(s.width, s.height) };
            const items = flightHudItems({ target: r === 'endless' ? null : r.target, fruitGoal: r === 'endless' ? null : r.fruitGoal, maxHearts: 5, finish: r === 'endless' });
            expect(hudBox(items, scr, 1, true).y1, `${name(r)} ${s.width}x${s.height}`).toBeLessThanOrEqual(playfieldTopLimit(scr));
          }
      }
    console.log('switched before it had to (a shorter top than the tallest):', early);
    // Only where the top inset is shorter than the tallest phone's.
    for (const e of early) expect(PHONES_UPRIGHT.find((s) => e.startsWith(`${s.width}x${s.height}@`))!.insets.top, e).toBeLessThan(UPRIGHT_TOP_INSET_MAX);
  });

  it("works out the usual header as the tests' own rule does, for every round line and text size", () => {
    for (const s of PHONES_UPRIGHT)
      for (const r of ROUNDS) {
        expect(flightRoundLines(r), name(r)).toEqual(roundLines(r));
        for (const line of roundLines(r)) for (const f of SWEEP) expect(uprightRoundHeader(s.width, s.height, f, line, s.insets.top), `${line} ${s.width}x${s.height} at ${f}`).toBe(uprightHeader(s, f, line));
      }
  });
});
