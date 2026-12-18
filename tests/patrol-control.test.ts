/**
 * The Islander on the beach rail, hold-to-toss with its 1-tap buffer, volley aim, and determinism
 * (PP1.02 / issue #225; spec-palm-patrol: "Movement, thumb clearance and touch rules", "Weapons").
 */
import { describe, expect, it } from "vitest";
import { type PatrolInput, type PatrolState } from "../src/arcade/games/palm-patrol/patrol/engine";
import { courseFor, fixedCourse, type Slot } from "../src/arcade/games/palm-patrol/patrol/levels";
import { FIRE_TICKS, HUSK_SPEED, HUSK_START_Y, LOCK, MAX_HUSKS, MAX_VOLLEYS, RAIL_MAX, RAIL_MIN, RAIL_Y, SPRINT_SPEED, TICKS_PER_SECOND } from "../src/arcade/games/palm-patrol/patrol/tuning";
import { clone, cuts, ended, FINGER, over, pilot, plainWave, real, replay, start, tick, ticks, TICK, view, W1 } from "./helpers/patrol";

/** A still beetle well left of the Islander, so husks fly the whole way up. */
const aside: Slot[] = [{ col: -2, row: 0, kind: "beetle" }];
const quiet = over(fixedCourse([plainWave([1], { slots: aside, sway: 0 })]));
/** Play once the swoop is over, with the Islander in the middle. */
const settled = () => ticks(quiet, quiet.create(1), 450);
const down = (x: number, id = FINGER): PatrolInput => ({ type: "down", id, x });
const move = (x: number, id = FINGER): PatrolInput => ({ type: "move", id, x });
const up = (id = FINGER): PatrolInput => ({ type: "up", id });

describe("determinism", () => {
  /** A pilot's round, with a pause, its count and a Helper switch added to the inputs. */
  function recorded(e: typeof real, s: PatrolState, seconds: number) {
    const record: { tick: number; input: PatrolInput }[] = [];
    pilot(e, s, { maxSeconds: seconds, record, pace: 0.5 });
    const at = record[Math.floor(record.length / 2)].tick;
    const extra: { tick: number; input: PatrolInput }[] = [
      { tick: at, input: { type: "pause" } },
      { tick: at, input: { type: "helper", value: true } },
      { tick: at, input: { type: "resume" } },
      { tick: at, input: down(200, 9) },
    ];
    const i = record.findIndex((r) => r.tick > at);
    return [...record.slice(0, i), ...extra, ...record.slice(i)];
  }
  const strip = ({ carry: _c, ...rest }: PatrolState) => rest;

  for (const [name, e, make, seconds] of [
    ["W1-8 with its Crown wave", real, () => start(W1(8), 11), 30],
    ["Endless from Wave 9, with aimed dives, armor and shields", over({ ...courseFor("endless", 4), wave: (w: number) => courseFor("endless", 4).wave(w + 8) }), () => over({ ...courseFor("endless", 4), wave: (w: number) => courseFor("endless", 4).wave(w + 8) }).create(4), 40],
  ] as const) {
    it(`gives the same round however time is cut: ${name}`, () => {
      const inputs = recorded(e, make(), seconds),
        until = inputs[inputs.length - 1].tick + 600;
      const runs = Object.entries(cuts).map(([cut, f]) => [cut, replay(e, make(), inputs, f, until)] as const);
      const [, first] = runs[0];
      expect(first.tick).toBeGreaterThan(1000);
      expect(first.event).toBeGreaterThan(30);
      for (const [cut, s] of runs) {
        expect(strip(s), cut).toEqual(strip(first));
        expect(e.validate(s), cut).toBe(true);
      }
    });
  }

  it("keeps time it hasn't simulated yet, and never throws any away", () => {
    let a = settled(),
      b = clone(a);
    for (let i = 0; i < 100; i++) a = quiet.step(a, tick, 0.001);
    b = quiet.step(b, tick, 0.1);
    expect(a.tick).toBe(b.tick);
    expect(a.tick - settled().tick).toBe(30);
  });
});

describe("the beach rail", () => {
  it("stands on y = 515 and stays in [28, 332]", () => {
    const s = pilot(real, start(W1(7), 2), {
      onState: (x) => {
        expect(view(x).islander.y).toBe(RAIL_Y);
        expect(x.launcher).toBeGreaterThanOrEqual(RAIL_MIN);
        expect(x.launcher).toBeLessThanOrEqual(RAIL_MAX);
      },
    });
    expect(s.phase).toBe("cleared");
  });

  it("tracks a near touch and a drag 1:1, with no lag and no spring", () => {
    let s = settled();
    expect(s.launcher).toBe(180);
    s = quiet.reduce(s, down(180 + 36));
    // Before any time passes.
    expect(s.launcher).toBe(216);
    expect(s.target).toBe(null);
    for (const x of [230, 120, 300, 181.5]) {
      s = quiet.reduce(s, move(x));
      expect(s.launcher).toBe(x);
    }
    s = quiet.step(s, tick, TICK);
    expect(s.launcher).toBe(181.5);
  });

  it("sprints to a touch more than 36 u away at 960 u/s, locks within 18 u, and only then tosses", () => {
    let s = quiet.reduce(settled(), down(180 + 120));
    expect(s.launcher).toBe(180);
    expect(s.target).toBe(300);
    const shots = s.shots,
      path: number[] = [];
    while (s.target !== null) {
      expect(s.shots).toBe(shots);
      s = quiet.step(s, tick, TICK);
      path.push(s.launcher);
    }
    // Every step but the lock moves exactly 960 u/s.
    for (let i = 1; i < path.length - 1; i++) expect(path[i] - path[i - 1]).toBeCloseTo(SPRINT_SPEED / TICKS_PER_SECOND, 9);
    expect(s.launcher).toBe(300);
    // Until the last sprint step it was more than 18 u away; that step brought it within 18 u and locked.
    expect(300 - path[path.length - 2]).toBeGreaterThan(LOCK);
    expect(300 - path[path.length - 2]).toBeLessThanOrEqual(LOCK + SPRINT_SPEED / TICKS_PER_SECOND);
    expect(path.length).toBe(Math.ceil((120 - LOCK) / (SPRINT_SPEED / TICKS_PER_SECOND)));
    // The toss waited for arrival, and goes on the tick it locks.
    expect(s.shots).toBe(shots + 1);
    expect(s.husks[s.husks.length - 1].x).toBe(300);
    // Locked: drags track 1:1 again.
    s = quiet.reduce(s, move(310));
    expect(s.launcher).toBe(310);
  });

  it("follows a drag made during a sprint, and finishes the sprint after a lift", () => {
    let s = quiet.reduce(settled(), down(40));
    s = ticks(quiet, s, 5);
    s = quiet.reduce(s, move(60));
    expect(s.target).toBe(60);
    s = quiet.reduce(s, up());
    expect(s.finger).toBe(null);
    s = ticks(quiet, s, 60);
    expect(s.launcher).toBe(60);
    expect(s.target).toBe(null);
  });

  it("ignores a second finger until the first lifts", () => {
    let s = quiet.reduce(settled(), down(150, 1));
    const held = s;
    s = quiet.reduce(s, down(300, 2));
    expect(s).toBe(held);
    expect(quiet.reduce(s, move(310, 2))).toBe(held);
    expect(quiet.reduce(s, up(2))).toBe(held);
    s = quiet.reduce(s, up(1));
    expect(s.finger).toBe(null);
    // The second finger, still on the beach, takes over when it moves.
    s = quiet.reduce(s, move(170, 2));
    expect(s.finger).toEqual({ id: 2, x: 170 });
    expect(s.launcher).toBe(170);
  });

  it("clamps a drag past either edge", () => {
    let s = quiet.reduce(settled(), down(180));
    s = quiet.reduce(s, move(-500));
    expect(s.launcher).toBe(RAIL_MIN);
    s = quiet.reduce(s, move(9000));
    expect(s.launcher).toBe(RAIL_MAX);
    // A touch put down past the edge sprints to the edge.
    s = quiet.reduce(quiet.reduce(s, up()), down(-40));
    expect(s.target).toBe(RAIL_MIN);
    s = ticks(quiet, s, 120);
    expect(s.launcher).toBe(RAIL_MIN);
  });
});

describe("hold to toss", () => {
  it("tosses one volley every 0.22 s while held (4.55 a second), climbing at 560 u/s", () => {
    let s = quiet.reduce(settled(), down(180));
    const times: number[] = [];
    for (let i = 0; i < 3 * TICKS_PER_SECOND; i++) {
      const shots = s.shots;
      s = quiet.step(s, tick, TICK);
      if (s.shots > shots) times.push(s.tick);
    }
    expect(FIRE_TICKS / TICKS_PER_SECOND).toBe(0.22);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBe(FIRE_TICKS);
    expect(times.length).toBe(Math.floor((3 * TICKS_PER_SECOND - 1) / FIRE_TICKS) + 1);
    // Each husk climbs 560 u/s from y = 495.
    const h = s.husks[0],
      later = quiet.step(s, tick, TICK).husks.find((x) => x.volley === h.volley)!;
    expect(h.y - later.y).toBeCloseTo(HUSK_SPEED / TICKS_PER_SECOND, 9);
  });

  it("climbs the whole field in 0.884 s and has at most 5 volleys and 12 husks in flight", () => {
    let s = quiet.reduce(settled(), down(180));
    s = quiet.step(s, tick, TICK);
    const volley = s.husks[0].volley;
    expect(s.husks[0].y).toBe(HUSK_START_Y);
    let life = 0,
      most = 0;
    while (s.husks.some((h) => h.volley === volley)) {
      s = quiet.step(s, tick, TICK);
      life++;
      most = Math.max(most, new Set(s.husks.map((h) => h.volley)).size);
      expect(s.husks.length).toBeLessThanOrEqual(MAX_HUSKS);
    }
    expect(life / TICKS_PER_SECOND).toBeCloseTo(HUSK_START_Y / HUSK_SPEED, 2);
    expect(most).toBe(MAX_VOLLEYS);
    // An arranged sixth volley waits until one of five lands.
    const full = { ...clone(s), cooldown: 0, husks: [0, 1, 2, 3, 4].map((k) => ({ x: 180, y: 400 - k * 50, volley: s.shots - 1 - k, landed: false })) };
    expect(quiet.step(full, tick, TICK).shots).toBe(s.shots);
  });

  it("stops the moment the finger lifts", () => {
    let s = quiet.reduce(settled(), down(180));
    s = ticks(quiet, s, 30);
    expect(s.shots).toBe(1);
    s = quiet.reduce(s, up());
    s = ticks(quiet, s, 3 * TICKS_PER_SECOND);
    expect(s.shots).toBe(1);
    expect(s.cooldown).toBe(0);
  });

  it("buffers one quick tap during the cooldown, fired when it ends, and never more", () => {
    let s = quiet.reduce(settled(), down(180));
    s = ticks(quiet, s, 1);
    const first = s.tick;
    s = quiet.reduce(s, up());
    s = ticks(quiet, s, 10);
    // Rapid mashing during the cooldown.
    for (let i = 0; i < 10; i++) {
      s = quiet.reduce(quiet.reduce(s, down(180)), up());
      expect(s.buffered).toBe(true);
      s = ticks(quiet, s, 2);
    }
    const shotsAt: number[] = [];
    for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) {
      const shots = s.shots;
      s = quiet.step(s, tick, TICK);
      if (s.shots > shots) shotsAt.push(s.tick);
    }
    expect(shotsAt).toEqual([first + FIRE_TICKS]);
    expect(s.buffered).toBe(false);
  });

  it("hits the beetle nearest the Islander along its swept path", () => {
    const column: Slot[] = [
      { col: 0, row: 0, kind: "beetle" },
      { col: 0, row: 1, kind: "beetle" },
    ];
    const e = over(fixedCourse([plainWave([], { slots: column, sway: 0 })]));
    let s = e.reduce(ticks(e, e.create(1), 450), down(180));
    while (s.caught === 0) s = e.step(s, tick, TICK);
    expect(s.beetles.find((b) => b.mode === "net")!.id).toBe(1);
    expect(s.beetles.find((b) => b.id === 0)!.mode).toBe("slot");
  });
});

describe("volley aim and score", () => {
  it("counts a volley once even when two of its husks land, and scores 40 a beetle", () => {
    const pair: Slot[] = [
      { col: -1, row: 0, kind: "beetle" },
      { col: 1, row: 0, kind: "beetle" },
    ];
    const e = over(fixedCourse([plainWave([], { slots: pair, sway: 0 }), plainWave([5])]));
    let s = ticks(e, e.create(1), 450);
    const [a, b] = s.beetles;
    // An arranged two-husk volley (Twin Toss arrives in PP1.03), right under both beetles.
    s = { ...s, shots: 1, cooldown: 0, husks: [a, b].map((x) => ({ x: x.x, y: x.y + 40, volley: 0, landed: false })) };
    s = ticks(e, s, 40);
    expect(s.caught).toBe(2);
    expect(s.score).toBe(80);
    expect(s.landed).toBe(1);
    expect(s.shots).toBe(1);
  });

  it("scores only when an armored beetle is netted, and keeps 0 <= landed <= shots", () => {
    const armored: Slot[] = [{ col: 0, row: 1, kind: "armored" }];
    const e = over(fixedCourse([plainWave([], { slots: armored, sway: 0 }), plainWave([5])]));
    let s = e.reduce(ticks(e, e.create(1), 450), down(180));
    const seen: [number, number, number][] = [];
    while (s.caught === 0) {
      const landed = s.landed;
      s = e.step(s, tick, TICK);
      expect(s.landed).toBeLessThanOrEqual(s.shots);
      if (s.landed !== landed) seen.push([s.beetles[0].hp, s.score, s.landed]);
    }
    expect(seen).toEqual([
      [1, 0, 1],
      [0, 40, 2],
    ]);
  });

  it("counts aim per volley across a whole level", () => {
    const s = pilot(real, start(W1(5), 6), {
      onState: (x) => {
        expect(x.landed).toBeGreaterThanOrEqual(0);
        expect(x.landed).toBeLessThanOrEqual(x.shots);
      },
    });
    expect(ended(s)).toBe(true);
    expect(s.score).toBe(40 * s.caught);
    expect(s.landed).toBe(10);
  });
});
