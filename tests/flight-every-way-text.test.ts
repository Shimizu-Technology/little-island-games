/**
 * p2.11 (issue #195), larger text: at every text size the app supports, no text or button hides the flight (the
 * Islander and the openings that matter) or another button, on the eight screens #381 measured. The one exception
 * is the shared header itself on the smallest phone at the largest text, which already reaches past the highest
 * the playfield can start (#381 pins it; the program lead owns the header).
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
import { flightLevel, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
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

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
type Insets = { top: number; bottom: number; left: number; right: number };
/**
 * #381's eight screens (tests/flight-worlds-play.test.ts), with the shared header's measured height at text size 1
 * and at the largest text, and in portrait the HUD's measured bottom (Reduce Motion, Helper's five hearts, a level).
 */
const SCREENS: { width: number; height: number; insets: Insets; header: [number, number]; hudBottom?: [number, number] }[] = [
  { width: 390, height: 844, insets: { top: 59, bottom: 34, left: 0, right: 0 }, header: [119, 154], hudBottom: [194, 243] },
  { width: 320, height: 568, insets: { top: 20, bottom: 0, left: 0, right: 0 }, header: [80, 193], hudBottom: [155, 317.5] },
  { width: 844, height: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 }, header: [48, 48] },
  { width: 568, height: 320, insets: { top: 0, bottom: 0, left: 0, right: 0 }, header: [48, 48] },
  { width: 820, height: 1180, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: [84, 119], hudBottom: [129, 164] },
  { width: 1180, height: 820, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: [72, 72] },
  { width: 1024, height: 1366, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: [84, 119], hudBottom: [129, 164] },
  { width: 1366, height: 1024, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: [72, 72] },
];
/** The one exception, pinned as #381 pins it: the shared header alone ends past the playfield's highest top. */
const HEADER_PAST_CLAMP = '320x568 largest';
const TEXT = ['default', 'largest'] as const;

const meets = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const inside = (a: Box, b: Box) => a.x0 >= b.x0 - 1e-9 && a.x1 <= b.x1 + 1e-9 && a.y0 >= b.y0 - 1e-9 && a.y1 <= b.y1 + 1e-9;
const fmt = (b: Box) => `[${b.x0.toFixed(0)},${b.y0.toFixed(0)} ${b.x1.toFixed(0)},${b.y1.toFixed(0)}]`;

function screenOf(s: (typeof SCREENS)[number], text: 0 | 1, slot = false): HudScreen {
  const wide = s.width > s.height, overlayTop = s.header[text];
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

describe('the HUD at every text size', () => {
  it("never reaches the flight: in portrait it ends above the playfield's highest top, on its side left of the Islander", () => {
    const fails: string[] = [];
    const caps: Record<string, string> = {};
    for (const s of SCREENS)
      for (const text of [0, 1] as const)
        for (const level of [flightLevel('w1-1')!, flightLevel('w6-8')!, 'endless' as const])
          for (const reduced of [false, true]) {
            const scr = screenOf(s, text, reduced), wide = s.width > s.height;
            const label = `${s.width}x${s.height} ${TEXT[text]}`;
            const items = levelHud(level);
            // Endless's Finish is in the HUD, last, a full touch target at the HUD's cap.
            expect(items.at(-1) === finishItem).toBe(level === 'endless');
            const { fit, box } = fittedBox(items, scr);
            if (level === 'endless') expect(finishItem(fit.cap, fit.bare, scr.fontScale!).h).toBeGreaterThanOrEqual(44);
            caps[`${label} ${level === 'endless' ? 'endless' : level.id}${reduced ? ' RM' : ''}`] = `${fit.cap.toFixed(2)}${fit.bare ? ' bare' : ''}`;
            if (wide) {
              if (box.x1 + KEEP > riderBackX(scr)) fails.push(`${label}: the HUD column reaches the Islander (${box.x1.toFixed(0)} > ${riderBackX(scr).toFixed(0)})`);
              if (box.y1 > s.height - s.insets.bottom) fails.push(`${label}: the HUD column runs off the bottom`);
            } else if (label === HEADER_PAST_CLAMP) {
              // The header alone already ends past the highest the playfield can start: the HUD keeps text size 1.
              expect(s.header[text] + 6, `${label}: the header now ends above the clamp: tighten this test`).toBeGreaterThan(playfieldTopLimit(scr));
              expect(fit).toEqual({ cap: 1, bare: true, fits: false });
            } else if (box.y1 > playfieldTopLimit(scr) + 1e-9) fails.push(`${label}: the HUD ends at ${box.y1.toFixed(0)}, past the playfield's top at ${playfieldTopLimit(scr).toFixed(0)}`);
            if (box.x0 < s.insets.left || (!wide && box.x1 > s.width - s.insets.right)) fails.push(`${label}: outside the side insets`);
          }
    console.log('HUD text caps:', caps);
    expect(fails).toEqual([]);
  });

  it("measures text no narrower than #381's measurements of the real HUD in a browser", () => {
    for (const s of SCREENS.filter((x) => x.hudBottom))
      for (const text of [0, 1] as const) {
        const scr = screenOf(s, text, true);
        // #381 measured a level with Reduce Motion and Helper's five hearts, its pills at 1 and at their 1.3 cap.
        const box = hudBox(levelHud(flightLevel('w4-8')!), scr, text ? HUD_TEXT_MAX : 1);
        expect(box.y1, `${s.width}x${s.height} ${TEXT[text]}`).toBeGreaterThanOrEqual(s.hudBottom![text] - 0.5);
      }
  });

  it("goes red when the HUD keeps today's 1.3 at the largest text on a phone held upright", () => {
    const s = SCREENS[0], scr = screenOf(s, 1, true);
    const items = levelHud(flightLevel('w1-1')!);
    expect(hudBox(items, scr, HUD_TEXT_MAX).y1).toBeGreaterThan(playfieldTopLimit(scr));
    expect(hudFit(items, scr).cap).toBeLessThan(HUD_TEXT_MAX);
  });
});

type Seen = { stills: number; counts: number; finishes: number; frames: number; smaller: Set<string>; overHud: number };
/** Frames each "Tap to fly" stays before the tap. */
const STILL_FRAMES = 4;

/**
 * Flies `level` through the board's frame on screen `s` at text size `text`, pausing every few seconds of flight
 * (as turning the device or Pause does) and tapping through the 3, 2, 1 count, and checks every frame.
 */
function flyAndCheck(level: FlightLevel | 'endless', s: (typeof SCREENS)[number], text: 0 | 1, fails: string[], seen: Seen) {
  const label = `${level === 'endless' ? 'endless' : level.id} ${s.width}x${s.height} ${TEXT[text]}`;
  const fail = (what: string) => { if (fails.length < 16) fails.push(`${label}: ${what}`); };
  const wide = s.width > s.height, scr = screenOf(s, text, true);
  const hud = fittedBox(levelHud(level), scr).box;
  const finish = level === "endless" ? finishSpot(hud, finishItem(hudFit(levelHud(level), scr).cap, hudFit(levelHud(level), scr).bare, scr.fontScale!), wide) : null;
  const run = new FlightRun(level, 0, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  const stage = new FlightStage({ world: level === 'endless' ? 'w1' : level.world, look: defaultLook });
  // As the board sets it: below the measured HUD row in portrait, below the header on its side.
  stage.setClearTop(wide ? (s.header[text] + 4) / s.height : (hud.y1 + 4) / s.height);
  const steps = level === 'endless' ? [] : decodeSteps(proofs.levels[level.id][level.seeds[0]].clear.off);
  const bounds: Box = { x0: s.insets.left, y0: s.header[text], x1: s.width - s.insets.right, y1: s.height - s.insets.bottom };
  let k = 0, sincePause = 0, pauses = 0;
  const checkStill = () => {
    const h = run.currentHud;
    const v = run.view(), sv = stage.world.currentView;
    const openings = v.trees.filter((t) => t === v.next || Math.abs(t.x - v.x) <= t.width / 2 + 0.15);
    const keep = flightKeepBoxes(sv, { x: v.x, y: v.y, openings }, s.width, s.height);
    const spots = stillSpots({ width: s.width, height: s.height, insets: s.insets, overlayTop: s.header[text], hud, keep, buttons: finish ? [finish] : [] });
    const shown: [string, Box | null][] = h.count !== null ? [['the count', spots.count]] : [['"Tap to fly"', spots.callout]];
    for (const [what, b] of shown) {
      if (!b) { fail(`no clear spot for ${what} at ${v.x.toFixed(2)}`); continue; }
      if (!inside(b, bounds)) fail(`${what} ${fmt(b)} leaves the screen`);
      if (meets(b, hud)) {
        // Only where the header takes a third of the screen may "Tap to fly", at text size 1, lie over the (still) HUD.
        if (what === '"Tap to fly"' && `${s.width}x${s.height} ${TEXT[text]}` === HEADER_PAST_CLAMP && spots.calloutCap === 1) seen.overHud++;
        else fail(`${what} ${fmt(b)} covers the HUD ${fmt(hud)}`);
      }
      keep.forEach((kb, i) => { if (meets(b, kb)) fail(`${what} ${fmt(b)} covers ${i === 0 ? 'the Islander' : 'an opening'} ${fmt(kb)}`); });
    }
    // Nothing ever covers Finish, even where "Tap to fly" lies over the HUD's pills.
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
    } else {
      while (k < steps.length && steps[k].time <= st.time) {
        run.tap();
        k++;
      }
      if (st.phase === 'ready') run.tap();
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
    } else if (`${s.width}x${s.height} ${TEXT[text]}` !== HEADER_PAST_CLAMP && hud.y1 > sv.playfieldTopScreenY * s.height + 1e-6) {
      fail(`the HUD ends at ${hud.y1.toFixed(0)}, under the playfield's top ${(sv.playfieldTopScreenY * s.height).toFixed(0)}`);
    }
    // Finish never covers the Islander or the next opening, upright too, even where the header itself reaches the playfield.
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
    const seen: Seen = { stills: 0, counts: 0, finishes: 0, frames: 0, smaller: new Set(), overHud: 0 };
    for (const text of [0, 1] as const)
      for (const level of [flightLevel('w1-1')!, flightLevel('w4-8')!, 'endless' as const]) flyAndCheck(level, s, text, fails, seen);
    console.log(`${s.width}x${s.height}:`, seen);
    // "Tap to fly" gives up size only on the smallest phone at the largest text, where the header takes a third of the screen.
    for (const x of seen.smaller) expect(x).toContain(HEADER_PAST_CLAMP);
    expect(fails).toEqual([]);
    expect(seen.stills).toBeGreaterThan(100);
    expect(seen.counts).toBeGreaterThan(100);
    // Finish was there through Endless's flights in motion, not only while still.
    expect(seen.finishes).toBeGreaterThan(100);
  });

  it('goes red for a label in the middle of the screen, as today: "Tap to fly" there covers the Islander', () => {
    // Today's place: the middle of the board, at its largest. The flight waits at its start, the Islander at half height.
    const s = SCREENS[0], scr = screenOf(s, 0);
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
          const scr = screenOf(s, text), wide = s.width > s.height;
          const label = `${level.id} ${s.width}x${s.height} ${TEXT[text]}`;
          const widestSum = canopyQuestions(level.index, 7, level.target).map(equation).reduce((a, b) => (textWidth(b, 1) > textWidth(a, 1) ? b : a), '');
          const fit = canopyHudFit({ target: level.target, widestSum }, scr);
          const hud = hudBox(canopyHudItems({ target: level.target, widestSum, sumSize: fit.sumSize }), scr, fit.cap, fit.bare);
          sizes[label] = `${fit.cap}${fit.bare ? ' bare' : ''} sum ${fit.sumSize}`;
          if (label.endsWith(HEADER_PAST_CLAMP)) continue;
          const view = flightView(s.width, s.height, undefined, wide ? (s.header[text] + 4) / s.height : (hud.y1 + 4) / s.height);
          // CanopyBoard.tsx's buttons: at least 48 across, centred on each ring, with the Islander hovering in front of them.
          const across = Math.max(48, Math.round(2 * RING_RADIUS * view.playfieldFillY * s.height * 1.15));
          const buttons = RING_Y.map((y) => {
            projectFlightPoint(view, 0, 0.32, y, pt);
            const x = pt.screenX * s.width, yy = pt.screenY * s.height;
            return { x0: x - across / 2, x1: x + across / 2, y0: yy - across / 2, y1: yy + across / 2 };
          });
          buttons.forEach((b, i) => {
            if (meets(b, hud)) fails.push(`${label}: the HUD ${fmt(hud)} covers ring ${i} ${fmt(b)}`);
            if (!inside(b, { x0: s.insets.left, x1: s.width - s.insets.right, y0: s.header[text], y1: s.height - s.insets.bottom })) fails.push(`${label}: ring ${i} ${fmt(b)} leaves the screen`);
            buttons.forEach((o, j) => { if (j > i && meets(b, o)) fails.push(`${label}: ring ${i} covers ring ${j}`); });
          });
          if (wide && hud.x1 + KEEP > riderBackX(scr)) fails.push(`${label}: the HUD column reaches the Islander`);
        }
    console.log("Number Canopy's HUD:", sizes);
    expect(fails).toEqual([]);
  });
});
