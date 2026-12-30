import type { FirstFrameHold } from './kit3d/firstFrame';

/**
 * The longest a Show me lesson's box stays covered, and its intro waits, for the lesson's first picture, in ms from the
 * moment the lesson is shown (the sheet opens, or the app comes back to it). A lesson is a picture to watch, not a round
 * to play, so it may wait longer than a round (ARCADE_FIRST_FRAME_LIMIT): the cover is calm and says it is getting
 * ready. On a family iPhone, Palm Patrol's first lesson took about 2.2 s to draw after its box appeared; 3 s covers that
 * with margin. It is still bounded, so a lesson whose stage never draws shows as it is and its intro plays.
 */
export const LESSON_FIRST_FRAME_LIMIT = 3000;
/** How long the cover is up before its "Getting ready" hint shows, in ms: a quick load never flickers a hint. */
export const LESSON_HINT_DELAY = 150;

/**
 * One Show me lesson's first picture, shared by the screen (which says the lesson's intro through it) and the lesson's
 * frame (`LessonFirstFrame`, which gives `hold` to the lesson's GL stages as their `FirstFrame` and draws the cover).
 *
 * While the lesson is shown (`activate` to `deactivate`) and its first picture is still to come, every GLStage that
 * mounts asks through `hold`, as a round's stages ask the screen. The picture is shown once every stage that asked has
 * drawn, once the lesson has drawn something and no stage asked (a 2D lesson, which therefore shows at once), or at the
 * limit, whichever comes first. A lesson whose code still loads has drawn nothing and asked nothing, so it is still to
 * come: its stage asks as it mounts. The intro said through `say` waits for that moment: the screen says a game's own
 * lesson's intro only through here, and that lesson always draws inside its frame, a commit after the sheet opens (the
 * sheet draws its content from its own effect). It is dropped, never queued, if the lesson goes first, the sheet closes
 * or the app goes to the background (`dropIntro`), or the round started from the sheet is held under it (`setHeld`:
 * no sound then).
 */
export class LessonGate {
  private phase: 'idle' | 'open' | 'shown' = 'idle';
  private waiting = 0;
  /** A stage asked in this showing. */
  private asked = false;
  /** A GL stage asked since the lesson's frame mounted: the lesson draws in 3D, and has no picture while not active. */
  private drew3D = false;
  private limit: ReturnType<typeof setTimeout> | undefined;
  private intro: (() => void) | null = null;
  /** The limit for an intro said before the lesson is shown, in case its frame never comes (it failed to mount). */
  private orphan: ReturnType<typeof setTimeout> | undefined;
  private held = false;
  /** Whether the lesson has drawn something, if its frame can tell (undefined where it can't: taken as drawn). */
  private drawn: () => boolean | undefined = () => undefined;
  private listener: (() => void) | null = null;

  /** Given to the lesson as its `FirstFrame`. Stable, so a stage asks once. */
  readonly hold: FirstFrameHold = () => {
    // Even after the picture is shown (a lesson whose code came in after the limit): it draws in 3D all the same.
    this.drew3D = true;
    if (this.phase === 'shown') return () => {};
    this.waiting++;
    this.asked = true;
    this.changed();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.waiting--;
      // Read again a moment later: a stage that lets go and asks again at once (React's strict mode) keeps the cover.
      if (!this.waiting) queueMicrotask(() => this.check());
    };
  };

  /**
   * The lesson's frame: what it reads to know whether the lesson drew anything, and what it redraws on. As the frame
   * goes, everything of its showing goes with it: a waiting intro, and `held` (the screen sets it again on its next
   * commit), so nothing carries over to the next lesson, another learner's included.
   */
  attach(drawn: () => boolean | undefined, listener: () => void) {
    this.drawn = drawn;
    this.listener = listener;
    return () => {
      if (this.listener !== listener) return;
      this.listener = null;
      this.drawn = () => undefined;
      this.drew3D = false;
      this.dropIntro();
      this.held = false;
    };
  }

  /** The lesson is shown (after the commit that draws it, its stages' asks included). */
  activate() {
    if (this.phase !== 'idle') return;
    this.phase = 'open';
    this.clearOrphan();
    this.limit = setTimeout(() => this.show(), LESSON_FIRST_FRAME_LIMIT);
    // A lesson that has drawn and asked nothing shows now, in this commit; only a covered one redraws its frame.
    this.check();
    if (this.phase === 'open' && this.asked) this.changed();
  }

  /** The lesson goes (the sheet closes, or the app goes to the background): an intro still waiting is dropped. */
  deactivate() {
    clearTimeout(this.limit);
    this.limit = undefined;
    this.phase = 'idle';
    this.asked = false;
    this.dropIntro();
    this.changed();
  }

  /**
   * Whether the round started from the sheet is held under it, from the screen after each commit (its only source): no
   * intro plays then, and one waiting is dropped.
   */
  setHeld(held: boolean) {
    this.held = held;
    if (held) this.dropIntro();
  }

  /** The sheet is closed, or the app is in the background: an intro still waiting is dropped, even before the frame mounts. */
  dropIntro() { this.intro = null; this.clearOrphan(); }

  /** The lesson may have drawn something new (its frame's layout changed). */
  check() {
    if (this.phase !== 'open' || this.waiting) return;
    if (this.asked || this.drawn() !== false) this.show();
  }

  /** Says the lesson's intro now if its picture is shown, or once it is. A later intro replaces one still waiting. */
  say(intro: () => void) {
    if (this.held) return;
    if (this.phase === 'shown') { this.dropIntro(); intro(); return; }
    this.intro = intro;
    // Not shown yet: the lesson's frame shows it within the limit once the lesson is active. Should the frame never
    // become active (the lesson failed to mount), the intro still plays when the limit ends, unless it is dropped first
    // (the sheet closed, the round is held, the app went to the background).
    if (this.phase === 'idle' && this.orphan === undefined) this.orphan = setTimeout(() => {
      this.orphan = undefined;
      const waiting = this.intro;
      this.intro = null;
      if (waiting && !this.held && this.phase === 'idle') waiting();
    }, LESSON_FIRST_FRAME_LIMIT);
  }

  /** The box is covered: a stage asked in this showing and its first picture is still to come. */
  get covering() { return this.phase === 'open' && this.asked; }
  /** The lesson draws in 3D and is not shown: it has no picture (its stages are gone), so its box is covered. */
  get blank() { return this.phase === 'idle' && this.drew3D; }
  get isHeld() { return this.held; }

  private show() {
    if (this.phase !== 'open') return;
    // Only a covered box changes as it shows: a lesson that was never covered is not drawn again for it.
    const covered = this.covering;
    this.phase = 'shown';
    clearTimeout(this.limit);
    this.limit = undefined;
    const intro = this.intro;
    this.dropIntro();
    if (covered) this.changed();
    if (intro && !this.held) intro();
  }

  private clearOrphan() { clearTimeout(this.orphan); this.orphan = undefined; }

  private changed() { this.listener?.(); }
}
