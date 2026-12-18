/** Shared helpers for the Rail Parade parade-engine tests (tests/parade-*.test.ts). */
import { expect } from "vitest";
import { advance, reactionProblems, replay, type BotRun, type Engine } from "../../src/arcade/games/rail-parade/parade/bot";
import { live, paradeEngine, paradeIn, validParade, type Direction, type ParadeGarden, type ParadeInput, type ParadeState, type Square } from "../../src/arcade/games/rail-parade/parade/engine";
import { ARCADE_COLS, ARCADE_ROWS, REACTION_MS } from "../../src/arcade/games/rail-parade/parade/tuning";

export const tick = { type: "tick" } as const;
export const turn = (direction: Direction): ParadeInput => ({ type: "turn", direction });
export const sq = (col: number, row: number): Square => ({ col, row });

/** A plain 12 by 16 garden at 200 ms a step (250 with Helper), changed by `over`. */
export function garden(over: Partial<ParadeGarden> = {}): ParadeGarden {
  return {
    cols: ARCADE_COLS,
    rows: ARCADE_ROWS,
    hedges: [],
    snake: null,
    start: { body: [sq(4, 12), sq(3, 12), sq(2, 12)], direction: "right" },
    firstPickup: sq(6, 3),
    target: 50,
    stepMs: 200,
    ...over,
  };
}
/** A straight line of three, head first, facing `direction`. */
export function line(head: Square, direction: Direction, length = 3): Square[] {
  const back = { up: sq(0, 1), down: sq(0, -1), left: sq(1, 0), right: sq(-1, 0) }[direction];
  return Array.from({ length }, (_, i) => sq(head.col + back.col * i, head.row + back.row * i));
}

/** An engine over a garden that checks every state it makes is valid. A garden with a nest plays as a level, one without as Endless. */
export function checked(g: ParadeGarden) {
  const e = paradeIn(g, g.target === null ? "endless" : "w1-1");
  const step = (s: ParadeState, input: ParadeInput, dt: number) => {
    const next = e.step(s, input, dt);
    expect(e.validate(next), `invalid after ${JSON.stringify(input)} at ${next.time}`).toBe(true);
    return next;
  };
  const reduce = (s: ParadeState, input: ParadeInput) => {
    const next = e.reduce(s, input);
    expect(e.validate(next), `invalid after ${JSON.stringify(input)} at ${next.time}`).toBe(true);
    return next;
  };
  return { ...e, step, reduce, engine: { step, reduce } as Engine };
}
export type Checked = ReturnType<typeof checked>;

/** Whole ms forward. */
export const wait = (e: Checked, s: ParadeState, ms: number) => advance(e.engine, s, ms);
/** Forward one ms at a time until `until` holds (at most `max` ms). */
export function waitUntil(e: Checked, s: ParadeState, until: (s: ParadeState) => boolean, max = 20000): ParadeState {
  for (let i = 0; i < max && !until(s); i++) s = e.step(s, tick, 0.001);
  expect(until(s), "condition never held").toBe(true);
  return s;
}
/** The ms until the parade next arrives at a square (the current step's end). */
export const toArrival = (s: ParadeState) => s.move!.ms - s.move!.elapsed;
/** Forward to the moment the parade stands at a new square (just after it decided the next step, or stopped). */
export function arrive(e: Checked, s: ParadeState): ParadeState {
  return wait(e, s, toArrival(s));
}

/** Every square the snake and the line hold, never shared. */
export function apart(s: ParadeState) {
  if (!s.snake) return;
  for (const c of s.snake.cells) expect(s.body.some((b) => b.col === c.col && b.row === c.row), `snake on the line at ${c.col},${c.row}`).toBe(false);
}

/** A picture of the garden, for messages. */
export function draw(g: ParadeGarden, s: ParadeState): string {
  const rows: string[] = [];
  for (let r = 0; r < g.rows; r++) {
    let out = "";
    for (let c = 0; c < g.cols; c++) {
      const i = s.body.findIndex((p) => p.col === c && p.row === r);
      out +=
        i === 0 ? "@" : i > 0 ? "o" : g.hedges.some((h) => h.col === c && h.row === r) ? "#" : s.snake?.cells.some((p) => p.col === c && p.row === r) ? "S" : s.pickup?.col === c && s.pickup.row === r ? "M" : ".";
    }
    rows.push(out);
  }
  return rows.join("\n");
}

/** The served engine, as the app plays it. */
const real: Engine = { step: paradeEngine.step!, reduce: paradeEngine.reduce };

/** Every pickup on the served engine while the swipes play, as the ms it was gathered at. */
function realPickups(start: ParadeState, inputs: BotRun["inputs"], end: number): number[] {
  const out: number[] = [];
  let s = start;
  const to = (t: number) => {
    while (s.time < t && live(s)) {
      // Arrival by arrival, so each pickup is seen at its own square.
      const before = s.collected;
      s = advance(real, s, s.phase === "step" && !s.hold ? Math.min(t - s.time, s.move!.ms - s.move!.elapsed) : t - s.time);
      if (s.collected > before) out.push(s.time);
    }
  };
  for (const [ms, direction] of inputs) {
    to(ms);
    s = real.reduce(s, { type: "turn", direction });
  }
  to(end);
  return out;
}

/** The served engine replays the bot's swipes to the same end, every state on the way valid, and the bot reacted to every real pickup. */
export function served(run: BotRun, start: ParadeState) {
  const moments = [start.time, ...realPickups(start, run.inputs, run.state.time)];
  expect(run.appear).toEqual(moments);
  expect(reactionProblems(run.inputs, moments)).toEqual([]);
  expect(run.inputs[0][0]).toBeGreaterThanOrEqual(start.time + REACTION_MS);
  const end = replay(real, start, run.inputs, run.state.time - (run.inputs.at(-1)?.[0] ?? 0), (s) => expect(validParade(s)).toBe(true));
  expect(end).toEqual(run.state);
  return end;
}
