/**
 * CC1.12 (issue #259): Worlds 2 to 6 of Canoe Cargo drawn in the real 3D harbor. Each world has its
 * own harbor palette, light and pieces, a child can tell all six apart, and the cargo, stuck crates,
 * numbers and lantern light stay high-contrast in every one under every Home sky and weather, mid-ease
 * too. Each world and each Free Play ease stays inside the draw budget at the spec's maximum load
 * with CC1.09's effects at their peak, frees everything it builds, and draws every opening stack and
 * tide row where the rules put them on the proved seeds of every level. Free Play's harbor cycles
 * every 15 rows with no pause, jump or change of rules. Worlds are switched on with this test's own
 * set; this file empties the exported CARGO_3D as it loads.
 */
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { type BufferGeometry, type InstancedMesh, type Material, type Mesh, type MeshBasicMaterial, type Texture } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import { cargoKinds, cargoLevel, type CargoKind } from '../src/arcade/games/canoe-cargo/engine';
import { cargoReduce, type CargoState } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { decodeInputs } from '../src/arcade/games/canoe-cargo/cargo/bot';
import { openingGap, openingRows, tideRule, OPENING_GAP } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { provedCargo } from '../src/arcade/games/canoe-cargo/cargo/proved';
import { COLS, ROWS, SHIFT_STEP } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { CARGO_3D, cargo3DLevel, cargoScoredSeed } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import { activeCells, CargoStage, type CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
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
  type HarborMode,
  type HarborSceneFrame,
  type HarborScenery,
  type HarborWorldId,
} from '../src/arcade/games/canoe-cargo/three';
import { apart, contrast, hexOf, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { DEVICES, drawnBox, drawnCentre, frame, fullHold, heaviestKind, heaviestLook, maxLoad, visibleTones } from './helpers/cargo-harbor';
import { restoreCargoSwitch } from './helpers/cargo-switch';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('../src/arcade/games/canoe-cargo/play/switch', async importOriginal => (await import('./helpers/cargo-switch')).emptyCargoSwitch(await importOriginal()));
afterAll(restoreCargoSwitch);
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

  it('keeps every pair of harbors far apart in colour under every Home sky and weather: lagoon, sky and headland', () => {
    const report: Record<string, number> = {};
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        for (let i = 0; i < HARBOR_WORLDS.length; i++) {
          for (let j = i + 1; j < HARBOR_WORLDS.length; j++) {
            // The looks as drawn: the sky top carries the weather's tint, and the lagoon and headland are the sky's own.
            const a = harborLookOf({ timeOfDay, weather }, HARBOR_WORLDS[i]), b = harborLookOf({ timeOfDay, weather }, HARBOR_WORLDS[j]);
            const parts = [deltaE(a.sky.lagoonNear, b.sky.lagoonNear), deltaE(a.sky.lagoonFar, b.sky.lagoonFar), deltaE(a.skyTop, b.skyTop), deltaE(a.sky.headland, b.sky.headland)];
            const sum = parts.reduce((x, y) => x + y, 0), key = `${timeOfDay}/${weather} ${HARBOR_WORLDS[i]}/${HARBOR_WORLDS[j]}`;
            report[key] = Math.round(sum * 10) / 10;
            // The four together differ a lot, and at least one of them differs clearly by itself.
            expect(sum, key).toBeGreaterThanOrEqual(40);
            expect(Math.max(...parts), key).toBeGreaterThanOrEqual(12);
          }
        }
      }
    }
    expect(Object.keys(report)).toHaveLength(timesOfDay.length * weatherKinds.length * 15);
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
    // Poko's heaviest outfit, measured rather than assumed: the same harbor drawn in each outfit, the most triangles wins.
    const probe = new HarborWorld(look);
    const outfitTriangles = outfitIds.map(o => { probe.update(frame(DEVICES[0], { outfit: o })); return [o, probe.measureFrameStats().triangles] as const; });
    probe.dispose();
    const outfit = [...outfitTriangles].sort((a, b) => b[1] - a[1])[0][0];
    expect(outfit).toBe('explorer');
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
      const world = new HarborWorld(look, { outfit, atmosphere, worlds: HARBOR_WORLDS });
      for (const scenery of sceneries) {
        const tag = scenery.from === scenery.to ? scenery.from : `${scenery.from}>${scenery.to}`;
        for (const d of DEVICES) {
          // Worlds 2 to 6 play the normal hold and Free Play; Number Voyage (its numbered badges) keeps Picnic Harbor, and is measured there too.
          const modes: [HarborMode, boolean][] = [['normal', false], ['normal', true], ['endless', false], ['endless', true], ...(scenery.from === 'w1' && scenery.to === 'w1' ? [['number-voyage', false], ['number-voyage', true]] as [HarborMode, boolean][] : [])];
          for (const [mode, showButtons] of modes) {
            for (const [label, board] of boards) {
              world.update(frame(d, { ...maxLoad(board, kind), mode, showButtons, atmosphere, outfit, scenery }));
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
    console.log(`combined peaks at maximum load, heaviest Islander, Poko in ${outfit}, ${kind} cargo:\n${table.join('\n')}`);
  });
});

describe('GPU memory', () => {
  /** Everything a harbor holds on the GPU, in its graph and kept beside it. */
  const held = (world: HarborWorld) => {
    const { geometries, materials, textures } = gpuResourcesOf(world.scene);
    const owned = world.ownedResources();
    return [...new Set<BufferGeometry | Material | Texture>([...geometries, ...owned.geometries, ...materials, ...owned.materials, ...textures, ...owned.materials.flatMap(m => texturesOf(m))])];
  };

  it('frees every geometry, material and texture in every world and halfway through every ease', () => {
    for (const scenery of [...HARBOR_WORLDS.map(w => ({ from: w, to: w, t: 0 })), ...EASES.map(e => ({ ...e, t: 0.4 })), ...EASES.map(e => ({ ...e, t: 0.7 }))]) {
      const world = new HarborWorld(defaultLook, { world: scenery.from, worlds: [scenery.from, scenery.to], atmosphere: { timeOfDay: 'night', weather: 'rain' } });
      world.update(frame(DEVICES[scenery.t > 0.5 ? 5 : 1], { scenery, board: fullHold('stuck'), clock: 2, reducedMotion: false, atmosphere: { timeOfDay: 'night', weather: 'rain' } }));
      const all = held(world), freed = new Set<unknown>();
      for (const r of all) r.addEventListener('dispose', () => freed.add(r));
      world.dispose();
      const tag = scenery.from === scenery.to ? scenery.from : `${scenery.from}>${scenery.to} ${scenery.t}`;
      expect(all.filter(r => !freed.has(r)).map(r => (r as { type?: string }).type), tag).toEqual([]);
    }
  });

  it('grows nothing over ten Free Play rounds that sail through every harbor, with screens and skies changing', () => {
    const cycle = cargoSceneryCycle('endless', ALL_ON);
    expect(cycle).toEqual(HARBOR_WORLDS);
    const live = new Set<BufferGeometry | Material | Texture>();
    const counts: number[] = [];
    for (let round = 0; round < 10; round++) {
      const run = new CargoRun('endless', cargoScoredSeed('endless', round * 7919), round % 2 === 1);
      run.configure({ active: true, helper: round % 2 === 1 });
      const stage = new CargoStage(defaultLook, outfitIds[round % 4], { timeOfDay: timesOfDay[round % 3], weather: weatherKinds[round % weatherKinds.length] }, cycle);
      const view: CargoView = round % 2 ? { width: 844, height: 369, overlayTop: 48, mode: 'endless' } : { width: 390, height: 797, overlayTop: 48, mode: 'endless' };
      // Each round sails through all six harbors and on into Picnic Harbor again: every ease runs in full.
      for (let rows = 0; rows <= ROWS_PER_WORLD * (cycle.length + 1); rows += ROWS_PER_WORLD) {
        run.state = { ...run.state, lines: rows + (round % 4) };
        for (let i = 0; i < Math.ceil(SCENERY_EASE_SECONDS / FRAME_S) + 3; i++) {
          run.time += FRAME_S;
          stage.update(run, view, false, { timeOfDay: timesOfDay[(round + i) % 3], weather: 'clear' });
        }
      }
      expect(stage.world.scenery.from, `round ${round + 1}`).toBe(worldForRows(cycle, run.state.lines));
      const all = held(stage.world);
      for (const x of all) { live.add(x); x.addEventListener('dispose', () => live.delete(x)); }
      counts.push(all.length);
      stage.dispose();
      expect([...live].map(x => (x as { type?: string }).type), `round ${round + 1}`).toEqual([]);
    }
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(12);
  });

  it('keeps the same geometries through a whole ease: it mixes colours in place and builds nothing new', () => {
    const world = new HarborWorld(defaultLook, { world: 'w2', worlds: ['w2', 'w3'] });
    world.update(frame(DEVICES[1], { scenery: { from: 'w2', to: 'w3', t: 0 } }));
    const before = new Set(gpuResourcesOf(world.scene).geometries);
    for (let k = 1; k < 20; k++) {
      world.update(frame(DEVICES[1], { scenery: { from: 'w2', to: 'w3', t: k / 20 }, clock: 1 + k / 20 }));
      expect([...gpuResourcesOf(world.scene).geometries].filter(g => !before.has(g)), `t ${k / 20}`).toEqual([]);
    }
    world.dispose();
  });
});

describe('a new screen in the middle of an ease', () => {
  /** The backdrop's colours and the light on a face turned to the camera, as drawn now. */
  const drawn = (world: HarborWorld) => {
    const w = inside(world);
    return { sky: colours(w.sky), lagoon: colours(w.lagoon), headland: colours(w.headland), light: lightOn(world.scene, [0, 0, 1]) };
  };
  /** The same harbor drawn once, straight at this frame, with no history. */
  const fresh = (f: HarborSceneFrame) => {
    const world = new HarborWorld(defaultLook, { world: f.scenery!.from, worlds: [f.scenery!.from, f.scenery!.to] });
    world.update(f);
    const out = drawn(world);
    world.dispose();
    return out;
  };
  const expectSame = (got: ReturnType<typeof drawn>, want: ReturnType<typeof drawn>, at: string) => {
    for (const part of ['sky', 'lagoon', 'headland'] as const) {
      expect(got[part].length, `${at} ${part}`).toBe(want[part].length);
      expect(Math.max(...got[part].map((v, i) => Math.abs(v - want[part][i]))), `${at} ${part}`).toBeLessThanOrEqual(1e-6);
    }
    got.light.forEach((v, i) => expect(v, `${at} light`).toBeCloseTo(want.light[i], 6));
  };

  it('keeps the sky, lagoon, headland and lights exactly where the ease has them when the screen turns or the button bar toggles mid-ease, and on the frame the ease ends', () => {
    const atmosphere: Atmosphere = { timeOfDay: 'sunset', weather: 'rain' };
    const changes: [string, Partial<HarborSceneFrame> & { d: (typeof DEVICES)[number] }, Partial<HarborSceneFrame> & { d: (typeof DEVICES)[number] }][] = [
      ['turn to landscape', { d: DEVICES[1] }, { d: DEVICES[5] }],
      ['turn to portrait', { d: DEVICES[4] }, { d: DEVICES[3] }],
      ['buttons on', { d: DEVICES[1], showButtons: false }, { d: DEVICES[1], showButtons: true }],
      ['buttons off', { d: DEVICES[5], showButtons: true }, { d: DEVICES[5], showButtons: false }],
    ];
    for (const { from, to } of EASES) {
      for (const [name, { d: d1, ...a }, { d: d2, ...b }] of changes) {
        const at = (t: number, s: HarborScenery, d: (typeof DEVICES)[number], extra: Partial<HarborSceneFrame>) => frame(d, { ...extra, atmosphere, scenery: s, clock: 1 + t });
        const world = new HarborWorld(defaultLook, { world: from, worlds: [from, to] });
        world.update(at(0, { from, to, t: 0 }, d1, a));
        world.update(at(0.3, { from, to, t: 0.3 }, d1, a));
        // The screen changes at 60% of the way: everything is where a harbor drawn straight at 60% has it.
        const mid = at(0.6, { from, to, t: 0.6 }, d2, b);
        world.update(mid);
        expectSame(drawn(world), fresh(mid), `${from}>${to} ${name} at 0.6`);
        world.update(at(0.8, { from, to, t: 0.8 }, d2, b));
        expectSame(drawn(world), fresh(at(0.8, { from, to, t: 0.8 }, d2, b)), `${from}>${to} ${name} at 0.8`);
        // The screen changes back on the last frame of the ease, then the next world takes over.
        const end = at(1, { from, to, t: 1 }, d1, a);
        world.update(end);
        expectSame(drawn(world), fresh(end), `${from}>${to} ${name} at 1`);
        const after = at(1.1, { from: to, to, t: 0 }, d2, b);
        world.update(after);
        expectSame(drawn(world), fresh(after), `${from}>${to} ${name} after`);
        world.dispose();

        // A screen change on a frame that drops the ease back to its own world leaves nothing half-mixed.
        const back = new HarborWorld(defaultLook, { world: from, worlds: [from, to] });
        back.update(at(0.6, { from, to, t: 0.6 }, d1, a));
        const settled = at(0.7, { from, to: from, t: 0 }, d2, b);
        back.update(settled);
        expectSame(drawn(back), fresh(settled), `${from}>${to} ${name} dropped`);
        back.dispose();
      }
    }
  });
});

type Proofs = { levels: Record<string, Record<string, { off: string }>>; endless: { rows: number; seeds: Record<string, { off: string }> } };
const proofs: Proofs = JSON.parse(readFileSync(new URL('./fixtures/cargo-proofs.json', import.meta.url), 'utf8'));
type Applier = { apply(s: CargoState): void };
/** Send one bot action to a live round the way its own controls do: straight to the engine. */
const send = (run: CargoRun, action: string) => (run as unknown as Applier).apply(cargoReduce(run.state, { type: action } as never));

/** Grid cells of a stuck-crate or parcel pool as drawn on screen. */
function drawnCells(world: HarborWorld, mesh: InstancedMesh) {
  return Array.from({ length: mesh.count }, (_, i) => { const c = drawnCentre(world, mesh, i); return screenToGrid(world.framing, c.x, c.y); });
}
/** The worst distance from a drawn cell to its own rules cell, one to one; Infinity when they cannot be paired. */
function worstMiss(drawn: { row: number; col: number }[], wanted: readonly (readonly [number, number])[]): number {
  if (drawn.length !== wanted.length) return Infinity;
  const left = [...wanted];
  let worst = 0;
  for (const d of drawn) {
    let k = -1, best = Infinity;
    left.forEach(([r, c], i) => { const e = Math.max(Math.abs(d.row - r), Math.abs(d.col - c)); if (e < best) { best = e; k = i; } });
    if (k < 0) return Infinity;
    worst = Math.max(worst, best);
    left.splice(k, 1);
  }
  return worst;
}
const cellsWhere = (s: CargoState, stuck: boolean) => s.board.flatMap((p, i) => (p && p.stuck === stuck ? [[Math.floor(i / COLS), i % COLS] as const] : []));
/** The open columns of the keel row, left to right. */
const keelGap = (s: CargoState) => s.board.slice((ROWS - 1) * COLS).flatMap((p, c) => (p ? [] : [c]));

describe('opening stacks and tides drawn where the rules put them', () => {
  it('draws every opening stack and tide row of every proved seed of Worlds 2 to 6 within 0.02 cell, each world in its own harbor', () => {
    const view: CargoView = { width: 390, height: 797, overlayTop: 48, mode: 'normal' };
    const report: Record<string, { samples: number; tides: number; worst: number; widths: number[] }> = {};
    for (const w of LATER) {
      const r = report[w] = { samples: 0, tides: 0, worst: 0, widths: [] as number[] };
      for (let n = 1; n <= 8; n++) {
        const level = cargo3DLevel(cargoLevel(`${w}-${n}` as const), ALL_ON)!;
        expect(level.seeds, level.id).toBe(provedCargo.levels[level.id]);
        const rule = tideRule(level.id, 0);
        for (let e = 0; e < level.seeds.length; e++) {
          const seed = cargoScoredSeed(level, e);
          expect(seed, level.id).toBe(provedCargo.levels[level.id][e]);
          const run = new CargoRun(level, seed, false);
          run.configure({ active: true, helper: false });
          const stage = new CargoStage(defaultLook, 'island', undefined, cargoSceneryCycle(level, ALL_ON));
          expect(stage.world.scenery).toEqual({ from: w, to: w, t: 0 });
          // The opening stack: `openingRows` rows up from the keel, each with its 4-wide gap where the rules leave it.
          const rows = openingRows(level.id);
          const want = cellsWhere(run.state, true);
          expect(want.length, level.id).toBe(rows * (COLS - OPENING_GAP));
          for (let j = 0; j < rows; j++) {
            const row = ROWS - 1 - j, gap = openingGap(level.id, j);
            const open = Array.from({ length: COLS }, (_, c) => c).filter(c => !run.state.board[row * COLS + c]);
            expect(open, `${level.id} opening row ${j}`).toEqual([gap, gap + 1, gap + 2, gap + 3]);
            // World 6 leaves its crates on alternating edges: the gap sits hard left, then hard right.
            if (w === 'w6') expect(gap, `${level.id} row ${j}`).toBe(j % 2 ? 0 : COLS - OPENING_GAP);
          }
          const inputs = decodeInputs(proofs.levels[level.id][String(seed)].off);
          let tides = 0, lastLoads = -1;
          const sample = (why: string) => {
            stage.update(run, view, true);
            const s = run.state, world = stage.world, inner = inside(world);
            const stuck = worstMiss(drawnCells(world, inner.stuck.lit.mesh), cellsWhere(s, true));
            // The child's own parcels too: the settled ones and the falling bundle.
            const loose = cargoKinds.map(k => drawnCells(world, inner.parcels[k].lit.mesh)).flat();
            const parcels = worstMiss(loose, [...cellsWhere(s, false), ...activeCells(s).map(c => [c.row, c.col] as const)]);
            const at = `${level.id} seed ${seed} tick ${s.tick} (${why})`;
            expect(stuck, `${at}: stuck crates`).toBeLessThanOrEqual(0.02);
            expect(parcels, `${at}: parcels`).toBeLessThanOrEqual(0.02);
            r.worst = Math.max(r.worst, stuck, parcels);
            r.samples++;
          };
          sample('opening');
          for (const [tick, action] of inputs) {
            while (run.state.tick < tick && !run.state.phase.match(/^(over|cleared|finished|wait)$/)) {
              run.step(Math.min(1, (tick - run.state.tick) / 1000));
              const s = run.state;
              if (s.tides > tides) {
                tides = s.tides;
                const gap = keelGap(s);
                // The tide row's gap is the world's own: wide 4, narrow 2, shifting 3 or crowded 2, all in one piece.
                expect(gap.length, `${level.id} tide ${tides}`).toBe(rule!.width);
                expect(gap[gap.length - 1] - gap[0], `${level.id} tide ${tides}`).toBe(rule!.width - 1);
                // Monsoon Harbor's channel moves two columns along on every rise, starting two in.
                if (w === 'w5') expect(gap[0], `${level.id} tide ${tides}`).toBe(((tides - 1) * SHIFT_STEP + SHIFT_STEP) % (COLS - rule!.width + 1));
                r.tides++; r.widths.push(gap.length);
                if (s.phase === 'play') sample(`tide ${tides}`);
              }
              if (s.phase === 'play' && s.loads !== lastLoads && s.loads % 3 === 0) { lastLoads = s.loads; sample(`load ${s.loads}`); }
            }
            send(run, action);
          }
          stage.dispose();
        }
      }
      // Worlds 3 to 6 each bring their own tide; Trade Wind Bay has none.
      if (w === 'w2') expect(r.tides).toBe(0); else expect(r.tides, w).toBeGreaterThan(0);
    }
    console.log('drawn against the rules, per world:', Object.fromEntries(Object.entries(report).map(([w, r]) => [w, { samples: r.samples, tides: r.tides, worstMissCells: r.worst, tideWidths: [...new Set(r.widths)] }])));
  });
});

describe('Free Play sails through every harbor', () => {
  it('cycles only the worlds the switch plays in 3D, Picnic Harbor first, and stays in Picnic Harbor with the checkpoint set', () => {
    expect(cargoSceneryCycle('endless', ALL_ON)).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(cargoSceneryCycle('endless', new Set(['w1', 'w3', 'w5', 'endless'] as const))).toEqual(['w1', 'w3', 'w5']);
    expect(cargoSceneryCycle('endless', new Set(['w1', 'endless'] as const))).toEqual(['w1']);
    expect(cargoSceneryCycle('endless', new Set(['endless'] as const))).toEqual(['w1']);
    expect(cargoSceneryCycle('endless')).toEqual(['w1']);
    expect([...CARGO_3D]).toEqual([]);
    for (const w of HARBOR_WORLDS) expect(cargoSceneryCycle(cargoLevel(`${w}-3` as const), ALL_ON)).toEqual([w]);
    // Every 15 rows the next world, repeating after World 6.
    const cycle = cargoSceneryCycle('endless', ALL_ON);
    expect([0, 14, 15, 29, 30, 45, 60, 75, 89, 90, 105].map(r => worldForRows(cycle, r))).toEqual(['w1', 'w1', 'w2', 'w2', 'w3', 'w4', 'w5', 'w6', 'w6', 'w1', 'w2']);
    // A single world never eases.
    const still = new SceneryEase(['w1']);
    for (const [rows, time] of [[0, 0], [15, 1], [90, 9]] as const) expect(still.at(rows, time)).toEqual({ from: 'w1', to: 'w1', t: 0 });
  });

  it('eases to the next harbor every 15 rows with no pause, jump or change of rules: tick for tick the same round as one drawn nowhere', () => {
    const cycle = cargoSceneryCycle('endless', ALL_ON);
    const seed = Number(Object.keys(proofs.endless.seeds)[0]);
    const inputs = decodeInputs(proofs.endless.seeds[String(seed)].off);
    const view: CargoView = { width: 390, height: 797, overlayTop: 48, mode: 'endless' };
    const atmosphere: Atmosphere = { timeOfDay: 'sunset', weather: 'leaves' };
    // One round drawn in the harbor every frame, and the same round drawn nowhere.
    const drawn = new CargoRun('endless', seed, false), bare = new CargoRun('endless', seed, false);
    for (const r of [drawn, bare]) r.configure({ active: true, helper: false });
    const stage = new CargoStage(defaultLook, 'explorer', atmosphere, cycle);
    const inner = inside(stage.world);
    const backdrop = () => [colours(inner.sky), colours(inner.lagoon), colours(inner.headland)];
    let last = backdrop(), lastT = 0, lastTime = 0, frames = 0, biggestStep = 0, biggestColourStep = 0, most = { drawCalls: 0, triangles: 0 };
    const eases: { to: HarborWorldId; rows: number; began: number; ended: number | null }[] = [];
    const frameOnce = (dt: number) => {
      for (const r of [drawn, bare]) r.step(dt);
      const before = JSON.stringify(drawn.state);
      stage.update(drawn, view, false, atmosphere);
      frames++;
      // Drawing reads the round and never writes it.
      expect(JSON.stringify(drawn.state)).toBe(before);
      expect(before, `tick ${drawn.state.tick}`).toBe(JSON.stringify(bare.state));
      const now = stage.world.scenery, s = drawn.state, want = worldForRows(cycle, s.lines);
      // The harbor shown is the rows' world, or it is easing straight into it.
      expect(now.to, `tick ${s.tick}, ${s.lines} rows`).toBe(want);
      if (now.from !== now.to) {
        const ease = eases[eases.length - 1];
        if (!ease || ease.to !== now.to || ease.ended !== null) eases.push({ to: now.to, rows: s.lines, began: drawn.time, ended: null });
        else biggestStep = Math.max(biggestStep, (now.t - lastT) / Math.max(1e-9, drawn.time - lastTime));
        expect(now.t, `tick ${s.tick}`).toBeGreaterThanOrEqual(lastT - 1e-12);
        lastT = now.t;
      } else {
        const ease = eases[eases.length - 1];
        if (ease && ease.ended === null) {
          ease.ended = drawn.time;
          // The ease ends on a harbor exactly as a fresh one of the next world is built.
          const fresh = new HarborWorld(defaultLook, { world: now.from, atmosphere });
          fresh.update(stage.frame!);
          const f = inside(fresh);
          expect(backdrop(), `into ${now.from}`).toEqual([colours(f.sky), colours(f.lagoon), colours(f.headland)]);
          fresh.dispose();
        }
        lastT = 0;
      }
      const next = backdrop();
      // No jump: from one frame to the next, every backdrop colour moves only a little.
      if (next.every((c, i) => c.length === last[i].length)) {
        for (let i = 0; i < 3; i++) for (let k = 0; k < next[i].length; k++) biggestColourStep = Math.max(biggestColourStep, Math.abs(next[i][k] - last[i][k]));
      }
      last = next; lastTime = drawn.time;
      if (frames % 30 === 0 || now.from !== now.to) {
        const st = stage.world.measureFrameStats();
        most = { drawCalls: Math.max(most.drawCalls, st.drawCalls), triangles: Math.max(most.triangles, st.triangles) };
      }
    };
    for (const [tick, action] of inputs) {
      while (drawn.state.tick < tick && !drawn.state.phase.match(/^(over|cleared|finished|wait)$/)) frameOnce(Math.min(FRAME_S, (tick - drawn.state.tick) / 1000));
      for (const r of [drawn, bare]) send(r, action);
    }
    stage.dispose();
    const rows = drawn.state.lines;
    expect(rows).toBeGreaterThanOrEqual(proofs.endless.rows);
    // An ease every 15 rows, through all six harbors and round again, each taking two seconds of play while the round went on.
    expect(eases.map(e => e.to)).toEqual(Array.from({ length: Math.floor(rows / ROWS_PER_WORLD) }, (_, i) => cycle[(i + 1) % cycle.length]));
    for (const e of eases) {
      expect(e.rows % ROWS_PER_WORLD, `into ${e.to}`).toBeLessThan(4);
      expect(e.ended! - e.began, `into ${e.to}`).toBeGreaterThanOrEqual(SCENERY_EASE_SECONDS - 2 * FRAME_S);
      expect(e.ended! - e.began, `into ${e.to}`).toBeLessThanOrEqual(SCENERY_EASE_SECONDS + 2 * FRAME_S);
    }
    // Smoothstep never moves faster than 1.5 times the even pace.
    expect(biggestStep).toBeLessThanOrEqual((1.5 / SCENERY_EASE_SECONDS) * 1.001);
    expect(biggestColourStep).toBeLessThan(0.03);
    expect(most.drawCalls).toBeLessThanOrEqual(120);
    expect(most.triangles).toBeLessThanOrEqual(120_000);
    console.log(`Free Play: ${rows} rows over ${frames} frames, ${eases.length} eases (${eases.map(e => e.to).join(' ')}), fastest ease ${biggestStep.toFixed(3)}/s, biggest backdrop colour step a frame ${biggestColourStep.toFixed(4)}, peak ${JSON.stringify(most)}`);
  });
});
