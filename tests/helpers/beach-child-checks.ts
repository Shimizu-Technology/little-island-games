/**
 * The checks the child-like bot's matches must pass (spec-beach-ball: "Required targets the build's
 * own bot test must meet", targets 1 to 5, with the product owner's 0.70 s looks and 240 s timeout
 * from issue #274). Each check returns the reasons it fails, and an empty list when it passes, so
 * tests/beach-play-child-bot.test.ts and the negative tests in
 * tests/beach-play-child-broken.test.ts run the very same code.
 */
import { BIBI_REST, FLICK_DEADZONE, PADDLE_W, PADDLE_Y } from "../../src/arcade/games/beach-ball/play/constants";
import { beachPlayStep, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import { FRAME, SEEDS, play3D, series, type MatchRun, type Series, type Watch } from "./beach-child-bot";

/** One series for each of Bibi's strengths, in the order Gentle, Steady, Zippy. */
export type Trio = readonly [Series, Series, Series];
const NAME = ["Gentle", "Steady", "Zippy"] as const;

const list = (...found: (string | false)[]) => found.filter((f): f is string => f !== false);
const noTimeouts = (name: string, r: Series) => r.timeouts > 0 && `${name}: ${r.timeouts} timeouts`;

/** Target 1: the bot beats Gentle in at least 32 of 40 matches, and more often than today's 2D Gentle. */
export function gentleIsKind(now: Series, today: Series): string[] {
  return list(
    now.wins < 32 && `won ${now.wins} of 40, under 32`,
    now.wins <= today.wins && `won ${now.wins}, not more than today's ${today.wins}`,
    noTimeouts("Gentle", now),
    now.longestRally > 24 && `a rally of ${now.longestRally}, over 24`
  );
}

/**
 * Target 2: with Helper on the bot beats Gentle in at least 36 of 40, and lets in strictly fewer points at every strength.
 * A match that ran out of time would stop early and let in fewer points, so no Helper match may time out.
 */
export function helperHelps(off: Trio, on: Trio): string[] {
  return list(
    on[0].wins < 36 && `won ${on[0].wins} of 40 with Helper on, under 36`,
    ...on.map((r, k) => r.conceded >= off[k].conceded && `${NAME[k]}: conceded ${r.conceded} with Helper on, not fewer than ${off[k].conceded} with it off`),
    ...on.map((r, k) => noTimeouts(`${NAME[k]} with Helper`, r))
  );
}

/** Target 3: at every strength the bot scores at least as many points as against today's 2D Bibi. */
export function noHarderThanToday(now: Trio, today: Trio): string[] {
  return list(...now.map((r, k) => r.scored < today[k].scored && `${NAME[k]}: scored ${r.scored}, under today's ${today[k].scored}`));
}

/** Target 4: wins fall from at least 80% on Gentle, to 40 to 80% on Steady, to at most 15% on Zippy. */
export function ladderClimbs(now: Trio): string[] {
  const [gentle, steady, zippy] = now.map((r) => r.wins);
  return list(
    gentle < 32 && `Gentle: won ${gentle} of 40, under 32`,
    (steady < 16 || steady > 32) && `Steady: won ${steady} of 40, outside 16 to 32`,
    zippy > 6 && `Zippy: won ${zippy} of 40, over 6`,
    !(gentle > steady && steady > zippy) && `wins do not fall: ${gentle}, ${steady}, ${zippy}`,
    ...now.map((r, k) => noTimeouts(NAME[k], r))
  );
}

/** Target 5: against Zippy the bot still scores at least 40 points over its 40 matches on a level. */
export function zippyGivesChances(level: string, r: Series): string[] {
  return list(r.scored < 40 && `${level}: scored ${r.scored}, under 40`, noTimeouts(level, r));
}

/** The touches in these matches whose paddle was moving at 40 u/s or more, so they were not still blocks. */
export function movingTouches(runs: readonly MatchRun[]) {
  const touches = runs.flatMap((r) => r.touches);
  return { touches: touches.length, moving: touches.filter((v) => v >= FLICK_DEADZONE).length, fastest: touches.reduce((a, b) => Math.max(a, b), 0) };
}

/** The bot's final hold: on a one-ball court every touch lands in the still-block band, under 40 u/s. */
export function everyTouchIsStill(runs: readonly MatchRun[]): string[] {
  const { touches, moving, fastest } = movingTouches(runs);
  return list(touches === 0 && "no touches seen", moving > 0 && `${moving} of ${touches} touches moved at 40 u/s or more, the fastest at ${fastest.toFixed(1)} u/s`);
}

/** Where Bibi stands on each of the next 60 frames with no more touches, while no point is scored. */
function bibiTrail(s: BeachPlayState) {
  const xs: number[] = [],
    points = s.points[0] + s.points[1];
  for (let k = 0; k < 60 && s.points[0] + s.points[1] === points; k++) {
    s = beachPlayStep(s, { type: "tick" }, FRAME);
    xs.push(s.paddles[1].x);
  }
  return xs.join();
}

/**
 * Bibi has no random wobble. A match played twice from one seed goes the same way on every frame,
 * and Bibi's moves come only from what is on the court: given another match's seed at the same moment,
 * she moves exactly the same.
 */
export function bibiIsDeterministic(strength: Strength, seeds: readonly number[] = SEEDS.slice(0, 3)): string[] {
  const found: string[] = [];
  for (const seed of seeds) {
    const first: BeachPlayState[] = [],
      second: BeachPlayState[] = [];
    play3D(seed, { strength }, (_, s) => first.push(s));
    play3D(seed, { strength }, (_, s) => second.push(s));
    const split = first.findIndex((s, k) => JSON.stringify(s) !== JSON.stringify(second[k]));
    if (split >= 0 || first.length !== second.length) found.push(`seed ${seed}: a replay of the same match differs`);
    // Every 97th frame samples her watching, holding, drifting and resting.
    if (first.some((s, k) => k % 97 === 0 && bibiTrail(s) !== bibiTrail({ ...s, seed: (s.seed + 5) >>> 0 }))) found.push(`seed ${seed}: Bibi's moves depend on the match's seed`);
  }
  return found;
}

/**
 * A Gentle rally of still blocks stays calm: no paddle hit, by the child or by Bibi, changes the
 * ball's speed. Only hits are measured, since a side wall's least inward push may add a trace of speed.
 */
export function gentleRallyStaysCalm(seeds: readonly number[] = SEEDS): string[] {
  const speed = (b: BeachPlayState["balls"][number]) => Math.hypot(b.vx, b.vy);
  let most = 0,
    changed = 0,
    hits = 0,
    longest = 0;
  const watch: Watch = (a, b) =>
    b.balls.forEach((q, i) => {
      longest = Math.max(longest, q.rally);
      if (q.rally <= a.balls[i].rally) return;
      const change = Math.abs(speed(q) / speed(a.balls[i]) - 1);
      hits++;
      if (change > 1e-9) changed++;
      most = Math.max(most, change);
    });
  series((seed) => play3D(seed, { strength: "gentle" }, watch), seeds);
  return list(longest < 8 && `no rally reached 8 hits, only ${longest}`, changed > 0 && `${changed} of ${hits} hits in a rally of still blocks changed the ball's speed, by up to ${(most * 100).toFixed(1)}%`);
}

/**
 * Bibi's kind way out of a long rally. Her count of returns starts again on every point, and while
 * she rests every ball that reaches her paddle passes through it. The matches must show a ball
 * passing through her resting paddle, so the check never passes for want of a case.
 */
export function bibiTiresAndRests(strength: Strength, seeds: readonly number[] = SEEDS): string[] {
  let through = 0,
    returned = 0,
    kept = 0;
  const watch: Watch = (a, b) => {
    const scored = b.points[0] + b.points[1] > a.points[0] + a.points[1];
    if (scored && b.bibi.returns !== 0) kept++;
    if (a.bibi.returns < BIBI_REST) return;
    a.balls.forEach((p, i) => {
      const q = b.balls[i];
      if (p.wait !== 0 || p.vy >= 0) return;
      if (q.rally > p.rally) returned++;
      else if (p.y > PADDLE_Y[1] && q.y <= PADDLE_Y[1] && Math.abs(q.x - b.paddles[1].x) < PADDLE_W / 2) through++;
    });
  };
  series((seed) => play3D(seed, { strength }, watch), seeds);
  return list(
    kept > 0 && `Bibi's returns did not start again after ${kept} points`,
    returned > 0 && `Bibi returned ${returned} balls while resting`,
    through === 0 && "no ball passed through her resting paddle"
  );
}
