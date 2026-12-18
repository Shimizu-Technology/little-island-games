/**
 * One crossing round outside React: engine state, waiting input, the crouch, idle time, sound cues
 * and what the HUD shows. The frame loop and the input handlers call it; React only draws what it
 * publishes (as Lagoon Run's Board3D). Inputs wait for the next drawn frame, which applies them
 * before it moves time, so a hop starts on that frame.
 */
import type { Direction } from '../../grid/rules';
import { crossingReduce, crossingResult, crossingStep, createCrossing, type CrossingCue, type CrossingInput, type CrossingResult, type CrossingState } from '../crossing/engine';
import type { CrossingLevel } from '../crossing/levels';
import { HopGesture } from './gesture';
import { hudChanged, hudGoals, hudOf, type CrossingHud, type HudGoals } from './hud';
import type { AmbientCue } from './sounds';
import { checkAheadWords, CrossingAnnouncer } from './voice';

const TICK: CrossingInput = { type: 'tick' };
/** Shells picked up within this many seconds of each other climb in pitch. */
const STREAK_SECONDS = 1.2;

/** Number Lagoon's stones are the odd rows: each one reached is a right answer. */
const solvedStones = (s: CrossingState) => Math.ceil(s.furthest / 2);

export type CrossingSound = { cue: CrossingCue | AmbientCue; streak: number };

export class CrossingRun {
  state: CrossingState;
  /** Seconds since the child last asked for anything; the camera's drift waits on it. */
  idle = 0;
  active = false;
  helper: boolean;
  onHud: (hud: CrossingHud) => void = () => {};
  onSound: (sound: CrossingSound) => void = () => {};
  onEnd: (result: CrossingResult) => void = () => {};
  /** Words for a screen reader; null when none is listening, and then nothing is worked out. */
  onSay: ((words: string) => void) | null = null;
  private readonly announcer: CrossingAnnouncer;
  private readonly gesture = new HopGesture();
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: CrossingInput[] = [];
  private readonly goals: HudGoals;
  private hud: CrossingHud;
  private ended = false;
  private time = 0;
  private streak = { count: 0, at: -Infinity };
  /** Right stones so far: each climbs in pitch toward the end of the pattern. A wrong stone never takes the climb away, and there is no clock. */
  private rightSoFar = 0;
  /** Cues already played in the step being taken. */
  private playedShell = false;
  private playedStretch = false;
  private playedCorrect = false;

  /** `bestRow` is Endless's mark for the name on the card, so VoiceOver can say when it is passed. */
  constructor(level: CrossingLevel | 'endless', seed: number, helper: boolean, bestRow: number | null = null) {
    this.state = createCrossing(level, seed, helper);
    this.helper = helper;
    this.goals = hudGoals(level);
    this.hud = hudOf(this.state, this.goals);
    this.announcer = new CrossingAnnouncer({ ...this.goals, bestRow });
  }
  get currentHud() {
    return this.hud;
  }
  /** A finger is down and has not swiped: the Islander crouches. */
  get held() {
    return this.gesture.held;
  }
  configure(o: { active: boolean; helper: boolean; onHud: (hud: CrossingHud) => void; onSound: (sound: CrossingSound) => void; onEnd: (result: CrossingResult) => void; onSay?: ((words: string) => void) | null }) {
    this.active = o.active;
    this.helper = o.helper;
    this.onHud = o.onHud;
    this.onSound = o.onSound;
    this.onEnd = o.onEnd;
    this.onSay = o.onSay ?? null;
    if (!o.active) this.release();
  }
  /** Touch: down crouches, a clear swipe hops that way at once, a lift without a swipe hops forward. */
  touchDown(id: number, x: number, y: number, time: number) {
    if (this.active && this.gesture.down(id, x, y, time)) this.idle = 0;
  }
  touchMove(id: number, x: number, y: number, time: number) {
    const dir = this.gesture.move(id, x, y, time);
    if (dir) this.hop(dir);
  }
  touchUp(id: number) {
    const dir = this.gesture.up(id);
    if (dir) this.hop(dir);
  }
  touchCancel(id: number | null) {
    this.gesture.cancel(id);
  }
  hop(direction: Direction) {
    if (!this.active) return;
    this.waiting.push({ type: 'hop', direction });
    this.idle = 0;
  }
  finish() {
    if (!this.active) return;
    this.waiting.push({ type: 'finish' });
  }
  /** VoiceOver's "Check ahead": "Clear.", "Wait." or what is in the way, from the same rules the game uses. */
  checkAhead(): string {
    return this.active ? checkAheadWords(this.state) : '';
  }
  /** Drops what waits and lets go of the crouch: on pause, and when the board goes away. */
  release() {
    this.waiting.length = 0;
    this.gesture.cancel();
  }
  /**
   * One drawn frame: waiting input first, then `dt` seconds of play. Paused frames pass 0.
   * The engine keeps one cue, so a queued hop that starts on the tick a hop lands overwrites the
   * landing's shell, clean-stretch or right-answer cue: the step compares shells, stretches and
   * solved stones across it and plays what the cue lost, once.
   */
  step(dt: number) {
    if (!(dt > 0)) return;
    let s = this.state;
    const was = s,
      shells = s.shells,
      clean = s.clean,
      solved = solvedStones(s);
    this.playedShell = this.playedStretch = this.playedCorrect = false;
    if (s.helper !== this.helper) s = crossingReduce(s, { type: 'helper', value: this.helper });
    const waiting = this.waiting;
    if (waiting.length) {
      for (let i = 0; i < waiting.length; i++) {
        const next = crossingReduce(s, waiting[i]);
        if (next.event !== s.event) this.sound(next.cue);
        s = next;
      }
      waiting.length = 0;
    }
    const event = s.event;
    s = crossingStep(s, TICK, dt);
    this.state = s;
    this.time += dt;
    if (s.phase === 'play' && !this.held) this.idle += dt;
    if (s.event !== event) this.sound(s.cue);
    if (s.shells > shells && !this.playedShell) this.sound('shell');
    if (s.clean > clean && !this.playedStretch) this.sound('stretch');
    // The last stone too: its own cue is the silent finish.
    if (this.goals.counting && solvedStones(s) > solved && !this.playedCorrect) this.sound('correct');
    if (this.onSay) {
      const words = this.announcer.next(was, s);
      if (words) this.onSay(words);
    }
    if (hudChanged(this.hud, s)) {
      this.hud = hudOf(s, this.goals);
      this.onHud(this.hud);
    }
    const end = crossingResult(s);
    if (end && !this.ended) {
      this.ended = true;
      this.onEnd(end);
    }
  }
  /** What the scene hears on the rows it draws: the tram's bell, traffic going by, a milestone. */
  readonly hear = (cue: AmbientCue) => {
    if (this.active) this.onSound({ cue, streak: 0 });
  };
  private sound(cue: CrossingCue) {
    if (cue === 'stretch') this.playedStretch = true;
    if (cue === 'correct') {
      this.playedCorrect = true;
      this.onSound({ cue, streak: this.rightSoFar++ });
      return;
    }
    if (cue === 'shell') {
      this.playedShell = true;
      const st = this.streak;
      st.count = this.time - st.at < STREAK_SECONDS ? st.count + 1 : 0;
      st.at = this.time;
    }
    this.onSound({ cue, streak: this.streak.count });
  }
}
