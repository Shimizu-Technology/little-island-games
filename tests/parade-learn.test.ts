/**
 * p1.10 (issue #219): Clever Chicks' rules in the 3D garden, on the parade engine's own seam
 * (spec: Clever Chicks). Every state the tests make or reach is checked by the engine's own
 * validation. States the tests set up by hand are ones a real round can stand in: the same
 * validation accepts them before they are played.
 */
import { describe, expect, it } from "vitest";
import { advance, type Engine } from "../src/arcade/games/rail-parade/parade/bot";
import { learnBotPlay, swipesToTile, swipeTo } from "../src/arcade/games/rail-parade/parade/coach";
import { createParadeIn, paradeIn, paradeResult, paradeStars, paradeView, validParade, type Direction, type ParadeInput, type ParadeState, type Square } from "../src/arcade/games/rail-parade/parade/engine";
import { FOUR, manhattan, same, toward } from "../src/arcade/games/rail-parade/parade/garden";
import { legalMoves, placeTiles, unfoldRow } from "../src/arcade/games/rail-parade/parade/learn";
import { learnLevels, paradeLevel, paradeLevels, type LearnLevel } from "../src/arcade/games/rail-parade/parade/levels";
import { LEARN_STEP_MS, UNFOLD_ROWS } from "../src/arcade/games/rail-parade/parade/tuning";
import type { LevelId } from "../src/arcade/types";

const sq = (col: number, row: number): Square => ({ col, row });
const turn = (direction: Direction): ParadeInput => ({ type: "turn", direction });
const tick = { type: "tick" } as const;
const level = (id: LevelId) => paradeLevel(id) as LearnLevel;
const COUNT = level("learn-3"); // 2, 4, 6, 8, 10: five tiles
const SPELL = level("learn-5");

/** The engine over a learning level, checking every state it makes; seeds need not be served. */
function checked(l: LearnLevel) {
  const e = paradeIn(l, l.id);
  const valid = (s: ParadeState, why: string) => {
    expect(e.validate(s), why).toBe(true);
    return s;
  };
  const step = (s: ParadeState, input: ParadeInput, dt: number) => valid(e.step(s, input, dt), `after ${JSON.stringify(input)} at ${s.time}`);
  const reduce = (s: ParadeState, input: ParadeInput) => valid(e.reduce(s, input), `after ${JSON.stringify(input)} at ${s.time}`);
  const engine: Engine = { step, reduce };
  return { ...e, step, reduce, engine, wait: (s: ParadeState, ms: number) => advance(engine, s, ms), swipe: (s: ParadeState, d: Direction) => swipeTo(engine, s, d) };
}
type Checked = ReturnType<typeof checked>;

/**
 * A resting round of `l` with the line on `body` (head first), `collected` tiles gathered and the
 * tiles where given: one a real round can stand in.
 */
function standing(e: Checked, body: Square[], collected: number, target: Square, decoy: Square, over: Partial<ParadeState> = {}): ParadeState {
  const s0 = e.create(7),
    came = FOUR.find((d) => same(toward(body[1], d), body[0]))!;
  const s: ParadeState = {
    ...s0,
    body,
    direction: came,
    collected,
    score: collected * 40,
    streak: collected,
    bestStreak: collected,
    cue: collected ? "tile" : "turn",
    event: collected + 1,
    learn: { target, decoy, wrong: 0, nudge: null },
    ...over,
  };
  expect(e.validate(s), "a state a real round can stand in").toBe(true);
  return s;
}

/** Clever Chicks' names, tiles and words as the 2D game had them (the old game's own levels, pinned here). */
const TODAY: Record<string, { name: string; sequence: string[]; word?: string }> = {
  "learn-1": { name: "Counting chicks", sequence: ["1", "2", "3", "4"] },
  "learn-2": { name: "Counting chicks", sequence: ["1", "2", "3", "4"] },
  "learn-3": { name: "Two by two", sequence: ["2", "4", "6", "8", "10"] },
  "learn-4": { name: "Fives in the garden", sequence: ["5", "10", "15", "20", "25"] },
  "learn-5": { name: "Spell cat", sequence: ["c", "a", "t"], word: "cat" },
  "learn-6": { name: "Spell hat", sequence: ["h", "a", "t"], word: "hat" },
  "learn-7": { name: "Spell hen", sequence: ["h", "e", "n"], word: "hen" },
  "learn-8": { name: "Spell pig", sequence: ["p", "i", "g"], word: "pig" },
};

describe("the eight levels", () => {
  it("keep the 2D game's sequences and words, in a 10 by 10 garden with the new rules version", () => {
    expect(learnLevels.map((l) => l.id)).toEqual(Array.from({ length: 8 }, (_, i) => `learn-${i + 1}`));
    for (const l of learnLevels) {
      const old = TODAY[l.id];
      expect(l.learn.sequence, l.id).toEqual(old.sequence);
      expect(l.learn.word ?? undefined, l.id).toBe(old.word);
      expect(l.name, l.id).toBe(old.name);
      expect(l.target, l.id).toBe(old.sequence.length);
      expect(l).toMatchObject({ world: "learn", cols: 10, rows: 10, hedges: [], snake: null, stepMs: LEARN_STEP_MS, rulesVersion: 3 });
      expect(l.goals.slice(1)).toEqual(["At most one wrong tile", "No wrong tiles"]);
      expect(paradeLevel(l.id)).toBe(l);
    }
    // The arcade's own pool is untouched: still the 48 levels of six worlds.
    expect(paradeLevels).toHaveLength(48);
    expect(paradeLevels.some((l) => l.world === "learn")).toBe(false);
  });
});

describe("waiting, gliding and soft stops", () => {
  it("waits forever, with no timer, snake, hedges or hearts", () => {
    const e = checked(COUNT),
      s0 = e.create(11);
    expect(s0).toMatchObject({ phase: "wait", cue: "ready", snake: null, pickup: null, hold: null });
    const v = paradeView(s0);
    expect(v).toMatchObject({ cols: 10, rows: 10, learning: true, snake: null, hedges: [], pickup: null, next: null, progress: 0 });
    expect(v.tiles.map((t) => [t.kind, t.label])).toEqual([["target", "2"], ["decoy", "3"]]);
    // Ten minutes of frames: nothing moves and nothing is lost.
    let s = s0;
    for (let i = 0; i < 600; i++) s = e.step(s, tick, 1);
    expect(s.body).toEqual(s0.body);
    expect(s).toMatchObject({ phase: "wait", lives: s0.lives, learn: s0.learn, event: 0 });
  });

  it("glides one square in 0.12 s for each swipe, then waits again", () => {
    const e = checked(COUNT),
      s0 = e.create(11),
      d = legalMoves(COUNT, s0.body, s0.learn!.decoy)[0];
    let s = e.reduce(s0, turn(d));
    expect(s.phase).toBe("step");
    s = e.wait(s, LEARN_STEP_MS - 1);
    expect(s.phase).toBe("step");
    expect(paradeView(s).progress).toBeCloseTo((LEARN_STEP_MS - 1) / LEARN_STEP_MS);
    s = e.wait(s, 1);
    expect(s.phase).toBe("wait");
    expect(s.body[0]).toEqual(toward(s0.body[0], d));
    const at = s.body;
    s = e.wait(s, 30000);
    expect(s.body).toEqual(at);
  });

  it("takes a swipe made during a glide at its end, one at most", () => {
    const e = checked(COUNT),
      body = [sq(5, 5), sq(4, 5), sq(3, 5)],
      s0 = standing(e, body, 0, sq(5, 0), sq(9, 9));
    let s = e.reduce(s0, turn("right"));
    s = e.reduce(s, turn("down"));
    s = e.reduce(s, turn("down"));
    expect(s.queue).toEqual(["down"]);
    s = e.wait(s, LEARN_STEP_MS);
    expect(s.body[0]).toEqual(sq(6, 5));
    expect(s.phase).toBe("step");
    s = e.wait(s, LEARN_STEP_MS);
    expect(s.body[0]).toEqual(sq(6, 6));
    expect(s.phase).toBe("wait");
  });

  it("stops softly at the fence and at its own parade, with no penalty", () => {
    const e = checked(COUNT),
      body = [sq(0, 5), sq(1, 5), sq(2, 5)],
      s0 = standing(e, body, 0, sq(3, 2), sq(6, 8));
    // Into the fence, then straight back into Rilla.
    const fence = e.reduce(s0, turn("left"));
    expect(fence).toMatchObject({ phase: "wait", body, cue: "stop", event: s0.event + 1, learn: { wrong: 0, nudge: { dir: "left", kind: "fence" } } });
    expect(fence.lives).toEqual(s0.lives);
    const back = e.reduce(fence, turn("right"));
    expect(back).toMatchObject({ phase: "wait", body, cue: "stop", learn: { wrong: 0, nudge: { dir: "right", kind: "parade" } } });
    expect(back.lives).toEqual(s0.lives);
  });

  it("never costs a star for a fence or the parade: the round still ends with three stars and practice of its own", () => {
    const e = checked(SPELL);
    let s = e.create(3);
    // Every direction that stops softly from the start, then the bot's way to every tile.
    for (const d of FOUR) {
      const t = e.reduce(s, turn(d));
      if (t.phase === "wait") s = t;
    }
    expect(s.event, "the start stopped softly at least once").toBeGreaterThan(0);
    const run = learnBotPlay(e.engine, s);
    expect(run.ok, run.reason).toBe(true);
    expect(paradeStars(run.state)).toBe(3);
    expect(paradeResult(run.state)).toMatchObject({ cleared: true, stars: 3, helped: false, detail: "3 answers · 0 wrong tiles" });
  });

  it("pausing holds the garden and resumes with no count", () => {
    const e = checked(COUNT);
    const s0 = e.create(11),
      d = legalMoves(COUNT, s0.body, s0.learn!.decoy)[0];
    expect(e.reduce(s0, { type: "pause" })).toBe(s0);
    expect(e.reduce(s0, { type: "resume" })).toBe(s0);
    // Paused mid-glide: no frames come, and the glide simply goes on when they do.
    const gliding = e.wait(e.reduce(s0, turn(d)), 50);
    const held = e.reduce(gliding, { type: "pause" });
    expect(held).toBe(gliding);
    expect(held.hold).toBeNull();
    const on = e.wait(e.reduce(held, { type: "resume" }), LEARN_STEP_MS - 50);
    expect(on).toMatchObject({ phase: "wait", hold: null });
    expect(on.body[0]).toEqual(toward(s0.body[0], d));
  });
});

describe("wrong tiles", () => {
  it("bounce the Islander back, count one wrong tile, cost no heart and leave both tiles in place", () => {
    const e = checked(COUNT),
      body = [sq(4, 4), sq(3, 4), sq(2, 4), sq(1, 4)],
      s0 = standing(e, body, 1, sq(4, 1), sq(5, 4));
    const s = e.reduce(s0, turn("right"));
    expect(s).toMatchObject({ phase: "wait", body, collected: 1, cue: "wrong", learn: { target: sq(4, 1), decoy: sq(5, 4), wrong: 1, nudge: { dir: "right", kind: "wrong" } } });
    expect(s.lives).toEqual(s0.lives);
    expect(paradeView(s).tiles).toEqual(paradeView(s0).tiles);
    // Again: two wrong tiles, the same tiles still there.
    const twice = e.reduce(s, turn("right"));
    expect(twice.learn).toMatchObject({ target: sq(4, 1), decoy: sq(5, 4), wrong: 2 });
  });

  it("stars: complete, at most one wrong tile, no wrong tiles; any wrong tile makes the round helped", () => {
    for (const wrong of [0, 1, 2, 5]) {
      const e = checked(SPELL),
        s0 = e.create(3);
      const run = learnBotPlay(e.engine, s0);
      expect(run.ok, run.reason).toBe(true);
      const s = { ...run.state, learn: { ...run.state.learn!, wrong } };
      expect(e.validate(s)).toBe(true);
      expect(paradeStars(s), `${wrong} wrong`).toBe(wrong === 0 ? 3 : wrong === 1 ? 2 : 1);
      expect(paradeResult(s)).toMatchObject({ cleared: true, helped: wrong > 0, detail: `3 answers · ${wrong} wrong tile${wrong === 1 ? "" : "s"}` });
    }
  });

  it("Helper counts as helped even when switched off again, and glows on the right tile", () => {
    const e = checked(SPELL);
    let s = e.reduce(e.create(3), { type: "helper", value: true });
    expect(paradeView(s).helper).toBe(true);
    expect(paradeView(s).tiles.find((t) => t.kind === "target")?.label).toBe(SPELL.learn.sequence[0]);
    s = e.reduce(s, { type: "helper", value: false });
    const run = learnBotPlay(e.engine, s);
    expect(run.ok, run.reason).toBe(true);
    expect(paradeResult(run.state)).toMatchObject({ stars: 3, helped: true });
  });
});

describe("unfolding when the parade would be stuck", () => {
  it("unfolds after a step that leaves no legal move, onto the first clear row that keeps away from the wrong tile", () => {
    const e = checked(COUNT);
    // The Islander steps into the top left corner, inside its own coil. Both tiles sit on row 7,
    // and the wrong tile sits where rows 6 and 8 would put it just below or above the Islander.
    const s0 = standing(e, [sq(0, 1), sq(1, 1), sq(1, 0), sq(2, 0), sq(3, 0)], 2, sq(7, 7), sq(4, 7));
    const s = e.swipe(s0, "up");
    expect(s.cue).toBe("unfold");
    expect(unfoldRow(COUNT, 5, sq(7, 7), sq(4, 7))).toBe(5);
    expect(s.body).toEqual([sq(4, 5), sq(3, 5), sq(2, 5), sq(1, 5), sq(0, 5)]);
    expect(s).toMatchObject({ phase: "wait", direction: "right", collected: 2, learn: { target: sq(7, 7), decoy: sq(4, 7), wrong: 0 } });
    expect(s.lives).toEqual(s0.lives);
    // Three clear squares straight ahead at least, and no wrong tile just above or below.
    for (let col = 5; col < 10; col++) expect(same(sq(col, 5), s.learn!.decoy!) || same(sq(col, 5), s.learn!.target!)).toBe(false);
  });

  it("tries the rows middle first, skipping rows with a tile", () => {
    expect(UNFOLD_ROWS).toEqual([7, 6, 8, 5, 4, 3, 2, 1, 9, 0]);
    expect(unfoldRow(COUNT, 5, null, null)).toBe(7);
    expect(unfoldRow(COUNT, 5, sq(2, 7), sq(8, 1))).toBe(6);
    expect(unfoldRow(COUNT, 5, sq(2, 7), sq(8, 6))).toBe(8);
    // The wrong tile just below where the Islander would stand on row 6.
    expect(unfoldRow(COUNT, 5, sq(9, 7), sq(4, 7))).toBe(5);
    expect(unfoldRow(COUNT, 3, sq(9, 7), sq(2, 5))).toBe(8);
  });

  it("unfolds first when a gathered tile leaves no legal move, and the next tiles appear after it", () => {
    const e = checked(COUNT);
    const s0 = standing(e, [sq(0, 1), sq(1, 1), sq(1, 0), sq(2, 0)], 1, sq(0, 0), sq(5, 5));
    const s = e.swipe(s0, "up");
    expect(s.collected).toBe(2);
    expect(s.cue).toBe("unfold");
    expect(s.body).toEqual([sq(4, 7), sq(3, 7), sq(2, 7), sq(1, 7), sq(0, 7)]);
    const { target, decoy } = s.learn!;
    const far = manhattan(target!, s.body[0]);
    expect(far, "the right tile is placed from the unfolded Islander").toBeGreaterThanOrEqual(2);
    expect(far).toBeLessThanOrEqual(6);
    expect(manhattan(decoy!, s.body[0])).toBeGreaterThanOrEqual(2);
  });

  it("unfolds first when a gathered tile leaves nowhere for the next tiles", () => {
    const e = checked(COUNT);
    // Gathering at the corner walls the Islander into a pocket of two squares: a move, but no room.
    const s0 = standing(e, [sq(1, 0), sq(1, 1), sq(1, 2), sq(0, 2), sq(0, 3)], 2, sq(0, 0), sq(6, 6));
    const s = e.swipe(s0, "left");
    expect(legalMoves(COUNT, [sq(0, 0), sq(1, 0), sq(1, 1), sq(1, 2), sq(0, 2), sq(0, 3)], null)).toEqual(["down"]);
    expect(placeTiles(COUNT, [sq(0, 0), sq(1, 0), sq(1, 1), sq(1, 2), sq(0, 2), sq(0, 3)], s0.rng)).toBeNull();
    expect(s.collected).toBe(3);
    expect(s.cue).toBe("unfold");
    expect(s.body).toEqual([sq(5, 7), sq(4, 7), sq(3, 7), sq(2, 7), sq(1, 7), sq(0, 7)]);
    expect(manhattan(s.learn!.target!, s.body[0])).toBeGreaterThanOrEqual(2);
  });

  it("never unfolds on the level's last tile", () => {
    const e = checked(COUNT);
    const s0 = standing(e, [sq(0, 1), sq(1, 1), sq(1, 0), sq(2, 0), sq(3, 0), sq(4, 0), sq(5, 0)], 4, sq(0, 0), sq(5, 5));
    const s = e.swipe(s0, "up");
    expect(s).toMatchObject({ phase: "cleared", cue: "nest", collected: 5, learn: { target: null, decoy: null } });
    expect(s.body.slice(0, 3)).toEqual([sq(0, 0), sq(0, 1), sq(1, 1)]);
    expect(paradeResult(s)).toMatchObject({ cleared: true, stars: 3, helped: false, detail: "5 answers · 0 wrong tiles" });
  });

  it("never rests with no legal move: a state like that fails validation", () => {
    const e = checked(COUNT),
      ok = standing(e, [sq(0, 1), sq(1, 1), sq(1, 0), sq(2, 0), sq(3, 0)], 2, sq(7, 7), sq(4, 7)),
      trapped = { ...ok, body: [sq(0, 0), sq(0, 1), sq(1, 1), sq(1, 0), sq(2, 0)], direction: "up" as const };
    expect(legalMoves(COUNT, trapped.body, sq(4, 7))).toEqual([]);
    expect(e.validate(trapped)).toBe(false);
  });
});

describe("friendly placement", () => {
  /** Random swipes over many seeds; every pair of new tiles is checked where it lands. */
  it("puts each right tile 2 to 6 steps away and reachable, and the wrong tile 2 steps from both", () => {
    let spawns = 0;
    for (const l of [COUNT, level("learn-4"), SPELL]) {
      const e = checked(l),
        raw = paradeIn(l, l.id);
      for (let seed = 1; seed <= 40; seed++) {
        let s = e.create(seed * 7919),
          r = seed;
        const check = (t: ParadeState) => {
          const { target, decoy } = t.learn!;
          if (!target || !decoy) return;
          const head = t.body[0];
          expect(manhattan(target, head)).toBeGreaterThanOrEqual(2);
          expect(manhattan(target, head)).toBeLessThanOrEqual(6);
          expect(manhattan(decoy, target)).toBeGreaterThanOrEqual(2);
          expect(manhattan(decoy, head)).toBeGreaterThanOrEqual(2);
          // Reachable with the line and the wrong tile as walls.
          const walls = [...t.body.slice(1), decoy],
            seen = new Set([`${head.col},${head.row}`]),
            todo = [head];
          for (let i = 0; i < todo.length; i++)
            for (const d of FOUR) {
              const p = toward(todo[i], d);
              if (p.col < 0 || p.row < 0 || p.col > 9 || p.row > 9 || walls.some((w) => same(w, p)) || seen.has(`${p.col},${p.row}`)) continue;
              seen.add(`${p.col},${p.row}`);
              todo.push(p);
            }
          expect(seen.has(`${target.col},${target.row}`)).toBe(true);
          spawns++;
        };
        check(s);
        for (let n = 0; n < 400 && s.phase === "wait"; n++) {
          r = (Math.imul(r, 1103515245) + 12345) >>> 0;
          const before = s.collected,
            // Mostly wandering, sometimes heading for the tile, so tiles are gathered from all over.
            way = (r >>> 8) % 3 === 0 ? swipesToTile(raw, s)?.[0] : undefined;
          s = e.swipe(s, way ?? FOUR[r % 4]);
          if (s.collected > before) check(s);
        }
      }
    }
    expect(spawns).toBeGreaterThan(300);
  });
});

describe("validation", () => {
  it("keeps learning and arcade rounds apart", () => {
    const e = checked(COUNT),
      s = e.create(11);
    // No hearts lost, no snake, no pickup in a learning round.
    expect(e.validate({ ...s, lives: { ...s.lives, hit: 1, hearts: 2 } })).toBe(false);
    expect(e.validate({ ...s, learn: null })).toBe(false);
    expect(e.validate({ ...s, learn: { ...s.learn!, decoy: s.learn!.target } })).toBe(false);
    // An arcade round never carries tiles or learning cues.
    const arcade = createParadeIn(paradeLevels[0], "w1-1", paradeLevels[0].seeds[0]);
    expect(validParade(arcade)).toBe(true);
    expect(validParade({ ...arcade, learn: s.learn })).toBe(false);
    expect(validParade({ ...arcade, cue: "wrong", event: 1 })).toBe(false);
  });

  it("refuses an unproved seed once served", () => {
    expect(validParade(createParadeIn(COUNT, COUNT.id, 12345))).toBe(COUNT.seeds.includes(12345));
  });

  it("does not depend on how frames cut time", () => {
    const e = checked(COUNT),
      s0 = e.create(11),
      run = learnBotPlay(e.engine, s0);
    expect(run.ok, run.reason).toBe(true);
    // The same swipes, frames of 1/60 s and of 1/7 s.
    for (const dt of [1 / 60, 1 / 7]) {
      let s = s0;
      for (const [ms, d] of run.inputs) {
        while (s.time + dt * 1000 <= ms + 1e-9) s = e.step(s, tick, dt);
        s = advance(e.engine, s, ms - s.time);
        s = e.reduce(s, turn(d));
      }
      s = advance(e.engine, s, run.state.time - s.time);
      expect(s.body).toEqual(run.state.body);
      expect(s.phase).toBe("cleared");
    }
  });
});
