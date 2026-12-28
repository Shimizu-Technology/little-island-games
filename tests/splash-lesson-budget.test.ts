/**
 * splash p1.18 (issue #486): the "Show me" lesson draws within the round's own drawing budget.
 *
 * The lesson is drawn by the round's own 3D lagoon (three/LagoonWorld.ts) from the round's own frame (frame.ts), so a
 * lesson frame is a round frame. Across both lessons' whole showings, sampled every tenth of a second, in the "Show me"
 * picture on a phone sideways, the iPad mini both ways and the web at 390 and 1280 pt (every basket costs the same,
 * tests/splash-baskets.test.ts), every frame stays within the bar #562 set for a round: 120 draw calls and 120,000
 * triangles.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { lessonBox, WIDE_LESSON } from '../src/arcade/lessonBox';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { FREE_PLAY_LESSON, lessonAt, lessonLength, SplashLessonRound, WORLD_1_LESSON, WORLD_2_LESSON } from '../src/arcade/games/fruit-splash/play/lesson';
import { splashLessonView } from '../src/arcade/games/fruit-splash/play/lessonLayout';
import { TrailMemory } from '../src/arcade/games/fruit-splash/play/trail';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));

/** #562's bar for a round, as literals. */
const BUDGET = { draws: 120, triangles: 120_000 } as const;
const SCREENS = [
  { name: 'phone sideways', width: 852, height: 393, top: 0, bottom: 21 },
  { name: 'iPad mini upright', width: 744, height: 1133, top: 24, bottom: 20 },
  { name: 'iPad mini sideways', width: 1133, height: 744, top: 24, bottom: 20 },
  { name: 'web 390', width: 390, height: 844, top: 0, bottom: 0 },
  { name: 'web 1280', width: 1280, height: 800, top: 0, bottom: 0 },
] as const;

describe('the lesson\'s drawing budget', () => {
  it.each([WORLD_1_LESSON, WORLD_2_LESSON, FREE_PLAY_LESSON])('$name: every frame of a whole showing stays within 120 draw calls and 120,000 triangles', script => {
    let draws = 0, triangles = 0;
    for (const screen of SCREENS) {
      const box = lessonBox({ width: screen.width, height: screen.height, insets: { top: screen.top, bottom: screen.bottom }, fontScale: 1 }, WIDE_LESSON);
      const view = splashLessonView(box.width, box.height, 1), world = new LagoonWorld(defaultLook, 'starlight'), lifted = new TrailMemory();
      const round = new SplashLessonRound(script);
      for (let shown = 0; shown <= lessonLength(script); shown += TICKS_PER_SECOND / 10) {
        round.seek(lessonAt(script, shown).tick);
        const s = round.state;
        world.update(splashFrame(s, view, s.tick / TICKS_PER_SECOND, false, lifted.see(s)));
        const st = world.measureFrameStats();
        draws = Math.max(draws, st.drawCalls);
        triangles = Math.max(triangles, st.triangles);
        expect(st.drawCalls, `${screen.name} tick ${s.tick}`).toBeLessThanOrEqual(BUDGET.draws);
        expect(st.triangles, `${screen.name} tick ${s.tick}`).toBeLessThanOrEqual(BUDGET.triangles);
      }
      world.dispose();
    }
    console.log(`lesson ${script.name}: peak ${draws} draw calls, ${triangles} triangles`);
  });
});
