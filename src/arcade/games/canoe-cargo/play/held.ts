/**
 * Held buttons and keys for 3D Canoe Cargo (spec: "Controls, accessibility and sound"). The optional
 * button bar and the web keyboard both press through here, so they behave the same way.
 *
 * Left and Right move once on the press, again after DAS (170 ms), then once every ARR (50 ms) while
 * held. The soft-drop button or key lowers the bundle while held. Every held press is bound to the
 * bundle it began on, as a touch is (cargo/touch.ts): once that bundle locks, or a Deck swap brings
 * another one in, the press sends nothing more until it is let go, so a held button never slides or
 * lowers the bundle that replaced it.
 *
 * Only a press that begins on a bundle in play repeats or lowers. A press that begins during a breath
 * or clear beat sends its one buffered action and no more, and a press that begins during the 3, 2, 1
 * count after Continue sends nothing at all: the count ends with the bundle exactly where it froze, and
 * moving it again takes a fresh press.
 */
import { fits, type CargoState } from '../cargo/engine';
import { HELPER_SOFT_MS, SOFT_MS } from '../cargo/tuning';
import type { CargoRun } from './controller';

/** Delayed auto shift: how long Left or Right is held before it repeats (ms). */
export const DAS_MS = 170;
/** Auto repeat rate: the time between repeats once they start (ms). */
export const ARR_MS = 50;

/** Moves a held Left or Right has made `heldMs` after the press: one at once, one at DAS, then one every ARR. */
export function heldMoves(heldMs: number): number {
  if (!(heldMs >= DAS_MS)) return 1;
  return 2 + Math.floor((heldMs - DAS_MS) / ARR_MS);
}

/** Half a drawn frame past one soft-drop row (ms), so a one-step lower always lands on the row's frame. */
const STEP_SLACK_MS = 10;
/** How long one step of the soft-drop button lowers for: one row at 20 rows a second, or 12.5 with Helper. */
export const softStepMs = (helper: boolean) => (helper ? HELPER_SOFT_MS : SOFT_MS) + STEP_SLACK_MS;

/** What a held button or key does. A slide repeats, soft drop lasts while held, and the others act once. */
export type PressAction = 'left' | 'right' | 'rotate' | 'drop' | 'hold' | 'soft';

type Held = {
  readonly token: number;
  readonly action: PressAction;
  soft: boolean;
  das: ReturnType<typeof setTimeout> | null;
  arr: ReturnType<typeof setInterval> | null;
  step: ReturnType<typeof setTimeout> | null;
};

/** The bundle the press began on is still the one in play, unpaused. */
const stillLive = (s: Pick<CargoState, 'token' | 'phase' | 'pause'>, token: number) => s.pause === 'none' && s.phase === 'play' && s.token === token;

/**
 * The presses held right now, each under its own id (a button's or a key's), so a finger on the bar
 * and a key on the keyboard never let go of each other. A second press of an id already held does
 * nothing, so a keyboard's own repeats never restart DAS.
 */
export class CargoPresses {
  private readonly held = new Map<string, Held>();
  /**
   * Escape went down on the board, so its keyup opens Pause (keys.ts). Letting go of every press forgets it, so an
   * Escape whose keyup never came back (the window lost focus, Pause opened another way) opens nothing later.
   */
  escape = false;

  constructor(private readonly run: CargoRun) {}

  /** True while this id is held. */
  holding(id: string) {
    return this.held.has(id);
  }

  down(id: string, action: PressAction) {
    if (this.held.has(id) || !this.run.active) return;
    const s = this.run.state;
    const press: Held = { token: s.token, action, soft: false, das: null, arr: null, step: null };
    this.held.set(id, press);
    switch (action) {
      case 'soft':
        // Soft drop turns on only for a bundle in play; pressed during a beat it is spent, as a pull begun there is.
        if (stillLive(s, press.token)) {
          this.run.soft(true);
          press.soft = this.run.state.soft;
        }
        return;
      case 'hold':
        this.run.deck();
        return;
      case 'rotate':
      case 'drop':
        this.run.press(action);
        return;
      case 'left':
      case 'right':
        this.run.press(action);
        // Begun during a beat or the 3, 2, 1 count, a slide never repeats: the engine kept at most its one buffered move.
        if (!stillLive(s, press.token)) return;
        press.das = setTimeout(() => {
          press.das = null;
          if (this.held.get(id) !== press) return;
          this.repeat(id, press);
          if (this.held.get(id) === press && !this.spent(press)) press.arr = setInterval(() => this.repeat(id, press), ARR_MS);
        }, DAS_MS);
        return;
    }
  }

  up(id: string) {
    const press = this.held.get(id);
    if (!press) return;
    this.held.delete(id);
    this.stop(press);
    // Only the press that turned soft drop on turns it off, and only for its own bundle (the engine already ended it on lock).
    if (press.soft && stillLive(this.run.state, press.token) && this.run.state.soft) this.run.soft(false);
  }

  /**
   * One accessibility activation (a VoiceOver, TalkBack or keyboard activation with no finger held):
   * a slide, turn, landing or Deck acts once, and the soft-drop button lowers the bundle one row.
   */
  step(id: string, action: PressAction) {
    if (this.held.has(id)) return;
    this.down(id, action);
    const press = this.held.get(id);
    if (!press) return;
    if (action !== 'soft' || !press.soft) {
      this.up(id);
      return;
    }
    press.step = setTimeout(() => {
      press.step = null;
      if (this.held.get(id) === press) this.up(id);
    }, softStepMs(this.run.state.helper));
  }

  /** Lets go of every press: on Pause, a turn of the device, when the window loses focus and when the board goes. */
  releaseAll() {
    this.escape = false;
    for (const id of [...this.held.keys()]) this.up(id);
  }

  private spent(press: Held) {
    return !stillLive(this.run.state, press.token);
  }

  /** One repeat of a held slide. Its bundle gone, it stops for good; against a wall it waits quietly, with no bump. */
  private repeat(id: string, press: Held) {
    if (this.held.get(id) !== press) return;
    const s = this.run.state;
    if (this.spent(press) || !this.run.active) {
      this.stop(press);
      return;
    }
    const col = s.col + (press.action === 'left' ? -1 : 1);
    if (fits(s.board, s.piece, s.row, col)) this.run.press(press.action as 'left' | 'right');
  }

  private stop(press: Held) {
    if (press.das !== null) clearTimeout(press.das);
    if (press.arr !== null) clearInterval(press.arr);
    if (press.step !== null) clearTimeout(press.step);
    press.das = null;
    press.arr = null;
    press.step = null;
  }
}
