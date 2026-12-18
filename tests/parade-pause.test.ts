import { describe, expect, it } from "vitest";
import { advance, botPlay } from "../src/arcade/games/rail-parade/parade/bot";
import { createParade, live, paradeIn, paradeResult, paradeView, type ParadeInput, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { paradeLevel } from "../src/arcade/games/rail-parade/parade/levels";
import { COUNT_MS, GRACE_MS, HELPER_GRACE_MS } from "../src/arcade/games/rail-parade/parade/tuning";
import { arrive, checked, garden, line, sq, turn, wait, type Checked } from "./helpers/parade";

const pause: ParadeInput = { type: "pause" },
  resume: ParadeInput = { type: "resume" };
/** Press Pause, wait a while on the sheet, tap to go; the count is still to run. */
const hold = (e: Checked, s: ParadeState, sheetMs = 5000) => e.reduce(wait(e, e.reduce(s, pause), sheetMs), resume);
/** Everything about the round except the clock and the sound cues. */
const play = (s: ParadeState) => ({ ...s, time: 0, cue: "-", event: 0, carry: 0 });

function startRight(e: Checked, head = sq(4, 5)) {
  const s = { ...e.create(1), body: line(head, "right"), direction: "right" as const };
  expect(e.validate(s)).toBe(true);
  return e.reduce(s, turn("right"));
}
/** Glide to the grace pause at the right-hand fence on row 5. */
function toFence(e: Checked, over: Partial<ParadeState> = {}) {
  let s = startRight(e, sq(9, 5));
  s = { ...s, ...over };
  while (s.phase === "step") s = arrive(e, s);
  expect(s.phase).toBe("grace");
  return s;
}

describe("Pause freezes the garden exactly where it is", () => {
  it("mid-step: nothing moves while held, the count runs 1.5 s, then the step goes on from the same place", () => {
    const e = checked(garden({ snake: { row: 1, span: 3 } }));
    const s = wait(e, startRight(e), 130),
      pose = paradeView(s);
    expect(pose).toMatchObject({ next: sq(5, 5), progress: 130 / 200 });
    expect(pose.snake!.next).toEqual(sq(3, 1));
    let p = e.reduce(s, pause);
    expect(p.hold).toEqual({ stage: "held", left: 0, pending: null });
    // The garden freezes exactly where it is: the view keeps the step's pose, it does not snap back.
    expect(paradeView(p)).toEqual(pose);
    p = wait(e, p, 60000);
    expect(play(p)).toEqual(play(e.reduce(s, pause)));
    expect(paradeView(p)).toEqual(pose);
    p = e.reduce(p, resume);
    expect(p.hold!.stage).toBe("count");
    p = wait(e, p, COUNT_MS - 1);
    expect(p.move!.elapsed).toBe(130);
    expect(paradeView(p)).toEqual(pose);
    p = wait(e, p, 1);
    expect(p.hold).toBeNull();
    expect(paradeView(p)).toEqual(pose);
    // The first frame after the count carries on from that pose.
    const first = paradeView(wait(e, p, 1));
    expect(first).toEqual({ ...pose, progress: 131 / 200 });
    // From here it is the same round as if it never paused.
    expect(play(wait(e, p, 777))).toEqual(play(wait(e, s, 777)));
  });

  it("a step that grows the line keeps its held tail while paused", () => {
    const e = checked(garden());
    let s = e.reduce({ ...e.create(1), body: line(sq(4, 5), "right"), direction: "right", pickup: { col: 5, row: 5, kind: "mango" } }, turn("right"));
    s = wait(e, arrive(e, s), 60);
    expect(s.grow).toBe(true);
    const pose = paradeView(s);
    expect(pose).toMatchObject({ next: sq(6, 5), progress: 60 / 200, tailHold: true });
    const p = wait(e, e.reduce(s, pause), 4000);
    expect(paradeView(p)).toEqual(pose);
    expect(paradeView(wait(e, e.reduce(p, resume), COUNT_MS - 1))).toEqual(pose);
  });

  it("not moving still shows no step: before the first swipe, in a grace pause held or not, and waiting after a bump", () => {
    const e = checked(garden());
    const still = { next: null, progress: 0, tailHold: false };
    expect(paradeView(e.create(1))).toMatchObject(still);
    const g = wait(e, toFence(e), 30);
    expect(paradeView(g)).toMatchObject(still);
    expect(paradeView(e.reduce(g, pause))).toMatchObject(still);
    expect(paradeView(wait(e, hold(e, g), COUNT_MS - 1))).toMatchObject(still);
    const regrouped = wait(e, g, GRACE_MS + 1000);
    expect(regrouped).toMatchObject({ phase: "wait", cue: "regroup" });
    expect(paradeView(regrouped)).toMatchObject(still);
  });

  it("a waiting parade stays waiting: no count, and resume does nothing", () => {
    const e = checked(garden());
    const s = e.create(1);
    expect(e.reduce(s, pause)).toBe(s);
    expect(e.reduce(s, resume)).toBe(s);
    expect(e.reduce(s, turn("up")).phase).toBe("step");
  });

  it("protection is frozen while held", () => {
    const e = checked(garden());
    let s = startRight(e);
    s = { ...s, lives: { hearts: 2, maxHearts: 3, invulnerable: 1, hit: 1 }, impact: { kind: "fence", col: 12, row: 0, soft: false } };
    s = wait(e, hold(e, s, 9000), COUNT_MS);
    expect(s.lives.invulnerable).toBe(1);
  });
});

describe("the resume count", () => {
  it("keeps only the last swipe; a reversal is ignored at once and keeps the earlier choice", () => {
    const e = checked(garden());
    let s = e.reduce(wait(e, startRight(e), 50), pause);
    s = e.reduce(s, resume);
    s = e.reduce(s, turn("up"));
    s = e.reduce(s, turn("down"));
    expect(s.hold!.pending).toBe("down");
    s = e.reduce(s, turn("left"));
    expect(s.hold!.pending).toBe("down");
    s = e.reduce(s, turn("up"));
    expect(s.hold!.pending).toBe("up");
  });

  it("ignores swipes while the Pause sheet shows; only the count takes them", () => {
    const e = checked(garden());
    const held = e.reduce(wait(e, startRight(e), 50), pause);
    expect(e.reduce(held, turn("up"))).toBe(held);
    const counted = wait(e, e.reduce(e.reduce(held, resume), turn("up")), COUNT_MS);
    expect(counted.queue).toEqual(["up"]);
    // A choice made in the count survives pausing again, but the sheet still takes no new one.
    const again = e.reduce(e.reduce(e.reduce(held, resume), turn("up")), pause);
    expect(again.hold).toEqual({ stage: "held", left: 0, pending: "up" });
    expect(e.reduce(again, turn("down"))).toBe(again);
  });

  it("pausing during the count starts it over and keeps the choice; a new swipe replaces it", () => {
    const e = checked(garden());
    let s = hold(e, wait(e, startRight(e), 50));
    s = e.reduce(s, turn("up"));
    s = wait(e, s, 1000);
    s = e.reduce(s, pause);
    expect(s.hold).toEqual({ stage: "held", left: 0, pending: "up" });
    s = e.reduce(s, resume);
    expect(s.hold!.left).toBe(COUNT_MS);
    s = e.reduce(s, turn("down"));
    s = wait(e, s, COUNT_MS);
    expect(s.queue).toEqual(["down"]);
  });

  it("resuming a fraction of a step before the fence with a turn swiped during the count never bumps", () => {
    const e = checked(garden());
    let s = startRight(e, sq(9, 5));
    s = arrive(e, s);
    s = wait(e, s, 199);
    // One millisecond from the square where straight on is the fence.
    let r = hold(e, s);
    r = e.reduce(r, turn("down"));
    r = wait(e, r, COUNT_MS);
    r = arrive(e, r);
    expect(r.phase).toBe("step");
    expect(r.direction).toBe("down");
    expect(r.lives.hit).toBe(0);
    // Without a swipe the grace still opens, and still waits its full time for a save.
    let n = wait(e, hold(e, s), COUNT_MS + 1);
    expect(n.phase).toBe("grace");
    expect(n.grace!.left).toBe(GRACE_MS);
    n = e.reduce(wait(e, n, GRACE_MS - 1), turn("up"));
    expect(n.cue).toBe("save");
  });

  it("outside grace the choice replaces the queue: a turn becomes the only turn, the heading empties it, a reversal leaves it", () => {
    const e = checked(garden());
    const queued = e.reduce(e.reduce(wait(e, startRight(e), 20), turn("up")), turn("left"));
    expect(queued.queue).toEqual(["up", "left"]);
    const after = (d: ParadeState["direction"]) => wait(e, e.reduce(hold(e, queued), turn(d)), COUNT_MS).queue;
    expect(after("down")).toEqual(["down"]);
    expect(after("right")).toEqual([]);
    expect(after("left")).toEqual(["up", "left"]);
    // No swipe: the queue is kept as it was.
    expect(wait(e, hold(e, queued), COUNT_MS).queue).toEqual(["up", "left"]);
  });
});

describe("a grace pause held by Pause", () => {
  it("resumes with its time left", () => {
    const e = checked(garden());
    let s = wait(e, toFence(e), 50);
    s = wait(e, hold(e, s), COUNT_MS);
    expect(s.phase).toBe("grace");
    expect(s.grace!.left).toBe(GRACE_MS - 50);
    s = wait(e, s, GRACE_MS - 51);
    expect(s.phase).toBe("grace");
    expect(wait(e, s, 1).phase).toBe("bonk");
  });

  it("judges the count's choice as a fresh saving swipe: down saves, into the fence or back is ignored", () => {
    const e = checked(garden());
    const s = wait(e, toFence(e), 50),
      choose = (d: ParadeState["direction"]) => wait(e, e.reduce(hold(e, s), turn(d)), COUNT_MS);
    const saved = choose("down");
    expect(saved).toMatchObject({ phase: "step", direction: "down", cue: "save" });
    const ignored = choose("right");
    expect(ignored.phase).toBe("grace");
    expect(ignored.grace!.left).toBe(GRACE_MS - 50);
    expect(e.reduce(hold(e, s), turn("left")).hold!.pending).toBeNull();
  });

  it("straight on saves when only the queued turn was blocked", () => {
    const e = checked(garden({ hedges: [sq(7, 4)] }));
    let s = startRight(e, sq(6, 5));
    s = arrive(e, e.reduce(s, turn("up")));
    expect(s.grace!.kind).toBe("hedge");
    s = wait(e, e.reduce(hold(e, s), turn("right")), COUNT_MS);
    expect(s).toMatchObject({ phase: "step", direction: "right", cue: "save" });
  });

  it("a Helper change on that Pause applies from the next grace window", () => {
    const e = checked(garden());
    let s = wait(e, toFence(e), 20);
    s = e.reduce(e.reduce(s, pause), { type: "helper", value: true });
    s = wait(e, e.reduce(s, resume), COUNT_MS);
    expect(s.grace!.left).toBe(GRACE_MS - 20);
    s = e.reduce(s, turn("down"));
    s = e.reduce(s, turn("right"));
    s = arrive(e, s);
    expect(s.phase).toBe("grace");
    expect(s.grace!.left).toBe(HELPER_GRACE_MS);
  });

  it("protection held at Pause still covers the grace afterwards", () => {
    const e = checked(garden());
    let s = toFence(e, { lives: { hearts: 2, maxHearts: 3, invulnerable: 1.2, hit: 1 }, impact: { kind: "snake", col: 0, row: 1, soft: false } });
    expect(s.grace!.guarded).toBe(true);
    s = wait(e, hold(e, wait(e, s, 40)), COUNT_MS + 40);
    expect(s).toMatchObject({ phase: "wait", cue: "soft" });
    expect(s.lives.hit).toBe(1);
  });
});

describe("pausing other moments", () => {
  it("during a bonk that leaves hearts: it finishes into the waiting regroup, with no count", () => {
    const e = checked(garden());
    let s = wait(e, toFence(e), GRACE_MS + 100);
    expect(s.phase).toBe("bonk");
    s = e.reduce(s, pause);
    expect(s).toMatchObject({ phase: "wait", hold: null, cue: "regroup" });
    expect(s.body).toHaveLength(3);
    expect(s.lives.invulnerable).toBe(1.2);
  });

  it("during the last heart's bonk: the round ends and the result shows", () => {
    const e = checked(garden());
    let s = wait(e, toFence(e, { lives: { hearts: 1, maxHearts: 3, invulnerable: 0, hit: 2 }, impact: { kind: "hedge", col: 1, row: 1, soft: false } }), GRACE_MS + 100);
    expect(s.phase).toBe("ending");
    s = e.reduce(s, pause);
    expect(s).toMatchObject({ phase: "over", end: "hearts" });
    expect(paradeResult(s)).toMatchObject({ outcome: "game-over", stars: 0 });
  });

  it("Helper switched off on the Pause sheet after three hits ends the round there, held grace or not", () => {
    const e = checked(garden());
    const hits = { helper: true, helped: true, lives: { hearts: 2, maxHearts: 5, invulnerable: 0, hit: 3 }, impact: { kind: "fence" as const, col: 12, row: 9, soft: false } };
    for (const s of [e.reduce(wait(e, toFence(e, hits), 30), pause), e.reduce(wait(e, { ...startRight(e), ...hits }, 30), pause)]) {
      const off = e.reduce(s, { type: "helper", value: false });
      expect(off).toMatchObject({ phase: "over", end: "helper", hold: null, helped: true });
      expect(paradeResult(off)).toMatchObject({ outcome: "game-over", helped: true });
    }
    // Switching it back on while held keeps the grace and the hold.
    const on = e.reduce(e.reduce(wait(e, toFence(e), 30), pause), { type: "helper", value: true });
    expect(on).toMatchObject({ phase: "grace", helper: true, helped: true });
    expect(on.hold!.stage).toBe("held");
    expect(on.grace!.left).toBe(GRACE_MS - 30);
  });

  it("Finish in Endless ends the round even while held", () => {
    const e = checked(garden({ target: null, stepMs: null }));
    const s = e.reduce(e.reduce(wait(e, startRight(e), 40), pause), { type: "finish" });
    expect(s).toMatchObject({ phase: "stopped", end: "finish", hold: null });
  });
});

describe("Pause and Helper over whole rounds (spec: Pause & Helper proof)", () => {
  const level = paradeLevel("w1-6")!;

  it("pausing and resuming at any moment gives the same round as not pausing", () => {
    const e = paradeIn(level, level.id),
      start = createParade(level, level.seeds[3]),
      run = botPlay(e, level, start, { chicks: level.target });
    expect(run.ok).toBe(true);
    for (const at of [1, 351, 1000, 2345, 4006, Math.floor(run.state.time / 2), run.state.time - 3]) {
      // Play to `at`, pause for a while, tap to go, count, then the rest of the swipes shifted by the time held.
      let s = start,
        i = 0;
      const shift = 3000 + COUNT_MS;
      for (; i < run.inputs.length && run.inputs[i][0] <= at; i++) s = e.reduce(advance(e, s, run.inputs[i][0] - s.time), turn(run.inputs[i][1]));
      s = advance(e, s, at - s.time);
      s = e.reduce(s, pause);
      s = advance(e, s, 3000);
      s = advance(e, e.reduce(s, resume), COUNT_MS);
      for (; i < run.inputs.length; i++) {
        const t = run.inputs[i][0] + shift;
        while (s.time < t && live(s)) s = e.step(s, { type: "tick" }, Math.min(1, (t - s.time) / 1000));
        expect(s.time, `paused at ${at}: the round went another way`).toBe(t);
        s = e.reduce(s, turn(run.inputs[i][1]));
      }
      while (s.phase === "step") s = e.step(s, { type: "tick" }, 0.5);
      expect(e.validate(s)).toBe(true);
      expect(play(s), `paused at ${at}`).toEqual(play(run.state));
    }
  });

  it("Helper switched on or off mid-round leaves a valid round the bot still clears", () => {
    for (const helper of [false, true]) {
      const e = paradeIn(level, level.id),
        start = createParade(level, level.seeds[5], helper),
        first = botPlay(e, level, start, { chicks: 3 });
      expect(first.ok).toBe(true);
      const switched = e.reduce(first.state, { type: "helper", value: !helper });
      expect(e.validate(switched)).toBe(true);
      expect(switched.helped).toBe(true);
      const rest = botPlay(e, level, switched, { chicks: level.target });
      expect(rest.ok, rest.reason).toBe(true);
      expect(paradeResult(rest.state)).toMatchObject({ cleared: true, stars: 3, helped: true });
    }
  });
});

describe("pausing at the edge cases gives the same outcome as not pausing", () => {
  const snakeGarden = garden({ snake: { row: 5, span: 3 } });
  const cases: [string, ReturnType<typeof garden>, (e: Checked) => ParadeState][] = [
    [
      "the snake turning back onto the Islander",
      snakeGarden,
      (e) => ({
        ...e.create(1),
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
      }),
    ],
    [
      "both snake ends blocked by the parade",
      snakeGarden,
      (e) => ({
        ...e.create(1),
        body: [sq(5, 5), sq(5, 6), sq(4, 6), sq(3, 6), sq(2, 6), sq(1, 6), sq(1, 5), sq(1, 4)],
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
      }),
    ],
    [
      "a mango gathered just before a snake bump",
      snakeGarden,
      (e) => e.reduce({ ...e.create(1), body: line(sq(5, 7), "up"), direction: "up", snake: { cells: [sq(3, 5), sq(2, 5), sq(1, 5)], heading: "right" }, pickup: { col: 5, row: 6, kind: "mango" } }, turn("up")),
    ],
    [
      "a protected run into the fence",
      garden(),
      (e) => ({ ...startRight(e, sq(9, 5)), lives: { hearts: 2, maxHearts: 3, invulnerable: 0.5, hit: 1 }, impact: { kind: "fence", col: 12, row: 0, soft: false } }),
    ],
    [
      "a bump on the last heart",
      garden(),
      (e) => ({ ...startRight(e, sq(9, 5)), lives: { hearts: 1, maxHearts: 3, invulnerable: 0, hit: 2 }, impact: { kind: "fence", col: 12, row: 0, soft: false } }),
    ],
  ];
  it.each(cases)("%s", (_, g, build) => {
    const e = checked(g),
      s = build(e);
    expect(e.validate(s)).toBe(true);
    for (const at of [1, 120, 199, 399, 420]) {
      const plain = wait(e, s, 3000);
      // Pause `at` ms in, hold on the sheet, tap to go, count, then the same 3 s of play.
      let p = wait(e, s, at);
      p = wait(e, hold(e, p, 2000), COUNT_MS);
      p = wait(e, p, 3000 - at);
      expect(play(p), `paused at ${at}`).toEqual(play(plain));
    }
  });
});
