/**
 * p2.07 (issue #191): the world ideas on screen match the rules. Real proved flights are flown through
 * the board's own frame (play/frame.ts: the rules, then the forest), so what is checked is what a child
 * sees: drift and breathing drawn where they count, gust streaks showing the gust's way at least a second
 * before it blows (a still arrow under Reduce Motion), the tailwind pulse drawn from the speed the rules
 * fly, and Endless changing scenery every 25 trees, W1 to W6 and round again, with the rules untouched.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, SRGBColorSpace, Vector3, type BufferGeometry, type InstancedMesh, type MeshBasicMaterial } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import type { WorldId } from '../src/arcade/types';
import { decodeSteps, fly, type Step } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { courseFor, midAt, openAt } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { flightStep, seconds, type FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { FLYING_WORLDS, flightLevel, flightLevels, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { provedFlight } from '../src/arcade/games/fruit-bat-flight/flight/proved';
import { engineOn } from '../src/arcade/games/fruit-bat-flight/flight/prove';
import { BOTTOM, DT } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FLIGHT_3D, endlessScenery } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import type { FlightHud } from '../src/arcade/games/fruit-bat-flight/play/hud';
import { drawFlightFrame } from '../src/arcade/games/fruit-bat-flight/play/frame';
import { ENDLESS_SCENERY_TREES, FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { STILL_CUE_PILL, STILL_CUE_SLOT, STILL_CUE_TAILWIND } from '../src/arcade/games/fruit-bat-flight/play/stillCueLook';
import {
  FLIGHT_LOOKS,
  FLOOR_FRONT_Z,
  FlightWorld,
  GUST_EDGE,
  GUST_INK,
  STILL_ARROW_BODY,
  STILL_ARROW_DRAWN,
  STILL_ARROW_PT,
  STILL_CHEVRON_PT,
  STILL_CUE_Z,
  TAILWIND_OPACITY,
  TAILWIND_STILL_OPACITY,
  tailwindEdge,
  tailwindLength,
  tailwindStrength,
  tailwindTint,
  weatherFireflyGeometry,
  weatherLeafGeometry,
  weatherRainGeometry,
  weatherSnowGeometry,
  windStillArrowGeometry,
  WORLD_H,
  type FlightWorldLook,
  type SkyMoodLook,
} from '../src/arcade/games/fruit-bat-flight/three';
import { fallsOf } from '../src/arcade/games/fruit-bat-flight/three/worldLooks';
import { RIDER_BOX, TAVI_REACH, TAVI_Z } from '../src/arcade/games/fruit-bat-flight/three/tavi';
import { ISLANDER_OVAL_W, MAX_FLIGHT_SPEED_H } from '../src/arcade/games/fruit-bat-flight/three/view';
import type { FlightProofs } from '../scripts/arcade/prove-flight';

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
  windStillArrows: Batch;
  tailwindStreaks: Batch;
  tailwindStill: Batch;
  decor: Batch;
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
        // The tailwind's forward arrow lies on its side (e[5] = 0); gust arrows point up or down.
        arrows: matrices(w.windStillArrows).filter(e => Math.abs(e[5]) > 1e-6).map(way),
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

  it('under Reduce Motion: no streaks, one still arrow pointing the gust\'s way through the second before', () => {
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
  it('draws the share of speed the rules fly on every frame, longer dashes at the fastest, a still chevron in three sizes under Reduce Motion', () => {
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
    // Reduce Motion: no dashes, and one still chevron that never scales smoothly: three sizes at most, bigger when faster.
    const level = flightLevel('w6-3')!;
    const sizes: { u: number; size: number }[] = [];
    flyBoard(level, levelSteps(level), {
      reduced: true,
      visit: ({ run, stage }) => {
        if (run.state.phase !== 'fly') return;
        expect(internals(stage).tailwindStreaks.mesh.count).toBe(0);
        const chevron = matrices(internals(stage).tailwindStill);
        expect(chevron.length).toBe(1);
        // It points forward and is never turned.
        expect(Math.abs(chevron[0][1]), 'turned').toBeLessThan(1e-9);
        sizes.push({ u: tailwindStrength({ share: stage.world.tailwindShown!, amp: level.recipe.tailwind!.amp }), size: Math.hypot(chevron[0][0], chevron[0][1]) });
      },
    });
    const steps = [...new Set(sizes.map(s => s.size.toFixed(6)))];
    expect(steps.length, `sizes ${steps}`).toBeLessThanOrEqual(3);
    const big = sizes.filter(s => s.u > 0.9).map(s => s.size);
    const small = sizes.filter(s => s.u < 0.1).map(s => s.size);
    // Its steps on the screen (points): smallest at the slowest, largest at the fastest.
    expect(Math.min(...big) / Math.max(...small)).toBeCloseTo(STILL_CHEVRON_PT[2] / STILL_CHEVRON_PT[0], 3);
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
/** What a see-through colour looks like over a background. */
const over = (bg: string, fg: string, opacity: number) => `#${new Color(bg).lerp(new Color(fg), opacity).getHexString()}`;

describe('the tailwind never looks like a gust warning', () => {
  it("shares no shape, geometry, material or tint with the gust's streaks and arrow, and is quieter than them under every sky", () => {
    for (const timeOfDay of timesOfDay) {
      const world = new FlightWorld('w6', defaultLook, { atmosphere: { timeOfDay, weather: 'clear' } });
      const w = world as unknown as Internals;
      const gust = [w.windStreaks, w.windStillArrows];
      const tail = [w.tailwindStreaks, w.tailwindStill];
      for (const t of tail)
        for (const g of gust) {
          expect(t.mesh.geometry, `${timeOfDay}: a tailwind geometry is a gust's`).not.toBe(g.mesh.geometry);
          expect(t.mesh.material, `${timeOfDay}: a tailwind material is a gust's`).not.toBe(g.mesh.material);
        }
      // Its own see-through material, used by nothing else in the scene.
      const mat = w.tailwindStreaks.mesh.material as MeshBasicMaterial;
      expect(mat.transparent && mat.opacity).toBeLessThanOrEqual(0.6);
      world.scene.traverse((o) => {
        const m = o as InstancedMesh;
        if (m.isMesh && m !== w.tailwindStreaks.mesh && m !== w.tailwindStill.mesh) expect(m.material, m.name).not.toBe(mat);
      });
      // Shapes: a flat forward dash with no curl, against an upright curled ribbon; a chevron with no shaft or cone.
      const box = (g: BufferGeometry) => (g.computeBoundingBox(), g.boundingBox!.getSize(new Vector3()));
      const dash = box(w.tailwindStreaks.mesh.geometry);
      const ribbon = box(w.windStreaks.mesh.geometry);
      expect(dash.x / dash.y, 'dash lies forward, long and thin').toBeGreaterThan(10);
      expect(ribbon.y / ribbon.x, 'the gust ribbon stands up').toBeGreaterThan(2);
      const chevron = box(w.tailwindStill.mesh.geometry);
      const arrow = box(w.windStillArrows.mesh.geometry);
      // Both are drawn to a size on screen (points, the Reduce Motion test below): the chevron never larger than the arrow.
      expect(Math.max(...STILL_CHEVRON_PT), 'chevron is never larger than the gust arrow').toBeLessThanOrEqual(STILL_ARROW_PT.blowing);
      expect(chevron.z, 'chevron is flat, its soft outline just behind it').toBeLessThan(0.02);
      expect(arrow.z, 'the gust arrow has its outline behind it').toBeGreaterThan(0.01);
      // Tint: none of the gust's colours (how much less it stands out is measured with the gust warning below).
      const sky = world.look.sky;
      const tint = tailwindTint(sky).toLowerCase();
      const edge = tailwindEdge(sky).toLowerCase();
      expect([...colours(w.tailwindStreaks.mesh.geometry)], timeOfDay).toEqual([tint]);
      expect([...colours(w.tailwindStill.mesh.geometry)].sort(), timeOfDay).toEqual([tint, edge].sort());
      for (const g of gust) for (const c of colours(g.mesh.geometry)) for (const t of [tint, edge]) expect(t, timeOfDay).not.toBe(c);
      // Drawn behind the gust streaks.
      expect(w.tailwindStreaks.mesh.renderOrder).toBeLessThan(w.windStreaks.mesh.renderOrder);
      world.dispose();
    }
  });
});

describe('the gust warning is the clearest moving cue, under every sky and weather', () => {
  /** How far (CIE76) a gust's ink must stand from everything it is seen against. */
  const GUST_BAR = 25;
  /** How far (CIE76) the still tailwind chevron, tint or outline, must stand from the leaves it sits on, so it is never faint. */
  const CHEVRON_BAR = 20;
  /** Everything a gust streak crosses in the sky: the sky, the far land and trees, the clouds and the haze, Rainforest Falls' water too. */
  const skyBehind = (look: FlightWorldLook, sky: SkyMoodLook) => [
    sky.skyTop, sky.skyMid, sky.skyHorizon, sky.ridgeFar, sky.ridgeFarHaze, sky.ridgeNear, sky.ridgeNearHaze,
    sky.farTree, sky.farTreeHaze, sky.cloudLit, sky.cloudShade, sky.fogColor,
    ...(look.id === 'w5' ? [fallsOf(sky.ridgeFar, sky.ridgeFarHaze), fallsOf(sky.ridgeNear, sky.ridgeNearHaze)] : []),
  ];
  /** The Home weather's own particles, read from the shapes the forest draws. */
  const particles = (() => {
    const of = (g: BufferGeometry) => { const out = [...colours(g)]; g.dispose(); return out; };
    return { clear: [], leaves: of(weatherLeafGeometry()), snow: of(weatherSnowGeometry()), rain: of(weatherRainGeometry()), fireflies: of(weatherFireflyGeometry()) } as Record<string, string[]>;
  })();

  // Gusts blow in Trade Wind Ridge, Rainforest Falls and Dawn Canopy, and in Endless from tree 40, which by
  // then travels through every world: so every world's sky is measured.
  it(`stands at least ${GUST_BAR} (CIE76) from every sky, far land and cloud it crosses, and its still arrow from every leaf floor, always above the tailwind`, () => {
    const low: string[] = [];
    const least: Record<string, string> = {};
    const chevronLeast: Record<string, number> = {};
    for (const id of FLYING_WORLDS)
      for (const timeOfDay of timesOfDay)
        for (const weather of weatherKinds) {
          const world = new FlightWorld(id, defaultLook, { atmosphere: { timeOfDay, weather } });
          const w = world as unknown as Internals;
          const look = world.look;
          const sky = look.sky;
          const where = `${id} ${timeOfDay} ${weather}`;
          const ribbon = inksOf(w.windStreaks.mesh.geometry);
          const arrow = inksOf(w.windStillArrows.mesh.geometry);
          const tail = tailwindTint(sky);
          let leastHere = Infinity;
          // The streaks: the indigo body alone clears the bar on everything behind it, and more than the tailwind does.
          for (const bg of skyBehind(look, sky)) {
            const d = contrast(ribbon.body, bg);
            leastHere = Math.min(leastHere, d);
            if (d < GUST_BAR) low.push(`${where}: streak ${ribbon.body} on ${bg}: ${d.toFixed(1)}`);
            const quiet = contrast(over(bg, tail, TAILWIND_OPACITY), bg);
            if (quiet >= d) low.push(`${where}: the tailwind (${quiet.toFixed(1)}) stands out more than the streak (${d.toFixed(1)}) on ${bg}`);
          }
          // The still arrow, below the playfield on the leaf floor: the same, against every row of leaves.
          // The still chevron there (Dawn Canopy's tailwind) is its tint with a soft outline of its own: never
          // faint, so one of the two always stands CHEVRON_BAR clear of the leaves, yet never as loud as the arrow.
          const tailEdge = tailwindEdge(sky);
          for (const bg of look.floor.flat()) {
            const d = contrast(arrow.body, bg);
            leastHere = Math.min(leastHere, d);
            if (d < GUST_BAR) low.push(`${where}: arrow ${arrow.body} on leaves ${bg}: ${d.toFixed(1)}`);
            const loud = Math.max(d, contrast(arrow.edge, bg));
            const chevron = Math.max(contrast(over(bg, tail, TAILWIND_STILL_OPACITY), bg), contrast(over(bg, tailEdge, TAILWIND_STILL_OPACITY), bg));
            if (id === 'w6') chevronLeast[`${timeOfDay} ${weather}`] = Math.min(chevronLeast[`${timeOfDay} ${weather}`] ?? Infinity, chevron);
            if (id === 'w6' && chevron < CHEVRON_BAR) low.push(`${where}: the tailwind chevron is faint on ${bg}: ${chevron.toFixed(1)}`);
            if (chevron >= loud) low.push(`${where}: the tailwind chevron (${chevron.toFixed(1)}) stands out more than the arrow (${loud.toFixed(1)}) on ${bg}`);
          }
          // Snow, rain, leaves and fireflies pass in front: the body or its outline always stands clear of them.
          for (const p of particles[weather])
            for (const ink of [ribbon, arrow]) {
              const d = Math.max(contrast(ink.body, p), contrast(ink.edge, p));
              if (d < GUST_BAR) low.push(`${where}: ${ink.body}/${ink.edge} against ${p}: ${d.toFixed(1)}`);
            }
          least[where.replace(` ${weather}`, '')] = leastHere.toFixed(1);
          world.dispose();
        }
    console.log('least contrast of the gust warning (streaks on the sky, still arrow on the leaves):', least);
    console.log('least contrast of the still tailwind chevron on Dawn Canopy\'s leaves:', Object.fromEntries(Object.entries(chevronLeast).map(([k, v]) => [k, v.toFixed(1)])));
    expect(low).toEqual([]);
  });

  it(`in the HUD too: on the HUD's dark pill over any sky, the arrow stands ${GUST_BAR} clear and the chevron is seen but quieter`, () => {
    // The pill is 72% opaque; what shows through it ranges from black to white.
    const [r, g, b, a] = STILL_CUE_PILL.background.match(/[\d.]+/g)!.map(Number);
    const pill = `#${new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace).getHexString(SRGBColorSpace)}`;
    const low: string[] = [];
    for (const behind of ['#000000', '#ffffff', '#87ceeb', '#ffd54f', '#2e7d32']) {
      const bg = over(behind, pill, a);
      const arrow = contrast(GUST_INK, bg);
      const chevron = contrast(over(bg, STILL_CUE_TAILWIND.colour, STILL_CUE_TAILWIND.opacity), bg);
      if (arrow < GUST_BAR) low.push(`arrow on the pill over ${behind}: ${arrow.toFixed(1)}`);
      if (chevron < CHEVRON_BAR) low.push(`chevron faint on the pill over ${behind}: ${chevron.toFixed(1)}`);
      if (chevron >= arrow) low.push(`chevron (${chevron.toFixed(1)}) louder than the arrow (${arrow.toFixed(1)}) over ${behind}`);
    }
    expect(low).toEqual([]);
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

  it('is a full stroke with an outline, not a hairline, and its head shows the way it pushes in one still frame', () => {
    const world = new FlightWorld('w4', defaultLook);
    const g = (world as unknown as Internals).windStreaks.mesh.geometry;
    const { body, edge } = inksOf(g);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const at = (f: number) => min.y + f * (max.y - min.y);
    // The stem, from 40% to 70% of the way up: a full indigo body with outline on both sides.
    for (let f = 0.4; f <= 0.701; f += 0.05) {
      expect(across(g, body, at(f)), `stem body at ${f.toFixed(2)}`).toBeGreaterThanOrEqual(0.085);
      expect(across(g, edge, at(f)) - across(g, body, at(f)), `outline at ${f.toFixed(2)}`).toBeGreaterThanOrEqual(0.04);
    }
    // One end only is a head, much wider than the stem; it leads (+y, turned for a downward gust).
    const stem = across(g, body, at(0.55));
    let widest = { f: 0, w: 0 };
    for (let f = 0.01; f < 1; f += 0.01) if (across(g, body, at(f)) > widest.w) widest = { f, w: across(g, body, at(f)) };
    expect(widest.f, 'the head is at the leading end').toBeGreaterThan(0.75);
    expect(widest.w, 'the head is much wider than the stem').toBeGreaterThan(stem * 2.5);
    expect(across(g, edge, at(0.03)), 'the tail is narrow').toBeLessThan(stem);
    world.dispose();
  });
});

describe('the gust warning never looks like golden fruit', () => {
  /** How far (CIE76) and how far round the colour wheel the gust's inks stand from the golden fruit a child chases. */
  const FRUIT_BAR = 30;
  const FRUIT_HUE = 60;
  const hue = (hex: string) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).h * 360;
  const hueApart = (a: string, b: string) => { const d = Math.abs(hue(a) - hue(b)) % 360; return Math.min(d, 360 - d); };

  it(`keeps the gust's ink and outline at least ${FRUIT_BAR} (CIE76) and ${FRUIT_HUE} degrees of hue from the golden fruit's lit, shaded and outline colours`, () => {
    const world = new FlightWorld('w4', defaultLook);
    const w = world as unknown as Internals;
    // The fruit as drawn: its own colours, the same on its shaded side, and the deep outline it is drawn with;
    // and the lit mango as the day and sunset sheets show it, sampled from the screen.
    const lit = [...colours(w.goldenFruit.lit.mesh.geometry)];
    const shaded = lit.map(c => `#${new Color(c).multiplyScalar(0.55).getHexString()}`);
    const outline = `#${(w.goldenFruit.ink.mesh.material as MeshBasicMaterial).color.getHexString()}`;
    const onScreen = ['#e6b73c', '#e19726', '#e5a833', '#da9627', '#d1b144', '#c8912c'];
    const fruit = [...lit, ...shaded, outline, ...onScreen];
    // Every ink the gust is drawn in: the streaks' and the still arrow's (the HUD arrow uses the same two).
    const inks = [...new Set([...colours(w.windStreaks.mesh.geometry), ...colours(w.windStillArrows.mesh.geometry)])];
    expect(inks.sort()).toEqual([GUST_EDGE.toLowerCase(), GUST_INK.toLowerCase()].sort());
    const near: string[] = [];
    let least = { d: Infinity, h: Infinity };
    for (const ink of inks)
      for (const f of fruit) {
        const d = contrast(ink, f);
        const h = hueApart(ink, f);
        least = { d: Math.min(least.d, d), h: Math.min(least.h, h) };
        if (d < FRUIT_BAR || h < FRUIT_HUE) near.push(`${ink} vs fruit ${f}: ${d.toFixed(1)}, ${h.toFixed(0)} degrees`);
      }
    console.log('gust ink nearest the golden fruit:', least.d.toFixed(1), 'CIE76,', least.h.toFixed(0), 'degrees of hue');
    expect(near).toEqual([]);
    world.dispose();
  });
});

describe('Reduce Motion: the still gust arrow and tailwind chevron, below the playfield in the leaves or in the HUD, clear of everything', () => {
  /** The eight screens, each with the share the real header and HUD take at its top (tests/flight-play-scene.test.ts). */
  const SIZES = [[390, 844, 0.24], [320, 568, 0.24], [844, 390, 0.16], [568, 320, 0.16], [820, 1180, 0.14], [1180, 820, 0.11], [1024, 1366, 0.14], [1366, 1024, 0.11]] as const;
  /** Where each screen shows them: in the leaves wherever the band below the playfield holds them, in the HUD on its side. */
  const WHERE: Record<string, 'leaves' | 'hud'> = {
    '390x844': 'leaves', '320x568': 'leaves', '844x390': 'hud', '568x320': 'hud',
    '820x1180': 'leaves', '1180x820': 'hud', '1024x1366': 'leaves', '1366x1024': 'leaves',
  };
  /** A HUD pill's height at the largest text the HUD allows (1.3 times): the cue's pill stands below the others. */
  const HUD_PILL_MAX = 40;
  /** A box (world units, at depth z) as the screen shows it, in points from the top left: its corners through the board's camera. */
  const onScreen = (camera: FlightStage['world']['camera'], width: number, height: number, x0: number, x1: number, y0: number, y1: number, z: number) => {
    const ps = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => new Vector3(x, y, z).project(camera));
    const xs = ps.map(p => ((p.x + 1) / 2) * width);
    const ys = ps.map(p => ((1 - p.y) / 2) * height);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  type Rect = ReturnType<typeof onScreen>;
  const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  /** An instanced shape's drawn box (or the box of its triangles in one colour): its geometry's box through its own matrix. */
  const boxOf = (b: Batch, e: number[], colour?: string) => {
    const g = b.mesh.geometry;
    let lo = new Vector3();
    let hi = new Vector3();
    if (colour) {
      const p = g.getAttribute('position');
      const c = g.getAttribute('color');
      lo.set(Infinity, Infinity, Infinity);
      hi.set(-Infinity, -Infinity, -Infinity);
      for (let i = 0; i < p.count; i++) {
        if (`#${new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()}` !== colour.toLowerCase()) continue;
        const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i));
        lo.min(v);
        hi.max(v);
      }
    } else {
      if (!g.boundingBox) g.computeBoundingBox();
      lo = g.boundingBox!.min;
      hi = g.boundingBox!.max;
    }
    const m = new Matrix4().fromArray(e);
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(k => new Vector3(k & 1 ? hi.x : lo.x, k & 2 ? hi.y : lo.y, k & 4 ? hi.z : lo.z).applyMatrix4(m));
    return {
      x0: Math.min(...corners.map(c => c.x)), x1: Math.max(...corners.map(c => c.x)),
      y0: Math.min(...corners.map(c => c.y)), y1: Math.max(...corners.map(c => c.y)),
      z0: Math.min(...corners.map(c => c.z)), z1: Math.max(...corners.map(c => c.z)), z: e[14],
    };
  };
  /** How near the camera an instance reaches (its depth plus its geometry's front, turned only about z). */
  const front = (b: Batch, e: number[]) => {
    const g = b.mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    return e[14] + Math.max(g.boundingBox!.max.z * e[10], g.boundingBox!.min.z * e[10]);
  };
  const KINDS = ['playfield', 'header', 'behind', 'trunk', 'opening', 'fruit', 'islander', 'tavi', 'offScreen', 'small', 'moved', 'both', 'where'] as const;

  /**
   * Checks one frame's still cues as the board shows them: the forest's in the leaves, or the HUD's pill (play/StillCue.tsx)
   * in the HUD column after the hearts, the left inset 10 pt, 6 pt between pills.
   */
  function checkFrame(stage: FlightStage, s: FlightState, hud: FlightHud, course: ReturnType<typeof courseFor>, size: { width: number; height: number; clear: number }, at: string, fail: (kind: typeof KINDS[number], what: string) => void, places: Set<string>, modes: Set<string>) {
    const { width, height, clear } = size;
    const w = internals(stage);
    const world = stage.world;
    const cam = world.camera;
    const t = seconds(s.time);
    const shape = (x0: number, x1: number, y0: number, y1: number, z: number) => onScreen(cam, width, height, x0, x1, y0, y1, z);
    const arrows = matrices(w.windStillArrows);
    const chevrons = matrices(w.tailwindStill);
    const inLeaves = stage.stillCuesInLeaves;
    modes.add(inLeaves ? 'leaves' : 'hud');
    const gust = s.wind !== null && s.wind.mode !== 'calm';
    // The things a cue must keep clear of: the Islander, Tavi, the openings not yet flown through and their fruit.
    const r = world.rider.root.position;
    const rider = shape(r.x - RIDER_BOX.back, r.x + RIDER_BOX.front, r.y - RIDER_BOX.below, r.y + RIDER_BOX.above, 0);
    const tavi = world.companion.drawnAt?.() ?? null;
    const taviBox = tavi && shape(tavi.x - TAVI_REACH, tavi.x + TAVI_REACH, tavi.y - TAVI_REACH, tavi.y + TAVI_REACH, TAVI_Z);
    const back = r.x - RIDER_BOX.back;
    const openings = s.trees.flatMap((p, j) => {
      const tree = course.tree(s.first + j);
      if ((tree.x + tree.width / 2) * WORLD_H < back) return [];
      const half = openAt(tree, p.open, t, s.x) / 2;
      const mid = midAt(tree, t, s.x);
      return [shape((tree.x - tree.width / 2) * WORLD_H, (tree.x + tree.width / 2) * WORLD_H, (mid - half) * WORLD_H, (mid + half) * WORLD_H, 0)];
    });
    const fruit = [w.goldenFruit.ink, w.trailFruit.ink].flatMap(b => matrices(b).map(e => boxOf(b, e))).filter(b => b.x1 >= back).map(b => shape(b.x0, b.x1, b.y0, b.y1, b.z1));
    const clearOf = (box: Rect, what: string) => {
      if (overlap(box, rider)) fail('islander', what);
      if (taviBox && overlap(box, taviBox)) fail('tavi', what);
      if (openings.some(b => overlap(box, b))) fail('opening', what);
      if (fruit.some(b => overlap(box, b))) fail('fruit', what);
      if (!(box.x0 >= 0 && box.x1 <= width && box.y0 >= 0 && box.y1 <= height)) fail('offScreen', `${what}: ${JSON.stringify(box)}`);
      if (box.y0 < clear * height) fail('header', what);
    };
    if (!inLeaves) {
      // In the HUD: the forest draws neither, and the pill stands in the HUD's column after the hearts.
      if (arrows.length || chevrons.length) fail('both', at);
      if (!gust && !stage.world.tailwindShown) return false;
      const above = 2 + (hud.target !== null ? 1 : 0) + (hud.fruitGoal !== null ? 1 : 0);
      const top = clear * height - 4 + 6 + above * (HUD_PILL_MAX + 6);
      clearOf({ x0: 10, x1: 10 + STILL_CUE_PILL.width, y0: top, y1: top + STILL_CUE_PILL.height }, `${at} (HUD)`);
      return true;
    }
    const cues = [...arrows.map(e => ({ kind: 'arrow', e, box: boxOf(w.windStillArrows, e), body: boxOf(w.windStillArrows, e, GUST_INK) })), ...chevrons.map(e => ({ kind: 'chevron', e, box: boxOf(w.tailwindStill, e), body: boxOf(w.tailwindStill, e) }))];
    if (!cues.length) return false;
    // What a cue must never be drawn behind: the front leaves and every trunk.
    const trunks = w.trunks.flatMap(b => matrices(b.ink).map(e => boxOf(b.ink, e)));
    const nearest = Math.max(...[w.floorA, w.floorB].flatMap(b => matrices(b).map(e => front(b, e))), ...trunks.map(b => b.z1));
    // Where the leaves' top edge shows at the front of the floor: everything above it on the screen is the playfield
    // (its own floor, y = 0 where the trees stand, shows higher still).
    const leafTop = ((1 - new Vector3(world.stillCueSpot.x, 0, FLOOR_FRONT_Z).project(cam).y) / 2) * height;
    const trunkRects = trunks.filter(b => b.y1 > 0).map(b => shape(b.x0, b.x1, Math.max(0, b.y0), b.y1, b.z1));
    for (const c of cues) {
      const box = shape(c.box.x0, c.box.x1, c.box.y0, c.box.y1, c.box.z);
      if (box.y0 <= leafTop) fail('playfield', `${at}: reaches ${box.y0.toFixed(1)} pt, the leaves' top edge shows at ${leafTop.toFixed(1)} pt`);
      if (c.box.z0 <= nearest) fail('behind', `${at}: at z ${c.box.z0.toFixed(2)}, leaves or a trunk reach ${nearest.toFixed(2)}`);
      if (trunkRects.some(b => overlap(box, b))) fail('trunk', at);
      clearOf(box, at);
      // Its size on the screen: the arrow's indigo body tip to tail, the chevron's long side.
      const body = shape(c.body.x0, c.body.x1, c.body.y0, c.body.y1, c.body.z);
      const long = Math.max(body.x1 - body.x0, body.y1 - body.y0);
      const least = c.kind === 'arrow' ? 24 : 20;
      if (long < least - 0.01) fail('small', `${at}: ${c.kind} ${long.toFixed(1)} pt`);
    }
    const spot = new Vector3(world.stillCueSpot.x, world.stillCueSpot.y, STILL_CUE_Z).project(cam);
    places.add(`${spot.x.toFixed(4)},${spot.y.toFixed(4)}`);
    return true;
  }

  it('on all eight sizes under the real header, through whole flights with gusts and the tailwind and with the Islander resting on the leaves: on the screen, out of the playfield and the header, never behind or over a tree, an opening or fruit, clear of the Islander and Tavi, never small, fixed', () => {
    let seen = 0;
    let resting = 0;
    const fails = Object.fromEntries(KINDS.map(k => [k, [] as string[]])) as Record<typeof KINDS[number], string[]>;
    const fail = (kind: typeof KINDS[number], what: string) => {
      if (fails[kind].length < 3) fails[kind].push(what);
    };
    for (const id of ['w4-8', 'w5-8', 'w6-8'] as const) {
      const level = flightLevel(id)!;
      const course = courseFor(level, level.seeds[0]);
      for (const [width, height, clear] of SIZES) {
        const size = { width, height, clear };
        const label = `${id} ${width}x${height}`;
        const places = new Set<string>();
        const modes = new Set<string>();
        // A second forest beside the board's, shown the same frames with the Islander resting on the leaves (y = BOTTOM),
        // as low as the rules let them go, so their box reaches down into the leaf band.
        const rest = new FlightStage({ world: level.world, look: defaultLook });
        rest.setClearTop(clear);
        flyBoard(level, levelSteps(level), {
          width, height, reduced: true, onStage: (stage) => stage.setClearTop(clear),
          visit: ({ run, stage }) => {
            const s = run.state;
            if (checkFrame(stage, s, run.currentHud, course, size, `${label} at ${seconds(s.time).toFixed(2)} s`, fail, places, modes)) seen++;
            if (s.phase !== 'fly' || s.time % 40 !== 0) return;
            const v = run.view();
            rest.update({ ...v, y: BOTTOM }, DT, width, height, true, undefined, [], [], run.tailwind());
            if (rest.world.rider.root.position.y - RIDER_BOX.below >= 0) fail('where', `${label}: the resting Islander's box stays above the leaves`);
            if (checkFrame(rest, s, run.currentHud, course, size, `${label} resting at ${seconds(s.time).toFixed(2)} s`, fail, new Set(), new Set())) resting++;
          },
        });
        rest.dispose();
        if (places.size > 1) fail('moved', `${label}: ${[...places].slice(0, 3)}`);
        if ([...modes].join() !== WHERE[`${width}x${height}`]) fail('where', `${label}: ${[...modes]}`);
      }
    }
    // The sizes themselves: never under 24 pt for the arrow's body, 20 pt for the chevron, at any step.
    expect(STILL_ARROW_PT.coming).toBeGreaterThanOrEqual(24);
    expect(Math.min(...STILL_CHEVRON_PT)).toBeGreaterThanOrEqual(20);
    expect(fails).toEqual(Object.fromEntries(KINDS.map(k => [k, []])));
    expect(seen).toBeGreaterThan(3000);
    expect(resting).toBeGreaterThan(300);
    console.log('frames checked with a still cue:', seen, 'and with the Islander resting on the leaves:', resting);
  });

  it("the arrow's outline reaches no further than the room kept for it in the leaves, and the HUD's pill holds both cues at their largest", () => {
    const g = windStillArrowGeometry();
    g.computeBoundingBox();
    const drawn = g.boundingBox!.max.y - g.boundingBox!.min.y;
    expect(drawn / STILL_ARROW_BODY).toBeLessThanOrEqual(STILL_ARROW_DRAWN);
    g.dispose();
    expect(STILL_CUE_SLOT).toBeGreaterThanOrEqual(STILL_ARROW_PT.blowing * (1 + 2 * 0.07));
    expect(STILL_CUE_SLOT).toBeGreaterThanOrEqual(Math.max(...STILL_CHEVRON_PT));
  });
});

describe("the tailwind freezes with everything else on Pause, on 'Tap to fly' and through the count", () => {
  for (const reduced of [false, true]) {
    it(reduced ? 'its still chevron under Reduce Motion' : 'its breeze dashes', () => {
      const level = flightLevel('w6-1')!;
      const steps = levelSteps(level);
      const run = new FlightRun(level, 0, false);
      const options = { active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} };
      run.configure(options);
      const stage = new FlightStage({ world: 'w6', look: defaultLook });
      const draw = () => drawFlightFrame(run, stage, 4 * DT, 390, 844, reduced);
      const drawn = () => [...matrices(internals(stage).tailwindStreaks), ...matrices(internals(stage).tailwindStill)].map(e => e.map(v => v.toFixed(9)).join(',')).join('|');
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
