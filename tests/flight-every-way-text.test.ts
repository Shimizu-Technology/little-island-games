/**
 * p2.11 (issue #195), larger text: at every text size the app supports, no text or button hides the flight (the
 * Islander and the openings that matter) or another button, on the eight screens #381 measured.
 *
 * The header over the flight is the shared one, worked out with its own rule (#413, src/arcade/roundHeaderFit.ts)
 * for every round line Fruit Bat can show, at its tallest on each screen (tests/helpers/flight-header.ts).
 *
 * The board's own rules decide (play/layout.ts): the HUD's text cap for the screen and the header's measured
 * height (Endless's Finish is a button in the HUD, the whole flight), and the spots where "Tap to fly" and the
 * 3, 2, 1 count stand while the forest is still. Real flights are flown through the board's frame (play/frame.ts) and the forest's own camera, so what is
 * checked is what is drawn. Text is measured with the system font's own advances, a little widened (never narrower than what is drawn),
 * and checked against #381's measurements of the real HUD in a browser.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { decodeSteps } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { flightLevel, flightLevels, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyLevels, canopyQuestions, RING_RADIUS, RING_Y } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { DT } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { equation } from '../src/arcade/games/scrolling/content';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { drawFlightFrame } from '../src/arcade/games/fruit-bat-flight/play/frame';
import {
  CALLOUT_TEXT_MAX, calloutSize, canopyHudFit, canopyHudItems, countSize, finishItem, finishSpot, flightHudItems, flightKeepBoxes, hudBox, hudFit, HUD_TEXT_MAX, KEEP, playfieldTopLimit, riderBackX, stillSpots, textWidth,
  type Box, type HudScreen,
} from '../src/arcade/games/fruit-bat-flight/play/layout';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { flightView, projectFlightPoint } from '../src/arcade/games/fruit-bat-flight/three/view';
import type { FlightProofs } from '../scripts/arcade/prove-flight';
import { CANOPY_ROUND_LINES, FLIGHT_SCREENS, flightHeader, headerLimit, levelLine, roundHeader, tallestHeader, TEXT_SCALES } from './helpers/flight-header';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
/**
 * #381's eight screens, each with the tallest header the flying worlds can show on it (`header`), at text size 1 and
 * at the largest text. Each round is checked under the tallest header it can show itself (`roundHeader`): its own
 * round line, with its dare where it has one.
 */
const SCREENS = FLIGHT_SCREENS.map((s) => ({ ...s, header: tallestHeader(s) }));
/**
 * #381's measurements in a browser, before #413: the header over Sunset Forest's Level 1 and, upright, the HUD's
 * bottom under it (Reduce Motion, Helper's five hearts, a level), at text size 1 and at the largest text. They check
 * the rules' arithmetic; the heights the tests use come from the shared rule.
 */
const MEASURED: Record<string, { header: [number, number]; hudBottom?: [number, number] }> = {
  '390x844': { header: [119, 154], hudBottom: [194, 243] },
  '320x568': { header: [80, 193], hudBottom: [155, 317.5] },
  '844x390': { header: [48, 48] },
  '568x320': { header: [48, 48] },
  '820x1180': { header: [84, 119], hudBottom: [129, 164] },
  '1180x820': { header: [72, 72] },
  '1024x1366': { header: [84, 119], hudBottom: [129, 164] },
  '1366x1024': { header: [72, 72] },
};
const TEXT = ['default', 'largest'] as const;

const meets = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const inside = (a: Box, b: Box) => a.x0 >= b.x0 - 1e-9 && a.x1 <= b.x1 + 1e-9 && a.y0 >= b.y0 - 1e-9 && a.y1 <= b.y1 + 1e-9;
const fmt = (b: Box) => `[${b.x0.toFixed(0)},${b.y0.toFixed(0)} ${b.x1.toFixed(0)},${b.y1.toFixed(0)}]`;

function screenOf(s: (typeof SCREENS)[number], text: 0 | 1, header: readonly [number, number], slot = false): HudScreen {
  const wide = s.width > s.height, overlayTop = header[text];
  // Text size 1, or the largest there is (iOS's largest accessibility size is over 3x; every cap here is far below it).
  const fontScale = text ? Infinity : 1;
  return { width: s.width, height: s.height, insets: s.insets, overlayTop, fontScale, view: flightView(s.width, s.height, undefined, wide ? (overlayTop + 4) / s.height : 0), slot };
}
const levelHud = (level: FlightLevel | 'endless') =>
  flightHudItems({ target: level === 'endless' ? null : level.target, fruitGoal: level === 'endless' ? null : level.fruitGoal, maxHearts: 5, finish: level === 'endless' });
/** The HUD's box as the board draws it: at its fitted cap, with or without words. */
const fittedBox = (items: ReturnType<typeof levelHud>, scr: HudScreen) => {
  const f = hudFit(items, scr);
  return { fit: f, box: hudBox(items, scr, f.cap, f.bare) };
};
const roundId = (level: FlightLevel | 'endless') => (level === 'endless' ? 'endless' : level.id);

/**
 * Where the header leaves the HUD no room above the playfield: upright, even at text size 1 with numbers alone, the
 * HUD ends past the highest the playfield can start (three/view.ts keeps 70% of the height for it, and the leaves
 * below). No fitting of the HUD can keep the rules there. Worked out from the rules, not named by screen.
 */
const noRoomForHud = (items: ReturnType<typeof levelHud>, scr: HudScreen) => !scr.view.landscape && hudBox(items, scr, 1, true).y1 > playfieldTopLimit(scr) + 1e-9;
/**
 * Every round where that happens, pinned so it can't spread unseen (`w4-*` is every level of W4, `*` every round,
 * Endless's included), with Reduce Motion and without. It must match what the rules work out both ways: every round
 * the rules find is listed, and every listed round is one the rules find, with Reduce Motion and without.
 * - The larger phone at the largest text, where the round line runs to two lines (Trade Wind Ridge, Rainforest
 *   Falls, and Sunset Forest's Level 6 with its dare): the header is 178 pt, the playfield may start at 236, and
 *   the HUD needs two rows.
 * - The smallest phone at text size 1, under a dare's round line (w1-6, w4-4): the header is 92 pt, the playfield
 *   may start at 159.
 * - The smallest phone at the largest text, every round: the header is 136 to 139 pt, and the playfield may start at
 *   159, 20 pt below it; one row of the HUD is 32 pt at text size 1.
 *
 * Agreed by the program lead, to be removed by p1.16 (#427).
 */
const NO_ROOM_FOR_HUD: Record<string, readonly string[]> = {
  '390x844 largest': ['w1-6', 'w4-*', 'w5-*'],
  '320x568 default': ['w1-6', 'w4-4'],
  '320x568 largest': ['*'],
};
const noRoomListed = (screen: string, round: string) =>
  (NO_ROOM_FOR_HUD[screen] ?? []).some((p) => p === '*' || p === round || (p.endsWith('-*') && round.startsWith(p.slice(0, -1))));

describe('the shared header over the flight', () => {
  it("follows the shared rule: within ROUND_HEADER_MAX on a phone, and as #381 measured it wherever #413 changed nothing", () => {
    const sunset1 = levelLine(flightLevel('w1-1')!);
    for (const s of SCREENS)
      for (const text of [0, 1] as const) {
        const label = `${s.width}x${s.height} ${TEXT[text]}`, measured = MEASURED[`${s.width}x${s.height}`].header[text];
        expect(s.header[text], `${label}: past the shared header's limit`).toBeLessThanOrEqual(headerLimit(s));
        // Number Canopy's lines are among the flying worlds' lengths: never a taller header.
        expect(tallestHeader(s, CANOPY_ROUND_LINES)[text], label).toBeLessThanOrEqual(s.header[text]);
        // The worked-out height of the header #381 measured: the same where it was within the limit, lower where it was past it.
        const worked = flightHeader(s, TEXT_SCALES[text], sunset1);
        if (measured <= headerLimit(s)) expect(worked, label).toBe(measured);
        else expect(worked, label).toBeLessThan(measured);
      }
  });
});

describe('the HUD at every text size', () => {
  it("never reaches the flight: in portrait it ends above the playfield's highest top, on its side left of the Islander", () => {
    const fails: string[] = [];
    const caps: Record<string, string> = {};
    const noRoom = new Set<string>();
    for (const s of SCREENS)
      for (const text of [0, 1] as const)
        // Every level (two with a dare: w1-6, w4-4) and Endless.
        for (const level of [...flightLevels(), 'endless' as const])
          for (const reduced of [false, true]) {
            const scr = screenOf(s, text, roundHeader(s, level), reduced), wide = s.width > s.height;
            const label = `${s.width}x${s.height} ${TEXT[text]}`, round = `${label} ${roundId(level)}${reduced ? ' RM' : ''}`;
            const items = levelHud(level);
            // Endless's Finish is in the HUD, last, a full touch target at the HUD's cap.
            expect(items.at(-1) === finishItem).toBe(level === 'endless');
            const { fit, box } = fittedBox(items, scr);
            if (level === 'endless') expect(finishItem(fit.cap, fit.bare, scr.fontScale!).h).toBeGreaterThanOrEqual(44);
            caps[round] = `${fit.cap.toFixed(2)}${fit.bare ? ' bare' : ''}`;
            if (wide) {
              if (box.x1 + KEEP > riderBackX(scr)) fails.push(`${label}: the HUD column reaches the Islander (${box.x1.toFixed(0)} > ${riderBackX(scr).toFixed(0)})`);
              if (box.y1 > s.height - s.insets.bottom) fails.push(`${label}: the HUD column runs off the bottom`);
            } else if (box.y1 > playfieldTopLimit(scr) + 1e-9) {
              if (!noRoomForHud(items, scr) || !noRoomListed(label, roundId(level))) fails.push(`${round}: the HUD ends at ${box.y1.toFixed(0)}, past the playfield's top at ${playfieldTopLimit(scr).toFixed(0)}`);
              else {
                noRoom.add(round);
                // Even there its text is fitted: no cap fits, so it keeps text size 1 with numbers alone.
                expect(fit, round).toEqual({ cap: 1, bare: true, fits: false });
              }
            } else expect(fit.fits, round).toBe(true);
            if (box.x0 < s.insets.left || (!wide && box.x1 > s.width - s.insets.right)) fails.push(`${label}: outside the side insets`);
          }
    console.log('HUD text caps:', caps);
    expect(fails).toEqual([]);
    // Every listed round is one, with Reduce Motion and without: the list is no wider than what the rules work out.
    const listed = SCREENS.flatMap((s) => [0, 1].flatMap((text) => [...flightLevels(), 'endless' as const]
      .filter((l) => noRoomListed(`${s.width}x${s.height} ${TEXT[text]}`, roundId(l)))
      .flatMap((l) => ['', ' RM'].map((rm) => `${s.width}x${s.height} ${TEXT[text]} ${roundId(l)}${rm}`))));
    expect([...noRoom].sort(), 'where the header leaves the HUD no room').toEqual(listed.sort());
  });

  it("measures text no narrower than #381's measurements of the real HUD in a browser", () => {
    for (const s of SCREENS.filter((x) => MEASURED[`${x.width}x${x.height}`].hudBottom))
      for (const text of [0, 1] as const) {
        // Under the header #381 measured it under, a level with Reduce Motion and Helper's five hearts, its pills at 1 and at their 1.3 cap.
        const measured = MEASURED[`${s.width}x${s.height}`], scr = screenOf(s, text, measured.header, true);
        const box = hudBox(levelHud(flightLevel('w4-8')!), scr, text ? HUD_TEXT_MAX : 1);
        expect(box.y1, `${s.width}x${s.height} ${TEXT[text]}`).toBeGreaterThanOrEqual(measured.hudBottom![text] - 0.5);
      }
  });

  it("goes red when the HUD keeps today's 1.3 at the largest text on a phone held upright", () => {
    const s = SCREENS[0], scr = screenOf(s, 1, roundHeader(s, flightLevel('w1-1')!), true);
    const items = levelHud(flightLevel('w1-1')!);
    expect(hudBox(items, scr, HUD_TEXT_MAX).y1).toBeGreaterThan(playfieldTopLimit(scr));
    expect(hudFit(items, scr).cap).toBeLessThan(HUD_TEXT_MAX);
  });
});

type Seen = { stills: number; counts: number; finishes: number; frames: number; smaller: Set<string> };
/** Frames each "Tap to fly" stays before the tap. */
const STILL_FRAMES = 4;

/**
 * Flies `level` through the board's frame on screen `s` at text size `text`, pausing every few seconds of flight
 * (as turning the device or Pause does) and tapping through the 3, 2, 1 count, and checks every frame.
 */
function flyAndCheck(level: FlightLevel | 'endless', s: (typeof SCREENS)[number], text: 0 | 1, fails: string[], seen: Seen) {
  const label = `${level === 'endless' ? 'endless' : level.id} ${s.width}x${s.height} ${TEXT[text]}`;
  const fail = (what: string) => { if (fails.length < 16) fails.push(`${label}: ${what}`); };
  const header = roundHeader(s, level)[text], wide = s.width > s.height, scr = screenOf(s, text, roundHeader(s, level), true);
  const hud = fittedBox(levelHud(level), scr).box;
  const finish = level === "endless" ? finishSpot(hud, finishItem(hudFit(levelHud(level), scr).cap, hudFit(levelHud(level), scr).bare, scr.fontScale!), wide) : null;
  const run = new FlightRun(level, 0, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  const stage = new FlightStage({ world: level === 'endless' ? 'w1' : level.world, look: defaultLook });
  // As the board sets it: below the measured HUD row in portrait, below the header on its side.
  stage.setClearTop(wide ? (header + 4) / s.height : (hud.y1 + 4) / s.height);
  const steps = level === 'endless' ? [] : decodeSteps(proofs.levels[level.id][level.seeds[0]].clear.off);
  const bounds: Box = { x0: s.insets.left, y0: header, x1: s.width - s.insets.right, y1: s.height - s.insets.bottom };
  let k = 0, sincePause = 0, pauses = 0;
  const checkStill = () => {
    const h = run.currentHud;
    const v = run.view(), sv = stage.world.currentView;
    const openings = v.trees.filter((t) => t === v.next || Math.abs(t.x - v.x) <= t.width / 2 + 0.15);
    const keep = flightKeepBoxes(sv, { x: v.x, y: v.y, openings }, s.width, s.height);
    const spots = stillSpots({ width: s.width, height: s.height, insets: s.insets, overlayTop: header, hud, keep, buttons: finish ? [finish] : [] });
    const shown: [string, Box | null][] = h.count !== null ? [['the count', spots.count]] : [['"Tap to fly"', spots.callout]];
    for (const [what, b] of shown) {
      if (!b) { fail(`no clear spot for ${what} at ${v.x.toFixed(2)}`); continue; }
      if (!inside(b, bounds)) fail(`${what} ${fmt(b)} leaves the screen`);
      if (meets(b, hud)) {
        fail(`${what} ${fmt(b)} covers the HUD ${fmt(hud)}`);
      }
      keep.forEach((kb, i) => { if (meets(b, kb)) fail(`${what} ${fmt(b)} covers ${i === 0 ? 'the Islander' : 'an opening'} ${fmt(kb)}`); });
    }
    // Nothing ever covers Finish either.
    for (const [what, b] of shown) if (b && finish && meets(b, finish)) fail(`${what} ${fmt(b)} covers Finish ${fmt(finish)}`);
    // Each is no bigger than its spot.
    expect(spots.callout ? spots.callout.x1 - spots.callout.x0 : Infinity).toBeGreaterThanOrEqual(calloutSize(spots.calloutCap).w - 1e-9);
    if (spots.calloutCap < CALLOUT_TEXT_MAX) seen.smaller.add(`${label} ${spots.calloutCap}`);
    expect(spots.count ? spots.count.y1 - spots.count.y0 : Infinity).toBeGreaterThanOrEqual(countSize().h - 1e-9);
    if (h.count !== null) seen.counts++;
    else seen.stills++;
  };
  let still = 0;
  for (let frames = 0; frames < 40_000 && !run.result(); frames++) {
    const st = run.state;
    // A child looks for a moment before tapping "Tap to fly": every still lasts a few frames.
    const waiting = (st.phase === 'start' || st.phase === 'ready') && still++ < STILL_FRAMES;
    if (!waiting) still = 0;
    if (waiting) {
      // Not yet.
    } else if (level === 'endless') {
      // Endless: a careless child who taps only from a hover, so it hits trees and hovers often.
      if (st.phase === 'start' || st.phase === 'hover' || st.phase === 'ready') run.tap();
    } else if (st.phase === 'ready') {
      // Back from a pause: this tap starts the count. The proved flight's own taps wait until it flies again, so a
      // pause that lands on a lift's tick never spends that lift on the count.
      run.tap();
    } else if (st.phase !== 'count') {
      while (k < steps.length && steps[k].time <= st.time) {
        run.tap();
        k++;
      }
    }
    const ticks = level !== 'endless' && k < steps.length ? Math.max(1, Math.min(4, steps[k].time - st.time)) : 4;
    drawFlightFrame(run, stage, ticks * DT, s.width, s.height, true);
    seen.frames++;
    const h = run.currentHud;
    if ((h.tapToFly || h.count !== null) && !h.over) checkStill();
    // Finish stands in the HUD the whole flight, in motion too, so it is checked with the HUD below.
    if (finish && run.moving) seen.finishes++;
    // In flight the HUD never reaches what flies: on its side the Islander and the next opening, upright the playfield.
    const sv = stage.world.currentView;
    if (wide) {
      const v = run.view();
      const keep = flightKeepBoxes(sv, { x: v.x, y: v.y, openings: v.next ? [v.next] : [] }, s.width, s.height);
      keep.forEach((kb, i) => { if (meets(hud, kb)) fail(`the HUD ${fmt(hud)} covers ${i === 0 ? 'the Islander' : 'the next opening'} ${fmt(kb)}`); });
      if (finish && !inside(finish, hud)) fail(`Finish ${fmt(finish)} outside the HUD ${fmt(hud)}`);
    } else if (hud.y1 > sv.playfieldTopScreenY * s.height + 1e-6 && !(noRoomForHud(levelHud(level), scr) && noRoomListed(`${s.width}x${s.height} ${TEXT[text]}`, roundId(level)))) {
      fail(`the HUD ends at ${hud.y1.toFixed(0)}, under the playfield's top ${(sv.playfieldTopScreenY * s.height).toFixed(0)}`);
    }
    // Finish never covers the Islander or the next opening, upright too, even where the HUD reaches past the playfield's top (NO_ROOM_FOR_HUD).
    if (finish) {
      const v = run.view();
      flightKeepBoxes(sv, { x: v.x, y: v.y, openings: v.next ? [v.next] : [] }, s.width, s.height)
        .forEach((kb, i) => { if (meets(finish, kb)) fail(`Finish ${fmt(finish)} covers ${i === 0 ? 'the Islander' : 'the next opening'} ${fmt(kb)}`); });
    }
    // Every few seconds of flight, pause and come back, as turning the device does.
    if (run.moving && run.state.phase === 'fly' && (sincePause += ticks * DT) > 2.7 && pauses < 6) {
      sincePause = 0;
      pauses++;
      run.hold();
    }
  }
  stage.dispose();
  if (!run.result()) fail('did not finish');
}

describe('"Tap to fly" and the count while the forest stands still, and Endless\'s Finish in the HUD all flight', () => {
  it.each(SCREENS.map((s) => [`${s.width}x${s.height}`, s] as const))('always stand clear of the Islander, the openings that matter, the HUD and Finish, inside the screen: %s', (_, s) => {
    const fails: string[] = [];
    const seen: Seen = { stills: 0, counts: 0, finishes: 0, frames: 0, smaller: new Set() };
    for (const text of [0, 1] as const)
      // w4-4 with its dare has the tallest level header: Trade Wind Ridge's two-line title on the larger phone, the dare's on the smallest.
      for (const level of [flightLevel('w1-1')!, flightLevel('w4-4')!, flightLevel('w4-8')!, 'endless' as const]) flyAndCheck(level, s, text, fails, seen);
    console.log(`${s.width}x${s.height}:`, seen);
    // "Tap to fly" keeps its full size everywhere but in Endless on the smallest phone at the largest text, where the 1.6 label
    // finds no clear spot: there it takes 1.3 (play/layout.ts `stillSpots`), and still never covers the HUD.
    expect([...seen.smaller]).toEqual(`${s.width}x${s.height}` === '320x568' ? ['endless 320x568 largest 1.3'] : []);
    expect(fails).toEqual([]);
    expect(seen.stills).toBeGreaterThan(100);
    expect(seen.counts).toBeGreaterThan(100);
    // Finish was there through Endless's flights in motion, not only while still.
    expect(seen.finishes).toBeGreaterThan(100);
  });

  it('goes red for a label in the middle of the screen, as today: "Tap to fly" there covers the Islander', () => {
    // Today's place: the middle of the board, at its largest. The flight waits at its start, the Islander at half height.
    const s = SCREENS[0], scr = screenOf(s, 0, s.header);
    const run = new FlightRun(flightLevel('w1-1')!, 0, false);
    const sv = flightView(s.width, s.height, undefined, 0.24);
    const v = run.view();
    const rider = flightKeepBoxes(sv, { x: v.x, y: v.y, openings: [] }, s.width, s.height)[0];
    const c = calloutSize();
    const middle: Box = { x0: (s.width - c.w) / 2, x1: (s.width + c.w) / 2, y0: (s.height - c.h) / 2, y1: (s.height + c.h) / 2 };
    expect(meets(middle, rider)).toBe(true);
    // The spot the board takes does not.
    const spots = stillSpots({ width: s.width, height: s.height, insets: s.insets, overlayTop: scr.overlayTop, hud: null, keep: [rider] });
    expect(meets(spots.callout!, rider)).toBe(false);
  });
});

describe("Number Canopy's HUD and ring buttons at every text size", () => {
  it('never covers a ring button, and no ring button covers another or leaves the screen', () => {
    const fails: string[] = [];
    const pt = { screenX: 0, screenY: 0 };
    const sizes: Record<string, string> = {};
    for (const s of SCREENS)
      for (const text of [0, 1] as const)
        for (const level of [canopyLevels[0], canopyLevels[7]]) {
          const header = roundHeader(s, level), scr = screenOf(s, text, header), wide = s.width > s.height;
          const label = `${level.id} ${s.width}x${s.height} ${TEXT[text]}`;
          const widestSum = canopyQuestions(level.index, 7, level.target).map(equation).reduce((a, b) => (textWidth(b, 1) > textWidth(a, 1) ? b : a), '');
          const fit = canopyHudFit({ target: level.target, widestSum }, scr);
          const hud = hudBox(canopyHudItems({ target: level.target, widestSum, sumSize: fit.sumSize }), scr, fit.cap, fit.bare);
          sizes[label] = `${fit.cap}${fit.bare ? ' bare' : ''} sum ${fit.sumSize}`;
          const view = flightView(s.width, s.height, undefined, wide ? (header[text] + 4) / s.height : (hud.y1 + 4) / s.height);
          // CanopyBoard.tsx's buttons: at least 48 across, centred on each ring, with the Islander hovering in front of them.
          const across = Math.max(48, Math.round(2 * RING_RADIUS * view.playfieldFillY * s.height * 1.15));
          const buttons = RING_Y.map((y) => {
            projectFlightPoint(view, 0, 0.32, y, pt);
            const x = pt.screenX * s.width, yy = pt.screenY * s.height;
            return { x0: x - across / 2, x1: x + across / 2, y0: yy - across / 2, y1: yy + across / 2 };
          });
          buttons.forEach((b, i) => {
            if (meets(b, hud)) fails.push(`${label}: the HUD ${fmt(hud)} covers ring ${i} ${fmt(b)}`);
            if (!inside(b, { x0: s.insets.left, x1: s.width - s.insets.right, y0: header[text], y1: s.height - s.insets.bottom })) fails.push(`${label}: ring ${i} ${fmt(b)} leaves the screen`);
            buttons.forEach((o, j) => { if (j > i && meets(b, o)) fails.push(`${label}: ring ${i} covers ring ${j}`); });
          });
          if (wide && hud.x1 + KEEP > riderBackX(scr)) fails.push(`${label}: the HUD column reaches the Islander`);
        }
    console.log("Number Canopy's HUD:", sizes);
    expect(fails).toEqual([]);
  });
});
