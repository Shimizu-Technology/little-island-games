/**
 * The skilled bot's own rules, and proof that its sweep can fail. The bot must be a player: these
 * tests hold it to the touches a hand can make, to what it could have seen 0.15 s ago, and to never
 * reading Bibi's state. The sweep must catch a stuck ball, a pinned ball, an endless rally, a match
 * that never ends and a lost point, so each is planted here and must be reported.
 */
import { describe, expect, it } from "vitest";
import { GLIDE_SPEED, NEAR_TOUCH, WALL_HI, WALL_LO } from "../src/arcade/games/beach-ball/play/constants";
import { createBeachPlay, type BeachPlayInput, type BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";
import type { LevelId } from "../src/arcade/types";
import { DRAG_STEP, FRAME, LIFT_FRAMES, look, REACTION_FRAMES, SkilledBot } from "./helpers/beach-skilled-bot";
import { ALLOWED_MISSES, ALLOWED_MOST, type AllowedMiss } from "./helpers/beach-skilled-allowed";
import { fault, isPinned, isStuck, landingShortfall, ledgerFaults, playSkilled, SEEDS, shortfall, sweepSeeds, verdict, type Match, type Player } from "./helpers/beach-skilled-sweep";

/** Runs `change` on the state the bot is shown, while the match itself plays on untouched. */
const shown = (change: (s: BeachPlayState) => BeachPlayState) => (s: BeachPlayState): Player => {
  const bot = new SkilledBot(s);
  return { act: (now) => bot.act(change(now)) };
};
/** Replaces the first ball from `after` seconds on. */
const plant = (after: number, change: (b: BeachPlayState["balls"][number], s: BeachPlayState) => object) => {
  let frames = 0;
  return (s: BeachPlayState): BeachPlayState => (++frames * FRAME < after ? s : { ...s, balls: s.balls.map((b, i) => (i === 0 ? { ...b, ...change(b, s) } : b)) });
};

describe("the sweep's seeds", () => {
  it("are 40 fixed seeds from 1001, 7919 apart", () => {
    expect(SEEDS).toHaveLength(40);
    expect([SEEDS[0], SEEDS[1], SEEDS[39]]).toEqual([1001, 8920, 309842]);
    expect(new Set(SEEDS).size).toBe(40);
  });

  it("are always all played in CI, whatever the sample setting asks for", () => {
    expect(sweepSeeds({ CI: "true", BEACH_SKILLED_SEEDS: "2" })).toEqual(SEEDS);
    expect(sweepSeeds({})).toEqual(SEEDS);
    expect(sweepSeeds({ BEACH_SKILLED_SEEDS: "none" })).toEqual(SEEDS);
    expect(sweepSeeds({ BEACH_SKILLED_SEEDS: "2" })).toEqual([1001, 8920]);
  });
});

describe("the skilled bot is a player", () => {
  it("plays a match the same way every time", () => {
    expect(playSkilled("w6-4", "zippy", false, 1001)).toEqual(playSkilled("w6-4", "zippy", false, 1001));
  });

  it("only drags within its speed, lifts for at least 0.05 s, and moves its paddle by touch alone", () => {
    let lifts = 0;
    // It seldom needs to lift its finger, so this plays enough matches for one where it does.
    for (const [level, seed] of [["w6-8", SEEDS[0]] as const, ...SEEDS.slice(0, 8).map((s) => ["w3-8", s] as const)]) {
      let up = -1,
        frame = 0,
        glided = false,
        before = 180;
      playSkilled(level, "zippy", false, seed, {
        player: (first) => {
          const bot = new SkilledBot(first);
          return {
            act: (s) => {
              frame++;
              const paddle = s.paddles[0],
                inputs: BeachPlayInput[] = bot.act(s);
              // Between frames the paddle goes no further than a drag, a glide, or a landing beside it.
              expect(Math.abs(paddle.x - before)).toBeLessThanOrEqual(Math.max(NEAR_TOUCH, GLIDE_SPEED * FRAME + 18) + 1e-6);
              before = paddle.x;
              expect(inputs.length).toBeLessThanOrEqual(1);
              for (const input of inputs) {
                if (input.type === "up") {
                  lifts++;
                  up = frame;
                } else if (input.type === "down") {
                  expect(frame - up).toBeGreaterThanOrEqual(LIFT_FRAMES);
                  up = -1;
                } else if (input.type === "move") {
                  expect(up).toBe(-1);
                  if (!glided) expect(Math.abs(input.x - paddle.x)).toBeLessThanOrEqual(DRAG_STEP + 1e-6);
                }
              }
              glided = paddle.glide;
              return inputs;
            },
          };
        },
      });
    }
    expect(lifts).toBeGreaterThan(0);
  });

  it("acts on nothing newer than 0.15 s", () => {
    // Two bots see the same match until one of them is shown a different one. They must touch alike for 0.15 s after that.
    for (const from of [120, 300, 500]) {
      let frame = 0,
        parted = Infinity;
      playSkilled("w6-4", "steady", false, 8920, {
        player: (first) => {
          const bot = new SkilledBot(first),
            fooled = new SkilledBot(first);
          return {
            act: (s) => {
              frame++;
              const wrong = { ...s, balls: s.balls.map((b) => ({ ...b, x: 360 - b.x, vx: -b.vx })) },
                touches = bot.act(s);
              if (JSON.stringify(fooled.act(frame >= from ? wrong : s)) !== JSON.stringify(touches)) parted = Math.min(parted, frame);
              return touches;
            },
          };
        },
      });
      expect(parted).toBeGreaterThanOrEqual(from + REACTION_FRAMES);
      expect(parted).toBeLessThan(Infinity);
    }
  });

  it("never reads Bibi's state, nor the direction of a serve that has not moved", () => {
    const honest = playSkilled("w6-4", "zippy", false, 1001),
      secret = shown((s) => ({
        ...s,
        bibi: new Proxy(s.bibi, {
          get: () => {
            throw new Error("The skilled bot read Bibi's state.");
          },
        }),
        rng: 0,
        balls: s.balls.map((b) => (b.wait > 0 ? { ...b, vx: NaN, vy: NaN } : b)),
      }));
    expect(playSkilled("w6-4", "zippy", false, 1001, { player: secret })).toEqual(honest);
  });

  it("sees a waiting ball, but not where it will go", () => {
    let waiting = 0;
    playSkilled("w3-1", "steady", false, 1001, {
      tamper: (s) => {
        look(s).balls.forEach((b) => {
          if (b.wait === 0) return;
          waiting++;
          expect([b.vx, b.vy]).toEqual([0, 0]);
        });
        return s;
      },
    });
    expect(waiting).toBeGreaterThan(0);
  });
});

describe("the sweep can fail", () => {
  it("passes a clean match", () => {
    expect(fault(playSkilled("w1-1", "gentle", false, 1001))).toBeNull();
  });

  it("reports a ball planted at a standstill", () => {
    const m = playSkilled("w1-1", "gentle", false, 1001, { seconds: 20, tamper: plant(3, () => ({ x: 180, y: 300, wait: 0 })) });
    expect(isStuck(m)).toBe(true);
    expect(isPinned(m)).toBe(false);
    expect(fault(m)).toContain("a ball was stuck");
  });

  it("reports a ball planted bouncing in a band of court no paddle reaches", () => {
    // It keeps moving 100 u up and down, so only the time no one touches it gives it away.
    const m = playSkilled("w1-1", "gentle", false, 1001, { seconds: 20, tamper: plant(3, (_, s) => ({ x: 180, y: 300 + 100 * Math.sin(s.tick / 100), wait: 0 })) });
    expect(m.still).toBeLessThan(1.5);
    expect(isStuck(m)).toBe(true);
  });

  it("reports a ball planted against either side wall", () => {
    for (const x of [WALL_LO, WALL_HI]) {
      const m = playSkilled("w1-1", "gentle", false, 1001, { seconds: 20, tamper: plant(3, () => ({ x })) });
      expect(isPinned(m)).toBe(true);
      expect(fault(m)).toContain("pinned to a wall");
    }
  });

  it("reports an endless rally, a match that never ends, and a player who lets balls by", () => {
    const m = playSkilled("w1-1", "gentle", false, 1001);
    expect(fault({ ...m, rally: 36 })).toBeNull();
    expect(fault({ ...m, rally: 37 })).toContain("hit 37 times");
    expect(fault(playSkilled("w1-1", "gentle", false, 1001, { seconds: 2 }))).toContain("still going after 2 s");
    const idle = playSkilled("w1-1", "steady", false, 1001, { player: () => ({ act: () => [] }) });
    expect(idle.conceded).toBeGreaterThan(0);
    expect(fault(idle)).toContain("it conceded");
  });
});

describe("the ledger of double landings no hand can save", () => {
  const clean = playSkilled("w5-1", "steady", true, SEEDS[0]),
    miss = (more: Partial<Match> = {}): Match => ({ ...clean, conceded: 1, stars: 2, ...more }),
    entry = ({ level, strength, helper, seed }: AllowedMiss): AllowedMiss => ({ level, strength, helper, seed }),
    unsavable = () => 5;

  it("keeps to the ruling", () => {
    expect(ledgerFaults()).toEqual([]);
    expect(ALLOWED_MOST).toBe(10);
  });

  it("is refused with an entry too many, two on a level, a repeat, a one-ball level, a level the game does not have or a seed no sweep plays", () => {
    const levels = ["w3", "w4"].flatMap((world) => Array.from({ length: 8 }, (_, k) => `${world}-${k + 1}` as LevelId)),
      full = levels.slice(0, ALLOWED_MOST).map((level) => entry(miss({ level }))),
      [first] = full;
    expect(ledgerFaults(full)).toEqual([]);
    expect(ledgerFaults([...full, { ...first, level: levels[ALLOWED_MOST] }])).toEqual([expect.stringContaining("at most 10 may be")]);
    expect(ledgerFaults([first, { ...first, seed: SEEDS[1] }])).toEqual([expect.stringContaining("already has an entry")]);
    expect(ledgerFaults([first, { ...first }])).toEqual([expect.stringContaining("listed twice")]);
    expect(ledgerFaults([{ ...first, seed: 7 }])).toEqual([expect.stringContaining("not one of the sweep's seeds")]);
    for (const level of ["w1-1", "w2-8", "learn-3"] as const) expect(ledgerFaults([{ ...first, level }])).toEqual([expect.stringContaining("one-ball level")]);
    for (const level of ["w3-9", "w7-1", "learn-0"] as LevelId[]) expect(ledgerFaults([{ ...first, level }])).toEqual([expect.stringContaining("no such level")]);
  });

  it("must match the misses exactly, so a new miss fails and so does an entry that is out of date", () => {
    const listed = [entry(clean)];
    expect(verdict([clean], [])).toEqual([]);
    expect(verdict([miss()], listed, unsavable)).toEqual([]);
    expect(verdict([miss()], [], unsavable)).toEqual([expect.stringContaining("add it to tests/helpers/beach-skilled-allowed.ts")]);
    expect(verdict([clean], listed)).toEqual([expect.stringContaining("remove its entry")]);
    // An entry speaks for its own match alone.
    for (const other of [{ level: "w5-2" }, { strength: "zippy" }, { helper: false }, { seed: SEEDS[1] }] as const)
      expect(verdict([miss(), miss(other)], listed, unsavable)).toHaveLength(1);
  });

  it("excuses one unsavable point, and nothing else", () => {
    const judged = (m: Match, short = unsavable) => verdict([m], [entry(m)], short);
    expect(judged(miss(), () => 0)).toEqual([expect.stringContaining("a save was not ruled out")]);
    expect(judged(miss(), () => -Infinity)).toEqual([expect.stringContaining("a save was not ruled out")]);
    expect(judged(miss({ conceded: 2, stars: 1 }))).toEqual([expect.stringContaining("exactly 1 point")]);
    const faults: Partial<Match>[] = [{ won: false, stars: 0 }, { timeout: true }, { rally: 37 }, { still: 1.5 }, { loose: 6 }, { wall: 0.25 }];
    for (const more of faults) expect(judged(miss(more))).toEqual([expect.stringContaining("no ruling allows that")]);
    for (const level of ["w1-1", "w2-8", "learn-3"] as const) expect(judged(miss({ level }))).toEqual([expect.stringContaining("one-ball match")]);
  });

  it("accepts a real miss the real proof bears out, and refuses a real one that could be saved", () => {
    const real = ALLOWED_MISSES.slice(0, 1).map((m) => playSkilled(m.level, m.strength, m.helper, m.seed));
    expect(verdict(real)).toEqual([]);
    expect(verdict(real, [])).toHaveLength(1);
    // This pair could have been met by two exact moves, so no entry can excuse it.
    const near = playSkilled("w4-8", "gentle", false, 1244284);
    expect(near.conceded).toBe(1);
    expect(verdict([near], [entry(near)])).toEqual([expect.stringContaining("a save was not ruled out")]);
  });

  it("tells a pair that cannot be saved from one that can", () => {
    const start = createBeachPlay("w3-1", 1001, false, "solo", "steady"),
      pair = (x: number, behind: number): BeachPlayState => ({
        ...start,
        balls: start.balls.map((b, i) => ({ ...b, wait: 0, spin: 0, vx: 0, vy: 260, x: i === 0 ? 40 : x, y: i === 0 ? 480 : 480 - behind })),
      });
    // Balls 290 u apart that land together are lost. Closer ones, or one that comes 0.2 s later, can be met.
    expect(shortfall(pair(330, 0))).toBeGreaterThan(30);
    expect(shortfall(pair(200, 0))).toBeLessThan(0);
    expect(shortfall(pair(330, 52))).toBeLessThan(0);
  });

  it("never excuses a point lost from a single ball, or a match with no point lost", () => {
    const idle = () => ({ act: () => [] });
    expect(landingShortfall({ level: "w1-1", strength: "steady", helper: false, seed: 1001 }, idle)).toBe(-Infinity);
    expect(landingShortfall(clean)).toBe(-Infinity);
  });
});
