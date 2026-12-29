import type { ArcadeTone } from '../../../audio';
import type { ArcadeBoardProps } from '../../../plays';
import type { Song3DEngine } from '../song/engine';
import type { Song3DWordState } from '../song/soundWord';
import { SONG3D_MIN_NOTE_MS, SONG3D_READER_REST_MS, SONG3D_WORD_PACE } from '../song/timing';
import { SONG3D_YOUR_TURN } from './a11y';
import { realClock, Song3DRun, type Song3DClock, type Song3DDots } from './run';

const RULES = { mode: 'level', kind: 'growing', shells: 3, units: [2] } as const;
const SEED = 17;
const SHEET_SETTLE_MS = 400;
/** The shared sheet speaks its recorded word instructions as it opens. */
export const SONG3D_WORD_INTRO_MS = 6100;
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
  picture?: (state: Song3DWordState | null, pointing: number | null) => void;
};

type WordLesson = { readonly engine: () => Song3DEngine; readonly say: ArcadeBoardProps['onSay']; readonly waitForIntro?: boolean };

/** A repeating lesson. The runner owns every note, light and result. */
export function playSongLesson(tone: ArcadeTone, view: LessonView, clock: Song3DClock = realClock, word?: WordLesson) {
  let timer: unknown;
  let tapping = false;
  let shoreClock = 0;
  function later(fn: () => void, ms: number) {
    timer = clock.later(() => { timer = undefined; fn(); }, ms);
  }

  function newRun(): Song3DRun {
    const next = word ? Song3DRun.fromEngine(word.engine(), tone, {}, clock) : new Song3DRun(RULES, SEED, {}, tone, {}, clock);
    next.configure(tone, {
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
          view.picture?.(null, null);
          view.resting(false);
          run.setActive(true);
        }, LOOP_REST_MS);
      },
    }, word?.say);
    return next;
  }
  let run = newRun();

  function tapNext() {
    const { pattern, cursor } = run.engine.round;
    run.apply({ type: 'down', touches: [{ id: 1, shell: pattern[cursor] }] });
    later(() => {
      run.apply({ type: 'up', ids: [1] });
      const picture = run.engine.word;
      const rules = run.engine.round.rules;
      if (run.engine.stage.kind === 'picture' && picture && rules.mode === 'word') {
        view.tap(null);
        view.picture?.(picture, null);
        later(() => {
          view.picture?.(picture, picture.choices.indexOf(rules.word));
          later(() => run.apply({ type: 'picture', word: rules.word }), HAND_LEAD_MS);
        }, SONG3D_WORD_PACE.lit);
        return;
      }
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
  // Wait for the sheet's focus and, when spoken, its longer word instructions.
  later(() => run.setActive(true), word?.waitForIntro ? SONG3D_WORD_INTRO_MS : SHEET_SETTLE_MS);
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
