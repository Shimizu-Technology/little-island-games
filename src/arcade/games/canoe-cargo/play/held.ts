/**
 * Held buttons and keys for 3D Canoe Cargo (spec: "Controls, accessibility and sound"). The optional
 * button bar and the web keyboard both press through here, so they behave the same way.
 *
 * Left and Right move once on the press, again after DAS (170 ms), then once every ARR (50 ms) while
 * held. The soft-drop button or key lowers the bundle while held. Every held press is bound to the
 * bundle it began on, as a touch is (cargo/touch.ts): once that bundle locks, or a Deck swap brings
 * another one in, the press sends nothing more until it is let go, so a held button never slides or
 * lowers the bundle that replaced it.
 */
import { fits, type CargoState } from '../cargo/engine';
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

/** What a held button or key does. A slide repeats, soft drop lasts while held, and the others act once. */
export type PressAction = 'left' | 'right' | 'rotate' | 'drop' | 'hold' | 'soft';

type Held = { readonly token: number; readonly action: PressAction; soft: boolean; das: ReturnType<typeof setTimeout> | null; arr: ReturnType<typeof setInterval> | null };

/** The bundle the press began on is still the one in play, unpaused. */
const stillLive = (s: Pick<CargoState, 'token' | 'phase' | 'pause'>, token: number) => s.pause === 'none' && s.phase === 'play' && s.token === token;

/**
 * The presses held right now, each under its own id (a button's or a key's), so a finger on the bar
 * and a key on the keyboard never let go of each other. A second press of an id already held does
 * nothing, so a keyboard's own repeats never restart DAS.
 */
export class CargoPresses {
  private readonly held = new Map<string, Held>();

  constructor(private readonly run: CargoRun) {}

  /** True while this id is held. */
  holding(id: string) {
    return this.held.has(id);
  }

  down(id: string, action: PressAction) {
    if (this.held.has(id) || !this.run.active) return;
    const s = this.run.state;
    const press: Held = { token: s.token, action, soft: false, das: null, arr: null };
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

  /** Lets go of every press: on Pause, when the window loses focus and when the board goes. */
  releaseAll() {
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
    press.das = null;
    press.arr = null;
  }
}
