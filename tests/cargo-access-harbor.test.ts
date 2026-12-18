/**
 * CC1.15 (#263): the cargo stays high-contrast in every harbor a round can show, under every Home sky
 * and weather, measured over every combination rather than a sample: the six worlds, Free Play halfway
 * through each of its harbor eases (and a quarter and three quarters in), and Number Voyage (in its own
 * harbor, with numbers). For each, every parcel kind, the stuck crates, the lantern landing light, the
 * number badges and their numerals are measured on the real `HarborWorld`, lit by that sky, against
 * both tones of the hold's back planks. The lowest value of each is printed for the PR, and each must
 * keep its floor. Worlds are drawn straight through `HarborWorld`; the exported CARGO_3D stays empty.
 */
import { describe, expect, it, vi } from 'vitest';
import type { InstancedMesh, Material, MeshBasicMaterial, Mesh } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import { cargoKinds, type CargoKind } from '../src/arcade/games/canoe-cargo/engine';
import { harborWorldOf } from '../src/arcade/games/canoe-cargo/play/scenery';
import { COMMODITY_COLOURS, HARBOR_ACTORS, HARBOR_WORLDS, HarborWorld, HOLD_COLS, HOLD_ROWS, type HarborCell, type HarborScenery } from '../src/arcade/games/canoe-cargo/three';
import { contrast, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { DEVICES, frame, visibleTones } from './helpers/cargo-harbor';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

type Batch = { mesh: InstancedMesh };
type Inside = {
  holdBack: Mesh; badges: Batch; digits: Batch[]; lantern: Batch; lanternMat: Material;
  parcels: Record<CargoKind, { lit: Batch; ink: Batch }>; stuck: { lit: Batch; ink: Batch };
};
const inside = (w: HarborWorld) => w as unknown as Inside;
/** Each distinct vertex colour of an instanced model. */
const coloursOf = (mesh: InstancedMesh): Rgb[] => {
  const c = mesh.geometry.getAttribute('color'), seen = new Map<string, Rgb>();
  for (let i = 0; i < c.count; i++) { const t: Rgb = [c.getX(i), c.getY(i), c.getZ(i)]; seen.set(t.map(v => v.toFixed(4)).join(), t); }
  return [...seen.values()];
};
/** A full hold: numbered parcels of every kind, with a bottom row of numbered stuck crates. */
function hold(): HarborCell[] {
  const out: HarborCell[] = [];
  for (let row = 0; row < HOLD_ROWS; row++) {
    for (let col = 0; col < HOLD_COLS; col++) {
      out.push(row === HOLD_ROWS - 1 ? { row, col, kind: 'crate', value: 1 + (col % 3), stuck: true } as HarborCell : { row, col, kind: cargoKinds[(row + col) % 4], value: 1 + ((row * 2 + col) % 3) });
    }
  }
  return out;
}

type Where = { name: string; scenery: HarborScenery; mode: 'normal' | 'endless' | 'number-voyage' };
const EASE_STEPS = [0.25, 0.5, 0.75];
/** Every harbor a round can show: each world, every Free Play ease part of the way through, and Number Voyage. */
const PLACES: Where[] = [
  ...HARBOR_WORLDS.map((w) => ({ name: w, scenery: { from: w, to: w, t: 0 }, mode: 'normal' as const })),
  ...HARBOR_WORLDS.flatMap((from, i) => EASE_STEPS.map((t) => {
    const to = HARBOR_WORLDS[(i + 1) % HARBOR_WORLDS.length];
    return { name: `endless ${from}>${to}@${t}`, scenery: { from, to, t }, mode: 'endless' as const };
  })),
  { name: 'number voyage', scenery: { from: harborWorldOf('learn'), to: harborWorldOf('learn'), t: 0 }, mode: 'number-voyage' },
];

/** The floors measured, each the lowest over every combination. */
type Floors = Record<string, number>;
const keep = (floors: Floors, key: string, value: number) => { floors[key] = Math.min(floors[key] ?? Infinity, value); };

describe('high contrast under every Home sky and weather, in every harbor a round can show', () => {
  it('keeps parcels, stuck crates, numbers and the lantern landing light high-contrast in every combination', () => {
    const floors: Floors = {};
    let combinations = 0;
    for (const place of PLACES) {
      const world = new HarborWorld(defaultLook, { world: place.scenery.from, worlds: [place.scenery.from, place.scenery.to] });
      const w = inside(world);
      const parcelTones = Object.fromEntries(cargoKinds.map((k) => [k, visibleTones(w.parcels[k].lit.mesh.geometry)[0].rgb])) as Record<CargoKind, Rgb>;
      const stuckTone = visibleTones(w.stuck.lit.mesh.geometry)[0].rgb;
      const planks = visibleTones(w.holdBack.geometry).map((t) => t.rgb);
      const lanterns = visibleTones(w.lantern.mesh.geometry).map((t) => t.rgb);
      const opacity = (w.lanternMat as MeshBasicMaterial).opacity;
      for (const timeOfDay of timesOfDay) {
        for (const weather of weatherKinds) {
          const atmosphere: Atmosphere = { timeOfDay, weather };
          world.update(frame(DEVICES[1], { atmosphere, scenery: place.scenery, board: hold(), landing: [{ row: 4, col: 4 }], mode: place.mode }));
          combinations++;
          const light = lightOn(world.scene, [0, 0, 1]);
          const ink = rgb(`#${world.materials.ink.color.getHexString()}`);
          const tag = `${place.name} ${timeOfDay}/${weather}`;
          for (const plank of planks) {
            const panel = lit(plank, light);
            for (const kind of cargoKinds) {
              const c = contrast(lit(parcelTones[kind], light), panel);
              keep(floors, 'parcel on hold', c);
              expect(c, `${tag} ${kind}`).toBeGreaterThanOrEqual(3);
            }
            const stuck = contrast(lit(stuckTone, light), panel);
            keep(floors, 'stuck crate on hold', stuck);
            expect(stuck, `${tag} stuck`).toBeGreaterThanOrEqual(3);
            for (const t of lanterns) {
              const c = contrast(laid(t, panel, opacity), panel);
              keep(floors, 'lantern landing light on hold', c);
              expect(c, `${tag} lantern`).toBeGreaterThanOrEqual(4.5);
            }
          }
          for (const kind of cargoKinds) {
            const c = contrast(lit(parcelTones[kind], light), ink);
            keep(floors, 'parcel against its ink outline', c);
            expect(c, `${tag} ${kind} ink`).toBeGreaterThanOrEqual(3);
          }
          if (place.mode !== 'number-voyage') {
            // Numbers are Number Voyage's alone; every other mode draws none.
            expect(w.badges.mesh.count, tag).toBe(0);
            continue;
          }
          // The badges and numerals glow unlit, so the sky never dims them.
          expect(w.badges.mesh.count, tag).toBeGreaterThan(0);
          expect(w.badges.mesh.material, tag).toBe(world.materials.glow);
          const [disc, rim] = coloursOf(w.badges.mesh);
          for (const d of w.digits) for (const tone of coloursOf(d.mesh)) {
            const c = contrast(tone, disc);
            keep(floors, 'numeral on its badge', c);
            expect(c, `${tag} numeral`).toBeGreaterThanOrEqual(4.5);
          }
          for (const plank of planks) keep(floors, 'badge disc on hold', contrast(disc, lit(plank, light)));
          for (const kind of cargoKinds) {
            const c = COMMODITY_COLOURS[kind];
            keep(floors, 'badge rim on parcel', contrast(rim, lit(c.body, light)));
            for (const tone of [c.body, c.light, c.dark, c.accent]) keep(floors, 'badge (rim or disc) on any parcel tone', Math.max(contrast(rim, lit(tone, light)), contrast(disc, lit(tone, light))));
          }
          for (const tone of [HARBOR_ACTORS.driftwood, HARBOR_ACTORS.driftwoodLight, HARBOR_ACTORS.driftwoodDark, HARBOR_ACTORS.rope]) {
            keep(floors, 'badge (rim or disc) on any stuck-crate tone', Math.max(contrast(rim, lit(tone, light)), contrast(disc, lit(tone, light))));
          }
        }
      }
      world.dispose();
    }
    // 6 worlds, 18 Free Play ease points and Number Voyage, each under 3 skies and 5 weathers.
    expect(combinations).toBe(PLACES.length * timesOfDay.length * weatherKinds.length);
    expect(combinations).toBe(375);
    const rounded = Object.fromEntries(Object.entries(floors).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    console.log(`contrast floors over all ${combinations} combinations:`, rounded);
    expect(floors['badge disc on hold']).toBeGreaterThanOrEqual(3);
    expect(floors['badge rim on parcel']).toBeGreaterThanOrEqual(3);
    expect(floors['badge (rim or disc) on any parcel tone']).toBeGreaterThanOrEqual(3);
    expect(floors['badge (rim or disc) on any stuck-crate tone']).toBeGreaterThanOrEqual(3);
    expect(contrast(rgb(HARBOR_ACTORS.badgeDigit), rgb(HARBOR_ACTORS.badge))).toBeGreaterThanOrEqual(7);
  });
});
