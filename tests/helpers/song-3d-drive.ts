/** Drives the pure 3D Shell Song engine as a player does: touches, buttons and time in; state and events out. */
import { song3DReduce, type Song3DEngine, type Song3DEvent, type Song3DInput } from "../../src/arcade/games/shell-song/song/engine";

export const step = (ms: number): Song3DInput => ({ type: "step", ms });
/** One touch-down event: `[id, shell]` pairs, in the event's order. */
export const down = (...touches: [id: number, shell: number][]): Song3DInput => ({ type: "down", touches: touches.map(([id, shell]) => ({ id, shell })) });
export const up = (...ids: number[]): Song3DInput => ({ type: "up", ids });
export const cancel = (...ids: number[]): Song3DInput => ({ type: "cancel", ids });

/** Applies inputs in order, collecting every event. */
export function run(e: Song3DEngine, inputs: readonly Song3DInput[]): { engine: Song3DEngine; events: Song3DEvent[] } {
  const events: Song3DEvent[] = [];
  let engine = e;
  for (const input of inputs) {
    const r = song3DReduce(engine, input);
    engine = r.engine;
    events.push(...r.events);
  }
  return { engine, events };
}

/** Time left until the stage running now hands over (or a slip reaches its next beat), or null if it waits on the child or on Pause. */
export function untilNext(e: Song3DEngine): number | null {
  const s = e.stage;
  if (s.kind === "rest") return s.until - e.now;
  if (s.kind === "play") return s.play.start + s.play.notes.length * s.play.pace.step - e.now;
  if (s.kind === "parts" && s.play) return s.play.start + s.play.notes.length * s.play.pace.step - e.now;
  if (s.kind === "slip") return s.until - e.now;
  if (s.kind === "ending" && s.until !== null) return s.until - e.now;
  return null;
}

/** Lets time run until the child's turn, through any rest and playback. */
export function toTurn(e: Song3DEngine, events: Song3DEvent[] = []): Song3DEngine {
  let engine = e;
  for (let guard = 0; engine.stage.kind !== "turn"; guard++) {
    const ms = engine.paused ? null : untilNext(engine);
    if (ms === null || guard > 20) throw new Error(`No turn from stage ${engine.stage.kind}`);
    const r = run(engine, [step(ms)]);
    engine = r.engine;
    events.push(...r.events);
  }
  return engine;
}

/** Plays the current song back right on the child's turn: each tap 60 ms down, 60 ms apart. Leaves the last finger down. */
export function playSong(e: Song3DEngine, events: Song3DEvent[] = [], from = 1000): Song3DEngine {
  let engine = e;
  const notes = [...engine.round.pattern].slice(engine.round.cursor);
  notes.forEach((shell, i) => {
    const id = from + i, last = i === notes.length - 1;
    const r = run(engine, last ? [down([id, shell])] : [down([id, shell]), step(60), up(id), step(60)]);
    engine = r.engine;
    events.push(...r.events);
  });
  return engine;
}
