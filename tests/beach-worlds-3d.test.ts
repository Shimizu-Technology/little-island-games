/**
 * BB1.20 (issue #288): the 3D beach's six worlds, and Free Play's scenery. Every world is its own beach at a
 * glance under every Home sky and weather (sand, water and light measured as they are lit), keeps the ball,
 * paddles, drop-in ring, ink and side rails high-contrast, and stays within 120 draw calls and 120,000
 * triangles at its busiest. Free Play's scenery steps one to one with the engine's tiers, only while no ball
 * is live, and frees exactly what each step replaces. With only World 1 and Free Play on, it stays on Sunny
 * Sands. The draw-call and triangle counts are printed for the PR.
 */
import { describe, expect, it, vi } from 'vitest';
import type { BufferGeometry, Material } from 'three';
import { beachWorlds } from '../src/arcade/registry';
import { worldIds, type WorldId } from '../src/arcade/types';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { BEACH_3D } from '../src/arcade/games/beach-ball/play/choose';
import { FREE_TIERS } from '../src/arcade/games/beach-ball/play/court';
import { createBeachPlay, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { beachScene, boardInsets } from '../src/arcade/games/beach-ball/play/scene';
import { beachScenery, sceneryAt, tierWorld, type BeachWorldId } from '../src/arcade/games/beach-ball/play/scenery';
import { live } from '../src/arcade/games/beach-ball/play/state';
import {
  BEACH_ACTORS,
  beachLookOf,
  BeachWorld,
  gpuResourcesOf,
  PADDLE_DESIGNS,
  resolveBeachLook,
  SUNNY_SANDS,
  type BeachEffectKind,
  type BeachSceneFrame,
} from '../src/arcade/games/beach-ball/three';
import { apart, contrast, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { BEACH_DEVICES } from './helpers/beach-devices';
import { playLadder } from './helpers/beach-free';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const WORLDS = worldIds.filter((id): id is BeachWorldId => id !== 'learn');
const ALL = new Set<WorldId | 'endless'>([...worldIds, 'endless']);
const CHECKPOINT = new Set<WorldId | 'endless'>(['w1', 'endless']);
// The gate build (BB1.24) ships every world, Counting Coast and Free Play on.
const GATE = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];
const SKIES: readonly Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
const PHONE = BEACH_DEVICES[1];
const still = (extra: Partial<BeachSceneFrame> = {}): BeachSceneFrame =>
  ({ seats: [{ x: 180 }, { x: 180 }], balls: [], width: PHONE.w, height: PHONE.h, insets: { top: PHONE.top, bottom: PHONE.bottom }, clock: 1, reducedMotion: true, ...extra });
const pairs = WORLDS.flatMap((a, i) => WORLDS.slice(i + 1).map(b => [a, b] as const));

describe('each world\'s look', () => {
  it('belongs to its own world, keeps that world\'s name, and paints every part in a six-digit hex colour', () => {
    expect(beachLookOf('w1')).toBe(SUNNY_SANDS);
    for (const id of WORLDS) {
      const look = beachLookOf(id);
      expect([look.id, look.name]).toEqual([id, beachWorlds.find(w => w.id === id)!.name]);
      for (const time of timesOfDay) {
        const sky = look.skies[time];
        expect(Object.keys(sky).sort()).toEqual(Object.keys(SUNNY_SANDS.skies[time]).sort());
        for (const [part, v] of Object.entries(sky)) if (typeof v === 'string') expect(v, `${id} ${time} ${part}`).toMatch(/^#[0-9A-F]{6}$/);
        // The drawn ball's own sun shift expects the sun up and to the left of the court (cues.ts).
        const [x, y, z] = sky.sunPosition;
        expect(x < 0 && y > 0 && z < 0, `${id} ${time} sun`).toBe(true);
      }
    }
  });

  it('is told apart from every other world\'s at a glance by its sand, its water and its light, under every sky and weather', () => {
    const world = new BeachWorld(defaultLook, null);
    let sands = Infinity, waters = Infinity, both = Infinity;
    for (const atmosphere of SKIES) {
      const seen = new Map(WORLDS.map(id => {
        world.update(still({ atmosphere, world: id }));
        expect(world.currentLook.id).toBe(id);
        const sky = world.currentLook.sky, light = lightOn(world.scene);
        return [id, { sky, sand: lit(sky.sand, light), water: lit(sky.lagoon, light) }];
      }));
      for (const [a, b] of pairs) {
        const A = seen.get(a)!, B = seen.get(b)!, where = `${a} and ${b}, ${atmosphere.timeOfDay} ${atmosphere.weather}`;
        const sand = apart(A.sand, B.sand), water = apart(A.water, B.water);
        // A difference of 2 to 3 is just noticeable side by side. Both are far past it, and together plain at a glance.
        expect(sand, `${where}: sand`).toBeGreaterThanOrEqual(6);
        expect(water, `${where}: water`).toBeGreaterThanOrEqual(6);
        expect(sand + water, where).toBeGreaterThanOrEqual(20);
        // The light itself differs too: its colour, its strength or where the sun stands.
        expect([A.sky.sunColor, A.sky.hemiSky], `${where}: light`).not.toEqual([B.sky.sunColor, B.sky.hemiSky]);
        sands = Math.min(sands, sand); waters = Math.min(waters, water); both = Math.min(both, sand + water);
      }
    }
    console.info(`closest worlds (CIEDE2000): sand ${sands.toFixed(1)}, water ${waters.toFixed(1)}, both ${both.toFixed(1)}`);
    world.dispose();
  });

  it('keeps the ball, paddles, drop-in ring, ink and side rails at 3:1 or more on the lit sand, under every sky and weather', () => {
    const world = new BeachWorld(defaultLook, null);
    const lowest: [number, string][] = [];
    const ring = world.effectPools['drop-ring'].mesh.geometry.getAttribute('color').getW(0);
    for (const id of WORLDS) for (const atmosphere of SKIES) {
      world.update(still({ atmosphere, world: id }));
      const light = lightOn(world.scene), sand = lit(world.currentLook.sky.sand, light);
      const check = (name: string, colour: Rgb) => {
        const c = contrast(colour, sand), where = `${name} on ${id} ${atmosphere.timeOfDay} ${atmosphere.weather}`;
        expect(c, where).toBeGreaterThanOrEqual(3);
        lowest.push([c, where]);
      };
      for (const key of ['ballCoral', 'ballTeal', 'ballBlue', 'rail'] as const) check(key, lit(BEACH_ACTORS[key], light));
      for (const design of Object.values(PADDLE_DESIGNS)) check(`${design.id} paddle`, lit(design.wood, light));
      // The ink and the drop-in ring are drawn unlit, and the ring at its own alpha.
      check('ink', rgb(`#${world.materials.ink.color.getHexString()}`));
      check('drop-in ring', laid(rgb(BEACH_ACTORS.dropRing), sand, ring));
    }
    lowest.sort((a, b) => a[0] - b[0]);
    console.info('lowest contrast by world:', WORLDS.map(id => { const l = lowest.find(([, w]) => w.includes(` ${id} `))!; return `${l[1]} ${l[0].toFixed(2)}`; }).join('; '));
    world.dispose();
  });
});

const trianglesOf = (look: IslanderLook) => {
  const world = new BeachWorld(look, null);
  world.update(still());
  const t = world.measureFrameStats().triangles;
  world.dispose();
  return t;
};
/** The Islander with the most triangles, picking the heaviest of each wardrobe choice in turn. */
function heaviestLook(): IslanderLook {
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    look = { ...look, [key]: [...options].map(option => [trianglesOf({ ...look, [key]: option }), option] as const).sort((a, b) => b[0] - a[0])[0][1] };
  };
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('outfit', outfits);
  pick('accessory', accessories);
  return look;
}

describe('the budget', () => {
  it('holds in every world under every sky and weather, with two heavy Islanders, two trails, the ring and every effect pool full', () => {
    const look = heaviestLook();
    const world = new BeachWorld(look, look, { designs: ['starlight', 'starlight'] });
    const trail = (x: number, y: number) => Array.from({ length: 12 }, (_, i) => ({ x: x - i * 4, y: y - i * 9 }));
    const effects = (Object.entries(world.effectPools) as [BeachEffectKind, { capacity: number }][])
      .flatMap(([kind, pool]) => Array.from({ length: pool.capacity }, (_, i) => ({ kind, x: 20 + (i * 37) % 320, y: 40 + (i * 53) % 520 })));
    const counts = WORLDS.map(id => {
      const peak = { world: id, drawCalls: 0, triangles: 0, sky: '' };
      for (const atmosphere of SKIES) for (const d of [PHONE, BEACH_DEVICES[8]]) {
        world.update({
          mode: 'together', width: d.w, height: d.h, insets: { top: d.top, bottom: d.bottom }, atmosphere, world: id, clock: 6, reducedMotion: false, ring: { x: 180 }, gust: 0.8, effects,
          balls: [{ x: 120, y: 280, trail: trail(120, 280) }, { x: 240, y: 320, trail: trail(240, 320) }],
          seats: [{ x: 120, helper: true, design: 'starlight', swing: { t: 0.1, dir: 1 } }, { x: 240, helper: true, design: 'starlight', celebrate: { kind: 'clap', t: 0.5 } }],
        });
        const st = world.measureFrameStats(), where = `${id} ${atmosphere.timeOfDay} ${atmosphere.weather} ${d.label}`;
        expect(st.drawCalls, where).toBeLessThanOrEqual(120);
        expect(st.triangles, where).toBeLessThanOrEqual(120_000);
        if (st.triangles > peak.triangles) Object.assign(peak, st, { sky: `${atmosphere.timeOfDay} ${atmosphere.weather}` });
      }
      return peak;
    });
    console.info(`beach worlds at their busiest: ${JSON.stringify(counts)}`);
    // A world changes colours only, so none costs more than another.
    expect(new Set(counts.map(c => `${c.drawCalls} ${c.triangles}`)).size).toBe(1);
    world.dispose();
  });
});

describe('which beach a round is drawn on', () => {
  it('draws a level on its own world\'s beach, and Counting Coast on World 1\'s until it has its own', () => {
    for (const world of WORLDS) expect(beachScenery({ world }, ALL)).toEqual([world]);
    expect(beachScenery({ world: 'learn' }, ALL)).toEqual(['w1']);
    expect(sceneryAt(beachScenery({ world: 'w4' }, ALL), 0)).toBe('w4');
  });

  it('steps Free Play through one beach per tier with every world on, as it ships, and stays on Sunny Sands with only World 1 and Free Play', () => {
    expect(Array.from({ length: FREE_TIERS }, (_, tier) => tierWorld(tier))).toEqual(WORLDS);
    expect(beachScenery('endless', ALL)).toEqual(WORLDS);
    expect(new Set(beachScenery('endless', CHECKPOINT))).toEqual(new Set(['w1']));
    // A world that is off keeps the beach before it, and the shipped gate-build switch (BB1.24) steps through all six.
    expect(beachScenery('endless', new Set<WorldId | 'endless'>(['w1', 'w3', 'endless']))).toEqual(['w1', 'w1', 'w3', 'w3', 'w3', 'w3']);
    expect([...BEACH_3D]).toEqual(GATE);
    expect(beachScenery('endless')).toEqual(WORLDS);
    for (const world of WORLDS) expect(beachScenery({ world }), world).toEqual([world]);
  });

  it('leaves the beach as it is for a frame that names no world', () => {
    const s = createBeachPlay('w3-1', 7, false, 'solo', 'gentle', 0);
    expect('world' in beachScene(s, { width: 390, height: 844, insets: boardInsets(48), clock: 0, reducedMotion: true, design: 'island' })).toBe(false);
    const world = new BeachWorld(defaultLook, null, { world: 'w3' });
    expect(world.currentLook.id).toBe('w3');
    world.update(still({ atmosphere: { timeOfDay: 'night', weather: 'rain' } }));
    expect([world.currentLook.id, world.currentLook.sky]).toEqual(['w3', resolveBeachLook({ timeOfDay: 'night', weather: 'rain' }, beachLookOf('w3')).sky]);
    world.dispose();
  });
});

describe('the scenery through a whole Free Play match', () => {
  it('is rebuilt once for a frame that changes the sky, the weather and the world together, straight to the new look', () => {
    const world = new BeachWorld(defaultLook, null, { atmosphere: { timeOfDay: 'day', weather: 'snow' } });
    const inside = world as unknown as { applyLook(scenery?: boolean, weather?: boolean): void; sceneryGeometries: BufferGeometry[] };
    const rebuilds = vi.spyOn(inside, 'applyLook');
    const old = inside.sceneryGeometries;
    let freed = 0;
    for (const g of old) g.addEventListener('dispose', () => { freed++; });
    const atmosphere: Atmosphere = { timeOfDay: 'night', weather: 'rain' };
    world.update(still({ atmosphere, world: 'w4' }));
    expect(rebuilds).toHaveBeenCalledTimes(1);
    expect(freed).toBe(old.length);
    expect(world.currentLook.sky).toBe(resolveBeachLook(atmosphere, beachLookOf('w4')).sky);
    // The same frame again changes nothing, and a new weather alone keeps the scenery.
    world.update(still({ atmosphere, world: 'w4' }));
    expect(rebuilds).toHaveBeenCalledTimes(1);
    const now = inside.sceneryGeometries;
    world.update(still({ atmosphere: { ...atmosphere, weather: 'snow' }, world: 'w4' }));
    expect(rebuilds).toHaveBeenCalledTimes(2);
    expect(inside.sceneryGeometries).toBe(now);
    world.dispose();
  });

  it('changes only with the engine\'s tier, on a frame with no live ball, frees just what it replaces, and grows nothing', () => {
    const atmosphere: Atmosphere = { timeOfDay: 'sunset', weather: 'rain' };
    const world = new BeachWorld(defaultLook, null, { atmosphere });
    const scenery = beachScenery('endless', ALL);
    const draw = (s: BeachPlayState) => world.update(beachScene(s, { width: PHONE.w, height: PHONE.h, insets: boardInsets(48), clock: s.tick / 500, reducedMotion: false, design: 'island', atmosphere, scenery }));
    type Held = BufferGeometry | Material;
    const held = () => {
      const { geometries, materials } = gpuResourcesOf(world.scene), owned = world.ownedResources();
      return new Set<Held>([...geometries, ...materials, ...owned.geometries, ...owned.materials]);
    };
    const freed = new Map<Held, number>(), watched = new Set<Held>();
    const watch = (all: Set<Held>) => {
      for (const r of all) {
        if (watched.has(r)) continue;
        watched.add(r);
        (r as BufferGeometry).addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1));
      }
    };
    const steps: { world: BeachWorldId; tier: number; replaced: number; size: number }[] = [];
    const first = createBeachPlay('endless', 20, false, 'solo', 'gentle', 0);
    draw(first);
    let now = held(), shown = world.currentLook.id;
    const size = now.size;
    watch(now);
    playLadder(21, {}, (s, before) => {
      // Only a frame that could change the scenery, and the frame after it, needs drawing here.
      const quiet = !s.balls.some(live);
      if (s.tier === before.tier && s.pendingTier === null && s.tick % 250 > 8) return;
      draw(s);
      if (world.currentLook.id === shown) {
        expect(s.tier).toBe(before.tier);
        expect(freed.size).toBe(steps.reduce((n, t) => n + t.replaced, 0));
        return;
      }
      expect(s.tier).toBe(before.tier + 1);
      expect(quiet, `tier ${s.tier} changed the beach in a rally`).toBe(true);
      shown = world.currentLook.id;
      const next = held(), gone = [...now].filter(r => !next.has(r));
      // Each geometry the step took off the beach is freed once, and nothing still drawn is.
      expect(gone.every(r => freed.get(r) === 1)).toBe(true);
      expect([...next].some(r => freed.has(r))).toBe(false);
      steps.push({ world: shown, tier: s.tier, replaced: gone.length, size: next.size });
      watch(next);
      now = next;
    });
    expect(steps.map(t => [t.tier, t.world])).toEqual([[1, 'w2'], [2, 'w3'], [3, 'w4'], [4, 'w5'], [5, 'w6']]);
    // The same number of pieces is on the GPU at every tier.
    expect(steps.every(t => t.size === size && t.replaced === steps[0].replaced && t.replaced > 0)).toBe(true);
    world.dispose();
    expect([...watched].filter(r => freed.get(r) !== 1)).toEqual([]);
  });
});
