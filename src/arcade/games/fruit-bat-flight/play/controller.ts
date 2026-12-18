/**
 * One flight outside React: the engine's state, taps waiting for the next drawn frame, pause and
 * resume, Helper, sound cues and what the HUD shows. The frame loop and the input handlers call it;
 * React only draws what it publishes (as Crab Crossing's play/controller.ts).
 *
 * A tap counts when the finger goes down: it waits here, in order, and the next drawn frame applies
 * it before it moves time, so the lift starts on that frame. Taps are never dropped while the board
 * is active, including any made before the first frame is drawn.
 */
import { flightIn, type FlightCue, type FlightInput, type FlightResult, type FlightState } from '../flight/engine';
import { courseFor } from '../flight/course';
import { flightSeed, type FlightLevel } from '../flight/levels';
import { DT } from '../flight/tuning';
import { hudChanged, hudGoals, hudOf, type FlightHud, type HudGoals } from './hud';
import { movingPhase } from './phases';

const TAP: FlightInput = { type: 'tap' };
const FINISH: FlightInput = { type: 'finish' };
const PAUSE: FlightInput = { type: 'pause' };
const RESUME: FlightInput = { type: 'resume' };
const TICK: FlightInput = { type: 'tick' };

export type FlightOptions = {
  active: boolean;
  helper: boolean;
  onHud: (hud: FlightHud) => void;
  onSound: (cue: FlightCue) => void;
  onEnd: (result: FlightResult) => void;
};

export class FlightRun {
  state: FlightState;
  readonly level: FlightLevel | 'endless';
  readonly seed: number;
  active = false;
  helper: boolean;
  private onHud: (hud: FlightHud) => void = () => {};
  private onSound: (cue: FlightCue) => void = () => {};
  private onEnd: (result: FlightResult) => void = () => {};
  private readonly rules: ReturnType<typeof flightIn>;
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: FlightInput[] = [];
  private readonly goals: HudGoals;
  private hud: FlightHud;
  private ended = false;

  /** `entropy` picks one of the level's proved seeds. */
  constructor(level: FlightLevel | 'endless', entropy: number, helper: boolean) {
    this.level = level;
    this.seed = flightSeed(level, entropy);
    this.rules = flightIn(courseFor(level, this.seed), level === 'endless' ? null : level);
    this.state = this.rules.create(this.seed, helper);
    this.helper = helper;
    this.goals = hudGoals(level);
    this.hud = hudOf(this.state, this.goals);
  }
  get currentHud() {
    return this.hud;
  }
  /** What the scene draws: the engine's own view of the flight. */
  view() {
    return this.rules.view(this.state);
  }
  result() {
    return this.rules.result(this.state);
  }
  /** Sound, HUD and the end reach the board from here on. Becoming inactive freezes the flight exactly; becoming active again shows "Tap to fly". */
  configure(o: FlightOptions) {
    this.helper = o.helper;
    this.onHud = o.onHud;
    this.onSound = o.onSound;
    this.onEnd = o.onEnd;
    if (o.active === this.active) return;
    this.active = o.active;
    if (o.active) {
      // A Helper change made on the Pause sheet counts before the flight comes back: turning it off
      // after three or more hits ends the flight here, with no "Tap to fly" in between.
      if (this.state.helper !== o.helper) this.apply({ type: 'helper', value: o.helper });
      this.apply(RESUME);
    }
    else {
      this.waiting.length = 0;
      this.apply(PAUSE);
    }
  }
  /** A finger went down, a lift key was pressed, or a screen reader activated the forest. */
  tap() {
    if (this.active) this.waiting.push(TAP);
  }
  /** Endless only: ends the flight and keeps the score. */
  finish() {
    if (this.active) this.waiting.push(FINISH);
  }
  /**
   * The device turned (or the board changed size): a moving flight freezes, as a pause does, and comes
   * back to "Tap to fly". A still one (before the first tap, a hover) has nothing to freeze, and keeps
   * any tap already made: the board settling its size as the flight appears never drops one.
   */
  hold() {
    if (!this.active || !this.moving) return;
    this.waiting.length = 0;
    this.apply(PAUSE);
    this.apply(RESUME);
  }
  /** True while the world moves: flying, counting or landing. */
  get moving() {
    return movingPhase(this.state.phase);
  }
  /**
   * One drawn frame: Helper and waiting input first, then `dt` seconds, a tick at a time so every
   * cue the engine makes on the way is heard. Paused frames pass 0 and change nothing.
   */
  step(dt: number) {
    if (!(dt > 0) || !this.active) return;
    let s = this.state;
    if (s.helper !== this.helper) s = this.reduce(s, { type: 'helper', value: this.helper });
    for (let i = 0; i < this.waiting.length; i++) s = this.reduce(s, this.waiting[i]);
    this.waiting.length = 0;
    // Whole ticks, then the rest: the engine keeps what is left under a tick, so the cut changes nothing.
    let left = dt;
    while (left > 1e-12 && movingPhase(s.phase)) {
      const chunk = Math.min(left, DT);
      s = this.advance(s, chunk);
      left -= chunk;
    }
    this.state = s;
    this.publish();
  }
  private advance(s: FlightState, dt: number) {
    const next = this.rules.step(s, TICK, dt);
    if (next.event !== s.event) this.onSound(next.cue);
    return next;
  }
  private reduce(s: FlightState, input: FlightInput) {
    const next = this.rules.reduce(s, input);
    if (next.event !== s.event) this.onSound(next.cue);
    return next;
  }
  private apply(input: FlightInput) {
    this.state = this.reduce(this.state, input);
    this.publish();
  }
  private publish() {
    const s = this.state;
    if (hudChanged(this.hud, s)) {
      this.hud = hudOf(s, this.goals);
      this.onHud(this.hud);
    }
    const end = this.rules.result(s);
    if (end && !this.ended) {
      this.ended = true;
      this.onEnd(end);
    }
  }
}
