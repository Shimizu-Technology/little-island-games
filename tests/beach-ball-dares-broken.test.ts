/**
 * BB1.18 (issue #286): the planted failures. Each one breaks one thing and runs the same check
 * tests/beach-ball-dares.test.ts passes, and the check must fail for the stated reason. Breaks to the
 * rules and to the save path are made in a patched copy of the source (tests/helpers/beach-patched.ts),
 * and the shipped files are never changed.
 *
 * Run with DARE_TABLE=1 to print the failure each break produced.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { patchPlay, patchSaveAction, unpatchPlay } from "./helpers/beach-patched";

afterEach(unpatchPlay);

/** The bot and its checks, loaded on top of whatever is patched. */
const load = () => import("./helpers/beach-dares");
type Loaded = Awaited<ReturnType<typeof load>>;
/** Fern's save from the 4.0.0 (21) test build, read by the modules just loaded. */
async function fern() {
  const { parseSave } = await import("../src/state/validation"),
    { projectProfile } = await import("../src/state/profiles"),
    { selectLearner } = await import("../src/learn/learners"),
    save = parseSave(readFileSync("tests/fixtures/beach-saves/test-4.0.0-21.json", "utf8"));
  return projectProfile(save, selectLearner(save.learning!, "fern"));
}

/** The check's failures, which must be there and must all give one of the stated reasons. */
function failsFor(found: string[], reason: RegExp) {
  if (process.env.DARE_TABLE) console.log(`${expect.getState().currentTestName}\n  ${found.join("\n  ")}`);
  expect(found.length).toBeGreaterThan(0);
  for (const f of found) expect(f).toMatch(reason);
}
const eight = (m: Loaded, seed: number, helper = false) => m.playDare("w4-1", seed, helper, { gentleUntil: 8 });
/** The helper's own ONE_SEED, checked against it below. */
const ONE = 16839;
/** The start of the shared list of seeds, for the breaks that need several. */
const few = (m: Loaded) => m.DARE_SEEDS.slice(0, 8);

describe("the rally checks", () => {
  it("pass on the real rules, on the seed these breaks use", async () => {
    const m = await load(), run = eight(m, ONE);
    expect(m.ONE_SEED).toBe(ONE);
    expect([m.dareEarned(run, 8), m.rallyIsOneBalls(run), m.twoBallsTested([run], 8)]).toEqual([[], [], []]);
  });

  it("fail when a point on one ball cuts the other ball's rally short", async () => {
    patchPlay("engine", "  s.points[scorer]++;\n", "  s.points[scorer]++;\n  for (const other of s.balls) other.rally = 0;\n");
    const m = await load(), found = m.rallyIsOneBalls(eight(m, ONE));
    failsFor(found, /a ball's own rally was miscounted on \d+ ticks|the fact says \d+, and the longest rally of one ball was \d+/);
    expect(found.join()).toContain("miscounted");
  });

  it("fail when the two balls' rallies add up in the fact", async () => {
    patchPlay("engine", "s.ballRally = Math.max(s.ballRally, after.ball.rally);", "s.ballRally = Math.max(s.ballRally, after.ball.rally + Math.min(...s.balls.map((q) => q.rally)));");
    const m = await load();
    failsFor(m.rallyIsOneBalls(eight(m, ONE)), /the fact says \d+, and the longest rally of one ball was \d+/);
  });

  it("fail when no two-ball match puts the rule to the test", async () => {
    const m = await load();
    failsFor(m.twoBallsTested([m.playDare("w2-1", ONE, false, { gentleUntil: 6 })], 6), /no rally of 6 went on through|never came to more than/);
  });
});

describe("the dare check", () => {
  it("fails for a bot that never keeps a gentle rally going", async () => {
    const m = await load(),
      short = (level: "w2-1" | "w4-1", value: number, thenLose: boolean) => few(m).flatMap((seed) => m.dareEarned(m.playDare(level, seed, false, { gentleUntil: 0, thenLose }), value));
    // On W4-1, playing only to win leaves some matches short. On W2-1 Bibi returns enough of those, so there the bot lets every ball by.
    failsFor(short("w4-1", 8, false), /the longest rally was \d+, under 8/);
    const missed = short("w2-1", 6, true);
    failsFor(missed, /the longest rally was \d+, under 6|the match was not won|no touches seen/);
    expect(missed.filter((f) => f.includes("under 6"))).toHaveLength(few(m).length);
  });

  it.each([["w2-1", 6], ["w4-1", 8]] as const)("%s: fails when Bibi rests after 2 returns, so a gentle child seldom gets a rally of %i", async (level, value) => {
    patchPlay("constants", "export const BIBI_REST = 8;", "export const BIBI_REST = 2;");
    const m = await load(), runs = m.DARE_SEEDS.map((seed) => m.playDare(level, seed, false, { gentleUntil: value }));
    failsFor(m.oftenEnough(runs, value, m.EARNED_AT_LEAST[level].off), /the dare was earned in \d+ of 40 matches, under \d+/);
  });

  it("fails for a match that is lost after the rally", async () => {
    const m = await load();
    failsFor(m.dareEarned(m.playDare("w4-1", ONE, false, { gentleUntil: 8, thenLose: true }), 8), /the match was not won/);
  });

  it("fails when Gentle Bibi returns at 1.04×, so the rally is not a calm one", async () => {
    patchPlay("constants", "export const BIBI_RETURN = [1, 1.04, 1.08]", "export const BIBI_RETURN = [1.04, 1.04, 1.08]");
    const m = await load(), found = m.dareEarned(eight(m, ONE), 8);
    expect(found.join()).toMatch(/a hit changed the ball's speed by 4\.0%/);
  });

  it("fails when the bot's paddle has not come to rest, so its touches are not still blocks", async () => {
    patchPlay("constants", "export const PVX_DECAY = 20;", "export const PVX_DECAY = 4;");
    const m = await load(), found = few(m).flatMap((seed) => m.dareEarned(eight(m, seed), 8));
    expect(found.join()).toMatch(/\d+ of \d+ touches moved at 40 u\/s or more/);
  });

  it("fails when the result forgets that Helper was on", async () => {
    patchPlay("engine", "    helped: s.helped,\n", "    helped: false,\n");
    const m = await load();
    failsFor(m.dareEarned(eight(m, ONE, true), 8), /the result says helped false/);
  });
});

describe("the saved mark", () => {
  const win = (helped: boolean) => ({ cleared: true, outcome: "cleared" as const, stars: 2 as const, score: 900, detail: "", facts: { rally: 9 }, helped });
  const lost = { ...win(false), cleared: false, outcome: "game-over" as const, stars: 0 as const };

  it("passes on the real save path", async () => {
    const m = await load(), save = await fern();
    for (const helped of [false, true]) expect(m.markIsSaved(save, "fern", 4041, "w4-1", win(helped))).toEqual([]);
    expect(m.noMarkIsSaved(save, "fern", m.finishAction("w4-1", lost, "lost", "Fern", 4041))).toEqual([]);
    expect(m.noMarkIsSaved(save, "fern", m.finishAction("w4-1", win(false), "together", "Fern & Biscuit"))).toEqual([]);
  });

  it("fails when a helped run is kept as independent", async () => {
    patchSaveAction('event: action.helped ? "helped" : "independent"', 'event: "independent"');
    const m = await load(), save = await fern();
    expect(m.markIsSaved(save, "fern", 4041, "w4-1", win(false))).toEqual([]);
    failsFor(m.markIsSaved(save, "fern", 4041, "w4-1", win(true)), /the attempt is kept as 5, not 2/);
  });

  it("fails when the attempt is kept but its mark is not", async () => {
    patchSaveAction("dares: earned ? [dare.slot] : []", "dares: []");
    const m = await load();
    failsFor(m.markIsSaved(await fern(), "fern", 4041, "w4-1", win(true)), /the mark is false/);
  });

  it("fails when a lost round writes the mark", async () => {
    patchSaveAction("action.dare !== undefined && action.stars > 0", "action.dare !== undefined");
    const m = await load();
    failsFor(m.noMarkIsSaved(await fern(), "fern", m.finishAction("w4-1", lost, "lost", "Fern", 4041)), /the mark for w4-1 was written|the Challenge record changed/);
  });

  it("fails when a round launched with no dare, as every two-player round is, writes the mark", async () => {
    patchSaveAction(
      'action.dare !== undefined && action.stars > 0) {\n    const dare = arcadeDare(action.dare),',
      'action.stars > 0) {\n    const dare = arcadeDare(action.level === "w2-1" ? 4040 : 4041),'
    );
    const m = await load();
    failsFor(m.noMarkIsSaved(await fern(), "fern", m.finishAction("w4-1", win(false), "together", "Fern & Biscuit")), /the mark for w4-1 was written|the Challenge record changed/);
  });
});
