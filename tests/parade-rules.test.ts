import { describe, expect, it } from "vitest";
import { createParadeIn, paradeResult, paradeStars, paradeView, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { stepMsFor } from "../src/arcade/games/rail-parade/parade/garden";
import { ENDLESS_GARDEN, paradeLevel, paradeLevels, TEACHING_MANGO } from "../src/arcade/games/rail-parade/parade/levels";
import { GRACE_MS, HELPER_GRACE_MS } from "../src/arcade/games/rail-parade/parade/tuning";
import { apart, arrive, checked, garden, line, sq, turn, wait, type Checked } from "./helpers/parade";

const W11 = paradeLevel("w1-1")!;

/** A parade standing on `body`, facing `direction`, in garden g. */
function standing(e: Checked, body = line(sq(9, 5), "right"), direction: ParadeState["direction"] = "right", over: Partial<ParadeState> = {}): ParadeState {
  const s = { ...e.create(1), body, direction, ...over };
  expect(e.validate(s)).toBe(true);
  return s;
}
/** A parade of any length gliding onto the square ahead of `body[0]`, the step just begun. */
function moving(e: Checked, body: ParadeState["body"], direction: ParadeState["direction"], over: Partial<ParadeState> = {}): ParadeState {
  const s0 = { ...e.create(1), body, direction, ...over } as ParadeState,
    head = body[0],
    next = { up: sq(head.col, head.row - 1), down: sq(head.col, head.row + 1), left: sq(head.col - 1, head.row), right: sq(head.col + 1, head.row) }[direction];
  const s: ParadeState = { ...s0, ...(s0.cue === "ready" ? { cue: "go" as const, event: 1 } : {}), phase: "step", move: { next, elapsed: 0, ms: stepMsFor(e.garden, s0.collected, s0.helper), snake: null } };
  expect(e.validate(s)).toBe(true);
  return s;
}
/** Swipe to start, then glide until the parade stands at a square facing a wall: the grace pause. */
function toGrace(e: Checked, s: ParadeState, d = s.direction) {
  if (s.phase === "wait") s = e.reduce(s, turn(d));
  for (let i = 0; i < 40 && s.phase === "step"; i++) s = arrive(e, s);
  expect(s.phase).toBe("grace");
  return s;
}

describe("waiting and the first swipe", () => {
  it("starts still with the Islander, Rilla and one chick, and W1-1's first mango three squares straight ahead", () => {
    const e = checked(W11),
      s = createParadeIn(W11, "w1-1", 5);
    expect(s.phase).toBe("wait");
    expect(s.body).toEqual([sq(4, 12), sq(3, 12), sq(2, 12)]);
    expect(s.direction).toBe("right");
    expect(s.pickup).toEqual({ ...TEACHING_MANGO, kind: "mango" });
    expect(TEACHING_MANGO).toEqual(sq(s.body[0].col + 3, s.body[0].row));
    // Twenty seconds untouched: nothing moves.
    const later = wait(e, s, 20000);
    expect({ ...later, time: 0 }).toEqual(s);
    expect(paradeView(later)).toMatchObject({ next: null, progress: 0, tailHold: false });
  });

  it("goes on the first swipe; a swipe straight back into Rilla, or into a wall, is ignored", () => {
    const e = checked(garden());
    let s = standing(e, line(sq(11, 5), "right"));
    expect(e.reduce(s, turn("left"))).toBe(s);
    expect(e.reduce(s, turn("right"))).toBe(s);
    s = e.reduce(s, turn("up"));
    expect(s.phase).toBe("step");
    expect(s.move!.next).toEqual(sq(11, 4));
    expect(s.cue).toBe("go");
  });
});

describe("speed", () => {
  it("follows the spec table for World 1 and steps 1.25 times as long with Helper", () => {
    const world1 = paradeLevels.filter((l) => l.world === "w1");
    expect(world1.map((l) => l.stepMs)).toEqual([263, 260, 258, 255, 253, 250, 248, 245]);
    expect(world1.map((l) => stepMsFor(l, 0, true))).toEqual([329, 325, 323, 319, 316, 313, 310, 306]);
    expect(1000 / W11.stepMs).toBeCloseTo(3.8, 1);
    expect(1000 / stepMsFor(W11, 0, true)).toBeCloseTo(3.04, 2);
  });

  it("stays steady inside a level, however many chicks join", () => {
    for (const l of paradeLevels) for (let n = 0; n <= l.target; n++) expect(stepMsFor(l, n, false)).toBe(l.stepMs);
  });

  it("Endless steps up from 4.2 to 5.8 squares a second over its first 60 chicks, six even steps, then stays flat", () => {
    const at = (n: number) => stepMsFor(ENDLESS_GARDEN, n, false);
    expect([0, 9, 10, 20, 30, 40, 50, 59, 60, 61, 200].map(at)).toEqual([238, 238, 227, 216, 205, 194, 183, 183, 172, 172, 172]);
    expect(1000 / at(0)).toBeCloseTo(4.2, 1);
    expect(1000 / at(60)).toBeCloseTo(5.8, 1);
    expect(new Set(Array.from({ length: 100 }, (_, n) => at(n))).size).toBe(7);
    expect(stepMsFor(ENDLESS_GARDEN, 0, true)).toBe(Math.round(238 * 1.25));
  });

  it("each square takes exactly the step time on the clock", () => {
    const e = checked(garden());
    let s = e.reduce(standing(e, line(sq(4, 12), "right")), turn("right"));
    const arrivals: number[] = [];
    for (let i = 0; i < 5; i++) {
      s = arrive(e, s);
      arrivals.push(s.time);
    }
    expect(arrivals).toEqual([200, 400, 600, 800, 1000]);
  });
});

describe("steering", () => {
  it("queues two swipes for the next two squares: a tight U-turn", () => {
    const e = checked(garden());
    let s = e.reduce(standing(e, line(sq(4, 8), "right")), turn("right"));
    s = wait(e, s, 50);
    s = e.reduce(s, turn("up"));
    s = e.reduce(s, turn("left"));
    expect(s.queue).toEqual(["up", "left"]);
    // A third swipe, a repeat of the last queued turn, and a reversal of it are all ignored.
    expect(e.reduce(s, turn("down")).queue).toEqual(["up", "left"]);
    s = arrive(e, s);
    expect(s.body[0]).toEqual(sq(5, 8));
    expect(s.move!.next).toEqual(sq(5, 7));
    s = arrive(e, s);
    expect(s.move!.next).toEqual(sq(4, 7));
    expect(s.body.slice(0, 3)).toEqual([sq(5, 7), sq(5, 8), sq(4, 8)]);
  });

  it("takes one turn a square, ignores a repeat of the heading, and ignores a swipe straight back into Rilla", () => {
    const e = checked(garden());
    let s = e.reduce(standing(e, line(sq(4, 8), "right")), turn("right"));
    expect(e.reduce(s, turn("right")).queue).toEqual([]);
    expect(e.reduce(s, turn("left")).queue).toEqual([]);
    s = e.reduce(s, turn("up"));
    expect(e.reduce(s, turn("up")).queue).toEqual(["up"]);
    s = arrive(e, s);
    expect(s.direction).toBe("up");
    expect(s.queue).toEqual([]);
  });
});

describe("the grace pause", () => {
  it("opens at the fence for 0.08 s, freezing the parade and the snake, then bumps", () => {
    const g = garden({ snake: { row: 1, span: 3 } }),
      e = checked(g);
    let s = toGrace(e, standing(e));
    expect(s.grace).toMatchObject({ left: GRACE_MS, kind: "fence", dir: "right" });
    expect(paradeView(s)).toMatchObject({ next: null, progress: 0 });
    expect(paradeView(s).snake!.next).toBeNull();
    const frozen = s;
    s = wait(e, s, GRACE_MS - 1);
    expect(s.phase).toBe("grace");
    expect(s.body).toEqual(frozen.body);
    expect(s.snake).toEqual(frozen.snake);
    s = wait(e, s, 1);
    expect(s.phase).toBe("bonk");
    expect(s.lives.hit).toBe(1);
    expect(s.impact).toEqual({ kind: "fence", col: 12, row: 5, soft: false });
  });

  it("lasts 0.12 s with Helper", () => {
    const e = checked(garden());
    let s = toGrace(e, standing(e, undefined, "right", { helper: true, helped: true, lives: { hearts: 5, maxHearts: 5, invulnerable: 0, hit: 0 } }));
    expect(s.grace!.left).toBe(HELPER_GRACE_MS);
    s = wait(e, s, HELPER_GRACE_MS - 1);
    expect(s.phase).toBe("grace");
    expect(wait(e, s, 1).phase).toBe("bonk");
  });

  it("a saving swipe in the last millisecond steps straight into the safe square", () => {
    const e = checked(garden());
    let s = wait(e, toGrace(e, standing(e)), GRACE_MS - 1);
    s = e.reduce(s, turn("down"));
    expect(s.phase).toBe("step");
    expect(s.cue).toBe("save");
    expect(s.direction).toBe("down");
    expect(s.move).toMatchObject({ next: sq(11, 6), elapsed: 0 });
    s = arrive(e, s);
    expect(s.lives.hit).toBe(0);
    expect(s.body[0]).toEqual(sq(11, 6));
  });

  it("ignores swipes into a blocked square or back into Rilla, with no second grace: the corner bumps on time", () => {
    const e = checked(garden());
    let s = toGrace(e, standing(e, line(sq(9, 0), "right")));
    s = wait(e, s, 30);
    for (const d of ["up", "right", "left"] as const) expect(e.reduce(s, turn(d))).toBe(s);
    s = wait(e, s, GRACE_MS - 30);
    expect(s.phase).toBe("bonk");
    expect(s.time).toBe(400 + GRACE_MS);
  });

  it("a queued turn into a hedge gives way to a saving second turn without any grace", () => {
    const e = checked(garden({ hedges: [sq(7, 4)] }));
    let s = e.reduce(standing(e, line(sq(6, 5), "right")), turn("right"));
    s = e.reduce(e.reduce(s, turn("up")), turn("right"));
    expect(s.queue).toEqual(["up", "right"]);
    s = arrive(e, s);
    expect(s.phase).toBe("step");
    expect(s.cue).toBe("save");
    expect(s.move!.next).toEqual(sq(8, 5));
    expect(s.queue).toEqual([]);
  });

  it("a second turn straight back into Rilla cannot save: grace opens and the queue clears", () => {
    const e = checked(garden({ hedges: [sq(7, 4)] }));
    let s = e.reduce(standing(e, line(sq(6, 5), "right")), turn("right"));
    s = e.reduce(e.reduce(s, turn("up")), turn("left"));
    s = arrive(e, s);
    expect(s.phase).toBe("grace");
    expect(s.grace).toMatchObject({ kind: "hedge", dir: "up" });
    expect(s.queue).toEqual([]);
  });

  it("judges a saving swipe against the heading before the blocked turn: down and straight on save, left does not", () => {
    const e = checked(garden({ hedges: [sq(7, 4)] }));
    let s = e.reduce(standing(e, line(sq(6, 5), "right")), turn("right"));
    s = arrive(e, e.reduce(s, turn("up")));
    expect(s.grace).toMatchObject({ kind: "hedge", dir: "up" });
    expect(e.reduce(s, turn("left"))).toBe(s);
    expect(e.reduce(s, turn("up"))).toBe(s);
    expect(e.reduce(s, turn("down")).move!.next).toEqual(sq(7, 6));
    expect(e.reduce(s, turn("right")).move!.next).toEqual(sq(8, 5));
  });

  it("opens at the parade's own body, but never at a tail that is moving away", () => {
    const e = checked(garden());
    const curl = { body: [sq(6, 4), sq(5, 4), sq(4, 4), sq(4, 5), sq(4, 6), sq(4, 7), sq(4, 8)], collected: 4, score: 160, streak: 4, bestStreak: 4 };
    // Heading down from (6,4) then left along row 5, the line's own (4,5) blocks.
    let s: ParadeState = { ...standing(e), ...curl, phase: "step", cue: "go", event: 1, direction: "down", move: { next: sq(6, 5), elapsed: 0, ms: 200, snake: null }, queue: ["left"] };
    expect(e.validate(s)).toBe(true);
    s = arrive(e, s);
    expect(s.move!.next).toEqual(sq(5, 5));
    s = arrive(e, s);
    expect(s.phase).toBe("grace");
    expect(s.grace!.kind).toBe("parade");
    // The tail's square is open: it moves on as the Islander arrives.
    const tail = { ...standing(e), body: [sq(5, 4), sq(4, 4), sq(4, 5), sq(4, 6)], collected: 1, score: 40, streak: 1, bestStreak: 1 };
    let t: ParadeState = { ...tail, phase: "step", cue: "go", event: 1, direction: "down", move: { next: sq(5, 5), elapsed: 0, ms: 200, snake: null }, queue: ["left"] };
    t = arrive(e, t);
    expect(t.phase).toBe("step");
    expect(t.move!.next).toEqual(sq(4, 5));
    // Unless a chick just joined there and the tail holds for the next step.
    const joining: ParadeState = { ...tail, phase: "step", cue: "go", event: 1, direction: "down", move: { next: sq(5, 5), elapsed: 0, ms: 200, snake: null }, queue: ["left"], pickup: { col: 5, row: 5, kind: "mango" } };
    expect(e.validate(joining)).toBe(true);
    const held = arrive(e, joining);
    expect(held.collected).toBe(2);
    expect(held.body[held.body.length - 1]).toEqual(sq(4, 5));
    expect(held.phase).toBe("grace");
    expect(held.grace!.kind).toBe("parade");
  });
});


describe("the brown tree snake", () => {
  const g = garden({ snake: { row: 5, span: 3 } });

  it("turns back at Rilla instead of stepping into her square", () => {
    const e = checked(g);
    let s = standing(e, line(sq(5, 4), "up"), "up", { snake: { cells: [sq(4, 5), sq(3, 5), sq(2, 5)], heading: "right" } });
    s = e.reduce(s, turn("up"));
    expect(s.snake).toEqual({ cells: [sq(2, 5), sq(3, 5), sq(4, 5)], heading: "left" });
    expect(s.move!.snake).toEqual(sq(1, 5));
    s = arrive(e, s);
    expect(s.snake!.cells).toEqual([sq(1, 5), sq(2, 5), sq(3, 5)]);
    apart(s);
  });

  it("waits when the parade blocks both ends of it, and moves on when one clears", () => {
    const e = checked(g);
    const u = [sq(5, 5), sq(5, 6), sq(4, 6), sq(3, 6), sq(2, 6), sq(1, 6), sq(1, 5), sq(1, 4)];
    let s: ParadeState = {
      ...standing(e),
      body: u,
      direction: "up",
      phase: "step",
      cue: "go",
      event: 1,
      move: { next: sq(5, 4), elapsed: 0, ms: 200, snake: null },
      snake: { cells: [sq(4, 5), sq(3, 5), sq(2, 5)], heading: "right" },
      collected: 5,
      score: 200,
      streak: 5,
      bestStreak: 5,
    };
    expect(e.validate(s)).toBe(true);
    s = arrive(e, s);
    // (5,5) and (1,5) both hold the line: the snake waits.
    expect(s.move!.snake).toBeNull();
    expect(paradeView(s).snake!.next).toBeNull();
    expect(s.snake!.cells).toEqual([sq(4, 5), sq(3, 5), sq(2, 5)]);
    s = arrive(e, s);
    // The tail has left (1,5): the snake turns back that way, its other end now its head.
    expect(s.snake).toEqual({ cells: [sq(2, 5), sq(3, 5), sq(4, 5)], heading: "left" });
    expect(s.move!.snake).toEqual(sq(1, 5));
    apart(s);
  });

  it("turning back onto the Islander's next square is a snake bump, with no grace", () => {
    const e = checked(g);
    let s: ParadeState = {
      ...standing(e),
      body: [sq(2, 4), sq(3, 4), sq(4, 4), sq(5, 4), sq(5, 5), sq(5, 6), sq(5, 7)],
      direction: "left",
      phase: "step",
      cue: "go",
      event: 1,
      move: { next: sq(1, 4), elapsed: 0, ms: 200, snake: sq(4, 5) },
      queue: ["down"],
      snake: { cells: [sq(3, 5), sq(2, 5), sq(1, 5)], heading: "right" },
      collected: 4,
      score: 160,
      streak: 4,
      bestStreak: 4,
    };
    expect(e.validate(s)).toBe(true);
    s = arrive(e, s);
    expect(s.phase).toBe("bonk");
    expect(s.impact).toEqual({ kind: "snake", col: 1, row: 5, soft: false });
    expect(s.grace).toBeNull();
    apart(s);
  });

  it("stepping into the snake, or onto the square it steps into, is a bump with no grace", () => {
    const e = checked(g);
    // Into its body.
    let s = standing(e, line(sq(3, 7), "up"), "up", { snake: { cells: [sq(4, 5), sq(3, 5), sq(2, 5)], heading: "right" } });
    s = arrive(e, e.reduce(s, turn("up")));
    expect(s.phase).toBe("bonk");
    expect(s.impact!.kind).toBe("snake");
    // Onto its next square: both arriving together.
    let t = standing(e, line(sq(5, 7), "up"), "up", { snake: { cells: [sq(3, 5), sq(2, 5), sq(1, 5)], heading: "right" } });
    t = e.reduce(t, turn("up"));
    expect(t.move!.snake).toEqual(sq(4, 5));
    t = arrive(e, t);
    expect(t.phase).toBe("bonk");
    expect(t.impact).toEqual({ kind: "snake", col: 5, row: 5, soft: false });
  });

  it("a saving swipe toward the square the snake steps into on that tick is ignored; the other side saves", () => {
    const e = checked(garden({ snake: { row: 4, span: 3 }, hedges: [sq(5, 3)] }));
    let s = standing(e, line(sq(5, 5), "up"), "up", { snake: { cells: [sq(2, 4), sq(1, 4), sq(0, 4)], heading: "right" } });
    s = toGrace(e, s);
    expect(s.body[0]).toEqual(sq(5, 4));
    expect(s.snake!.cells[0]).toEqual(sq(3, 4));
    // The snake would step to (4,4) on the saving tick.
    expect(e.reduce(s, turn("left"))).toBe(s);
    const saved = e.reduce(s, turn("right"));
    expect(saved.cue).toBe("save");
    expect(saved.move!.next).toEqual(sq(6, 4));
    expect(saved.move!.snake).toEqual(sq(4, 4));
    apart(arrive(e, saved));
  });
});

describe("bumps, hearts and the regroup", () => {
  const gathered = { collected: 3, score: 120, streak: 3, bestStreak: 3 };

  it("costs one heart, keeps every chick counted, shrinks to three on a clear runway and waits", () => {
    const e = checked(garden({ firstPickup: sq(4, 15) }));
    const long = [sq(9, 5), sq(8, 5), sq(7, 5), sq(6, 5), sq(5, 5), sq(4, 5)];
    let s = toGrace(e, moving(e, long, "right", gathered));
    s = wait(e, s, GRACE_MS);
    expect(s).toMatchObject({ phase: "bonk", collected: 3, score: 120, streak: 0, bestStreak: 3, cue: "bump" });
    expect(s.lives).toMatchObject({ hearts: 2, hit: 1 });
    // The bonk plays, then the line of three waits on the bottom row, clear of the mango.
    s = wait(e, s, 499);
    expect(s.phase).toBe("bonk");
    s = wait(e, s, 1);
    expect(s.phase).toBe("wait");
    expect(s.body).toHaveLength(3);
    const ahead = [1, 2, 3, 4].map((i) => sq(s.body[0].col + i * (s.direction === "right" ? 1 : -1), s.body[0].row));
    for (const p of [...s.body, ...ahead]) {
      expect(p.row).toBe(15);
      expect(p.col >= 0 && p.col < 12).toBe(true);
      expect(p).not.toEqual(sq(4, 15));
    }
    const still = wait(e, s, 20000);
    expect({ ...still, time: 0 }).toEqual({ ...s, time: 0 });
  });

  it("out of hearts: the last bonk plays 1.2 s, then the round is over", () => {
    const e = checked(garden());
    let s = toGrace(e, standing(e, undefined, "right", { lives: { hearts: 1, maxHearts: 3, invulnerable: 0, hit: 2 }, impact: { kind: "fence", col: 12, row: 9, soft: false } }));
    s = wait(e, s, GRACE_MS);
    expect(s).toMatchObject({ phase: "ending", timer: 1200 });
    s = wait(e, s, 1199);
    expect(s.phase).toBe("ending");
    s = wait(e, s, 1);
    expect(s).toMatchObject({ phase: "over", end: "hearts" });
    expect(e.reduce(s, turn("up"))).toBe(s);
  });

  it("a mango collected on the step before a bump stays counted, and the regroup avoids the new mango", () => {
    const e = checked(garden());
    let s = standing(e, line(sq(9, 5), "right"), "right", { pickup: { col: 11, row: 5, kind: "mango" } });
    s = toGrace(e, s);
    expect(s).toMatchObject({ collected: 1, score: 40, streak: 1, grow: true });
    const mango = s.pickup!;
    s = wait(e, s, GRACE_MS + 500);
    expect(s).toMatchObject({ phase: "wait", collected: 1, score: 40, streak: 0, bestStreak: 1, grow: false });
    expect(s.pickup).toEqual(mango);
    expect(s.body.some((p) => p.col === mango.col && p.row === mango.row)).toBe(false);
  });

  it("a mango gathered on the very square where the next step meets the snake stays counted", () => {
    const e = checked(garden({ snake: { row: 5, span: 3 } }));
    let s = standing(e, line(sq(5, 7), "up"), "up", { snake: { cells: [sq(3, 5), sq(2, 5), sq(1, 5)], heading: "right" }, pickup: { col: 5, row: 6, kind: "mango" } });
    s = arrive(e, e.reduce(s, turn("up")));
    // Arriving on the mango gathers it; the next square is where the snake steps: a bump at once.
    expect(s).toMatchObject({ phase: "bonk", collected: 1, score: 40, streak: 0, bestStreak: 1, grow: false });
    expect(s.impact).toMatchObject({ kind: "snake", col: 5, row: 5 });
    const mango = s.pickup!;
    s = wait(e, s, 500);
    expect(s.phase).toBe("wait");
    expect(s.pickup).toEqual(mango);
    expect(s.body.some((p) => p.col === mango.col && p.row === mango.row)).toBe(false);
    apart(s);
  });
});

describe("protection", () => {
  /** A parade just regrouped after a real bump, waiting with 1.2 s of protection. */
  function protectedWait(e: Checked, over: Partial<ParadeState> = {}) {
    return standing(e, line(sq(4, 15), "right"), "right", {
      lives: { hearts: 2, maxHearts: 3, invulnerable: 1.2, hit: 1 },
      impact: { kind: "fence", col: 12, row: 5, soft: false },
      cue: "regroup",
      event: 3,
      ...over,
    });
  }

  it("lasts 1.2 s of moving: frozen in the bonk and the wait, counting only while the parade moves", () => {
    const e = checked(garden());
    let s = toGrace(e, standing(e));
    s = wait(e, s, GRACE_MS);
    expect(s.lives.invulnerable).toBe(1.2);
    s = wait(e, s, 500 + 20000);
    expect(s.phase).toBe("wait");
    expect(s.lives.invulnerable).toBe(1.2);
    s = wait(e, e.reduce(s, turn(s.direction)), 600);
    expect(s.lives.invulnerable).toBeCloseTo(0.6, 9);
    s = wait(e, s, 600);
    expect(s.lives.invulnerable).toBe(0);
  });

  it("is frozen in a grace pause and judged when it opens: a protected grace ends in a soft regroup that costs nothing", () => {
    const e = checked(garden());
    let s = protectedWait(e, { body: line(sq(9, 5), "right"), streak: 2, bestStreak: 2, collected: 2, score: 80 });
    s = toGrace(e, s);
    const left = s.lives.invulnerable;
    expect(left).toBeCloseTo(0.8, 9);
    expect(s.grace!.guarded).toBe(true);
    s = wait(e, s, GRACE_MS - 1);
    expect(s.lives.invulnerable).toBe(left);
    s = wait(e, s, 1);
    expect(s).toMatchObject({ phase: "wait", cue: "soft", streak: 2, collected: 2 });
    expect(s.lives).toMatchObject({ hearts: 2, hit: 1, invulnerable: left });
    expect(s.impact!.soft).toBe(true);
    expect(s.body).toHaveLength(3);
  });

  it("protection that ran out before the grace opened does not cover it", () => {
    const e = checked(garden());
    // 0.4 s of protection: two steps from the start square to the fence use it up exactly.
    let s = protectedWait(e, { body: line(sq(9, 5), "right"), lives: { hearts: 2, maxHearts: 3, invulnerable: 0.4, hit: 1 } });
    s = toGrace(e, s);
    expect(s.lives.invulnerable).toBe(0);
    expect(s.grace!.guarded).toBe(false);
    s = wait(e, s, GRACE_MS);
    expect(s.phase).toBe("bonk");
    expect(s.lives.hit).toBe(2);
  });

  it("a protected snake touch stops softly at once and regroups; the soft regroup does not renew protection", () => {
    const e = checked(garden({ snake: { row: 11, span: 3 } }));
    let s = protectedWait(e, { body: line(sq(5, 13), "up"), direction: "up", snake: { cells: [sq(4, 11), sq(3, 11), sq(2, 11)], heading: "right" }, streak: 1, bestStreak: 1, collected: 1, score: 40 });
    s = e.reduce(s, turn("up"));
    expect(s.move!.snake).toEqual(sq(5, 11));
    s = arrive(e, s);
    expect(s).toMatchObject({ phase: "wait", cue: "soft", streak: 1 });
    expect(s.lives).toMatchObject({ hearts: 2, hit: 1 });
    expect(s.lives.invulnerable).toBeCloseTo(1.0, 9);
    apart(s);
  });
});

describe("hearts and Helper", () => {
  it("three hearts, five with Helper, in every level and in Endless", () => {
    for (const g of [...paradeLevels, ENDLESS_GARDEN]) {
      expect(createParadeIn(g, "endless", 3).lives.maxHearts).toBe(3);
      expect(createParadeIn(g, "endless", 3, true).lives.maxHearts).toBe(5);
    }
  });

  it("switching Helper mid-step changes the pace from the next step and the grace from the next grace", () => {
    const e = checked(garden());
    let s = e.reduce(standing(e, line(sq(6, 5), "right")), turn("right"));
    s = wait(e, s, 100);
    s = e.reduce(s, { type: "helper", value: true });
    expect(s.move!.ms).toBe(200);
    expect(s.lives).toMatchObject({ maxHearts: 5, hearts: 5 });
    s = arrive(e, s);
    expect(s.move!.ms).toBe(250);
    // A grace already open keeps its time; the next one is Helper's.
    let g = toGrace(e, standing(e));
    g = e.reduce(wait(e, g, 30), { type: "helper", value: true });
    expect(g.grace!.left).toBe(GRACE_MS - 30);
    g = e.reduce(g, turn("down"));
    g = arrive(e, e.reduce(g, turn("right")));
    expect(g.phase).toBe("grace");
    expect(g.grace!.left).toBe(HELPER_GRACE_MS);
    expect(g.helped).toBe(true);
    expect(e.reduce(g, { type: "helper", value: false }).helped).toBe(true);
  });

  it("switching Helper off after three hits ends the round, in levels and in Endless", () => {
    for (const g of [garden(), garden({ target: null, stepMs: null })]) {
      const e = checked(g);
      const s = standing(e, undefined, "right", { helper: true, helped: true, lives: { hearts: 2, maxHearts: 5, invulnerable: 0, hit: 3 }, impact: { kind: "hedge", col: 1, row: 1, soft: false } });
      const off = e.reduce(s, { type: "helper", value: false });
      expect(off).toMatchObject({ phase: "over", end: "helper", helped: true });
      expect(off.lives.hearts).toBe(0);
    }
  });
});

describe("growing and the 40-slot line", () => {
  it("a mango holds the tail for one step so the new chick joins at the back", () => {
    const e = checked(garden());
    let s = standing(e, line(sq(4, 8), "right"), "right", { pickup: { col: 6, row: 8, kind: "mango" } });
    s = arrive(e, e.reduce(s, turn("right")));
    s = arrive(e, s);
    expect(s.collected).toBe(1);
    expect(s.cue).toBe("mango");
    const tail = s.body[2];
    expect(paradeView(s).tailHold).toBe(true);
    s = arrive(e, s);
    expect(s.body).toHaveLength(4);
    expect(s.body[3]).toEqual(tail);
    expect(paradeView(s).tailHold).toBe(false);
    s = arrive(e, s);
    expect(s.body).toHaveLength(4);
  });

  it("Endless draws at most 40 in the line while the count and score keep going", () => {
    const g = { ...ENDLESS_GARDEN, hedges: [], snake: null },
      e = checked(g);
    const snakeLine: ParadeState["body"] = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) snakeLine.push(sq(r % 2 ? c : 9 - c, 15 - r));
    // A 40-long line winding up from row 15, head at (9,12) heading right.
    const body = snakeLine.reverse();
    let s = moving(e, body, heading(body), { collected: 70, score: 2800, streak: 70, bestStreak: 70, pickup: { col: 10, row: 12, kind: "mango" } });
    s = arrive(e, s);
    expect(s).toMatchObject({ collected: 71, score: 2840, grow: false });
    expect(s.body).toHaveLength(40);
    s = arrive(e, s);
    expect(s.body).toHaveLength(40);
  });
});

function heading(body: ParadeState["body"]): ParadeState["direction"] {
  const dc = body[0].col - body[1].col,
    dr = body[0].row - body[1].row;
  return dc === 1 ? "right" : dc === -1 ? "left" : dr === 1 ? "down" : "up";
}

describe("goals, score and the streak", () => {
  const g = garden({ target: 2, firstPickup: sq(6, 8) });
  /** Glide right along row 8 over the mango at (6,8) and a nest placed at (8,8). */
  function finish(over: Partial<ParadeState>) {
    const e = checked(g);
    let s = standing(e, line(sq(4, 8), "right"), "right", over);
    s = arrive(e, arrive(e, e.reduce(s, turn("right"))));
    expect(s.pickup!.kind).toBe("nest");
    s = { ...s, pickup: { col: 8, row: 8, kind: "nest" } };
    expect(e.validate(s)).toBe(true);
    return arrive(e, arrive(e, s));
  }
  const hits = (hit: number, helper = false): Partial<ParadeState> => ({
    helper,
    helped: helper,
    lives: { hearts: (helper ? 5 : 3) - hit, maxHearts: helper ? 5 : 3, invulnerable: 0, hit },
    impact: hit ? { kind: "fence", col: -1, row: 0, soft: false } : null,
    event: hit,
    cue: hit ? "regroup" : "ready",
  });

  it("stars are finish, at most one bump, no bumps; 40 points a chick", () => {
    expect([0, 1, 2].map((n) => paradeStars(finish(hits(n))))).toEqual([3, 2, 1]);
    const s = finish(hits(0));
    expect(s).toMatchObject({ phase: "cleared", end: "nest", collected: 2, score: 80, pickup: null });
    expect(paradeResult(s)).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, score: 80, helped: false, end: "nest", facts: { streak: 2 } });
  });

  it("a round is helped only when Helper was used, never because of bumps or stars", () => {
    expect(paradeResult(finish(hits(2)))!.helped).toBe(false);
    expect(paradeResult(finish(hits(0, true)))).toMatchObject({ helped: true, stars: 3 });
  });

  it("the streak counts chicks since the last bump; the dare reads the longest", () => {
    const e = checked(garden({ firstPickup: sq(6, 8) }));
    let s = standing(e, line(sq(4, 8), "right"), "right");
    s = arrive(e, arrive(e, e.reduce(s, turn("right"))));
    expect(s.streak).toBe(1);
    s = { ...s, pickup: { col: 8, row: 8, kind: "mango" } };
    s = arrive(e, arrive(e, s));
    expect(s).toMatchObject({ streak: 2, bestStreak: 2 });
    s = wait(e, toGrace(e, s), GRACE_MS);
    expect(s).toMatchObject({ streak: 0, bestStreak: 2, collected: 2 });
  });

  it("Endless keeps its score at Finish and never awards stars", () => {
    const e = checked({ ...ENDLESS_GARDEN });
    const s = e.reduce({ ...e.create(9), collected: 12, score: 480, bestStreak: 12, streak: 12 }, { type: "finish" });
    expect(s).toMatchObject({ phase: "stopped", end: "finish" });
    expect(paradeResult(s)).toMatchObject({ outcome: "stopped", stars: 0, score: 480, cleared: false });
  });
});

describe("what the view is given (shared contract)", () => {
  it("is exactly the contract's fields, in squares, with no progress or next square while not moving", () => {
    const e = checked(garden({ snake: { row: 1, span: 3 }, hedges: [sq(6, 6)] }));
    const s = standing(e);
    const still = e.view(s);
    expect(Object.keys(still).sort()).toEqual(["body", "cols", "hedges", "helper", "learning", "next", "pickup", "progress", "rows", "snake", "tailHold", "tiles"]);
    expect(still).toMatchObject({ cols: 12, rows: 16, next: null, progress: 0, tailHold: false, tiles: [], learning: false, helper: false, hedges: [sq(6, 6)] });
    expect(still.snake).toEqual({ cells: [sq(2, 1), sq(1, 1), sq(0, 1)], next: null });
    const going = e.view(wait(e, e.reduce(s, turn("up")), 50));
    // "up" is one row toward the far (top) row; the line follows squares the Islander left.
    expect(going.next).toEqual(sq(9, 4));
    expect(going.progress).toBeCloseTo(0.25, 9);
    expect(going.snake!.next).toEqual(sq(3, 1));
    expect(going.body).toEqual(line(sq(9, 5), "right"));
  });
});
