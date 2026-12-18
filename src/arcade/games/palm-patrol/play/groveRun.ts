/**
 * One 3D Number Grove round outside React: the rules' state, waiting input, the keyboard, Pause, the moments
 * that sound, what the board shows, and the moment play ends. The frame loop and the input handlers call it;
 * React draws only what it publishes. Touches, taps and keys wait for the next drawn frame, which applies them
 * before it moves time.
 *
 * Pause, turning the device and the app going away freeze the round and let go of any held finger or key.
 * Coming back resumes at once, with no count (spec: "anywhere in Number Grove resumes immediately"); a clearing
 * beat that was running finishes and the result card shows.
 */
import {
  createGrove,
  groveFixedResult,
  groveOver,
  groveResult,
  groveStep,
  groveView,
  type GroveInput,
  type GroveLevel,
  type GroveResult,
  type GroveState,
  type GroveView,
  type Slot,
} from '../patrol/numberGrove';
import { RAIL_MAX, RAIL_MIN } from '../patrol/tuning';
import { KEY_SLIDE_SPEED, patrolKey, patrolKeyUp, TEXT_FIELDS } from './keys';
import { factLine } from './numberGrove';

const TICK: GroveInput = { type: 'tick' };
/** The keyboard's finger id: no touch or pointer uses a negative id. */
export const GROVE_KEY_FINGER = -1;
/** How far one screen reader slide action moves the Islander (u). */
export const GROVE_READER_STEP = 36;
/** Keys 1, 2 and 3 (on the main row or the number pad) pick the left, middle or right beetle. */
export const PICK_KEYS: Readonly<Record<string, Slot>> = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };

type Focus = { closest?: (selector: string) => unknown } | null | undefined;
/** What a key asks of Number Grove: a beetle picked, the Islander slid, or a toss; null for a key not the game's. */
export type GroveKey = { kind: 'pick'; slot: Slot } | { kind: 'slide'; dir: -1 | 1 } | { kind: 'toss' };
export function groveKey(code: string, target: Focus): GroveKey | null {
  const slot = PICK_KEYS[code];
  if (slot !== undefined) return typeof target?.closest === 'function' && target.closest(TEXT_FIELDS) ? null : { kind: 'pick', slot };
  return patrolKey(code, target);
}
export function groveKeyUp(code: string): GroveKey | null {
  return PICK_KEYS[code] !== undefined ? null : patrolKeyUp(code);
}

/**
 * A click with no pointer behind it. On the web that is VoiceOver's activation, because a pointer's own click
 * counts one or more in `detail`. On Android, TalkBack and Switch Access press with a bare event, which has no
 * DOM type and none of the touches a finger's release carries. This follows Crab Crossing's own rule.
 */
export const assistiveClick = (e: { nativeEvent?: unknown } | null | undefined) => {
  if (!e) return false;
  const n = (e.nativeEvent ?? {}) as { type?: unknown; detail?: unknown; touches?: unknown };
  if (n.type === undefined) return n.touches === undefined;
  return n.type === 'click' && n.detail === 0;
};

/** A click this long after a press-in belongs to a new press. */
export const PRESS_SPAN_MS = 1000;

/**
 * One beetle button. Its press-in answers: a touch, a mouse, or Space and Enter on the focused button. The click
 * that may follow answers only when no press-in began it, which is a screen reader's activation, so a beetle is
 * never answered twice by one press, however long the finger is held.
 */
export class BeetlePresses {
  private at = -Infinity;
  pressIn(now: number) {
    this.at = now;
    return true;
  }
  press(e: { nativeEvent?: unknown } | null | undefined, now: number) {
    const began = now - this.at < PRESS_SPAN_MS;
    this.at = -Infinity;
    return !began && assistiveClick(e);
  }
}

/** What one frame of the round sounds and shows: read from the state change, so two together are both told. */
export type GroveMoment = 'toss' | 'wrong' | 'net' | 'help' | 'clear' | 'ask';
export function groveMoments(a: GroveState, b: GroveState): GroveMoment[] {
  const out: GroveMoment[] = [];
  if (b.hint && !a.hint && b.matched === a.matched) out.push('help');
  if (b.matched > a.matched) out.push('net');
  // A toss and a wrong answer may both fall in one long frame; the toss comes first.
  if (b.shots > a.shots) out.push('toss');
  if (b.misses > a.misses) out.push('wrong');
  if (groveOver(b) && !groveOver(a)) out.push('clear');
  // The next fact is drawn: a screen reader hears its prompt.
  else if (b.prompt !== a.prompt && !groveOver(b)) out.push('ask');
  return out;
}

/** What React draws over the grove. */
export type GroveHud = {
  /** "Fact 2/4". */
  fact: string;
  score: number;
  prompt: string;
  /** Each beetle's number, height (u, rounded) and glow, left to right; `shown` while it hovers or glides in. */
  beetles: { value: number; y: number; glow: boolean; shown: boolean }[];
  notice: string | null;
  hint: GroveView['hint'];
  canHelp: boolean;
  /** The round's first toss has gone: the tip is gone. */
  tossed: boolean;
  over: boolean;
};
export function groveHudOf(v: GroveView, s: GroveState): GroveHud {
  return {
    fact: factLine(v.matched, v.facts),
    score: v.score,
    prompt: v.prompt,
    beetles: v.beetles.map((b) => ({ value: b.value, y: Math.round(b.y), glow: b.glow, shown: b.mode === 'hover' || b.mode === 'enter' })),
    notice: v.notice,
    hint: v.hint,
    canHelp: v.canHelp,
    tossed: s.shots > 0,
    over: v.over,
  };
}
export function groveHudChanged(a: GroveHud, b: GroveHud) {
  return a.fact !== b.fact || a.score !== b.score || a.prompt !== b.prompt || a.notice !== b.notice || (a.hint?.text ?? null) !== (b.hint?.text ?? null) || a.canHelp !== b.canHelp || a.tossed !== b.tossed || a.over !== b.over
    || a.beetles.some((x, i) => x.value !== b.beetles[i].value || x.y !== b.beetles[i].y || x.glow !== b.beetles[i].glow || x.shown !== b.beetles[i].shown);
}

export type GroveEnding = { result: GroveResult; matched: number; misses: number };

export class GroveRun {
  state: GroveState;
  view: GroveView;
  active = false;
  helper: boolean;
  onHud: (hud: GroveHud) => void = () => {};
  onMoment: (moment: GroveMoment, s: GroveState) => void = () => {};
  /** Play is over (the clearing beat began): the round's result, `helped` included, is fixed from here and passed on. */
  onEnd: (end: GroveEnding) => void = () => {};
  /** The round has ended: the result card may show. */
  onDone: (end: GroveEnding) => void = () => {};
  /** Input waiting for the next drawn frame; emptied in place, never replaced. */
  private readonly waiting: GroveInput[] = [];
  private readonly fingers = new Set<number>();
  private readonly keys = { left: false, right: false, toss: false };
  private hud: GroveHud;
  private ended = false;
  private done = false;

  constructor(level: GroveLevel, seed: number, helper: boolean) {
    this.state = createGrove(level, seed, helper);
    this.helper = helper;
    this.view = groveView(this.state);
    this.hud = groveHudOf(this.view, this.state);
  }
  get currentHud() {
    return this.hud;
  }
  configure(o: { active: boolean; helper: boolean; onHud: (hud: GroveHud) => void; onMoment: (m: GroveMoment, s: GroveState) => void; onEnd: (end: GroveEnding) => void; onDone: (end: GroveEnding) => void }) {
    const was = this.active;
    this.active = o.active;
    this.onHud = o.onHud;
    this.onMoment = o.onMoment;
    this.onEnd = o.onEnd;
    this.onDone = o.onDone;
    // Helper switched on the Pause sheet counts at once; once play is over the rules ignore it.
    if (o.helper !== this.helper) {
      this.helper = o.helper;
      this.apply({ type: 'helper', value: o.helper });
    }
    if (!o.active && was) {
      this.release();
      this.apply({ type: 'pause' });
    } else if (o.active && !was) this.apply({ type: 'resume' });
  }
  /** The screen turned or changed size: let go of every finger and key. Number Grove has no count to wait on. */
  hold() {
    if (!this.active || this.ended) return;
    this.release();
    this.apply({ type: 'pause' });
    this.apply({ type: 'resume' });
  }
  touchDown(id: number, x: number) {
    if (!this.active) return;
    this.fingers.add(id);
    this.waiting.push({ type: 'down', id, x });
  }
  touchMove(id: number, x: number) {
    if (this.active && this.fingers.has(id)) this.waiting.push({ type: 'move', id, x });
  }
  touchUp(id: number) {
    if (!this.fingers.delete(id)) return;
    this.waiting.push({ type: 'up', id });
  }
  touchCancel(id: number | null) {
    for (const f of id === null ? [...this.fingers] : [id]) this.touchUp(f);
  }
  /** A direct tap on a beetle, key 1, 2 or 3, or a screen reader's beetle button. */
  pick(slot: Slot) {
    if (this.active) this.waiting.push({ type: 'pick', slot });
  }
  help() {
    if (this.active) this.waiting.push({ type: 'help' });
  }
  key(k: GroveKey, down: boolean) {
    if (!this.active) return;
    if (k.kind === 'pick') {
      if (down) this.pick(k.slot);
    } else if (k.kind === 'toss') {
      // A fresh press tosses once; holding the key never tosses again.
      if (down && !this.keys.toss) this.waiting.push({ type: 'down', id: GROVE_KEY_FINGER, x: this.state.launcher });
      else if (!down && this.keys.toss) this.waiting.push({ type: 'up', id: GROVE_KEY_FINGER });
      this.keys.toss = down;
    } else if (k.dir < 0) this.keys.left = down;
    else this.keys.right = down;
  }
  /** A screen reader's activation on the beach: one press where the Islander stands. */
  readerTap() {
    if (!this.active) return;
    this.waiting.push({ type: 'down', id: GROVE_KEY_FINGER - 1, x: this.state.launcher }, { type: 'up', id: GROVE_KEY_FINGER - 1 });
  }
  readerSlide(dir: -1 | 1) {
    if (!this.active) return;
    this.waiting.push({ type: 'slide', x: Math.max(RAIL_MIN, Math.min(RAIL_MAX, this.state.launcher + dir * GROVE_READER_STEP)) });
  }
  releaseKeys() {
    if (this.keys.toss) this.waiting.push({ type: 'up', id: GROVE_KEY_FINGER });
    this.keys.left = this.keys.right = this.keys.toss = false;
  }
  release() {
    this.waiting.length = 0;
    this.fingers.clear();
    this.keys.left = this.keys.right = this.keys.toss = false;
  }
  /** One drawn frame: waiting input first, then the keyboard, then `dt` seconds of play. Paused frames pass 0. */
  step(dt: number) {
    if (!(dt > 0)) return;
    const waiting = this.waiting;
    for (let i = 0; i < waiting.length; i++) this.apply(waiting[i]);
    waiting.length = 0;
    const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (dir) this.apply({ type: 'slide', x: this.state.launcher + dir * KEY_SLIDE_SPEED * Math.min(dt, 0.05) });
    this.moved(groveStep(this.state, TICK, dt));
  }
  private apply(input: GroveInput) {
    const next = groveStep(this.state, input, 0);
    if (next !== this.state) this.moved(next);
  }
  private moved(next: GroveState) {
    const before = this.state;
    this.state = next;
    this.view = groveView(next);
    // A new fact's prompt can arrive on a tick that raises no cue, so a changed prompt is read for its moment too.
    if (next.event !== before.event || next.prompt !== before.prompt) for (const m of groveMoments(before, next)) this.onMoment(m, next);
    this.publish();
  }
  private publish() {
    const s = this.state,
      hud = groveHudOf(this.view, s);
    if (groveHudChanged(this.hud, hud)) {
      this.hud = hud;
      this.onHud(hud);
    }
    const fixed = this.ended ? null : groveFixedResult(s);
    if (fixed) {
      this.ended = true;
      this.release();
      this.onEnd({ result: fixed, matched: s.matched, misses: s.misses });
    }
    const result = groveResult(s);
    if (result && !this.done) {
      this.done = true;
      this.onDone({ result, matched: s.matched, misses: s.misses });
    }
  }
}
