/**
 * p2.11 (issue #195): Tavi never covers a ring in Number Canopy, on any screen size, and stays wholly on
 * the screen, under the header and above the playfield's bottom while he does. Every Number Canopy level is
 * played through the board's own stage (as CanopyBoard.tsx feeds it) at the eight screens #381 measured, at
 * text size 1 and at the largest text, by a child who answers at once and by one who thinks for two seconds,
 * with a wrong ring now and then. Carries over #354's two nits: the two-frame graze of the header while
 * climbing to the top ring, and Tavi partly past the left edge while the Islander flies through the ring wall.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Vector3 } from 'three';
import { defaultLook } from '../src/islander/look';
import { canopyLevels, RINGS, type CanopyLevel, type RingIndex } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { equation } from '../src/arcade/games/scrolling/content';
import { canopyHudFit, canopyHudItems, HUD_STYLE, hudBox, textWidth } from '../src/arcade/games/fruit-bat-flight/play/layout';
import { CanopyRun } from '../src/arcade/games/fruit-bat-flight/play/canopyRun';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { createRingsSlot, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { GLIDER_LENGTH } from '../src/arcade/games/fruit-bat-flight/three/tavi';
import { flightView, ISLANDER_OVAL_W, WORLD_H } from '../src/arcade/games/fruit-bat-flight/three/view';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
/** #381's eight screens (tests/flight-worlds-play.test.ts): the shared header's height at text size 1 and at the largest text. */
const SCREENS = [
  { width: 390, height: 844, header: [119, 154] },
  { width: 320, height: 568, header: [80, 193] },
  { width: 844, height: 390, header: [48, 48] },
  { width: 568, height: 320, header: [48, 48] },
  { width: 820, height: 1180, header: [84, 119] },
  { width: 1180, height: 820, header: [72, 72] },
  { width: 1024, height: 1366, header: [84, 119] },
  { width: 1366, height: 1024, header: [72, 72] },
] as const;
type Rect = { x0: number; x1: number; y0: number; y1: number };
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const p = new Vector3();
function screenRect(box: Box3, camera: FlightStage['world']['camera']): Rect {
  const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    p.set(x, y, z).project(camera);
    out.x0 = Math.min(out.x0, p.x);
    out.x1 = Math.max(out.x1, p.x);
    out.y0 = Math.min(out.y0, p.y);
    out.y1 = Math.max(out.y1, p.y);
  }
  return out;
}

type Tally = { frames: number; ahead: number; nearest: number; wallAt: number };

/** One whole level through its own stage, as the board keys one stage to each round: CanopyBoard.tsx's own order (rules, rings, stage). */
/**
 * As CanopyBoard.tsx sets it before the HUD row is measured: below the row as the rules lay it out for this round's
 * widest sum at this text size (play/layout.ts), below the header alone in landscape.
 */
function clearFor(size: (typeof SCREENS)[number], header: number, text: 0 | 1, level: CanopyLevel, questions: readonly Parameters<typeof equation>[0][]) {
  const wide = size.width > size.height;
  if (wide) return (header + 4) / size.height;
  const widestSum = questions.map(equation).reduce((a, b) => (textWidth(b, 1) > textWidth(a, 1) ? b : a), '');
  const scr = { width: size.width, height: size.height, overlayTop: header, fontScale: text ? Infinity : 1, insets: { top: 0, bottom: 0, left: 0, right: 0 }, view: flightView(size.width, size.height) };
  const fit = canopyHudFit({ target: level.target, widestSum }, scr);
  return (hudBox(canopyHudItems({ target: level.target, widestSum, sumSize: fit.sumSize }), scr, fit.cap, fit.bare).y1 + HUD_STYLE.below) / size.height;
}

function playLevel(header: number, text: 0 | 1, levelIndex: number, size: (typeof SCREENS)[number], think: number, helper: boolean, tally: Tally, fails: string[]) {
  const level = canopyLevels[levelIndex];
  const run = new CanopyRun(level, 7 + levelIndex, helper);
  const clear = clearFor(size, header, text, level, run.questions);
  const stage = new FlightStage({ world: 'w1', look: defaultLook, rings: createRingsSlot });
  stage.setClearTop(clear);
  run.configure({ active: true, helper, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
  const record = { x: 0, numbers: [0, 0, 0] as [number, number, number], heights: [0, 0, 0] as [number, number, number], chosen: null as FlightRingsExtra['chosen'], result: null as FlightRingsExtra['result'] };
  const tb = new Box3(), rb = new Box3(), kb = new Box3();
  let waited = 0, asked = 0;
  tally.wallAt = -1e9;
  for (let i = 0; i < 60 * 240 && run.view().phase !== 'cleared'; i++) {
    const now = run.view();
    if (now.chosen === null && (now.phase === 'hover' || now.phase === 'drift')) {
      waited += FRAME;
      if (waited >= think) {
        const right = RINGS.find(k => now.question.choices[k] === now.question.answer)!;
        // Every third question starts with a wrong ring, climbing to the top one when it can: the climb #354 saw graze the header.
        const wrong = (asked % 3 === 1 ? (right === 0 ? 2 : 0) : null) as RingIndex | null;
        run.ring(wrong ?? right);
        asked++;
        waited = 0;
      }
    }
    run.tick(FRAME);
    const v = run.view();
    Object.assign(record, { x: v.rings.x, numbers: v.rings.numbers, heights: v.rings.heights, chosen: v.chosen, result: v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null });
    stage.setRings(record);
    stage.update(run.stage(v), FRAME, size.width, size.height, false, undefined, []);
    const world = stage.world, tavi = world.companion.root, rider = world.riderPlacementNow, camera = world.camera;
    world.scene.updateMatrixWorld(true);
    tb.setFromObject(tavi);
    rb.setFromObject(world.rider.root);
    const tr = screenRect(tb, camera);
    const where = `${size.width}x${size.height} ${level.id}${helper ? ' Helper' : ''} think ${think}s frame ${i} (${v.phase})`;
    const view = world.currentView;
    tally.frames++;
    const fail = (what: string) => { if (fails.length < 12) fails.push(`${where}: ${what}`); };
    // Wholly on the screen, under the header and HUD, above the playfield's bottom.
    if (tr.x0 < -1 - 1e-9) fail(`past the left edge (${tr.x0.toFixed(3)})`);
    if (tr.x1 > 1 + 1e-9) fail(`past the right edge (${tr.x1.toFixed(3)})`);
    if (tr.y1 > 1 - 2 * view.playfieldTopScreenY + 1e-9) fail(`into the header (${tr.y1.toFixed(4)})`);
    if (tr.y0 < 1 - 2 * view.playfieldBottomScreenY - 1e-9) fail('below the playfield');
    // Never over a ring still to fly through. A ring the Islander has flown past is done with: its glow fades behind them (as fruit is).
    for (const ring of world.rings.root.children) {
      if (!ring.visible) continue;
      kb.setFromObject(ring);
      if (kb.isEmpty() || kb.max.x < rider.worldX - (ISLANDER_OVAL_W / 2) * WORLD_H) continue;
      if (overlaps(tr, screenRect(kb, camera))) fail('covers a ring');
    }
    // Never touching the Islander, and a glider length away.
    if (tb.min.x < rb.max.x && tb.max.x > rb.min.x && tb.min.y < rb.max.y && tb.max.y > rb.min.y) fail('touches the Islander');
    const apart = Math.hypot(tavi.position.x - rider.worldX, tavi.position.y - rider.worldY);
    tally.nearest = Math.min(tally.nearest, apart);
    if (apart < GLIDER_LENGTH) fail(`only ${apart.toFixed(2)} from the Islander`);
    // Ahead only while the ring wall goes past an Islander with too little screen behind them, and for the moment it takes to come
    // back round over their head (half a second at most).
    const wall = record.x * WORLD_H - rider.worldX;
    if (wall < 2.5 && wall > -3.5) tally.wallAt = i;
    if (tavi.position.x > rider.worldX) {
      tally.ahead++;
      if (i - tally.wallAt > 30) fail(`ahead with the ring wall ${wall.toFixed(2)} away`);
    }
  }
  stage.dispose();
  if (run.view().phase !== 'cleared') fails.push(`${size.width}x${size.height} ${level.id}: not finished`);
}

describe('Tavi in Number Canopy, on every screen, at every text size', () => {
  it.each(SCREENS.map((s) => [`${s.width}x${s.height}`, s] as const))('stays wholly on the screen and clear of the header, every ring and the Islander: %s', (_, size) => {
    const report: Record<string, string> = {};
    const fails: string[] = [];
    for (const text of [0, 1] as const) {
      const header = size.header[text];
      const tally: Tally = { frames: 0, ahead: 0, nearest: Infinity, wallAt: -1e9 };
      for (let l = 0; l < canopyLevels.length; l++) {
        // Answering at once and after two seconds' thought (fewer levels for the slower child: the same moments, longer).
        playLevel(header, text, l, size, 0, l % 2 === 1, tally, fails);
        if (l % 4 === 0) playLevel(header, text, l, size, 2, false, tally, fails);
      }
      report[text ? 'largest' : 'default'] = `${tally.frames} frames, ahead of the Islander ${((100 * tally.ahead) / tally.frames).toFixed(1)}%, nearest ${tally.nearest.toFixed(2)}`;
    }
    console.log(`Tavi in Number Canopy at ${size.width}x${size.height}:`, report);
    expect(fails).toEqual([]);
  });
});
