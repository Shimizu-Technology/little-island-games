/**
 * CC1.20 (#262): Number Voyage in the 3D harbor, built without a screen. The parcel numerals 1, 2 and 3
 * sit on their badges at the exact cells, stay high-contrast under every Home sky and weather, and
 * show only in Number Voyage. Helper's golden lantern shimmer lights exactly the cells of CC1.13's
 * hint and changes nothing in the round. The "Tide makes room!" wave reuses CC1.09's rescue beat with
 * the camera still (0 px shake), then waits for Continue. The Islander and Poko stand on the dock in
 * both orientations, and a full numbered hold with every effect at its peak and the shimmer stays
 * inside the frame budget.
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { accessories, bottoms, brows, builds, cheeks, defaultLook, freckles, hairStyles, hats, lashes, outfits, shoes, tops, type IslanderLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import { cargoKinds, cargoLevel, type CargoKind } from '../src/arcade/games/canoe-cargo/engine';
import type { LevelId } from '../src/arcade/types';
import { cargoResult, createCargo3D } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { cargoHint } from '../src/arcade/games/canoe-cargo/cargo/voyage';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { cargo3DLevel, cargoScoredSeed } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import { CargoStage, harborFrame, hintGlow, HINT_SHIMMER, type CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import {
  BADGE_RADIUS,
  COMMODITY_COLOURS,
  DIGIT_HEIGHT,
  HARBOR_ACTORS,
  HARBOR_POOLS,
  HarborWorld,
  HINT_FILL_ALPHA,
  hintCellGeometry,
  HOLD_COLS,
  HOLD_ROWS,
  screenToGrid,
  type HarborCell,
  type HarborSceneFrame,
} from '../src/arcade/games/canoe-cargo/three';
import { contrast, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DEVICES = [
  { label: '375x667', w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { label: '390x844', w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  { label: '430x932', w: 430, h: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { label: '744x1133', w: 744, h: 1133, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { label: '1133x744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { label: '844x390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
  { label: '667x375', w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
] as const;
type Device = (typeof DEVICES)[number];

type Batch = { mesh: InstancedMesh };
type Internals = { badges: Batch; digits: Batch[]; hint: Batch; holdBack: Mesh; rescue: Mesh };
const inside = (w: HarborWorld) => w as unknown as Internals;

const frame = (d: Device, extra: Partial<HarborSceneFrame> = {}): HarborSceneFrame =>
  ({ width: d.w, height: d.h, insets: d.insets, overlayTop: 62, board: [], clock: 1, reducedMotion: true, mode: 'number-voyage', ...extra });

/** Every cell of the hold, numbered 1, 2, 3 across. */
const numberedHold = (): HarborCell[] => {
  const out: HarborCell[] = [];
  for (let row = 0; row < HOLD_ROWS; row++) for (let col = 0; col < HOLD_COLS; col++) out.push({ row, col, kind: cargoKinds[(row + col) % 4], value: 1 + ((row * 2 + col) % 3) });
  return out;
};

function toScreen(world: HarborWorld, v: Vector3) {
  const f = world.framing, p = v.clone().project(world.camera);
  return { x: ((p.x + 1) / 2) * f.width, y: ((1 - p.y) / 2) * f.height };
}
/** The screen box of instance `i` of a pool, read through the real camera. */
function drawnBox(world: HarborWorld, mesh: InstancedMesh, i: number) {
  const m = new Matrix4(), v = new Vector3();
  mesh.updateWorldMatrix(true, true);
  mesh.getMatrixAt(i, m);
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < p.count; k++) {
    const s = toScreen(world, v.fromBufferAttribute(p, k).applyMatrix4(m));
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, width: maxX - minX, height: maxY - minY };
}
function objectScreenBox(world: HarborWorld, root: Object3D, skip?: (m: Mesh) => boolean) {
  root.updateWorldMatrix(true, true);
  const v = new Vector3();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  root.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || skip?.(mesh)) return;
    const p = mesh.geometry.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const s = toScreen(world, v.fromBufferAttribute(p, k).applyMatrix4(mesh.matrixWorld));
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
  });
  return { minX, maxX, minY, maxY };
}
/** The one colour a pool's geometry is painted (badge disc first, as it covers the most). */
const coloursOf = (mesh: InstancedMesh): Rgb[] => {
  const c = mesh.geometry.getAttribute('color'), seen = new Map<string, Rgb>();
  for (let i = 0; i < c.count; i++) { const t: Rgb = [c.getX(i), c.getY(i), c.getZ(i)]; seen.set(t.map(v => v.toFixed(4)).join(), t); }
  return [...seen.values()];
};

const triangles = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** The heaviest Islander a child can choose, one category at a time, counted in the harbor's own rig. */
function heaviestLook(): IslanderLook {
  const count = (look: IslanderLook) => {
    const world = new HarborWorld(look);
    let t = 0;
    world.rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += triangles(m.geometry); });
    world.dispose();
    return t;
  };
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { const t = count({ ...look, [key]: option }); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles); pick('hat', hats); pick('outfit', outfits); pick('accessory', accessories);
  pick('top', tops); pick('bottom', bottoms); pick('build', builds); pick('shoes', shoes);
  pick('brows', brows); pick('lashes', lashes); pick('freckles', freckles); pick('cheeks', cheeks);
  return look;
}

/** The commodity whose parcel model has the most triangles. */
function heaviestKind(): CargoKind {
  const world = new HarborWorld(defaultLook);
  const parcels = (world as unknown as { parcels: Record<CargoKind, { lit: Batch }> }).parcels;
  const kind = [...cargoKinds].sort((a, b) => triangles(parcels[b].lit.mesh.geometry) - triangles(parcels[a].lit.mesh.geometry))[0];
  world.dispose();
  return kind;
}

const ON = new Set(['learn'] as const);
const voyageLevel = (id: LevelId) => cargo3DLevel(cargoLevel(id), ON)!;
const view = (d: Device, showButtons = false): CargoView => ({ width: d.w, height: d.h, overlayTop: 48, mode: 'number-voyage', showButtons });

describe('Number Voyage numerals on the 3D parcels', () => {
  it('draws each parcel\'s numeral, 1, 2 or 3, on its badge at the exact cell (within 0.02 cell), on every screen', () => {
    const world = new HarborWorld(defaultLook), w = inside(world);
    const board = numberedHold();
    for (const d of DEVICES) {
      world.update(frame(d, { board, active: [{ row: -1, col: 4, kind: 'fish', value: 3 }] }));
      const f = world.framing;
      for (const n of [1, 2, 3]) {
        const want = [...board, { row: -1, col: 4, kind: 'fish' as const, value: 3 }].filter(c => c.value === n);
        expect(w.digits[n - 1].mesh.count, `${d.label} ${n}`).toBe(want.length);
        want.forEach((c, i) => {
          const b = drawnBox(world, w.digits[n - 1].mesh, i), g = screenToGrid(f, b.cx, b.cy);
          // A numeral's box centre is its strokes' centre; every numeral is drawn on a box centred on the cell.
          expect(Math.abs(g.row - c.row), `${d.label} ${n} row ${c.row}`).toBeLessThan(0.02);
          expect(Math.abs(g.col - c.col), `${d.label} ${n} col ${c.col}`).toBeLessThan(0.02);
        });
      }
      // Each numeral rides on its own badge: the same place, lift and stretch.
      const m1 = new Matrix4(), m2 = new Matrix4();
      let badge = 0;
      for (const n of [1, 2, 3]) for (let i = 0; i < w.digits[n - 1].mesh.count; i++) {
        w.digits[n - 1].mesh.getMatrixAt(i, m1);
        let found = false;
        for (let j = 0; j < w.badges.mesh.count && !found; j++) { w.badges.mesh.getMatrixAt(j, m2); found = m1.equals(m2); }
        expect(found).toBe(true);
        badge++;
      }
      expect(badge).toBe(w.badges.mesh.count);
    }
    world.dispose();
  });

  it('stands each numeral at least 8.5 pt tall on the smallest cell anywhere (21 pt), inside its badge', () => {
    const world = new HarborWorld(defaultLook), w = inside(world);
    world.update(frame(DEVICES[6], { board: [{ row: 6, col: 4, kind: 'crate', value: 1 }, { row: 7, col: 4, kind: 'crate', value: 2 }, { row: 8, col: 4, kind: 'crate', value: 3 }] }));
    expect(world.framing.cell.toFixed(1)).toBe('21.0');
    const badge = drawnBox(world, w.badges.mesh, 0);
    for (const n of [1, 2, 3]) {
      const b = drawnBox(world, w.digits[n - 1].mesh, 0);
      expect(b.height, `${n}`).toBeGreaterThanOrEqual(8.5);
      // Inside the cream disc: its corners stay within the badge's radius.
      expect(Math.hypot(b.width / 2, b.height / 2), `${n}`).toBeLessThan(BADGE_RADIUS * world.framing.cell);
    }
    expect(badge.width).toBeLessThan(world.framing.cell * 0.86);
    expect(DIGIT_HEIGHT * 21).toBeGreaterThanOrEqual(8.5);
    world.dispose();
  });

  it('shows numerals in Number Voyage only', () => {
    const world = new HarborWorld(defaultLook), w = inside(world);
    for (const mode of ['normal', 'endless'] as const) {
      world.update(frame(DEVICES[1], { mode, board: numberedHold() }));
      for (const d of w.digits) expect(d.mesh.count).toBe(0);
      expect(w.badges.mesh.count).toBe(0);
    }
    world.dispose();
  });

  it('keeps every numeral high-contrast under every Home sky and weather: 4.5:1 on its badge, and the two-tone badge 3:1 on every parcel tone', () => {
    const world = new HarborWorld(defaultLook), w = inside(world);
    const [disc, rim] = coloursOf(w.badges.mesh);
    const floor = { digitOnBadge: Infinity, rimOnBadge: Infinity, rimOnParcelBody: Infinity, badgeOnParcel: Infinity, discOnHold: Infinity };
    for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
      const atmosphere: Atmosphere = { timeOfDay, weather };
      world.update(frame(DEVICES[1], { atmosphere, board: numberedHold() }));
      const light = lightOn(world.scene, [0, 0, 1]);
      // The badges and numerals are self-lit (unlit glow), so the sky never dims them.
      expect(w.badges.mesh.material).toBe(world.materials.glow);
      for (const d of w.digits) {
        expect(d.mesh.material).toBe(world.materials.glow);
        for (const tone of coloursOf(d.mesh)) floor.digitOnBadge = Math.min(floor.digitOnBadge, contrast(tone, disc));
      }
      floor.rimOnBadge = Math.min(floor.rimOnBadge, contrast(rim, disc));
      // The badge meets its parcel at its dark rim around a cream disc: against every tone of every parcel, as lit
      // by this sky, at least one of the two stands 3:1 apart, and the rim does against each parcel's main body.
      for (const kind of cargoKinds) {
        const c = COMMODITY_COLOURS[kind];
        floor.rimOnParcelBody = Math.min(floor.rimOnParcelBody, contrast(rim, lit(c.body, light)));
        for (const tone of [c.body, c.light, c.dark, c.accent]) floor.badgeOnParcel = Math.min(floor.badgeOnParcel, Math.max(contrast(rim, lit(tone, light)), contrast(disc, lit(tone, light))));
      }
      // Every Number Voyage level opens with a row of numbered stuck crates: driftwood planks bound with rope.
      floor.rimOnParcelBody = Math.min(floor.rimOnParcelBody, contrast(rim, lit(HARBOR_ACTORS.driftwood, light)));
      for (const tone of [HARBOR_ACTORS.driftwood, HARBOR_ACTORS.driftwoodLight, HARBOR_ACTORS.driftwoodDark, HARBOR_ACTORS.rope]) {
        floor.badgeOnParcel = Math.min(floor.badgeOnParcel, Math.max(contrast(rim, lit(tone, light)), contrast(disc, lit(tone, light))));
      }
      for (const plank of [lit('#2A1C14', light), lit('#33231A', light)]) floor.discOnHold = Math.min(floor.discOnHold, contrast(disc, plank));
    }
    console.log('Number Voyage numeral contrast floors over every sky and weather:', Object.fromEntries(Object.entries(floor).map(([k, v]) => [k, Math.round(v * 100) / 100])));
    expect(floor.digitOnBadge).toBeGreaterThanOrEqual(4.5);
    expect(floor.rimOnBadge).toBeGreaterThanOrEqual(4.5);
    expect(floor.rimOnParcelBody).toBeGreaterThanOrEqual(3);
    expect(floor.badgeOnParcel).toBeGreaterThanOrEqual(3);
    expect(floor.discOnHold).toBeGreaterThanOrEqual(3);
    expect(rgb(HARBOR_ACTORS.badgeDigit)).toEqual(coloursOf(w.digits[0].mesh)[0].map(v => expect.closeTo(v, 4)));
    world.dispose();
  });
});

/** A Number Voyage round on a proved seed, active. */
function voyageRun(id: LevelId = 'learn-1', helper = false, entropy = 7) {
  const level = voyageLevel(id);
  const run = new CargoRun(level, cargoScoredSeed(level, entropy), helper);
  run.configure({ active: true, helper });
  return run;
}

describe('a real Number Voyage round in the harbor', () => {
  it('serves only Number Voyage seeds the planning bot proved, on every start and retry', () => {
    for (let n = 1; n <= 8; n++) {
      const id: LevelId = `learn-${n}`, level = voyageLevel(id);
      expect(level.seeds).toEqual(provedCargo.levels[id]);
      expect(level.seeds).toHaveLength(8);
      // Starts and retries each bring fresh entropy from the shared screen; every one maps into the pool.
      for (const entropy of [0, 1, 7, 12345, 0xffffffff, 2 ** 31 + 3, -5, 3.7]) {
        const served = cargoScoredSeed(level, entropy), run = new CargoRun(level, served, false);
        expect(level.seeds).toContain(served);
        expect(run.state).toEqual(createCargo3D(id, served, false));
      }
    }
  });

  it('numbers the settled parcels, the falling bundle and the rows mid-clear exactly as the rules have them', () => {
    const run = voyageRun('learn-1', true);
    const d = DEVICES[1];
    const f0 = harborFrame(run, view(d), true, 'island');
    const s = run.state;
    expect(f0.mode).toBe('number-voyage');
    const settled = f0.board.map(c => c.value), want = s.board.flatMap(p => (p ? [p.value] : []));
    expect(settled).toEqual(want);
    expect(f0.active!.every(c => c.value === s.piece.value)).toBe(true);
    // Place bundles where Helper's hint says until one sends rows: every parcel drawn during the clear beat still carries its number.
    let seen = false;
    for (let i = 0; i < 60 && !seen; i++) {
      for (const a of cargoHint(run.state)?.actions ?? []) run.press(a as 'left' | 'right' | 'rotate');
      run.press('drop');
      for (let k = 0; k < 4; k++) {
        const f = harborFrame(run, view(d), true, 'island');
        expect(f.board.every(c => c.value !== undefined && c.value >= 1 && c.value <= 3)).toBe(true);
        if (run.state.phase === 'clear') seen = true;
        run.step(0.05);
      }
      if (run.state.phase === 'wait') run.wake();
    }
    expect(seen).toBe(true);
  });

  it('lights Helper\'s golden shimmer on exactly CC1.13\'s hint cells, and only with Helper on in Number Voyage', () => {
    const on = voyageRun('learn-3', true), off = voyageRun('learn-3', false);
    const world = new HarborWorld(defaultLook), w = inside(world);
    for (let i = 0; i < 6; i++) {
      const hint = cargoHint(on.state)!;
      expect(hint).not.toBeNull();
      const f = harborFrame(on, view(DEVICES[1]), false, 'island');
      expect(f.hint!.cells).toEqual(hint.cells.map(([row, col]) => ({ row, col })));
      world.update(f);
      expect(w.hint.mesh.count).toBe(hint.cells.length);
      hint.cells.forEach(([row, col], k) => {
        const b = drawnBox(world, w.hint.mesh, k), g = screenToGrid(world.framing, b.cx, b.cy);
        expect(Math.abs(g.row - row)).toBeLessThan(0.02);
        expect(Math.abs(g.col - col)).toBeLessThan(0.02);
      });
      // Helper off: no shimmer.
      world.update(harborFrame(off, view(DEVICES[1]), false, 'island'));
      expect(w.hint.mesh.count).toBe(0);
      // Follow the hint, so the next bundle gets its own.
      for (const a of hint.actions) on.press(a as 'left' | 'right' | 'rotate');
      on.press('drop');
      off.press('drop');
      for (let k = 0; k < 12; k++) { on.step(0.05); off.step(0.05); }
      if (on.state.phase === 'wait') on.wake();
      if (off.state.phase === 'wait') off.wake();
    }
    // Outside Number Voyage the world never draws it, even if asked.
    world.update({ ...harborFrame(on, view(DEVICES[1]), false, 'island'), mode: 'normal' });
    expect(w.hint.mesh.count).toBe(0);
    world.dispose();
  });

  it('breathes the shimmer softly, never dark, and holds it steady under Reduce Motion', () => {
    for (let t = 0; t < 4; t += 0.05) {
      expect(hintGlow(t, false)).toBeGreaterThanOrEqual(HINT_SHIMMER.low - 1e-9);
      expect(hintGlow(t, false)).toBeLessThanOrEqual(HINT_SHIMMER.high + 1e-9);
      expect(hintGlow(t, true)).toBe(HINT_SHIMMER.high);
    }
  });

  it('never changes the round or its stars by showing the hint', () => {
    const run = voyageRun('learn-2', true);
    const before = run.state;
    for (let i = 0; i < 5; i++) { void run.hintCells; harborFrame(run, view(DEVICES[0]), false, 'island'); }
    expect(run.state).toBe(before);
    // The stars read only the round's rows and waves: the same cleared round earns the same stars with Helper's hint on screen or not.
    const cleared = { ...before, phase: 'cleared' as const, canoes: 4, lines: 2 };
    expect(cargoResult(cleared)!.stars).toBe(3);
    expect(cargoResult({ ...cleared, helper: false })!.stars).toBe(3);
  });

  it('washes the top rows with the gentle "Tide makes room!" wave, camera still, then waits for Continue, which only wakes', () => {
    const run = voyageRun('learn-1');
    const stage = new CargoStage(defaultLook, 'island');
    const d = DEVICES[1];
    stage.update(run, view(d), false);
    const camera = stage.world.camera;
    const proj = [...camera.projectionMatrix.elements], pose = [...camera.matrixWorld.elements];
    let waved = false, rocked = 0;
    // Careless play: every bundle dropped where it appears, until the hold fills.
    for (let i = 0; i < 200 && !run.state.rescues; i++) {
      run.press('drop');
      for (let k = 0; k < 4; k++) { run.step(0.05); stage.update(run, view(d), false); }
    }
    expect(run.state.rescues).toBe(1);
    for (let k = 0; k < 30; k++) {
      if (run.state.phase === 'rescue') {
        waved = true;
        expect(run.currentHud.wave).toBe(true);
        expect(run.currentHud.waiting).toBeNull();
        expect(stage.frame!.rescue).not.toBeNull();
        rocked = Math.max(rocked, Math.abs(stage.frame!.hull ?? 0));
      }
      // 0 px shake: the camera never moves, whatever the wave does.
      expect(camera.projectionMatrix.elements).toEqual(proj);
      expect(camera.matrixWorld.elements).toEqual(pose);
      run.step(0.05);
      stage.update(run, view(d), false);
    }
    expect(waved).toBe(true);
    // The hull rocks gently, a fraction of a cell, up and down only (the frame has no sideways offset at all).
    expect(rocked).toBeGreaterThan(0);
    expect(rocked).toBeLessThan(0.2);
    // No hearts: the round waits on Continue with the wave's words.
    expect(run.currentHud).toMatchObject({ waiting: 'rescue', wave: true, hearts: 0, max: 0, ending: false });
    expect(run.state.helped).toBe(true);
    // A waking touch only wakes: no turn, no slide, no drop.
    const { piece, col, row, loads } = run.state;
    run.touchBegin();
    run.tap();
    run.lift();
    expect(run.state.phase).toBe('play');
    expect(run.state.piece.turn).toBe(piece.turn);
    expect([run.state.col, run.state.row, run.state.loads]).toEqual([col, row, loads]);
    // A round that needed the wave keeps at most 1 star, however its rows went.
    expect(cargoResult({ ...run.state, phase: 'cleared', canoes: 6, lines: 3 })!.stars).toBe(1);
    stage.dispose();
  });
});

describe('the Islander and Poko on the dock in Number Voyage', () => {
  it('stands both on the dock, clear of the hold, the sum band and the sum card, portrait and landscape, buttons off and on', () => {
    const world = new HarborWorld(defaultLook);
    for (const d of DEVICES) for (const showButtons of [false, true]) {
      world.update(frame(d, { showButtons }));
      const f = world.framing, label = `${d.label} ${showButtons ? 'ON' : 'OFF'}`;
      const isl = objectScreenBox(world, world.rig.root, m => m === world.rig.shadow), poko = objectScreenBox(world, world.poko.root);
      const pier = f.items.find(i => i.id === 'pier')!.rect;
      for (const [who, b] of [['Islander', isl], ['Poko', poko]] as const) {
        if (f.orientation === 'portrait') expect(b.maxY, `${label} ${who} above the hold`).toBeLessThanOrEqual(f.hold.y + 0.5);
        else expect(b.maxX, `${label} ${who} left of the hold`).toBeLessThanOrEqual(f.hold.x);
        expect(b.minY, `${label} ${who}`).toBeGreaterThanOrEqual(0);
        // Standing on the pier: its middle over the pier.
        const cx = (b.minX + b.maxX) / 2;
        expect(cx, `${label} ${who} over the pier`).toBeGreaterThanOrEqual(pier.x);
        expect(cx, `${label} ${who} over the pier`).toBeLessThanOrEqual(pier.x + pier.width);
        const sums = f.sumBand ?? f.items.find(i => i.id === 'sums')!.rect;
        const hit = b.maxX > sums.x && b.minX < sums.x + sums.width && b.maxY > sums.y && b.minY < sums.y + sums.height;
        expect(hit, `${label} ${who} clear of the sums`).toBe(false);
      }
    }
    world.dispose();
  });
});

describe('Helper\'s golden shimmer in a cell', () => {
  it('keeps the whole fill inside the ring evenly faint, edge vertices included, and the ring and sparkles solid', () => {
    const g = hintCellGeometry(), pos = g.getAttribute('position'), col = g.getAttribute('color');
    expect(col.itemSize).toBe(4);
    let fill = 0, solid = 0;
    for (let i = 0; i < pos.count; i++) {
      const a = col.getW(i);
      if (pos.getZ(i) < -0.001) { fill++; expect(a, `fill vertex ${i}`).toBeCloseTo(HINT_FILL_ALPHA, 5); }
      else { solid++; expect(a, `ring or sparkle vertex ${i}`).toBe(1); }
    }
    expect(fill).toBeGreaterThan(0);
    expect(solid).toBeGreaterThan(0);
    g.dispose();
  });
});

describe('the Number Voyage frame budget', () => {
  it('stays within 120 draw calls and 120,000 triangles at its true peak: every parcel a 3, the shimmer, every effect, the heaviest Islander, on every screen', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    // The heaviest commodity fills the hold, and every parcel shows a 3, the numeral with the most strokes.
    const heaviest = heaviestKind();
    const board = numberedHold().map(c => ({ ...c, kind: heaviest, value: 3 }));
    const peak = { drawCalls: 0, triangles: 0, at: '' };
    for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      for (const outfit of outfitIds) {
        const world = new HarborWorld(look, { atmosphere, outfit });
        for (const d of DEVICES) for (const showButtons of [false, true]) {
          world.update(frame(d, {
            board, showButtons, atmosphere, outfit, clock: 6, reducedMotion: false,
            active: [{ row: -3, col: 3, kind: heaviest, value: 3 }, { row: -2, col: 3, kind: heaviest, value: 3 }, { row: -1, col: 3, kind: heaviest, value: 3 }, { row: -1, col: 4, kind: heaviest, value: 3 }],
            landing: [{ row: 0, col: 3 }, { row: 1, col: 3 }, { row: 2, col: 3 }, { row: 2, col: 4 }],
            hint: { cells: [{ row: 4, col: 0 }, { row: 4, col: 1 }, { row: 5, col: 0 }, { row: 5, col: 1 }], glow: 1 },
            canoes: [{ row: 2, col: -3 }, { row: 5, col: -6 }, { row: 8, col: 11 }, { row: 11, col: 14 }],
            dropColumn: { col: 3, width: 2, fromRow: -3, toRow: 3 },
            highWater: true, rescue: { row: 3 }, islander: { wave: 1, steer: 0.5, lift: 0.5 },
            flash: { rows: [10, 11, 12, 13], sweep: 1, glow: 1 }, lanternGlow: 1, spotlight: 1, amber: 0.8, hull: 0.05, poko: { cheer: 1 },
            spray: Array.from({ length: HARBOR_POOLS.spray }, (_, i) => ({ row: (i * 5) % 14, col: i % 9, size: 1 })),
          }));
          const st = world.measureFrameStats(), at = `${d.label}${showButtons ? ' buttons' : ''} ${atmosphere.timeOfDay} ${atmosphere.weather} ${outfit}`;
          if (st.triangles > peak.triangles) Object.assign(peak, { triangles: st.triangles, at });
          peak.drawCalls = Math.max(peak.drawCalls, st.drawCalls);
          expect(inside(world).digits[2].mesh.count, at).toBe(board.length + 4);
          expect(inside(world).hint.mesh.count, at).toBe(4);
          expect(st.drawCalls, at).toBeLessThanOrEqual(120);
          expect(st.triangles, at).toBeLessThanOrEqual(120_000);
        }
        world.dispose();
      }
    }
    console.log('Number Voyage true peak at maximum load:', { look, heaviest, ...peak });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
