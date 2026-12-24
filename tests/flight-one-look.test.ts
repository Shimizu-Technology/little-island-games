/**
 * p1.13b: Fruit Bat Flight has one look, the child's Islander riding Tavi through the raised forest. This file pins
 * what every stage the game draws builds and draws, frame by frame, against a record taken at ae202802 (p1.13's
 * merge, build 34), before the glider era's code was taken out.
 *
 * Each stage is built the way the game builds it: a level's and Endless's as play/Board.tsx does, Number Canopy's
 * with play/canopyStage.ts itself, and the two "Show me" lessons as play/ShowMe.tsx does. Each is flown for a fixed
 * number of frames by the test pilot (or a scripted Number Canopy round) at a phone held upright and on its side,
 * with the default look under a clear day and the heaviest ride under a rainy night. At every sampled frame it
 * records the draw calls, triangles and meshes, and at the end every light.
 *
 * `tests/fixtures/flight-one-look-ae202802.json` was written once at ae202802 by running this file with
 * FLIGHT_RECORD set to its path. It is never regenerated: a change that means to change Fruit Bat's look says so,
 * and is reviewed as one.
 *
 * It also pins the glider era's retirement (p1.13b): its files are gone, nothing under `src` names its switch or its
 * rider, and every stage, in every mode, flies the ride through the raised forest on every frame it samples.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Color, Light, Mesh } from 'three';
import type { Atmosphere } from '../src/atmosphere/palette';
import { accessories, builds, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { flightLevel, FLYING_WORLDS, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyLevels, RINGS } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { CanopyRun } from '../src/arcade/games/fruit-bat-flight/play/canopyRun';
import { createCanopyStage } from '../src/arcade/games/fruit-bat-flight/play/canopyStage';
import { endlessScenery } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { FLIGHT_GLIDERS, flightGlider } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import type { RaisedForest } from '../src/arcade/games/fruit-bat-flight/three/raisedForest';
import { buildRide } from '../src/arcade/games/fruit-bat-flight/three/ride';
import { createRingsSlot, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { wantsTap } from './helpers/flight';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const RECORD = 'tests/fixtures/flight-one-look-ae202802.json';
const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST === '1' ? 2_400_000 : 900_000;

/** A phone held upright and on its side, with the header's share of the top the board clears (Board.tsx `clearShare`). */
const SIZES = [
  { label: '390x844', w: 390, h: 844, clear: 0.24 },
  { label: '844x390', w: 844, h: 390, clear: 0.16 },
] as const;

type Design = (typeof FLIGHT_GLIDERS)[keyof typeof FLIGHT_GLIDERS];

/** The ride rig's triangles (Tavi, his saddle and the Islander on it). */
function rideTriangles(look: IslanderLook, design: Design): number {
  const materials = createMaterials({ curved: false });
  const rig = buildRide(look, materials, design);
  let t = 0;
  rig.root.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh && m.visible) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
  });
  rig.dispose();
  materials.dispose();
  return t;
}

/** The heaviest ride a child can choose, one category at a time (as tests/flight-raised-worlds.test.ts), then its saddle. */
function heaviestRide(): { look: IslanderLook; outfit: keyof typeof FLIGHT_GLIDERS } {
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) {
      const t = rideTriangles({ ...look, [key]: option }, flightGlider('island'));
      if (t > most) [most, best] = [t, option];
    }
    look = { ...look, [key]: best };
  };
  pick('build', builds);
  pick('outfit', outfits);
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('accessory', accessories);
  let outfit: keyof typeof FLIGHT_GLIDERS = 'island', most = -1;
  for (const id of Object.keys(FLIGHT_GLIDERS) as (keyof typeof FLIGHT_GLIDERS)[]) {
    const t = rideTriangles(look, FLIGHT_GLIDERS[id]);
    if (t > most) [most, outfit] = [t, id];
  }
  return { look, outfit };
}

type Who = { label: string; look: IslanderLook; outfit: keyof typeof FLIGHT_GLIDERS; sky: Atmosphere };

/**
 * Every stage, built as the game builds it. The boards hand the saved outfit's design and the Home sky; the lessons
 * draw Sunset Forest with no sky of their own.
 */
const STAGES: readonly { name: string; build: (who: Who) => FlightStage; fly: 'level' | 'endless' | 'canopy'; level?: FlightLevel }[] = [
  ...FLYING_WORLDS.map(w => ({
    name: `${w}-1`,
    level: flightLevel(`${w}-1`)!,
    fly: 'level' as const,
    build: (who: Who) => new FlightStage({ world: w, look: who.look, atmosphere: who.sky, gliderDesign: flightGlider(who.outfit) }),
  })),
  {
    name: 'endless',
    fly: 'endless',
    build: (who: Who) => {
      const scenery = endlessScenery();
      return new FlightStage({ world: scenery[0], scenery, look: who.look, atmosphere: who.sky, gliderDesign: flightGlider(who.outfit) });
    },
  },
  { name: 'learn-1', fly: 'canopy', build: (who: Who) => createCanopyStage(who.look, who.sky, flightGlider(who.outfit)) },
  {
    name: 'lesson',
    level: flightLevel('w1-1')!,
    fly: 'level',
    build: (who: Who) => new FlightStage({ world: 'w1', look: who.look, gliderDesign: flightGlider(who.outfit) }),
  },
  {
    name: 'canopy lesson',
    fly: 'canopy',
    build: (who: Who) => new FlightStage({ world: 'w1', look: who.look, rings: createRingsSlot, gliderDesign: flightGlider(who.outfit) }),
  },
];

type Sample = { frame: number; drawCalls: number; triangles: number; meshes: number };
type Drawn = { samples: Sample[]; lights: string[]; worlds: string[] };

/** Every mesh in the scene graph, drawn or not. */
const meshCount = (stage: FlightStage) => {
  let n = 0;
  stage.world.scene.traverse(o => { if ((o as Mesh).isMesh) n++; });
  return n;
};
/** Every light, as it is set at the end. */
const lightsOf = (stage: FlightStage) => {
  const out: string[] = [];
  stage.world.scene.traverse(o => {
    const l = o as Light & { groundColor?: Color };
    if (l.isLight) out.push(`${l.type} ${l.color.getHexString()} ${l.groundColor?.getHexString() ?? '-'} ${l.intensity} ${l.position.toArray().join(',')} ${l.visible}`);
  });
  return out;
};
const sample = (stage: FlightStage, frame: number): Sample => ({ frame, ...stage.world.measureFrameStats(), meshes: meshCount(stage) });
/** Whether `o` hangs in the stage's scene. */
const inScene = (stage: FlightStage, o: { parent: unknown }) => {
  for (let p = o.parent as { parent: unknown } | null; p; p = p.parent as { parent: unknown } | null) if (p === stage.world.scene) return true;
  return false;
};
/** The stage carries the ride, drawn, through the raised forest, drawn. */
function ridesThroughTheForest(stage: FlightStage, where: string) {
  const raised = (stage.world as unknown as { raised: RaisedForest }).raised;
  expect(stage.world.rider.kind, `${where}: the ride`).toBe('ride');
  expect(stage.world.rider.root.visible && inScene(stage, stage.world.rider.root), `${where}: the ride is drawn`).toBe(true);
  expect(raised.root.visible && inScene(stage, raised.root), `${where}: the raised forest is drawn`).toBe(true);
}
/** Fly one stage at one size for its share of frames and record what it drew. */
function fly(stage: (typeof STAGES)[number], who: Who, size: (typeof SIZES)[number]): Drawn {
  const s = stage.build(who);
  s.setClearTop(size.clear);
  const samples: Sample[] = [];
  const worlds = new Set<string>();
  if (stage.fly === 'canopy') {
    const run = new CanopyRun(canopyLevels[0], 7, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
    const rings: { -readonly [K in keyof FlightRingsExtra]: FlightRingsExtra[K] } = { x: 0, numbers: [0, 0, 0], heights: [0, 0, 0], chosen: null, result: null };
    let hover = 0;
    for (let i = 0; i < 60 * 20 && run.view().phase !== 'cleared'; i++) {
      const v = run.view();
      // The child waits 0.6 s in front of the rings, then taps the answer.
      if (v.phase === 'hover' && v.chosen === null && ++hover > 36) {
        hover = 0;
        run.ring(RINGS.find(k => v.question.choices[k] === v.question.answer)!);
      }
      run.tick(FRAME);
      const now = run.view();
      Object.assign(rings, { x: now.rings.x, numbers: now.rings.numbers, heights: now.rings.heights, chosen: now.chosen, result: now.result ? { index: now.result.index, right: now.result.right, clock: now.result.seconds } : null });
      s.setRings(rings);
      s.update(run.stage(now), FRAME, size.w, size.h, false, stage.name === 'canopy lesson' ? undefined : who.sky, []);
      if (i % 30 === 0) {
        samples.push(sample(s, i));
        ridesThroughTheForest(s, `${stage.name} ${size.label} frame ${i}`);
      }
      worlds.add(s.world.worldId);
    }
  } else {
    const level = stage.fly === 'endless' ? ('endless' as const) : stage.level!;
    const run = new FlightRun(level, 3, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    // Endless flies on past its first change of scenery (25 trees); a level flies its first 12 seconds.
    const frames = stage.fly === 'endless' ? 60 * 75 : 60 * 12;
    for (let i = 0; i < frames && !run.result(); i++) {
      const v = run.view();
      if (v.phase === 'start' || v.phase === 'hover' || v.phase === 'ready' || (v.phase === 'fly' && wantsTap(v))) run.tap();
      run.step(FRAME);
      s.update(run.view(), FRAME, size.w, size.h, false, stage.name === 'lesson' ? undefined : who.sky, run.moments, run.cheers, run.tailwind());
      if (i % 30 === 0) {
        samples.push(sample(s, i));
        ridesThroughTheForest(s, `${stage.name} ${size.label} frame ${i}`);
      }
      worlds.add(s.world.worldId);
    }
  }
  const drawn = { samples, lights: lightsOf(s), worlds: [...worlds] };
  s.dispose();
  return drawn;
}

const FLIGHT = 'src/arcade/games/fruit-bat-flight';
/**
 * The glider era's switch and rider, built from fragments so `git grep` for them finds nothing in the repo, these
 * lines included.
 */
const RETIRED = [['RIDE', '_LOOK'], ['rides', 'Tavi'], ['picture', 'Rides'], ['wholeGame', 'Rides'], ['buildFlight', 'Rider'], ['createTavi', 'Slot']].map(parts => parts.join(''));
/**
 * Two shared files keep one stale comment each that names the switch: their comment lines were outside p1.13b's
 * approved shared hunks. Only a comment line is let through, one at most per file.
 */
const STALE_COMMENT = new Set(['src/arcade/plays.tsx', 'src/arcade/presentation.ts']);

describe('the glider era is retired (p1.13b)', () => {
  it('has no switch, no glider-era words file and no glider or companion Tavi', () => {
    for (const gone of ['play/switch.ts', 'play/rideLook.ts', 'three/glider.ts', 'three/tavi.ts']) expect(existsSync(`${FLIGHT}/${gone}`), gone).toBe(false);
  });

  it('names none of its switch or rider anywhere under src', () => {
    const hits: { file: string; line: string }[] = [];
    for (const name of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
      const file = `src/${name.replaceAll('\\', '/')}`;
      if (!/\.(ts|tsx|js|jsx|mjs)$/.test(file)) continue;
      for (const line of readFileSync(file, 'utf8').split('\n')) if (RETIRED.some(word => line.includes(word))) hits.push({ file, line: line.trim() });
    }
    const comment = (line: string) => line.startsWith('//') || line.startsWith('*') || line.startsWith('/*');
    expect(hits.filter(h => !(STALE_COMMENT.has(h.file) && comment(h.line)))).toEqual([]);
    for (const file of STALE_COMMENT) expect(hits.filter(h => h.file === file).length, file).toBeLessThanOrEqual(1);
  });
});

describe('every stage Fruit Bat draws', () => {
  it('builds and draws exactly what it drew at ae202802: the same draw calls, triangles, meshes and lights, frame by frame', () => {
    const heaviest = heaviestRide();
    const whos: Who[] = [
      { label: 'default look, clear day', look: defaultLook, outfit: 'island', sky: { timeOfDay: 'day', weather: 'clear' } },
      { label: 'heaviest ride, rainy night', look: heaviest.look, outfit: heaviest.outfit, sky: { timeOfDay: 'night', weather: 'rain' } },
    ];
    const drawn: Record<string, Drawn> = {};
    for (const stage of STAGES) for (const who of whos) for (const size of SIZES) drawn[`${stage.name} | ${who.label} | ${size.label}`] = fly(stage, who, size);
    // Endless really changed its scenery, so the record covers a swap.
    for (const who of whos) for (const size of SIZES) expect(drawn[`endless | ${who.label} | ${size.label}`].worlds.length, 'Endless changed world').toBeGreaterThan(1);
    const now = { heaviest, drawn };
    const out = process.env.FLIGHT_RECORD;
    if (out) {
      writeFileSync(out, `${JSON.stringify(now, null, 1)}\n`);
      return;
    }
    const record = JSON.parse(readFileSync(RECORD, 'utf8')) as typeof now;
    expect(now.heaviest).toEqual(record.heaviest);
    for (const key of Object.keys(record.drawn)) expect(now.drawn[key], key).toEqual(record.drawn[key]);
    expect(Object.keys(now.drawn)).toEqual(Object.keys(record.drawn));
    // The limits every raised test keeps hold here too.
    for (const d of Object.values(now.drawn)) for (const s of d.samples) {
      expect(s.drawCalls).toBeLessThanOrEqual(120);
      expect(s.triangles).toBeLessThanOrEqual(120_000);
    }
  }, SLOW);
});
