import type { ArcadeTone } from '../../../audio';
import { SONG3D_MIN_NOTE_MS, SONG3D_READER_REST_MS } from '../song/timing';
import { SONG3D_YOUR_TURN } from './a11y';
import { realClock, Song3DRun, type Song3DClock, type Song3DDots } from './run';

const RULES = { mode: 'level', kind: 'growing', shells: 3, units: [2] } as const;
const SEED = 17;
const SHEET_SETTLE_MS = 400;
const WATCH_THE_HAND_MS = 550;
const BETWEEN_TAPS_MS = 420;

type LessonView = {
  dots: (dots: Song3DDots) => void;
  tap: (shell: number | null) => void;
  done: () => void;
  reader: () => boolean;
  announce: (line: string) => void;
};

/** One showing of a world lesson. The runner owns every note, light and result. */
export function playSongLesson(tone: ArcadeTone, view: LessonView, clock: Song3DClock = realClock) {
  let timer: unknown;
  let tapping = false;
  function later(fn: () => void, ms: number) {
    timer = clock.later(() => { timer = undefined; fn(); }, ms);
  }

  const run = new Song3DRun(RULES, SEED, {}, tone, {
    onHud: ({ dots }) => {
      view.dots(dots);
      if (run.engine.stage.kind !== 'turn' || tapping) return;
      tapping = true;
      // The runner announces the turn before publishing this HUD. Keep the full #612 lead before the first tap.
      later(tapNext, view.reader() ? SONG3D_READER_REST_MS : WATCH_THE_HAND_MS);
    },
    onAnnounce: line => {
      if (!view.reader()) return;
      if (line === SONG3D_YOUR_TURN) view.announce('The hand plays it back.');
      else if (run.engine.stage.kind === 'ended') view.announce('That is the song!');
      else view.announce(line);
    },
    onResult: view.done,
  }, clock);
  function tapNext() {
    const { pattern, cursor } = run.engine.round;
    const shell = pattern[cursor];
    run.apply({ type: 'down', touches: [{ id: 1, shell }] });
    view.tap(shell);
    later(() => {
      run.apply({ type: 'up', ids: [1] });
      view.tap(null);
      if (run.engine.stage.kind === 'turn') later(tapNext, BETWEEN_TAPS_MS);
    }, SONG3D_MIN_NOTE_MS);
  }
  // The native sheet moves accessibility focus during its entrance. Give it time before "Listen, 2 notes".
  later(() => run.setActive(true), SHEET_SETTLE_MS);
  return {
    run,
    close() {
      if (timer !== undefined) clock.cancel(timer);
      run.dispose();
    },
  };
}
