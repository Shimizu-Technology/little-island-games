/**
 * p1.08: what the camera shows of a hit and of the idle bird, measured by projecting the real
 * shapes through the real camera at every size. The bird never hides the square ahead or what
 * drives along it, and a tram never carries the Islander off the screen.
 */
import { describe, expect, it, vi } from 'vitest';
import { Vector3, type Mesh, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import { CrossingRun } from '../src/arcade/games/crab-crossing/play/controller';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { BIRD_AFTER, BIRD_SECONDS } from '../src/arcade/games/crab-crossing/play/bird';
import { HIT_SECONDS } from '../src/arcade/games/crab-crossing/play/hits';
import { crossingLevel, crossingLevels, crossingSeed, type CrossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { crossingWorld, openNear, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { stretchRows } from '../src/arcade/games/crab-crossing/crossing/course';
import { proved } from '../src/arcade/games/crab-crossing/crossing/proved';
import { PROTECT_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { CAMERA_COS_YAW, KEEP_IN_VIEW_MAX_FEET_Y, KEEP_IN_VIEW_TRIGGER_Y, projectGridPoint, REST_SCREEN_Y, rowsVisibleForViewport } from '../src/arcade/games/crab-crossing/three/camera';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const SIZES = [[375, 667], [390, 844], [768, 1024], [1024, 768], [1133, 744], [844, 390]] as const;
const COLUMNS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const newRun = (level: CrossingLevel | 'endless', entropy = 0) => {
  const run = new CrossingRun(level, crossingSeed(level, entropy), false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  return run;
};
const stageOf = (run: CrossingRun) => new CrossingStage(run.state, 'w1', defaultLook, null, 'island');
/** The camera row that puts the Islander's feet this far down the screen. */
const camRowFor = (row: number, screenY: number, w: number, h: number) => row + ((screenY - REST_SCREEN_Y) * rowsVisibleForViewport(w, h)) / CAMERA_COS_YAW ** 2;

const point = new Vector3();
/** Every drawn vertex under `root`, on the screen: 0 to 1 from the left and from the top. */
function eachVertex(stage: CrossingStage, root: Object3D, see: (x: number, y: number) => void) {
  root.traverseVisible((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const p = mesh.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).project(stage.world.camera);
      see((point.x + 1) / 2, (1 - point.y) / 2);
    }
  });
}

describe('the bird beside the Islander', () => {
  type Bird = { root: Object3D; bird: Object3D; cloud: Object3D };
  const birdOf = (stage: CrossingStage) => (stage as unknown as { reactions: { bird: Bird } }).reactions.bird;

  for (const reduced of [false, true])
    it(`never covers the next square forward or a car on it, coming, waiting or leaving, at any size${reduced ? ', with Reduce Motion' : ''}`, () => {
      for (const [w, h] of SIZES)
        for (const col of [0, 4, 8])
          // Standing where the round rests, and as low on the screen as a hop back can leave them.
          for (const low of [false, true]) {
            const run = newRun(crossingLevel('w1-1')!),
              stage = stageOf(run),
              where = `${w}x${h} column ${col}${low ? ' low' : ''}`;
            run.state = { ...run.state, x: col };
            const frame = (dt: number) => {
              run.idle += dt;
              stage.update(run, dt, w, h, reduced);
            };
            for (let t = 0; t < BIRD_AFTER - 0.2; t += 0.1) frame(0.1);
            if (low) stage.world.setCameraState({ ...stage.world.cameraState, camRow: camRowFor(0, KEEP_IN_VIEW_TRIGGER_Y - 0.001, w, h) });
            let waited = 0,
              seen = 0;
            for (let t = 0; t < BIRD_SECONDS + 0.5; t += 0.05) {
              frame(0.05);
              const bird = birdOf(stage);
              if (!bird.root.visible) continue;
              seen += 0.05;
              const cam = stage.world.cameraState,
                // The near edge of the next row, a vehicle's shadow included: all of that row and what is on it is above this line.
                a = projectGridPoint(cam, 0.46, -4, w, h, -0.05),
                b = projectGridPoint(cam, 0.46, 12, w, h, -0.05),
                feet = projectGridPoint(cam, 0, col, w, h),
                waiting = seen > 0.8 && seen < BIRD_SECONDS - 0.8;
              let above = Infinity,
                left = Infinity,
                right = -Infinity,
                top = Infinity,
                bottom = -Infinity;
              eachVertex(stage, bird.root, (x, y) => {
                above = Math.min(above, y - (a.screenY + ((b.screenY - a.screenY) * (x - a.screenX)) / (b.screenX - a.screenX)));
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
              });
              expect(above, `${where} ${seen.toFixed(2)} s: below the next row`).toBeGreaterThan(0);
              if (!waiting) continue;
              waited++;
              expect(bird.cloud.visible).toBe(true);
              expect([left >= 0, right <= 1, top >= 0, bottom <= 1], `${where} on screen ${[left, right, top, bottom].map((n) => n.toFixed(3))}`).toEqual([true, true, true, true]);
              // Beside them: level with the Islander, close by, and not over them.
              const unit = Math.abs(projectGridPoint(cam, 0, col + 1, w, h).screenX - feet.screenX) / CAMERA_COS_YAW;
              expect((feet.screenX - right) / unit, where).toBeGreaterThan(0.15);
              expect((feet.screenX - right) / unit, where).toBeLessThan(0.6);
              expect(top).toBeLessThan(feet.screenY);
            }
            expect(waited).toBeGreaterThan(50);
            stage.dispose();
          }
    });

  it('still says "Hop!" when Reduce Motion is turned on between two visits', () => {
    const run = newRun(crossingLevel('w1-1')!),
      stage = stageOf(run);
    let visits = 0,
      here = false;
    for (let f = 0; f < 60 * 34; f++) {
      run.step(FRAME);
      stage.update(run, FRAME, 390, 844, visits > 0 && !here ? true : visits > 1);
      const { root, cloud } = birdOf(stage);
      if (root.visible && !here) visits++;
      here = root.visible;
      if (here && visits === 2) expect([cloud.visible, cloud.scale.x]).toEqual([true, 1]);
    }
    expect(visits).toBe(2);
    stage.dispose();
  });
});

describe('a tram far from the last rest strip', () => {
  type Run = { level: CrossingLevel | 'endless'; entropy: number; row: number; home: number; dir: 1 | -1 };
  /** The tram rows furthest from the strip the child comes back to: on the way up from it, or hopping back down from it. */
  function deepest(served: readonly (readonly [CrossingLevel | 'endless', number, number])[], back: boolean) {
    const best = new Map<1 | -1, Run>();
    for (const [level, entropy, to] of served) {
      const world = crossingWorld(newRun(level, entropy).state);
      for (let row = 1; row < to; row++) {
        const r = world.row(row);
        if (r.kind !== 'tram') continue;
        let home = row;
        while (world.row(home).kind !== 'rest') home += back ? 1 : -1;
        const old = best.get(r.lane!.dir);
        if (!old || Math.abs(home - row) > Math.abs(old.home - old.row)) best.set(r.lane!.dir, { level, entropy, row, home, dir: r.lane!.dir });
      }
    }
    return [...best.values()];
  }
  const world1 = crossingLevels.filter((l) => l.world === 'w1').flatMap((l) => l.seeds.map((_, i) => [l, i, l.distance] as const)),
    endless = Array.from({ length: 60 }, (_, i) => ['endless', i, 260] as const);
  /** The furthest any proved Endless stretch puts a tram from the strip, for each way it can drive. */
  const furthest = (dir: 1 | -1, back: boolean) =>
    Math.max(
      ...proved.endless.flatMap((library: readonly number[], tier) =>
        library.flatMap((seed) => {
          const rows = stretchRows(tier, seed),
            rest = rows.findIndex((r) => r.kind === 'rest');
          return rows.flatMap((r, i) => (r.kind === 'tram' && r.lane!.dir === dir ? [back ? rest - i : i + 1] : []));
        }),
      ),
    );

  /** The Islander's own parts as boxes, on the screen; the shadow is not them. */
  function bodyOut(stage: CrossingStage) {
    const { root, shadow } = stage.world.islander;
    let out = 0;
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || o === shadow) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox!;
      for (let i = 0; i < 8; i++) {
        point.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(mesh.matrixWorld).project(stage.world.camera);
        out = Math.max(out, Math.abs(point.x) - 1, Math.abs(point.y) - 1);
      }
    });
    return out;
  }

  for (const [name, served] of [['World 1', world1], ['Endless', endless]] as const)
    for (const back of [false, true])
      for (const reduced of [false, true])
        it(`keeps all of the Islander on screen, ${name}, hit ${back ? 'hopping back from' : 'on the way from'} the strip${reduced ? ', Reduce Motion' : ''}`, { timeout: 120_000 }, () => {
          const runs = deepest(served, back);
          expect(runs.map((r) => r.dir).sort()).toEqual([-1, 1]);
          // World 1 is searched whole; Endless far enough to meet its worst stretch.
          if (name === 'Endless') for (const r of runs) expect(Math.abs(r.home - r.row)).toBe(furthest(r.dir, back));
          for (const at of runs) {
            const run = newRun(at.level, at.entropy),
              world = crossingWorld(run.state),
              stage = stageOf(run);
            for (const [w, h] of SIZES)
              for (const x of COLUMNS)
                // At rest, three rows behind a child hopping fast, and already easing back after a hop back.
                for (const camera of ['rest', 'behind', 'moving back'] as const) {
                  const tick = 240 * 60,
                    before: CrossingState = { ...run.state, tick, travel: tick * 5, carry: 0, row: at.row, x, furthest: Math.max(at.row, at.home), lastRest: at.home, hop: null, cue: 'land', impact: null, phase: 'play', lives: { ...run.state.lives, invulnerable: 0 } };
                  run.state = before;
                  stage.update(run, 10, w, h, reduced);
                  const settled = stage.world.cameraState;
                  if (camera !== 'rest')
                    stage.world.setCameraState({
                      ...settled,
                      camRow: camera === 'behind' ? at.row - 3 : camRowFor(at.row, KEEP_IN_VIEW_MAX_FEET_Y, w, h),
                      retreating: camera !== 'behind',
                    });
                  if (camera === 'moving back') stage.update(run, FRAME, w, h, reduced);
                  run.state = {
                    ...before,
                    row: at.home,
                    x: openNear(world.row(at.home), x),
                    cue: 'tram',
                    impact: { kind: 'tram', row: at.row, x, tick },
                    lives: { ...before.lives, invulnerable: PROTECT_TICKS / TICKS_PER_SECOND },
                  };
                  for (let t = 0; t < HIT_SECONDS; t += FRAME) {
                    stage.update(run, t === 0 ? 0 : FRAME, w, h, reduced);
                    const out = bodyOut(stage);
                    if (out > 0) expect.fail(`${w}x${h} column ${x} tram going ${at.dir} ${Math.abs(at.home - at.row)} rows off, camera ${camera}, ${t.toFixed(2)} s: ${(out * 50).toFixed(1)}% of the screen past the edge`);
                    run.step(FRAME);
                  }
                }
            stage.dispose();
          }
        });
});
