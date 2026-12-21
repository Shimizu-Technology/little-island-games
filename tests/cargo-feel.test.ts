/**
 * CC1.09: the live feel of the 3D hold, drawn in the real harbor from real rounds (play/controller.ts,
 * play/effects.ts, play/scene.ts over three/HarborWorld). Every number is the spec's: the 340 ms clear
 * beat (220 ms flash, 60 ms collapse, 60 ms settle), the escalating celebrations, the 260 ms sea-foam
 * column, the 7.5%-cell hull dip (40 ms down, 180 ms back), high water's swell and amber glow, the
 * 0.70 s rescue, the 1.0 s endings, the Islander's paddle and Poko's cheers, Reduce Motion, and 0 px of
 * sideways shake everywhere. World 1 and Endless are switched on with this test's own set; the app
 * ships every world, Number Voyage and Endless on (CC1.17).
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, Vector3, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { defaultLook } from '../src/islander/look';
import { cargoLevel } from '../src/arcade/games/canoe-cargo/engine';
import { bundles, cargoDone, highWater, spawnRow, type CargoParcel, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { CLEAR_MS, COLLAPSE_MS, END_MS, FLASH_MS, RESCUE_MS, SPAWN_COL } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { CARGO_3D, cargo3DLevel, cargoScoredSeed, type Cargo3DLevel } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun, type CargoCue } from '../src/arcade/games/canoe-cargo/play/controller';
import { AMBER, BURST_DROPS, clearStage, DIP, hullDip, SETTLE_CELL, SPLASH_DROPS, WAKE_SECONDS } from '../src/arcade/games/canoe-cargo/play/effects';
import { CargoStage, settledCells, type CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import { cargoSounds, clearTone } from '../src/arcade/games/canoe-cargo/play/sounds';
import { HARBOR_ACTORS, screenToGrid, type HarborWorld } from '../src/arcade/games/canoe-cargo/three';
import { holdOf } from './helpers/cargo';

vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));

const ON = new Set(['w1', 'endless'] as const);
const W1 = (n: number) => cargo3DLevel(cargoLevel(`w1-${n}` as const), ON)!;
const PHONE: CargoView = { width: 390, height: 797, overlayTop: 48, mode: 'normal' };
const MS = 0.001;
const MAST = bundles.findIndex((b) => b.id === 'canoe-mast');

type Inside = {
  holdFrame: Mesh; holdBack: Mesh; holdInk: Mesh; highWater: Mesh; lanternGlow: Mesh; spotlight: Mesh; rescue: Mesh; dropColumn: Mesh;
  flash: { mesh: InstancedMesh }; spray: { mesh: InstancedMesh }; parcels: Record<string, { lit: { mesh: InstancedMesh } }>;
  amberMat: MeshBasicMaterial; flashMat: MeshBasicMaterial;
};
const inside = (w: HarborWorld) => w as unknown as Inside;

function round(level: Cargo3DLevel | 'endless' = 'endless', o: { best?: number | null; reduced?: boolean } = {}) {
  const run = new CargoRun(level, cargoScoredSeed(level, 9), false, o.best ?? null);
  const cues: CargoCue[] = [];
  run.configure({ active: true, helper: false, onCue: (c) => cues.push(c) });
  const stage = new CargoStage(defaultLook, 'sunhat');
  const reduced = o.reduced ?? false;
  const draw = () => stage.update(run, PHONE, reduced);
  /** Step `ms` whole milliseconds of play, drawing every one. */
  const ms = (n: number) => { for (let i = 0; i < n; i++) { run.step(MS); draw(); } };
  draw();
  return { run, stage, cues, draw, ms, f: () => stage.frame! };
}
/** A hold whose bottom `depth` rows are full but for the last column, with the Canoe Mast standing upright above that well. */
function mastOverWell(run: CargoRun, depth: number, extra: Partial<CargoState> = {}) {
  const board = holdOf(...Array(depth).fill('########.'));
  run.state = { ...run.state, board, high: highWater(board), piece: { ...run.state.piece, bundle: MAST, turn: 1 }, row: 0, col: 6, phase: 'play', ...extra };
}
const hardDrop = (run: CargoRun) => { run.touchBegin(); run.flick(); run.lift(); };
/** Screen point of a world point, through the real camera. */
function toScreen(world: HarborWorld, v: Vector3) {
  const f = world.framing, p = v.clone().project(world.camera);
  return { x: ((p.x + 1) / 2) * f.width, y: ((1 - p.y) / 2) * f.height };
}
const meshAt = (world: HarborWorld, mesh: Mesh) => { mesh.updateWorldMatrix(true, false); return toScreen(world, new Vector3().setFromMatrixPosition(mesh.matrixWorld)); };
/** Drawn grid row of each instance of a batch, through the real camera. */
function drawnRows(world: HarborWorld, mesh: InstancedMesh) {
  const out: { row: number; col: number }[] = [];
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < mesh.count; i++) {
    const m = new Matrix4();
    mesh.getMatrixAt(i, m);
    m.premultiply(mesh.matrixWorld);
    const p = toScreen(world, new Vector3().setFromMatrixPosition(m));
    out.push(screenToGrid(world.framing, p.x, p.y));
  }
  return out;
}
const allParcels = (world: HarborWorld) => Object.values(inside(world).parcels).reduce((n, b) => n + b.lit.mesh.count, 0);

describe('the exported switch', () => {
  it('ships with every world, Number Voyage and Endless on', () => {
    expect([...CARGO_3D]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
  });
});

describe('the 340 ms clear beat', () => {
  it('splits into a 220 ms gold sail-flash, a 60 ms smooth collapse and a 60 ms settle', () => {
    expect([FLASH_MS, COLLAPSE_MS, CLEAR_MS - FLASH_MS - COLLAPSE_MS, CLEAR_MS]).toEqual([220, 60, 60, 340]);
    expect([0, 219, 220, 279, 280, 339].map((b) => clearStage(b)?.stage)).toEqual(['flash', 'flash', 'collapse', 'collapse', 'settle', 'settle']);
    expect(clearStage(340)).toBeNull();
  });

  it('flashes the full rows gold, collapses the rows above smoothly, settles every parcel on its cell, and brings the next bundle at 340 ms', () => {
    const { run, stage, ms, f } = round();
    // A two-row well: the upright mast fills it, and its top two parcels stay above the rows it sends.
    mastOverWell(run, 2);
    hardDrop(run);
    stage.update(run, PHONE, false);
    expect(run.state.phase).toBe('clear');
    expect([...run.state.lastRows].sort()).toEqual([12, 13]);
    const settled = settledCells(run.state);
    // The flash: the full rows are drawn whole and the kept mast parcels stay where they landed, rows 10 and 11.
    ms(1);
    expect(f().flash!.rows).toEqual([12, 13]);
    expect(f().board).toHaveLength(settled.length + 18);
    expect(f().board.filter((c) => c.col === 8).map((c) => c.row).sort((a, b) => a - b)).toEqual([10, 11, 12, 13]);
    // The gold wave runs across each full row in its first 110 ms, then the whole row glows.
    const w = stage.world;
    expect(inside(w).flash.mesh.count).toBe(2);
    expect(f().flash!.sweep).toBeLessThan(0.05);
    ms(109);
    expect(f().flash!.sweep).toBe(1);
    const bands = drawnRows(w, inside(w).flash.mesh);
    // Each band starts at the hold's left wall and spans its row's full height (drawn centred on the row).
    expect(bands.map((b) => Math.round(b.row * 100) / 100).sort()).toEqual([12, 13]);
    for (const b of bands) expect(b.col).toBeCloseTo(-0.5, 2);
    ms(109);
    expect(run.state.beat).toBe(219);
    expect(f().flash).not.toBeNull();
    // The collapse: the flash is gone and the kept parcels slide down between their old and new rows.
    ms(31);
    expect(run.state.beat).toBe(250);
    expect(f().flash).toBeNull();
    expect(inside(w).flash.mesh.count).toBe(0);
    const sliding = f().board.filter((c) => c.col === 8).map((c) => c.row).sort((a, b) => a - b);
    expect(sliding).toHaveLength(2);
    expect(sliding[0]).toBeGreaterThan(10);
    expect(sliding[0]).toBeLessThan(12);
    expect(sliding[1] - sliding[0]).toBeCloseTo(1, 9);
    // The settle: every parcel exactly on the cell the rules have it.
    ms(50);
    expect(run.state.beat).toBe(300);
    expect(f().board).toEqual(settled);
    ms(39);
    expect(run.state.phase).toBe('clear');
    ms(1);
    expect(run.state.phase).toBe('play');
    expect(f().board).toEqual(settledCells(run.state));
    stage.dispose();
  });

  it('launches a loaded canoe for each row sent, gliding across the lagoon level with its row', () => {
    const { run, stage, ms, f } = round();
    mastOverWell(run, 2);
    hardDrop(run);
    stage.update(run, PHONE, false);
    expect(f().canoes!.map((c) => c.row).sort()).toEqual([12, 13]);
    const at = f().canoes!.map((c) => c.col!);
    ms(200);
    const later = f().canoes!.map((c) => c.col!);
    for (let i = 0; i < at.length; i++) expect(later[i]).toBeGreaterThan(at[i]);
    stage.dispose();
  });
});

describe('celebrations that grow with the rows sent', () => {
  it.each([1, 2, 3, 4])('celebrates %i row(s) with its own words, chord, glow, spotlight and spray, and never blocks play', (rows) => {
    const { run, stage, cues, ms, f } = round();
    mastOverWell(run, rows);
    hardDrop(run);
    stage.update(run, PHONE, false);
    const w = stage.world;
    const clear = cues.find((c) => c.kind === 'clear')!;
    expect(clear).toEqual({ kind: 'clear', rows, combo: 1 });
    expect(cargoSounds(clear)[0].tone).toBe(clearTone(rows));
    // One sailing canoe for each row, and the crisp gold wave on each.
    expect(f().canoes).toHaveLength(rows);
    ms(110);
    expect(inside(w).flash.mesh.count).toBe(rows);
    const callout = run.currentHud.callout;
    expect(callout?.text ?? null).toBe([null, 'Double Sail!', 'Triple Sail!', 'Full Voyage!'][rows - 1]);
    expect(f().lanternGlow! > 0).toBe(rows >= 3);
    expect(inside(w).lanternGlow.visible).toBe(rows >= 3);
    expect(f().spotlight! > 0).toBe(rows === 4);
    expect(inside(w).spotlight.visible).toBe(rows === 4);
    expect(f().spray).toHaveLength(rows === 4 ? BURST_DROPS : 0);
    expect(inside(w).spray.mesh.count).toBe(rows === 4 ? BURST_DROPS : 0);
    // Non-blocking: the next bundle comes at 340 ms and slides at once while the words still show.
    ms(CLEAR_MS - 110);
    expect(run.state.phase).toBe('play');
    const col = run.state.col;
    run.touchBegin(); run.slide(-1); run.lift();
    expect(run.state.col).toBe(col - 1);
    if (rows >= 2) expect(run.currentHud.callout?.text).toBe(callout!.text);
    stage.dispose();
  });

  it('shows "Streak ×N" and climbs the musical ladder for clears back to back', () => {
    const { run, stage, cues, ms } = round();
    const streaks: (number | null)[] = [], ladder: string[] = [];
    for (let i = 0; i < 3; i++) {
      mastOverWell(run, 1);
      hardDrop(run);
      streaks.push(run.currentHud.callout?.streak ?? null);
      const clear = cues.filter((c) => c.kind === 'clear').at(-1)!;
      ladder.push(...cargoSounds(clear).slice(1).map((t) => t.tone));
      ms(CLEAR_MS);
    }
    expect(streaks).toEqual([null, 2, 3]);
    expect(ladder).toEqual(['cargo-streak-1', 'cargo-streak-2']);
    stage.dispose();
  });
});

describe('the hard drop', () => {
  it('draws the 260 ms sunlit sea-foam column above the landed bundle', () => {
    const { run, stage, ms, f } = round();
    mastOverWell(run, 0);
    hardDrop(run);
    stage.update(run, PHONE, false);
    // The mast fell from rows 0..3 to rows 10..13: the foam runs from where it started down to its top.
    expect(f().dropColumn).toEqual({ col: 8, width: 1, fromRow: 0, toRow: 10 });
    expect(inside(stage.world).dropColumn.visible).toBe(true);
    ms(Math.round(WAKE_SECONDS * 1000) - 1);
    expect(f().dropColumn).not.toBeNull();
    ms(1);
    expect(f().dropColumn).toBeNull();
    expect(inside(stage.world).dropColumn.visible).toBe(false);
    stage.dispose();
  });

  it('dips the hull 7.5% of a cell, 40 ms down and 180 ms back, with 0 px of sideways movement and the cargo on its cells', () => {
    expect([DIP.cell, DIP.down, DIP.back]).toEqual([0.075, 0.04, 0.18]);
    expect(hullDip(0)).toBe(0);
    expect(hullDip(0.04)).toBeCloseTo(0.075, 12);
    expect(hullDip(0.22)).toBe(0);
    for (let t = 0; t <= 0.3; t += 0.001) expect(hullDip(t)).toBeLessThanOrEqual(0.075 + 1e-12);
    const { run, stage, ms, f } = round();
    const w = stage.world, cell = w.framing.cell;
    const rest = meshAt(w, inside(w).holdFrame), camera = [...w.camera.matrixWorld.elements];
    mastOverWell(run, 0);
    hardDrop(run);
    const dips: number[] = [];
    for (let i = 0; i < 260; i++) {
      ms(1);
      const at = meshAt(w, inside(w).holdFrame);
      // Never sideways, and the camera never moves.
      expect(at.x).toBe(rest.x);
      expect(inside(w).holdFrame.position.x).toBe(0);
      expect(w.camera.matrixWorld.elements).toEqual(camera);
      dips.push((at.y - rest.y) / cell);
      expect(f().hull).toBeCloseTo(hullDip((i + 1) / 1000), 9);
    }
    // Drawn on screen: 7.5% of a cell down at 40 ms, back to rest by 220 ms.
    expect(dips[39]).toBeCloseTo(0.075, 3);
    expect(Math.max(...dips)).toBeCloseTo(0.075, 3);
    expect(dips[219]).toBeCloseTo(0, 6);
    // The landed parcels never left their cells.
    for (const c of drawnRows(w, inside(w).parcels[run.state.board.find(Boolean)!.kind].lit.mesh)) expect(Math.abs(c.row - Math.round(c.row))).toBeLessThan(0.02);
    stage.dispose();
  });

  it('does not dip the hull for a bundle that lands by falling', () => {
    const { run, f, ms } = round();
    mastOverWell(run, 0, { row: 10 });
    const loads = run.state.loads;
    for (let i = 0; i < 3000 && run.state.loads === loads; i++) ms(1);
    expect(run.state.lastDrop).toBeNull();
    expect(f().hull).toBe(0);
  });
});

describe('high water', () => {
  /** A hold with one parcel in row 2: high water, and plenty of room below the bundle. */
  const high = (run: CargoRun) => {
    const board: (CargoParcel | null)[] = holdOf(); board[2 * 9] = { kind: 'fish', value: 1, stuck: false };
    run.state = { ...run.state, board, high: true };
  };
  it('sways the hull gently on the swell and breathes a warm amber glow along the top gunwale, never red and never dark', () => {
    const { run, stage, ms, f } = round();
    high(run);
    const w = stage.world, rest = meshAt(w, inside(w).holdFrame);
    const hulls: number[] = [], glows: number[] = [];
    for (let i = 0; i < 300; i++) {
      ms(10);
      expect(run.state.high).toBe(true);
      hulls.push(f().hull!);
      glows.push(inside(w).amberMat.opacity);
      expect(meshAt(w, inside(w).holdFrame).x).toBe(rest.x);
      expect(inside(w).highWater.visible).toBe(true);
    }
    expect(Math.max(...hulls) - Math.min(...hulls)).toBeGreaterThan(0.08);
    expect(Math.max(...hulls.map(Math.abs))).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(Math.min(...glows)).toBeGreaterThanOrEqual(AMBER.low - 1e-9);
    expect(Math.max(...glows)).toBeLessThanOrEqual(1);
    // Warm amber and gold only: red leads, but green stays well over half of it, so nothing reads as an alarm red.
    for (const hex of [HARBOR_ACTORS.highWater, HARBOR_ACTORS.highWaterCore]) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      // The hue of a colour whose red leads and blue trails, in degrees: amber and gold sit between 30 and 50.
      const hue = (60 * (g - b)) / (r - b);
      expect(r >= g && g >= b, hex).toBe(true);
      expect(hue, hex).toBeGreaterThanOrEqual(30);
      expect(hue, hex).toBeLessThanOrEqual(50);
    }
    stage.dispose();
  });
  it('holds the hull still and the amber gunwale line steady under Reduce Motion', () => {
    const { run, stage, ms, f } = round('endless', { reduced: true });
    high(run);
    for (let i = 0; i < 200; i++) {
      ms(10);
      expect(f().hull).toBe(0);
      expect(inside(stage.world).amberMat.opacity).toBe(1);
    }
    stage.dispose();
  });
});

/** A hold that fills on this drop: rows 2 to 13 full but for the last column, so no row sends. */
function nearlyFull(run: CargoRun, extra: Partial<CargoState> = {}) {
  const board = holdOf(...Array(12).fill('########.'));
  run.state = { ...run.state, board, high: true, piece: { ...run.state.piece, bundle: 3, turn: 0 }, row: spawnRow({ bundle: 3 }), col: SPAWN_COL, ...extra };
}

describe('Big Wave Rescue', () => {
  it('rocks the hull gently and splashes bright sea foam for 0.70 s, with 0 px of sideways shake', () => {
    const { run, stage, cues, ms, f } = round();
    nearlyFull(run);
    hardDrop(run);
    while (run.state.phase === 'breath') ms(1);
    expect(run.state.phase).toBe('rescue');
    expect(cues.filter((c) => c.kind === 'rescue')).toHaveLength(1);
    const w = stage.world, rest = meshAt(w, inside(w).holdBack);
    let rocked = 0, length = 0;
    while (run.state.phase === 'rescue') {
      expect(f().rescue).not.toBeNull();
      expect(inside(w).rescue.visible).toBe(true);
      expect(f().spray).toHaveLength(SPLASH_DROPS);
      expect(meshAt(w, inside(w).holdBack).x).toBe(rest.x);
      rocked = Math.max(rocked, Math.abs(f().hull!));
      ms(1);
      length++;
    }
    expect(length).toBe(RESCUE_MS);
    expect(rocked).toBeGreaterThan(0.03);
    expect(run.state.phase).toBe('wait');
    expect(f().rescue).toBeNull();
    expect(f().spray).toEqual([]);
    stage.dispose();
  });
});

describe('the 1.0 s endings', () => {
  it('sails out on a win: the Islander waves the paddle, Poko cheers, one more canoe sails, and the result comes after 1.0 s', () => {
    const { run, stage, cues, ms, f } = round(W1(1));
    mastOverWell(run, 1, { canoes: 3 });
    hardDrop(run);
    expect(run.state.phase).toBe('sail');
    expect(cues.filter((c) => c.kind === 'cheer')).toHaveLength(1);
    let length = 0;
    const rest = meshAt(stage.world, inside(stage.world).holdFrame);
    while (!cargoDone(run.state)) {
      ms(1);
      length++;
      expect(f().islander!.wave).toBe(1);
      expect(f().poko!.cheer).toBe(1);
      expect(meshAt(stage.world, inside(stage.world).holdFrame).x).toBe(rest.x);
    }
    expect(length).toBeGreaterThanOrEqual(900);
    expect(length).toBeLessThanOrEqual(1100);
    expect(length).toBe(END_MS);
    expect(stage.world.paddle.group.visible).toBe(true);
    expect(stage.world.pokoPose.wingR).toBeGreaterThan(1);
    stage.dispose();
  });

  it('lets the hull settle on the last heart, with Poko waving encouragingly, and the result after 1.0 s', () => {
    const { run, stage, ms, f } = round();
    nearlyFull(run, { hearts: 1, rescues: 2 });
    hardDrop(run);
    while (run.state.phase === 'breath') ms(1);
    expect(run.state.phase).toBe('settle');
    let length = 0;
    const rest = meshAt(stage.world, inside(stage.world).holdFrame);
    while (!cargoDone(run.state)) {
      ms(1);
      length++;
      expect(f().poko!.wave).toBe(1);
      expect(meshAt(stage.world, inside(stage.world).holdFrame).x).toBe(rest.x);
    }
    expect(length).toBe(END_MS);
    expect(f().hull).toBeCloseTo(SETTLE_CELL, 9);
    expect(stage.world.pokoPose.wingR).toBeGreaterThan(1.5);
    expect(stage.world.pokoPose.wingL).toBeCloseTo(-0.25, 9);
    stage.dispose();
  });
});

describe('the Islander and Poko', () => {
  it('waves the paddle when rows sail, and Poko cheers only for two or more rows in a level round', () => {
    const { run, stage, cues, ms, f } = round(W1(8));
    mastOverWell(run, 1);
    hardDrop(run);
    ms(150);
    expect(f().islander!.wave).toBe(1);
    expect(stage.world.paddle.group.visible).toBe(true);
    expect(cues.some((c) => c.kind === 'cheer')).toBe(false);
    expect(f().poko!.cheer).toBe(0);
    ms(1500);
    expect(f().islander!.wave).toBe(0);
    mastOverWell(run, 2);
    hardDrop(run);
    expect(cues.filter((c) => c.kind === 'cheer')).toHaveLength(1);
    ms(150);
    expect(f().poko!.cheer).toBe(1);
    expect(stage.world.pokoPose.wingL).toBeLessThan(-1);
    stage.dispose();
  });

  it('cheers every 10 rows in Free Play', () => {
    const { run, cues, ms } = round();
    const cheers: number[] = [];
    for (let i = 0; i < 21; i++) {
      mastOverWell(run, 1);
      hardDrop(run);
      if (cues.at(-1)?.kind === 'cheer') cheers.push(run.state.lines);
      ms(CLEAR_MS);
    }
    expect(cheers).toEqual([10, 20]);
  });

  it('cheers once when Free Play passes the chosen name\'s best, and not at all when that name has none', () => {
    for (const best of [100, null]) {
      const { run, cues } = round('endless', { best });
      mastOverWell(run, 1);
      hardDrop(run);
      expect(cues.some((c) => c.kind === 'passed-best')).toBe(best !== null);
      expect(cues.filter((c) => c.kind === 'cheer')).toHaveLength(best !== null ? 1 : 0);
    }
  });

  it('hears every cue of one frame: a hard drop sending two rows that also passes the best plays the thud, the chord and one cheer', () => {
    const { run, cues } = round('endless', { best: 100 });
    mastOverWell(run, 2, { lines: 8 });
    hardDrop(run);
    // Two rows, the tenth row and the best all at once: one cheer, never two.
    expect(cues.map((c) => c.kind)).toEqual(['lock', 'clear', 'passed-best', 'cheer']);
    expect(cues.flatMap(cargoSounds).map((t) => t.tone)).toEqual(['cargo-drop', 'cargo-clear-2', 'cargo-cheer']);
  });
});

describe('Reduce Motion', () => {
  it('removes the hull dip, the sea-foam column and the spray burst, and keeps the 340 ms clear, the canoes and the steady lantern light', () => {
    const still = round('endless', { reduced: true }), moving = round('endless');
    for (const r of [still, moving]) { mastOverWell(r.run, 4); hardDrop(r.run); }
    const beats: [string | null, string | null][] = [];
    for (let i = 0; i < CLEAR_MS; i++) {
      still.ms(1); moving.ms(1);
      expect(still.f().hull).toBe(0);
      expect(still.f().dropColumn).toBeNull();
      expect(still.f().spray).toEqual([]);
      // The clear beat draws the same hold on the same millisecond either way.
      expect(still.f().board).toEqual(moving.f().board);
      expect(!!still.f().flash).toBe(!!moving.f().flash);
      beats.push([clearStage(still.run.state.beat)?.stage ?? null, clearStage(moving.run.state.beat)?.stage ?? null]);
    }
    expect(beats.every(([a, b]) => a === b)).toBe(true);
    expect(moving.f().spray!.length).toBeGreaterThan(0);
    expect(still.run.state.phase).toBe('play');
    expect(still.f().canoes).toHaveLength(4);
    expect(still.f().spotlight).toBeGreaterThan(0);
    expect(still.f().landing!.length).toBeGreaterThan(0);
    still.stage.dispose(); moving.stage.dispose();
  });

  it('keeps the rescue foam but stills the rock and the splash spray', () => {
    const { run, stage, ms, f } = round('endless', { reduced: true });
    nearlyFull(run);
    hardDrop(run);
    while (run.state.phase === 'breath') ms(1);
    while (run.state.phase === 'rescue') {
      expect(f().rescue).not.toBeNull();
      expect(f().hull).toBe(0);
      expect(f().spray).toEqual([]);
      ms(1);
    }
    stage.dispose();
  });
});

describe('the frame budget with every effect on', () => {
  it('stays within 120 draw calls and 120,000 triangles at a Full Voyage on a high-water hold', () => {
    const { run, stage, ms } = round();
    mastOverWell(run, 4);
    run.state = { ...run.state, board: run.state.board.map((p, i) => p ?? (i >= 9 * 4 && i % 9 !== 8 ? { kind: 'fish', value: 1, stuck: false } : null)) };
    run.state = { ...run.state, high: highWater(run.state.board) };
    hardDrop(run);
    ms(60);
    const f = stage.frame!;
    expect(f.flash && f.lanternGlow! > 0 && f.spotlight! > 0 && f.spray!.length > 0).toBeTruthy();
    const st = stage.world.measureFrameStats();
    expect(st.drawCalls).toBeLessThanOrEqual(120);
    expect(st.triangles).toBeLessThanOrEqual(120_000);
    expect(allParcels(stage.world)).toBeGreaterThan(60);
    stage.dispose();
  });
});
