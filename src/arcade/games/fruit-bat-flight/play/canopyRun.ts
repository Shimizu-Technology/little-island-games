/**
 * One Number Canopy round outside React (p2.10, issue #194), as FlightRun is for the flying worlds:
 * the rules' state, taps waiting for the next drawn frame, pause and resume, Helper, the cues and what
 * the HUD shows. A ring button, a tap anywhere else and a key all wait here, in order, and the next
 * drawn frame applies them before it moves time.
 */
import type { MathGate } from '../../scrolling/content';
import { canopyHearing, canopyIn, canopyTicking, type CanopyCue, type CanopyInput, type CanopyLevel, type CanopyResult, type CanopyState, type CanopyView, type RingIndex } from '../flight/canopy';
import type { FlightView as RulesView } from '../flight/engine';
import { BODY_RX, BODY_RY, DT } from '../flight/tuning';
import { flightTone, type FlightTone } from './sounds';

const PAUSE: CanopyInput = { type: 'pause' };
const RESUME: CanopyInput = { type: 'resume' };
const TICK: CanopyInput = { type: 'tick' };
const UP: CanopyInput = { type: 'step', dir: 1 };
const DOWN: CanopyInput = { type: 'step', dir: -1 };
const RING: readonly CanopyInput[] = [0, 1, 2].map((ring) => ({ type: 'ring', ring: ring as RingIndex }));

/**
 * What each cue plays: a right ring vibrates and plays its own sound, a wrong ring plays its own and never
 * vibrates (play/sounds.ts), and a cleared level keeps today's clear chime. Choosing a ring is silent.
 */
export function canopyTone(cue: CanopyCue): FlightTone | null {
  return cue === 'ring-right' || cue === 'ring-wrong' || cue === 'clear' ? flightTone(cue) : null;
}

/** What the HUD and the screen reader show. React re-renders only when one of these changes. */
export type CanopyHud = {
  /** Answers found, against the level's number. */
  score: number;
  target: number;
  /** The question asked now, from 0, and its sum and three numbers. */
  index: number;
  question: MathGate;
  chosen: RingIndex | null;
  /** The round has a result. */
  over: boolean;
};
const hudOf = (v: CanopyView): CanopyHud => ({ score: v.score, target: v.target, index: v.index, question: v.question, chosen: v.chosen, over: v.phase === 'cleared' });
const hudChanged = (h: CanopyHud, v: CanopyView) => h.score !== v.score || h.index !== v.index || h.chosen !== v.chosen || h.over !== (v.phase === 'cleared');

export type CanopyOptions = {
  active: boolean;
  helper: boolean;
  onHud: (hud: CanopyHud) => void;
  /** Every cue, each on its own: a last right ring and the clear come on one tick. */
  onCue: (cue: CanopyCue, view: CanopyView) => void;
  onEnd: (result: CanopyResult) => void;
};

/** The forest's phases for the scene (play/phases.ts): still in front of the rings, moving along the flight, paused or done. */
const STAGE_PHASE = { drift: 'fly', through: 'fly', back: 'fly', hover: 'hover', move: 'hover', wait: 'hover', paused: 'paused', cleared: 'cleared' } as const;

export class CanopyRun {
  state: CanopyState;
  readonly level: CanopyLevel;
  readonly seed: number;
  active = false;
  helper: boolean;
  private readonly rules: ReturnType<typeof canopyIn>;
  private onHud: (hud: CanopyHud) => void = () => {};
  private onCue: (cue: CanopyCue, view: CanopyView) => void = () => {};
  private onEnd: (result: CanopyResult) => void = () => {};
  private readonly heard: CanopyCue[] = [];
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: CanopyInput[] = [];
  private hud: CanopyHud;
  private ended = false;
  /** What the scene draws: the forest's own view, held still in front of the rings, reused every frame. */
  private readonly stageView: RulesView;

  /** Number Canopy plays any seed, as today: the seed picks today's questions. */
  constructor(level: CanopyLevel, seed: number, helper: boolean) {
    this.level = level;
    this.seed = seed >>> 0;
    this.rules = canopyIn(level, this.seed);
    this.state = this.rules.create(helper);
    this.helper = helper;
    this.hud = hudOf(this.rules.view(this.state));
    this.stageView = {
      phase: 'fly', end: null, hovering: true, x: 0, y: 0.5, vy: 0, body: { rx: BODY_RX, ry: BODY_RY }, sinceLift: 0, trees: [], fruit: [], next: null,
      wind: null, protection: 0, count: null, hearts: 0, maxHearts: 0, passed: 0, target: level.target, golden: 0, score: 0, helper, helped: helper,
    };
  }
  get currentHud() {
    return this.hud;
  }
  /** The round's questions, in the order it asks them. */
  get questions() {
    return this.rules.questions;
  }
  view() {
    return this.rules.view(this.state);
  }
  /**
   * The flight scene's view of the round: the Islander where the rules have the glider, with no trees,
   * fruit, wind or hearts. The glider holds its height, so it is always drawn level, as in a hover.
   */
  stage(v: CanopyView = this.view()): RulesView {
    const out = this.stageView;
    out.phase = STAGE_PHASE[v.phase];
    out.end = v.phase === 'cleared' ? 'cleared' : null;
    out.x = v.x;
    out.y = v.y;
    out.passed = v.score;
    out.score = v.score;
    out.helper = v.helper;
    out.helped = v.helped;
    return out;
  }
  result() {
    return this.rules.result(this.state);
  }
  /** Becoming inactive freezes the round exactly; becoming active again carries on with no count. */
  configure(o: CanopyOptions) {
    this.helper = o.helper;
    this.onHud = o.onHud;
    this.onCue = o.onCue;
    this.onEnd = o.onEnd;
    if (o.active === this.active) return;
    this.active = o.active;
    if (o.active) {
      if (this.state.helper !== o.helper) this.apply({ type: 'helper', value: o.helper });
      this.apply(RESUME);
    } else {
      this.waiting.length = 0;
      this.apply(PAUSE);
    }
  }
  /** A tap on ring `ring`, or a screen reader's activation of its button. */
  ring(ring: RingIndex) {
    if (this.active) this.waiting.push(RING[ring]);
  }
  /** A tap anywhere else, or Space, Up or W (+1); Down (-1). */
  step(dir: 1 | -1 = 1) {
    if (this.active) this.waiting.push(dir === 1 ? UP : DOWN);
  }
  /** The device turned (or the board changed size): the round freezes and comes back as a pause does, with no count. */
  hold() {
    if (!this.active || !this.moving) return;
    this.waiting.length = 0;
    this.apply(PAUSE);
    this.apply(RESUME);
  }
  /** True while time moves the round: drifting, moving, waiting, flying through or drifting back. */
  get moving() {
    return canopyTicking(this.state.phase);
  }
  /** One drawn frame: Helper and waiting input first, then `dt` seconds, a tick at a time so every cue is heard. */
  tick(dt: number) {
    if (!(dt > 0) || !this.active) return;
    let s = this.state;
    if (s.helper !== this.helper) s = this.reduce(s, { type: 'helper', value: this.helper });
    for (let i = 0; i < this.waiting.length; i++) s = this.reduce(s, this.waiting[i]);
    this.waiting.length = 0;
    let left = dt;
    while (left > 1e-12 && canopyTicking(s.phase)) {
      const chunk = Math.min(left, DT);
      s = this.hear(s, () => this.rules.step(s, TICK, chunk));
      left -= chunk;
    }
    this.state = s;
    this.publish();
  }
  private reduce(s: CanopyState, input: CanopyInput) {
    return this.hear(s, () => this.rules.reduce(s, input));
  }
  private hear(s: CanopyState, rules: () => CanopyState) {
    this.heard.length = 0;
    const next = canopyHearing(this.heard, rules);
    if (this.heard.length === 0) return next;
    const v = this.rules.view(next);
    for (const cue of this.heard) this.onCue(cue, v);
    return next;
  }
  private apply(input: CanopyInput) {
    this.state = this.reduce(this.state, input);
    this.publish();
  }
  private publish() {
    const v = this.rules.view(this.state);
    if (hudChanged(this.hud, v)) {
      this.hud = hudOf(v);
      this.onHud(this.hud);
    }
    const end = this.rules.result(this.state);
    if (end && !this.ended) {
      this.ended = true;
      this.onEnd(end);
    }
  }
}
