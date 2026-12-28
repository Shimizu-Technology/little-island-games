/**
 * The 3D Shell Song board's round runner (spec: "Timing on the device", "Held notes need a shared fade", ruling I4,
 * "A child who can't hear, or with the sound off", "Bluetooth headphones, said plainly", "Pausing, leaving and turning").
 * It holds SS1.04's pure engine, runs its clock, and turns every engine event into what the board does with it, in the
 * same JS tick: the glow it draws (read by the stage each GL frame) and the note it starts or lets go.
 *
 * - **The clock is the engine's, never the audio's.** Time comes from `clock.now()`; the runner steps the engine to the
 *   whole millisecond and wakes itself for the engine's next event with one timer. Nothing waits on a player, so a song
 *   plays identically with Sound off, and a note that stops on its own (Bluetooth headphones disconnecting) changes
 *   nothing: the note is still let go at the end of its lit time, the song carries on by light, and the next note's
 *   `play()` sounds again.
 * - **Every played note has an end.** Each `onset` starts its shell's voice through `onTone.hold` (Mina's notes and the
 *   slip's show with `haptic: false`, the child's own taps with the `tap` haptic), and keeps the handle. The note's
 *   `fade` and a new onset's `cut` call `release(80)` on that handle: so a playback note's fade starts as its dark gap
 *   starts and has ended before the next note, and a child's new tap crossfades the held note over 80 ms. Pause's
 *   `stop` drops the handle: the shared screen has disabled the pools, which cut every voice at once.
 * - **Haptics come only through `onTone`.** The wave, the win sweep and Mina's hum go out with `haptic: false`; the
 *   slip's "hmm" gives its `soft` row. The board never calls `feel()` itself, so with Sound off there are none at all.
 * - The win sweep plays on the cleared `ending` event, `SONG3D_SWEEP_START_OFFSET_MS` into it, and replaces the last
 *   song's wave (the engine sends no wave then). Mina's hum is her "Let's play it together" when the guide begins.
 *
 * No React and no React Native: the board drives it, and the tests drive it with a fake clock and fake players.
 */
import type { ArcadeTone } from "../../../audio";
import type { ArcadeBoardProps } from "../../../plays";
import type { ArcadeResult } from "../../../types";
import { wordAudio } from "../../../../learn/kit/reading";
import {
  createSong3DEngine, song3DCanOpenParts, song3DCanReplay, song3DGuided, song3DIdle, song3DLit, song3DParts, song3DReduce, song3DResult,
  type Song3DEngine, type Song3DEvent, type Song3DInput, type Song3DOptions,
} from "../song/engine";
import type { Song3DRules } from "../song/generator";
import { song3DWordNextGlow, type Song3DWordState } from "../song/soundWord";
import { SONG3D_PARTS_FROM, SONG3D_READER_REST_MS, SONG3D_WORD_PACE } from "../song/timing";
import type { Song3DChoreography, Song3DShellLook } from "../scene/shore";
import type { Song3DScreen } from "./layout";
import { announcementBetween, coalesceAnnouncements, song3DListenLine } from "./a11y";
import { SONG3D_SWEEP_START_OFFSET_MS, SONG3D_VOICE_TONES } from "./tones";

/** A note's handle, as `ArcadeTone.hold` returns it. */
export type Song3DNoteHandle = { release(fadeMs?: number): void };
/** Time, in ms, and one timer at a time. The board passes the real ones; tests pass a fake clock. */
export type Song3DClock = { readonly now: () => number; readonly later: (fn: () => void, ms: number) => unknown; readonly cancel: (timer: unknown) => void };

export const SONG3D_CROSSFADE_MS = 80;
/** How far ahead the runner looks for the engine's next event; past it, it simply wakes and looks again. */
const HORIZON_MS = 12_000;
/** How long the wave under the shells is drawn, and Mina cheers after a finished song. */
const WAVE_MS = 1600;
const REACH_MS = 450;

export const realClock: Song3DClock = {
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  later: (fn, ms) => setTimeout(fn, ms),
  cancel: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/** The voice a shell sings with. */
export const song3DVoice = (shell: number) => SONG3D_VOICE_TONES[shell];

/** The song dots: one per tap; the dot a note lights, the taps filled, and the guide's next dot. */
export type Song3DDots = { readonly count: number; readonly lit: number | null; readonly filled: number; readonly guide: number | null };

/** What the board's React views show: changes only when one of these does, so the gesture never re-renders on a clock tick. */
export type Song3DHud = {
  readonly mode: Song3DRules["mode"];
  readonly screen: Song3DScreen;
  /** "Song 2 of 4", or "Part 1 of 3" while "In parts" is open; null in Free Play. */
  readonly line: string | null;
  readonly hearts: { readonly left: number; readonly max: number } | null;
  readonly score: number;
  readonly dots: Song3DDots;
  readonly canReplay: boolean;
  readonly canParts: boolean;
  /** "This part" and "Next part" wait while a part plays. */
  readonly partPlaying: boolean;
  readonly canFinish: boolean;
  readonly idle: boolean;
  readonly over: boolean;
  readonly picture: Song3DWordState | null;
};

export type Song3DRunEvents = {
  /** The round's result is fixed (its ending began, or Finish). */
  readonly onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  /** The round is over and the result card may open. */
  readonly onResult?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  /** The HUD changed. */
  readonly onHud?: (hud: Song3DHud) => void;
  /** Screen-reader announcement (VoiceOver / TalkBack), set only while a screen reader is running. */
  readonly onAnnounce?: (words: string) => void;
};

/** The shared screen's card line for a 3D round. */
export function song3DDetail(e: Song3DEngine): string {
  const r = e.round;
  const songs = r.phase === "cleared" && r.rules.mode === "level" ? r.rules.units.length : r.song;
  return `${songs} song${songs === 1 ? "" : "s"} · ${r.slips} slip${r.slips === 1 ? "" : "s"}`;
}

function fixedOf(e: Song3DEngine): { result: ArcadeResult; helped: boolean } | null {
  const r = song3DResult(e);
  if (!r) return null;
  return { result: { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: song3DDetail(e), facts: { replays: r.facts.replays } }, helped: r.helped };
}

/** The screen the controls band shows for this state. */
export function song3DScreenOf(e: Song3DEngine): Song3DScreen {
  if (e.word?.hud) return "picture";
  if (e.round.rules.mode === "word") return "word";
  if (e.stage.kind === "parts") return "parts-open";
  const parts = e.round.pattern.length >= SONG3D_PARTS_FROM;
  if (e.round.rules.mode === "free") return parts ? "free-parts" : "free";
  return parts ? "world-parts" : "world";
}

export class Song3DRun {
  engine: Song3DEngine;
  /** Every event the engine has sent, in order (the tests read it; the board never does). */
  readonly log: Song3DEvent[] = [];
  private tone: ArcadeTone;
  private events: Song3DRunEvents;
  private say: ArcadeBoardProps["onSay"] | undefined;
  /** The stop capability of the player that accepted this line. */
  private narration: ArcadeBoardProps["onSay"] | null = null;
  private readonly clock: Song3DClock;
  /** Real time at engine time 0, while running. */
  private base = 0;
  private started = false;
  private running = false;
  private timer: unknown = null;
  /** The win sweep's own timer, when it starts after the ending (`SONG3D_SWEEP_START_OFFSET_MS` > 0). */
  private sweepTimer: unknown = null;
  private promptFadeTimer: unknown = null;
  /** The note sounding (or fading) and its handle. */
  private note: { shell: number; handle: Song3DNoteHandle | undefined } | null = null;
  private dotLit: number | null = null;
  private litSince = 0;
  private guideSince = 0;
  private waveAt: number | null = null;
  private cheerAt: number | null = null;
  private reach: { slot: number; at: number } | null = null;
  /** The finished song's taps, shown filled until the rest begins. */
  private finished: number | null = null;
  private told = false;
  private delivered = false;
  private openingAnnounced = false;
  private batchDepth = 0;
  private pendingLines: string[] = [];
  private hudKey = "";

  constructor(rules: Song3DRules | { readonly engine: Song3DEngine }, seed: number, options: Song3DOptions, tone: ArcadeTone, events: Song3DRunEvents = {}, clock: Song3DClock = realClock) {
    this.engine = "engine" in rules ? rules.engine : createSong3DEngine(rules, seed, options);
    this.tone = tone;
    this.events = events;
    this.clock = clock;
  }

  /** Wraps an already-constructed engine (such as Sound a Word's) on the same runner, clock and announcement pipeline. */
  static fromEngine(engine: Song3DEngine, tone: ArcadeTone, events: Song3DRunEvents = {}, clock: Song3DClock = realClock): Song3DRun {
    return new Song3DRun({ engine }, 0, {}, tone, events, clock);
  }

  /** The shared screen's cue can change identity between renders; the round keeps going with the new one. */
  configure(tone: ArcadeTone, events: Song3DRunEvents, say?: ArcadeBoardProps["onSay"]) {
    this.tone = tone;
    this.events = events;
    this.say = say;
    // If useScreenReader() resolved true a moment after mount while still in Song 1's opening rest, announce once now.
    if (this.events.onAnnounce && this.started && this.running && !this.openingAnnounced && this.engine.stage.kind === "rest" && this.engine.stage.why === "opening"
      && (this.engine.round.rules.mode !== "word" || this.engine.stage.until - this.engineNow() >= SONG3D_READER_REST_MS)) {
      this.openingAnnounced = true;
      this.events.onAnnounce(song3DListenLine(this.engine));
    }
  }

  /** Engine time now, in whole ms, without stepping. */
  private engineNow(real = this.clock.now()) {
    return this.running ? Math.max(this.engine.now, Math.floor(real - this.base)) : this.engine.now;
  }

  /** Plays or freezes the round: the first call starts its clock (Song 1 comes 2.4 s later), later ones pause and resume it. */
  setActive(active: boolean) {
    if (active === this.running) return;
    if (active) {
      this.base = this.clock.now() - this.engine.now;
      this.running = true;
      if (this.started) this.apply({ type: "resume" });
      else {
        this.started = true;
        if (this.events.onAnnounce && !this.openingAnnounced && this.engine.stage.kind === "rest" && this.engine.stage.why === "opening") {
          this.openingAnnounced = true;
          this.events.onAnnounce(song3DListenLine(this.engine));
        }
        this.publish();
        this.schedule();
      }
    } else {
      this.sync();
      this.apply({ type: "pause" });
      this.stopNarration();
      this.running = false;
      this.cancelTimer();
      this.cancelSweep();
    }
  }

  /** Steps the engine to now. */
  sync() {
    if (!this.running) return;
    const target = this.engineNow();
    if (target > this.engine.now) this.reduce({ type: "step", ms: target - this.engine.now });
  }

  /** One input, at the engine's now. Touches and buttons before the clock starts, or while frozen, do nothing. */
  apply(input: Song3DInput) {
    if (input.type !== "pause" && input.type !== "resume" && input.type !== "helper" && input.type !== "rotate" && input.type !== "screen-reader" && !this.running) return;
    this.batch(() => {
      this.sync();
      this.reduce(input);
    });
    this.schedule();
  }

  dispose() {
    this.cancelTimer();
    this.cancelSweep();
    this.cancelPromptFade();
    this.stopNarration();
    this.running = false;
  }

  /** Runs one synchronous burst (e.g. a screen-reader tap's down+up), coalescing its announcements into one line. */
  batch<T>(fn: () => T): T {
    this.batchDepth++;
    try {
      return fn();
    } finally {
      this.batchDepth--;
      if (this.batchDepth === 0 && this.pendingLines.length > 0) {
        const words = coalesceAnnouncements(this.pendingLines);
        this.pendingLines = [];
        if (words) this.events.onAnnounce?.(words);
      }
    }
  }

  private emitAnnouncement(words: string) {
    if (!words || !this.events.onAnnounce) return;
    if (this.batchDepth > 0) this.pendingLines.push(words);
    else this.events.onAnnounce(words);
  }

  private reduce(input: Song3DInput) {
    const before = this.engine;
    const { engine, events } = song3DReduce(before, input);
    this.engine = engine;
    if (engine.round.song !== before.round.song && before.round.rules.mode !== "word") this.finished = before.round.pattern.length;
    const words = this.events.onAnnounce ? announcementBetween(before, engine, events) : "";
    for (const ev of events) this.handle(ev);
    this.emitAnnouncement(words);
    this.publish();
  }

  private release(fade = SONG3D_CROSSFADE_MS) {
    this.cancelPromptFade();
    this.note?.handle?.release(fade);
  }

  private cancelPromptFade() {
    if (this.promptFadeTimer === null) return;
    this.clock.cancel(this.promptFadeTimer);
    this.promptFadeTimer = null;
  }

  private stopNarration() {
    this.narration?.stop?.();
    this.narration = null;
  }

  private speak(key: string): boolean {
    this.stopNarration();
    const say = this.say;
    if (!say?.(key)) return false;
    this.narration = say;
    return true;
  }

  private handle(ev: Song3DEvent) {
    this.log.push(ev);
    switch (ev.kind) {
      case "onset": {
        // The glow is read from the engine on the next GL frame; the sound starts here, in the same tick.
        const rules = this.engine.round.rules;
        const tapped = ev.by === "child";
        // A tap can arrive in the same batch as a late turn timer. The sound takes that slot.
        if (rules.mode === "word") this.pendingLines = [];
        const spoken = rules.mode === "word" && this.speak(`arcade-phoneme-${rules.word[ev.shell]}`);
        if (spoken && tapped) this.tone("song3d-say-tap", true);
        const handle = spoken ? undefined : this.tone.hold
          ? this.tone.hold(song3DVoice(ev.shell), { haptic: tapped })
          : (this.tone(song3DVoice(ev.shell), tapped), undefined);
        this.note = { shell: ev.shell, handle };
        if (handle && rules.mode === "word" && this.engine.stage.kind === "prompt" && !tapped) {
          // The prompted sound has no dark interval before the reader's cue.
          this.promptFadeTimer = this.clock.later(() => {
            this.promptFadeTimer = null;
            handle.release(SONG3D_CROSSFADE_MS);
            this.note = { shell: ev.shell, handle: undefined };
          }, SONG3D_WORD_PACE.lit - SONG3D_CROSSFADE_MS);
        }
        this.litSince = ev.at;
        this.dotLit = ev.by === "song" ? ev.dot : null;
        if (ev.by === "child") this.reach = { slot: ev.shell, at: ev.at };
        break;
      }
      case "cut":
        // A new onset ends this note at once: its 80 ms crossfade, never a hard stop.
        if (this.note?.shell === ev.shell) this.release();
        this.dotLit = null;
        break;
      case "fade":
        if (this.note?.shell === ev.shell) this.release();
        break;
      case "narration-cut":
        this.stopNarration();
        break;
      case "hear-word":
        this.speak(wordAudio(ev.word));
        break;
      case "cue":
      case "turn":
        if (this.engine.round.rules.mode === "word") this.stopNarration();
        break;
      case "dark":
        this.dotLit = null;
        break;
      case "stop":
        // Pause: the pools are disabled and every voice is cut; the handle is simply forgotten.
        this.note = null;
        this.cancelPromptFade();
        this.dotLit = null;
        this.stopNarration();
        break;
      case "wave":
        this.waveAt = ev.at;
        this.cheerAt = ev.at;
        this.tone("song3d-wave", false);
        break;
      case "rest":
        this.stopNarration();
        this.finished = null;
        break;
      case "guide":
        this.guideSince = ev.at;
        this.tone("song3d-hum", false);
        break;
      case "hmm":
        // The slip's soft "hmm": its `soft` haptic row, through the same gate as every cue.
        this.tone("song3d-hmm", true);
        break;
      case "ending": {
        this.stopNarration();
        if (ev.phase === "cleared") {
          this.cheerAt = ev.at;
          this.waveAt = ev.at;
          if (SONG3D_SWEEP_START_OFFSET_MS <= 0) this.tone("song3d-sweep", false);
          else {
            this.cancelSweep();
            this.sweepTimer = this.clock.later(() => { this.sweepTimer = null; this.tone("song3d-sweep", false); }, SONG3D_SWEEP_START_OFFSET_MS);
          }
        }
        this.fix();
        break;
      }
      case "end":
        this.fix();
        if (!this.delivered) {
          this.delivered = true;
          const fixed = fixedOf(this.engine);
          if (fixed) this.events.onResult?.(fixed);
        }
        break;
      default:
        break;
    }
  }

  private fix() {
    if (this.told) return;
    const fixed = fixedOf(this.engine);
    if (!fixed) return;
    this.told = true;
    this.events.onEnd?.(fixed);
  }

  /** Wakes at the engine's next event. */
  private schedule() {
    this.cancelTimer();
    if (!this.running || this.engine.stage.kind === "ended") return;
    const due = this.nextDue();
    const at = this.base + this.engine.now + due;
    this.timer = this.clock.later(() => this.tick(), Math.max(1, Math.ceil(at - this.clock.now())));
  }

  private tick() {
    this.timer = null;
    this.sync();
    this.schedule();
  }

  private cancelTimer() {
    if (this.timer !== null) this.clock.cancel(this.timer);
    this.timer = null;
  }

  /** A sweep still waiting for its offset never plays after the board is left or paused (review 1, NIT-2). */
  private cancelSweep() {
    if (this.sweepTimer !== null) this.clock.cancel(this.sweepTimer);
    this.sweepTimer = null;
  }

  /**
   * Ms until the engine's next event, found by asking the pure engine itself: the first whole millisecond whose step
   * sends anything. The engine is deterministic and every timed change it makes sends an event, so this is exact.
   */
  nextDue(): number {
    const sends = (ms: number) => song3DReduce(this.engine, { type: "step", ms }).events.length > 0;
    if (!sends(HORIZON_MS)) return HORIZON_MS;
    let lo = 0, hi = HORIZON_MS;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (sends(mid)) hi = mid; else lo = mid;
    }
    return hi;
  }

  /** What the controls band, HUD and dots show. */
  hud(): Song3DHud {
    const e = this.engine, r = e.round, stage = e.stage;
    const parts = stage.kind === "parts" ? song3DParts(r) : null;
    const line = parts && stage.kind === "parts" ? `Part ${stage.part + 1} of ${parts.length}` : r.rules.mode === "level" ? `Song ${Math.min(r.song + 1, r.rules.units.length)} of ${r.rules.units.length}` : e.word?.hud ?? null;
    const guided = song3DGuided(e) ?? song3DWordNextGlow(e);
    const showFinished = this.finished !== null && stage.kind === "hold";
    const dots: Song3DDots = {
      count: showFinished ? this.finished! : r.pattern.length,
      lit: showFinished ? null : this.dotLit,
      filled: showFinished ? this.finished! : r.phase === "repeat" || r.phase === "cleared" ? r.cursor : 0,
      guide: guided === null ? null : r.cursor,
    };
    const settled = r.phase === "cleared" || r.phase === "over" || r.phase === "stopped";
    return {
      mode: r.rules.mode,
      screen: song3DScreenOf(e),
      line,
      hearts: r.lives ? { left: r.lives.hearts, max: r.lives.maxHearts } : null,
      score: r.score,
      dots,
      canReplay: song3DCanReplay(e),
      canParts: song3DCanOpenParts(e),
      partPlaying: stage.kind === "parts" && !!stage.play,
      canFinish: r.rules.mode === "free" && !e.paused && !settled && stage.kind !== "parts",
      idle: song3DIdle(e),
      over: settled,
      picture: e.word?.hud ? e.word : null,
    };
  }

  private publish() {
    const hud = this.hud();
    const key = JSON.stringify(hud);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.events.onHud?.(hud);
  }

  /** What the stage draws on this GL frame: lights, wave, Mina and the Islander. `at` is real time; nothing steps. */
  frame(real = this.clock.now()): {
    shells: (Song3DShellLook | undefined)[]; wave: number | null; phase: Song3DChoreography; cheerTime: number; reach: { slot: number; strength: number } | null; clock: number;
  } {
    const e = this.engine, t = this.engineNow(real), n = e.round.rules.shells;
    const lit = song3DLit(e), guided = song3DGuided(e) ?? song3DWordNextGlow(e);
    const shells: (Song3DShellLook | undefined)[] = Array.from({ length: n }, (_, i) =>
      i === lit ? { light: "lit", since: Math.max(0, t - this.litSince) / 1000 } : i === guided ? { light: "guide", since: Math.max(0, t - this.guideSince) / 1000 } : { light: "unlit" });
    const wave = this.waveAt !== null && t - this.waveAt < WAVE_MS ? (t - this.waveAt) / 1000 : null;
    const s = e.stage;
    const cheering = (s.kind === "hold" || (s.kind === "ending" && s.phase === "cleared") || s.kind === "ended") && this.cheerAt !== null;
    const phase: Song3DChoreography = cheering ? "cheer"
      : s.kind === "play" || (s.kind === "parts" && s.play) ? "playback"
        : s.kind === "rest" || s.kind === "ending" || s.kind === "ended" ? "rest"
          : s.kind === "picture" ? "picture" : s.kind === "slip" || s.kind === "prompt" ? "slip" : "turn";
    const reach = phase === "turn" && this.reach && t - this.reach.at < REACH_MS ? { slot: this.reach.slot, strength: 1 - (t - this.reach.at) / REACH_MS } : null;
    return { shells, wave, phase, cheerTime: cheering ? (t - (this.cheerAt as number)) / 1000 : 0, reach, clock: t / 1000 };
  }
}
