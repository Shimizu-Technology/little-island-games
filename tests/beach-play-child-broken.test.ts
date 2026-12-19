/**
 * BB1.06 (issue #274): the five named negative tests. Each one breaks one thing and runs the same
 * check tests/beach-play-child-bot.test.ts passes, and the check must fail for the stated reason.
 * Breaks to the rules are made in a patched copy of the source (tests/helpers/beach-patched.ts), and
 * the shipped files are never changed.
 *
 * Run with CHILD_TABLE=1 to print the failure each break produced.
 */
import { afterEach, describe, expect, it } from "vitest";
import { patchPlay, unpatchPlay } from "./helpers/beach-patched";

afterEach(unpatchPlay);

/** The bot and its checks, loaded on top of whatever is patched. */
const load = async () => ({ ...(await import("./helpers/beach-child-bot")), ...(await import("./helpers/beach-child-checks")) });
type Loaded = Awaited<ReturnType<typeof load>>;

/** The check's failures, which must be there and must all give the stated reason. */
function failsFor(found: string[], reason: RegExp) {
  if (process.env.CHILD_TABLE) console.log(`${expect.getState().currentTestName}\n  ${found.join("\n  ")}`);
  expect(found.length).toBeGreaterThan(0);
  for (const f of found) expect(f).toMatch(reason);
}

const AIM = "b.aim = bibiTarget(s.balls[b.tracked], s.paddles[0].x, s.strength);";
const wobble = (by: string) => patchPlay("engine", AIM, AIM.replace(";", ` + ${by};`));

describe("negative test 1: a random wobble on Bibi fails the determinism check", () => {
  it("with a fresh random wobble, a replay of the same match differs", async () => {
    wobble("(Math.random() * 2 - 1) * 50");
    const found = (await load()).bibiIsDeterministic("gentle");
    failsFor(found, /a replay of the same match differs|Bibi's moves depend on the match's seed/);
    expect(found.join()).toContain("a replay of the same match differs");
  });

  it("with today's 2D wobble, which follows the match's seed, her moves depend on the seed", async () => {
    wobble("Math.sin(s.tick * TICK * 2.1 + (s.seed % 11)) * 50");
    failsFor((await load()).bibiIsDeterministic("gentle"), /Bibi's moves depend on the match's seed/);
  });
});

describe("negative test 2: losing the final stillness fails the still-block check", () => {
  const steady = (m: Loaded, hold?: number) => m.series((seed) => m.play3D(seed, { strength: "steady" }, undefined, hold)).runs;

  it("when the bot skips its final 0.10 s hold", async () => {
    const m = await load();
    failsFor(m.everyTouchIsStill(steady(m, 0)), /touches moved at 40 u\/s or more/);
  });

  it("when the paddle's speed fades at the spec's earlier 12 per second, not 20", async () => {
    patchPlay("constants", "export const PVX_DECAY = 20;", "export const PVX_DECAY = 12;");
    const m = await load();
    failsFor(m.everyTouchIsStill(steady(m)), /touches moved at 40 u\/s or more/);
  });
});

describe("negative test 3: a livelier Gentle fails the calm rally check", () => {
  it("when Gentle returns at 1.04×", async () => {
    patchPlay("constants", "export const BIBI_RETURN = [1, 1.04, 1.08]", "export const BIBI_RETURN = [1.04, 1.04, 1.08]");
    failsFor((await load()).gentleRallyStaysCalm(), /hits in a rally of still blocks changed the ball's speed/);
  });

  it("when Gentle's own movement counts as a flick", async () => {
    patchPlay("engine", "multiplier = bibi ? bibiReturn(s.strength) : humanReturn(paddle.pvx)", "multiplier = humanReturn(bibi ? bibiSpeed(s.strength, s.helper) : paddle.pvx)");
    failsFor((await load()).gentleRallyStaysCalm(), /hits in a rally of still blocks changed the ball's speed/);
  });
});

describe("negative test 4: Helper-off matches fail the Helper check", () => {
  it("at every strength, since the same matches never let in strictly fewer points", async () => {
    const m = await load(),
      off = (["gentle", "steady", "zippy"] as const).map((strength) => m.series((seed) => m.play3D(seed, { strength }))) as unknown as Parameters<typeof m.helperHelps>[0],
      found = m.helperHelps(off, off);
    failsFor(found, /conceded \d+ with Helper on, not fewer than \d+ with it off/);
    expect(found).toHaveLength(3);
  });
});

describe("negative test 5: a Bibi who never recovers or never truly rests fails the tiring check", () => {
  it("when a point no longer starts her returns again", async () => {
    patchPlay("engine", "  s.bibi.returns = 0;\n  if (scorer === 0", "  if (scorer === 0");
    failsFor((await load()).bibiTiresAndRests("steady"), /Bibi's returns did not start again after \d+ points/);
  });

  it("when her resting paddle still returns the ball", async () => {
    patchPlay("engine", "seat === 1 && thinking(s) && bibiResting(s.bibi) ? null : sweptCapsule(", "sweptCapsule(");
    const found = (await load()).bibiTiresAndRests("steady");
    failsFor(found, /Bibi returned \d+ balls while resting|no ball passed through her resting paddle/);
    expect(found.join()).toMatch(/Bibi returned \d+ balls while resting/);
  });
});
