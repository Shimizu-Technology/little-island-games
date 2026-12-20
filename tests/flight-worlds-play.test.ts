/**
 * p2.07 (issue #191): the world ideas on screen match the rules. Real proved flights are flown through
 * the board's own frame (play/frame.ts: the rules, then the forest), so what is checked is what a child
 * sees: drift and breathing drawn where they count, gust streaks showing the gust's way at least a second
 * before it blows (a still arrow under Reduce Motion), the tailwind pulse drawn from the speed the rules
 * fly, and Endless changing scenery every 25 trees, W1 to W6 and round again, with the rules untouched.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, SRGBColorSpace, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import type { WorldId } from '../src/arcade/types';
import { decodeSteps, fly, type Step } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { courseFor, midAt, openAt } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { flightStep, seconds, type FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { FLYING_WORLDS, flightLevel, flightLevels, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { provedFlight } from '../src/arcade/games/fruit-bat-flight/flight/proved';
import { engineOn } from '../src/arcade/games/fruit-bat-flight/flight/prove';
import { DT } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FLIGHT_3D, endlessScenery } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { drawFlightFrame } from '../src/arcade/games/fruit-bat-flight/play/frame';
import { ENDLESS_SCENERY_TREES, FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { STILL_ARROW_BOX, STILL_ARROW_PT, STILL_CHEVRON_PT, STILL_CUE_PILL, STILL_CUE_SLOTS, STILL_CUE_TAILWIND } from '../src/arcade/games/fruit-bat-flight/play/stillCueLook';
import {
  FLIGHT_LOOKS,
  FlightWorld,
  GUST_EDGE,
  GUST_INK,
  TAILWIND_OPACITY,
  tailwindLength,
  tailwindStrength,
  tailwindTint,
  weatherFireflyGeometry,
  weatherLeafGeometry,
  weatherRainGeometry,
  weatherSnowGeometry,
  WORLD_H,
} from '../src/arcade/games/fruit-bat-flight/three';
import { RIDER_BOX } from '../src/arcade/games/fruit-bat-flight/three/tavi';
import { flightView, ISLANDER_OVAL_W, MAX_FLIGHT_SPEED_H } from '../src/arcade/games/fruit-bat-flight/three/view';
import { flightHudItems, hudBox, hudFit, HUD_STYLE, type HudScreen } from '../src/arcade/games/fruit-bat-flight/play/layout';
import type { FlightProofs } from '../scripts/arcade/prove-flight';
import { FLIGHT_SCREENS, roundHeader } from './helpers/flight-header';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));

type Batch = { mesh: InstancedMesh };
type Internals = {
  trunks: { lit: Batch; ink: Batch }[];
  goldenFruit: { lit: Batch; ink: Batch };
  trailFruit: { lit: Batch; ink: Batch };
  floorA: Batch;
  floorB: Batch;
  windStreaks: Batch;
  tailwindStreaks: Batch;
  decor: Batch;
  skyMesh: Mesh;
  orbMesh: Mesh;
  ridgeFar: Batch;
  ridgeNear: Batch;
  farTreesA: Batch;
  farTreesB: Batch;
  cloudsA: Batch;
  cloudsB: Batch;
};
const internals = (stage: FlightStage) => stage.world as unknown as Internals;
const m4 = new Matrix4();
const matrices = (b: Batch) => Array.from({ length: b.mesh.visible ? b.mesh.count : 0 }, (_, i) => (b.mesh.getMatrixAt(i, m4), m4.elements.slice()));

type Seen = { run: FlightRun; stage: FlightStage; before: FlightState; changed: WorldId | null };
type FlyOptions = { width?: number; height?: number; reduced?: boolean; scenery?: readonly WorldId[]; visit?: (seen: Seen) => void; onStage?: (stage: FlightStage) => void };

/**
 * Flies recorded steps through a FlightRun and a FlightStage exactly as the board does, a frame of four
 * ticks at a time; a frame is cut short where a step falls, so every tap lands on its own tick.
 */
function flyBoard(level: FlightLevel | 'endless', steps: readonly Step[], o: FlyOptions = {}) {
  const run = new FlightRun(level, 0, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  const stage = new FlightStage({ world: level === 'endless' ? 'w1' : level.world, scenery: o.scenery, look: defaultLook });
  o.onStage?.(stage);
  let k = 0;
  for (let frames = 0; frames < 200_000; frames++) {
    const s = run.state;
    while (k < steps.length && steps[k].time <= s.time) {
      expect(steps[k].input, 'clear flights only tap').toBe('tap');
      run.tap();
      k++;
    }
    if (run.result()) break;
    const ticks = k < steps.length ? Math.max(1, Math.min(4, steps[k].time - s.time)) : 4;
    if (!run.moving && k >= steps.length && s.phase !== 'start') break;
    const was = stage.world.worldId;
    drawFlightFrame(run, stage, ticks * DT, o.width ?? 390, o.height ?? 844, o.reduced ?? false);
    o.visit?.({ run, stage, before: s, changed: stage.world.worldId !== was ? stage.world.worldId : null });
  }
  return { run, stage };
}

const levelSteps = (level: FlightLevel) => decodeSteps(proofs.levels[level.id][level.seeds[0]].clear.off);

describe('drift and breathing are drawn from the values that count', () => {
  it('draws every opening edge within 1% of H of where the rules count it, frame by frame, in every world that moves its openings', () => {
    const worst: Record<string, number> = {};
    for (const id of ['w3-8', 'w4-8', 'w5-1', 'w5-8', 'w6-8'] as const) {
      const level = flightLevel(id)!;
      const course = courseFor(level, level.seeds[0]);
      let compared = 0;
      worst[id] = 0;
      flyBoard(level, levelSteps(level), {
        visit: ({ run, stage }) => {
          const s = run.state;
          const t = seconds(s.time);
          const drawn = matrices(internals(stage).trunks[0].lit).concat(matrices(internals(stage).trunks[1].lit));
          s.trees.forEach((p, j) => {
            const tree = course.tree(s.first + j);
            const half = openAt(tree, p.open, t, s.x) / 2;
            const mid = midAt(tree, t, s.x);
            const halves = drawn.filter(e => Math.abs(e[12] - tree.x * WORLD_H) < 1e-6);
            if (!halves.length) return;
            const low = halves.find(e => e[5] > 0)!;
            const high = halves.find(e => e[5] < 0)!;
            const err = Math.max(Math.abs(low[13] / WORLD_H - (mid - half)), Math.abs(high[13] / WORLD_H - (mid + half)));
            worst[id] = Math.max(worst[id], err);
            expect(err, `${id} tree ${s.first + j} at ${t.toFixed(3)} s`).toBeLessThan(0.01);
            compared++;
          });
        },
      });
      expect(compared, id).toBeGreaterThan(1000);
    }
    console.log('drawn opening edge against the rules, worst (H):', worst);
  });
});

/** Gusts in a flight: for each, its direction, when it began blowing, and what was drawn in the second before. */
function gustsOf(level: FlightLevel | 'endless', steps: readonly Step[], reduced: boolean, scenery?: readonly WorldId[]) {
  const frames: { t: number; mode: string | null; dir: number; streaks: number[]; arrows: number[] }[] = [];
  flyBoard(level, steps, {
    reduced,
    scenery,
    visit: ({ run, stage }) => {
      const s = run.state;
      const w = internals(stage);
      // A streak or arrow points up when its turn about z is 0, down when it is half a turn.
      const way = (e: number[]) => Math.sign(e[5]);
      frames.push({
        t: seconds(s.time),
        mode: s.wind?.mode ?? null,
        dir: s.wind?.dir ?? 0,
        streaks: matrices(w.windStreaks).filter(e => Math.hypot(e[4], e[5]) >= 0.5).map(way),
        // Under Reduce Motion the HUD's still arrow (play/StillCue.tsx): the way the HUD shows, if any.
        arrows: run.currentHud.gust === null ? [] : [run.currentHud.gust],
      });
    },
  });
  const gusts: { dir: number; at: number; before: typeof frames }[] = [];
  for (let i = 1; i < frames.length; i++)
    if (frames[i].mode === 'blowing' && frames[i - 1].mode !== 'blowing')
      gusts.push({ dir: frames[i].dir, at: frames[i].t, before: frames.filter(f => f.t >= frames[i].t - 1 && f.t < frames[i].t) });
  return gusts;
}

describe('gust streaks show the gust\'s way at least a second before it blows', () => {
  const gustLevels = () => flightLevels().filter(l => l.recipe.gust);

  it('in every level with gusts: at least ten full streaks, all pointing the gust\'s way, on every frame of the second before', () => {
    let checked = 0;
    for (const level of gustLevels()) {
      const gusts = gustsOf(level, levelSteps(level), false);
      expect(gusts.length, level.id).toBeGreaterThan(2);
      for (const g of gusts) {
        expect(g.before.length, `${level.id} gust at ${g.at}`).toBeGreaterThanOrEqual(59);
        for (const f of g.before) {
          expect(f.streaks.length, `${level.id} gust at ${g.at.toFixed(2)} s: streaks at ${f.t.toFixed(3)} s`).toBeGreaterThanOrEqual(10);
          expect(new Set(f.streaks), `${level.id} gust at ${g.at.toFixed(2)} s: way at ${f.t.toFixed(3)} s`).toEqual(new Set([g.dir]));
        }
        checked++;
      }
    }
    console.log('gusts checked across', gustLevels().length, 'levels:', checked);
  });

  it('under Reduce Motion: no streaks in the forest, and the HUD\'s one still arrow points the gust\'s way through the second before', () => {
    for (const id of ['w4-1', 'w5-4', 'w6-8'] as const) {
      const level = flightLevel(id)!;
      for (const g of gustsOf(level, levelSteps(level), true))
        for (const f of g.before) {
          expect(f.streaks, id).toEqual([]);
          expect(f.arrows, `${id} gust at ${g.at.toFixed(2)} s`).toEqual([g.dir]);
        }
    }
  });
});

describe('Dawn Canopy\'s tailwind pulse can be seen, and is the pulse the rules fly', () => {
  it('draws the share of speed the rules fly on every frame, longer dashes at the fastest; under Reduce Motion the HUD\'s still chevron in three steps', () => {
    for (const id of ['w6-1', 'w6-8'] as const) {
      const level = flightLevel(id)!;
      const course = courseFor(level, level.seeds[0]);
      const plain = level.recipe.speed;
      let worst = 0;
      const lengths: { u: number; len: number }[] = [];
      flyBoard(level, levelSteps(level), {
        visit: ({ run, stage }) => {
          const s = run.state;
          const shown = stage.world.tailwindShown;
          // Held by a pause, "Tap to fly" or the count, the pulse stays (the freezing test below); otherwise none.
          if (s.phase !== 'fly') {
            if (!['ready', 'count', 'paused'].includes(s.phase)) expect(shown, `${id} ${s.phase}`).toBeNull();
            return;
          }
          // The speed the rules fly this moment, measured from one tick of the engine itself.
          const next = flightStep(s, { type: 'tick' }, DT);
          if (next.phase !== 'fly') return;
          const measured = (next.x - s.x) / DT / plain - 1;
          worst = Math.max(worst, Math.abs(shown! - measured));
          const u = tailwindStrength({ share: shown!, amp: level.recipe.tailwind!.amp });
          const line = matrices(internals(stage).tailwindStreaks)[0];
          // A dash lies forward: its length is its x scale.
          if (line) lengths.push({ u, len: Math.hypot(line[0], line[1]) });
        },
      });
      expect(worst, id).toBeLessThan(1e-9);
      expect(course.recipe(0).tailwind).not.toBeNull();
      // Visible: at the pulse's fastest the dashes are about three times as long as at its slowest.
      const fast = lengths.filter(l => l.u > 0.95);
      const slow = lengths.filter(l => l.u < 0.05);
      expect(fast.length && slow.length, id).toBeTruthy();
      const avg = (xs: typeof lengths) => xs.reduce((a, l) => a + l.len, 0) / xs.length;
      expect(avg(fast) / avg(slow), id).toBeGreaterThan(2.5);
      expect(avg(fast), id).toBeCloseTo(tailwindLength(1), 1);
    }
    // Reduce Motion: no dashes in the forest, and the HUD's one still chevron that never scales smoothly: three
    // steps, from the same pulse the rules fly, bigger when faster.
    const level = flightLevel('w6-3')!;
    const steps: { u: number; step: number }[] = [];
    flyBoard(level, levelSteps(level), {
      reduced: true,
      visit: ({ run, stage }) => {
        if (run.state.phase !== 'fly') return;
        expect(internals(stage).tailwindStreaks.mesh.count).toBe(0);
        const step = run.currentHud.tailwindStep;
        expect(step, 'a chevron while the tailwind flies').not.toBeNull();
        steps.push({ u: tailwindStrength({ share: stage.world.tailwindShown!, amp: level.recipe.tailwind!.amp }), step: step! });
      },
    });
    expect(new Set(steps.map(s => s.step))).toEqual(new Set([0, 1, 2]));
    for (const s of steps) expect(s.step, `strength ${s.u.toFixed(3)}`).toBe(s.u < 1 / 3 ? 0 : s.u < 2 / 3 ? 1 : 2);
    // Its steps on the screen (points): smallest at the slowest, largest at the fastest, never under 20 pt.
    expect(STILL_CHEVRON_PT[0]).toBeGreaterThanOrEqual(20);
    expect(STILL_CHEVRON_PT[0] < STILL_CHEVRON_PT[1] && STILL_CHEVRON_PT[1] < STILL_CHEVRON_PT[2]).toBe(true);
  });

  it('draws no tailwind in any world without one, nor in Endless', () => {
    for (const w of FLYING_WORLDS.slice(0, 5)) {
      const level = flightLevel(`${w}-8`)!;
      expect(level.recipe.tailwind, w).toBeNull();
      let frames = 0;
      flyBoard(level, levelSteps(level).slice(0, 40), {
        visit: ({ stage }) => {
          frames++;
          expect(stage.world.tailwindShown).toBeNull();
          expect(internals(stage).tailwindStreaks.mesh.count).toBe(0);
        },
      });
      expect(frames).toBeGreaterThan(100);
    }
  });
});

describe('Endless travels through the worlds every 25 trees, with the rules untouched', () => {
  let steps: Step[] = [];
  const builders: { calls: number; restore: (() => void)[] } = { calls: 0, restore: [] };
  const every = (): WorldId[] => [...FLYING_WORLDS];

  beforeAll(() => {
    // The planning bot flies Endless far enough to see every world and Sunset Forest again.
    const seed = provedFlight().endlessSeeds[0];
    const e = engineOn(courseFor('endless', seed), null);
    const flight = fly(e.engine, e.create(seed, false), { stop: s => s.passed >= 6 * ENDLESS_SCENERY_TREES + 6, maxSeconds: 400 });
    expect(flight.state.passed).toBeGreaterThanOrEqual(6 * ENDLESS_SCENERY_TREES + 6);
    steps = flight.steps;
    // Count every scenery builder call, in every world.
    for (const look of Object.values(FLIGHT_LOOKS)) {
      const sc = look!.scenery as unknown as Record<string, unknown>;
      for (const key of ['trunk', 'trunkInk', 'crown', 'floor', 'farHill', 'nearHill', 'farTree', 'cloud'] as const) {
        const f = sc[key] as ((...a: unknown[]) => unknown) | null;
        if (!f) continue;
        sc[key] = (...a: unknown[]) => (builders.calls++, f(...a));
        builders.restore.push(() => (sc[key] = f));
      }
    }
  }, 600_000);
  afterAll(() => builders.restore.forEach(r => r()));

  it('changes world as tree 26, 51, ... comes up, in order W1 to W6 and round again, each prepared ahead and swapped in building nothing', () => {
    const changes: { to: WorldId; next: number }[] = [];
    let perFrame = 0;
    flyBoard('endless', steps, {
      scenery: every(),
      // Building the first world, before the first frame, is not a frame.
      onStage: () => (builders.calls = 0),
      visit: ({ run, stage, changed }) => {
        const v = run.view();
        perFrame = Math.max(perFrame, builders.calls);
        if (changed) {
          changes.push({ to: changed, next: v.next!.index });
          expect(builders.calls, `building on the frame that changed to ${changed}`).toBe(0);
        }
        builders.calls = 0;
        void stage;
      },
    });
    expect(changes).toEqual([
      { to: 'w2', next: 25 },
      { to: 'w3', next: 50 },
      { to: 'w4', next: 75 },
      { to: 'w5', next: 100 },
      { to: 'w6', next: 125 },
      { to: 'w1', next: 150 },
    ]);
    // A piece a frame while preparing: never more than one builder on any frame.
    expect(perFrame).toBeLessThanOrEqual(1);
  });

  it('flies exactly the same flight with the scenery travelling or staying in Sunset Forest: the same rules state, the same place drawn, every frame', () => {
    const on: { state: string; rider: number[]; camera: number[] }[] = [];
    const record = (into: typeof on) => ({ run, stage }: Seen) =>
      into.push({
        state: JSON.stringify(run.state),
        rider: [stage.world.riderPlacementNow.worldX, stage.world.riderPlacementNow.worldY, stage.world.noseAngleDeg],
        camera: stage.world.camera.position.toArray(),
      });
    const worlds = new Set<WorldId>();
    flyBoard('endless', steps, { scenery: every(), visit: seen => (record(on)(seen), worlds.add(seen.stage.world.worldId)) });
    const off: typeof on = [];
    flyBoard('endless', steps, { scenery: ['w1'], visit: seen => (record(off)(seen), expect(seen.stage.world.worldId).toBe('w1')) });
    expect(worlds.size).toBe(6);
    expect(on.length).toBe(off.length);
    for (let i = 0; i < on.length; i++) {
      expect(on[i].state, `rules state at frame ${i}`).toBe(off[i].state);
      expect(on[i].rider, `drawn Islander at frame ${i}`).toEqual(off[i].rider);
      expect(on[i].camera, `camera at frame ${i}`).toEqual(off[i].camera);
    }
  });

  it('brings in gusts from tree 40 with the same streaks, a second ahead, in whatever world it is in', () => {
    const gusts = gustsOf('endless', steps, false, every());
    expect(gusts.length).toBeGreaterThan(5);
    for (const g of gusts)
      for (const f of g.before) {
        expect(f.streaks.length).toBeGreaterThanOrEqual(10);
        expect(new Set(f.streaks)).toEqual(new Set([g.dir]));
      }
  });

  it('follows each world\'s switch: today and at the checkpoint Endless stays in Sunset Forest; with every world on it visits all six', () => {
    const served = FLIGHT_3D as Set<string>;
    const was = [...served];
    try {
      served.clear();
      expect(endlessScenery()).toEqual(['w1']);
      for (const w of ['w1', 'endless']) served.add(w);
      expect(endlessScenery()).toEqual(['w1']);
      // At the checkpoint the stage never changes or prepares a world.
      let prepare: ReturnType<typeof vi.spyOn> | null = null;
      let set: ReturnType<typeof vi.spyOn> | null = null;
      const { run, stage } = flyBoard('endless', steps, {
        scenery: endlessScenery(),
        onStage: st => {
          prepare = vi.spyOn(st.world, 'prepareWorld');
          set = vi.spyOn(st.world, 'setWorld');
        },
        visit: ({ stage: st }) => expect(st.world.worldId).toBe('w1'),
      });
      expect(run.state.passed).toBeGreaterThan(6 * ENDLESS_SCENERY_TREES);
      expect(prepare).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled();
      stage.dispose();
      for (const w of ['w2', 'w3', 'w4', 'w5', 'w6', 'learn']) served.add(w);
      expect(endlessScenery()).toEqual(every());
    } finally {
      served.clear();
      for (const w of was) served.add(w);
    }
  });
});

describe('the next tree is on screen at least 1.5 s before it arrives, in every world, on every screen', () => {
  const SIZES = [
    [390, 844], [320, 568], // phones, portrait
    [844, 390], [568, 320], // phones, landscape
    [820, 1180], [1180, 820], [1024, 1366], [1366, 1024], // iPads, both ways
  ] as const;
  /** The spec's look-ahead, written here and not read from the view it checks. */
  const AHEAD_SECONDS = 1.5;
  /** The fastest a level flies: its speed at the top of its tailwind's pulse. */
  const topSpeed = (level: FlightLevel) => level.recipe.speed * (1 + (level.recipe.tailwind?.amp ?? 0));
  const fastest = FLYING_WORLDS.map((world) => flightLevels().filter((l) => l.world === world).reduce((a, b) => (topSpeed(b) > topSpeed(a) ? b : a)));

  it("flies each world's fastest level at its top speed no faster than the view was sized for", () => {
    expect(fastest.map((l) => l.world)).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    for (const level of fastest) expect(topSpeed(level), level.id).toBeLessThanOrEqual(MAX_FLIGHT_SPEED_H + 1e-12);
  });

  it("shows a third of each tree, through the board's own camera, 1.5 s before its near edge meets the Islander", () => {
    const tightest: Record<string, number> = {};
    for (const level of fastest) {
      const course = courseFor(level, level.seeds[0]);
      for (const [width, height] of SIZES) {
        const label = `${level.id} ${width}x${height}`;
        // For each frame: when it was, and how far across the screen a third of each drawn tree reaches (1 = the right edge).
        const frames: { t: number; x: number; shown: Map<number, number> }[] = [];
        flyBoard(level, levelSteps(level), {
          width, height,
          visit: ({ run, stage }) => {
            const s = run.state;
            // Where trunks are drawn (the matrices hold 32-bit floats).
            const drawn = matrices(internals(stage).trunks[0].lit).concat(matrices(internals(stage).trunks[1].lit)).map((e) => e[12]);
            const shown = new Map<number, number>();
            s.trees.forEach((_, j) => {
              const tree = course.tree(s.first + j);
              if (!drawn.some((x) => Math.abs(x - tree.x * WORLD_H) < 1e-4)) return;
              const p = new Vector3((tree.x - tree.width / 2 + tree.width / 3) * WORLD_H, tree.mid * WORLD_H, 0).project(stage.world.camera);
              shown.set(s.first + j, (p.x + 1) / 2);
            });
            frames.push({ t: seconds(s.time), x: s.x, shown });
          },
        });
        const last = frames.at(-1)!;
        let checked = 0;
        for (let i = 1; i < level.target; i++) {
          const tree = course.tree(i);
          const arrives = frames.find((f) => f.x + ISLANDER_OVAL_W / 2 >= tree.x - tree.width / 2);
          if (!arrives || arrives === last) continue;
          // The last frame drawn at or before 1.5 s earlier.
          const before = frames.filter((f) => f.t <= arrives.t - AHEAD_SECONDS).at(-1);
          if (!before) continue;
          const reach = before.shown.get(i);
          expect(reach, `${label}: tree ${i} not drawn 1.5 s before it arrives`).toBeDefined();
          expect(reach!, `${label}: tree ${i}`).toBeLessThanOrEqual(1 + 1e-9);
          tightest[`${width}x${height}`] = Math.max(tightest[`${width}x${height}`] ?? 0, reach!);
          checked++;
        }
        expect(checked, label).toBeGreaterThanOrEqual(level.target - 4);
      }
    }
    console.log('furthest a tree\'s third reached across the screen 1.5 s before arriving (1 = right edge):', tightest);
  });
});

/** CIE76 colour difference between two sRGB hex colours. */
function contrast(a: string, b: string): number {
  const lab = (hex: string) => {
    const { r, g, b: bl } = new Color(hex).convertLinearToSRGB();
    const lin = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
    const [R, G, B] = [lin(r), lin(g), lin(bl)];
    const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
    const [x, y, z] = [(0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, 0.2126 * R + 0.7152 * G + 0.0722 * B, (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883];
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** The colours a geometry is drawn in. */
const colours = (g: BufferGeometry) => {
  const c = g.getAttribute('color');
  return new Set(Array.from({ length: c.count }, (_, i) => `#${new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()}`));
};
/** A gust shape's two inks: the body (drawn in front) and the outline behind it. */
function inksOf(g: BufferGeometry): { body: string; edge: string } {
  const c = g.getAttribute('color');
  const p = g.getAttribute('position');
  const front = new Map<string, number>();
  for (let i = 0; i < c.count; i++) {
    const hex = `#${new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()}`;
    front.set(hex, Math.max(front.get(hex) ?? -Infinity, p.getZ(i)));
  }
  expect(front.size, 'a gust shape is drawn in two inks').toBe(2);
  const [body, edge] = [...front.entries()].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
  return { body, edge };
}

describe('the tailwind never looks like a gust warning', () => {
  it("shares no shape, geometry, material or tint with the gust's streaks, and is drawn behind them, under every sky", () => {
    for (const timeOfDay of timesOfDay) {
      const world = new FlightWorld('w6', defaultLook, { atmosphere: { timeOfDay, weather: 'clear' } });
      const w = world as unknown as Internals;
      expect(w.tailwindStreaks.mesh.geometry, `${timeOfDay}: a tailwind geometry is a gust's`).not.toBe(w.windStreaks.mesh.geometry);
      expect(w.tailwindStreaks.mesh.material, `${timeOfDay}: a tailwind material is a gust's`).not.toBe(w.windStreaks.mesh.material);
      // Its own see-through material, used by nothing else in the scene.
      const mat = w.tailwindStreaks.mesh.material as MeshBasicMaterial;
      expect(mat.transparent && mat.opacity).toBeLessThanOrEqual(0.6);
      world.scene.traverse((o) => {
        const m = o as InstancedMesh;
        if (m.isMesh && m !== w.tailwindStreaks.mesh) expect(m.material, m.name).not.toBe(mat);
      });
      // Shapes: a flat forward dash with no curl, against an upright curled ribbon.
      const box = (g: BufferGeometry) => (g.computeBoundingBox(), g.boundingBox!.getSize(new Vector3()));
      const dash = box(w.tailwindStreaks.mesh.geometry);
      const ribbon = box(w.windStreaks.mesh.geometry);
      expect(dash.x / dash.y, 'dash lies forward, long and thin').toBeGreaterThan(10);
      expect(ribbon.y / ribbon.x, 'the gust ribbon stands up').toBeGreaterThan(2);
      // Tint: none of the gust's colours (how much less it stands out is measured with the gust warning below).
      const tint = tailwindTint(world.look.sky).toLowerCase();
      expect([...colours(w.tailwindStreaks.mesh.geometry)], timeOfDay).toEqual([tint]);
      for (const c of colours(w.windStreaks.mesh.geometry)) expect(tint, timeOfDay).not.toBe(c);
      // Drawn behind the gust streaks.
      expect(w.tailwindStreaks.mesh.renderOrder).toBeLessThan(w.windStreaks.mesh.renderOrder);
      world.dispose();
    }
  });
});

/** WCAG relative luminance of an sRGB hex colour (three's Color holds it linear). */
const luminance = (hex: string) => { const c = new Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
/** WCAG contrast ratio between two colours, 1 to 21. */
const wcag = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (hi + 0.05) / (lo + 0.05); };
/** A see-through colour over a background, blended as the screen blends it (in sRGB). */
const overSrgb = (bg: string, fg: string, opacity: number) => {
  const [p, q] = [new Color(bg), new Color(fg)].map(c => c.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace));
  return `#${new Color().setRGB(p.r + (q.r - p.r) * opacity, p.g + (q.g - p.g) * opacity, p.b + (q.b - p.b) * opacity, SRGBColorSpace).getHexString()}`;
};

describe('the gust warning is the clearest moving cue, under every sky and weather', () => {
  /** WCAG's bar for graphics that carry meaning: the streak's core or rim, whichever stands out more, against what lies right beside it. */
  const GUST_BAR = 3;
  /**
   * Every colour the forest draws behind the playfield, read from the shapes themselves as the screen shows them: the sky, the sun or
   * moon, the far land and its haze, far trees, clouds, Rainforest Falls' water and the decor. All are unlit and unfogged (kit3d's
   * glowFlat), so the drawn colour is the vertex colour, blended across each triangle: every corner, every edge's middle and the middle.
   */
  const drawnBehind = (w: Internals) => {
    const out = new Set<string>();
    const c = new Color();
    for (const mesh of [w.skyMesh, w.orbMesh, ...[w.ridgeFar, w.ridgeNear, w.farTreesA, w.farTreesB, w.cloudsA, w.cloudsB, w.decor].map(b => b.mesh)]) {
      const g = mesh.geometry;
      const col = g.getAttribute('color');
      if (!col) continue;
      const index = g.getIndex();
      const n = index ? index.count : col.count;
      const at = (k: number) => (index ? index.getX(k) : k);
      for (let i = 0; i + 2 < n; i += 3) {
        const v = [at(i), at(i + 1), at(i + 2)].map(j => [col.getX(j), col.getY(j), col.getZ(j)]);
        const mix = (ws: number[]) => [0, 1, 2].map(ch => ws[0] * v[0][ch] + ws[1] * v[1][ch] + ws[2] * v[2][ch]);
        for (const ws of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]) {
          const [r, g2, b] = mix(ws);
          out.add(`#${c.setRGB(r, g2, b).getHexString()}`);
        }
      }
    }
    return out;
  };
  /**
   * The least the core or its rim stands out (whichever more) from any colour at all: every WCAG luminance from black to
   * white, in steps of 1/1000. Covers what is lit (floorA, floorB, the falling leaves) under any light.
   */
  const leastOverLuminance = (ink: { body: string; edge: string }) => {
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const body = luminance(ink.body), edge = luminance(ink.edge);
    let least = Infinity;
    for (let i = 0; i <= 1000; i++) least = Math.min(least, Math.max(ratio(body, i / 1000), ratio(edge, i / 1000)));
    return least;
  };
  /** The Home weather's own particles, read from the shapes the forest draws. */
  const particles = (() => {
    const of = (g: BufferGeometry) => { const out = [...colours(g)]; g.dispose(); return out; };
    return { clear: [], leaves: of(weatherLeafGeometry()), snow: of(weatherSnowGeometry()), rain: of(weatherRainGeometry()), fireflies: of(weatherFireflyGeometry()) } as Record<string, string[]>;
  })();

  // Gusts blow in Trade Wind Ridge, Rainforest Falls and Dawn Canopy, and in Endless from tree 40, which by
  // then travels through every world: so every world's sky is measured.
  it(`stands at least ${GUST_BAR}:1 (WCAG luminance) from every colour drawn behind it and every weather particle, in every world, sky and weather, always above the tailwind`, () => {
    const low: string[] = [];
    const least: Record<string, string> = {};
    let measured = 0;
    for (const id of FLYING_WORLDS)
      for (const timeOfDay of timesOfDay)
        for (const weather of weatherKinds) {
          const world = new FlightWorld(id, defaultLook, { atmosphere: { timeOfDay, weather } });
          const w = world as unknown as Internals;
          const where = `${id} ${timeOfDay} ${weather}`;
          const ink = inksOf(w.windStreaks.mesh.geometry);
          const tail = tailwindTint(world.look.sky);
          const shown = (bg: string) => Math.max(wcag(ink.body, bg), wcag(ink.edge, bg));
          let leastHere = Infinity;
          for (const bg of drawnBehind(w)) {
            const d = shown(bg);
            leastHere = Math.min(leastHere, d);
            measured++;
            if (d < GUST_BAR) low.push(`${where}: streak ${ink.body}/${ink.edge} on ${bg}: ${d.toFixed(2)}`);
            const quiet = wcag(overSrgb(bg, tail, TAILWIND_OPACITY), bg);
            if (quiet >= d) low.push(`${where}: the tailwind (${quiet.toFixed(2)}) stands out more than the streak (${d.toFixed(2)}) on ${bg}`);
          }
          // Snow, rain, leaves and fireflies pass in front: the core or its rim always stands clear of them.
          for (const p of particles[weather]) {
            const d = shown(p);
            if (d < GUST_BAR) low.push(`${where}: ${ink.body}/${ink.edge} against ${p}: ${d.toFixed(2)}`);
          }
          // The lit shapes (the floor's two variants and the falling leaves) take each sky's light, so their drawn colour
          // is not their vertex colour: the core and rim stand clear of every luminance there is, so of any colour lit at all.
          const byLuminance = leastOverLuminance(ink);
          if (byLuminance < GUST_BAR) low.push(`${where}: ${ink.body}/${ink.edge} over the lit floor and leaves: ${byLuminance.toFixed(2)} at some luminance`);
          least[where.replace(` ${weather}`, '')] = leastHere.toFixed(2);
          world.dispose();
        }
    console.log(`least WCAG contrast of the gust streak (core or rim) over ${measured} drawn colours:`, least);
    expect(low).toEqual([]);
  });

  it(`in the HUD too: the still arrow (core or rim) and the tailwind chevron each stand ${GUST_BAR}:1 from their own light pill over any sky`, () => {
    // The pill is nearly opaque; what shows through it ranges from black to white.
    const [r, g, b, a] = STILL_CUE_PILL.background.match(/[\d.]+/g)!.map(Number);
    const pill = `#${new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace).getHexString()}`;
    const low: string[] = [];
    for (const behind of ['#000000', '#ffffff', '#87ceeb', '#ffd54f', '#2e7d32', '#1a1f3a']) {
      const bg = overSrgb(behind, pill, a);
      const arrow = Math.max(wcag(GUST_INK, bg), wcag(GUST_EDGE, bg));
      const chevron = wcag(STILL_CUE_TAILWIND, bg);
      if (arrow < GUST_BAR) low.push(`arrow on the pill over ${behind}: ${arrow.toFixed(2)}`);
      if (chevron < GUST_BAR) low.push(`chevron on the pill over ${behind}: ${chevron.toFixed(2)}`);
    }
    expect(low).toEqual([]);
    // The chevron is the tailwind's own teal, never a gust ink.
    expect([GUST_INK.toLowerCase(), GUST_EDGE.toLowerCase()]).not.toContain(STILL_CUE_TAILWIND.toLowerCase());
  });

  /** How wide a shape's triangles in one colour reach across the line at height y. */
  const across = (g: BufferGeometry, colour: string, y: number) => {
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    let x0 = Infinity;
    let x1 = -Infinity;
    for (let i = 0; i < p.count; i += 3) {
      if (`#${new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()}` !== colour) continue;
      const v = [0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k)] as const);
      for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) {
        if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
        const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
    }
    return x1 > x0 ? x1 - x0 : 0;
  };

  it('is a full stroke with a rim, not a hairline, and its head shows the way it pushes in one still frame', () => {
    const world = new FlightWorld('w4', defaultLook);
    const g = (world as unknown as Internals).windStreaks.mesh.geometry;
    const { body, edge } = inksOf(g);
    expect([body, edge]).toEqual([GUST_INK.toLowerCase(), GUST_EDGE.toLowerCase()]);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const at = (f: number) => min.y + f * (max.y - min.y);
    // The stem, from 40% to 70% of the way up: a full indigo core with its light rim on both sides.
    for (let f = 0.4; f <= 0.701; f += 0.05) {
      expect(across(g, body, at(f)), `stem core at ${f.toFixed(2)}`).toBeGreaterThanOrEqual(0.085);
      expect(across(g, edge, at(f)) - across(g, body, at(f)), `rim at ${f.toFixed(2)}`).toBeGreaterThanOrEqual(0.05);
    }
    // One end only is a head, much wider than the stem; it leads (+y, turned for a downward gust).
    const stem = across(g, body, at(0.55));
    let widest = { f: 0, w: 0 };
    for (let f = 0.01; f < 1; f += 0.01) if (across(g, body, at(f)) > widest.w) widest = { f, w: across(g, body, at(f)) };
    expect(widest.f, 'the head is at the leading end').toBeGreaterThan(0.75);
    expect(widest.w, 'the head is much wider than the stem').toBeGreaterThan(stem * 2.5);
    expect(across(g, body, at(0.03)), 'the tail is narrow').toBeLessThan(stem);
    world.dispose();
  });
});

describe('the gust warning never looks like golden fruit', () => {
  /** How far (CIE76) and how far round the colour wheel the gust's inks stand from the golden fruit a child chases. */
  const FRUIT_BAR = 30;
  const FRUIT_HUE = 60;
  const hue = (hex: string) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).h * 360;
  const hueApart = (a: string, b: string) => { const d = Math.abs(hue(a) - hue(b)) % 360; return Math.min(d, 360 - d); };

  it(`keeps the gust's core and rim at least ${FRUIT_BAR} (CIE76) and ${FRUIT_HUE} degrees of hue from the golden fruit's lit, shaded and outline colours`, () => {
    const world = new FlightWorld('w4', defaultLook);
    const w = world as unknown as Internals;
    // The fruit as drawn: its own colours, the same on its shaded side, and the deep outline it is drawn with;
    // and the lit mango as the day and sunset sheets show it, sampled from the screen.
    const lit = [...colours(w.goldenFruit.lit.mesh.geometry)];
    const shaded = lit.map(c => `#${new Color(c).multiplyScalar(0.55).getHexString()}`);
    const outline = `#${(w.goldenFruit.ink.mesh.material as MeshBasicMaterial).color.getHexString()}`;
    const onScreen = ['#e6b73c', '#e19726', '#e5a833', '#da9627', '#d1b144', '#c8912c'];
    const fruit = [...lit, ...shaded, outline, ...onScreen];
    // Every ink the gust is drawn in: the streaks' (the HUD's still arrow uses the same two).
    const inks = [...colours(w.windStreaks.mesh.geometry)];
    expect(inks.sort()).toEqual([GUST_EDGE.toLowerCase(), GUST_INK.toLowerCase()].sort());
    const near: string[] = [];
    let least = { d: Infinity, h: Infinity };
    // The near-white rim has almost no hue of its own: only its distance counts.
    for (const ink of inks)
      for (const f of fruit) {
        const d = contrast(ink, f);
        const h = ink === GUST_EDGE.toLowerCase() ? Infinity : hueApart(ink, f);
        least = { d: Math.min(least.d, d), h: Math.min(least.h, h) };
        if (d < FRUIT_BAR || h < FRUIT_HUE) near.push(`${ink} vs fruit ${f}: ${d.toFixed(1)}, ${h.toFixed(0)} degrees`);
      }
    console.log('gust ink nearest the golden fruit:', least.d.toFixed(1), 'CIE76,', least.h.toFixed(0), 'degrees of hue');
    expect(near).toEqual([]);
    world.dispose();
  });
});

describe('Reduce Motion: the still cues stand in the HUD, in one slot kept for them, never in the forest', () => {
  /**
   * #381's eight screens. Each round is checked under the tallest header it can show (tests/helpers/flight-header.ts:
   * the shared header's own rule, #413, for its round line, with its dare where it has one), and under its HUD as the
   * board lays it out for that header (play/layout.ts), Reduce Motion's slot and Helper's five hearts showing.
   * Landscape's bar is 48 pt below the top inset.
   */
  const SCREENS = FLIGHT_SCREENS;
  type Screen = (typeof SCREENS)[number];
  type Round = FlightLevel | 'endless';
  /** The tallest HUD pill at the largest text, rounded up (38.5 pt measured). */
  const HUD_PILL_MAX = 44;
  /** Endless's Finish at the largest text it allows (49.5 pt measured), rounded up. */
  const FINISH_MAX = 52;
  /** Where the portrait playfield's top may go at most (three/view.ts keeps 70% of the height for it, and leaves below). */
  const CLAMP = 0.28;
  /**
   * Where the slot can't stay above the clamp: upright, the header alone ends so low that the slot, at the HUD's top,
   * ends past it. Worked out from the rules, not named by screen, and pinned (`NO_ROOM_FOR_SLOT`: `*` is every round)
   * so it can't spread unseen. It must match what the rules work out both ways.
   */
  const noRoomForSlot = (s: Screen, header: number) => s.width < s.height && header + HUD_STYLE.top + STILL_CUE_PILL.height > CLAMP * s.height;
  /**
   * The smallest phone at the largest text, every round: the header is 136 to 139 pt and the clamp is at 159.
   * Agreed by the program lead, to be removed by p1.16 (#427).
   */
  const NO_ROOM_FOR_SLOT: Record<string, readonly string[]> = { '320x568 largest': ['*'] };
  const roundId = (r: Round) => (r === 'endless' ? 'endless' : r.id);
  const slotListed = (screen: string, r: Round) => (NO_ROOM_FOR_SLOT[screen] ?? []).some((p) => p === '*' || p === roundId(r));
  const headerOf = (s: Screen, text: 0 | 1, r: Round) => roundHeader(s, r)[text];
  /** The board's HUD for this round on this screen (Reduce Motion's slot in it), at its fitted cap. */
  const hudOf = (s: Screen, text: 0 | 1, r: Round) => {
    const scr: HudScreen = { width: s.width, height: s.height, insets: s.insets, overlayTop: headerOf(s, text, r), fontScale: text ? Infinity : 1, slot: true, view: flightView(s.width, s.height, undefined, s.width > s.height ? (headerOf(s, text, r) + 4) / s.height : 0) };
    const items = flightHudItems({ target: r === 'endless' ? null : r.target, fruitGoal: r === 'endless' ? null : r.fruitGoal, maxHearts: 5, finish: r === 'endless' });
    const fit = hudFit(items, scr);
    return hudBox(items, scr, fit.cap, fit.bare);
  };
  type Rect = { x0: number; x1: number; y0: number; y1: number };
  /** An instanced shape's box in the world: its geometry's box through its own matrix. */
  const boxOf = (b: Batch, e: number[]) => {
    const g = b.mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const { min: lo, max: hi } = g.boundingBox!;
    const m = new Matrix4().fromArray(e);
    const cs = [0, 1, 2, 3, 4, 5, 6, 7].map(k => new Vector3(k & 1 ? hi.x : lo.x, k & 2 ? hi.y : lo.y, k & 4 ? hi.z : lo.z).applyMatrix4(m));
    return { x0: Math.min(...cs.map(c => c.x)), x1: Math.max(...cs.map(c => c.x)), y0: Math.min(...cs.map(c => c.y)), y1: Math.max(...cs.map(c => c.y)), z1: Math.max(...cs.map(c => c.z)) };
  };
  const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

  /** The slot as the board lays it out: first in the portrait row, last in the landscape column (after `above` pills). */
  const slotOf = (s: Screen, text: 0 | 1, r: Round, above: number): Rect => {
    const top = headerOf(s, text, r) + HUD_STYLE.top;
    const x0 = s.insets.left + 10;
    const y0 = s.width > s.height ? top + above * (HUD_PILL_MAX + 6) : top;
    return { x0, x1: x0 + STILL_CUE_PILL.width, y0, y1: y0 + STILL_CUE_PILL.height };
  };
  /** The playfield's top share as the board sets it: below the portrait HUD, below the header in landscape. */
  const clearOf = (s: Screen, text: 0 | 1, r: Round) => ((s.width > s.height ? headerOf(s, text, r) : hudOf(s, text, r).y1) + HUD_STYLE.below) / s.height;

  it('keeps the slot inside the HUD at every size and text size: inside the safe areas, below the header, no taller than a pill, above the portrait clamp, above the bottom and Finish in landscape', () => {
    const fails: string[] = [];
    const past = new Set<string>();
    for (const s of SCREENS)
      for (const text of [0, 1] as const)
        for (const r of [...flightLevels(), 'endless' as const]) {
          const screen = `${s.width}x${s.height} ${text ? 'largest' : 'default'}`, label = `${screen} ${roundId(r)}`;
          const wide = s.width > s.height, header = headerOf(s, text, r);
          // Levels show trees, golden fruit, score and hearts above it in landscape; Endless only the score and hearts, with Finish below.
          const slot = slotOf(s, text, r, 4);
          if (slot.x0 < s.insets.left || slot.x1 > s.width - s.insets.right) fails.push(`${label}: outside the side insets`);
          if (slot.y0 < header) fails.push(`${label}: under the header`);
          if (wide) {
            if (slot.y1 > s.height - s.insets.bottom) fails.push(`${label}: below the bottom inset (${slot.y1} pt)`);
            const endless = slotOf(s, text, r, 2);
            if (endless.y1 > s.height - s.insets.bottom - 12 - FINISH_MAX) fails.push(`${label}: on Endless's Finish`);
          } else {
            const clamp = CLAMP * s.height;
            if (slot.y1 > clamp) {
              if (noRoomForSlot(s, header) && slotListed(screen, r)) past.add(label);
              else fails.push(`${label}: reaches ${slot.y1} pt, past the clamp at ${clamp.toFixed(0)} pt`);
            }
            // Where this test puts the slot is where the board's HUD row starts (play/layout.ts `hudBox`), and the slot fits across it.
            const hud = hudOf(s, text, r);
            if (slot.x0 !== hud.x0 || slot.y0 !== hud.y0 || slot.x1 > hud.x1) fails.push(`${label}: not at the start of the HUD row`);
          }
        }
    expect(fails).toEqual([]);
    // Every listed round is one: the list is no wider than what the rules work out.
    const listed = SCREENS.flatMap((s) => [0, 1].flatMap((text) => [...flightLevels(), 'endless' as const]
      .filter((r) => slotListed(`${s.width}x${s.height} ${text ? 'largest' : 'default'}`, r)).map((r) => `${s.width}x${s.height} ${text ? 'largest' : 'default'} ${roundId(r)}`)));
    expect([...past].sort(), 'where the slot ends past the clamp').toEqual(listed.sort());
    // The pill holds both cues at their largest, and is no taller than the HUD's own pills.
    expect(STILL_CUE_PILL.height).toBeLessThanOrEqual(HUD_PILL_MAX);
    expect(STILL_CUE_SLOTS.arrow.height).toBeGreaterThanOrEqual(STILL_ARROW_PT.blowing * STILL_ARROW_BOX.height);
    expect(STILL_CUE_SLOTS.arrow.width).toBeGreaterThanOrEqual(STILL_ARROW_PT.blowing * STILL_ARROW_BOX.width);
    expect(STILL_CUE_SLOTS.chevron.height).toBeGreaterThanOrEqual(Math.max(...STILL_CHEVRON_PT));
    // The sizes themselves, in points: never under 24 for the arrow, 20 for the chevron, at any step.
    expect(STILL_ARROW_PT.coming).toBeGreaterThanOrEqual(24);
    expect(Math.min(...STILL_CHEVRON_PT)).toBeGreaterThanOrEqual(20);
  });

  it('through whole flights with gusts and the tailwind, on all eight sizes at both text sizes: the forest draws no cue, and the slot never covers an opening still to come or its fruit', () => {
    let frames = 0;
    let shown = 0;
    const fails: string[] = [];
    const fail = (what: string) => { if (fails.length < 8) fails.push(what); };
    // w4-4 with its dare has the tallest header, so the lowest slot (184 pt on the smallest phone at the largest text).
    for (const id of ['w4-4', 'w4-8', 'w5-8', 'w6-8'] as const) {
      const level = flightLevel(id)!;
      const course = courseFor(level, level.seeds[0]);
      for (const s of SCREENS)
        for (const text of [0, 1] as const) {
          const { width, height } = s;
          const label = `${id} ${width}x${height} ${text ? 'largest' : 'default'}`;
          const slot = slotOf(s, text, level, 4);
          flyBoard(level, levelSteps(level), {
            width, height, reduced: true, onStage: (stage) => stage.setClearTop(clearOf(s, text, level)),
            visit: ({ run, stage }) => {
              frames++;
              const w = internals(stage);
              if (matrices(w.windStreaks).length || matrices(w.tailwindStreaks).length) fail(`${label}: the forest draws a cue at ${seconds(run.state.time).toFixed(2)} s`);
              const hud = run.currentHud;
              if (hud.gust !== null || hud.tailwindStep !== null) shown++;
              // The openings not yet flown through, and their fruit, as the board's camera shows them.
              const cam = stage.world.camera;
              const toScreen = (x0: number, x1: number, y0: number, y1: number, z: number): Rect => {
                const ps = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => new Vector3(x, y, z).project(cam));
                const xs = ps.map(p => ((p.x + 1) / 2) * width);
                const ys = ps.map(p => ((1 - p.y) / 2) * height);
                return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
              };
              const st = run.state;
              const t = seconds(st.time);
              const back = stage.world.rider.root.position.x - RIDER_BOX.back;
              st.trees.forEach((p, j) => {
                const tree = course.tree(st.first + j);
                if ((tree.x + tree.width / 2) * WORLD_H < back) return;
                const half = openAt(tree, p.open, t, st.x) / 2;
                const mid = midAt(tree, t, st.x);
                const open = toScreen((tree.x - tree.width / 2) * WORLD_H, (tree.x + tree.width / 2) * WORLD_H, (mid - half) * WORLD_H, (mid + half) * WORLD_H, 0);
                if (!overlap(slot, open)) return;
                fail(`${label}: the slot covers tree ${st.first + j}'s opening at ${t.toFixed(2)} s`);
              });
              for (const b of [w.goldenFruit.ink, w.trailFruit.ink])
                for (const e of matrices(b)) {
                  const f = boxOf(b, e);
                  if (f.x1 < back) continue;
                  if (overlap(slot, toScreen(f.x0, f.x1, f.y0, f.y1, f.z1))) fail(`${label}: the slot covers fruit at ${t.toFixed(2)} s`);
                }
            },
          });
        }
    }
    expect(fails).toEqual([]);
    expect(frames).toBeGreaterThan(20_000);
    expect(shown).toBeGreaterThan(3000);
    console.log('frames checked under Reduce Motion:', frames, 'with a HUD cue showing:', shown);
  });
});

describe("the tailwind freezes with everything else on Pause, on 'Tap to fly' and through the count", () => {
  for (const reduced of [false, true]) {
    it(reduced ? "its still chevron in the HUD under Reduce Motion" : 'its breeze dashes', () => {
      const level = flightLevel('w6-1')!;
      const steps = levelSteps(level);
      const run = new FlightRun(level, 0, false);
      const options = { active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} };
      run.configure(options);
      const stage = new FlightStage({ world: 'w6', look: defaultLook });
      const draw = () => drawFlightFrame(run, stage, 4 * DT, 390, 844, reduced);
      // The breeze dashes, and under Reduce Motion the HUD's still chevron step (the forest then draws no dashes).
      const drawn = () => [...matrices(internals(stage).tailwindStreaks).map(e => e.map(v => v.toFixed(9)).join(',')), `step ${run.currentHud.tailwindStep}`].join('|');
      let k = 0;
      // Fly about three seconds of the proved flight.
      while (seconds(run.state.time) < 3) {
        while (k < steps.length && steps[k].time <= run.state.time) {
          run.tap();
          k++;
        }
        draw();
      }
      expect(run.state.phase).toBe('fly');
      const flying = drawn();
      expect(flying.length, 'drawn while flying').toBeGreaterThan(0);
      run.configure({ ...options, active: false });
      for (let i = 0; i < 20; i++) draw();
      expect(run.state.phase).toBe('paused');
      expect(drawn(), 'paused').toBe(flying);
      run.configure(options);
      for (let i = 0; i < 20; i++) draw();
      expect(run.state.phase).toBe('ready');
      expect(drawn(), 'Tap to fly').toBe(flying);
      run.tap();
      let counted = 0;
      for (draw(); run.state.phase === 'count'; draw()) {
        expect(drawn(), 'count').toBe(flying);
        counted++;
      }
      expect(counted).toBeGreaterThan(10);
      // Flying again, the pulse carries on from where it was.
      for (let i = 0; i < 30; i++) draw();
      if (!reduced) expect(drawn(), 'moving again').not.toBe(flying);
      stage.dispose();
    });
  }
});
