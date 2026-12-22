/**
 * CC1.20 (#432): the fixes from the first run of every Canoe Cargo world on a real screen. Each world's own pieces are
 * drawn whole or not at all, clear of everything the board draws, and something of the world's shows wherever there is
 * room; the outrigger canoes and latte stones keep their shapes; a sailing canoe is in full view under an upright hold;
 * Number Voyage's "Show me" makes the level's own sum; the sum line says spaces, and says when a row is past its sum;
 * the slim bar keeps the score on one line at 390 points; and the gold flash covers every cargo detail. The board's own
 * side of this is in tests/cargo-voyage-board.test.tsx and the lesson's in tests/cargo-lesson-view.test.tsx.
 */
import { describe, expect, it, vi } from 'vitest';
import type { BufferGeometry, InstancedMesh, Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { cargoLevel } from '../src/arcade/games/canoe-cargo/play/choose';
import { bundles, createCargo3D } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { VOYAGE_SUMS, voyageSum } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { buttonRects } from '../src/arcade/games/canoe-cargo/play/buttonLayout';
import { barRects, boardCovers } from '../src/arcade/games/canoe-cargo/play/covers';
import { CargoEffects, CONVOY_GAP, PAIR_SECONDS, SAIL_SECONDS } from '../src/arcade/games/canoe-cargo/play/effects';
import { finishPlace, hintRect, hintUsualRect, HUD, HUD_SNUG, hudFit, hudPillWidth, hudRoom, hudRows, hudSize, type HudPill } from '../src/arcade/games/canoe-cargo/play/layout';
import { CargoLessonRound, VOYAGE_LESSONS, voyageLesson } from '../src/arcade/games/canoe-cargo/play/lesson';
import { cargoRowPreview } from '../src/arcade/games/canoe-cargo/cargo/voyage';
import { rowPast, rowsLabel, rowWords, rowWordsShort } from '../src/arcade/games/canoe-cargo/play/words';
import { canoeLane, dockPosts, HarborWorld, HOLD_KEEP_OUT, horizonOf, worldPieceKinds, type HarborWorldId } from '../src/arcade/games/canoe-cargo/three';
import { FLASH_Z } from '../src/arcade/games/canoe-cargo/three/HarborWorld';
import { HEADLAND_TOP, HOLD_FRONT_Z } from '../src/arcade/games/canoe-cargo/three/pieces';
import { harborFraming, type HarborFraming, type HarborMode, type Rect } from '../src/arcade/games/canoe-cargo/three/view';
import { headlandRise, LATTE, latteGeometry, OUTRIGGER, OUTRIGGER_LEAN, LATTE_LEAN, outriggerGeometry, pieceBox, worldSpots } from '../src/arcade/games/canoe-cargo/three/worldPieces';
import { drawnBox } from './helpers/cargo-harbor';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));

const LATER = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
/** The six sizes of the issue. */
const SIX = [[375, 667], [390, 844], [844, 390], [744, 1133], [820, 1180], [1133, 744]] as const;
/** Other phones and iPads, and the same phones inside their safe areas, both ways up. */
const UPRIGHT = [[320, 568], [360, 740], [375, 647], [375, 734], [390, 763], [393, 759], [402, 778], [412, 915], [430, 839], [430, 932], [440, 956], [768, 1024], [834, 1194], [1024, 1366]] as const;
const SWEEP = [...SIX, ...UPRIGHT, ...UPRIGHT.map(([w, h]) => [h, w] as const)];
const MODES: HarborMode[] = ['normal', 'endless', 'number-voyage'];
const framing = (w: number, h: number, buttons = false, mode: HarborMode = 'normal') => harborFraming(w, h, undefined, 48, buttons, mode);
type Box = { x0: number; x1: number; y0: number; y1: number };
const boxOf = (r: Rect): Box => ({ x0: r.x, x1: r.x + r.width, y0: r.y, y1: r.y + r.height });
const meet = (a: Box, b: Box) => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6;

/** Finish with its text at 1.4 times its size: 21 points on a line, inside the button's padding and border. */
const largestFinish = (r: Rect): Rect => ({ ...r, height: r.height + 6 });

/** What no piece may touch, named: the board's own drawing, the hold with its hull, the characters and the canoes' lane. */
function taken(f: HarborFraming, usualText: boolean): [string, Box][] {
  const c = f.cell, h = f.hold, k = HOLD_KEEP_OUT, keel = h.y + h.height;
  const out: [string, Box][] = [
    ...barRects(f).map((r): [string, Box] => ['the slim bar', boxOf(r)]),
    ['Back', { x0: 0, x1: HUD.side, y0: 0, y1: f.overlayTop }], ['Pause', { x0: f.width - HUD.side, x1: f.width, y0: 0, y1: f.overlayTop }],
    ['the hint', boxOf(usualText ? hintUsualRect(f) : hintRect(f))],
    ['the hold', { x0: h.x - k.side * c, x1: h.x + h.width + k.side * c, y0: h.y - k.top * c, y1: keel }],
    ['the hull', { x0: h.x - k.bow * c, x1: h.x + h.width + k.bow * c, y0: keel - k.bowTop * c, y1: keel + k.bottom * c }],
    ['the Islander', { x0: f.islander.x - f.islander.height * 0.5, x1: f.islander.x + f.islander.height * 0.5, y0: f.islander.footY - f.islander.height, y1: f.islander.footY }],
    ['Poko', { x0: f.poko.x - f.poko.height * 0.5, x1: f.poko.x + f.poko.height * 0.5, y0: f.poko.footY - f.poko.height, y1: f.poko.footY }],
  ];
  for (const item of f.items) if (item.id !== 'pier' && item.id !== 'stats') out.push([item.id, boxOf(item.rect)]);
  if (f.sumBand) out.push(['the sum band', boxOf(f.sumBand)]);
  for (const r of buttonRects(f) ?? []) out.push(['a button', boxOf(r)]);
  const finish = finishPlace(f);
  if (finish) out.push(['Finish', boxOf(largestFinish(finish))]);
  const lane = canoeLane(f, boardCovers(f));
  if (lane) out.push(['the canoes\' lane', { x0: 0, x1: f.width, y0: lane.top, y1: lane.bottom }]);
  return out;
}

describe('each world\'s own pieces: whole or absent', () => {
  it('keeps every piece whole and clear of the board, the hold, the characters, the canoes\' lane and each other, on every phone and iPad both ways up', () => {
    const wrong: string[] = [];
    for (const [w, h] of SWEEP) for (const buttons of [false, true]) for (const mode of MODES) {
      const f = framing(w, h, buttons, mode), covers = boardCovers(f), horizon = horizonOf(f);
      for (const world of LATER) {
        const kinds = worldPieceKinds(world), at = `${world} ${w}x${h} ${mode}${buttons ? ' buttons' : ''}`;
        const boxes = worldSpots(f, world, covers).flatMap((spots, i) => spots.map(s => ({ name: kinds[i].name, zone: kinds[i].zone, box: pieceBox(f, kinds[i], s) })));
        // Only a screen where no piece at all fits clear of the hint and the bar at their largest text uses the room beside their usual size.
        const strict = worldSpots(f, world, covers.map(r => (r.brief ? { ...r, brief: { x: r.x, y: r.y, width: r.width, height: r.height } } : r)));
        const blocked = taken(f, strict.every(s => s.length === 0));
        boxes.forEach((p, i) => {
          if (p.box.x0 < 0 || p.box.x1 > w || p.box.y0 < 0 || p.box.y1 > h) wrong.push(`${at}: ${p.name} is cut by the screen's edge`);
          if (p.zone === 'sky' ? p.box.y1 > horizon : p.box.y0 < horizon) wrong.push(`${at}: ${p.name} crosses the horizon`);
          for (const [name, b] of blocked) if (!(p.zone === 'sky' && name === 'the canoes\' lane') && meet(p.box, b)) wrong.push(`${at}: ${p.name} is behind ${name}`);
          for (const q of boxes.slice(i + 1)) if (meet(p.box, q.box)) wrong.push(`${at}: ${p.name} crosses ${q.name}`);
        });
        if (f.orientation === 'portrait') for (const x of dockPosts(f)) for (const p of boxes) if (p.zone === 'water' && p.box.y0 < f.hold.y + f.hold.height && p.box.x0 < x && p.box.x1 > x) wrong.push(`${at}: ${p.name} crosses a dock post`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('draws each piece inside the box it was placed by, through the real camera, at rest and while it moves', () => {
    for (const world of LATER) {
      const harbor = new HarborWorld(defaultLook, { world, covers: boardCovers });
      const pieces = (harbor as unknown as { pieces: { batches(): { mesh: InstancedMesh }[] } }).pieces;
      for (const [w, h] of SIX) for (const buttons of [false, true]) for (const clock of [0, 1.3, 2.9, 5.1]) {
        harbor.update({ width: w, height: h, overlayTop: 48, showButtons: buttons, mode: 'normal', board: [], clock, reducedMotion: clock === 0, scenery: { from: world, to: world, t: 0 } });
        const f = harbor.framing, kinds = worldPieceKinds(world), spots = worldSpots(f, world, boardCovers(f));
        kinds.forEach((kind, k) => {
          const { mesh } = pieces.batches()[k];
          expect(mesh.count, `${world} ${kind.name} ${w}x${h}`).toBe(spots[k].length);
          spots[k].forEach((s, i) => {
            const drawn = drawnBox(harbor, mesh, i), box = pieceBox(f, kind, s), at = `${world} ${kind.name} ${w}x${h} at ${clock}s`;
            expect(drawn.minX, at).toBeGreaterThanOrEqual(box.x0 - 0.2);
            expect(drawn.maxX, at).toBeLessThanOrEqual(box.x1 + 0.2);
            expect(drawn.minY, at).toBeGreaterThanOrEqual(box.y0 - 0.2);
            expect(drawn.maxY, at).toBeLessThanOrEqual(box.y1 + 0.2);
          });
        });
      }
      harbor.dispose();
    }
  }, 120000);

  it('knows how far the hold, its poles, hull and bows reach, from the hold the harbor draws', () => {
    const harbor = new HarborWorld(defaultLook, { world: 'w4' });
    const w = harbor as unknown as { holdFrame: Mesh; holdInk: Mesh };
    for (const [width, height] of SIX) {
      harbor.update({ width, height, overlayTop: 48, board: [], clock: 0, reducedMotion: true });
      const f = harbor.framing, c = f.cell, keel = f.hold.y + f.hold.height, k = HOLD_KEEP_OUT;
      for (const mesh of [w.holdFrame, w.holdInk]) {
        const b = drawnBox(harbor, mesh);
        expect(b.minX).toBeGreaterThanOrEqual(f.hold.x - k.bow * c);
        expect(b.maxX).toBeLessThanOrEqual(f.hold.x + f.hold.width + k.bow * c);
        expect(b.minY).toBeGreaterThanOrEqual(f.hold.y - k.top * c);
        expect(b.maxY).toBeLessThanOrEqual(keel + k.bottom * c);
        // Above the bows only the walls and their poles are left, and they reach out much less.
        const upper = drawnBox(harbor, mesh, -1, y => y < keel - k.bowTop * c);
        expect(upper.maxY).toBeGreaterThan(f.hold.y + f.hold.height / 2);
        expect(upper.minX).toBeGreaterThanOrEqual(f.hold.x - k.side * c);
        expect(upper.maxX).toBeLessThanOrEqual(f.hold.x + f.hold.width + k.side * c);
      }
    }
    harbor.dispose();
  });

  it('keeps the slim bar\'s room clear in every round: any target, hearts, score and text size', () => {
    const over: string[] = [];
    for (const [w, h] of SWEEP) for (const mode of MODES) {
      const f = framing(w, h, false, mode), room = hudRoom(f), covers = barRects(f).map(boxOf);
      for (const target of mode === 'endless' ? [0] : [4, 9, 13, 17]) for (const hearts of mode === 'number-voyage' ? [0] : [3, 5]) for (const sent of target ? [0, target] : [0]) for (const score of mode === 'endless' ? [0, 999, 9999, 99999] : [0, 999, 4250, 9999]) {
        // As the board builds its bar: one size for the round's widest pills, and the largest text its pills now have room for.
        const pills = (big: number, done: number): HudPill[] => [
          ...(target ? [{ big: `${done}/${target}`, small: 'CANOES' }] : []),
          ...(hearts ? [{ hearts }] : f.orientation === 'portrait' ? [{ small: 'MAKE', big: '21' }] : []), { big: `★ ${big}` }];
        const now = pills(score, sent), size = hudSize(f, pills(Math.max(9999, score), target)), fit = hudFit(f, now, size);
        // The pills wrap as the board's row does, and the bar is as wide as its widest line.
        const lines: number[] = [];
        for (const p of now) {
          const pill = hudPillWidth(p, fit.scale, size), last = lines.length - 1, joined = (lines[last] ?? Infinity) + size.columnGap + pill;
          if (joined <= room.width) lines[last] = joined; else lines.push(pill);
        }
        expect(lines).toHaveLength(fit.rows);
        const width = Math.max(...lines);
        const bar = { x0: room.x + (room.width - width) / 2 + 0.01, x1: room.x + (room.width + width) / 2 - 0.01, y0: room.y + (room.height - fit.height) / 2 + 0.01, y1: room.y + (room.height + fit.height) / 2 - 0.01 };
        if (!covers.some(c => bar.x0 >= c.x0 && bar.x1 <= c.x1 && bar.y0 >= c.y0 && bar.y1 <= c.y1)) over.push(`${w}x${h} ${mode} ${sent}/${target} ${hearts} hearts ${score}`);
      }
    }
    expect(over).toEqual([]);
  });

  it('covers everything the board draws over the harbor', () => {
    for (const [w, h] of SWEEP) for (const buttons of [false, true]) for (const mode of MODES) {
      const f = framing(w, h, buttons, mode), covers = boardCovers(f).map(boxOf), at = `${w}x${h} ${mode}${buttons ? ' buttons' : ''}`;
      const within = (r: Rect, name: string) => expect(covers.some(c => r.x >= c.x0 - 0.01 && r.x + r.width <= c.x1 + 0.01 && r.y >= c.y0 - 0.01 && r.y + r.height <= c.y1 + 0.01), `${at} ${name}`).toBe(true);
      for (const item of f.items) if (item.id !== 'pier' && item.id !== 'stats') within(item.rect, item.id);
      for (const r of buttonRects(f) ?? []) within(r, 'a button');
      if (f.sumBand) within(f.sumBand, 'the sum band');
      const finish = finishPlace(f);
      if (finish) within(largestFinish(finish), 'Finish');
      // The lane leaves out the covers with a `brief` size, so under the hold that may only ever be the hint.
      expect(boardCovers(f).filter(c => c.brief && c.y + c.height > f.hold.y + f.hold.height).length, at).toBeLessThanOrEqual(1);
      within(hintRect(f), 'the hint');
    }
  });
});

describe('each world looks like its own place', () => {
  const shown = (world: HarborWorldId, w: number, h: number, buttons: boolean, mode: HarborMode = 'normal') => {
    const f = framing(w, h, buttons, mode), spots = worldSpots(f, world, boardCovers(f));
    return Object.fromEntries(worldPieceKinds(world).map((k, i) => [k.name, spots[i].length]));
  };

  it('shows at least one piece of every world at the six sizes, except where the smallest phone has no open room', () => {
    const empty: string[] = [];
    for (const [w, h] of SIX) for (const buttons of [false, true]) for (const mode of ['normal', 'endless'] as const) for (const world of LATER) {
      if (Object.values(shown(world, w, h, buttons, mode)).every(n => n === 0)) empty.push(`${world} ${w}x${h} ${mode}${buttons ? ' buttons' : ''}`);
    }
    // At 375x667 the hold, the hint and Finish take the water in Free Play, and there is no strip of sky for a cloud or the moon.
    expect(empty).toEqual([
      'w2 375x667 endless', 'w3 375x667 endless', 'w4 375x667 endless', 'w5 375x667 endless',
    ]);
  });

  it('shows the moon, the stars and the clouds over a low shore wherever the strip of sky has room', () => {
    for (const [w, h] of [[844, 390], [744, 1133], [820, 1180], [1133, 744]] as const) for (const buttons of [false, true]) {
      const at = `${w}x${h}${buttons ? ' buttons' : ''}`;
      expect(shown('w3', w, h, buttons).moon, at).toBe(1);
      expect(shown('w6', w, h, buttons).stars, at).toBeGreaterThanOrEqual(4);
      expect(shown('w2', w, h, buttons).clouds, at).toBeGreaterThanOrEqual(2);
      expect(shown('w5', w, h, buttons).stormClouds, at).toBeGreaterThanOrEqual(2);
    }
    // The later worlds' shore leaves the sky over it open, and Picnic Harbor's hills stand as they always have.
    for (const [w, h] of SIX) {
      const f = framing(w, h);
      expect(headlandRise(f, 'w1')).toBe(1);
      for (const world of LATER) expect(headlandRise(f, world) * HEADLAND_TOP * f.cell, `${world} ${w}x${h}`).toBeLessThanOrEqual(0.3 * horizonOf(f));
    }
  });

  it('keeps the same spots for the same screen, and every piece large enough to read', () => {
    for (const [w, h] of SIX) for (const world of LATER) {
      const f = framing(w, h), spots = worldSpots(f, world, boardCovers(f));
      expect(worldSpots(framing(w, h), world, boardCovers(f))).toEqual(spots);
      worldPieceKinds(world).forEach((k, i) => { for (const s of spots[i]) { const b = pieceBox(f, k, s); expect(b.x1 - b.x0, `${world} ${k.name} ${w}x${h}`).toBeGreaterThanOrEqual(k.least - 0.01); } });
    }
  });
});

/** A model's points as [x, y, z], without its lean toward the camera. */
function upright(g: BufferGeometry, lean: number): [number, number, number][] {
  const p = g.rotateX(-lean).getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
}

describe('the outrigger canoe and the latte stones keep their shapes', () => {
  it('draws the outrigger canoe with a long hull whose ends rise, a float set apart from it, and booms joining the two', () => {
    const pts = upright(outriggerGeometry(), OUTRIGGER_LEAN);
    // In the model the hull runs along z = 0 and the float along z = apart; the lean only moves them together.
    const zs = pts.map(p => p[2]), far = Math.max(...zs), hull = pts.filter(p => p[2] < far - 0.75), float = pts.filter(p => p[2] > far - 0.25);
    const half = Math.max(...hull.map(p => p[0]));
    expect(half * 2).toBeCloseTo(OUTRIGGER.length, 1);
    const rail = (from: number, to: number) => Math.max(...hull.filter(p => Math.abs(p[0]) >= from * half && Math.abs(p[0]) <= to * half).map(p => p[1]));
    const keel = (from: number, to: number) => Math.min(...hull.filter(p => Math.abs(p[0]) >= from * half && Math.abs(p[0]) <= to * half).map(p => p[1]));
    expect(rail(0.95, 1) - rail(0.5, 0.65)).toBeGreaterThan(0.2);
    expect(keel(0.95, 1) - keel(0, 0.2)).toBeGreaterThan(0.3);
    // The float is shorter than the hull, with open water between the two that only the booms cross.
    expect(Math.max(...float.map(p => p[0]))).toBeLessThan(half * 0.75);
    const between = pts.filter(p => p[2] > far - 0.6 && p[2] < far - 0.3);
    for (const [x] of between) expect(Math.abs(Math.abs(x) - 0.46)).toBeLessThan(0.12);
    // Seen by the harbor's camera the float is drawn clear below the hull.
    expect(OUTRIGGER.apart * Math.sin(OUTRIGGER_LEAN)).toBeGreaterThan(0.4);
  });

  it('draws each latte stone as a tapered pillar, wider at its foot, under a rounded capstone with its flat side up', () => {
    const pts = upright(latteGeometry(), LATTE_LEAN).filter(p => p[0] > 0 && Math.abs(p[0] - LATTE.apart) < LATTE.cap + 0.02);
    const top = Math.max(...pts.map(p => p[1])), width = (y: number, by = 0.03) => {
      const at = pts.filter(p => Math.abs(p[1] - y) < by).map(p => p[0]);
      return at.length ? Math.max(...at) - Math.min(...at) : 0;
    };
    const capFoot = top - LATTE.capDeep - 0.04, foot = capFoot - LATTE.pillar;
    expect(LATTE.foot).toBeGreaterThan(LATTE.neck * 1.4);
    expect(width(foot, 0.05)).toBeGreaterThan(width(capFoot, 0.05) * 1.2);
    // The capstone is widest at its flat top, which is level, and round below.
    expect(width(top)).toBeCloseTo(LATTE.cap * 2, 1);
    expect(width(top)).toBeGreaterThan(width(capFoot + LATTE.capDeep * 0.3, 0.06) * 1.2);
    expect(pts.filter(p => Math.abs(p[1] - top) < 1e-3).length).toBeGreaterThan(10);
  });

  it('keeps every latte stone at least 8 points from the screen\'s edges', () => {
    let seen = 0;
    for (const [w, h] of SWEEP) for (const buttons of [false, true]) for (const mode of MODES) {
      const f = framing(w, h, buttons, mode), latte = worldPieceKinds('w6')[1];
      for (const s of worldSpots(f, 'w6', boardCovers(f))[1]) {
        const b = pieceBox(f, latte, s);
        seen++;
        expect(Math.min(b.x0, w - b.x1, h - b.y1), `${w}x${h}`).toBeGreaterThanOrEqual(8 - 1e-6);
      }
    }
    expect(seen).toBeGreaterThan(60);
  });
});

describe('a full row\'s sailing canoe is in full view', () => {
  it('crosses open water under an upright hold, in front of nothing but the hull and the hint, on every phone and iPad', () => {
    const without: string[] = [];
    for (const [w, h] of SWEEP.filter(([a, b]) => b > a)) for (const buttons of [false, true]) for (const mode of MODES) {
      const f = framing(w, h, buttons, mode), lane = canoeLane(f, boardCovers(f)), at = `${w}x${h} ${mode}${buttons ? ' buttons' : ''}`;
      if (!lane) { without.push(at); continue; }
      expect(lane.top, at).toBeGreaterThanOrEqual(f.hold.y + f.hold.height);
      expect(lane.bottom, at).toBeLessThanOrEqual(h);
      expect(lane.scale, at).toBeGreaterThanOrEqual(0.5);
      const b = { x0: 0, x1: w, y0: lane.top, y1: lane.bottom };
      for (const r of [f.sumBand, ...(buttonRects(f) ?? [])]) if (r) expect(meet(b, boxOf(r)), at).toBe(false);
      // Where Finish stands in the lane there is no other open water, and the canoe shows on its way past it.
      const finish = finishPlace(f);
      if (finish && meet(b, boxOf(finish))) expect(finish.width, at).toBeLessThan(w * 0.6);
    }
    expect(without).toEqual([]);
  });

  it('draws the canoe inside its lane, coming in from outside the picture and leaving it, and keeps the old path held sideways', () => {
    const harbor = new HarborWorld(defaultLook, { covers: boardCovers });
    const w = harbor as unknown as { canoeBodies: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } }; canoeSails: { mesh: InstancedMesh } };
    for (const [width, height] of SIX) for (const buttons of [false, true]) {
      const draw = (lane: number) => {
        harbor.update({ width, height, overlayTop: 48, showButtons: buttons, board: [], clock: 0, reducedMotion: false, canoes: [{ row: 13, col: lane, lane }] });
        return [w.canoeBodies.lit.mesh, w.canoeBodies.ink.mesh, w.canoeSails.mesh].map(m => drawnBox(harbor, m, 0));
      };
      const at = `${width}x${height}${buttons ? ' buttons' : ''}`, middle = draw(4), lane = harbor.canoeLane;
      if (width > height) { expect(lane, at).toBeNull(); continue; }
      for (const b of middle) {
        expect(b.minY, at).toBeGreaterThanOrEqual(lane!.top - 0.3);
        expect(b.maxY, at).toBeLessThanOrEqual(lane!.bottom + 0.3);
      }
      for (const b of draw(-2.5)) expect(b.minX < 0 && b.maxX < 4, at).toBe(true);
      for (const b of draw(12)) expect(b.minX, at).toBeGreaterThan(width - 1);
    }
    harbor.dispose();
  });

  it('sails every canoe at one speed, so no canoe ever reaches the one ahead, however the clears follow each other', () => {
    const launch = (to: CargoEffects, rows: readonly number[], at: number) => (to as unknown as { launch(rows: readonly number[], at: number): void }).launch(rows, at);
    const s = createCargo3D('w1-1', 7, false);
    // One canoe alone still crosses in the same time as before.
    const alone = new CargoEffects();
    launch(alone, [13], 0);
    expect(alone.frame(s, SAIL_SECONDS * 0.99, false).canoes).toHaveLength(1);
    expect(alone.frame(s, SAIL_SECONDS, false).canoes).toEqual([]);
    // Four rows at once; one or two matching rows, whose second canoes follow; and a small clear just before a big one.
    const convoys: [string, [readonly number[], number][]][] = [
      ['four rows', [[[10, 11, 12, 13], 0]]],
      ['a match', [[[13], 0], [[13], PAIR_SECONDS]]],
      ['two matches', [[[12, 13], 0], [[12, 13], PAIR_SECONDS]]],
      ['one row, then three', [[[13], 0], [[11, 12, 13], 0.5]]],
    ];
    for (const [name, launches] of convoys) {
      const convoy = new CargoEffects(), all = launches.reduce((n, [rows]) => n + rows.length, 0), whole = new Set<number>();
      let done = false;
      for (const [rows, at] of launches) { convoy.frame(s, at, false); launch(convoy, rows, at); }
      for (let t = launches.at(-1)![1]; t < 4; t += 0.05) {
        const canoes = convoy.frame(s, t, false).canoes!, lanes = canoes.map(c => c.lane!).sort((a, b) => a - b);
        for (let i = 1; i < lanes.length; i++) expect(lanes[i] - lanes[i - 1], `${name} at ${t.toFixed(2)}s`).toBeGreaterThanOrEqual(CONVOY_GAP - 1e-6);
        // Behind the hold each canoe is gone after its own crossing, even while the lane still shows it.
        for (const c of canoes) if (c.col !== null) expect(c.col).toBeLessThan(12);
        whole.add(lanes.length);
        done = lanes.length === 0;
      }
      expect(Math.max(...whole), name).toBe(all);
      expect(done, name).toBe(true);
    }
  });

  it('draws no canoe behind the hold once it has crossed there, and still draws it in the lane', () => {
    const harbor = new HarborWorld(defaultLook, { world: 'w4', covers: boardCovers }), w = harbor as unknown as { canoeSails: { mesh: InstancedMesh } };
    for (const [width, height, drawn] of [[390, 844, 1], [844, 390, 0]] as const) {
      harbor.update({ width, height, overlayTop: 48, board: [], clock: 0, reducedMotion: false, canoes: [{ row: 13, col: null, lane: 4 }] });
      expect(w.canoeSails.mesh.count, `${width}x${height}`).toBe(drawn);
    }
    harbor.dispose();
  });
});

describe('Number Voyage\'s "Show me" makes the level\'s own sum', () => {
  it('has a lesson on a proved seed for every level\'s sum', () => {
    for (let i = 1; i <= 8; i++) expect(voyageSum(voyageLesson(voyageSum(`learn-${i}` as 'learn-1')).level), `learn-${i}`).toBe(VOYAGE_SUMS[i - 1]);
    expect(VOYAGE_LESSONS.map(l => voyageSum(l.level))).toEqual([...new Set(VOYAGE_SUMS)]);
    for (const l of VOYAGE_LESSONS) expect(provedCargo.levels[l.level as 'learn-3'], l.level).toContain(l.seed);
    for (const l of VOYAGE_LESSONS) expect(cargoLevel(l.level).id).toBe(l.level);
  });

  it('still deals the sum of 9 its three bundles: 2s set aside, then 1s that read 7 so far before they make 9', () => {
    const nine = new CargoLessonRound(voyageLesson(9));
    expect([nine.state.piece, ...nine.state.next].map(p => `${bundles[p.bundle].id}:${p.value}`)).toEqual(['corner-basket:2', 'twin-crate:1', 'lashed-square:1']);
    nine.seek(2500);
    expect(cargoRowPreview(nine.state).map(r => rowWords(r, 9))).toContain('7 so far · 2 spaces left');
  });

  it('ends every one on a gold match of that sum that sends two canoes, with the match as its still', () => {
    for (const lesson of VOYAGE_LESSONS) {
      const sum = voyageSum(lesson.level), still = new CargoLessonRound(lesson);
      still.seek(lesson.still);
      expect(cargoRowPreview(still.state)[0], lesson.level).toMatchObject({ sum, complete: true, match: true, canoes: 2 });
      expect(still.thumb, lesson.level).not.toBeNull();
      const r = new CargoLessonRound(lesson);
      for (let i = 0; i < 1000 && !r.done; i++) r.advance(1 / 60);
      expect([r.done, r.state.lines, r.state.canoes, r.state.rescues], lesson.level).toEqual([true, 1, 2, 0]);
    }
  });
});

describe('the sum line', () => {
  const row = (sum: number, missing: number) => ({ sum, missing, complete: missing === 0, match: false });
  it('says how many spaces are left, so the number is never read as what to add', () => {
    expect(rowWords(row(7, 2), 9)).toBe('7 so far · 2 spaces left');
    expect(rowWords(row(8, 1), 9)).toBe('8 so far · 1 space left');
    expect(rowWordsShort(row(7, 2), 9)).toBe('7, 2 spaces');
    expect(rowsLabel([row(7, 2)], 9)).toContain('Row 1: 7 so far, 2 spaces left.');
    for (let sum = 1; sum <= 27; sum++) for (let missing = 1; missing <= 8; missing++) for (const target of VOYAGE_SUMS) {
      for (const words of [rowWords(row(sum, missing), target), rowWordsShort(row(sum, missing), target), rowsLabel([row(sum, missing)], target)]) expect(words).not.toMatch(/\d left/);
    }
  });

  it('says a row still filling is past the sum as soon as it is, the same to a screen reader, and never before', () => {
    expect(rowWords(row(11, 2), 9)).toBe('11, past 9 · 2 spaces');
    expect(rowWordsShort(row(11, 2), 9)).toBe('11, past 9');
    expect(rowsLabel([row(11, 2)], 9)).toContain('Row 1: 11 so far, past 9, 2 spaces left.');
    expect([row(9, 1), row(10, 1), { ...row(10, 0), complete: true }].map(r => rowPast(r, 9))).toEqual([false, true, false]);
    expect(rowWords(row(9, 1), 9)).not.toContain('past');
  });
});

describe('the slim bar at 390 points', () => {
  const bar = (f: HarborFraming, pills: HudPill[]) => hudRows(pills, hudRoom(f).width, 1, hudSize(f, pills));
  it('keeps the score on one line past 1,000, with two-digit canoe counts and with five hearts', () => {
    for (const w of [390, 393, 402, 430]) {
      const f = framing(w, 844), nv = framing(w, 844, false, 'number-voyage'), endless = framing(w, 844, false, 'endless');
      for (const score of ['1000', '9999']) {
        expect(bar(f, [{ big: '17/17', small: 'CANOES' }, { hearts: 5 }, { big: `★ ${score}` }]), `${w} ${score}`).toBe(1);
        expect(bar(nv, [{ big: '17/17', small: 'CANOES' }, { small: 'MAKE', big: '21' }, { big: `★ ${score}` }]), `${w} ${score}`).toBe(1);
      }
      expect(bar(endless, [{ hearts: 5 }, { big: '★ 99999' }])).toBe(1);
    }
    // The usual sizes would not fit, which is why the bar draws closer there, and a wide bar keeps them.
    const widest = [{ big: '17/17', small: 'CANOES' }, { hearts: 5 }, { big: '★ 9999' }];
    expect(hudRows(widest, hudRoom(framing(390, 844)).width, 1)).toBe(2);
    expect(hudSize(framing(390, 844), widest)).toBe(HUD_SNUG);
    expect(hudSize(framing(744, 1133), widest)).toBe(HUD);
    expect(hudPillWidth(widest[0], 1, HUD_SNUG)).toBeLessThan(hudPillWidth(widest[0], 1));
    expect(Math.min(HUD_SNUG.big, HUD_SNUG.heart)).toBeGreaterThanOrEqual(12);
  });
});

describe('the gold flash', () => {
  it('is drawn in front of every detail of every parcel, number and stuck crate, and inside the hold\'s front', () => {
    const harbor = new HarborWorld(defaultLook);
    const w = harbor as unknown as { parcels: Record<string, { lit: { mesh: InstancedMesh } }>; stuck: { lit: { mesh: InstancedMesh } }; badges: { mesh: InstancedMesh }; digits: { mesh: InstancedMesh }[] };
    const front = (g: BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.max.z; };
    for (const [name, b] of [...Object.entries(w.parcels), ['stuck', w.stuck] as const]) expect(FLASH_Z, name).toBeGreaterThan(front(b.lit.mesh.geometry));
    for (const b of [w.badges, ...w.digits]) expect(FLASH_Z).toBeGreaterThan(front(b.mesh.geometry));
    expect(FLASH_Z).toBeLessThan(HOLD_FRONT_Z);
    harbor.dispose();
  });
});
