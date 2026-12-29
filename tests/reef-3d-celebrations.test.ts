/**
 * RB1.14 (issue #588): what the 3D lagoon draws of Reef Builder's live animations and celebrations, and when. Each
 * round is crafted, played through the real runtime on a fake clock in 10 ms frames, and drawn by the real lagoon
 * (three/LagoonWorld.ts) through the real scene frame: the checks read the lagoon's own pools, the Islander's rig and
 * Pip's model, never the constants.
 * - the empty slot's 270 ms bubble ring and the settle's sand puff, with no board motion;
 * - a clear: the glow at 0 ms, the lift at +120 ms, the drift over the rim from 0.15 to 0.75 s, the points at the line's
 *   end at +0.60 s, the praise word only for 2 or more lines or a streak of 3, and a sparkle fading in 80 ms under a new
 *   coral;
 * - fish swimming free over the rim in 580 ms, Clean Reef's school and sunlight ripples for 1.2 s, the tide's 0.6 s
 *   hold and 0.9 s wash, the out-of-hearts settle, the 1.2 s win cheer, and Pip strictly inside the band;
 * - Reduce Motion: every one of those still, faded or gone, with the same timings; Home's rain, snow and leaves gone and
 *   fireflies still;
 * - nothing moves under Pause, and the frame stays within 120 draw calls with everything at once.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type MeshBasicMaterial } from "three";
import { defaultLook } from "../src/islander/look";
import { ReefLessonRound, reefLessonFor, reefLessonFrame } from "../src/arcade/games/reef-builder/play/lesson";
import { createReef3DBoardRun, reef3DSceneFrame, reef3DTouch } from "../src/arcade/games/reef-builder/play/run";
import { LagoonWorld } from "../src/arcade/games/reef-builder/three/LagoonWorld";
import { worldToScreen } from "../src/arcade/games/reef-builder/three/view";
import { REEF3D_PRAISE, REEF3D_CLEAN_REEF } from "../src/arcade/games/reef-builder/play/words";
import { craft, colCells, fxRun, inside, islanderPose, onScreen, onScreenAt, pipOnScreen, polyp, positions, preTide, rowCells, type FxRun } from "./helpers/reef-3d-fx";
import { boardFrameOf, fingerPath } from "./helpers/reef-3d-finger";

vi.mock("react-native", () => ({ Platform: { OS: "ios" }, AccessibilityInfo: {} }));
vi.mock("react-native-svg", () => ({ default: "svg", G: "g", Path: "path", Circle: "circle" }));

const SIZES = [
  { label: "iPhone upright", w: 393, h: 852 - 59 - 34 },
  { label: "iPhone sideways", w: 852 - 59 - 59, h: 393 - 21 },
  { label: "iPad upright", w: 820, h: 1180 - 24 - 20 },
  { label: "iPad sideways", w: 1180, h: 820 - 24 - 20 },
  { label: "320 x 568", w: 320, h: 568 - 20 },
];

let open: FxRun[] = [];
const play = (...a: Parameters<typeof fxRun>) => { const r = fxRun(...a); open.push(r); return r; };
afterEach(() => { for (const r of open) r.dispose(); open = []; });

/** Free Play with row 3 one Polyp short of full (and a coral elsewhere, so it isn't a Clean Reef). */
const oneLine = (overrides = {}) => craft("endless", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], overrides);
/** Row 3 and column 7 each one Polyp short at (3, 7): two lines at once. */
const twoLines = () => craft("endless", [...rowCells(3, 0, 6), ...colCells(7, [0, 1, 2, 4, 5, 6, 7]), 56], [polyp(), polyp(1), polyp(3)]);
/** After `place`, the play time of its event. */
const placeAt = (r: FxRun, slot: number, row: number, col: number) => {
  const e = r.send({ type: "place", slot, row, col }).find(x => x.kind === "place");
  if (!e) throw new Error("the drop did not land");
  return e.at;
};
/** Steps to `ms` after `from`. */
const until = (r: FxRun, from: number, ms: number) => { const left = from + ms - r.now(); if (left > 0) r.step(left); r.draw(); };

describe("RB1.14 picking up and placing", () => {
  it.each([false, true])("leaves no spent-slot dot in the W4 lesson, Reduce Motion %s", (reduced) => {
    const lesson = reefLessonFor("world", "w4")!;
    const round = new ReefLessonRound(lesson, reefLessonFrame(340, 440, "world"));
    const lagoon = new LagoonWorld(defaultLook);
    try {
      const pocket = lagoon.scene.getObjectByName("tray.pocket.0") as Mesh<BufferGeometry, MeshBasicMaterial>;
      round.seek(lesson.times.light);
      lagoon.update(round.scene(round.time / 1000, reduced));
      const backing = pocket.geometry;
      expect(pocket.visible).toBe(true);
      round.seek(lesson.times.drop);
      lagoon.update(round.scene(round.time / 1000, reduced));
      expect(round.beat).toBe("clear");
      expect(pocket.visible).toBe(!reduced);
      expect(pocket.geometry).toBe(backing);
      round.seek(lesson.times.drop + 150);
      lagoon.update(round.scene(round.time / 1000, reduced));
      expect(pocket.visible).toBe(false);
      expect(lagoon.scene.getObjectByName("tray.pocket.1")?.visible).toBe(true);
    } finally {
      lagoon.dispose();
    }
  });

  it.each([false, true])("fades the placed coral's pocket and restores it with the refill, Reduce Motion %s", (reduced) => {
    const r = play(craft("endless", [56], [{ ...polyp(), shape: 3 }, polyp(1), polyp(3)]), { reduced });
    const pocket = r.world.scene.getObjectByName("tray.pocket.0") as Mesh<BufferGeometry, MeshBasicMaterial>;
    r.step(200);
    expect(pocket.visible).toBe(true);
    const original = pocket.geometry;
    const centre = pocket.position.toArray();
    const frame = boardFrameOf(r.width, r.height, r.runtime.round);
    const { down } = fingerPath(frame, r.runtime.round, 0, 2, 2);
    const picked = reef3DTouch(createReef3DBoardRun(r.runtime), frame.layout, { kind: "down", fingerId: 1, ...down });
    const carrying = reef3DSceneFrame(picked.run, frame, { clock: 0, reducedMotion: reduced });
    expect(carrying.held?.shape).toBe(3);
    expect(carrying.tray?.[0]).toBeNull();
    r.world.update(carrying);
    expect(pocket.visible).toBe(true);
    expect(pocket.geometry).toBe(original);
    expect(pocket.position.toArray()).toEqual(centre);
    const at = placeAt(r, 0, 2, 2);
    until(r, at, 75);
    expect(r.runtime.round.pieces[0]).toBeNull();
    expect(pocket.visible).toBe(!reduced);
    expect(pocket.geometry).toBe(original);
    if (!reduced) expect(pocket.material.opacity).toBeCloseTo(0.5);
    until(r, at, 150);
    expect(pocket.visible).toBe(false);
    placeAt(r, 1, 0, 0);
    const refill = placeAt(r, 2, 0, 1);
    const coralScale = () => {
      const frame = boardFrameOf(r.width, r.height, r.runtime.round);
      return reef3DSceneFrame(createReef3DBoardRun(r.runtime), frame, { clock: r.now() / 1000, reducedMotion: reduced }).tray?.[0]?.scale ?? 1;
    };
    until(r, refill, 0);
    expect(r.runtime.round.pieces.every(Boolean)).toBe(true);
    expect(pocket.visible).toBe(true);
    expect(coralScale()).toBe(0.55);
    const startOpacity = pocket.material.opacity;
    until(r, refill, 75);
    expect(coralScale()).toBeCloseTo(0.8875);
    expect(pocket.material.opacity).toBeCloseTo(reduced ? 1 : 0.75);
    expect(startOpacity).toBe(reduced ? 1 : 0);
    until(r, refill, 150);
    expect(coralScale()).toBe(1);
    expect(pocket.material.opacity).toBe(1);
    expect(pocket.position.toArray()).toEqual(centre);
  });

  it("keeps all three pockets on the same fade when a drag starts 40 ms into the refill", () => {
    const r = play(oneLine());
    r.step(200);
    placeAt(r, 0, 0, 0);
    placeAt(r, 1, 0, 1);
    const refill = placeAt(r, 2, 0, 2);
    until(r, refill, 40);
    const pockets = [0, 1, 2].map(slot =>
      r.world.scene.getObjectByName(`tray.pocket.${slot}`) as Mesh<BufferGeometry, MeshBasicMaterial>);
    const opacity = pockets[0]!.material.opacity;
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);

    const frame = boardFrameOf(r.width, r.height, r.runtime.round);
    const { down } = fingerPath(frame, r.runtime.round, 1, 2, 2);
    const picked = reef3DTouch(createReef3DBoardRun(r.runtime), frame.layout, { kind: "down", fingerId: 1, ...down });
    const carrying = reef3DSceneFrame(picked.run, frame, { clock: r.now() / 1000, reducedMotion: false });
    expect(carrying.tray?.[1]).toBeNull();
    expect(carrying.held).toBeTruthy();
    r.world.update(carrying);
    expect(pockets.map(pocket => pocket.material.opacity)).toEqual([opacity, opacity, opacity]);
  });

  it("rings the empty slot with small rising bubbles for 270 ms on a pick-up, and never under Reduce Motion", () => {
    for (const reduced of [false, true]) {
      const r = play(oneLine(), { reduced });
      r.step(200); // the opening tray's bud is over
      const at = r.send({ type: "pick", slot: 1 }).find(e => e.kind === "pick")!.at;
      until(r, at, 100);
      expect(inside(r.world).bubbles.mesh.count, `reduced ${reduced}`).toBe(reduced ? 0 : 6);
      until(r, at, 260);
      expect(inside(r.world).bubbles.mesh.count).toBe(reduced ? 0 : 6);
      until(r, at, 280);
      expect(inside(r.world).bubbles.mesh.count).toBe(0);
    }
  });

  it("puffs a little sand around a settled coral, moves no coral already on the reef, and puffs nothing under Reduce Motion", () => {
    for (const reduced of [false, true]) {
      const r = play(oneLine(), { reduced });
      r.step(200);
      const reef = () => inside(r.world).board.flatMap(b => positions(b.lit.mesh as never));
      const before = reef();
      const at = placeAt(r, 0, 0, 0);
      until(r, at, 10);
      const settled = reef();
      expect(settled.length).toBe(before.length + 1);
      expect(inside(r.world).puffs.mesh.count).toBe(reduced ? 0 : 4);
      // No bounce and no shake: every coral stays exactly on its space, frame after frame.
      for (const ms of [40, 120, 250]) { until(r, at, ms); expect(reef()).toEqual(settled); }
      until(r, at, 330);
      expect(inside(r.world).puffs.mesh.count).toBe(0);
    }
  });
});

describe("RB1.14 a line clear", () => {
  it("glows at 0 ms, lifts as soft light at +120 ms, drifts over the side rim from 0.15 s and is gone by 0.75 s", () => {
    const r = play(oneLine());
    r.step(200);
    const coralBefore = inside(r.world).board.reduce((n, b) => n + b.lit.mesh.count, 0);
    const at = placeAt(r, 0, 3, 7);
    until(r, at, 0);
    // The rules cleared at once (the spaces are free), but the line's 8 coral still glow on their spaces.
    expect(r.runtime.round.board.slice(24, 32)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    let c = r.draw();
    expect(c.glowing.map(g => g.space).sort((a, b) => a - b)).toEqual(rowCells(3));
    expect(inside(r.world).board.reduce((n, b) => n + b.lit.mesh.count, 0)).toBe(coralBefore - 7 + 8);
    expect(inside(r.world).halo.mesh.count).toBe(8);
    expect(inside(r.world).lights.mesh.count).toBe(0);
    until(r, at, 110);
    expect(r.draw().glowing).toHaveLength(8);
    until(r, at, 130);
    c = r.draw();
    expect(c.glowing).toHaveLength(0);
    expect(inside(r.world).lights.mesh.count).toBe(8);
    expect(c.lights.every(l => l.lift > 0)).toBe(true);
    // Until 0.15 s the light only lifts; then it drifts out over the nearer side rim.
    until(r, at, 150);
    const lifted = r.draw().lights.map(l => l.col);
    expect(lifted).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    until(r, at, 450);
    const drifting = r.draw().lights;
    drifting.forEach((l, i) => expect(Math.abs(l.col - 3.5), `light ${i}`).toBeGreaterThan(Math.abs(i - 3.5)));
    expect(drifting[0]!.col).toBeLessThan(0);
    expect(drifting[7]!.col).toBeGreaterThan(7);
    expect(positions(inside(r.world).lights.mesh as never)).not.toEqual([]);
    until(r, at, 740);
    expect(r.draw().lights.length).toBe(8);
    until(r, at, 760);
    expect(r.draw().lights).toHaveLength(0);
    expect(inside(r.world).lights.mesh.count).toBe(0);
  });

  it("shows the points at the line's end at +0.60 s, and no praise word for a single line", () => {
    const r = play(oneLine());
    r.step(200);
    const e = r.send({ type: "place", slot: 0, row: 3, col: 7 }).find(x => x.kind === "place")!;
    until(r, e.at, 590);
    expect(r.labels().points).toEqual([]);
    until(r, e.at, 610);
    const l = r.labels();
    expect(l.points).toHaveLength(1);
    expect(l.points[0]).toMatchObject({ text: `+${e.kind === "place" ? e.points : 0}`, space: 31 });
    expect(l.praise).toBeNull();
    until(r, e.at, 1310);
    expect(r.labels().points).toEqual([]);
  });

  it("shows our own praise word with the points for 2 lines at once and for a streak of 3, never for a single line on a streak of 2", () => {
    const two = play(twoLines());
    two.step(200);
    const at2 = placeAt(two, 0, 3, 7);
    until(two, at2, 610);
    expect(two.labels().praise?.text).toBe(REEF3D_PRAISE);
    const streak3 = play(oneLine({ streak: 2 }));
    streak3.step(200);
    const at3 = placeAt(streak3, 0, 3, 7);
    expect(streak3.runtime.round.streak).toBe(3);
    until(streak3, at3, 610);
    expect(streak3.labels().praise?.text).toBe(REEF3D_PRAISE);
    const streak2 = play(oneLine({ streak: 1 }));
    streak2.step(200);
    const at4 = placeAt(streak2, 0, 3, 7);
    expect(streak2.runtime.round.streak).toBe(2);
    until(streak2, at4, 610);
    expect(streak2.labels().points).toHaveLength(1);
    expect(streak2.labels().praise).toBeNull();
  });

  it("takes the next coral at once, even onto a sparkling space, and fades that space's sparkle in 80 ms", () => {
    const r = play(oneLine());
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    until(r, at, 50);
    expect(r.draw().sparkles.map(s => s.space)).toContain(24);
    // Zero lockout: the next coral lands on space 24 at once.
    const second = placeAt(r, 1, 3, 0);
    expect(r.runtime.round.board[24]).toBe(1);
    until(r, second, 40);
    const half = r.draw().sparkles.find(s => s.space === 24)!;
    const other = r.draw().sparkles.find(s => s.space === 25)!;
    expect(half.opacity).toBeLessThan(other.opacity * 0.7);
    until(r, second, 80);
    expect(r.draw().sparkles.map(s => s.space)).not.toContain(24);
    expect(r.draw().sparkles.map(s => s.space)).toContain(25);
  });

  it("lets a freed fish swim free over the rim in 580 ms", () => {
    const r = play(oneLine({ fish: [26] }));
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    until(r, at, 100);
    const early = r.draw().swimming;
    expect(early).toHaveLength(1);
    expect(inside(r.world).swimming.lit.mesh.count).toBe(1);
    until(r, at, 500);
    const late = r.draw().swimming[0]!;
    expect(late.col).toBeLessThan(early[0]!.col);
    expect(late.col).toBeLessThan(0);
    until(r, at, 590);
    expect(r.draw().swimming).toHaveLength(0);
    expect(inside(r.world).swimming.lit.mesh.count).toBe(0);
  });
});

it.each(["w4-1", "w5-1", "w6-1"] as const)("%s clears coral around a rock without moving or hiding any stones", (id) => {
  const rocksInWorld = { "w4-1": [18, 45], "w5-1": [10, 26, 37, 53], "w6-1": [9, 22, 33, 46, 49, 62] }[id];
  const row = Math.floor(rocksInWorld[0] / 8);
  const cells = rowCells(row).filter(s => !rocksInWorld.includes(s));
  const r = play(craft(id, cells.slice(0, -1), [polyp(), polyp(), polyp()], { fish: [cells[0]] }));
  const stones = inside(r.world).stones;
  const before = positions(stones.lit.mesh);
  expect(before).toHaveLength(rocksInWorld.length);
  const at = placeAt(r, 0, row, 7);
  expect(r.runtime.round.lastClear).toEqual(cells);
  expect(r.runtime.round.lastFishCells).toEqual([cells[0]]);
  for (const ms of [0, 110, 130, 450, 760]) {
    until(r, at, ms);
    const c = r.draw();
    expect(positions(stones.lit.mesh), `${ms} ms lit rock positions`).toEqual(before);
    expect(positions(stones.ink.mesh), `${ms} ms rock outlines`).toEqual(before);
    expect(c.glowing.map(g => g.space)).toEqual(ms < 120 ? cells : []);
    expect(inside(r.world).lights.mesh.count).toBe(ms >= 130 && ms < 750 ? cells.length : 0);
  }
});

describe("RB1.14 Clean Reef", () => {
  it("draws \"Clean Reef!\", a school sweeping the band and sunlight ripples for 1.2 s, never changing the sky", () => {
    const r = play(craft("endless", rowCells(3, 0, 6), [polyp(), polyp(1), polyp(3)]));
    r.step(200);
    const look = r.world.currentLook;
    const e = r.send({ type: "place", slot: 0, row: 3, col: 7 }).find(x => x.kind === "place")!;
    expect(e.kind === "place" && e.cleanReef).toBe(true);
    until(r, e.at, 300);
    const a = positions(inside(r.world).school.lit.mesh as never);
    expect(inside(r.world).ripples.mesh.count).toBeGreaterThan(0);
    expect(r.labels().cleanReef?.text).toBe(REEF3D_CLEAN_REEF);
    until(r, e.at, 700);
    expect(positions(inside(r.world).school.lit.mesh as never)).not.toEqual(a);
    until(r, e.at, 1190);
    expect(r.draw().clean).not.toBeNull();
    until(r, e.at, 1210);
    expect(r.draw().clean).toBeNull();
    expect(inside(r.world).ripples.mesh.count).toBe(0);
    expect(inside(r.world).school.lit.mesh.count).toBe(0);
    expect(r.labels().cleanReef).toBeNull();
    expect(r.world.currentLook).toBe(look);
  });
});

/** Each drawn instance's box on screen, from every vertex of its geometry as the camera draws it. */
function drawnRects(r: FxRun, mesh: InstancedMesh) {
  const f = r.world.layout, geo = mesh.geometry.getAttribute("position"), m = new Matrix4(), v = new Vector3();
  const rects: { left: number; right: number; top: number; bottom: number }[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let j = 0; j < geo.count; j++) {
      v.fromBufferAttribute(geo, j).applyMatrix4(m);
      const p = worldToScreen(f, v.x, v.y, v.z);
      left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
    }
    rects.push({ left, right, top, bottom });
  }
  return rects;
}

describe("RB1.14 the tide and the endings", () => {
  it("holds 0.6 s, then the Islander waves while the coral of the three fullest rows rolls off and their fish swim away, over 0.9 s", () => {
    const r = play(preTide(3));
    r.step(200);
    const at = placeAt(r, 0, 6, 6);
    until(r, at, 300);
    expect(r.draw().tide).toBeNull();
    until(r, at, 610);
    const start = r.draw();
    expect(start.tide).not.toBeNull();
    const washed = start.tide!.coral.length;
    expect(washed).toBeGreaterThan(15);
    expect(inside(r.world).tideCoral.reduce((n, b) => n + b.lit.mesh.count, 0)).toBe(washed);
    expect(start.islander?.kind).toBe("wave");
    expect(start.swimming.length).toBe(1);
    until(r, at, 1100);
    const mid = r.draw();
    expect(mid.tide!.coral[0]!.col).toBeGreaterThan(start.tide!.coral[0]!.col);
    until(r, at, 1510);
    expect(r.draw().tide).toBeNull();
    expect(inside(r.world).tideCoral.reduce((n, b) => n + b.lit.mesh.count, 0)).toBe(0);
  });

  it("rolls the tide's coral away from the band and shrinks each to nothing by the rim's inner edge: none is drawn over the bamboo or cut off by the screen, on every screen", () => {
    for (const s of SIZES) {
      const r = play(preTide(3), { width: s.w, height: s.h });
      r.step(200);
      const at = placeAt(r, 0, 6, 6);
      const f = r.world.layout, board = f.board, away = f.orientation === "sideways" ? -1 : 1, w = inside(r.world);
      const meshes = w.tideCoral.flatMap(b => [b.lit.mesh, (b as unknown as { ink: { mesh: unknown } }).ink.mesh]) as unknown as InstancedMesh[];
      let first = 0, centre0 = 0, shown = 0;
      for (let t = 610; t <= 1500; t += 15) {
        until(r, at, t);
        const rects = meshes.flatMap(m => drawnRects(r, m)), where = `${s.label} ${t} ms`;
        for (const b of rects) {
          expect(b.left, `${where}: left of the rim`).toBeGreaterThanOrEqual(board.x - 0.5);
          expect(b.right, `${where}: right of the rim`).toBeLessThanOrEqual(board.x + board.width + 0.5);
          expect(b.left, where).toBeGreaterThanOrEqual(0);
          expect(b.right, where).toBeLessThanOrEqual(f.width);
        }
        const lit = meshes.filter((_, i) => i % 2 === 0).flatMap(m => drawnRects(r, m));
        if (t === 610) { first = lit.length; centre0 = lit.reduce((n, b) => n + (b.left + b.right) / 2, 0) / lit.length; }
        if (t === 760 && lit.length) {
          // A quarter of the way in, the coral still on the reef has moved away from the band.
          const centre = lit.reduce((n, b) => n + (b.left + b.right) / 2, 0) / lit.length;
          expect((centre - centre0) * away, `${s.label}: rolls away from the band`).toBeGreaterThan(0);
        }
        shown += lit.length;
      }
      // It starts as the whole washed coral and every piece is gone by the end of the wash.
      expect(first, s.label).toBeGreaterThan(15);
      expect(shown, s.label).toBeGreaterThan(first);
      expect(meshes.reduce((n, m) => n + m.count, 0), `${s.label}: nothing left`).toBe(0);
    }
  });

  it("settles calmly out of hearts: a 0.6 s hold, then still water with Pip nuzzling a hopeful Islander, and nothing shakes", () => {
    const r = play(preTide(1));
    r.step(200);
    const at = placeAt(r, 0, 6, 6);
    until(r, at, 300);
    expect(r.draw().islander?.kind).toBe("hopeful");
    expect(r.draw().pip).toBeNull();
    until(r, at, 610);
    const settle = r.draw();
    expect(settle.calm).toBe(true);
    expect(settle.pip?.kind).toBe("nuzzle");
    const x0 = pipOnScreen(r.world).left;
    const body: number[] = [];
    for (const ms of [700, 900, 1100, 1300, 1550]) { until(r, at, ms); body.push(r.world.rig.body.position.y, r.world.rig.body.position.x); }
    expect(new Set(body.map(v => v.toFixed(6))).size).toBe(1);
    expect(pipOnScreen(r.world).left).toBeLessThan(x0);
  });

  it("cheers for the whole 1.2 s win: the Islander's biggest cheer and Pip's loop", () => {
    const r = play(craft("w1-1", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], { lines: 2 }));
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    expect(r.runtime.timeline.stage.kind).toBe("ending");
    for (const ms of [50, 300, 600, 1190]) {
      until(r, at, ms);
      expect(r.draw().islander, `${ms} ms`).toMatchObject({ kind: "cheer", size: 3 });
      if (ms === 300) expect(r.draw().pip?.kind).toBe("loop");
    }
  });
});

describe("RB1.14 Pip and the Islander stay in their places", () => {
  it("keeps Pip strictly inside the band through a loop, a cheer and a nuzzle, on every screen", () => {
    for (const s of SIZES) {
      for (const [label, make, slot, row, col, ms] of [
        ["loop (streak 3)", () => oneLine({ streak: 2 }), 0, 3, 7, [60, 150, 300, 450, 590]],
        ["cheer (single line)", () => oneLine(), 0, 3, 7, [60, 150, 250, 400, 490]],
        ["nuzzle (out of hearts)", () => preTide(1), 0, 6, 6, [700, 1000, 1300, 1590]],
      ] as const) {
        const r = play(make(), { width: s.w, height: s.h });
        r.step(200);
        const at = placeAt(r, slot, row, col);
        for (const t of ms) {
          until(r, at, t);
          const p = pipOnScreen(r.world), band = r.world.layout.band, room = r.world.standing;
          const where = `${s.label} ${label} ${t} ms`;
          expect(p.left, where).toBeGreaterThan(band.x);
          expect(p.right, where).toBeLessThan(band.x + band.width);
          expect(p.top, where).toBeGreaterThan(room.standTop);
          expect(p.bottom, where).toBeLessThan(band.y + band.height);
        }
      }
    }
  });
});

describe("RB1.14 the Clean Reef's ripples lie on open lagoon", () => {
  it("draws its ripples wholly on screen, clear of the frame, the band, the tray and the bar, on every screen", () => {
    for (const s of SIZES) {
      const r = play(craft("endless", rowCells(3, 0, 6), [polyp(), polyp(1), polyp(3)]), { width: s.w, height: s.h });
      r.step(200);
      const at = placeAt(r, 0, 3, 7);
      until(r, at, 700);
      const f = r.world.layout, mesh = inside(r.world).ripples.mesh as unknown as InstancedMesh;
      expect(mesh.count, s.label).toBeGreaterThan(0);
      // Every drawn vertex of every ring, as the camera draws it.
      const geo = mesh.geometry.getAttribute("position"), m = new Matrix4(), v = new Vector3();
      const frame = { x: f.board.x - 8, y: f.board.y - 8, width: f.board.width + 16, height: f.board.height + 16 };
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
        for (let j = 0; j < geo.count; j++) {
          v.fromBufferAttribute(geo, j).applyMatrix4(m);
          const p = worldToScreen(f, v.x, v.y, v.z);
          left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y);
        }
        const where = `${s.label} ripple ${i}`;
        expect(left, where).toBeGreaterThanOrEqual(0);
        expect(right, where).toBeLessThanOrEqual(f.width);
        expect(bottom, where).toBeLessThanOrEqual(f.height);
        expect(top, where).toBeGreaterThanOrEqual(f.band.y);
        for (const [name, o] of [["frame", frame], ["band", f.band], ["tray", f.tray]] as const) {
          expect(left < o.x + o.width && o.x < right && top < o.y + o.height && o.y < bottom, `${where} over the ${name}`).toBe(false);
        }
      }
    }
  });
});

describe("RB1.14 sideways, nothing leaves the reef toward the band", () => {
  it("drifts a row's light out over the left rim and a column's down over the bottom rim, and sends fish and the tide's coral left", () => {
    for (const s of SIZES.filter(z => z.w > z.h)) {
      for (const [label, make, slot, row, col, until_] of [
        ["row 3 (and its fish)", () => oneLine(), 0, 3, 7, 760],
        ["column 7", () => craft("endless", [...colCells(7, [0, 1, 2, 4, 5, 6, 7]), 56], [polyp(), polyp(1), polyp(3)], { fish: [15, 56] }), 0, 3, 7, 760],
        ["the tide", () => preTide(3), 0, 6, 6, 1500],
      ] as const) {
        const r = play(make(), { width: s.w, height: s.h });
        r.step(200);
        const at = placeAt(r, slot, row, col);
        const w = inside(r.world), board = r.world.layout.board, band = r.world.layout.band;
        expect(band.x, `${s.label}: the band is beside the board`).toBeGreaterThanOrEqual(board.x + board.width);
        let lowest = -Infinity, seen = 0;
        for (let t = 20; t <= until_; t += 40) {
          until(r, at, t);
          const where = `${s.label} ${label} ${t} ms`;
          const drawn = [...onScreenAt(r.world, w.lights.mesh as never), ...onScreenAt(r.world, w.swimming.lit.mesh as never), ...w.tideCoral.flatMap(b => onScreenAt(r.world, b.lit.mesh as never))];
          seen += drawn.length;
          for (const p of drawn) expect(p.x, where).toBeLessThan(board.x + board.width);
          for (const p of onScreenAt(r.world, w.lights.mesh as never)) lowest = Math.max(lowest, p.y);
        }
        expect(seen, `${s.label} ${label}: something was drawn`).toBeGreaterThan(0);
        // A column's light goes down past the bottom rim.
        if (label === "column 7") expect(lowest, `${s.label}: column light below the reef`).toBeGreaterThan(board.y + board.height * 0.94);
      }
    }
  });
});

describe("RB1.14 the Islander's cheer and wave read from the front", () => {
  it("raises the forearms upright, hands well above the rim, in the win cheer (both) and the wave (the right), inside the band's room, on every screen", () => {
    for (const s of SIZES) {
      for (const [label, make, slot, row, col, ms, hands] of [
        ["win cheer", () => craft("w1-1", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], { lines: 2 }), 0, 3, 7, [300, 600, 900], "both"],
        ["tide wave", () => preTide(3), 0, 6, 6, [800, 1050, 1300], "right"],
      ] as const) {
        const r = play(make(), { width: s.w, height: s.h });
        r.step(200);
        const at = placeAt(r, slot, row, col);
        for (const t of ms) {
          until(r, at, t);
          const rig = r.world.rig, band = r.world.layout.band, room = r.world.standing, where = `${s.label} ${label} ${t} ms`;
          const head = onScreen(r.world, rig.head), whole = onScreen(r.world, rig.root);
          // The forearms rise in the picture's plane, never lying along the rim: each raised forearm stands taller than
          // it is wide on screen, its hand at least 0.3 of a head's height above the rim.
          for (const fore of hands === "both" ? [rig.foreL, rig.foreR] : [rig.foreR]) {
            const f = onScreen(r.world, fore);
            expect(f.bottom - f.top, `${where}: forearm upright`).toBeGreaterThan(f.right - f.left);
            expect(f.top, `${where}: hand above the rim`).toBeLessThan(room.rimY - 0.3 * (head.bottom - head.top));
          }
          expect(whole.top, where).toBeGreaterThan(room.standTop);
          expect(whole.left, where).toBeGreaterThan(band.x);
          expect(whole.right, where).toBeLessThan(band.x + band.width);
        }
      }
    }
  });
});

describe("RB1.14 Reduce Motion: the same timings, with nothing left moving", () => {
  it("fades a clear's light in place over 0.3 s from +120 ms instead of drifting", () => {
    const r = play(oneLine(), { reduced: true });
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    until(r, at, 50);
    expect(r.draw().glowing).toHaveLength(8);
    until(r, at, 200);
    const a = positions(inside(r.world).lights.mesh as never), oa = inside(r.world).lightMat.opacity;
    expect(r.draw().lights.map(l => l.col)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    until(r, at, 350);
    expect(positions(inside(r.world).lights.mesh as never)).toEqual(a);
    expect(inside(r.world).lightMat.opacity).toBeLessThan(oa);
    until(r, at, 430);
    expect(inside(r.world).lights.mesh.count).toBe(0);
  });

  it("fades freed fish where they were, stills the Clean Reef school and ripples, holds Pip's loop as a still cheer pose and the Islander's cheer as one pose", () => {
    const r = play(craft("endless", rowCells(3, 0, 6), [polyp(), polyp(1), polyp(3)], { fish: [26], streak: 2 }), { reduced: true });
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    until(r, at, 100);
    const fish = positions(inside(r.world).swimming.lit.mesh as never), fishOpacity = inside(r.world).swimLit.opacity;
    const school = positions(inside(r.world).school.lit.mesh as never), ripples = positions(inside(r.world).ripples.mesh as never);
    const pip = [r.world.pip.body.rotation.x, r.world.pip.body.rotation.z, r.world.pip.root.parent!.position.y];
    const pose = islanderPose(r.world);
    expect(school.length).toBeGreaterThan(0);
    expect(r.draw().pip).toMatchObject({ kind: "loop", still: true });
    until(r, at, 400);
    expect(positions(inside(r.world).swimming.lit.mesh as never)).toEqual(fish);
    expect(inside(r.world).swimLit.opacity).toBeLessThan(fishOpacity);
    expect(positions(inside(r.world).school.lit.mesh as never)).toEqual(school);
    expect(positions(inside(r.world).ripples.mesh as never)).toEqual(ripples);
    expect([r.world.pip.body.rotation.x, r.world.pip.body.rotation.z, r.world.pip.root.parent!.position.y]).toEqual(pip);
    expect(islanderPose(r.world)).toEqual(pose);
  });

  it("fades the tide's coral where it was in 0.3 s, and keeps the wave still", () => {
    const r = play(preTide(3), { reduced: true });
    r.step(200);
    const at = placeAt(r, 0, 6, 6);
    until(r, at, 610);
    const start = positions(inside(r.world).tideCoral[0]!.lit.mesh as never), o = inside(r.world).tideLit.opacity, pose = islanderPose(r.world);
    until(r, at, 800);
    expect(positions(inside(r.world).tideCoral[0]!.lit.mesh as never)).toEqual(start);
    expect(inside(r.world).tideLit.opacity).toBeLessThan(o);
    expect(islanderPose(r.world)).toEqual(pose);
    until(r, at, 920);
    expect(r.draw().tide).toBeNull();
  });

  it("removes Home's rain, snow and leaves, and holds the fireflies still", () => {
    for (const weather of ["rain", "snow", "leaves", "fireflies"] as const) {
      const r = play(oneLine(), { reduced: true, atmosphere: { timeOfDay: "night", weather } });
      r.step(100);
      const a = positions(inside(r.world).weather.mesh as never);
      r.step(500);
      const b = positions(inside(r.world).weather.mesh as never);
      if (weather === "fireflies") { expect(a.length).toBeGreaterThan(0); expect(b).toEqual(a); }
      else expect(a, weather).toEqual([]);
      const moving = play(oneLine(), { reduced: false, atmosphere: { timeOfDay: "night", weather } });
      moving.step(100);
      expect(inside(moving.world).weather.mesh.count, `${weather} with motion`).toBeGreaterThan(0);
    }
  });
});

describe("RB1.16 Reduce Motion, through a whole round's moments: nothing left moving", () => {
  type Pool = { count: number; getMatrixAt(i: number, m: unknown): void };
  /** Everything the lagoon could move: each pool's drawn instances, Pip, the Islander and the camera. */
  function motion(r: FxRun) {
    const w = inside(r.world), c = r.draw();
    const pools: Record<string, number[][]> = {
      lights: positions(w.lights.mesh), sparkles: positions(w.sparkles.mesh as unknown as Pool), ripples: positions(w.ripples.mesh), weather: positions(w.weather.mesh),
      fish: positions(w.swimming.lit.mesh), school: positions(w.school.lit.mesh),
      ...Object.fromEntries(w.tideCoral.map((t, i) => [`tide ${i}`, positions(t.lit.mesh)])),
    };
    const pip = r.world.pip, cam = r.world.camera.position;
    return {
      moving: w.bubbles.mesh.count + w.puffs.mesh.count,
      pools,
      poses: `${c.islander?.kind ?? "-"}/${c.pip?.kind ?? "-"}`,
      pip: [pip.root.position.x, pip.root.position.y, pip.root.position.z, pip.body.rotation.x, pip.body.rotation.y, pip.body.rotation.z, pip.root.parent!.position.y].map(v => Math.round(v * 1e6) / 1e6),
      islander: islanderPose(r.world),
      camera: [cam.x, cam.y, cam.z],
    };
  }
  /** Plays `ms` after the drop in 10 ms frames: no bubble or puff ever, and nothing drawn moves from one frame to the next. */
  function stillThrough(r: FxRun, at: number, ms: number, label: string) {
    let prev = motion(r);
    for (let t = 10; t <= ms; t += 10) {
      until(r, at, t);
      const now = motion(r), where = `${label} at +${t} ms`;
      expect(now.moving, `${where}: bubbles and puffs`).toBe(0);
      for (const [pool, at2] of Object.entries(now.pools)) {
        // A pool may fade in or out (its count changes); what it draws never moves.
        if (at2.length === prev.pools[pool]!.length) expect(at2, `${where}: ${pool}`).toEqual(prev.pools[pool]);
      }
      // Pip and the Islander hold each pose still; a new moment may change the pose once.
      if (now.poses === prev.poses) {
        expect(now.pip, `${where}: Pip (${now.poses})`).toEqual(prev.pip);
        expect(now.islander, `${where}: the Islander (${now.poses})`).toEqual(prev.islander);
      }
      expect(now.camera, `${where}: the camera`).toEqual(prev.camera);
      prev = now;
    }
  }
  const night = { timeOfDay: "night", weather: "fireflies" } as const;

  it("a clear that raises the streak and frees a fish", () => {
    const r = play(oneLine({ fish: [26], streak: 2 }), { reduced: true, atmosphere: night });
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    expect(r.events.some(e => e.kind === "clear-start")).toBe(true);
    stillThrough(r, at, 1500, "streak clear");
  });

  it("a Clean Reef", () => {
    const r = play(craft("endless", rowCells(3, 0, 6), [polyp(), polyp(1), polyp(3)], { fish: [26], streak: 2 }), { reduced: true, atmosphere: night });
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    expect(r.events.some(e => e.kind === "place" && e.cleanReef)).toBe(true);
    stillThrough(r, at, 1600, "Clean Reef");
  });

  it("a tide", () => {
    const r = play(preTide(3), { reduced: true, atmosphere: night });
    r.step(200);
    const at = placeAt(r, 0, 6, 6);
    stillThrough(r, at, 1800, "tide");
    expect(r.events.some(e => e.kind === "tide-done")).toBe(true);
  });

  it("out of hearts, to the result", () => {
    const r = play(preTide(1), { reduced: true, atmosphere: night });
    r.step(200);
    const at = placeAt(r, 0, 6, 6);
    stillThrough(r, at, 1800, "out of hearts");
    expect(r.events.some(e => e.kind === "result-ready")).toBe(true);
  });

  it("the win, to the result", () => {
    const r = play(craft("w1-1", [...rowCells(3, 0, 6), 56], [polyp(), polyp(1), polyp(3)], { lines: 2 }), { reduced: true, atmosphere: night });
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    stillThrough(r, at, 1400, "win");
    expect(r.events.some(e => e.kind === "result-ready")).toBe(true);
  });
});

describe("RB1.14 nothing moves while the round isn't active", () => {
  it("freezes every celebration under Pause and plays on from where it was", () => {
    const r = play(oneLine({ fish: [26] }));
    r.step(200);
    const at = placeAt(r, 0, 3, 7);
    until(r, at, 300);
    const held = r.draw(), now = r.now();
    r.send({ type: "pause" });
    r.step(2000);
    expect(r.now()).toBe(now);
    expect(r.draw()).toEqual(held);
    r.send({ type: "resume" });
    r.step(100);
    expect(r.now()).toBe(now + 100);
    expect(r.draw().lights.length).toBe(8);
  });
});

describe("RB1.14 the frame budget with every celebration at once", () => {
  it("stays within 120 draw calls and 120,000 triangles on every screen", () => {
    for (const s of SIZES) {
      const r = play(craft("endless", [...rowCells(3, 0, 6), ...colCells(7, [0, 1, 2, 4, 5, 6, 7])], [polyp(), polyp(1), polyp(3)], { fish: [26, 15], streak: 2 }), { width: s.w, height: s.h, atmosphere: { timeOfDay: "night", weather: "fireflies" } });
      r.step(200);
      const at = placeAt(r, 0, 3, 7);
      r.send({ type: "pick", slot: 1 });
      until(r, at, 30);
      const c = r.draw();
      expect(c.clean).not.toBeNull();
      expect(c.bubbles.length + c.puffs.length + c.glowing.length + c.swimming.length).toBeGreaterThan(0);
      const st = r.world.measureFrameStats();
      expect(st.drawCalls, s.label).toBeLessThanOrEqual(120);
      expect(st.triangles, s.label).toBeLessThanOrEqual(120_000);
    }
  });
});
