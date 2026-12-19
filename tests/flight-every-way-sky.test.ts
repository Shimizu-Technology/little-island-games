/**
 * p2.11 (issue #195), skies and offline (spec: Everything around the game). Every Home sky and weather shows in
 * the game, in every world and in Number Canopy, through the stage the boards draw with, as the board hands it
 * the sky each frame (so a sky changed on Home mid-flight shows at once). And nothing in Fruit Bat makes a
 * network request: a guard on fetch, XMLHttpRequest and WebSocket stays untouched through a whole flight, both
 * "Show me" lessons and a whole Number Canopy round, each drawn through the real forest.
 */
import { readFileSync } from 'node:fs';
import type { InstancedMesh, Mesh } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import type { Atmosphere } from '../src/atmosphere/palette';
import { decodeSteps } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { answerRing, canopyLevels, type CanopyView } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { DT } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { CanopyRun } from '../src/arcade/games/fruit-bat-flight/play/canopyRun';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { drawFlightFrame } from '../src/arcade/games/fruit-bat-flight/play/frame';
import { CanopyLessonRound, canopyLesson, FlightLessonRound, flightLesson } from '../src/arcade/games/fruit-bat-flight/play/lesson';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { createRingsSlot, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import type { FlightProofs } from '../scripts/arcade/prove-flight';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
const FRAME = 1 / 60;
type Batches = Record<'starBatch' | 'weatherLeaves' | 'weatherSnow' | 'weatherRain' | 'weatherFireflies', { mesh: InstancedMesh }> & { skyMesh: Mesh };
const shown = (stage: FlightStage) => {
  const b = stage.world as unknown as Batches;
  const colour = b.skyMesh.geometry.getAttribute('color');
  return {
    stars: b.starBatch.mesh.count > 0,
    leaves: b.weatherLeaves.mesh.count > 0,
    snow: b.weatherSnow.mesh.count > 0,
    rain: b.weatherRain.mesh.count > 0,
    fireflies: b.weatherFireflies.mesh.count > 0,
    sky: Array.from(colour.array as ArrayLike<number>, (c) => c.toFixed(3)).join(','),
  };
};
const want = (a: Atmosphere) => ({ stars: a.timeOfDay === 'night', leaves: a.weather === 'leaves', snow: a.weather === 'snow', rain: a.weather === 'rain', fireflies: a.weather === 'fireflies' });
const SKIES: Atmosphere[] = timesOfDay.flatMap((timeOfDay) => weatherKinds.map((weather) => ({ timeOfDay, weather }) as Atmosphere));

describe('every Home sky and weather, in the game', () => {
  it.each(['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const)('%s: each sky and weather shows as the board hands it over, changed mid-flight', (world) => {
    const level = flightLevel(`${world}-1`)!;
    const run = new FlightRun(level, 0, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    // The board makes its stage with Home's sky, then hands the sky over every frame (Board.tsx).
    const stage = new FlightStage({ world, look: defaultLook, atmosphere: SKIES[0] });
    run.tap();
    const skies = new Map<string, string>();
    for (const sky of SKIES) {
      for (let i = 0; i < 20; i++) {
        if (!run.moving) run.tap();
        drawFlightFrame(run, stage, FRAME, 390, 844, false, sky);
      }
      const s = shown(stage);
      expect({ stars: s.stars, leaves: s.leaves, snow: s.snow, rain: s.rain, fireflies: s.fireflies }, `${sky.timeOfDay} ${sky.weather}`).toEqual(want(sky));
      if (skies.has(sky.timeOfDay)) expect(s.sky, `${sky.timeOfDay}: one sky whatever the weather`).toBe(skies.get(sky.timeOfDay));
      skies.set(sky.timeOfDay, s.sky);
    }
    // Day, sunset and night are three skies.
    expect(new Set(skies.values()).size).toBe(timesOfDay.length);
    stage.dispose();
  });

  it("Number Canopy: each sky and weather shows over the rings", () => {
    const level = canopyLevels[0];
    const run = new CanopyRun(level, 7, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
    const stage = new FlightStage({ world: 'w1', look: defaultLook, atmosphere: SKIES[0], rings: createRingsSlot });
    const skies = new Set<string>();
    for (const sky of SKIES) {
      for (let i = 0; i < 20; i++) {
        run.tick(FRAME);
        stage.update(run.stage(), FRAME, 390, 844, false, sky, []);
      }
      const s = shown(stage);
      expect({ stars: s.stars, leaves: s.leaves, snow: s.snow, rain: s.rain, fireflies: s.fireflies }, `${sky.timeOfDay} ${sky.weather}`).toEqual(want(sky));
      skies.add(`${sky.timeOfDay} ${s.sky}`);
    }
    expect(new Set([...skies].map((k) => k.split(' ')[1])).size).toBe(timesOfDay.length);
    stage.dispose();
  });
});

describe('offline: no network request anywhere in Fruit Bat', () => {
  const asked: string[] = [];
  beforeEach(() => {
    asked.length = 0;
    const refuse = (what: string) => (...a: unknown[]) => {
      asked.push(`${what} ${String(a[0] ?? '')}`);
      throw new Error(`${what} is not allowed: Fruit Bat plays offline`);
    };
    vi.stubGlobal('fetch', vi.fn(refuse('fetch')));
    vi.stubGlobal('XMLHttpRequest', class { constructor() { refuse('XMLHttpRequest')(); } });
    vi.stubGlobal('WebSocket', class { constructor(url: string) { refuse('WebSocket')(url); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a whole flight, both lessons and a whole Number Canopy round, each drawn in the forest under a sky with weather', () => {
    const sky = { timeOfDay: 'night', weather: 'rain' } as Atmosphere;
    // A whole proved flight of the last level, with Tavi, the effects and the weather.
    const level = flightLevel('w6-8')!;
    const run = new FlightRun(level, 0, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    const stage = new FlightStage({ world: level.world, look: defaultLook, atmosphere: sky });
    const steps = decodeSteps(proofs.levels[level.id][String(run.seed)].clear.off).filter((s) => s.input === 'tap');
    let k = 0;
    for (let f = 0; f < 40_000 && !run.result(); f++) {
      while (k < steps.length && steps[k].time <= run.state.time) {
        run.tap();
        k++;
      }
      const ticks = k < steps.length ? Math.max(1, Math.min(4, steps[k].time - run.state.time)) : 4;
      drawFlightFrame(run, stage, ticks * DT, 390, 844, false, sky);
    }
    expect(run.result()?.outcome).toBe('cleared');
    // The flying lesson, through the same forest.
    const lesson = new FlightLessonRound(flightLesson());
    for (let f = 0; f < 3600 && !lesson.done; f++) {
      lesson.advance(FRAME);
      stage.update(lesson.view(), FRAME, 390, 844, false, sky, lesson.take());
    }
    expect(lesson.done).toBe(true);
    stage.dispose();
    // Number Canopy: its lesson, then a whole round, answered ring by ring, each drawn with its rings as the lesson and the board draw them.
    const rings = new FlightStage({ world: 'w1', look: defaultLook, atmosphere: sky, rings: createRingsSlot });
    const ringsOf = (v: CanopyView): FlightRingsExtra => ({
      x: v.rings.x, numbers: v.rings.numbers, heights: v.rings.heights, chosen: v.chosen,
      result: v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null,
    });
    const math = new CanopyLessonRound(canopyLesson());
    let lessonFrames = 0;
    for (let f = 0; f < 3600 && !math.done; f++) {
      math.advance(FRAME);
      const v = math.view();
      rings.setRings(ringsOf(v));
      rings.update(math.run.stage(v), FRAME, 390, 844, false, sky);
      lessonFrames++;
    }
    expect(math.done).toBe(true);
    expect(lessonFrames).toBeGreaterThan(60);
    const canopy = new CanopyRun(canopyLevels[7], 11, false);
    canopy.configure({ active: true, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
    for (let f = 0; f < 60 * 600 && !canopy.result(); f++) {
      const v = canopy.view();
      if (v.phase === 'hover' && v.chosen === null) canopy.ring(answerRing(v.question));
      canopy.tick(FRAME);
      rings.setRings(ringsOf(canopy.view()));
      rings.update(canopy.stage(), FRAME, 390, 844, false, sky, []);
    }
    expect(canopy.result()?.outcome).toBe('cleared');
    rings.dispose();
    expect(asked).toEqual([]);
  });

  it('goes red for a request: the guard sees it', () => {
    expect(() => fetch('https://example.invalid/')).toThrow();
    expect(asked).toEqual(['fetch https://example.invalid/']);
  });
});
