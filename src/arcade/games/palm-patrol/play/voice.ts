/**
 * What a screen reader hears in the 3D grove (spec: "VoiceOver", arcade worlds): each wave as it starts, the
 * Crown Beetle's arrival, a dive warning, a lost heart with the hearts left, a power-up caught, the breather's
 * rest, "Tap to continue" after a pause, and the result. Real-time aiming is timing-based, so these words tell
 * what matters without promising a level can be finished by ear.
 *
 * Pure: the round's controller hands it the moments of each published state (moments.ts) and that state's view,
 * and speaks what it returns, only while a screen reader is on. It never floods: the moments of one frame are
 * said as one short announcement, and a dive warning or a power-up said again within `REPEAT_TICKS` of play is
 * left out, so three dives in a row are one warning.
 */
import type { PatrolResult } from '../patrol/engine';
import { TICKS_PER_SECOND } from '../patrol/tuning';
import { BREATHER_NOTICE, TAP_TO_CONTINUE, type PatrolView } from '../patrol/view';
import type { PatrolMoment } from './moments';

/** A repeated warning or catch is said once in this much play (2.5 s). */
export const REPEAT_TICKS = Math.round(2.5 * TICKS_PER_SECOND);

export const DIVE_WORDS = 'Watch out, a beetle is diving!';
export const CROWN_WORDS = 'Here comes the Crown Beetle!';
export const TWIN_WORDS = 'Twin Toss caught! Two nets at once.';
export const REPAIR_WORDS = 'Leaf Repair caught!';
export const REST_WORDS = `${BREATHER_NOTICE}.`;
export const CONTINUE_WORDS = `${TAP_TO_CONTINUE}.`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Wave 2 of 3." in a level, "Wave 7." in Endless. */
export const waveWords = (wave: number, waves: number | null) => (waves === null ? `Wave ${wave}.` : `Wave ${wave} of ${waves}.`);
export const heartsLeftWords = (hearts: number) => (hearts > 0 ? `${plural(hearts, 'heart', 'hearts')} left.` : 'No hearts left.');
/** A beetle reached the palms: the heart lost, then the hearts left. */
export const heartWords = (hearts: number) => `A beetle reached the palms. Heart lost. ${heartsLeftWords(hearts)}`;

/** The result, said once as the round ends. */
export function resultWords(r: Pick<PatrolResult, 'end' | 'stars' | 'score'>, caught: number, endless: boolean): string {
  const nets = `${plural(caught, 'beetle', 'beetles')} netted`;
  if (r.end === 'cleared') return `Level cleared! ${plural(r.stars, 'star', 'stars')}. ${nets}.`;
  if (endless) return `${r.end === 'finish' ? 'Endless finished' : 'Out of hearts'}. Score ${r.score}. ${nets}.`;
  return `Out of hearts. ${nets}. Try again!`;
}

/** The kinds of words that are left out when said again too soon. */
type Repeat = 'dive' | 'twin' | 'repair';

export class PatrolAnnouncer {
  /** The wave whose start words were last said, so each wave is announced once. */
  private waveSaid = 0;
  private readySaid = false;
  private readonly lastSaid: Record<Repeat, number> = { dive: -Infinity, twin: -Infinity, repair: -Infinity };

  /** The words for one published state: `moments` are those since the last one (moments.ts), `tick` its play tick. */
  next(moments: readonly PatrolMoment[], v: PatrolView, tick: number): string {
    const words: string[] = [];
    const once = (kind: Repeat, text: string) => {
      if (tick - this.lastSaid[kind] < REPEAT_TICKS) return;
      this.lastSaid[kind] = tick;
      words.push(text);
    };
    // Back from a pause mid-wave: the grove waits for a tap.
    if (v.tapToContinue && !this.readySaid) words.push(CONTINUE_WORDS);
    this.readySaid = v.tapToContinue;
    if (v.beat === null && (v.stage === 'entry' || v.stage === 'fight') && v.wave !== this.waveSaid) {
      this.waveSaid = v.wave;
      words.push(waveWords(v.wave, v.waves));
    }
    for (const m of moments) {
      if (m === 'crown-in') words.push(CROWN_WORDS);
      else if (m === 'dive') once('dive', DIVE_WORDS);
      else if (m === 'heart') words.push(heartWords(v.hearts));
      else if (m === 'twin') once('twin', TWIN_WORDS);
      else if (m === 'repair') once('repair', REPAIR_WORDS);
      else if (m === 'breather') words.push(REST_WORDS);
    }
    return words.join(' ');
  }
}
