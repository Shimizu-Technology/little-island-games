/**
 * One flight outside React: the engine's state, taps waiting for the next drawn frame, pause and
 * resume, Helper, sound cues and what the HUD shows. The frame loop and the input handlers call it;
 * React only draws what it publishes (as Crab Crossing's play/controller.ts).
 *
 * A tap counts when the finger goes down: it waits here, in order, and the next drawn frame applies
 * it before it moves time, so the lift starts on that frame. Taps are never dropped while the board
 * is active, including any made before the first frame is drawn.
 */
import { flightIn, hearing, seconds, speedAt, type FlightCue, type FlightInput, type FlightResult, type FlightState } from '../flight/engine';
import { courseFor } from '../flight/course';
import { flightSeed, type FlightLevel, type FlightRecipe } from '../flight/levels';
import { DT } from '../flight/tuning';
import type { FlightCheerReason } from '../three/companion';
import type { FlightTailwindData } from '../three/frame';
import { cheerFor } from './cheers';
import { hudChanged, hudGoals, hudOf, type FlightHud, type HudGoals } from './hud';
import { momentsOf, type FlightMoment } from './moments';
import { movingPhase } from './phases';
import { FlightAnnouncer } from './voice';

const TAP: FlightInput = { type: 'tap' };
const FINISH: FlightInput = { type: 'finish' };
const PAUSE: FlightInput = { type: 'pause' };
const RESUME: FlightInput = { type: 'resume' };
const TICK: FlightInput = { type: 'tick' };

export type FlightOptions = {
  active: boolean;
  helper: boolean;
  onHud: (hud: FlightHud) => void;
  /** Every cue, each on its own, even when several come on one tick. */
  onSound: (cue: FlightCue, moment: FlightMoment) => void;
  onEnd: (result: FlightResult) => void;
  /** Tavi cheers (play/cheers.ts): every 10 trees, a level's last tree, or passing the name's own best in Endless. */
  onCheer?: (reason: FlightCheerReason) => void;
  /** A screen reader's words (play/voice.ts), or null while none is running. */
  onSay?: ((words: string) => void) | null;
};

export class FlightRun {
  state: FlightState;
  readonly level: FlightLevel | 'endless';
  readonly seed: number;
  active = false;
  helper: boolean;
  private onHud: (hud: FlightHud) => void = () => {};
  private onSound: (cue: FlightCue, moment: FlightMoment) => void = () => {};
  private onEnd: (result: FlightResult) => void = () => {};
  private onCheer: (reason: FlightCheerReason) => void = () => {};
  private onSay: ((words: string) => void) | null = null;
  private readonly announcer: FlightAnnouncer;
  private readonly rules: ReturnType<typeof flightIn>;
  private readonly course: ReturnType<typeof courseFor>;
  /** What the last drawn frame brought, in order: the scene starts its effects from these. Emptied in place at the start of each frame. */
  readonly moments: FlightMoment[] = [];
  /** Tavi's cheers the last drawn frame brought (at most one); emptied in place at the start of each frame. */
  readonly cheers: FlightCheerReason[] = [];
  /** In Endless, the best on the family board for the name on the card; null for a name with none, and in a level. */
  readonly best: number | null;
  /** The cues of one call of the rules; emptied in place. */
  private readonly heard: FlightCue[] = [];
  private readonly treeX = (i: number) => this.course.tree(i).x;
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: FlightInput[] = [];
  private readonly goals: HudGoals;
  private hud: FlightHud;
  private ended = false;

  /** `entropy` picks one of the level's proved seeds. `best` is Endless's own best for the name on the card. */
  constructor(level: FlightLevel | 'endless', entropy: number, helper: boolean, best: number | null = null) {
    this.level = level;
    this.best = level === 'endless' ? best : null;
    this.seed = flightSeed(level, entropy);
    this.course = courseFor(level, this.seed);
    this.rules = flightIn(this.course, level === 'endless' ? null : level);
    this.state = this.rules.create(this.seed, helper);
    this.helper = helper;
    this.goals = hudGoals(level);
    this.hud = hudOf(this.state, this.goals, this.tailwind());
    this.announcer = new FlightAnnouncer(this.goals.target, (s) => this.rules.result(s));
  }
  get currentHud() {
    return this.hud;
  }
  /**
   * Dawn Canopy's tailwind pulse while flying, from the engine's own speed (speedAt) at this moment:
   * how much faster or slower than its plain speed the glider flies. A flight held by a pause, by "Tap
   * to fly" or by its 3, 2, 1 count keeps its pulse (the clock is stopped, so it is the same), and the
   * scene freezes it in place with everything else. Null when the world has none or nothing is flying.
   * The scene draws it; the rules never read it.
   */
  tailwind(): FlightTailwindData | null {
    const s = this.state;
    const under = s.phase === 'paused' ? s.back : s.phase;
    if (under !== 'fly' && under !== 'ready' && under !== 'count') return null;
    const r = this.course.recipe(s.first);
    if (!r.tailwind) return null;
    const t = seconds(s.time);
    const plain = this.plain?.from === r ? this.plain.recipe : (this.plain = { from: r, recipe: { ...r, tailwind: null } }).recipe;
    this.pulse.share = speedAt(r, s.helper, t) / speedAt(plain, s.helper, t) - 1;
    this.pulse.amp = r.tailwind.amp;
    return this.pulse;
  }
  private plain: { from: FlightRecipe; recipe: FlightRecipe } | null = null;
  private readonly pulse = { share: 0, amp: 0 };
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
    this.onCheer = o.onCheer ?? (() => {});
    this.onSay = o.onSay ?? null;
    if (o.active === this.active) return;
    this.active = o.active;
    if (o.active) {
      // A Helper change made on the Pause sheet counts before the flight comes back: turning it off
      // after three or more hits ends the flight here, with no "Tap to fly" in between. Both are one
      // change, so a screen reader hears them as one line ("5 hearts left. Tap to fly.").
      const was = this.state;
      let s = was;
      if (s.helper !== o.helper) s = this.reduce(s, { type: 'helper', value: o.helper });
      this.state = this.reduce(s, RESUME);
      this.speak(was, 0);
      this.publish();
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
    this.moments.length = 0;
    this.cheers.length = 0;
    const was = this.state;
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
    this.speak(was, dt);
    const cheer = cheerFor(was, s, this.goals.target, this.best);
    if (cheer) {
      this.cheers.push(cheer);
      this.onCheer(cheer);
    }
    this.publish();
  }
  private advance(s: FlightState, dt: number) {
    return this.hear(s, () => this.rules.step(s, TICK, dt));
  }
  private reduce(s: FlightState, input: FlightInput) {
    return this.hear(s, () => this.rules.reduce(s, input));
  }
  /** One call of the rules, with every cue it made heard in order: none is lost when two come together. */
  private hear(s: FlightState, rules: () => FlightState) {
    this.heard.length = 0;
    const next = hearing(this.heard, rules);
    if (this.heard.length === 0) return next;
    for (const moment of momentsOf(s, next, this.heard, this.treeX)) {
      this.moments.push(moment);
      this.onSound(moment.cue, moment);
    }
    return next;
  }
  private apply(input: FlightInput) {
    const was = this.state;
    this.state = this.reduce(this.state, input);
    this.speak(was, 0);
    this.publish();
  }
  /** What a screen reader hears for the change from `was` to now; a frame's words come as one line. */
  private speak(was: FlightState, dt: number) {
    if (!this.onSay) return;
    const words = this.announcer.next(was, this.state, dt);
    if (words) this.onSay(words);
  }
  private publish() {
    const s = this.state;
    const tailwind = this.tailwind();
    if (hudChanged(this.hud, s, tailwind)) {
      this.hud = hudOf(s, this.goals, tailwind);
      this.onHud(this.hud);
    }
    const end = this.rules.result(s);
    if (end && !this.ended) {
      this.ended = true;
      this.onEnd(end);
    }
  }
}
