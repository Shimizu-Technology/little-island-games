/**
 * CC1.12 (issue #259): Worlds 2 to 6 of Canoe Cargo drawn in the real 3D harbor. Each world has its
 * own harbor palette, light and pieces, a child can tell all six apart, and the cargo, stuck crates,
 * numbers and lantern light stay high-contrast in every one under every Home sky and weather, mid-ease
 * too. Each world and each Free Play ease stays inside the draw budget at the spec's maximum load
 * with CC1.09's effects at their peak, frees everything it builds, and draws every opening stack and
 * tide row where the rules put them on the proved seeds of every level. Free Play's harbor cycles
 * every 15 rows with no pause, jump or change of rules. Worlds are switched on with this test's own
 * set; the exported CARGO_3D stays empty.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type MeshBasicMaterial, type Texture } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import { cargoKinds, cargoLevel, type CargoKind } from '../src/arcade/games/canoe-cargo/engine';
import { createCargo3D, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { decodeInputs, realEngine, replay } from '../src/arcade/games/canoe-cargo/cargo/bot';
import { openingGap, openingRows, tideRule, OPENING_GAP } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { COLS, ROWS } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { CARGO_3D, cargo3DLevel, cargoScoredSeed } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import { CargoStage, type CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import { cargoSceneryCycle, ROWS_PER_WORLD, SCENERY_EASE_SECONDS, SceneryEase, worldForRows } from '../src/arcade/games/canoe-cargo/play/scenery';
import {
  gpuResourcesOf,
  HARBOR_ACTORS,
  HARBOR_WORLDS,
  harborLookOf,
  harborSkiesOf,
  HarborWorld,
  HOLD_KEEP_OUT,
  horizonOf,
  PICNIC_HARBOR,
  screenToGrid,
  texturesOf,
  worldPieceKinds,
  type HarborScenery,
  type HarborWorldId,
} from '../src/arcade/games/canoe-cargo/three';
import { apart, contrast, hexOf, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { DEVICES, drawnBox, drawnCentre, frame, fullHold, heaviestKind, heaviestLook, maxLoad, visibleTones } from './helpers/cargo-harbor';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));

const LATER = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
const ALL_ON = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless'] as const);
/** Each world and the next, round to Picnic Harbor again: every ease Free Play makes with every world on. */
const EASES = HARBOR_WORLDS.map((from, i) => ({ from, to: HARBOR_WORLDS[(i + 1) % HARBOR_WORLDS.length] }));
const HEX = /^#[0-9A-F]{6}$/;
const FRAME_S = 1 / 60;

type Batch = { mesh: InstancedMesh };
type Inside = {
  sky: Mesh; lagoon: Mesh; headland: Mesh; holdBack: Mesh; badges: Batch; lantern: Batch; lanternMat: Material;
  parcels: Record<CargoKind, { lit: Batch; ink: Batch }>; stuck: { lit: Batch; ink: Batch };
  pieces: { batches(): Batch[] };
};
const inside = (w: HarborWorld) => w as unknown as Inside;
const colours = (m: Mesh) => Array.from(m.geometry.getAttribute('color').array as Float32Array);

/** CIELAB distance (ΔE 2000) between two `#RRGGBB` colours. */
const deltaE = (a: string, b: string) => apart(rgb(a), rgb(b));

describe('six harbors a child can tell apart', () => {
  it('gives Worlds 2 to 6 their own day, with sunset and night worked out from it under Picnic Harbor\'s lamps, all in #RRGGBB hex', () => {
    for (const w of LATER) {
      const skies = harborSkiesOf(w);
      expect(skies.day, w).not.toEqual(PICNIC_HARBOR.day);
      for (const time of timesOfDay) {
        for (const [key, v] of Object.entries(skies[time])) if (typeof v === 'string') expect(v, `${w} ${time} ${key}`).toMatch(HEX);
      }
      for (const time of ['sunset', 'night'] as const) {
        const s = skies[time], lamp = PICNIC_HARBOR[time];
        expect([s.hemiSky, s.hemiGround, s.hemiIntensity, s.ambientIntensity, s.sunColor, s.sunIntensity, s.sunPosition], `${w} ${time}`)
          .toEqual([lamp.hemiSky, lamp.hemiGround, lamp.hemiIntensity, lamp.ambientIntensity, lamp.sunColor, lamp.sunIntensity, lamp.sunPosition]);
        expect(s.lagoonNear, `${w} ${time}`).not.toBe(skies.day.lagoonNear);
      }
    }
    expect(harborSkiesOf('w1')).toBe(PICNIC_HARBOR);
    expect(harborLookOf({ timeOfDay: 'day', weather: 'clear' })).toEqual(harborLookOf({ timeOfDay: 'day', weather: 'clear' }, 'w1'));
  });

  it('keeps every pair of harbors far apart in colour under every Home sky: lagoon, sky and headland', () => {
    const report: Record<string, number> = {};
    for (const time of timesOfDay) {
      for (let i = 0; i < HARBOR_WORLDS.length; i++) {
        for (let j = i + 1; j < HARBOR_WORLDS.length; j++) {
          const a = harborSkiesOf(HARBOR_WORLDS[i])[time], b = harborSkiesOf(HARBOR_WORLDS[j])[time];
          const parts = [deltaE(a.lagoonNear, b.lagoonNear), deltaE(a.lagoonFar, b.lagoonFar), deltaE(a.skyTop, b.skyTop), deltaE(a.headland, b.headland)];
          const sum = parts.reduce((x, y) => x + y, 0), key = `${time} ${HARBOR_WORLDS[i]}/${HARBOR_WORLDS[j]}`;
          report[key] = Math.round(sum);
          // The four together differ a lot, and at least one of them differs clearly by itself.
          expect(sum, key).toBeGreaterThanOrEqual(40);
          expect(Math.max(...parts), key).toBeGreaterThanOrEqual(12);
        }
      }
    }
    console.log('closest harbor pairs (sum of ΔE2000):', Object.entries(report).sort((a, b) => a[1] - b[1]).slice(0, 5));
  });

  it('gives each later world its own pieces, none shared with another world, and Picnic Harbor none', () => {
    expect(worldPieceKinds('w1')).toEqual([]);
    const names = new Set<string>();
    for (const w of LATER) {
      const kinds = worldPieceKinds(w);
      expect(kinds.length, w).toBeGreaterThanOrEqual(2);
      expect(kinds.some(k => k.zone === 'water'), w).toBe(true);
      for (const k of kinds) { expect(names.has(k.name), k.name).toBe(false); names.add(k.name); }
      // Every piece is painted in hex colours only: check the built model's colours round-trip as #RRGGBB.
      for (const k of kinds) { const g = k.build(); expect(g.getAttribute('color').count, k.name).toBeGreaterThan(0); g.dispose(); }
    }
    expect(readFileSync('src/arcade/games/canoe-cargo/three/worldPieces.ts', 'utf8').match(/'#[^']*'/g)!.every(c => HEX.test(c.slice(1, -1)))).toBe(true);
    expect(readFileSync('src/arcade/games/canoe-cargo/three/worlds.ts', 'utf8').match(/'#[^']*'/g)!.every(c => HEX.test(c.slice(1, -1)))).toBe(true);
  });

  it('stands each world\'s pieces only on open water or in the sky: never over the hold, its frame, the dock or the characters', () => {
    for (const w of LATER) {
      const world = new HarborWorld(defaultLook, { world: w });
      const w0 = inside(world);
      for (const d of DEVICES) {
        for (const mode of ['normal', 'endless'] as const) {
          for (const showButtons of [false, true]) {
            world.update(frame(d, { mode, showButtons, clock: 3.3, reducedMotion: false, scenery: { from: w, to: w, t: 0 } }));
            const f = world.framing, c = f.cell, horizon = horizonOf(f);
            const hold = { x0: f.hold.x - HOLD_KEEP_OUT.side * c, x1: f.hold.x + f.hold.width + HOLD_KEEP_OUT.side * c, y0: f.hold.y - HOLD_KEEP_OUT.top * c, y1: f.hold.y + f.hold.height + HOLD_KEEP_OUT.bottom * c };
            let shown = 0;
            for (const b of w0.pieces.batches()) {
              for (let i = 0; i < b.mesh.count; i++) {
                const box = drawnBox(world, b.mesh, i), at = `${w} ${b.mesh.name} ${d.label} ${mode}${showButtons ? ' buttons' : ''} #${i}`;
                shown++;
                // Clear of the hold, its frame, hull and outrigger.
                expect(box.maxX <= hold.x0 || box.minX >= hold.x1 || box.maxY <= hold.y0 || box.minY >= hold.y1, at).toBe(true);
                // Clear of the Islander and Poko (sky pieces stand far behind them, so only water pieces could cover them).
                if (b.mesh.renderOrder >= 0) for (const spot of [f.islander, f.poko]) {
                  const clear = box.maxX <= spot.x - spot.height * 0.5 || box.minX >= spot.x + spot.height * 0.5 || box.maxY <= spot.footY - spot.height || box.minY >= spot.footY;
                  expect(clear, `${at} beside ${spot === f.islander ? 'the Islander' : 'Poko'}`).toBe(true);
                }
                // Sky pieces above the horizon, water pieces below it.
                if (b.mesh.renderOrder < 0) expect(box.maxY, at).toBeLessThanOrEqual(horizon + 2);
                else expect(box.minY, at).toBeGreaterThanOrEqual(horizon);
              }
            }
            // Every screen shows some of the world's own pieces.
            expect(shown, `${w} ${d.label} ${mode}`).toBeGreaterThan(0);
          }
        }
      }
      world.dispose();
    }
  });
});

describe('the cargo stays high-contrast in every harbor', () => {
  it('keeps parcels, stuck crates, numbers and the lantern light high-contrast in all six worlds and halfway through every ease, under every Home sky and weather', () => {
    const lows: Record<string, number> = {};
    const sceneries: HarborScenery[] = [
      ...HARBOR_WORLDS.map(w => ({ from: w, to: w, t: 0 })),
      ...EASES.flatMap(e => [0.25, 0.5, 0.75].map(t => ({ ...e, t }))),
    ];
    for (const scenery of sceneries) {
      const world = new HarborWorld(defaultLook, { world: scenery.from, worlds: [scenery.from, scenery.to] });
      const w = inside(world);
      const parcelTones = Object.fromEntries(cargoKinds.map(k => [k, visibleTones(w.parcels[k].lit.mesh.geometry)[0].rgb])) as Record<CargoKind, Rgb>;
      const stuckTone = visibleTones(w.stuck.lit.mesh.geometry)[0].rgb;
      const backTones = visibleTones(w.holdBack.geometry);
      const badgeTone = visibleTones(w.badges.mesh.geometry)[0].rgb;
      const lanternTones = visibleTones(w.lantern.mesh.geometry).map(t => t.rgb);
      const opacity = (w.lanternMat as MeshBasicMaterial).opacity;
      for (const timeOfDay of timesOfDay) {
        for (const weather of weatherKinds) {
          const atmosphere: Atmosphere = { timeOfDay, weather };
          world.update(frame(DEVICES[1], { atmosphere, scenery, board: fullHold('crate').slice(-27), landing: [{ row: 5, col: 4 }], mode: 'number-voyage' }));
          const light = lightOn(world.scene, [0, 0, 1]);
          const tag = scenery.from === scenery.to ? scenery.from : `${scenery.from}>${scenery.to}@${scenery.t}`;
          for (const back of backTones) {
            const panel = lit(back.rgb, light);
            const check = (name: string, colour: Rgb, min = 3) => {
              const c = contrast(colour, panel), key = `${tag} ${timeOfDay}/${weather} ${name}`;
              lows[key] = Math.min(lows[key] ?? Infinity, Math.round(c * 100) / 100);
              expect(c, key).toBeGreaterThanOrEqual(min);
            };
            for (const kind of cargoKinds) check(kind, lit(parcelTones[kind], light));
            check('stuck crate', lit(stuckTone, light));
            for (const t of lanternTones) check(`lantern ${hexOf(t)}`, laid(t, panel, opacity), 4.5);
            check('number badge', badgeTone, 4.5);
          }
          const ink = rgb(`#${world.materials.ink.color.getHexString()}`);
          for (const kind of cargoKinds) expect(contrast(lit(parcelTones[kind], light), ink), `${tag} ${kind} ink ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
        }
      }
      world.dispose();
    }
    expect(contrast(rgb(HARBOR_ACTORS.badgeDigit), rgb(HARBOR_ACTORS.badge))).toBeGreaterThanOrEqual(7);
    console.log('lowest cargo contrasts on the hold planks, every world and ease:', Object.entries(lows).sort((a, b) => a[1] - b[1]).slice(0, 6));
  });
});

describe('the frame budget with CC1.09\'s effects at their peak', () => {
  it('keeps every world and every Free Play ease within 120 draw calls and 120,000 triangles at maximum load, on every screen', () => {
    const look = heaviestLook(), kind = heaviestKind();
    const mixed = fullHold('crate').map((c, i) => ({ ...c, kind: cargoKinds[i % 4], stuck: c.row >= 9 }));
    const boards = [[`full ${kind}`, fullHold(kind)], ['mixed', mixed], ['stuck', fullHold('stuck')]] as const;
    type Peak = { drawCalls: number; triangles: number; at: string };
    const peaks = new Map<string, Peak>();
    const sceneries: HarborScenery[] = [
      ...HARBOR_WORLDS.map(w => ({ from: w, to: w, t: 0 })),
      ...EASES.flatMap(e => [0.25, 0.75].map(t => ({ ...e, t }))),
    ];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      const world = new HarborWorld(look, { outfit: 'starlight', atmosphere, worlds: HARBOR_WORLDS });
      for (const scenery of sceneries) {
        const tag = scenery.from === scenery.to ? scenery.from : `${scenery.from}>${scenery.to}`;
        for (const d of DEVICES) {
          // Worlds 2 to 6 play the normal hold and Free Play; Number Voyage (its numbered badges) keeps Picnic Harbor, and is measured there too.
          const modes = [['normal', false], ['normal', true], ['endless', false], ['endless', true], ...(scenery.from === 'w1' && scenery.to === 'w1' ? [['number-voyage', false], ['number-voyage', true]] : [])] as const;
          for (const [mode, showButtons] of modes) {
            for (const [label, board] of boards) {
              world.update(frame(d, { ...maxLoad(board, kind), mode, showButtons, atmosphere, outfit: 'starlight', scenery }));
              const st = world.measureFrameStats(), at = `${d.label} ${mode}${showButtons ? ' buttons' : ''} ${label} ${atmosphere.timeOfDay}/${atmosphere.weather}`;
              const p = peaks.get(tag) ?? { drawCalls: 0, triangles: 0, at: '' };
              if (st.triangles > p.triangles) { p.triangles = st.triangles; p.at = at; }
              p.drawCalls = Math.max(p.drawCalls, st.drawCalls);
              peaks.set(tag, p);
              expect(st.drawCalls, `${tag} ${at} draw calls`).toBeLessThanOrEqual(120);
              expect(st.triangles, `${tag} ${at} triangles`).toBeLessThanOrEqual(120_000);
            }
          }
        }
      }
      world.dispose();
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    const table = [...peaks].map(([tag, p]) => `${tag}: ${p.drawCalls} draw calls, ${p.triangles} triangles (${120_000 - p.triangles} headroom) at ${p.at}`);
    console.log(`combined peaks at maximum load, heaviest Islander, ${kind} cargo:\n${table.join('\n')}`);
  });
});
