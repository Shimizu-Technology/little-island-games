import { describe, expect, it, vi } from 'vitest';
import { Box3, Vector3, type BufferGeometry } from 'three';
import {
  bambooRaft,
  borderBoulder,
  borderHibiscus,
  borderPalm,
  CAR_PALETTES,
  coconutPalm,
  collectibleShell,
  crossingLight,
  hafaAdaiBus,
  hibiscusBush,
  islandBoulder,
  islandCanoe,
  islandCar,
  islandTram,
  lagoonLog,
  latteStone,
  PIECE_LENGTHS,
  seaTurtle,
  tramCar,
  tramKerbLights,
} from '../src/arcade/games/crab-crossing/three/pieces';

function measure(geo: BufferGeometry): { x: number; y: number; z: number; verts: number } {
  geo.computeBoundingBox();
  const box = geo.boundingBox ?? new Box3();
  const size = new Vector3();
  box.getSize(size);
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  expect(pos).toBeDefined();
  expect(col).toBeDefined();
  expect(pos.count).toBeGreaterThan(12);
  for (let i = 0; i < pos.array.length; i++) {
    expect(Number.isFinite(pos.array[i])).toBe(true);
  }
  return { x: size.x, y: size.y, z: size.z, verts: pos.count };
}

describe('Crab Crossing 3D world pieces', () => {
  it('builds every moving piece within the shared contract lengths (never longer, up to 0.3 shorter) and 1 row deep', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const movingCases: { name: string; geo: BufferGeometry; nominal: number }[] = [
      ...CAR_PALETTES.map((_, i) => ({ name: `car-${i}`, geo: islandCar(i), nominal: PIECE_LENGTHS.car })),
      { name: 'hafa-adai-bus', geo: hafaAdaiBus(), nominal: PIECE_LENGTHS.bus },
      { name: 'tram-car', geo: tramCar(), nominal: PIECE_LENGTHS.tramCar },
      { name: 'tram-3-cars', geo: islandTram(), nominal: PIECE_LENGTHS.tram },
      { name: 'raft', geo: bambooRaft(), nominal: PIECE_LENGTHS.raft },
      { name: 'log-3', geo: lagoonLog(3), nominal: PIECE_LENGTHS.log3 },
      { name: 'log-4', geo: lagoonLog(4), nominal: PIECE_LENGTHS.log4 },
      { name: 'canoe', geo: islandCanoe(), nominal: PIECE_LENGTHS.canoe },
    ];

    for (const c of movingCases) {
      const m = measure(c.geo);
      expect(m.x, `${c.name} length >= nominal - 0.3`).toBeGreaterThanOrEqual(c.nominal - 0.3);
      expect(m.x, `${c.name} length <= nominal`).toBeLessThanOrEqual(c.nominal + 1e-4);
      expect(m.z, `${c.name} depth <= 1 row`).toBeLessThanOrEqual(1.0);
      expect(m.z, `${c.name} depth > 0.3`).toBeGreaterThan(0.3);
      expect(m.y, `${c.name} positive height`).toBeGreaterThan(0.1);
      c.geo.dispose();
    }

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('sizes every static prop, collectible, kerb stud and border scenery piece cleanly inside a single square', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const cl = crossingLight();
    const kerb = tramKerbLights();

    const staticCases: { name: string; geo: BufferGeometry }[] = [
      { name: 'shell', geo: collectibleShell() },
      { name: 'palm', geo: coconutPalm() },
      { name: 'hibiscus', geo: hibiscusBush() },
      { name: 'boulder', geo: islandBoulder() },
      { name: 'border-palm', geo: borderPalm() },
      { name: 'border-hibiscus', geo: borderHibiscus() },
      { name: 'border-boulder', geo: borderBoulder() },
      { name: 'latte-stone', geo: latteStone() },
      { name: 'sea-turtle', geo: seaTurtle() },
      { name: 'crossing-light-post', geo: cl.post },
    ];

    const signatures = new Set<string>();
    for (const c of staticCases) {
      const m = measure(c.geo);
      expect(m.x, `${c.name} width <= 1 square`).toBeLessThanOrEqual(1.0);
      expect(m.z, `${c.name} depth <= 1 square`).toBeLessThanOrEqual(1.0);
      expect(m.y, `${c.name} positive height`).toBeGreaterThan(0.1);
      signatures.add(`${m.verts}:${m.x.toFixed(3)}:${m.y.toFixed(3)}`);
      c.geo.dispose();
    }
    for (const lamp of [cl.lampLeft, cl.lampRight, cl.lampLeftOff, cl.lampRightOff]) {
      const m = measure(lamp);
      expect(m.x).toBeLessThan(0.3);
      lamp.dispose();
    }
    // Kerb warning studs must be low & flat so they never look like obstacles or hide the Islander.
    for (const [label, stud] of [['off', kerb.off], ['red', kerb.red], ['amber', kerb.amber]] as const) {
      const m = measure(stud);
      expect(m.x, `kerb ${label} width`).toBeLessThan(0.35);
      expect(m.z, `kerb ${label} depth`).toBeLessThan(0.15);
      expect(m.y, `kerb ${label} low flat height`).toBeLessThan(0.08);
      stud.dispose();
    }

    // Every piece is a distinct original model.
    expect(signatures.size).toBe(staticCases.length);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
