import type { ArcadeTone } from '../../../audio';
import { SONG3D_MIN_NOTE_MS, SONG3D_READER_REST_MS } from '../song/timing';
import { SONG3D_YOUR_TURN } from './a11y';
import { realClock, Song3DRun, type Song3DClock, type Song3DDots } from './run';

const RULES = { mode: 'level', kind: 'growing', shells: 3, units: [2] } as const;
const SEED = 17;
const SHEET_SETTLE_MS = 400;
const WATCH_THE_HAND_MS = 550;
const BETWEEN_TAPS_MS = 420;
const HAND_LEAD_MS = 300;
const HAND_TAIL_MS = 250;
const LOOP_REST_MS = 2000;

type LessonView = {
  dots: (dots: Song3DDots) => void;
  tap: (shell: number | null) => void;
  resting: (resting: boolean) => void;
  reader: () => boolean;
  announce: (line: string) => void;
};

/** A repeating world lesson. The runner owns every note, light and result. */
export function playSongLesson(tone: ArcadeTone, view: LessonView, clock: Song3DClock = realClock) {
  let timer: unknown;
  let tapping = false;
  let shoreClock = 0;
  function later(fn: () => void, ms: number) {
    timer = clock.later(() => { timer = undefined; fn(); }, ms);
  }

  function newRun(): Song3DRun {
    return new Song3DRun(RULES, SEED, {}, tone, {
      onHud: ({ dots }) => {
        view.dots(dots);
        if (run.engine.stage.kind !== 'turn' || tapping) return;
        tapping = true;
        const lead = view.reader() ? SONG3D_READER_REST_MS : WATCH_THE_HAND_MS;
        // Reveal the silhouette early. The first note still follows the full #612 lead.
        later(() => {
          view.tap(run.engine.round.pattern[0]);
          later(tapNext, HAND_LEAD_MS);
        }, lead - HAND_LEAD_MS);
      },
      onAnnounce: line => {
        if (!view.reader()) return;
        if (line === SONG3D_YOUR_TURN) view.announce('The hand plays it back.');
        else if (run.engine.stage.kind === 'ended') view.announce('That is the song!');
        else view.announce(line);
      },
      onResult: () => {
        run.dispose();
        view.resting(true);
        later(() => {
          // The stage outlives each round. Keep its scenery clock moving forward across engine resets.
          shoreClock += run.frame().clock;
          tapping = false;
          run = newRun();
          view.resting(false);
          run.setActive(true);
        }, LOOP_REST_MS);
      },
    }, clock);
  }
  let run = newRun();

  function tapNext() {
    const { pattern, cursor } = run.engine.round;
    run.apply({ type: 'down', touches: [{ id: 1, shell: pattern[cursor] }] });
    later(() => {
      run.apply({ type: 'up', ids: [1] });
      if (run.engine.stage.kind !== 'turn') {
        later(() => view.tap(null), HAND_TAIL_MS);
        return;
      }
      // Keep one hand visible between taps. The next approach overlaps the previous tap's tail.
      later(() => {
        view.tap(run.engine.round.pattern[run.engine.round.cursor]);
        later(tapNext, HAND_LEAD_MS);
      }, BETWEEN_TAPS_MS - HAND_LEAD_MS);
    }, SONG3D_MIN_NOTE_MS);
  }
  // The native sheet moves accessibility focus during its entrance. Give it time before "Listen, 2 notes".
  later(() => run.setActive(true), SHEET_SETTLE_MS);
  return {
    get run() { return run; },
    frame() {
      const frame = run.frame();
      return { ...frame, clock: shoreClock + frame.clock };
    },
    close() {
      if (timer !== undefined) {
        clock.cancel(timer);
        timer = undefined;
      }
      run.dispose();
    },
  };
}
